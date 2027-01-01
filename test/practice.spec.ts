import { applyD1Migrations, createExecutionContext, env } from "cloudflare:test";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { nanoid } from "nanoid";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { extractedConcepts, jobs, learningPlans, llmLogs, markedAnswers, paidRequests, songInputs, speechClips } from "../src/db/schema";
import worker from "../src/index";
import { clipId, spokenText } from "../src/pipeline/speech";
import type { Exercise, ExtractedConcepts, StoredConcepts, WordConcepts } from "../src/types";

const KEY = { Authorization: "Bearer test-api-key" };
const db = drizzle(env.DB);

const EXERCISES: Exercise[] = [
  { type: "multiple-choice", prompt: "What is it? A) fish B) water C) a boat", answer: "C — a boat" },
  { type: "translation", prompt: "Translate: “The canoe turned over.”", answer: "A canoa virou." },
];
/** Notes in the form older lessons have. */
const CONCEPTS: WordConcepts = {
  level: "A1",
  vocabulary: [
    { term: "frio / fria (adjective)", type: "standard", register: "neutral", definition: "", exampleLine: "", difficulty: 1 },
  ],
  grammarPatterns: [{ pattern: "não + verb", explanation: "", exampleLine: "não soube remar" }],
  culturalNotes: [],
};

const PHRASES: ExtractedConcepts = {
  level: "A1",
  phrases: [{ phrase: "não soube remar", meaning: "", explanation: "", words: [], type: "standard", register: "neutral", difficulty: 1 }],
  culturalNotes: [],
};

const call = (path: string, init: RequestInit = {}) =>
  worker.fetch(new Request(`https://lyric-lang.test${path}`, { headers: KEY, ...init }), env, createExecutionContext());
const answer = (jobId: string, exercise: number, text: string) =>
  call(`/jobs/${jobId}/answers`, { method: "POST", body: JSON.stringify({ exercise, answer: text }) });

async function lesson(userId = "owner", concepts: StoredConcepts = CONCEPTS): Promise<string> {
  const jobId = nanoid();
  const createdAt = new Date();
  const units = EXERCISES.map((exercise, order) => ({ order, exercises: [exercise] }));
  await db.batch([
    db.insert(jobs).values({ id: jobId, userId, status: "complete", createdAt, updatedAt: createdAt }),
    db.insert(songInputs).values({
      id: nanoid(), jobId, title: "A canoa virou", artist: "Traditional", lyrics: "não soube remar",
      sourceLanguage: "Brazilian Portuguese", targetLanguage: "English", createdAt,
    }),
    db.insert(extractedConcepts).values({ id: nanoid(), jobId, promptVersion: "", data: JSON.stringify(concepts), createdAt }),
    db.insert(learningPlans).values({ id: nanoid(), jobId, promptVersion: "", data: JSON.stringify({ units }), createdAt }),
  ]);
  return jobId;
}

function openAiReplies(reply: () => unknown) {
  const mock = vi.fn(async (_url: string, _init: RequestInit) => Response.json(reply()));
  vi.stubGlobal("fetch", mock);
  return mock;
}
const marks = (mark: object) =>
  openAiReplies(() => ({
    id: "r", created_at: 1, model: "m", usage: { input_tokens: 1, output_tokens: 1 },
    output: [{ type: "message", id: "i", role: "assistant", content: [{ type: "output_text", text: JSON.stringify(mark), annotations: [] }] }],
  }));
const PCM = Buffer.from([1, 2, 3, 4]).toString("base64");
const says = (...transcripts: string[]) =>
  openAiReplies(() => ({ choices: [{ message: { audio: { data: PCM, transcript: transcripts.length > 1 ? transcripts.shift() : transcripts[0] } } }] }));

/** Fills today's allowance except for `left` requests. */
async function useUp(kind: "mark" | "speech", limit: number, left: number) {
  const createdAt = new Date();
  for (let i = 0; i < limit - left; i++) await db.insert(paidRequests).values({ id: nanoid(), userId: "owner", kind, createdAt });
}

