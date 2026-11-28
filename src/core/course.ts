import type { TemplateId } from "./templates";

/** A sentence from the lecture, and the same sentence with one thing changed so that it is false. */
export type Statement = {
  id: string;
  /** The slide the sentence comes from. */
  slide: number;
  right: string;
  wrong: string;
  /** Why the changed sentence is false. Shown only after the exercise is solved. */
  why: string;
};

/** A process from the lecture: its steps in order, and which step leads to which (by position in `steps`). */
export type Flow = {
  slide: number;
  steps: string[];
  arrows: [number, number][];
};

/** Numbers from one slide, drawn as bars. */
export type Chart = { slide: number; title: string; unit: string; bars: { label: string; value: number }[] };

/** Items the lecture sorts into two or three named groups. */
export type Groups = { slide: number; groups: { name: string; items: string[] }[] };

/** A piece of code from a slide, line by line. */
export type Code = { slide: number; language: string; lines: string[] };

/** Where a product of a reaction ends up: it leaves as a gas, settles out as a solid, stays dissolved, or is the water itself. */
export type Fate = "gas" | "precipitate" | "dissolved" | "water";

/**
 * A reaction from one slide: what is mixed, what comes out, and where each product goes. `instead` lists
 * wrong substances that could be shown in a product's place; `color` is the colour of a solid that settles.
 */
export type Reaction = {
  slide: number;
  reactants: string[];
  products: { formula: string; name: string; fate: Fate; color?: string; instead?: string[] }[];
};

export type Concept = {
  id: string;
  title: string;
  /** Where the lecture covers it, so feedback can point the student back to the source. */
  source: string;
  summary: string;
  /**
   * How the concept is practiced: one of the hand-written diagram types, "flow" for a process drawn as
   * boxes and arrows, "statement" for finding the false sentence, or one of the three where the student
   * taps the changed part: a bar "chart", two "groups", a piece of "code".
   */
  template: TemplateId | "statement" | "flow" | "chart" | "groups" | "code" | "reaction";
  /**
   * The exercise everyone meets first for this concept: the seed it is built from. Without it the first one
   * is drawn like any other. Set for a course that is shown to people, so its opening lesson is a known one.
   */
  firstSeed?: number;
  /** For a concept read from an uploaded lecture: the file and the slides it is on. */
  file?: string;
  from?: number;
  to?: number;
  /** Only for the "statement" kind. */
  statements?: Statement[];
  /** Only for the "flow" kind. */
  flow?: Flow;
  /** Only for the "chart", "groups" and "code" kinds. */
  chart?: Chart;
  groups?: Groups;
  code?: Code;
  /** Only for the "reaction" kind: drawn as a flask, with one product wrong or going the wrong way. */
  reaction?: Reaction;
};

export type Course = {
  id: string; title: string; lecture: string; concepts: Concept[];
  /** Made by a student from their own material. No lecturer has reviewed what was read from it. */
  personal?: boolean;
  /** A lecturer's course that anyone may try without its join code: it is offered as a topic on the try-it page. */
  tryable?: boolean;
};

/** The preloaded demo course: the opening lecture of a discrete maths unit on graph theory. */
export const demoCourse: Course = {
  id: "graphs-101",
  title: "Discrete Maths: Graph Theory",
  lecture: "Basic Concepts and Definitions",
  concepts: [
    {
      id: "degree",
      title: "Degree of a vertex",
      source: "slides 5 to 7",
      from: 5,
      to: 7,
      summary: "The degree of a vertex is the number of edge ends at it, so parallel edges count separately and a loop counts twice.",
      template: "degree",
    },
    {
      id: "complement",
      title: "Complement of a graph",
      source: "slides 8 to 11",
      from: 8,
      to: 11,
      summary: "The complement of a simple graph has the same vertices and joins exactly the pairs the graph leaves unjoined.",
      template: "complement",
    },
    {
      id: "bipartite",
      title: "Complete bipartite graphs",
      source: "slides 12 and 13",
      from: 12,
      to: 13,
      summary: "A bipartite graph has two sides with no edge inside a side. In a complete one every vertex is joined to every vertex on the other side.",
      template: "bipartite",
    },
    {
      id: "hypercube",
      title: "Hypercubes",
      source: "slide 17",
      from: 17,
      to: 17,
      summary: "The vertices of Qk are the binary strings of length k, joined exactly when they differ in one position.",
      template: "hypercube",
    },
    {
      id: "tournament",
      title: "Tournaments",
      source: "slides 24 and 25",
      from: 24,
      to: 25,
      summary: "A tournament orients a complete graph: every pair of players gets exactly one arrow, from winner to loser.",
      template: "tournament",
    },
  ],
};
