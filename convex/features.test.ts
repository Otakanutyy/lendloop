import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { callAutomation, listDrill, n8nToken, setupWorld, type World } from "./test.helpers";

const NOW = new Date("2026-06-10T10:00:00Z");
const HOUR = 60 * 60 * 1000;

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
});

afterEach(() => {
  vi.useRealTimers();
});

async function request(world: World, startDate: string, endDate: string) {
  const toolId = await listDrill(world);
  const requestId = await world.bob.mutation(api.requests.create, { toolId, startDate, endDate });
  return { toolId, requestId };
}

async function signedCall(world: World, path: string, purpose: string, claims: Record<string, unknown> = {}) {
  return await callAutomation(world, path, await n8nToken({ purpose, ...claims }));
}

async function deliver(world: World, notification: Record<string, unknown>) {
  return await signedCall(world, "/automation/notifications", "notification.deliver", { notification });
}

describe("stale requests", () => {
  test("a request can't be approved once its start date has passed", async () => {
    const world = await setupWorld();
    const { requestId } = await request(world, "2026-06-11", "2026-06-12");
    vi.setSystemTime(new Date("2026-06-13T10:00:00Z"));
    await expect(world.alice.mutation(api.requests.approve, { requestId })).rejects.toThrow(
      /start date has passed/,
    );
    // Declining still works, so the lender can close it.
    await world.alice.mutation(api.requests.decline, { requestId });
  });

  test("expired requests are closed and the borrower is told; long waits nudge the lender once", async () => {
    const world = await setupWorld();
    const old = await request(world, "2026-06-11", "2026-06-12");
    const toolId = await world.alice.mutation(api.tools.create, {
      name: "Ladder",
      category: "ladders",
      condition: "good",
      description: "Six metres.",
    });
    const waiting = await world.carol.mutation(api.requests.create, {
      toolId,
      startDate: "2026-06-20",
      endDate: "2026-06-21",
    });

    vi.setSystemTime(new Date("2026-06-13T10:00:00Z"));
    const first = await signedCall(world, "/automation/stale-requests", "stale.process");
    expect(first.status).toBe(200);
    expect(first.body).toMatchObject({ asOf: "2026-06-13", expired: 1 });
    expect(first.body.nudges).toEqual([
      {
        requestId: waiting,
        lenderId: world.ids.alice,
        toolName: "Ladder",
        startDate: "2026-06-20",
        endDate: "2026-06-21",
        waitingHours: 72,
      },
    ]);

    const [closed] = await world.bob.query(api.requests.outgoing, { today: "2026-06-13" });
    expect(closed).toMatchObject({ _id: old.requestId, status: "declined", closeReason: "expired" });
    const events = await world.t.run((ctx) => ctx.db.query("outbox").collect());
    expect(events.at(-1)?.payload).toMatchObject({
      type: "request.status_changed",
      request: { status: "declined", closeReason: "expired" },
      recipient: { userId: world.ids.bob, party: "borrower" },
    });

    expect(
      (
        await deliver(world, {
          dedupeKey: `nudge:${waiting}`,
          userId: world.ids.alice,
          kind: "nudge",
          title: "A neighbor is waiting for your answer",
          body: "Carol asked for the Ladder 3 days ago.",
          requestId: waiting,
        })
      ).body,
    ).toEqual({ status: "created" });
    const second = await signedCall(world, "/automation/stale-requests", "stale.process");
    expect(second.body).toMatchObject({ expired: 0, nudges: [] });

    const [incoming] = await world.alice.query(api.requests.incoming, { today: "2026-06-13" });
    expect(incoming.activity[0]).toMatchObject({ kind: "nudge", summary: expect.stringContaining("Lender notified") });
  });

  test("a pending request whose start passed shows as expired in the views", async () => {
    const world = await setupWorld();
    await request(world, "2026-06-11", "2026-06-12");
    const [view] = await world.alice.query(api.requests.incoming, { today: "2026-06-13" });
    expect(view.expired).toBe(true);
  });
});

