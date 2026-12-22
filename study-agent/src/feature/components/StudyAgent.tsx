"use client";
import { type FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { addDays, clock, dayLabel, daysBetween, toDate } from "../dates";
import { busyOn, makePlan } from "../planner";
import { mastery, openTopics, topicKey } from "../mastery";
import { POINTS } from "../points";
import { defaultState, type CardType, type Prefs } from "../types";
import type { View } from "../view";
import "./study-agent.css";

const COLORS = ["#2f6b4f", "#c2762f", "#3b7ea1", "#8a5fbf", "#c4586a", "#8a9a2f", "#1f8a70"];
const hours = (m: number) => {
  const h = Math.round((m / 60) * 2) / 2;
  return `${h} hour${h === 1 ? "" : "s"}`;
};

const STEP = 30, LOW = 6 * 60, HIGH = 24 * 60;
const span = (m: number) => {
  const h = Math.round((m / 60) * 2) / 2;
  return `${h} ${h === 1 ? "hr" : "hrs"}`;
};
const at = (m: number) => clock(m % (24 * 60));

function Range({ label, from, to, setFrom, setTo }: { label: string; from: number; to: number; setFrom: (n: number) => void; setTo: (n: number) => void }) {
  const pct = (n: number) => ((n - LOW) / (HIGH - LOW)) * 100;
  return (
    <div className="sa-slide">
      <span>{label}: <b>{at(from)} – {at(to)}</b> <span className="sa-hrs">· {span(to - from)}</span></span>
      <div className="sa-dual" style={{ ["--a" as string]: pct(from) + "%", ["--b" as string]: pct(to) + "%" }}>
        <input type="range" aria-label={label + " start"} min={LOW} max={HIGH} step={STEP} value={from} onChange={(e) => setFrom(Math.min(+e.target.value, to - STEP))} />
        <input type="range" aria-label={label + " end"} min={LOW} max={HIGH} step={STEP} value={to} onChange={(e) => setTo(Math.max(+e.target.value, from + STEP))} />
      </div>
    </div>
  );
}

function Single({ label, value, min, max, step, unit, onChange }: { label: string; value: number; min: number; max: number; step: number; unit: string; onChange: (n: number) => void }) {
  return (
    <label className="sa-slide">
      <span>{label}: <b>{value} {unit}</b></span>
      <input className="sa-one" type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(+e.target.value)} />
    </label>
  );
}

/** Changes show in the plan at once; the parent saves them a moment later. */
function Sliders({ prefs, onChange }: { prefs: Prefs; onChange: (p: Prefs) => void }) {
  const set = (patch: Partial<Prefs>) => onChange({ ...prefs, ...patch });
  return (
    <div className="sa-card">
      <Range label="Weekdays" from={prefs.weekdayStart} to={prefs.weekdayEnd} setFrom={(n) => set({ weekdayStart: n })} setTo={(n) => set({ weekdayEnd: n })} />
      <Range label="Weekends" from={prefs.weekendStart} to={prefs.weekendEnd} setFrom={(n) => set({ weekendStart: n })} setTo={(n) => set({ weekendEnd: n })} />
      <Single label="Study stretch" value={prefs.sessionMinutes} min={20} max={120} step={5} unit="min" onChange={(n) => set({ sessionMinutes: n })} />
      <Single label="Break (longer after hard stretches)" value={prefs.breakMinutes} min={5} max={30} step={5} unit="min" onChange={(n) => set({ breakMinutes: n })} />
    </div>
  );
}

type Act = (type: string, id?: string, days?: number, extra?: Record<string, unknown>) => void;

/** Three sample questions. The server holds the answers and marks them. */
function Quiz({ quiz, view, act, busy }: { quiz: { course: string; topic: string }; view: View; act: Act; busy: boolean }) {
  const [picked, setPicked] = useState<number[]>([]);
  const key = topicKey(quiz.course, quiz.topic);
  const questions = view.quizzes[quiz.topic];
  if (!questions || view.passed.includes(key) || view.tried[key] === toDate(new Date())) return <div className="sa-mut">Check answered.</div>;
  return (
    <div className="sa-card">
      <b>{quiz.topic}</b>
      {questions.map((q, i) => (
        <fieldset className="sa-quiz" key={q.q}>
          <legend>{q.q}</legend>
          {q.options.map((o, j) => (
            <button className="sa-chip" key={o} aria-pressed={picked[i] === j} onClick={() => setPicked((p) => Object.assign([...p], { [i]: j }))}>{o}</button>
          ))}
        </fieldset>
      ))}
      <button className="sa-btn sa-wide" disabled={busy || questions.some((_, i) => picked[i] === undefined)} onClick={() => act("quiz", undefined, undefined, { ...quiz, answers: picked })}>Check my answers</button>
    </div>
  );
}

