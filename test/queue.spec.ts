import { applyD1Migrations, env, createExecutionContext, createMessageBatch, getQueueResult } from 'cloudflare:test';
import { beforeAll, describe, it, expect, vi } from 'vitest';

// Mock the pipeline to prevent real LLM calls
vi.mock('../src/pipeline/extract', () => ({
	extractConcepts: vi.fn().mockResolvedValue({
		concepts: {
			level: 'B1',
			phrases: [{ phrase: 'Para bailar la bamba', meaning: 'to dance the bamba', explanation: 'para + infinitive', words: [], type: 'standard', register: 'neutral', difficulty: 1 }],
			culturalNotes: ['Traditional Mexican folk song'],
		},
		log: {
			promptVersion: 'extract-v1',
			modelId: 'openai/gpt-oss-20b',
			inputTokens: 100,
			outputTokens: 200,
			durationMs: 500,
			rawRequest: '{}',
			rawResponse: '{}',
		},
	}),
}));

vi.mock('../src/pipeline/plan', () => ({
	generatePlan: vi.fn().mockResolvedValue({
		plan: {
			summary: 'Learn core vocabulary',
			estimatedHours: 1.5,
			units: [{ order: 1, title: 'Core Vocab', focusType: 'vocabulary', items: ['bailar'], exercises: [{ type: 'gap-fill', prompt: 'Para ___ la bamba', answer: 'bailar', hint: 'to dance' }], reviewSchedule: { initialReviewDays: 1, intervals: [3, 7] } }],
		},
		log: {
			promptVersion: 'plan-v1',
			modelId: 'openai/gpt-oss-20b',
			inputTokens: 200,
			outputTokens: 300,
			durationMs: 800,
			rawRequest: '{}',
			rawResponse: '{}',
		},
	}),
}));

vi.mock('../src/pipeline/translate', () => ({
	translateLines: vi.fn().mockResolvedValue({
		lines: [{ line: 'hola mundo', translation: 'hello world', words: [] }],
		logs: [{ promptVersion: 'translate-v1', modelId: 'test', inputTokens: 1, outputTokens: 1, durationMs: 1, rawRequest: '{}', rawResponse: '{}' }],
	}),
}));

import worker from '../src/index';

beforeAll(() => applyD1Migrations(env.DB, env.TEST_MIGRATIONS));

type QueueMessage = { jobId: string };

async function seedJob(jobId: string, { status = 'pending', retryCount = 0, lyrics = 'hola mundo', learnerLevel = null as string | null } = {}) {
	const now = Math.floor(Date.now() / 1000);
	await env.DB.batch([
		env.DB.prepare('INSERT INTO jobs (id, status, created_at, updated_at, retry_count) VALUES (?, ?, ?, ?, ?)').bind(jobId, status, now, now, retryCount),
		env.DB.prepare(
			'INSERT INTO song_inputs (id, job_id, title, artist, source_language, target_language, lyrics, learner_level, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
		).bind(`song-${jobId}`, jobId, 'Test', 'Test', 'es', 'en', lyrics, learnerLevel, now),
	]);
}

async function deliver(jobId: string) {
	const batch = createMessageBatch<QueueMessage>('lyric-jobs', [{ id: `msg-${jobId}`, timestamp: new Date(), attempts: 1, body: { jobId } }]);
	await worker.queue(batch, env);
	return getQueueResult(batch, createExecutionContext());
}

async function count(table: string, jobId: string) {
	return env.DB.prepare(`SELECT count(*) FROM ${table} WHERE job_id = ?`).bind(jobId).first<number>('count(*)');
}

