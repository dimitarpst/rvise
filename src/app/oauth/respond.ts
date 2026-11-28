import { OAuthRefused } from "@/core/oauth";

// Assistants' own servers call these endpoints, and so do tools that run in a browser; nothing here reads a cookie.
const HEADERS = {
  "Content-Type": "application/json",
  "Cache-Control": "no-store",
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, MCP-Protocol-Version",
};

export const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: HEADERS });
export const preflight = () => new Response(null, { status: 204, headers: HEADERS });

/** Runs an OAuth endpoint and turns a refusal into the error body the standard asks for. */
export async function respond(run: () => Promise<Response> | Response): Promise<Response> {
  try {
    return await run();
  } catch (e) {
    if (e instanceof OAuthRefused) return json({ error: e.code, error_description: e.message }, e.status);
    console.error(e);
    return json({ error: "server_error", error_description: "Something went wrong on the server. Try again." }, 500);
  }
}
