import type { Metadata } from "next";
import Link from "next/link";
import { currentUser } from "@/auth";
import { CopyText } from "@/components/app/CopyText";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { app } from "@/config/app";
import { Stage, Title } from "@/components/app/motion";

export const metadata: Metadata = { title: `Use in your AI · ${app.displayName}` };

type Guide = { id: string; name: string; who: string; steps: React.ReactNode[]; note?: string };

export default async function Connect() {
  const user = await currentUser();
  const url = `${app.url}/mcp`;
  const address = (
    <span className="mt-2 flex flex-wrap items-center gap-2">
      <code className="rounded-lg bg-secondary px-2 py-1 font-mono text-sm break-all">{url}</code>
      <CopyText text={url} label="Copy address" />
    </span>
  );
  const guides: Guide[] = [
    {
      id: "claude", name: "Claude", who: "Works on every plan, including the free one. Add it on the web or desktop app; it then works on your phone too.",
      steps: [
        <>Open <b>Customize</b>, then <b>Connectors</b>, then <b>Add</b> and <b>Add custom connector</b>.</>,
        <>Give it a name and paste this address. For sign-in choose <b>No sign-in</b>. {address}</>,
        <>In a chat, switch it on in the <b>+</b> menu and ask for an exercise.</>,
      ],
    },
    {
      id: "chatgpt", name: "ChatGPT", who: "Needs a Business, Enterprise or Edu workspace, where an admin allows custom servers. On a personal plan, use the website instead.",
      steps: [
        <>Open <b>Plugins</b>, then <b>+</b> and <b>Add custom MCP server</b>.</>,
        <>Give it a name and paste this address. Choose no authentication, confirm, and <b>Create as a plugin</b>. {address}</>,
        <>In a chat, pick the plugin and ask for an exercise.</>,
      ],
    },
    {
      id: "gemini", name: "Gemini", who: "Gemini only takes custom servers in its developer mode for now, so this is for the curious. Otherwise use the website.",
      steps: [
        <>Open <b>Settings</b>, then <b>Gemini Apps Developer Mode</b>, then <b>Create new</b>.</>,
        <>Paste this address as the server address and connect. {address}</>,
        <>Ask for an exercise. If no panel opens, the assistant gives you a link that opens the exercise here.</>,
      ],
      note: "We haven't been able to confirm that Gemini shows the exercise panel.",
    },
    {
      id: "other", name: "Other", who: `${app.displayName} is a standard MCP server, so any assistant that takes a remote MCP server works: VS Code Copilot, Cursor, Goose, Le Chat and more.`,
      steps: [
        <>Find where your assistant adds a <b>remote MCP server</b> (often under connectors, plugins, tools or integrations).</>,
        <>Paste this address. It needs no sign-in. {address}</>,
        <>Ask for an exercise.</>,
      ],
    },
  ];
  const say = user ? `My ${app.displayName} code is ${user.learner}. Give me my next exercise.` : null;
  return (
    <Stage className="mx-auto grid w-full max-w-2xl gap-6 px-4 py-8 sm:py-10">
      <div>
        <Title text="Use it inside your AI" />
        <p className="mt-1 text-muted-foreground">
          Add {app.displayName} once and the exercises open as a panel in the chat you already use. Pick your assistant.
        </p>
      </div>

      <Tabs defaultValue="claude" className="gap-4">
        <TabsList className="h-auto flex-wrap rounded-full p-1">
          {guides.map((g) => (
            <TabsTrigger key={g.id} value={g.id} className="rounded-full px-4 py-1.5">{g.name}</TabsTrigger>
          ))}
        </TabsList>
        {guides.map((g) => (
          <TabsContent key={g.id} value={g.id} className="grid gap-3">
            <p className="text-sm text-muted-foreground">{g.who}</p>
            <ol className="grid gap-2">
              {g.steps.map((step, i) => (
                <li key={i} className="flex gap-3 rounded-3xl border bg-card p-4">
                  <span className="font-mono text-sm text-mark">{i + 1}</span>
                  <span className="min-w-0">{step}</span>
                </li>
              ))}
            </ol>
            {g.note && <p className="text-sm text-muted-foreground">{g.note}</p>}
          </TabsContent>
        ))}
      </Tabs>

      <section className="rounded-3xl border bg-card p-5">
        <h2 className="font-semibold">With your account, without a code</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Use this address instead and choose sign-in (OAuth) where the steps above say no sign-in. Your assistant opens {app.displayName} once, you
          sign in and press Allow, and from then on it knows it&rsquo;s you.
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <code className="rounded-lg bg-secondary px-2 py-1 font-mono text-sm break-all">{url}/account</code>
          <CopyText text={`${url}/account`} label="Copy address" />
        </div>
      </section>

      <section className="rounded-3xl border border-dashed p-5">
        {say ? (
          <>
            <h2 className="font-semibold">So it knows it&rsquo;s you</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Start your first chat with this line. After that your courses and progress are the same there and here. The code is yours; keep it to
              yourself.
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <code className="rounded-2xl bg-secondary px-3 py-2 font-mono text-sm break-all">{say}</code>
              <CopyText text={say} />
            </div>
          </>
        ) : (
          <>
            <h2 className="font-semibold">No account needed to try</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Without one you get the open demo course. <Link href="/signin" className="underline">Sign in</Link> to join your lecturer&rsquo;s course
              and keep your progress.
            </p>
          </>
        )}
      </section>
    </Stage>
  );
}
