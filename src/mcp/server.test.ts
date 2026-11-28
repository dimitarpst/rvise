import { beforeEach, describe, expect, it } from "vitest";
import { DELETE, GET, POST } from "@/app/mcp/route";
import { createCourse, guest, publishCourse, saveCourse } from "@/core/accounts";
import { demoCourse } from "@/core/course";
import { resetDb } from "@/core/db";
import { storeSlides } from "@/core/lecture";

process.env.DATABASE_FILE = ":memory:";
process.env.COACH = "off";

beforeEach(() => resetDb());

// These go through the real endpoint, the way an assistant's server calls it.
let id = 0;
async function rpc(method: string, params?: object, headers: Record<string, string> = {}) {
  const res = await POST(new Request("http://localhost/mcp", {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream", ...headers },
    body: JSON.stringify({ jsonrpc: "2.0", id: ++id, method, ...(params ? { params } : {}) }),
  }));
  const text = await res.text();
  // The reply is plain JSON or a one-event stream, depending on the transport's mood.
  const body = text.trimStart().startsWith("{") ? text : (text.split("\n").find((l) => l.startsWith("data:")) ?? "").slice(5);
  return { status: res.status, json: body ? JSON.parse(body) : null };
}
type ToolResult = { isError?: boolean; content: { text: string }[]; structuredContent?: Record<string, unknown> };
async function call<T = Record<string, unknown>>(name: string, args: object = {}) {
  const { json } = await rpc("tools/call", { name, arguments: args });
  const result = json.result as ToolResult;
  return { error: result.isError ? result.content[0].text : null, data: result.structuredContent as T };
}

