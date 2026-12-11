import type { LedgerBody } from "../../mcp/ledger.js";

export function readMcpBody(result: {
  isError?: boolean;
  structuredContent?: Record<string, unknown> | null;
  content?: Array<{ type: string; text?: string }>;
}): LedgerBody {
  const structured = result.structuredContent;
  if (structured !== undefined && structured !== null && typeof structured.ok === "boolean") {
    return structured as LedgerBody;
  }
  const text = result.content?.find((item) => item.type === "text")?.text;
  if (text !== undefined) {
    try {
      const parsed: unknown = JSON.parse(text);
      if (parsed !== null && typeof parsed === "object" && "ok" in parsed) {
        return parsed as LedgerBody;
      }
    } catch {
      // Fall through to a retryable error.
    }
  }
  return {
    ok: false,
    stop: true,
    retryable: result.isError === true,
    code: "mcp_error",
    message: "The ledger returned a result this agent could not read.",
    shipped: false,
  };
}
