"""PostgreSQL-backed tests for scheduled order fills and MIS settlement."""

from datetime import datetime, timedelta, timezone
from decimal import Decimal

import pytest
from sqlalchemy import func, select

from api import order_engine
from api.jobs import price_sync
from api.order_engine import fill_order
from api.postgres.models import Fund, Holding, LatestQuote, Order, Position, Transaction

NOW = datetime(2026, 10, 25, 10, 0, 0, tzinfo=timezone.utc)


def _row(ltp, day_change_pct=0.0, source_time=NOW, **overrides):
    row = {
        "regularMarketPrice": ltp,
        "regularMarketChangePercent": day_change_pct,
        "regularMarketTime": None if source_time is None else source_time.timestamp(),
    }
    row.update(overrides)
    return row


def _quotes(monkeypatch, mapping):
    """Patch the batch seam. ``mapping`` is keyed by Yahoo ticker."""
    calls = []

    def fetch(tickers):
        calls.append(tickers)
        return {ticker: mapping[ticker] for ticker in tickers if ticker in mapping}

    monkeypatch.setattr(price_sync, "fetch_quotes", fetch)
    monkeypatch.setattr(price_sync, "fetch_sector", lambda symbol: "")
    return calls


def _run(session_factory, monkeypatch, mapping, now=NOW):
    calls = _quotes(monkeypatch, mapping)
    price_sync.run_sync(session_factory, now=now)
    return calls


def _copy_sync_prices(monkeypatch, value):
    monkeypatch.setattr(price_sync, "fetch_quotes", lambda tickers: value)


def _fund(session_factory, user_id):
    with session_factory() as session:
        return session.scalar(select(Fund).where(Fund.user_id == user_id))


def _holding(session_factory, user_id, symbol="INFY"):
    with session_factory() as session:
        return session.scalar(
            select(Holding).where(
                Holding.user_id == user_id, Holding.symbol == symbol
            )
        )


# --------------------------------------------------------------------------
# Limit and stop matching
# --------------------------------------------------------------------------


def test_limit_buy_fills_at_its_limit_price_not_the_quote(
    book_session_factory, book_user, book_order_factory, monkeypatch
):
    order = book_order_factory(
        book_user, side="BUY", type="LIMIT", product="CNC", qty=5, price=100
    )

    _run(book_session_factory, monkeypatch, {"INFY.NS": _row(99.5, -1.0)})

    with book_session_factory() as session:
        claimed = session.get(Order, order.id)
    assert claimed.status == "EXECUTED"
    assert claimed.filled == 5
    assert claimed.price == Decimal("100.0000")  # the limit, not the 99.5 quote
    holding = _holding(book_session_factory, book_user)
    assert holding.qty == 5
    assert holding.avg_price == Decimal("100.000000")


def test_an_order_that_has_not_crossed_stays_open(
    book_session_factory, book_user, book_order_factory, monkeypatch
):
    order = book_order_factory(
        book_user, side="BUY", type="LIMIT", product="CNC", qty=5, price=100
    )

    _run(book_session_factory, monkeypatch, {"INFY.NS": _row(100.5)})

    with book_session_factory() as session:
        assert session.get(Order, order.id).status == "OPEN"
        assert session.scalar(select(func.count()).select_from(Holding)) == 0


@pytest.mark.parametrize(
    ("order_type", "price", "trigger", "quote_price"),
    [("LIMIT", 100, 0, 99), ("SL", 110, 105, 106), ("SL-M", 106, 105, 106)],
)
def test_quotes_before_order_acceptance_cannot_trigger_or_fill(
    book_session_factory, book_user, book_funds_factory, book_order_factory,
    market_instrument_factory, monkeypatch, order_type, price, trigger, quote_price,
):
    book_funds_factory(book_user, available=0)
    order = book_order_factory(
        book_user, type=order_type, price=price, trigger_price=trigger,
        created_at=NOW, updated_at=NOW,
    )
    market_instrument_factory(
        symbol="INFY", ltp=quote_price, source_time=NOW - timedelta(seconds=1),
    )

    _run(book_session_factory, monkeypatch, {})

    with book_session_factory() as session:
        pending = session.get(Order, order.id)
        assert (pending.status, pending.filled, pending.triggered_at) == ("OPEN", 0, None)
    assert _holding(book_session_factory, book_user) is None

    _run(book_session_factory, monkeypatch, {"INFY.NS": _row(quote_price)})

    with book_session_factory() as session:
        executed = session.get(Order, order.id)
        assert executed.status == "EXECUTED"
        assert executed.filled == order.qty
        if order_type == "SL":
            assert executed.triggered_at == NOW


