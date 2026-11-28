import { ArrowRight } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { currentUser } from "@/auth";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { app } from "@/config/app";
import { studentOverview } from "@/core/service";

export const metadata: Metadata = { title: `Course · ${app.displayName}` };

// One course, for the student: where they stand on each concept, and a way into any of them.
export default async function StudentCourse({ params }: PageProps<"/dashboard/[courseId]">) {
  const { courseId } = await params;
  const user = await currentUser();
  if (!user) redirect("/signin");
  const c = (await studentOverview("web", user.learner)).courses.find((x) => x.courseId === courseId);
  if (!c) notFound();
  return (
    <main className="mx-auto grid w-full max-w-3xl gap-6 px-4 py-8 sm:py-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <Link href="/dashboard" className="text-sm text-muted-foreground underline">Home</Link>
          <h1 className="mt-1 text-3xl font-bold tracking-tight">{c.title}</h1>
          <p className="mt-1 text-muted-foreground">
            {c.openToEveryone ? "Open demo course" : c.lecture} · {Math.round(c.mastery * 100)}% mastered
          </p>
        </div>
        <Button asChild size="lg" className="rounded-full px-6">
          <Link href={`/practice?course=${c.courseId}`}>
            {c.progress.exercisesDone ? "Continue" : "Start"} <ArrowRight />
          </Link>
        </Button>
      </div>

      {c.next && (
        <p className="rounded-3xl bg-secondary px-5 py-4 text-sm">
          Up next: <b>{c.next.title}</b>. <span className="text-muted-foreground">{c.next.why}</span>
        </p>
      )}

      <ul className="grid gap-2">
        {c.progress.concepts.map((k) => (
          <li key={k.conceptId} className="grid gap-3 rounded-3xl border bg-card p-4 sm:grid-cols-[1fr_auto] sm:items-center sm:p-5">
            <div className="grid gap-2">
              <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                <p className="font-semibold">{k.title}</p>
                <p className="text-sm text-muted-foreground tabular-nums">
                  {k.solved ? `${k.solved} solved · level ${k.level} of 3` : "Not started"}
                </p>
              </div>
              <Progress value={k.mastery * 100} className="h-2" />
              {k.misconceptions.map((m) => (
                <p key={m.code} className="text-sm text-muted-foreground">
                  <span className="text-mark">Slip seen:</span> {m.text}
                </p>
              ))}
              {k.fixedButCouldNotSayWhy > 0 && (
                <p className="text-sm text-muted-foreground">Fixed {k.fixedButCouldNotSayWhy} without a clear reason.</p>
              )}
            </div>
            <Button asChild variant="outline" size="sm" className="rounded-full justify-self-start">
              <Link href={`/practice?course=${c.courseId}&concept=${k.conceptId}`}>Practice this</Link>
            </Button>
          </li>
        ))}
      </ul>
    </main>
  );
}
