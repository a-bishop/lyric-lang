# lyric-lang

A Cloudflare Workers API that extracts language learning content from song lyrics.

## What it does

Given a song's lyrics, source language, and target language, it:
1. **Extracts** vocabulary (slang, idioms, colloquial terms), grammar patterns, and cultural notes
2. **Generates** a structured learning plan with exercises and spaced review schedules

## API

### Endpoints

**POST /ingest**
- Creates a new extraction job
- Auth: `Authorization: Bearer <API_KEY>`
- Body:
```json
{
  "title": "La Bamba",
  "artist": "Ritchie Valens",
  "sourceLanguage": "es",
  "targetLanguage": "en",
  "lyrics": "Para bailar la bamba...",
  "learnerLevel": "C1"
}
```
- `lyrics`, `sourceLanguage` and `targetLanguage` are required; lyrics are limited to 20,000 characters
- `learnerLevel` is optional: your CEFR level in the source language (`A1` to `C2`). Without it, lessons are pitched at the level of the song
- Returns: `202` with `{ "jobId": "...", "status": "pending" }`; the job runs in the background via a Cloudflare Queue

**GET /jobs/:id**
- Check job status and get results
- Auth: `Authorization: Bearer <API_KEY>`
- Returns job status or completed results with concepts + plan

### Health

**GET /health** - Returns `{ "status": "ok" }`

## Tech Stack

- **Runtime:** Cloudflare Workers
- **Database:** D1 (SQLite)
- **LLM:** OpenAI (gpt-6.2-sol for extraction, gpt-6-luna for planning)
- **Framework:** Hono + Drizzle ORM + AI SDK

## Development

```bash
# Install dependencies
npm install

# Typecheck and run tests (CI runs both on every pull request)
npm run typecheck
npm test

# Add secrets
npx wrangler secret put OPENAI_API_KEY
npx wrangler secret put API_KEY
```

### Evaluating lessons

`npm run eval` generates a lesson for each of nine traditional songs (Spanish at C1, German and Brazilian Portuguese at A1) and scores it. It calls the paid API: about 20 cents for all nine. It never runs in CI.

```bash
OPENAI_API_KEY=... npm run eval                # all songs
OPENAI_API_KEY=... npm run eval -- de- pt-     # only ids containing "de-" or "pt-"
```

- `eval/songs.ts` holds the songs and the published facts a lesson must not contradict. Every text and fact has a source.
- `eval/checks.ts` finds mechanical faults, such as a multiple-choice question without options.
- `eval/judge.ts` asks a model for language mistakes, contradicted facts and how well the lesson fits the learner.

Scores for one song vary between runs, so compare totals, and run the eval more than once before trusting a small difference. The judge is the same model that writes the explanations, so it can miss mistakes it would make itself. Full results are saved in `eval/results/`, which git ignores.

### Deployment

When a change reaches `main` and the tests pass, CI applies pending D1 migrations, creates any missing queues and then deploys the Worker. If a step fails, the ones after it are skipped.

The previous Worker version stays live while migrations run, so a migration must also work with it: add columns or tables first, and remove old ones only after the code that uses them is gone.

The job needs two GitHub Actions secrets: `CLOUDFLARE_ACCOUNT_ID`, and `CLOUDFLARE_API_TOKEN` with permission to edit D1, Workers Scripts and Queues.

## TODOs / Future Work

- [x] Cloudflare Queue for async processing
- [ ] Audio input via Whisper transcription
- [ ] Knowledge graph / prerequisite tracking ("don't re-teach subjunctive")
- [ ] FSRS spaced repetition algorithm (replace hardcoded intervals)
- [x] Eval harness (run prompt versions against golden dataset)
- [ ] Web UI (Hono serves static, or separate Pages project)
