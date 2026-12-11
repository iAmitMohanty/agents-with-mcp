import { defineConnection } from "@grok/agent-sdk/connections";
import { ledgerProcess } from "../lib/ledger-process.js";

const processSpec = ledgerProcess();

export default defineConnection({
  ...processSpec,
  description: "Read orders and holds from the local ledger.",
  advertiseTools: true,
  tools: ["get_order", "list_holds"],
});
