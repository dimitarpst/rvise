"use client";

import type { CSSProperties } from "react";
import type { Fate } from "@/core/course";
import { spotSolution, type SpotFix, type SpotView } from "@/core/spot";

/**
 * The three exercises answered by tapping a part: a bar chart, two or three groups, a piece of code.
 * While the exercise is open every part can be tapped. Once it is over, `answer` says which part it was
 * and the exercise is drawn as the lecture has it, with that part marked.
 */
export function Spot({ view, tried, look, answer, busy, onTap }: {
  view: SpotView; tried: string[]; look: string[]; answer: { id: string; fix: SpotFix | null } | null; busy: boolean; onTap: (id: string) => void;
}) {
  const over = !!answer;
  const shown = answer?.fix ? spotSolution(view, { id: answer.id, fix: answer.fix }) : view;
  const tone = (id: string) => (answer?.id === id ? " sx-part-fixed" : tried.includes(id) ? " sx-part-tried" : !over && look.includes(id) ? " sx-part-look" : "");
  const tap = (id: string) => ({
    role: "button" as const, tabIndex: over ? -1 : 0, "aria-disabled": over || busy || tried.includes(id),
    onClick: () => !over && !busy && !tried.includes(id) && onTap(id),
    onKeyDown: (e: { key: string; preventDefault: () => void }) => {
      if ((e.key === "Enter" || e.key === " ") && !over && !busy && !tried.includes(id)) {
        e.preventDefault();
        onTap(id);
      }
    },
  });

  if (shown.form === "chart") return <Bars view={shown} tone={tone} tap={tap} look={over ? [] : look} over={over} />;
  if (shown.form === "reaction") return <Flask view={shown} tone={tone} tap={tap} over={over} />;

  if (shown.form === "groups") {
    return (
      <div className={`sx-groups sx-groups-${shown.groups.length}${over ? " sx-over" : ""}`}>
        {shown.groups.map((g) => (
          <section key={g.name} className={`sx-group${!over && look.length > 0 && g.items.some((i) => look.includes(i.id)) ? " sx-group-look" : ""}`}>
            <h3>{g.name}</h3>
            {g.items.map((i) => <span key={i.id} className={`sx-chip-part${tone(i.id)}`} {...tap(i.id)}>{i.text}</span>)}
          </section>
        ))}
      </div>
    );
  }

  return (
    <pre className={`sx-code${over ? " sx-over" : ""}`} aria-label={`${shown.language || "Code"} from the lecture`}>
      {shown.lines.map((line, n) => (
        <span key={n} className={`sx-code-line${!over && line.some((p) => p.id && look.includes(p.id)) ? " sx-code-look" : ""}`}>
          {line.length === 0 ? " " : line.map((p, i) => {
            const tint = p.tint ? ({ "--sx-tl": p.tint[0], "--sx-td": p.tint[1] } as CSSProperties) : undefined;
            return p.id
              ? <span key={i} className={`sx-tok${tone(p.id)}`} style={tint} {...tap(p.id)}>{p.text}</span>
              : <span key={i} className="sx-tok-still" style={tint}>{p.text}</span>;
          })}
        </span>
      ))}
    </pre>
  );
}

const W = 360, TOP = 34, PLOT = 132, NAMES = TOP + PLOT + 34;

/** A name on one or two lines, so a longer one still fits under its bar. */
function twoLines(label: string): string[] {
  if (label.length <= 12 || !label.includes(" ")) return [label];
  const words = label.split(" ");
  let best = 1, gap = Infinity;
  for (let i = 1; i < words.length; i++) {
    const d = Math.abs(words.slice(0, i).join(" ").length - words.slice(i).join(" ").length);
    if (d < gap) { gap = d; best = i; }
  }
  return [words.slice(0, best).join(" "), words.slice(best).join(" ")];
}

