import { z } from "zod";
import { createLogger } from "../src/logger";
import { generateValidated, type LlmLog } from "../src/pipeline/generate";
import type { ExtractedConcepts, LearningPlan, SongInput } from "../src/types";

export const JUDGE_MODEL = "gpt-6.2-sol";
export const JUDGE_VERSION = "judge-v2";

export interface ReferenceFact {
  id: string;
  fact: string;
  source: string;
}

const VerdictSchema = z.object({
  errors: z.array(
    z.object({
      quote: z.string(),
      problem: z.string(),
      kind: z.enum(["language", "culture", "exercise"]),
      severity: z.enum(["serious", "minor"]),
    }),
  ),
  contradictedFacts: z.array(z.object({ id: z.string(), quote: z.string() })),
  levelFit: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5)]),
  levelReason: z.string(),
  exercisesProducingLanguage: z.array(z.number()),
});
export type Verdict = z.infer<typeof VerdictSchema>;

const SYSTEM_PROMPT = `You check language lessons for mistakes before a learner sees them. The learner cannot spot mistakes, so a missed one does harm. A false alarm wastes the author's time, so report only what you are sure is wrong.

errors: every statement, translation, exercise or answer key that is wrong. Quote it exactly and say in one sentence what is wrong.
- language: a wrong meaning, translation, register or grammar rule, including a rule that would lead the learner to produce wrong sentences.
- culture: a claim stated as fact that is false, or presented as settled when it is disputed.
- exercise: the answer key does not answer the prompt, another option is equally right, or it cannot be answered from what is given.
Severity:
- serious: the learner would come away believing something false about these lyrics or this language, or cannot do the exercise.
- minor: imprecise but harmless, such as a beginner's rule that holds for this lesson's examples but has exceptions elsewhere (other persons, cases or regions), an answer key that omits another acceptable answer, or a debatable label for type or register.
Report each mistake once, even if it recurs. Do not report style, omissions or matters of taste.

contradictedFacts: the id of each reference fact the lesson contradicts, with the contradicting quote. Leave out facts the lesson only fails to mention.

levelFit: how well the lesson suits the learner's level. 5 = every item is worth this learner's time; 3 = about half is too easy or too hard; 1 = nearly all is.

exercisesProducingLanguage: the number of each exercise that makes the learner compose a phrase or sentence in the song's language. Copying a word or line from the song, choosing an option, and answering in another language do not count.`;

export async function judgeLesson(
  song: SongInput,
  facts: ReferenceFact[],
  concepts: ExtractedConcepts,
  plan: LearningPlan,
  apiKey: string,
): Promise<{ verdict: Verdict; log: LlmLog }> {
  const factIds = new Set(facts.map(({ id }) => id));
  let exerciseCount = 0;
  const units = plan.units.map(({ title, items, exercises }) => ({
    title,
    items,
    exercises: exercises.map((exercise) => ({ number: ++exerciseCount, ...exercise })),
  }));
  const prompt = `Song: "${song.title}"
Song language: ${song.sourceLanguage}
Learner: ${song.learnerLevel ?? "unknown level"}, explanations in ${song.targetLanguage}

Lyrics:
${song.lyrics}

Reference facts (checked against published sources):
${facts.map(({ id, fact }) => `[${id}] ${fact}`).join("\n")}

Lesson:
${JSON.stringify({ concepts, units }, null, 1)}`;

  const { output, log } = await generateValidated({
    apiKey,
    model: JUDGE_MODEL,
    schema: VerdictSchema,
    system: SYSTEM_PROMPT,
    prompt,
    promptVersion: JUDGE_VERSION,
    validate: ({ contradictedFacts, exercisesProducingLanguage: numbers }) => [
      ...contradictedFacts.filter(({ id }) => !factIds.has(id)).map(({ id }) => `Unknown reference fact: ${id}`),
      ...numbers.filter((n) => !(n >= 1 && n <= exerciseCount)).map((n) => `Unknown exercise number: ${n}`),
      ...(new Set(numbers).size < numbers.length ? ["Repeated exercise number"] : []),
    ],
    logger: createLogger(),
  });
  return { verdict: output, log };
}
