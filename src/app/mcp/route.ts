import { endpoint, notAllowed } from "@/mcp/endpoint";

// The open MCP address: no sign-in needed. See src/mcp/endpoint.ts.
export const POST = endpoint("open");
export const GET = notAllowed;
export const DELETE = notAllowed;
