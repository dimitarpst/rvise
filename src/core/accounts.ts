import { randomBytes, randomUUID, scryptSync, timingSafeEqual } from "node:crypto";
import { Refused, step, type Via } from "./base";
import type { Course } from "./course";
import { db } from "./db";

// People and courses. A student and a lecturer are both users; what a lecturer ever sees of students
// is class totals. Every user has one learner code, which is also how an assistant knows who it is talking to.

export type Role = "student" | "lecturer";
export type User = { id: string; email: string | null; name: string; role: Role | null; learner: string; created_at: number };
type CourseRow = { id: string; title: string; data: string; owner: string | null; code: string | null; status: "draft" | "published" };

const LEARNER_ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";
export function newLearnerCode(): string {
  const chars = [...randomBytes(12)].map((b) => LEARNER_ALPHABET[b % LEARNER_ALPHABET.length]);
  return `${chars.slice(0, 4).join("")}-${chars.slice(4, 8).join("")}-${chars.slice(8).join("")}`;
}

// No 0/O, 1/I/L: the code is read off a projector and typed by hand.
const JOIN_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export const JOIN_CODE_LENGTH = 6;
function newJoinCode(): string {
  for (;;) {
    const code = [...randomBytes(JOIN_CODE_LENGTH)].map((b) => JOIN_ALPHABET[b % JOIN_ALPHABET.length]).join("");
    if (!db().prepare("SELECT 1 FROM courses WHERE code = ?").get(code)) return code;
  }
}

/** Tidies what a student typed: case, spaces and dashes don't matter. */
export const normalJoinCode = (typed: string) => typed.toUpperCase().replace(/[^A-Z0-9]/g, "");

// ───────────────────────── users ─────────────────────────

export const userById = (id: string) => db().prepare("SELECT * FROM users WHERE id = ?").get(id) as User | undefined;
export const userByLearner = (code: string) => db().prepare("SELECT * FROM users WHERE learner = ?").get(code) as User | undefined;

function createUser(email: string | null, name: string, role: Role | null, adopt?: string): User {
  const d = db();
  // Someone who practiced before signing in keeps that progress, if nobody else owns the code.
  const kept = adopt && d.prepare("SELECT 1 FROM learners WHERE code = ?").get(adopt) && !userByLearner(adopt) ? adopt : null;
  const learner = kept ?? newLearnerCode();
  if (!kept) d.prepare("INSERT INTO learners (code, created_at) VALUES (?, ?)").run(learner, Date.now());
  const id = randomUUID();
  d.prepare("INSERT INTO users (id, email, name, role, learner, created_at) VALUES (?, ?, ?, ?, ?, ?)").run(id, email, name, role, learner, Date.now());
  return userById(id)!;
}

/** Finds the user for a verified email address, or makes one on first sign-in. */
export function signIn(via: Via, who: { email: string; name?: string | null; adoptLearner?: string }) {
  return step(via, "sign_in", {}, () => {
    const email = who.email.trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+$/.test(email)) throw new Refused("That isn't an email address.");
    const found = db().prepare("SELECT * FROM users WHERE email = ?").get(email) as User | undefined;
    // An email account is made without a confirmation mail, so anyone could have made one for this address.
    // The owner proving the address (this sign-in) takes it over: the password set by whoever made it stops working.
    if (found) db().prepare("DELETE FROM passwords WHERE user_id = ?").run(found.id);
    return found ?? createUser(email, who.name?.trim() || email.split("@")[0], null, who.adoptLearner);
  });
}

export const MIN_PASSWORD = 8;
const hashPassword = (password: string, salt = randomBytes(16).toString("hex")) => `${salt}:${scryptSync(password, salt, 32).toString("hex")}`;
function passwordMatches(password: string, stored: string) {
  const [salt, hash] = stored.split(":");
  const given = scryptSync(password, salt, 32);
  const kept = Buffer.from(hash, "hex");
  return given.length === kept.length && timingSafeEqual(given, kept);
}

/**
 * Sign-in with an email and a password. The first time an address is used it makes the account; after that
 * the password has to match. No confirmation mail is sent: the address is a name to sign in with, not proof
 * of who owns it (see signIn for what happens when the owner turns up).
 */
export function emailSignIn(via: Via, who: { email: string; password: string; name?: string | null; role?: Role | null }) {
  // The password never goes into the step log: nothing is passed as input.
  return step(via, "sign_in_email", {}, () => {
    const email = who.email.trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || email.length > 200) throw new Refused("That isn't an email address.");
    if (typeof who.password !== "string" || who.password.length < MIN_PASSWORD) throw new Refused(`Use a password of at least ${MIN_PASSWORD} characters.`);
    if (who.password.length > 200) throw new Refused("That password is too long.");
    const d = db();
    const found = d.prepare("SELECT * FROM users WHERE email = ?").get(email) as User | undefined;
    if (!found) {
      const user = createUser(email, who.name?.trim() || email.split("@")[0], who.role ?? null);
      d.prepare("INSERT INTO passwords (user_id, hash) VALUES (?, ?)").run(user.id, hashPassword(who.password));
      return user;
    }
    const kept = d.prepare("SELECT hash FROM passwords WHERE user_id = ?").get(found.id) as { hash: string } | undefined;
    if (!kept) throw new Refused("This address signs in with Google.");
    if (!passwordMatches(who.password, kept.hash)) throw new Refused("That password doesn't match this address.");
    return found;
  });
}

