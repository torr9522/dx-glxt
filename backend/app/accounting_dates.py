from calendar import monthrange
from datetime import date


PERIODIC_BILLING_MONTHS = {"月付": 1, "季付": 3, "半年付": 6, "年付": 12}


def shift_calendar_months(value: date, months: int) -> date:
    """Shift a business date by calendar months and clamp missing month-end days."""
    target_index = value.year * 12 + value.month - 1 + months
    target_year, zero_based_month = divmod(target_index, 12)
    target_month = zero_based_month + 1
    target_day = min(value.day, monthrange(target_year, target_month)[1])
    return date(target_year, target_month, target_day)


def renewal_period(value: date | None, billing_cycle: str, today: date) -> tuple[date, date, str]:
    months = PERIODIC_BILLING_MONTHS[billing_cycle]
    if value is not None and value >= today:
        start = value
        basis = "current_expiry"
    else:
        start = today
        basis = "business_today"
    return start, shift_calendar_months(start, months), basis
