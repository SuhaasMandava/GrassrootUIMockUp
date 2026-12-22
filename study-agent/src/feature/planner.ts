import { addDays, daysBetween, toDate, weekday } from "./dates";
import { fixPrefs, type Block, type Busy, type Exam, type ExamKind, type State } from "./types";

const NEED: Record<ExamKind, number> = { quiz: 30, test: 90, final: 120, ap: 450 };
const WEIGHT: Record<ExamKind, number> = { quiz: 1, test: 2, final: 3, ap: 3 };
// AP classes need the most time, then honors, then on-level.
export type Level = "ap" | "honors" | "regular";
const LEVEL: Record<Level, number> = { ap: 1.75, honors: 1, regular: 0.9 };
// Problem-heavy subjects take longer to prepare for; lighter ones take less.
const HEAVY = /\b(calc\w*|pre-?calc\w*|algebra|geometry|trig\w*|math|stat\w*|chem\w*|physics|bio\w*)\b/i;
const LIGHT = /\b(business|finance|health|pe|art|music|environmental|psychology)\b/i;
const PARTS = /\b(free[- ]response|multiple[- ]choice|frq|mcq)\b/i;
/** Study estimate multiplier from the class level, subject and whether it is only one part of a split test. */
export const difficulty = (course: string) =>
  LEVEL[levelOf(course)] * (HEAVY.test(course) ? 1.15 : LIGHT.test(course) ? 0.85 : 1) * (PARTS.test(course) ? 0.8 : 1);
export const levelOf = (course: string): Level => (/\bAP\b|\bIB\b|\bdual enrollment\b/i.test(course) ? "ap" : /\bhonors?\b|\bpre-?ap\b/i.test(course) ? "honors" : "regular");
const HORIZON = 14;
export const EARLY_NIGHT = 21 * 60 + 30; // latest study the night before a test
const BUFFER = 10; // clearance around busy time and pinned blocks
const MAX_PER_DAY = 4; // most classes studied in one day, so no day feels like cramming
const MIN_BLOCK = 25; // shortest sitting, unless the student picks a shorter stretch
const EXTRA = 1; // extra practice allowed beyond the estimate, as a share of it

export interface Coverage {
  examId: string; course: string; date: string; level: Level;
  plannedMinutes: number; // studied plus planned
  neededMinutes: number;
  status: "good" | "okay" | "short";
}

export interface Plan {
  blocks: Block[]; // includes done and pinned blocks, sorted
  coverage: Coverage[];
  atRisk: { examId: string; course: string; date: string; missingMinutes: number }[];
}

export function busyOn(busy: Busy[], date: string) {
  return busy.filter((b) => (b.date ? b.date === date : b.weekday === weekday(date)));
}

/** Minutes of study still needed for an exam, ignoring future planned blocks. */
export function remaining(exam: Exam, done: Block[]) {
  if (exam.goalHours) return Math.max(0, Math.round(exam.goalHours * 60) - done.filter((b) => b.examId === exam.id).reduce((n, b) => n + b.minutes, 0));
  const gap = exam.readiness === undefined ? 1 : Math.max(0.25, (100 - exam.readiness) / 70);
  const spent = done.filter((b) => b.examId === exam.id).reduce((n, b) => n + b.minutes, 0);
  const grade = exam.grade === "A" ? 0.65 : exam.grade === "C" ? 1.35 : 1; // a safe A needs less, a borderline class more
  return Math.max(0, Math.round(NEED[exam.kind] * difficulty(exam.course) * gap * grade) - spent);
}

