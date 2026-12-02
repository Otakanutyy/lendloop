import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { internalMutation, type MutationCtx } from "./_generated/server";
import type { Category, Condition } from "./model/domain";
import { addDays, todayUtc, type IsoDate } from "./model/dates";

/**
 * Demo neighbors, listings and loan history, so a fresh deployment has a board
 * worth looking at. Run once from the Convex dashboard (Functions → demo:seed)
 * or `npx convex run demo:seed`. `demo:clear` removes all of it again.
 *
 * Demo members can't sign in (their token identifier is not a Clerk one), and
 * their requests are written directly, so nothing reaches n8n.
 *
 * Every photo is free under the Unsplash License, hotlinked from Unsplash and
 * credited to its photographer on the card. They were picked so the tool sits
 * in the middle, where the 4:3 crop keeps it.
 */

const AREAS = ["Riverside", "Old Town", "Hillcrest"] as const;
type AreaName = (typeof AREAS)[number];

const PEOPLE = [
  { key: "priya", name: "Priya Shah", area: "Riverside", trusted: true },
  { key: "tom", name: "Tom Becker", area: "Old Town", trusted: false },
  { key: "amara", name: "Amara Okafor", area: "Hillcrest", trusted: false },
  { key: "lukas", name: "Lukas Novak", area: "Riverside", trusted: false },
  { key: "mei", name: "Mei Tanaka", area: "Old Town", trusted: false },
] as const satisfies ReadonlyArray<{ key: string; name: string; area: AreaName; trusted: boolean }>;
type PersonKey = (typeof PEOPLE)[number]["key"];

type StockPhoto = { id: string; alt: string; by: string; username: string; slug: string };

type DemoTool = {
  key: string;
  owner: PersonKey;
  name: string;
  category: Category;
  condition: Condition;
  description: string;
  photo?: StockPhoto;
};

