import { randomBytes, randomUUID } from "node:crypto";
import { practice } from "@/config/app";
import { allowed, enrolledCourseIds, newLearnerCode, userByLearner } from "./accounts";
import { Refused, step, type Via } from "./base";
import { coach, type Verdict } from "./coach";
import type { Concept, Course, Statement } from "./course";
import { db } from "./db";
import { check, generate, type ExerciseSpec } from "./exercise";
import { buildFlow, checkFlow, flowSteps, flowTask, type FlowPlant, type FlowSpec } from "./flow";
import { GraphSchema, type Graph } from "./graph";
import { excerpts } from "./lecture";
import { buildStatements, statementSteps, statementTask, type StatementSpec } from "./statement";
import { templates, type Finding, type Level } from "./templates";

export { Refused, type Via };

type ExerciseRow = {
  id: string; learner: string; course_id: string; concept_id: string; spec: string; planted: string; status: "open" | "solved";
  attempts: number; misconception: string | null; reflection: string | null; reflection_feedback: string | null;
  /** 1 for a right reason, 0 for a wrong one or "I don't know" (the idea then comes back once), null before it is written or for a partly right one. */
  reflection_clear: number | null;
  /** How the reason was judged: yes, maybe, no or idk. Null before it is written, and on rows from before this was kept. */
  reflection_verdict: Verdict | null;
  created_at: number; solved_at: number | null;
};

type AnySpec = ExerciseSpec | StatementSpec | FlowSpec;

/** Where the lecture covers a concept, for pointing the student back to it. A course with several lecture files names the file. */
const sourceOf = (c: Course, k: Concept) => `${k.file ?? c.lecture}, ${k.source}`;

const misText = (k: Concept, code: string) => (k.template === "statement" || k.template === "flow" ? code : (templates[k.template].misconceptions[code] ?? code));
const where = (f: Finding) => (f.vertices.length === 1 ? `vertex ${f.vertices[0]}` : `the pair ${f.vertices.join(" and ")}`);

/** What both kinds of exercise have in common, so the rest of this file doesn't care which one it holds. */
function shape(r: ExerciseRow, k: Concept) {
  const spec = JSON.parse(r.spec) as AnySpec;
  if (spec.template === "statement") {
    const planted = JSON.parse(r.planted) as Statement;
    return {
      kind: "statement" as const, spec, title: k.title, task: statementTask(k, spec.shown.length), steps: [...statementSteps] as string[],
      edits: [] as string[], misconceptions: {} as Record<string, string>,
      /** The rule the planted mistake broke, in words. Only for after the exercise is solved. */
      plantedStep: `Slide ${planted.slide} says: "${planted.right}"`,
      plantedAt: `the sentence "${planted.wrong}". The lecture says, on slide ${planted.slide}: "${planted.right}" ${planted.why}`,
      secret: [] as string[],
    };
  }
  if (spec.template === "flow") {
    const planted = JSON.parse(r.planted) as FlowPlant;
    const name = (id: string) => spec.graph.vertices.find((v) => v.id === id)?.label ?? id;
    const says = `On slide ${planted.slide}, "${name(planted.was[0])}" leads to "${name(planted.was[1])}".`;
    return {
      kind: "flow" as const, spec, planted, title: k.title, task: flowTask(k), steps: [...flowSteps] as string[],
      edits: { edges: true, values: false }, misconceptions: {} as Record<string, string>,
      plantedStep: says,
      plantedAt: `the arrow from "${name(planted.shown[0])}" to "${name(planted.shown[1])}". ${says}`,
      secret: [] as string[],
    };
  }
  const ex = generate(spec);
  const t = templates[spec.template];
  const planted = JSON.parse(r.planted) as Finding;
  return {
    kind: "diagram" as const, spec, ex, title: ex.title, task: ex.task, steps: [...ex.steps] as string[], edits: ex.edits,
    misconceptions: t.misconceptions,
    plantedStep: t.steps[planted.step],
    plantedAt: `${where(planted)}: ${t.steps[planted.step]}`,
    secret: planted.vertices,
  };
}

// ───────────────────────── courses and learners ─────────────────────────

function course(id: string): Course {
  const row = db().prepare("SELECT data FROM courses WHERE id = ?").get(id) as { data: string } | undefined;
  if (!row) throw new Refused(`There is no course "${id}". Use list_courses to see the courses.`);
  return JSON.parse(row.data) as Course;
}

function concept(c: Course, id: string): Concept {
  const found = c.concepts.find((x) => x.id === id);
  if (!found) throw new Refused(`The course has no concept "${id}".`);
  return found;
}

