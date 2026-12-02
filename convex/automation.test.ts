import { jwtVerify } from "jose";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { api, internal } from "./_generated/api";
import {
  WEBHOOK_SECRET,
  callAutomation,
  isoDay,
  listDrill,
  n8nToken,
  setEnv,
  setupWorld,
  type World,
} from "./test.helpers";

const NOW = new Date("2026-06-01T10:00:00Z");
const WEBHOOK_URL = "https://n8n.test/webhook/lendloop-request-events";

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

async function createRequest(world: World, from = 1, to = 3) {
  const toolId = await listDrill(world);
  const requestId = await world.bob.mutation(api.requests.create, {
    toolId,
    startDate: isoDay(from),
    endDate: isoDay(to),
  });
  return { toolId, requestId };
}

async function outboxRows(world: World) {
  return await world.t.run((ctx) => ctx.db.query("outbox").collect());
}

describe("Convex → n8n webhook delivery", () => {
  test("signs the event as an HS256 token and marks it delivered", async () => {
    const world = await setupWorld();
    setEnv({ N8N_EVENTS_WEBHOOK_URL: WEBHOOK_URL, N8N_EVENTS_WEBHOOK_SECRET: WEBHOOK_SECRET });
    const fetchMock = vi.fn(async () => new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    await createRequest(world);
    const [row] = await outboxRows(world);
    await world.t.action(internal.automation.deliverEvent, { eventId: row.eventId });

    expect(fetchMock).toHaveBeenCalledOnce();
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(WEBHOOK_URL);
    const token = new Headers(init.headers).get("authorization")?.replace("Bearer ", "") ?? "";
    const { payload } = await jwtVerify(token, new TextEncoder().encode(WEBHOOK_SECRET), {
      issuer: "lendloop-convex",
      audience: "lendloop-n8n",
      algorithms: ["HS256"],
    });
    expect(payload).toMatchObject({
      purpose: "request.event",
      jti: row.eventId,
      event: { type: "request.created", recipient: { party: "lender" } },
    });
    expect(init.body).toBe(JSON.stringify({ eventId: row.eventId }));

    const [delivered] = await outboxRows(world);
    expect(delivered).toMatchObject({ status: "delivered", attempts: 1 });
  });

  test("retries with backoff and gives up after five attempts", async () => {
    const world = await setupWorld();
    setEnv({ N8N_EVENTS_WEBHOOK_URL: WEBHOOK_URL, N8N_EVENTS_WEBHOOK_SECRET: WEBHOOK_SECRET });
    vi.stubGlobal("fetch", vi.fn(async () => new Response("boom", { status: 502 })));

    await createRequest(world);
    await world.t.finishAllScheduledFunctions(vi.runAllTimers);

    const [row] = await outboxRows(world);
    expect(row).toMatchObject({ status: "failed", attempts: 5 });
    expect(row.lastError).toMatch(/n8n responded 502: boom/);

    const health = await world.admin.query(api.admin.automationHealth, {});
    expect(health.outbox.failed).toBe(1);
    expect(health.problemDeliveries[0]).toMatchObject({ eventId: row.eventId, status: "failed" });
  });

  test("does not retry when n8n rejects the request (4xx)", async () => {
    const world = await setupWorld();
    setEnv({ N8N_EVENTS_WEBHOOK_URL: WEBHOOK_URL, N8N_EVENTS_WEBHOOK_SECRET: WEBHOOK_SECRET });
    const fetchMock = vi.fn(async () => new Response("invalid signature", { status: 403 }));
    vi.stubGlobal("fetch", fetchMock);

    await createRequest(world);
    await world.t.finishAllScheduledFunctions(vi.runAllTimers);

    const [row] = await outboxRows(world);
    expect(row).toMatchObject({ status: "failed", attempts: 1 });
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  test("admins can re-drive a failed delivery once n8n is back", async () => {
    const world = await setupWorld();
    setEnv({ N8N_EVENTS_WEBHOOK_URL: WEBHOOK_URL, N8N_EVENTS_WEBHOOK_SECRET: WEBHOOK_SECRET });
    vi.stubGlobal("fetch", vi.fn(async () => new Response("down", { status: 503 })));
    await createRequest(world);
    await world.t.finishAllScheduledFunctions(vi.runAllTimers);

    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 200 })));
    const [failed] = await outboxRows(world);
    await expect(
      world.bob.mutation(api.admin.retryDelivery, { eventId: failed.eventId }),
    ).rejects.toThrow(/Admins only/);
    await world.admin.mutation(api.admin.retryDelivery, { eventId: failed.eventId });
    await world.t.finishAllScheduledFunctions(vi.runAllTimers);

    const [row] = await outboxRows(world);
    expect(row).toMatchObject({ status: "delivered", attempts: 1 });
  });

  test("skips delivery when n8n is not configured", async () => {
    const world = await setupWorld();
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    await createRequest(world);
    await world.t.finishAllScheduledFunctions(vi.runAllTimers);

    const [row] = await outboxRows(world);
    expect(row.status).toBe("skipped");
    expect(row.lastError).toMatch(/N8N_EVENTS_WEBHOOK_URL/);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test("a delivery that is already in flight is not sent twice", async () => {
    const world = await setupWorld();
    await createRequest(world);
    const [row] = await outboxRows(world);
    const first = await world.t.mutation(internal.automation.claimDelivery, {
      eventId: row.eventId,
    });
    const second = await world.t.mutation(internal.automation.claimDelivery, {
      eventId: row.eventId,
    });
    expect(first.kind).toBe("claimed");
    expect(second.kind).toBe("not_due");
  });
});

describe("n8n → Convex signed endpoints", () => {
  test("reject missing, forged, expired, and wrong-purpose tokens", async () => {
    const world = await setupWorld();
    const path = "/automation/overdue-loans";
    expect((await callAutomation(world, path, null)).status).toBe(401);
    expect(
      (await callAutomation(world, path, await n8nToken({ purpose: "overdue.list" }, { secret: "x".repeat(40) })))
        .status,
    ).toBe(401);
    expect(
      (await callAutomation(world, path, await n8nToken({ purpose: "overdue.list" }, { expiresInSeconds: -60 })))
        .status,
    ).toBe(401);
    expect(
      (await callAutomation(world, path, await n8nToken({ purpose: "overdue.list" }, { issuer: "lendloop-convex" })))
        .status,
    ).toBe(401);
    expect(
      (await callAutomation(world, path, await n8nToken({ purpose: "notification.deliver" }))).status,
    ).toBe(401);
    expect(
      (await callAutomation(world, path, await n8nToken({ purpose: "overdue.list" }))).status,
    ).toBe(200);
  });

  test("returns 503 when the automation secret is not configured", async () => {
    const world = await setupWorld();
    setEnv({ AUTOMATION_API_SECRET: undefined });
    const result = await callAutomation(
      world,
      "/automation/overdue-loans",
      await n8nToken({ purpose: "overdue.list" }),
    );
    expect(result.status).toBe(503);
  });

  test("notification write-back is idempotent and scoped to the request's parties", async () => {
    const world = await setupWorld();
    const { requestId } = await createRequest(world);
    const notification = {
      dedupeKey: "evt-1",
      userId: world.ids.alice,
      kind: "request",
      title: "New borrow request",
      body: "Someone wants your Cordless drill.",
      requestId,
    };
    const send = async (claim: Record<string, unknown>) =>
      await callAutomation(
        world,
        "/automation/notifications",
        await n8nToken({ purpose: "notification.deliver", notification: claim }),
      );

    expect(await send(notification)).toEqual({ status: 200, body: { status: "created" } });
    expect(await send(notification)).toEqual({ status: 200, body: { status: "duplicate" } });
    expect((await send({ ...notification, dedupeKey: "evt-2", userId: world.ids.carol })).status).toBe(
      422,
    );
    expect((await send({ ...notification, dedupeKey: "evt-3", kind: "spam" })).status).toBe(400);

    const inbox = await world.alice.query(api.notifications.list, {});
    expect(inbox).toHaveLength(1);
    expect(await world.alice.query(api.notifications.unreadCount, {})).toBe(1);
    expect(await world.carol.query(api.notifications.list, {})).toHaveLength(0);

    const [incoming] = await world.alice.query(api.requests.incoming, { today: isoDay(0) });
    expect(incoming.activity[0]).toMatchObject({
      kind: "notification",
      status: "sent",
      summary: "Lender notified: New borrow request",
    });

    await world.alice.mutation(api.notifications.markAllRead, {});
    expect(await world.alice.query(api.notifications.unreadCount, {})).toBe(0);
  });

  test("overdue loans: minimal fields, and reminders are recorded once per day", async () => {
    const world = await setupWorld();
    const { requestId } = await createRequest(world, 0, 1);
    await world.alice.mutation(api.requests.approve, { requestId });
    vi.setSystemTime(new Date("2026-06-05T08:00:00Z"));

    const list = async () =>
      await callAutomation(
        world,
        "/automation/overdue-loans",
        await n8nToken({ purpose: "overdue.list" }),
      );
    const first = await list();
    expect(first.status).toBe(200);
    expect(first.body).toEqual({
      asOf: "2026-06-05",
      count: 1,
      loans: [
        {
          requestId,
          borrowerId: world.ids.bob,
          lenderId: world.ids.alice,
          toolName: "Cordless drill",
          endDate: "2026-06-02",
          daysOverdue: 3,
          escalate: false,
        },
      ],
      adminIds: [],
    });

    const report = async (status: "sent" | "failed", error?: string) =>
      await callAutomation(
        world,
        "/automation/reminder-status",
        await n8nToken({
          purpose: "reminder.status",
          reminder: { requestId, asOf: "2026-06-05", status, channel: "in_app", error: error ?? null },
        }),
      );
    expect((await report("failed", "SMTP timeout")).body).toEqual({ status: "created" });
    expect((await list()).body.count).toBe(1);
    expect((await report("sent")).body).toEqual({ status: "updated" });
    expect((await report("sent")).body).toEqual({ status: "duplicate" });
    expect((await list()).body.count).toBe(0);

    const [outgoing] = await world.bob.query(api.requests.outgoing, { today: "2026-06-05" });
    expect(outgoing.overdue).toBe(true);
    expect(outgoing.activity[0]).toMatchObject({
      kind: "overdue_reminder",
      status: "sent",
      attempts: 2,
    });

    vi.setSystemTime(new Date("2026-06-06T08:00:00Z"));
    expect((await list()).body.count).toBe(1);
  });

  test("workflow failures are stored once per execution and shown to admins", async () => {
    const world = await setupWorld();
    const failure = {
      executionId: "4711",
      workflowId: "lendloopOverdue01",
      workflowName: "LendLoop · Overdue reminders",
      lastNodeExecuted: "Fetch overdue loans",
      message: "connect ECONNREFUSED",
      mode: "trigger",
      executionUrl: null,
    };
    const send = async () =>
      await callAutomation(
        world,
        "/automation/workflow-failures",
        await n8nToken({ purpose: "workflow.failure", failure }),
      );
    expect((await send()).body).toEqual({ status: "created" });
    expect((await send()).body).toEqual({ status: "duplicate" });
    const health = await world.admin.query(api.admin.automationHealth, {});
    expect(health.workflowFailures).toEqual([
      expect.objectContaining({ executionId: "4711", lastNodeExecuted: "Fetch overdue loans" }),
    ]);
  });
});
