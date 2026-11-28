import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { currentUser } from "@/auth";
import { NewCourse } from "@/components/app/NewCourse";
import { Badge } from "@/components/ui/badge";
import { app } from "@/config/app";
import { coursesTaught } from "@/core/accounts";

export const metadata: Metadata = { title: `My courses · ${app.displayName}` };

export default async function Teach() {
  const user = await currentUser();
  if (!user) redirect("/signin");
  if (user.role !== "lecturer") redirect("/home");
  const courses = coursesTaught(user.id);
  return (
    <main className="mx-auto grid w-full max-w-5xl gap-6 px-4 py-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm font-semibold tracking-wide text-muted-foreground uppercase">Your courses</p>
          <h1 className="text-3xl font-bold tracking-tight">{user.name}</h1>
        </div>
        <NewCourse />
      </div>

      {courses.length === 0 && (
        <section className="rounded-3xl border bg-card p-6">
          <h2 className="text-xl font-semibold">Three steps to your first course</h2>
          <ol className="mt-3 grid gap-2 text-muted-foreground">
            <li><b className="text-foreground">1.</b> Name the course and upload the lecture slides as a PDF.</li>
            <li><b className="text-foreground">2.</b> Check the concepts and sentences that were read from it. Remove what you don&rsquo;t agree with.</li>
            <li><b className="text-foreground">3.</b> Publish, and show the six-character code to your students.</li>
          </ol>
        </section>
      )}

      <section className="grid gap-3 md:grid-cols-2">
        {courses.map((c) => (
          <Link key={c.courseId} href={`/teach/${c.courseId}`} className="rounded-3xl border bg-card p-5 transition hover:border-foreground">
            <div className="flex items-start justify-between gap-3">
              <h2 className="text-lg font-semibold">{c.title}</h2>
              <Badge variant={c.status === "published" ? "default" : "secondary"}>{c.status === "published" ? "Open to students" : "Draft"}</Badge>
            </div>
            <p className="mt-1 text-sm text-muted-foreground">
              {c.concepts} {c.concepts === 1 ? "concept" : "concepts"} · {c.students} {c.students === 1 ? "student" : "students"}
            </p>
            <p className="mt-3 font-mono text-2xl font-bold tracking-[0.2em]">{c.joinCode}</p>
          </Link>
        ))}
      </section>

      <p className="text-sm text-muted-foreground">
        Want to see what students see? The open demo course has a <Link href="/class" className="underline">class view</Link> anyone can look at.
      </p>
    </main>
  );
}
