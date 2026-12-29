import { describe, expect, it } from "vitest";
import { hasOneAnswer, listenLink, notesForLine, parseChoices, translatedTitle, type Note } from "../web/src/lesson";

const note = (exampleLine: string): Note => ({ heading: "", body: "", label: "", exampleLine, speech: "" });

describe("notesForLine", () => {
  it.each([
    ["a whole line", "A canoa virou", "a canoa virou,"],
    ["part of the line", "não soube remar", "que não soube remar."],
    ["one of several quoted lines", "Grün sind alle / meine Kleider", "meine Kleider"],
  ])("finds a note quoting %s", (_, example, line) => {
    expect(notesForLine(line, [note(example)])).toHaveLength(1);
  });

  it.each([
    ["part of a word", "mar", "que não soube remar"],
    ["a one-word line inside a longer quote", "o fundo do mar", "mar"],
    ["a blank line", "o fundo do mar", ""],
    ["an empty quote", "", "o fundo do mar"],
  ])("ignores %s", (_, example, line) => {
    expect(notesForLine(line, [note(example)])).toEqual([]);
  });
});

describe("translatedTitle", () => {
  const translate = (title: string, titleTranslation?: string) =>
    translatedTitle(title, { titleTranslation, level: "A1", vocabulary: [], grammarPatterns: [], culturalNotes: [] });

  it("shows a translation", () => {
    expect(translate("Peixe Vivo", "Live Fish")).toBe("Live Fish");
  });

  it.each([
    ["the lesson has none", "Peixe Vivo", undefined],
    ["the title needs none", "La Bamba", ""],
    ["it repeats the title", "La Bamba", "“La bamba”"],
  ])("shows nothing when %s", (_, title, translation) => {
    expect(translate(title, translation)).toBeUndefined();
  });
});

describe("parseChoices", () => {
  it.each(["What is it? A) fish B) water C) a boat", "What is it? A. fish B. water C. a boat"])("splits %s", (prompt) => {
    expect(parseChoices(prompt)).toEqual({
      question: "What is it?",
      options: [
        { letter: "A", text: "fish" },
        { letter: "B", text: "water" },
        { letter: "C", text: "a boat" },
      ],
    });
  });

  it("leaves a prompt without ordered options alone", () => {
    expect(parseChoices("Translate “Vitamin C: the song”.")).toBeUndefined();
  });
});

describe("hasOneAnswer", () => {
  const exercise = { prompt: "", answer: "" };
  it("follows the lesson, and falls back to the exercise type for older lessons", () => {
    expect(hasOneAnswer({ ...exercise, type: "translation", singleAnswer: true })).toBe(true);
    expect(hasOneAnswer({ ...exercise, type: "gap-fill", singleAnswer: false })).toBe(false);
    expect(hasOneAnswer({ ...exercise, type: "gap-fill" })).toBe(true);
    expect(hasOneAnswer({ ...exercise, type: "translation" })).toBe(false);
  });
});

describe("listenLink", () => {
  it("prefers the link the lesson was made from", () => {
    const songUrl = "https://open.spotify.com/track/1";
    expect(listenLink({ songUrl, title: "A", artist: "B" }).href).toBe(songUrl);
  });

  it("searches without a missing artist", () => {
    const { searchParams } = new URL(listenLink({ title: "Você & eu", artist: "Unknown" }).href);
    expect(searchParams.get("search_query")).toBe("Você & eu");
  });
});
