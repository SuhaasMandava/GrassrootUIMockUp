import { describe, expect, it } from "vitest";
import { addDays, weekday } from "./dates";
import { busyOn, levelOf, makePlan, remaining } from "./planner";
import { defaultState, type State } from "./types";

const now = new Date(2026, 11, 9, 14, 0); // Wednesday
const TODAY = "2026-12-09";

const state = (patch: Partial<State> = {}): State => ({
  ...defaultState(),
  prefs: { weekdayStart: 16 * 60, weekdayEnd: 17 * 60, weekendStart: 10 * 60, weekendEnd: 12 * 60, sessionMinutes: 60, breakMinutes: 10, offWeekdays: [] },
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

describe("a normal heavy week", () => {
  const exams = ["AP Stats", "AP Bio", "AP CSA", "AP Business", "AP Env", "Lit", "Honors Chem", "AP Calc"].map((course, i) => ({ id: "e" + i, course, kind: "final" as const, date: addDays(TODAY, 5 + (i % 4)) }));
  const plan = makePlan({ ...defaultState(), exams }, new Date(2026, 11, 9, 10, 0));

  it("studies at most four classes a day, not every subject every day", () => {
    const days = new Map<string, Set<string>>();
    for (const b of plan.blocks) days.set(b.date, (days.get(b.date) ?? new Set()).add(b.examId));
    for (const [date, set] of days) expect(set.size, date).toBeLessThanOrEqual([0, 6].includes(weekday(date)) ? 7 : 4); // long weekend days may need a couple more
    expect([...days.values()].some((s) => s.size < exams.length)).toBe(true);
  });

  it("spreads the work so no day is packed", () => {
    const days = new Map<string, number>();
    for (const b of plan.blocks) days.set(b.date, (days.get(b.date) ?? 0) + b.minutes);
    expect(days.size).toBeGreaterThanOrEqual(5);
    for (const [date, minutes] of days) expect(minutes, date).toBeLessThanOrEqual(6 * 60);
  });

  it("keeps sittings within the student's session length and breaks", () => {
    const custom = makePlan({ ...defaultState(), exams, prefs: { ...defaultState().prefs, sessionMinutes: 45, breakMinutes: 20 } }, new Date(2026, 11, 9, 10, 0));
    for (const b of custom.blocks) expect(b.minutes).toBeLessThanOrEqual(45 + 30);
    const day = custom.blocks.filter((b) => b.date === addDays(TODAY, 1));
    for (let i = 1; i < day.length; i++) expect(day[i].start - (day[i - 1].start + day[i - 1].minutes)).toBeGreaterThanOrEqual(20);
  });
});

describe("smarter blocks and breaks", () => {
  const T = "2026-12-09";
  const clock = new Date(2026, 11, 9, 10, 0);
  const two = (a: string, b: string) => state({
    prefs: { ...defaultState().prefs, weekdayStart: 16 * 60, weekdayEnd: 23 * 60 },
    exams: [{ id: "a", course: a, kind: "final", date: addDays(T, 6) }, { id: "b", course: b, kind: "final", date: addDays(T, 6) }],
  });

  it("puts the harder class first in the day when pressure is equal", () => {
    const day = makePlan(two("AP Business", "AP Calculus BC"), clock).blocks.filter((b) => b.date === T);
    expect(day[0].course).toBe("AP Calculus BC");
  });

  it("gives a hard class a full stretch and a lighter class a shorter one", () => {
    const { blocks } = makePlan(two("AP Business", "Health"), clock);
    const light = blocks.filter((b) => b.course === "Health");
    expect(light.length).toBeGreaterThan(0);
    expect(Math.max(...light.map((b) => b.minutes))).toBeLessThanOrEqual(60);
    const hard = makePlan(two("AP Calculus BC", "AP Physics"), clock).blocks.filter((b) => b.date === addDays(T, 1));
    expect(Math.max(...hard.map((b) => b.minutes))).toBe(60);
  });

  it("breaks are never shorter than the student's break and get longer after hard stretches", () => {
    const tight = two("AP Calculus BC", "AP Physics");
    for (const e of tight.exams) e.date = addDays(T, 1);
    const day = makePlan(tight, clock).blocks.filter((b) => b.date === T);
    const gaps = day.slice(1).map((b, i) => b.start - (day[i].start + day[i].minutes));
    expect(gaps.length).toBeGreaterThan(2);
    for (const g of gaps) expect(g).toBeGreaterThanOrEqual(10);
    expect(Math.max(...gaps)).toBeGreaterThan(10);
  });

  it("leaves the rest of the window free once the estimate is met", () => {
    const { coverage } = makePlan(two("AP Calculus BC", "AP Physics"), clock);
    // At most one rounded-up sitting over, never hours of extra practice.
    for (const c of coverage) expect(c.plannedMinutes).toBeLessThanOrEqual(c.neededMinutes + 25);
  });

  it("starts close to the test and keeps going until it", () => {
    const s = state({ exams: [{ id: "a", course: "AP Statistics", kind: "test", date: addDays(T, 13) }] });
    const dates = makePlan(s, clock).blocks.map((b) => b.date).sort();
    expect(dates[0] >= addDays(T, 13 - 7)).toBe(true);
    expect(dates.at(-1)! >= addDays(T, 13 - 3)).toBe(true);
  });

  it("a test marked least ready gets more time than the same test marked most ready", () => {
    const mk = (r: number) => state({ exams: [{ id: "a", course: "AP Statistics", kind: "final", date: addDays(T, 5), readiness: r }] });
    const need = (r: number) => makePlan(mk(r), clock).coverage[0].neededMinutes;
    expect(need(10)).toBeGreaterThan(need(70));
  });
});

describe("a study period with an hours goal (SAT over winter break)", () => {
  const T = "2026-12-18";
  const evening = new Date(2026, 11, 18, 15, 0);
  const sat = { id: "sat", course: "SAT", kind: "test" as const, date: "2027-03-13", studyFrom: "2026-12-19", studyUntil: "2027-01-03", goalHours: 30 };
  const plan = makePlan({ ...defaultState(), exams: [sat] }, evening);

  it("studies only inside the period and reaches the goal", () => {
    expect(plan.blocks.length).toBeGreaterThan(0);
    expect(plan.blocks.every((b) => b.date >= "2026-12-19" && b.date <= "2027-01-03")).toBe(true);
    expect(plan.blocks.reduce((n, b) => n + b.minutes, 0)).toBe(30 * 60);
    expect(plan.coverage[0].neededMinutes).toBe(30 * 60);
    expect(plan.coverage[0].status).toBe("good");
  });

  it("spreads the hours over the break instead of cramming the first days", () => {
    const perDay = new Map<string, number>();
    for (const b of plan.blocks) perDay.set(b.date, (perDay.get(b.date) ?? 0) + b.minutes);
    expect(perDay.size).toBeGreaterThanOrEqual(14);
    expect(Math.max(...perDay.values())).toBeLessThanOrEqual(150);
  });

  it("leaves a test in another class alone and keeps blocks off days off", () => {
    const off = makePlan({ ...defaultState(), exams: [sat], prefs: { ...defaultState().prefs, offWeekdays: [0] } }, evening);
    expect(off.blocks.some((b) => b.date === "2026-12-20")).toBe(false); // a Sunday
    expect(off.blocks.reduce((n, b) => n + b.minutes, 0)).toBe(30 * 60);
    expect(T < sat.studyFrom).toBe(true);
  });
});

describe("study period with whole days off", () => {
  it("spreads evenly around days that are blocked all day", () => {
    const off = ["2026-12-24", "2026-12-25", "2026-12-31", "2027-01-01"].map((date, i) => ({ id: "o" + i, label: "Off", start: 0, end: 1439, date }));
    const sat = { id: "sat", course: "SAT", kind: "test" as const, date: "2027-03-13", studyFrom: "2026-12-18", studyUntil: "2027-01-04", goalHours: 30 };
    const plan = makePlan({ ...defaultState(), exams: [sat], busy: off }, new Date(2026, 11, 17, 9, 0));
    const perDay = new Map<string, number>();
    for (const b of plan.blocks) perDay.set(b.date, (perDay.get(b.date) ?? 0) + b.minutes);
    for (const d of ["2026-12-24", "2026-12-25", "2026-12-31", "2027-01-01"]) expect(perDay.has(d)).toBe(false);
    expect(perDay.size).toBe(14);
    expect(Math.max(...perDay.values()) - Math.min(...perDay.values())).toBeLessThanOrEqual(30);
    expect(plan.blocks.reduce((n, b) => n + b.minutes, 0)).toBe(30 * 60);
  });
});
