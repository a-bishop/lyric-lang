import { z } from "zod";
import { PROMPT_VERSIONS, PLAN_SYSTEM_PROMPT, learnerGuidance } from "./prompts";
import { findUnanswerable, wordsIn } from "./exercises";
import { PLAN_MODEL } from "./llm-client";
import { generateValidated, type LlmLog, type OnRejected } from "./generate";
import type { SongInput, ExtractedConcepts, LearningPlan } from "../types";
import type { Env } from "../env";
import { createLogger, type Logger } from "../logger";

const ExerciseSchema = z.object({
  type: z.enum(["gap-fill", "translation", "multiple-choice", "free-write"]),
  prompt: z.string(),
  answer: z.string(),
  hint: z.string(),
  singleAnswer: z.boolean(),
});

const ReviewScheduleSchema = z.object({
  initialReviewDays: z.number(),
  intervals: z.array(z.number()),
});

const LearningUnitSchema = z.object({
  order: z.number(),
  title: z.string(),
  focusType: z.enum(["vocabulary", "grammar", "culture", "pronunciation"]),
  items: z.array(z.string()),
  exercises: z.array(ExerciseSchema),
  reviewSchedule: ReviewScheduleSchema,
});

const LearningPlanSchema = z.object({
  summary: z.string(),
  estimatedHours: z.number(),
  units: z.array(LearningUnitSchema),
});

/**
 * Terms the plan teaches. Lessons paraphrase terms ("weil + verb at the end" becomes "weil sends the
 * verb to the end"), so half of a term's words appearing anywhere in the plan is enough.
 */
export function findCoveredTerms(terms: string[], plan: LearningPlan): string[] {
  const text = plan.units
    .flatMap((unit) => [unit.title, ...unit.items, ...unit.exercises.flatMap((e) => [e.prompt, e.answer])])
    .join("\n")
    .toLowerCase();
  const planWords = new Set(wordsIn(text));

  return terms.filter((term) => {
    // Languages written without spaces have no separate words to compare.
    if (text.includes(term.toLowerCase())) return true;
    const words = wordsIn(term);
    return words.length > 0 && words.filter((word) => planWords.has(word)).length / words.length >= 0.5;
  });
}

function validateLearningPlan(
  plan: LearningPlan,
  concepts: ExtractedConcepts,
  logger: Logger
): string[] {
  const errors: string[] = [];

  if (plan.units.length === 0) {
    errors.push("No learning units generated");
  }

  if (plan.units.length > 0) {
    if (plan.units.length < 3) {
      errors.push("Expected 3-5 learning units");
    }

    const allItems = new Set([
      ...concepts.vocabulary.map((v) => v.term),
      ...concepts.grammarPatterns.map((g) => g.pattern),
    ]);
    const coveredItems = findCoveredTerms([...allItems], plan);
    const coverageRatio = coveredItems.length / allItems.size;
    if (coverageRatio < 0.5 && allItems.size > 5) {
      errors.push(`Low concept coverage: ${Math.round(coverageRatio * 100)}%`);
    }
  }

  for (const unit of plan.units) {
    if (unit.exercises.length === 0) {
      errors.push(`Unit ${unit.order} (${unit.title}) has no exercises`);
    }

    if (unit.exercises.length > 0) {
      const hasHints = unit.exercises.some((e) => e.hint);
      if (!hasHints) {
        logger.debug(`Unit ${unit.order} has no hints in exercises`);
      }
    }

    errors.push(...unit.exercises.flatMap(findUnanswerable).map((problem) => `Unit ${unit.order}: ${problem}`));

    if (unit.reviewSchedule.initialReviewDays <= 0) {
      errors.push(`Unit ${unit.order} has invalid initial review days`);
    }

    if (unit.reviewSchedule.intervals.length === 0) {
      errors.push(`Unit ${unit.order} has no review intervals`);
    }
  }

  return errors;
}

export interface PlanResult {
  plan: LearningPlan;
  log: LlmLog;
}

export async function generatePlan(
  song: SongInput,
  concepts: ExtractedConcepts,
  env: Env,
  jobId?: string,
  onRejected?: OnRejected
): Promise<PlanResult> {
  const logger = createLogger(jobId);

  // Left out because exercises are written about the language, not the story.
  const { titleTranslation: _title, songSummary: _summary, ...taught } = concepts;

  const userPrompt = `Song: "${song.title}" by ${song.artist}
Source language: ${song.sourceLanguage}
Target language: ${song.targetLanguage}
CEFR level of the lyrics: ${concepts.level}${learnerGuidance(song, "plan")}

Extracted concepts:
${JSON.stringify(taught, null, 2)}

Create a learning plan with 3-5 units. Each unit MUST have these exact fields:
- order: number
- title: string
- focusType: "vocabulary" | "grammar" | "culture" | "pronunciation"
- items: array of strings
- exercises: array with {type, prompt, answer, hint, singleAnswer}
- reviewSchedule: {initialReviewDays: number, intervals: array of numbers}`;

  const { output: plan, log } = await generateValidated({
    apiKey: env.OPENAI_API_KEY,
    model: PLAN_MODEL,
    schema: LearningPlanSchema,
    system: PLAN_SYSTEM_PROMPT,
    prompt: userPrompt,
    promptVersion: PROMPT_VERSIONS.plan,
    validate: (output) => validateLearningPlan(output, concepts, logger),
    logger,
    onRejected,
  });

  logger.info("Plan generation successful", {
    unitsCount: plan.units.length,
    estimatedHours: plan.estimatedHours,
  });

  return { plan, log };
}
