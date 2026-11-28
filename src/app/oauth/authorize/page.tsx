import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { SignIn } from "@/app/signin/SignIn";
import { currentUser, googleEnabled } from "@/auth";
import { Button } from "@/components/ui/button";
import { app } from "@/config/app";
import { authorizeRequest, OAuthRefused, returnAddress, SendBack, type AuthorizeQuery, type AuthorizeRequest } from "@/core/oauth";
import { Stage, Title } from "@/components/app/motion";
import { decide } from "./actions";

export const metadata: Metadata = { title: `Connect your assistant · ${app.displayName}`, robots: { index: false } };

/** Where the student ends up afterwards, shown so they can see who is asking. */
function destination(uri: string) {
  const url = new URL(uri);
  return url.protocol === "https:" || url.protocol === "http:" ? url.host : `${url.protocol}//`;
}

// Where an assistant's app sends a student to sign in. Signed out, they sign in right here and come back
// to the question: may this assistant practice as you?
export default async function Authorize({ searchParams }: PageProps<"/oauth/authorize">) {
  const params = await searchParams;
  const query: AuthorizeQuery = {};
  for (const [k, v] of Object.entries(params)) query[k] = Array.isArray(v) ? v[0] : v;
  const queryString = new URLSearchParams(Object.entries(query).filter((e): e is [string, string] => typeof e[1] === "string")).toString();

  let request: AuthorizeRequest;
  try {
    request = authorizeRequest(query);
  } catch (e) {
    if (e instanceof SendBack) redirect(returnAddress(e.redirectUri, { error: e.code, error_description: e.message, state: e.state }));
    if (!(e instanceof OAuthRefused)) throw e;
    return (
      <Stage className="mx-auto grid w-full max-w-md gap-6 px-4 py-14">
        <div>
          <Title text="This link can't be used" />
          <p className="mt-1 text-muted-foreground">{e.message}</p>
        </div>
      </Stage>
    );
  }

  const user = await currentUser();
  const who = request.client.name;
  return (
    <Stage className="mx-auto grid w-full max-w-md gap-6 px-4 py-14">
      <div>
        <p className="text-sm font-semibold tracking-wide text-muted-foreground uppercase">Connect your assistant</p>
        <Title text={user ? `Let ${who} practice as you?` : `Sign in to connect ${who}`} className="mt-1 text-3xl font-bold tracking-tight" />
        <p className="mt-1 text-muted-foreground">
          {user
            ? `You are signed in as ${user.email ?? user.name}.`
            : `Sign in, and your courses and progress are the same in ${who} as they are here. No code to type.`}
        </p>
      </div>
      {!user ? (
        <SignIn google={googleEnabled} storageKey={`${app.name}.learner`} lead="student" next={`/oauth/authorize?${queryString}`} />
      ) : (
        <>
          <ul className="grid gap-2 rounded-3xl border bg-card p-5 text-sm">
            <li>It can open your exercises, see your courses and progress, and join a course for you.</li>
            <li>It can&rsquo;t see where the mistake is, and it can&rsquo;t answer for you.</li>
            <li className="text-muted-foreground">
              Afterwards you go back to <span className="font-mono break-all">{destination(request.redirectUri)}</span>.
            </li>
          </ul>
          <form action={decide} className="grid gap-3 sm:grid-cols-2">
            <input type="hidden" name="query" value={queryString} />
            <Button type="submit" name="decision" value="deny" size="lg" variant="outline" className="rounded-full">
              Cancel
            </Button>
            <Button type="submit" name="decision" value="allow" size="lg" className="rounded-full">
              Allow
            </Button>
          </form>
        </>
      )}
    </Stage>
  );
}
