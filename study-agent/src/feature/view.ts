// What the UI is allowed to see (never tokens).
import { googleConfigured } from "../adapters/google";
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
    prefs: fixPrefs(state.prefs),
    atRisk,
    coverage,
    google: { configured: googleConfigured(), connected: !!state.google, sync: !!state.google?.sync },
  };
}

export type View = Awaited<ReturnType<typeof view>>;
