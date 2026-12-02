"use client";

import { useMutation, useQuery } from "convex/react";
import { useState } from "react";
import { AvailabilityBadge } from "@/components/badges";
import { ToolForm } from "@/components/ToolForm";
import { Button, Empty, ErrorText, Loading, PageHeading, useSubmit } from "@/components/ui";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { CATEGORY_LABELS, CONDITION_LABELS } from "@/convex/model/domain";
import { useToday } from "@/lib/dates";

export default function ListingsPage() {
  const today = useToday();
  const tools = useQuery(api.tools.mine, today ? { today } : "skip");
  const createTool = useMutation(api.tools.create);
  const updateTool = useMutation(api.tools.update);
  const removeTool = useMutation(api.tools.remove);
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<Id<"tools"> | null>(null);
  const removal = useSubmit((toolId: Id<"tools">) => removeTool({ toolId }));

  return (
    <>
      <PageHeading
        title="My listings"
        lead="Tools you lend. Neighbors see the name, category, condition, and description."
        action={
          adding ? null : (
            <Button onClick={() => setAdding(true)}>List a tool</Button>
          )
        }
      />

      {adding ? (
        <section aria-label="New listing" className="mb-8 rounded-xl border border-line bg-surface p-5">
          <h2 className="mb-4 text-xl font-bold">List a tool</h2>
          <ToolForm
            submitLabel="List tool"
            onSubmit={async (draft) => {
              await createTool(draft);
              setAdding(false);
            }}
            onCancel={() => setAdding(false)}
          />
        </section>
      ) : null}

      <ErrorText message={removal.error} />

      {tools === undefined ? (
        <Loading />
      ) : tools.length === 0 ? (
        <Empty>You haven&apos;t listed anything yet. Start with the tool you use least.</Empty>
      ) : (
        <ul className="divide-y divide-line rounded-xl border border-line bg-surface">
          {tools.map((tool) => (
            <li key={tool._id} className="px-5 py-5">
              {editing === tool._id ? (
                <ToolForm
                  initial={{
                    name: tool.name,
                    category: tool.category,
                    condition: tool.condition,
                    description: tool.description,
                  }}
                  submitLabel="Save changes"
                  onSubmit={async (draft) => {
                    await updateTool({ toolId: tool._id, ...draft });
                    setEditing(null);
                  }}
                  onCancel={() => setEditing(null)}
                />
              ) : (
                <div className="grid gap-3 sm:grid-cols-[1fr_11rem_auto] sm:items-start">
                  <div className="min-w-0">
                    <h2 className="text-lg font-bold">{tool.name}</h2>
                    <p className="text-sm text-muted">
                      {CATEGORY_LABELS[tool.category]}, {CONDITION_LABELS[tool.condition].toLowerCase()}
                    </p>
                    <p className="mt-2 text-sm text-ink-soft">{tool.description}</p>
                    {tool.pendingRequestCount > 0 ? (
                      <p className="mt-2 text-sm font-semibold">
                        {tool.pendingRequestCount} pending{" "}
                        {tool.pendingRequestCount === 1 ? "request" : "requests"} in Incoming requests
                      </p>
                    ) : null}
                  </div>
                  <AvailabilityBadge availability={tool.availability} />
                  <div className="flex gap-2 sm:justify-end">
                    <Button variant="secondary" onClick={() => setEditing(tool._id)}>
                      Edit
                    </Button>
                    <Button
                      variant="danger"
                      disabled={removal.pending}
                      onClick={() => {
                        if (window.confirm(`Delete "${tool.name}"? Pending requests will be closed.`)) {
                          void removal.submit(tool._id);
                        }
                      }}
                    >
                      Delete
                    </Button>
                  </div>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
