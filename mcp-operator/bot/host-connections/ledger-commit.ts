import { defineConnection } from "@grok/agent-sdk/connections";
import { ledgerProcess } from "../lib/ledger-process.js";

const processSpec = ledgerProcess();

export default defineConnection({
  ...processSpec,
  description: "Commit a shipment. The model cannot call this connection.",
  tools: ["commit_shipment"],
});
