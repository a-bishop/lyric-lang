import { createExecutionContext, env } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import worker from "../src/index";
import { findUnanswerable } from "../src/pipeline/exercises";
import type { Exercise, StoredConcepts } from "../src/types";
import { markExample } from "../web/src/example";
import example from "../web/src/example.json";
import { explainLines, parseChoices } from "../web/src/lesson";

const exercises = example.plan.units.flatMap((unit) => unit.exercises) as Exercise[];

describe("the example lesson", () => {
  it("translates every line and explains all its words", () => {
    for (const line of explainLines(example.song.lyrics, example.concepts as StoredConcepts)) {
      expect(line.translation, line.text).not.toBe("");
      expect(line.notes.length + line.words.length, line.text).toBeGreaterThan(0);
    }
  });

  it("has only exercises that it can mark", () => {
    for (const exercise of exercises) {
      expect(findUnanswerable(exercise)).toEqual([]);
      expect(["multiple-choice", "gap-fill"]).toContain(exercise.type);
      expect(markExample(exercise, exercise.answer).verdict).toBe("right");
      expect(markExample(exercise, exercise.type === "gap-fill" ? "peixe" : "A").verdict).toBe("wrong");
      if (exercise.type === "multiple-choice") expect(parseChoices(exercise.prompt)?.options).toHaveLength(3);
    }
  });
});

describe("the example's recordings", () => {
  const get = (path: string, assets: () => Response, headers = {}) =>
    worker.fetch(
      new Request(`https://lyric-lang.test${path}`, { headers }),
      { ...env, ASSETS: { fetch: async () => assets() } as unknown as Fetcher },
      createExecutionContext(),
    );
  const file = () => new Response(new Uint8Array([1, 2, 3, 4]));

  it("play without an account, also in parts as Safari asks for them", async () => {
    const part = await get("/example/phrase-0.wav", file, { Range: "bytes=1-2" });
    expect(part.status).toBe(206);
    expect(new Uint8Array(await part.arrayBuffer())).toEqual(new Uint8Array([2, 3]));
  });

  it("gives an error for a file that does not exist", async () => {
    expect((await get("/example/phrase-99.wav", () => new Response("", { status: 404 }))).status).toBe(404);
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
