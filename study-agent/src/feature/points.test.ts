import { describe, expect, it } from "vitest";
import { QUIZZES } from "../adapters/quizzes";
import { courseData } from "../adapters/courses";
import { chat } from "./agent";
import { addDays, toDate } from "./dates";
import { makePlan } from "./planner";
import { awardSession, buySkip, gradeQuiz, nextTopic, POINTS } from "./points";
import { defaultState, type State } from "./types";

const TODAY = toDate(new Date());
const state = (): State => ({ ...defaultState(), exams: [{ id: "b", course: "AP Biology", kind: "test", date: addDays(TODAY, 5) }] });
const right = (topic: string) => QUIZZES[topic].map((q) => q.answer);
const wrong = (topic: string) => QUIZZES[topic].map((q) => (q.answer + 1) % 3);
const need = (s: State) => makePlan(s, new Date()).coverage[0].neededMinutes;

describe("study points", () => {
  it("has questions for every sample topic", () => {
    for (const course of ["AP Statistics", "AP Biology", "AP Precalculus", "AP Computer Science A", "Chemistry Honors", "AP Environmental Science", "SAT"])
      for (const topic of courseData(course)!.weak) expect(QUIZZES[topic], topic).toHaveLength(3);
  });

  it("pays for a pass once and cuts study time, to nothing when the class is mastered", () => {
    const s = state();
    const before = need(s);
    gradeQuiz(s, "AP Biology", "Cellular respiration", right("Cellular respiration"), TODAY);
    expect(s.points).toBe(POINTS.pass);
    expect(need(s)).toBeLessThan(before);
    gradeQuiz(s, "AP Biology", "Cellular respiration", right("Cellular respiration"), TODAY);
    expect(s.points).toBe(POINTS.pass);
    expect(gradeQuiz(s, "AP Biology", "Photosynthesis", right("Photosynthesis"), TODAY)).toMatch(/mastered/);
    expect(need(s)).toBe(0);
  });

  it("allows one try a day and keeps a failed topic in the plan", () => {
    const s = state();
    const before = need(s);
    gradeQuiz(s, "AP Biology", "Cellular respiration", wrong("Cellular respiration"), TODAY);
    expect(gradeQuiz(s, "AP Biology", "Cellular respiration", right("Cellular respiration"), TODAY)).toMatch(/tomorrow/);
    expect(s.points).toBe(0);
    expect(need(s)).toBe(before);
    expect(nextTopic(s, "AP Biology", TODAY)).toBe("Photosynthesis");
  });

  it("builds a streak across days off", () => {
    const s = state();
    expect(awardSession(s, "2026-12-09")).toBe(POINTS.session);
    expect(awardSession(s, "2026-12-09")).toBe(POINTS.session);
    expect(awardSession(s, "2026-12-10")).toBe(POINTS.session + POINTS.streak);
    s.prefs.offWeekdays = [5]; // Friday, Dec 11
    expect(awardSession(s, "2026-12-12")).toBe(POINTS.session + POINTS.streak);
    expect(awardSession(s, "2026-12-20")).toBe(POINTS.session);
  });

  it("only lets points buy a skip after a pass", () => {
    const s = state();
    s.points = 60;
    const block = makePlan(s, new Date()).blocks[0];
    expect(buySkip(s, block)).toMatch(/first/);
    gradeQuiz(s, "AP Biology", "Cellular respiration", right("Cellular respiration"), TODAY);
    expect(buySkip(s, block)).toMatch(/Skipped/);
    expect(s.points).toBe(60 + POINTS.pass - POINTS.skip);
  });

  it("starts a check from chat without the AI", async () => {
    const s = state();
    await chat(s, "S", "quiz me on biology", async () => { throw new Error("AI should not be called"); });
    expect(s.messages.at(-1)!.quiz).toEqual({ course: "AP Biology", topic: "Cellular respiration" });
  });
});
