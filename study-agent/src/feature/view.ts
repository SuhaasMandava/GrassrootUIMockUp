// What the UI is allowed to see (never tokens).
import { googleConfigured } from "../adapters/google";
import { courseData } from "../adapters/courses";
import { courseUrl } from "../adapters/links";
import { QUIZZES } from "../adapters/quizzes";
import { openTopics } from "./mastery";
import { makePlan } from "./planner";
import { withCalendar } from "./service";
import { fixPrefs, type State } from "./types";

export async function view(state: State) {
  const now = new Date();
  const merged = await withCalendar(state, now);
  const { blocks, atRisk, coverage } = makePlan(merged, now);
  return {
    messages: state.messages,
    exams: [...state.exams].sort((a, b) => a.date.localeCompare(b.date)),
    busy: merged.busy,
    blocks,
    links: Object.fromEntries([...new Set(blocks.map((b) => b.course))].map((c) => [c, courseUrl(c)])),
    courses: Object.fromEntries(state.exams.flatMap((e) => { const d = courseData(e.course); return d ? [[e.course, d] as const] : []; })),
    points: state.points,
    streak: state.streak.days,
    passed: state.passed,
    tried: state.tried,
    // Questions for open topics, without the answers.
    quizzes: Object.fromEntries(state.exams.flatMap((e) => openTopics(e.course, state.passed).filter((t) => QUIZZES[t]).map((t) => [t, QUIZZES[t].map(({ q, options }) => ({ q, options }))]))),
    prefs: fixPrefs(state.prefs),
    done: state.done,
    pinned: state.pinned,
    skips: state.skips,
    atRisk,
    coverage,
    google: { configured: googleConfigured(), connected: !!state.google, sync: !!state.google?.sync },
  };
}

export type View = Awaited<ReturnType<typeof view>>;
