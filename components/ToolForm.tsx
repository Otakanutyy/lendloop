"use client";

import { ImagePlus, Trash2 } from "lucide-react";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import {
  CATEGORIES,
  CATEGORY_LABELS,
  CONDITIONS,
  CONDITION_LABELS,
  LIMITS,
  type Category,
  type Condition,
} from "@/convex/model/domain";
import type { PhotoView } from "@/convex/model/views";
import { PHOTO_UPLOAD, photoFileProblem } from "@/lib/photos";
import { ToolPhoto } from "./ToolPhoto";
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

/** undefined keeps the current photo, null removes it, a File replaces it. */
export type PhotoChange = File | null | undefined;

const EMPTY: ToolDraft = { name: "", category: "power_tools", condition: "good", description: "" };

/** Add or edit a listing in a dialog. `initial` switches it to edit mode. */
export function ToolFormDialog({
  open,
  initial,
  initialPhoto = null,
  onSubmit,
  onClose,
}: {
  open: boolean;
  initial?: ToolDraft;
  initialPhoto?: PhotoView;
  onSubmit: (draft: ToolDraft, photo: PhotoChange) => Promise<unknown>;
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
          : "Neighbors see the photo, name, category, condition and description. The public page shows only the name and category."
      }
    >
      {open ? (
        <ToolForm
          initial={initial ?? EMPTY}
          initialPhoto={initialPhoto}
          editing={initial !== undefined}
          onSubmit={onSubmit}
          onCancel={onClose}
          onPendingChange={setPending}
        />
      ) : null}
    </Dialog>
  );
}

function ToolForm({
  initial,
  initialPhoto,
  editing,
  onSubmit,
  onCancel,
  onPendingChange,
}: {
  initial: ToolDraft;
  initialPhoto: PhotoView;
  editing: boolean;
  onSubmit: (draft: ToolDraft, photo: PhotoChange) => Promise<unknown>;
  onCancel: () => void;
  onPendingChange: (pending: boolean) => void;
}) {
  const [draft, setDraft] = useState<ToolDraft>(initial);
  const [photo, setPhoto] = useState<PhotoChange>(undefined);
  const save = useAction(async (next: ToolDraft, change: PhotoChange) => {
    onPendingChange(true);
    try {
      await onSubmit(next, change);
    } finally {
      onPendingChange(false);
    }
  });

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    await save.execute({ ...draft, name: draft.name.trim(), description: draft.description.trim() }, photo);
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      <PhotoPicker
        category={draft.category}
        name={draft.name}
        current={initialPhoto}
        change={photo}
        onChange={setPhoto}
        disabled={save.pending}
      />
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

/** The chosen photo, previewed in the same 4:3 crop the board uses. */
function PhotoPicker({
  category,
  name,
  current,
  change,
  onChange,
  disabled,
}: {
  category: Category;
  name: string;
  current: PhotoView;
  change: PhotoChange;
  onChange: (change: PhotoChange) => void;
  disabled: boolean;
}) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [preview, setPreview] = useState<{ file: File; url: string } | null>(null);

  // Free the previous preview's memory when it's replaced, and on close.
  useEffect(() => {
    if (preview === null) return;
    return () => URL.revokeObjectURL(preview.url);
  }, [preview]);

  const shown: PhotoView =
    change instanceof File
      ? preview?.file === change
        ? { url: preview.url, alt: `New photo of ${name || "the tool"}`, credit: null }
        : null
      : change === null
        ? null
        : current;

  return (
    <div className="grid gap-4 sm:grid-cols-[12rem_1fr] sm:items-start">
      <div className="w-48 max-w-full">
        <ToolPhoto photo={shown} category={category} sizes="12rem" priority />
      </div>
      <div className="min-w-0">
        <p className="text-sm font-semibold" id={`${id}-label`}>
          Photo
        </p>
        <p id={`${id}-hint`} className="mt-1 text-sm text-muted">
          Optional. JPEG, PNG or WebP up to {PHOTO_UPLOAD.maxBytes / 1024 / 1024} MB. The board crops it to 4:3 as
          shown, so keep the tool in the middle.
        </p>
        <input
          ref={input}
          id={id}
          type="file"
          accept={PHOTO_UPLOAD.accept}
          className="sr-only"
          aria-labelledby={`${id}-label`}
          aria-describedby={`${id}-hint`}
          tabIndex={-1}
          disabled={disabled}
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (!file) return;
            const reason = photoFileProblem(file);
            setProblem(reason);
            if (reason === null) {
              setPreview({ file, url: URL.createObjectURL(file) });
              onChange(file);
            }
          }}
        />
        <div className="mt-3 flex flex-wrap gap-2">
          <Button variant="secondary" size="sm" disabled={disabled} onClick={() => input.current?.click()}>
            <ImagePlus aria-hidden className="size-4" />
            {shown ? "Replace photo" : "Add a photo"}
          </Button>
          {shown ? (
            <Button
              variant="ghost"
              size="sm"
              disabled={disabled}
              onClick={() => {
                setProblem(null);
                onChange(current === null ? undefined : null);
              }}
            >
              <Trash2 aria-hidden className="size-4" />
              Remove photo
            </Button>
          ) : null}
        </div>
        {problem ? (
          <p role="alert" className="mt-2 text-sm font-medium text-alert">
            {problem}
          </p>
        ) : null}
      </div>
    </div>
  );
}
