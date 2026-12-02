import { v } from "convex/values";
import { internal } from "./_generated/api";
import { adminMutation, adminQuery } from "./model/auth";
import { requestStatusValidator, roleValidator } from "./model/domain";
import { appError } from "./model/errors";
import { outboxStatusValidator, type OutboxStatus } from "./model/events";
import { parseIsoDate } from "./model/validation";
import { HEARTBEAT_EXPECTATIONS } from "./model/automationApi";
import { trustedSuggestions as findTrustedSuggestions } from "./model/ratings";
import { loadPeople, personFrom, requestViewValidator, toRequestViews } from "./model/views";

const PAGE = 200;

export const loans = adminQuery({
  args: { today: v.string(), status: v.optional(requestStatusValidator) },
  returns: v.array(requestViewValidator),
  handler: async (ctx, args) => {
    const today = parseIsoDate(args.today, "Today");
    const { status } = args;
    const requests =
      status === undefined
        ? await ctx.db.query("requests").order("desc").take(PAGE)
        : await ctx.db
            .query("requests")
            .withIndex("by_status_endDate", (q) => q.eq("status", status))
            .order("desc")
            .take(PAGE);
    return await toRequestViews(ctx, requests, today, ctx.viewer._id);
  },
});

export const users = adminQuery({
  args: {},
  returns: v.array(
    v.object({
      _id: v.id("users"),
      _creationTime: v.number(),
      name: v.string(),
      role: roleValidator,
      trustedLender: v.boolean(),
      activeListings: v.number(),
    }),
  ),
  handler: async (ctx) => {
    const users = await ctx.db.query("users").order("desc").take(PAGE);
    return await Promise.all(
      users.map(async (user) => {
        const listings = await ctx.db
          .query("tools")
          .withIndex("by_owner_status", (q) => q.eq("ownerId", user._id).eq("status", "active"))
          .take(100);
        return {
          _id: user._id,
          _creationTime: user._creationTime,
          name: user.name,
          role: user.role,
          trustedLender: user.trustedLender,
          activeListings: listings.length,
        };
      }),
    );
  },
});

export const setTrustedLender = adminMutation({
  args: { userId: v.id("users"), trusted: v.boolean() },
  returns: v.null(),
  handler: async (ctx, { userId, trusted }) => {
    const user = await ctx.db.get(userId);
    if (user === null) throw appError("NOT_FOUND", "User not found.");
    if (user.trustedLender === trusted) return null;
    await ctx.db.patch(userId, { trustedLender: trusted });
    await ctx.db.insert("auditLog", {
      actorId: ctx.viewer._id,
      action: "user.trusted_lender_set",
      targetId: userId,
      detail: `${user.name}: Trusted Lender ${trusted ? "granted" : "revoked"}`,
    });
    return null;
  },
});

const COUNT_CAP = 1000;

