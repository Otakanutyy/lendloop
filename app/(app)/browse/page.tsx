"use client";

import { useMutation, useQuery } from "convex/react";
import { useState } from "react";
import { useMe } from "@/components/AppShell";
import { AvailabilityBadge, TrustedLender } from "@/components/badges";
import { BorrowForm } from "@/components/BorrowForm";
import { Button, Empty, ErrorText, Loading, PageHeading, useSubmit } from "@/components/ui";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { CATEGORIES, CATEGORY_LABELS, CONDITION_LABELS, type Category } from "@/convex/model/domain";
import { useToday } from "@/lib/dates";

export default function BrowsePage() {
  const me = useMe();
  const today = useToday();
  const [category, setCategory] = useState<Category | undefined>(undefined);
  const [borrowing, setBorrowing] = useState<Id<"tools"> | null>(null);
  const tools = useQuery(api.tools.list, today ? { today, category } : "skip");
  const removeTool = useMutation(api.tools.remove);
  const removal = useSubmit((toolId: Id<"tools">) => removeTool({ toolId }));

  return (
    <>
      <PageHeading
        title="Browse tools"
        lead="Everything your neighbors are lending. Ask for the dates you need and the lender gets a notification."
      />

      <div role="group" aria-label="Filter by category" className="mb-6 flex flex-wrap gap-2">
        {[undefined, ...CATEGORIES].map((value) => {
          const active = value === category;
          return (
            <button
              key={value ?? "all"}
              type="button"
              aria-pressed={active}
              onClick={() => setCategory(value)}
              className={`rounded-full border px-3 py-1 text-sm font-semibold ${
                active ? "border-ink bg-ink text-white" : "border-line bg-surface hover:border-ink/40"
              }`}
            >
              {value ? CATEGORY_LABELS[value] : "All"}
            </button>
          );
        })}
      </div>

      <ErrorText message={removal.error} />

      {tools === undefined || today === null ? (
        <Loading />
      ) : tools.length === 0 ? (
        <Empty>
          {category
            ? `No ${CATEGORY_LABELS[category].toLowerCase()} listed yet.`
            : "No tools listed yet. Add the first one under My listings."}
        </Empty>
      ) : (
        <ul className="divide-y divide-line rounded-xl border border-line bg-surface">
          {tools.map((tool) => (
            <li key={tool._id} className="px-5 py-5">
              <div className="grid gap-3 sm:grid-cols-[1fr_11rem_auto] sm:items-start">
                <div className="min-w-0">
                  <h2 className="text-lg font-bold">{tool.name}</h2>
                  <p className="text-sm text-muted">
                    {CATEGORY_LABELS[tool.category]}, {CONDITION_LABELS[tool.condition].toLowerCase()}
                  </p>
                  <p className="mt-2 text-sm text-ink-soft">{tool.description}</p>
                  <p className="mt-2 flex flex-wrap items-center gap-2 text-sm">
                    <span>{tool.isMine ? "Your listing" : `Lent by ${tool.owner.name}`}</span>
                    {tool.owner.trustedLender ? <TrustedLender /> : null}
                  </p>
                </div>
                <AvailabilityBadge availability={tool.availability} />
                <div className="flex flex-wrap gap-2 sm:justify-end">
                  {tool.isMine ? null : tool.myPendingRequestId ? (
                    <span className="text-sm font-semibold text-muted">Request sent</span>
                  ) : (
                    <Button
                      variant={borrowing === tool._id ? "secondary" : "primary"}
                      onClick={() => setBorrowing(borrowing === tool._id ? null : tool._id)}
                    >
                      Request to borrow
                    </Button>
                  )}
                  {me.role === "admin" && !tool.isMine ? (
                    <Button
                      variant="danger"
                      disabled={removal.pending}
                      onClick={() => {
                        if (window.confirm(`Remove "${tool.name}" by ${tool.owner.name}? Pending requests will be closed.`)) {
                          void removal.submit(tool._id);
                        }
                      }}
                    >
                      Remove listing
                    </Button>
                  ) : null}
                </div>
              </div>
              {borrowing === tool._id ? (
                <BorrowForm
                  toolId={tool._id}
                  toolName={tool.name}
                  today={today}
                  onDone={() => setBorrowing(null)}
                />
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