describe("day-before reminders", () => {
  test("lists approved loans that start or end tomorrow", async () => {
    const world = await setupWorld();
    const starting = await request(world, "2026-06-11", "2026-06-14");
    await world.alice.mutation(api.requests.approve, { requestId: starting.requestId });
    const toolId = await world.alice.mutation(api.tools.create, {
      name: "Tent",
      category: "camping",
      condition: "fair",
      description: "Four people.",
    });
    const ending = await world.carol.mutation(api.requests.create, {
      toolId,
      startDate: "2026-06-10",
      endDate: "2026-06-11",
    });
    await world.alice.mutation(api.requests.approve, { requestId: ending });

    const { status, body } = await signedCall(world, "/automation/upcoming-loans", "upcoming.list");
    expect(status).toBe(200);
    expect(body).toEqual({
      asOf: "2026-06-10",
      tomorrow: "2026-06-11",
      pickups: [
        {
          requestId: starting.requestId,
          lenderId: world.ids.alice,
          borrowerId: world.ids.bob,
          toolName: "Cordless drill",
          startDate: "2026-06-11",
          endDate: "2026-06-14",
        },
      ],
      returns: [{ requestId: ending, borrowerId: world.ids.carol, toolName: "Tent", endDate: "2026-06-11" }],
    });
  });
});

describe("overdue escalation", () => {
  test("from the 7th day overdue the loan is flagged and admin IDs come along", async () => {
    const world = await setupWorld();
    const { requestId } = await request(world, "2026-06-10", "2026-06-11");
    await world.alice.mutation(api.requests.approve, { requestId });

    vi.setSystemTime(new Date("2026-06-17T09:00:00Z"));
    const sixDays = await signedCall(world, "/automation/overdue-loans", "overdue.list");
    expect(sixDays.body.loans).toEqual([expect.objectContaining({ daysOverdue: 6, escalate: false })]);
    expect(sixDays.body.adminIds).toEqual([]);

    vi.setSystemTime(new Date("2026-06-18T09:00:00Z"));
    const sevenDays = await signedCall(world, "/automation/overdue-loans", "overdue.list");
    expect(sevenDays.body.loans).toEqual([
      expect.objectContaining({ daysOverdue: 7, escalate: true, lenderId: world.ids.alice }),
    ]);
    expect(sevenDays.body.adminIds).toEqual([world.ids.admin]);
  });

  test("admins may receive escalations about loans they're not part of, others may not", async () => {
    const world = await setupWorld();
    const { requestId } = await request(world, "2026-06-10", "2026-06-11");
    const escalation = (userId: Id<"users">) => ({
      dedupeKey: `escalation:${requestId}:${userId}`,
      userId,
      kind: "escalation",
      title: "A loan is a week overdue",
      body: "The Cordless drill was due back 7 days ago.",
      requestId,
    });
    expect((await deliver(world, escalation(world.ids.admin))).body).toEqual({ status: "created" });
    expect(await deliver(world, escalation(world.ids.carol))).toEqual({
      status: 422,
      body: { error: "rejected", message: "recipient is not part of this request" },
    });
    expect(
      (
        await deliver(world, {
          dedupeKey: "summary:carol",
          userId: world.ids.carol,
          kind: "summary",
          title: "Weekly summary",
          body: "…",
        })
      ).body,
    ).toEqual({ error: "rejected", message: "only admins receive this kind" });
  });
});

