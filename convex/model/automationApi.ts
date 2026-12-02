import { v, type Infer } from "convex/values";
import { activityStatusValidator, notificationKindValidator } from "./events";

const optionalText = v.optional(v.union(v.string(), v.null()));

export const AUTOMATION_PURPOSES = {
  notification: "notification.deliver",
  overdueList: "overdue.list",
  reminderStatus: "reminder.status",
  workflowFailure: "workflow.failure",
  upcomingList: "upcoming.list",
  staleProcess: "stale.process",
  weeklySummary: "summary.weekly",
  emailLookup: "email.lookup",
} as const;
export type AutomationPurpose = (typeof AUTOMATION_PURPOSES)[keyof typeof AUTOMATION_PURPOSES];

/**
 * How often each scheduled workflow calls Convex, with slack. If a purpose
 * hasn't been seen for longer than this, admins get an alert.
 */
export const HEARTBEAT_EXPECTATIONS: Partial<Record<AutomationPurpose, { label: string; maxSilenceHours: number }>> = {
  "overdue.list": { label: "Overdue reminders", maxSilenceHours: 26 },
  "upcoming.list": { label: "Upcoming loan reminders", maxSilenceHours: 26 },
  "stale.process": { label: "Stale requests", maxSilenceHours: 8 },
  "summary.weekly": { label: "Weekly admin summary", maxSilenceHours: 7 * 24 + 2 },
};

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
  lenderId: v.string(),
  toolName: v.string(),
  endDate: v.string(),
  daysOverdue: v.number(),
  /** True from the 7th day overdue: n8n also tells the lender and the admins, once. */
  escalate: v.boolean(),
});

export const upcomingPickupValidator = v.object({
  requestId: v.string(),
  lenderId: v.string(),
  borrowerId: v.string(),
  toolName: v.string(),
  startDate: v.string(),
  endDate: v.string(),
});

export const upcomingReturnValidator = v.object({
  requestId: v.string(),
  borrowerId: v.string(),
  toolName: v.string(),
  endDate: v.string(),
});

export const staleNudgeValidator = v.object({
  requestId: v.string(),
  lenderId: v.string(),
  toolName: v.string(),
  startDate: v.string(),
  endDate: v.string(),
  waitingHours: v.number(),
});

export const weeklyStatsValidator = v.object({
  newMembers: v.number(),
  newListings: v.number(),
  newRequests: v.number(),
  approved: v.number(),
  returned: v.number(),
  expired: v.number(),
  overdueNow: v.number(),
  failedDeliveries: v.number(),
  workflowFailures: v.number(),
  trustedSuggestions: v.number(),
});

export const quietWorkflowValidator = v.object({
  purpose: v.string(),
  label: v.string(),
  lastSeenAt: v.union(v.number(), v.null()),
});

export const emailLookupInputValidator = v.object({ userId: v.string() });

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