@pytest.mark.parametrize(
    ("side", "limit", "gap_price", "return_price"),
    [("BUY", 101, 110, 99), ("SELL", 99, 90, 101)],
)
def test_stop_limit_waits_for_its_limit_after_the_trigger(
    book_session_factory, book_user, book_order_factory, monkeypatch,
    side, limit, gap_price, return_price,
):
    order = book_order_factory(
        book_user, side=side, type="SL", product="MIS", price=limit, trigger_price=100
    )

    _run(book_session_factory, monkeypatch, {"INFY.NS": _row(return_price)})
    with book_session_factory() as session:
        pending = session.get(Order, order.id)
        assert pending.status == "OPEN"
        assert pending.triggered_at is None

    trigger_time = NOW + timedelta(minutes=1)
    _run(
        book_session_factory, monkeypatch,
        {"INFY.NS": _row(gap_price, source_time=trigger_time)}, now=trigger_time,
    )
    with book_session_factory() as session:
        pending = session.get(Order, order.id)
        assert pending.status == "OPEN"
        assert pending.triggered_at == trigger_time
        assert pending.filled == 0

    fill_time = trigger_time + timedelta(minutes=1)
    _run(
        book_session_factory, monkeypatch,
        {"INFY.NS": _row(return_price, source_time=fill_time)}, now=fill_time,
    )
    with book_session_factory() as session:
        executed = session.get(Order, order.id)
        assert executed.status == "EXECUTED"
        assert executed.price == Decimal(limit)
        assert executed.triggered_at == trigger_time


def test_limit_sell_credits_funds_and_records_the_settlement(
    book_session_factory,
    book_user,
    book_holding_factory,
    book_order_factory,
    book_funds_factory,
    monkeypatch,
):
    book_holding_factory(
        book_user, symbol="INFY", qty=5, avg_price=Decimal("1400")
    )
    book_funds_factory(book_user, available=0)
    order = book_order_factory(
        book_user, side="SELL", type="LIMIT", product="CNC", qty=5, price=1500
    )

    _run(book_session_factory, monkeypatch, {"INFY.NS": _row(1510.0, 1.0)})

    with book_session_factory() as session:
        assert session.get(Order, order.id).status == "EXECUTED"
        assert session.get(Holding, order.id) is None
        assert (
            session.scalar(
                select(func.count()).select_from(Holding).where(
                    Holding.user_id == book_user
                )
            )
            == 0
        )
        settlement = session.scalar(
            select(Transaction).where(Transaction.user_id == book_user)
        )
    assert _fund(book_session_factory, book_user).available == Decimal("7500.00")
    assert settlement.method == "INFY sell"
    assert settlement.amount == Decimal("500.00")  # (1500 - 1400) * 5


@pytest.mark.parametrize(
    ("fill_price", "available", "expected_cash"),
    [(106, 30, 0), (98, 20, 30)],
)
def test_slm_fills_at_the_live_price_and_adjusts_the_blocked_cash(
    book_session_factory, book_user, book_order_factory, book_funds_factory,
    monkeypatch, fill_price, available, expected_cash,
):
    # The order already reserved 5 * 100. Both fill prices cross the stop.
    book_funds_factory(book_user, available=available)
    order = book_order_factory(
        book_user,
        side="BUY",
        type="SL-M",
        product="CNC",
        qty=5,
        price=100,
        trigger_price=97,
    )

    _run(book_session_factory, monkeypatch, {"INFY.NS": _row(fill_price)})

    with book_session_factory() as session:
        claimed = session.get(Order, order.id)
    assert claimed.status == "EXECUTED"
    assert claimed.filled == 5
    assert claimed.price == Decimal(fill_price)
    holding = _holding(book_session_factory, book_user)
    assert holding.qty == 5
    assert holding.avg_price == Decimal(fill_price)
    assert _fund(book_session_factory, book_user).available == Decimal(expected_cash)


