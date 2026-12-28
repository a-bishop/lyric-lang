import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { createLogger } from "../src/logger";
import { generateValidated, type RejectedLlmLog } from "../src/pipeline/generate";

function modelReplies(...texts: string[]) {
  const fetchMock = vi.fn(async () =>
    Response.json({
      id: "r",
      created_at: 1,
      model: "m",
      output: [
        {
          type: "message",
          id: "msg",
          role: "assistant",
          content: [{ type: "output_text", text: texts.shift(), annotations: [] }],
        },
      ],
      usage: { input_tokens: 7, output_tokens: 9 },
    }),
  );
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

function run(onRejected: (log: RejectedLlmLog) => Promise<void>) {
  return generateValidated({
    apiKey: "k",
    schema: z.object({ n: z.number() }),
    system: "s",
    prompt: "p",
    promptVersion: "v",
    validate: ({ n }) => (n > 0 ? [] : ["n must be positive"]),
    logger: createLogger(),
    onRejected,
  });
}

afterEach(() => vi.unstubAllGlobals());

describe("generateValidated", () => {
  it.each([
    ["fails validation", '{"n":0}', "n must be positive"],
    ["does not match the schema", '{"n":"zero"}', "schema"],
  ])("reports and retries output that %s", async (_name, badText, reason) => {
    const fetchMock = modelReplies(badText, '{"n":1}');
    const rejected: RejectedLlmLog[] = [];

    const { output } = await run(async (log) => void rejected.push(log));

    expect(output).toEqual({ n: 1 });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(rejected).toHaveLength(1);
    expect(rejected[0].error).toContain(reason);
    expect(rejected[0].rawResponse).toContain(JSON.stringify(badText).slice(1, -1));
    expect(rejected[0].outputTokens).toBe(9);
  });

  it("reports and retries when Groq says the model produced invalid JSON", async () => {
    const fetchMock = modelReplies('{"n":1}');
    fetchMock.mockResolvedValueOnce(
      Response.json(
        { error: { message: "Failed to generate JSON.", code: "json_validate_failed", failed_generation: '{"n":' } },
        { status: 400 },
      ),
    );
    const rejected: RejectedLlmLog[] = [];

    const { output } = await run(async (log) => void rejected.push(log));

    expect(output).toEqual({ n: 1 });
    expect(rejected).toHaveLength(1);
    expect(rejected[0].rawResponse).toContain("failed_generation");
  });

  it("still succeeds when storing the rejected output fails", async () => {
    modelReplies('{"n":0}', '{"n":1}');
    const { output } = await run(() => Promise.reject(new Error("db down")));
    expect(output).toEqual({ n: 1 });
  });

  it("gives up on a persistent outage after four requests in total", async () => {
    vi.useFakeTimers();
    try {
      const fetchMock = vi.fn(async () => Response.json({ error: { message: "down" } }, { status: 503 }));
      vi.stubGlobal("fetch", fetchMock);
      const outcome = expect(run(async () => {})).rejects.toThrow();
      await vi.runAllTimersAsync();
      await outcome;
      expect(fetchMock).toHaveBeenCalledTimes(4);
    } finally {
      vi.useRealTimers();
    }
  });

  it("does not retry a rejected API key", async () => {
    const fetchMock = vi.fn(async () => Response.json({ error: { message: "bad key" } }, { status: 401 }));
    vi.stubGlobal("fetch", fetchMock);
    await expect(run(async () => {})).rejects.toThrow();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
