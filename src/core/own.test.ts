import { beforeEach, describe, expect, it, vi } from "vitest";
import { guest } from "./accounts";
import { db, resetDb } from "./db";
import { slidesRead } from "./lecture";
import { practiceOwnMaterial } from "./own";
import { listCourses, loadExercise, nextExercise, startPractice } from "./service";

process.env.DATABASE_FILE = ":memory:";

// The model's answer is fixed here, so the test is about what code does with it.
const reply = vi.hoisted(() => ({ text: null as string | null }));
vi.mock("./coach", async (original) => ({ ...(await original<typeof import("./coach")>()), ask: vi.fn(async () => reply.text) }));

beforeEach(() => {
  resetDb();
  reply.text = null;
});

const PAGES = [
  "My notes on studying. Week 2.",
  "What helps you learn: testing yourself, spacing it out. What only feels like it: highlighting, re-reading notes, AI explains it all.",
  "A trial with high-school maths students. Practice with plain AI: 48% better. Practice with hints only: 127% better. Test with plain AI: 17% worse. Test with hints only: 0% change.",
];
const PROPOSAL = JSON.stringify({ concepts: [
  { title: "What actually helps", summary: "Effortful practice helps; smooth reading only feels like it.", from: 2, to: 2, kind: "groups", statements: [],
    groups: { slide: 2, groups: [{ name: "Helps you learn", items: ["Testing yourself", "Spacing it out"] }, { name: "Only feels like it", items: ["Highlighting", "Re-reading notes", "AI explains it all"] }] } },
  { title: "Invented", summary: "A chart with numbers that are on no page.", from: 1, to: 1, kind: "chart", statements: [],
    chart: { slide: 1, title: "Made up", unit: "%", bars: [{ label: "One", value: 11 }, { label: "Two", value: 22 }, { label: "Three", value: 33 }] } },
] });

describe("a student's own material", () => {
  it("becomes a private course to practice, marked as not reviewed", async () => {
    reply.text = PROPOSAL;
    const student = await guest("web", "student");
    const made = await practiceOwnMaterial("mcp", student.learner, "My study notes", PAGES);
    expect(made).toMatchObject({ title: "My study notes", read: { slides: 3, of: 3 }, reviewedByLecturer: false });
    expect(made.leftOut).toBeGreaterThan(0);
    expect(made.exercises).toEqual([{ title: "What actually helps", source: "slide 2", kind: "groups" }]);

    // It is theirs: on their list, and nobody else's.
    expect((await listCourses("mcp", student.learner)).map((c) => c.courseId)).toContain(made.courseId);
    const other = await startPractice("mcp", "graphs-101");
    expect((await listCourses("mcp", other.learnerCode)).map((c) => c.courseId)).not.toContain(made.courseId);
    await expect(nextExercise("mcp", other.learnerCode, made.courseId)).rejects.toThrow(/haven't joined/);

    const ex = await nextExercise("mcp", student.learner, made.courseId);
    expect(ex).toMatchObject({ kind: "spot", form: "groups", reviewed: false });
    expect((await loadExercise("panel", ex.exerciseId)).spot?.form).toBe("groups");
  });

  it("needs an account, and leaves nothing behind when the reading fails", async () => {
    const anonymous = await startPractice("mcp", "graphs-101");
    await expect(practiceOwnMaterial("mcp", anonymous.learnerCode, "My study notes", PAGES)).rejects.toThrow(/account/);

    const student = await guest("web", "student");
    const count = () => (db().prepare("SELECT COUNT(*) AS n FROM courses").get() as { n: number }).n;
    const before = count();
    // The model is down.
    await expect(practiceOwnMaterial("mcp", student.learner, "My study notes", PAGES)).rejects.toThrow(/isn't answering/);
    // The model answers, but nothing it says is on the pages.
    reply.text = JSON.stringify({ concepts: [JSON.parse(PROPOSAL).concepts[1]] });
    await expect(practiceOwnMaterial("mcp", student.learner, "My study notes", PAGES)).rejects.toThrow(/Nothing usable/);
    expect(count()).toBe(before);
    expect((db().prepare("SELECT COUNT(*) AS n FROM slides").get() as { n: number }).n).toBe(0);
  });

  it("says how much of a long file was read", () => {
    expect(slidesRead(PAGES)).toBe(3);
    const long = Array.from({ length: 200 }, () => "x".repeat(1000));
    expect(slidesRead(long)).toBeGreaterThan(100);
    expect(slidesRead(long)).toBeLessThan(120);
  });
});
