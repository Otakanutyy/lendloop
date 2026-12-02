"use client";

import { useMutation, useQuery } from "convex/react";
import { BadgeCheck, CircleAlert, RotateCw, ShieldCheck } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { useMe } from "@/components/AppShell";
import { TrustedLender } from "@/components/badges";
import { RequestCardList } from "@/components/RequestList";
import { Button, ButtonLink } from "@/components/ui/Button";
import { EmptyState, ListSkeleton, PageHeader, SectionBoundary, SectionHeader, Skeleton, useAction } from "@/components/ui/States";
import { useToast } from "@/components/ui/Toast";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { REQUEST_STATUSES, type RequestStatus } from "@/convex/model/domain";
import { timeAgo } from "@/lib/dates";
import { useToday } from "@/lib/useToday";

const STATUS_LABELS: Record<RequestStatus, string> = {
  pending: "Pending",
  approved: "Approved",
  declined: "Declined",
  cancelled: "Cancelled",
  returned: "Returned",
};

export function AdminView() {
  const me = useMe();
  if (me.role !== "admin") {
    return (
      <EmptyState
        icon={<ShieldCheck className="size-10" />}
        title="This page is for admins"
        action={<ButtonLink href="/browse">Back to Browse tools</ButtonLink>}
      >
        Admins moderate listings and check the automations. Ask an admin if you need something removed.
      </EmptyState>
    );
  }
  return (
    <>
      <PageHeader
        title="Admin"
        lead="Check that notifications and reminders are going out, review every loan, and mark Trusted Lenders. Remove listings from Browse tools."
      />
      <div className="space-y-14">
        <SectionBoundary title="Automation health didn't load">
          <AutomationHealth />
        </SectionBoundary>
        <SectionBoundary title="Loans didn't load">
          <Loans />
        </SectionBoundary>
        <SectionBoundary title="Members didn't load">
          <Members />
        </SectionBoundary>
        <SectionBoundary title="The audit log didn't load">
          <AuditLog />
        </SectionBoundary>
      </div>
    </>
  );
}

