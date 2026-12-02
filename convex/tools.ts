import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { internalMutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import { userMutation, userQuery } from "./model/auth";
import { availabilityOf } from "./model/availability";
import {
  LIMITS,
  categoryValidator,
  conditionValidator,
  type Category,
} from "./model/domain";
import { appError } from "./model/errors";
import { approvedLoansByTool, approvedLoansForTool } from "./model/loans";
import { canEditTool, canRemoveTool } from "./model/permissions";
import { closePendingRequest } from "./model/requestLifecycle";
import { parseIsoDate, requiredText } from "./model/validation";
import {
  availabilityValidator,
  loadAreaNames,
  loadPeople,
  personFrom,
  personValidator,
  photoView,
  toolFieldsValidator,
} from "./model/views";

async function activeTools(
  ctx: QueryCtx,
  category: Category | undefined,
  areaId?: Id<"areas">,
) {
  if (areaId !== undefined) {
    const inArea = await ctx.db
      .query("tools")
      .withIndex("by_status_area", (q) => q.eq("status", "active").eq("areaId", areaId))
      .order("desc")
      .take(LIMITS.listPageSize);
    return category === undefined ? inArea : inArea.filter((tool) => tool.category === category);
  }
  const tools =
    category === undefined
      ? ctx.db.query("tools").withIndex("by_status", (q) => q.eq("status", "active"))
      : ctx.db
          .query("tools")
          .withIndex("by_status_category", (q) =>
            q.eq("status", "active").eq("category", category),
          );
  return await tools.order("desc").take(LIMITS.listPageSize);
}

export const listAvailablePublic = query({
  args: { today: v.string(), category: v.optional(categoryValidator) },
  returns: v.array(
    v.object({ _id: v.id("tools"), name: v.string(), category: categoryValidator }),
  ),
  handler: async (ctx, args) => {
    const today = parseIsoDate(args.today, "Today");
    const [tools, loansByTool] = await Promise.all([
      activeTools(ctx, args.category),
      approvedLoansByTool(ctx),
    ]);
    return tools
      .filter(
        (tool) => availabilityOf(loansByTool.get(tool._id) ?? [], today).kind === "available",
      )
      .map((tool) => ({ _id: tool._id, name: tool.name, category: tool.category }));
  },
});

export const list = userQuery({
  args: {
    today: v.string(),
    category: v.optional(categoryValidator),
    /** Only tools in this neighborhood. */
    areaId: v.optional(v.id("areas")),
  },
  returns: v.array(
    v.object({
      ...toolFieldsValidator,
      owner: personValidator,
      isMine: v.boolean(),
      availability: availabilityValidator,
      myPendingRequestId: v.union(v.id("requests"), v.null()),
    }),
  ),
  handler: async (ctx, args) => {
    const today = parseIsoDate(args.today, "Today");
    const [tools, loansByTool, myPending] = await Promise.all([
      activeTools(ctx, args.category, args.areaId),
      approvedLoansByTool(ctx),
      ctx.db
        .query("requests")
        .withIndex("by_borrower_status", (q) =>
          q.eq("borrowerId", ctx.viewer._id).eq("status", "pending"),
        )
        .take(LIMITS.maxPendingRequestsPerUser),
    ]);
    const [owners, areaNames, photos] = await Promise.all([
      loadPeople(
        ctx,
        tools.map((tool) => tool.ownerId),
      ),
      loadAreaNames(ctx, tools),
      Promise.all(tools.map((tool) => photoView(ctx, tool))),
    ]);
    const pendingByTool = new Map(myPending.map((request) => [request.toolId, request._id]));
    return tools.map((tool, index) => ({
      _id: tool._id,
      _creationTime: tool._creationTime,
      name: tool.name,
      category: tool.category,
      condition: tool.condition,
      description: tool.description,
      photo: photos[index],
      areaName: tool.areaId ? (areaNames.get(tool.areaId) ?? null) : null,
      owner: personFrom(owners, tool.ownerId),
      isMine: tool.ownerId === ctx.viewer._id,
      availability: availabilityOf(loansByTool.get(tool._id) ?? [], today),
      myPendingRequestId: pendingByTool.get(tool._id) ?? null,
    }));
  },
});

export const mine = userQuery({
  args: { today: v.string() },
  returns: v.array(
    v.object({
      ...toolFieldsValidator,
      availability: availabilityValidator,
      pendingRequestCount: v.number(),
    }),
  ),
  handler: async (ctx, args) => {
    const today = parseIsoDate(args.today, "Today");
    const tools = await ctx.db
      .query("tools")
      .withIndex("by_owner_status", (q) =>
        q.eq("ownerId", ctx.viewer._id).eq("status", "active"),
      )
      .order("desc")
      .take(LIMITS.maxActiveListingsPerUser);
    const areaNames = await loadAreaNames(ctx, tools);
    return await Promise.all(
      tools.map(async (tool) => {
        const [loans, pending, photo] = await Promise.all([
          approvedLoansForTool(ctx, tool._id),
          ctx.db
            .query("requests")
            .withIndex("by_tool_status", (q) =>
              q.eq("toolId", tool._id).eq("status", "pending"),
            )
            .take(100),
          photoView(ctx, tool),
        ]);
        return {
          _id: tool._id,
          _creationTime: tool._creationTime,
          name: tool.name,
          category: tool.category,
          condition: tool.condition,
          description: tool.description,
          photo,
          areaName: tool.areaId ? (areaNames.get(tool.areaId) ?? null) : null,
          availability: availabilityOf(loans, today),
          pendingRequestCount: pending.length,
        };
      }),
    );
  },
});

const toolInput = {
  name: v.string(),
  category: categoryValidator,
  condition: conditionValidator,
  description: v.string(),
  /** A file from generatePhotoUploadUrl. On update, null removes the photo and leaving it out keeps it. */
  photoStorageId: v.optional(v.union(v.id("_storage"), v.null())),
};

export const generatePhotoUploadUrl = userMutation({
  args: {},
  returns: v.string(),
  handler: async (ctx) => await ctx.storage.generateUploadUrl(),
});

const PHOTO_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

/**
 * Checks an uploaded file is an image of an allowed size. A rejected file is
 * left for sweepOrphanPhotos: deleting it here would be rolled back with the
 * failed mutation.
 */
async function acceptPhoto(ctx: MutationCtx, storageId: Id<"_storage">) {
  const file = await ctx.db.system.get(storageId);
  if (file === null) throw appError("INVALID_INPUT", "The photo didn't finish uploading. Try again.");
  if (!PHOTO_TYPES.has(file.contentType ?? "")) {
    throw appError("INVALID_INPUT", "Use a JPEG, PNG or WebP photo.");
  }
  if (file.size > LIMITS.photoMaxBytes) {
    throw appError("INVALID_INPUT", "The photo is larger than 5 MB.");
  }
  return { kind: "upload" as const, storageId };
}

async function dropUploadedPhoto(ctx: MutationCtx, tool: Doc<"tools">) {
  if (tool.photo?.kind === "upload") await ctx.storage.delete(tool.photo.storageId);
}

function cleanToolInput(args: {
  name: string;
  category: Category;
  condition: Doc<"tools">["condition"];
  description: string;
  photoStorageId?: Id<"_storage"> | null;
}) {
  return {
    name: requiredText(args.name, "Name", LIMITS.toolNameMax),
    category: args.category,
    condition: args.condition,
    description: requiredText(args.description, "Description", LIMITS.toolDescriptionMax),
  };
}

export const create = userMutation({
  args: toolInput,
  returns: v.id("tools"),
  handler: async (ctx, args) => {
    const active = await ctx.db
      .query("tools")
      .withIndex("by_owner_status", (q) =>
        q.eq("ownerId", ctx.viewer._id).eq("status", "active"),
      )
      .take(LIMITS.maxActiveListingsPerUser);
    if (active.length >= LIMITS.maxActiveListingsPerUser) {
      throw appError(
        "LIMIT_REACHED",
        `You can list up to ${LIMITS.maxActiveListingsPerUser} tools.`,
      );
    }
    const photo = args.photoStorageId ? await acceptPhoto(ctx, args.photoStorageId) : undefined;
    return await ctx.db.insert("tools", {
      ...cleanToolInput(args),
      ownerId: ctx.viewer._id,
      status: "active",
      areaId: ctx.viewer.areaId,
      photo,
    });
  },
});

export const update = userMutation({
  args: { toolId: v.id("tools"), ...toolInput },
  returns: v.null(),
  handler: async (ctx, { toolId, ...fields }) => {
    const tool = await ctx.db.get(toolId);
    if (tool === null || tool.status !== "active") {
      throw appError("NOT_FOUND", "This listing no longer exists.");
    }
    if (!canEditTool(ctx.viewer, tool)) {
      throw appError("FORBIDDEN", "You can only edit your own listings.");
    }
    const { photoStorageId, ...rest } = fields;
    const cleaned = cleanToolInput(rest);
    if (photoStorageId === undefined) {
      await ctx.db.patch(toolId, cleaned);
      return null;
    }
    const photo = photoStorageId === null ? undefined : await acceptPhoto(ctx, photoStorageId);
    await dropUploadedPhoto(ctx, tool);
    await ctx.db.patch(toolId, { ...cleaned, photo });
    return null;
  },
});

export const remove = userMutation({
  args: { toolId: v.id("tools") },
  returns: v.null(),
  handler: async (ctx, { toolId }) => {
    const tool = await ctx.db.get(toolId);
    if (tool === null || tool.status !== "active") {
      throw appError("NOT_FOUND", "This listing no longer exists.");
    }
    if (!canRemoveTool(ctx.viewer, tool)) {
      throw appError("FORBIDDEN", "You can only delete your own listings.");
    }
    const byOwner = tool.ownerId === ctx.viewer._id;
    if (byOwner) {
      const approved = await approvedLoansForTool(ctx, toolId);
      if (approved.length > 0) {
        throw appError(
          "CONFLICT",
          "This tool has an approved loan. Mark it returned before deleting the listing.",
        );
      }
    }

    await dropUploadedPhoto(ctx, tool);
    await ctx.db.patch(toolId, {
      status: "removed",
      removedAt: Date.now(),
      removedBy: ctx.viewer._id,
      photo: undefined,
    });

    const pending = await ctx.db
      .query("requests")
      .withIndex("by_tool_status", (q) => q.eq("toolId", toolId).eq("status", "pending"))
      .take(100);
    for (const request of pending) {
      await closePendingRequest(ctx, request, "listing_removed");
    }

    if (!byOwner) {
      await ctx.db.insert("auditLog", {
        actorId: ctx.viewer._id,
        action: "tool.removed",
        targetId: toolId,
        detail: `Removed "${tool.name}" listed by user ${tool.ownerId}`,
      });
    }
    return null;
  },
});

/** Booked date ranges for a tool from today on, for the calendar in the borrow form. Dates only. */
export const bookings = userQuery({
  args: { toolId: v.id("tools"), today: v.string() },
  returns: v.array(v.object({ startDate: v.string(), endDate: v.string() })),
  handler: async (ctx, args) => {
    const today = parseIsoDate(args.today, "Today");
    const loans = await approvedLoansForTool(ctx, args.toolId);
    return loans
      .filter((loan) => loan.endDate >= today)
      .map((loan) => ({ startDate: loan.startDate, endDate: loan.endDate }))
      .sort((a, b) => a.startDate.localeCompare(b.startDate));
  },
});

const ORPHAN_GRACE_MS = 60 * 60 * 1000;
const ORPHAN_SCAN = 1000;

/**
 * Daily. Deletes uploaded files no listing points to: rejected uploads, and
 * photos picked in a form that was then cancelled. Files younger than an
 * hour are left alone, since their form may still be open.
 */
export const sweepOrphanPhotos = internalMutation({
  args: {},
  returns: v.number(),
  handler: async (ctx) => {
    const cutoff = Date.now() - ORPHAN_GRACE_MS;
    const files = await ctx.db.system.query("_storage").take(ORPHAN_SCAN);
    const tools = await ctx.db.query("tools").take(ORPHAN_SCAN * 5);
    const inUse = new Set(
      tools.flatMap((tool) => (tool.photo?.kind === "upload" ? [tool.photo.storageId] : [])),
    );
    let deleted = 0;
    for (const file of files) {
      if (file._creationTime > cutoff || inUse.has(file._id)) continue;
      await ctx.storage.delete(file._id);
      deleted += 1;
    }
    return deleted;
  },
});
