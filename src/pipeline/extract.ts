import { z } from "zod";
import { PROMPT_VERSIONS, EXTRACT_SYSTEM_PROMPT, learnerGuidance } from "./prompts";
import { containsExercise, containsWords, wordsIn } from "./exercises";
import { EXTRACT_MODEL } from "./llm-client";
import { generateValidated, type LlmLog, type OnRejected } from "./generate";
import { CEFR_LEVELS, type SongInput, type ExtractedConcepts } from "../types";
import type { Env } from "../env";
import { createLogger } from "../logger";

const PhraseSchema = z.object({
  phrase: z.string(),
  meaning: z.string(),
  explanation: z.string(),
  words: z.array(z.object({ word: z.string(), meaning: z.string() })),
  type: z.enum(["slang", "idiom", "standard", "colloquial"]),
  register: z.enum(["formal", "neutral", "informal", "vulgar", "archaic"]),
  difficulty: z.union([z.literal(1), z.literal(2), z.literal(3)]),
});

const ExtractedConceptsSchema = z.object({
  titleTranslation: z.string(),
  songSummary: z.string(),
  level: z.enum(CEFR_LEVELS),
  phrases: z.array(PhraseSchema),
  culturalNotes: z.array(z.string()),
});

function validateExtractedConcepts(
  { songSummary, phrases, culturalNotes }: z.infer<typeof ExtractedConceptsSchema>,
  lyrics: string
): string[] {
  const errors: string[] = [];

  if (!songSummary.trim()) errors.push("No summary of the song");
  if (phrases.length === 0 && wordsIn(lyrics).length > 20) {
    errors.push("No phrases from lyrics with significant content");
  }

  const lines = lyrics.split("\n");
  for (const { phrase, words } of phrases) {
    // The page shows a note under the lines that contain its phrase.
    if (!lines.some((line) => containsWords(line, phrase))) errors.push(`Not in one line of the song: "${phrase}"`);
    if (words.length === 0) errors.push(`No words explained in "${phrase}"`);
  }

  const texts = [songSummary, ...phrases.flatMap(({ meaning, explanation }) => [meaning, explanation]), ...culturalNotes];
  errors.push(...texts.filter(containsExercise).map((text) => `Exercise inside a note: "${text}"`));

  return errors;
}

export interface ExtractionResult {
  concepts: ExtractedConcepts;
  log: LlmLog;
}

export async function extractConcepts(
  song: SongInput,
  env: Env,
  jobId?: string,
  onRejected?: OnRejected
): Promise<ExtractionResult> {
  const logger = createLogger(jobId);

  const userPrompt = `Song: "${song.title}" by ${song.artist}${song.genre ? ` (${song.genre})` : ""}
Source language: ${song.sourceLanguage}
Target language: ${song.targetLanguage}

Lyrics:
${song.lyrics}

Choose the phrases to teach, explain them, and add cultural notes. Estimate the CEFR level of the lyrics.${learnerGuidance(song, "extract")}`;

  const { output: concepts, log } = await generateValidated({
    apiKey: env.OPENAI_API_KEY,
    model: EXTRACT_MODEL,
    schema: ExtractedConceptsSchema,
    system: EXTRACT_SYSTEM_PROMPT,
    prompt: userPrompt,
    promptVersion: PROMPT_VERSIONS.extract,
    validate: (output) => validateExtractedConcepts(output, song.lyrics),
    logger,
    onRejected,
  });

  logger.info("Extraction successful", {
    phraseCount: concepts.phrases.length,
    level: concepts.level,
  });

  return { concepts, log };
}
