// SAMPLE QUESTIONS, not Grassroot content. Grassroot replaces these with questions from each lesson.
// Topic names match the weak topics in courses.ts.
export interface Question { q: string; options: string[]; answer: number }

const make = (q: string, answer: number, ...options: string[]): Question => ({ q, options, answer });

export const QUIZZES: Record<string, Question[]> = {
  "Central limit theorem": [
    make("The central limit theorem describes the shape of the sampling distribution of the…", 1, "Population", "Sample mean", "Single observation"),
    make("As sample size grows, that distribution becomes closer to…", 0, "Normal", "Uniform", "Skewed"),
    make("A common rule of thumb says the sample is large enough at n ≥", 2, "5", "10", "30"),
  ],
  "Sampling variability": [
    make("Increasing the sample size makes the standard error…", 1, "Larger", "Smaller", "Unchanged"),
    make("The standard error of the mean is σ divided by…", 2, "n", "n²", "√n"),
    make("Two random samples from one population usually have…", 0, "Different means", "Identical means", "No mean"),
  ],
  "Cellular respiration": [
    make("Where does glycolysis happen?", 2, "Nucleus", "Mitochondrial matrix", "Cytoplasm"),
    make("The final electron acceptor in the electron transport chain is…", 0, "Oxygen", "Carbon dioxide", "Glucose"),
    make("Most ATP is made during…", 1, "Glycolysis", "Oxidative phosphorylation", "The Krebs cycle"),
  ],
  "Photosynthesis": [
    make("The light reactions happen in the…", 0, "Thylakoid membranes", "Stroma", "Cytoplasm"),
    make("The oxygen released comes from…", 2, "Carbon dioxide", "Glucose", "Water"),
    make("The Calvin cycle mainly produces…", 1, "Oxygen", "G3P, used to build sugar", "Water"),
  ],
  "Unit circle": [
    make("sin(π/2) equals…", 1, "0", "1", "-1"),
    make("cos(π) equals…", 2, "1", "0", "-1"),
    make("The point at 45° is…", 0, "(√2/2, √2/2)", "(1/2, √3/2)", "(1, 1)"),
  ],
  "Trig identities": [
    make("sin²x + cos²x equals…", 0, "1", "0", "2"),
    make("tan x equals…", 1, "cos x / sin x", "sin x / cos x", "1 / sin x"),
    make("sin 2x equals…", 2, "2 sin x", "cos² x", "2 sin x cos x"),
  ],
  "2D arrays": [
    make("In Java, the number of rows in int[][] g is…", 0, "g.length", "g[0].length", "g.size()"),
    make("new int[3][4] holds how many values?", 2, "7", "3", "12"),
    make("The first element is…", 1, "g[1][1]", "g[0][0]", "g.first()"),
  ],
  "Array traversal": [
    make("The last valid index of array a is…", 1, "a.length", "a.length - 1", "a.length + 1"),
    make("An enhanced for loop can…", 0, "Read each element", "Change the array length", "Skip to any index"),
    make("Going one past the end causes…", 2, "A compile error", "A zero", "An out-of-bounds exception"),
  ],
  "Stoichiometry": [
    make("2H₂ + O₂ → 2H₂O. Moles of water from 2 mol O₂?", 2, "1", "2", "4"),
    make("Mole ratios come from the…", 0, "Balanced equation", "Molar mass", "Density"),
    make("Grams to moles: divide by…", 1, "Avogadro's number", "Molar mass", "Volume"),
  ],
  "Limiting reagents": [
    make("The limiting reagent is the one that…", 0, "Runs out first", "Has the most mass", "Is left over"),
    make("2H₂ + O₂: with 2 mol H₂ and 2 mol O₂, the limit is…", 1, "O₂", "H₂", "Neither"),
    make("The amount of product depends on the…", 2, "Excess reagent", "Catalyst", "Limiting reagent"),
  ],
  "Soil composition": [
    make("The top organic soil layer is the…", 0, "O horizon", "C horizon", "R horizon"),
    make("Which particle is smallest?", 2, "Sand", "Silt", "Clay"),
    make("A mix of sand, silt and clay is called…", 1, "Humus", "Loam", "Bedrock"),
  ],
  "Atmosphere layers": [
    make("We live in the…", 1, "Stratosphere", "Troposphere", "Mesosphere"),
    make("The ozone layer is mainly in the…", 0, "Stratosphere", "Troposphere", "Thermosphere"),
    make("The most common gas in air is…", 2, "Oxygen", "Carbon dioxide", "Nitrogen"),
  ],
  "Algebra word problems": [
    make("A $40 item is 25% off. New price?", 1, "$15", "$30", "$35"),
    make("3x + 5 = 20. x = ?", 0, "5", "8", "15"),
    make("\"Five less than twice n\" is…", 2, "5 - 2n", "2(n - 5)", "2n - 5"),
  ],
  "Reading inferences": [
    make("A good inference must be…", 0, "Supported by the text", "Your opinion", "Stated word for word"),
    make("\"She grabbed an umbrella on the way out.\" Most likely…", 1, "It is night", "Rain is expected", "She is late"),
    make("An answer with \"always\" or \"never\" is often…", 2, "Correct", "The main idea", "Too strong"),
  ],
};
