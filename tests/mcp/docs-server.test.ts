// @vitest-environment node
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { afterEach, describe, expect, test } from "vitest";
import { DELETE, GET, POST } from "../../app/mcp/route";

/** Routes the client's HTTP calls straight into the Next.js route handlers. */
const routeFetch = async (input: string | URL | Request, init?: RequestInit) => {
  const request = new Request(input, init);
  const handler = { POST, GET, DELETE }[request.method as "POST" | "GET" | "DELETE"];
  return handler ? handler(request) : new Response(null, { status: 405 });
};

const clients: Client[] = [];

async function connect(mode: "legacy" | { pin: string }) {
  const client = new Client(
    { name: "lendloop-test", version: "1.0.0" },
    { versionNegotiation: { mode } },
  );
  await client.connect(new StreamableHTTPClientTransport(new URL("http://localhost/mcp"), { fetch: routeFetch }));
  clients.push(client);
  return client;
}

afterEach(async () => {
  await Promise.all(clients.splice(0).map((client) => client.close()));
});

function text(result: { content?: unknown }): string {
  return (result.content as Array<{ type: string; text?: string }>).map((item) => item.text ?? "").join("\n");
}

describe.each([
  ["MCP 2026-07-28", { pin: "2026-07-28" }],
  ["2025-era client (stateless fallback)", "legacy"],
] as const)("docs MCP server, %s", (_label, mode) => {
  test("lists read-only tools, resources and the review prompt", async () => {
    const client = await connect(mode);
    const { tools } = await client.listTools();
    expect(tools.map((tool) => tool.name).sort()).toEqual([
      "lendloop_get_api_endpoint",
      "lendloop_get_workflow",
      "lendloop_list_api_endpoints",
      "lendloop_list_workflows",
      "lendloop_project_overview",
      "lendloop_public_board",
      "lendloop_read_doc_section",
      "lendloop_search_docs",
    ]);
    for (const tool of tools) {
      expect(tool.annotations?.readOnlyHint, tool.name).toBe(true);
      expect(tool.description?.length, tool.name).toBeGreaterThan(40);
    }
    const { resources } = await client.listResources();
    expect(resources.map((resource) => resource.uri)).toEqual(
      expect.arrayContaining(["lendloop://docs/readme", "lendloop://api/openapi.yaml", "lendloop://n8n/workflows/lendloopOverdueReminders"]),
    );
    const { prompts } = await client.listPrompts();
    expect(prompts.map((prompt) => prompt.name)).toEqual(["review_lendloop"]);
  });

  test("search finds the signing section and reading it returns Markdown", async () => {
    const client = await connect(mode);
    const search = await client.callTool({ name: "lendloop_search_docs", arguments: { query: "signed JWT purpose", limit: 3 } });
    const hits = (search.structuredContent as { hits: Array<{ doc: string; heading: string }> }).hits;
    expect(hits.length).toBeGreaterThan(0);

    const section = await client.callTool({
      name: "lendloop_read_doc_section",
      arguments: { doc: hits[0].doc, heading: hits[0].heading },
    });
    expect(section.isError).toBeFalsy();
    expect(text(section)).toContain(`# ${hits[0].heading}`);
  });

  test("API and workflow tools answer from the shipped files, with helpful errors", async () => {
    const client = await connect(mode);
    const endpoints = await client.callTool({ name: "lendloop_list_api_endpoints", arguments: {} });
    const list = (endpoints.structuredContent as { endpoints: Array<{ path: string; tokenPurpose: string | null }> }).endpoints;
    expect(list).toContainEqual(expect.objectContaining({ path: "/automation/notifications", tokenPurpose: "notification.deliver" }));

    const operation = await client.callTool({ name: "lendloop_get_api_endpoint", arguments: { path: "/automation/notifications" } });
    expect(text(operation)).toContain("dedupeKey");
    expect(text(operation)).not.toContain('"$ref"');

    const missing = await client.callTool({ name: "lendloop_get_api_endpoint", arguments: { path: "/nope" } });
    expect(missing.isError).toBe(true);
    expect(text(missing)).toContain("Valid paths:");

    const workflows = await client.callTool({ name: "lendloop_list_workflows", arguments: {} });
    expect((workflows.structuredContent as { workflows: unknown[] }).workflows).toHaveLength(7);
    const overdue = await client.callTool({ name: "lendloop_get_workflow", arguments: { id: "lendloopOverdueReminders" } });
    expect(text(overdue)).toContain("Compose escalations");

    const readme = await client.readResource({ uri: "lendloop://docs/readme" });
    expect((readme.contents[0] as { text: string }).text).toContain("LendLoop");
  });
});