def test_slm_rejects_when_the_price_gap_exceeds_free_cash(
    book_session_factory, book_user, book_order_factory, book_funds_factory, monkeypatch
):
    book_funds_factory(book_user, available=29)
    order = book_order_factory(
        book_user, type="SL-M", price=100, trigger_price=105,
        sl_trigger=95, tp_price=115, group_id="entry",
    )

    _run(book_session_factory, monkeypatch, {"INFY.NS": _row(106)})
    _run(book_session_factory, monkeypatch, {"INFY.NS": _row(106)})

    with book_session_factory() as session:
        rejected = session.get(Order, order.id)
        assert (rejected.status, rejected.filled, rejected.price) == (
            "REJECTED", 0, Decimal(100)
        )
        assert session.scalar(select(func.count()).select_from(Order)) == 1
    assert _holding(book_session_factory, book_user) is None
    assert _fund(book_session_factory, book_user).available == Decimal(529)


def test_slm_rolls_back_the_extra_debit_if_settlement_fails(
    book_session_factory, book_user, book_order_factory, book_funds_factory, monkeypatch
):
    book_funds_factory(book_user, available=40)
    order = book_order_factory(
        book_user, type="SL-M", price=100, trigger_price=105,
        sl_trigger=95, tp_price=115, group_id="entry",
    )
    transition = order_engine._transition
    observed = []

    def fail_after_transition(session, order, status, now, **changes):
        transition(session, order, status, now, **changes)
        session.flush()
        cash = session.scalar(select(Fund.available).where(Fund.user_id == order.user_id))
        observed.append((status, cash))
        raise RuntimeError("simulated settlement failure")

    monkeypatch.setattr(order_engine, "_transition", fail_after_transition)
    _run(book_session_factory, monkeypatch, {"INFY.NS": _row(106)})

    assert observed == [("EXECUTED", Decimal(10))]
    with book_session_factory() as session:
        pending = session.get(Order, order.id)
        assert (pending.status, pending.filled, pending.price) == (
            "OPEN", 0, Decimal(100)
        )
        assert session.scalar(select(func.count()).select_from(Order)) == 1
    assert _holding(book_session_factory, book_user) is None
    assert _fund(book_session_factory, book_user).available == Decimal(40)


def test_slm_mis_exit_does_not_touch_the_blocked_cash_adjustment(
    book_session_factory,
    book_user,
    book_order_factory,
    book_funds_factory,
    book_position_factory,
    monkeypatch,
):
    book_funds_factory(book_user, available=1000)
    book_position_factory(
        book_user, symbol="INFY", side="SHORT", qty=5, entry=Decimal("1500")
    )
    order = book_order_factory(
        book_user,
        side="BUY",
        type="SL-M",
        product="MIS",
        qty=5,
        price=1500,
        trigger_price=1500,
        is_exit=True,
        group_id="group-1",
    )

    _run(book_session_factory, monkeypatch, {"INFY.NS": _row(1520.0)})

    # Only the MIS release lands: 1500*5 - 20*5 = 7400.
    assert _fund(book_session_factory, book_user).available == Decimal("8400.00")


def test_mis_exit_fill_settles_the_position_and_cancels_its_sibling(
    book_session_factory,
    book_user,
    book_position_factory,
    book_order_factory,
    book_funds_factory,
    monkeypatch,
):
    book_funds_factory(book_user, available=500)
    book_position_factory(
        book_user, symbol="INFY", side="LONG", qty=10, entry=Decimal("100")
    )
    exit_order = book_order_factory(
        book_user,
        side="SELL",
        type="LIMIT",
        product="MIS",
        qty=10,
        price=120,
        is_exit=True,
        group_id="group-1",
    )
    sibling = book_order_factory(
        book_user,
        side="SELL",
        type="LIMIT",
        product="MIS",
        qty=10,
        price=130,
        is_exit=True,
        group_id="group-1",
    )

    _run(book_session_factory, monkeypatch, {"INFY.NS": _row(120.0)})

    with book_session_factory() as session:
        assert (
            session.scalar(
                select(func.count()).select_from(Position).where(
                    Position.user_id == book_user
                )
            )
            == 0
        )
        settlement = session.scalar(
            select(Transaction).where(Transaction.user_id == book_user)
        )
        assert session.get(Order, exit_order.id).status == "EXECUTED"
        assert session.get(Order, sibling.id).status == "CANCELLED"
    # 500 + (100*10 + (120-100)*10)
    assert _fund(book_session_factory, book_user).available == Decimal("1700.00")
    assert settlement.method == "INFY MIS exit"
    assert settlement.amount == Decimal("200.00")


