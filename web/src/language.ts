import { wordsIn } from "../../src/pipeline/exercises";

/** The languages that lessons have been tested in. */
export const LANGUAGES = ["Spanish", "German", "Brazilian Portuguese"];

const MIN_LETTERS = 30;

/** The language that text seems to be in, by its English name. Undefined when there is too little to tell. */
export async function detectLanguage(text: string): Promise<string | undefined> {
  if (wordsIn(text).join("").length < MIN_LETTERS) return undefined;
  // Loaded on demand, because its language data is larger than the rest of the app.
  const { franc } = await import("franc");
  const code = franc(text);
  if (code === "und") return undefined;
  // Short Portuguese lyrics are often taken for Galician, which is far rarer.
  if (code === "glg" || code === "por") return "Brazilian Portuguese";
  return new Intl.DisplayNames("en", { type: "language", fallback: "none" }).of(code);
}