describe('Queue consumer', () => {
	it('processes a job message and marks it complete', async () => {
		const jobId = 'queue-test-1';
		await seedJob(jobId);

		const batch = createMessageBatch<QueueMessage>('lyric-jobs', [
			{ id: 'msg-1', timestamp: new Date(), attempts: 1, body: { jobId } },
		]);
		const ctx = createExecutionContext();
		await worker.queue(batch, env);
		const result = await getQueueResult(batch, ctx);

		expect(result.outcome).toBe('ok');
		expect(result.explicitAcks).toContain('msg-1');

		// Verify the job is now complete
		const job = await env.DB.prepare('SELECT * FROM jobs WHERE id = ?').bind(jobId).first();
		expect(job).toBeTruthy();
		expect(job!.status).toBe('complete');

		// Verify extracted concepts were stored
		const concepts = await env.DB.prepare('SELECT * FROM extracted_concepts WHERE job_id = ?').bind(jobId).first();
		expect(concepts).toBeTruthy();
		expect(concepts!.prompt_version).toBe('extract-v1');

		// Verify learning plan was stored
		const plan = await env.DB.prepare('SELECT * FROM learning_plans WHERE job_id = ?').bind(jobId).first();
		expect(plan).toBeTruthy();
		expect(plan!.prompt_version).toBe('plan-v1');

		// Verify LLM logs for both stages
		const logs = await env.DB.prepare('SELECT * FROM llm_logs WHERE job_id = ? ORDER BY stage').bind(jobId).all();
		expect(logs.results).toHaveLength(3);
		expect(logs.results.map(({ stage }) => stage)).toEqual(['extract', 'plan', 'translate']);
	});

	it('stores the translated lines with the notes', async () => {
		await seedJob('queue-test-lines');
		await deliver('queue-test-lines');
		const data = await env.DB.prepare('SELECT data FROM extracted_concepts WHERE job_id = ?').bind('queue-test-lines').first<string>('data');
		expect(JSON.parse(data!)).toMatchObject({ phrases: [{ phrase: 'Para bailar la bamba' }], lines: [{ translation: 'hello world' }] });
	});

	it('writes new notes when the stored ones have the older form', async () => {
		const jobId = 'queue-test-older-notes';
		await seedJob(jobId);
		const older = JSON.stringify({ level: 'A1', vocabulary: [], grammarPatterns: [], culturalNotes: [] });
		await env.DB.prepare('INSERT INTO extracted_concepts (id, job_id, prompt_version, data, created_at) VALUES (?, ?, ?, ?, 1)').bind(jobId, jobId, 'old', older).run();
		const result = await deliver(jobId);
		expect(result.explicitAcks).toContain(`msg-${jobId}`);
		const { generatePlan } = await import('../src/pipeline/plan');
		expect(vi.mocked(generatePlan).mock.lastCall![1]).toHaveProperty('phrases');
	});

	it('sets job status to processing during execution', async () => {
		const { extractConcepts } = await import('../src/pipeline/extract');
		const mockedExtract = vi.mocked(extractConcepts);

		const jobId = 'queue-test-status';
		await seedJob(jobId);

		let statusDuringProcessing: string | null = null;
		mockedExtract.mockImplementationOnce(async () => {
			const job = await env.DB.prepare('SELECT status FROM jobs WHERE id = ?').bind(jobId).first();
			statusDuringProcessing = job!.status as string;
			return {
				concepts: {
					level: 'A1' as const,
					phrases: [],
					culturalNotes: [],
				},
				log: {
					promptVersion: 'extract-v1', modelId: 'test', inputTokens: 0, outputTokens: 0, durationMs: 0, rawRequest: '{}', rawResponse: '{}',
				},
			};
		});

		const batch = createMessageBatch<QueueMessage>('lyric-jobs', [
			{
				id: 'msg-status',
				timestamp: new Date(),
				attempts: 1,
				body: { jobId },
			},
		]);
		const ctx = createExecutionContext();
		await worker.queue(batch, env);
		await getQueueResult(batch, ctx);

		expect(statusDuringProcessing).toBe('processing');
	});

	it('retries the message on failure', async () => {
		const { extractConcepts } = await import('../src/pipeline/extract');
		const mockedExtract = vi.mocked(extractConcepts);
		mockedExtract.mockRejectedValueOnce(new Error('LLM timeout'));

		const jobId = 'queue-test-retry';
		await seedJob(jobId);

		const batch = createMessageBatch<QueueMessage>('lyric-jobs', [
			{
				id: 'msg-retry',
				timestamp: new Date(),
				attempts: 1,
				body: { jobId },
			},
		]);
		const ctx = createExecutionContext();
		const retry = vi.spyOn(batch.messages[0], 'retry');
		await worker.queue(batch, env);
		const result = await getQueueResult(batch, ctx);

		// Individual message should be retried
		expect((result as any).retryMessages).toContainEqual(expect.objectContaining({ msgId: 'msg-retry' }));
		// Long enough for a per-minute rate limit to reset
		expect(retry.mock.lastCall?.[0]?.delaySeconds).toBeGreaterThanOrEqual(60);

		// Job should have incremented retry count
		const job = await env.DB.prepare('SELECT * FROM jobs WHERE id = ?').bind(jobId).first();
		expect(job!.retry_count).toBe(1);
		expect(job!.status).toBe('pending');
	});

	it('marks job as failed after max retries', async () => {
		const { extractConcepts } = await import('../src/pipeline/extract');
		const mockedExtract = vi.mocked(extractConcepts);
		mockedExtract.mockRejectedValueOnce(new Error('LLM timeout'));

		const jobId = 'queue-test-maxretry';
		await seedJob(jobId, { retryCount: 3 });

		const batch = createMessageBatch<QueueMessage>('lyric-jobs', [
			{
				id: 'msg-maxretry',
				timestamp: new Date(),
				attempts: 4,
				body: { jobId },
			},
		]);
		const ctx = createExecutionContext();
		await worker.queue(batch, env);
		const result = await getQueueResult(batch, ctx);

		// Message should be acked (not retried) — we've given up
		const msgResult = result.explicitAcks;
		expect(msgResult).toContain('msg-maxretry');

		// Job should be failed
		const job = await env.DB.prepare('SELECT * FROM jobs WHERE id = ?').bind(jobId).first();
		expect(job!.status).toBe('failed');
		expect(job!.error_message).toContain('LLM timeout');
	});

	it('passes the stored song to extraction', async () => {
		const { extractConcepts } = await import('../src/pipeline/extract');
		await seedJob('queue-test-song', { lyrics: 'letra guardada', learnerLevel: 'C1' });
		await deliver('queue-test-song');
		expect(vi.mocked(extractConcepts).mock.lastCall![0]).toMatchObject({ lyrics: 'letra guardada', sourceLanguage: 'es', learnerLevel: 'C1' });
	});

	it('reuses stored concepts when planning failed on an earlier delivery', async () => {
		const { extractConcepts } = await import('../src/pipeline/extract');
		const { generatePlan } = await import('../src/pipeline/plan');
		vi.mocked(generatePlan).mockRejectedValueOnce(new Error('plan failed'));
		vi.mocked(extractConcepts).mockClear();
		const jobId = 'queue-test-reuse';
		await seedJob(jobId);

		await deliver(jobId);
		await deliver(jobId);

		expect(extractConcepts).toHaveBeenCalledTimes(1);
		expect(await count('extracted_concepts', jobId)).toBe(1);
		expect(await count('learning_plans', jobId)).toBe(1);
		expect(await env.DB.prepare('SELECT status FROM jobs WHERE id = ?').bind(jobId).first('status')).toBe('complete');
	});

	it('does no work when a completed job is delivered again', async () => {
		const jobId = 'queue-test-redelivery';
		await seedJob(jobId);
		await deliver(jobId);
		const result = await deliver(jobId);

		expect(result.explicitAcks).toContain(`msg-${jobId}`);
		expect(await count('learning_plans', jobId)).toBe(1);
		expect(await count('llm_logs', jobId)).toBe(3);
	});

	it('stores rejected LLM output with its reason', async () => {
		const { extractConcepts } = await import('../src/pipeline/extract');
		vi.mocked(extractConcepts).mockImplementationOnce(async (_song, _env, _jobId, onRejected) => {
			await onRejected!({
				promptVersion: 'extract-v1', modelId: 'test', inputTokens: 1, outputTokens: 1, durationMs: 1, rawRequest: '{}', rawResponse: '{"bad":true}', error: 'no good',
			});
			throw new Error('gave up');
		});
		await seedJob('queue-test-rejected');
		await deliver('queue-test-rejected');

		const row = await env.DB.prepare('SELECT * FROM llm_logs WHERE job_id = ?').bind('queue-test-rejected').first();
		expect(row).toMatchObject({ stage: 'extract', raw_response: '{"bad":true}', error: 'no good' });
	});
});
