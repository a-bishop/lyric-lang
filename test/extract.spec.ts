import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Env } from "../src/env";
import { extractConcepts } from "../src/pipeline/extract";

const song = { title: "t", artist: "a", sourceLanguage: "Brazilian Portuguese", targetLanguage: "English", lyrics: "Eu tô sem carro" };
const concepts = (explanation: string, summary = "About having no car.") => ({
  titleTranslation: "",
  songSummary: summary,
  level: "A1",
  vocabulary: [],
  grammarPatterns: [{ pattern: "Eu + tô + sem", explanation, exampleLine: "Eu tô sem carro" }],
  culturalNotes: [],
});

/** Runs an extraction where the model first writes `explanation`, then a clean one. Returns how many requests it took. */
async function requestsFor(explanation: string, summary?: string): Promise<number> {
  const replies = [concepts(explanation, summary), concepts("Clean.")];
  const fetchMock = vi.fn(async () =>
    Response.json({
      id: "r", created_at: 1, model: "m", usage: { input_tokens: 1, output_tokens: 1 },
      output: [{ type: "message", id: "i", role: "assistant", content: [{ type: "output_text", text: JSON.stringify(replies.shift()), annotations: [] }] }],
    }),
  );
  vi.stubGlobal("fetch", fetchMock);
  const result = extractConcepts(song, { OPENAI_API_KEY: "k" } as Env);
  await vi.runAllTimersAsync();
  await result;
  return fetchMock.mock.calls.length;
}

beforeEach(() => void vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("extractConcepts", () => {
  it.each([
    "Tô is for now. Exercise 2 (gap-fill): Write the whole sentence about now.",
    "Tô is for now. Practice: say it in the past.",
    "Tô is for now. Try: Eu ___ sem carro.",
  ])("asks again when a note sets a task: %s", async (explanation) => {
    expect(await requestsFor(explanation)).toBe(2);
  });

  it.each([
    ["is empty", " "],
    ["sets a task", "Someone has no car. Exercise 1: say why."],
  ])("asks again when the summary %s", async (_, summary) => {
    expect(await requestsFor("Clean.", summary)).toBe(2);
  });

  it("accepts notes that only mention practice", async () => {
    expect(await requestsFor("Common in practice, and in physical exercise songs.")).toBe(1);
  });
});
