import type { RequestStatus } from "@/convex/model/domain";

export type GroupableRequest = {
  _id: string;
  _creationTime: number;
  status: RequestStatus;
  startDate: string;
  endDate: string;
  overdue: boolean;
  decidedAt?: number;
  returnedAt?: number;
};

export type GroupKey = "waiting" | "out" | "upcoming" | "closed";
export type Perspective = "borrower" | "lender";

export type RequestGroup<T> = { key: GroupKey; title: string; requests: T[] };

const TITLES: Record<Perspective, Record<GroupKey, string>> = {
  lender: {
    waiting: "Waiting for your answer",
    out: "Out now",
    upcoming: "Coming up",
    closed: "Closed",
  },
  borrower: {
    waiting: "Waiting for the lender",
    out: "With you now",
    upcoming: "Coming up",
    closed: "Closed",
  },
};

// The lender's job is answering requests; the borrower's is returning tools.
const ORDER: Record<Perspective, GroupKey[]> = {
  lender: ["waiting", "out", "upcoming", "closed"],
  borrower: ["out", "upcoming", "waiting", "closed"],
};

export function groupOf(request: GroupableRequest, today: string): GroupKey {
  switch (request.status) {
    case "pending":
      return "waiting";
    case "approved":
      return request.startDate <= today ? "out" : "upcoming";
    case "declined":
    case "cancelled":
    case "returned":
      return "closed";
  }
}

function closedAt(request: GroupableRequest): number {
  return request.returnedAt ?? request.decidedAt ?? request._creationTime;
}

const SORTERS: Record<GroupKey, (a: GroupableRequest, b: GroupableRequest) => number> = {
  // Oldest request first: it has waited longest.
  waiting: (a, b) => a._creationTime - b._creationTime,
  // Overdue first, then whatever is due back soonest.
  out: (a, b) => Number(b.overdue) - Number(a.overdue) || a.endDate.localeCompare(b.endDate),
  upcoming: (a, b) => a.startDate.localeCompare(b.startDate),
  closed: (a, b) => closedAt(b) - closedAt(a),
};

/** Splits requests into the groups a page shows, in the order it shows them. Empty groups are dropped. */
export function groupRequests<T extends GroupableRequest>(
  requests: readonly T[],
  perspective: Perspective,
  today: string,
): RequestGroup<T>[] {
  const buckets = new Map<GroupKey, T[]>();
  for (const request of requests) {
    const key = groupOf(request, today);
    const bucket = buckets.get(key);
    if (bucket) bucket.push(request);
    else buckets.set(key, [request]);
  }
  return ORDER[perspective].flatMap((key) => {
    const bucket = buckets.get(key);
    if (!bucket) return [];
    return [{ key, title: TITLES[perspective][key], requests: bucket.toSorted(SORTERS[key]) }];
  });
}
