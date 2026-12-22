// Google Calendar: reads free/busy and event titles (to find tests), writes only to its own "Grassroot Study" calendar.
import { courseData } from "./courses";
import { topicKey } from "../feature/mastery";
import { courseUrl } from "./links";
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { addDays, parseDate, toDate } from "../feature/dates";
import type { Block, Busy, State } from "../feature/types";

const API = "https://www.googleapis.com/calendar/v3";
const SCOPES = "https://www.googleapis.com/auth/calendar.freebusy https://www.googleapis.com/auth/calendar.app.created https://www.googleapis.com/auth/calendar.events.readonly https://www.googleapis.com/auth/calendar.calendarlist.readonly";
export const REDIRECT = "http://localhost:3000/api/scheduler/google/callback";

export const googleConfigured = () => !!(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);

const key = () => createHash("sha256").update(process.env.GOOGLE_CLIENT_SECRET!).digest();

function seal(text: string) {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key(), iv);
  const body = Buffer.concat([c.update(text, "utf8"), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), body]).toString("base64");
}

function open(sealed: string) {
  const b = Buffer.from(sealed, "base64");
  const d = createDecipheriv("aes-256-gcm", key(), b.subarray(0, 12));
  d.setAuthTag(b.subarray(12, 28));
  return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString("utf8");
}

export const authUrl = (state: string) =>
  "https://accounts.google.com/o/oauth2/v2/auth?" + new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID!, redirect_uri: REDIRECT, response_type: "code",
    scope: SCOPES, access_type: "offline", prompt: "consent", state,
  });

async function token(params: Record<string, string>) {
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    body: new URLSearchParams({ client_id: process.env.GOOGLE_CLIENT_ID!, client_secret: process.env.GOOGLE_CLIENT_SECRET!, ...params }),
  });
  if (!res.ok) throw new Error(`Google sign-in failed (${res.status}). Try connecting again.`);
  return res.json() as Promise<{ access_token: string; refresh_token?: string }>;
}

export async function exchangeCode(code: string) {
  const t = await token({ code, grant_type: "authorization_code", redirect_uri: REDIRECT });
  if (!t.refresh_token) throw new Error("Google did not return a refresh token.");
  return seal(t.refresh_token);
}

async function client(state: State) {
  if (!state.google) throw new Error("Google Calendar is not connected.");
  const { access_token } = await token({ refresh_token: open(state.google.token), grant_type: "refresh_token" });
  return async (path: string, method = "GET", body?: unknown) => {
    for (let attempt = 0; ; attempt++) {
      const res = await fetch(API + path, {
        method,
        headers: { Authorization: `Bearer ${access_token}`, "Content-Type": "application/json" },
        body: body ? JSON.stringify(body) : undefined,
      });
      if (res.ok) return res.status === 204 ? undefined : res.json();
      if (method === "DELETE" && (res.status === 404 || res.status === 410)) return undefined; // already gone
      const text = await res.text();
      // Google signals "too fast" with 429, or 403 with a rate-limit reason. Wait and try again.
      if ((res.status === 429 || (res.status === 403 && /rate|quota|limit/i.test(text))) && attempt < 4) {
        await new Promise((r) => setTimeout(r, 500 * 2 ** attempt));
        continue;
      }
      if (res.status === 403 || (res.status === 404 && path.startsWith("/calendars/primary/"))) throw new Error("Google needs a new permission. Open Calendar, disconnect, then connect again.");
      throw new Error(`Google Calendar error ${res.status}`);
    }
  };
}

/** Busy time on the primary calendar for the next 14 days, split per day. */
export async function googleBusy(state: State, now: Date): Promise<Busy[]> {
  const api = await client(state);
  const start = parseDate(toDate(now));
  const end = parseDate(addDays(toDate(now), 14));
  const data = await api("/freeBusy", "POST", { timeMin: start.toISOString(), timeMax: end.toISOString(), items: [{ id: "primary" }] });
  const out: Busy[] = [];
  for (const slot of data.calendars.primary.busy as { start: string; end: string }[]) {
    const from = new Date(slot.start), to = new Date(slot.end);
    for (let date = toDate(from); date <= toDate(to); date = addDays(date, 1)) {
      const midnight = parseDate(date).getTime();
      const s = Math.max(0, Math.round((from.getTime() - midnight) / 60000));
      const e = Math.min(1440, Math.round((to.getTime() - midnight) / 60000));
      // All-day events (birthdays, reminders) show as 24h busy and would wipe out the whole day.
      if (e > s && e - s < 1440) out.push({ id: `g-${date}-${s}`, label: "Busy", date, start: s, end: e });
    }
  }
  return out;
}

