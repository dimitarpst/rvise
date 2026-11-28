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
import { buildSpot, isSpot, spotParts, spotSays, spotSteps, spotTask, type SpotFix, type SpotPlant, type SpotSpec } from "./spot";
import { tinted } from "./tint";
import { buildStatements, statementSteps, statementTask, type StatementSpec } from "./statement";
import { templates, type Finding, type Level } from "./templates";

export { Refused, type Via };

type ExerciseRow = {
  id: string; learner: string; course_id: string; concept_id: string; spec: string; planted: string;
  /** open, solved by the student, or shown: a tapped exercise missed twice, where the answer was shown instead. */
  status: "open" | "solved" | "shown";
  attempts: number; misconception: string | null; reflection: string | null; reflection_feedback: string | null;
  /** 1 for a right reason, 0 for a wrong one or "I don't know" (the idea then comes back once), null before it is written or for a partly right one. */
  reflection_clear: number | null;
  /** How the reason was judged: yes, maybe, no or idk. Null before it is written, and on rows from before this was kept. */
  reflection_verdict: Verdict | null;
  created_at: number; solved_at: number | null;
};

type AnySpec = ExerciseSpec | StatementSpec | FlowSpec | SpotSpec;

/** What a checked answer comes back as. Every kind of exercise answers in the same two shapes. */
type Hit = {
  correct: true; attempt: number; whatWasWrong: string; concept: string; source: string; next: string; needsReflection: true;
  /** For a tapped exercise: how the changed part reads once put right. */
  fix: SpotFix | null;
};
type Miss = {
  correct: false; attempt: number; unchanged: boolean; originalMistakeFixed: boolean; newMistakes: number;
  brokenStep: { number: number; text: string | null } | null; hint: string; source: string;
  /** For a tapped exercise: the parts to look at again. Code picks them; the changed part is among them. */
  look: string[];
  /** Set when this miss ended the exercise: the answer, shown instead of asked for again. */
  shown: { id: string; whatWasWrong: string; fix: SpotFix | null } | null;
};

const NEXT_IS_WHY = "Now the student says in one sentence why it was wrong. \"I don't know\" is accepted; gibberish is not.";

/** Where the lecture covers a concept, for pointing the student back to it. A course with several lecture files names the file. */
const sourceOf = (c: Course, k: Concept) => `${k.file ?? c.lecture}, ${k.source}`;

