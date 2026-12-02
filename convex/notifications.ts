import { v } from "convex/values";
import { userMutation, userQuery } from "./model/auth";
import { notificationKindValidator } from "./model/events";

const UNREAD_CAP = 100;

export const list = userQuery({
  args: {},
  returns: v.array(
    v.object({
      _id: v.id("notifications"),
      _creationTime: v.number(),
      kind: notificationKindValidator,
      title: v.string(),
      body: v.string(),
      requestId: v.optional(v.id("requests")),
      read: v.boolean(),
    }),
  ),
  handler: async (ctx) => {
    const notifications = await ctx.db
      .query("notifications")
      .withIndex("by_user", (q) => q.eq("userId", ctx.viewer._id))
      .order("desc")
      .take(30);
    return notifications.map((notification) => ({
      _id: notification._id,
      _creationTime: notification._creationTime,
      kind: notification.kind,
      title: notification.title,
      body: notification.body,
      requestId: notification.requestId,
      read: notification.readAt !== undefined,
    }));
  },
});

export const unreadCount = userQuery({
  args: {},
  returns: v.number(),
  handler: async (ctx) => {
    const unread = await ctx.db
      .query("notifications")
      .withIndex("by_user_readAt", (q) =>
        q.eq("userId", ctx.viewer._id).eq("readAt", undefined),
      )
      .take(UNREAD_CAP);
    return unread.length;
  },
});

export const markAllRead = userMutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const unread = await ctx.db
      .query("notifications")
      .withIndex("by_user_readAt", (q) =>
        q.eq("userId", ctx.viewer._id).eq("readAt", undefined),
      )
      .take(UNREAD_CAP);
    const readAt = Date.now();
    await Promise.all(unread.map((notification) => ctx.db.patch(notification._id, { readAt })));
    return null;
  },
});
