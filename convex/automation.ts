import { literals } from "convex-helpers/validators";
import { v } from "convex/values";
import { internal } from "./_generated/api";
import type { Doc } from "./_generated/dataModel";
import {
  internalAction,
  internalMutation,
  internalQuery,
  type MutationCtx,
  type QueryCtx,
} from "./_generated/server";
import {
  HEARTBEAT_EXPECTATIONS,
  TEXT_LIMITS,
  clip,
  notificationInputValidator,
  quietWorkflowValidator,
  reminderKey,
  overdueLoanValidator,
  reminderStatusInputValidator,
  staleNudgeValidator,
  upcomingPickupValidator,
  upcomingReturnValidator,
  weeklyStatsValidator,
  workflowFailureInputValidator,
  type AutomationPurpose,
} from "./model/automationApi";
import { readAutomationApiSecret, readN8nWebhookConfig } from "./model/config";
import { addDays, daysBetween, toIsoDate, type IsoDate } from "./model/dates";
import { AUTOMATION_RULES } from "./model/domain";
import {
  requestEventPayloadValidator,
  type NotificationKind,
  type RequestEventPayload,
} from "./model/events";
import { closePendingRequest } from "./model/requestLifecycle";
import { trustedSuggestions } from "./model/ratings";
import { DELIVERY_LEASE_MS, MAX_DELIVERY_ATTEMPTS, retryDelayMs } from "./model/outbox";
import { partyOf } from "./model/permissions";
import { signRequestEvent } from "./model/signing";

const WEBHOOK_TIMEOUT_MS = 15_000;
const SWEEP_GRACE_MS = 60_000;

async function outboxRow(ctx: QueryCtx, eventId: string): Promise<Doc<"outbox"> | null> {
  return await ctx.db
    .query("outbox")
    .withIndex("by_eventId", (q) => q.eq("eventId", eventId))
    .unique();
}

const deliveryOutcomeValidator = v.union(
  v.object({ kind: v.literal("delivered") }),
  v.object({ kind: v.literal("failed"), error: v.string(), retryable: v.boolean() }),
  v.object({ kind: v.literal("skipped"), reason: v.string() }),
);

export const claimDelivery = internalMutation({
  args: { eventId: v.string() },
  returns: v.union(
    v.object({ kind: v.literal("claimed"), payload: requestEventPayloadValidator }),
    v.object({ kind: v.literal("not_due") }),
  ),
  handler: async (ctx, { eventId }) => {
    const row = await outboxRow(ctx, eventId);
    const nowMs = Date.now();
    const due =
      row !== null &&
      (row.status === "pending" || row.status === "delivering") &&
      row.nextAttemptAt <= nowMs + 1000;
    if (!due) return { kind: "not_due" as const };
    await ctx.db.patch(row._id, {
      status: "delivering",
      attempts: row.attempts + 1,
      nextAttemptAt: nowMs + DELIVERY_LEASE_MS,
    });
    return { kind: "claimed" as const, payload: row.payload };
  },
});

async function scheduleRetryOrFail(
  ctx: MutationCtx,
  row: Doc<"outbox">,
  error: string,
  retryable = true,
) {
  if (!retryable || row.attempts >= MAX_DELIVERY_ATTEMPTS) {
    await ctx.db.patch(row._id, { status: "failed", lastError: error });
    return;
  }
  const delayMs = retryDelayMs(row.attempts);
  await ctx.db.patch(row._id, {
    status: "pending",
    nextAttemptAt: Date.now() + delayMs,
    lastError: error,
  });
  await ctx.scheduler.runAfter(delayMs, internal.automation.deliverEvent, {
    eventId: row.eventId,
  });
}

