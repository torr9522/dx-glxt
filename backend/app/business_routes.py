import json
from ipaddress import ip_address
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, joinedload, selectinload

from .auth import get_current_session, get_db, require_csrf
from .models import Assignment, Endpoint, Host, IpIdentity, LoginSession, Panel, Person, Route, RoutePerson, RouteSplitOutput, RouteStep
from .route_order import next_route_sort_order
from .schemas import BusinessRouteInput, RouteSplitOutputInput, RouteStepInput


router = APIRouter(prefix="/api/business-routes", tags=["business-routes"])

ROLE_LABELS = {"entry": "前置", "ix": "IX", "landing": "落地", "exit": "分流出口", "other": "节点"}


def transport_label(value: str | None) -> str | None:
    return {"tcp": "TCP", "tcp_udp": "TCP+UDP"}.get(value, value)


def legacy_transport(value: str | None) -> str | None:
    return {"TCP": "tcp", "TCP+UDP": "tcp_udp"}.get(value, value)


def normalized_ip(value: str) -> str | None:
    try:
        return str(ip_address(value.strip()))
    except ValueError:
        return None


def _route_query():
    return select(Route).options(
        selectinload(Route.steps).joinedload(RouteStep.host),
        selectinload(Route.steps).joinedload(RouteStep.endpoint).joinedload(Endpoint.host),
        selectinload(Route.steps).joinedload(RouteStep.panel),
        selectinload(Route.split_outputs).joinedload(RouteSplitOutput.host),
        selectinload(Route.split_outputs).joinedload(RouteSplitOutput.endpoint).joinedload(Endpoint.host),
        selectinload(Route.split_outputs).joinedload(RouteSplitOutput.panel),
        selectinload(Route.route_people).joinedload(RoutePerson.person),
        selectinload(Route.segments),
    )


def _decode_json(raw: str, fallback: Any) -> Any:
    try:
        value = json.loads(raw or "")
        return value if isinstance(value, type(fallback)) else fallback
    except (TypeError, json.JSONDecodeError):
        return fallback


def step_json(step: RouteStep) -> dict[str, Any]:
    host = step.host or (step.endpoint.host if step.endpoint else None)
    panel = step.panel or (step.endpoint.panel if step.endpoint else None)
    address = step.address or (host.address if host else "")
    return {
        "id": step.id,
        "position": step.position,
        "role": step.role,
        "role_label": ROLE_LABELS.get(step.role, "节点"),
        "label": step.label or (host.name if host else ""),
        "host_id": step.host_id or (step.endpoint.host_id if step.endpoint else None),
        "endpoint_id": step.endpoint_id,
        "address": address,
        "normalized_ip": normalized_ip(address),
        "domain": step.domain,
        "port": step.port if step.port is not None else (step.endpoint.port if step.endpoint else None),
        "protocol_type": step.protocol_type,
        "transport": transport_label(step.transport or step.protocol or (step.endpoint.protocol if step.endpoint else None)),
        "panel_id": step.panel_id or (step.endpoint.panel_id if step.endpoint else None),
        "panel_name": step.panel_name or (panel.name if panel else ""),
        "aliases": step.aliases or (host.aliases if host else ""),
        "notes": step.notes,
        "asset_linked": bool(step.host_id or step.endpoint_id),
    }


def split_output_json(output: RouteSplitOutput) -> dict[str, Any]:
    host = output.host or (output.endpoint.host if output.endpoint else None)
    panel = output.panel or (output.endpoint.panel if output.endpoint else None)
    address = output.address or (host.address if host else "")
    return {
        "id": output.id,
        "position": output.position,
        "landing_position": output.landing_position,
        "label": output.label or (host.name if host else ""),
        "host_id": output.host_id or (output.endpoint.host_id if output.endpoint else None),
        "endpoint_id": output.endpoint_id,
        "address": address,
        "normalized_ip": normalized_ip(address),
        "domain": output.domain,
        "port": output.port if output.port is not None else (output.endpoint.port if output.endpoint else None),
        "protocol_type": output.protocol_type,
        "transport": transport_label(output.transport or output.protocol or (output.endpoint.protocol if output.endpoint else None)),
        "panel_id": output.panel_id or (output.endpoint.panel_id if output.endpoint else None),
        "panel_name": output.panel_name or (panel.name if panel else ""),
        "aliases": output.aliases or (host.aliases if host else ""),
        "notes": output.notes,
        "asset_linked": bool(output.host_id or output.endpoint_id),
    }


