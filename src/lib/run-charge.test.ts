import { streamText } from "ai";
import * as mocks from "ai/test";
import { expect, it } from "vitest";

it("settles AI Mentor credits before its reply ends, so the meter gets the real charge", async () => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const Model = Object.entries(mocks)
    .filter(([k]) => /^MockLanguageModelV\d$/.test(k))
    .at(-1)![1] as any;
  const parts = [
    { type: "stream-start", warnings: [] },
    { type: "text-start", id: "1" },
    { type: "text-delta", id: "1", delta: "hi" },
    { type: "text-end", id: "1" },
    {
      type: "finish",
      finishReason: { unified: "stop", raw: "stop" },
      usage: {
        inputTokens: { total: 5, noCache: 5, cacheRead: 0, cacheWrite: 0 },
        outputTokens: { total: 5, text: 5, reasoning: 0 },
      },
    },
  ];
  const stream = new ReadableStream({
    start(controller) {
      for (const part of parts) controller.enqueue(part);
      controller.close();
    },
  });
  let charged = 0;
  const result = streamText({
    model: new Model({ doStream: async () => ({ stream }) }),
    prompt: "x",
    onFinish: async () => {
      await new Promise((done) => setTimeout(done, 100));
      charged = 2.5;
    },
  });
  const reader = result.toUIMessageStream().getReader();
  while (!(await reader.read()).done);
  expect(charged).toBe(2.5);
});
