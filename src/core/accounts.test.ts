import { beforeEach, describe, expect, it } from "vitest";
import {
  courseByCode, coursesTaught, createCourse, deleteCourse, emailSignIn, guest, joinCourse, JOIN_CODE_LENGTH, newCodeForCourse, owns, publishCourse, saveCourse, setRole, signIn, userByLearner,
} from "./accounts";
import { demoCourse } from "./course";
import { db, resetDb } from "./db";
import { lectureFiles, storeSlides } from "./lecture";
import { classOverview, defaultCourse, getProgress, listCourses, loadExercise, nextExercise, startPractice, submitFix } from "./service";

process.env.DATABASE_FILE = ":memory:";
process.env.COACH = "off";

beforeEach(() => resetDb());

const concepts = demoCourse.concepts.slice(0, 2);
/** A lecturer with one published course. */
async function teaching() {
  const lecturer = await guest("web", "lecturer");
  const made = await createCourse("web", lecturer.id, "Algorithms and Data Structures");
  await saveCourse("web", lecturer.id, made.courseId, { lecture: "Week 1", concepts });
  const course = await publishCourse("web", lecturer.id, made.courseId);
  return { lecturer, course };
}

describe("accounts", () => {
  it("makes one account per email and keeps it on the next sign-in", async () => {
    const first = await signIn("web", { email: "Ada@Example.org", name: "Ada" });
    const again = await signIn("web", { email: " ada@example.org " });
    expect(again.id).toBe(first.id);
    expect(first).toMatchObject({ email: "ada@example.org", name: "Ada", role: null });
    await expect(signIn("web", { email: "not an email" })).rejects.toThrow(/email/);
  });

  it("keeps a role once chosen and tells a student from a lecturer", async () => {
    const user = await signIn("web", { email: "ada@example.org" });
    expect((await setRole("web", user.id, "lecturer")).role).toBe("lecturer");
    await expect(setRole("web", user.id, "admin" as never)).rejects.toThrow();
    const student = await guest("web", "student");
    await expect(createCourse("web", student.id, "My own course")).rejects.toThrow(/lecturer/);
  });

  it("keeps the progress of someone who practiced before signing in", async () => {
    const { learnerCode } = await startPractice("web", demoCourse.id);
    const user = await signIn("web", { email: "ada@example.org", adoptLearner: learnerCode });
    expect(user.learner).toBe(learnerCode);
    // A code that already belongs to an account is never handed to a second one.
    const other = await signIn("web", { email: "bob@example.org", adoptLearner: learnerCode });
    expect(other.learner).not.toBe(learnerCode);
    expect(userByLearner(learnerCode)?.id).toBe(user.id);
  });
});

