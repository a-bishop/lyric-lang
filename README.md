# lyric-lang

A Cloudflare Workers API that extracts language learning content from song lyrics.

## What it does

Given a song's lyrics, source language, and target language, it:
1. **Extracts** vocabulary (slang, idioms, colloquial terms), grammar patterns, and cultural notes
2. **Generates** a structured learning plan with exercises and spaced review schedules

## API

### Accounts

Every route except `/health` and `/auth/*` needs one of these:

- **API key:** `Authorization: Bearer <API_KEY>`, for scripts. It acts as the owner.
- **Passkey session:** the cookie that the front end gets when someone signs in.

There is no open sign-up. A new passkey needs an invite link, which works once:

1. Open the site with `#setup` at the end of its address and enter the API key.
2. On the Account page, make a link for another of your devices (valid for an hour) or for someone else (valid for a week). Only the owner can invite others.

People see only their own lessons. The owner pays for everything, so each person has limits for any 24 hours:

| | Owner | Everyone else |
|---|---|---|
| Lessons | 50 | 5 |
| Answers checked by a model | 500 | 100 |
| New recordings | 300 | 60 |

Passkeys belong to the site's domain, so after a domain change everyone needs a new link.

### Endpoints

**POST /ingest**
- Creates a new extraction job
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
- `songUrl` is optional: a YouTube or Spotify link to the song
- Returns: `202` with `{ "jobId": "...", "status": "pending" }`; the job runs in the background via a Cloudflare Queue

**GET /jobs/:id**
- Check job status and get results
- Returns the song and job status, plus concepts, plan and marked answers once complete
- The concepts include `titleTranslation` (empty if the title needs none) and `songSummary`; lessons made before these were added lack both
- `concepts.phrases` holds the notes, each with its words explained, and `concepts.lines` the translation of every line. Older lessons have `vocabulary` and `grammarPatterns` instead

**PUT /jobs/:id/starter**
- Body: `{"starter":true}` or `{"starter":false}`. Only the owner can use it, on their own finished lessons
- Starter lessons are offered on the New lesson page to everyone who is signed in

**GET /starters**
- Lists the starter lessons with their song title, artist, language and level

**POST /starters/:id**
- Gives you your own copy of a starter lesson, without the owner's answers or a model call. It does not count as one of the day's lessons
- Returns: `201` with `{ "jobId": "..." }`, or `200` if you already have a copy or the lesson is yours

**DELETE /jobs/:id**
- Removes the song with its lesson and answers. Only the owner can do this, and only for their own songs; anyone else gets a `403`. It does not give back one of the day's lessons
- Returns: `204`

**POST /jobs/:id/answers**
- Body: `{"exercise":0,"answer":"..."}`; exercises are numbered from 0 across all units
- Returns the mark: `verdict` (`right`, `nearly` or `wrong`), `correction` and `feedback`. Only the latest answer to each exercise is kept
- Multiple choice, and answers identical to the sample, are marked without a model

**GET /jobs/:id/speech/phrase/:index**
- Returns a WAV recording of the phrase. Older lessons use `/speech/vocabulary/:index` for a term and `/speech/grammar/:index` for a grammar pattern's line from the song
- Each text is recorded once, stored in R2 and shared by all lessons. Recordings made before R2 was used move there from D1 the next time they are played

