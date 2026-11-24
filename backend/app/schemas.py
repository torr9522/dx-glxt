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


class RouteSummaryInput(BaseModel):
    name: str = Field(min_length=1, max_length=180)
    notes: str = ""
    tags: list[str] = Field(default_factory=list, max_length=40)
    status: Literal["active", "standby", "inactive"] = "active"
    person_ids: list[str] = Field(default_factory=list, max_length=100)


class CanvasNodeInput(BaseModel):
    id: str = Field(min_length=1, max_length=80)
    endpoint_id: str
    x: float
    y: float
    label_override: str = Field(default="", max_length=180)
    display: dict[str, Any] = Field(default_factory=dict)


class CanvasEdgeInput(BaseModel):
    id: str = Field(min_length=1, max_length=80)
    source_node_id: str
    target_node_id: str
    connection_id: str | None = None
    panel_id: str | None = None
    forward_type: str = Field(default="port_forward", max_length=80)
    description: str = ""
    verification_status: Literal["verified", "pending", "inactive"] = "pending"
    label: str = Field(default="", max_length=180)
    style: dict[str, Any] = Field(default_factory=dict)


class InfoCardFieldInput(BaseModel):
    id: str = Field(min_length=1, max_length=80)
    name: str = Field(min_length=1, max_length=120)
    type: Literal["text", "textarea", "number", "date", "address", "port", "url", "boolean"] = "text"
    value: str | int | float | bool | None = None


class InfoCardInput(BaseModel):
    id: str = Field(min_length=1, max_length=80)
    anchor_type: Literal["route", "node", "edge", "endpoint", "free"] = "route"
    node_id: str | None = None
    edge_id: str | None = None
    endpoint_id: str | None = None
    title: str = Field(min_length=1, max_length=180)
    color: Literal["blue", "green", "amber", "rose", "gray"] = "blue"
    description: str = ""
    fields: list[InfoCardFieldInput] = Field(default_factory=list, max_length=200)
    position_x: float | None = None
    position_y: float | None = None
    sort_order: int = 0


class RouteWorkspaceInput(BaseModel):
    nodes: list[CanvasNodeInput] = Field(default_factory=list, max_length=500)
    edges: list[CanvasEdgeInput] = Field(default_factory=list, max_length=1000)
    cards: list[InfoCardInput] = Field(default_factory=list, max_length=1000)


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
