import {
  closeSync,
  existsSync,
  mkdirSync,
  openSync,
  readFileSync,
  renameSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";

export const READ_LIMIT = 4;

export type OrderStatus = "ready" | "held" | "shipped";

export type Order = {
  id: string;
  sku: string;
  quantity: number;
  status: OrderStatus;
  holdReason?: string;
};

export type Ledger = {
  orders: Record<string, Order>;
  reads: Record<string, number>;
};

export type LedgerBody = {
  ok: boolean;
  stop: boolean;
  retryable: boolean;
  message: string;
  code?: string;
  order?: Order;
  holds?: Order[];
  readsRemaining?: number;
  shipped?: boolean;
};

export class LedgerIoError extends Error {
  readonly code = "mcp_error";
  readonly retryable = true;

  constructor(message: string) {
    super(message);
    this.name = "LedgerIoError";
  }
}

type Step = {
  ledger: Ledger;
  body: LedgerBody;
};

export function emptyLedger(): Ledger {
  return { orders: {}, reads: {} };
}

export function getOrder(ledger: Ledger, orderId: string, runId: string): Step {
  const next = structuredClone(ledger);
  const used = next.reads[runId] ?? 0;
  if (used >= READ_LIMIT) {
    return {
      ledger: next,
      body: {
        ok: false,
        stop: true,
        retryable: false,
        code: "read_budget",
        message: `This run already used its ${READ_LIMIT} ledger reads.`,
      },
    };
  }
  next.reads[runId] = used + 1;
  const order = next.orders[orderId];
  const readsRemaining = READ_LIMIT - (used + 1);
  if (order === undefined) {
    return {
      ledger: next,
      body: {
        ok: false,
        stop: true,
        retryable: false,
        code: "not_found",
        message: `No order ${orderId}.`,
        readsRemaining,
      },
    };
  }
  if (order.status === "held") {
    return {
      ledger: next,
      body: {
        ok: true,
        stop: false,
        retryable: false,
        code: "held",
        message: order.holdReason ?? "Order is held.",
        order,
        readsRemaining,
      },
    };
  }
  if (order.status === "shipped") {
    return {
      ledger: next,
      body: {
        ok: true,
        stop: true,
        retryable: false,
        code: "already_shipped",
        message: "This order is already shipped.",
        order,
        readsRemaining,
      },
    };
  }
  return {
    ledger: next,
    body: {
      ok: true,
      stop: false,
      retryable: false,
      message: "Order is ready to stage.",
      order,
      readsRemaining,
    },
  };
}

export function listHolds(ledger: Ledger, runId: string): Step {
  const next = structuredClone(ledger);
  const used = next.reads[runId] ?? 0;
  if (used >= READ_LIMIT) {
    return {
      ledger: next,
      body: {
        ok: false,
        stop: true,
        retryable: false,
        code: "read_budget",
        message: `This run already used its ${READ_LIMIT} ledger reads.`,
      },
    };
  }
  next.reads[runId] = used + 1;
  const holds = Object.values(next.orders).filter((order) => order.status === "held");
  return {
    ledger: next,
    body: {
      ok: true,
      stop: true,
      retryable: false,
      code: "held",
      message: holds.length === 0 ? "No holds." : "These orders are held.",
      holds,
      readsRemaining: READ_LIMIT - (used + 1),
    },
  };
}

export function commitShipment(
  ledger: Ledger,
  input: { orderId: string; sku: string; quantity: number },
): Step {
  const order = ledger.orders[input.orderId];
  if (order === undefined) {
    return {
      ledger,
      body: {
        ok: false,
        stop: true,
        retryable: false,
        code: "not_found",
        message: `No order ${input.orderId}.`,
        shipped: false,
      },
    };
  }
  if (order.status === "shipped") {
    return {
      ledger,
      body: {
        ok: true,
        stop: true,
        retryable: false,
        code: "already_shipped",
        message: "This order is already shipped.",
        order,
        shipped: false,
      },
    };
  }
  if (order.status === "held") {
    return {
      ledger,
      body: {
        ok: false,
        stop: true,
        retryable: false,
        code: "held",
        message: order.holdReason ?? "Order is held.",
        order,
        shipped: false,
      },
    };
  }
  if (order.sku !== input.sku || order.quantity !== input.quantity) {
    return {
      ledger,
      body: {
        ok: false,
        stop: true,
        retryable: false,
        code: "proposal_mismatch",
        message: "The sku or quantity does not match the ledger.",
        order,
        shipped: false,
      },
    };
  }
  const next = structuredClone(ledger);
  next.orders[input.orderId] = { ...order, status: "shipped" };
  return {
    ledger: next,
    body: {
      ok: true,
      stop: true,
      retryable: false,
      code: "shipped",
      message: `Shipped ${input.quantity} ${input.sku}.`,
      order: next.orders[input.orderId],
      shipped: true,
    },
  };
}

export function updateLedger<T>(
  filePath: string,
  seedPath: string,
  change: (ledger: Ledger) => { ledger: Ledger; value: T },
): T {
  mkdirSync(path.dirname(filePath), { recursive: true });
  const lockPath = `${filePath}.lock`;
  const fd = lockFile(lockPath);
  try {
    const current = readOrSeed(filePath, seedPath);
    const { ledger, value } = change(current);
    writeAtomic(filePath, ledger);
    return value;
  } finally {
    closeSync(fd);
    try {
      unlinkSync(lockPath);
    } catch {
      // The lock is best-effort. The next caller fails closed if it stays.
    }
  }
}

function readOrSeed(filePath: string, seedPath: string): Ledger {
  if (!existsSync(filePath)) {
    const seeded = parseLedger(readFileSync(seedPath, "utf8"), seedPath);
    writeAtomic(filePath, { ...seeded, reads: seeded.reads ?? {} });
    return { orders: seeded.orders, reads: {} };
  }
  return parseLedger(readFileSync(filePath, "utf8"), filePath);
}

function parseLedger(raw: string, source: string): Ledger {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new LedgerIoError(`Ledger file ${source} is not JSON.`);
  }
  if (parsed === null || typeof parsed !== "object" || !("orders" in parsed)) {
    throw new LedgerIoError(`Ledger file ${source} has no orders object.`);
  }
  const orders = (parsed as { orders: unknown }).orders;
  if (orders === null || typeof orders !== "object" || Array.isArray(orders)) {
    throw new LedgerIoError(`Ledger file ${source} has no orders object.`);
  }
  const readsValue = (parsed as { reads?: unknown }).reads;
  const reads =
    readsValue !== null && typeof readsValue === "object" && !Array.isArray(readsValue)
      ? (readsValue as Record<string, number>)
      : {};
  return { orders: orders as Record<string, Order>, reads };
}

function writeAtomic(filePath: string, ledger: Ledger): void {
  const temporary = `${filePath}.tmp`;
  writeFileSync(temporary, `${JSON.stringify(ledger, null, 2)}\n`, "utf8");
  renameSync(temporary, filePath);
}

function lockFile(lockPath: string): number {
  const started = Date.now();
  const pause = new Int32Array(new SharedArrayBuffer(4));
  for (;;) {
    try {
      return openSync(lockPath, "wx");
    } catch (error) {
      const code = error !== null && typeof error === "object" && "code" in error ? error.code : undefined;
      if (code !== "EEXIST") {
        throw new LedgerIoError("Could not lock the ledger.");
      }
      if (Date.now() - started > 2_000) {
        throw new LedgerIoError("The ledger lock did not clear.");
      }
      Atomics.wait(pause, 0, 0, 25);
    }
  }
}
