import { createMcpHandler } from "@modelcontextprotocol/server";
import { createDocsServer } from "@/lib/mcp/server";

/**
 * The LendLoop docs MCP server over Streamable HTTP, stateless: MCP
 * 2026-07-28 requests are served per request, and 2025-era clients through
 * the SDK's stateless fallback. Read-only and public, so no auth.
 * Connect with: claude mcp add --transport http lendloop-docs <site>/mcp
 */
const handler = createMcpHandler(() => createDocsServer(), {
  legacy: "stateless",
  maxRequestBodySize: 64 * 1024,
});

export async function POST(request: Request): Promise<Response> {
  return handler.fetch(request);
}

export async function GET(request: Request): Promise<Response> {
  return handler.fetch(request);
}

export async function DELETE(request: Request): Promise<Response> {
  return handler.fetch(request);
}
