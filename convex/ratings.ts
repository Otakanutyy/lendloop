import { v } from "convex/values";
import { userMutation } from "./model/auth";
import { RATING_MAX, RATING_MIN } from "./model/domain";
import { appError } from "./model/errors";
import { partyOf } from "./model/permissions";

/**
 * After a loan is returned, each side can rate the other once, and change
 * their rating later. Ratings feed the Trusted Lender suggestions admins see.
 */
export const rate = userMutation({
  args: { requestId: v.id("requests"), stars: v.number() },
  returns: v.null(),
  handler: async (ctx, { requestId, stars }) => {
    if (!Number.isInteger(stars) || stars < RATING_MIN || stars > RATING_MAX) {
      throw appError("INVALID_INPUT", `Pick between ${RATING_MIN} and ${RATING_MAX} stars.`);
    }
    const request = await ctx.db.get(requestId);
    if (request === null) throw appError("NOT_FOUND", "Request not found.");
    const party = partyOf(ctx.viewer, request);
    if (party === null) throw appError("FORBIDDEN", "Only the lender and the borrower can rate a loan.");
    if (request.status !== "returned") {
      throw appError("CONFLICT", "You can rate a loan once the tool is back.");
    }
    const rateeId = party === "lender" ? request.borrowerId : request.lenderId;
    const rateeRole = party === "lender" ? "borrower" : "lender";
    const existing = await ctx.db
      .query("ratings")
      .withIndex("by_request_rater", (q) => q.eq("requestId", requestId).eq("raterId", ctx.viewer._id))
      .unique();
    if (existing === null) {
      await ctx.db.insert("ratings", { requestId, raterId: ctx.viewer._id, rateeId, rateeRole, stars });
    } else {
      await ctx.db.patch(existing._id, { stars });
    }
    return null;
  },
});
