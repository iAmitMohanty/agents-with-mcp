import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { commitShipment, getOrder, updateLedger } from "../mcp/ledger.js";

const seedPath = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../mcp/seed-orders.json",
);

test("the ledger file records a shipment and a failed commit leaves it unchanged", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "ledger-"));
  const filePath = path.join(dir, "ledger.json");

  const lookedUp = updateLedger(filePath, seedPath, (ledger) => {
    const step = getOrder(ledger, "ord_ready", "file-run");
    return { ledger: step.ledger, value: step.body };
  });
  assert.equal(lookedUp.ok, true);
  assert.equal(JSON.parse(readFileSync(filePath, "utf8")).reads["file-run"], 1);

  const held = updateLedger(filePath, seedPath, (ledger) => {
    const step = commitShipment(ledger, { orderId: "ord_held", sku: "GADGET", quantity: 1 });
    return { ledger: step.ledger, value: step.body };
  });
  assert.equal(held.code, "held");
  assert.equal(JSON.parse(readFileSync(filePath, "utf8")).orders.ord_held.status, "held");

  const shipped = updateLedger(filePath, seedPath, (ledger) => {
    const step = commitShipment(ledger, { orderId: "ord_ready", sku: "WIDGET", quantity: 2 });
    return { ledger: step.ledger, value: step.body };
  });
  assert.equal(shipped.shipped, true);
  assert.equal(JSON.parse(readFileSync(filePath, "utf8")).orders.ord_ready.status, "shipped");
});

test("a corrupt ledger is an error and does not get replaced", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "ledger-bad-"));
  const filePath = path.join(dir, "ledger.json");
  writeFileSync(filePath, "{", "utf8");
  assert.throws(
    () => updateLedger(filePath, seedPath, (ledger) => ({ ledger, value: true })),
    /not JSON/,
  );
  assert.equal(readFileSync(filePath, "utf8"), "{");
});
