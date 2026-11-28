import * as z from "zod";
import { allowed, courseForOwner, saveCourse } from "./accounts";
import { Refused, step, type Via } from "./base";
import { ask } from "./coach";
import type { Concept, Flow, Statement } from "./course";
import { MAX_FLOW_STEPS, MAX_STEP_LABEL, MIN_FLOW_STEPS } from "./flow";
import { db } from "./db";
import { MIN_STATEMENTS } from "./statement";
import { TEMPLATE_IDS } from "./templates";

// Reading a lecture. The slides are kept as plain text, one row per slide. The model proposes the concepts
// and the sentences to practice; code throws out whatever it can't trace back to a slide, and the lecturer
// approves the rest before any student sees it.

export type Slide = { slide: number; text: string };

const MAX_PAGES = 300;
const MAX_FILES = 12;

/** The text of each page of a PDF. */
export async function readPdf(bytes: Uint8Array): Promise<string[]> {
  const { extractText, getDocumentProxy } = await import("unpdf");
  try {
    const { text } = await extractText(await getDocumentProxy(bytes), { mergePages: false });
    return text.map((t) => t.replace(/\u0000/g, "").trim());
  } catch {
    throw new Refused("That file couldn't be read as a PDF.");
  }
}

/** Stores the slides of one file for a course, replacing an earlier upload of the same file. */
export function storeSlides(courseId: string, file: string, pages: string[]) {
  const d = db();
  d.prepare("DELETE FROM slides WHERE course_id = ? AND file = ?").run(courseId, file);
  d.prepare("DELETE FROM slides_search WHERE course_id = ? AND file = ?").run(courseId, file);
  const row = d.prepare("INSERT INTO slides (course_id, file, page, text) VALUES (?, ?, ?, ?)");
  const index = d.prepare("INSERT INTO slides_search (text, course_id, file, page) VALUES (?, ?, ?, ?)");
  pages.forEach((text, i) => {
    row.run(courseId, file, i + 1, text);
    if (text) index.run(text, courseId, file, i + 1);
  });
}

export const lectureFiles = (courseId: string) =>
  (db().prepare("SELECT file, COUNT(*) AS slides, SUM(LENGTH(text)) AS characters FROM slides WHERE course_id = ? GROUP BY file ORDER BY MIN(rowid)").all(courseId) as
    { file: string; slides: number; characters: number }[]).map((r) => ({ ...r }));

/** A lecturer adds a lecture file to their course. */
export function addLecture(via: Via, userId: string, courseId: string, fileName: string, pages: string[]) {
  return step(via, "add_lecture", { input: { courseId, fileName, pages: pages.length } }, async () => {
    const owned = courseForOwner(userId, courseId);
    const file = fileName.replace(/[\\/]/g, " ").replace(/\.pdf$/i, "").trim().slice(0, 80) || "Lecture";
    if (!pages.length) throw new Refused("That file has no pages.");
    if (pages.length > MAX_PAGES) throw new Refused(`A lecture file can have up to ${MAX_PAGES} pages.`);
    if (pages.join("").replace(/\s/g, "").length < 200) throw new Refused("No text could be read from that file. Scanned slides (pictures of text) aren't supported yet.");
    const files = lectureFiles(courseId);
    if (files.length >= MAX_FILES && !files.some((f) => f.file === file)) throw new Refused(`A course can have up to ${MAX_FILES} lecture files.`);
    storeSlides(courseId, file, pages);
    const names = lectureFiles(courseId).map((f) => f.file);
    await saveCourse(via, userId, courseId, { lecture: names.length === 1 ? names[0] : `${names.length} lecture files` });
    return { file, slides: pages.length, title: owned.title };
  });
}

/** Takes a lecture file out of a course, with the concepts that were read from it. */
export function removeLecture(via: Via, userId: string, courseId: string, file: string) {
  return step(via, "remove_lecture", { input: { courseId, file } }, async () => {
    const owned = courseForOwner(userId, courseId);
    db().prepare("DELETE FROM slides WHERE course_id = ? AND file = ?").run(courseId, file);
    db().prepare("DELETE FROM slides_search WHERE course_id = ? AND file = ?").run(courseId, file);
    const names = lectureFiles(courseId).map((f) => f.file);
    await saveCourse(via, userId, courseId, {
      lecture: names.length === 1 ? names[0] : names.length ? `${names.length} lecture files` : "",
      concepts: owned.course.concepts.filter((k) => k.file !== file),
    });
  });
}

