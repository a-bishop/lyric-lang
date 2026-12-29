import { applyD1Migrations, env, createExecutionContext } from 'cloudflare:test';
import { beforeAll, describe, it, expect, vi, beforeEach } from 'vitest';

import worker from '../src/index';
import { MAX_LYRICS_LENGTH } from '../src/validation';

const IncomingRequest = Request<unknown, IncomingRequestCfProperties>;

const AUTH_HEADER = { Authorization: 'Bearer test-api-key' };

const VALID_BODY = {
	title: 'La Bamba',
	artist: 'Ritchie Valens',
	sourceLanguage: 'es',
	targetLanguage: 'en',
	lyrics: 'Para bailar la bamba se necesita una poca de gracia',
};

// A queued song would be delivered in the background, after its test's database is gone.
beforeEach(() => void vi.spyOn(env.JOB_QUEUE, 'send').mockReset().mockResolvedValue(undefined as never));
beforeAll(() => applyD1Migrations(env.DB, env.TEST_MIGRATIONS));

async function fetchWorker(path: string, init?: RequestInit<IncomingRequestCfProperties>) {
	const request = new IncomingRequest(`http://localhost${path}`, init);
	const ctx = createExecutionContext();
	const response = await worker.fetch(request, env, ctx);
	// Don't await waitUntil — the background processJob will fail without a real LLM
	// We only care about the HTTP response layer in these tests
	return response;
}

describe('GET /health', () => {
	it('returns 200 with ok status', async () => {
		const res = await fetchWorker('/health');
		expect(res.status).toBe(200);
		expect(await res.json()).toEqual({ status: 'ok' });
	});
});

