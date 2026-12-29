import { Hono, type Context } from "hono";
import { drizzle } from "drizzle-orm/d1";
import { and, count, desc, eq, gt } from "drizzle-orm";
import { nanoid } from "nanoid";
import { z } from "zod";
import { createAuth } from "./auth";
import { extractedConcepts, jobs, learningPlans, llmLogs, OWNER_ID, songInputs, user } from "./db/schema";
import { createInvite, DEVICE_LINK_MS, FRIEND_LINK_MS } from "./invites";
import { extractConcepts } from "./pipeline/extract";
import { generatePlan } from "./pipeline/plan";
import type { LlmLog } from "./pipeline/generate";
import type { ExtractedConcepts, SongInput, JobMessage } from "./types";
import type { Env } from "./env";
import { createLogger, type Logger } from "./logger";
import { SongInputSchema } from "./validation";

const app = new Hono<{ Bindings: Env }>();

type AppContext = Context<{ Bindings: Env }>;

/** The API key acts as the owner. Everyone else needs a session from their passkey. */
async function getUserId(c: AppContext): Promise<string | undefined> {
  const header = c.req.header("Authorization");
  // Without the first check, an unset secret would make "Bearer undefined" a valid token.
  if (header !== undefined) return c.env.API_KEY && header === `Bearer ${c.env.API_KEY}` ? OWNER_ID : undefined;

  const auth = createAuth(c.env, new URL(c.req.url).origin);
  return (await auth.api.getSession({ headers: c.req.raw.headers }))?.user.id;
}

app.on(["GET", "POST"], "/auth/*", (c) => createAuth(c.env, new URL(c.req.url).origin).handler(c.req.raw));

const InviteSchema = z.union([
  z.object({ for: z.literal("me") }),
  z.object({ for: z.literal("friend"), name: z.string().trim().min(1).max(100) }),
]);

app.post("/invites", async (c) => {
  const userId = await getUserId(c);
  if (!userId) return c.json({ error: "Unauthorized" }, 401);

  const parsed = InviteSchema.safeParse(await c.req.json().catch(() => undefined));
  if (!parsed.success) return c.json({ error: 'Send {"for":"me"} or {"for":"friend","name":"..."}' }, 400);

  const db = drizzle(c.env.DB);
  if (parsed.data.for === "friend") {
    if (userId !== OWNER_ID) return c.json({ error: "Only the owner can invite people" }, 403);
    return c.json(await createInvite(db, { userId: nanoid(), name: parsed.data.name, validMs: FRIEND_LINK_MS }), 201);
  }

  const [me] = await db.select().from(user).where(eq(user.id, userId));
  return c.json(await createInvite(db, { userId, name: me?.name ?? "Owner", validMs: DEVICE_LINK_MS }), 201);
});

const MAX_LISTED_JOBS = 100;
const DAY_MS = 24 * 60 * 60 * 1000;
/** Every lesson is paid for by the owner. */
const DAILY_LESSONS = { owner: 50, friend: 5 };

