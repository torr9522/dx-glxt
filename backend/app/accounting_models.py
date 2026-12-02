import uuid
from datetime import date, datetime, timezone
from decimal import Decimal

from sqlalchemy import DateTime, ForeignKey, Integer, Numeric, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .accounting_database import AccountingBase


def uid() -> str:
    return str(uuid.uuid4())


def now_utc() -> datetime:
    return datetime.now(timezone.utc)


class AccountingTimestampMixin:
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now_utc)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now_utc, onupdate=now_utc)


class Merchant(AccountingBase, AccountingTimestampMixin):
    __tablename__ = "merchants"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uid)
    name: Mapped[str] = mapped_column(String(160), index=True)
    name_key: Mapped[str] = mapped_column(String(160), unique=True, index=True)
    resources: Mapped[list["Resource"]] = relationship(back_populates="merchant")


class Resource(AccountingBase, AccountingTimestampMixin):
    __tablename__ = "resources"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uid)
    name: Mapped[str] = mapped_column(String(180), index=True)
    merchant_id: Mapped[str | None] = mapped_column(ForeignKey("merchants.id", ondelete="RESTRICT"), nullable=True, index=True)
    acquisition_method: Mapped[str] = mapped_column(String(160), default="", index=True)
    address: Mapped[str] = mapped_column(String(255), default="", index=True)
    contact: Mapped[str | None] = mapped_column(String(500), nullable=True, default=None)
    domain: Mapped[str] = mapped_column(String(255), default="", index=True)
    purchase_amount: Mapped[Decimal | None] = mapped_column(Numeric(14, 2), nullable=True, default=None)
    estimated_cny: Mapped[Decimal | None] = mapped_column(Numeric(14, 2), nullable=True, default=None)
    currency: Mapped[str] = mapped_column(String(24), default="")
    billing_cycle: Mapped[str] = mapped_column(String(80), default="")
    purchase_date: Mapped[date | None] = mapped_column(nullable=True, default=None)
    expires_on: Mapped[date | None] = mapped_column(nullable=True, default=None, index=True)
    renewal_url: Mapped[str] = mapped_column(String(1000), default="")
    compute_spec: Mapped[str | None] = mapped_column(Text, nullable=True, default=None)
    disk_spec: Mapped[str | None] = mapped_column(Text, nullable=True, default=None)
    server_location: Mapped[str | None] = mapped_column(Text, nullable=True, default=None)
    traffic_spec: Mapped[str | None] = mapped_column(Text, nullable=True, default=None)
    account: Mapped[str] = mapped_column(String(320), default="")
    password_ciphertext: Mapped[str] = mapped_column(Text, default="")
    notes: Mapped[str] = mapped_column(Text, default="")
    sort_order: Mapped[int] = mapped_column(Integer, default=0, index=True)
    merchant: Mapped[Merchant | None] = relationship(back_populates="resources")