/** A throwaway account with no email, so the tool can be tried without signing up. */
export function guest(via: Via, role: Role, adoptLearner?: string) {
  return step(via, "guest", { input: { role } }, () => {
    const n = [...randomBytes(2)].map((b) => b % 10).join("") + (randomBytes(1)[0] % 90 + 10);
    return createUser(null, `Guest ${role} ${n}`, role, role === "student" ? adoptLearner : undefined);
  });
}

export function setRole(via: Via, userId: string, role: Role) {
  return step(via, "set_role", { input: { role } }, () => {
    if (role !== "student" && role !== "lecturer") throw new Refused("Choose student or lecturer.");
    if (!userById(userId)) throw new Refused("That account doesn't exist.");
    db().prepare("UPDATE users SET role = ? WHERE id = ?").run(role, userId);
    return userById(userId)!;
  });
}

// ───────────────────────── courses ─────────────────────────

const courseRow = (id: string) => db().prepare("SELECT * FROM courses WHERE id = ?").get(id) as CourseRow | undefined;

function lecturer(userId: string): User {
  const u = userById(userId);
  if (!u) throw new Refused("Sign in first.");
  if (u.role !== "lecturer") throw new Refused("Only a lecturer can do that.");
  return u;
}

/** The course, if this lecturer owns it. */
function ownCourse(userId: string, courseId: string): CourseRow {
  const row = courseRow(courseId);
  if (!row || row.owner !== userId) throw new Refused("That isn't one of your courses.");
  return row;
}

export const owns = (userId: string | undefined, courseId: string) => !!userId && courseRow(courseId)?.owner === userId;

const publicCourse = (r: CourseRow) => {
  const c = JSON.parse(r.data) as Course;
  return { courseId: r.id, title: r.title, lecture: c.lecture, status: r.status, concepts: c.concepts.length };
};

/**
 * A lecturer starts a course. It stays a draft, invisible to students, until it is published.
 * With `personal`, anyone with an account starts one for their own material instead.
 */
export function createCourse(via: Via, userId: string, title: string, personal = false) {
  return step(via, "create_course", { input: { title, personal } }, () => {
    if (!personal) lecturer(userId);
    else if (!userById(userId)) throw new Refused("That account doesn't exist.");
    const clean = title.trim().replace(/\s+/g, " ").slice(0, 80);
    if (clean.length < 3) throw new Refused("Give the course a title.");
    const slug = clean.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 30) || "course";
    const id = `${slug}-${randomBytes(3).toString("hex")}`;
    const data: Course = { id, title: clean, lecture: "", concepts: [], ...(personal ? { personal: true } : {}) };
    db().prepare("INSERT INTO courses (id, title, data, owner, code, status) VALUES (?, ?, ?, ?, ?, 'draft')").run(id, clean, JSON.stringify(data), userId, newJoinCode());
    return ownedCourse(userId, id);
  });
}

function ownedCourse(userId: string, courseId: string) {
  const r = ownCourse(userId, courseId);
  const students = (db().prepare("SELECT COUNT(*) AS n FROM enrollments WHERE course_id = ?").get(courseId) as { n: number }).n;
  return { ...publicCourse(r), joinCode: r.code!, students, course: JSON.parse(r.data) as Course };
}

/** Takes a course away again, with its slides. For a course that couldn't be filled. */
export function dropCourse(via: Via, userId: string, courseId: string) {
  return step(via, "drop_course", { input: { courseId } }, () => {
    ownCourse(userId, courseId);
    const d = db();
    for (const table of ["slides", "slides_search", "enrollments"]) d.prepare(`DELETE FROM ${table} WHERE course_id = ?`).run(courseId);
    d.prepare("DELETE FROM courses WHERE id = ?").run(courseId);
  });
}

export function coursesTaught(userId: string) {
  const rows = db().prepare("SELECT id FROM courses WHERE owner = ? ORDER BY rowid DESC").all(userId) as { id: string }[];
  return rows.map((r) => ownedCourse(userId, r.id));
}

export const courseForOwner = (userId: string, courseId: string) => ownedCourse(userId, courseId);

