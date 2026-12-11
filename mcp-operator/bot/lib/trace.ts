import { TRACE_LIMIT } from "./budget.js";

export type TraceEntry = {
  at: string;
  tool: string;
  callId: string;
  isError: boolean;
  stop: boolean;
  code?: string;
};

export function appendTrace(current: unknown, entry: TraceEntry): TraceEntry[] {
  const list = Array.isArray(current) ? current.filter(isTraceEntry) : [];
  if (list.length >= TRACE_LIMIT) {
    return list;
  }
  return [...list, entry];
}

export function readTraceFields(output: unknown): { stop: boolean; code?: string } {
  const record = asRecord(output) ?? asRecord(parseText(output));
  const nested = record === undefined ? undefined : asRecord(record.structuredContent);
  const source = nested ?? record;
  if (source === undefined) {
    return { stop: false };
  }
  const code = typeof source.code === "string" ? source.code : undefined;
  return { stop: source.stop === true, code };
}

function isTraceEntry(value: unknown): value is TraceEntry {
  if (value === null || typeof value !== "object") {
    return false;
  }
  const entry = value as Partial<TraceEntry>;
  return (
    typeof entry.at === "string" &&
    typeof entry.tool === "string" &&
    typeof entry.callId === "string" &&
    typeof entry.isError === "boolean" &&
    typeof entry.stop === "boolean"
  );
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    return undefined;
  }
  return value as Record<string, unknown>;
}

function parseText(value: unknown): unknown {
  const record = asRecord(value);
  const content = record?.content;
  if (!Array.isArray(content)) {
    return undefined;
  }
  const text = content.find(
    (item) => asRecord(item)?.type === "text" && typeof asRecord(item)?.text === "string",
  );
  const raw = asRecord(text)?.text;
  if (typeof raw !== "string") {
    return undefined;
  }
  try {
    return JSON.parse(raw);
  } catch {
    return undefined;
  }
}
