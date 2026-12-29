/** Caps what test scripts can spend on OpenAI in a day, across every script and run. */
import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";

export const DAILY_LIMIT_USD = 1;
const LEDGER_DIR = "eval/results";
const LEDGER_FILE = `${LEDGER_DIR}/spending.jsonl`;

interface Price {
  input: number;
  cachedInput: number;
  cacheWrite: number;
  output: number;
}

/** US dollars per million tokens. */
export const PRICES: Record<string, Price> = {
  "gpt-6.2-sol": { input: 2, cachedInput: 0.1, cacheWrite: 2.5, output: 10 },
  "gpt-6-luna": { input: 0.1, cachedInput: 0.01, cacheWrite: 0.125, output: 0.5 },
  // Counts all output as audio, which costs more than its text.
  "gpt-audio-1.5": { input: 2.5, cachedInput: 2.5, cacheWrite: 2.5, output: 64 },
};

// A typical long answer. Stands in for the real figure until a request finishes, and for good if it never does.
const EXPECTED_OUTPUT_TOKENS = 3000;
const CHARACTERS_PER_TOKEN = 4;

interface Usage {
  input_tokens?: number;
  prompt_tokens?: number;
  output_tokens?: number;
  completion_tokens?: number;
  input_tokens_details?: { cached_tokens?: number; cache_write_tokens?: number };
}

export function costOf(model: string, usage: Usage): number {
  const price = PRICES[model];
  if (!price) throw new Error(`Add a price for ${model} to eval/budget.ts`);
  const { cached_tokens: cached = 0, cache_write_tokens: written = 0 } = usage.input_tokens_details ?? {};
  const input = usage.input_tokens ?? usage.prompt_tokens ?? 0;
  const output = usage.output_tokens ?? usage.completion_tokens ?? 0;
  return (
    ((input - cached - written) * price.input + cached * price.cachedInput + written * price.cacheWrite + output * price.output) / 1e6
  );
}

/** One JSON object per line. A later line replaces an earlier one with the same id. */
export interface Ledger {
  read(): string;
  append(line: string): void;
}
interface Entry {
  id: string;
  day: string;
  model: string;
  cost: number;
}

const today = (): string => new Date().toISOString().slice(0, 10);

export function spentToday(ledger: Ledger): number {
  const costs = new Map<string, number>();
  for (const line of ledger.read().split("\n").filter(Boolean)) {
    const { id, day, cost } = JSON.parse(line) as Entry;
    if (day === today()) costs.set(id, cost);
  }
  return [...costs.values()].reduce((total, cost) => total + cost, 0);
}

/** Wraps fetch so that OpenAI requests are recorded, and refused once they could pass the limit. */
export function limitSpending(send: typeof fetch, ledger: Ledger, limit = DAILY_LIMIT_USD): typeof fetch {
  return async (input, init) => {
    const url = input instanceof Request ? input.url : String(input);
    if (new URL(url).hostname !== "api.openai.com") return send(input, init);

    const body = String(init?.body);
    const { model } = JSON.parse(body) as { model: string };
    const record = (cost: number) => ledger.append(`${JSON.stringify({ id, day, model, cost } satisfies Entry)}\n`);
    const id = crypto.randomUUID();
    const day = today();
    const expected = costOf(model, { input_tokens: body.length / CHARACTERS_PER_TOKEN, output_tokens: EXPECTED_OUTPUT_TOKENS });
    const spent = spentToday(ledger);
    if (spent + expected > limit) {
      throw new Error(`Daily test budget reached: $${spent.toFixed(2)} of $${limit.toFixed(2)} is spent or in use`);
    }

    // Recorded first, so a request that is cut off still counts.
    record(expected);
    const response = await send(input, init);
    if (!response.ok) {
      record(0);
      return response;
    }
    const { usage } = (await response.clone().json()) as { usage?: Usage };
    if (usage) record(costOf(model, usage));
    return response;
  };
}

const fileLedger: Ledger = {
  read: () => (existsSync(LEDGER_FILE) ? readFileSync(LEDGER_FILE, "utf8") : ""),
  append: (line) => {
    mkdirSync(LEDGER_DIR, { recursive: true });
    appendFileSync(LEDGER_FILE, line);
  },
};

/** Call before any paid request. Returns a line that says how much is spent. */
export function guardSpending(): () => string {
  globalThis.fetch = limitSpending(globalThis.fetch, fileLedger);
  return () => `Spent on tests today (UTC): $${spentToday(fileLedger).toFixed(2)} of $${DAILY_LIMIT_USD.toFixed(2)}`;
}
