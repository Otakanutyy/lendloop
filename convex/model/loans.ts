import type { Doc, Id } from "../_generated/dataModel";
import type { QueryCtx } from "../_generated/server";
import { rangesOverlap, type IsoDate, type StoredRange } from "./dates";

const MAX_APPROVED_LOANS_SCANNED = 1000;

export async function approvedLoansByTool(
  ctx: QueryCtx,
): Promise<Map<Id<"tools">, Doc<"requests">[]>> {
  const loans = await ctx.db
    .query("requests")
    .withIndex("by_status_endDate", (q) => q.eq("status", "approved"))
    .take(MAX_APPROVED_LOANS_SCANNED);
  const byTool = new Map<Id<"tools">, Doc<"requests">[]>();
  for (const loan of loans) {
    byTool.set(loan.toolId, [...(byTool.get(loan.toolId) ?? []), loan]);
  }
  return byTool;
}

export async function approvedLoansForTool(
  ctx: QueryCtx,
  toolId: Id<"tools">,
): Promise<Doc<"requests">[]> {
  return await ctx.db
    .query("requests")
    .withIndex("by_tool_status", (q) => q.eq("toolId", toolId).eq("status", "approved"))
    .take(100);
}

export function findOverlap(
  loans: ReadonlyArray<Doc<"requests">>,
  range: StoredRange,
): Doc<"requests"> | undefined {
  return loans.find((loan) => rangesOverlap(loan, range));
}

export function isOverdue(
  request: Pick<Doc<"requests">, "status" | "endDate">,
  today: IsoDate,
): boolean {
  return request.status === "approved" && request.endDate < today;
}