/** What the planner chose: the range of study stretches and of breaks between them (gaps for busy time are left out). */
function rhythm(blocks: { date: string; start: number; minutes: number; status: string }[]) {
  const planned = blocks.filter((b) => b.status === "planned").sort((a, b) => a.date.localeCompare(b.date) || a.start - b.start);
  const lengths = planned.map((b) => b.minutes);
  const breaks = planned.flatMap((b, i) => (planned[i - 1]?.date === b.date ? [b.start - (planned[i - 1].start + planned[i - 1].minutes)] : [])).filter((g) => g >= 5 && g <= 45);
  const range = (n: number[]) => (n.length ? (Math.min(...n) === Math.max(...n) ? `${Math.min(...n)}` : `${Math.min(...n)}–${Math.max(...n)}`) : "");
  return lengths.length ? { stretch: range(lengths), rest: range(breaks) } : undefined;
}

/** Asks "are you sure?" on the button itself, since some browsers block confirm() popups. */
function ConfirmButton({ label, confirmLabel, className, disabled, onConfirm }: { label: string; confirmLabel: string; className?: string; disabled: boolean; onConfirm: () => void }) {
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return;
    const t = setTimeout(() => setArmed(false), 4000);
    return () => clearTimeout(t);
  }, [armed]);
  return (
    <button className={className} disabled={disabled} onClick={() => { setArmed(!armed); if (armed) onConfirm(); }}>{armed ? confirmLabel : label}</button>
  );
}

