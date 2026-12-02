import type { Doc, Id } from "../_generated/dataModel";
import type { QueryCtx } from "../_generated/server";
import { TRUSTED_SUGGESTION } from "./domain";

export type RatingSummary = { average: number; count: number };

const RATINGS_SCANNED = 5000;
const RATINGS_PER_PERSON = 500;

function summarize(stars: number[]): RatingSummary | null {
  if (stars.length === 0) return null;
  const total = stars.reduce((sum, value) => sum + value, 0);
  return { average: Math.round((total / stars.length) * 10) / 10, count: stars.length };
}

/** Average stars a member received, as lender and as borrower. */
export async function ratingOf(ctx: QueryCtx, userId: Id<"users">): Promise<RatingSummary | null> {
  const ratings = await ctx.db
    .query("ratings")
    .withIndex("by_ratee", (q) => q.eq("rateeId", userId))
    .take(RATINGS_PER_PERSON);
  return summarize(ratings.map((rating) => rating.stars));
}

export type TrustedSuggestion = {
  userId: Id<"users">;
  name: string;
  average: number;
  count: number;
};

/**
 * Lenders who aren't Trusted Lenders yet but whose borrowers rated them
 * well enough, often enough. An admin still decides.
 */
export async function trustedSuggestions(ctx: QueryCtx): Promise<TrustedSuggestion[]> {
  const ratings = await ctx.db.query("ratings").take(RATINGS_SCANNED);
  const asLender = new Map<Id<"users">, number[]>();
  for (const rating of ratings) {
    if (rating.rateeRole !== "lender") continue;
    asLender.set(rating.rateeId, [...(asLender.get(rating.rateeId) ?? []), rating.stars]);
  }
  const suggestions: TrustedSuggestion[] = [];
  for (const [userId, stars] of asLender) {
    const summary = summarize(stars);
    if (
      summary === null ||
      summary.count < TRUSTED_SUGGESTION.minRatings ||
      summary.average < TRUSTED_SUGGESTION.minAverage
    ) {
      continue;
    }
    const user: Doc<"users"> | null = await ctx.db.get(userId);
    if (user === null || user.trustedLender) continue;
    suggestions.push({ userId, name: user.name, ...summary });
  }
  return suggestions.sort((a, b) => b.average - a.average || b.count - a.count);
}
