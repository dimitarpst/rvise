import {
  allPairs, clone, degree, edgesFromPairs, loopsAt, neighbours, onCircle, pairCounts, pairKey, withEdge, withoutEdge, withValue,
  HEIGHT, WIDTH, type Graph, type Vertex,
} from "./graph";
import type { Rng } from "./rng";

export const TEMPLATE_IDS = ["degree", "complement", "bipartite", "hypercube", "tournament"] as const;
export type TemplateId = (typeof TEMPLATE_IDS)[number];
export type Level = 1 | 2 | 3;

/** One thing the rule says is wrong with a diagram. `step` is the index of the reasoning step it breaks. */
export type Finding = {
  code: string;
  step: number;
  vertices: string[];
};

/** A correct diagram with one mistake put in. `code` is the finding the mistake produces. */
export type Plant = { code: string; graph: Graph };

export type Built = { correct: Graph; reference?: Graph; referenceTitle?: string; title: string };

export type Template = {
  id: TemplateId;
  /** What the student may change. Vertices can always be moved; that never affects the check. */
  edits: { edges: boolean; values: boolean };
  /** The reasoning in order. Feedback names the step that broke. */
  steps: readonly string[];
  /** Wrong ideas this exercise can detect, by finding code. */
  misconceptions: Readonly<Record<string, string>>;
  task: (built: Built) => string;
  build: (level: Level, r: Rng) => Built;
  plants: (built: Built, r: Rng) => Plant[];
  /** The rule itself. An empty list means the diagram is right. */
  findings: (g: Graph, built: Built) => Finding[];
};

const ids = (g: Graph) => g.vertices.map((v) => v.id);
const numbers = (n: number) => Array.from({ length: n }, (_, i) => String(i + 1));

// ───────────────────────── degree of a vertex ─────────────────────────

const degreeTemplate: Template = {
  id: "degree",
  edits: { edges: false, values: true },
  steps: [
    "Count every edge that ends at the vertex.",
    "Count parallel edges separately: two edges between the same pair are two edges.",
    "Count a loop twice: both of its ends are at the vertex.",
  ],
  misconceptions: {
    "loop-counted-once": "Counts a loop as one towards the degree instead of two.",
    "parallel-counted-once": "Counts parallel edges as a single edge (counts neighbours, not edges).",
    "degree-miscount": "Miscounts the edges at a vertex.",
  },
  task: () =>
    "Each vertex is labelled with its degree, but exactly one label is wrong. Find it and correct the number.",
  build(level, r) {
    const n = level === 1 ? 5 : r.pick([4, 5]);
    const labels = numbers(n);
    const vertices = onCircle(labels, 100);
    const ring = labels.map((a, i) => [a, labels[(i + 1) % n]] as [string, string]);
    const chords = r.shuffle(allPairs(labels).filter(([a, b]) => !ring.some(([c, d]) => pairKey(false, a, b) === pairKey(false, c, d))));
    const pairs: [string, string][] = [...ring.slice(0, n - 1), ...chords.slice(0, level === 1 ? 2 : 1)];
    if (level >= 2) {
      const doubled = r.pick(pairs);
      pairs.push(doubled);
      if (level === 3) pairs.push(doubled);
    }
    if (level >= 2) {
      const at = r.pick(labels);
      pairs.push([at, at]);
    }
    const g: Graph = { directed: false, vertices, edges: edgesFromPairs(pairs) };
    for (const v of g.vertices) v.value = degree(g, v.id);
    return { correct: g, title: "Degrees of the vertices" };
  },
  plants(built, r) {
    const g = built.correct;
    const out: Plant[] = [];
    for (const v of g.vertices) {
      const d = degree(g, v.id);
      const loops = loopsAt(g, v.id);
      const distinct = neighbours(g, v.id).size + 2 * loops;
      if (loops > 0) out.push({ code: "loop-counted-once", graph: withValue(g, v.id, d - loops) });
      if (distinct !== d) out.push({ code: "parallel-counted-once", graph: withValue(g, v.id, distinct) });
      const off = d + r.pick([-1, 1]);
      if (off >= 0 && off !== d - loops && off !== distinct) out.push({ code: "degree-miscount", graph: withValue(g, v.id, off) });
    }
    return out;
  },
  findings(g) {
    const out: Finding[] = [];
    for (const v of g.vertices) {
      const d = degree(g, v.id);
      if (v.value === d) continue;
      const loops = loopsAt(g, v.id);
      const distinct = neighbours(g, v.id).size + 2 * loops;
      if (loops > 0 && v.value === d - loops) out.push({ code: "loop-counted-once", step: 2, vertices: [v.id] });
      else if (distinct !== d && v.value === distinct) out.push({ code: "parallel-counted-once", step: 1, vertices: [v.id] });
      else out.push({ code: "degree-miscount", step: 0, vertices: [v.id] });
    }
    return out;
  },
};

