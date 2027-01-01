import { CEFR_LEVELS } from "../types";
import { index, integer, primaryKey, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

export * from "./auth-schema";

/** Account that the API key acts as. Its first passkey needs a link made with the key. */
export const OWNER_ID = "owner";

/** One-time links that let someone register a passkey for the account userId. */
export const invites = sqliteTable("invites", {
  tokenHash: text("token_hash").primaryKey(),
  /** The account is created when the link is used, so it may not exist yet. */
  userId: text("user_id").notNull(),
  name: text("name").notNull(),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
  expiresAt: integer("expires_at", { mode: "timestamp" }).notNull(),
  usedAt: integer("used_at", { mode: "timestamp" }),
});

export const jobs = sqliteTable(
  "jobs",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").notNull().default(OWNER_ID),
    status: text("status", {
      enum: ["pending", "processing", "complete", "failed"],
    })
      .notNull()
      .default("pending"),
    createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp" }).notNull(),
    errorMessage: text("error_message"),
    retryCount: integer("retry_count").notNull().default(0),
    /** The owner offers this lesson to everyone who starts a new one. */
    starter: integer("starter", { mode: "boolean" }).notNull().default(false),
    /** The starter lesson this is a copy of. Not a reference, because the copy outlives it. */
    copiedFrom: text("copied_from"),
  },
  // Rows without copiedFrom never clash, because SQLite treats nulls as different.
  (table) => [uniqueIndex("jobs_one_copy_each_idx").on(table.userId, table.copiedFrom)],
);

export const songInputs = sqliteTable("song_inputs", {
  id: text("id").primaryKey(),
  jobId: text("job_id")
    .notNull()
    .references(() => jobs.id),
  title: text("title").notNull(),
  artist: text("artist").notNull(),
  sourceLanguage: text("source_language").notNull(),
  targetLanguage: text("target_language").notNull(),
  lyrics: text("lyrics").notNull(),
  genre: text("genre"),
  songUrl: text("song_url"),
  learnerLevel: text("learner_level", { enum: CEFR_LEVELS }),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
});

export const extractedConcepts = sqliteTable("extracted_concepts", {
  id: text("id").primaryKey(),
  jobId: text("job_id")
    .notNull()
    .references(() => jobs.id),
  promptVersion: text("prompt_version").notNull(),
  data: text("data").notNull(),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
});

export const learningPlans = sqliteTable("learning_plans", {
  id: text("id").primaryKey(),
  jobId: text("job_id")
    .notNull()
    .references(() => jobs.id),
  promptVersion: text("prompt_version").notNull(),
  data: text("data").notNull(),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
});

/** The latest marked answer to each exercise. */
export const markedAnswers = sqliteTable(
  "marked_answers",
  {
    jobId: text("job_id")
      .notNull()
      .references(() => jobs.id),
    /** Position in the lesson, counted from 0 across all units. */
    exercise: integer("exercise").notNull(),
    answer: text("answer").notNull(),
    verdict: text("verdict", { enum: ["right", "nearly", "wrong"] }).notNull(),
    correction: text("correction").notNull(),
    feedback: text("feedback").notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp" }).notNull(),
  },
  (table) => [primaryKey({ columns: [table.jobId, table.exercise] })],
);

/** Recordings made before they were kept in R2. Each moves there the next time it is played. */
export const speechClips = sqliteTable("speech_clips", {
  id: text("id").primaryKey(),
  /** Base64, 24 kHz 16-bit mono. */
  pcm: text("pcm").notNull(),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
});

/** One row for each paid request a person made, to enforce daily limits. */
export const paidRequests = sqliteTable(
  "paid_requests",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").notNull(),
    kind: text("kind", { enum: ["lesson", "mark", "speech"] }).notNull(),
    createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
  },
  (table) => [index("paid_requests_user_idx").on(table.userId, table.kind, table.createdAt)],
);

export const llmLogs = sqliteTable("llm_logs", {
  id: text("id").primaryKey(),
  jobId: text("job_id")
    .notNull()
    .references(() => jobs.id),
  stage: text("stage").notNull(),
  promptVersion: text("prompt_version").notNull(),
  modelId: text("model_id").notNull(),
  inputTokens: integer("input_tokens"),
  outputTokens: integer("output_tokens"),
  durationMs: integer("duration_ms"),
  rawRequest: text("raw_request").notNull(),
  rawResponse: text("raw_response").notNull(),
  /** Why the response was rejected; null when it was used. */
  error: text("error"),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
});
