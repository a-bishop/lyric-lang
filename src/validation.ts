import { z } from "zod";
import { isSongUrl } from "./lyrics";
import { CEFR_LEVELS } from "./types";

export const MAX_LYRICS_LENGTH = 20_000;

const requiredText = (field: string, max: number) =>
  z
    .string({ error: `${field} is required and must be a string` })
    .trim()
    .min(1, { error: `${field} is required` })
    .max(max, { error: `${field} must be at most ${max} characters` });

const optionalText = (field: string, max: number) =>
  z
    .string({ error: `${field} must be a string` })
    .max(max, { error: `${field} must be at most ${max} characters` })
    .nullish();

export const SongInputSchema = z.object(
  {
    title: optionalText("title", 300).transform((v) => v ?? "Unknown"),
    artist: optionalText("artist", 300).transform((v) => v ?? "Unknown"),
    sourceLanguage: requiredText("sourceLanguage", 50),
    targetLanguage: requiredText("targetLanguage", 50),
    lyrics: requiredText("lyrics", MAX_LYRICS_LENGTH),
    genre: optionalText("genre", 100).transform((v) => v ?? undefined),
    songUrl: optionalText("songUrl", 500)
      .transform((v) => v || undefined)
      .refine((v) => v === undefined || isSongUrl(v), { error: "songUrl must be a YouTube or Spotify link" }),
    learnerLevel: z
      .enum(CEFR_LEVELS, { error: `learnerLevel must be one of ${CEFR_LEVELS.join(", ")}` })
      .nullish()
      .transform((v) => v ?? undefined),
  },
  { error: "Body must be a JSON object" },
);
