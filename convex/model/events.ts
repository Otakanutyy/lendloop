import { literals } from "convex-helpers/validators";
import { v, type Infer } from "convex/values";
import { closeReasonValidator, requestStatusValidator } from "./domain";

export const requestEventTypeValidator = literals(
  "request.created",
  "request.status_changed",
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

export const activityKindValidator = literals("notification", "overdue_reminder");
export const activityStatusValidator = literals("sent", "failed");
export const notificationKindValidator = literals("request", "reminder");
