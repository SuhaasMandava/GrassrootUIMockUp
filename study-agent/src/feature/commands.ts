// Plain-English commands handled by code, so common requests never need an AI call.
import { clock } from "./dates";
import { applyAnswer } from "./questions";
import { toDate } from "./dates";
import { nextTopic, POINTS } from "./points";
import { fixPrefs, type CardType, type Prefs, type State } from "./types";

export interface CommandResult {
  quiz?: { course: string; topic: string };
  text: string;
  card?: CardType;
  replies?: string[];
  changed: boolean;
}

const DAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const TIME = String.raw`(\d{1,2})(?::(\d{2}))?\s*(a\.?m\.?|p\.?m\.?)?`;
const EXAM_WORDS = /\b(test|quiz|exam|midterm|final|assessment|frq|mcq)\b/;

type Kind = "start" | "end";

/** "9pm", "9:30 pm", "21:00", or a bare "9" (read by kind: ends are evenings, starts 7 to 11 are mornings). */
function minutes(h: string, m: string | undefined, ap: string | undefined, kind: Kind): number | undefined {
  let hour = Number(h);
  const min = m ? Number(m) : 0;
  if (hour > 24 || min > 59) return undefined;
  if (ap) {
    const pm = ap.startsWith("p");
    if (hour < 1 || hour > 12) return undefined;
    hour = (hour % 12) + (pm ? 12 : 0);
  } else if (hour <= 12 && !m && hour !== 0) {
    if (kind === "end") hour = hour === 12 ? 12 : hour + 12;
    else if (hour >= 1 && hour <= 6) hour += 12;
  }
  return hour * 60 + min;
}

const fmt = (m: number) => clock(m % (24 * 60));
const hrs = (m: number) => {
  const h = Math.round((m / 60) * 2) / 2;
  return `${h} ${h === 1 ? "hr" : "hrs"}`;
};

/** Which days a sentence talks about. */
function scope(text: string): { weekdays: boolean; weekends: boolean } {
  const wd = /\b(weekdays?|school nights?|school days?)\b/.test(text);
  const we = /\bweekends?\b/.test(text);
  return wd || we ? { weekdays: wd, weekends: we } : { weekdays: true, weekends: true };
}

const label = (s: { weekdays: boolean; weekends: boolean }) => (s.weekdays && s.weekends ? "every day" : s.weekdays ? "weekdays" : "weekends");

function setWindow(p: Prefs, s: { weekdays: boolean; weekends: boolean }, from?: number, to?: number) {
  const apply = (get: () => [number, number], put: (a: number, b: number) => void) => {
    let [a, b] = get();
    if (from !== undefined) a = from;
    if (to !== undefined) b = to;
    if (b <= a) b = Math.min(24 * 60, a + 30);
    put(a, b);
  };
  if (s.weekdays) apply(() => [p.weekdayStart, p.weekdayEnd], (a, b) => { p.weekdayStart = a; p.weekdayEnd = b; });
  if (s.weekends) apply(() => [p.weekendStart, p.weekendEnd], (a, b) => { p.weekendStart = a; p.weekendEnd = b; });
}

const done = (_state: State, text: string, replies?: string[]): CommandResult => ({
  text, card: "week", replies: replies ?? ["Looks good", "I need longer breaks", "No studying on Sundays"], changed: true,
});

