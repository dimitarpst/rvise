import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { currentUser, googleEnabled } from "@/auth";
import { app } from "@/config/app";
import { SignIn } from "./SignIn";

export const metadata: Metadata = { title: `Sign in · ${app.displayName}` };

export default async function SignInPage() {
  if (await currentUser()) redirect("/home");
  return (
    <main className="mx-auto grid w-full max-w-md gap-6 px-4 py-14">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Sign in</h1>
        <p className="mt-1 text-muted-foreground">
          Your progress is kept under your account. Your lecturer only ever sees class totals, never your name.
        </p>
      </div>
      <SignIn google={googleEnabled} storageKey={`${app.name}.learner`} />
    </main>
  );
}
