import { v } from "convex/values";
import { internalMutation, mutation, query } from "./_generated/server";
import { getViewer } from "./model/auth";
import { readAdminEmails } from "./model/config";
import { LIMITS, roleValidator } from "./model/domain";
import { appError } from "./model/errors";

const viewerValidator = v.object({
  _id: v.id("users"),
  name: v.string(),
  role: roleValidator,
  trustedLender: v.boolean(),
});

export const me = query({
  args: {},
  returns: v.union(viewerValidator, v.null()),
  handler: async (ctx) => {
    const viewer = await getViewer(ctx);
    if (viewer === null) return null;
    return {
      _id: viewer._id,
      name: viewer.name,
      role: viewer.role,
      trustedLender: viewer.trustedLender,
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
