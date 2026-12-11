"use client";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { addDays, clock, dayLabel, toDate } from "../dates";
import { busyOn } from "../planner";
import type { CardType } from "../types";
import type { View } from "../view";
import "./study-agent.css";

const COLORS = ["#2f6b4f", "#c2762f", "#3b7ea1", "#8a5fbf", "#c4586a", "#8a9a2f", "#1f8a70"];
const hours = (m: number) => {
  const h = Math.round((m / 60) * 2) / 2;
  return `${h} hour${h === 1 ? "" : "s"}`;
};

const STEP = 30, LOW = 6 * 60, HIGH = 24 * 60;
const at = (m: number) => clock(m % (24 * 60));

function Range({ label, from, to, setFrom, setTo }: { label: string; from: number; to: number; setFrom: (n: number) => void; setTo: (n: number) => void }) {
  const pct = (n: number) => ((n - LOW) / (HIGH - LOW)) * 100;
  return (
    <div className="sa-slide">
      <span>{label}: <b>{at(from)} – {at(to)}</b></span>
      <div className="sa-dual" style={{ ["--a" as string]: pct(from) + "%", ["--b" as string]: pct(to) + "%" }}>
        <input type="range" aria-label={label + " start"} min={LOW} max={HIGH} step={STEP} value={from} onChange={(e) => setFrom(Math.min(+e.target.value, to - STEP))} />
        <input type="range" aria-label={label + " end"} min={LOW} max={HIGH} step={STEP} value={to} onChange={(e) => setTo(Math.max(+e.target.value, from + STEP))} />
      </div>
    </div>
  );
}

function Sliders({ view, act }: { view: View; act: Act }) {
  const p = view.prefs;
  const [wd, setWd] = useState<[number, number]>([p.weekdayStart, p.weekdayEnd]);
  const [we, setWe] = useState<[number, number]>([p.weekendStart, p.weekendEnd]);
  // Update the plan as soon as the handles move (a short pause lets a drag settle).
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    const t = setTimeout(() => act("hours", undefined, undefined, { weekdayStart: wd[0], weekdayEnd: wd[1], weekendStart: we[0], weekendEnd: we[1] }), 150);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wd, we]);
  return (
    <div className="sa-card">
      <Range label="Weekdays" from={wd[0]} to={wd[1]} setFrom={(n) => setWd([n, wd[1]])} setTo={(n) => setWd([wd[0], n])} />
      <Range label="Weekends" from={we[0]} to={we[1]} setFrom={(n) => setWe([n, we[1]])} setTo={(n) => setWe([we[0], n])} />
    </div>
  );
}

type Act = (type: string, id?: string, days?: number, extra?: Record<string, number>) => void;

function Card({ type, view, act, busy, range, setRange }: { type: CardType; view: View; act: Act; busy: boolean; range: number; setRange: (n: number) => void }) {
  const today = toDate(new Date());
  const color = (examId: string) => COLORS[Math.max(0, view.exams.findIndex((e) => e.id === examId)) % COLORS.length];

  if (type === "tests")
    return (
      <div className="sa-card">
        <b>Your tests</b>
        {view.exams.length === 0 && <p className="sa-mut">None yet.</p>}
        {view.exams.map((e) => (
          <div className="sa-row" key={e.id}>
            <i className="sa-dot" style={{ background: color(e.id) }} />
            <div><b>{e.course}</b><div className="sa-mut">{e.kind} · {dayLabel(e.date)}</div></div>
            <button className="sa-ghost" disabled={busy} onClick={() => act("removeExam", e.id)} aria-label={`Remove ${e.course}`}>Remove</button>
          </div>
        ))}
      </div>
    );

  if (type === "connect")
    return (
      <div className="sa-card">
        <b>Google Calendar{view.google.connected && <span className="sa-ok"> · Connected</span>}</b>
        {view.google.connected ? (
          <>
            <div className="sa-seg" role="group" aria-label="How far ahead to look for tests">
              {[7, 14, 30].map((n) => (
                <button key={n} aria-pressed={range === n} onClick={() => setRange(n)}>{n === 7 ? "1 week" : n === 14 ? "2 weeks" : "1 month"}</button>
              ))}
            </div>
            <button className="sa-btn sa-wide" disabled={busy} onClick={() => act("import", undefined, range)}>Find my tests</button>
            <div className="sa-links">
              <button disabled={busy} onClick={() => act("sync")}>{view.google.sync ? "Sync study blocks" : "Add study blocks to calendar"}</button>
              <button disabled={busy} onClick={() => confirm("Delete every Grassroot study session from your Google Calendar?") && act("clearCalendar")}>{busy ? "Working…" : "Delete study blocks"}</button>
              <button disabled={busy} onClick={() => act("disconnect")}>Disconnect</button>
            </div>
          </>
        ) : view.google.configured ? (
          <>
            <p className="sa-mut">I read your event titles to find tests and when you’re busy. I only edit my own study calendar.</p>
            <a className="sa-btn" href="/api/scheduler/google/connect">Connect Google Calendar</a>
          </>
        ) : (
          <p className="sa-mut">Not set up yet: add Google OAuth credentials to .env.local.</p>
        )}
      </div>
    );

  const days = type === "today" ? [today] : [...Array(7)].map((_, i) => addDays(today, i));
  return (
    <div className="sa-card">
      <b>{type === "today" ? "Today" : "Next 7 days"}</b>
      {view.coverage.map((c) => (
        <div className={`sa-risk sa-${c.status}`} key={c.examId}>
          <span><b>{c.course}</b> ({dayLabel(c.date)})<br />Total study estimate: {hours(c.neededMinutes)} · {hours(c.plannedMinutes)} scheduled</span>
          <span className="sa-tag">{c.status === "good" ? "Good" : c.status === "okay" ? "Okay" : "Low"}</span>
        </div>
      ))}
      {days.map((date) => {
        const blocks = view.blocks.filter((b) => b.date === date);
        const busyTimes = busyOn(view.busy, date);
        const exams = view.exams.filter((e) => e.date === date);
        return (
          <div key={date}>
            {type === "week" && <div className="sa-day">{date === today ? "Today" : dayLabel(date)}</div>}
            {exams.map((e) => <div className="sa-exam" key={e.id}>{e.course} {e.kind}</div>)}
            {busyTimes.map((b) => <div className="sa-mut" key={b.id}>{clock(b.start)} – {clock(b.end)} · {b.label}</div>)}
            {blocks.length === 0 && <div className="sa-mut">No study blocks.</div>}
            {blocks.map((b) => (
              <div className={`sa-row ${b.status === "done" ? "sa-done" : ""}`} key={b.id}>
                <i className="sa-dot" style={{ background: color(b.examId) }} />
                <div><b>{b.course}</b><div className="sa-mut">{clock(b.start)} · {b.minutes} min</div></div>
                {b.status === "done" ? <span className="sa-mut sa-end">Done</span> : (
                  <span className="sa-end">
                    {date === today && <button className="sa-btn" disabled={busy} onClick={() => act("done", b.id)}>Done</button>}
                    <button className="sa-ghost" disabled={busy} onClick={() => act("skip", b.id)}>Skip</button>
                  </span>
                )}
              </div>
            ))}
          </div>
        );
      })}
      {type === "week" && view.google.connected && (
        <button className="sa-btn" disabled={busy} onClick={() => act("sync")}>{view.google.sync ? "Sync again" : "Add to Google Calendar"}</button>
      )}
    </div>
  );
}