describe("course access codes", () => {
  it("gives every course a six-character code with no look-alike characters", async () => {
    const lecturer = await guest("web", "lecturer");
    const codes = new Set<string>();
    for (let i = 0; i < 40; i++) codes.add((await createCourse("web", lecturer.id, `Course ${i}`)).joinCode);
    expect(codes.size).toBe(40);
    for (const code of codes) expect(code).toMatch(new RegExp(`^[A-HJ-NP-Z2-9]{${JOIN_CODE_LENGTH}}$`));
  });

  it("lets a student in with the code, however they type it, and only once", async () => {
    const { lecturer, course } = await teaching();
    const student = await guest("web", "student");
    await expect(nextExercise("web", student.learner, course.courseId)).rejects.toThrow(/join/i);

    const typed = ` ${course.joinCode.slice(0, 3).toLowerCase()}-${course.joinCode.slice(3).toLowerCase()} `;
    expect(await joinCourse("web", student.learner, typed)).toMatchObject({ courseId: course.courseId, alreadyJoined: false });
    expect((await joinCourse("web", student.learner, course.joinCode)).alreadyJoined).toBe(true);
    expect(coursesTaught(lecturer.id)[0].students).toBe(1);

    const ex = await nextExercise("web", student.learner, course.courseId);
    expect(concepts.map((c) => c.id)).toContain(ex.concept.conceptId);
    expect((await listCourses("web", student.learner)).map((c) => c.courseId)).toEqual([demoCourse.id, course.courseId]);
  });

  it("refuses a wrong code and a draft course with the same message", async () => {
    const lecturer = await guest("web", "lecturer");
    const draft = await createCourse("web", lecturer.id, "Not ready yet");
    const student = await guest("web", "student");
    const wrong = await joinCourse("web", student.learner, "ZZZZZZ").catch((e: Error) => e.message);
    const early = await joinCourse("web", student.learner, draft.joinCode).catch((e: Error) => e.message);
    expect(wrong).toMatch(/No course has that code/);
    expect(early).toBe(wrong);
    await expect(joinCourse("web", "nope-nope-nope", draft.joinCode)).rejects.toThrow(/learner code/);
    await expect(publishCourse("web", lecturer.id, draft.courseId)).rejects.toThrow(/at least one concept/);
  });

  it("tells a visitor a course's name from its code only once it is published", async () => {
    const lecturer = await guest("web", "lecturer");
    const draft = await createCourse("web", lecturer.id, "Not ready yet");
    expect(courseByCode(draft.joinCode)).toBeNull();
    const { course } = await teaching();
    expect(courseByCode(` ${course.joinCode.toLowerCase()} `)).toMatchObject({ courseId: course.courseId, title: "Algorithms and Data Structures", concepts: 2 });
    expect(JSON.stringify(courseByCode(course.joinCode))).not.toContain("statements");
    expect(courseByCode("ZZZZZZ")).toBeNull();
    expect(courseByCode("")).toBeNull();
  });

  it("keeps students in when the lecturer makes a new code, and shuts the old one", async () => {
    const { lecturer, course } = await teaching();
    const early = await guest("web", "student");
    await joinCourse("web", early.learner, course.joinCode);
    const fresh = await newCodeForCourse("web", lecturer.id, course.courseId);
    expect(fresh.joinCode).not.toBe(course.joinCode);
    const late = await guest("web", "student");
    await expect(joinCourse("web", late.learner, course.joinCode)).rejects.toThrow(/No course/);
    await joinCourse("web", late.learner, fresh.joinCode);
    await expect(getProgress("web", early.learner, course.courseId)).resolves.toBeTruthy();
  });

  it("hides a course from everyone who hasn't joined it", async () => {
    const { lecturer, course } = await teaching();
    const outsider = await guest("web", "student");
    expect((await listCourses("web")).map((c) => c.courseId)).toEqual([demoCourse.id]);
    expect((await listCourses("web", outsider.learner)).map((c) => c.courseId)).toEqual([demoCourse.id]);
    expect((await listCourses("web", lecturer.learner)).map((c) => c.courseId)).toContain(course.courseId);
    await expect(startPractice("web", course.courseId, outsider.learner)).rejects.toThrow(/join/i);
    await expect(startPractice("web", course.courseId)).rejects.toThrow(/join/i);
    // The lecturer can try their own course without joining it.
    await expect(nextExercise("web", lecturer.learner, course.courseId)).resolves.toBeTruthy();
  });

  it("stops students practicing while a course is unpublished again", async () => {
    const { lecturer, course } = await teaching();
    const student = await guest("web", "student");
    await joinCourse("web", student.learner, course.joinCode);
    await publishCourse("web", lecturer.id, course.courseId, false);
    await expect(nextExercise("web", student.learner, course.courseId)).rejects.toThrow(/join/i);
  });
});

describe("who sees the class", () => {
  it("shows a course's class view to its lecturer only, and the demo course to anyone", async () => {
    const { lecturer, course } = await teaching();
    const student = await guest("web", "student");
    const other = await guest("web", "lecturer");
    await joinCourse("web", student.learner, course.joinCode);
    await expect(classOverview("web", course.courseId)).rejects.toThrow(/Only the lecturer/);
    await expect(classOverview("web", course.courseId, student.learner)).rejects.toThrow(/Only the lecturer/);
    await expect(classOverview("web", course.courseId, other.learner)).rejects.toThrow(/Only the lecturer/);
    const view = await classOverview("web", course.courseId, lecturer.learner);
    expect(view.title).toBe("Algorithms and Data Structures");
    await expect(classOverview("web", demoCourse.id)).resolves.toBeTruthy();
  });

  it("lets only the owner change or delete a course", async () => {
    const { lecturer, course } = await teaching();
    const other = await guest("web", "lecturer");
    const student = await guest("web", "student");
    await expect(saveCourse("web", other.id, course.courseId, { title: "Mine now" })).rejects.toThrow(/your courses/);
    await expect(publishCourse("web", other.id, course.courseId, false)).rejects.toThrow(/your courses/);
    await expect(newCodeForCourse("web", other.id, course.courseId)).rejects.toThrow(/your courses/);
    await expect(deleteCourse("web", other.id, course.courseId)).rejects.toThrow(/your courses/);
    await expect(deleteCourse("web", student.id, course.courseId)).rejects.toThrow(/your courses/);
    await expect(deleteCourse("web", lecturer.id, demoCourse.id)).rejects.toThrow(/your courses/);
  });

  it("lets a lecturer delete a draft course", async () => {
    const lecturer = await guest("web", "lecturer");
    const draft = await createCourse("web", lecturer.id, "Temporary Draft");
    expect(owns(lecturer.id, draft.courseId)).toBe(true);
    expect(coursesTaught(lecturer.id).map((c) => c.courseId)).toEqual([draft.courseId]);

    const removed = await deleteCourse("web", lecturer.id, draft.courseId);
    expect(removed).toEqual({ courseId: draft.courseId, title: "Temporary Draft" });
    expect(owns(lecturer.id, draft.courseId)).toBe(false);
    expect(coursesTaught(lecturer.id)).toEqual([]);
    await expect(deleteCourse("web", lecturer.id, draft.courseId)).rejects.toThrow(/your courses/);
  });

  it("deletes a published course together with its slides, enrollments, exercises, and attempts", async () => {
    const { lecturer, course } = await teaching();
    storeSlides(course.courseId, "Week 1", ["Slide one about graphs and degrees", "Slide two about complements"]);
    const student = await guest("web", "student");
    await joinCourse("web", student.learner, course.joinCode);
    const ex = await nextExercise("web", student.learner, course.courseId);
    const loaded = await loadExercise("web", ex.exerciseId);
    await submitFix("web", ex.exerciseId, student.learner, loaded.graph);

    expect(lectureFiles(course.courseId)).toHaveLength(1);
    expect((db().prepare("SELECT COUNT(*) AS n FROM attempts WHERE exercise_id = ?").get(ex.exerciseId) as { n: number }).n).toBe(1);

    await deleteCourse("web", lecturer.id, course.courseId);

    expect(coursesTaught(lecturer.id)).toEqual([]);
    expect(courseByCode(course.joinCode)).toBeNull();
    expect(lectureFiles(course.courseId)).toEqual([]);
    expect((db().prepare("SELECT COUNT(*) AS n FROM slides_search WHERE course_id = ?").get(course.courseId) as { n: number }).n).toBe(0);
    expect((db().prepare("SELECT COUNT(*) AS n FROM enrollments WHERE course_id = ?").get(course.courseId) as { n: number }).n).toBe(0);
    expect((db().prepare("SELECT COUNT(*) AS n FROM exercises WHERE course_id = ?").get(course.courseId) as { n: number }).n).toBe(0);
    expect((db().prepare("SELECT COUNT(*) AS n FROM attempts WHERE exercise_id = ?").get(ex.exerciseId) as { n: number }).n).toBe(0);
    expect((await listCourses("web", student.learner)).map((c) => c.courseId)).toEqual([demoCourse.id]);
    expect(defaultCourse(student.learner)).toBe(demoCourse.id);
  });
});

