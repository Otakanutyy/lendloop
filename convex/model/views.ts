import { v, type Infer } from "convex/values";
import type { Doc, Id } from "../_generated/dataModel";
import type { QueryCtx } from "../_generated/server";
import { addDays, type IsoDate } from "./dates";
import {
  LIMITS,
  categoryValidator,
  closeReasonValidator,
  conditionValidator,
  requestStatusValidator,
} from "./domain";
import { activityKindValidator, activityStatusValidator } from "./events";
import { isOverdue } from "./loans";
import { ratingOf } from "./ratings";

export const availabilityValidator = v.union(
  v.object({
    kind: v.literal("available"),
    nextBookingStart: v.union(v.string(), v.null()),
  }),
  v.object({ kind: v.literal("on_loan"), until: v.string(), overdue: v.boolean() }),
);

export const ratingSummaryValidator = v.union(
  v.object({ average: v.number(), count: v.number() }),
  v.null(),
);

export const personValidator = v.object({
  _id: v.id("users"),
  name: v.string(),
  trustedLender: v.boolean(),
  rating: ratingSummaryValidator,
});
export type Person = Infer<typeof personValidator>;

export const photoViewValidator = v.union(
  v.object({
    url: v.string(),
    alt: v.string(),
    /** Set for Unsplash photos, which must credit the photographer. */
    credit: v.union(v.object({ name: v.string(), profileUrl: v.string(), photoUrl: v.string() }), v.null()),
  }),
  v.null(),
);
export type PhotoView = Infer<typeof photoViewValidator>;

export const toolFieldsValidator = {
  _id: v.id("tools"),
  _creationTime: v.number(),
  name: v.string(),
  category: categoryValidator,
  condition: conditionValidator,
  description: v.string(),
  photo: photoViewValidator,
  areaName: v.union(v.string(), v.null()),
};

/** Resolves a tool's photo to a URL the browser can load. */
export async function photoView(ctx: QueryCtx, tool: Doc<"tools">): Promise<PhotoView> {
  if (tool.photo === undefined) return null;
  if (tool.photo.kind === "stock") {
    return { url: tool.photo.url, alt: tool.photo.alt, credit: tool.photo.credit };
  }
  const url = await ctx.storage.getUrl(tool.photo.storageId);
  return url === null ? null : { url, alt: `Photo of ${tool.name}`, credit: null };
}

/** Looks up neighborhood names for a set of tools, one read per distinct area. */
export async function loadAreaNames(
  ctx: QueryCtx,
  tools: ReadonlyArray<Doc<"tools">>,
): Promise<Map<Id<"areas">, string>> {
  const ids = [...new Set(tools.flatMap((tool) => (tool.areaId ? [tool.areaId] : [])))];
  const areas = await Promise.all(ids.map((id) => ctx.db.get(id)));
  const names = new Map<Id<"areas">, string>();
  areas.forEach((area) => {
    if (area) names.set(area._id, area.name);
  });
  return names;
}

export const activityValidator = v.object({
  kind: activityKindValidator,
  status: activityStatusValidator,
  channel: v.string(),
  summary: v.string(),
  attempts: v.number(),
  updatedAt: v.number(),
});

export const requestViewValidator = v.object({
  _id: v.id("requests"),
  _creationTime: v.number(),
  toolId: v.id("tools"),
  toolName: v.string(),
  startDate: v.string(),
  endDate: v.string(),
  message: v.optional(v.string()),
  status: requestStatusValidator,
  closeReason: v.optional(closeReasonValidator),
  decidedAt: v.optional(v.number()),
  returnedAt: v.optional(v.number()),
  overdue: v.boolean(),
  lender: personValidator,
  borrower: personValidator,
  activity: v.array(activityValidator),
  /** Stars the viewer gave the other side, once the tool is back. */
  myRating: v.union(v.number(), v.null()),
  canRate: v.boolean(),
  messageCount: v.number(),
  /** Pending, but the start date has passed: only Decline makes sense. */
  expired: v.boolean(),
});
export type RequestView = Infer<typeof requestViewValidator>;

const UNKNOWN_PERSON_NAME = "Former member";

export async function loadPeople(
  ctx: QueryCtx,
  ids: Iterable<Id<"users">>,
): Promise<Map<Id<"users">, Person>> {
  const unique = [...new Set(ids)];
  const [users, ratings] = await Promise.all([
    Promise.all(unique.map((id) => ctx.db.get(id))),
    Promise.all(unique.map((id) => ratingOf(ctx, id))),
  ]);
  const people = new Map<Id<"users">, Person>();
  unique.forEach((id, index) => {
    const user = users[index];
    people.set(id, {
      _id: id,
      name: user?.name ?? UNKNOWN_PERSON_NAME,
      trustedLender: user?.trustedLender ?? false,
      rating: ratings[index],
    });
  });
  return people;
}

export function personFrom(people: Map<Id<"users">, Person>, id: Id<"users">): Person {
  return people.get(id) ?? { _id: id, name: UNKNOWN_PERSON_NAME, trustedLender: false, rating: null };
}

const ACTIVITY_PER_REQUEST = 5;

export async function toRequestViews(
  ctx: QueryCtx,
  requests: ReadonlyArray<Doc<"requests">>,
  today: IsoDate,
  viewerId: Id<"users">,
): Promise<RequestView[]> {
  const expiryCutoff = addDays(today, -1);
  const people = await loadPeople(
    ctx,
    requests.flatMap((request) => [request.lenderId, request.borrowerId]),
  );
  return await Promise.all(
    requests.map(async (request) => {
      const isParty = request.lenderId === viewerId || request.borrowerId === viewerId;
      const [activity, messages, myRating] = await Promise.all([
        ctx.db
          .query("automationActivity")
          .withIndex("by_request", (q) => q.eq("requestId", request._id))
          .order("desc")
          .take(ACTIVITY_PER_REQUEST),
        ctx.db
          .query("messages")
          .withIndex("by_request", (q) => q.eq("requestId", request._id))
          .take(LIMITS.messagesPerRequest),
        isParty
          ? ctx.db
              .query("ratings")
              .withIndex("by_request_rater", (q) =>
                q.eq("requestId", request._id).eq("raterId", viewerId),
              )
              .unique()
          : null,
      ]);
      return {
        _id: request._id,
        _creationTime: request._creationTime,
        toolId: request.toolId,
        toolName: request.toolName,
        startDate: request.startDate,
        endDate: request.endDate,
        message: request.message,
        status: request.status,
        closeReason: request.closeReason,
        decidedAt: request.decidedAt,
        returnedAt: request.returnedAt,
        overdue: isOverdue(request, today),
        lender: personFrom(people, request.lenderId),
        borrower: personFrom(people, request.borrowerId),
        activity: activity
          .sort((a, b) => b.updatedAt - a.updatedAt)
          .map((entry) => ({
            kind: entry.kind,
            status: entry.status,
            channel: entry.channel,
            summary: entry.summary,
            attempts: entry.attempts,
            updatedAt: entry.updatedAt,
          })),
        myRating: myRating?.stars ?? null,
        canRate: isParty && request.status === "returned",
        messageCount: messages.length,
        expired: request.status === "pending" && request.startDate < expiryCutoff,
      };
    }),
  );
}