def test_a_partial_mis_exit_keeps_the_remaining_position(
    book_session_factory,
    book_user,
    book_position_factory,
    book_order_factory,
    book_funds_factory,
    monkeypatch,
):
    book_funds_factory(book_user, available=0)
    position = book_position_factory(
        book_user, symbol="INFY", side="LONG", qty=10, entry=Decimal("100")
    )
    order = book_order_factory(
        book_user,
        side="SELL",
        type="LIMIT",
        product="MIS",
        qty=4,
        price=120,
        is_exit=True,
        group_id="group-1",
    )

    _run(book_session_factory, monkeypatch, {"INFY.NS": _row(120.0)})

    with book_session_factory() as session:
        remaining = session.get(Position, position.id)
        assert remaining.qty == 6
        assert session.get(Order, order.id).status == "EXECUTED"
    # 100*4 + (120-100)*4 = 480, and only 4 of the 10 were released.
    assert _fund(book_session_factory, book_user).available == Decimal("480.00")


def test_an_oversized_mis_exit_is_rejected_without_mutating_the_book(
    book_session_factory,
    book_user,
    book_position_factory,
    book_order_factory,
    monkeypatch,
):
    position = book_position_factory(
        book_user, symbol="INFY", side="LONG", qty=2, entry=Decimal("100")
    )
    order = book_order_factory(
        book_user,
        side="SELL",
        type="LIMIT",
        product="MIS",
        qty=5,
        price=100,
        is_exit=True,
        group_id="group-1",
    )

    _run(book_session_factory, monkeypatch, {"INFY.NS": _row(100.0)})

    with book_session_factory() as session:
        claimed = session.get(Order, order.id)
        assert claimed.status == "REJECTED"
        assert claimed.filled == 0
        assert claimed.price == Decimal("100.0000")
        assert session.get(Position, position.id).qty == 2
        assert session.scalar(select(func.count()).select_from(Transaction)) == 0
        assert session.scalar(select(func.count()).select_from(Fund)) == 0


def test_an_exit_without_a_position_is_cancelled_with_its_sibling(
    book_session_factory, book_user, book_order_factory, monkeypatch
):
    order = book_order_factory(
        book_user,
        side="SELL",
        type="LIMIT",
        product="MIS",
        qty=5,
        price=100,
        is_exit=True,
        group_id="group-1",
    )
    sibling = book_order_factory(
        book_user,
        side="SELL",
        type="LIMIT",
        product="MIS",
        qty=5,
        price=110,
        is_exit=True,
        group_id="group-1",
    )

    _run(book_session_factory, monkeypatch, {"INFY.NS": _row(100.0)})

    with book_session_factory() as session:
        assert session.get(Order, order.id).status == "CANCELLED"
        assert session.get(Order, sibling.id).status == "CANCELLED"
        assert session.scalar(select(func.count()).select_from(Fund)) == 0


def test_a_filled_order_is_not_filled_again_on_the_next_tick(
    book_session_factory,
    book_user,
    book_holding_factory,
    book_order_factory,
    book_funds_factory,
    monkeypatch,
):
    book_holding_factory(
        book_user, symbol="INFY", qty=5, avg_price=Decimal("100")
    )
    book_funds_factory(book_user, available=0)
    book_order_factory(
        book_user, side="SELL", type="LIMIT", product="CNC", qty=5, price=100
    )

    _run(book_session_factory, monkeypatch, {"INFY.NS": _row(100.0)})
    _run(book_session_factory, monkeypatch, {"INFY.NS": _row(100.0)})

    # The guarded OPEN -> EXECUTED transition means the second tick finds no
    # open order, so the proceeds and ledger entry are booked exactly once.
    assert _fund(book_session_factory, book_user).available == Decimal("500.00")
    with book_session_factory() as session:
        assert session.scalar(select(func.count()).select_from(Transaction)) == 1
        assert session.scalar(select(Order)).status == "EXECUTED"


def test_a_delivery_sell_without_enough_holding_is_rejected_untouched(
    book_session_factory,
    book_user,
    book_holding_factory,
    book_order_factory,
    monkeypatch,
):
    holding = book_holding_factory(
        book_user, symbol="INFY", qty=2, avg_price=Decimal("1400")
    )
    order = book_order_factory(
        book_user, side="SELL", type="LIMIT", product="CNC", qty=5, price=100
    )

    _run(book_session_factory, monkeypatch, {"INFY.NS": _row(100.0)})

    with book_session_factory() as session:
        claimed = session.get(Order, order.id)
        assert claimed.status == "REJECTED"
        assert claimed.filled == 0
        assert claimed.price == Decimal("100.0000")
        assert session.get(Holding, holding.id).qty == 2
        assert session.scalar(select(func.count()).select_from(Transaction)) == 0


