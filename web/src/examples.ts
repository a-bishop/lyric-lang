import { BLANK, chosenLetter, containsWords, wordsIn } from "../../src/pipeline/exercises";
import type { Exercise, Mark } from "../../src/types";
import type { Lesson } from "./api";

/** Lessons that are part of the site, so they need no account and cost nothing. One for each language in LANGUAGES. */
export const EXAMPLES = [
  // taste is the first of the two lines that the home page shows.
  { id: "example-es", language: "Spanish", origin: "a Mexican folk song", load: () => import("./examples/es.json"), taste: 2 },
  { id: "example-de", language: "German", origin: "a German folk song", load: () => import("./examples/de.json"), taste: 0 },
  { id: "example-pt", language: "Brazilian Portuguese", origin: "a Brazilian folk song", load: () => import("./examples/pt.json"), taste: 0 },
];

/** Undefined for the id of a real lesson. */
export const findExample = (jobId: string) => EXAMPLES.find(({ id }) => id === jobId);

export type ExampleLesson = Lesson & { status: "complete" };

export const loadExample = async ({ load }: (typeof EXAMPLES)[number]): Promise<ExampleLesson> =>
  structuredClone((await load()).default) as ExampleLesson;

/** Where the recording for a note such as "phrase/2" is. */
export const exampleSpeechUrl = (jobId: string, note: string): string => `/${jobId.replace("-", "/")}-${note.replace("/", "-")}.wav`;

/** Marks the kinds of exercise the examples have: multiple choice, and one blank that one word fits. */
export function markExample({ type, prompt, answer, hint = "" }: Exercise, given: string): Mark {
  const right =
    type === "multiple-choice"
      ? chosenLetter(given) === chosenLetter(answer)
      : wordsIn(given).join(" ") === wordsIn(answer).join(" ") ||
        // The whole sentence with the blank filled in.
        (wordsIn(given).length > 1 && containsWords(prompt.replace(BLANK, answer), given) && containsWords(given, answer));
  return right ? { verdict: "right", correction: "", feedback: "" } : { verdict: "wrong", correction: answer, feedback: hint };
}
