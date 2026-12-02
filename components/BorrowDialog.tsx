"use client";

import { useMutation } from "convex/react";
import { useState, type FormEvent } from "react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { LIMITS } from "@/convex/model/domain";
import { addDaysIso, daysInclusive, formatDay, formatRange } from "@/lib/dates";
import { Button } from "./ui/Button";
import { Dialog } from "./ui/Dialog";
import { Field, FormError } from "./ui/Field";
import { useAction } from "./ui/States";
import { useToast } from "./ui/Toast";

export type BorrowTarget = {
  _id: Id<"tools">;
  name: string;
  description: string;
  lenderName: string;
  /** First booked day after today, if any. The request must end before it. */
  nextBookingStart: string | null;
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
  const toast = useToast();
  const [startDate, setStartDate] = useState(addDaysIso(today, 1));
  const [endDate, setEndDate] = useState(addDaysIso(today, 3));
  const [message, setMessage] = useState("");
  const send = useAction(createRequest);
  const latestEnd = addDaysIso(startDate, LIMITS.maxLoanDays - 1);
  const days = startDate && endDate && endDate >= startDate ? daysInclusive(startDate, endDate) : null;

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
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
      {tool.description ? (
        <p className="rounded-xl bg-paper px-4 py-3 text-[0.9375rem] text-ink break-words">{tool.description}</p>
      ) : null}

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
              max={addDaysIso(today, LIMITS.maxDaysAhead)}
              value={startDate}
              onChange={(event) => {
                const value = event.target.value;
                setStartDate(value);
                if (value && (value > endDate || endDate > addDaysIso(value, LIMITS.maxLoanDays - 1))) {
                  setEndDate(value);
                }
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
              onChange={(event) => setEndDate(event.target.value)}
            />
          )}
        </Field>
      </div>
      <p className="-mt-2 text-sm text-muted" aria-live="polite">
        {days === null
          ? `Pick up to ${LIMITS.maxLoanDays} days.`
          : `${formatRange(startDate, endDate)}, ${days} ${days === 1 ? "day" : "days"}. Up to ${LIMITS.maxLoanDays} days.`}
        {tool.nextBookingStart ? ` Already booked from ${formatDay(tool.nextBookingStart)}.` : ""}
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
        <Button type="submit" pending={send.pending} pendingLabel="Sending…">
          Send request
        </Button>
      </div>
    </form>
  );
}
