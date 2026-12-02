"use client";

import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import type { Id } from "@/convex/_generated/dataModel";
import { MapPin, Search, X } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useDeferredValue, useEffect, useState } from "react";
import { useMe } from "@/components/AppShell";
import { RatingMark, TrustedLender } from "@/components/badges";
import { BorrowDialog, type BorrowTarget } from "@/components/BorrowDialog";
import { CategoryIcon } from "@/components/CategoryIcon";
import { ToolGrid, ToolGridSkeleton, ToolTag } from "@/components/ToolTag";
import { Button, ButtonLink } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/Dialog";
import { EmptyState, PageHeader, SectionBoundary, useAction } from "@/components/ui/States";
import { useToast } from "@/components/ui/Toast";
import { api } from "@/convex/_generated/api";
import { CATEGORIES, CATEGORY_LABELS, type Category } from "@/convex/model/domain";
import { useToday } from "@/lib/useToday";

type BrowseTool = FunctionReturnType<typeof api.tools.list>[number];

function parseCategory(value: string | null): Category | undefined {
  return CATEGORIES.find((category) => category === value);
}

type Filters = { category?: Category; q?: string; area?: string };

export function BrowseView() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const me = useMe();
  const category = parseCategory(params.get("category"));
  const areaParam = params.get("area") ?? undefined;
  const [search, setSearch] = useState(params.get("q") ?? "");
  const areas = useQuery(api.areas.list);
  // Only an area that exists reaches the query; a stale link falls back to all.
  const area = areas?.find((item) => item._id === areaParam);
  const areaPending = areaParam !== undefined && areas === undefined;

  function setParams(next: Filters) {
    const query = new URLSearchParams();
    if (next.category) query.set("category", next.category);
    if (next.area) query.set("area", next.area);
    if (next.q) query.set("q", next.q);
    const qs = query.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  }

  const current: Filters = { category, area: area?._id, q: search.trim() || undefined };

  // Keep the search term in the URL without a navigation per keystroke.
  useEffect(() => {
    const currentQ = params.get("q") ?? "";
    if (search.trim() === currentQ) return;
    const timer = setTimeout(() => setParams({ ...current, q: search.trim() || undefined }), 300);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  return (
    <>
      <PageHeader
        title="Browse tools"
        lead="Everything your neighbors lend. Ask for the days you need and the lender gets a notification."
      />

      <div className="mb-6 space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row">
          <div className="relative max-w-md flex-1">
            <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 size-5 -translate-y-1/2 text-muted" />
            <label htmlFor="tool-search" className="sr-only">
              Search tools
            </label>
            <input
              id="tool-search"
              type="search"
              name="q"
              autoComplete="off"
              spellCheck={false}
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search by name or description…"
              className="field pl-10"
            />
          </div>
          {areas && areas.length > 0 ? (
            <div className="relative sm:w-64">
              <MapPin aria-hidden className="pointer-events-none absolute left-3 top-1/2 size-5 -translate-y-1/2 text-muted" />
              <label htmlFor="area-filter" className="sr-only">
                Neighborhood
              </label>
              <select
                id="area-filter"
                name="area"
                className="field pl-10"
                value={area?._id ?? ""}
                onChange={(event) => setParams({ ...current, area: event.target.value || undefined })}
              >
                <option value="">All neighborhoods</option>
                {areas.map((item) => (
                  <option key={item._id} value={item._id}>
                    {item._id === me.areaId ? `${item.name} (yours)` : item.name}
                  </option>
                ))}
              </select>
            </div>
          ) : null}
        </div>

        <div className="scroll-fade -mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0 sm:[mask-image:none]">
          <div role="group" aria-label="Filter by category" className="flex w-max gap-2 pb-1 sm:w-auto sm:flex-wrap">
            {[undefined, ...CATEGORIES].map((value) => {
              const active = value === category;
              return (
                <button
                  key={value ?? "all"}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setParams({ ...current, category: value })}
                  className={`inline-flex min-h-10 items-center gap-2 rounded-full border px-3.5 text-sm font-semibold transition-colors ${
                    active
                      ? "border-board bg-board text-white"
                      : "border-line bg-surface text-ink hover:border-field-line"
                  }`}
                >
                  {value ? <CategoryIcon category={value} className="size-4" /> : null}
                  {value ? CATEGORY_LABELS[value] : "All tools"}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <SectionBoundary title="The tools didn't load">
        {areaPending ? (
          <ToolGridSkeleton />
        ) : (
          <BrowseResults
            category={category}
            area={area ? { _id: area._id, name: area.name } : undefined}
            search={search.trim()}
            onClearCategory={() => setParams({ ...current, category: undefined })}
            onClearArea={() => setParams({ ...current, area: undefined })}
            onClearSearch={() => {
              setSearch("");
              setParams({ ...current, q: undefined });
            }}
          />
        )}
      </SectionBoundary>
    </>
  );
}

function matches(tool: BrowseTool, term: string): boolean {
  const needle = term.toLocaleLowerCase();
  return (
    tool.name.toLocaleLowerCase().includes(needle) || tool.description.toLocaleLowerCase().includes(needle)
  );
}

function BrowseResults({
  category,
  area,
  search,
  onClearCategory,
  onClearArea,
  onClearSearch,
}: {
  category: Category | undefined;
  area: { _id: Id<"areas">; name: string } | undefined;
  search: string;
  onClearCategory: () => void;
  onClearArea: () => void;
  onClearSearch: () => void;
}) {
  const me = useMe();
  const today = useToday();
  const toast = useToast();
  const tools = useQuery(api.tools.list, today ? { today, category, areaId: area?._id } : "skip");
  const deferredSearch = useDeferredValue(search);
  const [borrowing, setBorrowing] = useState<BorrowTarget | null>(null);
  const [removing, setRemoving] = useState<BrowseTool | null>(null);
  const removeTool = useMutation(api.tools.remove);
  const removal = useAction(removeTool);

  if (tools === undefined || today === null) return <ToolGridSkeleton />;

  if (tools.length === 0) {
    if (area) {
      return (
        <EmptyState
          icon={<MapPin className="size-10" />}
          title={`Nothing listed in ${area.name}${category ? ` under ${CATEGORY_LABELS[category].toLowerCase()}` : ""} yet`}
          action={
            <Button variant="secondary" onClick={onClearArea}>
              Show every neighborhood
            </Button>
          }
        >
          Neighbors nearby haven&apos;t listed anything here. Look further afield, or lend yours.
        </EmptyState>
      );
    }
    return category ? (
      <EmptyState
        icon={<CategoryIcon category={category} className="size-10" strokeDasharray="3 3" />}
        title={`No ${CATEGORY_LABELS[category].toLowerCase()} on the board yet`}
        action={
          <Button variant="secondary" onClick={onClearCategory}>
            Show all tools
          </Button>
        }
      >
        Neighbors haven&apos;t listed anything in this category. Try another one, or lend yours.
      </EmptyState>
    ) : (
      <EmptyState
        icon={<CategoryIcon category="hand_tools" className="size-10" strokeDasharray="3 3" />}
        title="Nothing on the board yet"
        action={<ButtonLink href="/listings?new=1">List the first tool</ButtonLink>}
      >
        Be the first on your street. Neighbors will see it here as soon as you list it.
      </EmptyState>
    );
  }

  const visible = deferredSearch ? tools.filter((tool) => matches(tool, deferredSearch)) : tools;

  return (
    <>
      <p className="tabular mb-4 text-sm text-muted" aria-live="polite">
        {visible.length === tools.length
          ? `${tools.length} ${tools.length === 1 ? "tool" : "tools"}`
          : `${visible.length} of ${tools.length} tools match “${deferredSearch}”`}
      </p>

      {visible.length === 0 ? (
        <EmptyState
          icon={<Search className="size-10" />}
          title={`No tools match “${deferredSearch}”`}
          action={
            <Button variant="secondary" onClick={onClearSearch}>
              <X aria-hidden className="size-4" />
              Clear search
            </Button>
          }
        >
          Check the spelling, or search for a broader word like “saw” or “ladder”.
        </EmptyState>
      ) : (
        <ToolGrid>
          {visible.map((tool) => (
            <li key={tool._id}>
              <ToolTag
                tool={tool}
                meta={
                  tool.isMine ? (
                    <span className="font-semibold">Your listing</span>
                  ) : (
                    <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span className="min-w-0 break-words">Lent by {tool.owner.name}</span>
                      <RatingMark rating={tool.owner.rating} />
                      {tool.owner.trustedLender ? <TrustedLender compact /> : null}
                    </span>
                  )
                }
                actions={
                  <>
                    {tool.isMine ? (
                      <ButtonLink href="/listings" variant="secondary" size="sm">
                        Manage in My listings
                      </ButtonLink>
                    ) : tool.myPendingRequestId ? (
                      <ButtonLink href="/requests" variant="secondary" size="sm">
                        Request sent, view it
                      </ButtonLink>
                    ) : (
                      <Button
                        size="sm"
                        onClick={() =>
                          setBorrowing({
                            _id: tool._id,
                            name: tool.name,
                            category: tool.category,
                            photo: tool.photo,
                            description: tool.description,
                            lenderName: tool.owner.name,
                          })
                        }
                      >
                        Request to borrow
                      </Button>
                    )}
                    {me.role === "admin" && !tool.isMine ? (
                      <Button
                        variant="ghost"
                        size="sm"
                        className="ml-auto text-alert hover:bg-alert-soft"
                        aria-label={`Remove ${tool.name} (admin)`}
                        onClick={() => {
                          removal.reset();
                          setRemoving(tool);
                        }}
                      >
                        Remove
                      </Button>
                    ) : null}
                  </>
                }
              />
            </li>
          ))}
        </ToolGrid>
      )}

      <BorrowDialog tool={borrowing} today={today} onClose={() => setBorrowing(null)} />

      <ConfirmDialog
        open={removing !== null}
        title={removing ? `Remove “${removing.name}”?` : "Remove listing?"}
        body={
          removing ? (
            <p>
              This takes {removing.owner.name}&apos;s listing off the board and closes its pending requests. The
              removal is recorded in the audit log.
            </p>
          ) : null
        }
        confirmLabel="Remove listing"
        pendingLabel="Removing…"
        pending={removal.pending}
        error={removal.error}
        onClose={() => setRemoving(null)}
        onConfirm={async () => {
          if (!removing) return;
          if (await removal.execute({ toolId: removing._id })) {
            toast.show(`Removed “${removing.name}”.`);
            setRemoving(null);
          }
        }}
      />
    </>
  );
}
