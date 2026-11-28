import { beforeEach, describe, expect, it } from "vitest";
import { garbled, leaks, pointsAtGap, withoutGapTalk, readVerdict, saysDontKnow, tooVague } from "./coach";
import { resetDb, db } from "./db";
import { solution, type ExerciseSpec } from "./exercise";
import { degree, loopsAt, withValue } from "./graph";
import { createCourse, guest, publishCourse, saveCourse } from "./accounts";
import { demoCourse } from "./course";
import { classOverview, getProgress, leftOut, listCourses, loadExercise, nextExercise, recentSteps, startPractice, studentOverview, submitFix, submitReflection, topics } from "./service";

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
  it("keeps a sentence with no reason in it as a wrong reason, and brings the idea back once", async () => {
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
    // Not straight away: another concept comes first.
    expect(done.next.conceptId).not.toBe("degree");

    // The lecturer sees it as a count, with no learner code.
    const klass = await classOverview("web", COURSE);
    expect(klass.concepts[0].fixedButCouldNotSayWhy).toEqual({ exercises: 1, learners: 1 });
    expect(JSON.stringify(klass)).not.toContain(learnerCode);

    // Something else in between, with a good reason, and then the same idea comes back, once.
    const between = await nextExercise("web", learnerCode, COURSE);
    expect(between.concept.conceptId).not.toBe("degree");
    await submitFix("web", between.exerciseId, learnerCode, solution(specOf(between.exerciseId)));
    expect((await submitReflection("web", between.exerciseId, learnerCode, REFLECTION)).next.conceptId).toBe("degree");
    const again = await nextExercise("web", learnerCode, COURSE);
    expect(again.concept.conceptId).toBe("degree");
    expect(again.why).toMatch(/once more/);
    // A second weak answer does not trap the student there: no third round of it.
    await submitFix("web", again.exerciseId, learnerCode, solution(specOf(again.exerciseId)));
    const second = await submitReflection("web", again.exerciseId, learnerCode, empty);
    expect(second.next.conceptId).not.toBe("degree");
    const after = await nextExercise("web", learnerCode, COURSE);
    await submitFix("web", after.exerciseId, learnerCode, solution(specOf(after.exerciseId)));
    expect((await submitReflection("web", after.exerciseId, learnerCode, REFLECTION)).next.conceptId).not.toBe("degree");
  });
  it("tells a reason from filler", () => {
    expect(tooVague("It was wrong because the label was wrong.")).toBe(true);
    expect(tooVague("idk the graph was just bad")).toBe(true);
    expect(tooVague("A loop has two ends at its vertex, so it counts twice.")).toBe(false);
    expect(tooVague("The complement kept a pair that G already joins.")).toBe(false);
  });
});

