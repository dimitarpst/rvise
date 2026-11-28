// Sets the site up for a demo: four small courses anyone can follow (scripts/demo-courses.ts), a lecturer
// who owns them, and classes that look lived in. Exercises are made by the real code, so each one opens
// and plays; only how they went is written in by hand. No model is called.
//
//   DEMO_PASSWORD=… npx tsx scripts/seed-demo.mts [--wipe] [--students=130] [--visitors=25]
//   npx tsx scripts/seed-demo.mts --courses-only
//
// --wipe first removes every account, learner, exercise, attempt, enrolment, log line and course.
// The graph theory course is part of the code and comes back by itself, empty.
import { randomUUID } from "node:crypto";
import { createCourse, emailSignIn, joinCourse, newLearnerCode, publishCourse, saveCourse, type User } from "@/core/accounts";
import { demoCourse, type Concept, type Course, type Statement } from "@/core/course";
import { db } from "@/core/db";
import { storeSlides } from "@/core/lecture";
import { nextExercise } from "@/core/service";
import { templates } from "@/core/templates";
import { demoCourses } from "./demo-courses";

const args = process.argv.slice(2);
const flag = (name: string, fallback: number) => Number(args.find((a) => a.startsWith(`--${name}=`))?.split("=")[1] ?? fallback);
const WIPE = args.includes("--wipe");
const STUDENTS = flag("students", 130);
const VISITORS = flag("visitors", 25);
const PASSWORD = process.env.DEMO_PASSWORD ?? "";
// --courses-only brings the demo courses already there up to date (their concepts, their opening lessons,
// their slide text, and that anyone may try them). A demo course that isn't there yet is made, and some of
// the students already there join it and practice. Nothing else is touched, and no password is needed.
const COURSES_ONLY = args.includes("--courses-only");
const missing = COURSES_ONLY ? demoCourses.filter((source) => {
  const row = db().prepare("SELECT c.id, c.data FROM courses c JOIN users u ON u.id = c.owner WHERE u.email = 'lecturer@govrse.app' AND c.title = ?").get(source.title) as
    { id: string; data: string } | undefined;
  if (!row) return true;
  db().prepare("UPDATE courses SET data = ? WHERE id = ?").run(JSON.stringify({ ...(JSON.parse(row.data) as Course), concepts: source.concepts, tryable: true }), row.id);
  // The slide text too: answers to questions quote it, so it has to say what the exercises show.
  storeSlides(row.id, source.file, source.pages);
  console.log(`Updated ${source.title}.`);
  return false;
}) : [];
if (COURSES_ONLY && !missing.length) process.exit(0);
const LOG_BEFORE = (db().prepare("SELECT COALESCE(MAX(id), 0) AS n FROM steps").get() as { n: number }).n;
if (!COURSES_ONLY && PASSWORD.length < 8) {
  console.error("Set DEMO_PASSWORD (at least 8 characters): the demo accounts sign in with it.");
  process.exit(1);
}

// The same classes every run: a small seeded generator instead of Math.random.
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
  for (const table of ["attempts", "exercises", "enrollments", "passwords", "users", "learners", "steps", "slides", "slides_search"]) d.exec(`DELETE FROM ${table}`);
  d.prepare("DELETE FROM courses WHERE id != ?").run(demoCourse.id);
  console.log("Wiped: every account, all practice and every course but the built-in one.");
}

// ───────────────────────── accounts and courses ─────────────────────────

const account = (email: string, name: string, role: "student" | "lecturer") => emailSignIn("web", { email, password: PASSWORD, name, role });
const existing = (email: string) => {
  const u = db().prepare("SELECT * FROM users WHERE email = ?").get(email) as User | undefined;
  if (!u) throw new Error(`${email} isn't there: run the full seed first.`);
  return u;
};
const lecturer = COURSES_ONLY ? existing("lecturer@govrse.app") : await account("lecturer@govrse.app", "Demo Lecturer", "lecturer");
if (!COURSES_ONLY) await account("lecturer2@govrse.app", "Second Lecturer", "lecturer"); // No course yet: shows the first-course steps.
const demoStudent = COURSES_ONLY ? existing("student@govrse.app") : await account("student@govrse.app", "Demo Student", "student");
if (!COURSES_ONLY) await account("student2@govrse.app", "New Student", "student"); // Nothing joined, nothing practiced.

