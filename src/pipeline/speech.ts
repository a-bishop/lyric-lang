import type { StoredConcepts } from "../types";
import { wordsIn } from "./exercises";
import type { LlmLog } from "./generate";
import { SPEECH_MODEL } from "./llm-client";
import { PROMPT_VERSIONS, speechPrompt } from "./prompts";
import { LlmOutputError, withRetry } from "./retry";

// Digits are transcribed as words, and Japanese and Chinese words can be written in more than one script.
const VARIABLE_SPELLING = /[\d\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u;

const VOICE = "cedar";
const TIMEOUT_MS = 30_000;
const SAMPLE_RATE = 24_000;
const BYTES_PER_SAMPLE = 2;
const WAV_HEADER_BYTES = 44;
// Speakers and headphones that are waking up swallow the first moments of sound.
const SILENCE_BYTES = 0.3 * SAMPLE_RATE * BYTES_PER_SAMPLE;

export type NoteKind = "phrase" | "vocabulary" | "grammar";

/** What to say for a note. A grammar pattern such as "weil + verb" cannot be spoken, so its line from the song is. */
export function spokenText(concepts: StoredConcepts, kind: NoteKind, index: number): string | undefined {
  if ("phrases" in concepts) return kind === "phrase" ? concepts.phrases[index]?.phrase : undefined;

  const text = kind === "grammar" ? concepts.grammarPatterns[index]?.exampleLine : kind === "vocabulary" ? concepts.vocabulary[index]?.term : undefined;
  // Terms can look like "der Gedanke (plural: die Gedanken)" or "frio / fria".
  return text?.replace(/\s*[(（][^)）]*[)）]/g, "").replace(/\s*[/／\n]\s*/g, ", ").trim() || undefined;
}

/** Identifies a recording by everything that decides how it sounds. */
export async function clipId(text: string, language: string): Promise<string> {
  const key = JSON.stringify([SPEECH_MODEL, VOICE, PROMPT_VERSIONS.speech, language, text]);
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(key));
  return Buffer.from(hash).toString("hex");
}

interface SpeechResponse {
  choices?: { message?: { audio?: { data: string; transcript: string } } }[];
  usage?: { prompt_tokens?: number; completion_tokens?: number };
}

/** Records text as base64 PCM. The AI SDK has no support for models that answer with audio. */
export async function recordSpeech(text: string, language: string, apiKey: string): Promise<{ pcm: string; log: LlmLog }> {
  const system = speechPrompt(language);
  return withRetry(
    async () => {
      const start = Date.now();
      const response = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          model: SPEECH_MODEL,
          modalities: ["text", "audio"],
          audio: { voice: VOICE, format: "pcm16" },
          messages: [
            { role: "system", content: system },
            { role: "user", content: text },
          ],
        }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (!response.ok) throw new Error(`Speech request failed with status ${response.status}`);

      const { choices, usage } = await response.json<SpeechResponse>();
      const audio = choices?.[0]?.message?.audio;
      if (!audio?.data) throw new LlmOutputError("The model returned no audio");
      // The model can answer the text or add to it instead of reading it.
      if (!VARIABLE_SPELLING.test(text) && wordsIn(audio.transcript).join(" ") !== wordsIn(text).join(" ")) {
        throw new LlmOutputError(`The model said "${audio.transcript}" instead of "${text}"`);
      }

      const log: LlmLog = {
        promptVersion: PROMPT_VERSIONS.speech,
        modelId: SPEECH_MODEL,
        inputTokens: usage?.prompt_tokens ?? 0,
        outputTokens: usage?.completion_tokens ?? 0,
        durationMs: Date.now() - start,
        rawRequest: JSON.stringify({ model: SPEECH_MODEL, system, prompt: text }),
        rawResponse: JSON.stringify({ transcript: audio.transcript, usage }),
      };
      return { pcm: audio.data, log };
    },
    { maxRetries: 2 },
  );
}

/** Wraps base64 PCM in a WAV file that starts with a short silence. */
export function toWav(pcm: string): Uint8Array<ArrayBuffer> {
  const samples = Buffer.from(pcm, "base64");
  const dataBytes = SILENCE_BYTES + samples.length;
  const wav = new Uint8Array(WAV_HEADER_BYTES + dataBytes);
  const header = new DataView(wav.buffer);
  const ascii = (offset: number, text: string) => wav.set(new TextEncoder().encode(text), offset);

  ascii(0, "RIFF");
  header.setUint32(4, WAV_HEADER_BYTES - 8 + dataBytes, true);
  ascii(8, "WAVEfmt ");
  header.setUint32(16, 16, true);
  header.setUint16(20, 1, true);
  header.setUint16(22, 1, true);
  header.setUint32(24, SAMPLE_RATE, true);
  header.setUint32(28, SAMPLE_RATE * BYTES_PER_SAMPLE, true);
  header.setUint16(32, BYTES_PER_SAMPLE, true);
  header.setUint16(34, BYTES_PER_SAMPLE * 8, true);
  ascii(36, "data");
  header.setUint32(40, dataBytes, true);
  wav.set(samples, WAV_HEADER_BYTES + SILENCE_BYTES);
  return wav;
}

/** Safari only plays audio from servers that answer range requests. */
export function audioResponse(wav: Uint8Array<ArrayBuffer>, range?: string): Response {
  const headers = {
    "Content-Type": "audio/wav",
    "Accept-Ranges": "bytes",
    "Cache-Control": "private, max-age=31536000, immutable",
  };
  const match = range?.match(/^bytes=(\d+)-(\d*)$/);
  if (!match) return new Response(wav, { headers });

  const start = Number(match[1]);
  const end = Math.min(match[2] ? Number(match[2]) : Infinity, wav.length - 1);
  if (start > end) return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${wav.length}` } });
  return new Response(wav.slice(start, end + 1), {
    status: 206,
    headers: { ...headers, "Content-Range": `bytes ${start}-${end}/${wav.length}` },
  });
}
