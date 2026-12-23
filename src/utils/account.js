import { isUsablePrice } from "../features/dashboard/quotes/quoteMerge.js";

const day = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata" });
export const tradingDay = (value) => day.format(new Date(value));

export function positionPnl(p) {
  if (!isUsablePrice(p.ltp)) return { pnl: null, pnlPct: null };
  const dir = p.side === "LONG" ? 1 : -1;
  const pnl = (p.ltp - p.entry) * p.qty * dir;
  const pnlPct = p.entry ? ((p.ltp - p.entry) / p.entry) * 100 * dir : null;
  return { pnl, pnlPct };
}

export function accountSummary(portfolio, positions, funds) {
  const cash = (funds?.available ?? 0) + (funds?.usedMargin ?? 0);
  let misPnl = 0;
  let misInvested = 0;
  let missingMargin = 0;
  let missing = 0;
  for (const position of positions) {
    const { pnl } = positionPnl(position);
    const cost = position.qty * position.entry;
    misInvested += cost;
    if (pnl == null) {
      missingMargin += cost;
      missing++;
    } else {
      misPnl += pnl;
    }
  }
  const unpricedCount = portfolio.unpricedCount + missing;
  const hasValuation = !unpricedCount || positions.length > missing || (portfolio.value ?? 0) > 0;
  const netWorth = funds && hasValuation
    ? (portfolio.value ?? 0) + cash - missingMargin + misPnl
    : null;
  return { netWorth, cash, unpricedCount, hasValuation, misInvested, misPnl, missing };
}
