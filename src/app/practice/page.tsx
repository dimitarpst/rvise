import type { Metadata } from "next";
import { currentUser } from "@/auth";
import { app } from "@/config/app";
import { Practice } from "./Practice";

export const metadata: Metadata = { title: `Practice · ${app.displayName}` };

// /practice?course=…&concept=tournament opens that course and concept. Signed in, it is your own progress.
export default async function PracticePage({ searchParams }: PageProps<"/practice">) {
  const { concept, course, exercise } = await searchParams;
  const user = await currentUser();
  return (
    <main className="mx-auto w-full max-w-2xl px-4 py-8">
      <Practice storageKey={`${app.name}.learner`} concept={typeof concept === "string" ? concept : undefined}
        course={typeof course === "string" ? course : undefined} learner={user?.learner}
        exercise={typeof exercise === "string" && /^[0-9a-f-]{36}$/.test(exercise) ? exercise : undefined} />
    </main>
  );
}
