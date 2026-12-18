// Everything that changes state goes through here, from chat tools and from buttons.
import { clearStudyCalendar, googleBusy, googleEvents, writeBlocks } from "../adapters/google";
import { clock, dayLabel, toDate } from "./dates";
import { detectExams, type Found } from "./detect";
import { nextQuestion } from "./questions";
import { makePlan } from "./planner";
import type { Block, State } from "./types";

export const log = (state: State, type: string, detail?: unknown) => {
  state.events.push({ at: new Date().toISOString(), type, detail });
};

/** State with Google busy time merged in, for planning only. */
export async function withCalendar(state: State, now = new Date()): Promise<State> {
  if (!state.google) return state;
  try {
    return { ...state, busy: [...state.busy, ...(await googleBusy(state, now))] };
  } catch {
    return state;
  }
}

export async function planFor(state: State, now = new Date()) {
  return makePlan(await withCalendar(state, now), now);
}

export async function sync(state: State, now = new Date()) {
  const { blocks } = await planFor(state, now);
  await writeBlocks(state, blocks, now);
  state.google!.sync = true;
  log(state, "calendar_synced", { blocks: blocks.length });
}

/** Removes all study sessions from Google Calendar and stops syncing. */
export async function clearCalendar(state: State) {
  const n = await clearStudyCalendar(state);
  state.google!.sync = false;
  log(state, "calendar_cleared", { events: n });
  return n;
}

const describe = (b: Block) => `${b.course} ${dayLabel(b.date)} at ${clock(b.start)}`;

/** Plain-language list of what moved, so the plan never changes silently. */
export function changes(before: Block[], after: Block[]) {
  const key = (b: Block) => `${b.examId}|${b.date}|${b.start}|${b.minutes}`;
  const old = new Set(before.map(key)), next = new Set(after.map(key));
  return {
    removed: before.filter((b) => !next.has(key(b))).slice(0, 8).map(describe),
    added: after.filter((b) => !old.has(key(b))).slice(0, 8).map(describe),
  };
}

export async function finishBlock(state: State, blockId: string) {
  const block = (await planFor(state)).blocks.find((b) => b.id === blockId && b.status === "planned");
  if (!block || block.date !== toDate(new Date())) return false;
  state.done.push({ ...block, status: "done" });
  state.pinned = state.pinned.filter((b) => b.id !== blockId);
  log(state, "block_done", block);
  return true;
}

export async function skipBlock(state: State, blockId: string) {
  const block = (await planFor(state)).blocks.find((b) => b.id === blockId && b.status === "planned");
  if (!block) return false;
  state.skips.push({ examId: block.examId, date: block.date });
  state.pinned = state.pinned.filter((b) => b.id !== blockId);
  log(state, "block_skipped", block);
  return true;
}

export function removeExam(state: State, examId: string) {
  const found = state.exams.some((e) => e.id === examId);
  state.exams = state.exams.filter((e) => e.id !== examId);
  state.pinned = state.pinned.filter((b) => b.examId !== examId);
  if (found && examId.startsWith("g-")) state.dismissed.push(examId);
  if (found) log(state, "exam_removed", { examId });
  return found;
}

/** Replaces imported tests with the ones found; returns them. Removed ones stay removed. */
export function mergeFound(state: State, found: Found[], now = new Date()) {
  const added: Found[] = [];
  const words = (s: string) => s.toLowerCase().split(/\W+/).filter((w) => w.length > 2);
  // Re-importing replaces earlier imports, so renamed or deleted events don't linger.
  const before = new Map(state.exams.filter((e) => e.id.startsWith("g-")).map((e) => [e.id, e]));
  state.exams = state.exams.filter((e) => !e.id.startsWith("g-"));
  for (const f of found) {
    if (f.date <= toDate(now) || state.dismissed.includes(f.id)) continue;
    // Already typed in by the student under a similar name.
    if (state.exams.some((e) => e.date === f.date && words(e.course).some((w) => words(f.course).includes(w)))) continue;
    state.exams.push({ ...f, readiness: before.get(f.id)?.readiness });
    added.push(f);
  }
  return added;
}
export const MAX_DAYS = 30;
export const clampDays = (n: unknown) => Math.max(1, Math.min(MAX_DAYS, Math.round(Number(n)) || MAX_DAYS));

/** Looks only as far ahead as the student chose, at most a month. */
export async function importTests(state: State, days: unknown = MAX_DAYS, now = new Date()) {
  const added = mergeFound(state, detectExams(await googleEvents(state, now, clampDays(days))), now);
  log(state, "calendar_import", { added: added.length });
  return added;
}

/** Shown after a plan is made: invites the student to adjust it. */
/** The next question the coach should ask, if any (decided by rules, no AI). */
export async function followUp(state: State, now = new Date()) {
  const { atRisk } = await planFor(state, now);
  return nextQuestion(state, atRisk, now);
}

export const ASK_CHANGES = "I planned around 4 PM to 11 PM on school days. Drag the sliders to set the hours you can study, or tell me about days off.";
export const CHANGE_REPLIES = ["Looks good", "No studying on Sundays", "I can only study until 9 PM"];

export const importSummary = (added: Found[], days: unknown = MAX_DAYS) => {
  const window = `the next ${clampDays(days)} days`;
  return added.length
    ? `I found ${added.length} test${added.length === 1 ? "" : "s"} in ${window} and built your study plan. ${ASK_CHANGES}`
    : `I didn't find any tests in ${window}. Events need words like test, quiz, midterm, final or exam.`;
};
