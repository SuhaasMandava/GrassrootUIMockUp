// Finds tests among calendar events with plain keyword rules, so event titles never go to the AI.
import { dayLabel, daysBetween } from "./dates";
import type { ExamKind } from "./types";

export interface CalendarEvent { id: string; title: string; date: string }
export interface Found { id: string; course: string; kind: ExamKind; date: string; topics?: string; lastDate?: string }
interface Piece extends Found { name: string; part: string }

const WORDS = String.raw`mid-?terms?|finals?|exams?|tests?|quiz(?:zes|es|ez)?|assessments?`;
const TEST = new RegExp(String.raw`\b(?:${WORDS.replace("finals?", "finals")})\b`, "i");
// Case-sensitive, so "Sat" (Saturday) and "act" don't match.
const STANDARDIZED = /\b(SAT|PSAT|ACT)\b/;
const NOT_A_TEST = /\b(test drive|driving test|road test|drug test|covid|blood test|eye (test|exam)|physical exam|beta test|study (for|session|group)|review session|(sat|act|psat) (prep|class|tutoring))\b|^study:/i;
const PART = /\b(free[- ]response|multiple[- ]choice|frq|mcq|part \d|section \d)\b/gi;
const partName = (p: string) => (/free|frq/i.test(p) ? "FRQ" : /multiple|mcq/i.test(p) ? "Multiple Choice" : p.replace(/^./, (c) => c.toUpperCase()));
const TRAILING_FINAL = /\bfinal\s*$/i;

const clean = (s: string) => s.replace(/[\s:|\-–—,()]+$|^[\s:|\-–—,()]+/g, "").replace(/\s{2,}/g, " ").trim();

function one(e: CalendarEvent): Piece | undefined {
  const title = e.title.trim();
  if (NOT_A_TEST.test(title) || !(TEST.test(title) || STANDARDIZED.test(title) || TRAILING_FINAL.test(title))) return;
  const kind: ExamKind = /\bquiz(zes|es|ez)?\b/i.test(title) ? "quiz"
    : /\b(mid-?terms?|finals?)\b/i.test(title) ? "final"
    : /\bap\b/i.test(title) && /\bexam\b/i.test(title) ? "ap"
    : "test";
  // "AP Stats: Midterm - Free Response" is the course "AP Stats".
  const [head, ...rest] = title.split(":");
  const course = clean((rest.length && TEST.test(rest.join(":")) && !TEST.test(head) ? head : title)
    .replace(new RegExp(String.raw`\b(?:${WORDS})\b`, "gi"), "").replace(PART, ""));
  const part = [...new Set((title.match(PART) ?? []).map(partName))].join(" + ");
  const name = (course || clean(title)).slice(0, 70);
  return { id: `g-${e.id}`, course: name, name, part, kind, date: e.date };
}

/**
 * One test per course. Parts of the same test (FRQ one day, multiple choice the next) merge into one,
 * dated on the first part, so the student prepares for the whole thing. Exact duplicates collapse too.
 */
export function detectExams(events: CalendarEvent[]): Found[] {
  const pieces = events.flatMap((e) => one(e) ?? []).sort((a, b) => a.date.localeCompare(b.date));
  const out: Found[] = [];
  const parts = new Map<Found, string[]>();
  for (const p of pieces) {
    const target = out.find((o) => o.course.toLowerCase() === p.name.toLowerCase() && o.kind === p.kind && daysBetween(o.date, p.date) <= 7);
    if (!target) {
      out.push({ id: p.id, course: p.name, kind: p.kind, date: p.date });
      parts.set(out[out.length - 1], p.part ? [`${p.part} ${dayLabel(p.date)}`] : []);
    } else if (p.part) {
      const list = parts.get(target)!;
      const label = `${p.part} ${dayLabel(p.date)}`;
      if (!list.includes(label)) list.push(label);
      if (p.date > (target.lastDate ?? target.date)) target.lastDate = p.date;
    }
  }
  for (const f of out) {
    const list = parts.get(f)!;
    if (list.length > 1) f.topics = list.join(", ");
  }
  return out;
}
