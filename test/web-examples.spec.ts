import { createExecutionContext, env } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import worker from "../src/index";
import { findUnanswerable } from "../src/pipeline/exercises";
import type { Exercise } from "../src/types";
import { exampleSpeechUrl, EXAMPLES, loadExample, markExample } from "../web/src/examples";
import { LANGUAGES } from "../web/src/language";
import { explainLines, notesFrom, parseChoices } from "../web/src/lesson";

// Lists the files without reading them.
const recordings = Object.keys(import.meta.glob("../web/public/example/*.wav")).map((path) => path.replace("../web/public", ""));

it("has an example for every language that lessons are tested in", () => {
  expect(EXAMPLES.map(({ language }) => language).sort()).toEqual([...LANGUAGES].sort());
});

describe.each(EXAMPLES)("the $language example", (example) => {
  it("has a recording for each note", async () => {
    const { jobId, song, concepts } = await loadExample(example);
    expect([jobId, song.sourceLanguage]).toEqual([example.id, example.language]);
    const notes = notesFrom(concepts);
    expect(notes.length).toBeGreaterThan(0);
    for (const { speech } of notes) expect(recordings).toContain(exampleSpeechUrl(jobId, speech));
  });

  it("uses only phrases that are on a line of the song", async () => {
    const { song, concepts } = await loadExample(example);
    const shown = explainLines(song.lyrics, concepts).flatMap(({ notes }) => notes.map(({ heading }) => heading));
    for (const { heading } of notesFrom(concepts)) expect(shown).toContain(heading);
  });

  it("translates every line and explains all its words", async () => {
    const { song, concepts } = await loadExample(example);
    for (const line of explainLines(song.lyrics, concepts).filter(({ text }) => text)) {
      expect(line.translation, line.text).not.toBe("");
      expect(line.notes.length + line.words.length, line.text).toBeGreaterThan(0);
    }
  });

  it("has only exercises that it can mark", async () => {
    const { plan } = await loadExample(example);
    for (const exercise of plan.units.flatMap((unit) => unit.exercises)) {
      expect(findUnanswerable(exercise)).toEqual([]);
      expect(["multiple-choice", "gap-fill"]).toContain(exercise.type);
      expect(markExample(exercise, exercise.answer).verdict).toBe("right");
      expect(markExample(exercise, exercise.type === "gap-fill" ? "peixe" : "A").verdict).toBe("wrong");
      if (exercise.type === "multiple-choice") expect(parseChoices(exercise.prompt)?.options).toHaveLength(3);
    }
  });
});

describe("the examples' recordings", () => {
  const get = (path: string, assets: () => Response, headers = {}) =>
    worker.fetch(
      new Request(`https://lyric-lang.test${path}`, { headers }),
      { ...env, ASSETS: { fetch: async () => assets() } as unknown as Fetcher },
      createExecutionContext(),
    );
  const file = () => new Response(new Uint8Array([1, 2, 3, 4]));

  it("play without an account, also in parts as Safari asks for them", async () => {
    const part = await get("/example/es-phrase-0.wav", file, { Range: "bytes=1-2" });
    expect(part.status).toBe(206);
    expect(new Uint8Array(await part.arrayBuffer())).toEqual(new Uint8Array([2, 3]));
  });

  it("gives an error for a file that does not exist", async () => {
    expect((await get("/example/es-phrase-99.wav", () => new Response("", { status: 404 }))).status).toBe(404);
  });
});

describe("markExample", () => {
  const gap: Exercise = { type: "gap-fill", prompt: "Complete it: “Como ___ chegar lá?” lá = there.", answer: "vou", hint: "Use vou." };

  it.each(["vou", " Vou. ", "Como vou chegar lá?"])("accepts %j", (given) => {
    expect(markExample(gap, given).verdict).toBe("right");
  });

  it.each(["vai", "Como vai chegar lá?", "Como chegar lá", "Complete it", "vou vou"])("rejects %j and gives the answer", (given) => {
    expect(markExample(gap, given)).toEqual({ verdict: "wrong", correction: "vou", feedback: "Use vou." });
  });
});
