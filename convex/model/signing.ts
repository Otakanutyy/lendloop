import { errors, jwtVerify, SignJWT, type JWTPayload } from "jose";
import type { RequestEventPayload } from "./events";

export const TOKEN_ISSUER = {
  convex: "lendloop-convex",
  n8n: "lendloop-n8n",
} as const;

export const TOKEN_TTL_SECONDS = 300;
const CLOCK_TOLERANCE_SECONDS = 30;

const encoder = new TextEncoder();

export async function signRequestEvent(args: {
  secret: string;
  event: RequestEventPayload;
  nowMs: number;
}): Promise<string> {
  const issuedAt = Math.floor(args.nowMs / 1000);
  return await new SignJWT({ purpose: "request.event", event: args.event })
    .setProtectedHeader({ alg: "HS256", typ: "JWT" })
    .setIssuer(TOKEN_ISSUER.convex)
    .setAudience(TOKEN_ISSUER.n8n)
    .setSubject(args.event.request.id)
    .setJti(args.event.eventId)
    .setIssuedAt(issuedAt)
    .setExpirationTime(issuedAt + TOKEN_TTL_SECONDS)
    .sign(encoder.encode(args.secret));
}

export type AutomationTokenResult =
  | { ok: true; claims: JWTPayload }
  | { ok: false; reason: string };

export function bearerToken(request: Request): string | null {
  const header = request.headers.get("authorization") ?? "";
  const match = /^Bearer\s+(\S+)$/i.exec(header);
  return match ? match[1] : null;
}

export async function verifyAutomationToken(args: {
  secret: string;
  token: string;
  expectedPurpose: string;
}): Promise<AutomationTokenResult> {
  try {
    const { payload } = await jwtVerify(args.token, encoder.encode(args.secret), {
      algorithms: ["HS256"],
      issuer: TOKEN_ISSUER.n8n,
      audience: TOKEN_ISSUER.convex,
      requiredClaims: ["iat", "exp"],
      maxTokenAge: TOKEN_TTL_SECONDS + CLOCK_TOLERANCE_SECONDS,
      clockTolerance: CLOCK_TOLERANCE_SECONDS,
    });
    if (payload.purpose !== args.expectedPurpose) {
      return { ok: false, reason: "wrong_purpose" };
    }
    return { ok: true, claims: payload };
  } catch (error) {
    return {
      ok: false,
      reason: error instanceof errors.JOSEError ? error.code : "invalid_token",
    };
  }
}