/** A course with a class in it. `share` is how much of the student body takes it; `hard` is per concept, 0 to about 0.4. */
type Class = { id: string; title: string; code: string; concepts: Concept[]; voices: Record<string, string[]>; share: number; hard: Map<string, number> };
// Not every course is equally popular.
const SHARES = [0.3, 0.45, 0.2, 0.62, 0.28];
const classes: Class[] = [];
for (const [n, source] of demoCourses.entries()) {
  if (COURSES_ONLY && !missing.includes(source)) continue;
  const made = await createCourse("web", lecturer.id, source.title);
  // Anyone may try these without the join code: they are the topics on the try-it page.
  await saveCourse("web", lecturer.id, made.courseId, { lecture: source.file, concepts: source.concepts, tryable: true });
  storeSlides(made.courseId, source.file, source.pages);
  const published = await publishCourse("web", lecturer.id, made.courseId);
  // One concept per course is clearly the hard one, one is middling: a class view needs a weakest.
  const hard = new Map(source.concepts.map((k, i) => [k.id, i === (n + 1) % source.concepts.length ? 0.3 + rand() * 0.08 : i === (n + 3) % source.concepts.length ? 0.14 + rand() * 0.06 : rand() * 0.08]));
  classes.push({ id: made.courseId, title: source.title, code: published.joinCode, concepts: source.concepts, voices: source.voices, share: SHARES[n % SHARES.length], hard });
}
const builtIn: Class = { id: demoCourse.id, title: demoCourse.title, code: "", concepts: demoCourse.concepts, voices: {}, share: 0, hard: new Map(demoCourse.concepts.map((k, i) => [k.id, i === 1 ? 0.3 : 0.1])) };

// ───────────────────────── how an exercise went ─────────────────────────

// Reasons as students type them: short, lower case here and there, the odd typo.
const PARTLY = [
  "it looked different from the slide",
  "Something in that part was changed, the rest was fine.",
  "i remembered it differently",
  "The number looked off but I'm not sure what it should be",
  "it didnt sound right",
  "I think two things were swapped.",
];
const NOT_THE_REASON = [
  "It was the one that stood out.",
  "the others looked more familiar",
  "I tried the other ones first",
  "it was the last one left",
  "Seemed too simple to be true",
];
const DONT_KNOW = ["I don't know", "i dont know", "not sure, I don't know", "I don't know, I guessed", "idk"];
const FEEDBACK = {
  yes: "That is the reason.",
  maybe: "Partly: you found it, the reason is a bit more specific.",
  no: "Not the reason. This idea comes back once more.",
  idk: "Fair. This idea comes back once more.",
} as const;
const firstSentence = (text: string) => (text.match(/^.*?[.!?](\s|$)/)?.[0] ?? text).trim();
// Not everyone ends a sentence with a full stop or starts it with a capital.
const casual = (text: string) => {
  const r = rand();
  return r < 0.25 ? text.replace(/\.$/, "") : r < 0.4 ? text.charAt(0).toLowerCase() + text.slice(1).replace(/\.$/, "") : text;
};

/** A right reason: one of the course's own student voices, else what the exercise itself knows. */
function rightReason(c: Class, k: Concept, planted: unknown): string {
  const voices = c.voices[k.id];
  if (voices?.length) return casual(pick(voices));
  if (k.template === "statement") return firstSentence((planted as Statement).why);
  if (k.template === "flow" || k.template === "chart" || k.template === "groups" || k.template === "code" || k.template === "reaction") return "That part is not what the slide has.";
  const t = templates[k.template];
  return t.steps[(planted as { step: number }).step] ?? t.steps[0];
}

const tapped = (k: Concept) => k.template === "statement" || k.template === "chart" || k.template === "groups" || k.template === "code" || k.template === "reaction";

