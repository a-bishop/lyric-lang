import type { CefrLevel, SongInput } from "../types";

export const PROMPT_VERSIONS = {
  extract: "extract-v4",
  plan: "plan-v5",
} as const;

export const EXTRACT_SYSTEM_PROMPT = `You are a linguistics expert specializing in language learning.

You MUST respond with ONLY valid JSON. No markdown, no explanation, no other text.

Required JSON structure:
{
  "level": "A1" | "A2" | "B1" | "B2" | "C1" | "C2",
  "vocabulary": [{"term": "string", "type": "slang|idiom|standard|colloquial", "register": "formal|neutral|informal|vulgar|archaic", "definition": "string", "exampleLine": "string", "difficulty": 1|2|3}],
  "grammarPatterns": [{"pattern": "string", "explanation": "string", "exampleLine": "string"}],
  "culturalNotes": ["string"]
}

Extract vocabulary (prioritizing slang, idioms, colloquial), grammar patterns, cultural notes. Estimate CEFR level.

exampleLine is always copied word for word from the lyrics, with no translation, note or sentence of your own. Put any other example in the definition or explanation.
If a word or form is dated, obsolete or non-standard, say so in its definition or explanation. Words no longer used in everyday language have the register "archaic".
When you give the standard form of a shortened or non-standard phrase, keep its word order.

State an origin, allusion, symbol or historical link as fact only if it is well documented and undisputed. A shared name or image does not prove that a song refers to a legend, person or event. Otherwise say who makes the connection or that it is disputed, or leave it out. This applies to definitions as well as cultural notes.`;

export const PLAN_SYSTEM_PROMPT = `You are a language learning curriculum designer.

Create a structured learning plan based on extracted concepts from a song. Design:
- 3-5 learning units that cluster related concepts
- 2-3 exercises per unit, grounded in actual lyrics
- A realistic spaced review schedule
- A brief summary and time estimate

The learner improves by writing the source language, so in at least half of all exercises the answer is a new phrase or sentence in the source language that is not in the lyrics. Good ways to do this:
- translation: give a sentence in the target language to put into the source language. It reuses a pattern from the song with different words.
- free-write: ask for a sentence in the source language that uses a taught word or pattern in a new situation, and give a sample answer.

For every exercise:
- The prompt contains everything needed to answer it, including any word the unit has not taught.
- The answer does exactly what the prompt asks and is correct, natural language. If other answers are also right, the prompt narrows them down or the answer says so.
- It keeps any doubt expressed in the extracted concepts: a disputed or possible reading is never presented as the correct answer.
- The prompt does not say how many words to write.
- A gap-fill prompt does not show the answer.
- A multiple-choice prompt lists 3-4 lettered options and the answer starts with the correct letter. The wrong options are mistakes this learner could really make. Use at most one per unit.`;

const BEGINNER_GUIDANCE = `Teach the most common, reusable words and the simplest patterns in the lyrics. Keep explanations short and plain. In exercises, have the learner build new sentences of three to seven words by changing one or two words in a line from the song or by combining taught words.

Vary what the learner does, and make later exercises harder than earlier ones. Translations are at most half of all exercises. Others can be:
- free-write: answer a simple question in the source language, say something true about yourself with a taught pattern, or put a jumbled list of words in order.
- gap-fill: complete a new sentence, not a line from the song, with the right form of a taught word.
Give translations only for words the unit has not taught, so the learner has to recall the ones it has.`;

const INTERMEDIATE_GUIDANCE = `Skip basic vocabulary and grammar. Teach expressions, collocations and structures the learner is likely to understand but not yet use.`;

const ADVANCED_GUIDANCE = `This overrides any instruction to cover the vocabulary broadly.

Before including an item, ask whether a fluent non-native speaker would already understand it. If yes, leave it out. That rules out common adjectives, food, clothing, family, feelings and everyday set phrases, even when they are central to the lyrics.

Teach what a fluent speaker could still miss: idiom, slang, regional usage, connotation, double meanings, wordplay, allusion, register, archaic or poetic forms, and unusual syntax. An ordinary word qualifies only for a special sense it has in these lyrics, and then the definition must explain that sense, not the ordinary one. Three to five items explained in depth are better than ten obvious ones.

The learner writes answers in the source language, including interpretations and comparisons. Exercises should ask them to rephrase in another register or regional variety, imitate the song's wordplay or syntax in a line of their own, choose between near-synonyms and justify it, or use an idiom in a new situation. Avoid basic translation, gap-fills of common words, and questions the lesson has already answered.`;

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
