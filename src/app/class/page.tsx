import type { Metadata } from "next";
import Link from "next/link";
import { cache, Suspense } from "react";
import { ClassReport } from "@/components/app/ClassReport";
import { LineSkeleton, ReportSkeleton } from "@/components/app/skeletons";
import { app } from "@/config/app";
import { classOverview, defaultCourse } from "@/core/service";
import { Stage, Title } from "@/components/app/motion";

export const metadata: Metadata = { title: `Class view · ${app.displayName}` };
export const dynamic = "force-dynamic";

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const demo = cache(() => classOverview("web", defaultCourse()));

// The class view of the open demo course, which anyone may look at. A lecturer's own course is under /teach.
export default function ClassView() {
  return (
    <Stage className="mx-auto grid w-full max-w-5xl gap-6 px-4 py-8 sm:py-10">
      <div className="grid gap-1">
        <p className="text-sm font-semibold tracking-wide text-muted-foreground uppercase">Open demo course</p>
        <Title text="Where the class goes wrong" />
        <Suspense fallback={<LineSkeleton className="mt-1 w-96" />}>
          <Totals />
        </Suspense>
      </div>
      <Suspense fallback={<ReportSkeleton />}>
        <Report />
      </Suspense>
      <p className="text-sm text-muted-foreground">
        Every step the system takes is logged. <Link href="/log" className="underline">See the step log</Link>
      </p>
    </Stage>
  );
}

async function Totals() {
  const view = await demo();
  return (
    <p className="text-muted-foreground">
      {view.title}. {count(view.learners, "student", "students")}, {count(view.exercises, "exercise", "exercises")} attempted. Totals only: no student can
      be identified.
    </p>
  );
}

async function Report() {
  return <ClassReport view={await demo()} />;
}
