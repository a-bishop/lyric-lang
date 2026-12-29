import type { CefrLevel, ExtractedConcepts, LearningPlan, SongInput } from "../../src/types";

export type JobStatus = "pending" | "processing" | "complete" | "failed";

export interface JobSummary {
  jobId: string;
  status: JobStatus;
  title: string;
  artist: string;
  sourceLanguage: string;
  learnerLevel: CefrLevel | null;
}

export type Lesson = { jobId: string; song: SongInput } & (
  | { status: "complete"; concepts: ExtractedConcepts; plan: LearningPlan }
  | { status: "pending" | "processing" | "failed" }
);

export type InviteRequest = { for: "me" } | { for: "friend"; name: string };

export class SignedOutError extends Error {}

/** Signs requests with the session cookie, or with the API key when one is given. */
async function request<T>(path: string, init: RequestInit = {}, apiKey?: string): Promise<T> {
  const response = await fetch(path, {
    ...init,
    headers: { "Content-Type": "application/json", ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}) },
  });
  if (response.status === 401) throw new SignedOutError(apiKey ? "That key isn't right." : "Sign in again.");

  const body = (await response.json().catch(() => ({}))) as T & { error?: string };
  if (!response.ok) throw new Error(body.error ?? `The server answered with error ${response.status}.`);
  return body;
}

export const createInvite = (invite: InviteRequest, apiKey?: string): Promise<{ token: string }> =>
  request("/invites", { method: "POST", body: JSON.stringify(invite) }, apiKey);

export const listLessons = async (): Promise<JobSummary[]> => (await request<{ jobs: JobSummary[] }>("/jobs")).jobs;

export const getLesson = (jobId: string): Promise<Lesson> => request(`/jobs/${encodeURIComponent(jobId)}`);

export const createLesson = (song: SongInput): Promise<{ jobId: string }> =>
  request("/ingest", { method: "POST", body: JSON.stringify(song) });
