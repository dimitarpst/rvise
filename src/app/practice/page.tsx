import type { Metadata } from "next";
import { currentUser } from "@/auth";
import { Topics } from "@/components/app/Topics";
import { app } from "@/config/app";
import { listCourses } from "@/core/service";
import { Practice } from "./Practice";

export const metadata: Metadata = { title: `Practice · ${app.displayName}` };

// /practice?course=…&concept=tournament opens that course and concept. Signed in, it is your own progress.
// With nothing asked for, someone who has no course of their own picks a topic first.
export default async function PracticePage({ searchParams }: PageProps<"/practice">) {
  const { concept, course, exercise } = await searchParams;
  const user = await currentUser();
  const asked = [concept, course, exercise].some((x) => typeof x === "string");
  if (!asked && (!user || !(await listCourses("web", user.learner)).some((c) => c.joined))) return <Topics signedIn={!!user} />;
  return (
    <main className="mx-auto w-full max-w-2xl px-4 py-8">
      <Practice storageKey={`${app.name}.learner`} concept={typeof concept === "string" ? concept : undefined}
        course={typeof course === "string" ? course : undefined} learner={user?.learner}
        exercise={typeof exercise === "string" && /^[0-9a-f-]{36}$/.test(exercise) ? exercise : undefined} />
    </main>
  );
}