describe("weekly summary and quiet schedules", () => {
  test("counts the week's activity and names schedules that never ran", async () => {
    const world = await setupWorld();
    const { requestId } = await request(world, "2026-06-11", "2026-06-12");
    await world.alice.mutation(api.requests.approve, { requestId });
    const { status, body } = await signedCall(world, "/automation/weekly-summary", "summary.weekly");
    expect(status).toBe(200);
    expect(body).toMatchObject({
      from: "2026-06-03",
      to: "2026-06-10",
      adminIds: [world.ids.admin],
      stats: { newMembers: 4, newListings: 1, newRequests: 1, approved: 1, returned: 0, overdueNow: 0 },
    });
    const quiet = (body.quietWorkflows as Array<{ purpose: string }>).map((entry) => entry.purpose);
    // The summary call itself counts as a heartbeat for its own schedule.
    expect(quiet).toEqual(["overdue.list", "upcoming.list", "stale.process"]);
  });

  test("admins are alerted once when a schedule that ran before goes silent", async () => {
    const world = await setupWorld();
    await signedCall(world, "/automation/overdue-loans", "overdue.list");
    expect(await world.t.mutation(internal.automation.checkHeartbeats, {})).toBe(0);

    vi.setSystemTime(new Date(NOW.getTime() + 27 * HOUR));
    expect(await world.t.mutation(internal.automation.checkHeartbeats, {})).toBe(1);
    expect(await world.t.mutation(internal.automation.checkHeartbeats, {})).toBe(0);
    const [alert] = await world.admin.query(api.notifications.list, {});
    expect(alert).toMatchObject({ kind: "system", title: "n8n hasn't run “Overdue reminders”" });

    const health = await world.admin.query(api.admin.automationHealth, {});
    const lastSeenAt = health.schedules.find((entry) => entry.purpose === "overdue.list")?.lastSeenAt;
    expect(lastSeenAt).toBeGreaterThanOrEqual(NOW.getTime());
    expect(lastSeenAt).toBeLessThan(NOW.getTime() + 1000);
  });
});

describe("email opt-in", () => {
  test("the address is stored only while email is on, and n8n can read only that", async () => {
    const world = await setupWorld();
    const lookup = async (userId: string) =>
      (await signedCall(world, "/automation/email-recipient", "email.lookup", { recipient: { userId } })).body;

    // Bob's sign-in has no verified email.
    await expect(world.bob.mutation(api.users.setEmailNotifications, { enabled: true })).rejects.toThrow(
      /no verified email/,
    );
    expect(await lookup(world.ids.admin)).toEqual({ email: null });

    await world.admin.mutation(api.users.setEmailNotifications, { enabled: true });
    expect(await lookup(world.ids.admin)).toEqual({ email: "admin@example.com" });
    expect(await world.admin.query(api.users.me, {})).toMatchObject({ emailNotifications: true });

    await world.admin.mutation(api.users.setEmailNotifications, { enabled: false });
    expect(await lookup(world.ids.admin)).toEqual({ email: null });
    const stored = await world.t.run((ctx) => ctx.db.get(world.ids.admin));
    expect(stored?.email).toBeUndefined();
  });
});

describe("messages", () => {
  test("only the two sides can write; the event to n8n carries no text", async () => {
    const world = await setupWorld();
    const { requestId } = await request(world, "2026-06-11", "2026-06-12");
    await world.bob.mutation(api.messages.send, { requestId, body: "Can I pick it up at 6?" });
    await world.alice.mutation(api.messages.send, { requestId, body: "Sure, ring twice." });
    await expect(
      world.carol.mutation(api.messages.send, { requestId, body: "Hi" }),
    ).rejects.toThrow(/Only the lender and the borrower/);
    await expect(world.carol.query(api.messages.list, { requestId })).rejects.toThrow(/not found/);

    const thread = await world.bob.query(api.messages.list, { requestId });
    expect(thread.canSend).toBe(true);
    expect(thread.messages.map((message) => [message.author.name, message.body, message.mine])).toEqual([
      ["Bob", "Can I pick it up at 6?", true],
      ["Alice", "Sure, ring twice.", false],
    ]);
    // Admins can read for moderation but not write.
    expect((await world.admin.query(api.messages.list, { requestId })).canSend).toBe(false);

    const events = await world.t.run((ctx) => ctx.db.query("outbox").collect());
    const messageEvents = events.filter((row) => row.payload.type === "request.message");
    expect(messageEvents.map((row) => row.payload.recipient.party)).toEqual(["lender", "borrower"]);
    expect(JSON.stringify(messageEvents)).not.toContain("ring twice");

    const [view] = await world.alice.query(api.requests.incoming, { today: "2026-06-10" });
    expect(view.messageCount).toBe(2);

    await world.alice.mutation(api.requests.decline, { requestId });
    await expect(world.bob.mutation(api.messages.send, { requestId, body: "Oh no" })).rejects.toThrow(/closed/);
  });
});

