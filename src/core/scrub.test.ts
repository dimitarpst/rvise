import { describe, expect, it } from "vitest";
import { scrub } from "./scrub";

describe("the public step log", () => {
  it("shows no whole learner code, exercise id, email or typed text", () => {
    const line = JSON.stringify({
      exerciseId: "0b6f3c1e-5a52-4f0e-9c58-1d2b7a9e4c11", learnerCode: "abcd-efgh-jkmn", courseId: "graphs-101",
      text: 'It said "loops count once", I am Ana', email: "ana@example.org", status: "open",
    });
    const shown = scrub(line);
    expect(shown).not.toContain("efgh");
    expect(shown).not.toContain("5a52");
    expect(shown).not.toContain("Ana");
    expect(shown).not.toContain("example.org");
    expect(shown).toContain('"courseId":"graphs-101"');
    expect(shown).toContain('"status":"open"');
  });

  it("hides typed text that was cut off when it was stored", () => {
    expect(scrub('{"text":"my name is An')).toBe('{"text":"…"');
  });
});
