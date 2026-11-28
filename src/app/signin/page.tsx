import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { currentUser, googleEnabled } from "@/auth";
import { app } from "@/config/app";
import { SignIn } from "./SignIn";
import { Stage, Title } from "@/components/app/motion";

export const metadata: Metadata = { title: `Sign in · ${app.displayName}` };

// /signin?as=lecturer when the visitor came from "I teach a course".
export default async function SignInPage({ searchParams }: PageProps<"/signin">) {
  if (await currentUser()) redirect("/home");
  const lecturer = (await searchParams).as === "lecturer";
  return (
    <Stage className="mx-auto grid w-full max-w-md gap-6 px-4 py-14">
      <div>
        <Title text={lecturer ? "Set up your course" : "Sign in"} />
        <p className="mt-1 text-muted-foreground">
          {lecturer
            ? "Upload your slides, get a code for your students, and see where the class goes wrong. You only ever see class totals."
            : "Your progress is kept under your account. Your lecturer only ever sees class totals, never your name."}
        </p>
      </div>
      <SignIn google={googleEnabled} storageKey={`${app.name}.learner`} lead={lecturer ? "lecturer" : "student"} />
    </Stage>
  );
}
