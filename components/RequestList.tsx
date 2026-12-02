"use client";

import { useMutation } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { Check, CircleAlert, Clock, History, MessageSquareQuote } from "lucide-react";
import { useState, type ReactNode } from "react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import type { CloseReason } from "@/convex/model/domain";
import { daysInclusive, formatDay, formatTimestampDay, timeAgo } from "@/lib/dates";
import { groupRequests, type Perspective as GroupPerspective } from "@/lib/requestGroups";
import { DueStamp, TrustedLender } from "./badges";
import { Button } from "./ui/Button";
import { ConfirmDialog } from "./ui/Dialog";
import { EmptyState, SectionHeader, useAction } from "./ui/States";
import { useToast } from "./ui/Toast";

export type RequestView = FunctionReturnType<typeof api.requests.incoming>[number];
export type Perspective = GroupPerspective | "admin";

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
      if (request.startDate > today) return `Approved, pick-up from ${formatDay(request.startDate)}`;
      return request.overdue ? "Out on loan, past its due date" : "Out on loan";
    case "declined":
      return request.closeReason ? CLOSE_REASON_TEXT[request.closeReason] : "Declined";
    case "cancelled":
      return perspective === "borrower" ? "You cancelled this request" : "Cancelled by the borrower";
    case "returned":
      return request.returnedAt ? `Returned ${formatTimestampDay(request.returnedAt)}` : "Returned";
  }
}

/** The left stub of a request, like the date column on a library checkout card. */
function DateStub({ request }: { request: RequestView }) {
  const days = daysInclusive(request.startDate, request.endDate);
  const closed = request.status === "declined" || request.status === "cancelled";
  return (
    <div
      className={`tabular flex w-[5.5rem] shrink-0 flex-col items-center justify-center border-r-2 border-dashed border-line px-2 py-4 text-center sm:w-28 ${
        closed ? "text-muted" : "text-ink"
      }`}
    >
      <span className="text-lg font-bold leading-tight">{formatDay(request.startDate)}</span>
      {days > 1 ? <span className="text-sm">to {formatDay(request.endDate)}</span> : null}
      <span className="mt-1 text-xs text-muted">
        {days} {days === 1 ? "day" : "days"}
      </span>
    </div>
  );
}

function People({ request, perspective }: { request: RequestView; perspective: Perspective }) {
  const lender = (
    <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
      <span className="break-words">From {request.lender.name}</span>
      {request.lender.trustedLender ? <TrustedLender compact /> : null}
    </span>
  );
  const borrower = <span className="break-words">For {request.borrower.name}</span>;
  if (perspective === "borrower") return lender;
  if (perspective === "lender") return borrower;
  return (
    <span className="flex flex-wrap gap-x-4 gap-y-1">
      {lender}
      {borrower}
    </span>
  );
}

function ActivityIcon({ status }: { status: RequestView["activity"][number]["status"] }) {
  if (status === "failed") return <CircleAlert aria-hidden className="size-4 shrink-0 text-alert" />;
  if (status === "sent") return <Check aria-hidden className="size-4 shrink-0 text-go" />;
  return <Clock aria-hidden className="size-4 shrink-0 text-muted" />;
}

function Activity({ request }: { request: RequestView }) {
  if (request.activity.length === 0) return null;
  return (
    <details className="group mt-3 text-sm" open={request.activity[0]?.status === "failed"}>
      <summary className="inline-flex min-h-8 items-center gap-1.5 rounded font-semibold text-muted hover:text-ink">
        <History aria-hidden className="size-4" />
        Automation log ({request.activity.length})
      </summary>
      <ul className="mt-2 space-y-1.5 border-l-2 border-line pl-3">
        {request.activity.map((entry) => (
          <li key={`${entry.kind}-${entry.updatedAt}`} className="flex items-start gap-2">
            <ActivityIcon status={entry.status} />
            <span className="min-w-0">
              <span className={entry.status === "failed" ? "font-semibold text-alert" : "text-ink"}>
                {entry.summary}
                {entry.attempts > 1 ? ` (attempt ${entry.attempts})` : ""}
              </span>{" "}
              <span className="text-muted">{timeAgo(entry.updatedAt)}</span>
            </span>
          </li>
        ))}
      </ul>
    </details>
  );
}