def business_route_json(item: Route) -> dict[str, Any]:
    steps = [step_json(step) for step in sorted(item.steps, key=lambda value: value.position)]
    split_outputs = [split_output_json(output) for output in sorted(item.split_outputs, key=lambda value: value.position)]
    people = [
        {"id": link.person.id, "name": link.person.name, "notes": link.notes}
        for link in sorted(item.route_people, key=lambda value: value.person.name.casefold())
    ]
    return {
        "id": item.id,
        "name": item.name,
        "status": item.status,
        "expires_on": item.expires_on.isoformat() if item.expires_on else None,
        "tags": [value for value in (part.strip() for part in item.tags.split(",")) if value],
        "source": item.source,
        "split_mode": item.split_mode,
        "notes": item.notes,
        "extra": _decode_json(item.extra_data, {}),
        "sort_order": item.sort_order,
        "steps": steps,
        "split_outputs": split_outputs,
        "people": people,
        "path_summary": " → ".join(step["label"] for step in steps if step["label"]),
        "is_demo": item.is_demo,
        "created_at": item.created_at.isoformat() if item.created_at else None,
        "updated_at": item.updated_at.isoformat() if item.updated_at else None,
    }


def load_route(db: Session, route_id: str) -> Route:
    item = db.scalar(_route_query().where(Route.id == route_id))
    if not item:
        raise HTTPException(status_code=404, detail="线路不存在")
    return item


def _resolve_people(db: Session, payload: BusinessRouteInput) -> list[Person]:
    people: list[Person] = []
    seen: set[str] = set()
    for person_id in payload.person_ids:
        person = db.get(Person, person_id)
        if not person:
            raise HTTPException(status_code=422, detail="引用的使用者不存在")
        if person.id not in seen:
            people.append(person)
            seen.add(person.id)
    for name in payload.new_person_names:
        person = db.scalar(select(Person).where(Person.name == name))
        if not person:
            person = Person(name=name)
            db.add(person)
            db.flush()
        if person.id not in seen:
            people.append(person)
            seen.add(person.id)
    return people


def _validate_node(db: Session, spec: RouteStepInput | RouteSplitOutputInput) -> tuple[Host | None, Endpoint | None, Panel | None]:
    endpoint = db.get(Endpoint, spec.endpoint_id) if spec.endpoint_id else None
    host = db.get(Host, spec.host_id) if spec.host_id else None
    panel = db.get(Panel, spec.panel_id) if spec.panel_id else None
    if spec.endpoint_id and not endpoint:
        raise HTTPException(status_code=422, detail="线路节点引用的端口不存在")
    if spec.host_id and not host:
        raise HTTPException(status_code=422, detail="线路节点引用的服务器不存在")
    if spec.panel_id and not panel:
        raise HTTPException(status_code=422, detail="线路节点引用的面板不存在")
    if endpoint and host and endpoint.host_id != host.id:
        raise HTTPException(status_code=422, detail="线路节点引用的服务器与端口不匹配")
    if not spec.label and not host and not endpoint:
        raise HTTPException(status_code=422, detail="每个线路节点至少需要名称或资产引用")
    return host, endpoint, panel


