// @vitest-environment node
import { execFile } from "node:child_process";
import { createServer, type Server } from "node:http";
import { promisify } from "node:util";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { api } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { WEBHOOK_SECRET, isoDay, listDrill, setEnv, setupWorld, type World } from "./test.helpers";

const N8N_URL = process.env.N8N_E2E_URL;
const BRIDGE_PORT = Number(process.env.N8N_E2E_BRIDGE_PORT ?? 3211);
const BRIDGE_HOST = process.env.N8N_E2E_BRIDGE_HOST ?? "127.0.0.1";
const N8N_CLI = process.env.N8N_E2E_CLI ?? "n8n";
const run = promisify(execFile);

async function until<T>(read: () => Promise<T>, done: (value: T) => boolean, timeoutMs = 30_000) {
  const deadline = Date.now() + timeoutMs;
  let value = await read();
  while (!done(value)) {
    if (Date.now() > deadline) throw new Error(`Timed out; last value: ${JSON.stringify(value)}`);
    await new Promise((resolve) => setTimeout(resolve, 250));
    value = await read();
  }
  return value;
}

function serveConvexHttp(world: World, failPaths: Set<string>): Promise<Server> {
  const server = createServer(async (req, res) => {
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(chunk as Buffer);
    const path = req.url ?? "/";
    if (failPaths.has(path)) {
      res.writeHead(500, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "simulated_outage" }));
      return;
    }
    const headers = new Headers();
    for (const [name, value] of Object.entries(req.headers)) {
      if (typeof value === "string") headers.set(name, value);
    }
    const response = await world.t.fetch(path, {
      method: req.method,
      headers,
      body: chunks.length > 0 ? Buffer.concat(chunks) : undefined,
    });
    res.writeHead(response.status, { "Content-Type": "application/json" });
    res.end(await response.text());
  });
  return new Promise((resolve) => server.listen(BRIDGE_PORT, BRIDGE_HOST, () => resolve(server)));
}

