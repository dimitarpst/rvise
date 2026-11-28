import type { Chart, Code, Concept, Fate, Groups, Reaction } from "./course";
import { rng } from "./rng";
import type { Level } from "./templates";

// Three more kinds of exercise, all played the same way: something from the lecture is shown with one
// part changed, and the student taps that part. A bar chart with one bar off, two groups with one item
// in the wrong group, a piece of code with one token swapped. Code plants the change and knows where
// it is, so code does the checking, for any subject.

export type SpotKind = "chart" | "groups" | "code" | "reaction";
export const SPOT_KINDS: readonly SpotKind[] = ["chart", "groups", "code", "reaction"];
export const isSpot = (template: string): template is SpotKind => (SPOT_KINDS as readonly string[]).includes(template);

/** A piece of a code line. Only pieces with an id can be tapped. `tint` is its colour, light then dark. */
export type Piece = { id: string | null; text: string; tint?: [string, string] };

/** The exercise as the student sees it. */
export type SpotView =
  | { form: "chart"; title: string; unit: string; bars: { id: string; label: string; value: number }[] }
  | { form: "groups"; groups: { name: string; items: { id: string; text: string }[] }[] }
  | { form: "code"; language: string; lines: Piece[][] }
  | {
      form: "reaction";
      /** What is mixed. Tappable too, though the change is never there: otherwise a reaction with two products would be a coin toss. */
      reactants: { id: string; formula: string }[];
      products: { id: string; formula: string; fate: Fate; color?: string }[];
    };

export type SpotSpec = {
  template: SpotKind;
  level: Level;
  seed: number;
  /** Kept with the exercise so a later edit of the course can't change it. */
  shown: SpotView;
};

/** How the changed part reads once it is put right. */
export type SpotFix = { value?: number; group?: number; text?: string; fate?: Fate };

/** What was changed. Never sent to the student or the assistant before the exercise is over. */
export type SpotPlant = {
  id: string;
  slide: number;
  /** The part as the lecture has it, and as it was shown, in words. */
  was: string;
  shown: string;
  /** What the lecture has there, as one sentence for the student. */
  says: string;
  fix: SpotFix;
  /** The parts to look at again after a first miss: the changed one and its neighbours. */
  near: string[];
};

export const MIN_BARS = 3;
export const MAX_BARS = 6;
export const MAX_BAR_LABEL = 22;
export const MIN_GROUP_ITEMS = 4;
export const MAX_GROUP_ITEMS = 8;
export const MAX_GROUP_ITEM = 30;
export const MIN_CODE_LINES = 3;
export const MAX_CODE_LINES = 14;

export const spotSteps: Record<SpotKind, readonly string[]> = {
  chart: ["Every bar has to show the number the lecture gives."],
  groups: ["Every item has to sit in the group the lecture puts it in."],
  code: ["Every line has to read as it does in the lecture."],
  reaction: ["Every product has to be the one the lecture gives, and go where the lecture says: up as a gas, down as a solid, or stay in the liquid."],
};
export const spotTask = (kind: SpotKind) =>
  kind === "chart" ? "One bar is not what the lecture shows. Tap it."
    : kind === "groups" ? "One item is in the wrong group. Tap it."
      : kind === "code" ? "One token is not as in the lecture. Tap it."
        : "One product is wrong, or ends up in the wrong place. Tap it.";

const number = (v: number) => `${v < 0 ? "−" : ""}${Math.abs(v)}`;
const round = (v: number) => Math.round(v * 10) / 10;

// ───────────────────────── chart ─────────────────────────

