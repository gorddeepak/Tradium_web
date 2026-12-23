"""Validate amounts before rounding or database writes."""

from decimal import Decimal, InvalidOperation

from fastapi import HTTPException


def amount_field(value, message="Invalid price", *, places=4):
    try:
        number = Decimal(str(value))
    except InvalidOperation:
        raise HTTPException(400, message) from None
    if not number.is_finite() or not 0 <= number < 10**16 or number != round(number, places):
        raise HTTPException(400, message)
    return number
