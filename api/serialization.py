"""Convert PostgreSQL rows to the API's JSON response shape."""

from datetime import datetime, timezone
from decimal import Decimal


def to_json_value(value):
    """Recursively convert one value, or a whole document, to JSON-safe data."""
    if isinstance(value, datetime):
        # Treat naive datetimes as UTC, which is how the database stores them.
        if value.tzinfo is None:
            value = value.replace(tzinfo=timezone.utc)
        value = value.astimezone(timezone.utc)
        # Node's Date#toISOString always prints exactly three decimal places.
        return value.strftime("%Y-%m-%dT%H:%M:%S.") + f"{value.microsecond // 1000:03d}Z"

    if isinstance(value, Decimal):
        # Preserve integer JSON values and serialize other decimals as numbers.
        if value == value.to_integral_value():
            return int(value)
        return float(value)

    if isinstance(value, dict):
        return {key: to_json_value(item) for key, item in value.items()}

    if isinstance(value, list):
        return [to_json_value(item) for item in value]

    return value