def test_a_bracket_entry_spawns_open_exits(
    book_session_factory, book_user, book_order_factory, monkeypatch
):
    order = book_order_factory(
        book_user,
        side="BUY",
        type="LIMIT",
        product="CNC",
        qty=5,
        price=100,
        sl_trigger=90,
        tp_price=110,
        group_id="group-1",
    )

    _run(book_session_factory, monkeypatch, {"INFY.NS": _row(99.0)})

    with book_session_factory() as session:
        assert session.get(Order, order.id).status == "EXECUTED"
        exits = session.scalars(
            select(Order).where(
                Order.user_id == book_user,
                Order.is_exit.is_(True),
                Order.group_id == "group-1",
            )
        ).all()
    assert [leg.type for leg in exits] == ["SL-M", "LIMIT"]
    # The entry anchors the group; its exits must survive the entry's fill.
    assert all(leg.status == "OPEN" for leg in exits)
    assert _holding(book_session_factory, book_user).qty == 5


def test_one_bad_order_does_not_stop_the_others(
    book_session_factory, book_user, book_order_factory, monkeypatch
):
    first = book_order_factory(
        book_user, symbol="INFY", side="BUY", type="LIMIT", qty=1, price=100
    )
    second = book_order_factory(
        book_user, symbol="TCS", side="BUY", type="LIMIT", qty=1, price=200
    )

    def flaky(session, order, fill_price, now, **kwargs):
        if order.symbol == "INFY":
            raise RuntimeError("boom")
        return fill_order(session, order, fill_price, now, **kwargs)

    monkeypatch.setattr(price_sync, "fill_order", flaky)
    _run(
        book_session_factory,
        monkeypatch,
        {"INFY.NS": _row(90.0), "TCS.NS": _row(190.0)},
    )

    with book_session_factory() as session:
        assert session.get(Order, first.id).status == "OPEN"
        assert session.get(Order, second.id).status == "EXECUTED"
    assert _holding(book_session_factory, book_user, "TCS").qty == 1
    assert _holding(book_session_factory, book_user, "INFY") is None


# --------------------------------------------------------------------------
# Quote freshness
# --------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("source_time", "expected"),
    [
        (NOW - timedelta(minutes=10), "EXECUTED"),
        (NOW - timedelta(minutes=10, seconds=1), "OPEN"),
        (NOW + timedelta(minutes=2), "EXECUTED"),
        (NOW + timedelta(minutes=2, seconds=1), "OPEN"),
        (None, "OPEN"),
    ],
)
def test_a_fill_needs_a_trustworthy_provider_time(
    book_session_factory,
    book_user,
    book_order_factory,
    market_instrument_factory,
    monkeypatch,
    source_time,
    expected,
):
    market_instrument_factory(
        symbol="INFY", ltp=90.0, source_time=source_time, updated_at=NOW
    )
    order = book_order_factory(
        book_user, side="BUY", type="LIMIT", product="CNC", qty=1, price=100
    )
    # No provider answer this tick: the fill must use the cached quote.
    _copy_sync_prices(monkeypatch, {})

    price_sync.run_sync(book_session_factory, now=NOW)

    with book_session_factory() as session:
        assert session.get(Order, order.id).status == expected


def test_a_fresh_quote_is_used_from_the_canonical_cache(
    book_session_factory,
    book_user,
    book_order_factory,
    market_instrument_factory,
    monkeypatch,
):
    market_instrument_factory(
        symbol="INFY", ltp=90.0, source_time=NOW - timedelta(minutes=1), updated_at=NOW
    )
    order = book_order_factory(
        book_user, side="BUY", type="LIMIT", product="CNC", qty=2, price=100
    )
    _copy_sync_prices(monkeypatch, {})

    price_sync.run_sync(book_session_factory, now=NOW)

    with book_session_factory() as session:
        assert session.get(Order, order.id).status == "EXECUTED"
    assert _holding(book_session_factory, book_user).qty == 2


# --------------------------------------------------------------------------
# settle_mis_exit directly
# --------------------------------------------------------------------------


def _settle(session_factory, order_id, fill_price, user_id):
    with session_factory() as session:
        with session.begin():
            order = session.get(Order, order_id, with_for_update=True)
            from api.order_engine import settle_mis_exit

            return settle_mis_exit(session, order, Decimal(str(fill_price)), NOW)


