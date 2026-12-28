import { BLANK, findUnanswerable, wordsIn } from "../src/pipeline/exercises";
import type { Exercise, ExtractedConcepts, LearningPlan } from "../src/types";

/** Padded so that containment only matches whole words. */
const normalise = (text: string): string => ` ${wordsIn(text).join(" ")} `;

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

/** Lines presented as quotes from the song that the song does not contain. */
export function findInventedLines(concepts: ExtractedConcepts, lyrics: string): string[] {
  const song = normalise(lyrics);
  return [...concepts.vocabulary, ...concepts.grammarPatterns]
    .map((item) => item.exampleLine)
    // A quote may join lines with a slash, skip words with an ellipsis, or add a translation after a dash.
    .filter((line) => line.split(/\s[—–]\s/)[0].split(/\/|…|\.{3}/).some((part) => wordsIn(part).length > 0 && !song.includes(normalise(part))));
}

export function checkLesson(concepts: ExtractedConcepts, plan: LearningPlan, lyrics: string): string[] {
  return [
    ...findInventedLines(concepts, lyrics).map((line) => `not in the song: "${line}"`),
    ...plan.units.flatMap((unit) =>
      unit.exercises.flatMap((exercise) =>
        checkExercise(exercise).map((problem) => `${problem} (${exercise.prompt.slice(0, 60).replace(/\s+/g, " ")})`),
      ),
    ),
  ];
}
