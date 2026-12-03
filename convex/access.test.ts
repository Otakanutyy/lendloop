import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { api } from "./_generated/api";
import { isoDay, listDrill, setEnv, setupWorld, type World } from "./test.helpers";

const NOW = new Date("2026-06-01T10:00:00Z");

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
});

afterEach(() => {
  vi.useRealTimers();
});

async function requestDrill(world: World, borrower: "bob" | "carol", from = 1, to = 3) {
  const toolId = await listDrill(world);
  const requestId = await world[borrower].mutation(api.requests.create, {
    toolId,
    startDate: isoDay(from),
    endDate: isoDay(to),
    message: "For a weekend shelf project",
  });
  return { toolId, requestId };
}

describe("public listing", () => {
  test("shows only name and category of available tools", async () => {
    const world = await setupWorld();
    const toolId = await listDrill(world);
    const tools = await world.t.query(api.tools.listAvailablePublic, { today: isoDay(0) });
    expect(tools).toEqual([{ _id: toolId, name: "Cordless drill", category: "power_tools" }]);
  });

  test("hides tools that are out on loan", async () => {
    const world = await setupWorld();
    const toolId = await listDrill(world);
    const requestId = await world.bob.mutation(api.requests.create, {
      toolId,
      startDate: isoDay(0),
      endDate: isoDay(2),
    });
    await world.alice.mutation(api.requests.approve, { requestId });
    const tools = await world.t.query(api.tools.listAvailablePublic, { today: isoDay(0) });
    expect(tools).toEqual([]);
  });
});

describe("listings", () => {
  test("signed-out callers cannot list a tool", async () => {
    const world = await setupWorld();
    await expect(
      world.t.mutation(api.tools.create, {
        name: "Ladder",
        category: "ladders",
        condition: "fair",
        description: "3m aluminium ladder",
      }),
    ).rejects.toThrow(/Sign in/);
  });

  test("owners edit their own listings, others cannot", async () => {
    const world = await setupWorld();
    const toolId = await listDrill(world);
    const update = {
      toolId,
      name: "Cordless drill (18V)",
      category: "power_tools" as const,
      condition: "like_new" as const,
      description: "Now with a case.",
    };
    await expect(world.bob.mutation(api.tools.update, update)).rejects.toThrow(/own listings/);
    await expect(world.admin.mutation(api.tools.update, update)).rejects.toThrow(/own listings/);
    await world.alice.mutation(api.tools.update, update);
    const [mine] = await world.alice.query(api.tools.mine, { today: isoDay(0) });
    expect(mine.name).toBe("Cordless drill (18V)");
  });

  test("users cannot delete someone else's listing", async () => {
    const world = await setupWorld();
    const toolId = await listDrill(world);
    await expect(world.bob.mutation(api.tools.remove, { toolId })).rejects.toThrow(/own listings/);
  });

  test("owners cannot delete a listing with an approved loan", async () => {
    const world = await setupWorld();
    const { toolId, requestId } = await requestDrill(world, "bob");
    await world.alice.mutation(api.requests.approve, { requestId });
    await expect(world.alice.mutation(api.tools.remove, { toolId })).rejects.toThrow(
      /approved loan/,
    );
  });

  test("admins remove any listing, which declines pending requests and is audited", async () => {
    const world = await setupWorld();
    const { toolId, requestId } = await requestDrill(world, "bob");
    await world.admin.mutation(api.tools.remove, { toolId });

    const [bobsRequest] = await world.bob.query(api.requests.outgoing, { today: isoDay(0) });
    expect(bobsRequest._id).toBe(requestId);
    expect(bobsRequest.status).toBe("declined");
    expect(bobsRequest.closeReason).toBe("listing_removed");

    const audit = await world.admin.query(api.admin.auditLog, {});
    expect(audit[0]).toMatchObject({ actorName: "Ada", action: "tool.removed" });
  });
});

describe("roles", () => {
  test("ADMIN_EMAILS bootstraps the admin role only for a verified email", async () => {
    const world = await setupWorld();
    expect(await world.admin.query(api.users.me, {})).toMatchObject({ role: "admin" });
    expect(await world.alice.query(api.users.me, {})).toMatchObject({ role: "user" });
  });

  test("ADMIN_EMAILS=* makes every member an admin, existing ones on their next sign-in", async () => {
    const world = await setupWorld();
    expect(await world.alice.query(api.users.me, {})).toMatchObject({ role: "user" });
    setEnv({ ADMIN_EMAILS: "*" });
    await world.alice.mutation(api.users.ensureCurrent, {});
    expect(await world.alice.query(api.users.me, {})).toMatchObject({ role: "admin" });
    const newcomer = world.t.withIdentity({ tokenIdentifier: "test|newcomer", name: "Newcomer" });
    await newcomer.mutation(api.users.ensureCurrent, {});
    expect(await newcomer.query(api.users.me, {})).toMatchObject({ role: "admin" });
    const audit = await world.admin.query(api.admin.auditLog, {});
    expect(audit.filter((entry) => entry.detail === "admin (ADMIN_EMAILS=*)")).toHaveLength(2);
  });

  test("regular users cannot call admin functions", async () => {
    const world = await setupWorld();
    await expect(world.alice.query(api.admin.loans, { today: isoDay(0) })).rejects.toThrow(
      /Admins only/,
    );
    await expect(
      world.alice.mutation(api.admin.setTrustedLender, { userId: world.ids.alice, trusted: true }),
    ).rejects.toThrow(/Admins only/);
  });

  test("admins mark Trusted Lenders, which shows on their listings", async () => {
    const world = await setupWorld();
    await listDrill(world);
    await world.admin.mutation(api.admin.setTrustedLender, {
      userId: world.ids.alice,
      trusted: true,
    });
    const [tool] = await world.bob.query(api.tools.list, { today: isoDay(0) });
    expect(tool.owner).toMatchObject({ name: "Alice", trustedLender: true });
  });

  test("admins see every loan", async () => {
    const world = await setupWorld();
    await requestDrill(world, "bob");
    const loans = await world.admin.query(api.admin.loans, { today: isoDay(0) });
    expect(loans).toHaveLength(1);
    expect(loans[0]).toMatchObject({ lender: { name: "Alice" }, borrower: { name: "Bob" } });
  });
});