def test_settle_long_releases_entry_plus_profit(
    book_session_factory,
    book_user,
    book_position_factory,
    book_order_factory,
    book_funds_factory,
):
    position = book_position_factory(
        book_user, symbol="INFY", side="LONG", qty=10, entry=Decimal("100")
    )
    book_funds_factory(book_user, available=0)
    order = book_order_factory(
        book_user,
        side="SELL",
        type="SL-M",
        product="MIS",
        qty=10,
        price=110,
        is_exit=True,
    )

    assert _settle(book_session_factory, order.id, "110", book_user) == "settled"

    with book_session_factory() as session:
        assert session.get(Position, position.id) is None
        settlement = session.scalar(select(Transaction))
    assert _fund(book_session_factory, book_user).available == Decimal("1100.00")
    assert settlement.amount == Decimal("100.00")


def test_settle_short_pnl_sign_is_inverted(
    book_session_factory,
    book_user,
    book_position_factory,
    book_order_factory,
    book_funds_factory,
):
    book_position_factory(
        book_user, symbol="INFY", side="SHORT", qty=10, entry=Decimal("100")
    )
    book_funds_factory(book_user, available=0)
    order = book_order_factory(
        book_user,
        side="BUY",
        type="SL-M",
        product="MIS",
        qty=10,
        price=90,
        is_exit=True,
    )

    assert _settle(book_session_factory, order.id, "90", book_user) == "settled"

    # Short 10 at 100, covered at 90 -> +100 profit.
    assert _fund(book_session_factory, book_user).available == Decimal("1100.00")
    with book_session_factory() as session:
        assert session.scalar(select(Transaction)).amount == Decimal("100.00")


def test_settle_rejects_an_oversized_exit(
    book_session_factory,
    book_user,
    book_position_factory,
    book_order_factory,
    book_funds_factory,
):
    position = book_position_factory(
        book_user, symbol="INFY", side="LONG", qty=4, entry=Decimal("100")
    )
    book_funds_factory(book_user, available=0)
    order = book_order_factory(
        book_user,
        side="SELL",
        type="SL-M",
        product="MIS",
        qty=10,
        price=110,
        is_exit=True,
    )

    assert _settle(book_session_factory, order.id, "110", book_user) == "rejected"

    with book_session_factory() as session:
        assert session.get(Position, position.id).qty == 4
        assert session.scalar(select(func.count()).select_from(Transaction)) == 0
    assert _fund(book_session_factory, book_user).available == Decimal("0.00")


def test_settle_a_full_exit_deletes_the_position_row(
    book_session_factory,
    book_user,
    book_position_factory,
    book_order_factory,
    book_funds_factory,
):
    # A qty of exactly zero would violate the qty > 0 constraint, so the
    # full-exit path must delete rather than write zero.
    position = book_position_factory(
        book_user, symbol="INFY", side="LONG", qty=3, entry=Decimal("50")
    )
    book_funds_factory(book_user, available=0)
    order = book_order_factory(
        book_user,
        side="SELL",
        type="SL-M",
        product="MIS",
        qty=3,
        price=60,
        is_exit=True,
    )

    assert _settle(book_session_factory, order.id, "60", book_user) == "settled"

    with book_session_factory() as session:
        assert session.get(Position, position.id) is None
    assert _fund(book_session_factory, book_user).available == Decimal("180.00")


def test_stream_crossing_survives_reversal_before_flush(
    book_session_factory, book_user, book_order_factory, book_funds_factory, monkeypatch
):
    from api.quote_service import QuoteService

    now = datetime(2026, 10, 26, 6, tzinfo=timezone.utc)
    monkeypatch.setattr(price_sync, "utcnow", lambda: now)
    book_funds_factory(book_user, available=50)
    order = book_order_factory(book_user, type="SL-M", price=110, trigger_price=110, qty=1)
    service = QuoteService(session_factory=book_session_factory, clock=lambda: now)
    service.match_ticks = price_sync.match_ticks
    for seconds, price in [(2, 115), (1, 104)]:
        stamp = (now - timedelta(seconds=seconds)).timestamp() * 1000
        assert service.handle_stream_quote(dict(id="INFY.NS", time=stamp, price=price))
    assert service.flush() == 1
    with book_session_factory() as session:
        saved = session.get(Order, order.id)
        assert saved.status == "EXECUTED"
        assert saved.price == 115
    assert _fund(book_session_factory, book_user).available == 45


