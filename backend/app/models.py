import uuid
from datetime import date, datetime, timezone

from sqlalchemy import Boolean, DateTime, ForeignKey, Integer, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .database import Base


def uid() -> str:
    return str(uuid.uuid4())


def now_utc() -> datetime:
    return datetime.now(timezone.utc)


class TimestampMixin:
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now_utc)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now_utc, onupdate=now_utc)


class Panel(Base, TimestampMixin):
    __tablename__ = "panels"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uid)
    name: Mapped[str] = mapped_column(String(120), unique=True, index=True)
    software: Mapped[str] = mapped_column(String(120), default="")
    ownership: Mapped[str] = mapped_column(String(24), default="owned")
    notes: Mapped[str] = mapped_column(Text, default="")
    is_demo: Mapped[bool] = mapped_column(Boolean, default=False, index=True)


class Host(Base, TimestampMixin):
    __tablename__ = "hosts"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uid)
    name: Mapped[str] = mapped_column(String(160), unique=True, index=True)
    address: Mapped[str] = mapped_column(String(255), default="", index=True)
    region: Mapped[str] = mapped_column(String(120), default="")
    provider: Mapped[str] = mapped_column(String(120), default="")
    aliases: Mapped[str] = mapped_column(Text, default="")
    role: Mapped[str] = mapped_column(String(24), default="other", index=True)
    notes: Mapped[str] = mapped_column(Text, default="")
    is_demo: Mapped[bool] = mapped_column(Boolean, default=False, index=True)
    endpoints: Mapped[list["Endpoint"]] = relationship(back_populates="host")


class IpIdentity(Base, TimestampMixin):
    __tablename__ = "ip_identities"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uid)
    ip_address: Mapped[str] = mapped_column(String(45), unique=True, index=True)
    server_name: Mapped[str] = mapped_column(String(160), index=True)


class Endpoint(Base, TimestampMixin):
    __tablename__ = "endpoints"
    __table_args__ = (UniqueConstraint("host_id", "port", "protocol", name="uq_endpoint_host_port_protocol"),)
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uid)
    host_id: Mapped[str] = mapped_column(ForeignKey("hosts.id", ondelete="RESTRICT"), index=True)
    port: Mapped[int | None] = mapped_column(Integer, nullable=True, index=True)
    protocol: Mapped[str | None] = mapped_column(String(16), nullable=True, default=None)
    purpose: Mapped[str] = mapped_column(String(160), default="")
    service_name: Mapped[str] = mapped_column(String(160), default="")
    panel_id: Mapped[str | None] = mapped_column(ForeignKey("panels.id", ondelete="RESTRICT"), nullable=True, index=True)
    notes: Mapped[str] = mapped_column(Text, default="")
    status: Mapped[str] = mapped_column(String(24), default="active", index=True)
    split_mode: Mapped[str | None] = mapped_column(String(24), nullable=True, default=None)
    is_demo: Mapped[bool] = mapped_column(Boolean, default=False, index=True)
    host: Mapped[Host] = relationship(back_populates="endpoints")
    panel: Mapped[Panel | None] = relationship()


class Connection(Base, TimestampMixin):
    __tablename__ = "connections"
    __table_args__ = (UniqueConstraint("upstream_endpoint_id", "downstream_endpoint_id", name="uq_connection_pair"),)
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uid)
    upstream_endpoint_id: Mapped[str] = mapped_column(ForeignKey("endpoints.id", ondelete="RESTRICT"), index=True)
    downstream_endpoint_id: Mapped[str] = mapped_column(ForeignKey("endpoints.id", ondelete="RESTRICT"), index=True)
    panel_id: Mapped[str | None] = mapped_column(ForeignKey("panels.id", ondelete="RESTRICT"), nullable=True, index=True)
    forward_type: Mapped[str] = mapped_column(String(80), default="port_forward")
    description: Mapped[str] = mapped_column(Text, default="")
    verification_status: Mapped[str] = mapped_column(String(24), default="pending", index=True)
    is_demo: Mapped[bool] = mapped_column(Boolean, default=False, index=True)
    upstream: Mapped[Endpoint] = relationship(foreign_keys=[upstream_endpoint_id])
    downstream: Mapped[Endpoint] = relationship(foreign_keys=[downstream_endpoint_id])
    panel: Mapped[Panel | None] = relationship()


