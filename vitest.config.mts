import { fileURLToPath } from 'node:url';
import { defineWorkersConfig, readD1Migrations } from '@cloudflare/vitest-pool-workers/config';

export default defineWorkersConfig({
	resolve: { alias: { tslib: fileURLToPath(import.meta.resolve('tslib/tslib.es6.mjs')) } },
	test: {
		deps: {
			// The passkey plugin's dependencies mix module formats, which the Workers test runtime cannot import directly.
			optimizer: { ssr: { enabled: true, include: ['@better-auth/passkey'] } },
		},
		poolOptions: {
			workers: {
				wrangler: { configPath: './wrangler.toml' },
				miniflare: {
					bindings: {
						API_KEY: 'test-api-key',
						BETTER_AUTH_SECRET: 'test-secret-that-is-at-least-32-characters',
						OPENAI_API_KEY: 'test-openai-key',
						TEST_MIGRATIONS: await readD1Migrations('./src/db/migrations'),
					},
					d1Databases: {
						DB: {
							id: 'test-db',
						},
					},
					queues: {
						'lyric-jobs': {},
					},
				},
			},
		},
	},
});
