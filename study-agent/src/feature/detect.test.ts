import { describe, expect, it } from "vitest";
import { detectExams } from "./detect";

const run = (title: string) => detectExams([{ id: "1", title, date: "2027-01-12" }])[0];

describe("detectExams", () => {
  it("reads course and kind", () => {
    expect(run("Bio Midterm")).toMatchObject({ course: "Bio", kind: "final" });
    expect(run("APUSH Unit 4 Test")).toMatchObject({ course: "APUSH Unit 4", kind: "test" });
    expect(run("Stats quiz")).toMatchObject({ course: "Stats", kind: "quiz" });
    expect(run("AP Chemistry Exam")).toMatchObject({ course: "AP Chemistry", kind: "ap" });
    expect(run("Chem final")).toMatchObject({ course: "Chem", kind: "final" });
  });

  it("catches plurals, other wording and standardized tests", () => {
    for (const t of ["Midterms", "Spanish quizzes", "Math quizez", "Chem exams", "Unit tests", "English assessment", "SAT", "Practice quiz", "Review quiz"])
      expect(run(t), t).toBeDefined();
  });

  it("merges the parts of one test into a single test on the first day", () => {
    const ev = (id: string, title: string, date: string) => ({ id, title, date });
    const found = detectExams([
      ev("1", "AP Precalculus: Midterm Exam - Free Response", "2026-12-14"),
      ev("2", "AP Precalculus: Midterm Exam - Free Response", "2026-12-14"),
      ev("3", "AP Precalculus: Midterm Multiple Choice", "2026-12-15"),
      ev("4", "AP Stats: FRQ Test over all units", "2026-12-11"),
      ev("5", "AP Statistics Exam", "2027-05-06"),
    ]);
    expect(found.map((f) => [f.course, f.kind, f.date])).toEqual([
      ["AP Stats", "test", "2026-12-11"],
      ["AP Precalculus", "final", "2026-12-14"],
      ["AP Statistics", "ap", "2027-05-06"],
    ]);
    expect(found[1].topics).toContain("Multiple Choice");
  });

    it("ignores things that are not school tests", () => {
    for (const t of ["Soccer practice", "Test drive", "Eye exam", "Study for Bio test", "Final fantasy night", "Latest news", "Sat brunch", "SAT prep", "act two rehearsal"])
      expect(run(t)).toBeUndefined();
  });
});
