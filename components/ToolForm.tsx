"use client";

import { useState, type FormEvent } from "react";
import {
  CATEGORIES,
  CATEGORY_LABELS,
  CONDITIONS,
  CONDITION_LABELS,
  LIMITS,
  type Category,
  type Condition,
} from "@/convex/model/domain";
import { Button, ErrorText, Label, useSubmit } from "./ui";

export type ToolDraft = {
  name: string;
  category: Category;
  condition: Condition;
  description: string;
};

const EMPTY: ToolDraft = { name: "", category: "power_tools", condition: "good", description: "" };

export function ToolForm({
  initial = EMPTY,
  submitLabel,
  onSubmit,
  onCancel,
}: {
  initial?: ToolDraft;
  submitLabel: string;
  onSubmit: (draft: ToolDraft) => Promise<unknown>;
  onCancel?: () => void;
}) {
  const [draft, setDraft] = useState<ToolDraft>(initial);
  const { submit, pending, error } = useSubmit(onSubmit);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (await submit(draft)) setDraft(initial === EMPTY ? EMPTY : draft);
  }

  return (
    <form onSubmit={handleSubmit} className="grid gap-4 sm:grid-cols-2">
      <div className="sm:col-span-2">
        <Label text="Tool name">
          <input
            className="field"
            required
            maxLength={LIMITS.toolNameMax}
            value={draft.name}
            onChange={(event) => setDraft({ ...draft, name: event.target.value })}
            placeholder="Cordless drill"
          />
        </Label>
      </div>
      <Label text="Category">
        <select
          className="field"
          value={draft.category}
          onChange={(event) => {
            const category = CATEGORIES.find((value) => value === event.target.value);
            if (category) setDraft({ ...draft, category });
          }}
        >
          {CATEGORIES.map((category) => (
            <option key={category} value={category}>
              {CATEGORY_LABELS[category]}
            </option>
          ))}
        </select>
      </Label>
      <Label text="Condition">
        <select
          className="field"
          value={draft.condition}
          onChange={(event) => {
            const condition = CONDITIONS.find((value) => value === event.target.value);
            if (condition) setDraft({ ...draft, condition });
          }}
        >
          {CONDITIONS.map((condition) => (
            <option key={condition} value={condition}>
              {CONDITION_LABELS[condition]}
            </option>
          ))}
        </select>
      </Label>
      <div className="sm:col-span-2">
        <Label text="Short description" hint={`${draft.description.length}/${LIMITS.toolDescriptionMax}`}>
          <textarea
            className="field min-h-24"
            required
            maxLength={LIMITS.toolDescriptionMax}
            value={draft.description}
            onChange={(event) => setDraft({ ...draft, description: event.target.value })}
            placeholder="What's included, anything to know before borrowing"
          />
        </Label>
      </div>
      <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : submitLabel}
        </Button>
        {onCancel ? (
          <Button variant="secondary" onClick={onCancel} disabled={pending}>
            Cancel
          </Button>
        ) : null}
        <ErrorText message={error} />
      </div>
    </form>
  );
}
