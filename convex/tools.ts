import { v } from "convex/values";
import type { Doc } from "./_generated/dataModel";
import { query, type QueryCtx } from "./_generated/server";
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
  loadPeople,
  personFrom,
  personValidator,
  toolFieldsValidator,
} from "./model/views";

async function activeTools(ctx: QueryCtx, category: Category | undefined) {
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
  args: { today: v.string(), category: v.optional(categoryValidator) },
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
      activeTools(ctx, args.category),
      approvedLoansByTool(ctx),
      ctx.db
        .query("requests")
        .withIndex("by_borrower_status", (q) =>
          q.eq("borrowerId", ctx.viewer._id).eq("status", "pending"),
        )
        .take(LIMITS.maxPendingRequestsPerUser),
    ]);
    const owners = await loadPeople(
      ctx,
      tools.map((tool) => tool.ownerId),
    );
    const pendingByTool = new Map(myPending.map((request) => [request.toolId, request._id]));
    return tools.map((tool) => ({
      _id: tool._id,
      _creationTime: tool._creationTime,
      name: tool.name,
      category: tool.category,
      condition: tool.condition,
      description: tool.description,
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
    return await Promise.all(
      tools.map(async (tool) => {
        const [loans, pending] = await Promise.all([
          approvedLoansForTool(ctx, tool._id),
          ctx.db
            .query("requests")
            .withIndex("by_tool_status", (q) =>
              q.eq("toolId", tool._id).eq("status", "pending"),
            )
            .take(100),
        ]);
        return {
          _id: tool._id,
          _creationTime: tool._creationTime,
          name: tool.name,
          category: tool.category,
          condition: tool.condition,
          description: tool.description,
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
};

function cleanToolInput(args: {
  name: string;
  category: Category;
  condition: Doc<"tools">["condition"];
  description: string;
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
    return await ctx.db.insert("tools", {
      ...cleanToolInput(args),
      ownerId: ctx.viewer._id,
      status: "active",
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
    await ctx.db.patch(toolId, cleanToolInput(fields));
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

    await ctx.db.patch(toolId, {
      status: "removed",
      removedAt: Date.now(),
      removedBy: ctx.viewer._id,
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