function Card({ type, view, act, busy, range, setRange, say }: { type: CardType; view: View; act: Act; busy: boolean; range: number; setRange: (n: number) => void; say: (text: string) => void }) {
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
            <div><b>{e.course}</b><div className="sa-mut">{e.kind} · {dayLabel(e.date)}{e.grade ? ` · grade ${e.grade}` : ""}{e.studyUntil ? ` · study ${e.studyFrom ? dayLabel(e.studyFrom) + " to " : "until "}${dayLabel(e.studyUntil)}` : ""}</div></div>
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
              <ConfirmButton label={busy ? "Working…" : "Delete study blocks"} confirmLabel="Click again to delete all" disabled={busy} onConfirm={() => act("clearCalendar")} />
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

  // The week card covers 7 days, or longer when a study period (like winter break) runs past that.
  const lastPlanned = view.blocks.reduce((m, b) => (b.date > m ? b.date : m), today);
  const span = Math.min(60, Math.max(7, daysBetween(today, lastPlanned) + 1));
  const days = type === "today" ? [today] : [...Array(span)].map((_, i) => addDays(today, i));
  // Rotate through the weak topics, one per sitting.
  const focus = (b: { id: string; course: string }) => {
    const open = openTopics(b.course, view.passed);
    const weak = open.length ? open : view.courses[b.course].weak;
    return weak[Math.max(0, view.blocks.filter((x) => x.course === b.course).findIndex((x) => x.id === b.id)) % weak.length];
  };
  const rh = rhythm(view.blocks.filter((b) => days.includes(b.date)));
  return (
    <div className="sa-card">
      <b>{type === "today" ? "Today" : span > 7 ? `Plan through ${dayLabel(addDays(today, span - 1))}` : "Next 7 days"}</b>
      {days.some((d) => view.blocks.some((b) => b.date === d && view.courses[b.course])) && <p className="sa-mut">Units and topics are sample Grassroot data.</p>}
      {rh && <p className="sa-rhythm">Study stretches: <b>{rh.stretch} min</b>{rh.rest && <> · Breaks: <b>{rh.rest} min</b></>}</p>}

      {view.coverage.map((c) => (
        <div className={`sa-risk sa-${c.status}`} key={c.examId}>
          <span><b>{c.course}</b> ({dayLabel(c.date)})<br />Total study estimate: {hours(c.neededMinutes)} · {hours(c.plannedMinutes)} scheduled</span>
          <span className="sa-tag">{c.status === "good" ? "Good" : c.status === "okay" ? "Okay" : "Low"}</span>
          {view.courses[c.course] && (
            <span className="sa-mastery">
              <progress max={1} value={mastery(c.course, view.passed)} aria-label={`${c.course} mastery`} />
              {Math.round(mastery(c.course, view.passed) * 100)}% mastered
              {openTopics(c.course, view.passed).length > 0 && <button className="sa-ghost" disabled={busy} onClick={() => say(`Quiz me on ${c.course}`)}>Quiz me</button>}
            </span>
          )}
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
                <div><b>{b.course}</b><div className="sa-mut">{clock(b.start)} · {b.minutes} min</div>{view.courses[b.course] && <div className="sa-mut">{view.courses[b.course].unit} · focus: {focus(b)}</div>}</div>
                {b.status === "done" ? <span className="sa-mut sa-end">{b.bought ? "Skipped with points" : "Done"}</span> : (
                  <span className="sa-end">
                    <a className="sa-start" href={view.links[b.course]} target="_blank" rel="noopener noreferrer">Start now</a>
                    {date === today && <button className="sa-btn" disabled={busy} onClick={() => act("done", b.id)}>Done</button>}
                    <button className="sa-ghost" disabled={busy} onClick={() => act("skip", b.id)}>Skip</button>
                    {view.points >= POINTS.skip && mastery(b.course, view.passed) > 0 && <button className="sa-ghost" disabled={busy} onClick={() => act("buySkip", b.id)}>Skip for {POINTS.skip} pts</button>}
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
  const [raw, setView] = useState<View>();
  const [draft, setDraft] = useState<Prefs>(); // slider changes not saved yet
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

  // The planner is plain code, so the plan is rebuilt here the instant a slider moves. The server copy follows.
  const view = useMemo(() => {
    if (!raw) return undefined;
    const prefs = draft ?? raw.prefs;
    const plan = makePlan({ ...defaultState(), exams: raw.exams, busy: raw.busy, done: raw.done, pinned: raw.pinned, skips: raw.skips, passed: raw.passed, prefs }, new Date());
    return { ...raw, prefs, blocks: plan.blocks, coverage: plan.coverage, atRisk: plan.atRisk };
  }, [raw, draft]);

  const saved = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (!draft) return;
    const body = JSON.stringify(draft);
    if (body === saved.current) return;
    const t = setTimeout(async () => {
      saved.current = body;
      await request("/action", { type: "hours", ...draft });
    }, 250);
    return () => clearTimeout(t);
  }, [draft]);
  useEffect(() => {
    if (draft && raw && JSON.stringify(raw.prefs) === JSON.stringify(draft)) setDraft(undefined);
  }, [raw, draft]);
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
        <span className="sa-points" title="Study points and streak">{view.points} pts · {view.streak}-day streak</span>
        <nav>
          {(["today", "week", "tests", "connect"] as const).map((c) => (
            <button className="sa-ghost" key={c} onClick={() => setPinned(c)}>{c === "connect" ? "Calendar" : c[0].toUpperCase() + c.slice(1)}</button>
          ))}
          <ConfirmButton className="sa-ghost" label="Reset" confirmLabel="Click again to reset" disabled={busy} onConfirm={() => { setPinned(undefined); setDraft(undefined); act("reset"); }} />
        </nav>
      </header>
      <div className="sa-chat" aria-live="polite">
        {view.messages.map((m, i) => (
          <div key={i} className="sa-turn">
            {m.role === "user" ? <div className="sa-msg sa-me">{m.text}</div> : <div className="sa-bot"><img className="sa-sloth" src="/sloth-avatar.png" alt="" width={36} height={36} /><div className="sa-msg">{m.text}</div></div>}
            {m.controls === "hours" && i === view.messages.map((x) => x.controls).lastIndexOf("hours") && <Sliders prefs={view.prefs} onChange={setDraft} />}
            {m.quiz && <Quiz quiz={m.quiz} view={view} act={act} busy={busy} />}
            {m.card && latest.get(m.card) === i && <Card type={m.card} view={view} act={act} busy={busy} range={range} setRange={setRange} say={send} />}
          </div>
        ))}
        {pending && <><div className="sa-msg sa-me">{pending}</div><div className="sa-bot"><img className="sa-sloth" src="/sloth-avatar.png" alt="" width={36} height={36} /><div className="sa-msg sa-mut">Thinking…</div></div></>}
        {pinned && <Card type={pinned} view={view} act={act} busy={busy} range={range} setRange={setRange} say={send} />}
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
