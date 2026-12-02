"use client";

import { useMutation } from "convex/react";
import { useState, type FormEvent } from "react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { LIMITS } from "@/convex/model/domain";
import { addDaysIso } from "@/lib/dates";
import { Button, ErrorText, Label, useSubmit } from "./ui";

export function BorrowForm({
  toolId,
  toolName,
  today,
  onDone,
}: {
  toolId: Id<"tools">;
  toolName: string;
  today: string;
  onDone: () => void;
}) {
  const createRequest = useMutation(api.requests.create);
  const [startDate, setStartDate] = useState(addDaysIso(today, 1));
  const [endDate, setEndDate] = useState(addDaysIso(today, 3));
  const [message, setMessage] = useState("");
  const { submit, pending, error } = useSubmit(createRequest);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (await submit({ toolId, startDate, endDate, message: message || undefined })) onDone();
  }

  return (
    <form
      onSubmit={handleSubmit}
      aria-label={`Request to borrow ${toolName}`}
      className="mt-4 grid gap-4 rounded-xl border border-line bg-paper p-4 sm:grid-cols-[auto_auto_1fr]"
    >
      <Label text="From">
        <input
          type="date"
          className="field"
          required
          min={today}
          max={addDaysIso(today, LIMITS.maxDaysAhead)}
          value={startDate}
          onChange={(event) => {
            setStartDate(event.target.value);
            if (event.target.value > endDate) setEndDate(event.target.value);
          }}
        />
      </Label>
      <Label text="Until">
        <input
          type="date"
          className="field"
          required
          min={startDate}
          max={addDaysIso(startDate, LIMITS.maxLoanDays - 1)}
          value={endDate}
          onChange={(event) => setEndDate(event.target.value)}
        />
      </Label>
      <Label text="Note to the lender" hint="optional">
        <input
          className="field"
          maxLength={LIMITS.requestMessageMax}
          value={message}
          onChange={(event) => setMessage(event.target.value)}
          placeholder="What it's for, when you can pick it up"
        />
      </Label>
      <div className="flex flex-wrap items-center gap-3 sm:col-span-3">
        <Button type="submit" disabled={pending}>
          {pending ? "Sending…" : "Send request"}
        </Button>
        <Button variant="secondary" onClick={onDone} disabled={pending}>
          Cancel
        </Button>
        <ErrorText message={error} />
      </div>
    </form>
  );
}
