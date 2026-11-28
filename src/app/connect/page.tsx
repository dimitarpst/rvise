import type { Metadata } from "next";
import Link from "next/link";
import { currentUser } from "@/auth";
import { CopyText } from "@/components/app/CopyText";
import { app } from "@/config/app";

export const metadata: Metadata = { title: `Use in Claude · ${app.displayName}` };

export default async function Connect() {
  const user = await currentUser();
  const url = `${app.url}/mcp`;
  const say = user ? `My ${app.displayName} code is ${user.learner}. Give me my next exercise.` : "Give me an exercise from my graph theory lecture.";
  const steps = [
    <>In Claude, open <b>Settings</b>, then <b>Connectors</b>, then <b>Add custom connector</b>.</>,
    <>
      Paste this address and choose no sign-in: <code className="rounded-lg bg-secondary px-2 py-1 font-mono text-sm break-all">{url}</code>{" "}
      <CopyText text={url} />
    </>,
    <>
      In a new chat, say: <i>{say}</i> <CopyText text={say} />
    </>,
  ];
  return (
    <main className="mx-auto grid w-full max-w-2xl gap-6 px-4 py-10">
      <h1 className="text-3xl font-bold tracking-tight">Practise inside your assistant</h1>
      <p className="text-muted-foreground">
        {app.displayName} is an MCP server. Connect it once and the exercises open as an interactive panel in the chat you already use.
      </p>
      <ol className="grid gap-3">
        {steps.map((step, i) => (
          <li key={i} className="flex gap-3 rounded-3xl border bg-card p-4">
            <span className="font-mono text-sm text-mark">{i + 1}</span>
            <span>{step}</span>
          </li>
        ))}
      </ol>
      <p className="text-sm text-muted-foreground">
        {user ? (
          <>The code in step 3 is yours. It tells the assistant who you are, so your courses and your progress are the same there and here. Keep it to yourself.</>
        ) : (
          <>
            Without an account you practise the open demo course as an anonymous learner. <Link href="/signin" className="underline">Sign in</Link> to
            get your own code, join your lecturer&rsquo;s course, and keep your progress.
          </>
        )}{" "}
        To join a course from the chat, tell the assistant the six-character code from your lecturer.
      </p>
    </main>
  );
}
