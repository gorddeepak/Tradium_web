"""Port of server/utils/portfolioMath.js.

The snapshot job needs ``misComponents``. The portfolio-history route used to
keep a private copy; both now import this one, so the open-MIS value can never
drift between the live chart and the stored snapshot.

The readers pass PostgreSQL ``Decimal`` values since Phase 3C2B, so the money
helpers below stay generic: they keep whatever numeric type they are given.
"""

from decimal import Decimal


def has_price(value):
    return value is not None and value > 0


def day_change_rupees(holding):
    """Turn a day % change into rupees, the way the Express helper does."""
    change_pct = holding.get("dayChangePct")
    if not change_pct:
        return 0

    denominator = 100 + change_pct
    if not denominator:
        return 0  # a -100% change would divide by zero

    return (
        (holding.get("qty") or 0)
        * (holding.get("ltp") or 0)
        * (change_pct / denominator)
    )


def calculate_portfolio_summary(holdings):
    """Port of ``calculatePortfolioSummary`` in portfolioMath.js."""
    invested = sum(
        (holding.get("qty") or 0) * (holding.get("avgPrice") or 0) for holding in holdings
    )
    priced = [holding for holding in holdings if has_price(holding.get("ltp"))]
    priced_invested = sum(holding["qty"] * holding["avgPrice"] for holding in priced)
    value = sum(holding["qty"] * holding["ltp"] for holding in priced)
    day_pnl = sum(day_change_rupees(holding) for holding in priced)

    # What these same holdings were worth at yesterday's close.
    previous_value = value - day_pnl
    pnl = value - priced_invested

    return {
        "invested": invested,
        "value": value,
        "pnl": pnl,
        "pnlPct": (pnl / priced_invested * 100) if priced_invested else 0,
        "unpricedCount": len(holdings) - len(priced),
        "dayPnl": day_pnl,
        "dayPnlPct": (day_pnl / previous_value * 100) if previous_value else 0,
    }


def mis_components(positions):
    """Marked value of priced MIS legs and cost basis of all MIS legs."""
    mis_value = Decimal(0)
    mis_invested = Decimal(0)

    for position in positions:
        if position.get("product") != "MIS":
            continue
        qty = Decimal(str(position["qty"]))
        entry = Decimal(str(position["entry"]))
        direction = -1 if position.get("side") == "SHORT" else 1
        mis_invested += qty * entry
        price = position.get("ltp")
        if not has_price(price):
            continue
        pnl = (price - entry) * qty * direction
        mis_value += qty * entry + pnl

    return mis_value, mis_invested