export const automationHealth = adminQuery({
  args: {},
  returns: v.object({
    outbox: v.object({
      pending: v.number(),
      delivering: v.number(),
      failed: v.number(),
      skipped: v.number(),
    }),
    problemDeliveries: v.array(
      v.object({
        eventId: v.string(),
        requestId: v.id("requests"),
        type: v.string(),
        toolName: v.string(),
        status: outboxStatusValidator,
        attempts: v.number(),
        lastError: v.optional(v.string()),
        createdAt: v.number(),
      }),
    ),
    workflowFailures: v.array(
      v.object({
        executionId: v.string(),
        workflowName: v.string(),
        lastNodeExecuted: v.optional(v.string()),
        message: v.string(),
        executionUrl: v.optional(v.string()),
        reportedAt: v.number(),
      }),
    ),
    /** When each scheduled n8n workflow last reached Convex. */
    schedules: v.array(
      v.object({
        purpose: v.string(),
        label: v.string(),
        lastSeenAt: v.union(v.number(), v.null()),
        maxSilenceHours: v.number(),
      }),
    ),
  }),
  handler: async (ctx) => {
    const countWith = async (status: OutboxStatus) =>
      (
        await ctx.db
          .query("outbox")
          .withIndex("by_status_nextAttemptAt", (q) => q.eq("status", status))
          .take(COUNT_CAP)
      ).length;
    const [pending, delivering, failed, skipped] = await Promise.all([
      countWith("pending"),
      countWith("delivering"),
      countWith("failed"),
      countWith("skipped"),
    ]);
    const problems = (
      await Promise.all(
        (["failed", "skipped", "pending"] as const).map((status) =>
          ctx.db
            .query("outbox")
            .withIndex("by_status_nextAttemptAt", (q) => q.eq("status", status))
            .order("desc")
            .take(10),
        ),
      )
    )
      .flat()
      .filter((row) => row.status !== "pending" || row.attempts > 0);
    const failures = await ctx.db.query("automationFailures").order("desc").take(10);
    const schedules = await Promise.all(
      Object.entries(HEARTBEAT_EXPECTATIONS).flatMap(([purpose, expectation]) =>
        expectation === undefined
          ? []
          : [
              ctx.db
                .query("automationHeartbeats")
                .withIndex("by_purpose", (q) => q.eq("purpose", purpose))
                .unique()
                .then((beat) => ({
                  purpose,
                  label: expectation.label,
                  lastSeenAt: beat?.lastSeenAt ?? null,
                  maxSilenceHours: expectation.maxSilenceHours,
                })),
            ],
      ),
    );
    return {
      schedules,
      outbox: { pending, delivering, failed, skipped },
      problemDeliveries: problems.map((row) => ({
        eventId: row.eventId,
        requestId: row.requestId,
        type: row.payload.type,
        toolName: row.payload.request.toolName,
        status: row.status,
        attempts: row.attempts,
        lastError: row.lastError,
        createdAt: row._creationTime,
      })),
      workflowFailures: failures.map((failure) => ({
        executionId: failure.executionId,
        workflowName: failure.workflowName,
        lastNodeExecuted: failure.lastNodeExecuted,
        message: failure.message,
        executionUrl: failure.executionUrl,
        reportedAt: failure._creationTime,
      })),
    };
  },
});

export const retryDelivery = adminMutation({
  args: { eventId: v.string() },
  returns: v.null(),
  handler: async (ctx, { eventId }) => {
    const row = await ctx.db
      .query("outbox")
      .withIndex("by_eventId", (q) => q.eq("eventId", eventId))
      .unique();
    if (row === null) throw appError("NOT_FOUND", "Delivery not found.");
    if (row.status !== "failed" && row.status !== "skipped") {
      throw appError("CONFLICT", `This delivery is ${row.status}, not failed.`);
    }
    await ctx.db.patch(row._id, {
      status: "pending",
      attempts: 0,
      nextAttemptAt: Date.now(),
      lastError: undefined,
    });
    await ctx.scheduler.runAfter(0, internal.automation.deliverEvent, { eventId });
    await ctx.db.insert("auditLog", {
      actorId: ctx.viewer._id,
      action: "delivery.retried",
      targetId: eventId,
      detail: `Retried ${row.payload.type} for "${row.payload.request.toolName}"`,
    });
    return null;
  },
});

export const auditLog = adminQuery({
  args: {},
  returns: v.array(
    v.object({
      _id: v.id("auditLog"),
      _creationTime: v.number(),
      actorName: v.string(),
      action: v.string(),
      detail: v.string(),
    }),
  ),
  handler: async (ctx) => {
    const entries = await ctx.db.query("auditLog").order("desc").take(50);
    const actorIds = entries.flatMap((entry) => (entry.actorId === null ? [] : [entry.actorId]));
    const actors = await loadPeople(ctx, actorIds);
    return entries.map((entry) => ({
      _id: entry._id,
      _creationTime: entry._creationTime,
      actorName: entry.actorId === null ? "System" : personFrom(actors, entry.actorId).name,
      action: entry.action,
      detail: entry.detail,
    }));
  },
});

export const trustedSuggestions = adminQuery({
  args: {},
  returns: v.array(
    v.object({
      userId: v.id("users"),
      name: v.string(),
      average: v.number(),
      count: v.number(),
    }),
  ),
  handler: async (ctx) => await findTrustedSuggestions(ctx),
});
