import type { Exercise, ExtractedConcepts, LearningPlan } from "../src/types";

const words = (text: string): string[] => text.toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];
/** Padded so that containment only matches whole words. */
const normalise = (text: string): string => ` ${words(text).join(" ")} `;

const BLANK = /_{2,}/g;
/** Words to choose from, such as "lieb / sind". */
const WORD_CHOICE = /[\p{L}\p{M}]+(?:\s*\/\s*[\p{L}\p{M}]+)+/gu;
const OPTION = /(?:^|[\s(])([A-H])[).:]\s/gi;

function checkMultipleChoice({ prompt, answer }: Exercise): string[] {
  const letters = new Set([...prompt.matchAll(OPTION)].map((match) => match[1].toUpperCase()));
  if (letters.size < 3) return [`multiple choice lists ${letters.size} lettered options`];

  const chosen = answer.trim().match(/^\(?([A-H])(?![\p{L}])/iu)?.[1].toUpperCase();
  return chosen && letters.has(chosen) ? [] : [`answer "${answer}" is not one of the options`];
}

function checkGapFill({ prompt, answer }: Exercise): string[] {
  const blanks = prompt.match(BLANK)?.length ?? 0;
  if (blanks === 0) return ["gap-fill has no blank"];

  const problems: string[] = [];
  const answerWords = words(answer);
  if (blanks > 1 && answerWords.length !== blanks) {
    problems.push(`${blanks} blanks for the ${answerWords.length}-word answer "${answer}"`);
  }
  if (answerWords.length > 0 && normalise(prompt.replace(WORD_CHOICE, " ").replace(BLANK, " ")).includes(normalise(answer))) {
    problems.push(`the prompt gives away the answer "${answer}"`);
  }
  return problems;
}

export function checkExercise(exercise: Exercise): string[] {
  if (exercise.type === "multiple-choice") return checkMultipleChoice(exercise);
  if (exercise.type === "gap-fill") return checkGapFill(exercise);
  return [];
}

/** Lines presented as quotes from the song that the song does not contain. */
export function findInventedLines(concepts: ExtractedConcepts, lyrics: string): string[] {
  const song = normalise(lyrics);
  return [...concepts.vocabulary, ...concepts.grammarPatterns]
    .map((item) => item.exampleLine)
    // A quote may join lines with a slash, skip words with an ellipsis, or add a translation after a dash.
    .filter((line) => line.split(/\s[—–]\s/)[0].split(/\/|…|\.{3}/).some((part) => words(part).length > 0 && !song.includes(normalise(part))));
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
