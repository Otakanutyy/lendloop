import type { FunctionReturnType } from "convex/server";
import type { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { CATEGORIES, type Category } from "@/convex/model/domain";

type ToolsList = FunctionReturnType<typeof api.tools.list>;
type ToolsMine = FunctionReturnType<typeof api.tools.mine>;
type Requests = FunctionReturnType<typeof api.requests.incoming>;
type Notifications = FunctionReturnType<typeof api.notifications.list>;
type Health = FunctionReturnType<typeof api.admin.automationHealth>;
type Users = FunctionReturnType<typeof api.admin.users>;
type Audit = FunctionReturnType<typeof api.admin.auditLog>;
type Me = NonNullable<FunctionReturnType<typeof api.users.me>>;
type Thread = FunctionReturnType<typeof api.messages.list>;
type Bookings = FunctionReturnType<typeof api.tools.bookings>;
type Areas = FunctionReturnType<typeof api.areas.list>;
type Suggestions = FunctionReturnType<typeof api.admin.trustedSuggestions>;
type Photo = ToolsList[number]["photo"];

function isoDay(offset: number): string {
  const date = new Date();
  date.setDate(date.getDate() + offset);
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

const now = Date.now();
const minutes = (count: number) => now - count * 60_000;
const id = <T extends "tools" | "users" | "requests" | "notifications" | "auditLog" | "areas" | "messages">(
  value: string,
) => value as Id<T>;

const LONG_NAME = "Heavy-duty cordless hammer drill with two 5Ah batteries, side handle and depth stop";
const LONG_TEXT =
  "Comes in the hard case with both batteries, the fast charger, a 13 mm keyless chuck, the side handle and a depth stop. The left battery holds less charge than it used to, so charge both the night before. Please don't use it for mixing concrete: the gearbox has been serviced once already. ".repeat(
    2,
  );
const LONG_PERSON = "Maximiliana Oyelaran-Featherstonehaugh";

const islam = { _id: id<"users">("u_islam"), name: "Islam", trustedLender: true, rating: { average: 4.8, count: 6 } };
const dana = { _id: id<"users">("u_dana"), name: "Dana", trustedLender: false, rating: null };
const priya = { _id: id<"users">("u_priya"), name: "Priya", trustedLender: true, rating: { average: 5, count: 3 } };
const tom = { _id: id<"users">("u_tom"), name: "Tom", trustedLender: false, rating: { average: 4.2, count: 5 } };

const AREAS: Areas = [
  { _id: id<"areas">("a_hillcrest"), name: "Hillcrest", slug: "hillcrest" },
  { _id: id<"areas">("a_oldtown"), name: "Old Town", slug: "old-town" },
  { _id: id<"areas">("a_riverside"), name: "Riverside", slug: "riverside" },
];

export function me(role: "user" | "admin"): Me {
  return {
    _id: islam._id,
    name: islam.name,
    role,
    trustedLender: true,
    areaId: AREAS[2]._id,
    areaName: AREAS[2].name,
    emailNotifications: false,
    signInEmail: "islam@example.com",
  };
}

export function areas(): Areas {
  return AREAS;
}

/** The same free Unsplash photos the demo seed uses (convex/demo.ts). */
function unsplash(photoId: string, alt: string, name: string, username: string, slug: string): Photo {
  return {
    url: `https://images.unsplash.com/photo-${photoId}`,
    alt,
    credit: {
      name,
      profileUrl: `https://unsplash.com/@${username}`,
      photoUrl: `https://unsplash.com/photos/${slug}`,
    },
  };
}

/**
 * Local test pictures with circles on them, very wide and very tall. In the
 * 4:3 frame the circles must stay round: cropped, never stretched.
 */
function circles(width: number, height: number, alt: string): Photo {
  const r = Math.min(width, height) * 0.3;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><rect width="100%" height="100%" fill="#cfe0d6"/><circle cx="${width / 2}" cy="${height / 2}" r="${r}" fill="#3b4c46"/><circle cx="${width / 2}" cy="${height / 2}" r="${r / 2}" fill="#f2c12e"/></svg>`;
  return { url: `data:image/svg+xml,${encodeURIComponent(svg)}`, alt, credit: null };
}

const PHOTOS = {
  drill: unsplash(
    "1572981779307-38b8cabb2407",
    "Yellow and black DeWalt cordless drill",
    "Syed Hussaini",
    "syhussaini",
    "black-and-yellow-dewalt-cordless-drill-MXeDE_yCdHQ",
  ),
  ladder: unsplash(
    "1635082627989-dcd12a107364",
    "Ladder leaning against a concrete wall under a blue sky",
    "Nick Page",
    "nickpage",
    "a-ladder-leaning-up-against-a-concrete-wall-dDZ1JjQXmlY",
  ),
  tent: unsplash(
    "1571863533956-01c88e79957e",
    "Orange dome tent pitched in a mountain meadow",
    "Jesse Gardner",
    "plasticmind",
    "orange-outdoor-tent-wTVr4HR4SBI",
  ),
  wide: circles(1600, 400, "Very wide test picture"),
  tall: circles(400, 1600, "Very tall test picture"),
};

const BASE_TOOLS: ToolsList = [
  {
    _id: id<"tools">("t_drill"),
    photo: PHOTOS.drill,
    areaName: "Riverside",
    _creationTime: minutes(9000),
    name: "Cordless drill, 18V",
    category: "power_tools",
    condition: "like_new",
    description: "Two batteries, charger and a basic bit set in the case.",
    owner: priya,
    isMine: false,
    availability: { kind: "available", nextBookingStart: isoDay(6) },
    myPendingRequestId: null,
  },
  {
    _id: id<"tools">("t_ladder"),
    photo: PHOTOS.ladder,
    areaName: "Old Town",
    _creationTime: minutes(8000),
    name: "Extension ladder, 6 m",
    category: "ladders",
    condition: "good",
    description: "Aluminium, two sections. Needs two people to carry.",
    owner: tom,
    isMine: false,
    availability: { kind: "on_loan", until: isoDay(2), overdue: false },
    myPendingRequestId: null,
  },
  {
    _id: id<"tools">("t_tent"),
    photo: PHOTOS.tent,
    areaName: "Hillcrest",
    _creationTime: minutes(7000),
    name: "Four-person tent",
    category: "camping",
    condition: "fair",
    description: "Pegs and rainfly included. One pole is taped but holds fine.",
    owner: dana,
    isMine: false,
    availability: { kind: "on_loan", until: isoDay(-2), overdue: true },
    myPendingRequestId: null,
  },
  {
    _id: id<"tools">("t_hedge"),
    photo: PHOTOS.tall,
    areaName: "Riverside",
    _creationTime: minutes(6000),
    name: "Hedge trimmer",
    category: "garden",
    condition: "good",
    description: "Electric, 10 m cable. Blade guard included.",
    owner: priya,
    isMine: false,
    availability: { kind: "available", nextBookingStart: null },
    myPendingRequestId: id<"requests">("r_pending_mine"),
  },
  {
    _id: id<"tools">("t_pot"),
    photo: PHOTOS.wide,
    areaName: "Riverside",
    _creationTime: minutes(5000),
    name: "Stock pot, 20 L",
    category: "kitchen",
    condition: "worn",
    description: "Big enough for a street party. Lid has a small dent.",
    owner: islam,
    isMine: true,
    availability: { kind: "available", nextBookingStart: null },
    myPendingRequestId: null,
  },
  {
    _id: id<"tools">("t_washer"),
    photo: null,
    areaName: null,
    _creationTime: minutes(4000),
    name: "Pressure washer",
    category: "cleaning",
    condition: "good",
    description: "Patio cleaner attachment and 8 m hose.",
    owner: tom,
    isMine: false,
    availability: { kind: "available", nextBookingStart: null },
    myPendingRequestId: null,
  },
];

const LONG_TOOLS: ToolsList = [
  {
    ...BASE_TOOLS[0],
    _id: id<"tools">("t_long"),
    name: LONG_NAME,
    description: LONG_TEXT.slice(0, 500),
    owner: { ...priya, name: LONG_PERSON },
  },
  ...BASE_TOOLS,
  ...CATEGORIES.map((category: Category, index) => ({
    ...BASE_TOOLS[index % BASE_TOOLS.length],
    _id: id<"tools">(`t_extra_${category}`),
    name: `Spare ${category.replace("_", " ")} kit ${index + 1}`,
    category,
    isMine: false,
    myPendingRequestId: null,
  })),
];

export function toolsList(state: "data" | "long", category?: Category): ToolsList {
  const all = state === "long" ? LONG_TOOLS : BASE_TOOLS;
  return category ? all.filter((tool) => tool.category === category) : all;
}

export function publicTools(state: "data" | "long"): FunctionReturnType<typeof api.tools.listAvailablePublic> {
  return toolsList(state)
    .filter((tool) => tool.availability.kind === "available")
    .map(({ _id, name, category }) => ({ _id, name, category }));
}

export function myTools(state: "data" | "long"): ToolsMine {
  const mine = toolsList(state).slice(0, state === "long" ? 4 : 3);
  return mine.map((tool, index) => ({
    _id: tool._id,
    _creationTime: tool._creationTime,
    name: tool.name,
    category: tool.category,
    condition: tool.condition,
    description: tool.description,
    photo: tool.photo,
    areaName: tool.areaName,
    availability: tool.availability,
    pendingRequestCount: index === 0 ? 2 : index === 1 ? 1 : 0,
  }));
}

function request(
  key: string,
  fields: Partial<Requests[number]> & Pick<Requests[number], "status" | "startDate" | "endDate">,
): Requests[number] {
  return {
    _id: id<"requests">(`r_${key}`),
    _creationTime: minutes(600),
    toolId: id<"tools">("t_drill"),
    toolName: "Cordless drill, 18V",
    overdue: false,
    lender: islam,
    borrower: dana,
    activity: [],
    myRating: null,
    canRate: false,
    messageCount: 0,
    expired: false,
    ...fields,
  };
}

const sent = (summary: string, ago: number) => ({
  kind: "notification" as const,
  status: "sent" as const,
  channel: "in_app",
  summary,
  attempts: 1,
  updatedAt: minutes(ago),
});

const BASE_REQUESTS: Requests = [
  request("pending", {
    status: "pending",
    startDate: isoDay(2),
    endDate: isoDay(4),
    message: "Putting up shelves this weekend. Can pick it up Friday evening.",
    borrower: priya,
    messageCount: 2,
    activity: [sent("Lender notified: New borrow request", 12)],
  }),
  request("expired", {
    status: "pending",
    toolName: "Stock pot, 20 L",
    startDate: isoDay(-2),
    endDate: isoDay(1),
    borrower: tom,
    expired: true,
  }),
  request("overdue", {
    status: "approved",
    toolName: "Four-person tent",
    startDate: isoDay(-5),
    endDate: isoDay(-2),
    overdue: true,
    borrower: tom,
    decidedAt: minutes(8000),
    activity: [
      {
        kind: "overdue_reminder",
        status: "sent",
        channel: "in_app",
        summary: "Overdue reminder sent to borrower (in-app)",
        attempts: 1,
        updatedAt: minutes(300),
      },
      sent("Borrower notified: Request approved", 8000),
    ],
  }),
  request("out", {
    status: "approved",
    toolName: "Extension ladder, 6 m",
    startDate: isoDay(-1),
    endDate: isoDay(2),
    decidedAt: minutes(3000),
    activity: [sent("Borrower notified: Request approved", 3000)],
  }),
  request("upcoming", {
    status: "approved",
    startDate: isoDay(6),
    endDate: isoDay(8),
    borrower: priya,
    decidedAt: minutes(200),
    activity: [
      {
        kind: "notification",
        status: "failed",
        channel: "in_app",
        summary: "Borrower notification failed",
        attempts: 3,
        updatedAt: minutes(190),
      },
    ],
  }),
  request("returned", {
    status: "returned",
    toolName: "Pressure washer",
    startDate: isoDay(-12),
    endDate: isoDay(-10),
    returnedAt: minutes(14000),
    canRate: true,
  }),
  request("rated", {
    status: "returned",
    toolName: "Extension ladder, 6 m",
    startDate: isoDay(-20),
    endDate: isoDay(-18),
    borrower: tom,
    returnedAt: minutes(26000),
    canRate: true,
    myRating: 4,
    messageCount: 3,
  }),
  request("lapsed", {
    status: "declined",
    closeReason: "expired",
    toolName: "Pressure washer",
    startDate: isoDay(-4),
    endDate: isoDay(-3),
    decidedAt: minutes(4000),
  }),
  request("declined", {
    status: "declined",
    closeReason: "overlaps_approved_loan",
    startDate: isoDay(6),
    endDate: isoDay(7),
    decidedAt: minutes(200),
  }),
  request("cancelled", { status: "cancelled", startDate: isoDay(1), endDate: isoDay(1), decidedAt: minutes(50) }),
];

export function requests(state: "data" | "long", perspective: "lender" | "borrower" | "admin"): Requests {
  const swapped =
    perspective === "borrower"
      ? BASE_REQUESTS.map((item) => ({ ...item, lender: item.borrower, borrower: islam }))
      : BASE_REQUESTS;
  if (state !== "long") return swapped;
  return [
    {
      ...swapped[0],
      _id: id<"requests">("r_long"),
      toolName: LONG_NAME,
      message: LONG_TEXT.slice(0, 280),
      borrower: { ...dana, name: LONG_PERSON },
      lender: { ...priya, name: LONG_PERSON },
    },
    ...swapped,
  ];
}

export function notifications(state: "data" | "long"): Notifications {
  const base: Notifications = [
    {
      _id: id<"notifications">("n1"),
      _creationTime: minutes(12),
      kind: "request",
      title: "New borrow request",
      body: "Priya wants to borrow your Cordless drill, 18V. Review it under Incoming requests.",
      requestId: id<"requests">("r_pending"),
      read: false,
    },
    {
      _id: id<"notifications">("n2"),
      _creationTime: minutes(300),
      kind: "reminder",
      title: "Your loan is overdue",
      body: "The Four-person tent was due back 2 days ago. Please return it or message the lender.",
      requestId: id<"requests">("r_overdue"),
      read: false,
    },
    {
      _id: id<"notifications">("n3"),
      _creationTime: minutes(3000),
      kind: "request",
      title: "Request approved",
      body: "Tom approved your request for the Extension ladder.",
      requestId: id<"requests">("r_out"),
      read: true,
    },
    {
      _id: id<"notifications">("n4"),
      _creationTime: minutes(4000),
      kind: "heads_up",
      title: "Pick-up tomorrow: Extension ladder, 6 m",
      body: "You're collecting the Extension ladder, 6 m tomorrow. Message the lender on the request to agree a time.",
      requestId: id<"requests">("r_out"),
      read: true,
    },
    {
      _id: id<"notifications">("n5"),
      _creationTime: minutes(5000),
      kind: "message",
      title: "New message about the Cordless drill, 18V",
      body: "The borrower sent you a message. Open the request to read it and reply.",
      requestId: id<"requests">("r_pending"),
      read: true,
    },
  ];
  if (state !== "long") return base;
  return [{ ...base[0], _id: id<"notifications">("n0"), body: LONG_TEXT.slice(0, 300) }, ...base];
}

export function health(state: "data" | "long"): Health {
  const hour = 3_600_000;
  if (state === "data") {
    return {
      outbox: { pending: 0, delivering: 0, failed: 0, skipped: 0 },
      problemDeliveries: [],
      workflowFailures: [],
      schedules: [
        { purpose: "overdue.list", label: "Overdue reminders", lastSeenAt: now - 5 * hour, maxSilenceHours: 26 },
        { purpose: "upcoming.list", label: "Upcoming loan reminders", lastSeenAt: now - 22 * hour, maxSilenceHours: 26 },
        { purpose: "stale.process", label: "Stale requests", lastSeenAt: now - 2 * hour, maxSilenceHours: 8 },
        { purpose: "summary.weekly", label: "Weekly admin summary", lastSeenAt: now - 50 * hour, maxSilenceHours: 170 },
      ],
    };
  }
  return {
    schedules: [
      { purpose: "overdue.list", label: "Overdue reminders", lastSeenAt: now - 40 * hour, maxSilenceHours: 26 },
      { purpose: "upcoming.list", label: "Upcoming loan reminders", lastSeenAt: null, maxSilenceHours: 26 },
      { purpose: "stale.process", label: "Stale requests", lastSeenAt: now - 2 * hour, maxSilenceHours: 8 },
      { purpose: "summary.weekly", label: "Weekly admin summary", lastSeenAt: null, maxSilenceHours: 170 },
    ],
    outbox: { pending: 1, delivering: 0, failed: 2, skipped: 1 },
    problemDeliveries: [
      {
        eventId: "r_upcoming:pending->approved",
        requestId: id<"requests">("r_upcoming"),
        type: "request.status_changed",
        toolName: "Cordless drill, 18V",
        status: "failed",
        attempts: 5,
        lastError: "n8n answered 502: Convex rejected the inbox write (signature expired)",
        createdAt: minutes(190),
      },
      {
        eventId: "r_pending:new->pending",
        requestId: id<"requests">("r_pending"),
        type: "request.created",
        toolName: LONG_NAME,
        status: "skipped",
        attempts: 0,
        lastError: undefined,
        createdAt: minutes(30),
      },
    ],
    workflowFailures: [
      {
        executionId: "4182",
        workflowName: "LendLoop · Overdue reminders",
        lastNodeExecuted: "Fetch overdue loans",
        message: "The service was not able to process your request. Request failed with status code 503",
        executionUrl: "https://n8n.example.com/workflow/lendloopOverdueReminders/executions/4182",
        reportedAt: minutes(60),
      },
    ],
  };
}

export function users(state: "data" | "long"): Users {
  const base: Users = [
    { ...islam, _creationTime: minutes(20000), role: "admin", activeListings: 3 },
    { ...priya, _creationTime: minutes(15000), role: "user", activeListings: 2 },
    { ...dana, _creationTime: minutes(9000), role: "user", activeListings: 1 },
    { ...tom, _creationTime: minutes(5000), role: "user", activeListings: 0 },
  ];
  if (state !== "long") return base;
  return [...base, { ...dana, _id: id<"users">("u_long"), name: LONG_PERSON, _creationTime: minutes(10), role: "user", activeListings: 50 }];
}

export function audit(): Audit {
  return [
    {
      _id: id<"auditLog">("a1"),
      _creationTime: minutes(40),
      actorName: "Islam",
      action: "user.trusted_lender_set",
      detail: "marked Priya as a Trusted Lender",
    },
    {
      _id: id<"auditLog">("a2"),
      _creationTime: minutes(20000),
      actorName: "System",
      action: "user.role_set",
      detail: "admin (ADMIN_EMAILS bootstrap)",
    },
  ];
}

export function thread(state: "data" | "long", requestId: string): Thread {
  const message = (key: string, ago: number, mine: boolean, body: string) => ({
    _id: id<"messages">(`m_${requestId}_${key}`),
    _creationTime: minutes(ago),
    author: mine ? islam : priya,
    body,
    mine,
  });
  const base = [
    message("1", 40, false, "Hi! Could I pick it up Friday around 6?"),
    message("2", 25, true, "Friday at 6 works. I'm at number 14, ring the side gate."),
  ];
  const messages =
    state === "long" ? [...base, message("3", 5, false, LONG_TEXT.slice(0, 480)), message("4", 1, true, "👍")] : base;
  return { messages, canSend: requestId !== "r_lapsed" && requestId !== "r_declined" };
}

export function bookings(): Bookings {
  return [
    { startDate: isoDay(4), endDate: isoDay(6) },
    { startDate: isoDay(12), endDate: isoDay(12) },
  ];
}

export function trustedSuggestions(state: "data" | "long"): Suggestions {
  const base: Suggestions = [{ userId: tom._id, name: tom.name, average: 4.7, count: 3 }];
  if (state !== "long") return base;
  return [...base, { userId: id<"users">("u_long"), name: LONG_PERSON, average: 4.5, count: 12 }];
}
