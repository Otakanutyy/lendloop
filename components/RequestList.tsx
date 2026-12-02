"use client";

import { useMutation } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import type { CloseReason } from "@/convex/model/domain";
import { formatDay, formatRange, timeAgo } from "@/lib/dates";
import { DueStamp, TrustedLender } from "./badges";
import { Button, Empty, ErrorText, useSubmit } from "./ui";

export type RequestView = FunctionReturnType<typeof api.requests.incoming>[number];
export type Perspective = "borrower" | "lender" | "admin";

const CLOSE_REASON_TEXT: Record<CloseReason, string> = {
  declined_by_lender: "Declined by the lender",
  overlaps_approved_loan: "Declined: another request for these dates was approved",
  listing_removed: "Closed: the listing was removed",
};

function statusLine(request: RequestView, perspective: Perspective, today: string): string {
  switch (request.status) {
    case "pending":
      return perspective === "lender" ? "Waiting for your answer" : "Waiting for the lender";
    case "approved":
      return request.startDate > today ? `Approved, starts ${formatDay(request.startDate)}` : "Out on loan";
    case "declined":
      return request.closeReason ? CLOSE_REASON_TEXT[request.closeReason] : "Declined";
    case "cancelled":
      return "Cancelled by the borrower";
    case "returned":
      return request.returnedAt
        ? `Returned ${formatDay(new Date(request.returnedAt).toISOString().slice(0, 10))}`
        : "Returned";
    default: {
      const unreachable: never = request.status;
      return unreachable;
    }
  }
}

function People({ request, perspective }: { request: RequestView; perspective: Perspective }) {
  const lender = (
    <span className="inline-flex flex-wrap items-center gap-2">
      <span>Lender: {request.lender.name}</span>
      {request.lender.trustedLender ? <TrustedLender /> : null}
    </span>
  );
  const borrower = <span>Borrower: {request.borrower.name}</span>;
  if (perspective === "borrower") return lender;
  if (perspective === "lender") return borrower;
  return (
    <span className="flex flex-wrap gap-x-4 gap-y-1">
      {lender}
      {borrower}
    </span>
  );
}

function Actions({ request, perspective }: { request: RequestView; perspective: Perspective }) {
  const approve = useMutation(api.requests.approve);
  const decline = useMutation(api.requests.decline);
  const cancel = useMutation(api.requests.cancel);
  const markReturned = useMutation(api.requests.markReturned);
  const { submit, pending, error } = useSubmit(
    (action: (args: { requestId: Id<"requests"> }) => Promise<null>) =>
      action({ requestId: request._id }),
  );

  const buttons =
    perspective === "lender" && request.status === "pending" ? (
      <>
        <Button disabled={pending} onClick={() => void submit(approve)}>
          Approve
        </Button>
        <Button variant="secondary" disabled={pending} onClick={() => void submit(decline)}>
          Decline
        </Button>
      </>
    ) : perspective === "lender" && request.status === "approved" ? (
      <Button variant="secondary" disabled={pending} onClick={() => void submit(markReturned)}>
        Mark as returned
      </Button>
    ) : perspective === "borrower" && request.status === "pending" ? (
      <Button variant="secondary" disabled={pending} onClick={() => void submit(cancel)}>
        Cancel request
      </Button>
    ) : null;

  if (buttons === null) return null;
  return (
    <div className="flex flex-wrap items-center gap-2">
      {buttons}
      <ErrorText message={error} />
    </div>
  );
}

function Activity({ request }: { request: RequestView }) {
  if (request.activity.length === 0) return null;
  return (
    <ul className="mt-3 space-y-1 border-l-2 border-line pl-3 text-sm" aria-label="Automation activity">
      {request.activity.map((entry) => (
        <li key={`${entry.kind}-${entry.updatedAt}`} className="flex flex-wrap gap-x-2">
          <span className={entry.status === "failed" ? "font-medium text-stamp" : "text-ink-soft"}>
            {entry.summary}
            {entry.attempts > 1 ? ` (attempt ${entry.attempts})` : ""}
          </span>
          <span className="text-muted">{timeAgo(entry.updatedAt)}</span>
        </li>
      ))}
    </ul>
  );
}

export function RequestList({
  requests,
  perspective,
  today,
  empty,
}: {
  requests: RequestView[] | undefined;
  perspective: Perspective;
  today: string;
  empty: string;
}) {
  if (requests === undefined) return <p className="py-10 text-center text-muted">Loading…</p>;
  if (requests.length === 0) return <Empty>{empty}</Empty>;
  return (
    <ul className="divide-y divide-line rounded-xl border border-line bg-surface">
      {requests.map((request) => {
        const live = request.status === "approved" && request.startDate <= today;
        return (
          <li key={request._id} className="grid gap-3 px-5 py-5 sm:grid-cols-[1fr_auto] sm:items-start">
            <div className="min-w-0">
              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <h3 className="text-lg font-bold">{request.toolName}</h3>
                <span className="text-sm text-muted">{formatRange(request.startDate, request.endDate)}</span>
              </div>
              <p className="mt-1 text-sm">
                <People request={request} perspective={perspective} />
              </p>
              <p
                className={`mt-1 text-sm font-semibold ${
                  request.status === "pending" && perspective === "lender" ? "text-ink" : "text-muted"
                }`}
              >
                {statusLine(request, perspective, today)}
              </p>
              {request.message ? (
                <blockquote className="mt-2 border-l-2 border-tag pl-3 text-sm text-ink-soft">
                  {request.message}
                </blockquote>
              ) : null}
              <Activity request={request} />
              <div className="mt-3">
                <Actions request={request} perspective={perspective} />
              </div>
            </div>
            {live ? (
              <div className="sm:pt-1">
                <DueStamp endDate={request.endDate} overdue={request.overdue} />
              </div>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}