beforeAll(() => applyD1Migrations(env.DB, env.TEST_MIGRATIONS));
beforeEach(() => vi.stubGlobal("fetch", () => Promise.reject(new Error("unexpected request"))));
afterEach(() => vi.unstubAllGlobals());

describe("checking an answer", () => {
  it("marks multiple choice and the exact sample answer without a paid request", async () => {
    const jobId = await lesson();
    expect(await (await answer(jobId, 0, "C")).json()).toMatchObject({ verdict: "right" });
    expect(await (await answer(jobId, 0, "A")).json()).toMatchObject({ verdict: "wrong", correction: "C — a boat" });
    expect(await (await answer(jobId, 1, " A canoa virou. ")).json()).toMatchObject({ verdict: "right" });
    expect(await db.select().from(paidRequests)).toEqual([]);
  });

  it("keeps the latest mark and counts it in the song's score", async () => {
    const jobId = await lesson();
    marks({ verdict: "nearly", correction: "A canoa virou.", feedback: "Canoa is feminine." });
    expect((await answer(jobId, 1, "O canoa virou")).status).toBe(200);
    await answer(jobId, 0, "C");

    const score = async () =>
      (await (await call("/jobs")).json<{ jobs: { jobId: string; score: unknown }[] }>()).jobs.find((job) => job.jobId === jobId)?.score;
    expect(await score()).toEqual({ right: 1, total: 2 });

    await answer(jobId, 1, "A canoa virou.");
    expect(await score()).toEqual({ right: 2, total: 2 });
    const { answers } = await (await call(`/jobs/${jobId}`)).json<{ answers: { exercise: number }[] }>();
    expect(answers).toHaveLength(2);
    expect(answers.find(({ exercise }) => exercise === 1)).toMatchObject({ answer: "A canoa virou.", verdict: "right" });
  });

  it("stops at the daily limit, even when requests arrive together", async () => {
    const jobId = await lesson();
    const mock = marks({ verdict: "right", correction: "", feedback: "" });
    await useUp("mark", 500, 2);
    const statuses = await Promise.all(["a", "b", "c", "d", "e"].map(async (text) => (await answer(jobId, 1, text)).status));
    expect(statuses.sort()).toEqual([200, 200, 429, 429, 429]);
    expect(mock).toHaveBeenCalledTimes(2);
  });

  it("refuses strangers, other people's lessons and exercises that do not exist", async () => {
    const theirs = await lesson("someone-else");
    const mine = await lesson();
    expect((await call(`/jobs/${mine}/answers`, { method: "POST", headers: {}, body: "{}" })).status).toBe(401);
    expect((await answer(theirs, 1, "Oi")).status).toBe(404);
    expect((await answer(mine, 2, "Oi")).status).toBe(404);
    expect((await answer(mine, 1, "  ")).status).toBe(400);
    expect((await answer(mine, 1, "a".repeat(2001))).status).toBe(400);
  });
});

describe("removing a song", () => {
  const remove = (jobId: string, headers: HeadersInit = KEY) => call(`/jobs/${jobId}`, { method: "DELETE", headers });

  it("removes everything stored for it and leaves other songs alone", async () => {
    const [gone, kept] = [await lesson(), await lesson()];
    marks({ verdict: "right", correction: "", feedback: "" });
    for (const jobId of [gone, kept]) await answer(jobId, 1, "Virou a canoa.");

    expect((await remove(gone)).status).toBe(204);
    expect((await call(`/jobs/${gone}`)).status).toBe(404);
    for (const table of [songInputs, extractedConcepts, learningPlans, llmLogs, markedAnswers]) {
      const owners = (await db.select({ jobId: table.jobId }).from(table)).map(({ jobId }) => jobId);
      expect(owners).toContain(kept);
      expect(owners).not.toContain(gone);
    }
  });

  it("refuses strangers and other people's songs", async () => {
    const theirs = await lesson("someone-else");
    expect((await remove(theirs, {})).status).toBe(401);
    expect((await remove(theirs)).status).toBe(404);
    expect(await db.select().from(jobs).where(eq(jobs.id, theirs))).toHaveLength(1);
  });
});

