"use client";

import { SignInButton, UserButton, useUser } from "@clerk/nextjs";
import {
  Authenticated,
  AuthLoading,
  Unauthenticated,
  useConvexConnectionState,
  useMutation,
  useQuery,
} from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { Hand, Inbox, LayoutGrid, Settings, ShieldCheck, Tags, WifiOff, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { api } from "@/convex/_generated/api";
import { NotificationBell } from "./NotificationBell";
import { ShadowBoard } from "./ShadowBoard";
import { Button, ButtonLink } from "./ui/Button";
import { ErrorState, Skeleton } from "./ui/States";
import { Wordmark } from "./Wordmark";

type Me = NonNullable<FunctionReturnType<typeof api.users.me>>;

const MeContext = createContext<Me | null>(null);

export function useMe(): Me {
  const me = useContext(MeContext);
  if (me === null) throw new Error("useMe must be used inside <AppShell>");
  return me;
}

type NavItem = { href: string; label: string; short: string; icon: LucideIcon };

const NAV: NavItem[] = [
  { href: "/browse", label: "Browse tools", short: "Browse", icon: LayoutGrid },
  { href: "/listings", label: "My listings", short: "Listings", icon: Tags },
  { href: "/requests", label: "My requests", short: "Requests", icon: Hand },
  { href: "/incoming", label: "Incoming requests", short: "Incoming", icon: Inbox },
];
const ADMIN_NAV: NavItem = { href: "/admin", label: "Admin", short: "Admin", icon: ShieldCheck };

export function AppShell({ children }: { children: ReactNode }) {
  return (
    <>
      <a
        href="#main"
        className="fixed left-3 top-3 z-50 -translate-y-20 rounded-lg bg-signal px-4 py-2 font-semibold text-ink focus-visible:translate-y-0"
      >
        Skip to content
      </a>
      <AuthLoading>
        <ShellSkeleton />
      </AuthLoading>
      <Unauthenticated>
        <SignedOut />
      </Unauthenticated>
      <Authenticated>
        <Member>{children}</Member>
      </Authenticated>
    </>
  );
}

function TopBar({ children }: { children?: ReactNode }) {
  return (
    <header className="on-board sticky top-0 z-30 bg-board text-white">
      <div className="mx-auto flex h-16 max-w-6xl items-center gap-6 px-4 sm:px-8">
        <Wordmark href="/browse" tone="chalk" />
        {children}
      </div>
    </header>
  );
}

function ShellSkeleton() {
  return (
    <>
      <TopBar />
      <div role="status" aria-label="Loading your board…" className="mx-auto max-w-6xl px-5 pt-10 sm:px-8">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="mt-4 h-5 w-96 max-w-full" />
        <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[0, 1, 2].map((index) => (
            <Skeleton key={index} className="h-56 rounded-2xl" />
          ))}
        </div>
      </div>
    </>
  );
}

function SignedOut() {
  return (
    <>
      <TopBar />
      <main id="main" className="mx-auto grid max-w-6xl items-center gap-10 px-5 py-12 sm:px-8 lg:grid-cols-2 lg:py-20">
        <div>
          <h1 className="display text-[2.25rem] sm:text-[3rem]">Sign in to use the board</h1>
          <p className="mt-4 max-w-md text-lg text-muted">
            You need an account to list tools, ask to borrow, and keep track of your loans.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <SignInButton mode="modal">
              <Button>Sign in to lend or borrow</Button>
            </SignInButton>
            <ButtonLink href="/" variant="secondary">
              See what&apos;s on the board
            </ButtonLink>
          </div>
        </div>
        <div className="hidden lg:block">
          <ShadowBoard />
        </div>
      </main>
    </>
  );
}

