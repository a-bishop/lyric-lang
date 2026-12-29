import { afterEach, describe, expect, it, vi } from "vitest";
import { extractConcepts } from "../src/pipeline/extract";
import { generatePlan } from "../src/pipeline/plan";
import type { CefrLevel, ExtractedConcepts } from "../src/types";
import type { Env } from "../src/env";

const env = { OPENAI_API_KEY: "k" } as Env;
const concepts: ExtractedConcepts = { level: "B1", vocabulary: [], grammarPatterns: [], culturalNotes: [] };
const song = (learnerLevel?: CefrLevel) => ({
  title: "t",
  artist: "a",
  sourceLanguage: "es",
  targetLanguage: "en",
  lyrics: "hola",
  learnerLevel,
});

const stages = [
  ["extraction", (level?: CefrLevel) => extractConcepts(song(level), env)],
  ["planning", (level?: CefrLevel) => generatePlan(song(level), concepts, env)],
] as const;

/** Runs a stage against a model that refuses, and returns the user message it was sent. */
async function requestSent(stage: (level?: CefrLevel) => Promise<unknown>, level?: CefrLevel) {
  const fetchMock = vi.fn(async (_url: string, _init: RequestInit) =>
    Response.json({ error: { message: "stop" } }, { status: 401 }),
  );
  vi.stubGlobal("fetch", fetchMock);
  await expect(stage(level)).rejects.toThrow();
  const body = JSON.parse(String(fetchMock.mock.lastCall![1].body)) as { input: { role: string; content: unknown }[] };
  return JSON.stringify(body.input.find((message) => message.role === "user")!.content);
}

afterEach(() => vi.unstubAllGlobals());

describe.each(stages)("learner level in %s", (_name, stage) => {
  it("tells the model the learner's level", async () => {
    expect(await requestSent(stage, "C1")).toContain("C1");
  });

  it("asks for something different from beginners and advanced learners", async () => {
    const beginner = (await requestSent(stage, "A1")).replaceAll("A1", "");
    const advanced = (await requestSent(stage, "C1")).replaceAll("C1", "");
    expect(beginner).not.toBe(advanced);
  });

  it("does not mention a learner when the level is unknown", async () => {
    expect(await requestSent(stage)).not.toMatch(/The learner is/);
  });
});
