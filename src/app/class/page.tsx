import type { Metadata } from "next";
import Link from "next/link";
import { ClassReport } from "@/components/app/ClassReport";
import { app } from "@/config/app";
import { classOverview, listCourses } from "@/core/service";

export const metadata: Metadata = { title: `Class view · ${app.displayName}` };
export const dynamic = "force-dynamic";

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

// The class view of the open demo course, which anyone may look at. A lecturer's own course is under /teach.
export default async function ClassView() {
  const [course] = await listCourses("web");
  const view = await classOverview("web", course.courseId);
  return (
    <main className="mx-auto grid w-full max-w-5xl gap-6 px-4 py-10">
      <div>
        <p className="text-sm font-semibold tracking-wide text-muted-foreground uppercase">{view.title}</p>
        <h1 className="text-3xl font-bold tracking-tight">Where the class goes wrong</h1>
        <p className="mt-1 text-muted-foreground">
          {count(view.learners, "student", "students")}, {count(view.exercises, "exercise", "exercises")} attempted. Totals only: no student can be identified.
        </p>
      </div>
      <ClassReport view={view} />
      <p className="text-sm text-muted-foreground">
        Every step the system takes is logged. <Link href="/log" className="underline">See the step log</Link>
      </p>
    </main>
  );
}
