import { useId, type ReactNode } from "react";

/**
 * A labelled form control. The control is rendered by the caller through a
 * render prop so it can receive the generated id and describedby wiring.
 */
export function Field({
  label,
  hint,
  error,
  counter,
  children,
  className = "",
}: {
  label: string;
  hint?: string;
  error?: string | null;
  counter?: { value: number; max: number };
  children: (control: { id: string; "aria-describedby"?: string; "aria-invalid"?: true }) => ReactNode;
  className?: string;
}) {
  const id = useId();
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const describedBy = [hint ? hintId : null, error ? errorId : null].filter(Boolean).join(" ");
  const nearLimit = counter !== undefined && counter.value > counter.max * 0.9;

  return (
    <div className={`flex min-w-0 flex-col gap-1.5 ${className}`}>
      <div className="flex items-baseline justify-between gap-3">
        <label htmlFor={id} className="text-sm font-semibold">
          {label}
        </label>
        {counter ? (
          <span className={`tabular text-xs ${nearLimit ? "font-semibold text-alert" : "text-muted"}`}>
            {counter.value}/{counter.max}
          </span>
        ) : null}
      </div>
      {children({
        id,
        "aria-describedby": describedBy || undefined,
        "aria-invalid": error ? true : undefined,
      })}
      {hint ? (
        <p id={hintId} className="text-sm text-muted">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={errorId} className="text-sm font-medium text-alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}

/** A form-level error, announced when it appears. */
export function FormError({ message }: { message: string | null }) {
  return (
    <div aria-live="polite" className="min-h-0 empty:hidden">
      {message ? (
        <p className="rounded-lg border border-alert/30 bg-alert-soft px-3 py-2 text-sm font-medium text-alert">
          {message}
        </p>
      ) : null}
    </div>
  );
}
