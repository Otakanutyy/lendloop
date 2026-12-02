import type { ReactNode } from "react";
import { CATEGORY_LABELS, CONDITION_LABELS, type Category, type Condition } from "@/convex/model/domain";
import { AvailabilityMark, type Availability } from "./badges";
import { CategoryIcon } from "./CategoryIcon";

export type TagTool = {
  name: string;
  category: Category;
  condition: Condition;
  description: string;
  availability: Availability;
};

/**
 * A tool as a hang tag: category, name and condition on top, description in
 * the middle, availability and actions at the bottom.
 */
export function ToolTag({
  tool,
  meta,
  actions,
}: {
  tool: TagTool;
  /** Who lends it, or how many requests are waiting. */
  meta?: ReactNode;
  actions?: ReactNode;
}) {
  const out = tool.availability.kind === "on_loan";
  return (
    <article className="tag-hole flex h-full min-w-0 flex-col rounded-tag border border-line bg-surface p-5">
      <div className="flex items-start gap-3 pr-6">
        <span
          className={`grid size-11 shrink-0 place-items-center rounded-xl ${
            out ? "border-2 border-dashed border-field-line text-muted" : "bg-chalk text-board"
          }`}
        >
          <CategoryIcon category={tool.category} className="size-6" strokeDasharray={out ? "3 3" : undefined} />
        </span>
        <div className="min-w-0">
          <p className="text-sm text-muted">{CATEGORY_LABELS[tool.category]}</p>
          <h2 className="line-clamp-2 text-lg font-bold leading-snug break-words" title={tool.name}>
            {tool.name}
          </h2>
        </div>
      </div>

      <p className="mt-3">
        <span className="inline-flex rounded-md bg-paper px-2 py-0.5 text-xs font-semibold text-ink">
          {CONDITION_LABELS[tool.condition]}
        </span>
      </p>
      <p className="mt-2 line-clamp-3 text-[0.9375rem] text-muted break-words">{tool.description}</p>

      <div className="mt-auto pt-4">
        <div className="space-y-3 border-t border-dashed border-line pt-4">
          <AvailabilityMark availability={tool.availability} />
          {meta ? <div className="text-sm">{meta}</div> : null}
          {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
        </div>
      </div>
    </article>
  );
}

export function ToolGrid({ children }: { children: ReactNode }) {
  return <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{children}</ul>;
}

export function ToolGridSkeleton({ count = 6 }: { count?: number }) {
  return (
    <div role="status" aria-label="Loading tools…" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {Array.from({ length: count }, (_, index) => (
        <div key={index} className="rounded-tag border border-line bg-surface p-5">
          <div className="flex gap-3">
            <div className="skeleton size-11 rounded-xl" />
            <div className="flex-1">
              <div className="skeleton h-3.5 w-1/3" />
              <div className="skeleton mt-2 h-5 w-3/4" />
            </div>
          </div>
          <div className="skeleton mt-4 h-4 w-full" />
          <div className="skeleton mt-2 h-4 w-2/3" />
          <div className="mt-6 border-t border-dashed border-line pt-4">
            <div className="skeleton h-9 w-40" />
          </div>
        </div>
      ))}
    </div>
  );
}
