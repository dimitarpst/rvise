import { OAuthRefused, registerClient } from "@/core/oauth";
import { json, preflight, respond } from "../respond";

// Where an assistant's app registers itself before it sends a student to sign in (RFC 7591).
export function POST(request: Request) {
  return respond(async () => {
    const text = await request.text();
    if (text.length > 20_000) throw new OAuthRefused("invalid_client_metadata", "That registration is too large.");
    let body: unknown;
    try {
      body = JSON.parse(text);
    } catch {
      throw new OAuthRefused("invalid_client_metadata", "The registration must be JSON.");
    }
    return json(registerClient(body), 201);
  });
}

export const OPTIONS = preflight;
