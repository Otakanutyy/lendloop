import { v, type Infer } from "convex/values";
import { activityStatusValidator, notificationKindValidator } from "./events";

const optionalText = v.optional(v.union(v.string(), v.null()));

export const AUTOMATION_PURPOSES = {
  notification: "notification.deliver",
  overdueList: "overdue.list",
  reminderStatus: "reminder.status",
  workflowFailure: "workflow.failure",
} as const;

export const notificationInputValidator = v.object({
  dedupeKey: v.string(),
  userId: v.string(),
  kind: notificationKindValidator,
  title: v.string(),
  body: v.string(),
  requestId: optionalText,
});
export type NotificationInput = Infer<typeof notificationInputValidator>;

export const reminderStatusInputValidator = v.object({
  requestId: v.string(),
  asOf: v.string(),
  status: activityStatusValidator,
  channel: v.string(),
  error: optionalText,
});
export type ReminderStatusInput = Infer<typeof reminderStatusInputValidator>;

export const workflowFailureInputValidator = v.object({
  executionId: v.string(),
  workflowId: optionalText,
  workflowName: v.string(),
  lastNodeExecuted: optionalText,
  message: v.string(),
  mode: optionalText,
  executionUrl: optionalText,
});
export type WorkflowFailureInput = Infer<typeof workflowFailureInputValidator>;

export const overdueLoanValidator = v.object({
  requestId: v.string(),
  borrowerId: v.string(),
  toolName: v.string(),
  endDate: v.string(),
  daysOverdue: v.number(),
});

export const TEXT_LIMITS = {
  dedupeKey: 200,
  title: 120,
  body: 600,
  channel: 40,
  error: 500,
  failureMessage: 1000,
  shortField: 200,
} as const;

export function clip(value: string | null | undefined, max: number): string | undefined {
  if (value === null || value === undefined) return undefined;
  const trimmed = value.trim();
  return trimmed.length === 0 ? undefined : trimmed.slice(0, max);
}

export function reminderKey(requestId: string, asOf: string): string {
  return `reminder:${requestId}:${asOf}`;
}