export const completeDelivery = internalMutation({
  args: { eventId: v.string(), outcome: deliveryOutcomeValidator },
  returns: v.null(),
  handler: async (ctx, { eventId, outcome }) => {
    const row = await outboxRow(ctx, eventId);
    if (row === null || row.status !== "delivering") return null;
    switch (outcome.kind) {
      case "delivered":
        await ctx.db.patch(row._id, {
          status: "delivered",
          deliveredAt: Date.now(),
          lastError: undefined,
        });
        return null;
      case "skipped":
        await ctx.db.patch(row._id, { status: "skipped", lastError: outcome.reason });
        return null;
      case "failed":
        await scheduleRetryOrFail(
          ctx,
          row,
          outcome.error.slice(0, TEXT_LIMITS.error),
          outcome.retryable,
        );
        return null;
      default: {
        const unreachable: never = outcome;
        return unreachable;
      }
    }
  },
});

function timeoutSignal(ms: number): AbortSignal | undefined {
  return typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function"
    ? AbortSignal.timeout(ms)
    : undefined;
}

function isRetryableStatus(status: number): boolean {
  return status >= 500 || status === 408 || status === 429;
}

async function postEvent(
  config: { webhookUrl: string; secret: string },
  event: RequestEventPayload,
): Promise<{ kind: "delivered" } | { kind: "failed"; error: string; retryable: boolean }> {
  try {
    const token = await signRequestEvent({ secret: config.secret, event, nowMs: Date.now() });
    const response = await fetch(config.webhookUrl, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ eventId: event.eventId }),
      signal: timeoutSignal(WEBHOOK_TIMEOUT_MS),
    });
    if (response.ok) return { kind: "delivered" };
    const detail = (await response.text()).slice(0, 200);
    return {
      kind: "failed",
      error: `n8n responded ${response.status}: ${detail}`,
      retryable: isRetryableStatus(response.status),
    };
  } catch (error) {
    return {
      kind: "failed",
      error: error instanceof Error ? error.message : String(error),
      retryable: true,
    };
  }
}

export const deliverEvent = internalAction({
  args: { eventId: v.string() },
  returns: v.null(),
  handler: async (ctx, { eventId }): Promise<null> => {
    const claim = await ctx.runMutation(internal.automation.claimDelivery, { eventId });
    if (claim.kind !== "claimed") return null;
    const config = readN8nWebhookConfig();
    const outcome =
      config.kind === "disabled"
        ? { kind: "skipped" as const, reason: config.reason }
        : await postEvent(config, claim.payload);
    await ctx.runMutation(internal.automation.completeDelivery, { eventId, outcome });
    return null;
  },
});

export const sweepOutbox = internalMutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const cutoff = Date.now() - SWEEP_GRACE_MS;
    for (const status of ["pending", "delivering"] as const) {
      const stale = await ctx.db
        .query("outbox")
        .withIndex("by_status_nextAttemptAt", (q) =>
          q.eq("status", status).lt("nextAttemptAt", cutoff),
        )
        .take(50);
      for (const row of stale) {
        if (status === "delivering") {
          await scheduleRetryOrFail(ctx, row, row.lastError ?? "Delivery attempt timed out");
        } else {
          await ctx.scheduler.runAfter(0, internal.automation.deliverEvent, {
            eventId: row.eventId,
          });
        }
      }
    }
    return null;
  },
});

async function upsertActivity(
  ctx: MutationCtx,
  entry: Pick<
    Doc<"automationActivity">,
    "requestId" | "dedupeKey" | "kind" | "status" | "channel" | "summary"
  > & { error?: string },
): Promise<"created" | "updated" | "duplicate"> {
  const existing = await ctx.db
    .query("automationActivity")
    .withIndex("by_dedupeKey", (q) => q.eq("dedupeKey", entry.dedupeKey))
    .unique();
  const updatedAt = Date.now();
  if (existing === null) {
    await ctx.db.insert("automationActivity", {
      requestId: entry.requestId,
      dedupeKey: entry.dedupeKey,
      kind: entry.kind,
      status: entry.status,
      channel: entry.channel,
      summary: entry.summary,
      attempts: 1,
      lastError: entry.error,
      updatedAt,
    });
    return "created";
  }
  if (existing.status === "sent") return "duplicate";
  await ctx.db.patch(existing._id, {
    status: entry.status,
    channel: entry.channel,
    summary: entry.summary,
    attempts: existing.attempts + 1,
    lastError: entry.error,
    updatedAt,
  });
  return "updated";
}

