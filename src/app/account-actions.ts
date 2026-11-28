"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { currentUser, signIn, signOut } from "@/auth";
import { createCourse, deleteCourse, emailSignIn as emailAccount, joinCourse, newCodeForCourse, publishCourse, setRole, type Role } from "@/core/accounts";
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

// After signing in from a course's join page, the student goes back there and is joined.
// After signing in to connect an assistant, back to the question whether to allow it. Only ever a path on this site.
const afterJoin = (next?: string) =>
  next && /^\/join\/[A-Za-z0-9]{4,8}$/.test(next) ? `${next}?go=1` : next && next.startsWith("/oauth/authorize?") ? next : null;

/** A guest account in one click. A student keeps what they practiced in this browser before. */
export async function guestSignIn(role: Role, adopt?: string | null, next?: string) {
  await signIn("guest", { role, adopt: adopt ?? "", redirectTo: afterJoin(next) ?? "/home" });
}

/** `lead` is who the visitor said they are, so a first-time user is asked the role question with theirs on top. */
export async function googleSignIn(lead: Role, next?: string) {
  await signIn("google", { redirectTo: afterJoin(next) ?? (lead === "lecturer" ? "/home?as=lecturer" : "/home") });
}

/**
 * Email and password. A new address makes the account, a known one signs in. What is wrong with the form
 * comes back as a message; when it is right this redirects and never returns.
 */
export async function emailSignIn(email: string, password: string, lead: Role, next?: string) {
  const checked = await guard(() => emailAccount("web", { email, password }));
  if (!checked.ok) return checked;
  await signIn("email", { email, password, redirectTo: afterJoin(next) ?? (lead === "lecturer" ? "/home?as=lecturer" : "/home") });
  return checked;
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

export async function deleteCourseAction(courseId: string) {
  return guard(async () => {
    const removed = await deleteCourse("web", (await me()).id, courseId);
    revalidatePath("/teach");
    revalidatePath("/dashboard");
    return removed;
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
