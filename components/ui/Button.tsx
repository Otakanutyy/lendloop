import Link from "next/link";
import type { ButtonHTMLAttributes, ComponentProps, ReactNode } from "react";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger" | "on-board";
export type ButtonSize = "md" | "sm";

const BASE =
  "inline-flex items-center justify-center gap-2 rounded-lg font-semibold whitespace-nowrap select-none transition-[background-color,border-color,color,box-shadow] duration-150 disabled:pointer-events-none";

const SIZES: Record<ButtonSize, string> = {
  md: "min-h-11 px-4 text-[0.9375rem]",
  sm: "min-h-9 px-3 text-sm",
};

const VARIANTS: Record<ButtonVariant, string> = {
  primary: "bg-board text-white hover:bg-board-deep active:bg-ink disabled:bg-board/45",
  secondary:
    "border border-field-line bg-surface text-ink hover:border-ink hover:bg-chalk active:bg-line disabled:text-muted disabled:border-line",
  ghost: "text-ink hover:bg-ink/6 active:bg-ink/10 disabled:text-muted",
  danger:
    "border border-alert/45 bg-surface text-alert hover:border-alert hover:bg-alert-soft active:bg-alert/15 disabled:opacity-55",
  "on-board": "bg-signal text-ink hover:bg-white active:bg-chalk disabled:opacity-60",
};

export function buttonClass({
  variant = "primary",
  size = "md",
  className = "",
}: {
  variant?: ButtonVariant;
  size?: ButtonSize;
  className?: string;
} = {}): string {
  return `${BASE} ${SIZES[size]} ${VARIANTS[variant]} ${className}`;
}

function Spinner() {
  return (
    <svg aria-hidden viewBox="0 0 24 24" className="size-4 animate-spin" fill="none">
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity="0.3" strokeWidth="3" />
      <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

export function Button({
  variant = "primary",
  size = "md",
  pending = false,
  pendingLabel,
  className = "",
  children,
  disabled,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
  pending?: boolean;
  pendingLabel?: string;
}) {
  return (
    <button
      type="button"
      className={buttonClass({ variant, size, className })}
      disabled={disabled || pending}
      aria-busy={pending || undefined}
      {...props}
    >
      {pending ? <Spinner /> : null}
      {pending && pendingLabel ? pendingLabel : children}
    </button>
  );
}

export function ButtonLink({
  variant = "primary",
  size = "md",
  className = "",
  children,
  ...props
}: ComponentProps<typeof Link> & { variant?: ButtonVariant; size?: ButtonSize; children: ReactNode }) {
  return (
    <Link className={buttonClass({ variant, size, className })} {...props}>
      {children}
    </Link>
  );
}
