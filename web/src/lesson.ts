import { containsWords, normalise, wordsIn } from "../../src/pipeline/exercises";
import type { Exercise, SongInput, StoredConcepts, WordMeaning } from "../../src/types";

/** Matches names and codes, because lessons made through the API can use either. */
export function languageCode(language: string): "es" | "de" | "pt" | undefined {
  if (/^(es|spanish)/i.test(language)) return "es";
  if (/^(de|german)/i.test(language)) return "de";
  if (/^pt|portuguese/i.test(language)) return "pt";
  return undefined;
}

export interface Note {
  heading: string;
  /** Empty in lessons made before notes were about phrases. */
  meaning: string;
  body: string;
  label: string;
  words: WordMeaning[];
  /** The part of the song it explains. */
  quote: string;
  /** Which recording belongs to this note. */
  speech: string;
}

const labelFor = (...words: string[]): string => words.filter((word) => word !== "standard" && word !== "neutral").join(", ");

export function notesFrom(concepts: StoredConcepts): Note[] {
  if ("phrases" in concepts) {
    return concepts.phrases.map(({ phrase, meaning, explanation, words, type, register }, i) => ({
      heading: phrase,
      meaning,
      body: explanation,
      label: labelFor(type, register),
      words,
      quote: phrase,
      speech: `phrase/${i}`,
    }));
  }
  return [
    ...concepts.vocabulary.map(({ term, definition, type, register, exampleLine }, i) => ({
      heading: term,
      meaning: "",
      body: definition,
      label: labelFor(type, register),
      words: [],
      quote: exampleLine,
      speech: `vocabulary/${i}`,
    })),
    ...concepts.grammarPatterns.map(({ pattern, explanation, exampleLine }, i) => ({
      heading: pattern,
      meaning: "",
      body: explanation,
      label: "grammar",
      words: [],
      quote: exampleLine,
      speech: `grammar/${i}`,
    })),
  ];
}

/** Notes whose quote is on this line. A quote can be part of a line, or several lines split by "/" or a line break. */
export function notesForLine(line: string, notes: Note[]): Note[] {
  return notes.filter(({ quote }) =>
    quote.split(/[\n/]/).some((part) => containsWords(line, part) || (wordsIn(line).length > 1 && containsWords(part, line))),
  );
}

export interface LineHelp {
  text: string;
  notes: Note[];
  translation: string;
  /** One of the notes covers the whole line, so its meaning is the translation. */
  noteTranslates: boolean;
  /** Words of the line that its notes leave unexplained. */
  words: WordMeaning[];
}

/** Everything the lesson says about each line of the lyrics. */
export function explainLines(lyrics: string, concepts?: StoredConcepts): LineHelp[] {
  const notes = concepts ? notesFrom(concepts) : [];
  const translations = new Map((concepts && "lines" in concepts ? concepts.lines : undefined)?.map((line) => [line.line, line]));
  return lyrics.split("\n").map((text) => {
    const lineNotes = notesForLine(text, notes);
    const { translation = "", words = [] } = translations.get(text.trim()) ?? {};
    return {
      text,
      notes: lineNotes,
      translation,
      noteTranslates: lineNotes.some(({ quote, meaning }) => meaning !== "" && containsWords(quote, text)),
      words: words.filter(({ word }) => !lineNotes.some(({ words, quote }) => words.length > 0 && containsWords(quote, word))),
    };
  });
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
export function translatedTitle(title: string, { titleTranslation = "" }: StoredConcepts): string | undefined {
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
