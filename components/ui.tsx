"use client";

import { useState, type ButtonHTMLAttributes, type ReactNode } from "react";
import { errorMessage } from "@/lib/errors";

type Variant = "primary" | "secondary" | "quiet" | "danger";

const VARIANTS: Record<Variant, string> = {
  primary: "bg-ink text-white hover:bg-ink-soft disabled:bg-ink/50",
  secondary: "border border-line bg-surface text-ink hover:border-ink/40 disabled:text-muted",
  quiet: "text-ink underline-offset-4 hover:underline disabled:text-muted",
  danger: "border border-stamp/40 bg-surface text-stamp hover:bg-stamp-soft disabled:opacity-60",
};

export function Button({
  variant = "primary",
  className = "",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  const base = variant === "quiet" ? "px-1 py-1" : "rounded-lg px-3.5 py-2";
  return (
    <button
      type="button"
      className={`${base} text-sm font-semibold transition-colors disabled:cursor-not-allowed ${VARIANTS[variant]} ${className}`}
      {...props}
    />
  );
}

export function Label({ text, hint, children }: { text: string; hint?: string; children: ReactNode }) {
  return (
    <label className="flex flex-col gap-1.5 text-sm">
      <span className="font-semibold">
        {text}
        {hint ? <span className="ml-2 font-normal text-muted">{hint}</span> : null}
      </span>
      {children}
    </label>
  );
}

export function PageHeading({ title, lead, action }: { title: string; lead?: string; action?: ReactNode }) {
  return (
    <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
      <div className="max-w-2xl">
        <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">{title}</h1>
        {lead ? <p className="mt-2 text-muted">{lead}</p> : null}
      </div>
      {action}
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return (
    <div className="rounded-xl border border-dashed border-line px-6 py-10 text-center text-muted">
      {children}
    </div>
  );
}

export function Loading({ label = "Loading…" }: { label?: string }) {
  return (
    <p role="status" className="py-10 text-center text-muted">
      {label}
    </p>
  );
}

export function ErrorText({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <p role="alert" className="text-sm font-medium text-stamp">
      {message}
    </p>
  );
}

export function useSubmit<Args>(run: (args: Args) => Promise<unknown>) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function submit(args: Args): Promise<boolean> {
    setPending(true);
    setError(null);
    try {
      await run(args);
      return true;
    } catch (caught) {
      setError(errorMessage(caught));
      return false;
    } finally {
      setPending(false);
    }
  }
  return { submit, pending, error, clearError: () => setError(null) };
}
