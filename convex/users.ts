import { v } from "convex/values";
import { internalMutation, mutation, query } from "./_generated/server";
import { getViewer, userMutation } from "./model/auth";
import { readAdminEmails } from "./model/config";
import { LIMITS, roleValidator } from "./model/domain";
import { appError } from "./model/errors";

const viewerValidator = v.object({
  _id: v.id("users"),
  name: v.string(),
  role: roleValidator,
  trustedLender: v.boolean(),
  areaId: v.union(v.id("areas"), v.null()),
  areaName: v.union(v.string(), v.null()),
  emailNotifications: v.boolean(),
  /** The address email would go to, from the sign-in token; never stored unless switched on. */
  signInEmail: v.union(v.string(), v.null()),
});

export const me = query({
  args: {},
  returns: v.union(viewerValidator, v.null()),
  handler: async (ctx) => {
    const viewer = await getViewer(ctx);
    if (viewer === null) return null;
    const identity = await ctx.auth.getUserIdentity();
    const area = viewer.areaId ? await ctx.db.get(viewer.areaId) : null;
    return {
      _id: viewer._id,
      name: viewer.name,
      role: viewer.role,
      trustedLender: viewer.trustedLender,
      areaId: area?._id ?? null,
      areaName: area?.name ?? null,
      emailNotifications: viewer.email !== undefined,
      signInEmail: identity?.emailVerified === true && identity.email ? identity.email : null,
    };
  },
});

export const ensureCurrent = mutation({
  args: { displayName: v.optional(v.string()) },
  returns: v.id("users"),
  handler: async (ctx, args) => {
    const identity = await ctx.auth.getUserIdentity();
    if (identity === null) {
      throw appError("UNAUTHENTICATED", "Sign in to continue.");
    }
    const name = (identity.name ?? args.displayName ?? "")
      .trim()
      .slice(0, LIMITS.displayNameMax) || "Neighbor";
    const email = identity.email?.toLowerCase();
    const isBootstrapAdmin =
      email !== undefined &&
      identity.emailVerified === true &&
      readAdminEmails().has(email);

    const existing = await ctx.db
      .query("users")
      .withIndex("by_tokenIdentifier", (q) =>
        q.eq("tokenIdentifier", identity.tokenIdentifier),
      )
      .unique();

    if (existing === null) {
      const userId = await ctx.db.insert("users", {
        tokenIdentifier: identity.tokenIdentifier,
        name,
        role: isBootstrapAdmin ? "admin" : "user",
        trustedLender: false,
      });
      if (isBootstrapAdmin) {
        await ctx.db.insert("auditLog", {
          actorId: null,
          action: "user.role_set",
          targetId: userId,
          detail: "admin (ADMIN_EMAILS bootstrap)",
        });
      }
      return userId;
    }

    const promote = isBootstrapAdmin && existing.role !== "admin";
    if (existing.name !== name || promote) {
      await ctx.db.patch(existing._id, {
        name,
        ...(promote ? { role: "admin" as const } : {}),
      });
    }
    if (promote) {
      await ctx.db.insert("auditLog", {
        actorId: null,
        action: "user.role_set",
        targetId: existing._id,
        detail: "admin (ADMIN_EMAILS bootstrap)",
      });
    }
    return existing._id;
  },
});

export const setRole = internalMutation({
  args: { userId: v.id("users"), role: roleValidator },
  returns: v.null(),
  handler: async (ctx, args) => {
    const user = await ctx.db.get(args.userId);
    if (user === null) throw appError("NOT_FOUND", "User not found.");
    await ctx.db.patch(args.userId, { role: args.role });
    await ctx.db.insert("auditLog", {
      actorId: null,
      action: "user.role_set",
      targetId: args.userId,
      detail: `${args.role} (set from Convex CLI or dashboard)`,
    });
    return null;
  },
});

/** Moves the member, and their listings, to a neighborhood. */
export const setArea = userMutation({
  args: { areaId: v.union(v.id("areas"), v.null()) },
  returns: v.null(),
  handler: async (ctx, { areaId }) => {
    if (areaId !== null && (await ctx.db.get(areaId)) === null) {
      throw appError("NOT_FOUND", "That neighborhood no longer exists.");
    }
    await ctx.db.patch(ctx.viewer._id, { areaId: areaId ?? undefined });
    const tools = await ctx.db
      .query("tools")
      .withIndex("by_owner_status", (q) => q.eq("ownerId", ctx.viewer._id).eq("status", "active"))
      .take(LIMITS.maxActiveListingsPerUser);
    for (const tool of tools) {
      await ctx.db.patch(tool._id, { areaId: areaId ?? undefined });
    }
    return null;
  },
});

/**
 * Email is opt-in. Switching it on copies the verified address from the
 * sign-in token; switching it off deletes it.
 */
export const setEmailNotifications = userMutation({
  args: { enabled: v.boolean() },
  returns: v.null(),
  handler: async (ctx, { enabled }) => {
    if (!enabled) {
      await ctx.db.patch(ctx.viewer._id, { email: undefined });
      return null;
    }
    const identity = await ctx.auth.getUserIdentity();
    const email = identity?.email?.trim().toLowerCase();
    if (!email || identity?.emailVerified !== true) {
      throw appError("INVALID_INPUT", "Your account has no verified email address to send to.");
    }
    await ctx.db.patch(ctx.viewer._id, { email });
    return null;
  },
});