**GET /lyrics?q=...**
- Finds lyrics from a song and artist, or from a YouTube or Spotify link
- Returns `{ "matches": [{ "title", "artist", "lyrics" }], "songUrl" }`
- Lyrics come from [LRCLIB](https://lrclib.net), a free database that its users write

**POST /invites**
- Body: `{"for":"me"}` or `{"for":"friend","name":"Ana"}`
- Returns: `201` with `{ "token": "...", "expiresAt": "..." }`; the link is `<site>/#invite/<token>`

**GET /jobs**
- Lists the 100 newest jobs with their song title, artist, language, level and score

### Example lessons

**GET /example/:language-phrase-:index.wav**
- Recordings for the example lessons (`es`, `de` and `pt`), open to everyone. The lessons are in `web/src/examples/` and are part of the front end, so they need no account and call no model

### Health

**GET /health** - Returns `{ "status": "ok" }`

## Tech Stack

- **Runtime:** Cloudflare Workers
- **Database:** D1 (SQLite)
- **Recordings:** R2
- **LLM:** OpenAI (gpt-6.2-sol for extraction, gpt-6-luna for translation, planning and marking, gpt-audio-1.5 for recordings)
- **Framework:** Hono + Drizzle ORM + AI SDK
- **Front end:** Svelte + Vite
- **Login:** Better Auth with passkeys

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

### Front end

`web/` is a Svelte app, designed for phones first. It detects the language of the lyrics and accepts any language, but lessons are only evaluated in Spanish, German and Brazilian Portuguese. The same Worker serves it, and `npm run deploy` builds it. Unchecked answers are kept in that browser's storage; checked ones are saved with the lesson.

```bash
npm run build     # wrangler needs web/dist to exist
npm run dev       # the Worker, on port 8787
npm run dev:web   # the front end with live reload; sends API calls to port 8787
```

### Evaluating lessons

`npm run eval` generates a lesson for each of nine traditional songs (Spanish at C1, German and Brazilian Portuguese at A1) and scores it. It calls the paid API: about 30 cents for all nine. It never runs in CI.

```bash
OPENAI_API_KEY=... npm run eval                # all songs
OPENAI_API_KEY=... npm run eval -- de- pt-     # only ids containing "de-" or "pt-"
OPENAI_API_KEY=... npm run eval -- --reuse-notes  # new exercises for the latest saved notes
```

Test scripts can spend at most $1 a day (UTC). `eval/budget.ts` records the cost of every OpenAI request in `eval/results/spending.jsonl` and refuses more once the limit could be passed. Requests that were cut off count at an estimated cost. Use two or three songs while working on a prompt, and `--reuse-notes` when only the exercises change. The limit does not cover lessons made through the app or `npm run dev`.

- `eval/songs.ts` holds the songs and the published facts a lesson must not contradict. Every text and fact has a source.
- `eval/checks.ts` finds mechanical faults, such as a multiple-choice question without options.
- `eval/judge.ts` asks a model for language mistakes, contradicted facts and how well the lesson fits the learner.

Scores for one song vary between runs, so compare totals, and run the eval more than once before trusting a small difference. The judge is the same model that writes the explanations, so it can miss mistakes it would make itself. Full results are saved in `eval/results/`, which git ignores.

`npm run eval:marking` checks the marking of exercise answers against the labelled answers in `eval/answers.ts`. It costs about a cent. Add a model id to compare another model: `npm run eval:marking -- gpt-6.2-sol`.

### Deployment

When a change reaches `main` and the tests pass, CI applies pending D1 migrations, creates any missing queues, the R2 bucket for recordings and the `BETTER_AUTH_SECRET` that signs sessions, and then deploys the Worker. If a step fails, the ones after it are skipped.

The previous Worker version stays live while migrations run, so a migration must also work with it: add columns or tables first, and remove old ones only after the code that uses them is gone.

The job needs two GitHub Actions secrets: `CLOUDFLARE_ACCOUNT_ID`, and `CLOUDFLARE_API_TOKEN` with permission to edit D1, Workers Scripts, Queues and Workers R2 Storage. R2 must also be turned on for the Cloudflare account.

## TODOs / Future Work

- [x] Cloudflare Queue for async processing
- [ ] Audio input via Whisper transcription
- [ ] Knowledge graph / prerequisite tracking ("don't re-teach subjunctive")
- [ ] FSRS spaced repetition algorithm (replace hardcoded intervals)
- [x] Eval harness (run prompt versions against golden dataset)
- [x] Web UI (Hono serves static, or separate Pages project)
