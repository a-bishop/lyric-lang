import type { CefrLevel, LearningPlan, LyricsMatch, MarkedAnswer, SongInput, StoredConcepts } from "../../src/types";

import { exampleSpeechUrl, findExample, loadExample, markExample } from "./examples";

export type JobStatus = "pending" | "processing" | "complete" | "failed";

export interface JobSummary {
  jobId: string;
  status: JobStatus;
  title: string;
  artist: string;
  sourceLanguage: string;
  learnerLevel: CefrLevel | null;
  /** Null until an answer has been checked. */
  score: { right: number; total: number } | null;
}

/** A finished lesson that the owner offers to everyone. */
export type Starter = Pick<JobSummary, "jobId" | "title" | "artist" | "sourceLanguage" | "learnerLevel">;

export type Lesson = { jobId: string; song: SongInput } & (
  | { status: "complete"; concepts: StoredConcepts; plan: LearningPlan; answers: MarkedAnswer[]; starter?: boolean }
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

export function getLesson(jobId: string): Promise<Lesson> {
  const example = findExample(jobId);
  return example ? loadExample(example) : request(`/jobs/${encodeURIComponent(jobId)}`);
}

export const createLesson = (song: SongInput): Promise<{ jobId: string }> =>
  request("/ingest", { method: "POST", body: JSON.stringify(song) });

export const findLyrics = (query: string): Promise<{ songUrl?: string; matches: LyricsMatch[] }> =>
  request(`/lyrics?${new URLSearchParams({ q: query })}`);

export async function checkAnswer(jobId: string, exercise: number, answer: string): Promise<MarkedAnswer> {
  const example = findExample(jobId);
  if (example) {
    const { plan } = await loadExample(example);
    return { exercise, answer, ...markExample(plan.units.flatMap((unit) => unit.exercises)[exercise], answer) };
  }
  return request(`/jobs/${encodeURIComponent(jobId)}/answers`, { method: "POST", body: JSON.stringify({ exercise, answer }) });
}

/** note is a Note's speech value, such as "phrase/2". */
export const speechUrl = (jobId: string, note: string): string =>
  findExample(jobId) ? exampleSpeechUrl(jobId, note) : `/jobs/${encodeURIComponent(jobId)}/speech/${note}`;

export const listStarters = async (): Promise<Starter[]> => (await request<{ starters: Starter[] }>("/starters")).starters;

/** Returns the person's own copy of the lesson. */
export const openStarter = (jobId: string): Promise<{ jobId: string }> =>
  request(`/starters/${encodeURIComponent(jobId)}`, { method: "POST" });

export const setStarter = (jobId: string, starter: boolean): Promise<{ starter: boolean }> =>
  request(`/jobs/${encodeURIComponent(jobId)}/starter`, { method: "PUT", body: JSON.stringify({ starter }) });

export const removeLesson = (jobId: string): Promise<unknown> =>
  request(`/jobs/${encodeURIComponent(jobId)}`, { method: "DELETE" });
