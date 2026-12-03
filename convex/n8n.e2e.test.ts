// @vitest-environment node
import { execFile } from "node:child_process";
import { createServer, type Server } from "node:http";
import { promisify } from "node:util";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { api } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { ADMIN_EMAIL, WEBHOOK_SECRET, isoDay, listDrill, setEnv, setupWorld, type World } from "./test.helpers";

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

type SentEmail = {
  authorization: string | undefined;
  idempotencyKey: string | undefined;
  body: { from: string; to: string[]; subject: string; text: string };
};

/** n8n posts email here instead of Resend (LENDLOOP_EMAIL_API_URL in the test setup). */
const FAKE_EMAIL_PATH = "/fake-email/emails";

type Bridge = {
  failPaths: Set<string>;
  emails: SentEmail[];
  /** When set, the fake email API answers with this status and body instead of 200. */
  emailReply?: { status: number; body: Record<string, unknown> };
  /** Rewrites a Convex JSON answer before n8n sees it, to simulate time passing. */
  rewrite: Map<string, (body: Record<string, unknown>) => Record<string, unknown>>;
};

function serveConvexHttp(world: World, bridge: Bridge): Promise<Server> {
  const { failPaths } = bridge;
  const server = createServer(async (req, res) => {
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(chunk as Buffer);
    const path = req.url ?? "/";
    if (path === FAKE_EMAIL_PATH) {
      bridge.emails.push({
        authorization: req.headers.authorization,
        idempotencyKey: req.headers["idempotency-key"] as string | undefined,
        body: JSON.parse(Buffer.concat(chunks).toString("utf8")),
      });
      const reply = bridge.emailReply ?? { status: 200, body: { id: `email-${bridge.emails.length}` } };
      res.writeHead(reply.status, { "Content-Type": "application/json" });
      res.end(JSON.stringify(reply.body));
      return;
    }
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
    const text = await response.text();
    const rewrite = bridge.rewrite.get(path);
    res.writeHead(response.status, { "Content-Type": "application/json" });
    res.end(rewrite && response.ok ? JSON.stringify(rewrite(JSON.parse(text))) : text);
  });
  return new Promise((resolve) => server.listen(BRIDGE_PORT, BRIDGE_HOST, () => resolve(server)));
}

