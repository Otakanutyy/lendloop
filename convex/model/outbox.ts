import { internal } from "../_generated/api";
import type { Doc, Id } from "../_generated/dataModel";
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
  type?: RequestEventPayload["type"];
}): RequestEventPayload {
  const { request } = args;
  return {
    eventId: args.eventId,
    type: args.type ?? (args.previousStatus === null ? "request.created" : "request.status_changed"),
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

async function enqueue(ctx: MutationCtx, eventId: string, payload: RequestEventPayload, requestId: Id<"requests">) {
  await ctx.db.insert("outbox", {
    eventId,
    requestId,
    payload,
    status: "pending",
    attempts: 0,
    nextAttemptAt: Date.parse(payload.occurredAt),
  });
  await ctx.scheduler.runAfter(0, internal.automation.deliverEvent, { eventId });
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
  await enqueue(ctx, eventId, buildRequestEvent({ ...args, eventId, nowMs }), args.request._id);
}

/**
 * A new message on a request. The event carries no message text: n8n only
 * tells the other person that there is something to read.
 */
export async function enqueueMessageEvent(
  ctx: MutationCtx,
  args: { request: Doc<"requests">; messageId: Id<"messages">; recipient: Party },
): Promise<void> {
  const nowMs = Date.now();
  const eventId = `${args.request._id}:message:${args.messageId}`;
  const payload = buildRequestEvent({
    eventId,
    request: args.request,
    previousStatus: args.request.status,
    recipient: args.recipient,
    nowMs,
    type: "request.message",
  });
  await enqueue(ctx, eventId, payload, args.request._id);
}
