"""Cash balances, calculated margin and transaction history."""

from uuid import UUID, uuid5, NAMESPACE_URL

from fastapi import APIRouter, Body, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..auth import require_user
from ..validation import amount_field
from ..postgres.models import Transaction
from ..postgres.session import get_session
from ..serialization import to_json_value
from ..trading_book import (
    adjust_funds,
    quantize,
    debit_existing_funds,
    derived_fund_totals,
    fund_document,
    get_or_create_fund,
    lock_user,
    new_id,
    transaction_document,
    utcnow,
)

router = APIRouter()

# Only known payment-method labels are stored; anything else falls back.
ALLOWED_METHODS = ["Paper cash", "UPI", "Net banking", "Bank transfer", "Bank withdrawal"]

DEFAULT_METHOD = {"DEPOSIT": "Bank transfer", "WITHDRAWAL": "Bank withdrawal"}


@router.get("/api/funds")
def get_funds(
    user_id: str = Depends(require_user),
    session: Session = Depends(get_session),
):
    now = utcnow()
    with session.begin():
        # Express creates an empty funds row on the first read; keep that.
        fund = get_or_create_fund(session, user_id, now)
        totals = derived_fund_totals(session, user_id)

        document = fund_document(fund)
        document["usedMargin"] = totals["used_margin"]
        document["blockedInOrders"] = totals["blocked_in_orders"]
        document["misMargin"] = totals["mis_margin"]
        document["realizedPnl"] = totals["realized_pnl"]

    return to_json_value(document)


@router.get("/api/funds/transactions")
def list_transactions(
    user_id: str = Depends(require_user),
    session: Session = Depends(get_session),
):
    # Express sorts newest first; the ledger renders in this order.
    transactions = session.scalars(
        select(Transaction)
        .where(Transaction.user_id == user_id)
        .order_by(Transaction.created_at.desc(), Transaction.id.desc())
    ).all()
    return [to_json_value(transaction_document(row)) for row in transactions]


@router.post("/api/funds/transactions", status_code=201)
def create_transaction(
    body: dict = Body(default={}),
    user_id: str = Depends(require_user),
    session: Session = Depends(get_session),
):
    kind = body.get("kind")
    amount = quantize(amount_field(body.get("amount"), "Invalid transaction"))
    if kind not in ("DEPOSIT", "WITHDRAWAL") or not amount:
        raise HTTPException(400, "Invalid transaction")
    now = utcnow()
    transaction_id = new_id()
    if "requestId" in body:
        try:
            request_id = UUID(str(body["requestId"]))
        except ValueError:
            raise HTTPException(400, "Invalid request ID") from None
        # Reuse the existing 24-character primary key for retries by this user.
        transaction_id = uuid5(NAMESPACE_URL, f"tradium/{user_id}/{request_id}").hex[:24]

    with session.begin():
        lock_user(session, user_id)
        if "requestId" in body:
            prior = session.get(Transaction, transaction_id)
            if prior:
                if prior.user_id != user_id or prior.kind != kind or abs(prior.amount) != amount:
                    raise HTTPException(409, "Request ID already used")
                fund = get_or_create_fund(session, user_id, now)
                return to_json_value({"funds": fund_document(fund), "transaction": transaction_document(prior)})

        if kind == "DEPOSIT":
            fund = adjust_funds(session, user_id, amount, now)
        else:
            # The guard makes the debit atomic so the balance can't go negative.
            fund = debit_existing_funds(session, user_id, amount, now)
            if fund is None:
                raise HTTPException(
                    status_code=400, detail="Amount exceeds available balance"
                )

        sent_method = body.get("method")
        if sent_method not in ALLOWED_METHODS:
            sent_method = None

        transaction = Transaction(
            id=transaction_id,
            user_id=user_id,
            kind=kind,
            method=sent_method or DEFAULT_METHOD[kind],
            amount=amount if kind == "DEPOSIT" else -amount,
            symbol="",
            status="COMPLETED",
            created_at=now,
            updated_at=now,
            version=0,
        )
        session.add(transaction)
        session.flush()

        funds_document = fund_document(fund)
        transaction_doc = transaction_document(transaction)

    # `funds` here is the raw document, without the derived keys GET adds.
    return {
        "funds": to_json_value(funds_document),
        "transaction": to_json_value(transaction_doc),
    }