describe("open courses", () => {
  it("makes the open course loaded last the default, and still lists the older one", async () => {
    expect(defaultCourse()).toBe(demoCourse.id);
    db().prepare("INSERT INTO courses (id, title, data, status) VALUES ('newer', 'Newer open course', ?, 'published')")
      .run(JSON.stringify({ id: "newer", title: "Newer open course", lecture: "2 lectures", concepts: [{ ...demoCourse.concepts[0], file: "Week 1" }] }));
    expect(defaultCourse()).toBe("newer");
    expect((await listCourses("web")).map((c) => c.courseId)).toEqual(["newer", demoCourse.id]);
    // A student keeps going where they last practiced, whatever the default is.
    const { learnerCode } = await startPractice("web", demoCourse.id);
    await nextExercise("web", learnerCode, demoCourse.id);
    expect(defaultCourse(learnerCode)).toBe(demoCourse.id);
    // With several lecture files, the source names the file the concept is in.
    const fresh = await startPractice("web", "newer");
    expect((await nextExercise("web", fresh.learnerCode, "newer")).concept.source).toBe("Week 1, slides 5 to 7");
  });
});

describe("email accounts", () => {
  it("makes the account the first time and asks for the same password after that", async () => {
    const made = await emailSignIn("web", { email: "Ada@Example.org", password: "correct horse" });
    expect(made).toMatchObject({ email: "ada@example.org", name: "ada", role: null });
    expect((await emailSignIn("web", { email: " ada@example.org ", password: "correct horse" })).id).toBe(made.id);
    await expect(emailSignIn("web", { email: "ada@example.org", password: "another one" })).rejects.toThrow(/doesn't match/);
  });

  it("refuses what isn't an address or is too short a password, and keeps no password in the user row or the log", async () => {
    await expect(emailSignIn("web", { email: "ada", password: "correct horse" })).rejects.toThrow(/email/);
    await expect(emailSignIn("web", { email: "ada@example.org", password: "short" })).rejects.toThrow(/at least 8/);
    const made = await emailSignIn("web", { email: "ada@example.org", password: "correct horse" });
    expect(JSON.stringify(made)).not.toContain("correct horse");
    expect(Object.keys(made)).not.toContain("password");
    const logged = db().prepare("SELECT input, output FROM steps WHERE action = 'sign_in_email'").all() as { input: string | null; output: string | null }[];
    expect(JSON.stringify(logged)).not.toContain("correct horse");
  });

  it("leaves a Google account to Google, and hands an address to its owner when they prove it", async () => {
    const google = await signIn("web", { email: "grace@example.org" });
    await expect(emailSignIn("web", { email: "grace@example.org", password: "correct horse" })).rejects.toThrow(/Google/);
    // Someone makes an account for an address that isn't theirs; then the owner signs in with Google.
    const squatted = await emailSignIn("web", { email: "linus@example.org", password: "not the owner" });
    expect((await signIn("web", { email: "linus@example.org" })).id).toBe(squatted.id);
    await expect(emailSignIn("web", { email: "linus@example.org", password: "not the owner" })).rejects.toThrow(/Google/);
    expect(google.email).toBe("grace@example.org");
  });
});
