"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useRef, useState, type KeyboardEvent } from "react";
import { addDaysIso, daysInclusive, formatRange, localIsoDate } from "@/lib/dates";

export type Booking = { startDate: string; endDate: string };

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const monthTitle = new Intl.DateTimeFormat(undefined, { month: "long", year: "numeric" });
const dayLabel = new Intl.DateTimeFormat(undefined, { weekday: "long", day: "numeric", month: "long" });

function parts(iso: string): [number, number, number] {
  const [year, month, day] = iso.split("-").map(Number);
  return [year, month - 1, day];
}

function monthKey(iso: string): string {
  return iso.slice(0, 7);
}

function shiftMonth(key: string, by: number): string {
  const [year, month] = key.split("-").map(Number);
  return localIsoDate(new Date(year, month - 1 + by, 1)).slice(0, 7);
}

/** Days of the month view, Monday first, padded with nulls before the 1st. */
function monthCells(key: string): Array<string | null> {
  const [year, month] = key.split("-").map(Number);
  const first = new Date(year, month - 1, 1);
  const lead = (first.getDay() + 6) % 7;
  const count = new Date(year, month, 0).getDate();
  return [
    ...Array.from({ length: lead }, () => null),
    ...Array.from({ length: count }, (_, index) => localIsoDate(new Date(year, month - 1, index + 1))),
  ];
}

export function bookingOverlapping(bookings: Booking[], startDate: string, endDate: string): Booking | null {
  return bookings.find((booking) => booking.startDate <= endDate && booking.endDate >= startDate) ?? null;
}

/**
 * Pick a start day, then an end day. Booked days are drawn as dashed outlines
 * (out on loan, like the shadow board) and can't be picked. Arrow keys move
 * between days; only one day is in the tab order.
 */
export function BookingCalendar({
  today,
  lastDay,
  maxLoanDays,
  bookings,
  startDate,
  endDate,
  onChange,
}: {
  today: string;
  lastDay: string;
  maxLoanDays: number;
  bookings: Booking[];
  startDate: string;
  endDate: string;
  onChange: (startDate: string, endDate: string) => void;
}) {
  const [month, setMonth] = useState(monthKey(startDate || today));
  const [pickingEnd, setPickingEnd] = useState(false);
  const [focusDay, setFocusDay] = useState(startDate || today);
  const grid = useRef<HTMLDivElement>(null);

  const booked = (day: string) => bookings.some((b) => day >= b.startDate && day <= b.endDate);
  const selectable = (day: string) => day >= today && day <= lastDay && !booked(day);
  const inRange = (day: string) => startDate !== "" && endDate !== "" && day >= startDate && day <= endDate;

  function choose(day: string) {
    if (!selectable(day)) return;
    const extendsRange =
      pickingEnd &&
      day >= startDate &&
      daysInclusive(startDate, day) <= maxLoanDays &&
      bookingOverlapping(bookings, startDate, day) === null;
    if (extendsRange) {
      onChange(startDate, day);
      setPickingEnd(false);
    } else {
      onChange(day, day);
      setPickingEnd(true);
    }
    setFocusDay(day);
  }

  function moveFocus(event: KeyboardEvent<HTMLDivElement>) {
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[event.key];
    if (step === undefined) return;
    event.preventDefault();
    const next = addDaysIso(focusDay, step);
    if (next < today || next > lastDay) return;
    setFocusDay(next);
    setMonth(monthKey(next));
    requestAnimationFrame(() => {
      grid.current?.querySelector<HTMLButtonElement>(`[data-day="${next}"]`)?.focus();
    });
  }

  const [year, monthIndex] = parts(`${month}-01`);
  const cells = monthCells(month);
  const firstMonth = monthKey(today);
  const lastMonth = monthKey(lastDay);
  const tabDay = monthKey(focusDay) === month ? focusDay : cells.find((day) => day && selectable(day));
  const upcoming = bookings.filter((booking) => booking.endDate >= today).slice(0, 4);

  return (
    <div className="rounded-xl border border-line bg-surface p-3 sm:p-4">
      <div className="mb-2 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setMonth(shiftMonth(month, -1))}
          disabled={month <= firstMonth}
          aria-label="Previous month"
          className="grid size-10 place-items-center rounded-lg text-ink hover:bg-paper disabled:text-line disabled:hover:bg-transparent"
        >
          <ChevronLeft aria-hidden className="size-5" />
        </button>
        <p className="font-bold" aria-live="polite">
          {monthTitle.format(new Date(year, monthIndex, 1))}
        </p>
        <button
          type="button"
          onClick={() => setMonth(shiftMonth(month, 1))}
          disabled={month >= lastMonth}
          aria-label="Next month"
          className="grid size-10 place-items-center rounded-lg text-ink hover:bg-paper disabled:text-line disabled:hover:bg-transparent"
        >
          <ChevronRight aria-hidden className="size-5" />
        </button>
      </div>

      <div className="grid grid-cols-7 text-center text-xs font-semibold text-muted" aria-hidden>
        {WEEKDAYS.map((weekday) => (
          <span key={weekday} className="py-1">
            {weekday}
          </span>
        ))}
      </div>
      <div
        ref={grid}
        role="group"
        aria-label={pickingEnd ? "Pick the last day" : "Pick the first day"}
        onKeyDown={moveFocus}
        className="tabular grid grid-cols-7 gap-y-1"
      >
        {cells.map((day, index) => {
          if (day === null) return <span key={`pad-${index}`} />;
          const isBooked = booked(day);
          const enabled = selectable(day);
          const selected = inRange(day);
          const edge = day === startDate || day === endDate;
          const label = `${dayLabel.format(new Date(...parts(day)))}${isBooked ? ", booked" : ""}${
            day === today ? ", today" : ""
          }`;
          return (
            <button
              key={day}
              type="button"
              data-day={day}
              tabIndex={day === tabDay ? 0 : -1}
              disabled={!enabled}
              aria-pressed={selected}
              aria-label={label}
              onClick={() => choose(day)}
              className={`relative mx-auto grid size-10 place-items-center rounded-lg text-sm font-semibold transition-colors ${
                edge
                  ? "bg-board text-white"
                  : selected
                    ? "bg-chalk text-ink"
                    : isBooked
                      ? "border-2 border-dashed border-field-line text-muted"
                      : enabled
                        ? "text-ink hover:bg-paper"
                        : "text-line"
              }`}
            >
              {Number(day.slice(8))}
              {day === today ? (
                <span aria-hidden className="absolute bottom-1 size-1 rounded-full bg-current" />
              ) : null}
            </button>
          );
        })}
      </div>

      <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden className="size-3 rounded-sm bg-board" />
          Your dates
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden className="size-3 rounded-sm border-2 border-dashed border-field-line" />
          Booked by a neighbor
        </span>
      </div>
      {upcoming.length > 0 ? (
        <p className="mt-2 text-sm text-muted">
          Booked {upcoming.map((booking) => formatRange(booking.startDate, booking.endDate)).join(", ")}
          {bookings.length > upcoming.length ? ", and more" : ""}.
        </p>
      ) : null}
    </div>
  );
}
