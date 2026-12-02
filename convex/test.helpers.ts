/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { SignJWT } from "jose";
import { api } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import schema from "./schema";

export const modules = import.meta.glob("./**/*.ts");

export const AUTOMATION_SECRET = "test-automation-secret-0123456789abcdef";
export const WEBHOOK_SECRET = "test-webhook-secret-0123456789abcdefgh";
export const ADMIN_EMAIL = "admin@example.com";

export function setEnv(values: Record<string, string | undefined>) {
  for (const [key, value] of Object.entries(values)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
}

function identity(name: string, extra: Record<string, unknown> = {}) {
  const subject = name.toLowerCase();
  return {
    subject,
    issuer: "https://clerk.test",
    tokenIdentifier: `https://clerk.test|${subject}`,
    name,
    ...extra,
  };
}

export async function setupWorld() {
  setEnv({
    ADMIN_EMAILS: ADMIN_EMAIL,
    AUTOMATION_API_SECRET: AUTOMATION_SECRET,
    N8N_EVENTS_WEBHOOK_URL: undefined,
    N8N_EVENTS_WEBHOOK_SECRET: undefined,
  });
  const t = convexTest(schema, modules);
  const alice = t.withIdentity(identity("Alice"));
  const bob = t.withIdentity(identity("Bob"));
  const carol = t.withIdentity(identity("Carol"));
  const admin = t.withIdentity(identity("Ada", { email: ADMIN_EMAIL, emailVerified: true }));
  const ids = {
    alice: await alice.mutation(api.users.ensureCurrent, {}),
    bob: await bob.mutation(api.users.ensureCurrent, {}),
    carol: await carol.mutation(api.users.ensureCurrent, {}),
    admin: await admin.mutation(api.users.ensureCurrent, {}),
  };
  return { t, alice, bob, carol, admin, ids };
}

export type World = Awaited<ReturnType<typeof setupWorld>>;

export async function listDrill(world: World): Promise<Id<"tools">> {
  return await world.alice.mutation(api.tools.create, {
    name: "Cordless drill",
    category: "power_tools",
    condition: "good",
    description: "18V drill with two batteries.",
  });
}

export function isoDay(offsetDays: number, from = Date.now()): string {
  return new Date(from + offsetDays * 86_400_000).toISOString().slice(0, 10);
}

export async function n8nToken(
  claims: Record<string, unknown>,
  options: { secret?: string; issuer?: string; audience?: string; expiresInSeconds?: number } = {},
): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  return await new SignJWT(claims)
    .setProtectedHeader({ alg: "HS256", typ: "JWT" })
    .setIssuer(options.issuer ?? "lendloop-n8n")
    .setAudience(options.audience ?? "lendloop-convex")
    .setIssuedAt(now)
    .setExpirationTime(now + (options.expiresInSeconds ?? 300))
    .sign(new TextEncoder().encode(options.secret ?? AUTOMATION_SECRET));
}

export async function callAutomation(
  world: World,
  path: string,
  token: string | null,
): Promise<{ status: number; body: Record<string, unknown> }> {
  const response = await world.t.fetch(path, {
    method: "POST",
    headers: token === null ? {} : { Authorization: `Bearer ${token}` },
  });
  return { status: response.status, body: await response.json() };
}