app.post("/ingest", async (c) => {
  const userId = await getUserId(c);
  if (!userId) return c.json({ error: "Unauthorized" }, 401);

  const db = drizzle(c.env.DB);
  const jobId = nanoid();
  const now = new Date();

  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "Invalid JSON body" }, 400);
  }

  const parsed = SongInputSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues.map((issue) => issue.message).join("; ") }, 400);
  }
  const input = parsed.data;

  // One transaction, so a job always has its song, and requests sent together cannot all slip under the limit.
  const [, , [{ today }]] = await db.batch([
    db.insert(jobs).values({ id: jobId, userId, status: "pending", createdAt: now, updatedAt: now, retryCount: 0 }),
    db.insert(songInputs).values({
      id: nanoid(),
      jobId,
      title: input.title,
      artist: input.artist,
      sourceLanguage: input.sourceLanguage,
      targetLanguage: input.targetLanguage,
      lyrics: input.lyrics,
      genre: input.genre ?? null,
      learnerLevel: input.learnerLevel ?? null,
      createdAt: now,
    }),
    db
      .select({ today: count() })
      .from(jobs)
      .where(and(eq(jobs.userId, userId), gt(jobs.createdAt, new Date(now.getTime() - DAY_MS)))),
  ]);
  const limit = userId === OWNER_ID ? DAILY_LESSONS.owner : DAILY_LESSONS.friend;
  if (today > limit) {
    await db.batch([
      db.delete(songInputs).where(eq(songInputs.jobId, jobId)),
      db.delete(jobs).where(eq(jobs.id, jobId)),
    ]);
    return c.json({ error: `You can make ${limit} lessons a day. Try again tomorrow.` }, 429);
  }

  await c.env.JOB_QUEUE.send({ jobId } satisfies JobMessage);

  return c.json({ jobId, status: "pending" }, 202);
});

app.get("/jobs", async (c) => {
  const userId = await getUserId(c);
  if (!userId) return c.json({ error: "Unauthorized" }, 401);

  const rows = await drizzle(c.env.DB)
    .select({
      jobId: jobs.id,
      status: jobs.status,
      title: songInputs.title,
      artist: songInputs.artist,
      sourceLanguage: songInputs.sourceLanguage,
      learnerLevel: songInputs.learnerLevel,
      createdAt: jobs.createdAt,
    })
    .from(jobs)
    .innerJoin(songInputs, eq(songInputs.jobId, jobs.id))
    .where(eq(jobs.userId, userId))
    .orderBy(desc(jobs.createdAt))
    .limit(MAX_LISTED_JOBS);
  return c.json({ jobs: rows });
});

app.get("/jobs/:id", async (c) => {
  const userId = await getUserId(c);
  if (!userId) return c.json({ error: "Unauthorized" }, 401);

  const db = drizzle(c.env.DB);
  const jobId = c.req.param("id");

  const [job] = await db.select().from(jobs).where(and(eq(jobs.id, jobId), eq(jobs.userId, userId)));
  if (!job) return c.json({ error: "Not found" }, 404);

  const { title, artist, sourceLanguage, targetLanguage, lyrics, learnerLevel } = await loadSong(db, jobId);
  const song = { title, artist, sourceLanguage, targetLanguage, lyrics, learnerLevel };

  if (job.status !== "complete") {
    return c.json({
      jobId,
      song,
      status: job.status,
      errorMessage: job.errorMessage,
      retryCount: job.retryCount,
    });
  }

  const [plan] = await db
    .select()
    .from(learningPlans)
    .where(eq(learningPlans.jobId, jobId))
    .orderBy(desc(learningPlans.createdAt))
    .limit(1);
  const [concepts] = await db
    .select()
    .from(extractedConcepts)
    .where(eq(extractedConcepts.jobId, jobId))
    .orderBy(desc(extractedConcepts.createdAt))
    .limit(1);

  return c.json({
    jobId,
    song,
    status: job.status,
    concepts: JSON.parse(concepts.data),
    plan: JSON.parse(plan.data),
  });
});

app.get("/health", (c) => c.json({ status: "ok" }));

const MAX_JOB_RETRIES = 3;
// LLM rate limits are per minute, so an immediate retry would hit the same limit.
const RETRY_DELAY_SECONDS = 60;

type Db = ReturnType<typeof drizzle>;

function insertLlmLog(db: Db, jobId: string, stage: "extract" | "plan", log: LlmLog & { error?: string }) {
  return db.insert(llmLogs).values({ id: nanoid(), jobId, stage, ...log, createdAt: new Date() });
}

async function loadSong(db: Db, jobId: string): Promise<SongInput> {
  const [row] = await db.select().from(songInputs).where(eq(songInputs.jobId, jobId));
  if (!row) throw new Error("Song input not found");
  return { ...row, genre: row.genre ?? undefined, learnerLevel: row.learnerLevel ?? undefined };
}

