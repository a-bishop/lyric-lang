import { applyD1Migrations, createExecutionContext, env } from "cloudflare:test";
import { makeSignature } from "better-auth/crypto";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { createAuth } from "../src/auth";
import { extractedConcepts, jobs, learningPlans, markedAnswers, OWNER_ID, paidRequests, songInputs } from "../src/db/schema";
import worker from "../src/index";
import { findInvite, redeemInvite } from "../src/invites";

const ORIGIN = "https://lyric-lang.test";
const KEY = { Authorization: "Bearer test-api-key" };
const SONG = { sourceLanguage: "es", targetLanguage: "en", lyrics: "Para bailar la bamba" };
const db = drizzle(env.DB);

const get = (path: string, headers: HeadersInit = {}) =>
  worker.fetch(new Request(ORIGIN + path, { headers }), env, createExecutionContext());
const post = (path: string, body: unknown, headers: HeadersInit = {}) =>
  worker.fetch(
    new Request(ORIGIN + path, {
      method: "POST",
      body: JSON.stringify(body),
      headers: { "Content-Type": "application/json", Origin: ORIGIN, ...headers },
    }),
    env,
    createExecutionContext(),
  );

async function invite(body: unknown, headers: HeadersInit = KEY): Promise<string> {
  const response = await post("/invites", body, headers);
  expect(response.status).toBe(201);
  return (await response.json<{ token: string }>()).token;
}

/** Redeems a new invite and signs in, skipping the passkey itself. */
async function signedIn(body: unknown): Promise<{ Cookie: string }> {
  const token = await invite(body);
  const { userId } = (await findInvite(db, token))!;
  await redeemInvite(db, token, userId);
  const { internalAdapter, authCookies, secret } = await createAuth(env, ORIGIN).$context;
  const session = await internalAdapter.createSession(userId);
  const value = encodeURIComponent(`${session.token}.${await makeSignature(session.token, secret)}`);
  return { Cookie: `${authCookies.sessionToken.name}=${value}` };
}

const remove = (jobId: string, headers: HeadersInit) =>
  worker.fetch(new Request(`${ORIGIN}/jobs/${jobId}`, { method: "DELETE", headers }), env, createExecutionContext());

const registerOptions = (context?: string) =>
  get(`/auth/passkey/generate-register-options${context ? `?context=${context}` : ""}`);

// A queued song would be delivered in the background, after its test's database is gone.
beforeEach(() => void vi.spyOn(env.JOB_QUEUE, "send").mockReset().mockResolvedValue(undefined as never));
beforeAll(() => applyD1Migrations(env.DB, env.TEST_MIGRATIONS));
beforeEach(() => vi.useRealTimers());

describe("invites", () => {
  it("lets only an open invite start a passkey registration", async () => {
    const token = await invite({ for: "friend", name: "Ana" });
    expect((await registerOptions(token)).status).toBe(200);
    expect((await registerOptions()).status).toBe(403);
    expect((await registerOptions("made-up")).status).toBe(403);
  });

  it("works once, even when opened twice at the same time", async () => {
    const token = await invite({ for: "friend", name: "Ana" });
    const { userId } = (await findInvite(db, token))!;
    const results = await Promise.all([redeemInvite(db, token, userId), redeemInvite(db, token, userId)]);
    expect(results.sort()).toEqual([false, true]);
    expect((await registerOptions(token)).status).toBe(403);
  });

  it("expires", async () => {
    const token = await invite({ for: "me" });
    vi.useFakeTimers({ now: Date.now() + 61 * 60 * 1000, toFake: ["Date"] });
    expect(await findInvite(db, token)).toBeUndefined();
    expect(await redeemInvite(db, token, "owner")).toBe(false);
  });

  it("can only be made by someone signed in, and only the owner can invite others", async () => {
    expect((await post("/invites", { for: "me" })).status).toBe(401);
    const friend = await signedIn({ for: "friend", name: "Ana" });
    expect((await post("/invites", { for: "friend", name: "Eve" }, friend)).status).toBe(403);

    const deviceLink = await findInvite(db, await invite({ for: "me" }, friend));
    expect(deviceLink).toMatchObject({ name: "Ana" });
    expect(deviceLink?.userId).not.toBe("owner");
  });
});

