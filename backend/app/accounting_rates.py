from decimal import Decimal, ROUND_HALF_UP


RATE_SOURCE = "Bank of Canada daily average exchange rates, 2026-12-01"
RATE_SOURCE_URL = "https://www.bankofcanada.ca/valet/docs"
FIXED_CNY_RATES: dict[str, Decimal] = {
    "CNY": Decimal("1.0000"),
    "USD": Decimal("6.6628"),
    "HKD": Decimal("0.8501"),
    "JPY": Decimal("0.0415"),
    "EUR": Decimal("7.2433"),
    "GBP": Decimal("8.6773"),
    "SGD": Decimal("5.1541"),
    "CAD": Decimal("4.6707"),
}


def estimate_cny(amount: Decimal | None, currency: str) -> Decimal | None:
    if amount is None or not currency:
        return None
    rate = FIXED_CNY_RATES.get(currency)
    if rate is None:
        return None
    return (amount * rate).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
