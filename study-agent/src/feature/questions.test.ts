import { describe, expect, it } from "vitest";
import { addDays, toDate } from "./dates";
import { chat } from "./agent";
import { applyAnswer, nextQuestion } from "./questions";
import { defaultState, type State } from "./types";

const now = new Date();
const TODAY = toDate(now);
const withExams = (n: number): State => ({
  ...defaultState(),
  exams: ["AP Statistics", "AP Biology", "Literature & Composition II", "Chemistry Honors"].slice(0, n).map((course, i) => ({ id: "e" + i, course, kind: "final" as const, date: addDays(TODAY, 3 + i) })),
});
const never = async () => { throw new Error("AI should not be called"); };

describe("questions asked by code", () => {
  it("asks which test feels least ready, then most ready, once each", () => {
    const s = withExams(4);
    const first = nextQuestion(s, [], now)!;
    expect(first.text).toMatch(/least ready/);
    expect(first.replies).toContain("AP Statistics");
    expect(first.replies!.at(-1)).toBe("About the same");
    expect(s.pending).toEqual({ kind: "least" });
    expect(applyAnswer(s, "AP Biology")).toMatch(/extra study time/);
    expect(s.exams.find((e) => e.course === "AP Biology")!.readiness).toBe(10);
    const second = nextQuestion(s, [], now)!;
    expect(second.text).toMatch(/most ready/);
    expect(applyAnswer(s, "Chemistry Honors")).toBeDefined();
    expect(s.exams.find((e) => e.course === "Chemistry Honors")!.readiness).toBe(70);
    expect(nextQuestion(s, [], now)).toBeUndefined();
  });

  it("does not ask when there are fewer than three tests", () => {
    expect(nextQuestion(withExams(2), [], now)).toBeUndefined();
  });

  it("'about the same' changes nothing", () => {
    const s = withExams(4);
    nextQuestion(s, [], now);
    expect(applyAnswer(s, "About the same")).toBeDefined();
    expect(s.exams.every((e) => e.readiness === undefined)).toBe(true);
    expect(s.pending).toBeUndefined();
  });

  it("ignores an unrelated message and keeps waiting", () => {
    const s = withExams(4);
    nextQuestion(s, [], now);
    expect(applyAnswer(s, "what is the weather")).toBeUndefined();
    expect(s.pending).toEqual({ kind: "least" });
  });

  it("asks to add time when it cannot fit everything, and applies the answer", () => {
    const s = withExams(2);
    const q = nextQuestion(s, [{ examId: "e0", course: "AP Statistics", date: "2026-12-12", missingMinutes: 90 }], now)!;
    expect(q.text).toMatch(/can't fit/);
    expect(q.replies).toContain("Add 1 hour on weekdays");
    applyAnswer(s, "Add 1 hour on weekdays");
    expect(s.prefs.weekdayEnd).toBe(24 * 60);
    expect(s.prefs.weekendEnd).toBe(23 * 60);
    expect(nextQuestion(s, [{ examId: "e0", course: "AP Statistics", date: "2026-12-12", missingMinutes: 90 }], now)).toBeUndefined();
  });

  it("caps added time at midnight and accepts 'keep it as is'", () => {
    const s = withExams(2);
    nextQuestion(s, [{ examId: "e0", course: "AP Statistics", date: "2026-12-12", missingMinutes: 90 }], now);
    expect(applyAnswer(s, "Keep it as is")).toMatch(/keep/i);
    expect(s.prefs.weekdayEnd).toBe(23 * 60);
  });

  it("works through chat with no AI call, and the next question follows the answer", async () => {
    const s = withExams(4);
    nextQuestion(s, [], now);
    await chat(s, "S", "AP Biology", never);
    expect(s.exams.find((e) => e.course === "AP Biology")!.readiness).toBe(10);
    expect(s.messages.at(-1)!.text).toMatch(/most ready/); // the follow-up question
    expect(s.pending).toEqual({ kind: "most" });
  });

  it("drops the waiting question when the student asks something else", async () => {
    const s = withExams(4);
    nextQuestion(s, [], now);
    await chat(s, "S", "show my week", never);
    expect(s.pending).toBeUndefined();
  });
});