/** Replaces the course's concepts and lecture name. Only the owner can. */
export function saveCourse(via: Via, userId: string, courseId: string, change: Partial<Pick<Course, "title" | "lecture" | "concepts" | "tryable">>) {
  return step(via, "save_course", { input: { courseId } }, () => {
    const r = ownCourse(userId, courseId);
    const next = { ...(JSON.parse(r.data) as Course), ...change };
    db().prepare("UPDATE courses SET title = ?, data = ? WHERE id = ?").run(next.title, JSON.stringify(next), courseId);
    return ownedCourse(userId, courseId);
  });
}

export function publishCourse(via: Via, userId: string, courseId: string, published = true) {
  return step(via, "publish_course", { input: { courseId, published } }, () => {
    const r = ownCourse(userId, courseId);
    if (published && !(JSON.parse(r.data) as Course).concepts.length) throw new Refused("A course needs at least one concept before students can join.");
    db().prepare("UPDATE courses SET status = ? WHERE id = ?").run(published ? "published" : "draft", courseId);
    return ownedCourse(userId, courseId);
  });
}

/** A new join code, for when the old one got around. Students already in the course stay in. */
export function newCodeForCourse(via: Via, userId: string, courseId: string) {
  return step(via, "new_join_code", { input: { courseId } }, () => {
    ownCourse(userId, courseId);
    db().prepare("UPDATE courses SET code = ? WHERE id = ?").run(newJoinCode(), courseId);
    return ownedCourse(userId, courseId);
  });
}

/** Permanently removes a course along with its slides, enrollments, and exercises. Only the owner can. */
export function deleteCourse(via: Via, userId: string, courseId: string) {
  return step(via, "delete_course", { input: { courseId } }, () => {
    const r = ownCourse(userId, courseId);
    const d = db();
    d.exec("BEGIN");
    try {
      d.prepare("DELETE FROM attempts WHERE exercise_id IN (SELECT id FROM exercises WHERE course_id = ?)").run(courseId);
      d.prepare("DELETE FROM exercises WHERE course_id = ?").run(courseId);
      d.prepare("DELETE FROM enrollments WHERE course_id = ?").run(courseId);
      d.prepare("DELETE FROM slides WHERE course_id = ?").run(courseId);
      d.prepare("DELETE FROM slides_search WHERE course_id = ?").run(courseId);
      d.prepare("DELETE FROM courses WHERE id = ?").run(courseId);
      d.exec("COMMIT");
    } catch (e) {
      d.exec("ROLLBACK");
      throw e;
    }
    return { courseId: r.id, title: r.title };
  });
}

// ───────────────────────── joining ─────────────────────────

/** A student joins a course with the code the lecturer showed. */
export function joinCourse(via: Via, learnerCode: string, typed: string) {
  return step(via, "join_course", { learner: learnerCode, input: { code: typed } }, () => {
    if (!db().prepare("SELECT 1 FROM learners WHERE code = ?").get(learnerCode)) throw new Refused("That learner code isn't known. Call start_practice to get one.");
    const code = normalJoinCode(typed);
    const r = code.length === JOIN_CODE_LENGTH ? (db().prepare("SELECT * FROM courses WHERE code = ?").get(code) as CourseRow | undefined) : undefined;
    // The same answer for a wrong code and a draft, so codes can't be probed.
    if (!r || r.status !== "published") throw new Refused(`No course has that code. It is ${JOIN_CODE_LENGTH} letters and digits; ask your lecturer to show it again.`);
    const before = db().prepare("SELECT 1 FROM enrollments WHERE learner = ? AND course_id = ?").get(learnerCode, r.id);
    if (!before) db().prepare("INSERT INTO enrollments (learner, course_id, joined_at) VALUES (?, ?, ?)").run(learnerCode, r.id, Date.now());
    return { ...publicCourse(r), alreadyJoined: !!before };
  });
}

/** What a visitor may know about a course from its code alone: that it exists, and what it is called. Only once it is published. */
export function courseByCode(typed: string) {
  const code = normalJoinCode(typed);
  if (code.length !== JOIN_CODE_LENGTH) return null;
  const r = db().prepare("SELECT * FROM courses WHERE code = ? AND status = 'published'").get(code) as CourseRow | undefined;
  return r ? { ...publicCourse(r), joinCode: code } : null;
}

export const enrolledCourseIds = (learnerCode: string) =>
  (db().prepare("SELECT course_id FROM enrollments WHERE learner = ? ORDER BY joined_at").all(learnerCode) as { course_id: string }[]).map((r) => r.course_id);

/**
 * Whether this learner may practice the course. The demo course has no owner and is open to everyone,
 * and so is a published course its lecturer marked as one anyone may try. Any other course needs its
 * join code first. Its lecturer may always try it.
 */
export function allowed(learnerCode: string, courseId: string): boolean {
  const r = courseRow(courseId);
  if (!r) return false;
  if (!r.owner) return true;
  if (userByLearner(learnerCode)?.id === r.owner) return true;
  if (r.status === "published" && (JSON.parse(r.data) as Course).tryable) return true;
  return r.status === "published" && enrolledCourseIds(learnerCode).includes(courseId);
}
