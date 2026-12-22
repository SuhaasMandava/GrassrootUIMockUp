import { getCurrentUser } from "../../../../src/adapters/auth";
import { updateState } from "../../../../src/adapters/db";
import { syncSoon } from "../../../../src/adapters/syncQueue";
import { followUp, CHANGE_REPLIES, clearCalendar, finishBlock, importSummary, importTests, removeExam, skipBlock, spendOnSkip, sync } from "../../../../src/feature/service";
import { toDate } from "../../../../src/feature/dates";
import { gradeQuiz } from "../../../../src/feature/points";
import { defaultState, fixPrefs } from "../../../../src/feature/types";
import { view } from "../../../../src/feature/view";

export async function POST(req: Request) {
  if (!req.headers.get("content-type")?.startsWith("application/json")) return Response.json({ error: "JSON only" }, { status: 415 });
  const { type, id, days, course, topic, answers, ...times } = await req.json();
  const user = await getCurrentUser();
  try {
    return Response.json(await updateState(user.id, async (state) => {
      if (type === "done") await finishBlock(state, id);
      else if (type === "skip") await skipBlock(state, id);
      else if (type === "buySkip") await spendOnSkip(state, id);
      else if (type === "quiz") state.messages.push({ role: "assistant", text: gradeQuiz(state, String(course), String(topic), answers, toDate(new Date())) });
      else if (type === "removeExam") removeExam(state, id);
      else if (type === "import") {
        state.messages.push({ role: "assistant", text: importSummary(await importTests(state, days), days), card: "week", replies: CHANGE_REPLIES, controls: "hours" });
        const next = await followUp(state);
        if (next) state.messages.push({ role: "assistant", ...next });
      }
      else if (type === "hours") {
        const t = (n: unknown, fallback: number) => (Number.isFinite(Number(n)) ? Math.max(0, Math.min(24 * 60, Math.round(Number(n) / 30) * 30)) : fallback);
        const p = (state.prefs = fixPrefs(state.prefs));
        p.weekdayStart = t(times.weekdayStart, p.weekdayStart);
        p.weekdayEnd = Math.max(t(times.weekdayEnd, p.weekdayEnd), p.weekdayStart + 30);
        p.weekendStart = t(times.weekendStart, p.weekendStart);
        p.weekendEnd = Math.max(t(times.weekendEnd, p.weekendEnd), p.weekendStart + 30);
        const n = (v: unknown, lo: number, hi: number, fallback: number) => (Number.isFinite(Number(v)) ? Math.max(lo, Math.min(hi, Math.round(Number(v) / 5) * 5)) : fallback);
        p.sessionMinutes = n(times.sessionMinutes, 20, 120, p.sessionMinutes);
        p.breakMinutes = n(times.breakMinutes, 5, 30, p.breakMinutes);
      }
      else if (type === "clearCalendar") {
        if (!state.google) throw new Error("Google Calendar is not connected");
        const n = await clearCalendar(state);
        state.messages.push({ role: "assistant", text: n ? `Deleted ${n} study session${n === 1 ? "" : "s"} from your Google Calendar. Your plan here is unchanged.` : "There were no study sessions in your Google Calendar." });
      }
      else if (type === "sync") await sync(state);
      else if (type === "disconnect") delete state.google;
      else if (type === "reset") Object.assign(state, defaultState(), { google: state.google && { ...state.google, sync: false } });
      else throw new Error("unknown action");
      if (state.google?.sync && ["done", "skip", "buySkip", "quiz", "removeExam", "reset", "import", "hours"].includes(type)) syncSoon(user.id);
      return view(state);
    }));
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : "failed" }, { status: 400 });
  }
}
