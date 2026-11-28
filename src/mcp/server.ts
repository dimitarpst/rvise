import { readFileSync } from "node:fs";
import { join } from "node:path";
import { registerAppResource, registerAppTool, RESOURCE_MIME_TYPE } from "@modelcontextprotocol/ext-apps/server";
import { McpServer } from "@modelcontextprotocol/server";
import * as z from "zod";
import { app } from "@/config/app";
import { joinCourse, JOIN_CODE_LENGTH } from "@/core/accounts";
import { GraphSchema } from "@/core/graph";
import { searchLecture } from "@/core/lecture";
import { practiceOwnMaterial } from "@/core/own";
import {
  classOverview, defaultCourse, exerciseContext, getProgress, listCourses, loadExercise, nextExercise, Refused, startPractice, submitFix, submitReflection, type Via,
} from "@/core/service";
import { ICONS } from "./icon";

const PANEL_URI = `ui://${app.mcpServerName}/exercise.html`;

const instructions = (signedIn: boolean) => `${app.displayName} is a study tool: the student learns a lecture by finding and repairing the one planted mistake in an exercise built from it. An exercise is a diagram to repair, or something from the lecture with one part changed that the student taps: a few sentences, a bar chart, two groups, a piece of code, a reaction drawn in a flask. On a tapped exercise a second miss shows the answer, and the same idea comes back once.

Who the student is:
${signedIn
    ? `- The student is signed in to ${app.displayName}: the server already knows who they are, and their progress and courses are the same here and on the website. No tool takes a learner code. Never ask for one, and ignore the learnerCode that results carry.`
    : `- A student with an account tells you their code ("My ${app.displayName} code is abcd-efgh-jkmn"). Pass it as learnerCode on every call: their progress and their courses are then the same here and on the website.
- Without a code, the first next_exercise makes an anonymous learner and returns a code. Pass that same learnerCode on every later call in this conversation. An anonymous learner can use the topics that are open to everyone, and nothing else.`}
- To get into a lecturer's course, the student gives the ${JOIN_CODE_LENGTH}-character course code: call join_course.
- A student who has no course of their own and hasn't said what to study picks a topic first: call list_courses, name the topics in one line, and call next_exercise with the courseId of the one they choose. A student who has a course just continues it.

How a round goes:
1. next_exercise opens the exercise as an interactive panel in the chat. If your app shows no panel, give the student the openInBrowser link from the result: it opens the same exercise on the website.
2. The student works in the panel and submits there. You can't see the exercise and you can't submit for them, on purpose.
3. If the answer is wrong, the panel shows what didn't hold and a hint. If the student asks you anything about the exercise, call exercise_context first and answer from what it returns: the concept, the part of the lecture (with the slide text, when the lecture was uploaded), and what they have tried. Name the slide number for what you take from a slide. You answer, in your own words. Don't solve it for them and don't guess where the mistake is.
4. When it is solved, the student says in one sentence why it was wrong, in the panel or to you (then call submit_reflection with their own words, unchanged). "I don't know" is accepted. Gibberish is sent back with an error: ask them again, and never write the reason for them. Pass on the short feedback it returns and add nothing of your own.
5. When the student asks for the next one, in the chat or with the panel's button, call next_exercise again${signedIn ? "" : " with their learnerCode"}. It opens a new panel, with an exercise picked from what the student just got wrong.

If the student gives you a file of their own to practice from, call practice_my_material with its text, page by page. Say how many pages were read and that no lecturer has reviewed those exercises.

For a question about the lecture that isn't about the current exercise, call search_lecture and answer only from the slides it returns, naming the slide number.

Keep your own messages short while the panel is open: the work happens in the panel. get_progress shows how the student is doing. class_overview is the lecturer's view: class totals only, no individuals.`;

const READ_ONLY = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false } as const;
const WRITES = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false } as const;

const result = (data: object) => ({
  content: [{ type: "text" as const, text: JSON.stringify(data, null, 1) }],
  structuredContent: data as Record<string, unknown>,
});

/** Runs a tool body and turns a refusal into a tool error the assistant can read. */
async function answer(run: () => Promise<object> | object) {
  try {
    return result(await run());
  } catch (e) {
    if (e instanceof Refused) return { isError: true, content: [{ type: "text" as const, text: e.message }] };
    console.error(e);
    return { isError: true, content: [{ type: "text" as const, text: "Something went wrong on the server. Try again." }] };
  }
}

let panelHtml: string | null = null;
function panel(): string {
  if (panelHtml && process.env.NODE_ENV === "production") return panelHtml;
  try {
    panelHtml = readFileSync(join(process.cwd(), "public", "panel.html"), "utf8");
  } catch {
    panelHtml = "<!doctype html><p style=\"font-family:sans-serif\">The exercise panel hasn't been built. Run <code>npm run build:panel</code>.</p>";
  }
  return panelHtml;
}

const LEARNER = z.string().min(8).max(40).describe("The learner code this conversation got from next_exercise or start_practice.");
const COURSE = z.string().max(60).describe("Course id from list_courses.");
const EXERCISE = z.string().uuid().describe("The exerciseId that next_exercise returned.");

