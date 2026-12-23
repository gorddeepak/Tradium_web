"""Place, cancel and settle orders under the per-user transaction lock."""

from decimal import Decimal
from uuid import uuid4

from fastapi import APIRouter, Body, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..auth import require_user
from ..js_compat import format_inr, number_text
from ..validation import amount_field
from ..market_data import fetch_quote
from ..order_engine import create_exit_pair, fill_order
from ..postgres.models import Holding, Order, Position
from ..postgres.session import get_session
from ..serialization import to_json_value
from ..trading_book import (
    CASH,
    PRICE,
    cancel_open_exits,
    decimal_from,
    debit_existing_funds,
    funds_available,
    lock_user,
    new_id,
    order_document,
    quote_is_fresh,
    quantize,
    refund_blocked_cash,
    utcnow,
)

router = APIRouter()

SIDES = ("BUY", "SELL")
TYPES = ("LIMIT", "MARKET", "SL", "SL-M")
PRODUCTS = ("CNC", "MIS")

SUPPORTED_EXCHANGE = "NSE"


@router.get("/api/orders")
def list_orders(
    user_id: str = Depends(require_user),
    session: Session = Depends(get_session),
):
    # Express sorts newest first; the Orders page renders in this order.
    orders = session.scalars(
        select(Order)
        .where(Order.user_id == user_id)
        .order_by(Order.created_at.desc(), Order.id.desc())
    ).all()
    return [to_json_value(order_document(order)) for order in orders]