const TOOLS: DemoTool[] = [
  // Listed first, so the board (newest first) opens on the photographed ones.
  {
    key: "tilecutter",
    owner: "lukas",
    name: "Manual tile cutter, 60 cm",
    category: "hand_tools",
    condition: "good",
    description: "Score-and-snap cutter for wall and floor tiles up to 60 cm.",
  },
  {
    key: "table",
    owner: "amara",
    name: "Folding party table",
    category: "other",
    condition: "fair",
    description: "1.8 m table that seats six. Folds in half for the car boot.",
  },
  {
    key: "drill",
    owner: "priya",
    name: "Cordless drill, 18V",
    category: "power_tools",
    condition: "like_new",
    description: "DeWalt drill driver with two batteries, the charger and a box of wood and masonry bits.",
    photo: {
      id: "1572981779307-38b8cabb2407",
      alt: "Yellow and black DeWalt cordless drill",
      by: "Syed Hussaini",
      username: "syhussaini",
      slug: "black-and-yellow-dewalt-cordless-drill-MXeDE_yCdHQ",
    },
  },
  {
    key: "saw",
    owner: "tom",
    name: "Circular saw, 185 mm",
    category: "power_tools",
    condition: "good",
    description: "Corded circular saw with a fresh 24-tooth blade and a guide rail. Eye protection in the bag.",
    photo: {
      id: "1513467655676-561b7d489a88",
      alt: "Yellow circular saw resting on a wooden plank",
      by: "Greyson Joralemon",
      username: "greysonjoralemon",
      slug: "dewalt-finishing-sander-on-wood-CXlls8jm1VI",
    },
  },
  {
    key: "stepladder",
    owner: "amara",
    name: "Step ladder, 6 steps",
    category: "ladders",
    condition: "good",
    description: "Wooden step ladder with a tool tray on top. Reaches most ceilings for painting and bulbs.",
    photo: {
      id: "1756412066515-57365695acf8",
      alt: "Top of a step ladder against a clear blue sky",
      by: "Defrino Maasy",
      username: "defrino",
      slug: "an-aluminum-ladder-against-a-clear-blue-sky-eJ3TTxG-CmE",
    },
  },
  {
    key: "extladder",
    owner: "lukas",
    name: "Extension ladder, 5 m",
    category: "ladders",
    condition: "fair",
    description: "Two-section ladder for gutters and first-floor windows. Needs two people to carry.",
    photo: {
      id: "1635082627989-dcd12a107364",
      alt: "Ladder leaning against a concrete wall under a blue sky",
      by: "Nick Page",
      username: "nickpage",
      slug: "a-ladder-leaning-up-against-a-concrete-wall-dDZ1JjQXmlY",
    },
  },
  {
    key: "mower",
    owner: "lukas",
    name: "Petrol lawn mower",
    category: "garden",
    condition: "good",
    description: "Self-propelled push mower with a grass box. Comes with a full can of fuel.",
    photo: {
      id: "1590820292118-e256c3ac2676",
      alt: "Black push lawn mower on a freshly cut lawn",
      by: "Andres Siimon",
      username: "johnmcclane",
      slug: "black-and-yellow-push-lawn-mower-on-green-grass-during-daytime-zfwyrIA6bFw",
    },
  },
  {
    key: "wheelbarrow",
    owner: "amara",
    name: "Wheelbarrow, 90 L",
    category: "garden",
    condition: "fair",
    description: "Steel tray, pneumatic tyre. Good for soil, mulch and moving paving stones.",
    photo: {
      id: "1715274036728-4385d95a5e9f",
      alt: "Green wheelbarrow standing on a lawn in front of a hedge",
      by: "Marc Pell",
      username: "blinky264",
      slug: "a-green-wheelbarrow-sitting-on-top-of-a-lush-green-field-L9e7PdFZ5y4",
    },
  },
  {
    key: "shears",
    owner: "mei",
    name: "Pruning shears",
    category: "garden",
    condition: "like_new",
    description: "Bypass secateurs for roses and branches up to 2 cm. Freshly sharpened.",
    photo: {
      id: "1774647001686-314f877fb9c5",
      alt: "Orange-handled pruning shears resting in a pot of soil",
      by: "Luigy Ghost",
      username: "luigy_ghost",
      slug: "gardening-shears-resting-in-soil-within-a-pot-yYC-hPnhksU",
    },
  },
  {
    key: "trimmer",
    owner: "lukas",
    name: "Battery hedge trimmer",
    category: "garden",
    condition: "good",
    description: "Light 50 cm trimmer for hedges and shrubs. Two batteries, a charger and the blade guard.",
    photo: {
      id: "1734079692102-01de4d42697d",
      alt: "Orange and white battery hedge trimmer lying on the grass",
      by: "FRAEM GmbH",
      username: "fraem",
      slug: "an-orange-and-white-chainsaw-laying-on-the-grass-gE5Zm8ScW0A",
    },
  },
  {
    key: "washer",
    owner: "tom",
    name: "Pressure washer",
    category: "cleaning",
    condition: "good",
    description: "130 bar washer with a patio cleaner and a car brush. Needs an outdoor tap.",
    photo: {
      id: "1782235869457-069673be2dc3",
      alt: "Pressure washer lance on wet paving next to a car wheel",
      by: "Anastase Maragos",
      username: "visualsbyroyalz",
      slug: "pressure-washer-on-wet-ground-next-to-car-wheel-n9E3UZ89Ib8",
    },
  },
  {
    key: "vacuum",
    owner: "mei",
    name: "Cordless stick vacuum",
    category: "cleaning",
    condition: "like_new",
    description: "Picks up glitter, sawdust and pet hair. Battery runs about 40 minutes; charger included.",
    photo: {
      id: "1527515637462-cff94eecc1ac",
      alt: "Cordless vacuum cleaning confetti off a carpet",
      by: "No Revisions",
      username: "norevisions",
      slug: "a-person-using-a-vacuum-to-clean-a-carpet-cpIgNaazQ6w",
    },
  },
  {
    key: "tent",
    owner: "priya",
    name: "Two-person tent",
    category: "camping",
    condition: "good",
    description: "Freestanding dome tent, 2.4 kg, with footprint and stakes. Pitches in ten minutes.",
    photo: {
      id: "1571863533956-01c88e79957e",
      alt: "Orange dome tent pitched in a mountain meadow",
      by: "Jesse Gardner",
      username: "plasticmind",
      slug: "orange-outdoor-tent-wTVr4HR4SBI",
    },
  },
  {
    key: "stove",
    owner: "priya",
    name: "Camping gas stove",
    category: "camping",
    condition: "good",
    description: "Compact burner with a pot set. Bring your own gas canister (screw-on type).",
    photo: {
      id: "1522041350204-22285237eeca",
      alt: "Camping gas burner with a pot on a rock",
      by: "Sage Friedman",
      username: "sagefriedman",
      slug: "selective-focus-of-blue-and-gray-camping-gas-burner-and-cooking-pan-on-cliff-N561DZ3NfVM",
    },
  },
  {
    key: "mixer",
    owner: "mei",
    name: "Stand mixer",
    category: "kitchen",
    condition: "good",
    description: "KitchenAid with the dough hook, whisk and paddle. Perfect for a birthday cake weekend.",
    photo: {
      id: "1693875161648-913e8680886c",
      alt: "Silver stand mixer on a kitchen counter",
      by: "Linus Belanger",
      username: "linusbelanger",
      slug: "a-silver-mixer-sitting-on-top-of-a-counter-KJlEhRImMlQ",
    },
  },
  {
    key: "sockets",
    owner: "tom",
    name: "Socket set, 94 pieces",
    category: "hand_tools",
    condition: "like_new",
    description: "1/4 and 1/2 inch drives, metric sockets and a torque wrench in a hard case.",
    photo: {
      id: "1615746363486-92cd8c5e0a90",
      alt: "Open case of chrome sockets and ratchets",
      by: "Elena Mozhvilo",
      username: "miracleday",
      slug: "black-and-silver-hand-tool-set-RhXAO8OXyDY",
    },
  },
  {
    key: "toolbox",
    owner: "amara",
    name: "Toolbox with hand tools",
    category: "hand_tools",
    condition: "worn",
    description: "Old metal box with hammer, screwdrivers, pliers, tape measure and a spirit level.",
    photo: {
      id: "1558906050-d6d6aa390fd3",
      alt: "Green and red metal toolboxes",
      by: "Susan Holt Simpson",
      username: "shs521",
      slug: "two-rectangular-green-and-red-tool-cases-on-white-surface-2nSdQEd-Exc",
    },
  },
];

