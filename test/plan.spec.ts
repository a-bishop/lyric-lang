import { afterEach, describe, expect, it, vi } from "vitest";
import { findCoveredTerms, generatePlan } from "../src/pipeline/plan";
import type { ExtractedConcepts, LearningPlan } from "../src/types";
import type { Env } from "../src/env";

function planTeaching(...items: string[]): LearningPlan {
  const unit = {
    title: "Unit",
    focusType: "vocabulary" as const,
    exercises: [{ type: "translation" as const, prompt: "Translate", answer: "ok", hint: "", singleAnswer: false }],
    reviewSchedule: { initialReviewDays: 1, intervals: [3] },
  };
  return {
    summary: "s",
    estimatedHours: 1,
    units: [1, 2, 3].map((order) => ({ ...unit, order, items: order === 1 ? items : [] })),
  };
}

describe("findCoveredTerms", () => {
  it.each([
    ["with its translation", "grün", "grün = green; weiß = white"],
    ["in a rephrased pattern", "weil + verb at the end", "weil sends the verb to the end"],
    ["with a different ending", "frio / fria", "água fria = cold water"],
    ["inside text without spaces", "桜", "桜の花が咲く"],
  ])("finds a term taught %s", (_name, term, item) => {
    expect(findCoveredTerms([term], planTeaching(item))).toEqual([term]);
  });

  it.each([
    ["a term the plan leaves out", "Jäger", "grün = green"],
    ["a pattern sharing only a minor word", "weil + verb at the end", "the colour green"],
    ["a word that only appears inside another word's text", "sem água", "semana"],
  ])("does not count %s", (_name, term, item) => {
    expect(findCoveredTerms([term], planTeaching(item))).toEqual([]);
  });
});

describe("generatePlan", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  const terms = ["uno", "dos", "tres", "cuatro", "cinco", "seis"];
  const concepts: ExtractedConcepts = {
    level: "A1",
    vocabulary: terms.map((term) => ({
      term, type: "standard", register: "neutral", definition: "d", exampleLine: "e", difficulty: 1,
    })),
    grammarPatterns: [],
    culturalNotes: [],
  };

  it("rejects plans that ignore most of the song or cannot be answered, and accepts a good one", async () => {
    vi.useFakeTimers();
    const unanswerable = planTeaching("uno, dos, tres");
    unanswerable.units[0].exercises = [{ type: "multiple-choice", prompt: "What does uno mean?", answer: "one", hint: "", singleAnswer: false }];
    const replies = [planTeaching("uno = one"), unanswerable, planTeaching("uno, dos, tres = one, two, three")];
    const fetchMock = vi.fn(async (_url: string, _init: RequestInit) =>
      Response.json({
        id: "r", created_at: 1, model: "m",
        output: [{
          type: "message", id: "msg", role: "assistant",
          content: [{ type: "output_text", text: JSON.stringify(replies.shift()), annotations: [] }],
        }],
        usage: { input_tokens: 1, output_tokens: 1 },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const rejected: string[] = [];
    const song = { title: "t", artist: "a", sourceLanguage: "es", targetLanguage: "en", lyrics: "x" };

    const result = generatePlan(song, concepts, { OPENAI_API_KEY: "k" } as Env, "j", async (log) => {
      rejected.push(log.error);
    });
    await vi.runAllTimersAsync();

    expect((await result).plan.units[0].items).toEqual(["uno, dos, tres = one, two, three"]);
    expect(rejected).toEqual([expect.stringContaining("coverage"), expect.stringContaining("options")]);
  });
});
