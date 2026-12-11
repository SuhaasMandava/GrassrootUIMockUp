import { describe, expect, it } from "vitest";
import { addDays } from "./dates";
import { busyOn, levelOf, makePlan, remaining } from "./planner";
import { defaultState, type State } from "./types";

const now = new Date(2026, 11, 9, 14, 0); // Wednesday
const TODAY = "2026-12-09";

const state = (patch: Partial<State> = {}): State => ({
  ...defaultState(),
  prefs: { weekdayStart: 16 * 60, weekdayEnd: 17 * 60, weekendStart: 10 * 60, weekendEnd: 12 * 60, offWeekdays: [] },
  exams: [
    { id: "a", course: "AP Stats", kind: "test", date: addDays(TODAY, 3) },
    { id: "b", course: "APUSH", kind: "test", date: addDays(TODAY, 9) },
  ],
  ...patch,
});

describe("makePlan", () => {
  it("is deterministic", () => {
    expect(makePlan(state(), now)).toEqual(makePlan(state(), now));
  });

  it("fills the study window from start to end and never goes outside it", () => {
    const { blocks } = makePlan(state(), now);
    const today = blocks.filter((b) => b.date === TODAY);
    expect(today.at(-1)!.start + today.at(-1)!.minutes).toBeGreaterThanOrEqual(16 * 60 + 35);
    expect(today.every((b) => b.start >= 16 * 60 && b.start + b.minutes <= 17 * 60)).toBe(true);
  });

  it("uses the time before a busy slot instead of skipping it", () => {
    const s = state({ prefs: { ...defaultState().prefs, weekdayStart: 16 * 60, weekdayEnd: 21 * 60 }, busy: [{ id: "x", label: "Practice", start: 18 * 60, end: 19 * 60, weekday: 3 }] });
    const day = makePlan(s, now).blocks.filter((b) => b.date === TODAY);
    expect(day.some((b) => b.start + b.minutes <= 18 * 60 - 10 && b.start >= 16 * 60)).toBe(true);
    expect(day.at(-1)!.start + day.at(-1)!.minutes).toBeGreaterThanOrEqual(20 * 60 + 35);
  });

  it("never overlaps busy time, with a buffer", () => {
    const s = state({ prefs: { ...defaultState().prefs, weekdayEnd: 21 * 60 }, busy: [{ id: "x", label: "Practice", start: 15 * 60, end: 19 * 60, weekday: 3 }] });
    for (const b of makePlan(s, now).blocks)
      for (const x of busyOn(s.busy, b.date)) expect(b.start >= x.end + 10 || b.start + b.minutes <= x.start - 10).toBe(true);
  });

  it("gives the closest exam the first block and none on or after exam day", () => {
    const { blocks } = makePlan(state(), now);
    expect(blocks[0].examId).toBe("a");
    expect(blocks.filter((b) => b.examId === "a").every((b) => b.date < addDays(TODAY, 3))).toBe(true);
  });

  it("honors skips and off days", () => {
    const s = state({ skips: [{ examId: "a", date: TODAY }], prefs: { ...defaultState().prefs, offWeekdays: [4] } });
    const { blocks } = makePlan(s, now);
    expect(blocks.some((b) => b.date === TODAY && b.examId === "a")).toBe(false);
    expect(blocks.some((b) => b.date === addDays(TODAY, 1))).toBe(false);
  });

  it("flags an exam that cannot fit", () => {
    const s = state({ exams: [{ id: "c", course: "Bio", kind: "final", date: addDays(TODAY, 2) }] });
    expect(makePlan(s, now).atRisk[0]?.examId).toBe("c");
  });

  it("keeps a pinned block where the student put it", () => {
    const pin = { id: "p", examId: "b", course: "APUSH", date: addDays(TODAY, 1), start: 1200, minutes: 25, status: "planned" as const, pinned: true };
    expect(makePlan(state({ pinned: [pin] }), now).blocks).toContainEqual(pin);
  });

  it("gives AP more time than honors, and honors more than regular", () => {
    expect(levelOf("AP Chemistry")).toBe("ap");
    expect(levelOf("Chemistry Honors")).toBe("honors");
    expect(levelOf("English 10")).toBe("regular");
    const need = (course: string) => remaining({ id: "x", course, kind: "final", date: "2027-01-01" }, []);
    expect(need("AP Chemistry")).toBeGreaterThan(need("Chemistry Honors"));
    expect(need("Chemistry Honors")).toBeGreaterThan(need("English 10"));
  });

  it("gives every class some study time, even with little time", () => {
    const exams = ["AP Stats", "AP Bio", "AP CSA", "AP Business", "AP Env", "Lit", "Honors Chem", "AP Calc"].map((course, i) => ({ id: "e" + i, course, kind: "final" as const, date: addDays(TODAY, 4 + (i % 4)) }));
    const { coverage } = makePlan(state({ exams }), now);
    expect(coverage).toHaveLength(8);
    for (const c of coverage) expect(c.plannedMinutes).toBeGreaterThan(0);
  });

  it("covers a heavy midterm week with the default 4 PM to 11 PM", () => {
    const exams = ["AP Stats", "AP Bio", "AP CSA", "AP Business", "AP Env", "Lit", "Honors Chem", "AP Calc"].map((course, i) => ({ id: "e" + i, course, kind: "final" as const, date: addDays(TODAY, 4 + (i % 4)) }));
    const { coverage, blocks } = makePlan({ ...defaultState(), exams }, now);
    for (const c of coverage) expect(c.status).not.toBe("short");
    expect(blocks.every((b) => b.start >= 16 * 60 || b.date === TODAY || b.start >= 10 * 60)).toBe(true);
  });
});

describe("tests with several parts", () => {
  it("keeps studying between the parts but never after the last one", () => {
    const exam = { id: "p", course: "AP Precalculus", kind: "ap" as const, date: addDays(TODAY, 3), lastDate: addDays(TODAY, 4) };
    const { blocks } = makePlan({ ...defaultState(), exams: [exam] }, now);
    expect(blocks.some((b) => b.date === addDays(TODAY, 3))).toBe(true); // evening after the first part
    expect(blocks.some((b) => b.date >= addDays(TODAY, 4))).toBe(false);
  });

  it("never studies on or after a test day", () => {
    const { blocks } = makePlan(state(), now);
    for (const b of blocks) expect(b.date < state().exams.find((e) => e.id === b.examId)!.date).toBe(true);
  });
});
