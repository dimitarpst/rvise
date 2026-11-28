import { beforeEach, describe, expect, it } from "vitest";
import { leaks, tooVague } from "./coach";
import { resetDb, db } from "./db";
import { solution, type ExerciseSpec } from "./exercise";
import { degree, loopsAt, withValue } from "./graph";
import { classOverview, getProgress, loadExercise, nextExercise, recentSteps, startPractice, submitFix, submitReflection } from "./service";

process.env.DATABASE_FILE = ":memory:";
process.env.COACH = "off";

const COURSE = "graphs-101";
const specOf = (exerciseId: string) =>
  JSON.parse((db().prepare("SELECT spec FROM exercises WHERE id = ?").get(exerciseId) as { spec: string }).spec) as ExerciseSpec;
const REFLECTION = "The label was wrong because a loop has two ends at its vertex.";

beforeEach(() => resetDb());

describe("the learning loop", () => {
  it("runs challenge, action, feedback, reflection and progress for a correct fix", async () => {
    const { learnerCode } = await startPractice("web", COURSE);
    const ex = await nextExercise("web", learnerCode, COURSE, "degree");
    expect(ex.status).toBe("open");
    expect(JSON.stringify(ex)).not.toContain("planted");

    const fixed = await submitFix("web", ex.exerciseId, learnerCode, solution(specOf(ex.exerciseId)));
    expect(fixed.correct).toBe(true);

    // The next exercise is held back until the reflection is written.
    const held = await nextExercise("web", learnerCode, COURSE);
    expect(held.exerciseId).toBe(ex.exerciseId);
    expect(held.needsReflection).toBe(true);

    const done = await submitReflection("web", ex.exerciseId, learnerCode, REFLECTION);
    expect(done.clearReason).toBe(true);
    expect(done.progress.concepts.find((c) => c.conceptId === "degree")).toMatchObject({ solved: 1, firstTry: 1, fixedButCouldNotSayWhy: 0, level: 3 });
    const next = await nextExercise("web", learnerCode, COURSE);
    expect(next.exerciseId).not.toBe(ex.exerciseId);
    expect(next.concept.conceptId).not.toBe("degree");
  });

  it("answers a misconception differently and builds the next exercise around it", async () => {
    // A learner at level 2 of degrees, where loops appear, whose planted mistake is somewhere other than the loop.
    const reachLoop = async () => {
      const { learnerCode } = await startPractice("web", COURSE);
      const first = await nextExercise("web", learnerCode, COURSE, "degree");
      await submitFix("web", first.exerciseId, learnerCode, solution(specOf(first.exerciseId)));
      await submitReflection("web", first.exerciseId, learnerCode, REFLECTION);
      const ex = await nextExercise("web", learnerCode, COURSE, "degree");
      return { learnerCode, ex, shown: await loadExercise("web", ex.exerciseId) };
    };
    let state = await reachLoop();
    const loopOf = (g: NonNullable<typeof state.shown.graph>) => g.vertices.find((v) => loopsAt(g, v.id) > 0)!;
    while (loopOf(state.shown.graph!).value !== degree(state.shown.graph!, loopOf(state.shown.graph!).id)) state = await reachLoop();
    const { learnerCode } = state;
    let { ex, shown } = state;
    const loopVertex = () => loopOf(shown.graph!);
    // The student "corrects" the loop vertex by counting the loop once.
    const lowered = withValue(shown.graph!, loopVertex().id, degree(shown.graph!, loopVertex().id) - 1);
    const wrong = await submitFix("web", ex.exerciseId, learnerCode, lowered);
    if (wrong.correct) throw new Error("expected a wrong attempt");
    expect(wrong.brokenStep?.number).toBe(3);
    expect(wrong.hint.length).toBeGreaterThan(10);
    expect(JSON.stringify(wrong)).not.toMatch(/secret|planted/);

    await submitFix("web", ex.exerciseId, learnerCode, solution(specOf(ex.exerciseId)));
    const after = await submitReflection("web", ex.exerciseId, learnerCode, REFLECTION);
    expect(after.next.conceptId).toBe("degree");

    ex = await nextExercise("web", learnerCode, COURSE);
    expect(specOf(ex.exerciseId).focus).toBe("loop-counted-once");
    shown = await loadExercise("web", ex.exerciseId);
    expect(shown.graph!.vertices.some((v) => loopsAt(shown.graph!, v.id) > 0)).toBe(true);

    const progress = await getProgress("web", learnerCode, COURSE);
    expect(progress.concepts[0].misconceptions[0]).toMatchObject({ code: "loop-counted-once", times: 1 });
    const klass = await classOverview("web", COURSE);
    expect(klass.concepts[0].misconceptions[0]).toMatchObject({ code: "loop-counted-once", learners: 1 });
    expect(JSON.stringify(klass)).not.toContain(learnerCode);
  });

  it("refuses bad input and logs every step, failures included", async () => {
    const { learnerCode } = await startPractice("web", COURSE);
    const other = await startPractice("web", COURSE);
    const ex = await nextExercise("web", learnerCode, COURSE, "complement");
    await expect(submitFix("web", ex.exerciseId, other.learnerCode, {})).rejects.toThrow(/another learner/);
    await expect(submitFix("web", ex.exerciseId, learnerCode, { nonsense: true })).rejects.toThrow(/valid diagram/);
    await expect(nextExercise("web", "nope-nope-nope", COURSE)).rejects.toThrow(/learner code/);
    const log = recentSteps();
    expect(log.filter((s) => !s.ok).length).toBe(3);
    expect(log.map((s) => s.action)).toContain("submit_fix");
  });
});

