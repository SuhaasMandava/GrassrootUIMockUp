import { describe, expect, it } from "vitest";
import type { LlmMessage } from "../adapters/llm";
import { chat, runTool } from "./agent";
import { addDays, toDate } from "./dates";
import { defaultState } from "./types";

const future = addDays(toDate(new Date()), 6);
const call = (name: string, args: object): LlmMessage => ({
  role: "assistant", content: null,
  tool_calls: [{ id: "1", type: "function", function: { name, arguments: JSON.stringify(args) } }],
});

describe("chat", () => {
  it("runs tools and replies with a card", async () => {
    const state = defaultState();
    const script = [call("add_exam", { course: "APUSH", date: future, kind: "test" }), { role: "assistant" as const, content: "Saved." }];
    await chat(state, "S", "apush test", async () => script.shift()!);
    expect(state.exams).toHaveLength(1);
    expect(state.messages.at(-2)).toMatchObject({ text: "Saved.", card: "week" });
    expect(state.messages.at(-1)!.text).toMatch(/grade in APUSH/); // the coach asks next
  });

  it("rejects bad tool input", async () => {
    const state = defaultState();
    expect(await runTool(state, "add_exam", { course: "X", date: "2020-01-01", kind: "test" }, {})).toHaveProperty("error");
    expect(await runTool(state, "add_busy", { label: "x", start: "20:00", end: "19:00", weekday: 1 }, {})).toHaveProperty("error");
    expect(state.exams.length + state.busy.length).toBe(0);
  });

  it("moves a date that already passed this year to next year", async () => {
    const state = defaultState();
    const year = new Date().getFullYear();
    if (toDate(new Date()) === `${year}-01-01`) return;
    await runTool(state, "add_exam", { course: "Stats", date: `${year}-01-01`, kind: "test" }, {});
    expect(state.exams[0].date).toBe(`${year + 1}-01-01`);
  });

  it("resolves a named weekday itself", async () => {
    const state = defaultState();
    await runTool(state, "add_exam", { course: "Stats", day: "Monday", kind: "quiz" }, {});
    expect(new Date(`${state.exams[0].date}T12:00`).getDay()).toBe(1);
    expect(state.exams[0].date > toDate(new Date())).toBe(true);
  });

  it("says so when a save failed", async () => {
    const state = defaultState();
    const script = [call("add_exam", { course: "Bio", date: "2020-01-01", kind: "test" }), { role: "assistant" as const, content: "Saved." }];
    await chat(state, "S", "bio", async () => script.shift()!);
    expect(state.messages.at(-1)!.text).toContain("Not saved (bio)");
  });

  it("turns a show call written as text into buttons", async () => {
    const state = defaultState();
    await chat(state, "S", "hi", async () => ({ role: "assistant", content: 'How long?\n\n{\n "card": "tests",\n "replies": ["60 min"]\n}' }));
    expect(state.messages.at(-1)).toMatchObject({ text: "How long?", card: "tests", replies: ["60 min"] });
  });

  it("answers common requests without the AI", async () => {
    const state = defaultState();
    await chat(state, "S", "Show my week", async () => { throw new Error("should not be called"); });
    expect(state.messages.at(-1)).toMatchObject({ card: "week" });
  });

  it("answers when the model is down", async () => {
    const state = defaultState();
    await chat(state, "S", "hi", async () => { throw new Error("down"); });
    expect(state.messages.at(-1)!.text).toContain("couldn't reach the AI");
  });

  it("handles settings and common requests without the AI", async () => {
    const state = defaultState();
    const never = async () => { throw new Error("AI should not be called"); };
    await chat(state, "S", "I can only study until 9 PM", never);
    expect(state.prefs).toMatchObject({ weekdayEnd: 21 * 60 });
    expect(state.messages.at(-1)).toMatchObject({ card: "week", controls: "hours" });
    await chat(state, "S", "no studying on sundays", never);
    expect(state.prefs.offWeekdays).toEqual([0]);
    await chat(state, "S", "15 minute breaks", never);
    expect(state.prefs.breakMinutes).toBe(15);
    await chat(state, "S", "find my tests in 2 weeks", never);
    expect(state.messages.at(-1)?.card).toBe("connect"); // not connected yet
  });
});
