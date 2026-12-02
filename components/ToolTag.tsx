import { MapPin } from "lucide-react";
import type { ReactNode } from "react";
import { CATEGORY_LABELS, CONDITION_LABELS, type Category, type Condition } from "@/convex/model/domain";
import type { PhotoView } from "@/convex/model/views";
import { AvailabilityMark, type Availability } from "./badges";
import { CategoryIcon } from "./CategoryIcon";
import { ToolPhoto } from "./ToolPhoto";

export type TagTool = {
  name: string;
  category: Category;
  condition: Condition;
  description: string;
  availability: Availability;
  photo: PhotoView;
  areaName: string | null;
};

/**
 * A tool as a hang tag: the punched hole above a 4:3 photo, then category,
 * name and condition, the description, and availability and actions at the
 * bottom behind a perforation.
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
    <article className="tag-hole flex h-full min-w-0 flex-col rounded-tag border border-line bg-surface px-4 pb-5 pt-8">
      <ToolPhoto photo={tool.photo} category={tool.category} out={out} />

      <div className="mt-4 px-1">
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted">
          <span className="inline-flex items-center gap-1.5">
            <CategoryIcon category={tool.category} className="size-4" />
            {CATEGORY_LABELS[tool.category]}
          </span>
          {tool.areaName ? (
            <span className="inline-flex min-w-0 items-center gap-1">
              <MapPin aria-hidden className="size-4 shrink-0" />
              <span className="truncate">{tool.areaName}</span>
            </span>
          ) : null}
        </p>
        <h2 className="mt-0.5 line-clamp-2 text-lg font-bold leading-snug break-words" title={tool.name}>
          {tool.name}
        </h2>
      </div>

      <p className="mt-2 px-1">
        <span className="inline-flex rounded-md bg-paper px-2 py-0.5 text-xs font-semibold text-ink">
          {CONDITION_LABELS[tool.condition]}
        </span>
      </p>
      <p className="mt-2 line-clamp-3 px-1 text-[0.9375rem] text-muted break-words">{tool.description}</p>

      <div className="mt-auto px-1 pt-4">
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
        <div key={index} className="rounded-tag border border-line bg-surface px-4 pb-5 pt-8">
          <div className="skeleton aspect-[4/3] rounded-lg" />
          <div className="mt-4 px-1">
            <div className="skeleton h-3.5 w-1/3" />
            <div className="skeleton mt-2 h-5 w-3/4" />
          </div>
          <div className="skeleton mx-1 mt-4 h-4" />
          <div className="skeleton mx-1 mt-2 h-4 w-2/3" />
          <div className="mx-1 mt-6 border-t border-dashed border-line pt-4">
            <div className="skeleton h-9 w-40" />
          </div>
        </div>
      ))}
    </div>
  );
}
