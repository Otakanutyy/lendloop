import Link from "next/link";

/** A hook on a pegboard: the loop a tool hangs from. */
export function LoopMark({ className = "size-7" }: { className?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 32 32" className={className}>
      <path
        d="M16 6v8a5.5 5.5 0 1 0 5.5 5.5"
        fill="none"
        stroke="currentColor"
        strokeWidth="3.2"
        strokeLinecap="round"
      />
      <circle cx="16" cy="5" r="2.8" fill="var(--color-signal)" />
    </svg>
  );
}

export function Wordmark({ href = "/", tone = "ink" }: { href?: string; tone?: "ink" | "chalk" }) {
  return (
    <Link
      href={href}
      className={`inline-flex min-h-11 items-center gap-2 ${tone === "chalk" ? "text-white" : "text-ink"}`}
    >
      <LoopMark />
      <span className="display text-xl" translate="no">
        LendLoop
      </span>
    </Link>
  );
}