/** The lecture's own words for a concept: the slides it is on. Empty when no lecture was uploaded. */
export function excerpts(courseId: string, k: Pick<Concept, "file" | "from" | "to">, maxChars = 6000): Slide[] {
  if (!k.from || !k.to) return [];
  const rows = (k.file
    ? db().prepare("SELECT page, text FROM slides WHERE course_id = ? AND file = ? AND page BETWEEN ? AND ? ORDER BY page").all(courseId, k.file, k.from, k.to)
    : db().prepare("SELECT page, text FROM slides WHERE course_id = ? AND page BETWEEN ? AND ? ORDER BY file, page").all(courseId, k.from, k.to)) as { page: number; text: string }[];
  const out: Slide[] = [];
  let used = 0;
  for (const r of rows) {
    if (used + r.text.length > maxChars) break;
    used += r.text.length;
    out.push({ slide: r.page, text: r.text });
  }
  return out;
}

/** Finds the slides that talk about something, best match first. For a student's question that isn't about the current exercise. */
export function searchLecture(via: Via, learnerCode: string, courseId: string, query: string, limit = 4) {
  return step(via, "search_lecture", { learner: learnerCode, input: { courseId, query } }, () => {
    if (!allowed(learnerCode, courseId)) throw new Refused("You haven't joined that course. Use join_course with the code from your lecturer.");
    const all = [...new Set(query.toLowerCase().match(/[\p{L}\p{N}]{2,}/gu) ?? [])];
    if (!all.length) throw new Refused("Say what to look for.");
    // Words like "what" and "the" are on every slide and only blur the ranking.
    const telling = all.filter((w) => !SMALL.has(w) && !ASKING.has(w));
    const words = (telling.length ? telling : all).slice(0, 12);
    const matches = db().prepare(
      "SELECT file, page, text FROM slides_search WHERE slides_search MATCH ? AND course_id = ? ORDER BY bm25(slides_search) LIMIT 24",
    ).all(words.map((w) => `"${w}"`).join(" OR "), courseId) as { file: string; page: number; text: string }[];
    // A slide that has more of the question's words comes first; the engine's own score only breaks ties.
    // (In a lecture of a few dozen slides that score alone favours short slides.)
    const hits = (text: string) => { const t = text.toLowerCase(); return words.filter((w) => t.includes(stem(w))).length; };
    const rows = matches.map((r, i) => ({ r, i, n: hits(r.text) })).sort((a, b) => b.n - a.n || a.i - b.i).slice(0, Math.min(8, Math.max(1, limit))).map((x) => x.r);
    return {
      query,
      found: rows.map((r) => ({ file: r.file, slide: r.page, text: r.text.slice(0, 1500) })),
      howToUse: rows.length
        ? "Answer from these slides only, and name the slide number for what you say. If they don't answer the question, say the lecture doesn't cover it."
        : "Nothing in the uploaded lecture matches. Say so instead of answering from general knowledge.",
    };
  });
}

// ───────────────────────── concepts from a lecture ─────────────────────────

const Proposed = z.object({
  concepts: z.array(z.object({
    title: z.string().min(3).max(80),
    summary: z.string().min(10).max(400),
    from: z.number().int().min(1),
    to: z.number().int().min(1),
    kind: z.string(),
    statements: z.array(z.object({ slide: z.number().int(), right: z.string(), wrong: z.string(), why: z.string() })).default([]),
    flow: z.object({ slide: z.number().int(), steps: z.array(z.string()), arrows: z.array(z.tuple([z.number().int(), z.number().int()])) }).nullish(),
  })).max(20),
});

const SMALL = new Set("the and for with that this from are was were has have its into than then when each every which their there these those not but can will one two".split(" "));
const ASKING = new Set("what why how who where does did is it of in on to do an as at by or if be about mean means explain tell me".split(" "));
const content = (text: string) => (text.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? []).filter((w) => !SMALL.has(w));
const stem = (w: string) => w.replace(/(ing|ed|es|s)$/u, "");

/** How much of a sentence can be found in a piece of lecture text, from 0 to 1. */
export function groundedIn(sentence: string, lecture: string): number {
  const words = content(sentence);
  if (!words.length) return 0;
  const have = new Set(content(lecture).map(stem));
  return words.filter((w) => have.has(stem(w))).length / words.length;
}