function stockPhoto(photo: StockPhoto): NonNullable<Doc<"tools">["photo"]> {
  return {
    kind: "stock",
    url: `https://images.unsplash.com/photo-${photo.id}`,
    alt: photo.alt,
    credit: {
      name: photo.by,
      profileUrl: `https://unsplash.com/@${photo.username}`,
      photoUrl: `https://unsplash.com/photos/${photo.slug}`,
    },
  };
}

const DEMO_TOKEN_PREFIX = "demo|";

async function areaIdFor(ctx: MutationCtx, name: AreaName): Promise<Id<"areas">> {
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-");
  const existing = await ctx.db
    .query("areas")
    .withIndex("by_slug", (q) => q.eq("slug", slug))
    .unique();
  return existing?._id ?? (await ctx.db.insert("areas", { name, slug }));
}

export const seed = internalMutation({
  args: {},
  returns: v.string(),
  handler: async (ctx) => {
    const already = await ctx.db
      .query("users")
      .withIndex("by_tokenIdentifier", (q) => q.eq("tokenIdentifier", `${DEMO_TOKEN_PREFIX}priya`))
      .unique();
    if (already !== null) return "Demo data is already there. Run demo:clear first to start over.";

    const areas = new Map<AreaName, Id<"areas">>();
    for (const name of AREAS) areas.set(name, await areaIdFor(ctx, name));

    const people = new Map<PersonKey, Id<"users">>();
    for (const person of PEOPLE) {
      const id = await ctx.db.insert("users", {
        tokenIdentifier: `${DEMO_TOKEN_PREFIX}${person.key}`,
        name: person.name,
        role: "user",
        trustedLender: person.trusted,
        areaId: areas.get(person.area),
        demo: true,
      });
      people.set(person.key, id);
    }
    const who = (key: PersonKey) => people.get(key)!;

    const tools = new Map<string, Doc<"tools">>();
    for (const tool of TOOLS) {
      const owner = PEOPLE.find((person) => person.key === tool.owner)!;
      const id = await ctx.db.insert("tools", {
        ownerId: who(tool.owner),
        name: tool.name,
        category: tool.category,
        condition: tool.condition,
        description: tool.description,
        status: "active",
        photo: tool.photo ? stockPhoto(tool.photo) : undefined,
        areaId: areas.get(owner.area),
      });
      tools.set(tool.key, (await ctx.db.get(id))!);
    }

    const now = Date.now();
    const today = todayUtc(now);
    const day = (offset: number): IsoDate => addDays(today, offset);
    const DAY_MS = 86_400_000;

    async function loan(args: {
      tool: string;
      borrower: PersonKey;
      start: number;
      end: number;
      status: "approved" | "returned";
      message?: string;
      ratings?: { lender: number; borrower: number };
    }) {
      const tool = tools.get(args.tool)!;
      const requestId = await ctx.db.insert("requests", {
        toolId: tool._id,
        toolName: tool.name,
        lenderId: tool.ownerId,
        borrowerId: who(args.borrower),
        startDate: day(args.start),
        endDate: day(args.end),
        message: args.message,
        status: args.status,
        decidedAt: now + (args.start - 2) * DAY_MS,
        returnedAt: args.status === "returned" ? now + args.end * DAY_MS : undefined,
      });
      if (args.ratings) {
        await ctx.db.insert("ratings", {
          requestId,
          raterId: who(args.borrower),
          rateeId: tool.ownerId,
          rateeRole: "lender",
          stars: args.ratings.lender,
        });
        await ctx.db.insert("ratings", {
          requestId,
          raterId: tool.ownerId,
          rateeId: who(args.borrower),
          rateeRole: "borrower",
          stars: args.ratings.borrower,
        });
      }
      return requestId;
    }

    // Out on loan now, and booked ahead: the board shows both states and the
    // borrow calendar has days to avoid.
    await loan({ tool: "saw", borrower: "amara", start: -2, end: 2, status: "approved" });
    await loan({ tool: "tent", borrower: "tom", start: 5, end: 8, status: "approved", message: "Weekend in the hills!" });
    await loan({ tool: "mower", borrower: "mei", start: 3, end: 3, status: "approved" });

    // History: Lukas is rated highly by three borrowers, so admins see him as
    // a Trusted Lender suggestion. Priya already is one.
    await loan({ tool: "mower", borrower: "tom", start: -30, end: -29, status: "returned", ratings: { lender: 5, borrower: 5 } });
    await loan({ tool: "extladder", borrower: "amara", start: -21, end: -19, status: "returned", ratings: { lender: 5, borrower: 4 } });
    await loan({ tool: "trimmer", borrower: "mei", start: -12, end: -11, status: "returned", ratings: { lender: 4, borrower: 5 } });
    await loan({ tool: "drill", borrower: "lukas", start: -16, end: -14, status: "returned", ratings: { lender: 5, borrower: 5 } });
    await loan({ tool: "stove", borrower: "amara", start: -9, end: -7, status: "returned", ratings: { lender: 5, borrower: 4 } });
    await loan({ tool: "washer", borrower: "priya", start: -6, end: -5, status: "returned", ratings: { lender: 4, borrower: 5 } });

    await ctx.db.insert("auditLog", {
      actorId: null,
      action: "demo.seeded",
      targetId: "demo",
      detail: `added ${PEOPLE.length} demo neighbors and ${TOOLS.length} listings`,
    });
    return `Added ${AREAS.length} neighborhoods, ${PEOPLE.length} demo neighbors and ${TOOLS.length} listings.`;
  },
});

