import { z } from "zod";
import { PROMPT_VERSIONS, EXTRACT_SYSTEM_PROMPT, learnerGuidance } from "./prompts";
import { containsExercise } from "./exercises";
import { EXTRACT_MODEL } from "./llm-client";
import { generateValidated, type LlmLog, type OnRejected } from "./generate";
import { CEFR_LEVELS, type SongInput, type ExtractedConcepts } from "../types";
import type { Env } from "../env";
import { createLogger } from "../logger";

const VocabItemSchema = z.object({
  term: z.string(),
  type: z.enum(["slang", "idiom", "standard", "colloquial"]),
  register: z.enum(["formal", "neutral", "informal", "vulgar", "archaic"]),
  definition: z.string(),
  exampleLine: z.string(),
  difficulty: z.union([z.literal(1), z.literal(2), z.literal(3)]),
});

const GrammarPatternSchema = z.object({
  pattern: z.string(),
  explanation: z.string(),
  exampleLine: z.string(),
});

const ExtractedConceptsSchema = z.object({
  titleTranslation: z.string(),
  songSummary: z.string(),
  level: z.enum(CEFR_LEVELS),
  vocabulary: z.array(VocabItemSchema),
  grammarPatterns: z.array(GrammarPatternSchema),
  culturalNotes: z.array(z.string()),
});

function validateExtractedConcepts(
  concepts: z.infer<typeof ExtractedConceptsSchema>,
  lyrics: string
): string[] {
  const errors: string[] = [];
  const wordCount = lyrics.split(/\s+/).filter(Boolean).length;

  if (!concepts.songSummary.trim()) {
    errors.push("No summary of the song");
  }

  if (concepts.vocabulary.length === 0 && wordCount > 20) {
    errors.push("No vocabulary extracted from lyrics with significant content");
  }

  if (concepts.grammarPatterns.length === 0 && wordCount > 50) {
    errors.push("No grammar patterns extracted from lyrics with substantial content");
  }

  if (concepts.vocabulary.length > 0) {
    const hasValidExamples = concepts.vocabulary.every(
      (v) => v.exampleLine && v.exampleLine.length > 0
    );
    if (!hasValidExamples) {
      errors.push("Some vocabulary items are missing example lines");
    }
  }

  if (concepts.grammarPatterns.length > 0) {
    const hasValidExamples = concepts.grammarPatterns.every(
      (g) => g.exampleLine && g.exampleLine.length > 0
    );
    if (!hasValidExamples) {
      errors.push("Some grammar patterns are missing example lines");
    }
  }

  const explanations = [
    concepts.songSummary,
    ...concepts.vocabulary.map((v) => v.definition),
    ...concepts.grammarPatterns.map((g) => g.explanation),
    ...concepts.culturalNotes,
  ];
  errors.push(...explanations.filter(containsExercise).map((text) => `Exercise inside a note: "${text}"`));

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

Extract vocabulary (prioritizing slang, idioms, colloquial), grammar patterns, cultural notes. Estimate the CEFR level of the lyrics.${learnerGuidance(song, "extract")}`;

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
    vocabularyCount: concepts.vocabulary.length,
    grammarCount: concepts.grammarPatterns.length,
    level: concepts.level,
  });

  return { concepts, log };
}
