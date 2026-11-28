import type { TemplateId } from "./templates";

export type Concept = {
  id: string;
  title: string;
  /** Where the lecture covers it, so feedback can point the student back to the source. */
  source: string;
  summary: string;
  template: TemplateId;
};

export type Course = { id: string; title: string; lecture: string; concepts: Concept[] };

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
      summary: "The degree of a vertex is the number of edge ends at it, so parallel edges count separately and a loop counts twice.",
      template: "degree",
    },
    {
      id: "complement",
      title: "Complement of a graph",
      source: "slides 8 to 11",
      summary: "The complement of a simple graph has the same vertices and joins exactly the pairs the graph leaves unjoined.",
      template: "complement",
    },
    {
      id: "bipartite",
      title: "Complete bipartite graphs",
      source: "slides 12 and 13",
      summary: "A bipartite graph has two sides with no edge inside a side. In a complete one every vertex is joined to every vertex on the other side.",
      template: "bipartite",
    },
    {
      id: "hypercube",
      title: "Hypercubes",
      source: "slide 17",
      summary: "The vertices of Qk are the binary strings of length k, joined exactly when they differ in one position.",
      template: "hypercube",
    },
    {
      id: "tournament",
      title: "Tournaments",
      source: "slides 24 and 25",
      summary: "A tournament orients a complete graph: every pair of players gets exactly one arrow, from winner to loser.",
      template: "tournament",
    },
  ],
};