const writeResultValidator = v.union(
  v.object({ status: literals("created", "updated", "duplicate") }),
  v.object({ status: v.literal("rejected"), reason: v.string() }),
);

/** Notification kinds that also show on the loan's automation log. */
const ACTIVITY_FOR_KIND: Partial<Record<NotificationKind, Doc<"automationActivity">["kind"]>> = {
  request: "notification",
  heads_up: "heads_up",
  nudge: "nudge",
  escalation: "escalation",
};

/** Kinds only admins receive. Escalations go to the lender as well. */
const ADMIN_ONLY_KINDS = new Set<NotificationKind>(["summary", "system"]);

export const recordNotification = internalMutation({
  args: { notification: notificationInputValidator },
  returns: writeResultValidator,
  handler: async (ctx, { notification }) => {
    const dedupeKey = clip(notification.dedupeKey, TEXT_LIMITS.dedupeKey);
    const title = clip(notification.title, TEXT_LIMITS.title);
    const body = clip(notification.body, TEXT_LIMITS.body);
    if (!dedupeKey || !title || !body) {
      return { status: "rejected" as const, reason: "dedupeKey, title and body are required" };
    }
    const existing = await ctx.db
      .query("notifications")
      .withIndex("by_dedupeKey", (q) => q.eq("dedupeKey", dedupeKey))
      .unique();
    if (existing !== null) return { status: "duplicate" as const };

    const userId = ctx.db.normalizeId("users", notification.userId);
    const user = userId === null ? null : await ctx.db.get(userId);
    if (user === null) return { status: "rejected" as const, reason: "unknown user" };
    const isAdmin = user.role === "admin";
    if (ADMIN_ONLY_KINDS.has(notification.kind) && !isAdmin) {
      return { status: "rejected" as const, reason: "only admins receive this kind" };
    }

    const requestId = notification.requestId
      ? ctx.db.normalizeId("requests", notification.requestId)
      : null;
    const request = requestId === null ? null : await ctx.db.get(requestId);
    if (notification.requestId && request === null) {
      return { status: "rejected" as const, reason: "unknown request" };
    }
    const party = request === null ? null : partyOf(user, request);
    const adminEscalation = isAdmin && notification.kind === "escalation";
    if (request !== null && party === null && !adminEscalation) {
      return { status: "rejected" as const, reason: "recipient is not part of this request" };
    }

    await ctx.db.insert("notifications", {
      userId: user._id,
      dedupeKey,
      kind: notification.kind,
      title,
      body,
      requestId: request?._id,
    });
    const activityKind = ACTIVITY_FOR_KIND[notification.kind];
    if (request !== null && activityKind !== undefined) {
      const who = party === "lender" ? "Lender" : party === "borrower" ? "Borrower" : "Admin";
      await upsertActivity(ctx, {
        requestId: request._id,
        dedupeKey: `notification:${dedupeKey}`,
        kind: activityKind,
        status: "sent",
        channel: "in_app",
        summary: `${who} notified: ${title}`,
      });
    }
    return { status: "created" as const };
  },
});

const OVERDUE_BATCH = 100;

export const listOverdueLoans = internalQuery({
  args: { asOf: v.string() },
  returns: v.array(overdueLoanValidator),
  handler: async (ctx, { asOf }) => {
    const overdue = await ctx.db
      .query("requests")
      .withIndex("by_status_endDate", (q) => q.eq("status", "approved").lt("endDate", asOf))
      .take(OVERDUE_BATCH);
    const pendingReminder = await Promise.all(
      overdue.map(async (loan) => {
        const reminder = await ctx.db
          .query("automationActivity")
          .withIndex("by_dedupeKey", (q) => q.eq("dedupeKey", reminderKey(loan._id, asOf)))
          .unique();
        return reminder?.status === "sent" ? null : loan;
      }),
    );
    return pendingReminder
      .filter((loan) => loan !== null)
      .map((loan) => {
        const daysOverdue = daysBetween(loan.endDate, asOf);
        return {
          requestId: loan._id,
          borrowerId: loan.borrowerId,
          lenderId: loan.lenderId,
          toolName: loan.toolName,
          endDate: loan.endDate,
          daysOverdue,
          escalate: daysOverdue >= AUTOMATION_RULES.escalateAfterDays,
        };
      });
  },
});

