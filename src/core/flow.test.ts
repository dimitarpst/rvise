import { beforeEach, describe, expect, it } from "vitest";
import { createCourse, guest, joinCourse, publishCourse, saveCourse } from "./accounts";
import type { Concept } from "./course";
import { db, resetDb } from "./db";
import { buildFlow, checkFlow, flowGraph, flowSolution, type FlowPlant } from "./flow";
import { HEIGHT, WIDTH, type Graph } from "./graph";
import { addLecture, conceptsFrom, flowFrom } from "./lecture";
import { classOverview, exerciseContext, loadExercise, nextExercise, submitFix, submitReflection } from "./service";

process.env.DATABASE_FILE = ":memory:";
process.env.COACH = "off";

beforeEach(() => resetDb());

const PAGES = [
  "Marketing basics. Week 2.",
  "The marketing funnel. A customer moves through five stages: Awareness, Interest, Consideration, Purchase and Loyalty. Awareness comes first: the customer learns the brand exists. Interest follows awareness. After consideration comes the purchase. Loyalty brings repeat purchases.",
  "Most customers are lost between interest and consideration. The funnel is widest at awareness and narrowest at purchase.",
];
const FUNNEL = { slide: 2, steps: ["Awareness", "Interest", "Consideration", "Purchase", "Loyalty"], arrows: [[0, 1], [1, 2], [2, 3], [3, 4]] as [number, number][] };
const CYCLE = { slide: 2, steps: ["Awareness", "Interest", "Consideration", "Purchase"], arrows: [[0, 1], [1, 2], [2, 3], [3, 0]] as [number, number][] };
const concept = (flow = FUNNEL): Concept => ({ id: "funnel", title: "The marketing funnel", source: "slides 2 to 3", summary: "Five stages in a fixed order.", template: "flow", from: 2, to: 3, file: "week2", flow });
const pairs = (g: Graph) => g.edges.map((e) => `${e.from}>${e.to}`).sort();

