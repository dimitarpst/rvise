import { beforeEach, describe, expect, it } from "vitest";
import { createCourse, guest, joinCourse, publishCourse, saveCourse } from "./accounts";
import type { Concept } from "./course";
import { db, resetDb } from "./db";
import { addLecture, chartFrom, codeFrom, conceptsFrom, groupsFrom } from "./lecture";
import { classOverview, exerciseContext, getProgress, loadExercise, nextExercise, submitFix, submitReflection } from "./service";
import { buildSpot, codePieces, spotParts, spotSolution, type SpotPlant, type SpotView } from "./spot";
import { tinted } from "./tint";

process.env.DATABASE_FILE = ":memory:";
process.env.COACH = "off";

beforeEach(() => resetDb());

// A small lecture with a result to chart, two groups and a piece of code. One string per slide.
const PAGES = [
  "Studying with AI. Week 2.",
  "A trial with high-school maths students. Practice with plain AI: 48% better. Practice with hints only: 127% better. Test with plain AI: 17% worse. Test with hints only: 0% change.",
  "What helps you learn: testing yourself, spacing it out. What only feels like it: highlighting, re-reading notes, AI explains it all.",
  "def average(scores): total = 0 for s in scores: total = total + s return total / len(scores)",
  "Each of these was measured against students who had no AI at all, on the same problems, in the same weeks.",
];

const base = (id: string, slide: number) => ({ id, title: id, summary: "The rule of this concept, in one sentence.", source: `slide ${slide}`, file: "week2", from: slide, to: slide });
const CHART: Concept = {
  ...base("results", 2), template: "chart",
  chart: { slide: 2, title: "Change against no AI", unit: "%", bars: [{ label: "Practice, plain AI", value: 48 }, { label: "Practice, hints only", value: 127 }, { label: "Test, plain AI", value: -17 }, { label: "Test, hints only", value: 0 }] },
};
const GROUPS: Concept = {
  ...base("what-helps", 3), template: "groups",
  groups: { slide: 3, groups: [{ name: "Helps you learn", items: ["Testing yourself", "Spacing it out"] }, { name: "Only feels like it", items: ["Highlighting", "Re-reading notes", "AI explains it all"] }] },
};
const CODE: Concept = {
  ...base("average", 4), template: "code",
  code: { slide: 4, language: "python", lines: ["def average(scores):", "    total = 0", "    for s in scores:", "        total = total + s", "    return total / len(scores)"] },
};

