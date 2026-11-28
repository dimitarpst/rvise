import { beforeEach, describe, expect, it } from "vitest";
import { createCourse, guest, joinCourse, publishCourse, saveCourse } from "./accounts";
import type { Concept, Statement } from "./course";
import { db, resetDb } from "./db";
import { addLecture, conceptsFrom, excerpts, groundedIn, lectureFiles, proposeConcepts, removeLecture, searchLecture } from "./lecture";
import { closest, overlap, quoteFrom } from "./coach";
import { classOverview, exerciseContext, getProgress, loadExercise, nextExercise, submitFix, submitReflection } from "./service";
import { buildStatements, MIN_STATEMENTS } from "./statement";

process.env.DATABASE_FILE = ":memory:";
process.env.COACH = "off";

beforeEach(() => resetDb());

// A small lecture on sorting, one string per slide.
const PAGES = [
  "Sorting algorithms. Week 3 of Algorithms and Data Structures.",
  "Merge sort splits the array into two halves, sorts each half recursively and merges the two sorted halves. The running time of merge sort is O(n log n) in the worst case.",
  "Merge sort is a stable sorting algorithm: equal elements keep their original order. Merge sort needs O(n) extra memory for the merge step.",
  "Quicksort picks a pivot and partitions the array around the pivot. The worst case running time of quicksort is O(n squared), which happens when the pivot is always the smallest element.",
  "The average running time of quicksort is O(n log n). Quicksort sorts in place and is not a stable sorting algorithm.",
  "A comparison sort needs at least n log n comparisons in the worst case. Counting sort is not a comparison sort and runs in linear time for small integer keys.",
];

const statement = (slide: number, right: string, wrong: string): Omit<Statement, "id"> => ({ slide, right, wrong, why: "The lecture says otherwise." });
const MERGE = [
  statement(2, "The running time of merge sort is O(n log n) in the worst case.", "The running time of merge sort is O(n squared) in the worst case."),
  statement(2, "Merge sort splits the array into two halves and sorts each half recursively.", "Merge sort splits the array into three halves and sorts each half recursively."),
  statement(3, "Merge sort is a stable sorting algorithm.", "Merge sort is not a stable sorting algorithm."),
  statement(3, "Merge sort needs O(n) extra memory for the merge step.", "Merge sort needs O(1) extra memory for the merge step."),
];
const proposal = (extra: object[] = []) =>
  JSON.stringify({ concepts: [{ title: "Merge sort", summary: "Merge sort splits, sorts and merges in O(n log n).", from: 2, to: 3, kind: "statement", statements: MERGE }, ...extra] });

/** A published course with one statement concept, a lecturer and a student who joined. */
async function course() {
  const lecturer = await guest("web", "lecturer");
  const made = await createCourse("web", lecturer.id, "Algorithms");
  await addLecture("web", lecturer.id, made.courseId, "week3.pdf", PAGES);
  const { concepts } = conceptsFrom(proposal(), PAGES, "week3");
  await saveCourse("web", lecturer.id, made.courseId, { concepts });
  const published = await publishCourse("web", lecturer.id, made.courseId);
  const student = await guest("web", "student");
  await joinCourse("web", student.learner, published.joinCode);
  return { lecturer, student, courseId: made.courseId, concept: concepts[0] };
}
const plantedOf = (exerciseId: string) =>
  JSON.parse((db().prepare("SELECT planted FROM exercises WHERE id = ?").get(exerciseId) as { planted: string }).planted) as Statement;