/**
 * The server for one request. With `me` (the learner code of a signed-in student, taken from their token) the
 * tools have no learnerCode field at all, and whatever a caller sends as one is ignored.
 */
export function server(me?: string): McpServer {
  const mcp = new McpServer(
    { name: app.mcpServerName, title: app.displayName, version: app.version, description: app.tagline, websiteUrl: app.url, icons: ICONS },
    { instructions: instructions(!!me) },
  );
  const via: Via = "mcp";
  // The learnerCode field of a tool: required, optional, or left out for a signed-in student. The types say it is
  // always there, so each tool reads it through `known` or `given`, which put the signed-in learner first.
  const required = (me ? {} : { learnerCode: LEARNER }) as { learnerCode: typeof LEARNER };
  const optional = (describe?: string) =>
    (me ? {} : { learnerCode: describe ? LEARNER.optional().describe(describe) : LEARNER.optional() }) as { learnerCode: z.ZodOptional<typeof LEARNER> };
  const known = (learnerCode: string) => me ?? learnerCode;
  const given = (learnerCode?: string) => me ?? learnerCode;
  const unless = (text: string) => (me ? "" : text);

  mcp.registerTool("list_courses", {
    title: "Courses",
    description: "The courses this learner can practice, each with its concepts and where the lecture covers them: the topics open to everyone, plus the courses they joined with a course code. `joined` is true for the learner's own courses and false for a topic that is only on offer.",
    inputSchema: z.object({ ...optional() }),
    annotations: READ_ONLY,
  }, ({ learnerCode }) => answer(async () => ({ courses: await listCourses(via, given(learnerCode)) })));

  mcp.registerTool("join_course", {
    title: "Join a course",
    description: `Joins the student to a lecturer's course with the ${JOIN_CODE_LENGTH}-character code the lecturer showed (letters and digits, like 4BV83X). Returns the course; then call next_exercise with its courseId.${unless(" Without a learnerCode it makes a new anonymous learner and returns the code.")}`,
    inputSchema: z.object({ code: z.string().min(4).max(20).describe("The course code, as the student typed it."), ...optional() }),
    annotations: WRITES,
  }, ({ code, learnerCode }) => answer(async () => {
    const learner = given(learnerCode) ?? (await startPractice(via, defaultCourse())).learnerCode;
    return { learnerCode: learner, course: await joinCourse(via, learner, code) };
  }));

  mcp.registerTool("search_lecture", {
    title: "Search the lecture",
    description: "Finds the slides of the course's uploaded lecture that talk about something, best match first, with the slide text and number. Use it for a question about the lecture that isn't about the current exercise, and answer only from what it returns. For a question about the exercise itself use exercise_context instead.",
    inputSchema: z.object({ courseId: COURSE, ...required, query: z.string().min(2).max(200).describe("What to look for, in a few words.") }),
    annotations: READ_ONLY,
  }, ({ courseId, learnerCode, query }) => answer(() => searchLecture(via, known(learnerCode), courseId, query)));

  mcp.registerTool("practice_my_material", {
    title: "Practice my own material",
    description: `Turns a file the student gave you (their own notes, a script, slides) into a private course of exercises, the same way a lecturer's upload is read: the server reads the text, plants one mistake per exercise and checks the answers, so you never know where the mistakes are.${unless(" Needs the student's own learner code from their account.")} Can take up to a minute. Returns the courseId for next_exercise, how many pages were read, and reviewedByLecturer: false, which you pass on to the student.`,
    inputSchema: z.object({
      ...required,
      title: z.string().min(3).max(80).describe("A short name for the material, such as the file's title."),
      pages: z.array(z.string().max(20_000)).min(1).max(300).describe("The text of the file, one string per page or slide, in order, copied as it is. Don't summarise or rewrite it."),
    }),
    annotations: WRITES,
  }, ({ learnerCode, title, pages }) => answer(() => practiceOwnMaterial(via, known(learnerCode), title, pages)));

  mcp.registerTool("start_practice", {
    title: "Start or resume practice",
    description: me
      ? "Starts or resumes the student's practice in a course and returns the progress so far. Not needed before next_exercise."
      : "Starts practice in a course and returns a learner code and the progress so far. Without a learnerCode it makes a new anonymous learner; with one it resumes. Not needed before the first next_exercise, which makes a learner by itself.",
    inputSchema: z.object({ courseId: COURSE, ...optional() }),
    annotations: WRITES,
  }, ({ courseId, learnerCode }) => answer(() => startPractice(via, courseId, given(learnerCode))));

  registerAppTool(mcp, "next_exercise", {
    title: "Next exercise",
    description: "Opens the student's next exercise as an interactive panel. It has exactly one planted mistake: a diagram from the lecture that the student repairs by hand, or sentences, a bar chart, groups or code from the lecture with one part changed, which the student taps. Chosen from their progress: first what they just got wrong, then their weakest concept, harder each time. If the last exercise isn't finished (unsolved, or no reflection yet) it reopens that one. Returns the task and the learner code, never the exercise's content or the mistake.",
    inputSchema: z.object({
      courseId: COURSE.optional().describe("Course id from list_courses or join_course. Leave out to continue the course the student practiced last."),
      ...optional("The learner code from an earlier call in this conversation. Leave out on the first call to get one."),
      conceptId: z.string().max(40).optional().describe("Only if the student asks for a particular concept."),
    }),
    annotations: WRITES,
    _meta: { ui: { resourceUri: PANEL_URI } },
  }, ({ courseId, learnerCode, conceptId }) => answer(async () => {
    const code = given(learnerCode) ?? (await startPractice(via, defaultCourse())).learnerCode;
    const opened = await nextExercise(via, code, courseId ?? defaultCourse(code), conceptId);
    return { ...opened, openInBrowser: `${app.url}/practice?exercise=${opened.exerciseId}` };
  }));

  // The next two are for the panel only. The assistant can't see the diagram or submit a fix,
  // so the student has to do the repair themselves.
  registerAppTool(mcp, "load_exercise", {
    title: "Load the diagram",
    description: "The content of an exercise, for the exercise panel.",
    inputSchema: z.object({ exerciseId: EXERCISE }),
    annotations: READ_ONLY,
    _meta: { ui: { resourceUri: PANEL_URI, visibility: ["app"] } },
  }, ({ exerciseId }) => answer(() => loadExercise("panel", exerciseId)));

  registerAppTool(mcp, "submit_fix", {
    title: "Submit the repaired diagram",
    description: "Checks the student's answer, for the exercise panel: the repaired diagram, or the part tapped as the changed one (a sentence, a bar, an item, a token).",
    inputSchema: z.object({ exerciseId: EXERCISE, ...required, graph: GraphSchema.optional(), pick: z.string().max(80).optional() }),
    annotations: WRITES,
    _meta: { ui: { resourceUri: PANEL_URI, visibility: ["app"] } },
  }, ({ exerciseId, learnerCode, graph, pick }) => answer(() => submitFix("panel", exerciseId, known(learnerCode), graph ?? { pick })));

  mcp.registerTool("submit_reflection", {
    title: "Submit the reflection",
    description: "Has the student's one-sentence reason judged and stores it (why was it wrong?). verdict is yes (the right reason), maybe (partly), no (not the reason) or idk (they said they don't know); after no or idk the same idea comes back once more. Text that isn't an answer at all is refused with an error and nothing is stored: ask the student again. Pass the student's own words unchanged; never write or improve the reason for them.",
    inputSchema: z.object({ exerciseId: EXERCISE, ...required, text: z.string().min(1).max(600).describe("The student's sentence, in their words, unchanged.") }),
    annotations: WRITES,
  }, ({ exerciseId, learnerCode, text }) => answer(() => submitReflection(via, exerciseId, known(learnerCode), text)));

  mcp.registerTool("exercise_context", {
    title: "Context for answering the student",
    description: "Call this before you answer any question the student asks about their exercise. Returns the concept, where the lecture covers it (with the slide text, when the lecture was uploaded), the reasoning steps, and every attempt so far with the step that broke and the wrong idea it suggests. You then answer the student yourself, from this. Until the exercise is solved it does not include where the mistake is, and you must not guess it.",
    inputSchema: z.object({ exerciseId: EXERCISE, ...required }),
    annotations: READ_ONLY,
  }, ({ exerciseId, learnerCode }) => answer(() => exerciseContext(via, exerciseId, known(learnerCode))));

  mcp.registerTool("get_progress", {
    title: "Progress",
    description: "How the student is doing in a course: per concept, exercises solved, how many on the first try, mastery from 0 to 1, the current level, and the slips seen so far.",
    inputSchema: z.object({ courseId: COURSE, ...required }),
    annotations: READ_ONLY,
  }, ({ courseId, learnerCode }) => answer(() => getProgress(via, known(learnerCode), courseId)));

  mcp.registerTool("class_overview", {
    title: "Class overview (lecturer)",
    description: `The lecturer's view of a course: for each concept, how many students tried it, the first-try rate, how many fixed it but couldn't say why, and which wrong ideas showed up and for how many students. Class totals only; no learner can be identified. The open demo course shows this to anyone; any other course only to its lecturer${unless(", who passes their own code as learnerCode")}.`,
    inputSchema: z.object({ courseId: COURSE, ...optional("The lecturer's own code, for a course that isn't the open demo course.") }),
    annotations: READ_ONLY,
  }, ({ courseId, learnerCode }) => answer(() => classOverview(via, courseId, given(learnerCode))));

  registerAppResource(mcp, "Exercise panel", PANEL_URI, { mimeType: RESOURCE_MIME_TYPE, description: "The interactive diagram a student repairs." },
    async () => ({ contents: [{ uri: PANEL_URI, mimeType: RESOURCE_MIME_TYPE, text: panel(), _meta: { ui: { prefersBorder: true } } }] }));

  return mcp;
}
