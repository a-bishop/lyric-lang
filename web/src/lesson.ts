import { wordsIn } from "../../src/pipeline/exercises";
import type { Exercise, ExtractedConcepts, SongInput } from "../../src/types";

/** Matches names and codes, because lessons made through the API can use either. */
export function languageCode(language: string): "es" | "de" | "pt" | undefined {
  if (/^(es|spanish)/i.test(language)) return "es";
  if (/^(de|german)/i.test(language)) return "de";
  if (/^pt|portuguese/i.test(language)) return "pt";
  return undefined;
}

export interface Note {
  heading: string;
  body: string;
  label: string;
  exampleLine: string;
  /** Which recording belongs to this note. */
  speech: string;
}

export function notesFrom({ vocabulary, grammarPatterns }: ExtractedConcepts): Note[] {
  return [
    ...vocabulary.map(({ term, definition, type, register, exampleLine }, i) => ({
      heading: term,
      body: definition,
      label: [type, register].filter((word) => word !== "standard" && word !== "neutral").join(", "),
      exampleLine,
      speech: `vocabulary/${i}`,
    })),
    ...grammarPatterns.map(({ pattern, explanation, exampleLine }, i) => ({
      heading: pattern,
      body: explanation,
      label: "grammar",
      exampleLine,
      speech: `grammar/${i}`,
    })),
  ];
}

/** Padded so that containment only matches whole words. */
const normalise = (text: string): string => ` ${wordsIn(text).join(" ")} `;

/** Notes whose example is on this line. An example can be part of a line, or several lines split by "/" or a line break. */
export function notesForLine(line: string, notes: Note[]): Note[] {
  const target = normalise(line);
  if (!target.trim()) return [];
  return notes.filter(({ exampleLine }) =>
    exampleLine
      .split(/[\n/]/)
      .map(normalise)
      .some((part) => part.trim() !== "" && (target.includes(part) || (wordsIn(line).length > 1 && part.includes(target)))),
  );
}

export interface Choices {
  question: string;
  options: { letter: string; text: string }[];
}

/** Splits "What is it? A) fish B) water" so the options can be buttons. */
export function parseChoices(prompt: string): Choices | undefined {
  const marks = [...prompt.matchAll(/(?:^|[\s(])([A-H])[).:]\s+/g)];
  const inOrder = marks.every((mark, i) => mark[1] === "ABCDEFGH"[i]);
  if (marks.length < 2 || !inOrder) return undefined;
  return {
    question: prompt.slice(0, marks[0].index).trim(),
    options: marks.map((mark, i) => ({
      letter: mark[1],
      text: prompt.slice(mark.index + mark[0].length, marks[i + 1]?.index).trim(),
    })),
  };
}

/** Lessons made before exercises said so themselves go by the type of exercise. */
export const hasOneAnswer = ({ singleAnswer, type }: Exercise): boolean =>
  type === "multiple-choice" || (singleAnswer ?? type === "gap-fill");

/** The title's translation, if it says anything the title doesn't. */
export function translatedTitle(title: string, { titleTranslation = "" }: ExtractedConcepts): string | undefined {
  return normalise(titleTranslation).trim() && normalise(titleTranslation) !== normalise(title) ? titleTranslation : undefined;
}

/** The link the lesson was made from, or else a search for the song. */
export function listenLink({ songUrl, title, artist }: Pick<SongInput, "songUrl" | "title" | "artist">): { href: string; label: string } {
  if (songUrl) return { href: songUrl, label: `Listen on ${songUrl.includes("spotify") ? "Spotify" : "YouTube"}` };
  const query = [title, artist].filter((part) => part !== "Unknown").join(" ");
  return { href: `https://www.youtube.com/results?${new URLSearchParams({ search_query: query })}`, label: "Find it on YouTube" };
}

/** Where this browser keeps answers that have not been checked. */
export const answersKey = (jobId: string): string => `answers:${jobId}`;
