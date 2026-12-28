import { createOpenAI } from "@ai-sdk/openai";

// Extraction decides what is true about the language, so it gets the stronger model.
export const EXTRACT_MODEL = "gpt-6.2-sol";
// Planning turns those explanations into exercises, which a much cheaper model does well.
export const PLAN_MODEL = "gpt-6-luna";

export function createLlmClient(apiKey: string) {
  return createOpenAI({ apiKey });
}
