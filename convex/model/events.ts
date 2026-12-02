import { literals } from "convex-helpers/validators";
import { v, type Infer } from "convex/values";
import { closeReasonValidator, requestStatusValidator } from "./domain";

export const requestEventTypeValidator = literals(
  "request.created",
  "request.status_changed",
  "request.message",
);

export const requestEventPayloadValidator = v.object({
  eventId: v.string(),
  type: requestEventTypeValidator,
  occurredAt: v.string(),
  request: v.object({
    id: v.string(),
    status: requestStatusValidator,
    previousStatus: v.union(requestStatusValidator, v.null()),
    closeReason: v.union(closeReasonValidator, v.null()),
    toolName: v.string(),
    startDate: v.string(),
    endDate: v.string(),
  }),
  recipient: v.object({
    userId: v.string(),
    party: literals("lender", "borrower"),
  }),
});
export type RequestEventPayload = Infer<typeof requestEventPayloadValidator>;

export const outboxStatusValidator = literals(
  "pending",
  "delivering",
  "delivered",
  "failed",
  "skipped",
);
export type OutboxStatus = Infer<typeof outboxStatusValidator>;

export const activityKindValidator = literals(
  "notification",
  "overdue_reminder",
  "heads_up",
  "nudge",
  "escalation",
);
export const activityStatusValidator = literals("sent", "failed");

/**
 * request: a request was created or changed status. reminder: the loan is overdue.
 * heads_up: pick-up or return is tomorrow. nudge: a request has waited too long
 * for the lender. message: a new message on a request. escalation: a loan is long
 * overdue (lender and admins). summary: the weekly admin summary. system: an alert
 * Convex raises itself, for example when n8n has gone quiet.
 */
export const NOTIFICATION_KINDS = [
  "request",
  "reminder",
  "heads_up",
  "nudge",
  "message",
  "escalation",
  "summary",
  "system",
] as const;
export const notificationKindValidator = literals(...NOTIFICATION_KINDS);
export type NotificationKind = Infer<typeof notificationKindValidator>;
