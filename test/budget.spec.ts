import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { limitSpending, spentToday, type Ledger } from "../eval/budget";

const URL = "https://api.openai.com/v1/responses";
const request = (model = "gpt-6.2-sol") => ({ method: "POST", body: JSON.stringify({ model, input: "hola" }) });
const memoryLedger = (): Ledger => {
  let text = "";
  return { read: () => text, append: (line) => void (text += line) };
};
/** Answers every request with this usage. */
const costing = (usage: object) => vi.fn<typeof fetch>(async () => Response.json({ text: "ok", usage }));
const TEN_CENTS = { input_tokens: 0, output_tokens: 10_000 };

let ledger: Ledger;
beforeEach(() => {
  vi.useFakeTimers();
  ledger = memoryLedger();
});
afterEach(() => void vi.useRealTimers());

describe("limitSpending", () => {
  it("records the real cost and leaves the response readable", async () => {
    const usage = { input_tokens: 3000, output_tokens: 1000, input_tokens_details: { cached_tokens: 1000, cache_write_tokens: 1000 } };
    const response = await limitSpending(costing(usage), ledger)(URL, request());
    expect(await response.json()).toMatchObject({ text: "ok" });
    // 1000 tokens each: input at $2, cached at $0.10, written to the cache at $2.50, output at $10 per million.
    expect(spentToday(ledger)).toBeCloseTo(0.0146, 6);
  });

  it("refuses requests that could pass the limit, even in a later run", async () => {
    const send = costing(TEN_CENTS);
    for (let i = 0; i < 3; i++) await limitSpending(send, ledger, 0.32)(URL, request());
    await expect(limitSpending(send, ledger, 0.32)(URL, request())).rejects.toThrow("budget");
    expect(send).toHaveBeenCalledTimes(3);
  });

  it("counts requests that are still running or were cut off", async () => {
    const send = vi.fn<typeof fetch>(async () => Promise.reject(new Error("aborted")));
    const limited = limitSpending(send, ledger, 0.1);
    const results = await Promise.allSettled(Array.from({ length: 10 }, () => limited(URL, request())));
    expect(send).toHaveBeenCalledTimes(3);
    expect(results.filter(({ status }) => status === "rejected")).toHaveLength(10);
    expect(spentToday(ledger)).toBeGreaterThan(0.09);
  });

  it("does not count requests that OpenAI refused", async () => {
    await limitSpending(async () => new Response("no", { status: 429 }), ledger)(URL, request());
    expect(spentToday(ledger)).toBe(0);
  });

  it("starts again the next day", async () => {
    vi.setSystemTime("2026-12-29T23:00:00Z");
    await limitSpending(costing(TEN_CENTS), ledger)(URL, request());
    expect(spentToday(ledger)).toBeCloseTo(0.1);
    vi.setSystemTime("2026-12-30T01:00:00Z");
    expect(spentToday(ledger)).toBe(0);
  });

  it("refuses a model without a price, and ignores other sites", async () => {
    const send = costing(TEN_CENTS);
    await expect(limitSpending(send, ledger)(URL, request("unknown"))).rejects.toThrow("price");
    expect(send).not.toHaveBeenCalled();
    await limitSpending(send, ledger, 0)("https://lrclib.net/api/search");
    expect(send).toHaveBeenCalledTimes(1);
  });
});
