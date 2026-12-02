import type { FunctionReturnType } from "convex/server";
import type { api } from "@/convex/_generated/api";
import { formatDay } from "@/lib/dates";

type Availability = FunctionReturnType<typeof api.tools.list>[number]["availability"];

export function DueStamp({ endDate, overdue }: { endDate: string; overdue: boolean }) {
  return overdue ? (
    <span className="stamp text-stamp">Overdue since {formatDay(endDate)}</span>
  ) : (
    <span className="stamp text-ink">Due back {formatDay(endDate)}</span>
  );
}

export function TrustedLender() {
  return (
    <span
      title="An admin has marked this neighbor as a Trusted Lender"
      className="inline-flex items-center gap-1 rounded-full bg-tag-soft px-2 py-0.5 text-xs font-semibold text-ink"
    >
      <svg aria-hidden viewBox="0 0 16 16" className="size-3.5 fill-tag">
        <path d="M8 1.5 9.9 5.4l4.3.6-3.1 3 .7 4.3L8 11.3l-3.8 2 .7-4.3-3.1-3 4.3-.6z" />
      </svg>
      Trusted Lender
    </span>
  );
}

export function AvailabilityBadge({ availability }: { availability: Availability }) {
  if (availability.kind === "on_loan") {
    return availability.overdue ? (
      <span className="text-sm font-semibold text-stamp">Overdue</span>
    ) : (
      <span className="text-sm text-muted">On loan until {formatDay(availability.until)}</span>
    );
  }
  return (
    <span className="flex flex-col text-sm">
      <span className="font-semibold text-go">Available</span>
      {availability.nextBookingStart ? (
        <span className="text-muted">Booked from {formatDay(availability.nextBookingStart)}</span>
      ) : null}
    </span>
  );
}