/** Makes the learner's next exercise with the real code, then writes in how it went, at the given time. */
async function practiceOnce(learner: string, c: Class, skill: number, at: number, leaveOpen: boolean) {
  const made = await nextExercise("web", learner, c.id);
  const k = c.concepts.find((x) => x.id === made.concept.conceptId)!;
  const planted = JSON.parse((d.prepare("SELECT planted FROM exercises WHERE id = ?").get(made.exerciseId) as { planted: string }).planted) as unknown;
  if (leaveOpen) {
    d.prepare("UPDATE exercises SET created_at = ? WHERE id = ?").run(at, made.exerciseId);
    return;
  }
  const chance = clamp(skill - (c.hard.get(k.id) ?? 0.1));
  const firstTry = rand() < chance;
  const shown = !firstTry && tapped(k) && rand() > 0.7 + chance * 0.2;
  const attempts = firstTry ? 1 : tapped(k) ? 2 : between(2, 4);
  const drawn = k.template !== "flow" && !tapped(k) ? templates[k.template as keyof typeof templates] : null;
  const misconception = !firstTry && drawn ? ((rand() < 0.6 ? Object.keys(drawn.misconceptions)[0] : pick(Object.keys(drawn.misconceptions))) ?? null) : null;
  const took = between(20, 240) * 1000;
  const attempt = d.prepare("INSERT INTO attempts (exercise_id, learner, at, graph, correct, step, misconception, planted_fixed) VALUES (?, ?, ?, ?, ?, ?, ?, ?)");
  for (let i = 1; i <= attempts; i++) {
    const right = i === attempts && !shown;
    attempt.run(made.exerciseId, learner, at + Math.round((took * i) / attempts), "{}", right ? 1 : 0, right ? null : 0, right ? null : misconception, right ? 1 : 0);
  }
  if (shown) {
    d.prepare("UPDATE exercises SET status = 'shown', attempts = ?, reflection = '', reflection_clear = 0, created_at = ? WHERE id = ?").run(attempts, at, made.exerciseId);
    return;
  }
  // Most students who find the mistake can also say why. Fewer when it took a second go.
  const yes = clamp((firstTry ? 0.72 : 0.5) + (skill - 0.6) * 0.5);
  const r = rand();
  const verdict = r < yes ? "yes" : r < yes + 0.16 ? "maybe" : r < yes + 0.16 + (1 - yes - 0.16) * 0.5 ? "no" : "idk";
  const reason = verdict === "yes" ? rightReason(c, k, planted) : verdict === "maybe" ? pick(PARTLY) : verdict === "no" ? pick(NOT_THE_REASON) : pick(DONT_KNOW);
  d.prepare("UPDATE exercises SET status = 'solved', attempts = ?, misconception = ?, reflection = ?, reflection_feedback = ?, reflection_clear = ?, reflection_verdict = ?, created_at = ?, solved_at = ? WHERE id = ?")
    .run(attempts, misconception, reason, FEEDBACK[verdict], verdict === "yes" ? 1 : verdict === "maybe" ? null : 0, verdict, at, at + took, made.exerciseId);
}

/** When someone sits down to practice: `daysAgo` days back, most often in the evening, sometimes over lunch or late. */
function sitting(daysAgo: number) {
  const r = rand();
  const hour = r < 0.6 ? between(17, 22) : r < 0.8 ? between(11, 14) : r < 0.93 ? between(8, 10) : between(23, 24);
  const day = new Date(NOW - daysAgo * DAY);
  day.setUTCHours(hour % 24, between(0, 59), between(0, 59), 0);
  // This evening hasn't happened yet: such a sitting was some time earlier today instead.
  return day.getTime() < NOW - 5 * MINUTE ? day.getTime() : NOW - between(10, 540) * MINUTE;
}

/**
 * A learner's practice in one course: a few sittings since they joined, a handful of exercises each.
 * `finish` leaves nothing open; otherwise the last one is now and then abandoned half way, as happens.
 */
async function practice(learner: string, c: Class, skill: number, exercises: number, sinceDays: number, finish = false) {
  const sittings = Math.min(exercises, between(1, 3));
  // People practice more as a deadline nears: recent days are likelier than early ones.
  const days = Array.from({ length: sittings }, () => Math.floor(sinceDays * rand() ** 1.15)).sort((a, b) => b - a);
  let done = 0;
  for (let s = 0; s < sittings; s++) {
    const share = s === sittings - 1 ? exercises - done : Math.max(1, Math.round(exercises / sittings));
    let at = sitting(days[s]);
    for (let i = 0; i < share && done < exercises; i++, done++) {
      const last = done === exercises - 1;
      await practiceOnce(learner, c, skill, Math.min(at, NOW - (exercises - done) * 4 * MINUTE), last && !finish && rand() < 0.07);
      at += between(1, 5) * MINUTE;
    }
  }
}

// ───────────────────────── the students ─────────────────────────

const user = d.prepare("INSERT INTO users (id, email, name, role, learner, created_at) VALUES (?, ?, ?, 'student', ?, ?)");
const learnerRow = d.prepare("INSERT INTO learners (code, created_at) VALUES (?, ?)");
const enrolled = d.prepare("UPDATE enrollments SET joined_at = ? WHERE learner = ? AND course_id = ?");
const pad = (n: number) => String(n).padStart(3, "0");

