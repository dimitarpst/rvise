import { ArrowRight } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { SignIn } from "@/app/signin/SignIn";
import { currentUser, googleEnabled } from "@/auth";
import { CodeBoxes } from "@/components/app/CodeBoxes";
import { Button } from "@/components/ui/button";
import { app } from "@/config/app";
import { courseByCode, JOIN_CODE_LENGTH, joinCourse, setRole } from "@/core/accounts";
import { Stage, Title } from "@/components/app/motion";

export const metadata: Metadata = { title: `Join a course · ${app.displayName}` };

// A course's own join page: the link a lecturer shares, and where the code boxes lead.
// Signed out, the student signs in right here and comes back joined.
export default async function JoinCode({ params, searchParams }: PageProps<"/join/[code]">) {
  const { code } = await params;
  const go = (await searchParams).go === "1";
  const course = courseByCode(code);
  const user = await currentUser();

  if (!course) {
    return (
      <Stage className="mx-auto grid w-full max-w-md gap-6 px-4 py-14">
        <div>
          <Title text="No course has that code" />
          <p className="mt-1 text-muted-foreground">Check it against what your lecturer showed and type it again.</p>
        </div>
        <CodeBoxes length={JOIN_CODE_LENGTH} />
      </Stage>
    );
  }

  // Back from signing in on this page, or pressing "Join": join and go straight to the first exercise.
  if (user && user.role !== "lecturer" && go) {
    // Someone who signed in for the first time on this page is a student: they came with a course code.
    if (!user.role) await setRole("web", user.id, "student");
    await joinCourse("web", user.learner, course.joinCode);
    redirect(`/practice?course=${course.courseId}`);
  }

  return (
    <Stage className="mx-auto grid w-full max-w-md gap-6 px-4 py-14">
      <div>
        <p className="text-sm font-semibold tracking-wide text-muted-foreground uppercase">You&rsquo;re joining</p>
        <Title text={course.title} className="mt-1 text-3xl font-bold tracking-tight" />
        <p className="mt-1 text-muted-foreground">
          {course.concepts} {course.concepts === 1 ? "concept" : "concepts"} to practice. Your lecturer sees class totals, never your name.
        </p>
      </div>
      {!user ? (
        <SignIn google={googleEnabled} storageKey={`${app.name}.learner`} lead="student" next={`/join/${course.joinCode}`} />
      ) : user.role === "lecturer" ? (
        <p className="rounded-3xl border border-dashed p-5 text-sm text-muted-foreground">
          You are signed in as a lecturer. Students join with this link; sign out and come back to try it as one.
        </p>
      ) : (
        <Button asChild size="lg" className="rounded-full">
          <Link href={`/join/${course.joinCode}?go=1`}>
            Join and start <ArrowRight />
          </Link>
        </Button>
      )}
    </Stage>
  );
}
