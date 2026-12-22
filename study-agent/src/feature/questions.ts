// Questions the coach asks when it cannot be sure, decided by plain rules so no AI call is needed.
import { courseData } from "../adapters/courses";
import { daysBetween, toDate } from "./dates";
import type { Plan } from "./planner";
import { fixPrefs, type Grade, type Message, type State } from "./types";

/** Standardized tests have no class grade; what matters is whether the student has taken one before. */
export const STANDARDIZED = /\b(PSAT|SAT|ACT)\b/;
const RETAKE = { once: 0.6, more: 0.5 };

const short = (course: string) => (course.length > 28 ? course.slice(0, 27) + "…" : course);
export const courseKey = (course: string) => course.toLowerCase().replace(/\s*\(.*\)\s*$/, "").trim();

const band = (percent: number): Grade => (percent >= 90 ? "A" : percent >= 80 ? "B" : "C");

/** Puts grades on tests: what the student said first, otherwise their Grassroot quiz average. */
export function applyGrades(state: State) {
  for (const e of state.exams) {
    const data = courseData(e.course);
    e.grade = state.grades?.[courseKey(e.course)] ?? e.grade ?? (data && !STANDARDIZED.test(e.course) ? band(data.quizAverage) : undefined);
  }
}

/** Picks at most one question to ask next. Each is asked once. Returns the message to show, or undefined. */
export function nextQuestion(state: State, atRisk: Plan["atRisk"], now = new Date()): Omit<Message, "role"> | undefined {
  const asked = (state.asked ??= []);
  state.grades ??= {};
  applyGrades(state);
  const today = toDate(now);

  const prep = state.exams.find((e) => e.goalHours && STANDARDIZED.test(e.course) && e.date >= today && !asked.includes("tries:" + e.id));
  if (prep) {
    const name = STANDARDIZED.exec(prep.course)![0];
    asked.push("tries:" + prep.id);
    state.pending = { kind: "tries", examId: prep.id };
    return { text: `Have you taken the ${name} before? A retake needs less time.`, replies: ["First time", "Once before", "Twice or more"] };
  }

  const next = asked.includes("grades") ? undefined : state.exams
    .filter((e) => !e.goalHours && !STANDARDIZED.test(e.course) && !e.grade && e.date >= today && daysBetween(today, e.date) <= 14 && !asked.includes("grade:" + courseKey(e.course)))
    .sort((a, b) => a.date.localeCompare(b.date))[0];
  if (next) {
    asked.push("grade:" + courseKey(next.course));
    state.pending = { kind: "grade", course: courseKey(next.course) };
    return { text: `What's your grade in ${short(next.course)} right now? It changes how much time I give it.`, replies: ["A", "B", "C or lower", "Skip grades"] };
  }

  if (atRisk.length && !asked.includes("fit")) {
    asked.push("fit");
    state.pending = { kind: "fit" };
    const names = [...new Set(atRisk.slice(0, 2).map((r) => short(r.course)))].join(" and ");
    return { text: `I can't fit all the study time ${names} need in your hours. Want to add some?`, replies: ["Add 1 hour on weekdays", "Add 2 hours on weekends", "Keep it as is"] };
  }
  return undefined;
}

/** "A-", "high B", "borderline" or "92" to a grade band. */
export function readGrade(text: string): Grade | undefined {
  const t = text.replace(/^(i have |i've got |i got |it's |its |an? (?=[abcdf]\b|[abcdf][+-]))/, "").replace(/[.!]+$/, "").trim();
  const n = /^(\d{2,3})\s*%?$/.exec(t);
  if (n) return Number(n[1]) >= 90 ? "A" : Number(n[1]) >= 80 ? "B" : "C";
  if (/^(borderline|failing|c or lower|low b|[cdf][+-]?)$/.test(t)) return "C";
  if (/^(low a|(high |mid )?b[+-]?)$/.test(t)) return "B";
  if (/^(high |mid )?a[+-]?$/.test(t)) return "A";
  return undefined;
}

/** Reads the student's answer to the pending question. Returns the reply text, or undefined if it was not an answer. */
export function applyAnswer(state: State, input: string): string | undefined {
  const pending = state.pending;
  if (!pending) return undefined;
  const text = input.toLowerCase().replace(/[’']/g, "'").replace(/\s+/g, " ").trim();
  if (!text) return undefined;

  if (pending.kind === "fit") {
    if (/^(keep it as is|keep|no|nope|it's fine|its fine|leave it|as is)\b/.test(text)) { state.pending = undefined; return "Okay, I'll keep your hours as they are."; }
    const m = /add (an?|\d+(?:\.\d+)?)\s*(?:more )?hours?(?: more)?(?: on| to| for)?\s*(weekdays?|weekends?|every day|all days)?/.exec(text);
    if (!m) return undefined;
    const hours = m[1].startsWith("a") ? 1 : Math.min(4, Number(m[1]));
    const p = (state.prefs = fixPrefs(state.prefs));
    const scope = m[2] ?? "every day";
    if (!scope.startsWith("weekend")) p.weekdayEnd = Math.min(24 * 60, p.weekdayEnd + hours * 60);
    if (!scope.startsWith("weekday")) p.weekendEnd = Math.min(24 * 60, p.weekendEnd + hours * 60);
    state.pending = undefined;
    return `Done. Added ${hours} ${hours === 1 ? "hour" : "hours"} ${scope.startsWith("weekend") ? "on weekends" : scope.startsWith("weekday") ? "on weekdays" : "each day"}.`;
  }

  if (pending.kind === "tries") {
    const exam = state.exams.find((e) => e.id === pending.examId);
    if (!exam?.goalHours) return undefined;
    const tries = /^(first|never|no\b)/.test(text) ? 0 : /^(once|yes|one)/.test(text) ? "once" : /^(twice|two|three|more|a few)/.test(text) ? "more" : undefined;
    if (tries === undefined) return undefined;
    state.pending = undefined;
    if (tries === 0) return `Okay, first time. I'll keep the goal at ${exam.goalHours} hours.`;
    exam.goalHours = Math.max(5, Math.round(exam.goalHours * RETAKE[tries]));
    return `Since it's a retake, I lowered the goal to ${exam.goalHours} hours.`;
  }

  if (/^(skip( grades)?|stop asking|no thanks)\b/.test(text)) {
    (state.asked ??= []).push("grades");
    state.pending = undefined;
    return "Okay, no more grade questions.";
  }
  const grade = readGrade(text);
  if (!grade) return undefined;
  (state.grades ??= {})[pending.course] = grade;
  applyGrades(state);
  state.pending = undefined;
  return grade === "A" ? "Nice. That class gets less time." : grade === "B" ? "Got it. That class keeps the normal time." : "Got it. That class gets extra time.";
}
