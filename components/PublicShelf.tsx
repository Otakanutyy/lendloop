"use client";

import { useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import { CATEGORIES, CATEGORY_LABELS } from "@/convex/model/domain";
import { useToday } from "@/lib/dates";

export function PublicShelf() {
  const today = useToday();
  const tools = useQuery(api.tools.listAvailablePublic, today ? { today } : "skip");

  if (tools === undefined) {
    return <p className="py-8 text-muted">Checking the shelf…</p>;
  }
  if (tools.length === 0) {
    return (
      <p className="py-8 text-muted">
        The shelf is empty right now. Sign in and list the first tool on your street.
      </p>
    );
  }

  const shelves = CATEGORIES.map((category) => ({
    category,
    tools: tools.filter((tool) => tool.category === category),
  })).filter((shelf) => shelf.tools.length > 0);

  return (
    <dl className="divide-y divide-line border-y border-line">
      {shelves.map((shelf) => (
        <div key={shelf.category} className="grid gap-2 py-4 sm:grid-cols-[12rem_1fr]">
          <dt className="font-display text-lg font-semibold">{CATEGORY_LABELS[shelf.category]}</dt>
          <dd>
            <ul className="flex flex-wrap gap-2">
              {shelf.tools.map((tool) => (
                <li
                  key={tool._id}
                  className="rounded-full border border-line bg-surface px-3 py-1 text-sm"
                >
                  {tool.name}
                </li>
              ))}
            </ul>
          </dd>
        </div>
      ))}
    </dl>
  );
}