/** Titles and dates of upcoming events on the primary calendar. */
export async function googleEvents(state: State, now: Date, days = 180) {
  const api = await client(state);
  const timeMax = parseDate(addDays(toDate(now), days)).toISOString();
  const out: { id: string; title: string; date: string }[] = [];
  let page = "";
  do {
    const data = await api(`/calendars/primary/events?singleEvents=true&orderBy=startTime&maxResults=250&timeMin=${now.toISOString()}&timeMax=${timeMax}${page && `&pageToken=${page}`}`);
    for (const e of data.items as { id: string; summary?: string; start: { date?: string; dateTime?: string } }[]) {
      const date = e.start.date ?? (e.start.dateTime && toDate(new Date(e.start.dateTime)));
      if (e.summary && date) out.push({ id: e.id, title: e.summary, date });
    }
    page = data.nextPageToken ?? "";
  } while (page);
  return out;
}

/** Deletes events a few at a time: much faster than one by one, and gentle on Google's rate limits. */
async function deleteEvents(api: (path: string, method?: string, body?: unknown) => Promise<any>, base: string, ids: string[]) {
  for (let i = 0; i < ids.length; i += 6) await Promise.all(ids.slice(i, i + 6).map((id) => api(`${base}/${id}`, "DELETE")));
}

/** Replaces upcoming events in the study calendar with the current plan. */
export async function writeBlocks(state: State, blocks: Block[], now: Date) {
  const api = await client(state);
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  if (!state.google!.calendarId) {
    // Reuse a study calendar from an earlier connection instead of making a duplicate.
    state.google!.calendarId = (await studyCalendars(api))[0] ?? (await api("/calendars", "POST", { summary: "Grassroot Study", timeZone })).id;
  }
  const base = `/calendars/${encodeURIComponent(state.google!.calendarId!)}/events`;
  let page = "";
  const old: string[] = [];
  do {
    const data = await api(`${base}?maxResults=250&singleEvents=true&timeMin=${now.toISOString()}${page && `&pageToken=${page}`}`);
    old.push(...data.items.map((e: { id: string }) => e.id));
    page = data.nextPageToken ?? "";
  } while (page);
  await deleteEvents(api, base, old);
  const at = (date: string, min: number) => {
    const d = parseDate(date);
    d.setMinutes(min);
    return { dateTime: d.toISOString(), timeZone };
  };
  for (const b of blocks.filter((b) => b.status === "planned")) {
    await api(base, "POST", {
      summary: `Study: ${b.course} (${b.minutes} min)`,
      description: `Continue studying ${b.course} on Grassroot Academy:\n${courseUrl(b.course)}${courseData(b.course) ? `\n\nFocus (sample data): ${courseData(b.course)!.weak.filter((t) => !state.passed.includes(topicKey(b.course, t))).join(", ")}` : ""}`,
      source: { title: `Continue studying ${b.course}`, url: courseUrl(b.course) },
      start: at(b.date, b.start),
      end: at(b.date, b.start + b.minutes),
      reminders: { useDefault: false, overrides: [{ method: "popup", minutes: 10 }] },
    });
  }
}

/** Every calendar this person owns that is named "Grassroot Study". Reconnecting can leave older copies behind. */
async function studyCalendars(api: (path: string, method?: string, body?: unknown) => Promise<any>): Promise<string[]> {
  try {
    const data = await api("/users/me/calendarList?minAccessRole=owner&maxResults=250");
    return data.items.filter((c: { summary?: string }) => c.summary === "Grassroot Study").map((c: { id: string }) => c.id);
  } catch {
    return []; // an older sign-in without the calendar list permission: only the known calendar is cleared
  }
}

/** Deletes every event in every "Grassroot Study" calendar (past and future). Never touches other calendars. Returns how many. */
export async function clearStudyCalendar(state: State) {
  if (!state.google) return 0;
  const api = await client(state);
  const calendars = [...new Set([...(state.google.calendarId ? [state.google.calendarId] : []), ...(await studyCalendars(api))])];
  let total = 0;
  for (const id of calendars) {
    const base = `/calendars/${encodeURIComponent(id)}/events`;
    const ids: string[] = [];
    let page = "";
    do {
      const data = await api(`${base}?maxResults=250&singleEvents=true${page && `&pageToken=${page}`}`);
      ids.push(...data.items.map((e: { id: string }) => e.id));
      page = data.nextPageToken ?? "";
    } while (page);
    await deleteEvents(api, base, ids);
    total += ids.length;
  }
  return total;
}
