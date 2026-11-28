import { createHash } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import { GET as wellKnown } from "@/app/.well-known/[...path]/route";
import { POST as account } from "@/app/mcp/account/route";
import { POST as open } from "@/app/mcp/route";
import { POST as register } from "@/app/oauth/register/route";
import { POST as tokenEndpoint } from "@/app/oauth/token/route";
import { guest } from "@/core/accounts";
import { resetDb } from "@/core/db";
import { allow, authorizeRequest, OAuthRefused, resources, SendBack } from "@/core/oauth";

process.env.DATABASE_FILE = ":memory:";
process.env.COACH = "off";

beforeEach(() => resetDb());

const REDIRECT = "https://claude.ai/api/mcp/auth_callback";
const VERIFIER = "v".repeat(50);
const CHALLENGE = createHash("sha256").update(VERIFIER).digest("base64url");

async function newClient(extra: object = {}) {
  const res = await register(new Request("http://localhost/oauth/register", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ client_name: "Claude", redirect_uris: [REDIRECT], token_endpoint_auth_method: "none", ...extra }),
  }));
  return { status: res.status, body: await res.json() as Record<string, string> };
}

const form = (fields: Record<string, string>) => tokenEndpoint(new Request("http://localhost/oauth/token", {
  method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(fields),
}));

const query = (clientId: string, extra: Record<string, string> = {}) => ({
  response_type: "code", client_id: clientId, redirect_uri: REDIRECT, code_challenge: CHALLENGE, code_challenge_method: "S256", state: "s1",
  resource: resources().account, ...extra,
});

/** Registers a client, has a student allow it and swaps the code: everything an assistant's app does. */
async function signedIn(resource = resources().account) {
  const user = await guest("web", "student");
  const client = (await newClient()).body;
  const code = await allow(user, authorizeRequest(query(client.client_id, { resource })));
  const res = await form({ grant_type: "authorization_code", code, code_verifier: VERIFIER, client_id: client.client_id, redirect_uri: REDIRECT, resource });
  return { user, client, code, status: res.status, tokens: await res.json() as Record<string, string> };
}

