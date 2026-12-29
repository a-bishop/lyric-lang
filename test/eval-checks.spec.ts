import { describe, expect, it } from "vitest";
import { checkExercise } from "../eval/checks";
import type { Exercise } from "../src/types";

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
