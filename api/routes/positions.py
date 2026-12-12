"""Port of server/routes/positionsRoutes.js, now backed by PostgreSQL.

The Express routes are:
    router.get("/", protect, ...)                    // GET /api/positions
    router.post("/:id/square-off", protect, ...)     // POST /api/positions/:id/square-off

Positions store no price: ``ltp`` is joined from ``latest_quotes``. Square-off
needs a fresh provider or cached quote. Position closure, settlement, the closing
order and exit cancellation commit together.
"""

from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from ..auth import require_user
from ..market_data import fetch_quote
from ..order_engine import settle_mis_position
from ..postgres.models import Instrument, LatestQuote, Order, Position
from ..postgres.session import get_session
from ..serialization import to_json_value
from ..trading_book import (
    PRICE,
    cancel_open_exits,
    decimal_from,
    lock_user,
    new_id,
    position_document,
    quantize,
    quote_is_fresh,
    utcnow,
)

router = APIRouter()


@router.get("/api/positions")
def list_positions(
    user_id: str = Depends(require_user),
    session: Session = Depends(get_session),
):
    rows = session.execute(
        select(Position, func.coalesce(LatestQuote.ltp, 0), LatestQuote.source_time)
        .outerjoin(Instrument, Instrument.symbol == Position.symbol)
        .outerjoin(LatestQuote, LatestQuote.instrument_id == Instrument.id)
        .where(Position.user_id == user_id)
        .order_by(Position.created_at.asc(), Position.id.asc())
    ).all()
    return [
        to_json_value({**position_document(position, ltp), "sourceTime": source_time})
        for position, ltp, source_time in rows
    ]


@router.post("/api/positions/{position_id}/square-off")
def square_off(
    position_id: str,
    user_id: str = Depends(require_user),
    session: Session = Depends(get_session),
):
    # Check ownership before calling the provider, outside the write transaction.
    position = session.get(Position, position_id)
    if position is None or position.user_id != user_id:
        raise HTTPException(status_code=404, detail="Position not found")
    if position.product != "MIS":
        raise HTTPException(
            status_code=400, detail="Only MIS positions can be squared off here"
        )

    symbol = position.symbol
    session.rollback()
    quote = fetch_quote(symbol)

    with session.begin():
        lock_user(session, user_id)

        claimed = session.execute(
            delete(Position)
            .where(Position.id == position_id, Position.user_id == user_id)
            .returning(Position)
        ).scalar_one_or_none()
        if claimed is None:
            raise HTTPException(status_code=404, detail="Position not found")
        if claimed.product != "MIS":
            raise HTTPException(
                status_code=400, detail="Only MIS positions can be squared off here"
            )

        now = utcnow()
        exit_price = None
        if (
            quote
            and (quote.get("ltp") or 0) > 0
            and quote_is_fresh(quote.get("sourceTime"), now)
        ):
            exit_price = quantize(decimal_from(quote["ltp"]), PRICE)
        else:
            cached = session.execute(
                select(LatestQuote.ltp, LatestQuote.source_time)
                .join(Instrument, Instrument.id == LatestQuote.instrument_id)
                .where(Instrument.symbol == symbol)
            ).one_or_none()
            if cached and cached.ltp > 0 and quote_is_fresh(cached.source_time, now):
                exit_price = quantize(cached.ltp, PRICE)

        if not exit_price:
            raise HTTPException(
                status_code=400,
                detail="No live price for this position yet — try again shortly",
            )

        side = "SELL" if claimed.side == "LONG" else "BUY"
        pnl = settle_mis_position(
            session, claimed, claimed.qty, exit_price, now, method=f"{symbol} MIS square-off"
        )

        # The closing trade shows up in the orders book, so history stays honest.
        session.add(
            Order(
                id=new_id(),
                user_id=user_id,
                symbol=claimed.symbol,
                name=claimed.name,
                exchange=claimed.exchange,
                side=side,
                type="MARKET",
                product="MIS",
                qty=claimed.qty,
                filled=claimed.qty,
                price=exit_price,
                trigger_price=Decimal("0.0000"),
                sl_trigger=Decimal("0.0000"),
                tp_price=Decimal("0.0000"),
                group_id="",
                is_exit=False,
                status="EXECUTED",
                created_at=now,
                updated_at=now,
                version=0,
            )
        )

        # Cancel any live exit pair so it can't fire after square-off.
        cancel_open_exits(
            session,
            user_id=user_id,
            symbol=claimed.symbol,
            exchange=claimed.exchange,
            product="MIS",
            side=side,
            now=now,
        )

    return {
        "message": f"Squared off {symbol}",
        "pnl": to_json_value(pnl),
    }
