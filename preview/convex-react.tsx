"use client";

/**
 * Stand-in for `convex/react` in preview builds. Queries answer from fixtures
 * according to the URL scenario; nothing talks to a backend.
 */
import { getFunctionName, type FunctionReference } from "convex/server";
import { ConvexError } from "convex/values";
import { useSyncExternalStore, type ReactNode } from "react";
import type { Category } from "@/convex/model/domain";
import * as fixtures from "./fixtures";
import { authState, connectionState, mutationState, queryState, roleState, setupState } from "./scenario";

const PREVIEW_UPLOAD_URL = "https://preview.invalid/upload";

// Photo uploads go to a Convex storage URL; in preview they never leave the page.
if (typeof window !== "undefined") {
  const realFetch = window.fetch.bind(window);
  window.fetch = async (input, init) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (url === PREVIEW_UPLOAD_URL) {
      await delay(300);
      return new Response(JSON.stringify({ storageId: "preview_storage" }), {
        headers: { "Content-Type": "application/json" },
      });
    }
    return realFetch(input, init);
  };
}

const LOADING = Symbol("loading");
const FAILED = Symbol("failed");
type Snapshot = unknown;

const subscribe = () => () => {};
const cache = new Map<string, Snapshot>();

function useClientValue<T>(key: string, compute: () => T, serverValue: T): T {
  return useSyncExternalStore(
    subscribe,
    () => {
      if (!cache.has(key)) cache.set(key, compute());
      return cache.get(key) as T;
    },
    () => serverValue,
  );
}

function answer(name: string, args: Record<string, unknown>): Snapshot {
  const state = queryState(name);
  if (state === "loading") return LOADING;
  if (state === "error") return FAILED;
  const full = state === "long" ? "long" : "data";
  const empty = state === "empty";
  switch (name) {
    case "users:me":
      return setupState() === "ok" ? fixtures.me(roleState()) : null;
    case "tools:listAvailablePublic":
      return empty ? [] : fixtures.publicTools(full);
    case "tools:list":
      return empty ? [] : fixtures.toolsList(full, args.category as Category | undefined);
    case "tools:mine":
      return empty ? [] : fixtures.myTools(full);
    case "requests:incoming":
      return empty ? [] : fixtures.requests(full, "lender");
    case "requests:outgoing":
      return empty ? [] : fixtures.requests(full, "borrower");
    case "admin:loans": {
      const all = empty ? [] : fixtures.requests(full, "admin");
      return args.status ? all.filter((item) => item.status === args.status) : all;
    }
    case "notifications:list":
      return empty ? [] : fixtures.notifications(full);
    case "notifications:unreadCount":
      return empty ? 0 : full === "long" ? 142 : 2;
    case "admin:automationHealth":
      return fixtures.health(empty ? "data" : full);
    case "admin:users":
      return empty ? [] : fixtures.users(full);
    case "admin:auditLog":
      return empty ? [] : fixtures.audit();
    case "admin:trustedSuggestions":
      return empty ? [] : fixtures.trustedSuggestions(full);
    case "areas:list":
      return empty ? [] : fixtures.areas();
    case "tools:bookings":
      return empty ? [] : fixtures.bookings();
    case "messages:list":
      return empty ? { messages: [], canSend: true } : fixtures.thread(full, String(args.requestId));
    default:
      throw new Error(`Preview has no fixture for ${name}`);
  }
}

export function useQuery(reference: FunctionReference<"query">, args?: Record<string, unknown> | "skip") {
  const name = getFunctionName(reference);
  const skip = args === "skip";
  const key = skip ? `${name}:skip` : `${name}:${JSON.stringify(args ?? {})}`;
  const value = useClientValue<Snapshot>(key, () => (skip ? LOADING : answer(name, args ?? {})), LOADING);
  if (value === LOADING) return undefined;
  if (value === FAILED) throw new Error(`[CONVEX Q(${name})] Server Error`);
  return value;
}

function delay(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function useMutation(reference: FunctionReference<"mutation">) {
  const name = getFunctionName(reference);
  return async (..._args: unknown[]) => {
    void _args;
    if (name === "users:ensureCurrent") {
      const setup = setupState();
      if (setup === "error") {
        await delay(200);
        throw new ConvexError({ code: "UNAVAILABLE", message: "Couldn't reach the server. Try again in a moment." });
      }
      if (setup === "pending") return new Promise(() => {});
      return "u_islam";
    }
    const mode = mutationState();
    await delay(mode === "slow" ? 2500 : 300);
    if (mode === "error") {
      throw new ConvexError({ code: "CONFLICT", message: "Someone else changed this a moment ago. Refresh and try again." });
    }
    if (name === "tools:generatePhotoUploadUrl") return PREVIEW_UPLOAD_URL;
    return null;
  };
}

export function useAction() {
  return async () => null;
}

export function useConvex() {
  return {};
}

export function useConvexConnectionState() {
  const offline = useClientValue("connection", () => connectionState() === "offline", false);
  return {
    hasInflightRequests: false,
    isWebSocketConnected: !offline,
    timeOfOldestInflightRequest: null,
    hasEverConnected: true,
    connectionCount: 1,
    connectionRetries: offline ? 3 : 0,
    inflightMutations: 0,
    inflightActions: 0,
  };
}

export class ConvexReactClient {
  constructor(public address: string) {}
}

export function ConvexProvider({ children }: { children: ReactNode }) {
  return <>{children}</>;
}

function useAuthState() {
  return useClientValue("auth", authState, "loading" as const);
}

export function Authenticated({ children }: { children: ReactNode }) {
  return useAuthState() === "in" ? <>{children}</> : null;
}

export function Unauthenticated({ children }: { children: ReactNode }) {
  return useAuthState() === "out" ? <>{children}</> : null;
}

export function AuthLoading({ children }: { children: ReactNode }) {
  return useAuthState() === "loading" ? <>{children}</> : null;
}

export function useConvexAuth() {
  const state = useAuthState();
  return { isLoading: state === "loading", isAuthenticated: state === "in" };
}