describe.skipIf(!N8N_URL)("n8n round trip against the real workflows", () => {
  let world: World;
  let server: Server;
  const failPaths = new Set<string>();

  beforeAll(async () => {
    world = await setupWorld();
    setEnv({
      N8N_EVENTS_WEBHOOK_URL: `${N8N_URL}/webhook/lendloop/request-events`,
      N8N_EVENTS_WEBHOOK_SECRET: WEBHOOK_SECRET,
    });
    server = await serveConvexHttp(world, failPaths);
  });

  afterAll(async () => {
    await new Promise((resolve) => server.close(resolve));
  });

  async function outboxStatus(requestId: Id<"requests">) {
    return await world.t.run(async (ctx) =>
      (await ctx.db.query("outbox").collect())
        .filter((row) => row.requestId === requestId)
        .map((row) => row.status),
    );
  }

  test("request created → lender gets an in-app notification; approval → borrower", async () => {
    const toolId = await listDrill(world);
    const requestId = await world.bob.mutation(api.requests.create, {
      toolId,
      startDate: isoDay(1),
      endDate: isoDay(2),
    });
    await until(() => outboxStatus(requestId), (s) => s.every((x) => x === "delivered"));

    const [lenderNote] = await world.alice.query(api.notifications.list, {});
    expect(lenderNote).toMatchObject({ kind: "request", title: "New borrow request", requestId });
    expect(lenderNote.body).toContain("Cordless drill");

    await world.alice.mutation(api.requests.approve, { requestId });
    await until(
      () => outboxStatus(requestId),
      (s) => s.length === 2 && s.every((x) => x === "delivered"),
    );
    const [borrowerNote] = await world.bob.query(api.notifications.list, {});
    expect(borrowerNote.title).toBe("Request approved");

    const [incoming] = await world.alice.query(api.requests.incoming, { today: isoDay(0) });
    expect(incoming.activity.map((entry) => entry.summary)).toContain(
      "Lender notified: New borrow request",
    );
  });

  test("a forged token is rejected by the n8n webhook and nothing is delivered", async () => {
    const response = await fetch(`${N8N_URL}/webhook/lendloop/request-events`, {
      method: "POST",
      headers: { Authorization: "Bearer not-a-real-token", "Content-Type": "application/json" },
      body: "{}",
    });
    expect(response.status).toBe(403);
  });

  test("daily run: overdue borrower is reminded once and the status is written back", async () => {
    const toolId = await world.alice.mutation(api.tools.create, {
      name: "Hedge trimmer",
      category: "garden",
      condition: "fair",
      description: "Petrol hedge trimmer",
    });
    const requestId = await world.t.run(async (ctx) =>
      ctx.db.insert("requests", {
        toolId,
        toolName: "Hedge trimmer",
        lenderId: world.ids.alice,
        borrowerId: world.ids.carol,
        startDate: isoDay(-6),
        endDate: isoDay(-3),
        status: "approved",
      }),
    );

    const cli = async () => {
      const result = await run(N8N_CLI, ["execute", "--id=lendloopOverdueReminders"], {
        timeout: 120_000,
      });
      if (process.env.N8N_E2E_VERBOSE) console.info(result.stdout, result.stderr);
      return result;
    };
    await cli();

    const reminders = await world.carol.query(api.notifications.list, {});
    expect(reminders).toEqual([
      expect.objectContaining({ kind: "reminder", title: "Please return the Hedge trimmer" }),
    ]);
    const [loan] = await world.carol.query(api.requests.outgoing, { today: isoDay(0) });
    expect(loan._id).toBe(requestId);
    expect(loan.activity[0]).toMatchObject({ kind: "overdue_reminder", status: "sent" });

    await cli();
    expect(await world.carol.query(api.notifications.list, {})).toHaveLength(1);
  }, 180_000);

  test("an undeliverable reminder is recorded as failed and the run is marked failed", async () => {
    const toolId = await world.alice.mutation(api.tools.create, {
      name: "Camping stove",
      category: "camping",
      condition: "good",
      description: "Two-burner gas stove",
    });
    const requestId = await world.t.run(async (ctx) =>
      ctx.db.insert("requests", {
        toolId,
        toolName: "Camping stove",
        lenderId: world.ids.alice,
        borrowerId: world.ids.bob,
        startDate: isoDay(-4),
        endDate: isoDay(-2),
        status: "approved",
      }),
    );
    failPaths.add("/automation/notifications");
    try {
      await run(N8N_CLI, ["execute", "--id=lendloopOverdueReminders"], { timeout: 120_000 }).catch(
        () => undefined,
      );
      const [loan] = await world.bob.query(api.requests.outgoing, { today: isoDay(0) });
      expect(loan._id).toBe(requestId);
      expect(loan.activity[0]).toMatchObject({ kind: "overdue_reminder", status: "failed" });
      const health = await until(
        () => world.admin.query(api.admin.automationHealth, {}),
        (value) => value.workflowFailures.some((f) => f.lastNodeExecuted === "Fail run"),
        60_000,
      );
      expect(health.workflowFailures[0].message).toMatch(/could not be delivered/);
    } finally {
      failPaths.clear();
    }

    await run(N8N_CLI, ["execute", "--id=lendloopOverdueReminders"], { timeout: 120_000 });
    const [recovered] = await world.bob.query(api.requests.outgoing, { today: isoDay(0) });
    expect(recovered.activity[0]).toMatchObject({ status: "sent", attempts: 2 });
  }, 240_000);

  test("a failed run is reported to Convex through the error workflow", async () => {
    failPaths.add("/automation/overdue-loans");
    try {
      await run(N8N_CLI, ["execute", "--id=lendloopOverdueReminders"], { timeout: 120_000 }).catch(
        () => undefined,
      );
      const health = await until(
        () => world.admin.query(api.admin.automationHealth, {}),
        (value) => value.workflowFailures.some((f) => f.lastNodeExecuted === "Fetch overdue loans"),
        60_000,
      );
      expect(health.workflowFailures.find((f) => f.lastNodeExecuted === "Fetch overdue loans")).toMatchObject({
        workflowName: "LendLoop · Overdue reminders",
        lastNodeExecuted: "Fetch overdue loans",
      });
    } finally {
      failPaths.clear();
    }
  }, 180_000);
});
