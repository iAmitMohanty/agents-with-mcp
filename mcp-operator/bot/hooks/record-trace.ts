import { defineHook } from "@grok/agent-sdk/hooks";
import { appendTrace, readTraceFields } from "../lib/trace.js";

export default defineHook({
  events: {
    async "action.result"(event, ctx) {
      const fields = readTraceFields(event.data.output);
      const key = `trace:${ctx.session.id}`;
      const next = appendTrace(await ctx.host.kv.get(key), {
        at: event.at,
        tool: event.data.toolName,
        callId: event.data.callId,
        isError: event.data.isError === true,
        stop: fields.stop,
        code: fields.code,
      });
      await ctx.host.kv.put(key, next);
    },
  },
});