/** Deterministic: same state and time always give the same plan. */
export function makePlan(state: State, now: Date): Plan {
  const today = toDate(now);
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const lastDay = (e: Exam) => {
    const end = e.lastDate && e.lastDate > e.date ? e.lastDate : e.date;
    return e.studyUntil && addDays(e.studyUntil, 1) < end ? addDays(e.studyUntil, 1) : end; // studyUntil is the last day to study
  };
  // The day the study is due: the test itself, or the end of the study period.
  const dueOn = (e: Exam, date: string) => (e.studyUntil ? lastDay(e) : date < e.date ? e.date : lastDay(e));
  const opens = (e: Exam, date: string) => !e.studyFrom || date >= e.studyFrom;
  const exams = state.exams.filter((e) => lastDay(e) > today).sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
  const base = new Map(exams.map((e) => [e.id, remaining(e, state.done)]));
  // Time beyond the estimate is extra practice, so the student's whole study window gets used.
  const total = new Map(exams.map((e) => [e.id, base.get(e.id)! + Math.round(base.get(e.id)! * (e.goalHours ? 0 : EXTRA))]));
  const need = new Map(total);
  const done = state.done.filter((b) => b.date >= today);
  const pinned = state.pinned.filter((b) => (b.date > today || (b.date === today && b.start + b.minutes > nowMin)) && need.has(b.examId));
  for (const p of pinned) need.set(p.examId, Math.max(0, need.get(p.examId)! - p.minutes));

  const blocks: Block[] = [...done, ...pinned];
  // Classes with no study time yet. They go first so none is left at zero.
  const touched = new Set(blocks.map((b) => b.examId));
  const lastStudied = new Map<string, string>(); // exam id to the last day it was studied
  const prefs = fixPrefs(state.prefs);

  // Look as far ahead as the longest study period (at most 60 days).
  const horizon = Math.min(60, Math.max(HORIZON, ...exams.map((e) => (e.studyUntil ? daysBetween(today, e.studyUntil) + 1 : 0))));
  for (let i = 0; i < horizon; i++) {
    const date = addDays(today, i);
    const day = weekday(date);
    if (prefs.offWeekdays.includes(day)) continue;
    const weekend = day === 0 || day === 6;
    const fixed = blocks.filter((b) => b.date === date);
    const [from, windowEnd] = weekend ? [prefs.weekendStart, prefs.weekendEnd] : [prefs.weekdayStart, prefs.weekdayEnd];
    // Sleep matters more than one extra session: stop earlier the night before a test.
    const tomorrow = addDays(date, 1);
    const early = exams.some((e) => !e.studyUntil && e.date === tomorrow);
    const until = early ? Math.min(windowEnd, Math.max(from + 60, EARLY_NIGHT)) : windowEnd;
    const taken: [number, number][] = [
      ...busyOn(state.busy, date).map((b): [number, number] => [b.start, b.end]),
      ...fixed.map((b): [number, number] => [b.start, b.start + b.minutes]),
    ];
    let cursor = from;
    if (i === 0) cursor = Math.max(cursor, Math.ceil((nowMin + 5) / 5) * 5);
    const usedToday = new Set(fixed.map((b) => b.examId));
    let streak = 0; // stretches in a row today
    // A study period is spread evenly over its days instead of crammed into the first few.
    const todayMin = new Map<string, number>();
    const cap = new Map<string, number>();
    for (const e of exams) {
      if (!e.studyUntil || !opens(e, date) || e.studyUntil < date) continue;
      let days = 0;
      for (let d = date; d <= e.studyUntil && days < 90; d = addDays(d, 1)) {
        const wk = weekday(d) === 0 || weekday(d) === 6;
        const [w0, w1] = wk ? [prefs.weekendStart, prefs.weekendEnd] : [prefs.weekdayStart, prefs.weekdayEnd];
        const closed = prefs.offWeekdays.includes(weekday(d)) || busyOn(state.busy, d).some((b) => b.start <= w0 && b.end >= w1 - 1); // day off or booked all day
        if (!closed) days++;
      }
      cap.set(e.id, Math.max(Math.min(MIN_BLOCK, prefs.sessionMinutes), Math.ceil(need.get(e.id)! / Math.max(1, days) / 5) * 5));
    }
    let previous = ""; // class studied in the last sitting
    const breakAfter = (minutes: number, hard: number, n: number) =>
      Math.min(45, Math.max(rest, Math.round((rest * (minutes >= session ? 1.25 : 1) * (hard >= 1.5 ? 1.25 : 1) * (n % 3 === 0 ? 2 : 1)) / 5) * 5));
    const session = prefs.sessionMinutes, rest = prefs.breakMinutes, minBlock = Math.min(MIN_BLOCK, session);

    // Pick today's classes: not every subject every day. Closest deadlines first, then the ones studied least recently.
    const dayEligible = exams.filter((e) => lastDay(e) > date && opens(e, date) && need.get(e.id)! > 0 && !state.skips.some((s) => s.examId === e.id && s.date === date));
    const dayShort = dayEligible.filter((e) => need.get(e.id)! > total.get(e.id)! - base.get(e.id)!);
    const pool = dayShort.length ? dayShort : dayEligible;
    const sittings = Math.max(1, Math.floor((until - cursor + rest) / (session + rest)));
    const perDay = Math.min(MAX_PER_DAY, Math.max(2, Math.round(sittings / 2)));
    const rank = (e: Exam) => {
      const left = Math.max(1, daysBetween(date, dueOn(e, date)));
      const owed = Math.max(0, need.get(e.id)! - (total.get(e.id)! - base.get(e.id)!));
      const since = lastStudied.has(e.id) ? Math.min(3, daysBetween(lastStudied.get(e.id)!, date)) : 3;
      return ((owed > 0 ? owed : need.get(e.id)! * 0.1) / left) * (1 + since * 0.5) * (touched.has(e.id) ? 1 : 3);
    };
    const urgent = pool.filter((e) => daysBetween(date, date < e.date ? e.date : lastDay(e)) <= 1 && need.get(e.id)! > total.get(e.id)! - base.get(e.id)!);
    const focus = new Set([...urgent, ...[...pool].filter((e) => !urgent.includes(e)).sort((a, b) => rank(b) - rank(a) || a.id.localeCompare(b.id))].slice(0, Math.max(perDay, urgent.length)).map((e) => e.id));

    // Fill the window from start to end.
    while (until - cursor >= minBlock) {
      const eligible = exams.filter((e) => lastDay(e) > date && opens(e, date) && need.get(e.id)! > 0 && (todayMin.get(e.id) ?? 0) < (cap.get(e.id) ?? Infinity) && !state.skips.some((s) => s.examId === e.id && s.date === date));
      // Extra practice only starts once every class has reached its estimate.
      const short = eligible.filter((e) => need.get(e.id)! > total.get(e.id)! - base.get(e.id)!);
      const all = short.length ? short : eligible;
      const live = all.filter((e) => focus.has(e.id));
      const open = live.length ? live : all; // today's classes are used up: fall back to any class
      if (!open.length) break;
      // Pressure: study minutes still owed per day left. The class that is closest to being out of time goes first.
      const score = (e: Exam) => {
        const left = Math.max(1, daysBetween(date, dueOn(e, date)));
        const collision = live.some((o) => o !== e && Math.abs(daysBetween(o.date, e.date)) <= 2) ? 1.2 : 1;
        const owed = Math.max(0, need.get(e.id)! - (total.get(e.id)! - base.get(e.id)!));
        const pressure = owed > 0 ? owed : need.get(e.id)! * 0.1; // extra practice is low priority
        // A class with nothing scheduled yet gets a boost, and one that already had a sitting today waits its turn.
        // Hard classes get a lift early in the window (the student is fresh), fading to nothing by the end.
        const fresh = Math.max(0, 1 - (cursor - from) / Math.max(1, until - from));
        const hardFirst = 1 + 0.4 * Math.max(0, difficulty(e.course) - 1) * fresh;
        return ((pressure * collision * hardFirst) / left) * (touched.has(e.id) ? 1 : 3) * (usedToday.has(e.id) ? 0.35 : 1) * (e.id === previous ? 0.2 : 1); // switch classes between sittings
      };
      const exam = open.reduce((best, e) => (score(e) > score(best) ? e : best));
      const room = until - cursor;
      // One stretch of study, no longer than the student's session length.
      // Short windows: shrink the stretch so each of today's classes still gets a turn.
      const waiting = open.filter((e) => !usedToday.has(e.id)).length;
      const turns = Math.max(1, Math.min(waiting, perDay));
      const mine = difficulty(exam.course) >= 1.3 ? session : Math.max(minBlock, Math.round((session * 0.75) / 5) * 5);
      const stretch = Math.min(mine, Math.max(minBlock, Math.floor((room - rest * (turns - 1)) / turns)));
      let minutes = Math.floor(Math.min(stretch, room, need.get(exam.id)!, (cap.get(exam.id) ?? Infinity) - (todayMin.get(exam.id) ?? 0)) / 5) * 5;
      if (minutes < minBlock) minutes = Math.min(minBlock, Math.floor(room / 5) * 5);
      let clash = taken.find(([s, e]) => cursor < e + BUFFER && cursor + minutes > s - BUFFER);
      if (clash && clash[0] - BUFFER - cursor >= minBlock) {
        // Use the gap before the busy time instead of skipping it.
        minutes = Math.floor((clash[0] - BUFFER - cursor) / 5) * 5;
        clash = taken.find(([s, e]) => cursor < e + BUFFER && cursor + minutes > s - BUFFER);
      }
      if (clash) { cursor = Math.max(cursor + 5, clash[1] + BUFFER); continue; }
      if (cursor + minutes > until) break;
      blocks.push({ id: `${exam.id}-${date}-${cursor}`, examId: exam.id, course: exam.course, date, start: cursor, minutes, status: "planned" });
      streak++;
      // Longer breaks only when the rest of today's classes still fit afterwards.
      const others = open.filter((e) => e.id !== exam.id && !usedToday.has(e.id)).length;
      const longer = breakAfter(minutes, difficulty(exam.course), streak);
      cursor += minutes + (until - (cursor + minutes) - longer >= others * (minBlock + rest) ? longer : rest);
      need.set(exam.id, Math.max(0, need.get(exam.id)! - minutes));
      usedToday.add(exam.id);
      todayMin.set(exam.id, (todayMin.get(exam.id) ?? 0) + minutes);
      previous = exam.id;
      touched.add(exam.id);
      lastStudied.set(exam.id, date);
    }
    // A leftover bit at the end of the window goes into the last sitting rather than a tiny new one.
    const last = blocks.filter((b) => b.date === date && b.status === "planned" && !b.pinned).sort((a, b) => a.start - b.start).at(-1);
    if (last && !cap.has(last.examId)) {
      const end = last.start + last.minutes;
      // Never grow into a busy slot or a pinned block that comes next.
      const wall = Math.min(until, ...taken.filter(([s]) => s >= end).map(([s]) => s - BUFFER));
      const gap = Math.floor((wall - end) / 5) * 5;
      if (gap > 0 && last.minutes + gap <= Math.max(session + 30, Math.floor((session * 1.6) / 5) * 5)) last.minutes += gap;
      else if (gap - rest >= minBlock) {
        // Too long for one stretch: add short extra sittings after breaks instead.
        let at = end + rest;
        while (wall - at >= minBlock) {
          const m = Math.floor(Math.min(session, wall - at) / 5) * 5;
          blocks.push({ id: `${last.examId}-${date}-${at}`, examId: last.examId, course: last.course, date, start: at, minutes: m, status: "planned" });
          at += m + rest;
        }
      }
    }
  }

  const spentOf = (id: string) => state.done.filter((b) => b.examId === id).reduce((n, b) => n + b.minutes, 0);
  const plannedOf = (id: string) => spentOf(id) + blocks.filter((b) => b.examId === id && b.status === "planned").reduce((n, b) => n + b.minutes, 0);
  const atRisk = exams
    .filter((e) => daysBetween(today, e.studyUntil ?? e.date) <= (e.studyUntil ? 60 : HORIZON) && plannedOf(e.id) < spentOf(e.id) + base.get(e.id)!)
    .map((e) => ({ examId: e.id, course: e.course, date: e.date, missingMinutes: spentOf(e.id) + base.get(e.id)! - plannedOf(e.id) }));
  blocks.sort((a, b) => a.date.localeCompare(b.date) || a.start - b.start);
  const coverage = exams
    .filter((e) => daysBetween(today, e.studyUntil ?? e.date) <= (e.studyUntil ? 60 : HORIZON))
    .map((e): Coverage => {
      const neededMinutes = spentOf(e.id) + base.get(e.id)!;
      const plannedMinutes = plannedOf(e.id);
      const ratio = neededMinutes ? plannedMinutes / neededMinutes : 1;
      return { examId: e.id, course: e.course, date: e.date, level: levelOf(e.course), plannedMinutes, neededMinutes, status: ratio >= 0.9 ? "good" : ratio >= 0.6 ? "okay" : "short" };
    });
  return { blocks, atRisk, coverage };
}