// A course added later gets its class from the students already there, joined over the last week or so.
if (COURSES_ONLY) {
  const students = db().prepare("SELECT learner FROM users WHERE email LIKE 's%@students.govrse.app'").all() as { learner: string }[];
  for (const c of classes) {
    for (const { learner } of students) {
      if (rand() >= c.share) continue;
      const since = between(2, 9);
      await joinCourse("web", learner, c.code);
      enrolled.run(NOW - since * DAY - between(0, 600) * MINUTE, learner, c.id);
      if (rand() < 0.11) continue;
      const skill = clamp(0.5 + ((rand() + rand() + rand()) / 3) * 0.45);
      await practice(learner, c, skill, rand() < 0.55 ? between(1, 4) : rand() < 0.75 ? between(5, 8) : between(9, 12), since);
    }
    await joinCourse("web", demoStudent.learner, c.code);
    enrolled.run(NOW - 4 * DAY, demoStudent.learner, c.id);
    await practice(demoStudent.learner, c, 0.72, 3, 4, true);
    const count = (sql: string) => (d.prepare(sql).get(c.id) as { n: number }).n;
    console.log(`Added ${c.title} (${c.code}): ${count("SELECT COUNT(*) AS n FROM enrollments WHERE course_id = ?")} joined, ${count("SELECT COUNT(*) AS n FROM exercises WHERE course_id = ?")} exercises.`);
  }
  // Only this run's lines leave the log; what real people did stays.
  d.prepare("DELETE FROM steps WHERE id > ?").run(LOG_BEFORE);
  process.exit(0);
}

for (let i = 1; i <= STUDENTS; i++) {
  const code = newLearnerCode();
  const since = between(3, 13);
  const joined = NOW - since * DAY - between(0, 600) * MINUTE;
  learnerRow.run(code, joined);
  user.run(randomUUID(), `s${pad(i)}@students.govrse.app`, `Student ${pad(i)}`, code, joined);
  // Most of a class is in the middle; a few are very strong, a few struggle.
  const skill = clamp(0.5 + ((rand() + rand() + rand()) / 3) * 0.45);
  const mine = classes.filter((c) => rand() < c.share);
  if (!mine.length) mine.push(classes[classes.length - 1]);
  for (const c of mine) {
    await joinCourse("web", code, c.code);
    enrolled.run(joined + between(0, 30) * MINUTE, code, c.id);
    // Some join with the code in the lecture hall and never open it again.
    if (rand() < 0.11) continue;
    // Many do a little, some do a lot.
    const exercises = rand() < 0.55 ? between(1, 4) : rand() < 0.75 ? between(5, 8) : between(9, 14);
    await practice(code, c, skill, exercises, since);
  }
}

// People who clicked "Fix your first diagram" on the landing page, without an account.
for (let i = 0; i < VISITORS; i++) {
  const code = newLearnerCode();
  const since = between(0, 10);
  learnerRow.run(code, NOW - since * DAY);
  await practice(code, builtIn, clamp(0.4 + rand() * 0.5), between(1, 4), since + 1);
}

// The demo student: in every course, some way into each, with nothing left half done.
for (const [n, c] of classes.entries()) {
  await joinCourse("web", demoStudent.learner, c.code);
  enrolled.run(NOW - 9 * DAY, demoStudent.learner, c.id);
  await practice(demoStudent.learner, c, 0.72, [6, 4, 3, 7][n % 4], 9, true);
}

// The log would otherwise open on a couple of thousand lines of this script making exercises.
d.exec("DELETE FROM steps");

const count = (sql: string, ...values: string[]) => (d.prepare(sql).get(...values) as { n: number }).n;
console.log(`Accounts: ${count("SELECT COUNT(*) AS n FROM users")} (${STUDENTS} students, 4 to sign in with). Visitors without an account: ${VISITORS}.`);
for (const c of classes) {
  console.log(`  ${c.title} (${c.code}): ${count("SELECT COUNT(*) AS n FROM enrollments WHERE course_id = ?", c.id)} joined, ${count("SELECT COUNT(DISTINCT learner) AS n FROM exercises WHERE course_id = ? AND attempts > 0", c.id)} practiced, ${count("SELECT COUNT(*) AS n FROM exercises WHERE course_id = ?", c.id)} exercises`);
}
console.log(`Exercises: ${count("SELECT COUNT(*) AS n FROM exercises")}, attempts: ${count("SELECT COUNT(*) AS n FROM attempts")}.`);
console.log("Sign in with: lecturer@govrse.app, lecturer2@govrse.app, student@govrse.app, student2@govrse.app (password: DEMO_PASSWORD).");
