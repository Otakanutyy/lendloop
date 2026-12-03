import { McpServer, ResourceTemplate } from "@modelcontextprotocol/server";
import { ConvexHttpClient } from "convex/browser";
import { z } from "zod";
import { api } from "@/convex/_generated/api";
import {
  DOC_IDS,
  DOCS,
  allSections,
  findSection,
  getEndpoint,
  getWorkflow,
  listEndpoints,
  listWorkflows,
  openApiText,
  readDoc,
  searchSections,
  workflowIds,
  workflowJson,
} from "./docs";

/**
 * LendLoop docs MCP server: lets an AI agent (a reviewer, a new teammate's
 * assistant) read and search the project's documentation, the signed n8n ⇄
 * Convex API contract and the n8n workflows, and look at the public board.
 *
 * Read-only by design: every tool is annotated readOnlyHint, nothing needs a
 * sign-in, and nothing private is reachable. Served statelessly over
 * Streamable HTTP at /mcp (MCP 2026-07-28, with 2025-era clients served by
 * the SDK's stateless fallback).
 */

const MAX_TEXT = 12_000;
const READ_ONLY = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };
const DOC_CACHE = { ttlMs: 5 * 60_000, cacheScope: "public" as const };

const SITE = "https://lendloop-production-ecad8c07.up.railway.app";
const REPO = "https://github.com/Otakanutyy/lendloop";

const INSTRUCTIONS = `LendLoop is a neighborhood tool-lending board (Next.js App Router, Clerk, Convex, n8n, TypeScript).
Start with lendloop_project_overview. Then use lendloop_search_docs to find a topic and lendloop_read_doc_section to read it in full.
The signed contract between Convex and n8n is in lendloop_list_api_endpoints / lendloop_get_api_endpoint (OpenAPI 3.1).
The seven n8n workflows are in lendloop_list_workflows / lendloop_get_workflow.
lendloop_public_board returns what the public home page shows right now (tool name and category only).
Everything is read-only. Live app: ${SITE}. Code: ${REPO}.`;

function clip(text: string): string {
  return text.length <= MAX_TEXT
    ? text
    : `${text.slice(0, MAX_TEXT)}\n\n… (cut at ${MAX_TEXT} characters; ask for a narrower section)`;
}

function result<T extends Record<string, unknown>>(text: string, structured: T) {
  return { content: [{ type: "text" as const, text: clip(text) }], structuredContent: structured };
}

function failure(message: string) {
  return { content: [{ type: "text" as const, text: message }], isError: true };
}

const docIdSchema = z.enum(DOC_IDS).describe(`Which document: ${DOC_IDS.map((id) => `"${id}" (${DOCS[id].title})`).join(", ")}`);