def _apply_route(db: Session, item: Route, payload: BusinessRouteInput) -> None:
    people = _resolve_people(db, payload)
    validated_steps = [(spec, *_validate_node(db, spec)) for spec in payload.steps]
    validated_outputs = [(spec, *_validate_node(db, spec)) for spec in payload.split_outputs]
    if validated_outputs and not payload.split_mode:
        raise HTTPException(status_code=422, detail="填写分流出口前必须选择分流模式")
    landing_positions = {position for position, spec in enumerate(payload.steps) if spec.role == "landing"}
    for spec in payload.split_outputs:
        if spec.landing_position is not None and spec.landing_position not in landing_positions:
            raise HTTPException(status_code=422, detail="分流出口归属的落地节点不存在")
    item.name = payload.name.strip()
    item.status = payload.status
    item.expires_on = payload.expires_on
    item.tags = ",".join(payload.tags)
    item.source = payload.source.strip()
    item.split_mode = payload.split_mode
    item.notes = payload.notes.strip()
    item.extra_data = json.dumps(payload.extra, ensure_ascii=False, separators=(",", ":"))
    item.steps.clear()
    item.split_outputs.clear()
    item.route_people.clear()
    db.flush()
    for position, (spec, host, endpoint, panel) in enumerate(validated_steps):
        fallback_host = host or (endpoint.host if endpoint else None)
        item.steps.append(RouteStep(
            position=position,
            role=spec.role,
            label=spec.label or (fallback_host.name if fallback_host else ""),
            host_id=host.id if host else None,
            endpoint_id=endpoint.id if endpoint else None,
            address=spec.address,
            domain=spec.domain,
            port=spec.port,
            protocol=legacy_transport(spec.transport),
            panel_id=panel.id if panel else None,
            protocol_type=spec.protocol_type.strip(),
            transport=spec.transport,
            panel_name=spec.panel_name.strip(),
            aliases=spec.aliases,
            notes=spec.notes,
        ))
    for person in people:
        item.route_people.append(RoutePerson(person_id=person.id))
    for position, (spec, host, endpoint, panel) in enumerate(validated_outputs):
        fallback_host = host or (endpoint.host if endpoint else None)
        item.split_outputs.append(RouteSplitOutput(
            position=position,
            landing_position=spec.landing_position,
            label=spec.label or (fallback_host.name if fallback_host else ""),
            host_id=host.id if host else None,
            endpoint_id=endpoint.id if endpoint else None,
            address=spec.address,
            domain=spec.domain,
            port=spec.port,
            protocol=legacy_transport(spec.transport),
            panel_id=panel.id if panel else None,
            protocol_type=spec.protocol_type.strip(),
            transport=spec.transport,
            panel_name=spec.panel_name.strip(),
            aliases=spec.aliases,
            notes=spec.notes,
        ))


@router.get("")
def list_business_routes(
    _session: LoginSession = Depends(get_current_session), db: Session = Depends(get_db)
):
    items = db.scalars(_route_query().order_by(Route.sort_order, Route.id)).unique().all()
    return [business_route_json(item) for item in items]


@router.post("", status_code=201)
def create_business_route(
    payload: BusinessRouteInput,
    _session: LoginSession = Depends(require_csrf),
    db: Session = Depends(get_db),
):
    item = Route(
        name=payload.name.strip(), notes="", status=payload.status,
        sort_order=next_route_sort_order(db),
    )
    db.add(item)
    try:
        db.flush()
        _apply_route(db, item, payload)
        db.commit()
    except HTTPException:
        db.rollback()
        raise
    except IntegrityError as error:
        db.rollback()
        raise HTTPException(status_code=409, detail="线路名称已存在或引用关系重复") from error
    return business_route_json(load_route(db, item.id))


@router.put("/{route_id}")
def update_business_route(
    route_id: str,
    payload: BusinessRouteInput,
    _session: LoginSession = Depends(require_csrf),
    db: Session = Depends(get_db),
):
    item = load_route(db, route_id)
    try:
        _apply_route(db, item, payload)
        db.commit()
    except HTTPException:
        db.rollback()
        raise
    except IntegrityError as error:
        db.rollback()
        raise HTTPException(status_code=409, detail="线路名称已存在或引用关系重复") from error
    return business_route_json(load_route(db, route_id))