class Route(Base, TimestampMixin):
    __tablename__ = "routes"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uid)
    name: Mapped[str] = mapped_column(String(180), unique=True, index=True)
    notes: Mapped[str] = mapped_column(Text, default="")
    status: Mapped[str] = mapped_column(String(24), default="active")
    expires_on: Mapped[date | None] = mapped_column(nullable=True, default=None, index=True)
    tags: Mapped[str] = mapped_column(Text, default="")
    source: Mapped[str] = mapped_column(String(180), default="")
    split_mode: Mapped[str | None] = mapped_column(String(24), nullable=True, default=None)
    extra_data: Mapped[str] = mapped_column(Text, default="{}")
    sort_order: Mapped[int] = mapped_column(Integer, default=0, server_default="0", index=True)
    is_demo: Mapped[bool] = mapped_column(Boolean, default=False, index=True)
    segments: Mapped[list["RouteConnection"]] = relationship(
        back_populates="route", cascade="all, delete-orphan", order_by="RouteConnection.position"
    )
    steps: Mapped[list["RouteStep"]] = relationship(
        back_populates="route", cascade="all, delete-orphan", order_by="RouteStep.position"
    )
    split_outputs: Mapped[list["RouteSplitOutput"]] = relationship(
        back_populates="route", cascade="all, delete-orphan", order_by="RouteSplitOutput.position"
    )
    route_people: Mapped[list["RoutePerson"]] = relationship(
        back_populates="route", cascade="all, delete-orphan"
    )


class RouteConnection(Base):
    __tablename__ = "route_connections"
    __table_args__ = (
        UniqueConstraint("route_id", "position", name="uq_route_position"),
        UniqueConstraint("route_id", "connection_id", name="uq_route_connection"),
    )
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uid)
    route_id: Mapped[str] = mapped_column(ForeignKey("routes.id", ondelete="CASCADE"), index=True)
    connection_id: Mapped[str] = mapped_column(ForeignKey("connections.id", ondelete="RESTRICT"), index=True)
    position: Mapped[int] = mapped_column(Integer)
    route: Mapped[Route] = relationship(back_populates="segments")
    connection: Mapped[Connection] = relationship()


class RouteStep(Base, TimestampMixin):
    __tablename__ = "route_steps"
    __table_args__ = (UniqueConstraint("route_id", "position", name="uq_route_step_position"),)
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uid)
    route_id: Mapped[str] = mapped_column(ForeignKey("routes.id", ondelete="CASCADE"), index=True)
    position: Mapped[int] = mapped_column(Integer)
    role: Mapped[str] = mapped_column(String(24), default="other", index=True)
    label: Mapped[str] = mapped_column(String(180), default="")
    host_id: Mapped[str | None] = mapped_column(ForeignKey("hosts.id", ondelete="RESTRICT"), nullable=True, index=True)
    endpoint_id: Mapped[str | None] = mapped_column(ForeignKey("endpoints.id", ondelete="RESTRICT"), nullable=True, index=True)
    address: Mapped[str] = mapped_column(String(255), default="")
    domain: Mapped[str] = mapped_column(String(255), default="")
    port: Mapped[int | None] = mapped_column(Integer, nullable=True, default=None, index=True)
    protocol: Mapped[str | None] = mapped_column(String(16), nullable=True, default=None)
    panel_id: Mapped[str | None] = mapped_column(ForeignKey("panels.id", ondelete="RESTRICT"), nullable=True, index=True)
    protocol_type: Mapped[str] = mapped_column(String(160), default="")
    transport: Mapped[str | None] = mapped_column(String(32), nullable=True, default=None)
    panel_name: Mapped[str] = mapped_column(String(160), default="")
    aliases: Mapped[str] = mapped_column(Text, default="")
    notes: Mapped[str] = mapped_column(Text, default="")
    route: Mapped[Route] = relationship(back_populates="steps")
    host: Mapped[Host | None] = relationship()
    endpoint: Mapped[Endpoint | None] = relationship()
    panel: Mapped[Panel | None] = relationship()


