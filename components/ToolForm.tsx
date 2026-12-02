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
import { Button } from "./ui/Button";
import { Dialog } from "./ui/Dialog";
import { Field, FormError } from "./ui/Field";
import { useAction } from "./ui/States";

export type ToolDraft = {
  name: string;
  category: Category;
  condition: Condition;
  description: string;
};

const EMPTY: ToolDraft = { name: "", category: "power_tools", condition: "good", description: "" };

/** Add or edit a listing in a dialog. `initial` switches it to edit mode. */
export function ToolFormDialog({
  open,
  initial,
  onSubmit,
  onClose,
}: {
  open: boolean;
  initial?: ToolDraft;
  onSubmit: (draft: ToolDraft) => Promise<unknown>;
  onClose: () => void;
}) {
  const [pending, setPending] = useState(false);
  return (
    <Dialog
      open={open}
      onClose={onClose}
      dismissible={!pending}
      title={initial ? "Edit listing" : "List a tool"}
      description={
        initial
          ? "Changes show up for neighbors right away."
          : "Neighbors see the name, category, condition and description. The public page shows only the name."
      }
    >
      {open ? (
        <ToolForm initial={initial ?? EMPTY} editing={initial !== undefined} onSubmit={onSubmit} onCancel={onClose} onPendingChange={setPending} />
      ) : null}
    </Dialog>
  );
}

function ToolForm({
  initial,
  editing,
  onSubmit,
  onCancel,
  onPendingChange,
}: {
  initial: ToolDraft;
  editing: boolean;
  onSubmit: (draft: ToolDraft) => Promise<unknown>;
  onCancel: () => void;
  onPendingChange: (pending: boolean) => void;
}) {
  const [draft, setDraft] = useState<ToolDraft>(initial);
  const save = useAction(async (next: ToolDraft) => {
    onPendingChange(true);
    try {
      await onSubmit(next);
    } finally {
      onPendingChange(false);
    }
  });

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    await save.execute({ ...draft, name: draft.name.trim(), description: draft.description.trim() });
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      <Field label="Tool name" counter={{ value: draft.name.length, max: LIMITS.toolNameMax }}>
        {(control) => (
          <input
            {...control}
            name="name"
            autoComplete="off"
            className="field"
            required
            maxLength={LIMITS.toolNameMax}
            value={draft.name}
            onChange={(event) => setDraft({ ...draft, name: event.target.value })}
            placeholder="Cordless drill, 18V…"
          />
        )}
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Category">
          {(control) => (
            <select
              {...control}
              name="category"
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
          )}
        </Field>
        <Field label="Condition">
          {(control) => (
            <select
              {...control}
              name="condition"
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
          )}
        </Field>
      </div>
      <Field
        label="Description"
        hint="What's included, and anything to know before borrowing."
        counter={{ value: draft.description.length, max: LIMITS.toolDescriptionMax }}
      >
        {(control) => (
          <textarea
            {...control}
            name="description"
            autoComplete="off"
            className="field min-h-28 resize-y"
            required
            maxLength={LIMITS.toolDescriptionMax}
            value={draft.description}
            onChange={(event) => setDraft({ ...draft, description: event.target.value })}
            placeholder="Two batteries, charger and a bit set in the case…"
          />
        )}
      </Field>

      <FormError message={save.error} />

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button variant="secondary" onClick={onCancel} disabled={save.pending}>
          Cancel
        </Button>
        <Button type="submit" pending={save.pending} pendingLabel="Saving…">
          {editing ? "Save changes" : "List tool"}
        </Button>
      </div>
    </form>
  );
}
