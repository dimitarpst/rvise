import { ArrowRight, ChevronRight } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { cache, Suspense } from "react";
import { currentUser } from "@/auth";
import { JoinCourse } from "@/components/app/JoinCourse";
import { HeroSkeleton, RowsSkeleton } from "@/components/app/skeletons";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { app } from "@/config/app";
import { JOIN_CODE_LENGTH } from "@/core/accounts";
import { studentOverview } from "@/core/service";
import { Count, Reveal, Stage, Title } from "@/components/app/motion";

export const metadata: Metadata = { title: `Home · ${app.displayName}` };

// Both sections read the same overview; it is worked out once per request.
const overview = cache((learner: string) => studentOverview("web", learner));

// The student's home. One question: what do I do next? The frame shows at once; each section fills in on its own.
export default async function Dashboard() {
  const user = await currentUser();
  if (!user) redirect("/signin");
  if (user.role !== "student") redirect("/home");
  return (
    <Stage className="mx-auto grid w-full max-w-3xl gap-8 px-4 py-8 sm:py-10">
      <Suspense fallback={<HeroSkeleton />}>
        <UpNext learner={user.learner} name={user.name} />
      </Suspense>

      <section className="grid gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-xl font-semibold">Your courses</h2>
          <JoinCourse length={JOIN_CODE_LENGTH} />
        </div>
        <Suspense fallback={<RowsSkeleton rows={2} />}>
          <Courses learner={user.learner} />
        </Suspense>
      </section>

      <Link href="/connect" className="flex items-center justify-between gap-4 rounded-3xl border border-dashed p-5 transition-colors hover:border-foreground">
        <div>
          <p className="font-semibold">Use it inside your AI</p>
          <p className="text-sm text-muted-foreground">The same exercises, in the chat you already use: Claude, ChatGPT and others.</p>
        </div>
        <ChevronRight className="size-5 shrink-0 text-muted-foreground" />
      </Link>
    </Stage>
  );
}

/** The next exercise, and a line on how it has gone so far. */
async function UpNext({ learner, name }: { learner: string; name: string }) {
  const view = await overview(learner);
  const { solved, firstTry, fixedButCouldNotSayWhy, open } = view.totals;
  const current = view.courses.find((c) => c.courseId === view.current) ?? view.courses[0];
  const started = solved + open > 0;
  // Nothing joined and nothing tried yet: say so, and offer the two ways in.
  if (!current) {
    return (
      <Reveal>
        <section className="grid gap-4 rounded-3xl bg-primary p-6 text-primary-foreground sm:p-8">
          <div>
            <p className="text-sm font-medium opacity-70">Welcome, {name}</p>
            <Title text="No course yet" className="mt-1 text-3xl font-bold tracking-tight sm:text-4xl" />
            <p className="mt-2 opacity-80">Join your lecturer&rsquo;s course with its code, or pick a topic and try a short lesson first.</p>
          </div>
          <div>
            <Button asChild size="lg" variant="secondary" className="rounded-full px-6">
              <Link href="/practice">
                Pick a topic <ArrowRight />
              </Link>
            </Button>
          </div>
        </section>
      </Reveal>
    );
  }
  return (
    <Reveal className="grid gap-5">
      <section className="grid gap-4 rounded-3xl bg-primary p-6 text-primary-foreground sm:p-8">
        <div>
          <p className="text-sm font-medium opacity-70">{started ? "Up next" : `Welcome, ${name}`}</p>
          <Title text={current.next?.title ?? current.title} className="mt-1 text-3xl font-bold tracking-tight sm:text-4xl" />
          <p className="mt-2 opacity-80">
            {current.title}. {started ? current.next?.why : "Each exercise has exactly one planted mistake. Find it and fix it."}
          </p>
        </div>
        <div>
          <Button asChild size="lg" variant="secondary" className="rounded-full px-6">
            <Link href={`/practice?course=${current.courseId}`}>
              {open ? "Continue" : started ? "Next exercise" : "Start your first exercise"} <ArrowRight />
            </Link>
          </Button>
        </div>
      </section>
      {solved > 0 && (
        <p className="px-1 text-sm text-muted-foreground">
          <b className="text-foreground"><Count to={solved} /></b> solved, <b className="text-foreground"><Count to={Math.round((firstTry / solved) * 100)} suffix="%" /></b> on the first try
          {fixedButCouldNotSayWhy > 0 && (
            <>
              . <b className="text-foreground">{fixedButCouldNotSayWhy}</b> you fixed without a clear reason; those ideas come back once more
            </>
          )}
          .
        </p>
      )}
    </Reveal>
  );
}

async function Courses({ learner }: { learner: string }) {
  const view = await overview(learner);
  if (!view.courses.length) {
    return <p className="rounded-3xl border border-dashed p-5 text-sm text-muted-foreground">Nothing here yet. Join with the code your lecturer showed and the course appears here.</p>;
  }
  return (
    <>
      <Reveal role="list" stagger={0.07} className="grid gap-2">
        {view.courses.map((c) => (
          <div role="listitem" key={c.courseId}>
            <Link href={`/dashboard/${c.courseId}`} className="flex items-center gap-4 rounded-3xl border bg-card p-4 transition-colors hover:border-foreground sm:p-5">
              <div className="grid min-w-0 flex-1 gap-2">
                <div className="flex items-baseline justify-between gap-x-3">
                  <p className="truncate font-semibold">{c.title}</p>
                  <p className="shrink-0 text-sm text-muted-foreground tabular-nums"><Count to={Math.round(c.mastery * 100)} suffix="%" /></p>
                </div>
                <Progress value={c.mastery * 100} className="h-2" />
                <p className="truncate text-sm text-muted-foreground">
                  {c.openToEveryone ? "Open demo course" : c.lecture} · {c.concepts.length} concepts
                </p>
              </div>
              <ChevronRight className="size-5 shrink-0 text-muted-foreground" />
            </Link>
          </div>
        ))}
      </Reveal>
      {view.courses.every((c) => c.openToEveryone) && (
        <p className="px-1 text-sm text-muted-foreground">
          This is the open demo course. When your lecturer shows a course code, join with it and it appears here.
        </p>
      )}
    </>
  );
}