describe("a flow read from a lecture", () => {
  it("is kept when its steps are on the slide and its arrows join them all", () => {
    expect(flowFrom(FUNNEL, PAGES[1], 2, 3)).toEqual(FUNNEL);
    const raw = JSON.stringify({ concepts: [{ title: "The marketing funnel", summary: "Five stages in a fixed order.", from: 2, to: 3, kind: "flow", flow: FUNNEL, statements: [] }] });
    const { concepts, dropped } = conceptsFrom(raw, PAGES, "week2");
    expect(dropped).toEqual([]);
    expect(concepts[0]).toMatchObject({ template: "flow", flow: FUNNEL, source: "slides 2 to 3" });
  });

  it("is refused when a step is invented, too long, repeated, or left hanging", () => {
    const near = PAGES[1];
    expect(flowFrom({ ...FUNNEL, steps: ["Awareness", "Interest", "Consideration", "Purchase", "Blockchain"] }, near, 2, 3)).toMatch(/can't be found/);
    expect(flowFrom({ ...FUNNEL, steps: ["Awareness", "Interest", "Consideration of every option", "Purchase", "Loyalty"] }, near, 2, 3)).toMatch(/too long/);
    expect(flowFrom({ ...FUNNEL, steps: ["Awareness", "Interest", "interest", "Purchase", "Loyalty"] }, near, 2, 3)).toMatch(/same name/);
    expect(flowFrom({ ...FUNNEL, steps: FUNNEL.steps.slice(0, 3), arrows: [[0, 1], [1, 2]] }, near, 2, 3)).toMatch(/4 to 6 steps/);
    expect(flowFrom({ ...FUNNEL, arrows: [[0, 1], [1, 2], [3, 4], [4, 3]] }, near, 2, 3)).toMatch(/isn't joined/);
    // Arrows to nowhere, to itself and doubled are thrown out before counting.
    expect(flowFrom({ ...FUNNEL, arrows: [[0, 1], [0, 1], [1, 1], [1, 9], [1, 2], [2, 3], [3, 4]] }, near, 2, 3)).toEqual(FUNNEL);
  });

  it("falls back to sentences when the diagram doesn't hold up", () => {
    const s = (right: string, wrong: string) => ({ slide: 2, right, wrong, why: "The lecture says otherwise." });
    const statements = [
      s("A customer moves through five stages of the marketing funnel.", "A customer moves through three stages of the marketing funnel."),
      s("Awareness comes first: the customer learns the brand exists.", "Awareness comes last: the customer learns the brand exists."),
      s("Loyalty brings repeat purchases.", "Loyalty brings no repeat purchases."),
    ];
    const raw = JSON.stringify({ concepts: [{ title: "The marketing funnel", summary: "Five stages in a fixed order.", from: 2, to: 3, kind: "flow", flow: { ...FUNNEL, steps: ["A", "B"] }, statements }] });
    const { concepts, dropped } = conceptsFrom(raw, PAGES, "week2");
    expect(concepts[0].template).toBe("statement");
    expect(dropped.join(" ")).toMatch(/no diagram/);
  });
});

describe("flow exercises", () => {
  it("changes exactly one arrow, the same way for the same seed, and keeps every box on the canvas", () => {
    for (const flow of [FUNNEL, CYCLE]) {
      const right = pairs(flowGraph(flow));
      for (const level of [1, 2, 3] as const) {
        for (let seed = 1; seed <= 60; seed++) {
          const { spec, planted } = buildFlow(concept(flow), level, seed);
          expect(buildFlow(concept(flow), level, seed)).toEqual({ spec, planted });
          const shown = pairs(spec.graph);
          expect(shown).toHaveLength(right.length);
          expect(new Set(shown).size).toBe(shown.length);
          expect(shown.filter((p) => !right.includes(p))).toEqual([planted.shown.join(">")]);
          expect(right.filter((p) => !shown.includes(p))).toEqual([planted.was.join(">")]);
          expect(planted.how).toBe(level === 1 ? "reversed" : "redirected");
          for (const v of spec.graph.vertices) {
            expect(v.x).toBeGreaterThan(60);
            expect(v.x).toBeLessThan(WIDTH - 60);
            expect(v.y).toBeGreaterThan(15);
            expect(v.y).toBeLessThan(HEIGHT - 15);
          }
        }
      }
    }
  });

  it("doesn't plant the same arrow twice in a row", () => {
    for (let seed = 1; seed <= 40; seed++) expect(buildFlow(concept(), 2, seed, "n1>n2").planted.was.join(">")).not.toBe("n1>n2");
  });

  it("accepts the lecture's arrows wherever the boxes were dragged, and nothing else", () => {
    for (let seed = 1; seed <= 40; seed++) {
      const { spec, planted } = buildFlow(concept(), 2, seed);
      const fixed = flowSolution(spec, planted);
      expect(checkFlow(spec, planted, spec.graph)).toMatchObject({ correct: false, unchanged: true, plantedFixed: false });
      expect(checkFlow(spec, planted, fixed)).toMatchObject({ correct: true });
      const dragged = { ...fixed, vertices: fixed.vertices.map((v) => ({ ...v, x: v.x + 7, y: v.y - 9 })), edges: [...fixed.edges].reverse().map((e, i) => ({ ...e, id: `z${i}` })) };
      expect(checkFlow(spec, planted, dragged)).toMatchObject({ correct: true });
      // The planted arrow removed but the right one not drawn: not correct.
      const half = { ...spec.graph, edges: spec.graph.edges.filter((e) => `${e.from}>${e.to}` !== planted.shown.join(">")) };
      expect(checkFlow(spec, planted, half)).toMatchObject({ correct: false, unchanged: false, wrongRemoved: true, plantedFixed: false, introduced: 0 });
      // Fixed, plus one arrow too many: the original mistake is gone but a new one came in.
      const extra = { ...fixed, edges: [...fixed.edges, { id: "x", from: "n5", to: "n1" }] };
      expect(checkFlow(spec, planted, extra)).toMatchObject({ correct: false, plantedFixed: true, introduced: 1 });
      // The same arrow drawn twice is not the lecture's diagram either.
      const doubled = { ...fixed, edges: [...fixed.edges, { ...fixed.edges[0], id: "d" }] };
      expect(checkFlow(spec, planted, doubled).correct).toBe(false);
    }
  });

  it("refuses a diagram whose boxes were renamed, removed or made undirected", () => {
    const { spec, planted } = buildFlow(concept(), 2, 3);
    const fixed = flowSolution(spec, planted);
    expect(checkFlow(spec, planted, { ...fixed, vertices: fixed.vertices.slice(1) }).rejected).toMatch(/boxes are fixed/);
    expect(checkFlow(spec, planted, { ...fixed, vertices: fixed.vertices.map((v, i) => (i ? v : { ...v, label: "Hype" })) }).rejected).toMatch(/boxes are fixed/);
    expect(checkFlow(spec, planted, { ...fixed, directed: false }).rejected).toMatch(/boxes are fixed/);
    expect(checkFlow(spec, planted, { ...fixed, edges: [{ id: "q", from: "n1", to: "n9" }] }).rejected).toMatch(/doesn't exist/);
  });

  it("runs the whole loop through the service, and keeps the answer from the assistant until it is solved", async () => {
    const lecturer = await guest("web", "lecturer");
    const made = await createCourse("web", lecturer.id, "Marketing 101");
    await addLecture("web", lecturer.id, made.courseId, "week2.pdf", PAGES);
    await saveCourse("web", lecturer.id, made.courseId, { concepts: [concept()] });
    const course = await publishCourse("web", lecturer.id, made.courseId);
    const student = await guest("web", "student");
    await joinCourse("web", student.learner, course.joinCode);

    const ex = await nextExercise("web", student.learner, made.courseId);
    expect(ex).toMatchObject({ kind: "flow", edits: { edges: true, values: false } });
    expect(JSON.stringify(ex)).not.toMatch(/"right"|"was"|"shown"/);
    const shown = await loadExercise("web", ex.exerciseId);
    expect(shown.graph!.vertices.map((v) => v.label)).toEqual(FUNNEL.steps);
    expect(JSON.stringify(shown)).not.toMatch(/"right"|"was"/);

    const before = await exerciseContext("web", ex.exerciseId, student.learner);
    expect(before).toMatchObject({ kind: "flow", plantedMistake: null, lectureSlides: [], concept: { summary: null } });

    const same = await submitFix("web", ex.exerciseId, student.learner, shown.graph);
    expect(same).toMatchObject({ correct: false, unchanged: true });
    await expect(submitFix("web", ex.exerciseId, student.learner, { nonsense: true })).rejects.toThrow(/valid diagram/);

    const planted = JSON.parse((db().prepare("SELECT planted FROM exercises WHERE id = ?").get(ex.exerciseId) as { planted: string }).planted) as FlowPlant;
    const spec = JSON.parse((db().prepare("SELECT spec FROM exercises WHERE id = ?").get(ex.exerciseId) as { spec: string }).spec);
    const right = await submitFix("web", ex.exerciseId, student.learner, flowSolution(spec, planted));
    if (!right.correct) throw new Error("expected the repaired diagram to be accepted");
    expect(right.whatWasWrong).toMatch(/leads to/);
    expect((await exerciseContext("web", ex.exerciseId, student.learner)).lectureSlides.map((s) => s.slide)).toEqual([2, 3]);

    const done = await submitReflection("web", ex.exerciseId, student.learner, "Interest comes after awareness because you can't want what you haven't heard of.");
    expect(done.clearReason).toBe(true);
    const klass = await classOverview("web", made.courseId, lecturer.learner);
    expect(klass.concepts[0]).toMatchObject({ attempted: 1, solved: 1, firstTryRate: 0 });
  });
});
