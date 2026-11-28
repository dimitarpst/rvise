import * as z from "zod";

/**
 * The diagram a student edits. Loops and parallel edges are allowed, because the lecture's
 * first example has both. `value` is the number written next to a vertex (its claimed degree),
 * and `group` puts a vertex on one side of a bipartition.
 */
export const VertexSchema = z.object({
  id: z.string().min(1).max(12),
  label: z.string().max(12),
  x: z.number().finite(),
  y: z.number().finite(),
  value: z.number().int().min(0).max(99).nullable().optional(),
  group: z.enum(["X", "Y"]).optional(),
});

export const EdgeSchema = z.object({
  id: z.string().min(1).max(24),
  from: z.string().min(1).max(12),
  to: z.string().min(1).max(12),
});

export const GraphSchema = z.object({
  directed: z.boolean(),
  vertices: z.array(VertexSchema).min(1).max(16),
  edges: z.array(EdgeSchema).max(64),
});

export type Vertex = z.infer<typeof VertexSchema>;
export type Edge = z.infer<typeof EdgeSchema>;
export type Graph = z.infer<typeof GraphSchema>;

export const WIDTH = 400;
export const HEIGHT = 300;

/** The pair an edge joins: unordered for a graph, ordered for a digraph. */
export function pairKey(directed: boolean, from: string, to: string): string {
  return directed || from <= to ? `${from}>${to}` : `${to}>${from}`;
}

/** How many edges join each pair. */
export function pairCounts(g: Graph): Map<string, number> {
  const counts = new Map<string, number>();
  for (const e of g.edges) {
    const k = pairKey(g.directed, e.from, e.to);
    counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  return counts;
}

/** Degree in an undirected graph: edges at the vertex, a loop counting twice. */
export function degree(g: Graph, id: string): number {
  let d = 0;
  for (const e of g.edges) {
    if (e.from === id) d++;
    if (e.to === id) d++;
  }
  return d;
}

export const outdegree = (g: Graph, id: string) => g.edges.filter((e) => e.from === id).length;
export const indegree = (g: Graph, id: string) => g.edges.filter((e) => e.to === id).length;

/** Distinct other vertices joined to this one. */
export function neighbours(g: Graph, id: string): Set<string> {
  const out = new Set<string>();
  for (const e of g.edges) {
    if (e.from === id && e.to !== id) out.add(e.to);
    if (e.to === id && e.from !== id) out.add(e.from);
  }
  return out;
}

export const loopsAt = (g: Graph, id: string) => g.edges.filter((e) => e.from === id && e.to === id).length;

export function clone(g: Graph): Graph {
  return { directed: g.directed, vertices: g.vertices.map((v) => ({ ...v })), edges: g.edges.map((e) => ({ ...e })) };
}

/** Next free edge id of the form e1, e2, ... */
export function freshEdgeId(g: Graph): string {
  const used = new Set(g.edges.map((e) => e.id));
  for (let i = 1; ; i++) if (!used.has(`e${i}`)) return `e${i}`;
}

export function withEdge(g: Graph, from: string, to: string): Graph {
  const out = clone(g);
  out.edges.push({ id: freshEdgeId(out), from, to });
  return out;
}

/** Removes one edge joining the pair, if there is one. */
export function withoutEdge(g: Graph, from: string, to: string): Graph {
  const out = clone(g);
  const k = pairKey(g.directed, from, to);
  const i = out.edges.findIndex((e) => pairKey(g.directed, e.from, e.to) === k);
  if (i >= 0) out.edges.splice(i, 1);
  return out;
}

export function withValue(g: Graph, id: string, value: number): Graph {
  const out = clone(g);
  const v = out.vertices.find((x) => x.id === id);
  if (v) v.value = value;
  return out;
}

/** Every unordered pair of distinct vertex ids. */
export function allPairs(ids: readonly string[]): [string, string][] {
  const out: [string, string][] = [];
  for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) out.push([ids[i], ids[j]]);
  return out;
}

/** Vertices evenly on a circle, the first one at the top. */
export function onCircle(labels: readonly string[], radius = 110, cx = WIDTH / 2, cy = HEIGHT / 2): Vertex[] {
  return labels.map((label, i) => {
    const a = -Math.PI / 2 + (2 * Math.PI * i) / labels.length;
    return { id: label, label, x: Math.round(cx + radius * Math.cos(a)), y: Math.round(cy + radius * Math.sin(a)) };
  });
}

export function edgesFromPairs(pairs: readonly (readonly [string, string])[]): Edge[] {
  return pairs.map(([from, to], i) => ({ id: `e${i + 1}`, from, to }));
}

/** True when two graphs have the same edges between the same vertices, positions ignored. */
export function sameEdges(a: Graph, b: Graph): boolean {
  const ca = pairCounts(a);
  const cb = pairCounts(b);
  if (ca.size !== cb.size) return false;
  for (const [k, n] of ca) if (cb.get(k) !== n) return false;
  return true;
}