@router.post("/api/orders", status_code=201)
def place_order(
    body: dict = Body(default={}),
    user_id: str = Depends(require_user),
    session: Session = Depends(get_session),
):
    symbol = body.get("symbol")
    name = body.get("name")
    exchange = body.get("exchange")
    side = body.get("side")
    order_type = body.get("type")
    product = body.get("product")

    if not all(isinstance(field, str) and field.strip() for field in (symbol, name, side, order_type)):
        raise HTTPException(
            status_code=400, detail="symbol, name, side and type are required"
        )
    if side not in SIDES:
        raise HTTPException(status_code=400, detail="side must be BUY or SELL")
    if order_type not in TYPES:
        raise HTTPException(
            status_code=400, detail="type must be LIMIT, MARKET, SL or SL-M"
        )
    if product not in PRODUCTS:
        raise HTTPException(status_code=400, detail="product must be CNC or MIS")
    quantity = amount_field(body.get("qty"), "Quantity must be greater than zero")
    if quantity <= 0:
        raise HTTPException(400, "Quantity must be greater than zero")
    if quantity != int(quantity) or quantity > 2147483647:
        raise HTTPException(400, "Quantity must be a whole number")
    qty = int(quantity)
    price = amount_field(body.get("price", 0), "Price must be greater than zero")
    if not price and order_type != "MARKET":
        raise HTTPException(400, "Price must be greater than zero")
    trigger_price = amount_field(body.get("triggerPrice", 0))
    sl_trigger = amount_field(body.get("slTrigger", 0))
    tp_price = amount_field(body.get("tpPrice", 0))
    if product == "CNC" and side == "SELL" and (sl_trigger or tp_price):
        raise HTTPException(400, "Delivery sales cannot have attached exits")

    # The PostgreSQL book is NSE-only (schema constraint), so reject an
    # unsupported exchange explicitly instead of failing at the insert.
    if exchange is None:
        exchange = SUPPORTED_EXCHANGE
    if exchange != SUPPORTED_EXCHANGE:
        raise HTTPException(status_code=400, detail="Unsupported exchange")

    # MARKET orders fill at the live price; LIMIT/SL keep the client's price.
    exec_price = price
    if order_type == "MARKET":
        quote = fetch_quote(symbol)
        # A fill needs a trustworthy provider time, not just a price.
        if (
            not quote
            or not quote.get("ltp")
            or not quote_is_fresh(quote.get("sourceTime"), utcnow())
        ):
            raise HTTPException(
                status_code=503,
                detail=f"No live price available for {symbol}, try again in a moment",
            )
        exec_price = quantize(decimal_from(quote["ltp"]), PRICE)

    if qty * max(exec_price, trigger_price, sl_trigger, tp_price) >= 10**16:
        raise HTTPException(400, "Order value too large")

    if exec_price <= 0:
        raise HTTPException(503, "No usable execution price")

    # A stop order needs a trigger to ever fire.
    if order_type in ("SL", "SL-M") and trigger_price <= 0:
        raise HTTPException(
            status_code=400, detail="SL and SL-M orders need a trigger price"
        )

    # Bracket: SL on the losing side, TP on the winning side.
    if sl_trigger > 0 and tp_price > 0:
        valid = sl_trigger < tp_price if side == "BUY" else sl_trigger > tp_price
        if not valid:
            message = (
                "Stop-loss trigger must be below the target price for a buy"
                if side == "BUY"
                else "Stop-loss trigger must be above the target price for a sell"
            )
            raise HTTPException(status_code=400, detail=message)

    now = utcnow()
    with session.begin():
        lock_user(session, user_id)

        if side == "SELL" and product != "MIS":
            # CNC sells need real holdings; MIS shorts are allowed.
            holding = session.scalar(
                select(Holding)
                .where(
                    Holding.user_id == user_id,
                    Holding.symbol == symbol,
                    Holding.exchange == exchange,
                )
                .with_for_update()
            )
            held_qty = holding.qty if holding is not None else 0
            if qty > held_qty:
                raise HTTPException(
                    status_code=400,
                    detail=(
                        f"Insufficient holdings: you hold {number_text(held_qty)} {symbol} "
                        f"but tried to sell {number_text(qty)}"
                    ),
                )
        else:
            # A BUY or an MIS order blocks cash. There is no funds upsert here,
            # matching Express: a user with no row has nothing to debit.
            amount = quantize(Decimal(qty) * exec_price, CASH)
            if debit_existing_funds(session, user_id, amount, now) is None:
                available = funds_available(session, user_id)
                raise HTTPException(
                    status_code=400,
                    detail=(
                        "Insufficient funds: order needs "
                        f"₹{format_inr(amount)} but only "
                        f"₹{format_inr(available)} is available"
                    ),
                )

        order = Order(
            id=new_id(),
            user_id=user_id,
            symbol=symbol,
            name=name,
            exchange=exchange,
            side=side,
            type=order_type,
            product=product,
            qty=qty,
            filled=0,
            price=exec_price,
            trigger_price=trigger_price,
            sl_trigger=sl_trigger,
            tp_price=tp_price,
            group_id="",
            is_exit=False,
            status="OPEN",
            created_at=now,
            updated_at=now,
            version=0,
        )
        # A bracket entry anchors its own group; the exits copy this groupId.
        if sl_trigger > 0 or tp_price > 0:
            order.group_id = order.id
        session.add(order)
        session.flush()

        # MARKET orders fill now; limit orders wait for price sync.
        if order_type == "MARKET":
            fill_order(session, order, exec_price, now)
            session.flush()

        document = order_document(order)

    return to_json_value(document)


