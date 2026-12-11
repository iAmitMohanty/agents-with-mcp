import path from "node:path";
import { fileURLToPath } from "node:url";

export function projectRoot(): string {
  return path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
}

export function ledgerProcess() {
  const root = projectRoot();
  return {
    command: process.execPath,
    args: ["--import", "tsx", "mcp/ledger-server.ts"],
    cwd: root,
    env: {
      LEDGER_PATH: path.join(root, "mcp", "data", "ledger.json"),
      LEDGER_SEED: path.join(root, "mcp", "seed-orders.json"),
    },
  };
}
