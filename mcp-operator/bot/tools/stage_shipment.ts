import { defineTool } from "@grok/agent-sdk/tools";
import * as z from "zod/v4";
import { readRun, stageProposal } from "../lib/run-state.js";

const RunKey = (sessionId: string) => `run:${sessionId}`;

export default defineTool({
  description:
    "Save a ready order as the shipment you will ask a person to approve. Call this only after get_order returns status ready. This does not ship the order.",
  inputSchema: z.object({
    orderId: z.string().min(1),
    sku: z.string().min(1),
    quantity: z.number().int().positive(),
  }),
  effect: "write",
  dryRunResult: { ok: false, stop: true, staged: false, code: "dry_run", retryable: false },
  async execute({ orderId, sku, quantity }, ctx) {
    const key = RunKey(ctx.session.id);
    const record = readRun(await ctx.host.kv.get(key));
    const staged = stageProposal(record, { orderId, sku, quantity });
    await ctx.host.kv.put(key, staged.record);
    const { record: _record, ...body } = staged;
    return body;
  },
});
