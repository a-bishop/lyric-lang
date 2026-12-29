import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Env } from "../src/env";
import { translateLines } from "../src/pipeline/translate";
import type { CefrLevel, ExtractedConcepts } from "../src/types";

const concepts: ExtractedConcepts = { level: "A1", phrases: [], culturalNotes: [] };
interface Request {
  explainWords: boolean;
  linesToTranslate: { number: number; line: string }[];
}
type Reply = { number: number; translation: string; words: { word: string; meaning: string }[] }[];

const goodReply = ({ linesToTranslate }: Request): Reply =>
  linesToTranslate.map(({ number, line }) => ({ number, translation: `en ${line}`, words: [{ word: line, meaning: "m" }] })).reverse();

/** Translates with a model that answers with each of `replies` in turn and then correctly. */
async function translate(lyrics: string, learnerLevel?: CefrLevel, ...replies: ((request: Request) => Reply)[]) {
  const requests: Request[] = [];
  vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
    const { input } = JSON.parse(init.body as string) as { input: { role: string; content: { text: string }[] }[] };
    const request = JSON.parse(input.find(({ role }) => role === "user")!.content[0].text) as Request;
    requests.push(request);
    const text = JSON.stringify({ lines: (replies.shift() ?? goodReply)(request) });
    return Response.json({
      id: "r", created_at: 1, model: "m", usage: { input_tokens: 1, output_tokens: 1 },
      output: [{ type: "message", id: "i", role: "assistant", content: [{ type: "output_text", text, annotations: [] }] }],
    });
  });
  const song = { title: "t", artist: "a", sourceLanguage: "pt", targetLanguage: "en", lyrics, learnerLevel };
  const result = translateLines(song, concepts, { OPENAI_API_KEY: "k" } as Env);
  await vi.runAllTimersAsync();
  return { ...(await result), requests };
}

beforeEach(() => void vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("translateLines", () => {
  it("translates each different line once and keeps the song's order", async () => {
    const { lines, requests } = await translate("um\n\ndois \num\ntrês");
    expect(lines.map(({ line, translation }) => [line, translation])).toEqual([["um", "en um"], ["dois", "en dois"], ["três", "en três"]]);
    expect(requests).toHaveLength(1);
  });

  it("splits a long song without losing a line", async () => {
    const all = Array.from({ length: 60 }, (_, i) => `linha ${i}`);
    const { lines, requests } = await translate(all.join("\n"));
    expect(requests.length).toBeGreaterThan(1);
    expect(lines.map(({ line, translation }) => [line, translation])).toEqual(all.map((line) => [line, `en ${line}`]));
  });

  it.each<[string, (request: Request) => Reply]>([
    ["leaves out a line", (request) => goodReply(request).slice(1)],
    ["repeats a line", (request) => [...goodReply(request), goodReply(request)[0]]],
    ["explains no words", (request) => goodReply(request).map((line) => ({ ...line, words: [] }))],
  ])("asks again when the model %s", async (_, reply) => {
    const { lines, requests } = await translate("um\ndois", "A1", reply);
    expect(requests).toHaveLength(2);
    expect(lines).toHaveLength(2);
  });

  it("asks for every word unless the learner is advanced", async () => {
    const asked = async (level?: CefrLevel) => (await translate("um", level)).requests[0].explainWords;
    expect([await asked(), await asked("A1"), await asked("C1")]).toEqual([true, true, false]);
  });

  it("accepts lines that need no translation", async () => {
    const untranslated = ({ linesToTranslate }: Request) => linesToTranslate.map(({ number }) => ({ number, translation: "", words: [] }));
    expect((await translate("Take your time", "A1", untranslated)).requests).toHaveLength(1);
  });
});