def test_first_crossing_wins_when_both_exits_cross_in_one_batch(
    book_session_factory, book_user, book_holding_factory, book_order_factory, monkeypatch
):
    from api.quote_cache import CachedQuote

    now = datetime(2026, 10, 26, 6, tzinfo=timezone.utc)
    monkeypatch.setattr(price_sync, "utcnow", lambda: now)
    book_holding_factory(book_user, symbol="INFY", qty=1, avg_price=100)
    common = dict(side="SELL", qty=1, group_id="oco", is_exit=True)
    stop = book_order_factory(book_user, type="SL-M", trigger_price=90, price=90, **common)
    target = book_order_factory(book_user, type="LIMIT", price=110, **common)
    ticks = [
        CachedQuote("INFY", 112, 12, 12, now - timedelta(seconds=1), now, True),
        CachedQuote("INFY", 89, -11, -11, now, now, True),
    ]
    price_sync.match_ticks(book_session_factory, ticks)
    with book_session_factory() as session:
        assert session.get(Order, target.id).status == "EXECUTED"
        assert session.get(Order, stop.id).status == "CANCELLED"
    assert _fund(book_session_factory, book_user).available == 110


@pytest.mark.parametrize("cross,winning_type,proceeds", [(112, "LIMIT", 110), (89, "SL-M", 89)])
def test_bracket_entry_and_exit_cross_in_same_batch(
    book_session_factory, book_user, book_order_factory, book_funds_factory,
    monkeypatch, cross, winning_type, proceeds,
):
    from api.quote_service import QuoteService

    start = datetime(2026, 10, 26, 6, tzinfo=timezone.utc)
    now = start + timedelta(seconds=4)
    monkeypatch.setattr(price_sync, "utcnow", lambda: now)
    book_funds_factory(book_user, available=0)
    entry = book_order_factory(
        book_user, side="BUY", type="LIMIT", qty=1, price=100,
        sl_trigger=90, tp_price=110, group_id="batch",
        created_at=start - timedelta(seconds=1),
    )
    service = QuoteService(session_factory=book_session_factory, clock=lambda: now)
    service.match_ticks = price_sync.match_ticks
    for seconds, price in [(0, 99), (1, cross), (2, 103)]:
        stamp = (start + timedelta(seconds=seconds)).timestamp() * 1000
        assert service.handle_stream_quote(dict(id="INFY.NS", time=stamp, price=price))
    service.flush()
    with book_session_factory() as session:
        rows = session.scalars(select(Order).where(Order.group_id == "batch")).all()
        assert session.get(Order, entry.id).status == "EXECUTED"
        exits = [row for row in rows if row.is_exit]
        assert len(exits) == 2
        assert next(row for row in exits if row.type == winning_type).status == "EXECUTED"
        assert next(row for row in exits if row.type != winning_type).status == "CANCELLED"
    assert _holding(book_session_factory, book_user) is None
    assert _fund(book_session_factory, book_user).available == proceeds



def test_failed_entry_does_not_add_exits_to_batch(
    book_session_factory, book_user, book_order_factory, book_funds_factory, monkeypatch,
):
    from api.quote_cache import CachedQuote

    start = datetime(2026, 10, 26, 6, tzinfo=timezone.utc)
    now = start + timedelta(seconds=3)
    monkeypatch.setattr(price_sync, "utcnow", lambda: now)
    book_funds_factory(book_user, available=0)
    entry = book_order_factory(
        book_user, side="BUY", type="LIMIT", qty=1, price=100,
        sl_trigger=90, tp_price=110, group_id="rollback",
        created_at=start - timedelta(seconds=1),
    )
    original = price_sync.fill_order

    def fail_after_fill(*args, **kwargs):
        original(*args, **kwargs)
        raise RuntimeError("settlement failed")

    monkeypatch.setattr(price_sync, "fill_order", fail_after_fill)
    ticks = [
        CachedQuote("INFY", price, 0, 0, start + timedelta(seconds=i), now, True)
        for i, price in enumerate((99, 112))
    ]
    price_sync.match_ticks(book_session_factory, ticks)
    with book_session_factory() as session:
        assert session.get(Order, entry.id).status == "OPEN"
        assert len(session.scalars(select(Order).where(Order.group_id == "rollback")).all()) == 1
    assert _holding(book_session_factory, book_user) is None
    assert _fund(book_session_factory, book_user).available == 0



