"use client";

import { useMutation, useQuery } from "convex/react";
import { useState, type FormEvent } from "react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { LIMITS, type Category } from "@/convex/model/domain";
import type { PhotoView } from "@/convex/model/views";
import { addDaysIso, daysInclusive, formatRange } from "@/lib/dates";
import { BookingCalendar, bookingOverlapping, type Booking } from "./BookingCalendar";
import { ToolPhoto } from "./ToolPhoto";
import { Button } from "./ui/Button";
import { Dialog } from "./ui/Dialog";
import { Field, FormError } from "./ui/Field";
import { useAction } from "./ui/States";
import { useToast } from "./ui/Toast";

/** Up to three days from tomorrow, stopping before the first booked day. */
function firstFreeRange(bookings: Booking[], today: string): { startDate: string; endDate: string } {
  let start = addDaysIso(today, 1);
  for (let tries = 0; tries < LIMITS.maxDaysAhead && bookingOverlapping(bookings, start, start); tries++) {
    start = addDaysIso(start, 1);
  }
  let end = start;
  while (daysInclusive(start, end) < 3 && !bookingOverlapping(bookings, addDaysIso(end, 1), addDaysIso(end, 1))) {
    end = addDaysIso(end, 1);
  }
  return { startDate: start, endDate: end };
}

export type BorrowTarget = {
  _id: Id<"tools">;
  name: string;
  category: Category;
  photo: PhotoView;
  description: string;
  lenderName: string;
};

export function BorrowDialog({
  tool,
  today,
  onClose,
}: {
  tool: BorrowTarget | null;
  today: string;
  onClose: () => void;
}) {
  return (
    <Dialog
      open={tool !== null}
      onClose={onClose}
      title={tool ? `Borrow ${tool.name}` : "Borrow"}
      description={tool ? `Lent by ${tool.lenderName}. They get a notification and answer here.` : undefined}
    >
      {tool ? <BorrowForm key={tool._id} tool={tool} today={today} onDone={onClose} /> : null}
    </Dialog>
  );
}

function BorrowForm({ tool, today, onDone }: { tool: BorrowTarget; today: string; onDone: () => void }) {
  const createRequest = useMutation(api.requests.create);
  const bookings = useQuery(api.tools.bookings, { toolId: tool._id, today });
  const toast = useToast();
  // Until the borrower picks, suggest the first free days once the bookings are in.
  const [picked, setPicked] = useState<{ startDate: string; endDate: string } | null>(null);
  const suggested = bookings ? firstFreeRange(bookings, today) : { startDate: "", endDate: "" };
  const { startDate, endDate } = picked ?? suggested;
  const [message, setMessage] = useState("");
  const send = useAction(createRequest);
  const lastDay = addDaysIso(today, LIMITS.maxDaysAhead);
  const latestEnd = startDate ? addDaysIso(startDate, LIMITS.maxLoanDays - 1) : lastDay;
  const days = startDate && endDate && endDate >= startDate ? daysInclusive(startDate, endDate) : null;
  const clash = days !== null && bookings ? bookingOverlapping(bookings, startDate, endDate) : null;

  function setRange(start: string, end: string) {
    setPicked({ startDate: start, endDate: end });
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (clash) return;
    const sent = await send.execute({
      toolId: tool._id,
      startDate,
      endDate,
      message: message.trim() || undefined,
    });
    if (sent) {
      toast.show(`Request sent. ${tool.lenderName} will get a notification.`);
      onDone();
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      <div className="flex items-start gap-4 rounded-xl bg-paper p-3">
        <div className="w-24 shrink-0 sm:w-28">
          <ToolPhoto photo={tool.photo} category={tool.category} sizes="7rem" priority />
        </div>
        <p className="min-w-0 text-[0.9375rem] text-ink break-words">{tool.description}</p>
      </div>

      {bookings === undefined ? (
        <div role="status" aria-label="Loading bookings…" className="skeleton h-80 rounded-xl" />
      ) : (
        <BookingCalendar
          today={today}
          lastDay={lastDay}
          maxLoanDays={LIMITS.maxLoanDays}
          bookings={bookings}
          startDate={startDate}
          endDate={endDate}
          onChange={setRange}
        />
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="From">
          {(control) => (
            <input
              {...control}
              name="startDate"
              type="date"
              className="field tabular"
              required
              min={today}
              max={lastDay}
              value={startDate}
              onChange={(event) => {
                const value = event.target.value;
                const resetEnd = value && (value > endDate || endDate > addDaysIso(value, LIMITS.maxLoanDays - 1));
                setRange(value, resetEnd ? value : endDate);
              }}
            />
          )}
        </Field>
        <Field label="Until">
          {(control) => (
            <input
              {...control}
              name="endDate"
              type="date"
              className="field tabular"
              required
              min={startDate || today}
              max={latestEnd}
              value={endDate}
              onChange={(event) => setRange(startDate, event.target.value)}
            />
          )}
        </Field>
      </div>
      <p
        className={`-mt-2 text-sm ${clash ? "font-semibold text-alert" : "text-muted"}`}
        aria-live="polite"
      >
        {clash
          ? `A neighbor has it ${formatRange(clash.startDate, clash.endDate)}. Pick days around that booking.`
          : days === null
            ? `Pick up to ${LIMITS.maxLoanDays} days.`
            : `${formatRange(startDate, endDate)}, ${days} ${days === 1 ? "day" : "days"}. Up to ${LIMITS.maxLoanDays} days.`}
      </p>

      <Field
        label="Note to the lender"
        hint="Optional. What it's for and when you could pick it up."
        counter={{ value: message.length, max: LIMITS.requestMessageMax }}
      >
        {(control) => (
          <textarea
            {...control}
            name="message"
            autoComplete="off"
            className="field min-h-24 resize-y"
            maxLength={LIMITS.requestMessageMax}
            value={message}
            onChange={(event) => setMessage(event.target.value)}
            placeholder="Putting up shelves on Saturday, can pick up Friday evening…"
          />
        )}
      </Field>

      <FormError message={send.error} />

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button variant="secondary" onClick={onDone} disabled={send.pending}>
          Cancel
        </Button>
        <Button type="submit" pending={send.pending} pendingLabel="Sending…" disabled={clash !== null || days === null}>
          Send request
        </Button>
      </div>
    </form>
  );
}
