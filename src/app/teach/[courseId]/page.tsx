import { Check } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { cache, Suspense } from "react";
import { currentUser } from "@/auth";
import { ClassReport } from "@/components/app/ClassReport";
import { CopyText } from "@/components/app/CopyText";
import { CourseControls } from "@/components/app/CourseControls";
import { LectureFiles } from "@/components/app/LectureFiles";
import { RemoveButton } from "@/components/app/RemoveButton";
import { BannerSkeleton, ReportSkeleton, TabsSkeleton, TitleSkeleton } from "@/components/app/skeletons";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { app } from "@/config/app";
import { courseForOwner, owns } from "@/core/accounts";
import { lectureFiles } from "@/core/lecture";
import { classOverview } from "@/core/service";
import { isSpot } from "@/core/spot";
import { MIN_STATEMENTS } from "@/core/statement";
import { Reveal, Stage } from "@/components/app/motion";

export const metadata: Metadata = { title: `Course · ${app.displayName}` };

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;


type Who = { userId: string; learner: string; courseId: string };

// Every section of the page reads the same course; it is loaded once per request.
const load = cache(async (userId: string, learner: string, courseId: string) => {
  const c = courseForOwner(userId, courseId);
  const files = lectureFiles(courseId);
  const view = await classOverview("web", courseId, learner);
  const published = c.status === "published";
  const concepts = c.course.concepts;
  const attempted = view.concepts.reduce((n, k) => n + k.attempted, 0);
  return { c, files, view, published, concepts, attempted };
});

// A lecturer's course. The frame shows at once; the title, the code and the tabs each fill in on their own.
export default async function CoursePage({ params }: PageProps<"/teach/[courseId]">) {
  const { courseId } = await params;
  const user = await currentUser();
  if (!user) redirect("/signin");
  if (!owns(user.id, courseId)) notFound();
  const who: Who = { userId: user.id, learner: user.learner, courseId };
  return (
    <Stage className="mx-auto grid w-full max-w-5xl gap-6 px-4 py-8 sm:py-10">
      <Suspense fallback={<TitleSkeleton />}>
        <Heading {...who} />
      </Suspense>
      <Suspense fallback={<BannerSkeleton />}>
        <Status {...who} />
      </Suspense>
      <Suspense fallback={<TabsSkeleton />}>
        <Sections {...who} />
      </Suspense>
    </Stage>
  );
}

async function Heading({ userId, learner, courseId }: Who) {
  const { c, published, concepts } = await load(userId, learner, courseId);
  return (
    <Reveal className="flex flex-wrap items-start justify-between gap-4">
      <div className="min-w-0">
        <Link href="/teach" className="text-sm text-muted-foreground underline">Courses</Link>
        <h1 className="mt-1 flex flex-wrap items-center gap-3 text-3xl font-bold tracking-tight">
          {c.title}
          <Badge variant={published ? "default" : "secondary"}>{published ? "Open to students" : "Draft"}</Badge>
        </h1>
      </div>
      <CourseControls courseId={courseId} title={c.title} published={published} ready={concepts.length > 0} students={c.students} />
    </Reveal>
  );
}

/** The code students join with once the course is open; before that, the three steps to get there. */
async function Status({ userId, learner, courseId }: Who) {
  const { c, files, published, concepts, attempted } = await load(userId, learner, courseId);
  const steps = [
    ["Upload the lecture", files.length > 0],
    ["Check what was read", concepts.length > 0 && published],
    ["Publish and share the code", published],
  ] as const;
  const now = steps.findIndex(([, done]) => !done);
  return published ? (
      <section className="flex flex-wrap items-center justify-between gap-4 rounded-3xl bg-primary p-5 text-primary-foreground sm:p-6">
        <div>
          <p className="text-sm font-medium opacity-70">Students join with this code</p>
          <p className="mt-1 font-mono text-4xl font-bold tracking-[0.25em] sm:text-5xl">{c.joinCode}</p>
        </div>
        <div className="grid justify-items-start gap-2 sm:justify-items-end">
          <p className="text-sm opacity-80">
            {count(c.students, "student", "students")} joined · {count(attempted, "exercise", "exercises")} tried
          </p>
          <div className="flex flex-wrap gap-2 text-foreground">
          <CopyText text={c.joinCode} label="Copy code" />
          <CopyText text={`${app.url}/join/${c.joinCode}`} label="Copy join link" />
        </div>
        </div>
      </section>
    ) : (
      <ol className="grid gap-2 sm:grid-cols-3">
        {steps.map(([label, done], i) => (
          <li key={label} className={`flex items-center gap-3 rounded-3xl border p-4 ${i === now ? "border-foreground bg-card" : "text-muted-foreground"}`}>
            <span className={`grid size-7 shrink-0 place-items-center rounded-full text-sm font-bold ${done ? "bg-ok text-primary-foreground" : i === now ? "bg-primary text-primary-foreground" : "bg-accent"}`}>
              {done ? <Check className="size-4" /> : i + 1}
            </span>
            <span className="font-medium">{label}</span>
          </li>
        ))}
      </ol>
    );
}

