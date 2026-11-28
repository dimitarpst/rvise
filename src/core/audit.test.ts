import { beforeEach, describe, expect, it } from "vitest";
import { createCourse, guest, joinCourse, publishCourse, saveCourse } from "./accounts";
import { demoCourse } from "./course";
import { db, resetDb } from "./db";
import { solution, type ExerciseSpec } from "./exercise";
import { removeConcept } from "./lecture";
import { getProgress, nextExercise, startPractice, submitFix, submitReflection } from "./service";

process.env.DATABASE_FILE = ":memory:";
process.env.COACH = "off";

const COURSE = demoCourse.id;
const [FIRST, SECOND] = demoCourse.concepts.map((k) => k.id);
const specOf = (exerciseId: string) => JSON.parse((db().prepare("SELECT spec FROM exercises WHERE id = ?").get(exerciseId) as { spec: string }).spec) as ExerciseSpec;

beforeEach(() => resetDb());

describe("asking for a concept by name", () => {
  it("opens that concept and sets an open exercise on another one aside", async () => {
    const { learnerCode } = await startPractice("web", COURSE);
    const open = await nextExercise("web", learnerCode, COURSE, FIRST);
    const asked = await nextExercise("web", learnerCode, COURSE, SECOND);
    expect(asked.concept.conceptId).toBe(SECOND);
    expect(asked.exerciseId).not.toBe(open.exerciseId);
    // With nothing asked for, and for the same concept, the open one is picked up again.
    expect((await nextExercise("web", learnerCode, COURSE)).exerciseId).toBe(asked.exerciseId);
    expect((await nextExercise("web", learnerCode, COURSE, SECOND)).exerciseId).toBe(asked.exerciseId);
  });

  it("still wants the reason for a solved exercise first", async () => {
    const { learnerCode } = await startPractice("web", COURSE);
    const ex = await nextExercise("web", learnerCode, COURSE, FIRST);
    await submitFix("web", ex.exerciseId, learnerCode, solution(specOf(ex.exerciseId)));
    expect(await nextExercise("web", learnerCode, COURSE, SECOND)).toMatchObject({ exerciseId: ex.exerciseId, needsReflection: true });
  });
});

describe("mastery", () => {
  it("counts a fix without a reason half", async () => {
    const { learnerCode } = await startPractice("web", COURSE);
    for (const why of ["I don't know", "A loop is counted twice in the degree of its vertex, not once"]) {
      const ex = await nextExercise("web", learnerCode, COURSE, FIRST);
      await submitFix("web", ex.exerciseId, learnerCode, solution(specOf(ex.exerciseId)));
      await submitReflection("web", ex.exerciseId, learnerCode, why);
    }
    const k = (await getProgress("web", learnerCode, COURSE)).concepts.find((x) => x.conceptId === FIRST)!;
    expect(k).toMatchObject({ solved: 2, firstTry: 2, fixedButCouldNotSayWhy: 1, mastery: 0.5 });
  });
});

describe("a lecturer changing a course students are in", () => {
  async function published() {
    const lecturer = await guest("web", "lecturer");
    const made = await createCourse("web", lecturer.id, "Graphs");
    await saveCourse("web", lecturer.id, made.courseId, { lecture: "Week 1", concepts: demoCourse.concepts.slice(0, 2) });
    const course = await publishCourse("web", lecturer.id, made.courseId);
    const student = await guest("web", "student");
    await joinCourse("web", student.learner, course.joinCode);
    return { lecturer, courseId: made.courseId, learner: student.learner };
  }

  it("hands out another exercise when the open one's concept was taken out", async () => {
    const { lecturer, courseId, learner } = await published();
    const open = await nextExercise("web", learner, courseId, FIRST);
    await removeConcept("web", lecturer.id, courseId, FIRST);
    const next = await nextExercise("web", learner, courseId);
    expect(next.exerciseId).not.toBe(open.exerciseId);
    expect(next.concept.conceptId).toBe(SECOND);
  });

  it("keeps the last concept of a published course", async () => {
    const { lecturer, courseId, learner } = await published();
    await removeConcept("web", lecturer.id, courseId, FIRST);
    await expect(removeConcept("web", lecturer.id, courseId, SECOND)).rejects.toThrow(/at least one concept/);
    expect((await nextExercise("web", learner, courseId)).concept.conceptId).toBe(SECOND);
  });
});
