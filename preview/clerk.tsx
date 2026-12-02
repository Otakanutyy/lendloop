"use client";

/** Stand-in for `@clerk/nextjs` in preview builds. */
import { useSyncExternalStore, type ReactNode } from "react";
import { authState } from "./scenario";

const subscribe = () => () => {};

function useAuthValue() {
  return useSyncExternalStore(subscribe, authState, () => "loading" as const);
}

export function ClerkProvider({ children }: { children: ReactNode; appearance?: unknown }) {
  return <>{children}</>;
}

export function SignInButton({ children }: { children: ReactNode; mode?: string }) {
  return <>{children}</>;
}

export function UserButton() {
  return (
    <button
      type="button"
      aria-label="Open user menu"
      className="grid size-8 place-items-center rounded-full bg-signal text-sm font-bold text-ink"
    >
      I
    </button>
  );
}

export function useUser() {
  const state = useAuthValue();
  return {
    isLoaded: state !== "loading",
    isSignedIn: state === "in",
    user: state === "in" ? { fullName: "Islam", username: null } : null,
  };
}

export function useAuth() {
  const state = useAuthValue();
  return { isLoaded: state !== "loading", isSignedIn: state === "in" };
}