async function Sections({ userId, learner, courseId }: Who) {
  const { files, published, concepts, attempted } = await load(userId, learner, courseId);
  // The tab a lecturer needs now: upload first, then review, then the class.
  const tab = !files.length ? "lecture" : !published || !attempted ? "practice" : "class";
  return (
    <Reveal>
    <Tabs defaultValue={tab} className="gap-5">
      <TabsList className="h-auto rounded-full p-1">
        <TabsTrigger value="lecture" className="rounded-full px-4 py-1.5">Lecture</TabsTrigger>
        <TabsTrigger value="practice" className="rounded-full px-4 py-1.5">Practice{concepts.length ? ` (${concepts.length})` : ""}</TabsTrigger>
        <TabsTrigger value="class" className="rounded-full px-4 py-1.5">Class</TabsTrigger>
      </TabsList>

      <TabsContent value="lecture" className="grid gap-3">
        <p className="text-sm text-muted-foreground">
          The text of each slide is stored. The concepts are read from it, and answers to students quote the slide number.
        </p>
        <LectureFiles courseId={courseId} files={files} />
      </TabsContent>

      <TabsContent value="practice" className="grid gap-3">
        <p className="text-sm text-muted-foreground">
          What students will practice. A model read it from your slides, and code dropped anything it couldn&rsquo;t find on the slide. Nothing reaches a
          student until you publish, so remove what you don&rsquo;t agree with.
        </p>
        {concepts.length === 0 && <p className="rounded-3xl border border-dashed p-6 text-muted-foreground">Nothing yet. Upload a lecture on the Lecture tab.</p>}
        {concepts.map((k) => (
          <details key={k.id} className="group rounded-3xl border bg-card" open={!published}>
            <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-3 p-4 sm:p-5">
              <div className="min-w-0">
                <p className="flex flex-wrap items-center gap-2 font-semibold">
                  {k.title}
                  <Badge variant="secondary">{k.template === "statement" ? `${k.statements?.length ?? 0} sentences` : k.template === "chart" ? "Chart" : k.template === "groups" ? "Groups" : k.template === "code" ? "Code" : k.template === "reaction" ? "Reaction" : "Diagram"}</Badge>
                </p>
                <p className="text-sm text-muted-foreground">{[k.file, k.source].filter(Boolean).join(", ")}</p>
              </div>
              <RemoveButton courseId={courseId} conceptId={k.id} label="Remove" />
            </summary>
            <div className="grid gap-3 px-4 pb-4 sm:px-5 sm:pb-5">
              <p className="text-sm">{k.summary}</p>
              {k.flow && (
                <div className="grid gap-1 rounded-2xl bg-secondary p-3 text-sm">
                  <p className="font-mono text-xs text-muted-foreground">slide {k.flow.slide} · drawn as boxes and arrows, one arrow changed</p>
                  <p>{k.flow.arrows.map(([a, b]) => `${k.flow!.steps[a]} → ${k.flow!.steps[b]}`).join("  ·  ")}</p>
                </div>
              )}
              {k.chart && (
                <div className="grid gap-1 rounded-2xl bg-secondary p-3 text-sm">
                  <p className="font-mono text-xs text-muted-foreground">slide {k.chart.slide} · drawn as bars, one bar changed</p>
                  <p>{k.chart.bars.map((b) => `${b.label}: ${b.value}${k.chart!.unit}`).join("  ·  ")}</p>
                </div>
              )}
              {k.groups && (
                <div className="grid gap-1 rounded-2xl bg-secondary p-3 text-sm">
                  <p className="font-mono text-xs text-muted-foreground">slide {k.groups.slide} · shown as groups, one item moved</p>
                  {k.groups.groups.map((g) => <p key={g.name}><b>{g.name}:</b> {g.items.join(", ")}</p>)}
                </div>
              )}
              {k.code && (
                <div className="grid gap-1 rounded-2xl bg-secondary p-3 text-sm">
                  <p className="font-mono text-xs text-muted-foreground">slide {k.code.slide} · {k.code.language || "code"}, one token swapped</p>
                  <pre className="overflow-x-auto font-mono text-xs">{k.code.lines.join("\n")}</pre>
                </div>
              )}
              {k.template !== "statement" && k.template !== "flow" && !isSpot(k.template) && (
                <p className="text-sm text-muted-foreground">Diagrams for this concept are generated and checked by code. There is nothing to review.</p>
              )}
              {k.statements && k.template === "statement" && (
                <ul className="grid gap-2">
                  {k.statements.map((s) => (
                    <li key={s.id} className="grid gap-1 rounded-2xl bg-secondary p-3 text-sm sm:grid-cols-[auto_1fr_auto] sm:gap-3">
                      <span className="font-mono text-xs text-muted-foreground">slide {s.slide}</span>
                      <div className="grid gap-1">
                        <p>{s.right}</p>
                        <p className="text-mark">Shown wrong as: {s.wrong}</p>
                      </div>
                      {k.statements!.length > MIN_STATEMENTS && <RemoveButton courseId={courseId} conceptId={k.id} statementId={s.id} label="Remove" />}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </details>
        ))}
      </TabsContent>

      <TabsContent value="class" className="grid gap-3">
        <p className="text-sm text-muted-foreground">Where the class goes wrong. Totals only: you never see which student did what.</p>
        {attempted ? (
          <Suspense fallback={<ReportSkeleton />}>
            <Report userId={userId} learner={learner} courseId={courseId} />
          </Suspense>
        ) : (
          <p className="rounded-3xl border border-dashed p-6 text-muted-foreground">
            {published ? "Nobody has practiced yet. Show your students the code above." : "This fills in once the course is published and students practice."}
          </p>
        )}
      </TabsContent>
    </Tabs>
    </Reveal>
  );
}

async function Report({ userId, learner, courseId }: Who) {
  return <ClassReport view={(await load(userId, learner, courseId)).view} />;
}