describe("starter songs", () => {
  const setStarter = (jobId: string, starter: unknown, headers: HeadersInit = KEY) =>
    call(`/jobs/${jobId}/starter`, { method: "PUT", body: JSON.stringify({ starter }), headers });
  const starters = async () =>
    (await (await call("/starters")).json<{ starters: { jobId: string }[] }>()).starters.map(({ jobId }) => jobId);

  it("offers only the owner's finished lessons that were picked, until they are unpicked", async () => {
    const [picked, other, theirs, unfinished] = [await lesson(), await lesson(), await lesson("someone-else"), await lesson()];
    await db.update(jobs).set({ status: "pending" }).where(eq(jobs.id, unfinished));

    expect((await setStarter(picked, true)).status).toBe(200);
    expect((await setStarter(theirs, true)).status).toBe(404);
    expect((await setStarter(unfinished, true)).status).toBe(404);
    expect((await setStarter(other, "yes")).status).toBe(400);
    expect((await setStarter(other, true, {})).status).toBe(401);
    expect(await starters()).toEqual([picked]);
    expect(await (await call(`/jobs/${picked}`)).json()).toMatchObject({ starter: true });
    // The owner opens the original.
    expect(await (await call(`/starters/${picked}`, { method: "POST" })).json()).toEqual({ jobId: picked });

    expect((await setStarter(picked, false)).status).toBe(200);
    expect(await starters()).toEqual([]);
    expect((await call(`/starters/${picked}`, { method: "POST" })).status).toBe(404);
  });

  it("refuses strangers", async () => {
    expect((await call("/starters", { headers: {} })).status).toBe(401);
    expect((await call("/starters/any", { method: "POST", headers: {} })).status).toBe(401);
  });
});

describe("spokenText", () => {
  it.each([
    ["der Gedanke (plural: die Gedanken)", "der Gedanke"],
    ["空（そら）", "空"],
    ["frio / fria", "frio, fria"],
  ])("reads %s as %s", (term, spoken) => {
    const vocabulary = [{ ...CONCEPTS.vocabulary[0], term }];
    expect(spokenText({ ...CONCEPTS, vocabulary }, "vocabulary", 0)).toBe(spoken);
  });
});

