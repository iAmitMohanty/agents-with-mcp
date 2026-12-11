import assert from "node:assert/strict";
import test from "node:test";
import { TRACE_LIMIT } from "../bot/lib/budget.js";
import recordTrace from "../bot/hooks/record-trace.js";
import { appendTrace, type TraceEntry } from "../bot/lib/trace.js";

function entry(index: number): TraceEntry {
  return {
    at: `2026-12-11T00:00:${String(index).padStart(2, "0")}.000Z`,
    tool: "get_order",
    callId: `call-${index}`,
    isError: false,
    stop: false,
  };
}

test("a trace keeps the first 20 entries in order", () => {
  let trace: unknown = [];
  for (let index = 0; index < TRACE_LIMIT + 3; index += 1) {
    trace = appendTrace(trace, entry(index));
  }
  const saved = trace as TraceEntry[];
  assert.equal(saved.length, TRACE_LIMIT);
  assert.equal(saved[0]?.callId, "call-0");
  assert.equal(saved[TRACE_LIMIT - 1]?.callId, `call-${TRACE_LIMIT - 1}`);
});

test("the trace hook stores the tool result code", async () => {
  const store = new Map<string, unknown>();
  const handler = recordTrace.events["action.result"];
  assert.ok(handler);
  const event = {
    type: "action.result",
    index: 1,
    sessionId: "ses",
    at: "2026-12-11T00:00:00.000Z",
    data: {
      callId: "call-1",
      toolName: "get_order",
      isError: true,
      output: { stop: true, code: "not_found" },
    },
  } as Parameters<typeof handler>[0];
  const ctx = {
    session: { id: "ses" },
    host: {
      kv: {
        async get(key: string) {
          return store.get(key);
        },
        async put(key: string, value: unknown) {
          store.set(key, value);
        },
        async delete(key: string) {
          store.delete(key);
        },
      },
    },
  } as Parameters<typeof handler>[1];
  await handler(event, ctx);
  const saved = store.get("trace:ses") as TraceEntry[];
  assert.equal(saved.length, 1);
  assert.equal(saved[0]?.tool, "get_order");
  assert.equal(saved[0]?.code, "not_found");
  assert.equal(saved[0]?.stop, true);
  assert.equal(saved[0]?.isError, true);
});
