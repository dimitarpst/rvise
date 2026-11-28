import { randomBytes, randomUUID } from "node:crypto";
import { practice } from "@/config/app";
import { allowed, enrolledCourseIds, newLearnerCode, userByLearner } from "./accounts";
import { Refused, step, type Via } from "./base";
import { coach } from "./coach";
import type { Concept, Course } from "./course";
import { db } from "./db";
import { check, generate, type ExerciseSpec } from "./exercise";
import { GraphSchema, type Graph } from "./graph";
import { templates, type Finding, type Level } from "./templates";

export { Refused, type Via };

type ExerciseRow = {
  id: string; learner: string; course_id: string; concept_id: string; spec: string; planted: string; status: "open" | "solved";
  attempts: number; misconception: string | null; reflection: string | null; reflection_feedback: string | null;
  /** 1 if the reflection gave a clear reason, 0 if not, null before it is written. */
  reflection_clear: number | null;
  created_at: number; solved_at: number | null;
};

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

/** The course, if this learner may practise it: the open demo course, or one they joined with its code. */
function courseFor(learnerCode: string, courseId: string): Course {
  const c = course(courseId);
  if (!allowed(learnerCode, c.id)) throw new Refused("You haven't joined that course. Use join_course with the code from your lecturer.");
  return c;
}

/** The courses a learner can practise: the open demo course, the ones they joined, and (for a lecturer) their own. */
export function listCourses(via: Via, learnerCode?: string) {
  return step(via, "list_courses", { learner: learnerCode }, () => {
    const mine = learnerCode ? enrolledCourseIds(learnerCode) : [];
    const owner = learnerCode ? userByLearner(learnerCode)?.id : undefined;
    const rows = db().prepare("SELECT id, data, owner, status FROM courses ORDER BY owner IS NOT NULL, title").all() as { id: string; data: string; owner: string | null; status: string }[];
    return rows.filter((r) => !r.owner || (owner && r.owner === owner) || (r.status === "published" && mine.includes(r.id)))
      .map((r) => ({ c: JSON.parse(r.data) as Course, open: !r.owner })).map(({ c, open }) => ({
        courseId: c.id, title: c.title, lecture: c.lecture, openToEveryone: open,
        concepts: c.concepts.map((x) => ({ conceptId: x.id, title: x.title, source: x.source })),
      }));
  });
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
    // Only a first-try fix with a clear reason moves the level up.
    const sure = solved.filter((r) => r.attempts === 1 && r.reflection_clear !== 0).length;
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
      misconceptions: Object.entries(seen).map(([code_, times]) => ({ code: code_, text: templates[k.template].misconceptions[code_] ?? code_, times })),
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
  const spec = JSON.parse(r.spec) as ExerciseSpec;
  const ex = generate(spec);
  const c = course(r.course_id);
  const k = concept(c, r.concept_id);
  return {
    exerciseId: r.id,
    learnerCode: r.learner,
    courseId: c.id,
    concept: { conceptId: k.id, title: k.title, source: `${c.lecture}, ${k.source}` },
    level: spec.level,
    title: ex.title,
    task: ex.task,
    steps: ex.steps,
    edits: ex.edits,
    status: r.status,
    attempts: r.attempts,
    needsReflection: r.status === "solved" && !r.reflection,
  };
}

/** Picks what to practise next: first what was just missed, then the weakest concept, harder as it goes. */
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
    why: next.solved ? "This is your weakest concept so far, one level harder than last time." : "You haven't practised this concept yet.",
  };
}