function Bars({ view, tone, tap, look, over }: {
  view: Extract<SpotView, { form: "chart" }>; tone: (id: string) => string; tap: (id: string) => object; look: string[]; over: boolean;
}) {
  const values = view.bars.map((b) => b.value);
  const max = Math.max(0, ...values), min = Math.min(0, ...values);
  const span = max - min || 1;
  const zero = TOP + (max / span) * PLOT;
  const slot = (W - 20) / view.bars.length;
  const width = Math.min(58, slot * 0.62);
  const marked = view.bars.map((b, i) => (look.includes(b.id) ? i : -1)).filter((i) => i >= 0);
  const text = (v: number) => `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v)}${view.unit}`;
  return (
    <figure className={`sx-chart${over ? " sx-over" : ""}`}>
      {view.title && <figcaption>{view.title}</figcaption>}
      <svg viewBox={`0 0 ${W} ${NAMES + 26}`} role="group" aria-label={view.title || "Bar chart"}>
        {marked.length > 0 && (
          <rect className="sx-chart-look" x={10 + marked[0] * slot + 3} y={8} width={(marked.at(-1)! - marked[0] + 1) * slot - 6} height={NAMES + 12} rx={14} />
        )}
        {view.bars.map((b, i) => {
          const x = 10 + i * slot + (slot - width) / 2;
          const h = Math.max((Math.abs(b.value) / span) * PLOT, 2);
          const y = b.value >= 0 ? zero - h : zero;
          const cx = x + width / 2;
          return (
            <g key={b.id} className={`sx-bar-part${tone(b.id)}`} {...tap(b.id)} aria-label={`${b.label}: ${text(b.value)}`}>
              <rect className="sx-bar-hit" x={10 + i * slot + 3} y={8} width={slot - 6} height={NAMES + 12} rx={12} />
              <rect className="sx-col" x={x} y={y} width={width} height={h} rx={5} />
              <text className="sx-bar-value" x={cx} y={b.value >= 0 ? y - 7 : y + h + 15}>{text(b.value)}</text>
              {twoLines(b.label).map((line, n) => <text key={n} className="sx-bar-name" x={cx} y={NAMES + n * 13}>{line}</text>)}
            </g>
          );
        })}
        <line className="sx-axis" x1={8} y1={zero} x2={W - 8} y2={zero} />
      </svg>
    </figure>
  );
}

// ───────────────────────── a reaction in a flask ─────────────────────────

// An Erlenmeyer flask: neck from x 156 to 204, body out to 62 and 298 at the bottom (y 250). The liquid's surface is
// at y 128. Three rows: gas above the neck, what stays in the liquid just under the surface, solids on the bottom.
const GLASS = "M156 30 L156 84 L64 238 Q58 250 72 250 L288 250 Q302 250 296 238 L204 84 L204 30";
const SURFACE = 128;
const sideAt = (y: number) => 156 - ((y - 84) * 92) / 154;
const LIQUID = `M${sideAt(SURFACE)} ${SURFACE} L64 238 Q58 250 72 250 L288 250 Q302 250 296 238 L${360 - sideAt(SURFACE)} ${SURFACE} Z`;
const LIQUID_ROW = SURFACE + 26;
const SOLID_ROW = 212;
/** Where labels in the liquid row may go: inside the glass at that height. */
const LIQUID_FROM = sideAt(LIQUID_ROW) + 2;

/** Spread `n` things evenly between `from` and `to`, centred. */
const spread = (n: number, from: number, to: number) => Array.from({ length: n }, (_, i) => from + ((i + 0.5) * (to - from)) / n);
/** The same "random" offsets every time for the same index: the drawing never jumps between renders. */
const jitter = (i: number, k: number) => {
  const x = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453;
  return x - Math.floor(x);
};

const FATE_LABEL: Record<Fate, string> = { gas: "gas ↑", precipitate: "solid ↓", dissolved: "dissolved", water: "water" };

/** A product's tag: its formula, and under it in small type where it goes. One compact piece, so tags never collide. */
function Label({ x, y, formula, fate }: { x: number; y: number; formula: string; fate: Fate }) {
  const w = Math.max(58, formula.length * 9 + 22);
  return (
    <g className="sx-flask-label">
      <rect x={x - w / 2} y={y - 20} width={w} height={40} rx={14} />
      <text x={x} y={y - 5}>{formula}</text>
      <text className="sx-flask-fate" x={x} y={y + 11}>{FATE_LABEL[fate]}</text>
    </g>
  );
}

/**
 * What was mixed, written above; then the flask after the reaction, each product drawn where it ends up:
 * bubbles that rise out of the neck, grains that settle to the bottom in their own colour, specks that stay
 * in the liquid. One product is the wrong substance, or is drawn going the wrong way. Every part can be tapped.
 */
