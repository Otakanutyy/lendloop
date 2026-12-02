import type { Doc } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import type { CloseReason, Party, RequestStatus } from "./domain";
import { enqueueRequestEvent } from "./outbox";

export async function moveRequest(
  ctx: MutationCtx,
  request: Doc<"requests">,
  change: { to: RequestStatus; notify: Party; closeReason?: CloseReason },
): Promise<void> {
  const nowMs = Date.now();
  const patch = {
    status: change.to,
    ...(change.closeReason ? { closeReason: change.closeReason } : {}),
    ...(change.to === "approved" || change.to === "declined" ? { decidedAt: nowMs } : {}),
    ...(change.to === "returned" ? { returnedAt: nowMs } : {}),
  };
  await ctx.db.patch(request._id, patch);
  await enqueueRequestEvent(ctx, {
    request: { ...request, ...patch },
    previousStatus: request.status,
    recipient: change.notify,
  });
}

export async function closePendingRequest(
  ctx: MutationCtx,
  request: Doc<"requests">,
  closeReason: CloseReason,
): Promise<void> {
  await moveRequest(ctx, request, { to: "declined", notify: "borrower", closeReason });
}
