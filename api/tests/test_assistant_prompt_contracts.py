"""Keep Nova's prompt boundaries aligned with its actual tool data."""

from api.assistant import (
    BRIEFING_SYSTEM_PROMPT,
    CHAT_SYSTEM_PROMPT,
    PAGE_CONTEXT,
    get_funds,
    get_orders,
)


def test_chat_answers_zero_values_and_does_not_nudge_trading():
    assert "including requested values that are zero" in CHAT_SYSTEM_PROMPT
    assert "encourage deposits or order placement" in CHAT_SYSTEM_PROMPT
    assert "no news source is connected" in CHAT_SYSTEM_PROMPT
    assert "funds/market news" not in CHAT_SYSTEM_PROMPT


def test_briefing_does_not_attribute_aggregate_pnl_to_percentage_movers():
    assert "not per-holding P&L contributions" in BRIEFING_SYSTEM_PROMPT
    assert "including zero values" in BRIEFING_SYSTEM_PROMPT
    assert 'use "flat" only when dayPnl is exactly zero' in BRIEFING_SYSTEM_PROMPT


def test_chat_refuses_cross_account_requests_without_claiming_unfetched_data():
    assert "only help with the authenticated user's account and stop" in CHAT_SYSTEM_PROMPT
    assert "unless a tool returned it for this user" in CHAT_SYSTEM_PROMPT


def test_holdings_insight_uses_percentage_movers_without_claiming_contributions():
    context = PAGE_CONTEXT["holdings"]
    assert "biggest known percentage mover" in context
    assert "never claim a holding caused a specific amount" in context


def test_orders_insight_keeps_each_status_separate():
    context = PAGE_CONTEXT["orders"]
    assert "state OPEN, EXECUTED, CANCELLED, and REJECTED separately" in context
    assert "never combine CANCELLED and REJECTED as 'failed'" in context


def test_positions_insight_marks_unpriced_pnl_as_partial():
    assert "explicitly call netPnl partial or unavailable" in PAGE_CONTEXT["positions"]


def test_watchlist_insight_marks_breadth_partial_when_moves_are_unavailable():
    context = PAGE_CONTEXT["watchlist"]
    assert "known dayChangePct" in context
    assert "call the breadth partial" in context


def test_markets_insight_uses_percentage_instead_of_index_level():
    assert "omit the index level" in PAGE_CONTEXT["markets"]


def test_tool_descriptions_do_not_advertise_missing_fields_or_filters():
    assert "does not return a total-balance value" in get_funds.__doc__
    assert "does not filter by date range" in get_orders.__doc__
    assert "up to 50 rows" in get_orders.__doc__
