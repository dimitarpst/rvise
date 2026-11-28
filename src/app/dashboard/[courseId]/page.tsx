import { ArrowRight } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { cache, Suspense } from "react";
import { currentUser } from "@/auth";
import { LineSkeleton, RowsSkeleton, TitleSkeleton } from "@/components/app/skeletons";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { app } from "@/config/app";
import { studentOverview } from "@/core/service";
import { Reveal, Stage, Title } from "@/components/app/motion";

export const metadata: Metadata = { title: `Course · ${app.displayName}` };

const courseOf = cache(async (learner: string, courseId: string) => (await studentOverview("web", learner)).courses.find((x) => x.courseId === courseId));

// One course, for the student: where they stand on each concept, and a way into any of them.
export default async function StudentCourse({ params }: PageProps<"/dashboard/[courseId]">) {
  const { courseId } = await params;
  const user = await currentUser();
  if (!user) redirect("/signin");
  return (
    <Stage className="mx-auto grid w-full max-w-3xl gap-6 px-4 py-8 sm:py-10">
      <div className="grid gap-1">
        <Link href="/dashboard" className="justify-self-start text-sm text-muted-foreground underline">Home</Link>
        <Suspense fallback={<div className="grid gap-2 pt-1"><TitleSkeleton /><LineSkeleton /></div>}>
          <Heading learner={user.learner} courseId={courseId} />
        </Suspense>
      </div>
      <Suspense fallback={<RowsSkeleton rows={4} />}>
        <Concepts learner={user.learner} courseId={courseId} />
      </Suspense>
    </Stage>
  );
}

async function Heading({ learner, courseId }: { learner: string; courseId: string }) {
  const c = await courseOf(learner, courseId);
  if (!c) notFound();
  return (
    <Reveal className="flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        <Title text={c.title} />
        <p className="mt-1 text-muted-foreground">
          {c.openToEveryone ? "Open demo course" : c.lecture} · {Math.round(c.mastery * 100)}% mastered
        </p>
      </div>
      <Button asChild size="lg" className="rounded-full px-6">
        <Link href={`/practice?course=${c.courseId}`}>
          {c.progress.exercisesDone ? "Continue" : "Start"} <ArrowRight />
        </Link>
      </Button>
    </Reveal>
  );
}

async function Concepts({ learner, courseId }: { learner: string; courseId: string }) {
  const c = await courseOf(learner, courseId);
  if (!c) return null;
  return (
    <div className="grid gap-4">
      {c.next && (
        <p className="rounded-3xl bg-secondary px-5 py-4 text-sm">
          Up next: <b>{c.next.title}</b>. <span className="text-muted-foreground">{c.next.why}</span>
        </p>
      )}
      <Reveal role="list" stagger={0.06} className="grid gap-2">
        {c.progress.concepts.map((k) => (
          <div role="listitem" key={k.conceptId} className="grid gap-3 rounded-3xl border bg-card p-4 sm:grid-cols-[1fr_auto] sm:items-center sm:p-5">
            <div className="grid gap-2">
              <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                <p className="font-semibold">{k.title}</p>
                <p className="text-sm text-muted-foreground tabular-nums">{k.solved ? `${k.solved} solved · level ${k.level} of 3` : "Not started"}</p>
              </div>
              <Progress value={k.mastery * 100} className="h-2" />
              {k.misconceptions.map((m) => (
                <p key={m.code} className="text-sm text-muted-foreground">
                  <span className="text-mark">Slip seen:</span> {m.text}
                </p>
              ))}
              {k.fixedButCouldNotSayWhy > 0 && <p className="text-sm text-muted-foreground">Fixed {k.fixedButCouldNotSayWhy} without a clear reason.</p>}
            </div>
            <Button asChild variant="outline" size="sm" className="justify-self-start rounded-full">
              <Link href={`/practice?course=${c.courseId}&concept=${k.conceptId}`}>Practice this</Link>
            </Button>
          </div>
        ))}
      </Reveal>
    </div>
  );
}
