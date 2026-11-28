import type { Metadata } from "next";
import { app } from "@/config/app";

export const metadata: Metadata = { title: `Use in Claude · ${app.displayName}` };

export default function Connect() {
  const url = `${app.url}/mcp`;
  const steps = [
    <>In Claude, open <b>Settings</b>, then <b>Connectors</b>, then <b>Add custom connector</b>.</>,
    <>Paste this address and choose no sign-in: <code className="rounded-lg bg-secondary px-2 py-1 font-mono text-sm break-all">{url}</code></>,
    <>In a new chat, say: <i>Give me an exercise from my graph theory lecture.</i></>,
  ];
  return (
    <main className="mx-auto grid w-full max-w-2xl gap-6 px-4 py-10">
      <h1 className="text-3xl font-bold tracking-tight">Practise inside your assistant</h1>
      <p className="text-muted-foreground">
        {app.displayName} is an MCP server. Connect it once and the exercises open as an interactive panel in the chat you
        already use. No account: you are a random code.
      </p>
      <ol className="grid gap-3">
        {steps.map((step, i) => (
          <li key={i} className="flex gap-3 rounded-3xl border bg-card p-4">
            <span className="font-mono text-sm text-mark">{i + 1}</span>
            <span>{step}</span>
          </li>
        ))}
      </ol>
    </main>
  );
}
