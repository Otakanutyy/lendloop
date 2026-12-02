import { literals } from "convex-helpers/validators";
import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";
import {
  categoryValidator,
  closeReasonValidator,
  conditionValidator,
  requestStatusValidator,
  roleValidator,
  toolStatusValidator,
} from "./model/domain";
import {
  activityKindValidator,
  activityStatusValidator,
  notificationKindValidator,
  outboxStatusValidator,
  requestEventPayloadValidator,
} from "./model/events";

/** A listing photo: uploaded to Convex storage, or a credited Unsplash photo (demo data). */
export const photoValidator = v.union(
  v.object({ kind: v.literal("upload"), storageId: v.id("_storage") }),
  v.object({
    kind: v.literal("stock"),
    url: v.string(),
    alt: v.string(),
    credit: v.object({ name: v.string(), profileUrl: v.string(), photoUrl: v.string() }),
  }),
);

export default defineSchema({
  users: defineTable({
    tokenIdentifier: v.string(),
    name: v.string(),
    role: roleValidator,
    trustedLender: v.boolean(),
    areaId: v.optional(v.id("areas")),
    /** Stored only while email notifications are switched on. */
    email: v.optional(v.string()),
    demo: v.optional(v.boolean()),
  })
    .index("by_tokenIdentifier", ["tokenIdentifier"])
    .index("by_role", ["role"]),

  areas: defineTable({
    name: v.string(),
    slug: v.string(),
  }).index("by_slug", ["slug"]),

  tools: defineTable({
    ownerId: v.id("users"),
    name: v.string(),
    category: categoryValidator,
    condition: conditionValidator,
    description: v.string(),
    status: toolStatusValidator,
    removedAt: v.optional(v.number()),
    removedBy: v.optional(v.id("users")),
    photo: v.optional(photoValidator),
    /** Copied from the owner, so a neighborhood's tools can be listed with one index. */
    areaId: v.optional(v.id("areas")),
  })
    .index("by_status", ["status"])
    .index("by_status_category", ["status", "category"])
    .index("by_status_area", ["status", "areaId"])
    .index("by_owner_status", ["ownerId", "status"]),

  requests: defineTable({
    toolId: v.id("tools"),
    toolName: v.string(),
    lenderId: v.id("users"),
    borrowerId: v.id("users"),
    startDate: v.string(),
    endDate: v.string(),
    message: v.optional(v.string()),
    status: requestStatusValidator,
    closeReason: v.optional(closeReasonValidator),
    decidedAt: v.optional(v.number()),
    returnedAt: v.optional(v.number()),
  })
    .index("by_tool_status", ["toolId", "status"])
    .index("by_lender", ["lenderId"])
    .index("by_borrower", ["borrowerId"])
    .index("by_borrower_status", ["borrowerId", "status"])
    .index("by_status_endDate", ["status", "endDate"])
    .index("by_status_startDate", ["status", "startDate"]),

  messages: defineTable({
    requestId: v.id("requests"),
    authorId: v.id("users"),
    body: v.string(),
  }).index("by_request", ["requestId"]),

  ratings: defineTable({
    requestId: v.id("requests"),
    raterId: v.id("users"),
    rateeId: v.id("users"),
    /** The role the rated person had in this loan. */
    rateeRole: literals("lender", "borrower"),
    stars: v.number(),
  })
    .index("by_request_rater", ["requestId", "raterId"])
    .index("by_ratee", ["rateeId"]),

  notifications: defineTable({
    userId: v.id("users"),
    dedupeKey: v.string(),
    kind: notificationKindValidator,
    title: v.string(),
    body: v.string(),
    requestId: v.optional(v.id("requests")),
    readAt: v.optional(v.number()),
  })
    .index("by_user", ["userId"])
    .index("by_user_readAt", ["userId", "readAt"])
    .index("by_dedupeKey", ["dedupeKey"]),

  automationActivity: defineTable({
    requestId: v.id("requests"),
    dedupeKey: v.string(),
    kind: activityKindValidator,
    status: activityStatusValidator,
    channel: v.string(),
    summary: v.string(),
    attempts: v.number(),
    lastError: v.optional(v.string()),
    updatedAt: v.number(),
  })
    .index("by_dedupeKey", ["dedupeKey"])
    .index("by_request", ["requestId"]),

  outbox: defineTable({
    eventId: v.string(),
    requestId: v.id("requests"),
    payload: requestEventPayloadValidator,
    status: outboxStatusValidator,
    attempts: v.number(),
    nextAttemptAt: v.number(),
    lastError: v.optional(v.string()),
    deliveredAt: v.optional(v.number()),
  })
    .index("by_eventId", ["eventId"])
    .index("by_status_nextAttemptAt", ["status", "nextAttemptAt"])
    .index("by_request", ["requestId"]),

  automationFailures: defineTable({
    executionId: v.string(),
    workflowId: v.optional(v.string()),
    workflowName: v.string(),
    lastNodeExecuted: v.optional(v.string()),
    message: v.string(),
    mode: v.optional(v.string()),
    executionUrl: v.optional(v.string()),
  }).index("by_executionId", ["executionId"]),

  /** When each signed n8n call last succeeded, to notice a workflow that stopped running. */
  automationHeartbeats: defineTable({
    purpose: v.string(),
    lastSeenAt: v.number(),
  }).index("by_purpose", ["purpose"]),

  auditLog: defineTable({
    actorId: v.union(v.id("users"), v.null()),
    action: literals(
      "tool.removed",
      "user.trusted_lender_set",
      "user.role_set",
      "delivery.retried",
      "area.created",
      "demo.seeded",
    ),
    targetId: v.string(),
    detail: v.string(),
  }),
});
