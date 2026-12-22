import { describe, expect, it } from "vitest";
import { addDays, toDate, weekday } from "./dates";
import { busyOn, makePlan } from "./planner";
import { defaultState, fixPrefs, type Busy, type Exam, type State } from "./types";

// Small seeded random generator so failures can be replayed.
const rng = (seed: number) => () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
const COURSES = ["AP Calculus BC", "AP Stats", "AP Precalculus", "Chemistry Honors", "English 10", "AP Business", "AP Environmental Science", "Spanish 3", "AP CSA", "Art"];

function scenario(seed: number) {
  const r = rng(seed);
  const pick = (n: number) => Math.floor(r() * n);
  const now = new Date(2026, 11, 1 + pick(28), pick(24), pick(12) * 5);
  const today = toDate(now);
  const exams: Exam[] = Array.from({ length: pick(11) }, (_, i) => {
    const date = addDays(today, pick(30) - 2);
    const multi = r() < 0.25;
    return { id: `e${i}`, course: COURSES[pick(COURSES.length)], kind: (["quiz", "test", "final", "ap"] as const)[pick(4)], date, lastDate: multi ? addDays(date, 1 + pick(2)) : undefined, readiness: r() < 0.3 ? pick(101) : undefined };
  });
  const busy: Busy[] = Array.from({ length: pick(7) }, (_, i) => {
    const start = pick(20) * 60 + pick(4) * 15;
    return { id: `b${i}`, label: "busy", start, end: Math.min(1440, start + 30 + pick(300)), ...(r() < 0.5 ? { weekday: pick(7) } : { date: addDays(today, pick(14)) }) };
  });
  const startA = pick(20) * 60, startB = pick(20) * 60;
  const state: State = {
    ...defaultState(),
    exams,
    busy,
    prefs: { weekdayStart: startA, weekdayEnd: startA + 30 + pick(600), weekendStart: startB, weekendEnd: startB + 30 + pick(700), sessionMinutes: 20 + pick(21) * 5, breakMinutes: 5 + pick(5) * 5, offWeekdays: r() < 0.3 ? [pick(7)] : [] },
    skips: exams.length && r() < 0.3 ? [{ examId: exams[0].id, date: addDays(today, pick(5)) }] : [],
  };
  return { state, now, today };
}

describe("planner invariants over many random students", () => {
  for (let seed = 1; seed <= 400; seed++) {
    it(`scenario ${seed}`, () => {
      const { state, now, today } = scenario(seed);
      const nowMin = now.getHours() * 60 + now.getMinutes();
      const plan = makePlan(state, now);
      const prefs = fixPrefs(state.prefs);
      expect(makePlan(state, now)).toEqual(plan); // deterministic

      for (const b of plan.blocks) {
        const exam = state.exams.find((e) => e.id === b.examId)!;
        const last = exam.lastDate && exam.lastDate > exam.date ? exam.lastDate : exam.date;
        const weekend = [0, 6].includes(weekday(b.date));
        const [from, until] = weekend ? [prefs.weekendStart, prefs.weekendEnd] : [prefs.weekdayStart, prefs.weekdayEnd];
        expect(Number.isFinite(b.start) && Number.isFinite(b.minutes), "finite").toBe(true);
        expect(b.minutes, "positive length").toBeGreaterThan(0);
        expect(b.date >= today, "not in the past").toBe(true);
        expect(b.date < last, "before the last part of the test").toBe(true);
        expect(b.start >= from && b.start + b.minutes <= until, `inside window ${from}-${until}: ${b.start}+${b.minutes}`).toBe(true);
        if (b.date === today) expect(b.start >= nowMin, "not before now").toBe(true);
        expect(prefs.offWeekdays.includes(weekday(b.date)), "day off").toBe(false);
        expect(state.skips.some((s) => s.examId === b.examId && s.date === b.date), "skipped").toBe(false);
        for (const x of busyOn(state.busy, b.date)) expect(b.start >= x.end + 10 || b.start + b.minutes <= x.start - 10, "clear of busy time").toBe(true);
      }
      const byDay = new Map<string, typeof plan.blocks>();
      for (const b of plan.blocks) byDay.set(b.date, [...(byDay.get(b.date) ?? []), b]);
      for (const list of byDay.values()) {
        const sorted = [...list].sort((a, b) => a.start - b.start);
        for (let i = 1; i < sorted.length; i++) expect(sorted[i].start >= sorted[i - 1].start + sorted[i - 1].minutes, "blocks overlap").toBe(true);
      }
      for (const c of plan.coverage) expect(Number.isFinite(c.plannedMinutes) && c.plannedMinutes >= 0 && c.neededMinutes >= 0).toBe(true);
    });
  }
});

describe("fairness with a normal week", () => {
  for (let seed = 1; seed <= 150; seed++) {
    it(`every class gets time and a decent share of its estimate, scenario ${seed}`, () => {
      const r = rng(seed * 7919);
      const pick = (n: number) => Math.floor(r() * n);
      const now = new Date(2026, 11, 1 + pick(20), 8 + pick(8), 0);
      const today = toDate(now);
      const exams: Exam[] = Array.from({ length: 1 + pick(8) }, (_, i) => ({
        id: `e${i}`, course: COURSES[pick(COURSES.length)], kind: (["test", "final", "ap"] as const)[pick(3)], date: addDays(today, 3 + pick(10)),
      }));
      const plan = makePlan({ ...defaultState(), exams }, now);
      // Only demand fairness when the week is not already impossible: by every deadline, the estimates must fit in the free hours.
      const need = (e: Exam) => plan.coverage.find((c) => c.examId === e.id)!.neededMinutes;
      const room = (until: string) => { let m = 0; for (let d = today; d < until; d = addDays(d, 1)) m += d === today ? Math.max(0, 23 * 60 - Math.max(16 * 60, now.getHours() * 60 + now.getMinutes())) : [0, 6].includes(weekday(d)) ? 13 * 60 : 7 * 60; return m * 0.7; };
      const feasible = exams.every((e) => exams.filter((o) => o.date <= e.date).reduce((n, o) => n + need(o), 0) <= room(e.date));
      for (const c of feasible ? plan.coverage : []) {
        expect(c.plannedMinutes, `${c.course} got no time`).toBeGreaterThan(0);
        expect(c.plannedMinutes, `${c.course} is over its estimate`).toBeLessThanOrEqual(c.neededMinutes + 25);
        expect(c.plannedMinutes / c.neededMinutes, `${c.course} is far behind`).toBeGreaterThanOrEqual(0.5);
      }
    });
  }
});

describe("keeps what the student already did or pinned", () => {
  it("counts finished study and leaves pinned blocks where they are", () => {
    const { state, now, today } = scenario(5);
    const exam: Exam = { id: "x", course: "AP Stats", kind: "test", date: addDays(today, 5) };
    const pin = { id: "p", examId: "x", course: "AP Stats", date: addDays(today, 1), start: 17 * 60, minutes: 30, status: "planned" as const, pinned: true };
    const base = { ...state, exams: [exam], busy: [], skips: [], prefs: defaultState().prefs };
    expect(makePlan({ ...base, pinned: [pin] }, now).blocks).toContainEqual(pin);
    const done = { ...pin, id: "d", date: today, status: "done" as const, pinned: false, minutes: 120 };
    const before = makePlan(base, now).coverage[0].neededMinutes;
    expect(makePlan({ ...base, done: [done] }, now).coverage[0].neededMinutes).toBe(before);
  });
});
