import { BLANK, findUnanswerable, normalise, wordsIn } from "../src/pipeline/exercises";
import type { Exercise, LearningPlan } from "../src/types";

/** Words to choose from, such as "lieb / sind". */
const WORD_CHOICE = /[\p{L}\p{M}]+(?:\s*\/\s*[\p{L}\p{M}]+)+/gu;

export function checkExercise(exercise: Exercise): string[] {
  const problems = findUnanswerable(exercise);
  const { type, prompt, answer } = exercise;
  if (type === "gap-fill" && wordsIn(answer).length > 0) {
    const visible = normalise(prompt.replace(WORD_CHOICE, " ").replace(BLANK, " "));
    if (visible.includes(normalise(answer))) problems.push(`the prompt gives away the answer "${answer}"`);
  }
  return problems;
}

export function checkLesson(plan: LearningPlan): string[] {
  return plan.units.flatMap((unit) =>
    unit.exercises.flatMap((exercise) =>
      checkExercise(exercise).map((problem) => `${problem} (${exercise.prompt.slice(0, 60).replace(/\s+/g, " ")})`),
    ),
  );
}