export function StudyAgent({ apiBase = "/api/scheduler" }: { apiBase?: string }) {
  const [view, setView] = useState<View>();
  const [input, setInput] = useState("");
  const [pending, setPending] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [pinned, setPinned] = useState<CardType>();
  const [range, setRange] = useState(30);
  const end = useRef<HTMLDivElement>(null);

  async function request(path: string, body?: object) {
    setError("");
    try {
      const res = await fetch(apiBase + path, body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : undefined);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setView(data);
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong.");
      return false;
    }
  }

  useEffect(() => { request("/state"); }, []);
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [view?.messages.length, pending, pinned]);

  async function send(text: string) {
    if (busy || !text.trim()) return;
    setBusy(true); setPending(text); setInput(""); setPinned(undefined);
    if (!(await request("/chat", { text }))) setInput(text);
    setPending(undefined); setBusy(false);
  }
  const act: Act = async (type, id, days, extra) => { setBusy(true); await request("/action", { type, id, days, ...extra }); setBusy(false); };

  if (!view) return <div className="sa">{error || "Loading…"}</div>;
  const last = view.messages.at(-1);
  // Cards show live data, so only the newest card of each type is drawn.
  const latest = new Map(view.messages.flatMap((m, i) => (m.card && m.card !== pinned ? [[m.card, i] as const] : [])));

  return (
    <div className="sa">
      <header className="sa-head">
        <div className="sa-brand"><img src="/logo-mark.png" alt="Grassroot" width={30} height={32} /><b>Grassroot Academy: Study Coach</b></div>
        <nav>
          {(["today", "week", "tests", "connect"] as const).map((c) => (
            <button className="sa-ghost" key={c} onClick={() => setPinned(c)}>{c === "connect" ? "Calendar" : c[0].toUpperCase() + c.slice(1)}</button>
          ))}
          <button className="sa-ghost" disabled={busy} onClick={() => confirm("Clear all tests, busy times and chat?") && act("reset")}>Reset</button>
        </nav>
      </header>
      <div className="sa-chat" aria-live="polite">
        {view.messages.map((m, i) => (
          <div key={i} className="sa-turn">
            {m.role === "user" ? <div className="sa-msg sa-me">{m.text}</div> : <div className="sa-bot"><img className="sa-sloth" src="/sloth-avatar.png" alt="" width={36} height={36} /><div className="sa-msg">{m.text}</div></div>}
            {m.controls === "hours" && i === view.messages.map((x) => x.controls).lastIndexOf("hours") && <Sliders view={view} act={act} />}
            {m.card && latest.get(m.card) === i && <Card type={m.card} view={view} act={act} busy={busy} range={range} setRange={setRange} />}
          </div>
        ))}
        {pending && <><div className="sa-msg sa-me">{pending}</div><div className="sa-bot"><img className="sa-sloth" src="/sloth-avatar.png" alt="" width={36} height={36} /><div className="sa-msg sa-mut">Thinking…</div></div></>}
        {pinned && <Card type={pinned} view={view} act={act} busy={busy} range={range} setRange={setRange} />}
        <div ref={end} />
      </div>
      {error && <div className="sa-risk">{error}</div>}
      <div className="sa-replies">
        {(last?.replies?.length ? last.replies : ["What should I do now?", "I'm tired tonight", "Show my week"]).map((r) => (
          <button className="sa-chip" key={r} disabled={busy} onClick={() => send(r)}>{r}</button>
        ))}
      </div>
      <form className="sa-form" onSubmit={(e: FormEvent) => { e.preventDefault(); send(input); }}>
        <textarea rows={1} value={input} onChange={(e) => setInput(e.target.value)} placeholder="Message the Headmaster…" aria-label="Message"
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(input); } }} />
        <button className="sa-btn" disabled={busy || !input.trim()}>Send</button>
      </form>
    </div>
  );
}
