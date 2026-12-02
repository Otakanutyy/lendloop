import { internal } from "../_generated/api";
import type { Doc } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import type { Party, RequestStatus } from "./domain";
import type { RequestEventPayload } from "./events";

export const MAX_DELIVERY_ATTEMPTS = 5;
const RETRY_DELAYS_MS = [30_000, 120_000, 600_000, 1_800_000];
export const DELIVERY_LEASE_MS = 60_000;

export function retryDelayMs(attemptsSoFar: number): number {
  return RETRY_DELAYS_MS[Math.min(attemptsSoFar - 1, RETRY_DELAYS_MS.length - 1)];
}

export function buildRequestEvent(args: {
  eventId: string;
  request: Doc<"requests">;
  previousStatus: RequestStatus | null;
  recipient: Party;
  nowMs: number;
}): RequestEventPayload {
  const { request } = args;
  return {
    eventId: args.eventId,
    type: args.previousStatus === null ? "request.created" : "request.status_changed",
    occurredAt: new Date(args.nowMs).toISOString(),
    request: {
      id: request._id,
      status: request.status,
      previousStatus: args.previousStatus,
      closeReason: request.closeReason ?? null,
      toolName: request.toolName,
      startDate: request.startDate,
      endDate: request.endDate,
    },
    recipient: {
      userId: args.recipient === "lender" ? request.lenderId : request.borrowerId,
      party: args.recipient,
    },
  };
}

export async function enqueueRequestEvent(
  ctx: MutationCtx,
  args: {
    request: Doc<"requests">;
    previousStatus: RequestStatus | null;
    recipient: Party;
  },
): Promise<void> {
  const nowMs = Date.now();
  const eventId = `${args.request._id}:${args.previousStatus ?? "new"}->${args.request.status}`;
  await ctx.db.insert("outbox", {
    eventId,
    requestId: args.request._id,
    payload: buildRequestEvent({ ...args, eventId, nowMs }),
    status: "pending",
    attempts: 0,
    nextAttemptAt: nowMs,
  });
  await ctx.scheduler.runAfter(0, internal.automation.deliverEvent, { eventId });
}