function buildChart(chart: Chart, level: Level, seed: number, avoid?: string): { shown: SpotView; planted: SpotPlant } {
  const r = rng(seed);
  const bars = chart.bars.map((b, i) => ({ id: `b${i + 1}`, label: b.label, value: b.value }));
  const taken = new Set(bars.map((b) => b.value));
  const order = (values: number[]) => values.map((v, i) => [v, i] as const).sort((a, b) => a[0] - b[0]).map(([, i]) => i).join();
  const before = order(bars.map((b) => b.value));
  const biggest = Math.max(...bars.map((b) => Math.abs(b.value)), 1);
  const whole = bars.every((b) => Number.isInteger(b.value));
  const options: { i: number; value: number; loud: boolean }[] = [];
  bars.forEach((b, i) => {
    const tries = (b.value === 0 ? [biggest / 2] : [-b.value, b.value * 2, b.value / 2]).map(whole ? Math.round : round);
    for (const value of tries) {
      // Nothing taller than the tallest bar by much: that would flatten the rest of the chart and give itself away.
      if (value === b.value || taken.has(value) || Math.abs(value) > biggest * 1.25) continue;
      const after = order(bars.map((x, j) => (j === i ? value : x.value)));
      // A change that reorders the bars, or flips one below the line, can be seen without remembering the exact number.
      options.push({ i, value, loud: after !== before || Math.sign(value) !== Math.sign(b.value) });
    }
  });
  if (!options.length) throw new Error("No bar can be changed.");
  const wanted = options.filter((o) => (level === 1 ? o.loud : level === 3 ? !o.loud : true));
  const pool = (wanted.length ? wanted : options).filter((o) => bars[o.i].id !== avoid);
  const pick = r.pick(pool.length ? pool : options);
  const target = bars[pick.i];
  const near = [bars[pick.i - 1], target, bars[pick.i + 1]].filter(Boolean).map((b) => b.id);
  // With three bars the neighbours are all of them, which narrows nothing down.
  if (near.length === bars.length) near.splice(near.indexOf(target.id) === 0 ? near.length - 1 : 0, 1);
  return {
    shown: { form: "chart", title: chart.title, unit: chart.unit, bars: bars.map((b, i) => (i === pick.i ? { ...b, value: pick.value } : b)) },
    planted: {
      id: target.id, slide: chart.slide, near,
      was: `${target.label}: ${number(target.value)}${chart.unit}`,
      shown: `${target.label}: ${number(pick.value)}${chart.unit}`,
      says: `Slide ${chart.slide} gives ${number(target.value)}${chart.unit} for "${target.label}", not ${number(pick.value)}${chart.unit}.`,
      fix: { value: target.value },
    },
  };
}

// ───────────────────────── groups ─────────────────────────

function buildGroups(g: Groups, _level: Level, seed: number, avoid?: string): { shown: SpotView; planted: SpotPlant } {
  const r = rng(seed);
  let n = 0;
  const groups = g.groups.map((x) => ({ name: x.name, items: x.items.map((text) => ({ id: `i${++n}`, text })) }));
  // An item can leave only a group that keeps at least one other item.
  const movable = groups.flatMap((x, from) => (x.items.length > 1 ? x.items.map((item) => ({ item, from })) : []));
  if (!movable.length) throw new Error("No item can be moved.");
  const pool = movable.filter((m) => m.item.id !== avoid);
  const pick = r.pick(pool.length ? pool : movable);
  const to = r.pick(groups.map((_, i) => i).filter((i) => i !== pick.from));
  const shown = groups.map((x, i) => ({
    name: x.name,
    items: r.shuffle(i === pick.from ? x.items.filter((it) => it.id !== pick.item.id) : i === to ? [...x.items, pick.item] : x.items),
  }));
  return {
    shown: { form: "groups", groups: shown },
    planted: {
      id: pick.item.id, slide: g.slide, near: shown[to].items.map((it) => it.id),
      was: `"${pick.item.text}" under "${groups[pick.from].name}"`,
      shown: `"${pick.item.text}" under "${groups[to].name}"`,
      says: `Slide ${g.slide} puts "${pick.item.text}" under "${groups[pick.from].name}", not under "${groups[to].name}".`,
      fix: { group: pick.from },
    },
  };
}

// ───────────────────────── code ─────────────────────────

const HASH_COMMENTS = new Set(["python", "py", "ruby", "rb", "bash", "sh", "shell", "r", "yaml", "perl"]);
const PIECE = /\s+|[A-Za-z_][A-Za-z0-9_]*|\d+(?:\.\d+)?|\*\*|\+\+|--|->|=>|[=!<>+\-*/%]=|&&|\|\||<<|>>|./g;
const SWAPS: Record<string, string> = {
  "+": "-", "-": "+", "*": "/", "/": "*", "<": ">", ">": "<", "<=": ">=", ">=": "<=", "==": "!=", "!=": "==",
  "&&": "||", "||": "&&", and: "or", or: "and", min: "max", max: "min",
};
const QUIET_SWAPS: Record<string, string> = { True: "False", False: "True", true: "false", false: "true" };
const SPACED = new Set(["<", ">", "-", "/", "*"]);

