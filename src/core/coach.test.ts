import { describe, expect, it } from "vitest";
import { onlyFiller, tooVague } from "./coach";

describe("a reason in another script", () => {
  const russian = "Дополнение соединяет пары, которых нет в исходном графе";
  it("is not filler, so the model's verdict on it stands", () => {
    expect(onlyFiller(russian)).toBe(false);
    expect(onlyFiller("解释是补图连接原图中不相邻的点")).toBe(false);
    expect(onlyFiller("it was wrong")).toBe(true);
  });
  it("counts as a reason with the model down", () => {
    expect(tooVague(russian)).toBe(false);
    expect(tooVague("the edge was wrong")).toBe(true);
  });
});