/** Returns undefined when the message is not one of the commands code can handle. */
export function runCommand(state: State, input: string): CommandResult | undefined {
  const text = input.toLowerCase().replace(/[’']/g, "'").replace(/\s+/g, " ").trim();
  if (!text || text.length > 160) return undefined;
  const wantsStudy = /\b(study|studying|available|free|work|can do)\b/.test(text);
  const p = (state.prefs = fixPrefs(state.prefs));
  const sc = scope(text);

  if (/^(my points|points|how many points( do i have)?)[?.! ]*$/.test(text))
    return { text: `You have ${state.points} points and a ${state.streak.days}-day streak. Pass a check for ${POINTS.pass}; skipping a session costs ${POINTS.skip}.`, changed: false };

  const quiz = /^(?:quiz|test|check) me(?: (?:on|in|for) (.+?))?[?.! ]*$/.exec(text);
  if (quiz) {
    const today = toDate(new Date());
    const want = quiz[1]?.replace(/^(my |the )/, "");
    const exam = [...state.exams].sort((a, b) => a.date.localeCompare(b.date))
      .find((e) => e.date >= today && (!want || e.course.toLowerCase().includes(want) || want.includes(e.course.toLowerCase())) && nextTopic(state, e.course, today));
    if (!exam) return { text: "No check is ready right now. Add a test, or try again tomorrow.", changed: false };
    const topic = nextTopic(state, exam.course, today)!;
    return { text: `Quick check on ${topic} (${exam.course}). Get 2 of 3 to pass. These are sample questions.`, quiz: { course: exam.course, topic }, changed: false };
  }

  // Acknowledgement of the plan.
  if (/^(looks good|looks great|sounds good|that works|perfect|great|ok|okay|good|thanks|thank you|nice|all good|i'm good|im good)[.! ]*$/.test(text))
    return { text: "Great. Tap Start now on any session to jump in, or open Today to see what's next.", card: "today", changed: false };

  // "add 1 hour on weekdays" works any time, not only as an answer to a question.
  if (/^(?:please |can you |could you )?add (?:an?|\d+(?:\.\d+)?) (?:more )?hours?\b/.test(text)) {
    const before = state.pending;
    state.pending = { kind: "fit" };
    const added = applyAnswer(state, text.replace(/^(?:please |can you |could you )/, ""));
    if (added) return { text: added, card: "week", changed: true };
    state.pending = before;
  }
  const answer = applyAnswer(state, text);
  if (answer) return { text: answer, card: "week", changed: true };

  if (EXAM_WORDS.test(text)) return undefined; // test and quiz dates need the AI

  // Study window: "study from 5 to 10", "4pm-9pm on weekdays", "5:30pm - 10pm".
  const range = new RegExp(String.raw`(?:from|between)?\s*${TIME}\s*(?:to|-|–|until|till|and)\s*${TIME}`).exec(text);
  if (range && wantsStudy) {
    const to = minutes(range[4], range[5], range[6] ?? range[3], "end");
    const from = minutes(range[1], range[2], range[3] ?? range[6], "start");
    if (from !== undefined && to !== undefined && to > from) {
      setWindow(p, sc, from, to);
      return done(state, `Done. I'll plan ${label(sc)} from ${fmt(from)} to ${fmt(to)} (${hrs(to - from)}).`);
    }
  }

  // End time: "study until 9 pm", "I can only study until 9", "no studying past 9".
  const until = new RegExp(String.raw`(?:until|till|til|up to|no later than|not past|not after|past|after)\s*${TIME}`).exec(text);
  if (until && wantsStudy) {
    const after = /\bafter\b/.test(text) && !/(can't|cannot|not|no|don't)/.test(text);
    const t = minutes(until[1], until[2], until[3], after ? "start" : "end");
    const isStart = /(?:before)/.test(text) || after;
    if (t !== undefined && !/\bfrom\b/.test(text)) {
      if (isStart) setWindow(p, sc, t, undefined);
      else setWindow(p, sc, undefined, t);
      return done(state, `Done. ${isStart ? `Study starts at ${fmt(t)}` : `Study ends by ${fmt(t)}`} ${label(sc)}.`);
    }
  }

  // Start time: "start at 5pm", "can't study before 4".
  const start = new RegExp(String.raw`(?:start(?:ing)?|begin(?:ning)?|not before|before)\s*(?:at|studying at|studying)?\s*${TIME}`).exec(text);
  if (start && wantsStudy) {
    const t = minutes(start[1], start[2], start[3], "start");
    if (t !== undefined) {
      setWindow(p, sc, t, undefined);
      return done(state, `Done. Study starts at ${fmt(t)} ${label(sc)}.`);
    }
  }

  // Hours per day: "I can study 3 hours a day", "2 hrs on weekdays".
  const length = /(\d+(?:\.\d+)?)\s*(?:hours?|hrs?)\s*(?:a|per|each|every|on|during)?\s*(?:day|night|weekday|weekdays|weekend|weekends|school nights?)?/.exec(text);
  if (length && wantsStudy && !/\b(break|breaks|rest)\b/.test(text)) {
    const total = Math.round(Number(length[1]) * 60);
    if (total >= 30 && total <= 16 * 60) {
      const win = (start: number): [number, number] => [start, Math.min(24 * 60, start + total)];
      if (sc.weekdays) [p.weekdayStart, p.weekdayEnd] = win(p.weekdayStart);
      if (sc.weekends) [p.weekendStart, p.weekendEnd] = win(p.weekendStart);
      return done(state, `Done. ${hrs(total)} of study ${label(sc)}, from your usual start time.`);
    }
  }

  // Days off: "no studying on sundays", "I don't study on fridays", "study on sundays again".
  const dayWords = DAYS.filter((d) => new RegExp(`\\b${d}s?\\b`).test(text));
  if (dayWords.length && wantsStudy) {
    const idx = dayWords.map((d) => DAYS.indexOf(d));
    const back = /\b(again|can study|am free|i'm free|free on|back on)\b/.test(text) && !/\b(no|not|don't|cannot|can't)\b/.test(text);
    const off = /\b(no|not|don't|dont|cannot|can't|off|skip|without|never)\b/.test(text);
    if (back) {
      p.offWeekdays = p.offWeekdays.filter((d) => !idx.includes(d));
      return done(state, `Done. I'll plan study on ${dayWords.map((d) => d[0].toUpperCase() + d.slice(1) + "s").join(" and ")} again.`);
    }
    if (off) {
      p.offWeekdays = [...new Set([...p.offWeekdays, ...idx])].sort();
      return done(state, `Done. No study on ${dayWords.map((d) => d[0].toUpperCase() + d.slice(1) + "s").join(" and ")}.`);
    }
  }
  if (/\b(study|work) (every|all) day\b|\bno days off\b/.test(text)) {
    p.offWeekdays = [];
    return done(state, "Done. I'll plan study every day.");
  }

  // Session length and breaks: "45 minute sessions", "15 minute breaks", "study 90 minutes at a time".
  const brk = /(\d{1,3})\s*(?:min(?:ute)?s?)\s*(?:long\s*)?(?:breaks?|rests?)|(?:breaks?|rests?)\s*(?:of|for|are|to|be)?\s*(\d{1,3})\s*(?:min(?:ute)?s?)/.exec(text);
  const ses = /(\d{1,3})\s*(?:min(?:ute)?s?)\s*(?:long\s*)?(?:sessions?|stretch(?:es)?|blocks?|at a time|each)|(?:sessions?|stretch(?:es)?|blocks?)\s*(?:of|for|are|to|be)?\s*(\d{1,3})\s*(?:min(?:ute)?s?)|study\s*(?:for\s*)?(\d{1,3})\s*(?:min(?:ute)?s?)\s*at a time/.exec(text);
  if (brk || ses) {
    const parts: string[] = [];
    if (ses) {
      const n = Number(ses[1] ?? ses[2] ?? ses[3]);
      p.sessionMinutes = Math.max(20, Math.min(120, Math.round(n / 5) * 5));
      parts.push(`${p.sessionMinutes}-minute study stretches`);
    }
    if (brk) {
      const n = Number(brk[1] ?? brk[2]);
      p.breakMinutes = Math.max(5, Math.min(30, Math.round(n / 5) * 5));
      parts.push(`${p.breakMinutes}-minute breaks`);
    }
    return done(state, `Done. ${parts.join(" and ")}.`);
  }
  if (/\b(longer|bigger)\s+breaks?\b|\bneed more (rest|breaks?)\b/.test(text)) {
    p.breakMinutes = Math.min(30, p.breakMinutes + 10);
    return done(state, `Done. Breaks are now ${p.breakMinutes} minutes.`);
  }
  if (/\b(shorter|smaller)\s+breaks?\b|\bfewer breaks\b/.test(text)) {
    p.breakMinutes = Math.max(5, p.breakMinutes - 5);
    return done(state, `Done. Breaks are now ${p.breakMinutes} minutes.`);
  }
  if (/\b(shorter)\s+(sessions?|stretch)/.test(text)) {
    p.sessionMinutes = Math.max(20, p.sessionMinutes - 15);
    return done(state, `Done. Study stretches are now ${p.sessionMinutes} minutes.`);
  }
  if (/\b(longer)\s+(sessions?|stretch)/.test(text)) {
    p.sessionMinutes = Math.min(120, p.sessionMinutes + 15);
    return done(state, `Done. Study stretches are now ${p.sessionMinutes} minutes.`);
  }
  return undefined;
}
