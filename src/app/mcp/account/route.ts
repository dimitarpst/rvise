import { endpoint, notAllowed } from "@/mcp/endpoint";

// The MCP address that asks for sign-in: the assistant knows who the student is without a code. See src/mcp/endpoint.ts.
export const POST = endpoint("account");
export const GET = notAllowed;
export const DELETE = notAllowed;
