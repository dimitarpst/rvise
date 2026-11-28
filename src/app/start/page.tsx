import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { chooseRole } from "@/app/account-actions";
import { currentUser } from "@/auth";
import { app } from "@/config/app";
import { Stage, Title } from "@/components/app/motion";

export const metadata: Metadata = { title: `Welcome · ${app.displayName}` };

const ROLES = [
  ["student", "I study", "Join a course with the code from your lecturer and practice it."],
  ["lecturer", "I teach", "Upload a lecture, hand out a code, and see where the class goes wrong."],
] as const;

export default async function Start({ searchParams }: PageProps<"/start">) {
  const lecturerFirst = (await searchParams).as === "lecturer";
  const user = await currentUser();
  if (!user) redirect("/signin");
  if (user.role) redirect("/home");
  return (
    <Stage className="mx-auto grid w-full max-w-2xl gap-6 px-4 py-10">
      <div>
        <Title text={`Welcome, ${user.name}`} />
        <p className="mt-1 text-muted-foreground">One question, then you are in.</p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {(lecturerFirst ? [...ROLES].reverse() : ROLES).map(([role, title, text]) => (
          <form key={role} action={chooseRole.bind(null, role)}>
            <button type="submit" className="h-full w-full rounded-3xl border bg-card p-6 text-left transition hover:border-foreground">
              <p className="text-xl font-semibold">{title}</p>
              <p className="mt-1 text-sm text-muted-foreground">{text}</p>
            </button>
          </form>
        ))}
      </div>
    </Stage>
  );
}
