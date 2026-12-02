"use client";

import { useMutation, useQuery } from "convex/react";
import { useState } from "react";
import { useMe } from "@/components/AppShell";
import { TrustedLender } from "@/components/badges";
import { RequestList } from "@/components/RequestList";
import { Button, Empty, ErrorText, Loading, PageHeading, useSubmit } from "@/components/ui";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { REQUEST_STATUSES, type RequestStatus } from "@/convex/model/domain";
import { timeAgo, useToday } from "@/lib/dates";

const STATUS_LABELS: Record<RequestStatus, string> = {
  pending: "Pending",
  approved: "Approved",
  declined: "Declined",
  cancelled: "Cancelled",
  returned: "Returned",
};

export default function AdminPage() {
  const me = useMe();
  if (me.role !== "admin") {
    return <Empty>This page is for admins.</Empty>;
  }
  return (
    <>
      <PageHeading
        title="Admin"
        lead="Moderate listings from Browse tools. Here you can see every loan, mark Trusted Lenders, and check that automations are healthy."
      />
      <div className="space-y-14">
        <AutomationHealth />
        <Loans />
        <Members />
        <AuditLog />
      </div>
    </>
  );
}

function SectionTitle({ children }: { children: string }) {
  return <h2 className="mb-4 text-2xl font-bold">{children}</h2>;
}

function AutomationHealth() {
  const health = useQuery(api.admin.automationHealth);
  const retry = useMutation(api.admin.retryDelivery);
  const retrying = useSubmit((eventId: string) => retry({ eventId }));
  if (health === undefined) return <Loading />;

  const counts = [
    { label: "Waiting to send", value: health.outbox.pending },
    { label: "Sending now", value: health.outbox.delivering },
    { label: "Failed", value: health.outbox.failed },
    { label: "Skipped (n8n not set up)", value: health.outbox.skipped },
  ];

  return (
    <section aria-labelledby="automation-heading">
      <h2 id="automation-heading" className="mb-4 text-2xl font-bold">
        Automation health
      </h2>
      <dl className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {counts.map((count) => (
          <div key={count.label} className="rounded-xl border border-line bg-surface px-4 py-3">
            <dt className="text-sm text-muted">{count.label}</dt>
            <dd
              className={`font-display text-3xl font-bold ${
                count.label === "Failed" && count.value > 0 ? "text-stamp" : ""
              }`}
            >
              {count.value}
            </dd>
          </div>
        ))}
      </dl>

      <h3 className="mb-2 text-lg font-bold">Notifications that need attention</h3>
      <ErrorText message={retrying.error} />
      {health.problemDeliveries.length === 0 ? (
        <p className="mb-6 text-sm text-muted">Every notification reached n8n.</p>
      ) : (
        <ul className="mb-6 divide-y divide-line rounded-xl border border-line bg-surface">
          {health.problemDeliveries.map((delivery) => (
            <li key={delivery.eventId} className="flex flex-wrap items-start justify-between gap-3 px-4 py-3">
              <div className="min-w-0 text-sm">
                <p className="font-semibold">
                  {delivery.type === "request.created" ? "New request" : "Status change"} for{" "}
                  {delivery.toolName}
                </p>
                <p className="text-muted">
                  {delivery.status}, {delivery.attempts} {delivery.attempts === 1 ? "attempt" : "attempts"},
                  created {timeAgo(delivery.createdAt)}
                </p>
                {delivery.lastError ? <p className="break-words text-stamp">{delivery.lastError}</p> : null}
              </div>
              {delivery.status === "failed" || delivery.status === "skipped" ? (
                <Button
                  variant="secondary"
                  disabled={retrying.pending}
                  onClick={() => void retrying.submit(delivery.eventId)}
                >
                  Retry
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      )}

      <h3 className="mb-2 text-lg font-bold">Failed n8n runs</h3>
      {health.workflowFailures.length === 0 ? (
        <p className="text-sm text-muted">No failed runs reported by n8n.</p>
      ) : (
        <ul className="divide-y divide-line rounded-xl border border-line bg-surface">
          {health.workflowFailures.map((failure) => (
            <li key={failure.executionId} className="px-4 py-3 text-sm">
              <p className="font-semibold">
                {failure.workflowName}
                {failure.lastNodeExecuted ? `, stopped at "${failure.lastNodeExecuted}"` : ""}
              </p>
              <p className="break-words text-stamp">{failure.message}</p>
              <p className="text-muted">
                Execution {failure.executionId}, reported {timeAgo(failure.reportedAt)}
                {failure.executionUrl ? (
                  <>
                    {" "}
                    <a className="font-semibold text-ink underline" href={failure.executionUrl} target="_blank" rel="noreferrer">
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
  const [status, setStatus] = useState<RequestStatus | undefined>(undefined);
  const loans = useQuery(api.admin.loans, today ? { today, status } : "skip");
  return (
    <section>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <SectionTitle>All loans and requests</SectionTitle>
        <label className="flex items-center gap-2 text-sm font-semibold">
          Status
          <select
            className="field w-auto"
            value={status ?? ""}
            onChange={(event) =>
              setStatus(REQUEST_STATUSES.find((value) => value === event.target.value))
            }
          >
            <option value="">All</option>
            {REQUEST_STATUSES.map((value) => (
              <option key={value} value={value}>
                {STATUS_LABELS[value]}
              </option>
            ))}
          </select>
        </label>
      </div>
      {today === null ? (
        <Loading />
      ) : (
        <RequestList requests={loans} perspective="admin" today={today} empty="No loans match this filter." />
      )}
    </section>
  );
}

function Members() {
  const users = useQuery(api.admin.users);
  const setTrusted = useMutation(api.admin.setTrustedLender);
  const toggle = useSubmit((args: { userId: Id<"users">; trusted: boolean }) => setTrusted(args));
  return (
    <section>
      <SectionTitle>Members</SectionTitle>
      <ErrorText message={toggle.error} />
      {users === undefined ? (
        <Loading />
      ) : (
        <ul className="divide-y divide-line rounded-xl border border-line bg-surface">
          {users.map((user) => (
            <li key={user._id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold">{user.name}</span>
                {user.role === "admin" ? (
                  <span className="rounded-full bg-ink px-2 py-0.5 text-xs font-semibold text-white">Admin</span>
                ) : null}
                {user.trustedLender ? <TrustedLender /> : null}
                <span className="text-sm text-muted">
                  {user.activeListings} {user.activeListings === 1 ? "listing" : "listings"}
                </span>
              </div>
              <Button
                variant="secondary"
                disabled={toggle.pending}
                onClick={() => void toggle.submit({ userId: user._id, trusted: !user.trustedLender })}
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
    <section>
      <SectionTitle>Audit log</SectionTitle>
      {entries === undefined ? (
        <Loading />
      ) : entries.length === 0 ? (
        <p className="text-sm text-muted">No admin actions yet.</p>
      ) : (
        <ol className="divide-y divide-line rounded-xl border border-line bg-surface text-sm">
          {entries.map((entry) => (
            <li key={entry._id} className="grid gap-1 px-4 py-3 sm:grid-cols-[10rem_1fr]">
              <span className="text-muted">{timeAgo(entry._creationTime)}</span>
              <span>
                <span className="font-semibold">{entry.actorName}</span> {entry.detail}
              </span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
