"use client";

import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { Check, CircleAlert, Clock, History, MessageCircle, MessageSquareQuote, Send, Star } from "lucide-react";
import { useId, useState, type FormEvent, type ReactNode } from "react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { LIMITS, RATING_MAX, type CloseReason } from "@/convex/model/domain";
import { daysInclusive, formatDay, formatTimestampDay, timeAgo } from "@/lib/dates";
import { groupRequests, type Perspective as GroupPerspective } from "@/lib/requestGroups";
import { DueStamp, RatingMark, TrustedLender } from "./badges";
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
  expired: "Closed: the start date passed without an answer",
};

function statusLine(request: RequestView, perspective: Perspective, today: string): string {
  switch (request.status) {
    case "pending":
      if (request.expired) {
        return perspective === "lender"
          ? "The start date has passed. Decline it so they can ask again."
          : "The start date passed before the lender answered. It closes on its own.";
      }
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
      <RatingMark rating={request.lender.rating} />
      {request.lender.trustedLender ? <TrustedLender compact /> : null}
    </span>
  );
  const borrower = (
    <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
      <span className="break-words">For {request.borrower.name}</span>
      <RatingMark rating={request.borrower.rating} />
    </span>
  );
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
        {request.expired ? null : (
          <Button size="sm" pending={running === "approve"} pendingLabel="Approving…" disabled={action.pending} onClick={() => void run("approve")}>
            Approve
          </Button>
        )}
        <Button
          size="sm"
          variant={request.expired ? "primary" : "secondary"}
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

const sentAt = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

/** Lender and borrower can talk about pick-up and return. The thread loads when opened. */
function Messages({ request, perspective }: { request: RequestView; perspective: Perspective }) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const closed = request.status === "declined" || request.status === "cancelled";
  if (closed && request.messageCount === 0) return null;
  if (perspective === "admin" && request.messageCount === 0) return null;
  const label =
    request.messageCount === 0
      ? perspective === "lender"
        ? `Message ${request.borrower.name}`
        : `Message ${request.lender.name}`
      : `Messages (${request.messageCount})`;
  return (
    <div className="mt-3">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen(!open)}
        className="inline-flex min-h-9 items-center gap-1.5 rounded-lg text-sm font-semibold text-board hover:text-ink"
      >
        <MessageCircle aria-hidden className="size-4" />
        {open ? "Hide messages" : label}
      </button>
      {open ? (
        <div id={panelId} className="mt-2">
          <Thread requestId={request._id} />
        </div>
      ) : null}
    </div>
  );
}

function Thread({ requestId }: { requestId: Id<"requests"> }) {
  const thread = useQuery(api.messages.list, { requestId });
  const sendMessage = useMutation(api.messages.send);
  const [body, setBody] = useState("");
  const send = useAction(sendMessage);
  const fieldId = useId();

  if (thread === undefined) {
    return <div role="status" aria-label="Loading messages…" className="skeleton h-24 rounded-xl" />;
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (await send.execute({ requestId, body: body.trim() })) setBody("");
  }

  return (
    <div className="rounded-xl border border-line bg-paper p-3">
      {thread.messages.length === 0 ? (
        <p className="px-1 py-2 text-sm text-muted">
          No messages yet. Agree a pick-up time, or ask anything about the tool.
        </p>
      ) : (
        <ol className="max-h-72 space-y-2 overflow-y-auto overscroll-contain px-1 py-1" aria-label="Messages">
          {thread.messages.map((message) => (
            <li key={message._id} className={`flex ${message.mine ? "justify-end" : "justify-start"}`}>
              <div
                className={`max-w-[85%] rounded-2xl px-3 py-2 text-[0.9375rem] ${
                  message.mine ? "rounded-br-md bg-board text-white" : "rounded-bl-md border border-line bg-surface"
                }`}
              >
                <p className="whitespace-pre-wrap break-words">{message.body}</p>
                <p className={`mt-0.5 text-xs ${message.mine ? "text-chalk/80" : "text-muted"}`}>
                  {message.mine ? "You" : message.author.name}, {sentAt.format(message._creationTime)}
                </p>
              </div>
            </li>
          ))}
        </ol>
      )}
      {thread.canSend ? (
        <form onSubmit={handleSubmit} className="mt-2 flex items-end gap-2">
          <label htmlFor={fieldId} className="sr-only">
            New message
          </label>
          <textarea
            id={fieldId}
            name="message"
            rows={1}
            autoComplete="off"
            maxLength={LIMITS.messageMax}
            value={body}
            onChange={(event) => setBody(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey && body.trim()) {
                event.preventDefault();
                event.currentTarget.form?.requestSubmit();
              }
            }}
            placeholder="Write a message…"
            className="field min-h-11 flex-1 resize-none"
          />
          <Button type="submit" size="sm" className="min-h-11" pending={send.pending} pendingLabel="Sending…" disabled={!body.trim()}>
            <Send aria-hidden className="size-4" />
            Send
          </Button>
        </form>
      ) : (
        <p className="mt-2 px-1 text-sm text-muted">This request is closed, so new messages are off.</p>
      )}
      {send.error ? (
        <p role="alert" className="mt-2 px-1 text-sm font-medium text-alert">
          {send.error}
        </p>
      ) : null}
    </div>
  );
}

/** Once the tool is back, each side rates the other. Ratings feed Trusted Lender suggestions. */
function RateOther({ request, perspective }: { request: RequestView; perspective: Perspective }) {
  const rateMutation = useMutation(api.ratings.rate);
  const rate = useAction(rateMutation);
  const toast = useToast();
  const [hover, setHover] = useState<number | null>(null);
  const groupId = useId();
  if (!request.canRate || perspective === "admin") return null;
  const other = perspective === "lender" ? request.borrower.name : request.lender.name;
  const shown = hover ?? request.myRating ?? 0;

  return (
    <div className="mt-4 rounded-xl bg-paper px-3 py-2.5">
      <p id={groupId} className="text-sm font-semibold">
        {request.myRating === null ? `How was it with ${other}?` : `You gave ${other} ${request.myRating} of ${RATING_MAX} stars`}
      </p>
      <div role="radiogroup" aria-labelledby={groupId} className="mt-1 flex items-center" onMouseLeave={() => setHover(null)}>
        {Array.from({ length: RATING_MAX }, (_, index) => {
          const stars = index + 1;
          return (
            <button
              key={stars}
              type="button"
              role="radio"
              aria-checked={request.myRating === stars}
              aria-label={`${stars} ${stars === 1 ? "star" : "stars"}`}
              disabled={rate.pending}
              onMouseEnter={() => setHover(stars)}
              onFocus={() => setHover(stars)}
              onBlur={() => setHover(null)}
              onClick={async () => {
                if (await rate.execute({ requestId: request._id, stars })) {
                  toast.show(`Thanks. You gave ${other} ${stars} ${stars === 1 ? "star" : "stars"}.`);
                }
              }}
              className="grid size-10 place-items-center rounded-lg"
            >
              <Star
                aria-hidden
                strokeWidth={1.5}
                className={`size-6 transition-colors ${stars <= shown ? "fill-signal text-ink" : "text-field-line"}`}
              />
            </button>
          );
        })}
        {request.myRating !== null ? <span className="ml-2 text-sm text-muted">Tap to change</span> : null}
      </div>
      {rate.error ? (
        <p role="alert" className="mt-1 text-sm font-medium text-alert">
          {rate.error}
        </p>
      ) : null}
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
        <Messages request={request} perspective={perspective} />
        <RateOther request={request} perspective={perspective} />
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