/** Hands out the next exercise. The previous one must be finished, reflection included. */
export function nextExercise(via: Via, learnerCode: string, courseId: string, conceptId?: string) {
  return step(via, "next_exercise", { learner: learnerCode, input: { courseId, conceptId } }, () => {
    learner(learnerCode);
    const c = courseFor(learnerCode, courseId);
    const last = exercisesOf(learnerCode, c.id).at(-1);
    if (last && (last.status === "open" || !last.reflection)) {
      return { ...view(last), resumed: true, why: last.status === "open" ? "This exercise is still open." : "Write the reflection for this exercise first." };
    }
    const pick = choose(learnerCode, c, conceptId);
    const spec: ExerciseSpec = {
      template: concept(c, pick.conceptId).template, level: pick.level, seed: randomBytes(4).readUInt32BE(0),
      ...(pick.focus ? { focus: pick.focus } : {}),
    };
    const ex = generate(spec);
    const id = randomUUID();
    db().prepare("INSERT INTO exercises (id, learner, course_id, concept_id, spec, planted, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
      .run(id, learnerCode, c.id, pick.conceptId, JSON.stringify(spec), JSON.stringify(ex.planted), Date.now());
    return { ...view(row(id)), resumed: false, why: pick.why };
  });
}

/** The diagram itself. Only the exercise panel and the website call this, never the assistant. */
export function loadExercise(via: Via, exerciseId: string) {
  return step(via, "load_exercise", { exerciseId }, () => {
    const r = row(exerciseId);
    const ex = generate(JSON.parse(r.spec) as ExerciseSpec);
    const last = db().prepare("SELECT graph FROM attempts WHERE exercise_id = ? ORDER BY id DESC LIMIT 1").get(exerciseId) as { graph: string } | undefined;
    return {
      ...view(r),
      graph: ex.broken,
      lastSubmitted: last ? (JSON.parse(last.graph) as Graph) : null,
      reference: ex.reference ?? null,
      referenceTitle: ex.referenceTitle ?? null,
      reflection: r.reflection,
      reflectionFeedback: r.reflection_feedback,
    };
  });
}

const where = (f: Finding) => (f.vertices.length === 1 ? `vertex ${f.vertices[0]}` : `the pair ${f.vertices.join(" and ")}`);

/** Grades a submitted diagram. The rule decides; the model only words the hint. */
export function submitFix(via: Via, exerciseId: string, learnerCode: string, graph: unknown) {
  return step(via, "submit_fix", { learner: learnerCode, exerciseId, input: { graph } }, async () => {
    const r = owned(exerciseId, learnerCode);
    if (r.status === "solved") throw new Refused("This exercise is already solved.");
    const parsed = GraphSchema.safeParse(graph);
    if (!parsed.success) throw new Refused("That isn't a valid diagram.");
    const spec = JSON.parse(r.spec) as ExerciseSpec;
    const c = course(r.course_id);
    const k = concept(c, r.concept_id);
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
        whatWasWrong: `The planted mistake was at ${where(planted)}: ${t.steps[planted.step]}`,
        concept: k.summary,
        source: `${c.lecture}, ${k.source}`,
        next: "Now write one sentence: why was the diagram wrong, and what made it easy or hard to spot?",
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
      source: `${c.lecture}, ${k.source}`,
    };
  });
}

/**
 * Takes the one-sentence reflection that closes an exercise. It is never refused. A sentence with no clear
 * reason in it is recorded as such: the concept comes back once more, and the lecturer sees the count.
 */
