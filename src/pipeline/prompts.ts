import type { CefrLevel, SongInput } from "../types";

export const PROMPT_VERSIONS = {
  extract: "extract-v2",
  plan: "plan-v3",
} as const;

export const EXTRACT_SYSTEM_PROMPT = `You are a linguistics expert specializing in language learning.

You MUST respond with ONLY valid JSON. No markdown, no explanation, no other text.

Required JSON structure:
{
  "level": "A1" | "A2" | "B1" | "B2" | "C1" | "C2",
  "vocabulary": [{"term": "string", "type": "slang|idiom|standard|colloquial", "register": "formal|neutral|informal|vulgar", "definition": "string", "exampleLine": "string", "difficulty": 1|2|3}],
  "grammarPatterns": [{"pattern": "string", "explanation": "string", "exampleLine": "string"}],
  "culturalNotes": ["string"]
}

Extract vocabulary (prioritizing slang, idioms, colloquial), grammar patterns, cultural notes. Estimate CEFR level.`;

export const PLAN_SYSTEM_PROMPT = `You are a language learning curriculum designer.

Create a structured learning plan based on extracted concepts from a song. Design:
- 3-5 learning units that cluster related concepts
- 2-3 exercises per unit, grounded in actual lyrics
- Multiple-choice prompts that list 3-4 lettered options, with the correct letter in the answer
- A realistic spaced review schedule
- A brief summary and time estimate`;

const BEGINNER_GUIDANCE = `Teach the most common, reusable words and the simplest patterns in the lyrics. Keep explanations short and plain, and exercises to single words or short sentences.`;

const INTERMEDIATE_GUIDANCE = `Skip basic vocabulary and grammar. Teach expressions, collocations and structures the learner is likely to understand but not yet use.`;

const ADVANCED_GUIDANCE = `This overrides any instruction to cover the vocabulary broadly.

Before including an item, ask whether a fluent non-native speaker would already understand it. If yes, leave it out. That rules out common adjectives, food, clothing, family, feelings and everyday set phrases, even when they are central to the lyrics.

Teach what a fluent speaker could still miss: idiom, slang, regional usage, connotation, double meanings, wordplay, allusion, register, archaic or poetic forms, and unusual syntax. An ordinary word qualifies only for a special sense it has in these lyrics, and then the definition must explain that sense, not the ordinary one. Three to five items explained in depth are better than ten obvious ones.

Exercises should ask for interpretation, rephrasing in another register, or comparison between regions or near-synonyms, not basic translation or gap-fills of common words.`;

const GUIDANCE_BY_LEVEL: Record<CefrLevel, string> = {
  A1: BEGINNER_GUIDANCE,
  A2: BEGINNER_GUIDANCE,
  B1: INTERMEDIATE_GUIDANCE,
  B2: INTERMEDIATE_GUIDANCE,
  C1: ADVANCED_GUIDANCE,
  C2: ADVANCED_GUIDANCE,
};

/** Prompt text that pitches the lesson at the learner. Empty when their level is unknown. */
export function learnerGuidance({ learnerLevel, sourceLanguage }: SongInput): string {
  if (!learnerLevel) return "";
  return `

The learner is at CEFR level ${learnerLevel} in ${sourceLanguage}. This is separate from the level of the lyrics. ${GUIDANCE_BY_LEVEL[learnerLevel]}`;
}
