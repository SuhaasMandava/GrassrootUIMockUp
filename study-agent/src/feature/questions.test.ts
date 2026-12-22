import { describe, expect, it } from "vitest";
import { chat } from "./agent";
import { addDays, toDate } from "./dates";
import { makePlan, remaining } from "./planner";
import { applyAnswer, nextQuestion, readGrade } from "./questions";
import { headsUp, weakSpot } from "./service";
import { defaultState, type State } from "./types";

const now = new Date();
const TODAY = toDate(now);
const withExams = (n: number): State => ({
  ...defaultState(),
  exams: ["World History", "Spanish III", "Literature", "Chemistry Honors"].slice(0, n).map((course, i) => ({ id: "e" + i, course, kind: "final" as const, date: addDays(TODAY, 3 + i) })),
});
const never = async () => { throw new Error("AI should not be called"); };
const risk = [{ examId: "e0", course: "World History", date: TODAY, missingMinutes: 90 }];

describe("grade questions", () => {
  it("asks each class grade once, closest test first, and remembers it", () => {
    const s = withExams(2);
    expect(nextQuestion(s, [], now)!.text).toMatch(/grade in World History/);
    applyAnswer(s, "A");
    expect(s.exams[0].grade).toBe("A");
    expect(nextQuestion(s, [], now)!.text).toMatch(/grade in Spanish III/);
    applyAnswer(s, "borderline");
    expect(s.exams[1].grade).toBe("C");
    expect(nextQuestion(s, [], now)).toBeUndefined();
    s.exams.push({ id: "new", course: "World History", kind: "test", date: addDays(TODAY, 9) });
    expect(nextQuestion(s, [], now)).toBeUndefined();
    expect(s.exams.at(-1)!.grade).toBe("A");
  });

  it("gives an A class less time and a borderline class more", () => {
    const exam = withExams(1).exams[0];
    const a = remaining({ ...exam, grade: "A" }, []), b = remaining({ ...exam, grade: "B" }, []), c = remaining({ ...exam, grade: "C" }, []);
    expect(a).toBeLessThan(b);
    expect(c).toBeGreaterThan(b);
    expect(b).toBe(remaining(exam, []));
  });

  it("reads common ways of saying a grade", () => {
    expect(["a", "a-", "high a", "an a", "95"].map(readGrade)).toEqual(["A", "A", "A", "A", "A"]);
    expect(["b+", "low a", "85%"].map(readGrade)).toEqual(["B", "B", "B"]);
    expect(["c or lower", "d", "low b", "72"].map(readGrade)).toEqual(["C", "C", "C", "C"]);
    expect(readGrade("what is the weather")).toBeUndefined();
  });

  it("stops asking after 'Skip grades'", () => {
    const s = withExams(3);
    nextQuestion(s, [], now);
    expect(applyAnswer(s, "Skip grades")).toBeDefined();
    expect(nextQuestion(s, [], now)).toBeUndefined();
  });

  it("asks the next class through chat with no AI call", async () => {
    const s = withExams(2);
    nextQuestion(s, [], now);
    await chat(s, "S", "B", never);
    expect(s.exams[0].grade).toBe("B");
    expect(s.messages.at(-1)!.text).toMatch(/grade in Spanish III/);
  });

  it("drops the waiting question when the student asks something else", async () => {
    const s = withExams(2);
    nextQuestion(s, [], now);
    await chat(s, "S", "show my week", never);
    expect(s.pending).toBeUndefined();
  });
});

describe("SAT history", () => {
  const sat = (): State => ({ ...defaultState(), exams: [{ id: "s", course: "SAT", kind: "test", date: addDays(TODAY, 80), studyUntil: addDays(TODAY, 14), goalHours: 30 }] });

  it("asks about earlier attempts and lowers the goal for a retake", () => {
    const s = sat();
    expect(nextQuestion(s, [], now)!.text).toMatch(/taken the SAT before/);
    applyAnswer(s, "Once before");
    expect(s.exams[0].goalHours).toBe(18);
    expect(nextQuestion(s, [], now)).toBeUndefined();
  });

  it("keeps the goal for a first attempt", () => {
    const s = sat();
    nextQuestion(s, [], now);
    applyAnswer(s, "First time");
    expect(s.exams[0].goalHours).toBe(30);
  });
});

describe("asking for more time", () => {
  const asked = () => ({ ...withExams(1), asked: ["grades"] });

  it("applies the added hour once", () => {
    const s = asked();
    expect(nextQuestion(s, risk, now)!.text).toMatch(/can't fit/);
    applyAnswer(s, "Add 1 hour on weekdays");
    expect(s.prefs.weekdayEnd).toBe(24 * 60);
    expect(s.prefs.weekendEnd).toBe(23 * 60);
    expect(nextQuestion(s, risk, now)).toBeUndefined();
  });

  it("accepts 'keep it as is'", () => {
    const s = asked();
    nextQuestion(s, risk, now);
    expect(applyAnswer(s, "Keep it as is")).toMatch(/keep/i);
    expect(s.prefs.weekdayEnd).toBe(23 * 60);
  });
});

describe("heads-ups and early nights", () => {
  it("mentions a day with two tests once", () => {
    const s = withExams(2);
    s.exams[1].date = s.exams[0].date;
    expect(headsUp(s, now)).toMatch(/2 tests land on/);
    expect(headsUp(s, now)).toBeUndefined();
  });

  it("stops by 9:30 PM the night before a test", () => {
    const s = withExams(4);
    const { blocks } = makePlan(s, new Date(now.getFullYear(), now.getMonth(), now.getDate(), 8, 0));
    for (const e of s.exams) {
      const eve = blocks.filter((b) => b.date === addDays(e.date, -1));
      for (const b of eve) expect(b.start + b.minutes).toBeLessThanOrEqual(21 * 60 + 30);
    }
    expect(blocks.some((b) => b.start + b.minutes > 21 * 60 + 30)).toBe(true);
  });
});

describe("sample course data", () => {
  it("fills in the grade from quiz results and skips the question", () => {
    const s: State = { ...defaultState(), exams: [{ id: "b", course: "AP Biology", kind: "test", date: addDays(TODAY, 5) }] };
    expect(nextQuestion(s, [], now)).toBeUndefined();
    expect(s.exams[0].grade).toBe("C");
    expect(weakSpot(s, now)).toMatch(/74% \(sample Grassroot data\)/);
    expect(weakSpot(s, now)).toBeUndefined();
  });

  it("lets the student's own answer win over the sample data", () => {
    const s: State = { ...defaultState(), grades: { "ap biology": "A" }, exams: [{ id: "b", course: "AP Biology", kind: "test", date: addDays(TODAY, 5) }] };
    nextQuestion(s, [], now);
    expect(s.exams[0].grade).toBe("A");
    expect(weakSpot(s, now)).toBeUndefined();
  });
});