describe("reading the model's proposal", () => {
  it("keeps a concept whose sentences are on its slides", () => {
    const { concepts, dropped } = conceptsFrom(`Here you go:\n${proposal()}\nDone.`, PAGES, "week3");
    expect(dropped).toEqual([]);
    expect(concepts).toHaveLength(1);
    expect(concepts[0]).toMatchObject({ id: "merge-sort", template: "statement", source: "slides 2 to 3", file: "week3", from: 2, to: 3 });
    expect(concepts[0].statements).toHaveLength(4);
    expect(new Set(concepts[0].statements!.map((s) => s.id)).size).toBe(4);
  });

  it("drops a sentence the slide doesn't contain, and one whose changed version isn't changed", () => {
    const made = [
      ...MERGE,
      statement(2, "Merge sort was invented by John von Neumann in 1945 at Princeton.", "Merge sort was invented by John von Neumann in 1955 at Princeton."),
      statement(3, "Equal elements keep their original order in merge sort.", "Equal elements keep their original order in merge sort."),
    ];
    const { concepts, dropped } = conceptsFrom(JSON.stringify({ concepts: [{ title: "Merge sort", summary: "Splits, sorts and merges.", from: 2, to: 3, kind: "statement", statements: made }] }), PAGES, "week3");
    expect(concepts[0].statements).toHaveLength(4);
    expect(dropped.join(" ")).toMatch(/can't be found on the slide/);
    expect(dropped.join(" ")).toMatch(/same as the original/);
  });

  it("drops a concept with too few usable sentences, or on slides that don't exist", () => {
    const thin = { title: "Heaps", summary: "A heap is a tree with the heap property.", from: 4, to: 5, kind: "statement", statements: MERGE.slice(0, MIN_STATEMENTS - 1) };
    const beyond = { title: "Radix sort", summary: "Radix sort works digit by digit.", from: 40, to: 41, kind: "statement", statements: MERGE };
    const { concepts, dropped } = conceptsFrom(proposal([thin, beyond]), PAGES, "week3");
    expect(concepts.map((c) => c.title)).toEqual(["Merge sort"]);
    expect(dropped.some((d) => /Heaps.*fewer than/.test(d))).toBe(true);
    expect(dropped.some((d) => /Radix sort.*don't exist/.test(d))).toBe(true);
  });

  it("gives a diagram concept its diagram exercise, once, and never reuses a concept id", () => {
    const degree = { title: "Merge sort", summary: "The degree of a vertex counts edge ends.", from: 1, to: 1, kind: "degree", statements: [] };
    const { concepts } = conceptsFrom(proposal([degree, { ...degree, title: "Degrees again" }]), PAGES, "week3", ["merge-sort"]);
    expect(concepts.map((c) => [c.id, c.template])).toEqual([["merge-sort-2", "statement"], ["merge-sort-3", "degree"]]);
  });

  it("refuses text that isn't a proposal", () => {
    expect(() => conceptsFrom("Sorry, I can't help with that.", PAGES, "week3")).toThrow(/couldn't be turned into concepts/);
    expect(() => conceptsFrom('{"concepts": "none"}', PAGES, "week3")).toThrow();
  });

  it("measures how much of a sentence is in the lecture", () => {
    expect(groundedIn("Merge sort is a stable sorting algorithm.", PAGES[2])).toBe(1);
    expect(groundedIn("Bubble sort repeatedly swaps adjacent elements.", PAGES[2])).toBeLessThan(0.5);
    expect(groundedIn("", PAGES[2])).toBe(0);
  });
});

describe("lecture files", () => {
  it("stores a lecture slide by slide and hands back the slides of a concept", async () => {
    const { courseId, concept } = await course();
    expect(lectureFiles(courseId)).toMatchObject([{ file: "week3", slides: 6 }]);
    expect(excerpts(courseId, concept).map((s) => s.slide)).toEqual([2, 3]);
    expect(excerpts(courseId, concept)[0].text).toContain("Merge sort splits");
    expect(excerpts(courseId, { from: undefined, to: undefined })).toEqual([]);
  });

  it("refuses a file with no readable text, and a lecture from someone who doesn't own the course", async () => {
    const { lecturer, courseId } = await course();
    const other = await guest("web", "lecturer");
    await expect(addLecture("web", lecturer.id, courseId, "scan.pdf", ["", " ", ""])).rejects.toThrow(/No text could be read/);
    await expect(addLecture("web", other.id, courseId, "mine.pdf", PAGES)).rejects.toThrow(/your courses/);
    await expect(proposeConcepts("web", other.id, courseId, "week3")).rejects.toThrow(/your courses/);
  });

  it("replaces a file uploaded again, and removes its concepts with it", async () => {
    const { lecturer, courseId } = await course();
    await addLecture("web", lecturer.id, courseId, "week3.pdf", PAGES.slice(0, 3));
    expect(lectureFiles(courseId)).toMatchObject([{ file: "week3", slides: 3 }]);
    await removeLecture("web", lecturer.id, courseId, "week3");
    expect(lectureFiles(courseId)).toEqual([]);
    expect((await classOverview("web", courseId, lecturer.learner)).concepts).toEqual([]);
  });

  it("says so when the model is not there, instead of inventing concepts", async () => {
    const { lecturer, courseId } = await course();
    await expect(proposeConcepts("web", lecturer.id, courseId, "week3")).rejects.toThrow(/isn't answering/);
  });

  it("finds the slide that answers a question, for members of the course only", async () => {
    const { student, courseId } = await course();
    const hit = await searchLecture("web", student.learner, courseId, "what is the worst case of quicksort?");
    expect(hit.found[0]).toMatchObject({ file: "week3", slide: 4 });
    expect((await searchLecture("web", student.learner, courseId, "photosynthesis")).found).toEqual([]);
    await expect(searchLecture("web", student.learner, courseId, "  ?? ")).rejects.toThrow(/what to look for/);
    const outsider = await guest("web", "student");
    await expect(searchLecture("web", outsider.learner, courseId, "quicksort")).rejects.toThrow(/joined/);
    // Punctuation that means something to the search engine is just text here.
    await expect(searchLecture("web", student.learner, courseId, 'merge" OR NOT (sort* AND')).resolves.toBeTruthy();
  });
});

describe("statement exercises", () => {
  const concept = conceptsFrom(proposal(), PAGES, "week3").concepts[0] as Concept;

  it("shows one changed sentence among true ones, the same way for the same seed", () => {
    for (const level of [1, 2, 3] as const) {
      for (let seed = 1; seed <= 60; seed++) {
        const { spec, planted } = buildStatements(concept, level, seed);
        expect(buildStatements(concept, level, seed)).toEqual({ spec, planted });
        expect(spec.shown).toHaveLength(Math.min(concept.statements!.length, level + 2));
        expect(new Set(spec.shown.map((s) => s.id)).size).toBe(spec.shown.length);
        const changed = spec.shown.filter((s) => concept.statements!.find((x) => x.id === s.id)!.right !== s.text);
        expect(changed.map((s) => s.id)).toEqual([planted.id]);
        expect(changed[0].text).toBe(planted.wrong);
      }
    }
  });

  it("doesn't plant the same sentence twice in a row, and puts it in every position", () => {
    const positions = new Set<number>();
    for (let seed = 1; seed <= 80; seed++) {
      const { spec, planted } = buildStatements(concept, 2, seed, concept.statements![0].id);
      expect(planted.id).not.toBe(concept.statements![0].id);
      positions.add(spec.shown.findIndex((s) => s.id === planted.id));
    }
    expect(positions.size).toBe(4);
  });

  it("runs the whole loop: a wrong pick, the right pick, the reflection, progress", async () => {
    const { student, lecturer, courseId } = await course();
    const ex = await nextExercise("web", student.learner, courseId);
    expect(ex).toMatchObject({ kind: "statement", status: "open" });
    const shown = await loadExercise("web", ex.exerciseId);
    expect(shown.graph).toBeNull();
    expect(JSON.stringify(shown)).not.toMatch(/planted|"why"|"right"/);
    const planted = plantedOf(ex.exerciseId);
    const innocent = shown.statements!.find((s) => s.id !== planted.id)!;

    await expect(submitFix("web", ex.exerciseId, student.learner, { pick: "not-a-sentence" })).rejects.toThrow(/Pick one/);
    const wrong = await submitFix("web", ex.exerciseId, student.learner, { pick: innocent.id });
    if (wrong.correct) throw new Error("expected a wrong pick");
    expect(wrong.hint).toMatch(/what the lecture says \(slide \d\)/);
    expect(wrong.hint).not.toContain(planted.wrong);
    expect((await loadExercise("web", ex.exerciseId)).tried).toEqual([innocent.id]);

    // Before it is solved, the assistant gets neither the answer nor the slide text, which would be the answer.
    const before = await exerciseContext("web", ex.exerciseId, student.learner);
    expect(before).toMatchObject({ plantedMistake: null, lectureSlides: [], concept: { summary: null } });
    expect(JSON.stringify(before)).not.toContain(planted.wrong);
    expect(JSON.stringify(before)).not.toContain(planted.right);

    const right = await submitFix("web", ex.exerciseId, student.learner, { pick: planted.id });
    if (!right.correct) throw new Error("expected the right pick");
    expect(right.whatWasWrong).toContain(planted.right);
    const after = await exerciseContext("web", ex.exerciseId, student.learner);
    expect(after.plantedMistake).toContain(planted.right);
    expect(after.lectureSlides.map((s) => s.slide)).toEqual([2, 3]);

    const done = await submitReflection("web", ex.exerciseId, student.learner, "It should say n log n, because merging halves takes linear time per level.");
    expect(done.clearReason).toBe(true);
    expect((await getProgress("web", student.learner, courseId)).concepts[0]).toMatchObject({ solved: 1, firstTry: 0 });
    const klass = await classOverview("web", courseId, lecturer.learner);
    expect(klass.concepts[0]).toMatchObject({ attempted: 1, solved: 1, firstTryRate: 0 });
    expect(JSON.stringify(klass)).not.toContain(student.learner);
  });

  it("keeps an open exercise as it was when the lecturer edits the course afterwards", async () => {
    const { student, lecturer, courseId, concept: k } = await course();
    const ex = await nextExercise("web", student.learner, courseId);
    const before = await loadExercise("web", ex.exerciseId);
    await saveCourse("web", lecturer.id, courseId, { concepts: [{ ...k, statements: k.statements!.map((s) => ({ ...s, right: "Edited.", wrong: "Changed." })) }] });
    expect((await loadExercise("web", ex.exerciseId)).statements).toEqual(before.statements);
    await expect(submitFix("web", ex.exerciseId, student.learner, { pick: plantedOf(ex.exerciseId).id })).resolves.toMatchObject({ correct: true });
  });
});

describe("a wrong pick is answered with the slide's own words", () => {
  const SLIDE = PAGES[2];

  it("takes a quote only if it stands on the slide", () => {
    expect(quoteFrom(SLIDE, '"merge sort needs O(n)  extra memory for the merge step."')).toBe("Merge sort needs O(n) extra memory for the merge step.");
    expect(quoteFrom(SLIDE, "Merge sort needs O(1) extra memory for the merge step.")).toBeNull();
    expect(quoteFrom(SLIDE, "Merge sort")).toBeNull();
  });

  it("finds the passage without the model, and never one that holds the sentence still to be found", () => {
    expect(closest(SLIDE, "Merge sort is a stable sorting algorithm.")).toBe("Merge sort is a stable sorting algorithm: equal elements keep their original order.");
    expect(closest(SLIDE, "Quicksort picks a pivot.")).toBeNull();
    const kept = closest(SLIDE, "Merge sort is a stable sorting algorithm.", "Merge sort needs O(n) extra memory for the merge step.");
    expect(kept).toBe("Merge sort is a stable sorting algorithm: equal elements keep their original order.");
    expect(closest(SLIDE, "Merge sort needs O(n) extra memory.", "Merge sort needs O(n) extra memory for the merge step.")).toBeNull();
  });

  it("quotes the slide in the hint and names the slides of the other sentences", async () => {
    const { student, courseId } = await course();
    const ex = await nextExercise("web", student.learner, courseId);
    const shown = await loadExercise("web", ex.exerciseId);
    const planted = plantedOf(ex.exerciseId);
    const innocent = shown.statements!.find((s) => s.id !== planted.id)!;
    const wrong = await submitFix("web", ex.exerciseId, student.learner, { pick: innocent.id });
    if (wrong.correct) throw new Error("expected a wrong pick");
    const quote = wrong.hint.match(/\(slide (\d)\): "([^"]+)"/);
    expect(quote).not.toBeNull();
    expect(PAGES[Number(quote![1]) - 1]).toContain(quote![2]);
    expect(overlap(planted.right, quote![2])).toBeLessThan(0.6);
    expect(wrong.hint).toMatch(/against slides? [\d, and]+\.$/);
    expect(wrong.hint).not.toContain(planted.right);
  });
});