export function submitReflection(via: Via, exerciseId: string, learnerCode: string, text: string) {
  return step(via, "submit_reflection", { learner: learnerCode, exerciseId, input: { text } }, async () => {
    const r = owned(exerciseId, learnerCode);
    if (r.status !== "solved") throw new Refused("Fix the diagram first; the reflection comes after.");
    if (r.reflection) throw new Refused("This exercise already has its reflection.");
    if (!text.trim()) throw new Refused("Write a sentence: why was the diagram wrong?");
    const clean = text.trim().slice(0, 600);
    const spec = JSON.parse(r.spec) as ExerciseSpec;
    const c = course(r.course_id);
    const k = concept(c, r.concept_id);
    const t = templates[spec.template];
    const planted = JSON.parse(r.planted) as Finding;
    const judged = await coach.reflection({
      concept: k, reflection: clean, attempts: r.attempts,
      plantedStep: t.steps[planted.step],
      misconception: r.misconception ? (t.misconceptions[r.misconception] ?? null) : null,
    });
    const feedback = judged.feedback;
    db().prepare("UPDATE exercises SET reflection = ?, reflection_feedback = ?, reflection_clear = ? WHERE id = ?").run(clean, feedback, judged.clear ? 1 : 0, exerciseId);
    const progress = progressOf(learnerCode, c);
    const upcoming = choose(learnerCode, c);
    return {
      /** False when the student fixed the diagram but the sentence gave no clear reason. */
      clearReason: judged.clear,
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
    const spec = JSON.parse(r.spec) as ExerciseSpec;
    const c = course(r.course_id);
    const k = concept(c, r.concept_id);
    const t = templates[spec.template];
    const ex = generate(spec);
    const planted = JSON.parse(r.planted) as Finding;
    const tries = db().prepare("SELECT correct, step, misconception, planted_fixed FROM attempts WHERE exercise_id = ? ORDER BY id").all(exerciseId) as
      { correct: number; step: number | null; misconception: string | null; planted_fixed: number }[];
    const solved = r.status === "solved";
    const answer = await coach.explain({
      concept: k, lecture: c.lecture, task: ex.task, steps: t.steps, question: question.trim().slice(0, 600), solved,
      attempts: tries.map((a) => ({
        correct: !!a.correct,
        brokenStep: a.step === null ? null : t.steps[a.step],
        misconception: a.misconception ? (t.misconceptions[a.misconception] ?? null) : null,
      })),
      // Until it is solved, the model isn't told where the mistake is, so it can't give it away.
      planted: solved ? `${where(planted)}: ${t.steps[planted.step]}` : null,
      secret: solved ? [] : planted.vertices,
    });
    return { answer, source: `${c.lecture}, ${k.source}`, solved };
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
    const spec = JSON.parse(r.spec) as ExerciseSpec;
    const c = course(r.course_id);
    const k = concept(c, r.concept_id);
    const t = templates[spec.template];
    const ex = generate(spec);
    const planted = JSON.parse(r.planted) as Finding;
    const tries = db().prepare("SELECT correct, step, misconception, planted_fixed FROM attempts WHERE exercise_id = ? ORDER BY id").all(exerciseId) as
      { correct: number; step: number | null; misconception: string | null; planted_fixed: number }[];
    const solved = r.status === "solved";
    return {
      exerciseId,
      status: r.status,
      level: spec.level,
      concept: { title: k.title, summary: k.summary, source: `${c.lecture}, ${k.source}` },
      task: ex.task,
      reasoningSteps: t.steps,
      attempts: tries.map((a, i) => ({
        number: i + 1,
        correct: !!a.correct,
        brokenStep: a.step === null ? null : t.steps[a.step],
        suggestsBelief: a.misconception ? (t.misconceptions[a.misconception] ?? null) : null,
        originalMistakeFixed: !!a.planted_fixed,
      })),
      plantedMistake: solved ? `${where(planted)}: ${t.steps[planted.step]}` : null,
      reflection: r.reflection,
      howToAnswer: solved
        ? "The exercise is solved, so you may discuss the mistake openly. Stay with this concept and this part of the lecture."
        : "Answer in the context of this exercise: say which step of the reasoning to check and how, and point to the part of the lecture. You have not been told where the mistake is, so don't guess a vertex, edge or value, and don't give the answer even if asked. Keep it short; the student is working in the panel.",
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
        /** Students who repaired the diagram but whose reflection gave no clear reason. */
        fixedButCouldNotSayWhy: { exercises: unexplained.length, learners: new Set(unexplained.map((r) => r.learner)).size },
        misconceptions: [...counts].map(([code, n]) => ({
          code, text: templates[k.template].misconceptions[code] ?? code, exercises: n.exercises, learners: n.learners.size,
        })).sort((a, b) => b.learners - a.learners || b.exercises - a.exercises),
      };
    });
    const reflections = (db().prepare("SELECT concept_id, reflection FROM exercises WHERE course_id = ? AND reflection IS NOT NULL ORDER BY solved_at DESC LIMIT 12").all(c.id) as
      { concept_id: string; reflection: string }[]).map((x) => ({ conceptId: x.concept_id, text: x.reflection }));
    return { courseId: c.id, title: c.title, learners: learners.size, exercises: rows.filter((r) => r.attempts > 0).length, concepts, reflections };
  });
}

/** The most recent rows of the step log, newest first. */
export function recentSteps(limit = 50) {
  return db().prepare("SELECT id, at, via, action, learner, exercise_id AS exerciseId, input, output, ok, ms FROM steps ORDER BY id DESC LIMIT ?").all(Math.min(200, limit)) as
    { id: number; at: number; via: string; action: string; learner: string | null; exerciseId: string | null; input: string | null; output: string | null; ok: number; ms: number }[];
}
