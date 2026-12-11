import { STAGE_LIMIT } from "./budget.js";
import { stop, type StopBody } from "./errors.js";

export type Proposal = {
  orderId: string;
  sku: string;
  quantity: number;
};

export type RunRecord = {
  stages: number;
  proposals: Record<string, Proposal>;
};

export function emptyRun(): RunRecord {
  return { stages: 0, proposals: {} };
}

export function readRun(value: unknown): RunRecord {
  if (value === null || typeof value !== "object") {
    return emptyRun();
  }
  const record = value as Partial<RunRecord>;
  const proposals =
    record.proposals !== null && typeof record.proposals === "object" ? record.proposals : {};
  const stages = typeof record.stages === "number" && record.stages >= 0 ? record.stages : 0;
  return { stages, proposals: proposals as Record<string, Proposal> };
}

export type StageResult =
  | {
      ok: true;
      stop: false;
      staged: true;
      retryable: false;
      message: string;
      record: RunRecord;
    }
  | (StopBody & { record: RunRecord });

export function stageProposal(record: RunRecord, proposal: Proposal): StageResult {
  const existing = record.proposals[proposal.orderId];
  if (existing !== undefined) {
    if (existing.sku !== proposal.sku || existing.quantity !== proposal.quantity) {
      return {
        ...stop(
          "proposal_mismatch",
          "This order is already staged with a different sku or quantity.",
        ),
        record,
      };
    }
    return {
      ok: true,
      stop: false,
      staged: true,
      retryable: false,
      message: "This proposal is already staged.",
      record,
    };
  }
  if (record.stages >= STAGE_LIMIT) {
    return {
      ...stop("step_budget", `This run already staged ${STAGE_LIMIT} orders.`),
      record,
    };
  }
  return {
    ok: true,
    stop: false,
    staged: true,
    retryable: false,
    message: "Staged. Call ship_order and wait for approval.",
    record: {
      stages: record.stages + 1,
      proposals: { ...record.proposals, [proposal.orderId]: proposal },
    },
  };
}

export type ShipCheck =
  | { ok: true; proposal: Proposal }
  | StopBody;

export function beginShip(
  record: RunRecord,
  input: Proposal,
  approved: boolean,
): ShipCheck {
  if (!approved) {
    return stop("approval_missing", "A person must approve this shipment before it is committed.");
  }
  const proposal = record.proposals[input.orderId];
  if (
    proposal === undefined ||
    proposal.sku !== input.sku ||
    proposal.quantity !== input.quantity
  ) {
    return stop("proposal_mismatch", "Ship only the order, sku, and quantity that were staged.");
  }
  return { ok: true, proposal };
}