describe.skipIf(!N8N_URL)("n8n round trip against the real workflows", () => {
  let world: World;
  let server: Server;
  const failPaths = new Set<string>();
  const bridge: Bridge = { failPaths, emails: [], rewrite: new Map() };

  beforeAll(async () => {
    world = await setupWorld();
    setEnv({
      N8N_EVENTS_WEBHOOK_URL: `${N8N_URL}/webhook/lendloop/request-events`,
      N8N_EVENTS_WEBHOOK_SECRET: WEBHOOK_SECRET,
    });
    server = await serveConvexHttp(world, bridge);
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

  async function execute(workflowId: string) {
    const result = await run(N8N_CLI, ["execute", `--id=${workflowId}`], { timeout: 120_000 });
    if (process.env.N8N_E2E_VERBOSE) console.info(result.stdout, result.stderr);
    return result;
  }

  async function listTool(name: string) {
    return await world.alice.mutation(api.tools.create, {
      name,
      category: "other",
      condition: "good",
      description: `${name} for the n8n round-trip tests`,
    });
  }

  async function insertLoan(args: {
    toolName: string;
    borrower: "bob" | "carol";
    startDate: string;
    endDate: string;
    status: "pending" | "approved";
  }) {
    const toolId = await listTool(args.toolName);
    return await world.t.run(async (ctx) =>
      ctx.db.insert("requests", {
        toolId,
        toolName: args.toolName,
        lenderId: world.ids.alice,
        borrowerId: world.ids[args.borrower],
        startDate: args.startDate,
        endDate: args.endDate,
        status: args.status,
      }),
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

  test("a new message tells the other person, without the text", async () => {
    const toolId = await listTool("Step ladder");
    const requestId = await world.carol.mutation(api.requests.create, {
      toolId,
      startDate: isoDay(3),
      endDate: isoDay(4),
    });
    await world.carol.mutation(api.messages.send, { requestId, body: "Could I collect it at 6pm?" });
    await until(
      () => outboxStatus(requestId),
      (s) => s.length === 2 && s.every((x) => x === "delivered"),
    );
    const note = (await world.alice.query(api.notifications.list, {})).find(
      (n) => n.kind === "message" && n.requestId === requestId,
    );
    expect(note?.title).toBe("New message about the Step ladder");
    expect(note?.body).not.toContain("6pm");
  });

  test("email goes only to members who switched it on, once per notification", async () => {
    await world.admin.mutation(api.users.setEmailNotifications, { enabled: true });
    const toolId = await listTool("Pressure washer");
    const requestId = await world.admin.mutation(api.requests.create, {
      toolId,
      startDate: isoDay(5),
      endDate: isoDay(6),
    });
    await world.alice.mutation(api.requests.approve, { requestId });
    await until(
      () => outboxStatus(requestId),
      (s) => s.length === 2 && s.every((x) => x === "delivered"),
    );

    const forRequest = () => bridge.emails.filter((e) => e.idempotencyKey?.startsWith(requestId));
    await until(async () => forRequest(), (sent) => sent.length > 0);
    await new Promise((resolve) => setTimeout(resolve, 2000));
    // The lender (email off) gets nothing; the borrower gets one email.
    expect(forRequest()).toEqual([
      {
        authorization: "Bearer test-email-api-key",
        idempotencyKey: `${requestId}:pending->approved`,
        body: {
          from: "LendLoop <notify@lendloop.test>",
          to: [ADMIN_EMAIL],
          subject: "Request approved",
          text: expect.stringContaining("Switch them off in LendLoop under Settings"),
        },
      },
    ]);
    expect(forRequest()[0].body.text).toContain("Open LendLoop: https://lendloop.test");
  });

  test("stale run: a request past its start date expires; a long wait nudges the lender once", async () => {
    const expiredId = await insertLoan({
      toolName: "Tile cutter",
      borrower: "bob",
      startDate: isoDay(-3),
      endDate: isoDay(-2),
      status: "pending",
    });
    const toolId = await listTool("Paint sprayer");
    const waitingId = await world.bob.mutation(api.requests.create, {
      toolId,
      startDate: isoDay(8),
      endDate: isoDay(9),
    });
    // Convex nudges after 48 h of waiting; pretend this request has waited that long.
    bridge.rewrite.set("/automation/stale-requests", (body) => ({
      ...body,
      nudges: [
        ...(body.nudges as unknown[]),
        {
          requestId: waitingId,
          lenderId: world.ids.alice,
          toolName: "Paint sprayer",
          startDate: isoDay(8),
          endDate: isoDay(9),
          waitingHours: 50,
        },
      ],
    }));
    try {
      await execute("lendloopStaleRequests");
    } finally {
      bridge.rewrite.clear();
    }

    const expired = await world.t.run(async (ctx) => ctx.db.get(expiredId));
    expect(expired).toMatchObject({ status: "declined", closeReason: "expired" });
    const borrowerNote = await until(
      async () =>
        (await world.bob.query(api.notifications.list, {})).find((n) => n.requestId === expiredId),
      (note) => note !== undefined,
    );
    expect(borrowerNote?.title).toBe("Request expired");
    expect(borrowerNote?.body).toContain("You can ask again for new dates");

    const nudges = (await world.alice.query(api.notifications.list, {})).filter((n) => n.kind === "nudge");
    expect(nudges).toEqual([
      expect.objectContaining({
        requestId: waitingId,
        title: "A neighbor is waiting on your Paint sprayer",
        body: expect.stringContaining("has waited 2 days"),
      }),
    ]);
  }, 180_000);

  test("evening before: pick-up note to both people, due-back note to the borrower, once", async () => {
    const pickupId = await insertLoan({
      toolName: "Wheelbarrow",
      borrower: "carol",
      startDate: isoDay(1),
      endDate: isoDay(3),
      status: "approved",
    });
    const returnId = await insertLoan({
      toolName: "Belt sander",
      borrower: "bob",
      startDate: isoDay(-2),
      endDate: isoDay(1),
      status: "approved",
    });
    const headsUps = async () =>
      (
        await Promise.all(
          [world.alice, world.bob, world.carol].map((who) => who.query(api.notifications.list, {})),
        )
      )
        .flat()
        .filter((n) => n.kind === "heads_up" && (n.requestId === pickupId || n.requestId === returnId))
        .map((n) => n.title)
        .sort();

    await execute("lendloopUpcomingReminders");
    const expected = [
      "Belt sander is due back tomorrow",
      "Pick-up tomorrow: Wheelbarrow",
      "Your Wheelbarrow goes out tomorrow",
    ];
    expect(await headsUps()).toEqual(expected);

    await execute("lendloopUpcomingReminders");
    expect(await headsUps()).toEqual(expected);
  }, 240_000);

  test("8 days overdue: the borrower is reminded, the lender and admins are told once", async () => {
    const requestId = await insertLoan({
      toolName: "Concrete mixer",
      borrower: "carol",
      startDate: isoDay(-12),
      endDate: isoDay(-8),
      status: "approved",
    });
    await execute("lendloopOverdueReminders");

    const escalations = async () => {
      const [lender, admin] = await Promise.all([
        world.alice.query(api.notifications.list, {}),
        world.admin.query(api.notifications.list, {}),
      ]);
      return [...lender, ...admin]
        .filter((n) => n.kind === "escalation" && n.requestId === requestId)
        .map((n) => n.title)
        .sort();
    };
    expect(await escalations()).toEqual([
      "Concrete mixer is 8 days overdue",
      "Your Concrete mixer is 8 days overdue",
    ]);
    const reminders = (await world.carol.query(api.notifications.list, {})).filter(
      (n) => n.kind === "reminder" && n.requestId === requestId,
    );
    expect(reminders).toHaveLength(1);

    await execute("lendloopOverdueReminders");
    expect(await escalations()).toHaveLength(2);
  }, 240_000);

  test("weekly summary: each admin gets one in the app, and by email when switched on", async () => {
    await execute("lendloopWeeklySummary");
    const summaries = (await world.admin.query(api.notifications.list, {})).filter(
      (n) => n.kind === "summary",
    );
    expect(summaries).toHaveLength(1);
    expect(summaries[0].title).toMatch(/^Your LendLoop week, \d{4}-\d{2}-\d{2} to \d{4}-\d{2}-\d{2}$/);
    expect(summaries[0].body).toMatch(/\d+ new requests?: \d+ approved/);
    expect(summaries[0].body).toContain("overdue right now");

    const sent = await until(
      async () => bridge.emails.filter((e) => e.idempotencyKey?.startsWith("summary:")),
      (emails) => emails.length > 0,
    );
    expect(sent).toHaveLength(1);
    expect(sent[0].body).toMatchObject({ to: [ADMIN_EMAIL], subject: summaries[0].title });
  }, 180_000);

  test("email failures: test-mode rejections are dropped, outages retried, then reported", async () => {
    const failures = async () => (await world.admin.query(api.admin.automationHealth, {})).workflowFailures;
    const before = (await failures()).length;
    // Webhook-triggered, so the email sub-workflow runs inside the n8n server (a CLI
    // run would exit before the retries finish).
    let round = 0;
    const emailAdmin = async (attempts: number) => {
      const sent = bridge.emails.length;
      const toolId = await listTool(`Email check ${++round}`);
      const requestId = await world.admin.mutation(api.requests.create, {
        toolId,
        startDate: isoDay(20 + round),
        endDate: isoDay(20 + round),
      });
      await world.alice.mutation(api.requests.approve, { requestId });
      await until(async () => bridge.emails.length, (count) => count >= sent + attempts, 60_000);
      await new Promise((resolve) => setTimeout(resolve, 3000));
      expect(bridge.emails.length).toBe(sent + attempts);
    };

    try {
      bridge.emailReply = {
        status: 403,
        body: {
          statusCode: 403,
          name: "validation_error",
          message: "You can only send testing emails to your own email address (owner@example.com).",
        },
      };
      await emailAdmin(1);
      expect(await failures()).toHaveLength(before);

      bridge.emailReply = { status: 503, body: { statusCode: 503, name: "service_unavailable", message: "Try later" } };
      await emailAdmin(4);
      const reported = await until(failures, (list) => list.length > before, 30_000);
      expect(reported.some((f) => f.workflowName === "LendLoop · Email" && f.lastNodeExecuted === "Retry send")).toBe(true);
    } finally {
      bridge.emailReply = undefined;
    }
  }, 240_000);
});
