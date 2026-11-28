import { describe, expect, it } from "vitest";
import { check, generate, solution, type ExerciseSpec } from "./exercise";
import { clone, degree, loopsAt, withEdge, withValue } from "./graph";
import { singleEdits, TEMPLATE_IDS, templates, type Level } from "./templates";

const LEVELS: Level[] = [1, 2, 3];
const specs: ExerciseSpec[] = TEMPLATE_IDS.flatMap((template) =>
  LEVELS.flatMap((level) => Array.from({ length: 40 }, (_, seed) => ({ template, level, seed }))),
);

describe("every generated exercise", () => {
  it("is the same for the same spec", () => {
    for (const spec of specs.slice(0, 60)) expect(generate(spec)).toEqual(generate(spec));
  });

  it("is wrong as handed out, and unchanged is reported as unchanged", () => {
    for (const spec of specs) {
      const v = check(spec, generate(spec).broken);
      expect(v.correct).toBe(false);
      expect(v.unchanged).toBe(true);
      expect(v.plantedFixed).toBe(false);
      expect(v.misconception).toBeNull();
    }
  });

  it("has a fix that is one allowed edit away", () => {
    for (const spec of specs) {
      const ex = generate(spec);
      const fixes = singleEdits(ex.broken, ex.edits).filter((g) => check(spec, g).correct);
      expect(fixes.length).toBeGreaterThanOrEqual(1);
    }
  });

  it("accepts the repaired diagram, wherever the vertices were dragged", () => {
    for (const spec of specs) {
      const fixed = clone(solution(spec));
      for (const v of fixed.vertices) { v.x += 13; v.y -= 7; }
      expect(check(spec, fixed).correct).toBe(true);
    }
  });

  it("rejects edits to locked parts and to the vertex set", () => {
    for (const spec of specs.filter((s) => s.seed < 5)) {
      const ex = generate(spec);
      const extra = clone(ex.broken);
      extra.vertices.push({ id: "zz", label: "zz", x: 0, y: 0 });
      expect(check(spec, extra).rejected).toBeTruthy();
      const [a, b] = ex.broken.vertices;
      if (!ex.edits.edges) expect(check(spec, withEdge(ex.broken, a.id, b.id)).rejected).toBeTruthy();
      if (!ex.edits.values) expect(check(spec, withValue(ex.broken, a.id, 7)).rejected).toBeTruthy();
    }
  });
});

describe("misconceptions", () => {
  it("names a loop counted once, and says the planted mistake is still there", () => {
    let seen = 0;
    for (let seed = 0; seed < 40; seed++) {
      const spec: ExerciseSpec = { template: "degree", level: 2, seed, focus: "parallel-counted-once" };
      const ex = generate(spec);
      const loop = ex.broken.vertices.find((v) => loopsAt(ex.broken, v.id) > 0)!;
      if (ex.planted.vertices[0] === loop.id) continue;
      const wrong = withValue(ex.broken, loop.id, degree(ex.broken, loop.id) - 1);
      const v = check(spec, wrong);
      expect(v.correct).toBe(false);
      expect(v.misconception).toBe("loop-counted-once");
      expect(v.plantedFixed).toBe(false);
      expect(v.stepText).toBe(templates.degree.steps[2]);
      expect(v.secret).toContain(loop.id);
      seen++;
    }
    expect(seen).toBeGreaterThan(10);
  });

  it("plants the kind of mistake that was asked for", () => {
    for (let seed = 0; seed < 20; seed++) {
      expect(generate({ template: "degree", level: 2, seed, focus: "loop-counted-once" }).planted.code).toBe("loop-counted-once");
      expect(generate({ template: "tournament", level: 1, seed, focus: "both-directions" }).planted.code).toBe("both-directions");
      expect(generate({ template: "complement", level: 2, seed, focus: "shared-edge" }).planted.code).toBe("shared-edge");
    }
  });

  it("sees a correct fix plus a new mistake as not correct", () => {
    const spec: ExerciseSpec = { template: "hypercube", level: 2, seed: 3 };
    const fixed = solution(spec);
    const spoiled = withEdge(fixed, "000", "111");
    const v = check(spec, spoiled);
    expect(v.correct).toBe(false);
    expect(v.plantedFixed).toBe(true);
    expect(v.misconception).toBe("far-edge");
  });
});