@router.delete("/{route_id}")
def delete_business_route(
    route_id: str,
    _session: LoginSession = Depends(require_csrf),
    db: Session = Depends(get_db),
):
    item = load_route(db, route_id)
    assignment_count = db.scalar(
        select(func.count()).select_from(Assignment).where(Assignment.route_id == route_id)
    )
    if assignment_count:
        raise HTTPException(status_code=409, detail=f"仍被 {assignment_count} 条旧版使用者分配引用，请先在数据管理中处理")
    db.delete(item)
    db.commit()
    return {"ok": True}


@router.get("/search/all")
def search_business_routes(
    q: str = Query(min_length=1, max_length=160),
    _session: LoginSession = Depends(get_current_session),
    db: Session = Depends(get_db),
):
    needle = q.strip().casefold()
    results = []
    identity_by_ip = {
        item.ip_address: item
        for item in db.scalars(select(IpIdentity)).all()
    }
    items = db.scalars(_route_query().order_by(Route.sort_order, Route.id)).unique().all()
    for item in items:
        route = business_route_json(item)
        candidates: list[tuple[str, str, str | None]] = [
            ("线路名称", route["name"], None),
            ("状态", route["status"], None),
            ("到期时间", route["expires_on"] or "", None),
            ("标签", " ".join(route["tags"]), None),
            ("来源", route["source"], None),
            ("分流模式", {"ai": "AI 分流", "full_proxy": "全流量分流 链式代理"}.get(route["split_mode"], ""), None),
            ("线路备注", route["notes"], None),
        ]
        candidates.extend((f"补充信息 · {key}", f"{key} {value}", None) for key, value in route["extra"].items())
        candidates.extend(("使用者", person["name"], None) for person in route["people"])
        identity_hits: list[dict[str, str | None]] = []
        for step in route["steps"]:
            candidates.extend([
                (f"{step['role_label']}名称", step["label"], step["id"]),
                (f"{step['role_label']} IP/地址", step["address"], step["id"]),
                (f"{step['role_label']}域名", step["domain"], step["id"]),
                (f"{step['role_label']}端口", str(step["port"] or ""), step["id"]),
                (f"{step['role_label']}协议 / 转发类型", step["protocol_type"], step["id"]),
                (f"{step['role_label']}传输方式", step["transport"] or "", step["id"]),
                (f"{step['role_label']}面板", step["panel_name"], step["id"]),
                (f"{step['role_label']}别名", step["aliases"], step["id"]),
                (f"{step['role_label']}备注", step["notes"], step["id"]),
            ])
            identity = identity_by_ip.get(step["normalized_ip"] or "")
            if identity and needle in identity.server_name.casefold():
                identity_hits.append({
                    "field": f"{step['role_label']} IP 识别",
                    "value": step["address"],
                    "step_id": step["id"],
                })
        for output in route["split_outputs"]:
            candidates.extend([
                ("分流出口名称", output["label"], output["id"]),
                ("分流出口 IP/地址", output["address"], output["id"]),
                ("分流出口域名", output["domain"], output["id"]),
                ("分流出口端口", str(output["port"] or ""), output["id"]),
                ("分流出口协议 / 转发类型", output["protocol_type"], output["id"]),
                ("分流出口传输方式", output["transport"] or "", output["id"]),
                ("分流出口面板", output["panel_name"], output["id"]),
                ("分流出口别名", output["aliases"], output["id"]),
                ("分流出口备注", output["notes"], output["id"]),
            ])
            identity = identity_by_ip.get(output["normalized_ip"] or "")
            if identity and needle in identity.server_name.casefold():
                identity_hits.append({
                    "field": "分流出口 IP 识别",
                    "value": output["address"],
                    "step_id": output["id"],
                })
        hits = identity_hits + [
            {"field": field, "value": value, "step_id": step_id}
            for field, value, step_id in candidates
            if value and needle in value.casefold()
        ]
        if hits:
            results.append({"route": route, "hits": hits[:8]})
    total = len(results)
    return {"query": q.strip(), "results": results[:100], "total": total, "truncated": total > 100}
