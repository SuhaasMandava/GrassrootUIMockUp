// Questions the coach asks when it cannot be sure, decided by plain rules so no AI call is needed.
import { daysBetween, toDate } from "./dates";
import type { Plan } from "./planner";
import { fixPrefs, type Exam, type Message, type State } from "./types";

const LEAST = 10; // readiness (0-100) for the test the student feels least ready for
const MOST = 70; // and for the one they feel most ready for
const SAME = /^(about the same|the same|same|none|all|skip|no preference|not sure)\b/;

const short = (course: string) => (course.length > 28 ? course.slice(0, 27) + "…" : course);
const upcoming = (state: State, today: string) =>
  state.exams.filter((e) => e.date >= today && daysBetween(today, e.date) <= 14).sort((a, b) => a.date.localeCompare(b.date));

/** Picks at most one question to ask next. Each is asked once. Returns the message to show, or undefined. */
export function nextQuestion(state: State, atRisk: Plan["atRisk"], now = new Date()): Omit<Message, "role"> | undefined {
  const asked = (state.asked ??= []);
  const exams = upcoming(state, toDate(now));
  const named = (list: Exam[]) => [...new Set(list.slice(0, 4).map((e) => short(e.course)))];

  if (exams.length >= 3 && !asked.includes("least")) {
    asked.push("least");
    state.pending = { kind: "least" };
    return { text: "Quick question so I get the time right: which test do you feel least ready for? I'll give it more study time.", replies: [...named(exams), "About the same"] };
  }
  if (exams.length >= 3 && !asked.includes("most") && asked.includes("least")) {
    asked.push("most");
    state.pending = { kind: "most" };
    const rest = exams.filter((e) => e.readiness === undefined || e.readiness > LEAST);
    return { text: "And which one do you feel most ready for? I'll spend a little less time there.", replies: [...named(rest), "About the same"] };
  }
  if (atRisk.length && !asked.includes("fit")) {
    asked.push("fit");
    state.pending = { kind: "fit" };
    const names = [...new Set(atRisk.slice(0, 2).map((r) => short(r.course)))].join(" and ");
    return { text: `I can't fit all the study time ${names} need in your hours. Want to add some?`, replies: ["Add 1 hour on weekdays", "Add 2 hours on weekends", "Keep it as is"] };
  }
  return undefined;
}

/** Reads the student's answer to the pending question. Returns the reply text, or undefined if it was not an answer. */
export function applyAnswer(state: State, input: string): string | undefined {
  const pending = state.pending;
  if (!pending) return undefined;
  const text = input.toLowerCase().replace(/[’']/g, "'").replace(/…$/, "").replace(/\s+/g, " ").trim();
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

  if (SAME.test(text)) { state.pending = undefined; return "Okay, I'll treat them about the same."; }
  const hit = state.exams.filter((e) => e.course.toLowerCase().startsWith(text) || text.startsWith(e.course.toLowerCase()) || e.course.toLowerCase().includes(text) && text.length >= 4);
  if (!hit.length) return undefined;
  for (const e of hit) e.readiness = pending.kind === "least" ? LEAST : MOST;
  state.pending = undefined;
  return pending.kind === "least" ? `Got it. ${hit[0].course} gets extra study time.` : `Nice. ${hit[0].course} needs a bit less.`;
}