describe('POST /ingest', () => {
	it('returns 401 without auth header', async () => {
		const res = await fetchWorker('/ingest', {
			method: 'POST',
			body: JSON.stringify(VALID_BODY),
			headers: { 'Content-Type': 'application/json' },
		});
		expect(res.status).toBe(401);
		const body = await res.json<{ error: string }>();
		expect(body.error).toBe('Unauthorized');
	});

	it('returns 401 with wrong token', async () => {
		const res = await fetchWorker('/ingest', {
			method: 'POST',
			body: JSON.stringify(VALID_BODY),
			headers: { ...AUTH_HEADER, Authorization: 'Bearer wrong-key', 'Content-Type': 'application/json' },
		});
		expect(res.status).toBe(401);
	});

	it('rejects every token when API_KEY is not configured', async () => {
		const request = new IncomingRequest('http://localhost/jobs/x', { headers: { Authorization: 'Bearer undefined' } });
		const res = await worker.fetch(request, { ...env, API_KEY: undefined as unknown as string }, createExecutionContext());
		expect(res.status).toBe(401);
	});

	it.each([
		['lyrics over the limit', { ...VALID_BODY, lyrics: 'a'.repeat(MAX_LYRICS_LENGTH + 1) }],
		['blank lyrics', { ...VALID_BODY, lyrics: '   ' }],
		['non-string lyrics', { ...VALID_BODY, lyrics: 42 }],
		['an unknown learner level', { ...VALID_BODY, learnerLevel: 'expert' }],
		['a non-object body', null],
	])('returns 400 for %s', async (_name, body) => {
		const res = await fetchWorker('/ingest', {
			method: 'POST',
			body: JSON.stringify(body),
			headers: { ...AUTH_HEADER, 'Content-Type': 'application/json' },
		});
		expect(res.status).toBe(400);
	});

	it.each([
		['C1', 'C1'],
		[undefined, null],
	])('stores learner level %s as %s', async (learnerLevel, stored) => {
		const res = await fetchWorker('/ingest', {
			method: 'POST',
			body: JSON.stringify({ ...VALID_BODY, learnerLevel }),
			headers: { ...AUTH_HEADER, 'Content-Type': 'application/json' },
		});
		const { jobId } = await res.json<{ jobId: string }>();
		const row = await env.DB.prepare('SELECT learner_level FROM song_inputs WHERE job_id = ?').bind(jobId).first();
		expect(row?.learner_level).toBe(stored);
	});

	it('accepts lyrics at the limit and queues only the job ID', async () => {
		const send = vi.fn();
		const request = new IncomingRequest('http://localhost/ingest', {
			method: 'POST',
			body: JSON.stringify({ ...VALID_BODY, lyrics: 'a'.repeat(MAX_LYRICS_LENGTH) }),
			headers: { ...AUTH_HEADER, 'Content-Type': 'application/json' },
		});
		const res = await worker.fetch(request, { ...env, JOB_QUEUE: { send } as unknown as Queue }, createExecutionContext());
		expect(res.status).toBe(202);
		const { jobId } = await res.json<{ jobId: string }>();
		expect(send).toHaveBeenCalledExactlyOnceWith({ jobId });
	});

	it('returns 400 for invalid JSON', async () => {
		const res = await fetchWorker('/ingest', {
			method: 'POST',
			body: 'not json',
			headers: { ...AUTH_HEADER, 'Content-Type': 'application/json' },
		});
		expect(res.status).toBe(400);
		const body = await res.json<{ error: string }>();
		expect(body.error).toBe('Invalid JSON body');
	});

	it('returns 400 when required fields are missing', async () => {
		const res = await fetchWorker('/ingest', {
			method: 'POST',
			body: JSON.stringify({ title: 'Test' }),
			headers: { ...AUTH_HEADER, 'Content-Type': 'application/json' },
		});
		expect(res.status).toBe(400);
		const body = await res.json<{ error: string }>();
		expect(body.error).toContain('required');
	});

	it('returns 202 with jobId for valid request', async () => {
		const res = await fetchWorker('/ingest', {
			method: 'POST',
			body: JSON.stringify(VALID_BODY),
			headers: { ...AUTH_HEADER, 'Content-Type': 'application/json' },
		});
		expect(res.status).toBe(202);
		const body = await res.json<{ jobId: string; status: string }>();
		expect(body.jobId).toBeDefined();
		expect(typeof body.jobId).toBe('string');
		expect(body.status).toBe('pending');
	});

	it('creates job and song_input records in D1', async () => {
		const res = await fetchWorker('/ingest', {
			method: 'POST',
			body: JSON.stringify(VALID_BODY),
			headers: { ...AUTH_HEADER, 'Content-Type': 'application/json' },
		});
		const { jobId } = await res.json<{ jobId: string }>();

		const jobResult = await env.DB.prepare('SELECT * FROM jobs WHERE id = ?').bind(jobId).first();
		expect(jobResult).toBeTruthy();
		expect(jobResult!.status).toBe('pending');
		expect(jobResult!.retry_count).toBe(0);

		const inputResult = await env.DB.prepare('SELECT * FROM song_inputs WHERE job_id = ?').bind(jobId).first();
		expect(inputResult).toBeTruthy();
		expect(inputResult!.title).toBe('La Bamba');
		expect(inputResult!.artist).toBe('Ritchie Valens');
		expect(inputResult!.source_language).toBe('es');
	});
});

function insertSong(jobId: string) {
	return env.DB.prepare(
		'INSERT INTO song_inputs (id, job_id, title, artist, source_language, target_language, lyrics, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
	).bind(`song-${jobId}`, jobId, 'La Bamba', 'Ritchie Valens', 'es', 'en', VALID_BODY.lyrics, 0).run();
}