@pytest.mark.parametrize("cross,winning_type,proceeds", [(112, "LIMIT", 110), (89, "SL-M", 89)])
def test_delayed_exit_crosses_in_later_batch(
    book_session_factory, book_user, book_order_factory, book_funds_factory,
    monkeypatch, cross, winning_type, proceeds,
):
    from api.quote_service import QuoteService

    start = datetime(2026, 10, 26, 6, tzinfo=timezone.utc)
    now = start + timedelta(seconds=4)
    monkeypatch.setattr(price_sync, "utcnow", lambda: now)
    book_funds_factory(book_user, available=0)
    book_order_factory(
        book_user, side="BUY", type="LIMIT", qty=1, price=100,
        sl_trigger=90, tp_price=110, group_id="delayed",
        created_at=start - timedelta(seconds=1),
    )
    service = QuoteService(session_factory=book_session_factory, clock=lambda: now)
    service.match_ticks = price_sync.match_ticks

    def tick(seconds, price):
        stamp = (start + timedelta(seconds=seconds)).timestamp() * 1000
        assert service.handle_stream_quote(dict(id="INFY.NS", time=stamp, price=price))

    tick(0, 99)
    service.flush()
    with book_session_factory() as session:
        exits = session.scalars(select(Order).where(Order.group_id == "delayed", Order.is_exit)).all()
        assert len(exits) == 2
        assert all(order.active_after == start and order.created_at == now for order in exits)
    tick(1, cross)
    tick(2, 103)
    service.flush()
    with book_session_factory() as session:
        exits = session.scalars(select(Order).where(Order.group_id == "delayed", Order.is_exit)).all()
        assert next(order for order in exits if order.type == winning_type).status == "EXECUTED"
        assert next(order for order in exits if order.type != winning_type).status == "CANCELLED"
    assert _holding(book_session_factory, book_user) is None
    assert _fund(book_session_factory, book_user).available == proceeds


def test_activation_time_requires_strictly_later_quote():
    from api.quote_cache import CachedQuote

    start = datetime(2026, 10, 26, 6, tzinfo=timezone.utc)
    order = Order(side="SELL", type="LIMIT", price=Decimal(110),
                  created_at=start + timedelta(seconds=4), active_after=start)
    def quote(stamp):
        return CachedQuote("INFY", 112, 0, 0, stamp, start + timedelta(seconds=4), True)

    assert price_sync._match_price(order, quote(start - timedelta(seconds=1)), start) is None
    assert price_sync._match_price(order, quote(start), start) is None
    assert price_sync._match_price(order, quote(start + timedelta(seconds=1)), start) == 110
    order.active_after = None
    assert price_sync._match_price(order, quote(start + timedelta(seconds=1)), start) is None
    assert price_sync._match_price(order, quote(start + timedelta(seconds=4)), start) == 110


def test_scheduled_entry_exit_uses_quote_activation_time(
    book_session_factory, book_user, book_order_factory, book_funds_factory,
    market_instrument_factory,
):
    start = datetime(2026, 10, 26, 6, tzinfo=timezone.utc)
    now = start + timedelta(seconds=4)
    book_funds_factory(book_user, available=0)
    entry = book_order_factory(
        book_user, side="BUY", type="LIMIT", qty=1, price=100,
        sl_trigger=90, tp_price=110, group_id="scheduled",
        created_at=start - timedelta(seconds=1),
    )
    instrument_id = market_instrument_factory(ltp=99, source_time=start, updated_at=now)
    price_sync._match_orders(book_session_factory, [entry], lambda: now)
    with book_session_factory() as session:
        exits = session.scalars(select(Order).where(Order.group_id == "scheduled", Order.is_exit)).all()
        assert len(exits) == 2
        assert all(order.active_after == start and order.created_at == now for order in exits)

    with book_session_factory() as session:
        quote = session.get(LatestQuote, instrument_id)
        quote.ltp = Decimal(112)
        quote.source_time = start + timedelta(seconds=1)
        session.commit()
    price_sync._match_orders(book_session_factory, exits, lambda: now)
    with book_session_factory() as session:
        exits = session.scalars(select(Order).where(Order.group_id == "scheduled", Order.is_exit)).all()
        assert next(order for order in exits if order.type == "LIMIT").status == "EXECUTED"
        assert next(order for order in exits if order.type == "SL-M").status == "CANCELLED"
    assert _holding(book_session_factory, book_user) is None
    assert _fund(book_session_factory, book_user).available == 110
