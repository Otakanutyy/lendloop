import { validate } from "convex-helpers/validators";
import { httpRouter } from "convex/server";
import type { GenericValidator, Infer } from "convex/values";
import { internal } from "./_generated/api";
import { httpAction, type ActionCtx } from "./_generated/server";
import {
  AUTOMATION_PURPOSES,
  emailLookupInputValidator,
  notificationInputValidator,
  reminderStatusInputValidator,
  workflowFailureInputValidator,
} from "./model/automationApi";
import { readAutomationApiSecret } from "./model/config";
import { isIsoDate, todayUtc } from "./model/dates";
import { bearerToken, verifyAutomationToken } from "./model/signing";

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

type Authorized = { ok: true; claims: Record<string, unknown> } | { ok: false; response: Response };

async function authorize(ctx: ActionCtx, request: Request, purpose: string): Promise<Authorized> {
  const secret = readAutomationApiSecret();
  if (secret === null) {
    return {
      ok: false,
      response: json(503, { error: "not_configured", message: "AUTOMATION_API_SECRET is not set" }),
    };
  }
  const token = bearerToken(request);
  if (token === null) {
    return { ok: false, response: json(401, { error: "unauthorized", message: "Missing bearer token" }) };
  }
  const result = await verifyAutomationToken({ secret, token, expectedPurpose: purpose });
  if (!result.ok) {
    console.warn(
      JSON.stringify({ event: "automation_token_rejected", purpose, reason: result.reason }),
    );
    return { ok: false, response: json(401, { error: "unauthorized", message: "Invalid token" }) };
  }
  // Remember when n8n last called with this purpose, to notice a workflow that stopped.
  await ctx.runMutation(internal.automation.touchHeartbeat, { purpose });
  return { ok: true, claims: result.claims };
}

function signedRoute<V extends GenericValidator>(spec: {
  purpose: string;
  claim: string;
  validator: V;
  handle: (ctx: ActionCtx, input: Infer<V>) => Promise<Response>;
}) {
  return httpAction(async (ctx, request) => {
    const auth = await authorize(ctx, request, spec.purpose);
    if (!auth.ok) return auth.response;
    const input = auth.claims[spec.claim];
    if (!validate(spec.validator, input)) {
      return json(400, {
        error: "validation_error",
        message: `Token claim "${spec.claim}" does not match the expected shape`,
      });
    }
    return await spec.handle(ctx, input);
  });
}

function writeResponse(result: { status: string; reason?: string }): Response {
  return result.status === "rejected"
    ? json(422, { error: "rejected", message: result.reason ?? "rejected" })
    : json(200, { status: result.status });
}

const http = httpRouter();

http.route({
  path: "/automation/notifications",
  method: "POST",
  handler: signedRoute({
    purpose: AUTOMATION_PURPOSES.notification,
    claim: "notification",
    validator: notificationInputValidator,
    handle: async (ctx, notification) =>
      writeResponse(await ctx.runMutation(internal.automation.recordNotification, { notification })),
  }),
});

http.route({
  path: "/automation/overdue-loans",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    const auth = await authorize(ctx, request, AUTOMATION_PURPOSES.overdueList);
    if (!auth.ok) return auth.response;
    const asOf = todayUtc(Date.now());
    const loans = await ctx.runQuery(internal.automation.listOverdueLoans, { asOf });
    // Admin IDs only when something needs escalating, so routine runs carry less.
    const adminIds = loans.some((loan) => loan.escalate)
      ? await ctx.runQuery(internal.automation.adminIds, {})
      : [];
    return json(200, { asOf, count: loans.length, loans, adminIds });
  }),
});

http.route({
  path: "/automation/reminder-status",
  method: "POST",
  handler: signedRoute({
    purpose: AUTOMATION_PURPOSES.reminderStatus,
    claim: "reminder",
    validator: reminderStatusInputValidator,
    handle: async (ctx, reminder) => {
      if (!isIsoDate(reminder.asOf)) {
        return json(400, { error: "validation_error", message: "asOf must be YYYY-MM-DD" });
      }
      return writeResponse(
        await ctx.runMutation(internal.automation.recordReminderStatus, { reminder }),
      );
    },
  }),
});

http.route({
  path: "/automation/workflow-failures",
  method: "POST",
  handler: signedRoute({
    purpose: AUTOMATION_PURPOSES.workflowFailure,
    claim: "failure",
    validator: workflowFailureInputValidator,
    handle: async (ctx, failure) =>
      writeResponse(await ctx.runMutation(internal.automation.recordWorkflowFailure, { failure })),
  }),
});

http.route({
  path: "/automation/upcoming-loans",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    const auth = await authorize(ctx, request, AUTOMATION_PURPOSES.upcomingList);
    if (!auth.ok) return auth.response;
    const asOf = todayUtc(Date.now());
    const upcoming = await ctx.runQuery(internal.automation.listUpcomingLoans, { asOf });
    return json(200, { asOf, ...upcoming });
  }),
});

http.route({
  path: "/automation/stale-requests",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    const auth = await authorize(ctx, request, AUTOMATION_PURPOSES.staleProcess);
    if (!auth.ok) return auth.response;
    const nowMs = Date.now();
    const asOf = todayUtc(nowMs);
    const result = await ctx.runMutation(internal.automation.processStaleRequests, { asOf, nowMs });
    return json(200, { asOf, ...result });
  }),
});

http.route({
  path: "/automation/weekly-summary",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    const auth = await authorize(ctx, request, AUTOMATION_PURPOSES.weeklySummary);
    if (!auth.ok) return auth.response;
    const summary = await ctx.runQuery(internal.automation.weeklySummary, { nowMs: Date.now() });
    return json(200, summary);
  }),
});

http.route({
  path: "/automation/email-recipient",
  method: "POST",
  handler: signedRoute({
    purpose: AUTOMATION_PURPOSES.emailLookup,
    claim: "recipient",
    validator: emailLookupInputValidator,
    handle: async (ctx, recipient) => {
      const found = await ctx.runQuery(internal.automation.lookupEmailRecipient, {
        userId: recipient.userId,
      });
      return json(200, { email: found?.email ?? null });
    },
  }),
});

export default http;