let id = 0;
async function rpc(endpoint: typeof open, path: string, method: string, params?: object, token?: string) {
  const res = await endpoint(new Request(`http://localhost${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify({ jsonrpc: "2.0", id: ++id, method, ...(params ? { params } : {}) }),
  }));
  const text = await res.text();
  const body = text.trimStart().startsWith("{") ? text : (text.split("\n").find((l) => l.startsWith("data:")) ?? "").slice(5);
  return { status: res.status, headers: res.headers, json: body ? JSON.parse(body) : null };
}

describe("sign-in for assistants", () => {
  it("tells an assistant where to sign in", async () => {
    const prm = await (await wellKnown(new Request("http://localhost/.well-known/oauth-protected-resource/mcp/account"))).json();
    expect(prm.resource).toBe(resources().account);
    expect(prm.authorization_servers).toHaveLength(1);
    const plain = await (await wellKnown(new Request("http://localhost/.well-known/oauth-protected-resource/mcp"))).json();
    expect(plain.resource).toBe(resources().open);
    const as = await (await wellKnown(new Request("http://localhost/.well-known/oauth-authorization-server"))).json();
    expect(as.code_challenge_methods_supported).toEqual(["S256"]);
    expect(as.registration_endpoint).toMatch(/\/oauth\/register$/);
  });

  it("refuses the account address without a token, and says where to get one", async () => {
    const res = await rpc(account, "/mcp/account", "tools/list");
    expect(res.status).toBe(401);
    expect(res.headers.get("www-authenticate")).toContain("/.well-known/oauth-protected-resource/mcp/account");
    expect((await rpc(account, "/mcp/account", "tools/list", undefined, "made-up")).status).toBe(401);
  });

  it("registers a client, and refuses return addresses that aren't safe", async () => {
    expect((await newClient()).status).toBe(201);
    expect((await newClient({ redirect_uris: ["http://evil.example/cb"] })).status).toBe(400);
    expect((await newClient({ redirect_uris: ["javascript:alert(1)"] })).status).toBe(400);
    expect((await newClient({ redirect_uris: [] })).status).toBe(400);
    const withSecret = await newClient({ token_endpoint_auth_method: "client_secret_post" });
    expect(withSecret.body.client_secret).toBeTruthy();
  });

  it("only sends a student back to an address the client registered, and insists on PKCE", async () => {
    const { client_id } = (await newClient()).body;
    expect(() => authorizeRequest(query("nobody"))).toThrow(OAuthRefused);
    expect(() => authorizeRequest(query(client_id, { redirect_uri: "https://evil.example/cb" }))).toThrow(OAuthRefused);
    expect(() => authorizeRequest({ ...query(client_id), code_challenge: undefined })).toThrow(SendBack);
    expect(() => authorizeRequest(query(client_id, { code_challenge_method: "plain" }))).toThrow(SendBack);
    expect(() => authorizeRequest(query(client_id, { resource: "https://elsewhere.example/mcp" }))).toThrow(SendBack);
    expect(authorizeRequest(query(client_id)).resource).toBe(resources().account);
  });

  it("knows the student from the token: no learner code in the tools, and their own progress", async () => {
    const { user, status, tokens } = await signedIn();
    expect(status).toBe(200);
    expect(tokens.token_type).toBe("Bearer");

    const list = await rpc(account, "/mcp/account", "tools/list", undefined, tokens.access_token);
    expect(list.status).toBe(200);
    const tools = list.json.result.tools as { name: string; inputSchema: { properties?: Record<string, unknown> } }[];
    expect(tools).toHaveLength(12);
    expect(tools.filter((t) => t.inputSchema.properties && "learnerCode" in t.inputSchema.properties)).toEqual([]);

    // Someone else's code in the call changes nothing: the exercise is the signed-in student's.
    const other = await guest("web", "student");
    const next = await rpc(account, "/mcp/account", "tools/call", { name: "next_exercise", arguments: { learnerCode: other.learner } }, tokens.access_token);
    expect(next.json.result.isError).toBeFalsy();
    expect(next.json.result.structuredContent.learnerCode).toBe(user.learner);
  });

  it("a code works once, needs its verifier, and belongs to one client", async () => {
    const first = await signedIn();
    const again = await form({ grant_type: "authorization_code", code: first.code, code_verifier: VERIFIER, client_id: first.client.client_id });
    expect(again.status).toBe(400);
    expect((await again.json()).error).toBe("invalid_grant");

    const user = await guest("web", "student");
    const a = (await newClient()).body;
    const b = (await newClient()).body;
    const wrongVerifier = await allow(user, authorizeRequest(query(a.client_id)));
    expect((await form({ grant_type: "authorization_code", code: wrongVerifier, code_verifier: "x".repeat(50), client_id: a.client_id })).status).toBe(400);
    const wrongClient = await allow(user, authorizeRequest(query(a.client_id)));
    expect((await form({ grant_type: "authorization_code", code: wrongClient, code_verifier: VERIFIER, client_id: b.client_id })).status).toBe(400);
  });

  it("gives a new access token for a refresh token", async () => {
    const { client, tokens } = await signedIn();
    const res = await form({ grant_type: "refresh_token", refresh_token: tokens.refresh_token, client_id: client.client_id });
    expect(res.status).toBe(200);
    const fresh = await res.json() as Record<string, string>;
    expect(fresh.access_token).not.toBe(tokens.access_token);
    expect((await rpc(account, "/mcp/account", "tools/list", undefined, fresh.access_token)).status).toBe(200);
    // A refresh token is not an access token.
    expect((await rpc(account, "/mcp/account", "tools/list", undefined, tokens.refresh_token)).status).toBe(401);
  });

  it("keeps the open address open, and a token is only good for the address it was made for", async () => {
    const anonymous = await rpc(open, "/mcp", "tools/list");
    expect(anonymous.status).toBe(200);
    const fields = (anonymous.json.result.tools as { name: string; inputSchema: { properties?: Record<string, unknown> } }[]).find((t) => t.name === "get_progress");
    expect(fields?.inputSchema.properties).toHaveProperty("learnerCode");

    const forAccount = await signedIn();
    expect((await rpc(open, "/mcp", "tools/list", undefined, forAccount.tokens.access_token)).status).toBe(401);
    const forOpen = await signedIn(resources().open);
    expect((await rpc(open, "/mcp", "tools/list", undefined, forOpen.tokens.access_token)).status).toBe(200);
    expect((await rpc(account, "/mcp/account", "tools/list", undefined, forOpen.tokens.access_token)).status).toBe(401);
  });
});
