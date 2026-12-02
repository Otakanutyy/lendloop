"use client";

import { useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import { CATEGORIES, CATEGORY_LABELS } from "@/convex/model/domain";
import { useToday } from "@/lib/useToday";
import { CategoryIcon } from "./CategoryIcon";
import { EmptyState, Skeleton } from "./ui/States";
import { HeroActions } from "./HeroActions";

export function PublicShelf() {
  const today = useToday();
  const tools = useQuery(api.tools.listAvailablePublic, today ? { today } : "skip");

  if (tools === undefined) {
    return (
      <div role="status" aria-label="Loading the board…" className="grid gap-3 sm:grid-cols-2">
        {[0, 1, 2, 3].map((index) => (
          <div key={index} className="flex gap-4 rounded-2xl bg-surface p-4">
            <Skeleton className="size-11 shrink-0 rounded-xl" />
            <div className="flex-1">
              <Skeleton className="h-4 w-1/3" />
              <Skeleton className="mt-3 h-7 w-4/5" />
            </div>
          </div>
        ))}
      </div>
    );
  }

  if (tools.length === 0) {
    return (
      <EmptyState
        icon={<CategoryIcon category="hand_tools" className="size-10" strokeDasharray="3 3" />}
        title="The board is empty right now"
        action={<HeroActions />}
      >
        Every hook is free. Sign in and hang the first tool on your street.
      </EmptyState>
    );
  }

  const shelves = CATEGORIES.flatMap((category) => {
    const names = tools.filter((tool) => tool.category === category);
    return names.length > 0 ? [{ category, tools: names }] : [];
  });

  return (
    <ul className="grid gap-3 sm:grid-cols-2">
      {shelves.map((shelf) => (
        <li key={shelf.category} className="flex min-w-0 gap-4 rounded-2xl bg-surface p-4">
          <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-chalk text-board">
            <CategoryIcon category={shelf.category} className="size-6" />
          </span>
          <div className="min-w-0 flex-1">
            <h3 className="flex items-baseline justify-between gap-3 font-bold">
              {CATEGORY_LABELS[shelf.category]}
              <span className="tabular text-sm font-semibold text-muted">{shelf.tools.length}</span>
            </h3>
            <ul className="mt-2 flex flex-wrap gap-1.5">
              {shelf.tools.map((tool) => (
                <li
                  key={tool._id}
                  className="max-w-full truncate rounded-md border border-line px-2 py-0.5 text-sm"
                  title={tool.name}
                >
                  {tool.name}
                </li>
              ))}
            </ul>
          </div>
        </li>
      ))}
    </ul>
  );
}