describe("judging the reason", () => {
  const solved = async () => {
    const { learnerCode } = await startPractice("web", COURSE);
    const ex = await nextExercise("web", learnerCode, COURSE, "degree");
    await submitFix("web", ex.exerciseId, learnerCode, solution(specOf(ex.exerciseId)));
    return { learnerCode, ex };
  };

  it("sends gibberish and silence back, and stores nothing until there is a real answer", async () => {
    const { learnerCode, ex } = await solved();
    for (const junk of ["", "   ", "aaa", "AAAAAAAAAAAAAAAA", "....", "sdf", "x", "zzzzzz zzzz", "?!?!"]) {
      await expect(submitReflection("web", ex.exerciseId, learnerCode, junk), junk).rejects.toThrow(/I don't know/);
    }
    // Still open: the next exercise is held back, and nothing reached the lecturer.
    const held = await nextExercise("web", learnerCode, COURSE);
    expect(held).toMatchObject({ exerciseId: ex.exerciseId, needsReflection: true });
    expect((await classOverview("web", COURSE)).reflections).toEqual([]);
    expect(recentSteps().filter((s) => s.action === "submit_reflection" && !s.ok).length).toBe(9);
    // A real answer after that is taken.
    expect((await submitReflection("web", ex.exerciseId, learnerCode, REFLECTION)).verdict).toBe("yes");
  });

  it("accepts an honest I don't know, records it as that, and brings the idea back once", async () => {
    for (const honest of ["idk", "I don't know", "i dont know why", "no idea", "Not sure.", "dunno tbh"]) {
      const { learnerCode, ex } = await solved();
      const done = await submitReflection("web", ex.exerciseId, learnerCode, honest);
      expect(done, honest).toMatchObject({ verdict: "idk", clearReason: false });
      expect(done.feedback.length).toBeGreaterThan(10);
      expect(done.next.conceptId).not.toBe("degree");
      expect(done.progress.concepts[0]).toMatchObject({ solved: 1, level: 2 });
    }
    const klass = await classOverview("web", COURSE);
    expect(klass.concepts[0].reasons).toEqual({ explained: 0, partly: 0, wrongReason: 0, didNotKnow: 6 });
    expect(klass.concepts[0].fixedButCouldNotSayWhy).toEqual({ exercises: 6, learners: 6 });
  });

  it("counts a right reason, a wrong one and an I don't know separately for the lecturer", async () => {
    const answers: [string, string][] = [[REFLECTION, "yes"], ["It was just wrong, the label was wrong.", "no"], ["idk", "idk"], [REFLECTION, "yes"]];
    for (const [text, verdict] of answers) {
      const { learnerCode, ex } = await solved();
      expect((await submitReflection("web", ex.exerciseId, learnerCode, text)).verdict).toBe(verdict);
    }
    const klass = await classOverview("web", COURSE);
    expect(klass.concepts[0].reasons).toEqual({ explained: 2, partly: 0, wrongReason: 1, didNotKnow: 1 });
    expect(JSON.stringify(klass.concepts[0].reasons)).not.toMatch(/[a-z0-9]{4}-[a-z0-9]{4}-[a-z0-9]{4}/);
  });

  it("tells gibberish and I don't know from a sentence", () => {
    for (const junk of ["aaa", "AAAAAAAAAAAAAAAA", "....", "sdf", "x", "bbbb cccc", "!!", "12"]) expect(garbled(junk), junk).toBe(true);
    for (const real of ["idk", "a loop counts twice", "It was wrong", "no idea", "Weil die Schleife doppelt zählt", "не знам", "ok so the edge"]) expect(garbled(real), real).toBe(false);
    for (const honest of ["idk", "IDK.", "I don't know", "i dont know", "I do not know why", "no idea", "not sure", "I'm not sure", "dunno", "keine ahnung", "i really don't know"]) expect(saysDontKnow(honest), honest).toBe(true);
    for (const other of ["I don't know why the loop would count once when it has two ends at the vertex", "I know", "the label did not know", "not sure but a loop has two ends so it counts twice"]) expect(saysDontKnow(other), other).toBe(false);
  });

  it("reads the model's verdict word and the sentence after it", () => {
    expect(readVerdict("YES\nA loop has two ends, so it counts twice.")).toEqual({ verdict: "yes", feedback: "A loop has two ends, so it counts twice." });
    expect(readVerdict("  MAYBE: You have the loop, but not why it counts twice.")).toEqual({ verdict: "maybe", feedback: "You have the loop, but not why it counts twice." });
    expect(readVerdict("NO\nA loop counts twice.")?.verdict).toBe("no");
    expect(readVerdict("IDK\nA loop counts twice.")?.verdict).toBe("idk");
    expect(readVerdict("GARBLED")).toEqual({ verdict: "garbled", feedback: "" });
    expect(readVerdict("I think the student is right.")).toBeNull();
    expect(readVerdict(null)).toBeNull();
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

describe("topics anyone may try", () => {
  /** A lecturer's published course with two concepts, the first of which opens on a named exercise. */
  async function topic(tryable: boolean) {
    const lecturer = await guest("web", "lecturer");
    const made = await createCourse("web", lecturer.id, "Everyday Maths");
    const concepts = [{ ...demoCourse.concepts[0], firstSeed: 7 }, demoCourse.concepts[1]];
    await saveCourse("web", lecturer.id, made.courseId, { lecture: "Week 1", concepts, tryable });
    await publishCourse("web", lecturer.id, made.courseId);
    return made.courseId;
  }

  it("lets a learner without the code practice a tryable course, and no other", async () => {
    const open = await topic(true);
    const closed = await topic(false);
    const { learnerCode } = await startPractice("web", demoCourse.id);
    expect((await nextExercise("web", learnerCode, open)).courseId).toBe(open);
    await expect(nextExercise("web", learnerCode, closed)).rejects.toThrow(/haven't joined/);
    expect((await topics("web")).map((t) => t.courseId).sort()).toEqual([demoCourse.id, open].sort());
  });

  it("opens a concept on the exercise it names, the same for everyone", async () => {
    const id = await topic(true);
    const specs = [];
    for (let i = 0; i < 2; i++) {
      const { learnerCode } = await startPractice("web", demoCourse.id);
      const made = await nextExercise("web", learnerCode, id);
      specs.push((db().prepare("SELECT spec FROM exercises WHERE id = ?").get(made.exerciseId) as { spec: string }).spec);
    }
    expect(JSON.parse(specs[0]).seed).toBe(7);
    expect(specs[1]).toBe(specs[0]);
  });

  it("lists a course as the student's own only once they joined or practiced it", async () => {
    const id = await topic(true);
    const student = await guest("web", "student");
    expect((await studentOverview("web", student.learner)).courses).toEqual([]);
    expect((await listCourses("web", student.learner)).find((c) => c.courseId === id)).toMatchObject({ joined: false });
    await nextExercise("web", student.learner, id);
    expect((await studentOverview("web", student.learner)).courses.map((c) => c.courseId)).toEqual([id]);
  });
});

describe("the lecture with the passage in question left out", () => {
  const pages = [{ slide: 2, text: "The Sun is a star. Eight planets orbit it. In order from the Sun: Mercury, Venus, Earth, Mars. Earth is the third planet from the Sun. Jupiter is the largest planet." }];

  it("drops every sentence that holds a key and keeps the rest word for word", () => {
    const [page] = leftOut(pages, ["third"]);
    expect(page.text).toBe("The Sun is a star. Eight planets orbit it. In order from the Sun: Mercury, Venus, Earth, Mars. […] Jupiter is the largest planet.");
  });

  it("matches whole words only, and takes a number with its decimals", () => {
    expect(leftOut([{ slide: 4, text: "Mercury: 4900. Venus: 12100. Mars: 6800. Mars is about half as wide as Earth." }], ["Mars"])[0].text).toBe("Mercury: 4900. Venus: 12100. […]");
    expect(leftOut([{ slide: 2, text: "Asia: 44.6. Africa: 30.4. Europe: 10.2." }], ["Africa"])[0].text).toBe("Asia: 44.6. […] Europe: 10.2.");
    expect(leftOut(pages, ["art"])[0].text).toBe(pages[0].text);
  });
});

describe("an answer that says what was kept from it", () => {
  it("is caught, and an ordinary answer from the slide is not", () => {
    expect(pointsAtGap("The Mercury entry is hidden from me, so I can't say what it should show.")).toBe(true);
    expect(pointsAtGap("I can't give you the list, since the names of the giant planets aren't in the slide text I have.")).toBe(true);
    expect(pointsAtGap("The Mercury entry is hidden from me.", ["Venus"])).toBe(false);
    expect(pointsAtGap('On slide 2 the lecture says "Eight planets orbit it", so Pluto is not counted.')).toBe(false);
    expect(pointsAtGap("I can't help with that one without giving the exercise away.")).toBe(false);
  });
});

it("catches an answer that speaks of the text it has", () => {
  expect(pointsAtGap("The lecture text I have doesn't name Venus anywhere, so I can't tell you.")).toBe(true);
  expect(pointsAtGap("Pluto isn't mentioned on slide 2.")).toBe(false);
});

it("takes only the sentence about the gap out of an answer and keeps what the slide says", () => {
  const answer = "The lecture text I have doesn't say anything about the Moon, so I can't help with that one without giving the exercise away. What I can say is that slide 2 lists the order from the Sun as Mercury, Venus, Earth, Mars.";
  expect(withoutGapTalk(answer)).toBe("Slide 2 lists the order from the Sun as Mercury, Venus, Earth, Mars.");
  expect(withoutGapTalk("The Mercury entry is hidden from me.")).toBe("");
  expect(withoutGapTalk('On slide 2 it says "Eight planets orbit it".')).toBe('On slide 2 it says "Eight planets orbit it".');
});