function Member({ children }: { children: ReactNode }) {
  const me = useQuery(api.users.me);
  const ensureCurrent = useMutation(api.users.ensureCurrent);
  const { isLoaded, user } = useUser();
  const [attempt, setAttempt] = useState(0);
  const [setupError, setSetupError] = useState<unknown>(undefined);
  const displayName = user?.fullName ?? user?.username ?? undefined;

  useEffect(() => {
    if (!isLoaded) return;
    let cancelled = false;
    ensureCurrent({ displayName }).catch((error: unknown) => {
      if (!cancelled) setSetupError(error);
    });
    return () => {
      cancelled = true;
    };
    // Sync once per sign-in (and per retry), not on every profile change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isLoaded, attempt, ensureCurrent]);

  if (me === undefined && setupError === undefined) return <ShellSkeleton />;

  if (!me) {
    return (
      <>
        <TopBar />
        <main id="main" className="mx-auto max-w-2xl px-5 py-16 sm:px-8">
          {setupError !== undefined ? (
            <ErrorState
              title="We couldn't set up your account"
              error={setupError}
              onRetry={() => {
                setSetupError(undefined);
                setAttempt((value) => value + 1);
              }}
            />
          ) : (
            <p role="status" className="text-lg text-muted">
              Setting up your account…
            </p>
          )}
        </main>
      </>
    );
  }

  const nav = me.role === "admin" ? [...NAV, ADMIN_NAV] : NAV;

  return (
    <MeContext.Provider value={me}>
      <TopBar>
        <DesktopNav items={nav} />
        <div className="ml-auto flex items-center gap-1 sm:gap-2">
          <NotificationBell />
          <SettingsLink />
          <div className="grid size-11 place-items-center">
            <UserButton />
          </div>
        </div>
      </TopBar>
      <ConnectionBanner />
      <main id="main" className="mx-auto w-full max-w-6xl px-4 pb-32 pt-8 sm:px-8 sm:pt-12 md:pb-24">
        {children}
      </main>
      <MobileNav items={nav} />
    </MeContext.Provider>
  );
}

function SettingsLink() {
  const pathname = usePathname();
  const active = isActive(pathname, "/settings");
  return (
    <Link
      href="/settings"
      aria-label="Settings"
      aria-current={active ? "page" : undefined}
      className={`grid size-11 place-items-center rounded-full transition-colors hover:bg-white/10 ${
        active ? "bg-white/15 text-signal" : "text-white"
      }`}
    >
      <Settings aria-hidden className="size-5" />
    </Link>
  );
}

function isActive(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}

function DesktopNav({ items }: { items: NavItem[] }) {
  const pathname = usePathname();
  return (
    <nav aria-label="Main" className="hidden h-full md:block">
      <ul className="flex h-full items-stretch gap-1">
        {items.map((item) => {
          const active = isActive(pathname, item.href);
          return (
            <li key={item.href} className="flex">
              <Link
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={`relative flex items-center px-3 text-[0.9375rem] font-semibold transition-colors ${
                  active ? "text-white" : "text-chalk/75 hover:text-white"
                }`}
              >
                {item.label}
                <span
                  aria-hidden
                  className={`absolute inset-x-3 bottom-0 h-1 rounded-t-full bg-signal transition-opacity ${
                    active ? "opacity-100" : "opacity-0"
                  }`}
                />
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

function MobileNav({ items }: { items: NavItem[] }) {
  const pathname = usePathname();
  return (
    <nav
      aria-label="Main"
      className="safe-bottom fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface/95 backdrop-blur md:hidden"
    >
      <ul className="flex">
        {items.map((item) => {
          const active = isActive(pathname, item.href);
          const Icon = item.icon;
          return (
            <li key={item.href} className="flex-1">
              <Link
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={`flex min-h-14 flex-col items-center justify-center gap-0.5 text-[0.6875rem] font-semibold ${
                  active ? "text-board" : "text-muted"
                }`}
              >
                <span
                  className={`grid h-7 w-12 place-items-center rounded-full transition-colors ${
                    active ? "bg-signal-soft" : ""
                  }`}
                >
                  <Icon aria-hidden className="size-5" strokeWidth={active ? 2.4 : 2} />
                </span>
                {item.short}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/** Shown when the live connection drops, so nobody thinks a change was lost. */
function ConnectionBanner() {
  const { isWebSocketConnected, hasEverConnected } = useConvexConnectionState();
  const disconnected = hasEverConnected && !isWebSocketConnected;
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (!disconnected) {
      const hide = setTimeout(() => setVisible(false), 0);
      return () => clearTimeout(hide);
    }
    const show = setTimeout(() => setVisible(true), 1500);
    return () => clearTimeout(show);
  }, [disconnected]);

  return (
    <div role="status" aria-live="polite">
      {visible ? (
        <div className="bg-signal-soft">
          <p className="mx-auto flex max-w-6xl items-center gap-2 px-4 py-2 text-sm font-medium sm:px-8">
            <WifiOff aria-hidden className="size-4 shrink-0" />
            You&apos;re offline. We&apos;ll reconnect and sync your changes automatically.
          </p>
        </div>
      ) : null}
    </div>
  );
}
