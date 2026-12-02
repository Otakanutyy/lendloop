import { describe, expect, test } from "vitest";
import { groupOf, groupRequests, type GroupableRequest } from "./requestGroups";
import { daysInclusive, addDaysIso } from "./dates";

const TODAY = "2026-12-02";

function request(id: string, fields: Partial<GroupableRequest>): GroupableRequest {
  return {
    _id: id,
    _creationTime: 0,
    status: "pending",
    startDate: "2026-12-05",
    endDate: "2026-12-06",
    overdue: false,
    ...fields,
  };
}

describe("groupOf", () => {
  test("approved loans are out once they start, upcoming before", () => {
    expect(groupOf(request("a", { status: "approved", startDate: TODAY }), TODAY)).toBe("out");
    expect(groupOf(request("b", { status: "approved", startDate: "2026-12-03" }), TODAY)).toBe("upcoming");
  });

  test("declined, cancelled and returned are closed", () => {
    for (const status of ["declined", "cancelled", "returned"] as const) {
      expect(groupOf(request(status, { status }), TODAY)).toBe("closed");
    }
  });
});

describe("groupRequests", () => {
  const requests = [
    request("new", { _creationTime: 20 }),
    request("old", { _creationTime: 10 }),
    request("due-later", { status: "approved", startDate: "2026-11-30", endDate: "2026-12-09" }),
    request("overdue", { status: "approved", startDate: "2026-11-20", endDate: "2026-11-30", overdue: true }),
    request("soon", { status: "approved", startDate: "2026-12-04" }),
    request("returned-late", { status: "returned", returnedAt: 50 }),
    request("returned-early", { status: "returned", returnedAt: 40 }),
  ];

  test("lenders see what needs an answer first", () => {
    const groups = groupRequests(requests, "lender", TODAY);
    expect(groups.map((group) => group.key)).toEqual(["waiting", "out", "upcoming", "closed"]);
    expect(groups[0].title).toBe("Waiting for your answer");
  });

  test("borrowers see what they have to return first", () => {
    const groups = groupRequests(requests, "borrower", TODAY);
    expect(groups.map((group) => group.key)).toEqual(["out", "upcoming", "waiting", "closed"]);
    expect(groups[0].title).toBe("With you now");
  });

  test("sorts inside each group", () => {
    const groups = Object.fromEntries(groupRequests(requests, "lender", TODAY).map((g) => [g.key, g.requests.map((r) => r._id)]));
    expect(groups.waiting).toEqual(["old", "new"]);
    expect(groups.out).toEqual(["overdue", "due-later"]);
    expect(groups.closed).toEqual(["returned-late", "returned-early"]);
  });

  test("drops empty groups and handles no requests", () => {
    expect(groupRequests([], "lender", TODAY)).toEqual([]);
    expect(groupRequests([request("x", {})], "borrower", TODAY).map((g) => g.key)).toEqual(["waiting"]);
  });
});

describe("dates", () => {
  test("counts both ends of a range, across months", () => {
    expect(daysInclusive("2026-12-02", "2026-12-02")).toBe(1);
    expect(daysInclusive("2026-11-29", "2026-12-02")).toBe(4);
    expect(addDaysIso("2026-12-31", 1)).toBe("2027-01-01");
  });
});
