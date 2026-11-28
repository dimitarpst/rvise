"use client";

import { useEffect, useId, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import type { Edge, Graph, Vertex } from "@/core/graph";

const W = 400;
const H = 300;
const R = 17;

type Selected = { kind: "vertex" | "edge"; id: string } | null;
type Point = { x: number; y: number };

const unit = (dx: number, dy: number): Point => {
  const d = Math.hypot(dx, dy) || 1;
  return { x: dx / d, y: dy / d };
};
/** Direction pointing away from the middle of the canvas, for placing loops and labels. */
const outward = (v: Point): Point => (Math.hypot(v.x - W / 2, v.y - H / 2) < 4 ? { x: 0, y: -1 } : unit(v.x - W / 2, v.y - H / 2));
/** A label too long for a pill is drawn as a box: a step of a process rather than a vertex. */
const boxed = (v: Vertex) => v.label.length > 4;
const half = (v: Vertex) => (boxed(v) ? { w: Math.max(26, v.label.length * 3.4 + 12), h: 15 } : { w: R, h: R });
/** How far from a vertex's middle its outline is, going in a direction. A circle for vertices, a rectangle for boxes. */
const reach = (v: Vertex, dir: Point) => {
  if (!boxed(v)) return R;
  const { w, h } = half(v);
  return Math.min(Math.abs(dir.x) < 1e-6 ? Infinity : w / Math.abs(dir.x), Math.abs(dir.y) < 1e-6 ? Infinity : h / Math.abs(dir.y));
};
const pair = (e: Edge) => (e.from <= e.to ? `${e.from}|${e.to}` : `${e.to}|${e.from}`);

/** Path for each edge. Edges sharing a pair fan out as curves; loops sit on the outside of their vertex. */
function shapes(g: Graph) {
  const at = new Map(g.vertices.map((v) => [v.id, v]));
  const groups = new Map<string, Edge[]>();
  for (const e of g.edges) groups.set(pair(e), [...(groups.get(pair(e)) ?? []), e]);
  const out: { edge: Edge; d: string; loop: boolean }[] = [];
  for (const [key, edges] of groups) {
    const [aId, bId] = key.split("|");
    const a = at.get(aId);
    const b = at.get(bId);
    if (!a || !b) continue;
    edges.forEach((edge, i) => {
      if (aId === bId) {
        const o = outward(a);
        const r = 13 + i * 6;
        const c = { x: a.x + o.x * (R + r - 5), y: a.y + o.y * (R + r - 5) };
        out.push({ edge, loop: true, d: `M ${c.x - r} ${c.y} a ${r} ${r} 0 1 0 ${2 * r} 0 a ${r} ${r} 0 1 0 ${-2 * r} 0` });
        return;
      }
      const offset = (i - (edges.length - 1) / 2) * 26;
      const n = unit(-(b.y - a.y), b.x - a.x);
      const ctrl = { x: (a.x + b.x) / 2 + n.x * offset, y: (a.y + b.y) / 2 + n.y * offset };
      const from = at.get(edge.from)!;
      const to = at.get(edge.to)!;
      const leave = unit(ctrl.x - from.x, ctrl.y - from.y);
      const arrive = unit(ctrl.x - to.x, ctrl.y - to.y);
      const start = reach(from, leave);
      const gap = reach(to, arrive) + (g.directed ? 5 : 0);
      const p0 = { x: from.x + leave.x * start, y: from.y + leave.y * start };
      const p1 = { x: to.x + arrive.x * gap, y: to.y + arrive.y * gap };
      out.push({ edge, loop: false, d: `M ${p0.x} ${p0.y} Q ${ctrl.x} ${ctrl.y} ${p1.x} ${p1.y}` });
    });
  }
  return out;
}

export function GraphCanvas(props: {
  graph: Graph;
  label: string;
  edits?: { edges: boolean; values: boolean };
  onChange?: (g: Graph) => void;
  small?: boolean;
}) {
  const { graph, onChange } = props;
  const edits = onChange ? (props.edits ?? { edges: false, values: false }) : { edges: false, values: false };
  const svg = useRef<SVGSVGElement>(null);
  const drag = useRef<{ id: string; moved: boolean; x: number; y: number } | null>(null);
  const [selected, setSelected] = useState<Selected>(null);
  const uid = `m${useId().replace(/[^a-zA-Z0-9]/g, "")}`;

  // A selection that points at something no longer in the diagram is dropped.
  const live =
    onChange && selected && (selected.kind === "vertex" ? graph.vertices.some((v) => v.id === selected.id) : graph.edges.some((e) => e.id === selected.id))
      ? selected
      : null;
  const vertex = live?.kind === "vertex" ? graph.vertices.find((v) => v.id === live.id)! : null;
  const edge = live?.kind === "edge" ? graph.edges.find((e) => e.id === live.id)! : null;
  const name = (id: string) => graph.vertices.find((v) => v.id === id)?.label ?? id;

  const toSvg = (e: { clientX: number; clientY: number }): Point => {
    const m = svg.current?.getScreenCTM();
    if (!m) return { x: 0, y: 0 };
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
    return { x: p.x, y: p.y };
  };

  const change = (next: Partial<Graph>) => onChange?.({ ...graph, ...next });
  const removeEdge = (id: string) => {
    change({ edges: graph.edges.filter((e) => e.id !== id) });
    setSelected(null);
  };
  const addEdge = (from: string, to: string) => {
    // A process has one arrow from a step to another, never two. (A graph of vertices may have parallel edges.)
    if (graph.vertices.some(boxed) && (from === to || graph.edges.some((e) => e.from === from && e.to === to))) return;
    const used = new Set(graph.edges.map((e) => e.id));
    let n = 1;
    while (used.has(`e${n}`)) n++;
    change({ edges: [...graph.edges, { id: `e${n}`, from, to }] });
  };
  const setValue = (id: string, value: number) =>
    change({ vertices: graph.vertices.map((v) => (v.id === id ? { ...v, value: Math.max(0, Math.min(12, value)) } : v)) });

  const tapVertex = (id: string) => {
    if (edits.edges && live?.kind === "vertex" && live.id !== id) {
      addEdge(live.id, id);
      setSelected(null);
    } else if (live?.kind === "vertex" && live.id === id) setSelected(null);
    else if (edits.edges || edits.values) setSelected({ kind: "vertex", id });
  };

  const down = (e: ReactPointerEvent, v: Vertex) => {
    if (!onChange) return;
    e.stopPropagation();
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    const p = toSvg(e);
    drag.current = { id: v.id, moved: false, x: p.x - v.x, y: p.y - v.y };
  };
  const move = (e: ReactPointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const p = toSvg(e);
    const v = graph.vertices.find((q) => q.id === d.id);
    const size = v ? half(v) : { w: R, h: R };
    const x = Math.round(Math.max(size.w + 6, Math.min(W - size.w - 6, p.x - d.x)));
    const y = Math.round(Math.max(size.h + 6, Math.min(H - size.h - 6, p.y - d.y)));
    if (!v || (!d.moved && Math.hypot(x - v.x, y - v.y) < 4)) return;
    d.moved = true;
    change({ vertices: graph.vertices.map((q) => (q.id === d.id ? { ...q, x, y } : q)) });
  };
  const up = (id: string) => {
    const d = drag.current;
    drag.current = null;
    if (d && !d.moved) tapVertex(id);
  };

  useEffect(() => {
    if (!edge || !edits.edges) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Delete" && e.key !== "Backspace") return;
      if (/^(INPUT|TEXTAREA)$/.test((e.target as Element)?.tagName ?? "")) return;
      e.preventDefault();
      removeEdge(edge.id);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const hasValues = graph.vertices.some((v) => v.value !== undefined && v.value !== null);
  const boxes = graph.vertices.some(boxed);
  const idle = edits.edges
    ? boxes
      ? "Tap an arrow to remove it. Tap a box, then the box it leads to, to draw one. Drag to tidy up."
      : graph.directed
      ? "Tap the winner, then the loser, to add an arrow. Tap an arrow to remove it. Drag to tidy up."
      : "Tap a vertex, then another, to add an edge. Tap an edge to remove it. Drag to tidy up."
    : edits.values
      ? "Tap a vertex to change its label. Drag to tidy up."
      : "";

  return (
    <div className={`sx-canvas${props.small ? " sx-canvas-small" : ""}`}>
      <svg ref={svg} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={props.label} onPointerDown={() => setSelected(null)}>
        <defs>
          <marker id={uid} viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
            <path d="M 0 1 L 9 5 L 0 9 z" className="sx-arrow" />
          </marker>
          <marker id={`${uid}s`} viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
            <path d="M 0 1 L 9 5 L 0 9 z" className="sx-arrow sx-arrow-on" />
          </marker>
        </defs>
        {shapes(graph).map(({ edge: e, d, loop }) => {
          const on = edge?.id === e.id;
          return (
            <g key={e.id}>
              <path d={d} className={`sx-edge${on ? " sx-on" : ""}`} markerEnd={graph.directed && !loop ? `url(#${on ? `${uid}s` : uid})` : undefined} />
              {edits.edges && (
                <path
                  d={d}
                  className="sx-edge-hit"
                  onPointerDown={(ev) => {
                    ev.stopPropagation();
                    setSelected(on ? null : { kind: "edge", id: e.id });
                  }}
                />
              )}
            </g>
          );
        })}
        {graph.vertices.map((v) => {
          const o = outward(v);
          const on = vertex?.id === v.id;
          const wide = v.label.length > 2;
          const box = boxed(v) ? half(v) : null;
          return (
            <g key={v.id}>
              {hasValues && v.value !== undefined && v.value !== null && (
                <g transform={`translate(${v.x + o.x * 36} ${v.y + o.y * 34})`} className={`sx-value${on ? " sx-on" : ""}`}>
                  <rect x={-13} y={-11} width={26} height={22} rx={11} />
                  <text dy="0.36em">{v.value}</text>
                </g>
              )}
              <g
                transform={`translate(${v.x} ${v.y})`}
                className={`sx-vertex${on ? " sx-on" : ""}${v.group ? ` sx-side-${v.group}` : ""}${onChange ? " sx-live" : ""}`}
                onPointerDown={(e) => down(e, v)}
                onPointerMove={move}
                onPointerUp={() => up(v.id)}
                onPointerCancel={() => (drag.current = null)}
              >
                {box ? (
                  <rect x={-box.w} y={-box.h} width={2 * box.w} height={2 * box.h} rx={10} />
                ) : wide ? (
                  <rect x={-R - 5} y={-R + 2} width={2 * R + 10} height={2 * R - 4} rx={R - 2} />
                ) : (
                  <circle r={R} />
                )}
                <text dy="0.36em" className={box ? "sx-box" : wide ? "sx-wide" : undefined}>{v.label}</text>
              </g>
            </g>
          );
        })}
      </svg>
      {onChange && (
        <div className="sx-tools" aria-live="polite">
          {vertex && edits.values ? (
            <>
              <span>Label of vertex {vertex.label}</span>
              <span className="sx-stepper">
                <button type="button" aria-label="One less" onClick={() => setValue(vertex.id, (vertex.value ?? 0) - 1)}>−</button>
                <b>{vertex.value ?? 0}</b>
                <button type="button" aria-label="One more" onClick={() => setValue(vertex.id, (vertex.value ?? 0) + 1)}>+</button>
              </span>
            </>
          ) : vertex && edits.edges ? (
            <>
              <span>{boxes ? `From ${vertex.label}: now tap the box it leads to.` : `From ${vertex.label}: tap another vertex to add ${graph.directed ? "an arrow" : "an edge"}.`}</span>
              <button type="button" className="sx-link" onClick={() => setSelected(null)}>Cancel</button>
            </>
          ) : edge && edits.edges ? (
            <>
              <span>{graph.directed ? `Arrow ${name(edge.from)} → ${name(edge.to)}` : `Edge ${name(edge.from)} – ${name(edge.to)}`}</span>
              <button type="button" className="sx-chip" onClick={() => removeEdge(edge.id)}>Remove</button>
            </>
          ) : (
            <span className="sx-muted">{idle}</span>
          )}
        </div>
      )}
    </div>
  );
}
