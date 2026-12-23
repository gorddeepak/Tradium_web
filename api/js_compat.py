"""Display formatting for trading responses."""

import math


def number_text(value):
    """Render a number the way ``String(value)`` does: 5.0 -> "5"."""
    if isinstance(value, float):
        if math.isnan(value):
            return "NaN"
        if value.is_integer():
            return str(int(value))
    return str(value)


def format_inr(value):
    """Reproduce ``Number.prototype.toLocaleString("en-IN")``.

    Indian grouping (last three digits, then pairs) with 0-3 fraction digits.
    """
    text = f"{round(value, 3):.3f}".rstrip("0").rstrip(".")
    sign = ""
    if text.startswith("-"):
        sign, text = "-", text[1:]
    integer, _, fraction = text.partition(".")
    if len(integer) > 3:
        head, tail = integer[:-3], integer[-3:]
        groups = []
        while len(head) > 2:
            groups.insert(0, head[-2:])
            head = head[:-2]
        if head:
            groups.insert(0, head)
        integer = ",".join(groups + [tail])
    return sign + integer + ("." + fraction if fraction else "")
