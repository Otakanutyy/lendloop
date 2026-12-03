import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { parse as parseYaml } from "yaml";

/**
 * The project's own documentation, read from the repository at runtime and
 * cut into sections, for the LendLoop docs MCP server. Everything here is
 * already public in the repository; nothing secret is read.
 */

const ROOT = process.cwd();

export const DOCS = {
  readme: { file: "README.md", title: "README: features, setup, architecture, security, tests" },
  deploy: { file: "DEPLOY.md", title: "Deploying to Railway with Convex cloud" },
} as const;
export type DocId = keyof typeof DOCS;
export const DOC_IDS = Object.keys(DOCS) as [DocId, ...DocId[]];

export type Section = { doc: DocId; heading: string; level: number; path: string[]; text: string };

let sectionsCache: Section[] | null = null;

function read(file: string): string {
  // The files are traced explicitly for /mcp in next.config.ts.
  return readFileSync(path.join(/* turbopackIgnore: true */ ROOT, file), "utf8");
}

/** Splits markdown on #, ## and ### headings, keeping the heading trail. */
function splitSections(doc: DocId, markdown: string): Section[] {
  const sections: Section[] = [];
  const trail: string[] = [];
  let current: Section | null = null;
  let inFence = false;
  for (const line of markdown.split("\n")) {
    if (line.startsWith("```")) inFence = !inFence;
    const match = inFence ? null : /^(#{1,3})\s+(.+?)\s*$/.exec(line);
    if (match) {
      if (current) sections.push(current);
      const level = match[1].length;
      trail.length = level - 1;
      trail[level - 1] = match[2];
      current = { doc, heading: match[2], level, path: trail.filter(Boolean), text: "" };
      continue;
    }
    if (current) current.text += `${line}\n`;
  }
  if (current) sections.push(current);
  return sections.map((section) => ({ ...section, text: section.text.trim() }));
}

export function allSections(): Section[] {
  sectionsCache ??= DOC_IDS.flatMap((doc) => splitSections(doc, read(DOCS[doc].file)));
  return sectionsCache;
}

export function readDoc(doc: DocId): string {
  return read(DOCS[doc].file);
}

const WORD = /[a-z0-9_./-]+/g;

/** Ranks sections by query terms: heading hits count more than body hits. */
export function searchSections(query: string, limit: number) {
  const terms = [...new Set(query.toLowerCase().match(WORD) ?? [])].filter((term) => term.length > 1);
  if (terms.length === 0) return [];
  return allSections()
    .map((section) => {
      const heading = section.path.join(" ").toLowerCase();
      const body = section.text.toLowerCase();
      let score = 0;
      for (const term of terms) {
        if (heading.includes(term)) score += 5;
        score += Math.min(body.split(term).length - 1, 10);
      }
      const first = terms.map((term) => body.indexOf(term)).find((index) => index >= 0) ?? 0;
      const start = Math.max(0, first - 120);
      const snippet = section.text.slice(start, start + 320).replace(/\s+/g, " ").trim();
      return { doc: section.doc, heading: section.heading, path: section.path.join(" › "), score, snippet };
    })
    .filter((hit) => hit.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}

export function findSection(doc: DocId, heading: string): Section | null {
  const wanted = heading.trim().toLowerCase();
  const sections = allSections().filter((section) => section.doc === doc);
  return (
    sections.find((section) => section.heading.toLowerCase() === wanted) ??
    sections.find((section) => section.heading.toLowerCase().includes(wanted)) ??
    null
  );
}

// ------------------------------------------------------------- OpenAPI ----

type OpenApi = {
  info: { title: string; version: string; description?: string };
  paths: Record<string, Record<string, Operation>>;
  components?: { schemas?: Record<string, unknown> };
};
type Operation = {
  summary?: string;
  description?: string;
  operationId?: string;
  tags?: string[];
  "x-token-claims"?: Record<string, unknown>;
  requestBody?: unknown;
  responses?: Record<string, unknown>;
  security?: unknown;
};

let openApiCache: OpenApi | null = null;

export function openApiText(): string {
  return read("public/openapi.yaml");
}

function openApi(): OpenApi {
  openApiCache ??= parseYaml(openApiText()) as OpenApi;
  return openApiCache;
}

const METHODS = ["get", "post", "put", "patch", "delete"] as const;

export function listEndpoints() {
  return Object.entries(openApi().paths).flatMap(([route, item]) =>
    METHODS.filter((method) => item[method]).map((method) => {
      const operation = item[method];
      const claims = operation["x-token-claims"] as { purpose?: string } | undefined;
      return {
        method: method.toUpperCase(),
        path: route,
        operationId: operation.operationId ?? null,
        summary: operation.summary ?? "",
        direction: route.startsWith("/automation") ? "n8n → Convex" : "Convex → n8n",
        tokenPurpose: claims?.purpose ?? null,
      };
    }),
  );
}

/** Inlines local `#/components/...` references, one level of cycles at most. */
function resolveRefs(value: unknown, seen: Set<string> = new Set()): unknown {
  if (Array.isArray(value)) return value.map((item) => resolveRefs(item, seen));
  if (value === null || typeof value !== "object") return value;
  const record = value as Record<string, unknown>;
  if (typeof record.$ref === "string" && record.$ref.startsWith("#/")) {
    if (seen.has(record.$ref)) return { $ref: record.$ref };
    const target = record.$ref
      .slice(2)
      .split("/")
      .reduce<unknown>((node, key) => (node as Record<string, unknown> | undefined)?.[key], openApi());
    return resolveRefs(target, new Set([...seen, record.$ref]));
  }
  return Object.fromEntries(Object.entries(record).map(([key, item]) => [key, resolveRefs(item, seen)]));
}

export function getEndpoint(route: string, method?: string) {
  const item = openApi().paths[route];
  if (!item) return null;
  const chosen = method ? method.toLowerCase() : METHODS.find((candidate) => item[candidate]);
  const operation = chosen ? item[chosen as (typeof METHODS)[number]] : undefined;
  if (!operation || !chosen) return null;
  return { method: chosen.toUpperCase(), path: route, ...(resolveRefs(operation) as Record<string, unknown>) };
}

// ----------------------------------------------------------- Workflows ----

type WorkflowJson = {
  id: string;
  name: string;
  nodes: Array<{ name: string; type: string; parameters?: Record<string, unknown> }>;
  connections: Record<string, { main: Array<Array<{ node: string }>> }>;
  settings?: Record<string, unknown>;
};

let workflowsCache: WorkflowJson[] | null = null;

function workflows(): WorkflowJson[] {
  workflowsCache ??= readdirSync(path.join(/* turbopackIgnore: true */ ROOT, "n8n/workflows"))
    .filter((file) => file.endsWith(".json"))
    .sort()
    .map((file) => JSON.parse(read(path.join("n8n/workflows", file))) as WorkflowJson);
  return workflowsCache;
}

function triggerOf(workflow: WorkflowJson): string {
  const triggers = workflow.nodes.filter((node) => /Trigger|webhook/i.test(node.type));
  return triggers.map((node) => `${node.name} (${node.type.replace("n8n-nodes-base.", "")})`).join(", ");
}

function noteOf(workflow: WorkflowJson): string {
  const note = workflow.nodes.find((node) => node.type === "n8n-nodes-base.stickyNote");
  return String(note?.parameters?.content ?? "");
}

export function listWorkflows() {
  return workflows().map((workflow) => ({
    id: workflow.id,
    name: workflow.name,
    triggers: triggerOf(workflow),
    nodeCount: workflow.nodes.filter((node) => node.type !== "n8n-nodes-base.stickyNote").length,
    errorWorkflow: (workflow.settings?.errorWorkflow as string | undefined) ?? null,
  }));
}

export function getWorkflow(id: string) {
  const workflow = workflows().find((item) => item.id === id || item.name === id);
  if (!workflow) return null;
  return {
    id: workflow.id,
    name: workflow.name,
    about: noteOf(workflow),
    triggers: triggerOf(workflow),
    settings: workflow.settings ?? {},
    nodes: workflow.nodes
      .filter((node) => node.type !== "n8n-nodes-base.stickyNote")
      .map((node) => ({
        name: node.name,
        type: node.type.replace("n8n-nodes-base.", ""),
        next: (workflow.connections[node.name]?.main ?? []).map((targets) => targets.map((target) => target.node)),
      })),
  };
}

export function workflowJson(id: string): string | null {
  const workflow = workflows().find((item) => item.id === id);
  return workflow ? JSON.stringify(workflow, null, 2) : null;
}

export function workflowIds(): string[] {
  return workflows().map((workflow) => workflow.id);
}
