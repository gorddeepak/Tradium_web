import test from "node:test";
import assert from "node:assert/strict";
import { parseQuantity, parsePrice } from "./tradeInput.js";
import { compareRows } from "../features/dashboard/hooks/useSort.js";

test("quantity accepts only positive whole numbers within the order API limit", () => {
  for (const entry of ["", "0", "1.5", "-5", "1e2", "1,2", "2147483648"]) {
    assert.equal(parseQuantity(entry), null);
  }
  assert.equal(parseQuantity("12"), 12);
  assert.equal(parseQuantity("2147483647"), 2147483647);
});

test("blank exits are optional but malformed entries cannot clear a rule", () => {
  assert.equal(parsePrice(""), 0);
  assert.equal(parsePrice(".5"), 0.5);
  assert.equal(parsePrice("12.1234"), 12.1234);
  for (const entry of ["-5", "12.12345", "1..2", "1e2", " ", "1,2", "."]) {
    assert.ok(Number.isNaN(parsePrice(entry)));
  }
});

test("unpriced rows stay last in either direction and zero is a value", () => {
  for (const dir of ["asc", "desc"]) {
    const rows = [null, 5, 0, -3].map(change => ({ change }));
    rows.sort((a, b) => compareRows(a, b, "change", dir));
    assert.deepEqual(rows.map(row => row.change), dir === "asc" ? [-3, 0, 5, null] : [5, 0, -3, null]);
  }
});
