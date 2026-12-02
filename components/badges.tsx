import { BadgeCheck, Star } from "lucide-react";
import type { FunctionReturnType } from "convex/server";
import type { api } from "@/convex/_generated/api";
import { formatDay } from "@/lib/dates";

export type Availability = FunctionReturnType<typeof api.tools.list>[number]["availability"];

/**
 * Availability is shown by shape, not only by color: a solid slot means the
 * tool is on the board, a dashed outline means it is out.
 */
export function AvailabilityMark({ availability }: { availability: Availability }) {
  if (availability.kind === "on_loan") {
    return (
      <span className="flex items-start gap-2 text-sm">
        <span
          aria-hidden
          className={`mt-0.5 size-4 shrink-0 rounded-[3px] border-2 border-dashed ${
            availability.overdue ? "border-alert" : "border-field-line"
          }`}
        />
        <span>
          <span className={`font-semibold ${availability.overdue ? "text-alert" : "text-ink"}`}>
            {availability.overdue ? "Out, overdue" : "Out on loan"}
          </span>
          <span className="block text-muted">
            {availability.overdue ? `Was due ${formatDay(availability.until)}` : `Back ${formatDay(availability.until)}`}
          </span>
        </span>
      </span>
    );
  }
  return (
    <span className="flex items-start gap-2 text-sm">
      <span aria-hidden className="mt-0.5 size-4 shrink-0 rounded-[3px] bg-go" />
      <span>
        <span className="font-semibold text-go">On the board</span>
        <span className="block text-muted">
          {availability.nextBookingStart
            ? `Free until ${formatDay(availability.nextBookingStart)}`
            : "Ready to borrow"}
        </span>
      </span>
    </span>
  );
}

export function DueStamp({ endDate, overdue }: { endDate: string; overdue: boolean }) {
  return overdue ? (
    <span className="stamp text-alert">Overdue since {formatDay(endDate)}</span>
  ) : (
    <span className="stamp text-board">Due back {formatDay(endDate)}</span>
  );
}

export function TrustedLender({ compact = false }: { compact?: boolean }) {
  return (
    <span
      title="An admin marked this neighbor as a Trusted Lender"
      className="inline-flex items-center gap-1 rounded-full bg-signal-soft px-2 py-0.5 text-xs font-semibold text-ink"
    >
      <BadgeCheck aria-hidden className="size-3.5 text-board" />
      {compact ? "Trusted" : "Trusted Lender"}
    </span>
  );
}

/** Average stars from neighbors who borrowed from or lent to this person. */
export function RatingMark({ rating }: { rating: { average: number; count: number } | null }) {
  if (rating === null) return null;
  const average = rating.average.toFixed(1);
  const from = `${rating.count} ${rating.count === 1 ? "rating" : "ratings"}`;
  return (
    <span className="tabular inline-flex items-center gap-1 text-sm" title={`${average} out of 5 from ${from}`}>
      <Star aria-hidden className="size-3.5 fill-signal text-ink" strokeWidth={1.5} />
      <span aria-hidden className="font-semibold text-ink">
        {average}
      </span>
      <span aria-hidden className="text-muted">
        ({rating.count})
      </span>
      <span className="sr-only">
        Rated {average} out of 5 from {from}
      </span>
    </span>
  );
}