/** Reuses concepts stored by an earlier delivery, so a retry after a planning failure does not extract again. */
async function getOrExtractConcepts(db: Db, song: SongInput, env: Env, jobId: string): Promise<ExtractedConcepts> {
  const [stored] = await db
    .select()
    .from(extractedConcepts)
    .where(eq(extractedConcepts.jobId, jobId))
    .orderBy(desc(extractedConcepts.createdAt))
    .limit(1);
  if (stored) return JSON.parse(stored.data) as ExtractedConcepts;

  const { concepts, log } = await extractConcepts(song, env, jobId, async (rejected) => {
    await insertLlmLog(db, jobId, "extract", rejected);
  });
  await db.batch([
    db.insert(extractedConcepts).values({
      id: nanoid(),
      jobId,
      promptVersion: log.promptVersion,
      data: JSON.stringify(concepts),
      createdAt: new Date(),
    }),
    insertLlmLog(db, jobId, "extract", log),
  ]);
  return concepts;
}

async function processJob(db: Db, env: Env, jobId: string, logger: Logger): Promise<void> {
  const [job] = await db.select().from(jobs).where(eq(jobs.id, jobId));
  // Queues can deliver a message more than once.
  if (!job || job.status === "complete" || job.status === "failed") {
    logger.warn("Skipping delivery", { status: job?.status ?? "not found" });
    return;
  }

  await db.update(jobs).set({ status: "processing", updatedAt: new Date() }).where(eq(jobs.id, jobId));

  const song = await loadSong(db, jobId);
  const concepts = await getOrExtractConcepts(db, song, env, jobId);
  const { plan, log } = await generatePlan(song, concepts, env, jobId, async (rejected) => {
    await insertLlmLog(db, jobId, "plan", rejected);
  });

  // One transaction, so a job never holds a plan without being complete.
  await db.batch([
    db.insert(learningPlans).values({
      id: nanoid(),
      jobId,
      promptVersion: log.promptVersion,
      data: JSON.stringify(plan),
      createdAt: new Date(),
    }),
    insertLlmLog(db, jobId, "plan", log),
    db.update(jobs).set({ status: "complete", updatedAt: new Date() }).where(eq(jobs.id, jobId)),
  ]);
  logger.info("Job completed successfully");
}

export default {
  fetch: app.fetch,

  async queue(batch: MessageBatch<JobMessage>, env: Env): Promise<void> {
    for (const msg of batch.messages) {
      const { jobId } = msg.body;
      const db = drizzle(env.DB);
      const logger = createLogger(jobId);

      try {
        logger.info("Processing job from queue");
        await processJob(db, env, jobId, logger);
        msg.ack();
      } catch (error) {
        const errorMessage = error instanceof Error ? error.message : String(error);
        logger.error("Job processing failed", { error: errorMessage });

        const [job] = await db.select().from(jobs).where(eq(jobs.id, jobId));
        const currentRetryCount = (job?.retryCount ?? 0) + 1;

        if (currentRetryCount >= MAX_JOB_RETRIES) {
          await db
            .update(jobs)
            .set({
              status: "failed",
              errorMessage,
              retryCount: currentRetryCount,
              updatedAt: new Date(),
            })
            .where(eq(jobs.id, jobId));
          logger.error(`Job failed permanently after ${currentRetryCount} retries`);
          msg.ack();
        } else {
          await db
            .update(jobs)
            .set({
              status: "pending",
              retryCount: currentRetryCount,
              updatedAt: new Date(),
            })
            .where(eq(jobs.id, jobId));
          logger.info(`Scheduling retry ${currentRetryCount}/${MAX_JOB_RETRIES}`);
          msg.retry({ delaySeconds: RETRY_DELAY_SECONDS });
        }
      }
    }
  },
};