describe("the reflection check", () => {
  it("never refuses a reflection, but records one with no reason and brings the idea back once", async () => {
    const { learnerCode } = await startPractice("web", COURSE);
    const ex = await nextExercise("web", learnerCode, COURSE, "degree");
    await submitFix("web", ex.exerciseId, learnerCode, solution(specOf(ex.exerciseId)));
    const empty = "It was just wrong, the label was wrong.";

    // Taken on the first try, labelled, and the level does not go up.
    const done = await submitReflection("web", ex.exerciseId, learnerCode, empty);
    expect(done.clearReason).toBe(false);
    // The rule is stated back, short, without telling them again that they fixed it.
    expect(done.feedback.length).toBeGreaterThan(10);
    expect(done.feedback).not.toMatch(/you fixed|rule that was broken/i);
    expect(done.progress.concepts[0]).toMatchObject({ solved: 1, firstTry: 1, fixedButCouldNotSayWhy: 1, level: 2 });
    expect(done.next.conceptId).toBe("degree");

    // The lecturer sees it as a count, with no learner code.
    const klass = await classOverview("web", COURSE);
    expect(klass.concepts[0].fixedButCouldNotSayWhy).toEqual({ exercises: 1, learners: 1 });
    expect(JSON.stringify(klass)).not.toContain(learnerCode);

    // The same idea comes back once. A second unclear answer does not trap the student there.
    const again = await nextExercise("web", learnerCode, COURSE);
    expect(again.concept.conceptId).toBe("degree");
    await submitFix("web", again.exerciseId, learnerCode, solution(specOf(again.exerciseId)));
    const second = await submitReflection("web", again.exerciseId, learnerCode, empty);
    expect(second.next.conceptId).not.toBe("degree");
  });
  it("tells a reason from filler", () => {
    expect(tooVague("It was wrong because the label was wrong.")).toBe(true);
    expect(tooVague("idk the graph was just bad")).toBe(true);
    expect(tooVague("A loop has two ends at its vertex, so it counts twice.")).toBe(false);
    expect(tooVague("The complement kept a pair that G already joins.")).toBe(false);
  });
});

describe("skipping the reflection", () => {
  it("closes the exercise with no feedback, no level-up and no repeat", async () => {
    const { learnerCode } = await startPractice("web", COURSE);
    const ex = await nextExercise("web", learnerCode, COURSE, "degree");
    await submitFix("web", ex.exerciseId, learnerCode, solution(specOf(ex.exerciseId)));
    expect((await nextExercise("web", learnerCode, COURSE)).needsReflection).toBe(true);

    const skipped = await submitReflection("web", ex.exerciseId, learnerCode, "   ");
    expect(skipped).toMatchObject({ skipped: true, feedback: "" });
    expect(skipped.progress.concepts[0]).toMatchObject({ solved: 1, firstTry: 1, fixedButCouldNotSayWhy: 0, level: 2 });
    expect(skipped.next.conceptId).not.toBe("degree");
    await expect(submitReflection("web", ex.exerciseId, learnerCode, "Now I want to say it.")).rejects.toThrow(/already closed/);

    const next = await nextExercise("web", learnerCode, COURSE);
    expect(next.exerciseId).not.toBe(ex.exerciseId);
    // A skipped reason is not shown to the lecturer as a student's words, and is not counted against anyone.
    const klass = await classOverview("web", COURSE);
    expect(klass.reflections).toEqual([]);
    expect(klass.concepts[0].fixedButCouldNotSayWhy).toEqual({ exercises: 0, learners: 0 });
  });
});

describe("the hint filter", () => {
  it("catches text that names a secret vertex", () => {
    expect(leaks("Look again at vertex 3.", ["3"])).toBe(true);
    expect(leaks("Check the pair 2 and 3.", ["3"])).toBe(true);
    expect(leaks("Is 010 really next to 111?", ["010", "111"])).toBe(true);
    expect(leaks("What about x2?", ["x2"])).toBe(true);
  });
  it("lets through text that names none", () => {
    expect(leaks("A loop has 2 ends, so count it twice.", ["2"])).toBe(false);
    expect(leaks("With 4 players there are 6 games.", ["4"])).toBe(false);
    expect(leaks("Count the positions where the strings differ.", ["010"])).toBe(false);
  });
});