describe("accounts", () => {
  it("cannot be created with an email and password", async () => {
    const response = await post("/auth/sign-up/email", { name: "Eve", email: "eve@example.com", password: "long-enough-password" });
    expect(response.status).toBeGreaterThanOrEqual(400);
  });

  it("rejects a session cookie that was not signed by the server", async () => {
    const { Cookie } = await signedIn({ for: "friend", name: "Ana" });
    expect((await get("/jobs", { Cookie })).status).toBe(200);
    expect((await get("/jobs", { Cookie: Cookie.replace(/\.[^.]*$/, ".forged") })).status).toBe(401);
  });

  it("keeps each person's lessons separate", async () => {
    const [ana, ben] = [await signedIn({ for: "friend", name: "Ana" }), await signedIn({ for: "friend", name: "Ben" })];
    const { jobId } = await (await post("/ingest", SONG, ana)).json<{ jobId: string }>();

    const list = async (headers: HeadersInit) => (await (await get("/jobs", headers)).json<{ jobs: { jobId: string }[] }>()).jobs;
    expect((await list(ana)).map((job) => job.jobId)).toEqual([jobId]);
    expect(await list(ben)).toEqual([]);
    expect((await list(KEY)).map((job) => job.jobId)).not.toContain(jobId);
    expect((await get(`/jobs/${jobId}`, ana)).status).toBe(200);
    expect((await get(`/jobs/${jobId}`, ben)).status).toBe(404);
  });

  it("gives each person one copy of a starter lesson, which outlives the original", async () => {
    const createdAt = new Date();
    const id = "starter-lesson";
    await db.batch([
      db.insert(jobs).values({ id, status: "complete", starter: true, createdAt, updatedAt: createdAt }),
      db.insert(songInputs).values({ id, jobId: id, title: "La Bamba", artist: "Traditional", ...SONG, learnerLevel: "B1", createdAt }),
      db.insert(extractedConcepts).values({ id, jobId: id, promptVersion: "", data: '{"phrases":[]}', createdAt }),
      db.insert(learningPlans).values({ id, jobId: id, promptVersion: "", data: '{"units":[]}', createdAt }),
      db.insert(markedAnswers).values({ jobId: id, exercise: 0, answer: "private", verdict: "wrong", correction: "", feedback: "", updatedAt: createdAt }),
    ]);
    const [ana, ben] = [await signedIn({ for: "friend", name: "Ana" }), await signedIn({ for: "friend", name: "Ben" })];
    const open = async (headers: HeadersInit) => (await (await post(`/starters/${id}`, {}, headers)).json<{ jobId: string }>()).jobId;

    const [first, second] = await Promise.all([open(ana), open(ana)]);
    expect(second).toBe(first);
    expect(await open(ana)).toBe(first);
    expect(await open(ben)).not.toBe(first);

    const change = await worker.fetch(
      new Request(`${ORIGIN}/jobs/${first}/starter`, { method: "PUT", body: '{"starter":true}', headers: ana }),
      env,
      createExecutionContext(),
    );
    expect(change.status).toBe(403);

    expect((await remove(id, KEY)).status).toBe(204);
    expect(await (await get(`/jobs/${first}`, ana)).json()).toMatchObject({
      status: "complete",
      starter: false,
      song: { title: "La Bamba", learnerLevel: "B1" },
      concepts: { phrases: [] },
      plan: { units: [] },
      answers: [],
    });
  });

  it("shows the owner the lessons made with the API key", async () => {
    const { jobId } = await (await post("/ingest", SONG, KEY)).json<{ jobId: string }>();
    expect((await get(`/jobs/${jobId}`, await signedIn({ for: "me" }))).status).toBe(200);
  });

  it("lets only the owner remove songs, which does not give back a lesson", async () => {
    const [ana, owner] = [await signedIn({ for: "friend", name: "Ana" }), await signedIn({ for: "me" })];
    const { jobId: friends } = await (await post("/ingest", SONG, ana)).json<{ jobId: string }>();
    expect((await remove(friends, ana)).status).toBe(403);
    expect((await get(`/jobs/${friends}`, ana)).status).toBe(200);

    const { jobId: owners } = await (await post("/ingest", SONG, owner)).json<{ jobId: string }>();
    const paid = () => db.select().from(paidRequests).where(eq(paidRequests.userId, OWNER_ID));
    const before = await paid();
    expect(before).not.toEqual([]);
    expect((await remove(owners, owner)).status).toBe(204);
    expect(await paid()).toEqual(before);
  });

  it("limits lessons per day, even when requested at the same time", async () => {
    const ana = await signedIn({ for: "friend", name: "Ana" });
    const send = vi.spyOn(env.JOB_QUEUE, "send");
    const statuses = await Promise.all(Array.from({ length: 8 }, async () => (await post("/ingest", SONG, ana)).status));
    expect(statuses.filter((status) => status === 202)).toHaveLength(5);
    expect(statuses.filter((status) => status === 429)).toHaveLength(3);
    expect(send).toHaveBeenCalledTimes(5);

    vi.useFakeTimers({ now: Date.now() + 25 * 60 * 60 * 1000, toFake: ["Date"] });
    expect((await post("/ingest", SONG, ana)).status).toBe(202);
  });
});
