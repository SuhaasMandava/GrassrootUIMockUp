import { describe, expect, it } from "vitest";
import { runCommand } from "./commands";
import { defaultState } from "./types";

const run = (text: string) => {
  const state = defaultState();
  const result = runCommand(state, text);
  return { result, p: state.prefs };
};

describe("commands handled by code", () => {
  it("sets the study window", () => {
    expect(run("I can only study until 9 PM").p).toMatchObject({ weekdayEnd: 21 * 60, weekendEnd: 21 * 60, weekdayStart: 16 * 60 });
    expect(run("study until 9").p.weekdayEnd).toBe(21 * 60);
    expect(run("I can't study past 10pm").p.weekdayEnd).toBe(22 * 60);
    expect(run("I can study from 5 to 10 on weekdays").p).toMatchObject({ weekdayStart: 17 * 60, weekdayEnd: 22 * 60, weekendStart: 10 * 60 });
    expect(run("study 5:30pm - 9pm on weekends").p).toMatchObject({ weekendStart: 17 * 60 + 30, weekendEnd: 21 * 60, weekdayStart: 16 * 60 });
    expect(run("I can study from 8 am to 6 pm on weekends").p).toMatchObject({ weekendStart: 8 * 60, weekendEnd: 18 * 60 });
    expect(run("I can't study before 5pm").p.weekdayStart).toBe(17 * 60);
  });

  it("sets hours per day from the usual start", () => {
    expect(run("I can study 3 hours a day").p).toMatchObject({ weekdayStart: 16 * 60, weekdayEnd: 19 * 60, weekendEnd: 13 * 60 });
    expect(run("I can study 2 hours on weekdays").p).toMatchObject({ weekdayEnd: 18 * 60, weekendEnd: 23 * 60 });
  });

  it("sets days off and brings them back", () => {
    expect(run("No studying on Sundays").p.offWeekdays).toEqual([0]);
    expect(run("I don't study on fridays or saturdays").p.offWeekdays).toEqual([5, 6]);
    const state = defaultState();
    runCommand(state, "no studying on sundays");
    runCommand(state, "I can study on sundays again");
    expect(state.prefs.offWeekdays).toEqual([]);
  });

  it("sets session length and breaks", () => {
    expect(run("45 minute sessions").p.sessionMinutes).toBe(45);
    expect(run("I want 20 minute breaks").p.breakMinutes).toBe(20);
    const both = run("study 90 minutes at a time with 15 minute breaks").p;
    expect([both.sessionMinutes, both.breakMinutes]).toEqual([90, 15]);
    expect(run("I need longer breaks").p.breakMinutes).toBe(20);
    expect(run("shorter breaks").p.breakMinutes).toBe(5);
  });

  it("adds study time on request", () => {
    expect(run("add 1 hour on weekdays").p.weekdayEnd).toBe(24 * 60);
    expect(run("Add 2 hours on weekends").p).toMatchObject({ weekendEnd: 24 * 60, weekdayEnd: 23 * 60 });
  });

  it("acknowledges the plan without changing anything", () => {
    const { result, p } = run("Looks good");
    expect(result?.changed).toBe(false);
    expect(p).toEqual(defaultState().prefs);
  });

  it("leaves everything else, especially tests and dates, to the AI", () => {
    for (const t of ["APUSH test next Friday, Stats quiz Tuesday", "bio midterm from 3 to 4 on monday", "how does this work?", "my stats final is on thursday", "I have soccer 5 to 7 on tuesdays", "hello"])
      expect(runCommand(defaultState(), t), t).toBeUndefined();
  });
});
