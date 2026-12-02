"use client";

import { RotateCw, TriangleAlert } from "lucide-react";
import { Component, useState, type ErrorInfo, type ReactNode } from "react";
import { errorMessage } from "@/lib/errors";
import { Button } from "./Button";

export function PageHeader({
  title,
  lead,
  action,
}: {
  title: string;
  lead?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="mb-8 flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
      <div className="min-w-0 max-w-2xl">
        <h1 className="display text-[2rem] sm:text-[2.75rem]">{title}</h1>
        {lead ? <p className="mt-3 text-muted">{lead}</p> : null}
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </div>
  );
}

export function SectionHeader({
  id,
  title,
  count,
  action,
}: {
  id?: string;
  title: string;
  count?: number;
  action?: ReactNode;
}) {
  return (
    <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
      <h2 id={id} className="flex items-baseline gap-2 text-xl font-bold">
        {title}
        {count !== undefined ? <span className="tabular text-base font-semibold text-muted">{count}</span> : null}
      </h2>
      {action}
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  children,
  action,
}: {
  icon?: ReactNode;
  title: string;
  children?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center rounded-2xl border-2 border-dashed border-field-line/60 px-6 py-12 text-center">
      {icon ? <div className="mb-4 text-field-line">{icon}</div> : null}
      <p className="text-lg font-bold">{title}</p>
      {children ? <div className="mt-1 max-w-md text-muted">{children}</div> : null}
      {action ? <div className="mt-5">{action}</div> : null}
    </div>
  );
}

export function ErrorState({
  title = "This didn't load",
  error,
  onRetry,
}: {
  title?: string;
  error?: unknown;
  onRetry?: () => void;
}) {
  return (
    <div role="alert" className="flex flex-col items-start gap-3 rounded-2xl border border-alert/30 bg-alert-soft px-5 py-5">
      <div className="flex items-start gap-3">
        <TriangleAlert aria-hidden className="mt-0.5 size-5 shrink-0 text-alert" />
        <div>
          <p className="font-bold text-ink">{title}</p>
          <p className="mt-0.5 text-sm text-ink">
            {error === undefined ? "Check your connection, then try again." : errorMessage(error)}
          </p>
        </div>
      </div>
      {onRetry ? (
        <Button variant="secondary" size="sm" onClick={onRetry}>
          <RotateCw aria-hidden className="size-4" />
          Try again
        </Button>
      ) : null}
    </div>
  );
}

/**
 * Catches a failed query inside one section so the rest of the page keeps
 * working. "Try again" remounts the section, which resubscribes the query.
 */
export class SectionBoundary extends Component<
  { title?: string; children: ReactNode },
  { error: unknown; attempt: number }
> {
  state = { error: undefined as unknown, attempt: 0 };

  static getDerivedStateFromError(error: unknown) {
    return { error };
  }

  componentDidCatch(error: unknown, info: ErrorInfo) {
    console.error(error, info.componentStack);
  }

  render() {
    if (this.state.error !== undefined) {
      return (
        <ErrorState
          title={this.props.title}
          error={this.state.error}
          onRetry={() => this.setState(({ attempt }) => ({ error: undefined, attempt: attempt + 1 }))}
        />
      );
    }
    return <div key={this.state.attempt}>{this.props.children}</div>;
  }
}

export function Skeleton({ className = "" }: { className?: string }) {
  return <div aria-hidden className={`skeleton ${className}`} />;
}

/** Placeholder rows shaped like the content that is loading, so nothing jumps. */
export function ListSkeleton({ rows = 3, label = "Loading…" }: { rows?: number; label?: string }) {
  return (
    <div role="status" aria-label={label} className="space-y-3">
      {Array.from({ length: rows }, (_, index) => (
        <div key={index} className="rounded-2xl border border-line bg-surface p-5">
          <Skeleton className="h-5 w-2/5" />
          <Skeleton className="mt-3 h-4 w-3/5" />
          <Skeleton className="mt-2 h-4 w-1/3" />
        </div>
      ))}
    </div>
  );
}

/**
 * Runs a mutation and tracks its pending and error state. Returns true when
 * it succeeded so callers can close a dialog or show a toast.
 */
export function useAction<Args extends unknown[]>(run: (...args: Args) => Promise<unknown>) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function execute(...args: Args): Promise<boolean> {
    if (pending) return false;
    setPending(true);
    setError(null);
    try {
      await run(...args);
      return true;
    } catch (caught) {
      setError(errorMessage(caught));
      return false;
    } finally {
      setPending(false);
    }
  }

  return { execute, pending, error, reset: () => setError(null) };
}
