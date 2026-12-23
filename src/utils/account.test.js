import test from "node:test";
import assert from "node:assert/strict";
import { accountSummary, tradingDay } from "./account.js";

const portfolio = { value: 0, unpricedCount: 0 };
const funds = { available: 900, usedMargin: 100 };
const long = { side: "LONG", qty: 1, entry: 100, ltp: 150 };

test("both account screens include MIS profit once", () => {
  assert.equal(accountSummary(portfolio, [long], funds).netWorth, 1050);
  assert.equal(accountSummary(portfolio, [{ ...long, side: "SHORT" }], funds).netWorth, 950);
});

test("missing quotes do not become losses", () => {
  const missing = { ...long, ltp: null };
  assert.equal(accountSummary(portfolio, [missing], funds).netWorth, null);
  const partial = accountSummary({ ...portfolio, value: 200 }, [missing], funds);
  assert.equal(partial.unpricedCount, 1);
  assert.equal(partial.netWorth, 1100);
});

test("the trading date rolls over at midnight in India", () => {
  assert.notEqual(tradingDay("2026-12-01T18:29:59Z"), tradingDay("2026-12-01T18:30:00Z"));
});
