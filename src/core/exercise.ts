import { pairCounts, type Graph } from "./graph";
import { rng } from "./rng";
import { singleEdits, templates, type Built, type Finding, type Level, type TemplateId } from "./templates";

/** Everything needed to rebuild an exercise exactly. `focus` asks for a mistake of one kind. */
export type ExerciseSpec = { template: TemplateId; level: Level; seed: number; focus?: string };

export type Exercise = {
  spec: ExerciseSpec;
  title: string;
  task: string;
  steps: readonly string[];
  edits: { edges: boolean; values: boolean };
  /** The diagram with the one planted mistake. This is what the student sees. */
  broken: Graph;
  reference?: Graph;
  referenceTitle?: string;
  /** What the planted mistake is. Never sent to the student or the assistant before the exercise is solved. */
  planted: Finding;
};

export type Verdict = {
  correct: boolean;
  /** The submission wasn't a legal edit of this exercise (wrong vertices, or a part changed that is locked). */
  rejected?: string;
  unchanged: boolean;
  /** Is the mistake we planted gone? */
  plantedFixed: boolean;
  /** Mistakes the student added that weren't there before. */
  introduced: number;
  /** The reasoning step that broke, and its text. */
  step: number | null;
  stepText: string | null;
  /** The wrong idea the submission shows, if it is one we can name. */
  misconception: string | null;
  misconceptionText: string | null;
  /** A question that points at the step without giving the answer. */
  nudge: string | null;
  /** Vertex labels the feedback must not name. Server-side only. */
  secret: string[];
};

const NUDGES: Record<string, string> = {
  "loop-counted-once": "One edge starts and ends at the same vertex. How many of its ends sit at that vertex?",
  "parallel-counted-once": "Degree counts edges, not neighbours. Is any pair joined more than once?",
  "degree-miscount": "Go round the vertices one at a time, count the edge ends at each, and compare with its label.",
  "shared-edge": "Take the edges of G one by one. Should that pair be joined in the complement?",
  "missing-pair": "G and its complement together cover every pair of vertices exactly once. Count the pairs.",
  "edge-inside-part": "Follow each edge and say which side each of its ends is on.",
  "missing-cross-edge": "In a complete bipartite graph, every vertex on one side has the same degree. Do they here?",
  "far-edge": "For each edge, count the positions in which its two strings differ.",
  "missing-cube-edge": "In Qk every vertex has degree k. Check the vertices one at a time.",
  "unplayed-pair": "With n players there are n(n-1)/2 games. How many arrows are there?",
  "both-directions": "Can both players win the same game?",
  "not-simple": "A simple graph has no loops and at most one edge between a pair.",
};

const same = (a: Finding, b: Finding) => a.code === b.code && a.vertices.join() === b.vertices.join();

function build(spec: ExerciseSpec, seed: number): { built: Built; exercise: Exercise } | null {
  const t = templates[spec.template];
  const r = rng(seed);
  const built = t.build(spec.level, r);
  // The correct diagram must pass its own rule, or the template is wrong.
  if (t.findings(built.correct, built).length) return null;
  const valid = t.plants(built, r).filter((p) => {
    const found = t.findings(p.graph, built);
    // Exactly one thing wrong, and one allowed edit puts it right.
    return found.length === 1 && singleEdits(p.graph, t.edits).some((g) => t.findings(g, built).length === 0);
  });
  if (!valid.length) return null;
  const focused = spec.focus ? valid.filter((p) => t.findings(p.graph, built)[0].code === spec.focus) : [];
  const plant = r.pick(focused.length ? focused : valid);
  return {
    built,
    exercise: {
      spec,
      title: built.title,
      task: t.task(built),
      steps: t.steps,
      edits: t.edits,
      broken: plant.graph,
      reference: built.reference,
      referenceTitle: built.referenceTitle,
      planted: t.findings(plant.graph, built)[0],
    },
  };
}

const built = new Map<string, NonNullable<ReturnType<typeof build>>>();

function resolve(spec: ExerciseSpec) {
  const key = `${spec.template}/${spec.level}/${spec.seed}/${spec.focus ?? ""}`;
  const hit = built.get(key);
  if (hit) return hit;
  for (let i = 0; i < 50; i++) {
    const made = build(spec, spec.seed + i * 7919);
    if (!made) continue;
    if (built.size > 2000) built.clear();
    built.set(key, made);
    return made;
  }
  throw new Error(`No valid exercise for ${spec.template} level ${spec.level} seed ${spec.seed}`);
}

/** Builds the exercise for a spec. The same spec always gives the same exercise. */
export function generate(spec: ExerciseSpec): Exercise {
  return resolve(spec).exercise;
}

const idsOf = (g: Graph) => g.vertices.map((v) => v.id).sort().join(",");
const valuesOf = (g: Graph) => g.vertices.map((v) => `${v.id}=${v.value ?? ""}`).sort().join(",");
const edgesOf = (g: Graph) => [...pairCounts(g)].map(([k, n]) => `${k}x${n}`).sort().join(",");

/** Why a submission isn't a legal edit of this exercise, or null if it is one. */
function illegal(ex: Exercise, g: Graph): string | null {
  if (g.directed !== ex.broken.directed) return "The diagram's type was changed.";
  if (idsOf(g) !== idsOf(ex.broken)) return "Vertices were added, removed or renamed.";
  const known = new Set(g.vertices.map((v) => v.id));
  if (g.edges.some((e) => !known.has(e.from) || !known.has(e.to))) return "An edge ends at a vertex that doesn't exist.";
  if (!ex.edits.edges && edgesOf(g) !== edgesOf(ex.broken)) return "The edges are fixed in this exercise.";
  if (!ex.edits.values && valuesOf(g) !== valuesOf(ex.broken)) return "The labels are fixed in this exercise.";
  const groups = (x: Graph) => x.vertices.map((v) => `${v.id}:${v.group ?? ""}`).sort().join(",");
  if (groups(g) !== groups(ex.broken)) return "The sides of the vertices are fixed in this exercise.";
  return null;
}

/** Checks a submitted diagram against the rule. Code decides; no model is involved. */
export function check(spec: ExerciseSpec, submitted: Graph): Verdict {
  const { built: b, exercise: ex } = resolve(spec);
  const t = templates[spec.template];
  const blank = { unchanged: false, plantedFixed: false, introduced: 0, step: null, stepText: null, misconception: null, misconceptionText: null, nudge: null };
  const reason = illegal(ex, submitted);
  if (reason) return { ...blank, correct: false, rejected: reason, secret: ex.planted.vertices };

  const found = t.findings(submitted, b);
  const unchanged = edgesOf(submitted) === edgesOf(ex.broken) && valuesOf(submitted) === valuesOf(ex.broken);
  const plantedFixed = !found.some((f) => same(f, ex.planted));
  const added = found.filter((f) => !same(f, ex.planted));
  if (!found.length) return { ...blank, correct: true, plantedFixed: true, secret: [] };

  // What the student did wrong tells us more than what we planted, so it leads the feedback.
  const lead = added[0] ?? ex.planted;
  const named = added.length ? lead.code : null;
  return {
    correct: false,
    unchanged,
    plantedFixed,
    introduced: added.length,
    step: lead.step,
    stepText: t.steps[lead.step],
    misconception: named,
    misconceptionText: named ? (t.misconceptions[named] ?? null) : null,
    nudge: NUDGES[lead.code] ?? null,
    secret: [...new Set(found.flatMap((f) => f.vertices))],
  };
}

/** The repaired diagram, for showing the solution once the exercise is over. */
export function solution(spec: ExerciseSpec): Graph {
  return resolve(spec).built.correct;
}
