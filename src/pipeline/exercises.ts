import type { Exercise } from "../types";

export const wordsIn = (text: string): string[] => text.toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];

/** Padded so that containment only matches whole words. */
export const normalise = (text: string): string => ` ${wordsIn(text).join(" ")} `;

/** Whether text contains part, ignoring punctuation and capital letters. False when part has no words. */
export const containsWords = (text: string, part: string): boolean =>
  wordsIn(part).length > 0 && normalise(text).includes(normalise(part));

export const BLANK = /_{2,}/g;
const OPTION = /(?:^|[\s(])([A-H])[).:]\s/gi;

/** The option an answer such as "B", "(b) water" or "B. water" picks. */
export const chosenLetter = (answer: string): string | undefined =>
  answer.trim().match(/^\(?([A-H])(?![\p{L}])/iu)?.[1].toUpperCase();

/** Reasons the learner could not answer this exercise as written. */
export function findUnanswerable({ type, prompt, answer }: Exercise): string[] {
  if (type === "multiple-choice") {
    const letters = new Set([...prompt.matchAll(OPTION)].map((match) => match[1].toUpperCase()));
    if (letters.size < 3) return [`multiple choice lists ${letters.size} lettered options`];

    const chosen = chosenLetter(answer);
    return chosen && letters.has(chosen) ? [] : [`answer "${answer}" is not one of the options`];
  }

  if (type === "gap-fill") {
    const blanks = prompt.match(BLANK)?.length ?? 0;
    if (blanks === 0) return ["gap-fill has no blank"];

    const answerWords = wordsIn(answer).length;
    if (blanks > 1 && answerWords !== blanks) return [`${blanks} blanks for the ${answerWords}-word answer "${answer}"`];
  }
  return [];
}

/** Whether a note sets the learner a task, such as "Exercise 2 (gap-fill): Eu ___ sem carro." */
export const containsExercise = (note: string): boolean =>
  /_{2,}|\b(exercise|practice)( \d+)?( \([^)]*\))?\s*[:—–]/i.test(note);