class RouteSplitOutput(Base, TimestampMixin):
    __tablename__ = "route_split_outputs"
    __table_args__ = (UniqueConstraint("route_id", "position", name="uq_route_split_output_position"),)
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uid)
    route_id: Mapped[str] = mapped_column(ForeignKey("routes.id", ondelete="CASCADE"), index=True)
    position: Mapped[int] = mapped_column(Integer)
    landing_position: Mapped[int | None] = mapped_column(Integer, nullable=True, default=None)
    label: Mapped[str] = mapped_column(String(180), default="")
    host_id: Mapped[str | None] = mapped_column(ForeignKey("hosts.id", ondelete="RESTRICT"), nullable=True, index=True)
    endpoint_id: Mapped[str | None] = mapped_column(ForeignKey("endpoints.id", ondelete="RESTRICT"), nullable=True, index=True)
    address: Mapped[str] = mapped_column(String(255), default="")
    domain: Mapped[str] = mapped_column(String(255), default="")
    port: Mapped[int | None] = mapped_column(Integer, nullable=True, default=None, index=True)
    protocol: Mapped[str | None] = mapped_column(String(16), nullable=True, default=None)
    panel_id: Mapped[str | None] = mapped_column(ForeignKey("panels.id", ondelete="RESTRICT"), nullable=True, index=True)
    protocol_type: Mapped[str] = mapped_column(String(160), default="")
    transport: Mapped[str | None] = mapped_column(String(32), nullable=True, default=None)
    panel_name: Mapped[str] = mapped_column(String(160), default="")
    aliases: Mapped[str] = mapped_column(Text, default="")
    notes: Mapped[str] = mapped_column(Text, default="")
    route: Mapped[Route] = relationship(back_populates="split_outputs")
    host: Mapped[Host | None] = relationship()
    endpoint: Mapped[Endpoint | None] = relationship()
    panel: Mapped[Panel | None] = relationship()


class RoutePerson(Base):
    __tablename__ = "route_people"
    __table_args__ = (UniqueConstraint("route_id", "person_id", name="uq_route_person"),)
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uid)
    route_id: Mapped[str] = mapped_column(ForeignKey("routes.id", ondelete="CASCADE"), index=True)
    person_id: Mapped[str] = mapped_column(ForeignKey("persons.id", ondelete="RESTRICT"), index=True)
    notes: Mapped[str] = mapped_column(Text, default="")
    route: Mapped[Route] = relationship(back_populates="route_people")
    person: Mapped["Person"] = relationship()


class Person(Base, TimestampMixin):
    __tablename__ = "persons"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uid)
    name: Mapped[str] = mapped_column(String(120), unique=True, index=True)
    notes: Mapped[str] = mapped_column(Text, default="")
    is_demo: Mapped[bool] = mapped_column(Boolean, default=False, index=True)


class Assignment(Base, TimestampMixin):
    __tablename__ = "assignments"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uid)
    person_id: Mapped[str] = mapped_column(ForeignKey("persons.id", ondelete="RESTRICT"), index=True)
    endpoint_id: Mapped[str] = mapped_column(ForeignKey("endpoints.id", ondelete="RESTRICT"), index=True)
    route_id: Mapped[str | None] = mapped_column(ForeignKey("routes.id", ondelete="RESTRICT"), nullable=True, index=True)
    notes: Mapped[str] = mapped_column(Text, default="")
    is_demo: Mapped[bool] = mapped_column(Boolean, default=False, index=True)
    person: Mapped[Person] = relationship()
    endpoint: Mapped[Endpoint] = relationship()
    route: Mapped[Route | None] = relationship()


class User(Base, TimestampMixin):
    __tablename__ = "users"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uid)
    username: Mapped[str] = mapped_column(String(80), unique=True, index=True)
    password_hash: Mapped[str] = mapped_column(String(255))


class LoginSession(Base):
    __tablename__ = "login_sessions"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uid)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    token_hash: Mapped[str] = mapped_column(String(64), unique=True, index=True)
    csrf_token: Mapped[str] = mapped_column(String(64))
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now_utc)
    user: Mapped[User] = relationship()
