export type ExamKind = "quiz" | "test" | "final" | "ap";

export type Grade = "A" | "B" | "C"; // C means C or lower, or borderline

export interface Exam {
  id: string;
  course: string;
  kind: ExamKind;
  date: string; // YYYY-MM-DD
  topics?: string;
  lastDate?: string; // final part of a test spread over several days (YYYY-MM-DD)
  readiness?: number; // 0-100, self-rated or from tutor results
  // Open-ended prep such as the SAT: study only between these days, toward a total number of hours.
  studyFrom?: string; // YYYY-MM-DD
  studyUntil?: string; // YYYY-MM-DD, last day to study
  goalHours?: number;
  grade?: Grade; // current class grade
}

/** Times are minutes from midnight, local. */
export interface Busy {
  id: string;
  label: string;
  start: number;
  end: number;
  date?: string; // one-off
  weekday?: number; // weekly, 0 = Sunday
}

export interface Block {
  id: string;
  examId: string;
  course: string;
  date: string;
  start: number;
  minutes: number;
  status: "planned" | "done";
  pinned?: boolean;
  bought?: boolean; // skipped with points
}

export interface Prefs {
  // When the student can study, in minutes from midnight.
  weekdayStart: number;
  weekdayEnd: number;
  weekendStart: number;
  weekendEnd: number;
  sessionMinutes: number; // longest stretch of study before a break
  breakMinutes: number; // break between stretches
  offWeekdays: number[]; // 0 = Sunday
}

export interface Skip { examId: string; date: string }

export type CardType = "tests" | "today" | "week" | "connect";

export interface Message {
  role: "user" | "assistant";
  text: string;
  card?: CardType;
  replies?: string[];
  controls?: "hours"; // shows the study-hours sliders
  quiz?: { course: string; topic: string }; // shows a short check
}

export interface State {
  exams: Exam[];
  busy: Busy[];
  prefs: Prefs;
  done: Block[];
  pinned: Block[];
  skips: Skip[];
  dismissed: string[]; // imported calendar tests the student removed
  asked: string[]; // questions the coach already asked, so it never repeats one
  grades: Record<string, Grade>; // by course name, so a grade is only asked once
  pending?: { kind: "grade"; course: string } | { kind: "tries"; examId: string } | { kind: "fit" }; // the question waiting for an answer
  points: number;
  passed: string[]; // "class|topic" checks passed
  tried: Record<string, string>; // "class|topic" to the last day it was tried
  streak: { days: number; last?: string };
  messages: Message[];
  events: { at: string; type: string; detail?: unknown }[];
  google?: { token: string; calendarId?: string; sync: boolean };
}

export const defaultState = (): State => ({
  exams: [],
  busy: [],
  // Assume a busy student: 4 PM to 11 PM on school days, most of the day on weekends.
  prefs: { weekdayStart: 16 * 60, weekdayEnd: 23 * 60, weekendStart: 10 * 60, weekendEnd: 23 * 60, sessionMinutes: 60, breakMinutes: 10, offWeekdays: [] },
  done: [],
  pinned: [],
  skips: [],
  dismissed: [],
  asked: [],
  grades: {},
  points: 0,
  passed: [],
  tried: {},
  streak: { days: 0 },
  events: [],
  messages: [{
    role: "assistant",
    text: "Hey! I'm your Headmaster. What are you studying for? Tell me the classes and test dates however you like, or paste them in.",
    replies: ["APUSH test next Friday, Stats quiz Tuesday", "How does this work?"],
  }],
});

/** Fills in study windows for state saved before they existed. */
export function fixPrefs(p: Partial<Prefs> & { latestEnd?: number }): Prefs {
  const d = defaultState().prefs;
  return {
    weekdayStart: p.weekdayStart ?? d.weekdayStart,
    weekdayEnd: p.weekdayEnd ?? p.latestEnd ?? d.weekdayEnd,
    weekendStart: p.weekendStart ?? d.weekendStart,
    weekendEnd: p.weekendEnd ?? p.latestEnd ?? d.weekendEnd,
    sessionMinutes: Math.max(20, Math.min(120, p.sessionMinutes ?? d.sessionMinutes)),
    breakMinutes: p.breakMinutes ?? d.breakMinutes,
    offWeekdays: p.offWeekdays ?? [],
  };
}
