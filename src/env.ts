export interface Env {
  DB: D1Database;
  /** Recordings as raw PCM, named by clipId. */
  RECORDINGS: R2Bucket;
  /** The built front end. */
  ASSETS: Fetcher;
  JOB_QUEUE: Queue;
  ANTHROPIC_API_KEY: string;
  ANTHROPIC_MODEL: string;
  OPENAI_API_KEY: string;
  API_KEY: string;
  BETTER_AUTH_SECRET: string;
}