describe("borrow requests", () => {
  test("full lifecycle: request, approve, return", async () => {
    const world = await setupWorld();
    const { requestId } = await requestDrill(world, "bob");

    await expect(world.bob.mutation(api.requests.approve, { requestId })).rejects.toThrow(
      /Only the lender/,
    );
    await world.alice.mutation(api.requests.approve, { requestId });
    await expect(world.alice.mutation(api.requests.approve, { requestId })).rejects.toThrow(
      /already approved/,
    );
    await expect(world.bob.mutation(api.requests.markReturned, { requestId })).rejects.toThrow(
      /Only the lender/,
    );
    await world.alice.mutation(api.requests.markReturned, { requestId });

    const [incoming] = await world.alice.query(api.requests.incoming, { today: isoDay(0) });
    expect(incoming.status).toBe("returned");
    expect(incoming.returnedAt).toBeTypeOf("number");
  });

  test("strangers cannot act on a request", async () => {
    const world = await setupWorld();
    const { requestId } = await requestDrill(world, "bob");
    for (const action of [
      api.requests.approve,
      api.requests.decline,
      api.requests.cancel,
      api.requests.markReturned,
    ]) {
      await expect(world.carol.mutation(action, { requestId })).rejects.toThrow(/Only the/);
    }
  });

  test("only the borrower can cancel a pending request", async () => {
    const world = await setupWorld();
    const { requestId } = await requestDrill(world, "bob");
    await expect(world.alice.mutation(api.requests.cancel, { requestId })).rejects.toThrow(
      /Only the borrower/,
    );
    await world.bob.mutation(api.requests.cancel, { requestId });
    const [request] = await world.bob.query(api.requests.outgoing, { today: isoDay(0) });
    expect(request.status).toBe("cancelled");
  });

  test("lenders cannot borrow their own tool", async () => {
    const world = await setupWorld();
    const toolId = await listDrill(world);
    await expect(
      world.alice.mutation(api.requests.create, {
        toolId,
        startDate: isoDay(1),
        endDate: isoDay(2),
      }),
    ).rejects.toThrow(/own tool/);
  });

  test("date ranges are validated", async () => {
    const world = await setupWorld();
    const toolId = await listDrill(world);
    const attempt = (startDate: string, endDate: string) =>
      world.bob.mutation(api.requests.create, { toolId, startDate, endDate });
    await expect(attempt(isoDay(3), isoDay(1))).rejects.toThrow(/on or after/);
    await expect(attempt(isoDay(-5), isoDay(1))).rejects.toThrow(/past/);
    await expect(attempt(isoDay(1), isoDay(40))).rejects.toThrow(/at most 30 days/);
    await expect(attempt("2026-02-30", isoDay(1))).rejects.toThrow(/YYYY-MM-DD/);
  });

  test("approving declines overlapping pending requests and blocks new overlaps", async () => {
    const world = await setupWorld();
    const { toolId, requestId } = await requestDrill(world, "bob", 1, 3);
    const carolsRequest = await world.carol.mutation(api.requests.create, {
      toolId,
      startDate: isoDay(2),
      endDate: isoDay(4),
    });
    await world.alice.mutation(api.requests.approve, { requestId });

    const [carols] = await world.carol.query(api.requests.outgoing, { today: isoDay(0) });
    expect(carols._id).toBe(carolsRequest);
    expect(carols).toMatchObject({ status: "declined", closeReason: "overlaps_approved_loan" });

    await expect(
      world.carol.mutation(api.requests.create, {
        toolId,
        startDate: isoDay(3),
        endDate: isoDay(5),
      }),
    ).rejects.toThrow(/already booked/);
  });

  test("a borrower can't stack duplicate pending requests for one tool", async () => {
    const world = await setupWorld();
    const { toolId } = await requestDrill(world, "bob", 1, 2);
    await expect(
      world.bob.mutation(api.requests.create, {
        toolId,
        startDate: isoDay(5),
        endDate: isoDay(6),
      }),
    ).rejects.toThrow(/already have a pending request/);
  });

  test("each request event goes to the outbox with only the fields n8n needs", async () => {
    const world = await setupWorld();
    const { requestId } = await requestDrill(world, "bob");
    await world.alice.mutation(api.requests.approve, { requestId });

    const events = await world.t.run((ctx) => ctx.db.query("outbox").collect());
    expect(events.map((event) => event.payload.type)).toEqual([
      "request.created",
      "request.status_changed",
    ]);
    const approved = events[1].payload;
    expect(Object.keys(approved).sort()).toEqual(
      ["eventId", "occurredAt", "recipient", "request", "type"].sort(),
    );
    expect(Object.keys(approved.request).sort()).toEqual(
      ["closeReason", "endDate", "id", "previousStatus", "startDate", "status", "toolName"].sort(),
    );
    expect(approved.recipient).toEqual({ userId: world.ids.bob, party: "borrower" });
    expect(JSON.stringify(approved)).not.toMatch(/Alice|Bob|weekend shelf/);
  });
});
