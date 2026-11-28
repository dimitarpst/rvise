import { OAuthRefused, token, type TokenForm } from "@/core/oauth";
import { json, preflight, respond } from "../respond";

// Where an assistant's app swaps the code for a token, and later a refresh token for a new one.
export function POST(request: Request) {
  return respond(async () => {
    if (!(request.headers.get("content-type") ?? "").toLowerCase().startsWith("application/x-www-form-urlencoded")) {
      throw new OAuthRefused("invalid_request", "Send the request as a form (application/x-www-form-urlencoded).");
    }
    const form: TokenForm = Object.fromEntries(new URLSearchParams((await request.text()).slice(0, 20_000)));
    // A client with a secret may send it in the form or as HTTP Basic.
    const basic = /^Basic\s+(.+)$/i.exec(request.headers.get("authorization") ?? "")?.[1];
    if (basic) {
      const [id, ...rest] = Buffer.from(basic, "base64").toString("utf8").split(":");
      form.client_id ??= decodeURIComponent(id);
      form.client_secret ??= decodeURIComponent(rest.join(":"));
    }
    return json(token(form));
  });
}

export const OPTIONS = preflight;
