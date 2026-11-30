from datetime import date
from decimal import Decimal

from pydantic import BaseModel, Field, field_validator


SUPPORTED_CURRENCIES = {"CNY", "USD", "HKD", "JPY", "EUR", "GBP", "SGD"}


def normalize_required(value: str) -> str:
    normalized = value.strip()
    if not normalized:
        raise ValueError("不能为空")
    return normalized


class MerchantInput(BaseModel):
    name: str = Field(min_length=1, max_length=160)

    @field_validator("name")
    @classmethod
    def normalize_name(cls, value: str) -> str:
        return normalize_required(value)


class ResourceInput(BaseModel):
    name: str = Field(min_length=1, max_length=180)
    merchant_id: str | None = None
    merchant_name: str = Field(default="", max_length=160)
    acquisition_method: str = Field(default="", max_length=160)
    address: str = Field(default="", max_length=255)
    domain: str = Field(default="", max_length=255)
    purchase_amount: Decimal | None = Field(default=None, ge=0, max_digits=14, decimal_places=2)
    estimated_cny: Decimal | None = Field(default=None, ge=0, max_digits=14, decimal_places=2)
    currency: str = Field(default="", max_length=24)
    billing_cycle: str = Field(default="", max_length=80)
    purchase_date: date | None = None
    expires_on: date | None = None
    renewal_url: str = Field(default="", max_length=1000)
    account: str = Field(default="", max_length=320)
    password: str = Field(default="", max_length=500)
    clear_password: bool = False
    notes: str = ""

    @field_validator("name")
    @classmethod
    def normalize_name(cls, value: str) -> str:
        return normalize_required(value)

    @field_validator(
        "merchant_name", "acquisition_method", "address", "domain", "currency",
        "billing_cycle", "renewal_url", "account", "notes",
    )
    @classmethod
    def normalize_text(cls, value: str) -> str:
        return value.strip()

    @field_validator("currency")
    @classmethod
    def normalize_currency(cls, value: str) -> str:
        return value.strip().upper()
