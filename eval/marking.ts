import { MARK_MODEL } from "../src/pipeline/llm-client";
import { markAnswer, markWithoutModel } from "../src/pipeline/mark";
import { ANSWER_CASES } from "./answers";
import { guardSpending } from "./budget";

async function main(): Promise<void> {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) throw new Error("Set OPENAI_API_KEY");
  const spending = guardSpending();
  const model = process.argv[2] ?? MARK_MODEL;

  const cases = ANSWER_CASES.flatMap(({ learner, exercise, answers }) =>
    answers.map(([answer, ...accepted]) => ({ learner, exercise, answer, accepted })),
  );
  const results = await Promise.all(
    cases.map(async ({ learner, exercise, answer, accepted }) => {
      if (markWithoutModel(exercise, answer)) throw new Error(`"${answer}" does not reach the model`);
      const { mark, log } = await markAnswer(exercise, answer, learner, apiKey, { model });
      return { answer, accepted, mark, log, agrees: accepted.includes(mark.verdict) };
    }),
  );

  for (const { answer, accepted, mark, agrees } of results) {
    console.log(`${agrees ? "ok  " : "MISS"} ${mark.verdict.padEnd(6)} (${accepted.join("/")}) ${answer}`);
    if (mark.verdict !== "right" || mark.feedback) console.log(`       ${mark.correction} | ${mark.feedback}`);
  }
  const refused = results.filter(({ accepted, mark }) => accepted[0] === "right" && mark.verdict !== "right").length;
  const passed = results.filter(({ accepted, mark }) => !accepted.includes("right") && mark.verdict === "right").length;
  const sum = (key: "inputTokens" | "outputTokens") => results.reduce((total, { log }) => total + log[key], 0);
  const times = results.map(({ log }) => log.durationMs).sort((a, b) => a - b);
  console.log(
    `\n${model}: ${results.filter(({ agrees }) => agrees).length} of ${results.length} fair; ` +
      `${refused} good answers refused, ${passed} mistakes passed as right; ` +
      `median ${times[times.length >> 1]} ms, slowest ${times.at(-1)} ms; ${sum("inputTokens")} tokens in, ${sum("outputTokens")} out`,
  );
  console.log(spending());
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
