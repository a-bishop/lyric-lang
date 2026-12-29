import { z } from "zod";
import type { Exercise, Mark, SongInput } from "../types";
import { createLogger } from "../logger";
import { chosenLetter } from "./exercises";
import { generateValidated, type LlmLog, type OnRejected } from "./generate";
import { MARK_MODEL } from "./llm-client";
import { MARK_SYSTEM_PROMPT, PROMPT_VERSIONS } from "./prompts";

// Someone is waiting for the result.
const TIMEOUT_MS = 30_000;

const MarkSchema = z.object({
  verdict: z.enum(["right", "nearly", "wrong"]),
  correction: z.string(),
  feedback: z.string(),
});

/** The mark when no judgement is needed, which costs nothing. */
export function markWithoutModel(exercise: Exercise, answer: string): Mark | undefined {
  if (exercise.type === "multiple-choice") {
    const right = chosenLetter(answer) === chosenLetter(exercise.answer);
    return { verdict: right ? "right" : "wrong", correction: right ? "" : exercise.answer, feedback: "" };
  }
  return answer === exercise.answer.trim() ? { verdict: "right", correction: "", feedback: "" } : undefined;
}

export async function markAnswer(
  exercise: Exercise,
  answer: string,
  song: Pick<SongInput, "sourceLanguage" | "targetLanguage" | "learnerLevel">,
  apiKey: string,
  { model = MARK_MODEL, onRejected }: { model?: string; onRejected?: OnRejected } = {},
): Promise<{ mark: Mark; log: LlmLog }> {
  const { output, log } = await generateValidated({
    apiKey,
    model,
    schema: MarkSchema,
    system: MARK_SYSTEM_PROMPT,
    prompt: JSON.stringify(
      {
        languageBeingLearned: song.sourceLanguage,
        learnerLevel: song.learnerLevel ?? "unknown",
        writeFeedbackIn: song.targetLanguage,
        exerciseType: exercise.type,
        exercise: exercise.prompt,
        sampleAnswer: exercise.answer,
        learnerAnswer: answer,
      },
      null,
      1,
    ),
    promptVersion: PROMPT_VERSIONS.mark,
    validate: ({ verdict, correction, feedback }) =>
      verdict !== "right" && !(correction.trim() && feedback.trim()) ? ["No correction or reason given"] : [],
    logger: createLogger(),
    timeoutMs: TIMEOUT_MS,
    onRejected,
  });
  return { mark: output, log };
}
