import { oauthMetadataResponse } from "@modelcontextprotocol/server";
import { app } from "@/config/app";
import { resources, SCOPE, serverMetadata } from "@/core/oauth";

// The two documents an assistant reads to find out how to sign in:
//   /.well-known/oauth-protected-resource/mcp[/account]   which sign-in server an MCP address uses
//   /.well-known/oauth-authorization-server               where that server's endpoints are

function answer(request: Request) {
  const local = /^http:\/\/(localhost|127\.0\.0\.1|\[::1\])(:|\/|$)/.test(app.url);
  const path = new URL(request.url).pathname;
  const { open, account } = resources();
  // The longer address first, so /mcp/account doesn't get /mcp's document.
  const resource = path.endsWith("/mcp/account") ? account : open;
  return (
    oauthMetadataResponse(request, {
      oauthMetadata: serverMetadata(),
      resourceServerUrl: new URL(resource),
      scopesSupported: [SCOPE],
      resourceName: app.displayName,
      serviceDocumentationUrl: new URL(`${app.url}/connect`),
      dangerouslyAllowInsecureIssuerUrl: local,
    }) ?? new Response(null, { status: 404 })
  );
}

export const GET = answer;
export const OPTIONS = answer;
