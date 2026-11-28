"use server";

import { redirect } from "next/navigation";
import { currentUser } from "@/auth";
import { allow, authorizeRequest, OAuthRefused, returnAddress, SendBack, type AuthorizeQuery } from "@/core/oauth";

/**
 * The student pressed Allow or Cancel. What the app asked for is checked again here, from the same query
 * the page was opened with: nothing the page showed is trusted.
 */
export async function decide(form: FormData) {
  const query = String(form.get("query") ?? "");
  const user = await currentUser();
  if (!user) redirect(`/oauth/authorize?${query}`);
  let to: string;
  try {
    const request = authorizeRequest(Object.fromEntries(new URLSearchParams(query)) as AuthorizeQuery);
    to = form.get("decision") === "allow"
      ? returnAddress(request.redirectUri, { code: await allow(user, request), state: request.state })
      : returnAddress(request.redirectUri, { error: "access_denied", error_description: "The student didn't allow it.", state: request.state });
  } catch (e) {
    if (e instanceof SendBack) to = returnAddress(e.redirectUri, { error: e.code, error_description: e.message, state: e.state });
    else if (e instanceof OAuthRefused) redirect(`/oauth/authorize?${query}`);
    else throw e;
  }
  redirect(to);
}
