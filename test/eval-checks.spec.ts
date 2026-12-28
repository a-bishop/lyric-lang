import { describe, expect, it } from "vitest";
import { checkExercise, findInventedLines } from "../eval/checks";
import type { Exercise, ExtractedConcepts } from "../src/types";

const problemCount = (type: Exercise["type"], prompt: string, answer: string) =>
  checkExercise({ type, prompt, answer }).length;

describe("checkExercise", () => {
  it.each([
    ["options on one line", "What does peixe mean? A) fish  B) water  C) company", "A"],
    ["options on separate lines", "What does peixe mean?\nA. fish\nB. water\nC. company", "A"],
    ["an answer that repeats the option", "What is it? (a) fish (b) water (c) company", "b) water"],
  ])("accepts multiple choice with %s", (_name, prompt, answer) => {
    expect(problemCount("multiple-choice", prompt, answer)).toBe(0);
  });

  it.each([
    ["no options", "What does weil mean?", "because"],
    ["only two options", "What is it? A) fish B) water", "A"],
    ["an answer outside the options", "What is it? A) fish B) water C) company", "D"],
    ["an answer that only starts with an option letter", "What is it? A) fish B) water C) company", "because"],
  ])("rejects multiple choice with %s", (_name, prompt, answer) => {
    expect(problemCount("multiple-choice", prompt, answer)).toBe(1);
  });

  it.each([
    ["one blank for a phrase", "viver ____ fria?", "fora da água"],
    ["one word per blank", "Tápame ___ tu rebozo, ___ me muero de frío", "con, porque"],
    ["words to choose from", "Darum ___ ich alles (lieb / sind)", "lieb"],
    ["words to choose from after a colon", "Complete “água ___” (cold water): fria / vivo", "fria"],
    ["an answer that is only part of another word", "___ mein Schatz ein Jäger ist, weilen wir", "weil"],
  ])("accepts a gap-fill with %s", (_name, prompt, answer) => {
    expect(problemCount("gap-fill", prompt, answer)).toBe(0);
  });

  it.each([
    ["no blank", "Complete the line.", "weil"],
    ["fewer blanks than words", "viver ___ ___ fria?", "fora da água"],
    ["the answer in the prompt", "Grün, grün, ___ sind alle meine Kleider", "grün"],
  ])("rejects a gap-fill with %s", (_name, prompt, answer) => {
    expect(problemCount("gap-fill", prompt, answer)).toBe(1);
  });
});

describe("findInventedLines", () => {
  const lyrics = "Grün, grün, grün sind alle meine Kleider,\ngrün, grün, grün ist alles, was ich hab.";
  const quoting = (exampleLine: string): ExtractedConcepts => ({
    level: "A1",
    vocabulary: [],
    grammarPatterns: [{ pattern: "p", explanation: "e", exampleLine }],
    culturalNotes: [],
  });

  it.each([
    "grün ist alles was ich hab",
    "alle meine Kleider / grün, grün, grün ist alles",
    "Grün … sind alle meine Kleider",
    "alles, was ich hab — everything I have",
  ])("accepts the quote %j", (line) => {
    expect(findInventedLines(quoting(line), lyrics)).toEqual([]);
  });

  it.each(["Rot sind alle meine Kleider", "alle meine Kleid", "Mein Kleid — alle meine Kleider"])("finds the invented quote %j", (line) => {
    expect(findInventedLines(quoting(line), lyrics)).toEqual([line]);
  });
});
