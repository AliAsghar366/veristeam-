import pytest

from app.core.errors import Unprocessable
from app.utils.money import format_amount, multiply, parse_amount


def test_parse_and_format_roundtrip():
    assert parse_amount("0.01", "ETH") == 10**16
    assert parse_amount("1", "ETH") == 10**18
    assert parse_amount("0.000000000000000001", "ETH") == 1
    assert format_amount(10**16, "ETH") == "0.01"
    assert format_amount(0, "ETH") == "0"
    assert format_amount(123456789012345678901234567890, "ETH") == "123456789012.34567890123456789"


@pytest.mark.parametrize("bad", ["abc", "-1", "0", "1e-30", "0.0000000000000000001", "NaN", "Infinity", 0.1, True])
def test_parse_rejects_bad_values(bad):
    with pytest.raises(Unprocessable):
        parse_amount(bad, "ETH")


def test_multiply_is_exact_and_rounds_half_up():
    rate = parse_amount("0.001", "ETH")  # $0.001 / second example from the spec
    assert multiply(rate, "120") == parse_amount("0.12", "ETH")
    assert parse_amount("10", "ETH") - multiply(rate, 120) == parse_amount("9.88", "ETH")
    assert multiply(3, "0.5") == 2  # 1.5 -> 2
    assert multiply(1, "0.1") == 0
    # float artefacts that break binary arithmetic stay exact
    assert multiply(parse_amount("0.1", "ETH"), "3") == parse_amount("0.3", "ETH")
