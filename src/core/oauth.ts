import { createHash, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { app } from "@/config/app";
import { userById, type User } from "./accounts";
import { step } from "./base";
import { db } from "./db";

// Sign-in for assistants. The website is its own OAuth authorization server: an assistant's app registers
// itself, sends the student to /oauth/authorize, where they sign in the usual way and press Allow, and
// swaps the code it gets back for a token. The token says which user is calling, so no learner code is typed.
//
// What is supported, and nothing more: the authorization code grant with PKCE (S256), refresh tokens,
// and clients that register themselves (RFC 7591).

const CODE_TTL = 5 * 60_000;
const ACCESS_TTL = 60 * 60_000;
const REFRESH_TTL = 30 * 24 * 60 * 60_000;

/** An error the OAuth endpoints answer with, as `{ error, error_description }`. */
export class OAuthRefused extends Error {
  constructor(public code: string, message: string, public status = 400) {
    super(message);
  }
}

export const issuer = () => app.url.replace(/\/+$/, "");

/**
 * The two MCP addresses. "open" works without sign-in (the demo course, or a typed learner code) and takes a
 * token if one is sent; "account" always asks for sign-in. A token is only good for the address it was issued for.
 */
export const resources = () => ({ open: `${issuer()}/mcp`, account: `${issuer()}/mcp/account` });

export const SCOPE = "practice";

export function serverMetadata() {
  const base = issuer();
  return {
    issuer: base,
    authorization_endpoint: `${base}/oauth/authorize`,
    token_endpoint: `${base}/oauth/token`,
    registration_endpoint: `${base}/oauth/register`,
    response_types_supported: ["code"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    code_challenge_methods_supported: ["S256"],
    token_endpoint_auth_methods_supported: ["none", "client_secret_post", "client_secret_basic"],
    scopes_supported: [SCOPE],
    service_documentation: `${base}/connect`,
  };
}

const sha = (value: string) => createHash("sha256").update(value).digest("base64url");
const secret = () => randomBytes(32).toString("base64url");
const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

/** Old codes and tokens are thrown away whenever a new one is made. */
function sweep() {
  const now = Date.now();
  db().prepare("DELETE FROM oauth_codes WHERE expires_at < ?").run(now);
  db().prepare("DELETE FROM oauth_tokens WHERE expires_at < ?").run(now);
}

// ───────────────────────── clients ─────────────────────────

type ClientRow = { id: string; name: string; redirect_uris: string; secret_hash: string | null; created_at: number };
export type Client = { id: string; name: string; redirectUris: string[]; hasSecret: boolean };

const LOOPBACK = new Set(["localhost", "127.0.0.1", "[::1]"]);
const NEVER = new Set(["javascript:", "data:", "vbscript:", "file:", "blob:", "about:"]);

/** Where a code may be sent: an https page, this computer, or an app's own scheme. */
function redirectAllowed(uri: string): boolean {
  let url: URL;
  try {
    url = new URL(uri);
  } catch {
    return false;
  }
  if (url.hash || uri.length > 500) return false;
  if (url.protocol === "https:") return true;
  if (url.protocol === "http:") return LOOPBACK.has(url.hostname);
  return !NEVER.has(url.protocol);
}

/** An exact match, except that an app listening on this computer may use any port (RFC 8252). */
function redirectMatches(registered: string, given: string): boolean {
  if (registered === given) return true;
  try {
    const a = new URL(registered);
    const b = new URL(given);
    return a.protocol === "http:" && b.protocol === "http:" && LOOPBACK.has(a.hostname) && a.hostname === b.hostname && a.pathname === b.pathname && a.search === b.search;
  } catch {
    return false;
  }
}

/** An assistant's app registers itself. Anyone may: a client can do nothing until a student allows it. */
export function registerClient(body: unknown) {
  const b = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
  const uris = b.redirect_uris;
  if (!Array.isArray(uris) || !uris.length || uris.length > 10 || !uris.every((u): u is string => typeof u === "string" && redirectAllowed(u))) {
    throw new OAuthRefused("invalid_redirect_uri", "redirect_uris must be 1 to 10 https addresses, addresses on this computer, or an app's own scheme.");
  }
  const method = b.token_endpoint_auth_method === undefined ? "none" : b.token_endpoint_auth_method;
  if (method !== "none" && method !== "client_secret_post" && method !== "client_secret_basic") {
    throw new OAuthRefused("invalid_client_metadata", "token_endpoint_auth_method must be none, client_secret_post or client_secret_basic.");
  }
  const name = (typeof b.client_name === "string" ? b.client_name : "").replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, 60) || "An assistant";
  const id = randomUUID();
  const clientSecret = method === "none" ? null : secret();
  const now = Date.now();
  sweep();
  db().prepare("INSERT INTO oauth_clients (id, name, redirect_uris, secret_hash, created_at) VALUES (?, ?, ?, ?, ?)")
    .run(id, name, JSON.stringify(uris), clientSecret ? sha(clientSecret) : null, now);
  return {
    client_id: id,
    ...(clientSecret ? { client_secret: clientSecret, client_secret_expires_at: 0 } : {}),
    client_id_issued_at: Math.floor(now / 1000),
    client_name: name,
    redirect_uris: uris,
    grant_types: ["authorization_code", "refresh_token"],
    response_types: ["code"],
    token_endpoint_auth_method: method,
    scope: SCOPE,
  };
}

function clientRow(id: string | undefined | null) {
  return id ? (db().prepare("SELECT * FROM oauth_clients WHERE id = ?").get(id) as ClientRow | undefined) : undefined;
}

/** The client behind a token request, with its secret checked if it has one. */
function knownClient(id: string | undefined | null, clientSecret: string | undefined | null): ClientRow {
  const row = clientRow(id);
  if (!row) throw new OAuthRefused("invalid_client", "This client isn't registered here.", 401);
  if (row.secret_hash && !(clientSecret && same(sha(clientSecret), row.secret_hash))) throw new OAuthRefused("invalid_client", "The client secret doesn't match.", 401);
  return row;
}

// ───────────────────────── asking the student ─────────────────────────

export type AuthorizeQuery = Record<string, string | undefined>;
export type AuthorizeRequest = { client: Client; redirectUri: string; challenge: string; resource: string; state?: string };

/** Thrown when the student has to be sent back to the assistant with an error, instead of shown one here. */
export class SendBack extends Error {
  constructor(public redirectUri: string, public code: string, message: string, public state?: string) {
    super(message);
  }
}

/**
 * Checks what an assistant's app asked for. A client or return address we don't know is refused on the page
 * (OAuthRefused): nothing is ever sent to an address that wasn't registered. Anything else wrong goes back to
 * the app (SendBack).
 */
export function authorizeRequest(q: AuthorizeQuery): AuthorizeRequest {
  const row = clientRow(q.client_id);
  if (!row) throw new OAuthRefused("invalid_client", "This app isn't registered here. Remove the connection in your assistant and add it again.");
  const registered = JSON.parse(row.redirect_uris) as string[];
  const redirectUri = q.redirect_uri ?? (registered.length === 1 ? registered[0] : undefined);
  if (!redirectUri || !registered.some((r) => redirectMatches(r, redirectUri))) {
    throw new OAuthRefused("invalid_request", "This app asked to be sent somewhere it didn't register. Remove the connection in your assistant and add it again.");
  }
  const back = (code: string, message: string) => new SendBack(redirectUri, code, message, q.state);
  if (q.response_type !== "code") throw back("unsupported_response_type", "Only response_type=code is supported.");
  if (!q.code_challenge || !/^[A-Za-z0-9_-]{43,128}$/.test(q.code_challenge)) throw back("invalid_request", "A PKCE code_challenge is required.");
  if ((q.code_challenge_method ?? "plain") !== "S256") throw back("invalid_request", "code_challenge_method must be S256.");
  if (q.state && q.state.length > 2000) throw back("invalid_request", "state is too long.");
  const known = Object.values(resources());
  const resource = q.resource ? q.resource.replace(/\/+$/, "") : resources().account;
  if (!known.includes(resource)) throw back("invalid_target", "That isn't an address of this server.");
  return {
    client: { id: row.id, name: row.name, redirectUris: registered, hasSecret: !!row.secret_hash },
    redirectUri, challenge: q.code_challenge, resource, state: q.state,
  };
}

/** The address the student is sent back to, with the code or the error on it. */
export function returnAddress(redirectUri: string, answer: Record<string, string | undefined>): string {
  const url = new URL(redirectUri);
  for (const [k, v] of Object.entries(answer)) if (v !== undefined) url.searchParams.set(k, v);
  url.searchParams.set("iss", issuer());
  return url.toString();
}

/** The student pressed Allow. Returns the one-time code the app swaps for a token. */
export function allow(user: User, request: AuthorizeRequest) {
  return step("web", "assistant_allowed", { learner: user.learner, input: { client: request.client.name, resource: request.resource } }, () => {
    sweep();
    const code = secret();
    db().prepare("INSERT INTO oauth_codes (hash, client_id, user_id, redirect_uri, challenge, resource, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
      .run(sha(code), request.client.id, user.id, request.redirectUri, request.challenge, request.resource, Date.now() + CODE_TTL);
    return { code };
  }).then((r) => r.code);
}

// ───────────────────────── tokens ─────────────────────────

type TokenRow = { hash: string; kind: "access" | "refresh"; client_id: string; user_id: string; resource: string; expires_at: number };

function issue(clientId: string, userId: string, resource: string, refreshToken?: string) {
  const d = db();
  const access = secret();
  const now = Date.now();
  const put = d.prepare("INSERT INTO oauth_tokens (hash, kind, client_id, user_id, resource, expires_at) VALUES (?, ?, ?, ?, ?, ?)");
  put.run(sha(access), "access", clientId, userId, resource, now + ACCESS_TTL);
  const refresh = refreshToken ?? secret();
  if (!refreshToken) put.run(sha(refresh), "refresh", clientId, userId, resource, now + REFRESH_TTL);
  return { access_token: access, token_type: "Bearer", expires_in: ACCESS_TTL / 1000, refresh_token: refresh, scope: SCOPE };
}

export type TokenForm = Record<string, string | undefined>;

/** The token endpoint: a code for tokens, or a refresh token for a new access token. */
export function token(form: TokenForm) {
  const client = knownClient(form.client_id, form.client_secret);
  const d = db();
  if (form.grant_type === "authorization_code") {
    if (!form.code || !form.code_verifier) throw new OAuthRefused("invalid_request", "code and code_verifier are required.");
    const hash = sha(form.code);
    const row = d.prepare("SELECT * FROM oauth_codes WHERE hash = ?").get(hash) as
      | { client_id: string; user_id: string; redirect_uri: string; challenge: string; resource: string; expires_at: number }
      | undefined;
    // A code works once, whatever happens next.
    d.prepare("DELETE FROM oauth_codes WHERE hash = ?").run(hash);
    if (!row || row.expires_at < Date.now() || row.client_id !== client.id) throw new OAuthRefused("invalid_grant", "That code isn't valid any more. Start the sign-in again.");
    if (form.redirect_uri !== undefined && form.redirect_uri !== row.redirect_uri) throw new OAuthRefused("invalid_grant", "redirect_uri doesn't match the one the code was made for.");
    if (!same(sha(form.code_verifier), row.challenge)) throw new OAuthRefused("invalid_grant", "The code_verifier doesn't match.");
    if (form.resource !== undefined && form.resource.replace(/\/+$/, "") !== row.resource) throw new OAuthRefused("invalid_target", "resource doesn't match the one the code was made for.");
    if (!userById(row.user_id)) throw new OAuthRefused("invalid_grant", "That account doesn't exist any more.");
    sweep();
    return issue(client.id, row.user_id, row.resource);
  }
  if (form.grant_type === "refresh_token") {
    if (!form.refresh_token) throw new OAuthRefused("invalid_request", "refresh_token is required.");
    const row = d.prepare("SELECT * FROM oauth_tokens WHERE hash = ? AND kind = 'refresh'").get(sha(form.refresh_token)) as TokenRow | undefined;
    if (!row || row.expires_at < Date.now() || row.client_id !== client.id || !userById(row.user_id)) throw new OAuthRefused("invalid_grant", "That refresh token isn't valid any more. Sign in again.");
    // The refresh token is kept, not replaced: two refreshes at the same moment must not sign the student out.
    return issue(client.id, row.user_id, row.resource, form.refresh_token);
  }
  throw new OAuthRefused("unsupported_grant_type", "Only authorization_code and refresh_token are supported.");
}

/** Who a token belongs to, or undefined if it is unknown or has run out. */
export function tokenOwner(accessToken: string) {
  const row = db().prepare("SELECT * FROM oauth_tokens WHERE hash = ? AND kind = 'access'").get(sha(accessToken)) as TokenRow | undefined;
  if (!row || row.expires_at < Date.now()) return undefined;
  const user = userById(row.user_id);
  return user ? { user, clientId: row.client_id, resource: row.resource, expiresAt: Math.floor(row.expires_at / 1000) } : undefined;
}