export const recordReminderStatus = internalMutation({
  args: { reminder: reminderStatusInputValidator },
  returns: writeResultValidator,
  handler: async (ctx, { reminder }) => {
    const requestId = ctx.db.normalizeId("requests", reminder.requestId);
    const request = requestId === null ? null : await ctx.db.get(requestId);
    if (request === null) return { status: "rejected" as const, reason: "unknown request" };
    const channel = clip(reminder.channel, TEXT_LIMITS.channel) ?? "unknown";
    const channelLabel = channel.replaceAll("_", "-");
    const error = clip(reminder.error, TEXT_LIMITS.error);
    const status = await upsertActivity(ctx, {
      requestId: request._id,
      dedupeKey: reminderKey(request._id, reminder.asOf),
      kind: "overdue_reminder",
      status: reminder.status,
      channel,
      summary:
        reminder.status === "sent"
          ? `Overdue reminder sent to borrower (${channelLabel})`
          : `Overdue reminder failed (${channelLabel})`,
      error,
    });
    return { status };
  },
});

export const recordWorkflowFailure = internalMutation({
  args: { failure: workflowFailureInputValidator },
  returns: writeResultValidator,
  handler: async (ctx, { failure }) => {
    const executionId = clip(failure.executionId, TEXT_LIMITS.shortField);
    if (!executionId) return { status: "rejected" as const, reason: "executionId is required" };
    const existing = await ctx.db
      .query("automationFailures")
      .withIndex("by_executionId", (q) => q.eq("executionId", executionId))
      .unique();
    if (existing !== null) return { status: "duplicate" as const };
    await ctx.db.insert("automationFailures", {
      executionId,
      workflowId: clip(failure.workflowId, TEXT_LIMITS.shortField),
      workflowName: clip(failure.workflowName, TEXT_LIMITS.shortField) ?? "unknown workflow",
      lastNodeExecuted: clip(failure.lastNodeExecuted, TEXT_LIMITS.shortField),
      message: clip(failure.message, TEXT_LIMITS.failureMessage) ?? "no message",
      mode: clip(failure.mode, TEXT_LIMITS.shortField),
      executionUrl: clip(failure.executionUrl, TEXT_LIMITS.shortField),
    });
    return { status: "created" as const };
  },
});

const MAX_ADMINS = 20;

export const adminIds = internalQuery({
  args: {},
  returns: v.array(v.string()),
  handler: async (ctx) => {
    const admins = await ctx.db
      .query("users")
      .withIndex("by_role", (q) => q.eq("role", "admin"))
      .take(MAX_ADMINS);
    return admins.map((admin) => admin._id);
  },
});

const UPCOMING_BATCH = 200;

/** Approved loans that start or end tomorrow (UTC), for the day-before reminders. */
export const listUpcomingLoans = internalQuery({
  args: { asOf: v.string() },
  returns: v.object({
    tomorrow: v.string(),
    pickups: v.array(upcomingPickupValidator),
    returns: v.array(upcomingReturnValidator),
  }),
  handler: async (ctx, { asOf }) => {
    const tomorrow = addDays(asOf as IsoDate, 1);
    const [starting, ending] = await Promise.all([
      ctx.db
        .query("requests")
        .withIndex("by_status_startDate", (q) => q.eq("status", "approved").eq("startDate", tomorrow))
        .take(UPCOMING_BATCH),
      ctx.db
        .query("requests")
        .withIndex("by_status_endDate", (q) => q.eq("status", "approved").eq("endDate", tomorrow))
        .take(UPCOMING_BATCH),
    ]);
    return {
      tomorrow,
      pickups: starting.map((loan) => ({
        requestId: loan._id,
        lenderId: loan.lenderId,
        borrowerId: loan.borrowerId,
        toolName: loan.toolName,
        startDate: loan.startDate,
        endDate: loan.endDate,
      })),
      returns: ending.map((loan) => ({
        requestId: loan._id,
        borrowerId: loan.borrowerId,
        toolName: loan.toolName,
        endDate: loan.endDate,
      })),
    };
  },
});

