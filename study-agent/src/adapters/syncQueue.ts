// Google Calendar writes take seconds. Do them in the background, a moment after the last change,
// so the student's screen never waits on Google.
import { sync } from "../feature/service";
import { updateState } from "./db";

const timers = new Map<string, ReturnType<typeof setTimeout>>();

export function syncSoon(userId: string, delayMs = 2500) {
  clearTimeout(timers.get(userId));
  timers.set(userId, setTimeout(() => {
    timers.delete(userId);
    updateState(userId, async (state) => { if (state.google?.sync) await sync(state); }).catch((e) => console.error("calendar sync failed", e));
  }, delayMs));
}
