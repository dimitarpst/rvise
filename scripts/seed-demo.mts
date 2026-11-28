// Fills the database with a believable class: demo accounts to sign in with, a lecturer's courses, a few
// hundred students and two weeks of practice. Exercises are made by the real code (so each one opens and
// plays), and only how they went is written in by hand: no model is called.
//
//   DEMO_PASSWORD=… npx tsx scripts/seed-demo.mts [--wipe] [--students=220] [--anonymous=60]
//
// --wipe first removes every account, learner, attempt, exercise, enrolment, log line and lecturer course.
// The open courses (no owner) and their slides stay: they are the material the class is built from.
import { randomUUID } from "node:crypto";
import { createCourse, emailSignIn, joinCourse, newLearnerCode, publishCourse, saveCourse, type User } from "@/core/accounts";
import type { Concept, Course, Statement } from "@/core/course";
import { db } from "@/core/db";
import { lectureFiles, storeSlides } from "@/core/lecture";
import { nextExercise } from "@/core/service";
import { templates } from "@/core/templates";

const args = process.argv.slice(2);
const flag = (name: string, fallback: number) => Number(args.find((a) => a.startsWith(`--${name}=`))?.split("=")[1] ?? fallback);
const WIPE = args.includes("--wipe");
const STUDENTS = flag("students", 220);
const ANONYMOUS = flag("anonymous", 60);
const PASSWORD = process.env.DEMO_PASSWORD ?? "";
if (PASSWORD.length < 8) {
  console.error("Set DEMO_PASSWORD (at least 8 characters): the demo accounts sign in with it.");
  process.exit(1);
}