export function createDocsServer(): McpServer {
  const server = new McpServer(
    { name: "lendloop-docs", title: "LendLoop docs", version: "1.0.0", websiteUrl: REPO },
    {
      instructions: INSTRUCTIONS,
      cacheHints: { "tools/list": DOC_CACHE, "resources/list": DOC_CACHE, "prompts/list": DOC_CACHE },
    },
  );

  server.registerTool(
    "lendloop_project_overview",
    {
      title: "Project overview",
      description:
        "Start here. What LendLoop is, where it runs, how the requirements map to the code, and which tools to use next. No input.",
      inputSchema: z.object({}),
      outputSchema: z.object({
        liveApp: z.string(),
        repository: z.string(),
        apiDocs: z.string(),
        stack: z.array(z.string()),
        documents: z.array(z.object({ doc: z.string(), title: z.string(), headings: z.array(z.string()) })),
      }),
      annotations: READ_ONLY,
    },
    async () => {
      const intro = allSections().find((section) => section.doc === "readme" && section.level === 1);
      const documents = DOC_IDS.map((doc) => ({
        doc,
        title: DOCS[doc].title,
        headings: allSections()
          .filter((section) => section.doc === doc && section.level === 2)
          .map((section) => section.heading),
      }));
      const structured = {
        liveApp: SITE,
        repository: REPO,
        apiDocs: `${SITE}/api-docs`,
        stack: ["Next.js 16 App Router", "Clerk", "Convex", "n8n 2.x", "TypeScript"],
        documents,
      };
      const text = [
        `# LendLoop`,
        intro?.text ?? "",
        `Live app: ${SITE} · API docs: ${SITE}/api-docs · Code: ${REPO}`,
        ...documents.map((doc) => `## ${doc.doc}: ${doc.title}\n${doc.headings.map((heading) => `- ${heading}`).join("\n")}`),
        `Next: lendloop_read_doc_section(doc, heading) for any heading above, or lendloop_search_docs(query).`,
      ].join("\n\n");
      return result(text, structured);
    },
  );

  server.registerTool(
    "lendloop_search_docs",
    {
      title: "Search the docs",
      description:
        "Full-text search over the README and the deploy guide. Returns the best-matching sections with a snippet; read one in full with lendloop_read_doc_section.",
      inputSchema: z.object({
        query: z.string().min(2).max(200).describe('Words to look for, e.g. "idempotent write-back" or "HMAC signing"'),
        limit: z.number().int().min(1).max(20).default(5).describe("How many sections to return (1-20, default 5)"),
      }),
      outputSchema: z.object({
        hits: z.array(
          z.object({ doc: z.string(), heading: z.string(), path: z.string(), score: z.number(), snippet: z.string() }),
        ),
      }),
      annotations: READ_ONLY,
    },
    async ({ query, limit }) => {
      const hits = searchSections(query, limit);
      if (hits.length === 0) {
        return result(
          `No section mentions "${query}". Try fewer or broader words, or call lendloop_project_overview for the list of headings.`,
          { hits },
        );
      }
      const text = hits
        .map((hit, index) => `${index + 1}. [${hit.doc}] ${hit.path} (score ${hit.score})\n   ${hit.snippet}`)
        .join("\n");
      return result(text, { hits });
    },
  );

  server.registerTool(
    "lendloop_read_doc_section",
    {
      title: "Read a doc section",
      description:
        "Returns one section of a document as Markdown, found by its heading (exact, or the first heading containing the text). Leave heading out to get the whole document.",
      inputSchema: z.object({
        doc: docIdSchema,
        heading: z
          .string()
          .max(120)
          .optional()
          .describe('A heading from lendloop_project_overview or a search hit, e.g. "Security decisions"'),
      }),
      annotations: READ_ONLY,
    },
    async ({ doc, heading }) => {
      if (!heading) return { content: [{ type: "text" as const, text: clip(readDoc(doc)) }] };
      const section = findSection(doc, heading);
      if (!section) {
        const headings = allSections()
          .filter((item) => item.doc === doc)
          .map((item) => item.heading)
          .join(", ");
        return failure(`No heading in ${doc} matches "${heading}". Headings: ${headings}`);
      }
      return { content: [{ type: "text" as const, text: clip(`${"#".repeat(section.level)} ${section.heading}\n\n${section.text}`) }] };
    },
  );

  server.registerTool(
    "lendloop_list_api_endpoints",
    {
      title: "List the integration API",
      description:
        "Every HTTP endpoint in the signed Convex ⇄ n8n contract (OpenAPI 3.1): method, path, direction and the JWT purpose claim it requires.",
      inputSchema: z.object({}),
      outputSchema: z.object({
        endpoints: z.array(
          z.object({
            method: z.string(),
            path: z.string(),
            operationId: z.string().nullable(),
            summary: z.string(),
            direction: z.string(),
            tokenPurpose: z.string().nullable(),
          }),
        ),
      }),
      annotations: READ_ONLY,
    },
    async () => {
      const endpoints = listEndpoints();
      const text = endpoints
        .map((e) => `${e.method} ${e.path} (${e.direction}${e.tokenPurpose ? `, purpose "${e.tokenPurpose}"` : ""}): ${e.summary}`)
        .join("\n");
      return result(text, { endpoints });
    },
  );

  server.registerTool(
    "lendloop_get_api_endpoint",
    {
      title: "Get one API endpoint",
      description:
        "The full OpenAPI operation for a path, with schemas inlined: description, required token claims, request body and every response.",
      inputSchema: z.object({
        path: z.string().startsWith("/").describe('Path from lendloop_list_api_endpoints, e.g. "/automation/notifications"'),
        method: z.enum(["GET", "POST", "PUT", "PATCH", "DELETE"]).optional().describe("Defaults to the path's only method"),
      }),
      annotations: READ_ONLY,
    },
    async ({ path, method }) => {
      const operation = getEndpoint(path, method);
      if (!operation) {
        return failure(
          `No ${method ?? "operation"} at ${path}. Valid paths: ${listEndpoints()
            .map((e) => `${e.method} ${e.path}`)
            .join(", ")}`,
        );
      }
      return { content: [{ type: "text" as const, text: clip(JSON.stringify(operation, null, 2)) }] };
    },
  );

  server.registerTool(
    "lendloop_list_workflows",
    {
      title: "List the n8n workflows",
      description: "The seven n8n workflows shipped in n8n/workflows: id, name, triggers, node count and error workflow.",
      inputSchema: z.object({}),
      outputSchema: z.object({
        workflows: z.array(
          z.object({
            id: z.string(),
            name: z.string(),
            triggers: z.string(),
            nodeCount: z.number(),
            errorWorkflow: z.string().nullable(),
          }),
        ),
      }),
      annotations: READ_ONLY,
    },
    async () => {
      const workflows = listWorkflows();
      const text = workflows
        .map((w) => `${w.id}: ${w.name}. Triggers: ${w.triggers || "none"}. ${w.nodeCount} nodes.`)
        .join("\n");
      return result(text, { workflows });
    },
  );

  server.registerTool(
    "lendloop_get_workflow",
    {
      title: "Explain one n8n workflow",
      description:
        "A workflow's own description (its sticky note), settings and every node with where it connects next. For the raw JSON, read the resource lendloop://n8n/workflows/{id}.",
      inputSchema: z.object({
        id: z.string().min(1).describe('Workflow id or name from lendloop_list_workflows, e.g. "lendloopOverdueReminders"'),
      }),
      annotations: READ_ONLY,
    },
    async ({ id }) => {
      const workflow = getWorkflow(id);
      if (!workflow) return failure(`No workflow "${id}". Ids: ${workflowIds().join(", ")}`);
      const nodes = workflow.nodes
        .map((node) => {
          const next = node.next.map((targets, index) => `${node.next.length > 1 ? `[out ${index}] ` : ""}${targets.join(", ")}`);
          return `- ${node.name} (${node.type})${next.length ? ` → ${next.join(" | ")}` : ""}`;
        })
        .join("\n");
      const text = `# ${workflow.name} (${workflow.id})\n\n${workflow.about}\n\n## Nodes\n${nodes}\n\n## Settings\n${JSON.stringify(workflow.settings)}`;
      return { content: [{ type: "text" as const, text: clip(text) }] };
    },
  );

  server.registerTool(
    "lendloop_public_board",
    {
      title: "What's on the public board now",
      description:
        "Live data: the tools available to borrow right now, exactly as the signed-out home page shows them (name and category only, by design).",
      inputSchema: z.object({}),
      outputSchema: z.object({
        count: z.number(),
        tools: z.array(z.object({ name: z.string(), category: z.string() })),
      }),
      annotations: { ...READ_ONLY, idempotentHint: false, openWorldHint: true },
    },
    async () => {
      const url = process.env.NEXT_PUBLIC_CONVEX_URL;
      if (!url || !URL.canParse(url)) return failure("The live board isn't configured on this deployment.");
      try {
        const rows = await new ConvexHttpClient(url).query(api.tools.listAvailablePublic, {
          today: new Date().toISOString().slice(0, 10),
        });
        const tools = rows.map((row) => ({ name: row.name, category: row.category }));
        const text = tools.length
          ? tools.map((tool) => `- ${tool.name} (${tool.category})`).join("\n")
          : "The board is empty right now.";
        return result(`${tools.length} tools available now:\n${text}`, { count: tools.length, tools });
      } catch {
        return failure("Couldn't reach Convex for the live board. Try again in a moment; the docs tools still work.");
      }
    },
  );

  for (const doc of DOC_IDS) {
    server.registerResource(
      `doc-${doc}`,
      `lendloop://docs/${doc}`,
      { title: DOCS[doc].title, mimeType: "text/markdown", cacheHint: DOC_CACHE },
      async (uri) => ({ contents: [{ uri: uri.href, mimeType: "text/markdown", text: readDoc(doc) }] }),
    );
  }

  server.registerResource(
    "openapi",
    "lendloop://api/openapi.yaml",
    { title: "OpenAPI 3.1 contract between Convex and n8n", mimeType: "application/yaml", cacheHint: DOC_CACHE },
    async (uri) => ({ contents: [{ uri: uri.href, mimeType: "application/yaml", text: openApiText() }] }),
  );

  server.registerResource(
    "workflow",
    new ResourceTemplate("lendloop://n8n/workflows/{id}", {
      list: async () => ({
        resources: listWorkflows().map((workflow) => ({
          uri: `lendloop://n8n/workflows/${workflow.id}`,
          name: workflow.id,
          title: workflow.name,
          mimeType: "application/json",
        })),
      }),
    }),
    { title: "n8n workflow JSON (no secrets: credentials are referenced by id)", mimeType: "application/json", cacheHint: DOC_CACHE },
    async (uri, { id }) => {
      const json = workflowJson(String(id));
      if (json === null) throw new Error(`No workflow "${String(id)}". Ids: ${workflowIds().join(", ")}`);
      return { contents: [{ uri: uri.href, mimeType: "application/json", text: json }] };
    },
  );

  server.registerPrompt(
    "review_lendloop",
    {
      title: "Review LendLoop against the brief",
      description: "A checklist prompt for reviewing the take-home: requirements, security, reliability and tests.",
    },
    () => ({
      messages: [
        {
          role: "user" as const,
          content: {
            type: "text" as const,
            text: `Review the LendLoop take-home using the lendloop-docs tools. Call lendloop_project_overview first.
Check each requirement and cite the doc section or endpoint that shows it:
1. Public page shows tool name and category only; signed-in users list, borrow, approve/decline, mark returned; admin role.
2. n8n: request notifications and daily overdue reminders (plus the extra workflows), with retries and an error workflow.
3. HMAC-style signing in both directions (see "Security decisions" and lendloop_list_api_endpoints).
4. Idempotent write-backs (dedupe keys, outbox) and how failures surface to admins.
5. README, docker-compose, production note, and tests (unit, contract, UI, n8n end-to-end).
Finish with strengths, risks and anything you could not verify. Live app: ${SITE}.`,
          },
        },
      ],
    }),
  );

  return server;
}