function Flask({ view, tone, tap, over }: {
  view: Extract<SpotView, { form: "reaction" }>; tone: (id: string) => string; tap: (id: string) => object; over: boolean;
}) {
  const gas = view.products.filter((p) => p.fate === "gas");
  const solid = view.products.filter((p) => p.fate === "precipitate");
  const liquid = view.products.filter((p) => p.fate === "dissolved" || p.fate === "water");
  const gasX = spread(gas.length, 120, 240);
  const solidX = spread(solid.length, 110, 250);
  const liquidX = spread(liquid.length, LIQUID_FROM, 360 - LIQUID_FROM);
  return (
    <figure className={`sx-flask${over ? " sx-over" : ""}`}>
      <figcaption className="sx-flask-mixed">
        {view.reactants.map((r, i) => (
          <span key={r.id} className="sx-flask-mix">
            {i > 0 && <span className="sx-flask-plus">+</span>}
            <span className={`sx-chip-part sx-reagent${tone(r.id)}`} {...tap(r.id)}>{r.formula}</span>
          </span>
        ))}
        <span className="sx-flask-plus">→</span>
      </figcaption>
      <svg viewBox="0 -28 360 304" role="group" aria-label={`${view.reactants.map((r) => r.formula).join(" + ")}, after mixing`}>
        <path className="sx-flask-liquid" d={LIQUID} />
        <path className="sx-flask-glass" d={GLASS} />

        {gas.map((p, n) => (
          <g key={p.id} className={`sx-flask-part${tone(p.id)}`} {...tap(p.id)} aria-label={`${p.formula}, ${FATE_LABEL[p.fate]}`}>
            <rect className="sx-flask-hit" x={gasX[n] - 46} y={-28} width={92} height={SURFACE + 24} rx={14} />
            {Array.from({ length: 7 }, (_, i) => (
              <circle key={i} className="sx-bubble" cx={166 + jitter(i, n) * 28} cy={SURFACE - 4} r={3 + jitter(i, n + 7) * 3.5}
                style={{ animationDelay: `${(i * 0.37 + n * 0.2).toFixed(2)}s` }} />
            ))}
            <Label x={gasX[n]} y={6} formula={p.formula} fate={p.fate} />
          </g>
        ))}

        {liquid.map((p, n) => (
          <g key={p.id} className={`sx-flask-part${tone(p.id)}`} {...tap(p.id)} aria-label={`${p.formula}, ${FATE_LABEL[p.fate]}`}>
            <rect className="sx-flask-hit" x={liquidX[n] - 36} y={SURFACE + 2} width={72} height={58} rx={12} />
            {p.fate === "dissolved" && Array.from({ length: 9 }, (_, i) => (
              <circle key={i} className="sx-speck" cx={liquidX[n] - 34 + jitter(i, n + 3) * 68} cy={SURFACE + 10 + jitter(i, n + 5) * 54} r={1.8}
                style={{ animationDelay: `${(i * 0.41).toFixed(2)}s`, fill: p.color }} />
            ))}
            <Label x={liquidX[n]} y={LIQUID_ROW} formula={p.formula} fate={p.fate} />
          </g>
        ))}

        {solid.map((p, n) => (
          <g key={p.id} className={`sx-flask-part${tone(p.id)}`} {...tap(p.id)} aria-label={`${p.formula}, ${FATE_LABEL[p.fate]}`}>
            <rect className="sx-flask-hit" x={solidX[n] - 54} y={SOLID_ROW - 24} width={108} height={62} rx={12} />
            {Array.from({ length: 16 }, (_, i) => (
              <circle key={i} className="sx-grain" cx={solidX[n] - 46 + jitter(i, n + 11) * 92} cy={245 - jitter(i, n + 13) * 7} r={3 + jitter(i, n + 17) * 1.6}
                style={{ animationDelay: `${(i * 0.07).toFixed(2)}s`, fill: p.color }} />
            ))}
            <Label x={solidX[n]} y={SOLID_ROW} formula={p.formula} fate={p.fate} />
          </g>
        ))}
      </svg>
    </figure>
  );
}
