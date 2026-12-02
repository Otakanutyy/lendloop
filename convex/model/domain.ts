import { literals } from "convex-helpers/validators";
import type { Infer } from "convex/values";

export const CATEGORIES = [
  "power_tools",
  "hand_tools",
  "garden",
  "kitchen",
  "camping",
  "cleaning",
  "ladders",
  "other",
] as const;
export const categoryValidator = literals(...CATEGORIES);
export type Category = Infer<typeof categoryValidator>;

export const CATEGORY_LABELS: Record<Category, string> = {
  power_tools: "Power tools",
  hand_tools: "Hand tools",
  garden: "Garden",
  kitchen: "Kitchen",
  camping: "Camping",
  cleaning: "Cleaning",
  ladders: "Ladders",
  other: "Other",
};

export const CONDITIONS = ["like_new", "good", "fair", "worn"] as const;
export const conditionValidator = literals(...CONDITIONS);
export type Condition = Infer<typeof conditionValidator>;

export const CONDITION_LABELS: Record<Condition, string> = {
  like_new: "Like new",
  good: "Good",
  fair: "Fair",
  worn: "Well used",
};

export const ROLES = ["user", "admin"] as const;
export const roleValidator = literals(...ROLES);
export type Role = Infer<typeof roleValidator>;

export const TOOL_STATUSES = ["active", "removed"] as const;
export const toolStatusValidator = literals(...TOOL_STATUSES);

export const REQUEST_STATUSES = [
  "pending",
  "approved",
  "declined",
  "cancelled",
  "returned",
] as const;
export const requestStatusValidator = literals(...REQUEST_STATUSES);
export type RequestStatus = Infer<typeof requestStatusValidator>;

export const CLOSE_REASONS = [
  "declined_by_lender",
  "overlaps_approved_loan",
  "listing_removed",
  "expired",
] as const;
export const closeReasonValidator = literals(...CLOSE_REASONS);
export type CloseReason = Infer<typeof closeReasonValidator>;

export type Party = "lender" | "borrower";

export const TRANSITIONS = {
  approve: { from: "pending", to: "approved", by: "lender", notify: "borrower" },
  decline: { from: "pending", to: "declined", by: "lender", notify: "borrower" },
  cancel: { from: "pending", to: "cancelled", by: "borrower", notify: "lender" },
  markReturned: { from: "approved", to: "returned", by: "lender", notify: "borrower" },
} as const satisfies Record<
  string,
  { from: RequestStatus; to: RequestStatus; by: Party; notify: Party }
>;
export type RequestAction = keyof typeof TRANSITIONS;

export const LIMITS = {
  toolNameMax: 80,
  toolDescriptionMax: 500,
  requestMessageMax: 280,
  displayNameMax: 60,
  maxLoanDays: 30,
  maxDaysAhead: 180,
  maxActiveListingsPerUser: 50,
  maxPendingRequestsPerUser: 20,
  listPageSize: 200,
  messageMax: 500,
  messagesPerRequest: 200,
  areaNameMax: 40,
  maxAreas: 50,
  photoMaxBytes: 5 * 1024 * 1024,
} as const;

/** Timing rules the automations follow. */
export const AUTOMATION_RULES = {
  /** A pending request gets one nudge to the lender after this long. */
  nudgeAfterHours: 48,
  /** Overdue loans are escalated to the lender and admins after this many days. */
  escalateAfterDays: 7,
} as const;

export const RATING_MIN = 1;
export const RATING_MAX = 5;

/** Ratings that suggest a lender for Trusted Lender. */
export const TRUSTED_SUGGESTION = { minRatings: 3, minAverage: 4.5 } as const;