// The same class every run: a small seeded generator instead of Math.random.
let state = 20261128;
const rand = () => {
  state = (state + 0x6d2b79f5) | 0;
  let t = Math.imul(state ^ (state >>> 15), 1 | state);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const between = (low: number, high: number) => low + Math.floor(rand() * (high - low + 1));
const pick = <T,>(list: readonly T[]) => list[Math.floor(rand() * list.length)];
const clamp = (x: number) => Math.min(0.97, Math.max(0.03, x));

const d = db();
const MINUTE = 60_000;
const DAY = 86_400_000;
const NOW = Date.now();

if (WIPE) {
  const owned = (d.prepare("SELECT id FROM courses WHERE owner IS NOT NULL").all() as { id: string }[]).map((r) => r.id);
  for (const id of owned) {
    d.prepare("DELETE FROM slides WHERE course_id = ?").run(id);
    d.prepare("DELETE FROM slides_search WHERE course_id = ?").run(id);
  }
  for (const table of ["attempts", "exercises", "enrollments", "passwords", "users", "learners", "steps"]) d.exec(`DELETE FROM ${table}`);
  d.exec("DELETE FROM courses WHERE owner IS NOT NULL");
  console.log(`Wiped: every account and all practice, and ${owned.length} lecturer course(s).`);
}

const open = (d.prepare("SELECT id, data FROM courses WHERE owner IS NULL AND status = 'published'").all() as { id: string; data: string }[])
  .map((r) => JSON.parse(r.data) as Course)
  .filter((c) => c.concepts.length > 0);
if (!open.length) {
  console.error("There is no open course to build a class from.");
  process.exit(1);
}

// ───────────────────────── accounts ─────────────────────────

const account = (email: string, name: string, role: "student" | "lecturer") => emailSignIn("web", { email, password: PASSWORD, name, role });
const lecturer = await account("lecturer@govrse.app", "Demo Lecturer", "lecturer");
await account("lecturer2@govrse.app", "Second Lecturer", "lecturer"); // No course yet: shows the first-course steps.
const demoStudent = await account("student@govrse.app", "Demo Student", "student");
await account("student2@govrse.app", "New Student", "student"); // Nothing joined, nothing practiced.

// ───────────────────────── the lecturer's courses ─────────────────────────

type Class = { course: Course; code: string; hard: Map<string, number> };
const classes: Class[] = [];
for (const source of open) {
  const made = await createCourse("web", lecturer.id, `${source.title} · Winter 2026`);
  await saveCourse("web", lecturer.id, made.courseId, { lecture: source.lecture, concepts: source.concepts });
  for (const f of lectureFiles(source.id)) {
    const pages = (d.prepare("SELECT text FROM slides WHERE course_id = ? AND file = ? ORDER BY page").all(source.id, f.file) as { text: string }[]).map((r) => r.text);
    storeSlides(made.courseId, f.file, pages);
  }
  const published = await publishCourse("web", lecturer.id, made.courseId);
  classes.push({ course: { ...source, id: made.courseId }, code: published.joinCode, hard: new Map() });
}
// The open courses get practice too: that is what the public class view shows.
const openClasses: Class[] = open.map((course) => ({ course, code: "", hard: new Map() }));
// How hard each concept is, 0 (easy) to about 0.4. A couple per course are clearly harder: the class view needs a weakest.
for (const c of [...classes, ...openClasses]) {
  c.course.concepts.forEach((k, i) => c.hard.set(k.id, i % 5 === 1 ? 0.3 + rand() * 0.12 : i % 3 === 0 ? 0.12 + rand() * 0.08 : rand() * 0.1));
}

// ───────────────────────── how an exercise went ─────────────────────────

const PARTLY = [
  "It looked different from what I remember from the slide.",
  "Something in that part was changed, the rest matched the lecture.",
  "The wording didn't sound like the lecture, I can't say exactly what.",
  "I think the numbers were swapped around.",
];
const NOT_THE_REASON = [
  "It was the one that stood out the most.",
  "The others looked more familiar.",
  "I tried the other ones first.",
  "It just seemed too simple to be true.",
];
const DONT_KNOW = ["I don't know", "I don't know, I guessed", "not sure, I don't know"];
const FEEDBACK = {
  yes: "That is the reason.",
  maybe: "Partly: you found it, the reason is a bit more specific.",
  no: "Not the reason. This idea comes back once more.",
  idk: "Fair. This idea comes back once more.",
} as const;
const firstSentence = (text: string) => (text.match(/^.*?[.!?](\s|$)/)?.[0] ?? text).trim();

/** A right reason, in words taken from what the exercise itself knows. */
function rightReason(k: Concept, planted: unknown): string {
  if (k.template === "statement") return firstSentence((planted as Statement).why);
  if (k.template === "flow") return "That arrow skipped a step: the lecture has the steps in a different order.";
  if (k.template === "chart") return "That bar didn't have the value the slide gives for it.";
  if (k.template === "groups") return "That item belongs under the other heading on the slide.";
  if (k.template === "code") return "That token changes what the code does: the slide has a different one there.";
  const t = templates[k.template];
  return t.steps[(planted as { step: number }).step] ?? t.steps[0];
}

const tapped = (k: Concept) => k.template === "statement" || k.template === "chart" || k.template === "groups" || k.template === "code";

/** Makes the learner's next exercise with the real code, then writes in how it went, at the given time. */
async function practiceOnce(learner: string, c: Class, skill: number, at: number, leaveOpen: boolean) {
  const made = await nextExercise("web", learner, c.course.id);
  const k = c.course.concepts.find((x) => x.id === made.concept.conceptId)!;
  const planted = JSON.parse((d.prepare("SELECT planted FROM exercises WHERE id = ?").get(made.exerciseId) as { planted: string }).planted) as unknown;
  if (leaveOpen) {
    d.prepare("UPDATE exercises SET created_at = ? WHERE id = ?").run(at, made.exerciseId);
    return;
  }
  const chance = clamp(skill - (c.hard.get(k.id) ?? 0.2));
  const firstTry = rand() < chance;
  const shown = !firstTry && tapped(k) && rand() > 0.55 + chance * 0.3;
  const attempts = firstTry ? 1 : tapped(k) ? 2 : between(2, 4);
  const drawn = k.template !== "flow" && !tapped(k) ? templates[k.template as keyof typeof templates] : null;
  const misconception = !firstTry && drawn ? (rand() < 0.6 ? Object.keys(drawn.misconceptions)[0] : pick(Object.keys(drawn.misconceptions))) ?? null : null;
  const took = between(1, 6) * MINUTE;
  const attempt = d.prepare("INSERT INTO attempts (exercise_id, learner, at, graph, correct, step, misconception, planted_fixed) VALUES (?, ?, ?, ?, ?, ?, ?, ?)");
  for (let i = 1; i <= attempts; i++) {
    const right = i === attempts && !shown;
    attempt.run(made.exerciseId, learner, at + Math.round((took * i) / attempts), "{}", right ? 1 : 0, right ? null : 0, right ? null : misconception, right ? 1 : 0);
  }
  if (shown) {
    d.prepare("UPDATE exercises SET status = 'shown', attempts = ?, reflection = '', reflection_clear = 0, created_at = ? WHERE id = ?").run(attempts, at, made.exerciseId);
    return;
  }
  const r = rand();
  const yes = clamp(skill * (firstTry ? 1 : 0.75));
  const verdict = r < yes ? "yes" : r < yes + 0.14 ? "maybe" : r < yes + 0.14 + (1 - yes - 0.14) * 0.55 ? "no" : "idk";
  const reason = verdict === "yes" ? rightReason(k, planted) : verdict === "maybe" ? pick(PARTLY) : verdict === "no" ? pick(NOT_THE_REASON) : pick(DONT_KNOW);
  d.prepare("UPDATE exercises SET status = 'solved', attempts = ?, misconception = ?, reflection = ?, reflection_feedback = ?, reflection_clear = ?, reflection_verdict = ?, created_at = ?, solved_at = ? WHERE id = ?")
    .run(attempts, misconception, reason, FEEDBACK[verdict], verdict === "yes" ? 1 : verdict === "maybe" ? null : 0, verdict, at, at + took, made.exerciseId);
}

/** A learner's practice in one course: a few sittings over the last two weeks, mostly in the evening. */
async function practice(learner: string, c: Class, skill: number, exercises: number, finish = false) {
  const sittings = Math.min(exercises, between(1, 4));
  const days = Array.from({ length: sittings }, () => Math.floor(14 * rand() ** 1.5)).sort((a, b) => b - a);
  let done = 0;
  for (let s = 0; s < sittings; s++) {
    const share = s === sittings - 1 ? exercises - done : Math.max(1, Math.round(exercises / sittings));
    let at = NOW - days[s] * DAY - between(1, 9) * 60 * MINUTE - between(0, 59) * MINUTE - s * MINUTE;
    for (let i = 0; i < share && done < exercises; i++, done++) {
      const last = done === exercises - 1;
      await practiceOnce(learner, c, skill, Math.min(at, NOW - (exercises - done) * 8 * MINUTE), last && !finish && rand() < 0.08);
      at += between(3, 9) * MINUTE;
    }
  }
}

// ───────────────────────── the students ─────────────────────────

const user = d.prepare("INSERT INTO users (id, email, name, role, learner, created_at) VALUES (?, ?, ?, 'student', ?, ?)");
const learnerRow = d.prepare("INSERT INTO learners (code, created_at) VALUES (?, ?)");
const pad = (n: number) => String(n).padStart(3, "0");
const exercisesBefore = (d.prepare("SELECT COUNT(*) AS n FROM exercises").get() as { n: number }).n;

for (let i = 1; i <= STUDENTS; i++) {
  const code = newLearnerCode();
  const joined = NOW - between(8, 20) * DAY;
  learnerRow.run(code, joined);
  user.run(randomUUID(), `s${pad(i)}@students.govrse.app`, `Student ${pad(i)}`, code, joined);
  // Most of the class is in the middle; a few are very strong or struggling.
  const skill = clamp(0.45 + ((rand() + rand() + rand()) / 3) * 0.5);
  const mine = classes.filter((_, n) => rand() < (n === 0 ? 0.8 : 0.55));
  if (!mine.length) mine.push(classes[0]);
  for (const c of mine) {
    await joinCourse("web", code, c.code);
    await practice(code, c, skill, between(3, 18));
  }
  if (rand() < 0.3) await practice(code, pick(openClasses), skill, between(1, 6));
  if (i % 40 === 0) console.log(`  ${i} of ${STUDENTS} students`);
}

// Visitors who tried the open course without an account.
for (let i = 0; i < ANONYMOUS; i++) {
  const code = newLearnerCode();
  learnerRow.run(code, NOW - between(0, 13) * DAY);
  await practice(code, pick(openClasses), clamp(0.4 + rand() * 0.5), between(1, 7));
}

// The demo student: in every course of the lecturer, with a history worth looking at and nothing left open.
async function history(who: User) {
  for (const c of classes) {
    await joinCourse("web", who.learner, c.code);
    await practice(who.learner, c, 0.7, c === classes[0] ? 16 : 9, true);
  }
}
await history(demoStudent);

// The log would otherwise open on a few thousand lines of this script making exercises.
d.exec("DELETE FROM steps");

const count = (sql: string) => (d.prepare(sql).get() as { n: number }).n;
console.log(
  [
    `Accounts: ${count("SELECT COUNT(*) AS n FROM users")} (${STUDENTS} students in class, 4 to sign in with).`,
    `Learners without an account: ${ANONYMOUS}.`,
    `Lecturer courses: ${classes.map((c) => `${c.course.title} · Winter 2026 (${c.code}, ${count(`SELECT COUNT(*) AS n FROM enrollments WHERE course_id = '${c.course.id}'`)} joined)`).join("; ")}.`,
    `Exercises: ${count("SELECT COUNT(*) AS n FROM exercises") - exercisesBefore}, attempts: ${count("SELECT COUNT(*) AS n FROM attempts")}.`,
    "Sign in with: lecturer@govrse.app, lecturer2@govrse.app, student@govrse.app, student2@govrse.app (password: DEMO_PASSWORD).",
  ].join("\n"),
);
