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
  TEXT_LIMITS,
  clip,
  notificationInputValidator,
  reminderKey,
  overdueLoanValidator,
  reminderStatusInputValidator,
  workflowFailureInputValidator,
} from "./model/automationApi";
import { readN8nWebhookConfig } from "./model/config";
import { daysBetween } from "./model/dates";
import { requestEventPayloadValidator, type RequestEventPayload } from "./model/events";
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

    const requestId = notification.requestId
      ? ctx.db.normalizeId("requests", notification.requestId)
      : null;
    const request = requestId === null ? null : await ctx.db.get(requestId);
    if (notification.requestId && request === null) {
      return { status: "rejected" as const, reason: "unknown request" };
    }
    const party = request === null ? null : partyOf(user, request);
    if (request !== null && party === null) {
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
    if (request !== null && party !== null && notification.kind === "request") {
      await upsertActivity(ctx, {
        requestId: request._id,
        dedupeKey: `notification:${dedupeKey}`,
        kind: "notification",
        status: "sent",
        channel: "in_app",
        summary: `${party === "lender" ? "Lender" : "Borrower"} notified: ${title}`,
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
      .map((loan) => ({
        requestId: loan._id,
        borrowerId: loan.borrowerId,
        toolName: loan.toolName,
        endDate: loan.endDate,
        daysOverdue: daysBetween(loan.endDate, asOf),
      }));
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
