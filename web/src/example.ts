import { BLANK, chosenLetter, containsWords, wordsIn } from "../../src/pipeline/exercises";
import type { Exercise, Mark } from "../../src/types";

/** Stands in for a job id. The example is part of the site, so it needs no account and costs nothing. */
export const EXAMPLE_ID = "example";

/** Marks the kinds of exercise the example has: multiple choice, and one blank that one word fits. */
export function markExample({ type, prompt, answer, hint = "" }: Exercise, given: string): Mark {
  const right =
    type === "multiple-choice"
      ? chosenLetter(given) === chosenLetter(answer)
      : wordsIn(given).join(" ") === wordsIn(answer).join(" ") ||
        // The whole sentence with the blank filled in.
        (wordsIn(given).length > 1 && containsWords(prompt.replace(BLANK, answer), given) && containsWords(given, answer));
  return right ? { verdict: "right", correction: "", feedback: "" } : { verdict: "wrong", correction: answer, feedback: hint };
}
