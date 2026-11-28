"use client";

import type { CSSProperties } from "react";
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
