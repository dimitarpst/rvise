import type { Concept, Statement } from "./course";
import { rng } from "./rng";
import type { Level } from "./templates";

// The second kind of exercise, for concepts that have no diagram: a handful of sentences from the lecture,
// one of which has had one thing changed. Same idea as the diagrams: exactly one planted mistake, and the
// place it was planted is known to code, so code does the checking.

export type StatementSpec = {
  template: "statement";
  level: Level;
  seed: number;
  /** The sentences as the student sees them, in order. Kept with the exercise so a later edit of the course can't change it. */
  shown: { id: string; text: string }[];
};

/** A concept can be practiced this way once it has this many sentences. */
export const MIN_STATEMENTS = 3;

export const statementSteps = ["Every sentence has to say what the lecture says."] as const;

/** Picks the sentences for one exercise and changes one of them. Level 1 shows three sentences, level 3 five. */
export function buildStatements(concept: Concept, level: Level, seed: number, avoid?: string): { spec: StatementSpec; planted: Statement } {
  const items = concept.statements ?? [];
  if (items.length < MIN_STATEMENTS) throw new Error(`Concept ${concept.id} has too few statements.`);
  const r = rng(seed);
  const pool = r.shuffle(items);
  // Not the same planted sentence twice in a row, when there is a choice.
  const first = pool.findIndex((s) => s.id !== avoid);
  const planted = pool.splice(first < 0 ? 0 : first, 1)[0];
  const others = pool.slice(0, Math.min(pool.length, level + 1));
  const shown = r.shuffle([...others.map((s) => ({ id: s.id, text: s.right })), { id: planted.id, text: planted.wrong }]);
  return { spec: { template: "statement", level, seed, shown }, planted };
}

// The concept's title is shown above the task, so the task doesn't repeat it.
export const statementTask = (_concept: Concept, count: number) => `One of these ${count} sentences is not what the lecture says. Which one?`;
