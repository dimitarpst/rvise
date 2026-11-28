import { createMcpHandler, originValidationResponse } from "@modelcontextprotocol/server";
import { app } from "@/config/app";
import { server } from "@/mcp/server";

// The MCP endpoint. Stateless: a fresh server per request, nothing kept in memory between calls.
const handler = createMcpHandler(() => server());

// Requests from a browser carry an Origin; only these may call the endpoint. Assistants' own
// servers send none and pass.
const allowed = [
  new URL(app.url).hostname, "localhost", "127.0.0.1", "claude.ai", "claude.com", "chatgpt.com",
  ...(process.env.MCP_ALLOWED_ORIGINS?.split(",").map((s) => s.trim()).filter(Boolean) ?? []),
];

export async function POST(request: Request) {
  return originValidationResponse(request, allowed) ?? handler.fetch(request);
}

const notAllowed = () => new Response(null, { status: 405, headers: { Allow: "POST" } });
export const GET = notAllowed;
export const DELETE = notAllowed;
