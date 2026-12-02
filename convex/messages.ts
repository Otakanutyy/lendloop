import { v } from "convex/values";
import type { Doc } from "./_generated/dataModel";
import { userMutation, userQuery } from "./model/auth";
import { LIMITS } from "./model/domain";
import { appError } from "./model/errors";
import { enqueueMessageEvent } from "./model/outbox";
import { canViewRequest, partyOf } from "./model/permissions";
import { requiredText } from "./model/validation";
import { loadPeople, personFrom, personValidator } from "./model/views";

/** Conversations stay open while a loan is being arranged and for its return. */
const OPEN_STATUSES = new Set<Doc<"requests">["status"]>(["pending", "approved", "returned"]);

const messageViewValidator = v.object({
  _id: v.id("messages"),
  _creationTime: v.number(),
  author: personValidator,
  body: v.string(),
  mine: v.boolean(),
});

export const list = userQuery({
  args: { requestId: v.id("requests") },
  returns: v.object({
    messages: v.array(messageViewValidator),
    canSend: v.boolean(),
  }),
  handler: async (ctx, { requestId }) => {
    const request = await ctx.db.get(requestId);
    if (request === null || !canViewRequest(ctx.viewer, request)) {
      throw appError("NOT_FOUND", "Request not found.");
    }
    const messages = await ctx.db
      .query("messages")
      .withIndex("by_request", (q) => q.eq("requestId", requestId))
      .take(LIMITS.messagesPerRequest);
    const people = await loadPeople(
      ctx,
      messages.map((message) => message.authorId),
    );
    return {
      messages: messages.map((message) => ({
        _id: message._id,
        _creationTime: message._creationTime,
        author: personFrom(people, message.authorId),
        body: message.body,
        mine: message.authorId === ctx.viewer._id,
      })),
      canSend: partyOf(ctx.viewer, request) !== null && OPEN_STATUSES.has(request.status),
    };
  },
});

export const send = userMutation({
  args: { requestId: v.id("requests"), body: v.string() },
  returns: v.id("messages"),
  handler: async (ctx, { requestId, body }) => {
    const request = await ctx.db.get(requestId);
    if (request === null) throw appError("NOT_FOUND", "Request not found.");
    const party = partyOf(ctx.viewer, request);
    if (party === null) {
      throw appError("FORBIDDEN", "Only the lender and the borrower can message about a loan.");
    }
    if (!OPEN_STATUSES.has(request.status)) {
      throw appError("CONFLICT", "This request is closed, so messages are off.");
    }
    const text = requiredText(body, "Message", LIMITS.messageMax);
    const existing = await ctx.db
      .query("messages")
      .withIndex("by_request", (q) => q.eq("requestId", requestId))
      .take(LIMITS.messagesPerRequest);
    if (existing.length >= LIMITS.messagesPerRequest) {
      throw appError("LIMIT_REACHED", "This conversation is full.");
    }
    const messageId = await ctx.db.insert("messages", {
      requestId,
      authorId: ctx.viewer._id,
      body: text,
    });
    await enqueueMessageEvent(ctx, {
      request,
      messageId,
      recipient: party === "lender" ? "borrower" : "lender",
    });
    return messageId;
  },
});