// ───────────────────────── complement ─────────────────────────

function simpleFindings(g: Graph, step: number): Finding[] {
  const out: Finding[] = [];
  for (const e of g.edges) if (e.from === e.to) out.push({ code: "not-simple", step, vertices: [e.from] });
  for (const [k, n] of pairCounts(g)) {
    const [a, b] = k.split(">");
    if (n > 1 && a !== b) out.push({ code: "not-simple", step, vertices: [a, b] });
  }
  return out;
}

const complementTemplate: Template = {
  id: "complement",
  edits: { edges: true, values: false },
  steps: [
    "Keep the same vertices, and keep the graph simple: no loops, no parallel edges.",
    "A pair that is joined in G is not joined in the complement.",
    "A pair that is not joined in G is joined in the complement.",
  ],
  misconceptions: {
    "shared-edge": "Keeps an edge of G in the complement.",
    "missing-pair": "Leaves out a pair that is not joined in G.",
    "not-simple": "Draws a loop or a parallel edge in a simple graph.",
  },
  task: () =>
    "The small graph is G. The large one should be its complement, but exactly one pair of vertices is wrong. Add or remove one edge to fix it.",
  build(level, r) {
    const n = level === 1 ? 4 : 5;
    const labels = numbers(n);
    const pairs = r.shuffle(allPairs(labels));
    const take = level === 3 ? Math.floor(pairs.length / 2) + 1 : Math.floor(pairs.length / 2);
    const inG = pairs.slice(0, take);
    const rest = pairs.slice(take);
    return {
      title: "Complement of G",
      referenceTitle: "G",
      reference: { directed: false, vertices: onCircle(labels, 100), edges: edgesFromPairs(inG) },
      correct: { directed: false, vertices: onCircle(labels, 100), edges: edgesFromPairs(rest) },
    };
  },
  plants(built) {
    const out: Plant[] = [];
    for (const e of built.reference!.edges) out.push({ code: "shared-edge", graph: withEdge(built.correct, e.from, e.to) });
    for (const e of built.correct.edges) out.push({ code: "missing-pair", graph: withoutEdge(built.correct, e.from, e.to) });
    return out;
  },
  findings(g, built) {
    const out = simpleFindings(g, 0);
    const mine = pairCounts(g);
    const theirs = pairCounts(built.reference!);
    for (const [a, b] of allPairs(ids(g))) {
      const k = pairKey(false, a, b);
      if (mine.has(k) && theirs.has(k)) out.push({ code: "shared-edge", step: 1, vertices: [a, b] });
      if (!mine.has(k) && !theirs.has(k)) out.push({ code: "missing-pair", step: 2, vertices: [a, b] });
    }
    return out;
  },
};

// ───────────────────────── complete bipartite ─────────────────────────

