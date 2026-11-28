import { readFileSync } from "node:fs";
import { join } from "node:path";
import { registerAppResource, registerAppTool, RESOURCE_MIME_TYPE } from "@modelcontextprotocol/ext-apps/server";
import { McpServer } from "@modelcontextprotocol/server";
import * as z from "zod";
import { app } from "@/config/app";
import { GraphSchema } from "@/core/graph";
import {
  classOverview, explain, getProgress, listCourses, loadExercise, nextExercise, Refused, startPractice, submitFix, submitReflection, type Via,
} from "@/core/service";

const PANEL_URI = `ui://${app.mcpServerName}/exercise.html`;

const INSTRUCTIONS = `${app.displayName} is a study tool: the student learns a lecture by repairing diagrams that each contain exactly one planted mistake.

How a round goes:
1. next_exercise opens the exercise as an interactive panel in the chat. The first call needs no learner code: it returns one. Pass that same learnerCode on every later call in this conversation.
2. The student fixes the diagram by hand in the panel and submits it there. You can't see the diagram and you can't submit for them, on purpose.
3. If the fix is wrong, the panel shows which step of the reasoning broke and a hint. If the student asks you for help, call explain with their question; it answers in the context of this exercise. Don't solve it for them and don't guess where the mistake is.
4. When the diagram is fixed, the student writes one sentence on why it was wrong, in the panel or to you (then call submit_reflection with their own words, unchanged).
5. Then call next_exercise again. It picks the next exercise from what the student just got wrong.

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

export function server(): McpServer {
  const mcp = new McpServer({ name: app.mcpServerName, title: app.displayName, version: app.version }, { instructions: INSTRUCTIONS });
  const via: Via = "mcp";

  mcp.registerTool("list_courses", {
    title: "Courses",
    description: "The courses that can be practised, each with its concepts and where the lecture covers them.",
    annotations: READ_ONLY,
  }, () => answer(async () => ({ courses: await listCourses(via) })));

  mcp.registerTool("start_practice", {
    title: "Start or resume practice",
    description: "Starts practice in a course and returns a learner code and the progress so far. Without a learnerCode it makes a new anonymous learner; with one it resumes. Not needed before the first next_exercise, which makes a learner by itself.",
    inputSchema: z.object({ courseId: COURSE, learnerCode: LEARNER.optional() }),
    annotations: WRITES,
  }, ({ courseId, learnerCode }) => answer(() => startPractice(via, courseId, learnerCode)));

  registerAppTool(mcp, "next_exercise", {
    title: "Next exercise",
    description: "Opens the student's next exercise as an interactive panel: a diagram from the lecture with exactly one planted mistake, which the student repairs by hand. Chosen from their progress: first what they just got wrong, then their weakest concept, harder each time. If the last exercise isn't finished (unsolved, or no reflection yet) it reopens that one. Returns the task and the learner code, never the diagram or the mistake.",
    inputSchema: z.object({
      courseId: COURSE.optional().describe("Course id from list_courses. Leave out for the demo course."),
      learnerCode: LEARNER.optional().describe("The learner code from an earlier call in this conversation. Leave out on the first call to get one."),
      conceptId: z.string().max(40).optional().describe("Only if the student asks for a particular concept."),
    }),
    annotations: WRITES,
    _meta: { ui: { resourceUri: PANEL_URI } },
  }, ({ courseId, learnerCode, conceptId }) => answer(async () => {
    const course = courseId ?? (await listCourses(via))[0].courseId;
    const code = learnerCode ?? (await startPractice(via, course)).learnerCode;
    return nextExercise(via, code, course, conceptId);
  }));

  // The next two are for the panel only. The assistant can't see the diagram or submit a fix,
  // so the student has to do the repair themselves.
  registerAppTool(mcp, "load_exercise", {
    title: "Load the diagram",
    description: "The diagram of an exercise, for the exercise panel.",
    inputSchema: z.object({ exerciseId: EXERCISE }),
    annotations: READ_ONLY,
    _meta: { ui: { resourceUri: PANEL_URI, visibility: ["app"] } },
  }, ({ exerciseId }) => answer(() => loadExercise("panel", exerciseId)));

  registerAppTool(mcp, "submit_fix", {
    title: "Submit the repaired diagram",
    description: "Checks the student's repaired diagram, for the exercise panel.",
    inputSchema: z.object({ exerciseId: EXERCISE, learnerCode: LEARNER, graph: GraphSchema }),
    annotations: WRITES,
    _meta: { ui: { resourceUri: PANEL_URI, visibility: ["app"] } },
  }, ({ exerciseId, learnerCode, graph }) => answer(() => submitFix("panel", exerciseId, learnerCode, graph)));

  registerAppTool(mcp, "submit_reflection", {
    title: "Submit the reflection",
    description: "Stores the student's one-sentence reflection on a solved exercise (why was the diagram wrong?) and returns feedback on it, their progress and what comes next. Pass the student's own words unchanged; never write the reflection for them.",
    inputSchema: z.object({ exerciseId: EXERCISE, learnerCode: LEARNER, text: z.string().min(1).max(600).describe("The student's sentence, in their words.") }),
    annotations: WRITES,
    _meta: { ui: { resourceUri: PANEL_URI, visibility: ["model", "app"] } },
  }, ({ exerciseId, learnerCode, text }) => answer(() => submitReflection(via, exerciseId, learnerCode, text)));

  mcp.registerTool("explain", {
    title: "Explain, in context",
    description: "Answers the student's question about the exercise they are on. It knows the concept, the part of the lecture it comes from, and what the student has tried and got wrong. Until the exercise is solved it will not say where the mistake is. Use this instead of explaining from your own knowledge, and relay its answer.",
    inputSchema: z.object({ exerciseId: EXERCISE, learnerCode: LEARNER, question: z.string().min(1).max(600).describe("The student's question, in their words.") }),
    annotations: READ_ONLY,
  }, ({ exerciseId, learnerCode, question }) => answer(() => explain(via, exerciseId, learnerCode, question)));

  mcp.registerTool("get_progress", {
    title: "Progress",
    description: "How the student is doing in a course: per concept, exercises solved, how many on the first try, mastery from 0 to 1, the current level, and the slips seen so far.",
    inputSchema: z.object({ courseId: COURSE, learnerCode: LEARNER }),
    annotations: READ_ONLY,
  }, ({ courseId, learnerCode }) => answer(() => getProgress(via, learnerCode, courseId)));

  mcp.registerTool("class_overview", {
    title: "Class overview (lecturer)",
    description: "The lecturer's view of a course: for each concept, how many students tried it, the first-try rate, and which wrong ideas showed up and for how many students. Class totals only; no learner can be identified.",
    inputSchema: z.object({ courseId: COURSE }),
    annotations: READ_ONLY,
  }, ({ courseId }) => answer(() => classOverview(via, courseId)));

  registerAppResource(mcp, "Exercise panel", PANEL_URI, { mimeType: RESOURCE_MIME_TYPE, description: "The interactive diagram a student repairs." },
    async () => ({ contents: [{ uri: PANEL_URI, mimeType: RESOURCE_MIME_TYPE, text: panel(), _meta: { ui: { prefersBorder: true } } }] }));

  return mcp;
}
