from decimal import Decimal, ROUND_HALF_UP


RATE_SOURCE = "European Central Bank reference rates, 2026-11-30"
RATE_SOURCE_URL = "https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml"
FIXED_CNY_RATES: dict[str, Decimal] = {
    "CNY": Decimal("1.0000"),
    "USD": Decimal("6.7000"),
    "HKD": Decimal("0.8494"),
    "JPY": Decimal("0.0417"),
    "EUR": Decimal("7.2472"),
    "GBP": Decimal("8.6803"),
    "SGD": Decimal("5.1505"),
}


def estimate_cny(amount: Decimal | None, currency: str) -> Decimal | None:
    if amount is None or not currency:
        return None
    rate = FIXED_CNY_RATES.get(currency)
    if rate is None:
        return None
    return (amount * rate).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