describe("building a tapped exercise", () => {
  it("changes exactly one bar, to a number no other bar has, the same way for the same seed", () => {
    for (let seed = 1; seed <= 40; seed++) {
      const { spec, planted } = buildSpot(CHART, 2, seed);
      if (spec.shown.form !== "chart") throw new Error("expected a chart");
      const changed = spec.shown.bars.filter((b, i) => b.value !== CHART.chart!.bars[i].value);
      expect(changed.map((b) => b.id)).toEqual([planted.id]);
      expect(new Set(spec.shown.bars.map((b) => b.value)).size).toBe(4);
      expect(planted.near).toContain(planted.id);
      expect(planted.near.length).toBeLessThan(4);
      expect(buildSpot(CHART, 2, seed)).toEqual({ spec, planted });
      expect(spotSolution(spec.shown, planted)).toMatchObject({ bars: CHART.chart!.bars.map((b) => ({ value: b.value })) });
    }
  });

  it("at level 1 makes a change that can be seen without remembering the number", () => {
    for (let seed = 1; seed <= 20; seed++) {
      const { spec, planted } = buildSpot(CHART, 1, seed);
      if (spec.shown.form !== "chart") throw new Error("expected a chart");
      const order = (values: number[]) => values.map((v, i) => [v, i]).sort((a, b) => a[0] - b[0]).map(([, i]) => i).join();
      const now = spec.shown.bars.find((b) => b.id === planted.id)!.value;
      const reordered = order(spec.shown.bars.map((b) => b.value)) !== order(CHART.chart!.bars.map((b) => b.value));
      expect(reordered || Math.sign(now) !== Math.sign(planted.fix.value!)).toBe(true);
    }
  });

  it("moves exactly one item to another group, and never empties a group", () => {
    const seen = new Set<string>();
    for (let seed = 1; seed <= 40; seed++) {
      const { spec, planted } = buildSpot(GROUPS, 2, seed);
      if (spec.shown.form !== "groups") throw new Error("expected groups");
      expect(spec.shown.groups.every((g) => g.items.length > 0)).toBe(true);
      expect(spotParts(spec.shown)).toHaveLength(5);
      const at = spec.shown.groups.findIndex((g) => g.items.some((i) => i.id === planted.id));
      expect(at).not.toBe(planted.fix.group);
      const back = spotSolution(spec.shown, planted);
      if (back.form !== "groups") throw new Error("expected groups");
      expect(back.groups.map((g) => g.items.map((i) => i.text).sort())).toEqual(GROUPS.groups!.groups.map((g) => [...g.items].sort()));
      seen.add(planted.id);
    }
    expect(seen.size).toBeGreaterThan(2);
  });

  it("doesn't plant the same part twice in a row", () => {
    for (let seed = 1; seed <= 20; seed++) {
      const first = buildSpot(GROUPS, 2, seed).planted.id;
      expect(buildSpot(GROUPS, 2, seed + 1, first).planted.id).not.toBe(first);
    }
  });

  it("swaps one token of the code and leaves comments and strings alone", () => {
    const { spec, planted } = buildSpot(CODE, 1, 7);
    if (spec.shown.form !== "code") throw new Error("expected code");
    const text = spec.shown.lines.map((l) => l.map((p) => p.text).join(""));
    expect(text.filter((l, i) => l !== CODE.code!.lines[i])).toHaveLength(1);
    const back = spotSolution(spec.shown, planted);
    if (back.form !== "code") throw new Error("expected code");
    expect(back.lines.map((l) => l.map((p) => p.text).join(""))).toEqual(CODE.code!.lines);

    const { swaps, lines } = codePieces({ slide: 1, language: "python", lines: ['x = "a + b"  # 3 + 4', "y = a - b", "z = -1"] });
    // Only the minus of the second line: the pluses are in a string and a comment, and the last minus is a sign.
    expect(swaps.map((s) => s.to)).toEqual(["+", "2"]);
    expect(lines[0].filter((p) => p.id).map((p) => p.text)).toEqual(["x"]);
    const js = codePieces({ slide: 1, language: "js", lines: ["if (a < b && ok) { // a > b", "  return list<int>(n);", "}"] });
    expect(js.swaps.map((s) => s.to)).toEqual([">", "||"]);
  });

  it("colours code without changing what it says or which pieces can be tapped", async () => {
    const { spec } = buildSpot(CODE, 1, 7);
    const coloured = await tinted(spec.shown);
    if (coloured.form !== "code" || spec.shown.form !== "code") throw new Error("expected code");
    expect(coloured.lines.map((l) => l.map((p) => [p.id, p.text]))).toEqual(spec.shown.lines.map((l) => l.map((p) => [p.id, p.text])));
    expect(coloured.lines.flat().some((p) => p.tint)).toBe(true);
    // A language the highlighter doesn't know is left as it is.
    expect(await tinted({ ...spec.shown, language: "nosuchlanguage" })).toEqual({ ...spec.shown, language: "nosuchlanguage" });
  });
});

describe("reading a chart, groups or code from the model's proposal", () => {
  it("keeps what is on the slide", () => {
    expect(chartFrom(CHART.chart!, PAGES[1], 2, 2)).toMatchObject({ slide: 2, unit: "%" });
    expect(groupsFrom(GROUPS.groups!, PAGES[2], 3, 3)).toMatchObject({ slide: 3 });
    expect(codeFrom({ slide: 4, language: "Python", code: CODE.code!.lines.join("\n") }, PAGES[3], 4, 4)).toMatchObject({ language: "python", lines: CODE.code!.lines });
  });

  it("drops a number, an item or a line the slide doesn't have", () => {
    const bars = CHART.chart!.bars;
    expect(chartFrom({ ...CHART.chart!, bars: [...bars.slice(0, 3), { label: "Test, hints only", value: 5 }] }, PAGES[1], 2, 2)).toMatch(/number/);
    // 12 is not on the slide just because 127 is.
    expect(chartFrom({ ...CHART.chart!, bars: [...bars.slice(0, 3), { label: "Test, hints only", value: 12 }] }, PAGES[1], 2, 2)).toMatch(/number/);
    expect(chartFrom({ ...CHART.chart!, bars: bars.slice(0, 2) }, PAGES[1], 2, 2)).toMatch(/bars/);
    expect(groupsFrom({ slide: 3, groups: [{ name: "Helps you learn", items: ["Testing yourself", "Sleeping on it"] }, { name: "Only feels like it", items: ["Highlighting", "Re-reading notes"] }] }, PAGES[2], 3, 3)).toMatch(/item/);
    expect(codeFrom({ slide: 4, language: "python", code: "def average(scores):\n    total = 1\n    return total" }, PAGES[3], 4, 4)).toMatch(/line of code/);
  });

  it("makes a tapped concept from a proposal, and falls back to sentences when it doesn't hold up", () => {
    const sentence = (right: string, wrong: string) => ({ slide: 5, right, wrong, why: "The lecture says otherwise." });
    const fallback = [
      sentence("Each of these was measured against students who had no AI at all.", "Each of these was measured against students who had the best AI of all."),
      sentence("The students worked on the same problems, in the same weeks.", "The students worked on different problems, in the same weeks."),
      sentence("The comparison was with students who had no AI at all, on the same problems.", "The comparison was with students who had no AI at all, on easier problems."),
    ];
    const raw = JSON.stringify({ concepts: [
      { title: "Results", summary: "Practice went up and the test went down.", from: 2, to: 2, kind: "chart", chart: CHART.chart, statements: [] },
      { title: "Made up", summary: "A chart whose numbers are not on the slide.", from: 5, to: 5, kind: "chart", chart: { ...CHART.chart, slide: 5 }, statements: fallback },
    ] });
    const { concepts, dropped } = conceptsFrom(raw, PAGES, "week2");
    expect(concepts.map((k) => k.template)).toEqual(["chart", "statement"]);
    expect(dropped.join(" ")).toMatch(/no chart exercise/);
  });
});

