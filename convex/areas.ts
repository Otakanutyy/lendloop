import { v } from "convex/values";
import { adminMutation, userQuery } from "./model/auth";
import { LIMITS } from "./model/domain";
import { appError } from "./model/errors";
import { requiredText } from "./model/validation";

const areaViewValidator = v.object({
  _id: v.id("areas"),
  name: v.string(),
  slug: v.string(),
});

export const list = userQuery({
  args: {},
  returns: v.array(areaViewValidator),
  handler: async (ctx) => {
    const areas = await ctx.db.query("areas").take(LIMITS.maxAreas);
    return areas
      .map((area) => ({ _id: area._id, name: area.name, slug: area.slug }))
      .sort((a, b) => a.name.localeCompare(b.name));
  },
});

export function slugify(name: string): string {
  return name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
}

export const create = adminMutation({
  args: { name: v.string() },
  returns: v.id("areas"),
  handler: async (ctx, args) => {
    const name = requiredText(args.name, "Name", LIMITS.areaNameMax);
    const slug = slugify(name);
    if (!slug) throw appError("INVALID_INPUT", "Use letters or numbers in the name.");
    const existing = await ctx.db
      .query("areas")
      .withIndex("by_slug", (q) => q.eq("slug", slug))
      .unique();
    if (existing !== null) throw appError("CONFLICT", `“${existing.name}” already exists.`);
    const count = (await ctx.db.query("areas").take(LIMITS.maxAreas)).length;
    if (count >= LIMITS.maxAreas) {
      throw appError("LIMIT_REACHED", `There can be up to ${LIMITS.maxAreas} neighborhoods.`);
    }
    const areaId = await ctx.db.insert("areas", { name, slug });
    await ctx.db.insert("auditLog", {
      actorId: ctx.viewer._id,
      action: "area.created",
      targetId: areaId,
      detail: `created the neighborhood “${name}”`,
    });
    return areaId;
  },
});