type ActionName = "approve" | "decline" | "cancel" | "markReturned";

const CONFIRMS: Partial<Record<ActionName, { title: string; body: (request: RequestView) => string; label: string; pending: string }>> = {
  decline: {
    title: "Decline this request?",
    body: (request) => `${request.borrower.name} gets a notification that you declined. They can ask again for other dates.`,
    label: "Decline request",
    pending: "Declining…",
  },
  cancel: {
    title: "Cancel your request?",
    body: (request) => `${request.lender.name} gets a notification. You can send a new request later.`,
    label: "Cancel request",
    pending: "Cancelling…",
  },
};

const DONE: Record<ActionName, (request: RequestView) => string> = {
  approve: (request) => `Approved. ${request.borrower.name} will get a notification.`,
  decline: () => "Request declined.",
  cancel: () => "Request cancelled.",
  markReturned: (request) => `“${request.toolName}” is back on the board.`,
};

function Actions({ request, perspective, today }: { request: RequestView; perspective: Perspective; today: string }) {
  const toast = useToast();
  const mutations = {
    approve: useMutation(api.requests.approve),
    decline: useMutation(api.requests.decline),
    cancel: useMutation(api.requests.cancel),
    markReturned: useMutation(api.requests.markReturned),
  };
  const [confirming, setConfirming] = useState<ActionName | null>(null);
  const [running, setRunning] = useState<ActionName | null>(null);
  const action = useAction((name: ActionName, requestId: Id<"requests">) => mutations[name]({ requestId }));

  async function run(name: ActionName) {
    setRunning(name);
    const ok = await action.execute(name, request._id);
    setRunning(null);
    if (ok) {
      setConfirming(null);
      toast.show(DONE[name](request));
    }
  }

  let buttons: ReactNode = null;
  if (perspective === "lender" && request.status === "pending") {
    buttons = (
      <>
        <Button size="sm" pending={running === "approve"} pendingLabel="Approving…" disabled={action.pending} onClick={() => void run("approve")}>
          Approve
        </Button>
        <Button
          size="sm"
          variant="secondary"
          disabled={action.pending}
          onClick={() => {
            action.reset();
            setConfirming("decline");
          }}
        >
          Decline
        </Button>
      </>
    );
  } else if (perspective === "lender" && request.status === "approved" && request.startDate <= today) {
    buttons = (
      <Button
        size="sm"
        variant={request.overdue ? "primary" : "secondary"}
        pending={running === "markReturned"}
        pendingLabel="Saving…"
        onClick={() => void run("markReturned")}
      >
        Mark as returned
      </Button>
    );
  } else if (perspective === "borrower" && request.status === "pending") {
    buttons = (
      <Button
        size="sm"
        variant="secondary"
        onClick={() => {
          action.reset();
          setConfirming("cancel");
        }}
      >
        Cancel request
      </Button>
    );
  }

  if (buttons === null) return null;
  const confirm = confirming ? CONFIRMS[confirming] : undefined;

  return (
    <div className="mt-4">
      <div className="flex flex-wrap items-center gap-2">{buttons}</div>
      {action.error && confirming === null ? (
        <p role="alert" className="mt-2 text-sm font-medium text-alert">
          {action.error}
        </p>
      ) : null}
      <ConfirmDialog
        open={confirm !== undefined}
        title={confirm?.title ?? ""}
        body={confirm ? <p>{confirm.body(request)}</p> : null}
        confirmLabel={confirm?.label ?? ""}
        pendingLabel={confirm?.pending ?? ""}
        pending={action.pending}
        error={confirming ? action.error : null}
        onClose={() => setConfirming(null)}
        onConfirm={() => {
          if (confirming) void run(confirming);
        }}
      />
    </div>
  );
}

