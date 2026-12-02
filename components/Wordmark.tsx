import Link from "next/link";

export function Wordmark({ href = "/" }: { href?: string }) {
  return (
    <Link href={href} className="group inline-flex items-center gap-2" aria-label="LendLoop home">
      <svg aria-hidden viewBox="0 0 32 32" className="size-7">
        <circle cx="16" cy="16" r="13" fill="none" stroke="currentColor" strokeWidth="3.2" />
        <path d="M16 3a13 13 0 0 1 12.2 8.5" fill="none" stroke="var(--color-tag)" strokeWidth="3.2" strokeLinecap="round" />
        <circle cx="16" cy="16" r="3.4" fill="currentColor" />
      </svg>
      <span className="font-display text-xl font-bold tracking-tight">LendLoop</span>
    </Link>
  );
}