describe("ratings", () => {
  async function returnedLoan(world: World, borrower: "bob" | "carol", start: string, end: string) {
    const toolId = await listDrill(world);
    const requestId = await world[borrower].mutation(api.requests.create, { toolId, startDate: start, endDate: end });
    await world.alice.mutation(api.requests.approve, { requestId });
    return requestId;
  }

  test("rating opens after the return, can be changed, and suggests Trusted Lenders", async () => {
    const world = await setupWorld();
    const first = await returnedLoan(world, "bob", "2026-06-10", "2026-06-10");
    await expect(world.bob.mutation(api.ratings.rate, { requestId: first, stars: 5 })).rejects.toThrow(
      /once the tool is back/,
    );
    await world.alice.mutation(api.requests.markReturned, { requestId: first });
    await expect(world.carol.mutation(api.ratings.rate, { requestId: first, stars: 5 })).rejects.toThrow();
    await expect(world.bob.mutation(api.ratings.rate, { requestId: first, stars: 6 })).rejects.toThrow(/between 1 and 5/);
    await world.bob.mutation(api.ratings.rate, { requestId: first, stars: 3 });
    await world.bob.mutation(api.ratings.rate, { requestId: first, stars: 5 });
    const [view] = await world.bob.query(api.requests.outgoing, { today: "2026-06-10" });
    expect(view).toMatchObject({ myRating: 5, canRate: true });

    expect(await world.admin.query(api.admin.trustedSuggestions, {})).toEqual([]);
    for (const [who, day] of [["carol", "2026-06-11"], ["bob", "2026-06-12"]] as const) {
      const requestId = await returnedLoan(world, who, day, day);
      await world.alice.mutation(api.requests.markReturned, { requestId });
      await world[who].mutation(api.ratings.rate, { requestId, stars: 5 });
    }
    expect(await world.admin.query(api.admin.trustedSuggestions, {})).toEqual([
      { userId: world.ids.alice, name: "Alice", average: 5, count: 3 },
    ]);
    const tools = await world.bob.query(api.tools.list, { today: "2026-06-13" });
    expect(tools[0].owner.rating).toEqual({ average: 5, count: 3 });

    await world.admin.mutation(api.admin.setTrustedLender, { userId: world.ids.alice, trusted: true });
    expect(await world.admin.query(api.admin.trustedSuggestions, {})).toEqual([]);
  });
});

describe("neighborhoods", () => {
  test("admins create them, members pick one, and Browse can filter to it", async () => {
    const world = await setupWorld();
    await expect(world.alice.mutation(api.areas.create, { name: "Old Town" })).rejects.toThrow(/Admins only/);
    const oldTown = await world.admin.mutation(api.areas.create, { name: "Old Town" });
    const harbor = await world.admin.mutation(api.areas.create, { name: "Harbor View" });
    await expect(world.admin.mutation(api.areas.create, { name: "old  town" })).rejects.toThrow(/already exists/);
    expect((await world.alice.query(api.areas.list, {})).map((area) => area.name)).toEqual(["Harbor View", "Old Town"]);

    const drill = await listDrill(world);
    await world.alice.mutation(api.users.setArea, { areaId: oldTown });
    const ladder = await world.carol.mutation(api.tools.create, {
      name: "Ladder",
      category: "ladders",
      condition: "good",
      description: "Six metres.",
    });
    await world.carol.mutation(api.users.setArea, { areaId: harbor });

    const inOldTown = await world.bob.query(api.tools.list, { today: "2026-06-10", areaId: oldTown });
    expect(inOldTown.map((tool) => [tool._id, tool.areaName])).toEqual([[drill, "Old Town"]]);
    const everywhere = await world.bob.query(api.tools.list, { today: "2026-06-10" });
    expect(everywhere.map((tool) => tool._id).sort()).toEqual([drill, ladder].sort());
    expect(await world.alice.query(api.users.me, {})).toMatchObject({ areaName: "Old Town" });
  });
});

