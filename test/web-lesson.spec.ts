import { describe, expect, it } from "vitest";
import { notesForLine, parseChoices, type Note } from "../web/src/lesson";

const note = (exampleLine: string): Note => ({ heading: "", body: "", label: "", exampleLine });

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
