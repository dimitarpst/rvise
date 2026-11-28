import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { currentUser } from "@/auth";
import { CopyText } from "@/components/app/CopyText";
import { DaysChart } from "@/components/app/DaysChart";
import { JoinCourse } from "@/components/app/JoinCourse";
import { Stat } from "@/components/app/Stat";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { app } from "@/config/app";
import { JOIN_CODE_LENGTH } from "@/core/accounts";
import { studentOverview } from "@/core/service";

export const metadata: Metadata = { title: `Dashboard · ${app.displayName}` };

export default async function Dashboard() {
  const user = await currentUser();
  if (!user) redirect("/signin");
  if (user.role !== "student") redirect("/home");
  const view = await studentOverview("web", user.learner);
  const { solved, firstTry, fixedButCouldNotSayWhy } = view.totals;
  const say = `My ${app.displayName} code is ${user.learner}. Give me my next exercise.`;
  return (
    <main className="mx-auto grid w-full max-w-5xl gap-6 px-4 py-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm font-semibold tracking-wide text-muted-foreground uppercase">Your dashboard</p>
          <h1 className="text-3xl font-bold tracking-tight">{user.name}</h1>
        </div>
        <div className="grid gap-1">
          <p className="text-sm font-medium">Join a course with your lecturer&rsquo;s code</p>
          <JoinCourse length={JOIN_CODE_LENGTH} />
        </div>
      </div>

      <section className="grid gap-3 sm:grid-cols-3">
        <Stat value={solved} label={solved === 1 ? "diagram repaired" : "diagrams repaired"} />
        <Stat value={solved ? `${Math.round((firstTry / solved) * 100)}%` : "–"} label="right on the first try" />
        <Stat
          value={fixedButCouldNotSayWhy}
          label="fixed, but the reason wasn&rsquo;t clear"
          note={fixedButCouldNotSayWhy ? "Those ideas come back once more." : undefined}
        />
      </section>

      <section className="rounded-3xl border bg-card p-5">
        <h2 className="font-semibold">The last two weeks</h2>
        <DaysChart days={view.days} />
      </section>

      <section className="grid gap-3">
        <h2 className="text-xl font-semibold">Your courses</h2>
        {view.courses.map((c) => (
          <article key={c.courseId} className="rounded-3xl border bg-card p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h3 className="text-lg font-semibold">{c.title}</h3>
                <p className="text-sm text-muted-foreground">
                  {[c.lecture, c.openToEveryone ? "open demo course" : null, `${Math.round(c.mastery * 100)}% mastered`].filter(Boolean).join(" · ")}
                </p>
              </div>
              <Button asChild className="rounded-full px-5">
                <Link href={`/practice?course=${c.courseId}`}>{c.progress.exercisesDone ? "Continue" : "Start"}</Link>
              </Button>
            </div>
            {c.next && (
              <p className="mt-2 text-sm">
                Next: <b>{c.next.title}</b>. <span className="text-muted-foreground">{c.next.why}</span>
              </p>
            )}
            <ul className="mt-4 grid gap-3 md:grid-cols-2">
              {c.progress.concepts.map((k) => (
                <li key={k.conceptId} className="grid gap-1.5 text-sm">
                  <div className="flex justify-between gap-3">
                    <span className="font-medium">{k.title}</span>
                    <span className="shrink-0 text-muted-foreground tabular-nums">
                      level {k.level} · {k.solved} solved
                    </span>
                  </div>
                  <Progress value={k.mastery * 100} className="h-2" />
                  {k.misconceptions.map((m) => (
                    <p key={m.code} className="text-muted-foreground">
                      <span className="text-mark">Slip seen:</span> {m.text}
                    </p>
                  ))}
                </li>
              ))}
            </ul>
          </article>
        ))}
      </section>

      <section className="rounded-3xl border bg-card p-5">
        <h2 className="font-semibold">Practise inside Claude</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Connect {app.displayName} once (<Link href="/connect" className="underline">how</Link>), then start a chat with this sentence. It tells the
          assistant who you are, so your progress and your courses are the same there and here.
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <code className="rounded-2xl bg-secondary px-3 py-2 font-mono text-sm">{say}</code>
          <CopyText text={say} />
        </div>
      </section>
    </main>
  );
}