@router.post("/api/orders/exits", status_code=201)
def set_exits(
    body: dict = Body(default={}),
    user_id: str = Depends(require_user),
    session: Session = Depends(get_session),
):
    symbol = body.get("symbol")
    exchange = body.get("exchange")
    product = body.get("product")
    position_id = body.get("positionId")
    if position_id is not None and (not isinstance(position_id, str) or not position_id):
        raise HTTPException(status_code=400, detail="Invalid positionId")
    sl_trigger = amount_field(body.get("slTrigger", 0))
    tp_price = amount_field(body.get("tpPrice", 0))

    if not isinstance(symbol, str) or not symbol.strip() or not product:
        raise HTTPException(status_code=400, detail="symbol and product are required")
    if product not in PRODUCTS:
        raise HTTPException(status_code=400, detail="product must be CNC or MIS")
    if sl_trigger <= 0 and tp_price <= 0:
        raise HTTPException(
            status_code=400, detail="Set at least a stop-loss trigger or a target price"
        )
    if exchange is None:
        exchange = SUPPORTED_EXCHANGE
    if exchange != SUPPORTED_EXCHANGE:
        raise HTTPException(status_code=400, detail="Unsupported exchange")

    now = utcnow()
    with session.begin():
        lock_user(session, user_id)

        if product == "CNC":
            holding = session.scalar(
                select(Holding)
                .where(
                    Holding.user_id == user_id,
                    Holding.symbol == symbol,
                    Holding.exchange == exchange,
                )
                .with_for_update()
            )
            if holding is None:
                raise HTTPException(
                    status_code=404, detail=f"No holding found for {symbol}"
                )
            qty = holding.qty
            name = holding.name
            # A holding is always long — it exits by selling.
            side = "SELL"
            if sl_trigger > 0 and tp_price > 0 and sl_trigger >= tp_price:
                raise HTTPException(
                    status_code=400,
                    detail="Stop-loss trigger must be below the target price",
                )
        else:
            query = select(Position).where(
                Position.user_id == user_id,
                Position.symbol == symbol,
                Position.exchange == exchange,
                Position.product == "MIS",
            )
            if position_id is not None:
                query = query.where(Position.id == position_id)
            positions = session.scalars(query.with_for_update()).all()
            if not positions:
                raise HTTPException(
                    status_code=404,
                    detail=f"No open MIS position found for {symbol}",
                )
            if len(positions) > 1:
                raise HTTPException(
                    status_code=409,
                    detail="Select the long or short position to set exit rules",
                )
            position = positions[0]
            qty = position.qty
            name = position.name
            side = "SELL" if position.side == "LONG" else "BUY"
            if sl_trigger > 0 and tp_price > 0:
                if position.side == "LONG" and sl_trigger >= tp_price:
                    raise HTTPException(
                        status_code=400,
                        detail=(
                            "Stop-loss trigger must be below the target price for a long"
                        ),
                    )
                if position.side == "SHORT" and sl_trigger <= tp_price:
                    raise HTTPException(
                        status_code=400,
                        detail=(
                            "Stop-loss trigger must be above the target price for a short"
                        ),
                    )

        # Cancel the old exit pair first; only CNC BUY exits refund cash.
        cancel_open_exits(
            session,
            user_id=user_id,
            symbol=symbol,
            exchange=exchange,
            product=product,
            side=side if product == "MIS" else None,
            now=now,
        )

        # No entry order to anchor the group, so a fresh id plays that role.
        orders = create_exit_pair(
            session,
            user_id=user_id,
            symbol=symbol,
            name=name,
            exchange=exchange,
            product=product,
            qty=qty,
            side=side,
            sl_trigger=sl_trigger,
            tp_price=tp_price,
            group_id=str(uuid4()),
            now=now,
        )
        session.flush()
        documents = [order_document(order) for order in orders]

    return {
        "message": f"Exit rules set for {symbol}",
        "orders": to_json_value(documents),
    }


@router.delete("/api/orders/{order_id}")
def cancel_order(
    order_id: str,
    user_id: str = Depends(require_user),
    session: Session = Depends(get_session),
):
    now = utcnow()
    with session.begin():
        lock_user(session, user_id)

        # Only OPEN orders match, so a just-filled order never refunds.
        order = session.scalar(
            select(Order)
            .where(
                Order.id == order_id,
                Order.user_id == user_id,
                Order.status == "OPEN",
            )
            .with_for_update()
        )
        if order is None:
            existing = session.scalar(
                select(Order).where(
                    Order.id == order_id, Order.user_id == user_id
                )
            )
            if existing is None:
                raise HTTPException(status_code=404, detail="Order not found")
            raise HTTPException(
                status_code=400,
                detail=f"Order is already {existing.status.lower()}",
            )

        order.status = "CANCELLED"
        order.updated_at = now
        refund_blocked_cash(session, order, now)
        document = order_document(order)

    return to_json_value(document)