/** Removes every demo member and everything attached to them. Neighborhoods stay. */
export const clear = internalMutation({
  args: {},
  returns: v.string(),
  handler: async (ctx) => {
    const demoUsers = (await ctx.db.query("users").take(1000)).filter((user) => user.demo === true);
    const ids = new Set<Id<"users">>(demoUsers.map((user) => user._id));
    let removed = 0;
    for (const user of demoUsers) {
      const tools = await ctx.db
        .query("tools")
        .withIndex("by_owner_status", (q) => q.eq("ownerId", user._id))
        .take(500);
      for (const tool of tools) {
        const requests = await ctx.db
          .query("requests")
          .withIndex("by_tool_status", (q) => q.eq("toolId", tool._id))
          .take(500);
        for (const request of requests) {
          await deleteRequest(ctx, request._id);
        }
        await ctx.db.delete(tool._id);
        removed += 1;
      }
      const borrowed = await ctx.db
        .query("requests")
        .withIndex("by_borrower", (q) => q.eq("borrowerId", user._id))
        .take(500);
      for (const request of borrowed) {
        if (ids.has(request.lenderId)) continue;
        await deleteRequest(ctx, request._id);
      }
      await ctx.db.delete(user._id);
    }
    return `Removed ${demoUsers.length} demo neighbors and ${removed} listings.`;
  },
});

async function deleteRequest(ctx: MutationCtx, requestId: Id<"requests">) {
  const attached = [
    ...(await ctx.db
      .query("messages")
      .withIndex("by_request", (q) => q.eq("requestId", requestId))
      .take(500)),
    ...(await ctx.db
      .query("outbox")
      .withIndex("by_request", (q) => q.eq("requestId", requestId))
      .take(500)),
    ...(await ctx.db
      .query("automationActivity")
      .withIndex("by_request", (q) => q.eq("requestId", requestId))
      .take(500)),
  ];
  for (const row of attached) await ctx.db.delete(row._id);
  const ratings = await ctx.db
    .query("ratings")
    .withIndex("by_request_rater", (q) => q.eq("requestId", requestId))
    .take(10);
  for (const rating of ratings) await ctx.db.delete(rating._id);
  const notifications = (await ctx.db.query("notifications").take(5000)).filter(
    (notification) => notification.requestId === requestId,
  );
  for (const notification of notifications) await ctx.db.delete(notification._id);
  await ctx.db.delete(requestId);
}