const STALE_BATCH = 100;
const HOUR_MS = 60 * 60 * 1000;

export function nudgeKey(requestId: string): string {
  return `nudge:${requestId}`;
}

/**
 * Closes pending requests whose start date has passed (with a day of slack
 * for time zones), and lists the ones that have waited long enough for a
 * nudge to the lender. Expiring notifies the borrower through the outbox.
 */
export const processStaleRequests = internalMutation({
  args: { asOf: v.string(), nowMs: v.number() },
  returns: v.object({ expired: v.number(), nudges: v.array(staleNudgeValidator) }),
  handler: async (ctx, { asOf, nowMs }) => {
    const cutoff = addDays(asOf as IsoDate, -1);
    const expiredRequests = await ctx.db
      .query("requests")
      .withIndex("by_status_startDate", (q) => q.eq("status", "pending").lt("startDate", cutoff))
      .take(STALE_BATCH);
    for (const request of expiredRequests) {
      await closePendingRequest(ctx, request, "expired");
    }

    const waitingSince = nowMs - AUTOMATION_RULES.nudgeAfterHours * HOUR_MS;
    const pending = await ctx.db
      .query("requests")
      .withIndex("by_status_startDate", (q) => q.eq("status", "pending").gte("startDate", cutoff))
      .take(STALE_BATCH * 5);
    const waiting = pending.filter((request) => request._creationTime <= waitingSince);
    const nudges = [];
    for (const request of waiting.slice(0, STALE_BATCH)) {
      const alreadyNudged = await ctx.db
        .query("notifications")
        .withIndex("by_dedupeKey", (q) => q.eq("dedupeKey", nudgeKey(request._id)))
        .unique();
      if (alreadyNudged !== null) continue;
      nudges.push({
        requestId: request._id,
        lenderId: request.lenderId,
        toolName: request.toolName,
        startDate: request.startDate,
        endDate: request.endDate,
        waitingHours: Math.round((nowMs - request._creationTime) / HOUR_MS),
      });
    }
    return { expired: expiredRequests.length, nudges };
  },
});

const DAY_MS = 24 * HOUR_MS;
const SUMMARY_SCAN = 2000;

export const weeklySummary = internalQuery({
  args: { nowMs: v.number() },
  returns: v.object({
    from: v.string(),
    to: v.string(),
    adminIds: v.array(v.string()),
    stats: weeklyStatsValidator,
    quietWorkflows: v.array(quietWorkflowValidator),
  }),
  handler: async (ctx, { nowMs }) => {
    const since = nowMs - 7 * DAY_MS;
    const today = toIsoDate(nowMs);
    const [users, tools, requests, overdue, failed, failures, admins, suggestions] = await Promise.all([
      ctx.db.query("users").order("desc").take(SUMMARY_SCAN),
      ctx.db.query("tools").order("desc").take(SUMMARY_SCAN),
      ctx.db.query("requests").order("desc").take(SUMMARY_SCAN),
      ctx.db
        .query("requests")
        .withIndex("by_status_endDate", (q) => q.eq("status", "approved").lt("endDate", today))
        .take(SUMMARY_SCAN),
      ctx.db
        .query("outbox")
        .withIndex("by_status_nextAttemptAt", (q) => q.eq("status", "failed"))
        .take(SUMMARY_SCAN),
      ctx.db.query("automationFailures").order("desc").take(SUMMARY_SCAN),
      ctx.db
        .query("users")
        .withIndex("by_role", (q) => q.eq("role", "admin"))
        .take(MAX_ADMINS),
      trustedSuggestions(ctx),
    ]);
    const recent = <T extends { _creationTime: number }>(rows: T[]) =>
      rows.filter((row) => row._creationTime >= since).length;
    const decidedRecently = (request: Doc<"requests">) => (request.decidedAt ?? 0) >= since;
    return {
      from: toIsoDate(since),
      to: today,
      adminIds: admins.map((admin) => admin._id),
      stats: {
        newMembers: recent(users.filter((user) => user.demo !== true)),
        newListings: recent(tools),
        newRequests: recent(requests),
        approved: requests.filter(
          (request) =>
            decidedRecently(request) &&
            (request.status === "approved" || request.status === "returned"),
        ).length,
        returned: requests.filter((request) => (request.returnedAt ?? 0) >= since).length,
        expired: requests.filter(
          (request) => decidedRecently(request) && request.closeReason === "expired",
        ).length,
        overdueNow: overdue.length,
        failedDeliveries: failed.length,
        workflowFailures: recent(failures),
        trustedSuggestions: suggestions.length,
      },
      quietWorkflows: await quietWorkflows(ctx, nowMs),
    };
  },
});

