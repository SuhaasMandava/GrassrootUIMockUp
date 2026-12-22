// SAMPLE DATA, not real student records. Grassroot replaces this with the student's course progress.
export interface CourseData {
  unit: string; // the unit the student is on now
  weak: string[]; // topics with the lowest quiz results
  quizAverage: number; // percent
}

const SAMPLE: [RegExp, CourseData][] = [
  [/\bstat/i, { unit: "Unit 5: Sampling Distributions", weak: ["Central limit theorem", "Sampling variability"], quizAverage: 78 }],
  [/\bbio/i, { unit: "Unit 3: Cellular Energetics", weak: ["Cellular respiration", "Photosynthesis"], quizAverage: 74 }],
  [/pre-?calc/i, { unit: "Unit 3: Trigonometry", weak: ["Unit circle", "Trig identities"], quizAverage: 93 }],
  [/computer science|\bcsa\b/i, { unit: "Unit 6: Arrays", weak: ["2D arrays", "Array traversal"], quizAverage: 88 }],
  [/chem/i, { unit: "Unit 4: Reactions", weak: ["Stoichiometry", "Limiting reagents"], quizAverage: 82 }],
  [/environmental/i, { unit: "Unit 4: Earth Systems", weak: ["Soil composition", "Atmosphere layers"], quizAverage: 91 }],
  [/\b(PSAT|SAT)\b/, { unit: "SAT practice", weak: ["Algebra word problems", "Reading inferences"], quizAverage: 80 }],
];

export const courseData = (course: string): CourseData | undefined => SAMPLE.find(([match]) => match.test(course))?.[1];