function AutomationHealth() {
  const health = useQuery(api.admin.automationHealth);
  const retry = useMutation(api.admin.retryDelivery);
  const toast = useToast();
  const retrying = useAction(retry);
  const [retryingId, setRetryingId] = useState<string | null>(null);

  if (health === undefined) {
    return (
      <section aria-label="Automation health" role="status">
        <Skeleton className="mb-4 h-7 w-56" />
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[0, 1, 2, 3].map((index) => (
            <Skeleton key={index} className="h-20 rounded-xl" />
          ))}
        </div>
      </section>
    );
  }

  const counts = [
    { label: "Waiting to send", value: health.outbox.pending, alert: false },
    { label: "Sending now", value: health.outbox.delivering, alert: false },
    { label: "Failed", value: health.outbox.failed, alert: health.outbox.failed > 0 },
    { label: "Skipped, n8n not set up", value: health.outbox.skipped, alert: health.outbox.skipped > 0 },
  ];
  const healthy =
    health.outbox.failed === 0 && health.outbox.skipped === 0 && health.workflowFailures.length === 0;

  return (
    <section aria-labelledby="automation-heading">
      <SectionHeader id="automation-heading" title="Automation health" />
      <p className={`mb-4 flex items-center gap-2 font-semibold ${healthy ? "text-go" : "text-alert"}`}>
        {healthy ? <BadgeCheck aria-hidden className="size-5" /> : <CircleAlert aria-hidden className="size-5" />}
        {healthy ? "Everything is reaching n8n." : "Some notifications or runs need attention."}
      </p>
      <dl className="mb-8 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {counts.map((count) => (
          <div
            key={count.label}
            className={`rounded-xl border px-4 py-3 ${count.alert ? "border-alert/40 bg-alert-soft" : "border-line bg-surface"}`}
          >
            <dt className="text-sm text-muted">{count.label}</dt>
            <dd className={`tabular mt-1 text-[1.75rem] font-bold leading-tight ${count.alert ? "text-alert" : ""}`}>{count.value}</dd>
          </div>
        ))}
      </dl>

      <h3 className="mb-3 text-lg font-bold">Notifications that need attention</h3>
      {retrying.error ? (
        <p role="alert" className="mb-3 text-sm font-medium text-alert">
          {retrying.error}
        </p>
      ) : null}
      {health.problemDeliveries.length === 0 ? (
        <p className="mb-8 text-muted">None. Every notification reached n8n.</p>
      ) : (
        <ul className="mb-8 divide-y divide-line rounded-xl border border-line bg-surface">
          {health.problemDeliveries.map((delivery) => (
            <li key={delivery.eventId} className="flex flex-wrap items-start justify-between gap-3 px-4 py-3">
              <div className="min-w-0 text-sm">
                <p className="font-semibold break-words">
                  {delivery.type === "request.created" ? "New request" : "Status change"} for {delivery.toolName}
                </p>
                <p className="text-muted">
                  {delivery.status}, {delivery.attempts} {delivery.attempts === 1 ? "attempt" : "attempts"}, created{" "}
                  {timeAgo(delivery.createdAt)}
                </p>
                {delivery.lastError ? <p className="mt-1 break-words text-alert">{delivery.lastError}</p> : null}
              </div>
              {delivery.status === "failed" || delivery.status === "skipped" ? (
                <Button
                  variant="secondary"
                  size="sm"
                  pending={retrying.pending && retryingId === delivery.eventId}
                  pendingLabel="Queuing…"
                  disabled={retrying.pending}
                  onClick={async () => {
                    setRetryingId(delivery.eventId);
                    if (await retrying.execute({ eventId: delivery.eventId })) {
                      toast.show("Queued to send again.");
                    }
                    setRetryingId(null);
                  }}
                >
                  <RotateCw aria-hidden className="size-4" />
                  Retry
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      )}

      <h3 className="mb-3 text-lg font-bold">Failed n8n runs</h3>
      {health.workflowFailures.length === 0 ? (
        <p className="text-muted">None reported by n8n.</p>
      ) : (
        <ul className="divide-y divide-line rounded-xl border border-line bg-surface">
          {health.workflowFailures.map((failure) => (
            <li key={failure.executionId} className="px-4 py-3 text-sm">
              <p className="font-semibold break-words">
                {failure.workflowName}
                {failure.lastNodeExecuted ? `, stopped at “${failure.lastNodeExecuted}”` : ""}
              </p>
              <p className="break-words text-alert">{failure.message}</p>
              <p className="text-muted">
                Execution {failure.executionId}, reported {timeAgo(failure.reportedAt)}
                {failure.executionUrl ? (
                  <>
                    {". "}
                    <a
                      className="font-semibold text-board underline underline-offset-4"
                      href={failure.executionUrl}
                      target="_blank"
                      rel="noreferrer"
                    >
                      Open in n8n
                    </a>
                  </>
                ) : null}
              </p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Loans() {
  const today = useToday();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const status = REQUEST_STATUSES.find((value) => value === params.get("status"));
  const loans = useQuery(api.admin.loans, today ? { today, status } : "skip");

  return (
    <section aria-labelledby="loans-heading">
      <SectionHeader
        id="loans-heading"
        title="All loans and requests"
        count={loans?.length}
        action={
          <label className="flex items-center gap-2 text-sm font-semibold">
            Status
            <select
              className="field w-auto min-w-36"
              value={status ?? ""}
              onChange={(event) => {
                const next = REQUEST_STATUSES.find((value) => value === event.target.value);
                router.replace(next ? `${pathname}?status=${next}` : pathname, { scroll: false });
              }}
            >
              <option value="">All</option>
              {REQUEST_STATUSES.map((value) => (
                <option key={value} value={value}>
                  {STATUS_LABELS[value]}
                </option>
              ))}
            </select>
          </label>
        }
      />
      {loans === undefined || today === null ? (
        <ListSkeleton rows={2} label="Loading loans…" />
      ) : loans.length === 0 ? (
        <EmptyState title={status ? `No ${STATUS_LABELS[status].toLowerCase()} requests` : "No loans yet"}>
          {status ? "Try another status." : "Requests show up here as soon as neighbors start borrowing."}
        </EmptyState>
      ) : (
        <RequestCardList requests={loans} perspective="admin" today={today} />
      )}
    </section>
  );
}

function Members() {
  const users = useQuery(api.admin.users);
  const setTrusted = useMutation(api.admin.setTrustedLender);
  const toast = useToast();
  const toggle = useAction(setTrusted);
  const [togglingId, setTogglingId] = useState<Id<"users"> | null>(null);

  return (
    <section aria-labelledby="members-heading">
      <SectionHeader id="members-heading" title="Members" count={users?.length} />
      {toggle.error ? (
        <p role="alert" className="mb-3 text-sm font-medium text-alert">
          {toggle.error}
        </p>
      ) : null}
      {users === undefined ? (
        <ListSkeleton rows={2} label="Loading members…" />
      ) : (
        <ul className="divide-y divide-line rounded-xl border border-line bg-surface">
          {users.map((user) => (
            <li key={user._id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
              <div className="flex min-w-0 flex-wrap items-center gap-2">
                <span className="font-semibold break-words">{user.name}</span>
                {user.role === "admin" ? (
                  <span className="rounded-full bg-board px-2 py-0.5 text-xs font-semibold text-white">Admin</span>
                ) : null}
                {user.trustedLender ? <TrustedLender /> : null}
                <span className="tabular text-sm text-muted">
                  {user.activeListings} {user.activeListings === 1 ? "listing" : "listings"}
                </span>
              </div>
              <Button
                variant="secondary"
                size="sm"
                pending={toggle.pending && togglingId === user._id}
                pendingLabel="Saving…"
                disabled={toggle.pending}
                aria-pressed={user.trustedLender}
                onClick={async () => {
                  setTogglingId(user._id);
                  const trusted = !user.trustedLender;
                  if (await toggle.execute({ userId: user._id, trusted })) {
                    toast.show(trusted ? `${user.name} is now a Trusted Lender.` : `Removed Trusted Lender from ${user.name}.`);
                  }
                  setTogglingId(null);
                }}
              >
                {user.trustedLender ? "Remove Trusted Lender" : "Mark as Trusted Lender"}
              </Button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function AuditLog() {
  const entries = useQuery(api.admin.auditLog);
  return (
    <section aria-labelledby="audit-heading">
      <SectionHeader id="audit-heading" title="Audit log" />
      {entries === undefined ? (
        <ListSkeleton rows={2} label="Loading the audit log…" />
      ) : entries.length === 0 ? (
        <p className="text-muted">No admin actions yet.</p>
      ) : (
        <ol className="divide-y divide-line rounded-xl border border-line bg-surface text-sm">
          {entries.map((entry) => (
            <li key={entry._id} className="grid gap-1 px-4 py-3 sm:grid-cols-[9rem_1fr]">
              <span className="text-muted">{timeAgo(entry._creationTime)}</span>
              <span className="min-w-0 break-words">
                <span className="font-semibold">{entry.actorName}</span> {entry.detail}
              </span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