const bipartiteTemplate: Template = {
  id: "bipartite",
  edits: { edges: true, values: false },
  steps: [
    "Split the vertices into the two sides X and Y, and keep the graph simple.",
    "No edge joins two vertices on the same side.",
    "Complete bipartite: every vertex of X is joined to every vertex of Y.",
  ],
  misconceptions: {
    "edge-inside-part": "Joins two vertices on the same side of a bipartite graph.",
    "missing-cross-edge": "Leaves an X vertex and a Y vertex unjoined in a complete bipartite graph.",
    "not-simple": "Draws a loop or a parallel edge in a simple graph.",
  },
  task: (built) => {
    const x = built.correct.vertices.filter((v) => v.group === "X").length;
    const y = built.correct.vertices.length - x;
    return `This should be the complete bipartite graph K${x},${y} with X on the left and Y on the right, but exactly one edge is wrong or missing. Fix it.`;
  },
  build(level) {
    const [m, n] = level === 1 ? [2, 3] : level === 2 ? [3, 3] : [3, 4];
    const column = (count: number, x: number, group: "X" | "Y", prefix: string): Vertex[] =>
      Array.from({ length: count }, (_, i) => ({
        id: `${prefix}${i + 1}`, label: `${prefix}${i + 1}`, group, x, y: Math.round((HEIGHT * (i + 1)) / (count + 1)),
      }));
    const xs = column(m, 110, "X", "x");
    const ys = column(n, WIDTH - 110, "Y", "y");
    const pairs = xs.flatMap((a) => ys.map((b) => [a.id, b.id] as [string, string]));
    return { title: `Complete bipartite graph K${m},${n}`, correct: { directed: false, vertices: [...xs, ...ys], edges: edgesFromPairs(pairs) } };
  },
  plants(built) {
    const g = built.correct;
    const out: Plant[] = [];
    for (const group of ["X", "Y"] as const) {
      const side = g.vertices.filter((v) => v.group === group).map((v) => v.id);
      // Neighbours in the column only, so the planted edge isn't hidden behind a vertex.
      for (let i = 0; i + 1 < side.length; i++) out.push({ code: "edge-inside-part", graph: withEdge(g, side[i], side[i + 1]) });
    }
    for (const e of g.edges) out.push({ code: "missing-cross-edge", graph: withoutEdge(g, e.from, e.to) });
    return out;
  },
  findings(g) {
    const out = simpleFindings(g, 0);
    const mine = pairCounts(g);
    const side = new Map(g.vertices.map((v) => [v.id, v.group]));
    for (const [a, b] of allPairs(ids(g))) {
      const joined = mine.has(pairKey(false, a, b));
      const same = side.get(a) === side.get(b);
      if (joined && same) out.push({ code: "edge-inside-part", step: 1, vertices: [a, b] });
      if (!joined && !same) out.push({ code: "missing-cross-edge", step: 2, vertices: [a, b] });
    }
    return out;
  },
};

// ───────────────────────── hypercube ─────────────────────────

const differing = (a: string, b: string) => [...a].filter((c, i) => c !== b[i]).length;

const hypercubeTemplate: Template = {
  id: "hypercube",
  edits: { edges: true, values: false },
  steps: [
    "The vertices are all binary strings of length k, and the graph is simple.",
    "Two vertices are joined only if their strings differ in exactly one position.",
    "Every pair that differs in exactly one position is joined, so each vertex has degree k.",
  ],
  misconceptions: {
    "far-edge": "Joins two strings that differ in more than one position.",
    "missing-cube-edge": "Leaves out an edge between strings that differ in exactly one position.",
    "not-simple": "Draws a loop or a parallel edge in a simple graph.",
  },
  task: (built) => {
    const k = built.correct.vertices[0].id.length;
    return `This should be the hypercube Q${k}: two binary strings are joined exactly when they differ in one position. Exactly one edge is wrong or missing. Fix it.`;
  },
  build(level) {
    const k = level === 1 ? 2 : 3;
    const strings = Array.from({ length: 2 ** k }, (_, i) => i.toString(2).padStart(k, "0"));
    const place = (s: string) => {
      if (k === 2) return { x: s[0] === "0" ? 130 : 270, y: s[1] === "0" ? 220 : 80 };
      // A cube drawn as two offset squares: the first bit pushes the square back and up.
      const back = s[0] === "1";
      return { x: (s[1] === "0" ? 95 : 245) + (back ? 60 : 0), y: (s[2] === "0" ? 235 : 115) - (back ? 50 : 0) };
    };
    const vertices = strings.map((s) => ({ id: s, label: s, ...place(s) }));
    const pairs = allPairs(strings).filter(([a, b]) => differing(a, b) === 1);
    return { title: `Hypercube Q${k}`, correct: { directed: false, vertices, edges: edgesFromPairs(pairs) } };
  },
  plants(built) {
    const g = built.correct;
    const out: Plant[] = [];
    for (const [a, b] of allPairs(ids(g))) if (differing(a, b) === 2) out.push({ code: "far-edge", graph: withEdge(g, a, b) });
    for (const e of g.edges) out.push({ code: "missing-cube-edge", graph: withoutEdge(g, e.from, e.to) });
    return out;
  },
  findings(g) {
    const out = simpleFindings(g, 0);
    const mine = pairCounts(g);
    for (const [a, b] of allPairs(ids(g))) {
      const joined = mine.has(pairKey(false, a, b));
      const one = differing(a, b) === 1;
      if (joined && !one) out.push({ code: "far-edge", step: 1, vertices: [a, b] });
      if (!joined && one) out.push({ code: "missing-cube-edge", step: 2, vertices: [a, b] });
    }
    return out;
  },
};