describe("playing a tapped exercise", () => {
  /** A published course with the three concepts, and a student who joined. */
  async function course(concepts: Concept[]) {
    const lecturer = await guest("web", "lecturer");
    const made = await createCourse("web", lecturer.id, "Studying with AI");
    await addLecture("web", lecturer.id, made.courseId, "week2.pdf", PAGES);
    await saveCourse("web", lecturer.id, made.courseId, { concepts });
    const published = await publishCourse("web", lecturer.id, made.courseId);
    const student = await guest("web", "student");
    await joinCourse("web", student.learner, published.joinCode);
    return { courseId: made.courseId, lecturer, learner: student.learner };
  }
  const plantedOf = (exerciseId: string) => JSON.parse((db().prepare("SELECT planted FROM exercises WHERE id = ?").get(exerciseId) as { planted: string }).planted) as SpotPlant;

  it("takes the right tap, asks why, and never sends where the change is", async () => {
    for (const concept of [CHART, GROUPS, CODE]) {
      resetDb();
      const { courseId, learner } = await course([concept]);
      const ex = await nextExercise("web", learner, courseId);
      expect(ex).toMatchObject({ kind: "spot", form: concept.template, status: "open" });
      const shown = await loadExercise("web", ex.exerciseId);
      expect(shown.spot?.form).toBe(concept.template);
      expect(shown.answer).toBeNull();
      const planted = plantedOf(ex.exerciseId);
      // Neither the student's screen nor the assistant is told which part it is.
      for (const sent of [ex, shown, await exerciseContext("mcp", ex.exerciseId, learner)]) {
        expect(JSON.stringify(sent)).not.toContain(planted.was);
        expect(sent).not.toHaveProperty("planted");
      }
      await expect(submitFix("web", ex.exerciseId, learner, { pick: "nothing" })).rejects.toThrow(/Tap one/);

      const right = await submitFix("web", ex.exerciseId, learner, { pick: planted.id });
      expect(right).toMatchObject({ correct: true, attempt: 1, fix: planted.fix });
      expect((await loadExercise("web", ex.exerciseId)).answer).toMatchObject({ id: planted.id });
      await submitReflection("web", ex.exerciseId, learner, "The lecture gives the other number there, so the slide was changed.");
      expect((await getProgress("web", learner, courseId)).concepts[0]).toMatchObject({ solved: 1, firstTry: 1 });
    }
  });

  it("points at the neighbourhood after one miss, shows the answer after two, and brings the idea back once", async () => {
    const { courseId, learner, lecturer } = await course([GROUPS, CHART]);
    const ex = await nextExercise("web", learner, courseId, "what-helps");
    const planted = plantedOf(ex.exerciseId);
    const others = spotParts((await loadExercise("web", ex.exerciseId)).spot!).filter((id) => id !== planted.id);

    const first = await submitFix("web", ex.exerciseId, learner, { pick: others[0] });
    if (first.correct) throw new Error("expected a miss");
    expect(first.shown).toBeNull();
    expect(first.look).toContain(planted.id);
    expect((await loadExercise("web", ex.exerciseId)).look).toEqual(first.look);

    const second = await submitFix("web", ex.exerciseId, learner, { pick: others[1] });
    if (second.correct) throw new Error("expected a miss");
    expect(second.shown).toMatchObject({ id: planted.id, fix: planted.fix });
    const over = await loadExercise("web", ex.exerciseId);
    expect(over).toMatchObject({ status: "shown", needsReflection: false, answer: { id: planted.id } });
    await expect(submitFix("web", ex.exerciseId, learner, { pick: planted.id })).rejects.toThrow(/already over/);

    // Shown is not solved: no credit, no reason asked, and the same idea once more.
    expect((await getProgress("web", learner, courseId)).concepts.find((k) => k.conceptId === "what-helps")).toMatchObject({ solved: 0, firstTry: 0 });
    // Not straight away: the other concept comes in between, and then it is back.
    const between = await nextExercise("web", learner, courseId);
    expect(between.concept.conceptId).not.toBe("what-helps");
    await submitFix("web", between.exerciseId, learner, { pick: plantedOf(between.exerciseId).id });
    await submitReflection("web", between.exerciseId, learner, "The lecture gives the other number there, so the slide was changed.");
    const again = await nextExercise("web", learner, courseId);
    expect(again.exerciseId).not.toBe(ex.exerciseId);
    expect(again.concept.conceptId).toBe("what-helps");
    expect(again.why).toMatch(/shown to you/);
    expect(plantedOf(again.exerciseId).id).not.toBe(planted.id);

    const view = await classOverview("web", courseId, lecturer.learner);
    expect(view.concepts.find((k) => k.conceptId === "what-helps")).toMatchObject({ attempted: 1, solved: 0 });
    expect(view.fixedButCouldNotSayWhy).toEqual({ learners: 0, exercises: 0 });
  });

  it("counts for the lecturer the students who fixed something and couldn't say why", async () => {
    const { courseId, learner, lecturer } = await course([CHART]);
    const ex = await nextExercise("web", learner, courseId);
    await submitFix("web", ex.exerciseId, learner, { pick: plantedOf(ex.exerciseId).id });
    await submitReflection("web", ex.exerciseId, learner, "I don't know");
    expect((await classOverview("web", courseId, lecturer.learner)).fixedButCouldNotSayWhy).toEqual({ learners: 1, exercises: 1 });
  });
});