describe("the MCP endpoint", () => {
  it("lists the tools, and marks the two only the panel may call", async () => {
    const { status, json } = await rpc("tools/list");
    expect(status).toBe(200);
    const tools = json.result.tools as { name: string; _meta?: { ui?: { visibility?: string[]; resourceUri?: string } } }[];
    expect(tools.map((t) => t.name).sort()).toEqual([
      "class_overview", "exercise_context", "get_progress", "join_course", "list_courses", "load_exercise", "next_exercise", "practice_my_material",
      "search_lecture", "start_practice", "submit_fix", "submit_reflection",
    ]);
    const hidden = tools.filter((t) => t._meta?.ui?.visibility?.join() === "app").map((t) => t.name).sort();
    expect(hidden).toEqual(["load_exercise", "submit_fix"]);
    expect(tools.find((t) => t.name === "next_exercise")?._meta?.ui?.resourceUri).toMatch(/^ui:\/\//);
  });

  it("serves the exercise panel as a resource", async () => {
    const { json } = await rpc("resources/list");
    const uri = json.result.resources[0].uri as string;
    const read = await rpc("resources/read", { uri });
    expect(read.json.result.contents[0].text).toContain("<");
  });

  it("answers POST only, and refuses a browser on a site that isn't allowed", async () => {
    expect(GET().status).toBe(405);
    expect(DELETE().status).toBe(405);
    expect((await rpc("tools/list", undefined, { Origin: "https://evil.example" })).status).toBe(403);
    expect((await rpc("tools/list", undefined, { Origin: "https://claude.ai" })).status).toBe(200);
  });

  it("opens an exercise without telling the assistant where the mistake is", async () => {
    const opened = await call<{ exerciseId: string; learnerCode: string; kind: string }>("next_exercise");
    expect(opened.error).toBeNull();
    expect(opened.data).toMatchObject({ kind: "diagram", courseId: demoCourse.id, status: "open" });
    expect(JSON.stringify(opened.data)).not.toMatch(/planted|"graph"|"vertices"|"x":/);
    const context = await call("exercise_context", { exerciseId: opened.data.exerciseId, learnerCode: opened.data.learnerCode });
    expect(context.data).toMatchObject({ status: "open", plantedMistake: null });
    // The same learner code resumes the same exercise.
    const again = await call<{ exerciseId: string }>("next_exercise", { learnerCode: opened.data.learnerCode });
    expect(again.data.exerciseId).toBe(opened.data.exerciseId);
  });

  it("turns a refusal into an error the assistant can read, not a crash", async () => {
    const bad = await call("next_exercise", { learnerCode: "nope-nope-nope" });
    expect(bad.error).toMatch(/learner code/);
    const schema = await rpc("tools/call", { name: "submit_reflection", arguments: { exerciseId: "not-a-uuid", learnerCode: "x", text: "" } });
    expect(JSON.stringify(schema.json)).toMatch(/error|isError/);
  });

  it("lets a student join a course by its code and search its lecture, and keeps everyone else out", async () => {
    const lecturer = await guest("web", "lecturer");
    const made = await createCourse("web", lecturer.id, "Graphs for engineers");
    storeSlides(made.courseId, "week1", ["Introduction.", "A tree is a connected graph with no cycles. A tree on n vertices has n minus one edges."]);
    await saveCourse("web", lecturer.id, made.courseId, { concepts: demoCourse.concepts.slice(0, 1) });
    const course = await publishCourse("web", lecturer.id, made.courseId);

    const anonymous = await call<{ learnerCode: string }>("next_exercise");
    const learnerCode = anonymous.data.learnerCode;
    expect((await call("search_lecture", { courseId: made.courseId, learnerCode, query: "tree" })).error).toMatch(/joined/);
    expect((await call("join_course", { code: "ZZZZZZ", learnerCode })).error).toMatch(/No course has that code/);

    const joined = await call<{ course: { courseId: string } }>("join_course", { code: course.joinCode.toLowerCase(), learnerCode });
    expect(joined.data.course.courseId).toBe(made.courseId);
    const listed = await call<{ courses: { courseId: string }[] }>("list_courses", { learnerCode });
    expect(listed.data.courses.map((c) => c.courseId)).toEqual([demoCourse.id, made.courseId]);
    const found = await call<{ found: { slide: number }[] }>("search_lecture", { courseId: made.courseId, learnerCode, query: "how many edges does a tree have" });
    expect(found.data.found[0].slide).toBe(2);

    // The class view of a lecturer's course is for that lecturer only.
    expect((await call("class_overview", { courseId: made.courseId })).error).toMatch(/Only the lecturer/);
    expect((await call("class_overview", { courseId: made.courseId, learnerCode })).error).toMatch(/Only the lecturer/);
    expect((await call("class_overview", { courseId: made.courseId, learnerCode: lecturer.learner })).error).toBeNull();
    expect((await call("class_overview", { courseId: demoCourse.id })).error).toBeNull();
  });

  it("continues the course a student practiced last when none is named", async () => {
    const lecturer = await guest("web", "lecturer");
    const made = await createCourse("web", lecturer.id, "Second course");
    await saveCourse("web", lecturer.id, made.courseId, { concepts: demoCourse.concepts.slice(1, 2) });
    const course = await publishCourse("web", lecturer.id, made.courseId);
    const student = await guest("web", "student");
    await call("join_course", { code: course.joinCode, learnerCode: student.learner });
    // Just joined, nothing practiced: the joined course is what they mean.
    const first = await call<{ courseId: string }>("next_exercise", { learnerCode: student.learner });
    expect(first.data.courseId).toBe(made.courseId);
    const second = await call<{ courseId: string }>("next_exercise", { learnerCode: student.learner });
    expect(second.data.courseId).toBe(made.courseId);
  });
});

describe("the server's identity", () => {
  it("tells the assistant its name, website and icon", async () => {
    const { json } = await rpc("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "test", version: "1" } });
    const info = json.result.serverInfo as { title: string; websiteUrl: string; icons: { src: string; mimeType: string }[] };
    expect(info.title).toBeTruthy();
    expect(info.websiteUrl).toMatch(/^https?:\/\//);
    expect(info.icons[0].mimeType).toBe("image/png");
    expect(info.icons.every((icon) => icon.src.startsWith(`data:${icon.mimeType};base64,`))).toBe(true);
  });
});
