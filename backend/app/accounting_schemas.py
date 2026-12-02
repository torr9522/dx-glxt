from datetime import date
from decimal import Decimal
import re

from pydantic import BaseModel, ConfigDict, Field, field_validator


from .accounting_rates import FIXED_CNY_RATES
from .accounting_dates import PERIODIC_BILLING_MONTHS


SUPPORTED_CURRENCIES = set(FIXED_CNY_RATES)
SUPPORTED_BILLING_CYCLES = {"月付", "季付", "半年付", "年付", "一次性", "其他"}
TELEGRAM_USERNAME = re.compile(
    r"(?:(?:tg|telegram)用户名|telegram)?\s*@([A-Za-z0-9_]+)", re.IGNORECASE,
)
BARE_WEB_ADDRESS = re.compile(
    r"(?:[A-Za-z0-9](?:[A-Za-z0-9.-]*[A-Za-z0-9])?\.[A-Za-z]{2,})"
    r"(?::\d+)?(?:[/\?#].*)?"
)


def normalize_required(value: str) -> str:
    normalized = value.strip()
    if not normalized:
        raise ValueError("不能为空")
    return normalized


def normalize_renewal_url(value: str) -> str:
    normalized = value.strip()
    if not normalized:
        return ""
    telegram = TELEGRAM_USERNAME.fullmatch(normalized)
    if telegram:
        return f"https://t.me/{telegram.group(1)}"
    if re.match(r"^(?:t\.me|telegram\.me)/", normalized, re.IGNORECASE):
        return f"https://{normalized}"
    if BARE_WEB_ADDRESS.fullmatch(normalized):
        return f"https://{normalized}"
    return normalized


class MerchantInput(BaseModel):
    name: str = Field(min_length=1, max_length=160)

    @field_validator("name")
    @classmethod
    def normalize_name(cls, value: str) -> str:
        return normalize_required(value)


class ResourceInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str = Field(min_length=1, max_length=180)
    merchant_id: str | None = None
    merchant_name: str = Field(default="", max_length=160)
    acquisition_method: str = Field(default="", max_length=160)
    address: str = Field(default="", max_length=255)
    contact: str = Field(default="", max_length=500)
    domain: str = Field(default="", max_length=255)
    purchase_amount: Decimal | None = Field(default=None, ge=0, max_digits=14, decimal_places=2)
    currency: str = Field(default="", max_length=24)
    billing_cycle: str = Field(default="", max_length=80)
    purchase_date: date | None = None
    expires_on: date | None = None
    renewal_url: str = Field(default="", max_length=1000)
    compute_spec: str = Field(default="", max_length=1000)
    disk_spec: str = Field(default="", max_length=1000)
    server_location: str = Field(default="", max_length=1000)
    traffic_spec: str = Field(default="", max_length=1000)
    account: str = Field(default="", max_length=320)
    password: str = Field(default="", max_length=500)
    clear_password: bool = False
    notes: str = ""

    @field_validator("name")
    @classmethod
    def normalize_name(cls, value: str) -> str:
        return normalize_required(value)

    @field_validator(
        "merchant_name", "acquisition_method", "address", "contact", "domain", "currency",
        "compute_spec", "disk_spec", "server_location", "traffic_spec",
        "account", "notes",
    )
    @classmethod
    def normalize_text(cls, value: str) -> str:
        return value.strip()

    @field_validator("renewal_url")
    @classmethod
    def normalize_renewal_link(cls, value: str) -> str:
        return normalize_renewal_url(value)

    @field_validator("billing_cycle")
    @classmethod
    def normalize_billing_cycle(cls, value: str) -> str:
        normalized = value.strip()
        if normalized and normalized not in SUPPORTED_BILLING_CYCLES:
            raise ValueError("付款周期必须从固定选项中选择")
        return normalized

    @field_validator("currency")
    @classmethod
    def normalize_currency(cls, value: str) -> str:
        return value.strip().upper()


class ResourceRenewalInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    billing_cycle: str = Field(max_length=80)

    @field_validator("billing_cycle")
    @classmethod
    def validate_billing_cycle(cls, value: str) -> str:
        normalized = value.strip()
        if normalized not in PERIODIC_BILLING_MONTHS:
            raise ValueError("续期周期必须从月付、季付、半年付或年付中选择")
        return normalized
