import { z } from "zod";
import { createLogger } from "../logger";
import type { ExtractedConcepts, LineTranslation, SongInput } from "../types";
import type { Env } from "../env";
import { generateValidated, type LlmLog, type OnRejected } from "./generate";
import { TRANSLATE_MODEL } from "./llm-client";
import { PROMPT_VERSIONS, TRANSLATE_SYSTEM_PROMPT } from "./prompts";

// Long songs are split, so that parts are written at the same time and none runs into the output limit.
const LINES_PER_REQUEST = 25;

const TranslationSchema = z.object({
  lines: z.array(
    z.object({
      number: z.number(),
      translation: z.string(),
      words: z.array(z.object({ word: z.string(), meaning: z.string() })),
    }),
  ),
});

/** The lines of a song without blanks and repeats. */
export const distinctLines = (lyrics: string): string[] => [
  ...new Set(lyrics.split("\n").map((line) => line.trim()).filter(Boolean)),
];

/** Advanced learners know the ordinary words, so only the phrases are explained to them. */
const needsEveryWord = ({ learnerLevel }: SongInput): boolean => !learnerLevel || /^[AB]/.test(learnerLevel);

export async function translateLines(
  song: SongInput,
  concepts: ExtractedConcepts,
  env: Env,
  jobId?: string,
  onRejected?: OnRejected,
  model = TRANSLATE_MODEL,
): Promise<{ lines: LineTranslation[]; logs: LlmLog[] }> {
  const all = distinctLines(song.lyrics).map((line, i) => ({ number: i + 1, line }));
  const parts = Array.from({ length: Math.ceil(all.length / LINES_PER_REQUEST) }, (_, i) =>
    all.slice(i * LINES_PER_REQUEST, (i + 1) * LINES_PER_REQUEST),
  );
  const explainWords = needsEveryWord(song);

  const results = await Promise.all(
    parts.map(async (part) => {
      const { output, log } = await generateValidated({
        apiKey: env.OPENAI_API_KEY,
        model,
        schema: TranslationSchema,
        system: TRANSLATE_SYSTEM_PROMPT,
        prompt: JSON.stringify(
          {
            title: song.title,
            songLanguage: song.sourceLanguage,
            translateInto: song.targetLanguage,
            wholeSong: song.lyrics,
            notes: concepts.phrases.map(({ phrase, meaning, explanation }) => ({ phrase, meaning, explanation })),
            explainWords,
            linesToTranslate: part,
          },
          null,
          1,
        ),
        promptVersion: PROMPT_VERSIONS.translate,
        validate: ({ lines }) => {
          const numbers = lines.map(({ number }) => number).sort((a, b) => a - b);
          return [
            ...(numbers.join() === part.map(({ number }) => number).join() ? [] : ["Lines are missing, repeated or made up"]),
            ...(explainWords ? lines.filter(({ translation, words }) => translation.trim() && words.length === 0) : []).map(
              ({ number }) => `Line ${number} has no words explained`,
            ),
          ];
        },
        logger: createLogger(jobId),
        onRejected,
      });
      const byNumber = new Map(output.lines.map((line) => [line.number, line]));
      const lines = part.map(({ number, line }) => {
        const { translation, words } = byNumber.get(number)!;
        return { line, translation: translation.trim(), words };
      });
      return { lines, log };
    }),
  );
  return { lines: results.flatMap(({ lines }) => lines), logs: results.map(({ log }) => log) };
}
