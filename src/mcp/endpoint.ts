import {
  createMcpHandler, getOAuthProtectedResourceMetadataUrl, OAuthError, OAuthErrorCode, originValidationResponse, requireBearerAuth, type AuthInfo,
} from "@modelcontextprotocol/server";
import { app } from "@/config/app";
import { resources, SCOPE, tokenOwner } from "@/core/oauth";
import { server } from "./server";

// The MCP endpoint, at two addresses. Stateless: a fresh server per request, nothing kept in memory between calls.
//   /mcp           open. No sign-in: the demo course, or a learner code typed into the chat.
//   /mcp/account   sign-in required. The assistant is refused until the student has allowed it on the website,
//                  and from then on the token says who is calling.

// A signed-in call gets a server that already knows the learner.
const handler = createMcpHandler((ctx) => server(typeof ctx.authInfo?.extra?.learner === "string" ? ctx.authInfo.extra.learner : undefined));

// Requests from a browser carry an Origin; only these may call the endpoint. Assistants' own
// servers send none and pass.
const allowed = [
  new URL(app.url).hostname, "localhost", "127.0.0.1", "claude.ai", "claude.com", "chatgpt.com",
  ...(process.env.MCP_ALLOWED_ORIGINS?.split(",").map((s) => s.trim()).filter(Boolean) ?? []),
];

const verifier = {
  async verifyAccessToken(token: string): Promise<AuthInfo> {
    const owner = tokenOwner(token);
    if (!owner) throw new OAuthError(OAuthErrorCode.InvalidToken, "That token isn't valid any more.");
    return { token, clientId: owner.clientId, scopes: [SCOPE], expiresAt: owner.expiresAt, resource: new URL(owner.resource), extra: { learner: owner.user.learner } };
  },
};

export function endpoint(which: "open" | "account") {
  return async function POST(request: Request): Promise<Response> {
    const refused = originValidationResponse(request, allowed);
    if (refused) return refused;
    // The open address takes a token if one is sent, and works without.
    if (which === "open" && !request.headers.has("authorization")) return handler.fetch(request);
    const resource = new URL(resources()[which]);
    const auth = await requireBearerAuth({ verifier, expectedResource: resource, resourceMetadataUrl: getOAuthProtectedResourceMetadataUrl(resource) })(request);
    return auth instanceof Response ? auth : handler.fetch(request, { authInfo: auth });
  };
}

export const notAllowed = () => new Response(null, { status: 405, headers: { Allow: "POST" } });