/** A flow the model proposed, if it holds up: enough distinct short steps that are on the slides, and arrows that join them all. */
export function flowFrom(raw: { slide: number; steps: string[]; arrows: [number, number][] }, near: string, from: number, to: number): Flow | string {
  const steps = raw.steps.map((x) => x.trim().replace(/\s+/g, " "));
  if (steps.length < MIN_FLOW_STEPS || steps.length > MAX_FLOW_STEPS) return `a diagram needs ${MIN_FLOW_STEPS} to ${MAX_FLOW_STEPS} steps`;
  if (steps.some((x) => x.length < 2 || x.length > MAX_STEP_LABEL)) return "a step name is too long for a box";
  if (new Set(steps.map((x) => x.toLowerCase())).size !== steps.length) return "two steps have the same name";
  if (steps.some((x) => groundedIn(x, near) < 0.5 && !near.toLowerCase().includes(x.toLowerCase()))) return "a step can't be found on the slide";
  const seen = new Set<string>();
  const arrows: [number, number][] = [];
  for (const [a, b] of raw.arrows) {
    if (a === b || a < 0 || b < 0 || a >= steps.length || b >= steps.length || seen.has(`${a}>${b}`)) continue;
    seen.add(`${a}>${b}`);
    arrows.push([a, b]);
  }
  if (arrows.length < steps.length - 1 || arrows.length > steps.length + 2) return "the arrows don't make one diagram";
  // Every step has to hang together with the rest, or the picture is two pictures.
  const reach = new Set([0]);
  for (let grew = true; grew;) {
    grew = false;
    for (const [a, b] of arrows) {
      if (reach.has(a) !== reach.has(b)) { reach.add(a); reach.add(b); grew = true; }
    }
  }
  if (reach.size !== steps.length) return "a step isn't joined to the others";
  return { slide: raw.slide >= from && raw.slide <= to ? raw.slide : from, steps, arrows };
}

const slug = (title: string) => title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 32) || "concept";

/**
 * Turns the model's proposal into concepts, keeping only what holds up: slides that exist, sentences that
 * can be traced to their slide, and a changed version that really differs. Pure, so it can be tested.
 */
export function conceptsFrom(raw: string, pages: string[], file: string, taken: readonly string[] = []): { concepts: Concept[]; dropped: string[] } {
  const dropped: string[] = [];
  let parsed: z.infer<typeof Proposed>;
  try {
    parsed = Proposed.parse(JSON.parse(raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1)));
  } catch {
    throw new Refused("The lecture couldn't be turned into concepts this time. Try again.");
  }
  const ids = new Set(taken);
  const diagramUsed = new Set<string>();
  const concepts: Concept[] = [];
  for (const p of parsed.concepts) {
    const from = Math.min(p.from, p.to), to = Math.max(p.from, p.to);
    if (to > pages.length) { dropped.push(`"${p.title}": slides ${from} to ${to} don't exist.`); continue; }
    let id = slug(p.title);
    for (let n = 2; ids.has(id); n++) id = `${slug(p.title)}-${n}`;
    const base = { id, title: p.title.trim(), summary: p.summary.trim(), source: from === to ? `slide ${from}` : `slides ${from} to ${to}`, file, from, to };
    const diagram = (TEMPLATE_IDS as readonly string[]).includes(p.kind) && !diagramUsed.has(p.kind) ? (p.kind as Concept["template"]) : null;
    if (diagram) {
      diagramUsed.add(p.kind);
      ids.add(id);
      concepts.push({ ...base, template: diagram });
      continue;
    }
    if (p.kind === "flow" && p.flow) {
      const flow = flowFrom(p.flow, pages.slice(from - 1, to).join(" "), from, to);
      if (typeof flow !== "string") {
        ids.add(id);
        concepts.push({ ...base, template: "flow", flow });
        continue;
      }
      dropped.push(`"${p.title}": no diagram (${flow}).`);
    }
    const seen = new Set<string>();
    const statements: Statement[] = [];
    for (const s of p.statements) {
      const right = s.right.trim().replace(/\s+/g, " "), wrong = s.wrong.trim().replace(/\s+/g, " ");
      const slide = s.slide >= from && s.slide <= to ? s.slide : from;
      const near = pages.slice(Math.max(0, slide - 2), Math.min(pages.length, slide + 1)).join(" ");
      const problem =
        right.length < 20 || right.length > 320 ? "too short or too long"
        : wrong.toLowerCase() === right.toLowerCase() ? "the changed sentence is the same as the original"
        : Math.abs(wrong.length - right.length) > Math.max(30, right.length * 0.5) ? "the changed sentence differs too much to be one change"
        : seen.has(right.toLowerCase()) ? "a repeat"
        : groundedIn(right, near) < 0.6 ? "it can't be found on the slide"
        : null;
      if (problem) { dropped.push(`"${p.title}": dropped a sentence (${problem}).`); continue; }
      seen.add(right.toLowerCase());
      statements.push({ id: `${id}-${statements.length + 1}`, slide, right, wrong, why: s.why.trim().slice(0, 300) });
    }
    if (statements.length < MIN_STATEMENTS) { dropped.push(`"${p.title}": fewer than ${MIN_STATEMENTS} usable sentences.`); continue; }
    ids.add(id);
    concepts.push({ ...base, template: "statement", statements });
  }
  return { concepts, dropped };
}

