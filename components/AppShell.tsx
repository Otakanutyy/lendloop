"use client";

import { SignInButton, UserButton, useUser } from "@clerk/nextjs";
import { Authenticated, AuthLoading, Unauthenticated, useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { createContext, useContext, useEffect, useRef, type ReactNode } from "react";
import { api } from "@/convex/_generated/api";
import { NotificationBell } from "./NotificationBell";
import { Button, Loading } from "./ui";
import { Wordmark } from "./Wordmark";

type Me = NonNullable<FunctionReturnType<typeof api.users.me>>;

const MeContext = createContext<Me | null>(null);

export function useMe(): Me {
  const me = useContext(MeContext);
  if (me === null) throw new Error("useMe must be used inside <AppShell>");
  return me;
}

const NAV = [
  { href: "/browse", label: "Browse tools" },
  { href: "/listings", label: "My listings" },
  { href: "/requests", label: "My requests" },
  { href: "/incoming", label: "Incoming requests" },
] as const;

export function AppShell({ children }: { children: ReactNode }) {
  return (
    <>
      <AuthLoading>
        <Loading />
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

function SignedOut() {
  return (
    <main className="mx-auto flex max-w-md flex-col items-start gap-4 px-6 py-24">
      <Wordmark />
      <h1 className="text-3xl font-bold">Sign in to keep going</h1>
      <p className="text-muted">You need an account to list tools, ask to borrow, and see your loans.</p>
      <SignInButton mode="modal">
        <Button>Sign in to lend or borrow</Button>
      </SignInButton>
    </main>
  );
}

function Member({ children }: { children: ReactNode }) {
  const me = useQuery(api.users.me);
  const ensureCurrent = useMutation(api.users.ensureCurrent);
  const { user } = useUser();
  const synced = useRef(false);

  useEffect(() => {
    if (synced.current || user === undefined) return;
    synced.current = true;
    void ensureCurrent({ displayName: user?.fullName ?? user?.username ?? undefined });
  }, [ensureCurrent, user]);

  if (!me) return <Loading label="Setting up your account…" />;

  return (
    <MeContext.Provider value={me}>
      <Header me={me} />
      <main className="mx-auto w-full max-w-5xl px-5 pb-24 pt-10 sm:px-8">{children}</main>
    </MeContext.Provider>
  );
}

function Header({ me }: { me: Me }) {
  const pathname = usePathname();
  const links = me.role === "admin" ? [...NAV, { href: "/admin", label: "Admin" }] : NAV;
  return (
    <header className="border-b border-line bg-surface">
      <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-6 gap-y-2 px-5 py-3 sm:px-8">
        <Wordmark href="/browse" />
        <nav aria-label="Main" className="order-3 -mx-2 flex w-full gap-1 overflow-x-auto sm:order-none sm:w-auto">
          {links.map((link) => {
            const active = pathname.startsWith(link.href);
            return (
              <Link
                key={link.href}
                href={link.href}
                aria-current={active ? "page" : undefined}
                className={`whitespace-nowrap rounded-md px-2.5 py-1.5 text-sm font-semibold ${
                  active ? "bg-ink text-white" : "text-ink-soft hover:bg-ink/5"
                }`}
              >
                {link.label}
              </Link>
            );
          })}
        </nav>
        <div className="ml-auto flex items-center gap-3">
          <NotificationBell />
          <UserButton />
        </div>
      </div>
    </header>
  );
}