const misText = (k: Concept, code: string) => (k.template === "statement" || k.template === "flow" || isSpot(k.template) ? code : (templates[k.template].misconceptions[code] ?? code));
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
  if (isSpot(spec.template)) {
    const planted = JSON.parse(r.planted) as SpotPlant;
    const tapped = spec as SpotSpec;
    return {
      kind: "spot" as const, spec: tapped, planted, title: k.title, task: spotTask(tapped.template), steps: [...spotSteps[tapped.template]] as string[],
      edits: [] as string[], misconceptions: {} as Record<string, string>,
      plantedStep: spotSays(planted),
      plantedAt: `${planted.shown}. ${spotSays(planted)}`,
      secret: [] as string[],
    };
  }
  const drawn = spec as ExerciseSpec;
  const ex = generate(drawn);
  const t = templates[drawn.template];
  const planted = JSON.parse(r.planted) as Finding;
  return {
    kind: "diagram" as const, spec: drawn, ex, title: ex.title, task: ex.task, steps: [...ex.steps] as string[], edits: ex.edits,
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

/**
 * The courses a learner can practice: the open demo course, the topics anyone may try, the ones they joined,
 * and (for a lecturer) their own. `joined` tells the ones that are theirs from the ones that are merely on offer.
 */
export function listCourses(via: Via, learnerCode?: string) {
  return step(via, "list_courses", { learner: learnerCode }, () => {
    const mine = learnerCode ? enrolledCourseIds(learnerCode) : [];
    const owner = learnerCode ? userByLearner(learnerCode)?.id : undefined;
    const practiced = new Set(learnerCode ? (db().prepare("SELECT DISTINCT course_id FROM exercises WHERE learner = ?").all(learnerCode) as { course_id: string }[]).map((r) => r.course_id) : []);
    const rows = db().prepare("SELECT id, data, owner, status FROM courses ORDER BY owner IS NOT NULL, rowid DESC").all() as { id: string; data: string; owner: string | null; status: string }[];
    return rows.map((r) => ({ r, c: JSON.parse(r.data) as Course }))
      .filter(({ r, c }) => !r.owner || (owner && r.owner === owner) || (r.status === "published" && (mine.includes(r.id) || c.tryable)))
      .map(({ r, c }) => ({
        courseId: c.id, title: c.title, lecture: c.lecture, openToEveryone: !r.owner,
        /** True for a course the learner joined, owns or has practiced; false for one that is only on offer. */
        joined: mine.includes(r.id) || (!!owner && r.owner === owner) || practiced.has(r.id),
        concepts: c.concepts.map((x) => ({ conceptId: x.id, title: x.title, source: x.source })),
      }));
  });
}

const KIND_OF = (template: Concept["template"]) =>
  template === "statement" ? "Sentences" : template === "chart" ? "Bar chart" : template === "groups" ? "Groups" : template === "code" ? "Code" : template === "reaction" ? "Reaction" : "Diagram";

/**
 * The topics on the try-it page: every published course anyone may practice without a code. For each, the
 * kinds of exercise it has, in the order its opening lesson shows them, and how many learners have tried it.
 */
export function topics(via: Via) {
  return step(via, "topics", {}, () => {
    const rows = db().prepare("SELECT id, data, owner FROM courses WHERE status = 'published' ORDER BY owner IS NULL, rowid").all() as { id: string; data: string; owner: string | null }[];
    const learners = db().prepare("SELECT COUNT(DISTINCT learner) AS n FROM exercises WHERE course_id = ? AND attempts > 0");
    return rows.map((r) => ({ r, c: JSON.parse(r.data) as Course }))
      .filter(({ r, c }) => c.concepts.length > 0 && (!r.owner || c.tryable))
      .map(({ r, c }) => ({
        courseId: c.id, title: c.title, concepts: c.concepts.length,
        kinds: [...new Set(c.concepts.map((k) => KIND_OF(k.template)))],
        first: c.concepts[0].title,
        learners: (learners.get(r.id) as { n: number }).n,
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

/** A learner's exercises on concepts the course still has. One whose concept the lecturer took out is left where it is and never asked for again. */
const liveOf = (code: string, c: Course) => exercisesOf(code, c.id).filter((r) => c.concepts.some((k) => k.id === r.concept_id));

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
      /**
       * 0 to 1. A first-try fix counts fully, a later fix half, and either counts half of that when the reason
       * given was wrong or "I don't know": fixing it is not yet knowing why. Three first-try fixes with a reason is mastery.
       */
      mastery: Math.min(1, Math.round((solved.reduce((sum, r) => sum + (r.attempts === 1 ? 1 : 0.5) * (r.reflection_clear === 0 ? 0.5 : 1), 0) / 3) * 100) / 100),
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
    /** False for a course a student made from their own material: no lecturer has looked at what was read from it. */
    reviewed: !c.personal,
    concept: { conceptId: k.id, title: k.title, source: sourceOf(c, k) },
    /** "diagram" and "flow": repair a drawing. "statement": find the sentence that isn't what the lecture says. "spot": tap the changed part of a chart, two groups or a piece of code. */
    kind: x.kind,
    /** For "spot": which of the three it is. */
    form: x.kind === "spot" ? x.spec.template : null,
    level: x.spec.level,
    title: x.title,
    task: x.task,
    steps: x.steps,
    edits: x.kind === "statement" || x.kind === "spot" ? { edges: false, values: false } : x.edits,
    status: r.status,
    attempts: r.attempts,
    needsReflection: r.status === "solved" && r.reflection === null,
  };
}

/** Picks what to practice next: first what was just missed, then the weakest concept, harder as it goes. */
function choose(code: string, c: Course, wanted?: string): { conceptId: string; level: Level; focus?: string; why: string } {
  const rows = liveOf(code, c);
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
  // An idea whose reason wasn't there (or that had to be shown) comes back once, but not straight away:
  // the student gets another concept in between, so a lesson never shows the same thing twice in a row.
  const owed = (r: ExerciseRow | undefined): r is ExerciseRow => {
    if (!r || r.reflection_clear !== 0) return false;
    const same = rows.filter((x) => x.concept_id === r.concept_id);
    // Only if nothing of this concept came after it, and it isn't itself already the repeat.
    return same.at(-1) === r && same.at(-2)?.reflection_clear !== 0;
  };
  const back = (r: ExerciseRow) => ({
    conceptId: r.concept_id, level: (JSON.parse(r.spec) as ExerciseSpec).level,
    why: r.status === "shown" ? "This one had to be shown to you, so here is the same idea once more." : "You solved this one, but the reason wasn't there yet, so here is the same idea once more.",
  });
  const earlier = rows.at(-2);
  if (last && owed(earlier) && earlier.concept_id !== last.concept_id) return back(earlier);
  // A course with a single concept has nothing to put in between.
  if (owed(last) && c.concepts.length === 1) return back(last);
  const weakest = [...progress.concepts].sort((a, b) => a.mastery - b.mastery || a.solved - b.solved)[0];
  // Never the concept the student was just on, when there is another one to give.
  const next = weakest.conceptId === last?.concept_id && progress.concepts.length > 1
    ? [...progress.concepts].filter((x) => x.conceptId !== last.concept_id).sort((a, b) => a.mastery - b.mastery || a.solved - b.solved)[0]
    : weakest;
  return {
    conceptId: next.conceptId, level: next.level,
    why: next.solved ? "This is your weakest concept so far, one level harder than last time." : "You haven't practiced this concept yet.",
  };
}

/** Hands out the next exercise. The previous one must be finished, reflection included. */
export function nextExercise(via: Via, learnerCode: string, courseId: string, conceptId?: string) {
  return step(via, "next_exercise", { learner: learnerCode, input: { courseId, conceptId } }, async () => {
    learner(learnerCode);
    const c = courseFor(learnerCode, courseId);
    if (!c.concepts.length) throw new Refused("This course has nothing to practice yet.");
    const last = liveOf(learnerCode, c).at(-1);
    // An open exercise is picked up again, unless another concept was asked for by name: then that one is
    // opened and the open one is set aside. A solved one still wants its reason first, whatever is asked for.
    const setAside = !!conceptId && last?.status === "open" && concept(c, conceptId).id !== last.concept_id;
    if (last && !setAside && (last.status === "open" || last.reflection === null)) {
      return { ...view(last), resumed: true, why: last.status === "open" ? "This exercise is still open." : "Say why it was wrong to close this exercise first. \"I don't know\" is an answer too." };
    }
    const pick = choose(learnerCode, c, conceptId);
    const k = concept(c, pick.conceptId);
    let spec: AnySpec;
    let planted: Finding | Statement | FlowPlant | SpotPlant;
    const before = exercisesOf(learnerCode, c.id).filter((r) => r.concept_id === k.id).at(-1);
    // A concept can name the exercise everyone meets first; after that they are drawn.
    const seed = !before && k.firstSeed !== undefined && !conceptId ? k.firstSeed : randomBytes(4).readUInt32BE(0);
    if (k.template === "statement") {
      ({ spec, planted } = buildStatements(k, pick.level, seed, before ? (JSON.parse(before.planted) as Statement).id : undefined));
    } else if (k.template === "flow") {
      // Not the same arrow twice in a row.
      const last = before ? (JSON.parse(before.planted) as FlowPlant).was : undefined;
      ({ spec, planted } = buildFlow(k, pick.level, seed, last?.join(">")));
    } else if (isSpot(k.template)) {
      // Not the same part twice in a row.
      const made = buildSpot(k, pick.level, seed, before ? (JSON.parse(before.planted) as SpotPlant).id : undefined);
      spec = { ...made.spec, shown: await tinted(made.spec.shown) };
      planted = made.planted;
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
    const tapped = x.kind === "statement" || x.kind === "spot";
    const tried = tapped
      ? (db().prepare("SELECT graph FROM attempts WHERE exercise_id = ? AND correct = 0 ORDER BY id").all(exerciseId) as { graph: string }[]).map((a) => (JSON.parse(a.graph) as { pick: string }).pick)
      : [];
    return {
      ...view(r),
      graph: drawing,
      lastSubmitted: drawing && last ? (JSON.parse(last.graph) as Graph) : null,
      reference: ex?.reference ?? null,
      referenceTitle: ex?.referenceTitle ?? null,
      /** For a statement exercise: the sentences, one of which was changed, and the ones already tried. */
      statements: x.kind === "statement" ? x.spec.shown : null,
      tried,
      /** For a chart, groups or code exercise: what is shown, with one part changed. */
      spot: x.kind === "spot" ? x.spec.shown : null,
      /** The parts to look at again after a miss. */
      look: x.kind === "spot" && r.status === "open" && tried.length ? x.planted.near : [],
      /** Once a tapped exercise is over: which part it was, and how it reads when put right. */
      answer: tapped && r.status !== "open"
        ? (x.kind === "spot"
          ? { id: x.planted.id, whatWasWrong: x.plantedStep, fix: x.planted.fix as SpotFix | null }
          : { id: (JSON.parse(r.planted) as Statement).id, whatWasWrong: x.plantedStep, fix: null as SpotFix | null })
        : null,
      reflection: r.reflection,
      reflectionFeedback: r.reflection_feedback,
    };
  });
}

const slidesNamed = (n: number[]) => (n.length === 1 ? `slide ${n[0]}` : `slides ${n.slice(0, -1).join(", ")} and ${n[n.length - 1]}`);

/**
 * The hint for picking a sentence that wasn't the changed one: where the lecture says it, in the slide's own
 * words when the lecture was uploaded, and which slides the other sentences come from.
 */
async function statementHint(c: Course, k: Concept, spec: StatementSpec, pick: string, planted: Statement, over: boolean): Promise<string> {
  const all = k.statements ?? [];
  const picked = all.find((s) => s.id === pick);
  const from = picked?.slide;
  // The sentence shown is the one kept with the exercise; the course may have been edited since.
  const sentence = spec.shown.find((s) => s.id === pick)?.text ?? picked?.right ?? "";
  const page = from && !over ? excerpts(c.id, { file: k.file, from, to: from })[0]?.text : undefined;
  const quote = page && sentence ? await coach.cite({ sentence, slide: page, avoid: planted.right }) : null;
  const rest = spec.shown.filter((s) => s.id !== pick).map((s) => all.find((a) => a.id === s.id)?.slide);
  const places = rest.every((n): n is number => typeof n === "number") && rest.length ? slidesNamed([...new Set(rest)].sort((a, b) => a - b)) : k.source;
  return `That sentence is what the lecture says${from ? ` (slide ${from})` : ""}${quote ? `: "${quote}"` : "."} One of the others was changed: read ${rest.length === 1 ? "it" : "each one"} against ${places}.`;
}

/**
 * Grades a tap: the sentence picked as the false one, or the part of a chart, two groups or a piece of code.
 * Code knows which part was changed. A first miss gets a pointer; a second one ends the exercise with the
 * answer shown, and the same idea then comes back once.
 */
async function submitTap(r: ExerciseRow, c: Course, k: Concept, answer: unknown): Promise<Hit | Miss> {
  const x = shape(r, k);
  if (x.kind !== "statement" && x.kind !== "spot") throw new Refused("This exercise isn't answered with a tap.");
  const parts = x.kind === "statement" ? x.spec.shown.map((s) => s.id) : spotParts(x.spec.shown);
  const pick = (answer as { pick?: unknown } | null)?.pick;
  if (typeof pick !== "string" || !parts.includes(pick)) throw new Refused(x.kind === "statement" ? "Pick one of the sentences." : "Tap one of the parts of the exercise.");
  const plantedId = x.kind === "statement" ? (JSON.parse(r.planted) as Statement).id : x.planted.id;
  const fix = x.kind === "spot" ? x.planted.fix : null;
  const correct = pick === plantedId;
  const attempt = r.attempts + 1;
  const over = !correct && attempt >= practice.missesBeforeShown;
  const d = db();
  d.prepare("INSERT INTO attempts (exercise_id, learner, at, graph, correct, step, misconception, planted_fixed) VALUES (?, ?, ?, ?, ?, ?, NULL, ?)")
    .run(r.id, r.learner, Date.now(), JSON.stringify({ pick }), correct ? 1 : 0, correct ? null : 0, correct ? 1 : 0);
  if (over) {
    // Shown, not solved: no reason is asked for, and it counts as one the student couldn't yet do.
    d.prepare("UPDATE exercises SET attempts = ?, status = 'shown', reflection = '', reflection_clear = 0 WHERE id = ?").run(attempt, r.id);
  } else {
    d.prepare("UPDATE exercises SET attempts = ?, status = ?, solved_at = ? WHERE id = ?").run(attempt, correct ? "solved" : "open", correct ? Date.now() : null, r.id);
  }
  const source = sourceOf(c, k);
  if (correct) return { correct: true, attempt, whatWasWrong: x.plantedStep, concept: k.summary, source, next: NEXT_IS_WHY, needsReflection: true, fix };
  const hint = x.kind === "statement"
    ? await statementHint(c, k, x.spec, pick, JSON.parse(r.planted) as Statement, over)
    : `It is one of the marked ones. Check them against ${k.source}.`;
  return {
    correct: false, attempt, unchanged: false, originalMistakeFixed: false, newMistakes: 0,
    brokenStep: { number: 1, text: x.steps[0] },
    hint, source,
    look: !over && x.kind === "spot" ? x.planted.near : [],
    shown: over ? { id: plantedId, whatWasWrong: x.plantedStep, fix } : null,
  };
}

/** Grades a repaired flow diagram against the lecture's arrows. */
function submitFlow(r: ExerciseRow, c: Course, k: Concept, spec: FlowSpec, answer: unknown): Hit | Miss {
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
      correct: true, attempt,
      whatWasWrong: `On slide ${planted.slide}, "${name(planted.was[0])}" leads to "${name(planted.was[1])}".`,
      concept: k.summary, source, next: NEXT_IS_WHY, needsReflection: true, fix: null,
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
    correct: false, attempt, unchanged: verdict.unchanged, originalMistakeFixed: verdict.plantedFixed, newMistakes: verdict.introduced,
    brokenStep: { number: 1, text: flowSteps[0] as string },
    hint, source, look: [], shown: null,
  };
}

/** Grades a submitted answer: a repaired diagram, or the sentence picked as false. The rule decides; the model only words the hint. */
export function submitFix(via: Via, exerciseId: string, learnerCode: string, graph: unknown) {
  return step(via, "submit_fix", { learner: learnerCode, exerciseId, input: { graph } }, async (): Promise<Hit | Miss> => {
    const r = owned(exerciseId, learnerCode);
    if (r.status !== "open") throw new Refused(r.status === "solved" ? "This exercise is already solved." : "This exercise is already over.");
    const c = course(r.course_id);
    const k = concept(c, r.concept_id);
    const spec = JSON.parse(r.spec) as AnySpec;
    if (spec.template === "statement" || isSpot(spec.template)) return submitTap(r, c, k, graph);
    if (spec.template === "flow") return submitFlow(r, c, k, spec, graph);
    const parsed = GraphSchema.safeParse(graph);
    if (!parsed.success) throw new Refused("That isn't a valid diagram.");
    const drawn = spec as ExerciseSpec;
    const t = templates[drawn.template];
    const verdict = check(drawn, parsed.data);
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
        correct: true,
        attempt,
        whatWasWrong: `It was ${where(planted)}. ${t.steps[planted.step]}`,
        concept: k.summary,
        source: sourceOf(c, k),
        next: NEXT_IS_WHY,
        needsReflection: true,
        fix: null,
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
      correct: false,
      attempt,
      unchanged: verdict.unchanged,
      originalMistakeFixed: verdict.plantedFixed,
      newMistakes: verdict.introduced,
      brokenStep: verdict.step === null ? null : { number: verdict.step + 1, text: verdict.stepText },
      hint,
      source: sourceOf(c, k),
      look: [],
      shown: null,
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
 * After "no" or "I don't know" the same idea comes back once more, later in the lesson, and the lecturer sees the counts.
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
    // What it does get, where there is slide text: the lecture with the passage the exercise is about left out.
    // The student can't open the slides here, so this is how they read them.
    const part = sealed ? sealedPart(r, x) : null;
    const pages = part ? leftOut(excerpts(c.id, k), part.keys).filter((p) => p.text.replace(/\[…\]/g, "").trim()) : [];
    const open = part && pages.length ? { shows: part.shows, about: part.keys } : null;
    const answer = await coach.explain({
      concept: sealed ? { ...k, summary: "" } : k, lecture: c.lecture, task: x.task, steps: x.steps, question: question.trim().slice(0, 600), solved,
      slides: sealed ? pages : excerpts(c.id, k),
      leftOut: open,
      attempts: tries.map((a) => ({
        correct: !!a.correct,
        brokenStep: a.step === null ? null : x.steps[a.step],
        misconception: a.misconception ? (x.misconceptions[a.misconception] ?? null) : null,
      })),
      // Until it is solved, the model isn't told where the mistake is, so it can't give it away.
      planted: solved ? x.plantedAt : null,
      secret: solved ? [] : open && part ? part.secret : x.secret,
    });
    return { answer, source: sourceOf(c, k), solved };
  });
}

const tellingWords = (text: string) => text.toLowerCase().match(/[\p{L}\p{N}]+(?:[.,]\d+)?/gu) ?? [];
const asPattern = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * The lecture text with the passage an exercise is about taken out: every sentence that holds one of the
 * `keys` becomes "[…]". With it a question can be answered from the slide, in the slide's words, without
 * the answer to the exercise being read off it.
 */
export function leftOut(pages: { slide: number; text: string }[], keys: string[]) {
  const tests = keys.filter((k) => k.trim()).map((k) => new RegExp(`(^|[^\\p{L}\\p{N}])${asPattern(k.trim())}($|[^\\p{L}\\p{N}])`, "iu"));
  return pages.map((p) => ({
    slide: p.slide,
    text: p.text.split(/(?<=[.!?])\s+/).map((sentence) => (tests.some((t) => t.test(sentence)) ? "[…]" : sentence)).join(" ").replace(/(\[…\] ?)+/g, "[…] ").trim(),
  }));
}

/**
 * For an unsolved exercise answered with a tap: what names the passage it is about (`keys`, to leave it out
 * of the lecture text), what an answer must not contain (`secret`), and what the student is looking at.
 */
function sealedPart(r: ExerciseRow, x: ReturnType<typeof shape>): { keys: string[]; secret: string[]; shows: string } | null {
  if (x.kind === "statement") {
    const planted = JSON.parse(r.planted) as Statement;
    const changed = new Set(tellingWords(planted.wrong));
    // The words the lecture has and the changed sentence doesn't: "third" against "fourth", "Canberra" against "Sydney".
    const own = [...new Set(tellingWords(planted.right).filter((w) => !changed.has(w)))];
    return { keys: own.length ? own : [planted.right.replace(/[.!?]$/, "")], secret: own.filter((w) => w.length >= 4 || /\d/.test(w)), shows: "a few sentences" };
  }
  if (x.kind === "spot" && x.spec.template === "chart") {
    const [label, value] = x.planted.was.split(": ");
    return { keys: [label], secret: [(value.match(/\d[\d.,]*/) ?? [""])[0].replace(/[.,]$/, "")].filter(Boolean), shows: "a bar chart" };
  }
  if (x.kind === "spot" && x.spec.template === "reaction") {
    // The product as the lecture has it: every sentence about it is left out, and so is its name in an answer.
    const formula = x.planted.was.split(": ")[0];
    return { keys: [formula], secret: [formula], shows: "a reaction drawn in a flask: what was mixed, and each product where it ends up" };
  }
  if (x.kind === "spot" && x.spec.template === "groups") {
    const item = x.planted.was.match(/^"(.*?)"/)?.[1];
    return item ? { keys: [item], secret: [], shows: "items sorted into groups" } : null;
  }
  return null;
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
    const fixedNotExplained = rows.filter((r) => r.status === "solved" && r.reflection_clear === 0);
    return {
      courseId: c.id, title: c.title, learners: learners.size, exercises: rows.filter((r) => r.attempts > 0).length,
      /** Across the whole course: students who fixed at least one exercise and then couldn't say why it was wrong. */
      fixedButCouldNotSayWhy: { learners: new Set(fixedNotExplained.map((r) => r.learner)).size, exercises: fixedNotExplained.length },
      concepts, reflections,
    };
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
    // A student's own courses: what they joined or practiced, not everything that happens to be on offer.
    const courses = (await listCourses(via, learnerCode)).filter((c) => c.joined).map((c) => {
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
        open: rows.filter((r) => r.status === "open").length,
      },
      days,
    };
  });
}
