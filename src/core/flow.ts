import type { Concept, Flow } from "./course";
import { HEIGHT, WIDTH, type Graph } from "./graph";
import { rng } from "./rng";
import type { Level } from "./templates";

// The third kind of exercise: a process from the lecture drawn as boxes and arrows (a funnel, a cycle,
// a pipeline), with one arrow changed. The steps and arrows come from the lecture; code draws the diagram,
// plants the mistake and checks the repair, so it works for any subject.

export type FlowSpec = {
  template: "flow";
  level: Level;
  seed: number;
  /** The diagram as handed out, with the wrong arrow in it. Kept with the exercise so a later edit of the course can't change it. */
  graph: Graph;
};

/** What was changed, and the arrows as the lecture has them. Never sent to the student or the assistant before the exercise is solved. */
export type FlowPlant = {
  how: "reversed" | "redirected";
  /** The lecture's arrow that was taken out, and the wrong one put in its place, as vertex ids. */
  was: [string, string];
  shown: [string, string];
  right: [string, string][];
  slide: number;
};

export const MIN_FLOW_STEPS = 4;
export const MAX_FLOW_STEPS = 6;
export const MAX_STEP_LABEL = 18;

export const flowSteps = ["Every arrow goes from a step to the step that follows it in the lecture."] as const;
export const flowTask = (concept: Concept) =>
  `This should show ${concept.title.toLowerCase()} as the lecture has it. Exactly one arrow is wrong. Remove it and draw the right one.`;

const id = (i: number) => `n${i + 1}`;
const key = (a: string, b: string) => `${a}>${b}`;

/** The boxes on an oval, first step at the top, clockwise, so a chain and a cycle both read naturally. */
function layout(labels: readonly string[]): Graph["vertices"] {
  const n = labels.length;
  return labels.map((label, i) => {
    const a = -Math.PI / 2 + (2 * Math.PI * i) / n;
    return { id: id(i), label, x: Math.round(WIDTH / 2 + 118 * Math.cos(a)), y: Math.round(HEIGHT / 2 + 112 * Math.sin(a)) };
  });
}

const edges = (pairs: readonly (readonly [string, string])[]) => pairs.map(([from, to], i) => ({ id: `e${i + 1}`, from, to }));

/** The diagram as the lecture has it. */
export function flowGraph(flow: Flow): Graph {
  return { directed: true, vertices: layout(flow.steps), edges: edges(flow.arrows.map(([a, b]) => [id(a), id(b)] as const)) };
}

/** Builds one exercise: the lecture's diagram with one arrow reversed (level 1) or pointed at the wrong step (level 2 and up). */
export function buildFlow(concept: Concept, level: Level, seed: number, avoid?: string): { spec: FlowSpec; planted: FlowPlant } {
  const flow = concept.flow;
  if (!flow) throw new Error(`Concept ${concept.id} has no flow.`);
  const r = rng(seed);
  const right = flow.arrows.map(([a, b]) => [id(a), id(b)] as [string, string]);
  const have = new Set(right.map(([a, b]) => key(a, b)));
  const ids = flow.steps.map((_, i) => id(i));
  // Every single-arrow change that leaves a diagram different from the lecture's and has no doubled arrow.
  const options: { how: FlowPlant["how"]; was: [string, string]; shown: [string, string] }[] = [];
  for (const [a, b] of right) {
    if (!have.has(key(b, a))) options.push({ how: "reversed", was: [a, b], shown: [b, a] });
    for (const c of ids) {
      if (c !== a && c !== b && !have.has(key(a, c)) && !have.has(key(c, a))) options.push({ how: "redirected", was: [a, b], shown: [a, c] });
    }
  }
  const wanted = options.filter((o) => (level === 1 ? o.how === "reversed" : o.how === "redirected"));
  const pool = (wanted.length ? wanted : options).filter((o) => key(...o.was) !== avoid);
  const pick = r.pick(pool.length ? pool : options);
  const broken = right.map((p) => (key(...p) === key(...pick.was) ? pick.shown : p));
  return {
    spec: { template: "flow", level, seed, graph: { directed: true, vertices: layout(flow.steps), edges: edges(broken) } },
    planted: { ...pick, right, slide: flow.slide },
  };
}

/** Compares a submitted diagram with the lecture's arrows. Where the boxes were dragged doesn't matter. */
export function checkFlow(spec: FlowSpec, planted: FlowPlant, submitted: Graph) {
  const ids = (g: Graph) => g.vertices.map((v) => `${v.id}=${v.label}`).sort().join("|");
  if (!submitted.directed || ids(submitted) !== ids(spec.graph)) return { rejected: "The boxes are fixed in this exercise; only the arrows can change." as const };
  const known = new Set(submitted.vertices.map((v) => v.id));
  if (submitted.edges.some((e) => !known.has(e.from) || !known.has(e.to))) return { rejected: "An arrow ends at a box that doesn't exist." as const };
  const drawn = submitted.edges.map((e) => key(e.from, e.to));
  const got = new Set(drawn);
  const want = new Set(planted.right.map(([a, b]) => key(a, b)));
  const start = new Set(spec.graph.edges.map((e) => key(e.from, e.to)));
  const missing = [...want].filter((k) => !got.has(k)).length;
  const extra = [...got].filter((k) => !want.has(k)).length + (drawn.length - got.size);
  const plantedFixed = got.has(key(...planted.was)) && !got.has(key(...planted.shown));
  return {
    rejected: null,
    correct: missing === 0 && extra === 0,
    unchanged: drawn.length === got.size && got.size === start.size && [...got].every((k) => start.has(k)),
    plantedFixed,
    /** The wrong arrow was taken out, whether or not the right one was drawn. */
    wrongRemoved: !got.has(key(...planted.shown)),
    /** Arrows that are off, beyond the planted one. */
    introduced: Math.max(0, Math.max(missing, extra) - (plantedFixed ? 0 : 1)),
  };
}

/** The lecture's diagram, for tests and for showing the solution. */
export const flowSolution = (spec: FlowSpec, planted: FlowPlant): Graph => ({ ...spec.graph, edges: edges(planted.right) });
