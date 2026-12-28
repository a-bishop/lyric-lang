import { APICallError, NoObjectGeneratedError } from "ai";

/** The model responded, but its output failed our own checks. */
export class LlmOutputError extends Error {
  override name = "LlmOutputError";
}

/** Groq answers 400 with this code when the model's own output is not valid JSON for the schema. */
export function isInvalidJsonResponse(error: unknown): error is APICallError {
  return (
    APICallError.isInstance(error) &&
    error.statusCode === 400 &&
    (error.responseBody?.includes('"json_validate_failed"') ?? false)
  );
}

const TRANSIENT_MESSAGE =
  /\b(429|500|502|503|504)\b|rate.?limit|too many requests|timeout|timed out|internal (server )?error/i;

export function isRetryableError(error: unknown): boolean {
  // Output varies between calls, so asking again can succeed.
  if (isInvalidJsonResponse(error)) return true;
  if (APICallError.isInstance(error)) return error.isRetryable;
  if (error instanceof LlmOutputError || NoObjectGeneratedError.isInstance(error)) return true;
  return error instanceof Error && TRANSIENT_MESSAGE.test(error.message);
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function randomJitter(baseMs: number): number {
  return baseMs + Math.random() * baseMs * 0.5;
}

export interface RetryOptions<T> {
  maxRetries: number;
  initialBackoffMs?: number;
  maxBackoffMs?: number;
  onRetry?: (attempt: number, error: Error) => void;
  shouldRetry?: (result: T) => boolean;
}

export async function withRetry<T>(
  fn: () => Promise<T>,
  opts: RetryOptions<T>,
): Promise<T> {
  const {
    maxRetries,
    initialBackoffMs = 1000,
    maxBackoffMs = 10000,
    onRetry,
    shouldRetry,
  } = opts;

  let lastError: unknown;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    if (attempt > 0) {
      const backoffMs = Math.min(initialBackoffMs * Math.pow(2, attempt - 1), maxBackoffMs);
      const delayMs = randomJitter(backoffMs);
      await sleep(delayMs);
    }

    try {
      const result = await fn();

      if (shouldRetry && shouldRetry(result)) {
        lastError = new Error("Result rejected by shouldRetry");
        if (attempt < maxRetries) {
          onRetry?.(attempt + 1, lastError as Error);
          continue;
        }
        return result;
      }

      return result;
    } catch (error) {
      lastError = error;
      const retryable = isRetryableError(error);

      if (!retryable || attempt === maxRetries) {
        throw error;
      }

      onRetry?.(attempt + 1, error as Error);
    }
  }

  throw lastError;
}
