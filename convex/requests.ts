import { v } from "convex/values";
import type { Id } from "./_generated/dataModel";
import type { MutationCtx } from "./_generated/server";
import { userMutation, userQuery, type Viewer } from "./model/auth";
import { addDays, rangesOverlap, todayUtc } from "./model/dates";
import { LIMITS, TRANSITIONS, type RequestAction } from "./model/domain";
import { appError } from "./model/errors";
import { approvedLoansForTool, findOverlap } from "./model/loans";
import { enqueueRequestEvent } from "./model/outbox";
import { checkTransition } from "./model/permissions";
import { closePendingRequest, moveRequest } from "./model/requestLifecycle";
import { optionalText, parseIsoDate, parseLoanRange } from "./model/validation";
import { requestViewValidator, toRequestViews } from "./model/views";

export const create = userMutation({
  args: {
    toolId: v.id("tools"),
    startDate: v.string(),
    endDate: v.string(),
    message: v.optional(v.string()),
  },
  returns: v.id("requests"),
  handler: async (ctx, args) => {
    const tool = await ctx.db.get(args.toolId);
    if (tool === null || tool.status !== "active") {
      throw appError("NOT_FOUND", "This tool is no longer listed.");
    }
    if (tool.ownerId === ctx.viewer._id) {
      throw appError("INVALID_INPUT", "You can't borrow your own tool.");
    }
    const range = parseLoanRange(args, Date.now());
    const message = optionalText(args.message, "Message", LIMITS.requestMessageMax);

    const myPending = await ctx.db
      .query("requests")
      .withIndex("by_borrower_status", (q) =>
        q.eq("borrowerId", ctx.viewer._id).eq("status", "pending"),
      )
      .take(LIMITS.maxPendingRequestsPerUser);
    if (myPending.some((request) => request.toolId === tool._id)) {
      throw appError("CONFLICT", "You already have a pending request for this tool.");
    }
    if (myPending.length >= LIMITS.maxPendingRequestsPerUser) {
      throw appError(
        "LIMIT_REACHED",
        `You can have up to ${LIMITS.maxPendingRequestsPerUser} pending requests.`,
      );
    }
    const clash = findOverlap(await approvedLoansForTool(ctx, tool._id), range);
    if (clash) {
      throw appError(
        "CONFLICT",
        `This tool is already booked from ${clash.startDate} to ${clash.endDate}.`,
      );
    }

    const requestId = await ctx.db.insert("requests", {
      toolId: tool._id,
      toolName: tool.name,
      lenderId: tool.ownerId,
      borrowerId: ctx.viewer._id,
      startDate: range.startDate,
      endDate: range.endDate,
      message,
      status: "pending",
    });
    const request = await ctx.db.get(requestId);
    if (request === null) throw appError("NOT_FOUND", "Request not found.");
    await enqueueRequestEvent(ctx, { request, previousStatus: null, recipient: "lender" });
    return requestId;
  },
});

async function act(
  ctx: MutationCtx & { viewer: Viewer },
  requestId: Id<"requests">,
  action: RequestAction,
): Promise<null> {
  const request = await ctx.db.get(requestId);
  if (request === null) throw appError("NOT_FOUND", "Request not found.");
  const check = checkTransition(ctx.viewer, request, action);
  if (!check.ok) throw appError(check.code, check.message);

  if (action === "approve") {
    // One day of slack for time zones, the same rule the stale-request job uses.
    if (request.startDate < addDays(todayUtc(Date.now()), -1)) {
      throw appError(
        "CONFLICT",
        "The start date has passed. Decline it, and the borrower can ask again for new dates.",
      );
    }
    const tool = await ctx.db.get(request.toolId);
    if (tool === null || tool.status !== "active") {
      throw appError("CONFLICT", "This listing was removed.");
    }
    const clash = findOverlap(await approvedLoansForTool(ctx, request.toolId), request);
    if (clash) {
      throw appError(
        "CONFLICT",
        `These dates overlap an approved loan (${clash.startDate} to ${clash.endDate}).`,
      );
    }
  }

  const rule = TRANSITIONS[action];
  await moveRequest(ctx, request, {
    to: rule.to,
    notify: rule.notify,
    closeReason: action === "decline" ? "declined_by_lender" : undefined,
  });

  if (action === "approve") {
    const competing = await ctx.db
      .query("requests")
      .withIndex("by_tool_status", (q) =>
        q.eq("toolId", request.toolId).eq("status", "pending"),
      )
      .take(100);
    for (const other of competing) {
      if (rangesOverlap(other, request)) {
        await closePendingRequest(ctx, other, "overlaps_approved_loan");
      }
    }
  }
  return null;
}

const requestIdArgs = { requestId: v.id("requests") };

export const approve = userMutation({
  args: requestIdArgs,
  returns: v.null(),
  handler: (ctx, { requestId }) => act(ctx, requestId, "approve"),
});

export const decline = userMutation({
  args: requestIdArgs,
  returns: v.null(),
  handler: (ctx, { requestId }) => act(ctx, requestId, "decline"),
});

export const cancel = userMutation({
  args: requestIdArgs,
  returns: v.null(),
  handler: (ctx, { requestId }) => act(ctx, requestId, "cancel"),
});

export const markReturned = userMutation({
  args: requestIdArgs,
  returns: v.null(),
  handler: (ctx, { requestId }) => act(ctx, requestId, "markReturned"),
});

const PAGE = 100;

export const outgoing = userQuery({
  args: { today: v.string() },
  returns: v.array(requestViewValidator),
  handler: async (ctx, args) => {
    const today = parseIsoDate(args.today, "Today");
    const requests = await ctx.db
      .query("requests")
      .withIndex("by_borrower", (q) => q.eq("borrowerId", ctx.viewer._id))
      .order("desc")
      .take(PAGE);
    return await toRequestViews(ctx, requests, today, ctx.viewer._id);
  },
});

export const incoming = userQuery({
  args: { today: v.string() },
  returns: v.array(requestViewValidator),
  handler: async (ctx, args) => {
    const today = parseIsoDate(args.today, "Today");
    const requests = await ctx.db
      .query("requests")
      .withIndex("by_lender", (q) => q.eq("lenderId", ctx.viewer._id))
      .order("desc")
      .take(PAGE);
    return await toRequestViews(ctx, requests, today, ctx.viewer._id);
  },
});