describe("a reaction in a flask", () => {
  const reaction: Concept = {
    id: "chalk", title: "Chalk and acid", source: "slide 5", summary: "", template: "reaction",
    reaction: { slide: 5, reactants: ["CaCO₃", "HCl"], products: [
      { formula: "CaCl₂", name: "calcium chloride", fate: "dissolved", instead: ["CaO"] },
      { formula: "H₂O", name: "water", fate: "water", instead: ["H₂"] },
      { formula: "CO₂", name: "carbon dioxide", fate: "gas", instead: ["O₂"] },
    ] },
  };

  it("changes exactly one product, either where it goes or what it is, and puts it right again", () => {
    const kinds = new Set<string>();
    for (let seed = 1; seed <= 60; seed++) {
      const { spec, planted } = buildSpot(reaction, 2, seed);
      const view = spec.shown as Extract<SpotView, { form: "reaction" }>;
      const real = reaction.reaction!.products;
      const changed = view.products.filter((p, i) => p.formula !== real[i].formula || p.fate !== real[i].fate);
      expect(changed.map((p) => p.id)).toEqual([planted.id]);
      kinds.add(planted.fix.fate ? "fate" : "formula");
      const fixed = spotSolution(view, planted) as Extract<SpotView, { form: "reaction" }>;
      expect(fixed.products.map((p) => [p.formula, p.fate])).toEqual(real.map((p) => [p.formula, p.fate]));
      // What was mixed can be tapped too, but is never the change.
      expect(spotParts(view)).toEqual(["r1", "r2", "p1", "p2", "p3"]);
    }
    expect([...kinds].sort()).toEqual(["fate", "formula"]);
  });

  it("never has water stay dissolved or anything else stay as water, and keeps level 1 to the ones you can see", () => {
    for (let seed = 1; seed <= 60; seed++) {
      const view = buildSpot(reaction, 1, seed).spec.shown as Extract<SpotView, { form: "reaction" }>;
      for (const p of view.products) expect(p.fate === "water").toBe(p.formula === "H₂O" && view.products.find((q) => q.id === p.id)!.fate === "water");
      expect(buildSpot(reaction, 1, seed).planted.fix.fate).toBeDefined();
    }
  });
});