function learner(code: string) {
  const row = db().prepare("SELECT code FROM learners WHERE code = ?").get(code);
  if (!row) throw new Refused("That learner code isn't known. Call start_practice to get one.");
}

/** The course, if this learner may practice it: the open demo course, or one they joined with its code. */
function courseFor(learnerCode: string, courseId: string): Course {
  const c = course(courseId);
  if (!allowed(learnerCode, c.id)) throw new Refused("You haven't joined that course. Use join_course with the code from your lecturer.");
  return c;
}

/** The courses a learner can practice: the open demo course, the ones they joined, and (for a lecturer) their own. */
export function listCourses(via: Via, learnerCode?: string) {
  return step(via, "list_courses", { learner: learnerCode }, () => {
    const mine = learnerCode ? enrolledCourseIds(learnerCode) : [];
    const owner = learnerCode ? userByLearner(learnerCode)?.id : undefined;
    const rows = db().prepare("SELECT id, data, owner, status FROM courses ORDER BY owner IS NOT NULL, rowid DESC").all() as { id: string; data: string; owner: string | null; status: string }[];
    return rows.filter((r) => !r.owner || (owner && r.owner === owner) || (r.status === "published" && mine.includes(r.id)))
      .map((r) => ({ c: JSON.parse(r.data) as Course, open: !r.owner })).map(({ c, open }) => ({
        courseId: c.id, title: c.title, lecture: c.lecture, openToEveryone: open,
        concepts: c.concepts.map((x) => ({ conceptId: x.id, title: x.title, source: x.source })),
      }));
  });
}

/** The course a learner most likely means when they name none: the one they practiced last, else the last one they joined, else the open one. */
export function defaultCourse(learnerCode?: string): string {
  // The open course loaded last is the one a visitor meets first.
  const open = (db().prepare("SELECT id FROM courses WHERE owner IS NULL ORDER BY rowid DESC LIMIT 1").get() as { id: string }).id;
  if (!learnerCode) return open;
  const last = db().prepare("SELECT course_id FROM exercises WHERE learner = ? ORDER BY created_at DESC, rowid DESC LIMIT 1").get(learnerCode) as { course_id: string } | undefined;
  if (last && allowed(learnerCode, last.course_id)) return last.course_id;
  return enrolledCourseIds(learnerCode).filter((id) => allowed(learnerCode, id)).at(-1) ?? open;
}

/** Starts or resumes practice. Without a code it makes a new learner with no account, who can only use the open course. */
export function startPractice(via: Via, courseId: string, learnerCode?: string) {
  return step(via, "start_practice", { learner: learnerCode, input: { courseId } }, () => {
    let code = learnerCode?.trim().toLowerCase();
    if (code) learner(code);
    else {
      code = newLearnerCode();
      db().prepare("INSERT INTO learners (code, created_at) VALUES (?, ?)").run(code, Date.now());
    }
    const c = courseFor(code, courseId);
    return { learnerCode: code, course: { courseId: c.id, title: c.title }, progress: progressOf(code, c) };
  });
}

// ───────────────────────── progress ─────────────────────────

const exercisesOf = (code: string, courseId: string) =>
  db().prepare("SELECT * FROM exercises WHERE learner = ? AND course_id = ? ORDER BY created_at, rowid").all(code, courseId) as ExerciseRow[];

function progressOf(code: string, c: Course) {
  const rows = exercisesOf(code, c.id);
  const concepts = c.concepts.map((k) => {
    const mine = rows.filter((r) => r.concept_id === k.id);
    const solved = mine.filter((r) => r.status === "solved");
    const firstTry = solved.filter((r) => r.attempts === 1).length;
    // Fixed it, but the reflection gave no clear reason.
    const unexplained = solved.filter((r) => r.reflection_clear === 0).length;
    // Only a first-try fix with a right reason moves the level up. A partly right one neither raises nor repeats.
    const sure = solved.filter((r) => r.attempts === 1 && r.reflection_clear === 1).length;
    const seen: Record<string, number> = {};
    for (const r of mine) if (r.misconception) seen[r.misconception] = (seen[r.misconception] ?? 0) + 1;
    return {
      conceptId: k.id,
      title: k.title,
      solved: solved.length,
      firstTry,
      fixedButCouldNotSayWhy: unexplained,
      /** 0 to 1. A first-try fix counts fully, a later fix half. Three first-try fixes is mastery. */
      mastery: Math.min(1, Math.round(((firstTry + (solved.length - firstTry) * 0.5) / 3) * 100) / 100),
      level: Math.min(3, practice.startLevel + sure) as Level,
      misconceptions: Object.entries(seen).map(([code_, times]) => ({ code: code_, text: misText(k, code_), times })),
    };
  });
  return { exercisesDone: rows.filter((r) => r.status === "solved").length, concepts };
}

