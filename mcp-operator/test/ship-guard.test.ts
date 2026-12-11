import assert from "node:assert/strict";
import test from "node:test";
import { commitShipment, emptyLedger, type Order } from "../mcp/ledger.js";
import { readMcpBody } from "../bot/lib/mcp-result.js";
import { beginShip, emptyRun, stageProposal } from "../bot/lib/run-state.js";

const ready: Order = { id: "ord_ready", sku: "WIDGET", quantity: 2, status: "ready" };

test("shipping fails closed without approval, a proposal, or a matching ledger row", () => {
  const staged = stageProposal(emptyRun(), { orderId: "ord_ready", sku: "WIDGET", quantity: 2 });
  assert.equal(staged.ok, true);

  const denied = beginShip(staged.record, { orderId: "ord_ready", sku: "WIDGET", quantity: 2 }, false);
  assert.equal(denied.ok, false);
  if (denied.ok === false) {
    assert.equal(denied.code, "approval_missing");
  }

  const mismatch = beginShip(
    staged.record,
    { orderId: "ord_ready", sku: "OTHER", quantity: 2 },
    true,
  );
  assert.equal(mismatch.ok, false);
  if (mismatch.ok === false) {
    assert.equal(mismatch.code, "proposal_mismatch");
  }

  let ledger = emptyLedger();
  ledger.orders.ord_ready = ready;
  ledger.orders.ord_held = {
    id: "ord_held",
    sku: "GADGET",
    quantity: 1,
    status: "held",
    holdReason: "payment review",
  };

  const held = commitShipment(ledger, { orderId: "ord_held", sku: "GADGET", quantity: 1 });
  assert.equal(held.body.code, "held");
  assert.equal(held.ledger.orders.ord_held?.status, "held");

  const wrongQty = commitShipment(ledger, { orderId: "ord_ready", sku: "WIDGET", quantity: 9 });
  assert.equal(wrongQty.body.code, "proposal_mismatch");
  assert.equal(wrongQty.ledger.orders.ord_ready?.status, "ready");

  const broken = readMcpBody({ isError: true, content: [{ type: "text", text: "nope" }] });
  assert.equal(broken.code, "mcp_error");
  assert.equal(broken.shipped, false);
});

test("a successful commit ships once", () => {
  let ledger = emptyLedger();
  ledger.orders.ord_ready = ready;
  const first = commitShipment(ledger, { orderId: "ord_ready", sku: "WIDGET", quantity: 2 });
  assert.equal(first.body.shipped, true);
  assert.equal(first.ledger.orders.ord_ready?.status, "shipped");
  const second = commitShipment(first.ledger, { orderId: "ord_ready", sku: "WIDGET", quantity: 2 });
  assert.equal(second.body.code, "already_shipped");
  assert.equal(second.body.shipped, false);
  assert.equal(second.ledger, first.ledger);
});

test("staging stops at three distinct orders", () => {
  let record = emptyRun();
  for (const orderId of ["a", "b", "c"]) {
    const staged = stageProposal(record, { orderId, sku: "WIDGET", quantity: 1 });
    assert.equal(staged.ok, true);
    record = staged.record;
  }
  const blocked = stageProposal(record, { orderId: "d", sku: "WIDGET", quantity: 1 });
  assert.equal(blocked.ok, false);
  if (blocked.ok === false) {
    assert.equal(blocked.code, "step_budget");
  }
  assert.equal(blocked.record.stages, 3);
});
