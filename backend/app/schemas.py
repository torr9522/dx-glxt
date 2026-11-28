from datetime import date
from ipaddress import ip_address
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator


class ORMModel(BaseModel):
    model_config = ConfigDict(from_attributes=True)


class PanelInput(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    software: str = Field(default="", max_length=120)
    ownership: Literal["owned", "shared", "third_party"] = "owned"
    notes: str = ""


class HostInput(BaseModel):
    name: str = Field(min_length=1, max_length=160)
    address: str = Field(default="", max_length=255)
    region: str = Field(default="", max_length=120)
    provider: str = Field(default="", max_length=120)
    aliases: str = ""
    role: Literal["entry", "ix", "landing", "exit", "other"] = "other"
    notes: str = ""


class IpIdentityInput(BaseModel):
    ip_address: str = Field(min_length=1, max_length=45)
    server_name: str = Field(min_length=1, max_length=160)

    @field_validator("ip_address")
    @classmethod
    def normalize_ip_address(cls, value: str) -> str:
        try:
            return str(ip_address(value.strip()))
        except ValueError as exc:
            raise ValueError("请输入有效的 IPv4 或 IPv6 地址") from exc

    @field_validator("server_name")
    @classmethod
    def normalize_server_name(cls, value: str) -> str:
        normalized = value.strip()
        if not normalized:
            raise ValueError("服务器名称不能为空")
        return normalized


class EndpointInput(BaseModel):
    host_id: str
    port: int | None = Field(default=None, ge=1, le=65535)
    protocol: Literal["tcp", "udp", "tcp_udp"] | None = None
    purpose: str = Field(default="", max_length=160)
    service_name: str = Field(default="", max_length=160)
    panel_id: str | None = None
    notes: str = ""
    status: Literal["active", "inactive", "planned"] = "active"
    split_mode: Literal["ai", "full_proxy"] | None = None


class WizardNodeInput(BaseModel):
    endpoint_id: str | None = None
    host_name: str | None = Field(default=None, max_length=160)
    address: str = Field(default="", max_length=255)
    port: int | None = Field(default=None, ge=1, le=65535)
    protocol: Literal["tcp", "udp", "tcp_udp"] | None = None
    purpose: str = Field(default="", max_length=160)


class RouteWizardInput(BaseModel):
    name: str = Field(min_length=1, max_length=180)
    entry: WizardNodeInput
    ix: WizardNodeInput | None = None
    landing: WizardNodeInput
    exit: WizardNodeInput | None = None
    panel_id: str | None = None
    person_id: str | None = None
    split_mode: Literal["ai", "full_proxy"] | None = None
    notes: str = ""


class ConnectionInput(BaseModel):
    upstream_endpoint_id: str
    downstream_endpoint_id: str
    panel_id: str | None = None
    forward_type: str = Field(default="port_forward", max_length=80)
    description: str = ""
    verification_status: Literal["verified", "pending", "inactive"] = "pending"

    @field_validator("downstream_endpoint_id")
    @classmethod
    def endpoint_id_required(cls, value: str) -> str:
        if not value:
            raise ValueError("下游端口不能为空")
        return value


class RouteInput(BaseModel):
    name: str = Field(min_length=1, max_length=180)
    connection_ids: list[str] = Field(min_length=1, max_length=32)
    notes: str = ""
    status: Literal["active", "inactive"] = "active"


class RouteStepInput(BaseModel):
    role: Literal["entry", "ix", "landing", "other"] = "other"
    label: str = Field(default="", max_length=180)
    host_id: str | None = None
    endpoint_id: str | None = None
    address: str = Field(default="", max_length=255)
    domain: str = Field(default="", max_length=255)
    port: int | None = Field(default=None, ge=1, le=65535)
    protocol_type: str = Field(default="", max_length=160)
    transport: str | None = Field(default=None, max_length=32)
    panel_id: str | None = None
    panel_name: str = Field(default="", max_length=160)
    aliases: str = ""
    notes: str = ""

    @field_validator("label")
    @classmethod
    def label_required_without_asset(cls, value: str) -> str:
        return value.strip()


class RouteSplitOutputInput(BaseModel):
    landing_position: int | None = Field(default=None, ge=0)
    label: str = Field(default="", max_length=180)
    host_id: str | None = None
    endpoint_id: str | None = None
    address: str = Field(default="", max_length=255)
    domain: str = Field(default="", max_length=255)
    port: int | None = Field(default=None, ge=1, le=65535)
    protocol_type: str = Field(default="", max_length=160)
    transport: str | None = Field(default=None, max_length=32)
    panel_id: str | None = None
    panel_name: str = Field(default="", max_length=160)
    aliases: str = ""
    notes: str = ""

    @field_validator("label")
    @classmethod
    def normalize_label(cls, value: str) -> str:
        return value.strip()


class BusinessRouteInput(BaseModel):
    name: str = Field(min_length=1, max_length=180)
    status: Literal["active", "standby", "inactive"] = "active"
    expires_on: date | None = None
    tags: list[str] = Field(default_factory=list, max_length=20)
    source: str = Field(default="", max_length=180)
    split_mode: Literal["ai", "full_proxy"] | None = None
    notes: str = ""
    extra: dict[str, str] = Field(default_factory=dict)
    person_ids: list[str] = Field(default_factory=list, max_length=20)
    new_person_names: list[str] = Field(default_factory=list, max_length=20)
    steps: list[RouteStepInput] = Field(min_length=1, max_length=24)
    split_outputs: list[RouteSplitOutputInput] = Field(default_factory=list, max_length=12)

    @field_validator("tags", "new_person_names")
    @classmethod
    def normalize_string_list(cls, values: list[str]) -> list[str]:
        return list(dict.fromkeys(value.strip() for value in values if value.strip()))

    @field_validator("extra")
    @classmethod
    def normalize_extra(cls, value: dict[str, str]) -> dict[str, str]:
        return {
            key.strip(): str(content).strip()
            for key, content in value.items()
            if key.strip() and str(content).strip()
        }


class PersonInput(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    notes: str = ""


class AssignmentInput(BaseModel):
    person_id: str
    endpoint_id: str
    route_id: str | None = None
    notes: str = ""


class Credentials(BaseModel):
    username: str = Field(min_length=3, max_length=80, pattern=r"^[A-Za-z0-9_.-]+$")
    password: str = Field(min_length=12, max_length=200)


class SetupInput(Credentials):
    load_demo: bool = False


class ImportPayload(BaseModel):
    data: dict[str, Any]
    mode: Literal["replace", "merge"] = "replace"