export function getProgress(via: Via, learnerCode: string, courseId: string) {
  return step(via, "get_progress", { learner: learnerCode, input: { courseId } }, () => {
    learner(learnerCode);
    return progressOf(learnerCode, courseFor(learnerCode, courseId));
  });
}

// ───────────────────────── exercises ─────────────────────────

function row(exerciseId: string): ExerciseRow {
  const r = db().prepare("SELECT * FROM exercises WHERE id = ?").get(exerciseId) as ExerciseRow | undefined;
  if (!r) throw new Refused("That exercise doesn't exist.");
  return r;
}

function owned(exerciseId: string, learnerCode: string): ExerciseRow {
  const r = row(exerciseId);
  if (r.learner !== learnerCode) throw new Refused("That exercise belongs to another learner.");
  return r;
}

/** What the student and the assistant may see of an exercise: everything except where the mistake is. */
function view(r: ExerciseRow) {
  const c = course(r.course_id);
  const k = concept(c, r.concept_id);
  const x = shape(r, k);
  return {
    exerciseId: r.id,
    learnerCode: r.learner,
    courseId: c.id,
    concept: { conceptId: k.id, title: k.title, source: sourceOf(c, k) },
    /** "diagram" and "flow": repair a drawing. "statement": find the sentence that isn't what the lecture says. */
    kind: x.kind,
    level: x.spec.level,
    title: x.title,
    task: x.task,
    steps: x.steps,
    edits: x.kind === "statement" ? { edges: false, values: false } : x.edits,
    status: r.status,
    attempts: r.attempts,
    needsReflection: r.status === "solved" && r.reflection === null,
  };
}

/** Picks what to practice next: first what was just missed, then the weakest concept, harder as it goes. */
function choose(code: string, c: Course, wanted?: string): { conceptId: string; level: Level; focus?: string; why: string } {
  const rows = exercisesOf(code, c.id);
  const progress = progressOf(code, c);
  const levelOf = (id: string) => progress.concepts.find((x) => x.conceptId === id)!.level;
  const last = rows.at(-1);
  if (wanted) return { conceptId: concept(c, wanted).id, level: levelOf(wanted), why: "You asked for this concept." };
  if (last?.misconception) {
    const again = rows.filter((r) => r.concept_id === last.concept_id).at(-2);
    // One targeted repeat per slip; if the repeat went wrong too, it gets another.
    if (!again || again.misconception !== last.misconception || last.attempts > 1) {
      const spec = JSON.parse(last.spec) as ExerciseSpec;
      return {
        conceptId: last.concept_id, level: spec.level, focus: last.misconception,
        why: "Your last attempt showed a specific slip, so this one is built around it.",
      };
    }
  }
  if (last && last.reflection_clear === 0) {
    // Fixed, but without a clear reason: the same idea once more before moving on. One repeat, not a loop.
    const before = rows.filter((r) => r.concept_id === last.concept_id).at(-2);
    if (!before || before.reflection_clear !== 0) {
      const spec = JSON.parse(last.spec) as ExerciseSpec;
      return { conceptId: last.concept_id, level: spec.level, why: "You fixed the last one, but the reason wasn't clear yet, so here is the same idea once more." };
    }
  }
  const weakest = [...progress.concepts].sort((a, b) => a.mastery - b.mastery || a.solved - b.solved)[0];
  const next = weakest.conceptId === last?.concept_id && progress.concepts.length > 1 && weakest.solved > 0
    ? [...progress.concepts].filter((x) => x.conceptId !== last.concept_id).sort((a, b) => a.mastery - b.mastery || a.solved - b.solved)[0]
    : weakest;
  return {
    conceptId: next.conceptId, level: next.level,
    why: next.solved ? "This is your weakest concept so far, one level harder than last time." : "You haven't practiced this concept yet.",
  };
}