// ───────────────────────── tournament ─────────────────────────

const tournamentTemplate: Template = {
  id: "tournament",
  edits: { edges: true, values: false },
  steps: [
    "Start from the complete graph: every pair of players meets.",
    "Each pair gets exactly one arrow, from the winner to the loser. Never two, never a loop.",
  ],
  misconceptions: {
    "unplayed-pair": "Leaves a pair of players without a game in a tournament.",
    "both-directions": "Gives a pair two arrows in a tournament, as if both players had won.",
    "not-simple": "Draws a loop in a tournament.",
  },
  task: () =>
    "This should be a tournament: every pair of players is joined by exactly one arrow, from winner to loser. Exactly one pair is wrong. Fix it.",
  build(level, r) {
    const labels = numbers(level === 3 ? 5 : 4);
    const pairs = allPairs(labels).map(([a, b]) => (r.next() < 0.5 ? [a, b] : [b, a]) as [string, string]);
    return { title: `A tournament on ${labels.length} players`, correct: { directed: true, vertices: onCircle(labels, 105), edges: edgesFromPairs(pairs) } };
  },
  plants(built) {
    const g = built.correct;
    const out: Plant[] = [];
    for (const e of g.edges) {
      out.push({ code: "both-directions", graph: withEdge(g, e.to, e.from) });
      out.push({ code: "unplayed-pair", graph: withoutEdge(g, e.from, e.to) });
    }
    return out;
  },
  findings(g) {
    const out: Finding[] = [];
    for (const e of g.edges) if (e.from === e.to) out.push({ code: "not-simple", step: 1, vertices: [e.from] });
    for (const [a, b] of allPairs(ids(g))) {
      const games = g.edges.filter((e) => (e.from === a && e.to === b) || (e.from === b && e.to === a)).length;
      if (games === 0) out.push({ code: "unplayed-pair", step: 0, vertices: [a, b] });
      if (games > 1) out.push({ code: "both-directions", step: 1, vertices: [a, b] });
    }
    return out;
  },
};

export const templates: Record<TemplateId, Template> = {
  degree: degreeTemplate,
  complement: complementTemplate,
  bipartite: bipartiteTemplate,
  hypercube: hypercubeTemplate,
  tournament: tournamentTemplate,
};

/** Every diagram one allowed edit away from `g`. Used to prove a planted mistake has a one-step fix. */
export function singleEdits(g: Graph, edits: Template["edits"]): Graph[] {
  const out: Graph[] = [];
  if (edits.values) {
    for (const v of g.vertices) {
      if (v.value === undefined || v.value === null) continue;
      for (let n = 0; n <= 12; n++) if (n !== v.value) out.push(withValue(g, v.id, n));
    }
  }
  if (edits.edges) {
    const all = ids(g);
    for (const a of all) {
      for (const b of all) {
        if (a === b || (!g.directed && a > b)) continue;
        out.push(withEdge(g, a, b));
      }
    }
    for (const e of g.edges) {
      const without = clone(g);
      without.edges = without.edges.filter((x) => x.id !== e.id);
      out.push(without);
    }
  }
  return out;
}