const PROMPT = `You turn the slides of one university lecture into study material. Reply with one JSON object and nothing else.

{"concepts":[{"title":"...","summary":"...","from":3,"to":5,"kind":"statement","flow":null,"statements":[{"slide":4,"right":"...","wrong":"...","why":"..."}]}]}

- Pick the 4 to 8 most important concepts of the lecture, in lecture order. "from" and "to" are the first and last slide that cover the concept.
- "summary" is one sentence: the rule a student has to know.
- "kind" is "statement", unless the concept is exactly one of these, which have a ready-made diagram exercise:
  "degree" (degree of a vertex in a graph, loops count twice), "complement" (complement of a simple graph), "bipartite" (complete bipartite graphs),
  "hypercube" (hypercube graphs on binary strings), "tournament" (tournaments as orientations of complete graphs). Use each of these at most once. For these, leave "statements" empty.
- "kind" is "flow" when the slides present the concept as a process, a cycle, a pipeline, a funnel or stages in a fixed order, or walk through an example turn by turn (who does what, and what happens next), with ${MIN_FLOW_STEPS} to ${MAX_FLOW_STEPS} steps. Then give "flow": {"slide":4,"steps":["Step one","Step two"],"arrows":[[0,1],[1,2]]}. Prefer a flow over statements whenever the slides support one: a diagram is the better exercise. Each step is a name of at most ${MAX_STEP_LABEL} characters taken from the slide. An arrow [a,b] means step a leads to step b (positions in "steps", from 0). For a cycle, add the arrow from the last step back to the first. Also give "statements" for it, as a fallback.
- For "statement" concepts give 5 or 6 statements. "right" is one claim the slide itself makes, as a full sentence that can be understood on its own, using the slide's own terms. No sentence about an example's specific labels.
- "wrong" is the same sentence with exactly one thing changed (a number, a word, a direction, "at least" for "at most") so that it clearly contradicts the lecture. Keep the rest word for word. It must not be obviously absurd.
- "why" is one sentence saying what the lecture says instead.
- "slide" is the slide the claim is on. Use nothing that isn't on the slides.`;

/** Asks the model for the concepts of one uploaded file and adds what survives the checks to the course, for the lecturer to review. */
export function proposeConcepts(via: Via, userId: string, courseId: string, file: string) {
  return step(via, "propose_concepts", { input: { courseId, file } }, async () => {
    const owned = courseForOwner(userId, courseId);
    const pages = (db().prepare("SELECT text FROM slides WHERE course_id = ? AND file = ? ORDER BY page").all(courseId, file) as { text: string }[]).map((r) => r.text);
    if (!pages.length) throw new Refused("Upload that lecture file first.");
    const slides = pages.map((t, i) => `[slide ${i + 1}]\n${t}`).join("\n\n").slice(0, 120_000);
    const raw = await ask(PROMPT, slides, 8000, 120_000);
    if (!raw) throw new Refused("The model that reads lectures isn't answering right now. Try again in a minute.");
    const kept = owned.course.concepts.filter((k) => k.file !== file);
    const { concepts, dropped } = conceptsFrom(raw, pages, file, kept.map((k) => k.id));
    if (!concepts.length) throw new Refused("Nothing usable could be read from that lecture. Try again, or try another file.");
    await saveCourse(via, userId, courseId, { concepts: [...kept, ...concepts] });
    return { added: concepts.map((k) => ({ title: k.title, source: k.source, kind: k.template === "statement" ? "sentences" : "diagram" })), dropped };
  });
}

// ───────────────────────── the lecturer's review ─────────────────────────

/** The lecturer takes out a concept they don't want practiced. */
export function removeConcept(via: Via, userId: string, courseId: string, conceptId: string) {
  return step(via, "remove_concept", { input: { courseId, conceptId } }, async () => {
    const owned = courseForOwner(userId, courseId);
    await saveCourse(via, userId, courseId, { concepts: owned.course.concepts.filter((k) => k.id !== conceptId) });
  });
}

/** The lecturer takes out one sentence they don't agree with. A concept keeps a minimum number of them. */
export function removeStatement(via: Via, userId: string, courseId: string, conceptId: string, statementId: string) {
  return step(via, "remove_statement", { input: { courseId, conceptId, statementId } }, async () => {
    const owned = courseForOwner(userId, courseId);
    const k = owned.course.concepts.find((x) => x.id === conceptId);
    if (!k?.statements?.some((x) => x.id === statementId)) throw new Refused("That sentence isn't in the course.");
    if (k.statements.length <= MIN_STATEMENTS) throw new Refused(`A concept needs at least ${MIN_STATEMENTS} sentences. Remove the whole concept instead.`);
    await saveCourse(via, userId, courseId, {
      concepts: owned.course.concepts.map((x) => (x.id === conceptId ? { ...x, statements: x.statements!.filter((y) => y.id !== statementId) } : x)),
    });
  });
}
