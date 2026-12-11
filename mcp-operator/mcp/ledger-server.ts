import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import * as z from "zod/v4";
import {
  LedgerIoError,
  commitShipment,
  getOrder,
  listHolds,
  updateLedger,
  type Ledger,
  type LedgerBody,
} from "./ledger.js";

const ledgerPath = process.env.LEDGER_PATH;
const seedPath = process.env.LEDGER_SEED;
if (ledgerPath === undefined || ledgerPath === "" || seedPath === undefined || seedPath === "") {
  process.stderr.write("LEDGER_PATH and LEDGER_SEED are required.\n");
  process.exit(1);
}

const server = new McpServer({ name: "ledger", version: "1.0.0" });

server.registerTool(
  "get_order",
  {
    description:
      "Read one order. Pass the run id the person gave you. This spends one ledger read.",
    inputSchema: {
      orderId: z.string().min(1).describe("Order id, such as ord_ready."),
      runId: z.string().min(1).describe("Run id. Use demo unless the person names one."),
    },
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
  },
  async ({ orderId, runId }) =>
    call((ledger) => {
      const step = getOrder(ledger, orderId, runId);
      return { ledger: step.ledger, value: step.body };
    }),
);

server.registerTool(
  "list_holds",
  {
    description:
      "List held orders after get_order reports code held. This spends one ledger read. Then stop.",
    inputSchema: {
      runId: z.string().min(1).describe("Same run id you passed to get_order."),
    },
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
  },
  async ({ runId }) =>
    call((ledger) => {
      const step = listHolds(ledger, runId);
      return { ledger: step.ledger, value: step.body };
    }),
);

server.registerTool(
  "commit_shipment",
  {
    description: "Ship one ready order. Host tools call this. The model does not.",
    inputSchema: {
      orderId: z.string().min(1),
      sku: z.string().min(1),
      quantity: z.number().int().positive(),
    },
    annotations: {
      readOnlyHint: false,
      destructiveHint: true,
      idempotentHint: true,
      openWorldHint: false,
    },
  },
  async ({ orderId, sku, quantity }) =>
    call((ledger) => {
      const step = commitShipment(ledger, { orderId, sku, quantity });
      return { ledger: step.ledger, value: step.body };
    }),
);

function call(change: (ledger: Ledger) => { ledger: Ledger; value: LedgerBody }) {
  try {
    const body = updateLedger(ledgerPath!, seedPath!, change);
    return {
      isError: body.ok === false,
      content: [{ type: "text" as const, text: JSON.stringify(body) }],
      structuredContent: body,
    };
  } catch (error) {
    const body: LedgerBody = {
      ok: false,
      stop: true,
      retryable: true,
      code: "mcp_error",
      message: error instanceof LedgerIoError ? error.message : "The ledger could not be read.",
    };
    return {
      isError: true,
      content: [{ type: "text" as const, text: JSON.stringify(body) }],
      structuredContent: body,
    };
  }
}

const transport = new StdioServerTransport();
await server.connect(transport);