describe('GET /jobs/:id', () => {
	it('returns 401 without auth', async () => {
		const res = await fetchWorker('/jobs/nonexistent');
		expect(res.status).toBe(401);
	});

	it('returns 404 for non-existent job', async () => {
		const res = await fetchWorker('/jobs/nonexistent', {
			headers: AUTH_HEADER,
		});
		expect(res.status).toBe(404);
		const body = await res.json<{ error: string }>();
		expect(body.error).toBe('Not found');
	});

	it('returns pending status for in-progress job', async () => {
		// Insert a job directly into D1
		const jobId = 'test-job-1';
		const now = Math.floor(Date.now() / 1000);
		await env.DB.prepare(
			'INSERT INTO jobs (id, status, created_at, updated_at, retry_count) VALUES (?, ?, ?, ?, ?)'
		).bind(jobId, 'processing', now, now, 0).run();
		await insertSong(jobId);

		const res = await fetchWorker(`/jobs/${jobId}`, { headers: AUTH_HEADER });
		expect(res.status).toBe(200);
		const body = await res.json<{ jobId: string; status: string }>();
		expect(body.jobId).toBe(jobId);
		expect(body.status).toBe('processing');
	});

	it('returns complete job with concepts and plan', async () => {
		const jobId = 'test-job-complete';
		const now = Math.floor(Date.now() / 1000);

		const mockConcepts = {
			level: 'B1',
			vocabulary: [{ term: 'bailar', type: 'standard', register: 'informal', definition: 'to dance', exampleLine: 'Para bailar', difficulty: 1 }],
			grammarPatterns: [],
			culturalNotes: ['La Bamba is a traditional Mexican folk song'],
		};

		const mockPlan = {
			summary: 'Learn core vocabulary from La Bamba',
			estimatedHours: 1.5,
			units: [{ order: 1, title: 'Core Vocab', focusType: 'vocabulary', items: ['bailar'], exercises: [], reviewSchedule: { initialReviewDays: 1, intervals: [3, 7] } }],
		};

		await env.DB.prepare(
			'INSERT INTO jobs (id, status, created_at, updated_at, retry_count) VALUES (?, ?, ?, ?, ?)'
		).bind(jobId, 'complete', now, now, 0).run();
		await insertSong(jobId);

		await env.DB.prepare(
			'INSERT INTO extracted_concepts (id, job_id, prompt_version, data, created_at) VALUES (?, ?, ?, ?, ?)'
		).bind('ec-1', jobId, 'extract-v1', JSON.stringify(mockConcepts), now).run();

		await env.DB.prepare(
			'INSERT INTO learning_plans (id, job_id, prompt_version, data, created_at) VALUES (?, ?, ?, ?, ?)'
		).bind('lp-1', jobId, 'plan-v1', JSON.stringify(mockPlan), now).run();

		const res = await fetchWorker(`/jobs/${jobId}`, { headers: AUTH_HEADER });
		expect(res.status).toBe(200);
		const body = await res.json<{ jobId: string; status: string; concepts: typeof mockConcepts; plan: typeof mockPlan }>();
		expect(body.status).toBe('complete');
		expect(body.concepts.level).toBe('B1');
		expect(body.concepts.vocabulary).toHaveLength(1);
		expect(body.concepts.vocabulary[0].term).toBe('bailar');
		expect(body.plan.summary).toContain('La Bamba');
		expect(body.plan.units).toHaveLength(1);
	});

	it('returns failed job with error message', async () => {
		const jobId = 'test-job-failed';
		const now = Math.floor(Date.now() / 1000);
		await env.DB.prepare(
			'INSERT INTO jobs (id, status, created_at, updated_at, error_message, retry_count) VALUES (?, ?, ?, ?, ?, ?)'
		).bind(jobId, 'failed', now, now, 'LLM timeout', 3).run();
		await insertSong(jobId);

		const res = await fetchWorker(`/jobs/${jobId}`, { headers: AUTH_HEADER });
		expect(res.status).toBe(200);
		const body = await res.json<{ jobId: string; status: string; errorMessage: string; retryCount: number }>();
		expect(body.status).toBe('failed');
		expect(body.errorMessage).toBe('LLM timeout');
		expect(body.retryCount).toBe(3);
	});
});

describe('GET /jobs', () => {
	it('returns 401 without auth header', async () => {
		expect((await fetchWorker('/jobs')).status).toBe(401);
	});

	it('lists songs newest first, and each job returns its song', async () => {
		vi.useFakeTimers({ toFake: ['Date'] });
		const ids: string[] = [];
		for (const [i, title] of ['Older', 'Newer'].entries()) {
			vi.setSystemTime(new Date(2040, 0, 1 + i));
			const res = await fetchWorker('/ingest', { method: 'POST', body: JSON.stringify({ ...VALID_BODY, title }), headers: AUTH_HEADER });
			ids.unshift((await res.json<{ jobId: string }>()).jobId);
		}
		vi.useRealTimers();

		const { jobs } = await (await fetchWorker('/jobs', { headers: AUTH_HEADER })).json<{ jobs: { jobId: string; title: string }[] }>();
		expect(jobs.slice(0, 2)).toMatchObject([{ jobId: ids[0], title: 'Newer' }, { jobId: ids[1], title: 'Older' }]);

		const job = await (await fetchWorker(`/jobs/${ids[1]}`, { headers: AUTH_HEADER })).json();
		expect(job).toMatchObject({ status: 'pending', song: { title: 'Older', lyrics: VALID_BODY.lyrics } });
	});
});
