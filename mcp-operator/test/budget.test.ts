import assert from "node:assert/strict";
import test from "node:test";
import { READ_LIMIT, emptyLedger, getOrder, listHolds } from "../mcp/ledger.js";

test("the fifth ledger read stops and does not reveal the order", () => {
  let ledger = emptyLedger();
  ledger.orders.ord_ready = {
    id: "ord_ready",
    sku: "WIDGET",
    quantity: 2,
    status: "ready",
  };
  for (let index = 0; index < READ_LIMIT; index += 1) {
    const step = getOrder(ledger, "ord_ready", "run-a");
    ledger = step.ledger;
    assert.equal(step.body.ok, true);
    assert.equal(step.body.order?.sku, "WIDGET");
  }
  const blocked = getOrder(ledger, "ord_ready", "run-a");
  assert.equal(blocked.body.code, "read_budget");
  assert.equal(blocked.body.stop, true);
  assert.equal(blocked.body.order, undefined);
  assert.equal(blocked.ledger.reads["run-a"], READ_LIMIT);

  const otherRun = listHolds(blocked.ledger, "run-b");
  assert.equal(otherRun.body.code, "held");
  assert.equal(otherRun.body.readsRemaining, READ_LIMIT - 1);
});
