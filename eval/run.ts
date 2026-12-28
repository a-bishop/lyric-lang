/**
 * Generates a lesson for each song in the eval set with the real models and scores it.
 *
 *   OPENAI_API_KEY=... npm run eval              all songs
 *   OPENAI_API_KEY=... npm run eval -- de- pt-   only songs whose id contains one of these
 *
 * Calls the paid API. The total cost is printed at the end.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { extractConcepts } from "../src/pipeline/extract";
import type { LlmLog, RejectedLlmLog } from "../src/pipeline/generate";
import { generatePlan } from "../src/pipeline/plan";
import type { Env } from "../src/types";
import { checkLesson } from "./checks";
import { judgeLesson } from "./judge";
import { SONGS, type EvalSong } from "./songs";

const RESULTS_DIR = "eval/results";

/** US dollars per million input and output tokens. */
const PRICES: Record<string, [input: number, output: number]> = {
  "gpt-6.2-sol": [2, 10],
  "gpt-6-luna": [0.1, 0.5],
};

const costOf = (logs: LlmLog[]): number =>
  logs.reduce((total, { modelId, inputTokens, outputTokens }) => {
    const price = PRICES[modelId];
    if (!price) throw new Error(`Add a price for ${modelId} to eval/run.ts`);
    return total + (inputTokens * price[0] + outputTokens * price[1]) / 1e6;
  }, 0);

async function evaluate({ id, song, facts }: EvalSong, apiKey: string) {
  const env = { OPENAI_API_KEY: apiKey } as Env;
  const rejected: RejectedLlmLog[] = [];
  const onRejected = async (log: RejectedLlmLog) => {
    rejected.push(log);
    console.error(`${id} retrying: ${log.error}`);
  };
  const start = Date.now();

  const { concepts, log: extractLog } = await extractConcepts(song, env, id, onRejected);
  const { plan, log: planLog } = await generatePlan(song, concepts, env, id, onRejected);
  const seconds = Math.round((Date.now() - start) / 1000);
  const { verdict, log: judgeLog } = await judgeLesson(song, facts, concepts, plan, apiKey);
  console.error(`${id} done after ${Math.round((Date.now() - start) / 1000)}s`);

  return {
    id,
    seconds,
    rejected: rejected.map(({ error }) => error),
    faults: checkLesson(concepts, plan, song.lyrics),
    verdict,
    exercises: plan.units.flatMap((unit) => unit.exercises).length,
    lessonCost: costOf([extractLog, planLog, ...rejected]),
    judgeCost: costOf([judgeLog]),
    promptVersions: [extractLog, planLog, judgeLog].map(({ promptVersion, modelId }) => `${promptVersion} ${modelId}`),
    concepts,
    plan,
  };
}
type Result = Awaited<ReturnType<typeof evaluate>>;

const serious = ({ verdict }: Result) => verdict.errors.filter(({ severity }) => severity === "serious");
const sum = (results: Result[], value: (result: Result) => number) => results.reduce((total, r) => total + value(r), 0);

function report(results: Result[], out: (line: string) => void) {
  for (const result of results) {
    const { id, faults, rejected, verdict } = result;
    out(`\n${id}`);
    for (const { kind, quote, problem } of serious(result)) out(`  SERIOUS (${kind}) "${quote}"\n          ${problem}`);
    for (const { id: fact, quote } of verdict.contradictedFacts) out(`  CONTRADICTS ${fact}: "${quote}"`);
    for (const fault of faults) out(`  FAULT ${fault}`);
    for (const error of rejected) out(`  RETRIED ${error}`);
    if (verdict.levelFit < 4) out(`  LEVEL ${verdict.levelFit}/5: ${verdict.levelReason}`);
  }

  const row = (cells: (string | number)[]) =>
    cells.map((cell, i) => (i === 0 ? String(cell).padEnd(20) : String(cell).padStart(11))).join("");
  out(`\n${row(["song", "serious", "minor", "facts", "faults", "retries", "level /5", "producing", "seconds"])}`);
  for (const r of results) {
    const { verdict } = r;
    out(
      row([
        r.id, serious(r).length, verdict.errors.length - serious(r).length, verdict.contradictedFacts.length, r.faults.length,
        r.rejected.length, verdict.levelFit, `${verdict.exercisesProducingLanguage.length}/${r.exercises}`, r.seconds,
      ]),
    );
  }
  out(
    row([
      "total", sum(results, (r) => serious(r).length), sum(results, (r) => r.verdict.errors.length - serious(r).length),
      sum(results, (r) => r.verdict.contradictedFacts.length), sum(results, (r) => r.faults.length),
      sum(results, (r) => r.rejected.length), (sum(results, (r) => r.verdict.levelFit) / results.length).toFixed(1),
      `${sum(results, (r) => r.verdict.exercisesProducingLanguage.length)}/${sum(results, (r) => r.exercises)}`, "",
    ]),
  );
  const cents = (value: number) => `${(value * 100).toFixed(1)}c`;
  const types = results.flatMap((r) => r.plan.units.flatMap((unit) => unit.exercises.map(({ type }) => type)));
  const typeCounts = [...new Set(types)].sort().map((type) => `${type} ${types.filter((t) => t === type).length}`);
  out(`\nExercises: ${typeCounts.join(", ")}`);
  out(`\n${results[0].promptVersions.join(", ")}`);
  out(`Cost: ${cents(sum(results, (r) => r.lessonCost))} for lessons, ${cents(sum(results, (r) => r.judgeCost))} for judging`);
}

async function main() {
  const out = console.log;
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) throw new Error("Set OPENAI_API_KEY");

  const filters = process.argv.slice(2);
  const songs = SONGS.filter(({ id }) => filters.length === 0 || filters.some((filter) => id.includes(filter)));
  if (songs.length === 0) throw new Error(`No songs match ${filters.join(", ")}`);

  // The pipeline logs every step, which would bury the report.
  console.log = console.warn = console.debug = () => {};
  const settled = await Promise.allSettled(songs.map((song) => evaluate(song, apiKey)));
  const results = settled.flatMap((outcome) => (outcome.status === "fulfilled" ? [outcome.value] : []));

  if (results.length > 0) {
    report(results, out);
    mkdirSync(RESULTS_DIR, { recursive: true });
    const file = `${RESULTS_DIR}/${new Date().toISOString().replace(/[:.]/g, "-")}.json`;
    writeFileSync(file, JSON.stringify(results, null, 2));
    out(`Saved to ${file}`);
  }
  settled.forEach((outcome, i) => {
    if (outcome.status === "rejected") out(`FAILED ${songs[i].id}: ${outcome.reason}`);
  });
  if (results.length < songs.length) process.exitCode = 1;
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
