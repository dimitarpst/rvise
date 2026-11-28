import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { currentUser } from "@/auth";
import { DeleteCourse } from "@/components/app/DeleteCourse";
import { NewCourse } from "@/components/app/NewCourse";
import { CardsSkeleton } from "@/components/app/skeletons";
import { Badge } from "@/components/ui/badge";
import { app } from "@/config/app";
import { coursesTaught } from "@/core/accounts";
import { Reveal, Stage, Title } from "@/components/app/motion";

export const metadata: Metadata = { title: `Courses · ${app.displayName}` };

export default async function Teach() {
  const user = await currentUser();
  if (!user) redirect("/signin");
  if (user.role !== "lecturer") redirect("/home");
  return (
    <Stage className="mx-auto grid w-full max-w-5xl gap-6 px-4 py-8 sm:py-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm font-semibold tracking-wide text-muted-foreground uppercase">Your courses</p>
          <Title text={user.name} />
        </div>
        <NewCourse />
      </div>
      <Suspense fallback={<CardsSkeleton cards={2} />}>
        <CourseCards userId={user.id} />
      </Suspense>
      <p className="text-sm text-muted-foreground">
        Want to see what a class view looks like with data? The open demo course has <Link href="/class" className="underline">one anyone can look at</Link>.
      </p>
    </Stage>
  );
}

async function CourseCards({ userId }: { userId: string }) {
  const courses = await Promise.resolve().then(() => coursesTaught(userId));
  if (!courses.length) {
    return (
      <section className="rounded-3xl border bg-card p-6">
        <h2 className="text-xl font-semibold">Three steps to your first course</h2>
        <ol className="mt-3 grid gap-2 text-muted-foreground">
          <li><b className="text-foreground">1.</b> Name the course and drop in the lecture slides as a PDF.</li>
          <li><b className="text-foreground">2.</b> Check the concepts that were read from it. Remove what you don&rsquo;t agree with.</li>
          <li><b className="text-foreground">3.</b> Publish, and show the six-character code to your students.</li>
        </ol>
      </section>
    );
  }
  return (
    <Reveal stagger={0.08} className="grid gap-3 md:grid-cols-2">
      {courses.map((c) => (
        <div key={c.courseId} className="relative rounded-3xl border bg-card p-5 transition-colors hover:border-foreground">
          <div className="flex items-start justify-between gap-3">
            <h2 className="text-lg font-semibold">
              <Link href={`/teach/${c.courseId}`} className="after:absolute after:inset-0">
                {c.title}
              </Link>
            </h2>
            <Badge variant={c.status === "published" ? "default" : "secondary"}>{c.status === "published" ? "Open to students" : "Draft"}</Badge>
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            {c.concepts} {c.concepts === 1 ? "concept" : "concepts"} · {c.students} {c.students === 1 ? "student" : "students"}
          </p>
          <div className="mt-3 flex items-end justify-between gap-3">
            <p className="font-mono text-2xl font-bold tracking-[0.2em]">{c.joinCode}</p>
            <div className="relative z-10">
              <DeleteCourse courseId={c.courseId} title={c.title} published={c.status === "published"} students={c.students} compact />
            </div>
          </div>
        </div>
      ))}
    </Reveal>
  );
}
