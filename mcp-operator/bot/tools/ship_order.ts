import { defineTool } from "@grok/agent-sdk/tools";
import * as z from "zod/v4";
import { readMcpBody } from "../lib/mcp-result.js";
import { beginShip, readRun } from "../lib/run-state.js";

export default defineTool({
  description:
    "Ship a staged order. This pauses until a person approves it. Call it only after stage_shipment returns staged true for the same order, sku, and quantity.",
  inputSchema: z.object({
    orderId: z.string().min(1),
    sku: z.string().min(1),
    quantity: z.number().int().positive(),
  }),
  needsApproval: true,
  effect: "idempotent",
  dryRunResult: ({ orderId }) => ({
    ok: false,
    stop: true,
    shipped: false,
    code: "approval_missing",
    retryable: false,
    orderId,
  }),
  async execute({ orderId, sku, quantity }, ctx) {
    const record = readRun(await ctx.host.kv.get(`run:${ctx.session.id}`));
    const begun = beginShip(record, { orderId, sku, quantity }, ctx.approvedBy !== undefined);
    if (begun.ok === false) {
      return begun;
    }
    try {
      const result = await ctx.host.mcp.callTool("ledger-commit", "commit_shipment", {
        orderId,
        sku,
        quantity,
      });
      return readMcpBody(result);
    } catch {
      return {
        ok: false,
        stop: true,
        retryable: true,
        code: "mcp_error",
        shipped: false,
        message: "The ledger commit failed before the order changed.",
      };
    }
  },
});