async function quietWorkflows(ctx: QueryCtx, nowMs: number) {
  const quiet = [];
  for (const [purpose, expectation] of Object.entries(HEARTBEAT_EXPECTATIONS)) {
    if (expectation === undefined) continue;
    const beat = await ctx.db
      .query("automationHeartbeats")
      .withIndex("by_purpose", (q) => q.eq("purpose", purpose))
      .unique();
    const lastSeenAt = beat?.lastSeenAt ?? null;
    if (lastSeenAt === null || nowMs - lastSeenAt > expectation.maxSilenceHours * HOUR_MS) {
      quiet.push({ purpose, label: expectation.label, lastSeenAt });
    }
  }
  return quiet;
}

/** The address to email, only for members who switched email on. */
export const lookupEmailRecipient = internalQuery({
  args: { userId: v.string() },
  returns: v.union(v.object({ email: v.string() }), v.null()),
  handler: async (ctx, { userId }) => {
    const id = ctx.db.normalizeId("users", userId);
    const user = id === null ? null : await ctx.db.get(id);
    return user?.email ? { email: user.email } : null;
  },
});

export const touchHeartbeat = internalMutation({
  args: { purpose: v.string() },
  returns: v.null(),
  handler: async (ctx, { purpose }) => {
    const beat = await ctx.db
      .query("automationHeartbeats")
      .withIndex("by_purpose", (q) => q.eq("purpose", purpose))
      .unique();
    const lastSeenAt = Date.now();
    if (beat === null) await ctx.db.insert("automationHeartbeats", { purpose, lastSeenAt });
    else await ctx.db.patch(beat._id, { lastSeenAt });
    return null;
  },
});

/**
 * Hourly. n8n can't report that it stopped running, so Convex notices: when a
 * scheduled workflow that ran before has been silent too long, admins get an
 * in-app alert, once per silence.
 */
export const checkHeartbeats = internalMutation({
  args: {},
  returns: v.number(),
  handler: async (ctx) => {
    if (readAutomationApiSecret() === null) return 0;
    const nowMs = Date.now();
    const quiet = (await quietWorkflows(ctx, nowMs)).filter((entry) => entry.lastSeenAt !== null);
    if (quiet.length === 0) return 0;
    const admins = await ctx.db
      .query("users")
      .withIndex("by_role", (q) => q.eq("role", "admin"))
      .take(MAX_ADMINS);
    let sent = 0;
    for (const entry of quiet) {
      for (const admin of admins) {
        const dedupeKey = `quiet:${entry.purpose}:${entry.lastSeenAt}:${admin._id}`;
        const existing = await ctx.db
          .query("notifications")
          .withIndex("by_dedupeKey", (q) => q.eq("dedupeKey", dedupeKey))
          .unique();
        if (existing !== null) continue;
        const hours = Math.floor((nowMs - (entry.lastSeenAt ?? nowMs)) / HOUR_MS);
        await ctx.db.insert("notifications", {
          userId: admin._id,
          dedupeKey,
          kind: "system",
          title: `n8n hasn't run “${entry.label}”`,
          body: `The last run reached LendLoop ${hours} hours ago. Check the workflow and the n8n service.`,
        });
        sent += 1;
      }
    }
    return sent;
  },
});

export type { AutomationPurpose };
