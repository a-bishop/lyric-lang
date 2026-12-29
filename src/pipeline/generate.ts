import { generateObject, NoObjectGeneratedError } from "ai";
import type { z } from "zod";
import { createLlmClient } from "./llm-client";
import { LlmOutputError, withRetry } from "./retry";
import type { Logger } from "../logger";

const MAX_RETRIES = 3;
// Covers reasoning plus the JSON, and caps what one request can cost.
const MAX_OUTPUT_TOKENS = 16_000;
// Without a limit, one stalled connection would hold the job until the Worker is stopped.
const REQUEST_TIMEOUT_MS = 120_000;

export interface LlmLog {
  promptVersion: string;
  modelId: string;
  inputTokens: number;
  outputTokens: number;
  durationMs: number;
  rawRequest: string;
  rawResponse: string;
}

export interface RejectedLlmLog extends LlmLog {
  error: string;
}

/** Called for each response the model returned that could not be used. */
export type OnRejected = (log: RejectedLlmLog) => Promise<void>;

interface GenerateOptions<T> {
  apiKey: string;
  model: string;
  schema: z.ZodType<T>;
  system: string;
  prompt: string;
  promptVersion: string;
  /** Returns the problems found in the output; empty means it is usable. */
  validate: (output: T) => string[];
  logger: Logger;
  timeoutMs?: number;
  onRejected?: OnRejected;
}

export async function generateValidated<T>(opts: GenerateOptions<T>): Promise<{ output: T; log: LlmLog }> {
  const { model, schema, system, prompt, promptVersion, validate, logger, timeoutMs = REQUEST_TIMEOUT_MS, onRejected } = opts;
  const llm = createLlmClient(opts.apiKey);
  const rawRequest = JSON.stringify({ model, system, prompt });

  // Losing a diagnostic row must not fail the job.
  const reportRejected = async (log: RejectedLlmLog) => {
    logger.warn("LLM output rejected", { promptVersion, error: log.error });
    try {
      await onRejected?.(log);
    } catch (error) {
      logger.error("Could not store rejected LLM output", { error: String(error) });
    }
  };

  return withRetry(
    async () => {
      const start = Date.now();
      const buildLog = (
        usage: { inputTokens?: number; outputTokens?: number } | undefined,
        response: unknown,
      ): LlmLog => ({
        promptVersion,
        modelId: model,
        inputTokens: usage?.inputTokens ?? 0,
        outputTokens: usage?.outputTokens ?? 0,
        durationMs: Date.now() - start,
        rawRequest,
        rawResponse: JSON.stringify(response),
      });

      let result;
      try {
        result = await generateObject({
          model: llm(model),
          schema,
          system,
          prompt,
          maxOutputTokens: MAX_OUTPUT_TOKENS,
          abortSignal: AbortSignal.timeout(timeoutMs),
          // withRetry owns retries; the SDK's own would multiply with them.
          maxRetries: 0,
        });
      } catch (error) {
        if (NoObjectGeneratedError.isInstance(error)) {
          const { text, response, finishReason, usage } = error;
          await reportRejected({ ...buildLog(usage, { text, finishReason, response }), error: error.message });
        }
        throw error;
      }

      const output = result.object as T;
      const log = buildLog(result.usage, result.response);

      const problems = validate(output);
      if (problems.length > 0) {
        const error = new LlmOutputError(`Validation failed: ${problems.join("; ")}`);
        await reportRejected({ ...log, error: error.message });
        throw error;
      }

      return { output, log };
    },
    {
      maxRetries: MAX_RETRIES,
      onRetry: (attempt, error) => {
        logger.warn(`LLM retry ${attempt}/${MAX_RETRIES}`, { promptVersion, error: error.message });
      },
    },
  );
}