export function RequestCard({
  request,
  perspective,
  today,
}: {
  request: RequestView;
  perspective: Perspective;
  today: string;
}) {
  const live = request.status === "approved" && request.startDate <= today;
  const waitingOnMe = perspective === "lender" && request.status === "pending";
  return (
    <article
      className={`flex overflow-hidden rounded-2xl border bg-surface ${
        request.overdue && live ? "border-alert/50" : waitingOnMe ? "border-board/50" : "border-line"
      }`}
    >
      <DateStub request={request} />
      <div className="min-w-0 flex-1 p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
          <h3 className="min-w-0 text-lg font-bold leading-snug break-words">{request.toolName}</h3>
          {live ? <DueStamp endDate={request.endDate} overdue={request.overdue} /> : null}
          {request.status === "returned" ? <span className="stamp text-go">Returned</span> : null}
        </div>
        <p className="mt-1 text-sm text-muted">
          <People request={request} perspective={perspective} />
        </p>
        <p className={`mt-2 text-sm font-semibold ${request.overdue && live ? "text-alert" : "text-ink"}`}>
          {statusLine(request, perspective, today)}
        </p>
        {request.message ? (
          <blockquote className="mt-3 flex gap-2 rounded-lg bg-paper px-3 py-2 text-[0.9375rem]">
            <MessageSquareQuote aria-hidden className="mt-0.5 size-4 shrink-0 text-muted" />
            <span className="min-w-0 break-words">{request.message}</span>
          </blockquote>
        ) : null}
        <Activity request={request} />
        {perspective === "admin" ? null : <Actions request={request} perspective={perspective} today={today} />}
      </div>
    </article>
  );
}

export function RequestCardList({
  requests,
  perspective,
  today,
}: {
  requests: RequestView[];
  perspective: Perspective;
  today: string;
}) {
  return (
    <ul className="max-w-4xl space-y-3">
      {requests.map((request) => (
        <li key={request._id}>
          <RequestCard request={request} perspective={perspective} today={today} />
        </li>
      ))}
    </ul>
  );
}

/** Requests split into sections: what needs attention first, closed ones folded away. */
export function RequestSections({
  requests,
  perspective,
  today,
  empty,
}: {
  requests: RequestView[];
  perspective: GroupPerspective;
  today: string;
  empty: ReactNode;
}) {
  if (requests.length === 0) return <>{empty}</>;
  const groups = groupRequests(requests, perspective, today);
  const onlyClosed = groups.length === 1 && groups[0].key === "closed";

  return (
    <div className="space-y-10">
      {groups.map((group) => {
        const headingId = `group-${group.key}`;
        if (group.key === "closed" && !onlyClosed) {
          return (
            <details key={group.key} className="group">
              <summary className="flex min-h-11 items-center gap-2 text-lg font-bold">
                <span className="text-muted transition-transform group-open:rotate-90" aria-hidden>
                  ›
                </span>
                {group.title}
                <span className="tabular text-base font-semibold text-muted">{group.requests.length}</span>
              </summary>
              <div className="mt-3">
                <RequestCardList requests={group.requests} perspective={perspective} today={today} />
              </div>
            </details>
          );
        }
        return (
          <section key={group.key} aria-labelledby={headingId}>
            <SectionHeader id={headingId} title={group.title} count={group.requests.length} />
            <RequestCardList requests={group.requests} perspective={perspective} today={today} />
          </section>
        );
      })}
    </div>
  );
}

export function RequestsEmpty({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) {
  return (
    <EmptyState icon={<MessageSquareQuote className="size-10" />} title={title} action={action}>
      {children}
    </EmptyState>
  );
}
