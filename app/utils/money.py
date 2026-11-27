"""Exact monetary arithmetic. Amounts are integers in base units (wei); never floats."""
from __future__ import annotations

from decimal import ROUND_HALF_UP, Decimal, InvalidOperation, localcontext

from app.core.config import get_settings
from app.core.errors import Unprocessable


def decimals_for(currency: str) -> int:
    supported = get_settings().supported_currencies
    if currency not in supported:
        raise Unprocessable(f"Unsupported currency '{currency}'", code="unsupported_currency")
    return supported[currency]


def parse_amount(value: str | int | Decimal, currency: str, *, allow_zero: bool = False) -> int:
    """Parse a decimal string like "0.01" into integer base units. Rejects floats and excess precision."""
    if isinstance(value, float) or isinstance(value, bool):
        raise Unprocessable("Monetary values must be decimal strings, not floats", code="invalid_amount")
    dec = decimals_for(currency)
    try:
        with localcontext() as ctx:
            ctx.prec = 100
            d = Decimal(str(value).strip())
            if not d.is_finite():
                raise InvalidOperation
            scaled = d * (Decimal(10) ** dec)
            if scaled != scaled.to_integral_value():
                raise Unprocessable(
                    f"Amount has more than {dec} decimal places", code="invalid_amount"
                )
            result = int(scaled)
    except InvalidOperation:
        raise Unprocessable(f"Invalid amount '{value}'", code="invalid_amount") from None
    if result < 0 or (result == 0 and not allow_zero):
        raise Unprocessable("Amount must be positive", code="invalid_amount")
    return result


def format_amount(base_units: int, currency: str) -> str:
    """Render integer base units as a normalized decimal string."""
    dec = decimals_for(currency)
    with localcontext() as ctx:
        ctx.prec = 100
        d = Decimal(base_units) / (Decimal(10) ** dec)
        text = format(d, "f")
    if "." in text:
        text = text.rstrip("0").rstrip(".")
    return text or "0"


def multiply(rate_base_units: int, quantity: str | int | Decimal) -> int:
    """rate * quantity rounded half-up to whole base units, using exact decimals."""
    try:
        with localcontext() as ctx:
            ctx.prec = 100
            q = Decimal(str(quantity))
            if not q.is_finite() or q < 0:
                raise InvalidOperation
            return int((Decimal(rate_base_units) * q).quantize(Decimal(1), rounding=ROUND_HALF_UP))
    except InvalidOperation:
        raise Unprocessable("Invalid quantity", code="invalid_quantity") from None
