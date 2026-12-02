"use client";

import { X } from "lucide-react";
import { useEffect, useId, useRef, type ReactNode } from "react";
import { Button } from "./Button";

/**
 * Native modal dialog: the browser handles the focus trap, Escape and
 * returning focus to the control that opened it. On phones it sits at the
 * bottom of the screen like a sheet.
 */
export function Dialog({
  open,
  onClose,
  title,
  description,
  children,
  dismissible = true,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: ReactNode;
  children: ReactNode;
  /** False while a request is in flight, so the dialog can't be closed mid-save. */
  dismissible?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const titleId = useId();
  const descriptionId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
      // Start on the title so screen readers announce it, instead of on the close button.
      heading.current?.focus();
    }
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      aria-describedby={description ? descriptionId : undefined}
      onCancel={(event) => {
        event.preventDefault();
        if (dismissible) onClose();
      }}
      onClick={(event) => {
        if (event.target === ref.current && dismissible) onClose();
      }}
      className="m-0 mt-auto max-h-[92dvh] w-full max-w-none overscroll-contain rounded-t-2xl bg-surface p-0 text-ink shadow-2xl open:flex open:flex-col sm:m-auto sm:max-w-lg sm:rounded-2xl"
    >
      {open ? (
        <>
          <div className="flex items-start justify-between gap-4 border-b border-line px-5 pb-4 pt-5">
            <div className="min-w-0">
              <h2 id={titleId} ref={heading} tabIndex={-1} className="text-xl font-bold break-words outline-none">
                {title}
              </h2>
              {description ? (
                <div id={descriptionId} className="mt-1 text-sm text-muted">
                  {description}
                </div>
              ) : null}
            </div>
            <Button
              variant="ghost"
              size="sm"
              className="-mr-2 -mt-1 size-10 shrink-0 px-0"
              aria-label="Close"
              disabled={!dismissible}
              onClick={onClose}
            >
              <X aria-hidden className="size-5" />
            </Button>
          </div>
          <div className="safe-bottom overflow-y-auto px-5 pb-5 pt-4">{children}</div>
        </>
      ) : null}
    </dialog>
  );
}

/** Asks before something that can't be undone. */
export function ConfirmDialog({
  open,
  title,
  body,
  confirmLabel,
  pendingLabel,
  pending,
  error,
  onConfirm,
  onClose,
}: {
  open: boolean;
  title: string;
  body: ReactNode;
  confirmLabel: string;
  pendingLabel: string;
  pending: boolean;
  error?: string | null;
  onConfirm: () => void;
  onClose: () => void;
}) {
  return (
    <Dialog open={open} onClose={onClose} title={title} dismissible={!pending}>
      <div className="space-y-4">
        <div className="text-[0.9375rem] text-ink">{body}</div>
        {error ? (
          <p role="alert" className="rounded-lg bg-alert-soft px-3 py-2 text-sm font-medium text-alert">
            {error}
          </p>
        ) : null}
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={onClose} disabled={pending}>
            Keep it
          </Button>
          <Button variant="danger" onClick={onConfirm} pending={pending} pendingLabel={pendingLabel}>
            {confirmLabel}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
