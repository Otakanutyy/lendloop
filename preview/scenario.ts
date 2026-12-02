/**
 * Preview mode renders the real pages with fake Convex and Clerk modules so
 * every loading, empty, error and data state can be checked in a browser and
 * in Playwright, without a backend. It is only used by `npm run preview:*`;
 * production builds never import anything from this folder.
 *
 * The scenario comes from the URL:
 *   ?state=data|empty|loading|error|long   default for every query (data)
 *   ?q.tools:list=error                    override for one query
 *   ?auth=in|out|loading                   signed-in state (in)
 *   ?role=user|admin                       role of the signed-in user (admin)
 *   ?mutation=ok|error|slow                how mutations behave (ok)
 *   ?conn=online|offline                   live connection (online)
 *   ?setup=ok|pending|error                account creation on first sign-in (ok)
 */

export type QueryState = "data" | "empty" | "loading" | "error" | "long";

function params(): URLSearchParams {
  if (typeof window === "undefined") return new URLSearchParams();
  return new URLSearchParams(window.location.search);
}

function pick<T extends string>(value: string | null, allowed: readonly T[], fallback: T): T {
  return allowed.find((option) => option === value) ?? fallback;
}

const QUERY_STATES = ["data", "empty", "loading", "error", "long"] as const;

export function queryState(name: string): QueryState {
  const search = params();
  return pick(search.get(`q.${name}`) ?? search.get("state"), QUERY_STATES, "data");
}

export function authState(): "in" | "out" | "loading" {
  return pick(params().get("auth"), ["in", "out", "loading"] as const, "in");
}

export function roleState(): "user" | "admin" {
  return pick(params().get("role"), ["user", "admin"] as const, "admin");
}

export function mutationState(): "ok" | "error" | "slow" {
  return pick(params().get("mutation"), ["ok", "error", "slow"] as const, "ok");
}

export function connectionState(): "online" | "offline" {
  return pick(params().get("conn"), ["online", "offline"] as const, "online");
}

export function setupState(): "ok" | "pending" | "error" {
  return pick(params().get("setup"), ["ok", "pending", "error"] as const, "ok");
}
