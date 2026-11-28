import Link from "next/link";
import { Button } from "@/components/ui/button";
import { app } from "@/config/app";

const ROUND = [
  ["Challenge", "A diagram from your lecture, with exactly one planted mistake."],
  ["Action", "You repair it by hand: drag, connect, correct."],
  ["Feedback", "You hear which step of the reasoning broke, and get a hint. Not the answer."],
  ["Reflection", "One sentence from you on why it was wrong."],
  ["Progress", "The next diagram is harder, and built around what you just missed."],
] as const;

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-10 px-4 py-10">
      <section className="grid gap-5">
        <h1 className="max-w-3xl text-4xl font-bold tracking-tight sm:text-6xl">{app.tagline}</h1>
        <p className="max-w-2xl text-lg text-muted-foreground">
          AI explains everything on request, so it feels like you understand. Here it hands you a broken diagram instead,
          and you do the thinking.
        </p>
        <div className="flex flex-wrap gap-3">
          <Button asChild size="lg" className="rounded-full px-6">
            <Link href="/practice">Fix your first diagram</Link>
          </Button>
          <Button asChild size="lg" variant="outline" className="rounded-full px-6">
            <Link href="/join">I have a course code</Link>
          </Button>
          <Button asChild size="lg" variant="ghost" className="rounded-full px-6">
            <Link href="/signin?as=lecturer">I teach a course</Link>
          </Button>
        </div>
      </section>
      <ol className="grid gap-3 sm:grid-cols-5">
        {ROUND.map(([title, text], i) => (
          <li key={title} className="rounded-3xl border bg-card p-4">
            <p className="font-mono text-sm text-mark">{i + 1}</p>
            <p className="mt-1 font-semibold">{title}</p>
            <p className="mt-1 text-sm text-muted-foreground">{text}</p>
          </li>
        ))}
      </ol>
    </main>
  );
}