/** Hands out the next exercise. The previous one must be finished, reflection included. */
export function nextExercise(via: Via, learnerCode: string, courseId: string, conceptId?: string) {
  return step(via, "next_exercise", { learner: learnerCode, input: { courseId, conceptId } }, () => {
    learner(learnerCode);
    const c = courseFor(learnerCode, courseId);
    const last = exercisesOf(learnerCode, c.id).at(-1);
    if (last && (last.status === "open" || last.reflection === null)) {
      return { ...view(last), resumed: true, why: last.status === "open" ? "This exercise is still open." : "Say why it was wrong to close this exercise first. \"I don't know\" is an answer too." };
    }
    const pick = choose(learnerCode, c, conceptId);
    const k = concept(c, pick.conceptId);
    const seed = randomBytes(4).readUInt32BE(0);
    let spec: AnySpec;
    let planted: Finding | Statement | FlowPlant;
    const before = exercisesOf(learnerCode, c.id).filter((r) => r.concept_id === k.id).at(-1);
    if (k.template === "statement") {
      ({ spec, planted } = buildStatements(k, pick.level, seed, before ? (JSON.parse(before.planted) as Statement).id : undefined));
    } else if (k.template === "flow") {
      // Not the same arrow twice in a row.
      const last = before ? (JSON.parse(before.planted) as FlowPlant).was : undefined;
      ({ spec, planted } = buildFlow(k, pick.level, seed, last?.join(">")));
    } else {
      spec = { template: k.template, level: pick.level, seed, ...(pick.focus ? { focus: pick.focus } : {}) };
      planted = generate(spec).planted;
    }
    const id = randomUUID();
    db().prepare("INSERT INTO exercises (id, learner, course_id, concept_id, spec, planted, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
      .run(id, learnerCode, c.id, pick.conceptId, JSON.stringify(spec), JSON.stringify(planted), Date.now());
    return { ...view(row(id)), resumed: false, why: pick.why };
  });
}

/** The diagram itself. Only the exercise panel and the website call this, never the assistant. */
export function loadExercise(via: Via, exerciseId: string) {
  return step(via, "load_exercise", { exerciseId }, () => {
    const r = row(exerciseId);
    const x = shape(r, concept(course(r.course_id), r.concept_id));
    const last = db().prepare("SELECT graph FROM attempts WHERE exercise_id = ? ORDER BY id DESC LIMIT 1").get(exerciseId) as { graph: string } | undefined;
    const ex = x.kind === "diagram" ? x.ex : null;
    const drawing = x.kind === "flow" ? x.spec.graph : (ex?.broken ?? null);
    return {
      ...view(r),
      graph: drawing,
      lastSubmitted: drawing && last ? (JSON.parse(last.graph) as Graph) : null,
      reference: ex?.reference ?? null,
      referenceTitle: ex?.referenceTitle ?? null,
      /** For a statement exercise: the sentences, one of which was changed, and the ones already tried. */
      statements: x.kind === "statement" ? x.spec.shown : null,
      tried: x.kind === "statement"
        ? (db().prepare("SELECT graph FROM attempts WHERE exercise_id = ? AND correct = 0 ORDER BY id").all(exerciseId) as { graph: string }[]).map((a) => (JSON.parse(a.graph) as { pick: string }).pick)
        : [],
      reflection: r.reflection,
      reflectionFeedback: r.reflection_feedback,
    };
  });
}

/** Grades the sentence a student picked as the false one. Code knows which one was changed. */
function submitPick(r: ExerciseRow, c: Course, k: Concept, spec: StatementSpec, answer: unknown) {
  const pick = (answer as { pick?: unknown } | null)?.pick;
  const chosen = typeof pick === "string" ? spec.shown.find((x) => x.id === pick) : undefined;
  if (!chosen) throw new Refused("Pick one of the sentences.");
  const planted = JSON.parse(r.planted) as Statement;
  const correct = chosen.id === planted.id;
  const attempt = r.attempts + 1;
  const d = db();
  d.prepare("INSERT INTO attempts (exercise_id, learner, at, graph, correct, step, misconception, planted_fixed) VALUES (?, ?, ?, ?, ?, ?, NULL, ?)")
    .run(r.id, r.learner, Date.now(), JSON.stringify({ pick: chosen.id }), correct ? 1 : 0, correct ? null : 0, correct ? 1 : 0);
  d.prepare("UPDATE exercises SET attempts = ?, status = ?, solved_at = ? WHERE id = ?").run(attempt, correct ? "solved" : "open", correct ? Date.now() : null, r.id);
  const source = sourceOf(c, k);
  if (correct) {
    return {
      correct: true as const, attempt,
      whatWasWrong: `Slide ${planted.slide} says: "${planted.right}"`,
      concept: k.summary, source,
      next: "Now the student says in one sentence why it was wrong. \"I don't know\" is accepted; gibberish is not.",
      needsReflection: true,
    };
  }
  const from = (k.statements ?? []).find((x) => x.id === chosen.id)?.slide;
  return {
    correct: false as const, attempt, unchanged: false, originalMistakeFixed: false, newMistakes: 0,
    brokenStep: { number: 1, text: statementSteps[0] as string },
    hint: `That sentence is what the lecture says${from ? ` (slide ${from})` : ""}. One of the others was changed: read each one against ${k.source}.`,
    source,
  };
}

/** Grades a repaired flow diagram against the lecture's arrows. */
function submitFlow(r: ExerciseRow, c: Course, k: Concept, spec: FlowSpec, answer: unknown) {
  const parsed = GraphSchema.safeParse(answer);
  if (!parsed.success) throw new Refused("That isn't a valid diagram.");
  const planted = JSON.parse(r.planted) as FlowPlant;
  const verdict = checkFlow(spec, planted, parsed.data);
  if (verdict.rejected) throw new Refused(verdict.rejected);
  const attempt = r.attempts + 1;
  const d = db();
  d.prepare("INSERT INTO attempts (exercise_id, learner, at, graph, correct, step, misconception, planted_fixed) VALUES (?, ?, ?, ?, ?, ?, NULL, ?)")
    .run(r.id, r.learner, Date.now(), JSON.stringify(parsed.data), verdict.correct ? 1 : 0, verdict.correct ? null : 0, verdict.plantedFixed ? 1 : 0);
  d.prepare("UPDATE exercises SET attempts = ?, status = ?, solved_at = ? WHERE id = ?").run(attempt, verdict.correct ? "solved" : "open", verdict.correct ? Date.now() : null, r.id);
  const source = sourceOf(c, k);
  if (verdict.correct) {
    const name = (id: string) => spec.graph.vertices.find((v) => v.id === id)?.label ?? id;
    return {
      correct: true as const, attempt,
      whatWasWrong: `On slide ${planted.slide}, "${name(planted.was[0])}" leads to "${name(planted.was[1])}".`,
      concept: k.summary, source,
      next: "Now the student says in one sentence why it was wrong. \"I don't know\" is accepted; gibberish is not.",
      needsReflection: true,
    };
  }
  const hint = verdict.unchanged
    ? "Nothing was changed yet. Exactly one arrow is wrong."
    : verdict.plantedFixed
      ? "The original mistake is fixed, but another arrow no longer matches the lecture."
      : verdict.introduced
        ? "That change made another arrow wrong, and the original mistake is still there."
        : verdict.wrongRemoved
          ? "The wrong arrow is gone. Now draw the arrow that belongs in its place."
          : `The wrong arrow is still there. Follow the steps in order on ${k.source} and check each arrow against it.`;
  return {
    correct: false as const, attempt, unchanged: verdict.unchanged, originalMistakeFixed: verdict.plantedFixed, newMistakes: verdict.introduced,
    brokenStep: { number: 1, text: flowSteps[0] as string },
    hint, source,
  };
}

/** Grades a submitted answer: a repaired diagram, or the sentence picked as false. The rule decides; the model only words the hint. */
export function submitFix(via: Via, exerciseId: string, learnerCode: string, graph: unknown) {
  return step(via, "submit_fix", { learner: learnerCode, exerciseId, input: { graph } }, async () => {
    const r = owned(exerciseId, learnerCode);
    if (r.status === "solved") throw new Refused("This exercise is already solved.");
    const c = course(r.course_id);
    const k = concept(c, r.concept_id);
    const spec = JSON.parse(r.spec) as AnySpec;
    if (spec.template === "statement") return submitPick(r, c, k, spec, graph);
    if (spec.template === "flow") return submitFlow(r, c, k, spec, graph);
    const parsed = GraphSchema.safeParse(graph);
    if (!parsed.success) throw new Refused("That isn't a valid diagram.");
    const t = templates[spec.template];
    const verdict = check(spec, parsed.data);
    if (verdict.rejected) throw new Refused(verdict.rejected);

    const attempt = r.attempts + 1;
    const d = db();
    d.prepare("INSERT INTO attempts (exercise_id, learner, at, graph, correct, step, misconception, planted_fixed) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
      .run(exerciseId, learnerCode, Date.now(), JSON.stringify(parsed.data), verdict.correct ? 1 : 0, verdict.step, verdict.misconception, verdict.plantedFixed ? 1 : 0);
    d.prepare("UPDATE exercises SET attempts = ?, misconception = COALESCE(misconception, ?), status = ?, solved_at = ? WHERE id = ?")
      .run(attempt, verdict.misconception, verdict.correct ? "solved" : "open", verdict.correct ? Date.now() : null, exerciseId);

    if (verdict.correct) {
      const planted = JSON.parse(r.planted) as Finding;
      return {
        correct: true as const,
        attempt,
        whatWasWrong: `It was ${where(planted)}. ${t.steps[planted.step]}`,
        concept: k.summary,
        source: sourceOf(c, k),
        next: "Now the student says in one sentence why it was wrong. \"I don't know\" is accepted; gibberish is not.",
        needsReflection: true,
      };
    }
    const fallback = verdict.unchanged
      ? "Nothing was changed yet. Exactly one thing in the diagram is wrong."
      : `${verdict.plantedFixed ? "The original mistake is fixed, but a new one came in." : verdict.introduced ? "That change made something else wrong, and the original mistake is still there." : "The mistake is still there."} ${verdict.nudge ?? ""}`.trim();
    const hint = verdict.unchanged ? fallback : await coach.hint({
      concept: k, attempt, stepText: verdict.stepText!, nudge: verdict.nudge, misconception: verdict.misconceptionText,
      plantedFixed: verdict.plantedFixed, introduced: verdict.introduced, secret: verdict.secret, fallback,
    });
    return {
      correct: false as const,
      attempt,
      unchanged: verdict.unchanged,
      originalMistakeFixed: verdict.plantedFixed,
      newMistakes: verdict.introduced,
      brokenStep: verdict.step === null ? null : { number: verdict.step + 1, text: verdict.stepText },
      hint,
      source: sourceOf(c, k),
    };
  });
}

/** How a stored row was judged, including rows from before the verdict was kept. */
const verdictOf = (r: Pick<ExerciseRow, "reflection" | "reflection_clear" | "reflection_verdict">): Verdict | null =>
  r.reflection === null || r.reflection === "" ? null : (r.reflection_verdict ?? (r.reflection_clear === 0 ? "no" : "yes"));

/**
 * Takes the one-sentence reason that closes an exercise, and has it judged. The student has to answer:
 * nothing, or gibberish, is sent back. An honest "I don't know" is accepted and recorded as that. Any real
 * sentence is kept and graded: a right reason (yes), a partly right one (maybe), or not the reason (no).
 * After "no" or "I don't know" the same idea comes back once more, and the lecturer sees the counts.
 */
export function submitReflection(via: Via, exerciseId: string, learnerCode: string, text: string) {
  return step(via, "submit_reflection", { learner: learnerCode, exerciseId, input: { text } }, async () => {
    const r = owned(exerciseId, learnerCode);
    if (r.status !== "solved") throw new Refused("Solve the exercise first; the reason comes after.");
    if (r.reflection !== null) throw new Refused("This exercise is already closed.");
    const clean = text.trim().slice(0, 600);
    const again = "Say why it was wrong in a few words. If you don't know, write \"I don't know\".";
    if (!clean) throw new Refused(again);
    const c = course(r.course_id);
    const k = concept(c, r.concept_id);
    const x = shape(r, k);
    const judged = await coach.reflection({
      concept: k, reflection: clean, attempts: r.attempts,
      plantedStep: x.plantedStep,
      misconception: r.misconception ? (x.misconceptions[r.misconception] ?? null) : null,
    });
    // Not an answer: nothing is stored, and the exercise stays open for a real one.
    if (judged.verdict === "garbled") throw new Refused(`That doesn't read as an answer. ${again}`);
    const verdict = judged.verdict;
    const feedback = judged.feedback;
    const clear = verdict === "yes" ? 1 : verdict === "maybe" ? null : 0;
    db().prepare("UPDATE exercises SET reflection = ?, reflection_feedback = ?, reflection_clear = ?, reflection_verdict = ? WHERE id = ?").run(clean, feedback, clear, verdict, exerciseId);
    const progress = progressOf(learnerCode, c);
    const upcoming = choose(learnerCode, c);
    return {
      /** yes: the right reason. maybe: partly. no: not the reason. idk: the student said they don't know. */
      verdict,
      /** False after "no" or "idk": the same idea then comes back once more. */
      clearReason: verdict === "yes" || verdict === "maybe",
      feedback,
      progress,
      next: { conceptId: upcoming.conceptId, title: concept(c, upcoming.conceptId).title, level: upcoming.level, why: upcoming.why },
    };
  });
}

/** Answers a question about the exercise the student is on. Never a blank chat: it knows the exercise and the attempts. */
export function explain(via: Via, exerciseId: string, learnerCode: string, question: string) {
  return step(via, "explain", { learner: learnerCode, exerciseId, input: { question } }, async () => {
    const r = owned(exerciseId, learnerCode);
    const c = course(r.course_id);
    const k = concept(c, r.concept_id);
    const x = shape(r, k);
    const tries = db().prepare("SELECT correct, step, misconception, planted_fixed FROM attempts WHERE exercise_id = ? ORDER BY id").all(exerciseId) as
      { correct: number; step: number | null; misconception: string | null; planted_fixed: number }[];
    const solved = r.status === "solved";
    // In a statement or flow exercise the slide text is the answer, so the model doesn't get it until the exercise is solved.
    const sealed = x.kind !== "diagram" && !solved;
    const answer = await coach.explain({
      concept: sealed ? { ...k, summary: "" } : k, lecture: c.lecture, task: x.task, steps: x.steps, question: question.trim().slice(0, 600), solved,
      slides: sealed ? [] : excerpts(c.id, k),
      attempts: tries.map((a) => ({
        correct: !!a.correct,
        brokenStep: a.step === null ? null : x.steps[a.step],
        misconception: a.misconception ? (x.misconceptions[a.misconception] ?? null) : null,
      })),
      // Until it is solved, the model isn't told where the mistake is, so it can't give it away.
      planted: solved ? x.plantedAt : null,
      secret: solved ? [] : x.secret,
    });
    return { answer, source: sourceOf(c, k), solved };
  });
}

/**
 * What an assistant needs to answer the student's question itself: the exercise, where the lecture covers it,
 * and what the student has tried. Until the exercise is solved it leaves out where the mistake is,
 * so the assistant has nothing to give away.
 */
export function exerciseContext(via: Via, exerciseId: string, learnerCode: string) {
  return step(via, "exercise_context", { learner: learnerCode, exerciseId }, () => {
    const r = owned(exerciseId, learnerCode);
    const c = course(r.course_id);
    const k = concept(c, r.concept_id);
    const x = shape(r, k);
    const tries = db().prepare("SELECT correct, step, misconception, planted_fixed FROM attempts WHERE exercise_id = ? ORDER BY id").all(exerciseId) as
      { correct: number; step: number | null; misconception: string | null; planted_fixed: number }[];
    const solved = r.status === "solved";
    // In a statement or flow exercise the slide text is the answer, so the assistant doesn't get it until the exercise is solved.
    const sealed = x.kind !== "diagram" && !solved;
    return {
      exerciseId,
      status: r.status,
      kind: x.kind,
      level: x.spec.level,
      concept: { title: k.title, summary: sealed ? null : k.summary, source: sourceOf(c, k) },
      /** The text of the slides this concept is on, when the lecture was uploaded. Name the slide number when you use it. */
      lectureSlides: sealed ? [] : excerpts(c.id, k),
      task: x.task,
      reasoningSteps: x.steps,
      attempts: tries.map((a, i) => ({
        number: i + 1,
        correct: !!a.correct,
        brokenStep: a.step === null ? null : x.steps[a.step],
        suggestsBelief: a.misconception ? (x.misconceptions[a.misconception] ?? null) : null,
        originalMistakeFixed: !!a.planted_fixed,
      })),
      plantedMistake: solved ? x.plantedAt : null,
      reflection: r.reflection,
      howToAnswer: sealed
        ? "The student has to find the one thing in the exercise that isn't what the lecture says. Checking it against the lecture is the exercise, so you are given neither the slide text nor the answer until it is solved. Send the student to the slides named in the source. Don't say what is wrong, and don't settle it from your own knowledge of the subject either."
        : solved
        ? "The exercise is solved, so you may discuss the mistake openly. Stay with this concept and this part of the lecture."
        : "Answer in the context of this exercise: say which step of the reasoning to check and how, and point to the part of the lecture. You have not been told where the mistake is, so don't guess a vertex, edge, value or sentence, and don't give the answer even if asked. Keep it short; the student is working in the panel.",
    };
  });
}

// ───────────────────────── the lecturer's view ─────────────────────────

/**
 * Class totals for a course. Counts only: no learner codes, no single attempts.
 * The open demo course shows them to anyone; any other course only to its lecturer.
 */
export function classOverview(via: Via, courseId: string, lecturerLearnerCode?: string) {
  return step(via, "class_overview", { input: { courseId } }, () => {
    const c = course(courseId);
    const owner = (db().prepare("SELECT owner FROM courses WHERE id = ?").get(c.id) as { owner: string | null }).owner;
    if (owner && (!lecturerLearnerCode || userByLearner(lecturerLearnerCode)?.id !== owner)) throw new Refused("Only the lecturer of that course can see its class view.");
    const rows = db().prepare("SELECT * FROM exercises WHERE course_id = ?").all(c.id) as ExerciseRow[];
    const learners = new Set(rows.map((r) => r.learner));
    const concepts = c.concepts.map((k) => {
      const mine = rows.filter((r) => r.concept_id === k.id && r.attempts > 0);
      const solved = mine.filter((r) => r.status === "solved");
      const firstTry = solved.filter((r) => r.attempts === 1).length;
      const unexplained = solved.filter((r) => r.reflection_clear === 0);
      const counts = new Map<string, { exercises: number; learners: Set<string> }>();
      for (const r of mine) {
        if (!r.misconception) continue;
        const entry = counts.get(r.misconception) ?? { exercises: 0, learners: new Set<string>() };
        entry.exercises++;
        entry.learners.add(r.learner);
        counts.set(r.misconception, entry);
      }
      return {
        conceptId: k.id,
        title: k.title,
        source: k.source,
        learners: new Set(mine.map((r) => r.learner)).size,
        attempted: mine.length,
        solved: solved.length,
        firstTryRate: mine.length ? Math.round((firstTry / mine.length) * 100) / 100 : null,
        /** How the reasons students gave were judged, as counts of exercises. */
        reasons: {
          explained: solved.filter((r) => verdictOf(r) === "yes").length,
          partly: solved.filter((r) => verdictOf(r) === "maybe").length,
          wrongReason: solved.filter((r) => verdictOf(r) === "no").length,
          didNotKnow: solved.filter((r) => verdictOf(r) === "idk").length,
        },
        /** Students who solved it but gave a wrong reason or said they didn't know. */
        fixedButCouldNotSayWhy: { exercises: unexplained.length, learners: new Set(unexplained.map((r) => r.learner)).size },
        misconceptions: [...counts].map(([code, n]) => ({
          code, text: misText(k, code), exercises: n.exercises, learners: n.learners.size,
        })).sort((a, b) => b.learners - a.learners || b.exercises - a.exercises),
      };
    });
    const reflections = (db().prepare("SELECT concept_id, reflection FROM exercises WHERE course_id = ? AND reflection IS NOT NULL AND reflection != '' ORDER BY solved_at DESC LIMIT 12").all(c.id) as
      { concept_id: string; reflection: string }[]).map((x) => ({ conceptId: x.concept_id, text: x.reflection }));
    return { courseId: c.id, title: c.title, learners: learners.size, exercises: rows.filter((r) => r.attempts > 0).length, concepts, reflections };
  });
}

/** The most recent rows of the step log, newest first. */
export function recentSteps(limit = 50) {
  return db().prepare("SELECT id, at, via, action, learner, exercise_id AS exerciseId, input, output, ok, ms FROM steps ORDER BY id DESC LIMIT ?").all(Math.min(200, limit)) as
    { id: number; at: number; via: string; action: string; learner: string | null; exerciseId: string | null; input: string | null; output: string | null; ok: number; ms: number }[];
}

// ───────────────────────── the student's own view ─────────────────────────

const DAY = 86_400_000;

/** Everything a student's dashboard shows: their courses with progress, and what they did in the last two weeks. */
export function studentOverview(via: Via, learnerCode: string) {
  return step(via, "student_overview", { learner: learnerCode }, async () => {
    learner(learnerCode);
    const courses = (await listCourses(via, learnerCode)).map((c) => {
      const progress = progressOf(learnerCode, course(c.courseId));
      const upcoming = progress.concepts.length ? choose(learnerCode, course(c.courseId)) : null;
      return {
        ...c, progress,
        mastery: progress.concepts.length ? Math.round((progress.concepts.reduce((sum, k) => sum + k.mastery, 0) / progress.concepts.length) * 100) / 100 : 0,
        next: upcoming && { conceptId: upcoming.conceptId, title: concept(course(c.courseId), upcoming.conceptId).title, why: upcoming.why },
      };
    });
    const rows = db().prepare("SELECT status, attempts, reflection_clear, solved_at, created_at FROM exercises WHERE learner = ?").all(learnerCode) as
      Pick<ExerciseRow, "status" | "attempts" | "reflection_clear" | "solved_at" | "created_at">[];
    const solved = rows.filter((r) => r.status === "solved");
    const today = Math.floor(Date.now() / DAY);
    const days = Array.from({ length: 14 }, (_, i) => {
      const day = today - 13 + i;
      return { day: new Date(day * DAY).toISOString().slice(0, 10), solved: solved.filter((r) => Math.floor((r.solved_at ?? 0) / DAY) === day).length };
    });
    return {
      courses,
      /** The course "Continue" goes to: the one practiced last, else the one joined last. */
      current: defaultCourse(learnerCode),
      totals: {
        solved: solved.length,
        firstTry: solved.filter((r) => r.attempts === 1).length,
        fixedButCouldNotSayWhy: solved.filter((r) => r.reflection_clear === 0).length,
        open: rows.length - solved.length,
      },
      days,
    };
  });
}