/** Splits code into pieces and says which of them could be swapped for something else. Comments and strings are left alone. */
export function codePieces(code: Code): { lines: Piece[][]; swaps: { id: string; line: number; to: string; quiet: boolean }[] } {
  const hash = HASH_COMMENTS.has(code.language.toLowerCase());
  let n = 0;
  const swaps: { id: string; line: number; to: string; quiet: boolean }[] = [];
  const lines = code.lines.map((line, li) => {
    const raw = line.match(PIECE) ?? [];
    let quote: string | null = null;
    let comment = false;
    return raw.map((text, i): Piece => {
      if (/^\s+$/.test(text)) return { id: null, text };
      if (!quote && !comment && ((hash && text === "#") || (!hash && text === "/" && raw[i + 1] === "/"))) comment = true;
      const inside = comment || quote !== null;
      if (!comment && (text === '"' || text === "'" || text === "`")) quote = quote === null ? text : quote === text ? null : quote;
      if (inside || quote !== null || /^[()[\]{},;:.'"`\\@#$?~^|&!=]$/.test(text)) return { id: null, text };
      const id = `t${++n}`;
      const spaced = /^\s+$/.test(raw[i - 1] ?? " ") && /^\s+$/.test(raw[i + 1] ?? " ");
      if (text in SWAPS && (!SPACED.has(text) || spaced)) swaps.push({ id, line: li, to: SWAPS[text], quiet: false });
      else if (text in QUIET_SWAPS) swaps.push({ id, line: li, to: QUIET_SWAPS[text], quiet: true });
      else if (/^\d+$/.test(text) && text.length < 4) swaps.push({ id, line: li, to: String(Number(text) + 1), quiet: true });
      return { id, text };
    });
  });
  return { lines, swaps };
}

function buildCode(code: Code, level: Level, seed: number, avoid?: string): { shown: SpotView; planted: SpotPlant } {
  const r = rng(seed);
  const { lines, swaps } = codePieces(code);
  if (!swaps.length) throw new Error("Nothing in the code can be swapped.");
  // An operator is the plain case; a number or a truth value off by one is the harder one.
  const wanted = swaps.filter((s) => (level === 1 ? !s.quiet : true));
  const pool = (wanted.length ? wanted : swaps).filter((s) => s.id !== avoid);
  const pick = r.pick(pool.length ? pool : swaps);
  let was = "";
  const shown = lines.map((line) => line.map((p) => {
    if (p.id !== pick.id) return p;
    was = p.text;
    return { ...p, text: pick.to };
  }));
  return {
    shown: { form: "code", language: code.language, lines: shown },
    planted: {
      id: pick.id, slide: code.slide, near: shown[pick.line].flatMap((p) => (p.id ? [p.id] : [])),
      was: `\`${code.lines[pick.line].trim()}\``,
      shown: `\`${shown[pick.line].map((p) => p.text).join("").trim()}\``,
      says: `Slide ${code.slide} has "${was}" there, not "${pick.to}".`,
      fix: { text: was },
    },
  };
}

// ───────────────────────── reaction ─────────────────────────

export const FATE_WORDS: Record<Fate, string> = { gas: "gas", precipitate: "solid", dissolved: "dissolved", water: "water" };
const DOES: Record<Fate, string> = { gas: "leaves as a gas", precipitate: "settles out as a solid", dissolved: "stays dissolved", water: "stays as water" };
const DOESNT: Record<Fate, string> = { gas: "leave as a gas", precipitate: "settle out as a solid", dissolved: "stay dissolved", water: "stay as water" };

function buildReaction(reaction: Reaction, level: Level, seed: number, avoid?: string): { shown: SpotView; planted: SpotPlant } {
  const r = rng(seed);
  const reactants = reaction.reactants.map((formula, i) => ({ id: `r${i + 1}`, formula }));
  const products = reaction.products.map((p, i) => ({ id: `p${i + 1}`, formula: p.formula, fate: p.fate, color: p.color }));
  type Option = { i: number; fate?: Fate; formula?: string; loud: boolean };
  const options: Option[] = [];
  reaction.products.forEach((p, i) => {
    // Water is the liquid itself, so only water can "stay as water"; and water staying dissolved would be no change.
    const elsewhere = (["gas", "precipitate", "dissolved"] as Fate[]).filter((f) => f !== p.fate && !(p.fate === "water" && f === "dissolved"));
    // Going the wrong way can be seen in the drawing; the wrong substance has to be known.
    for (const fate of elsewhere) options.push({ i, fate, loud: true });
    for (const formula of p.instead ?? []) options.push({ i, formula, loud: false });
  });
  if (!options.length) throw new Error("Nothing in the reaction can be changed.");
  const wanted = options.filter((o) => (level === 1 ? o.loud : level === 3 ? !o.loud : true));
  const pool = (wanted.length ? wanted : options).filter((o) => products[o.i].id !== avoid);
  const pick = r.pick(pool.length ? pool : options);
  const real = reaction.products[pick.i];
  const target = products[pick.i];
  const mixed = reaction.reactants.join(" + ");
  const shown = products.map((p, i) => (i !== pick.i ? p : pick.fate ? { ...p, fate: pick.fate } : { ...p, formula: pick.formula! }));
  const changed = shown[pick.i];
  return {
    shown: { form: "reaction", reactants, products: shown },
    planted: {
      id: target.id, slide: reaction.slide,
      // After a first miss: the products, not what was mixed.
      near: products.length > 2 ? products.map((p) => p.id) : [],
      was: `${real.formula}: ${DOES[real.fate]}`,
      shown: `${changed.formula}: ${DOES[changed.fate]}`,
      says: pick.fate
        ? `Slide ${reaction.slide}: ${real.formula} ${DOES[real.fate]}, it doesn't ${DOESNT[pick.fate]}.`
        : `Slide ${reaction.slide}: ${mixed} gives ${real.formula} (${real.name}), not ${pick.formula}.`,
      fix: pick.fate ? { fate: real.fate } : { text: real.formula },
    },
  };
}

// ───────────────────────── all of them ─────────────────────────

/** Builds one exercise for a concept of one of these kinds. The same seed gives the same exercise. */
export function buildSpot(concept: Concept, level: Level, seed: number, avoid?: string): { spec: SpotSpec; planted: SpotPlant } {
  const kind = concept.template;
  const made =
    kind === "chart" && concept.chart ? buildChart(concept.chart, level, seed, avoid)
      : kind === "groups" && concept.groups ? buildGroups(concept.groups, level, seed, avoid)
        : kind === "code" && concept.code ? buildCode(concept.code, level, seed, avoid)
          : kind === "reaction" && concept.reaction ? buildReaction(concept.reaction, level, seed, avoid)
            : null;
  if (!made || !isSpot(kind)) throw new Error(`Concept ${concept.id} has nothing to build a ${kind} exercise from.`);
  return { spec: { template: kind, level, seed, shown: made.shown }, planted: made.planted };
}

/** Every part of an exercise that can be tapped. */
export function spotParts(view: SpotView): string[] {
  if (view.form === "chart") return view.bars.map((b) => b.id);
  if (view.form === "groups") return view.groups.flatMap((g) => g.items.map((i) => i.id));
  if (view.form === "reaction") return [...view.reactants, ...view.products].map((p) => p.id);
  return view.lines.flatMap((line) => line.flatMap((p) => (p.id ? [p.id] : [])));
}

/** The exercise as the lecture has it, for showing once it is over. */
export function spotSolution(view: SpotView, planted: Pick<SpotPlant, "id" | "fix">): SpotView {
  if (view.form === "chart") return { ...view, bars: view.bars.map((b) => (b.id === planted.id ? { ...b, value: planted.fix.value ?? b.value } : b)) };
  if (view.form === "reaction") {
    return { ...view, products: view.products.map((p) => (p.id === planted.id ? { ...p, fate: planted.fix.fate ?? p.fate, formula: planted.fix.text ?? p.formula } : p)) };
  }
  if (view.form === "code") return { ...view, lines: view.lines.map((line) => line.map((p) => (p.id === planted.id ? { ...p, text: planted.fix.text ?? p.text } : p))) };
  const moved = view.groups.flatMap((g) => g.items).find((i) => i.id === planted.id);
  return {
    ...view,
    groups: view.groups.map((g, i) => ({
      name: g.name,
      items: i === planted.fix.group && moved ? [...g.items.filter((x) => x.id !== planted.id), moved] : g.items.filter((x) => x.id !== planted.id),
    })),
  };
}

/** What the lecture says about the changed part, in one sentence. Only for after the exercise is over. */
export const spotSays = (planted: SpotPlant) => planted.says ?? `Slide ${planted.slide} has ${planted.was}, not ${planted.shown}.`;