describe("photos and bookings", () => {
  test("accepts uploaded images, rejects other files, and cleans up on delete", async () => {
    const world = await setupWorld();
    const image = await world.t.run((ctx) => ctx.storage.store(new Blob(["fake-jpeg"], { type: "image/jpeg" })));
    const pdf = await world.t.run((ctx) => ctx.storage.store(new Blob(["%PDF"], { type: "application/pdf" })));
    const base = { name: "Sander", category: "power_tools", condition: "good", description: "Belt sander." } as const;

    await expect(world.alice.mutation(api.tools.create, { ...base, photoStorageId: pdf })).rejects.toThrow(
      /JPEG, PNG or WebP/,
    );

    const toolId = await world.alice.mutation(api.tools.create, { ...base, photoStorageId: image });
    const [mine] = await world.alice.query(api.tools.mine, { today: "2026-06-10" });
    expect(mine.photo).toMatchObject({ alt: "Photo of Sander", credit: null });

    // The rejected PDF is swept once it's an hour old; the listing's photo stays.
    vi.setSystemTime(new Date(NOW.getTime() + 2 * HOUR));
    expect(await world.t.mutation(internal.tools.sweepOrphanPhotos, {})).toBe(1);
    expect(await world.t.run((ctx) => ctx.db.system.get(pdf))).toBeNull();
    expect(await world.t.run((ctx) => ctx.db.system.get(image))).not.toBeNull();

    await world.alice.mutation(api.tools.update, { toolId, ...base, photoStorageId: null });
    expect(await world.t.run((ctx) => ctx.db.system.get(image))).toBeNull();
  });

  test("bookings lists approved dates from today on, without who booked them", async () => {
    const world = await setupWorld();
    const { toolId, requestId } = await request(world, "2026-06-12", "2026-06-14");
    await world.alice.mutation(api.requests.approve, { requestId });
    expect(await world.carol.query(api.tools.bookings, { toolId, today: "2026-06-10" })).toEqual([
      { startDate: "2026-06-12", endDate: "2026-06-14" },
    ]);
    expect(await world.carol.query(api.tools.bookings, { toolId, today: "2026-06-15" })).toEqual([]);
  });
});

describe("demo data", () => {
  test("seeds a credited, photographed board once, and clears it again", async () => {
    const world = await setupWorld();
    expect(await world.t.mutation(internal.demo.seed, {})).toMatch(/^Added 3 neighborhoods, 5 demo neighbors/);
    expect(await world.t.mutation(internal.demo.seed, {})).toMatch(/already there/);

    const tools = await world.bob.query(api.tools.list, { today: "2026-06-10" });
    expect(tools).toHaveLength(17);
    const withPhotos = tools.filter((tool) => tool.photo !== null);
    expect(withPhotos).toHaveLength(15);
    for (const tool of withPhotos) {
      expect(tool.photo?.url).toMatch(/^https:\/\/images\.unsplash\.com\/photo-[\w-]+$/);
      expect(tool.photo?.credit?.profileUrl).toMatch(/^https:\/\/unsplash\.com\/@/);
      expect(tool.areaName).not.toBeNull();
    }
    expect(tools.find((tool) => tool.name.startsWith("Circular saw"))?.availability.kind).toBe("on_loan");

    const suggestions = await world.admin.query(api.admin.trustedSuggestions, {});
    expect(suggestions.map((s) => s.name)).toEqual(["Lukas Novak"]);
    const summary = await world.t.query(internal.automation.weeklySummary, { nowMs: Date.now() });
    expect(summary.stats.newMembers).toBe(4); // the four test members; demo neighbors are not counted

    expect(await world.t.mutation(internal.demo.clear, {})).toBe("Removed 5 demo neighbors and 17 listings.");
    expect(await world.bob.query(api.tools.list, { today: "2026-06-10" })).toEqual([]);
    expect(await world.t.run(async (ctx) => (await ctx.db.query("requests").collect()).length)).toBe(0);
  });
});
