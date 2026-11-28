"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { currentUser, signIn, signOut } from "@/auth";
import { createCourse, joinCourse, newCodeForCourse, publishCourse, setRole, type Role } from "@/core/accounts";
import { Refused } from "@/core/base";
import { proposeConcepts, removeConcept, removeLecture, removeStatement } from "@/core/lecture";
import type { Result } from "./actions";

async function guard<T>(run: () => Promise<T> | T): Promise<Result<T>> {
  try {
    return { ok: true, data: await run() };
  } catch (e) {
    if (e instanceof Refused) return { ok: false, error: e.message };
    console.error(e);
    return { ok: false, error: "Something went wrong on the server. Try again." };
  }
}

async function me() {
  const user = await currentUser();
  if (!user) throw new Refused("Sign in first.");
  return user;
}

/** A guest account in one click. A student keeps what they practiced in this browser before. */
export async function guestSignIn(role: Role, adopt?: string | null) {
  await signIn("guest", { role, adopt: adopt ?? "", redirectTo: "/home" });
}

/** `lead` is who the visitor said they are, so a first-time user is asked the role question with theirs on top. */
export async function googleSignIn(lead: Role) {
  await signIn("google", { redirectTo: lead === "lecturer" ? "/home?as=lecturer" : "/home" });
}

export async function signOutAction() {
  await signOut({ redirectTo: "/" });
}

export async function chooseRole(role: Role) {
  const user = await me();
  await setRole("web", user.id, role);
  redirect("/home");
}

export async function joinAction(code: string) {
  return guard(async () => {
    const joined = await joinCourse("web", (await me()).learner, code);
    revalidatePath("/dashboard");
    return joined;
  });
}

export async function createCourseAction(title: string) {
  return guard(async () => (await createCourse("web", (await me()).id, title)).courseId);
}

export async function publishAction(courseId: string, published: boolean) {
  return guard(async () => {
    await publishCourse("web", (await me()).id, courseId, published);
    revalidatePath(`/teach/${courseId}`);
  });
}

export async function newCodeAction(courseId: string) {
  return guard(async () => {
    const c = await newCodeForCourse("web", (await me()).id, courseId);
    revalidatePath(`/teach/${courseId}`);
    return c.joinCode;
  });
}

/** Asks the model for the concepts of an uploaded file. Takes up to a minute or two. */
export async function proposeAction(courseId: string, file: string) {
  return guard(async () => {
    const out = await proposeConcepts("web", (await me()).id, courseId, file);
    revalidatePath(`/teach/${courseId}`);
    return out;
  });
}

export async function removeLectureAction(courseId: string, file: string) {
  return guard(async () => {
    await removeLecture("web", (await me()).id, courseId, file);
    revalidatePath(`/teach/${courseId}`);
  });
}

export async function removeConceptAction(courseId: string, conceptId: string) {
  return guard(async () => {
    await removeConcept("web", (await me()).id, courseId, conceptId);
    revalidatePath(`/teach/${courseId}`);
  });
}

export async function removeStatementAction(courseId: string, conceptId: string, statementId: string) {
  return guard(async () => {
    await removeStatement("web", (await me()).id, courseId, conceptId, statementId);
    revalidatePath(`/teach/${courseId}`);
  });
}