describe("listening to a note", () => {
  const spoken = (mock: ReturnType<typeof says>) => mock.mock.calls.map(([, init]) => JSON.parse(init.body as string).messages[1].content);

  it("speaks a term without its notation, and a grammar pattern's line", async () => {
    const jobId = await lesson();
    const mock = says("frio fria", "não soube remar");
    expect((await call(`/jobs/${jobId}/speech/vocabulary/0`)).status).toBe(200);
    expect((await call(`/jobs/${jobId}/speech/grammar/0`)).status).toBe(200);
    expect(spoken(mock)).toEqual(["frio, fria", "não soube remar"]);
  });

  it("speaks a phrase", async () => {
    const jobId = await lesson("owner", PHRASES);
    const mock = says("não soube remar");
    expect((await call(`/jobs/${jobId}/speech/phrase/0`)).status).toBe(200);
    expect(spoken(mock)).toEqual(["não soube remar"]);
    expect((await call(`/jobs/${jobId}/speech/phrase/1`)).status).toBe(404);
    expect((await call(`/jobs/${jobId}/speech/vocabulary/0`)).status).toBe(404);
  });

  it("pays for a recording once, across lessons", async () => {
    const mock = says("não soube remar");
    const first = await call(`/jobs/${await lesson()}/speech/grammar/0`);
    const second = await call(`/jobs/${await lesson()}/speech/grammar/0`);
    expect(mock).toHaveBeenCalledTimes(1);
    expect(await second.arrayBuffer()).toEqual(await first.arrayBuffer());
  });

  it("stores new recordings in R2 and not in the database", async () => {
    says("não soube remar");
    await call(`/jobs/${await lesson()}/speech/grammar/0`);
    const stored = await env.RECORDINGS.get(await clipId("não soube remar", "Brazilian Portuguese"));
    expect(new Uint8Array(await stored!.arrayBuffer())).toEqual(new Uint8Array([1, 2, 3, 4]));
    expect(await db.select().from(speechClips)).toEqual([]);
  });

  describe("recorded before R2 was used", () => {
    const old = async () => {
      const id = await clipId("não soube remar", "Brazilian Portuguese");
      await db.insert(speechClips).values({ id, pcm: PCM, createdAt: new Date() });
      return { id, path: `/jobs/${await lesson()}/speech/grammar/0` };
    };
    const lastBytes = async (response: Response) => new Uint8Array(await response.arrayBuffer()).slice(-4);

    it("moves to R2 when played, without a paid request", async () => {
      const { id, path } = await old();
      // No model reply is set up, so recording again would fail.
      for (let listen = 0; listen < 2; listen++) {
        const response = await call(path);
        expect(response.status).toBe(200);
        expect(await lastBytes(response)).toEqual(new Uint8Array([1, 2, 3, 4]));
      }
      expect(await (await env.RECORDINGS.get(id))!.arrayBuffer()).toHaveProperty("byteLength", 4);
      expect(await db.select().from(speechClips)).toEqual([]);
      expect(await db.select().from(paidRequests)).toEqual([]);
    });

    it("still plays and stays in the database when R2 cannot save it", async () => {
      const { path } = await old();
      const put = vi.spyOn(env.RECORDINGS, "put").mockRejectedValue(new Error("unavailable"));
      const response = await call(path);
      put.mockRestore();
      expect(response.status).toBe(200);
      expect(await lastBytes(response)).toEqual(new Uint8Array([1, 2, 3, 4]));
      expect(await db.select().from(speechClips)).toHaveLength(1);
    });
  });

  it("answers the range requests Safari needs", async () => {
    says("não soube remar");
    const path = `/jobs/${await lesson()}/speech/grammar/0`;
    const whole = new Uint8Array(await (await call(path)).arrayBuffer());
    const part = async (range: string) => call(path, { headers: { ...KEY, Range: range } });

    const probe = await part("bytes=0-1");
    expect(probe.status).toBe(206);
    expect(probe.headers.get("Content-Range")).toBe(`bytes 0-1/${whole.length}`);
    expect(new Uint8Array(await probe.arrayBuffer())).toEqual(whole.slice(0, 2));
    expect(new Uint8Array(await (await part(`bytes=${whole.length - 4}-`)).arrayBuffer())).toEqual(new Uint8Array([1, 2, 3, 4]));
    expect((await part(`bytes=${whole.length}-`)).status).toBe(416);
  });

  it("retries when the model says something else, and never stores it", async () => {
    const jobId = await lesson();
    const mock = says("Claro! não soube remar", "não soube remar");
    expect((await call(`/jobs/${jobId}/speech/grammar/0`)).status).toBe(200);
    expect(mock).toHaveBeenCalledTimes(2);
  });

  it("stops at the daily limit but still plays saved recordings", async () => {
    const jobId = await lesson();
    says("não soube remar");
    await call(`/jobs/${jobId}/speech/grammar/0`);
    await useUp("speech", 300, 0);
    expect((await call(`/jobs/${jobId}/speech/vocabulary/0`)).status).toBe(429);
    expect((await call(`/jobs/${jobId}/speech/grammar/0`)).status).toBe(200);
  });

  it("refuses strangers, other people's lessons and notes that do not exist", async () => {
    const theirs = await lesson("someone-else");
    const mine = await lesson();
    expect((await call(`/jobs/${mine}/speech/grammar/0`, { headers: {} })).status).toBe(401);
    expect((await call(`/jobs/${theirs}/speech/grammar/0`)).status).toBe(404);
    expect((await call(`/jobs/${mine}/speech/grammar/1`)).status).toBe(404);
  });
});
