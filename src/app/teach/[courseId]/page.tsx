import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { currentUser } from "@/auth";
import { ClassReport } from "@/components/app/ClassReport";
import { CopyText } from "@/components/app/CopyText";
import { CourseControls } from "@/components/app/CourseControls";
import { LectureFiles } from "@/components/app/LectureFiles";
import { RemoveButton } from "@/components/app/RemoveButton";
import { Stat } from "@/components/app/Stat";
import { Badge } from "@/components/ui/badge";
import { app } from "@/config/app";
import { courseForOwner, owns } from "@/core/accounts";
import { lectureFiles } from "@/core/lecture";
import { classOverview } from "@/core/service";
import { MIN_STATEMENTS } from "@/core/statement";

export const metadata: Metadata = { title: `Course · ${app.displayName}` };

export default async function CoursePage({ params }: PageProps<"/teach/[courseId]">) {
  const { courseId } = await params;
  const user = await currentUser();
  if (!user) redirect("/signin");
  if (!owns(user.id, courseId)) notFound();
  const c = courseForOwner(user.id, courseId);
  const files = lectureFiles(courseId);
  const view = await classOverview("web", courseId, user.learner);
  const published = c.status === "published";
  const attempted = view.concepts.reduce((n, k) => n + k.attempted, 0);
  const unexplained = view.concepts.reduce((n, k) => n + k.fixedButCouldNotSayWhy.exercises, 0);
  return (
    <main className="mx-auto grid w-full max-w-5xl gap-6 px-4 py-10">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link href="/teach" className="text-sm text-muted-foreground underline">My courses</Link>
          <h1 className="mt-1 flex flex-wrap items-center gap-3 text-3xl font-bold tracking-tight">
            {c.title}
            <Badge variant={published ? "default" : "secondary"}>{published ? "Open to students" : "Draft"}</Badge>
          </h1>
        </div>
        <CourseControls courseId={courseId} published={published} ready={c.course.concepts.length > 0} />
      </div>

      <section className="grid gap-3 md:grid-cols-[1.4fr_1fr_1fr_1fr]">
        <div className="rounded-3xl border bg-card p-5">
          <p className="text-sm font-medium">Students join with this code</p>
          <p className="mt-1 font-mono text-4xl font-bold tracking-[0.25em]">{c.joinCode}</p>
          <div className="mt-2 flex items-center gap-2">
            <CopyText text={c.joinCode} label="Copy code" />
            {!published && <span className="text-sm text-muted-foreground">Works once the course is published.</span>}
          </div>
        </div>
        <Stat value={c.students} label={c.students === 1 ? "student joined" : "students joined"} />
        <Stat value={attempted} label={attempted === 1 ? "exercise tried" : "exercises tried"} />
        <Stat value={unexplained} label="fixed, but couldn&rsquo;t say why" />
      </section>

      <section className="grid gap-3">
        <div>
          <h2 className="text-xl font-semibold">1. The lecture</h2>
          <p className="text-sm text-muted-foreground">
            Upload the slides as PDF. The text of each slide is stored, the concepts are read from it, and answers to students quote the slide.
          </p>
        </div>
        <LectureFiles courseId={courseId} files={files} />
      </section>

      <section className="grid gap-3">
        <div>
          <h2 className="text-xl font-semibold">2. What students will practise</h2>
          <p className="text-sm text-muted-foreground">
            Read from your slides by a model, then checked by code against the slide text. Nothing reaches a student until you publish, so remove
            anything you don&rsquo;t agree with.
          </p>
        </div>
        {c.course.concepts.length === 0 && <p className="rounded-3xl border border-dashed p-5 text-muted-foreground">No concepts yet. Upload a lecture first.</p>}
        {c.course.concepts.map((k) => (
          <article key={k.id} className="rounded-3xl border bg-card p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h3 className="flex flex-wrap items-center gap-2 text-lg font-semibold">
                  {k.title}
                  <Badge variant="secondary">{k.template === "statement" ? "Find the false sentence" : "Repair the diagram"}</Badge>
                </h3>
                <p className="text-sm text-muted-foreground">{[k.file, k.source].filter(Boolean).join(", ")}</p>
              </div>
              <RemoveButton courseId={courseId} conceptId={k.id} label="Remove concept" />
            </div>
            <p className="mt-2 text-sm">{k.summary}</p>
            {k.template !== "statement" && (
              <p className="mt-2 text-sm text-muted-foreground">Diagrams for this concept are generated and checked by code. There is nothing to review.</p>
            )}
            {k.statements && (
              <ul className="mt-3 grid gap-2">
                {k.statements.map((s) => (
                  <li key={s.id} className="grid gap-1 rounded-2xl bg-secondary p-3 text-sm sm:grid-cols-[auto_1fr_auto] sm:gap-3">
                    <span className="font-mono text-xs text-muted-foreground">slide {s.slide}</span>
                    <div className="grid gap-1">
                      <p>{s.right}</p>
                      <p className="text-mark">Changed to: {s.wrong}</p>
                      <p className="text-muted-foreground">{s.why}</p>
                    </div>
                    {k.statements!.length > MIN_STATEMENTS && <RemoveButton courseId={courseId} conceptId={k.id} statementId={s.id} label="Remove" />}
                  </li>
                ))}
              </ul>
            )}
          </article>
        ))}
      </section>

      <section className="grid gap-3">
        <div>
          <h2 className="text-xl font-semibold">3. Where the class goes wrong</h2>
          <p className="text-sm text-muted-foreground">Totals only. You never see which student did what.</p>
        </div>
        {attempted ? <ClassReport view={view} /> : <p className="rounded-3xl border border-dashed p-5 text-muted-foreground">Nobody has practised yet.</p>}
      </section>
    </main>
  );
}
