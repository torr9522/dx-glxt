import json
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import delete, func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, joinedload

from .auth import get_current_session, get_db, require_csrf
from .models import (
    Assignment, Connection, Endpoint, Host, InfoCard, LoginSession, Panel, Person, Route,
    RouteCanvasEdge, RouteCanvasNode, RouteConnection, RoutePerson,
)
from .schemas import RouteSummaryInput, RouteWorkspaceInput


router = APIRouter(prefix="/api/workspace", tags=["workspace"])


def _loads(value: str, fallback):
    try:
        return json.loads(value)
    except (TypeError, ValueError):
        return fallback


def _route_or_404(db: Session, route_id: str) -> Route:
    route = db.get(Route, route_id)
    if not route:
        raise HTTPException(status_code=404, detail="线路不存在")
    return route


def route_summary(db: Session, route: Route) -> dict:
    people = db.scalars(
        select(RoutePerson).where(RoutePerson.route_id == route.id).options(joinedload(RoutePerson.person))
    ).unique().all()
    return {
        "id": route.id, "name": route.name, "notes": route.notes, "tags": _loads(route.tags, []),
        "status": route.status, "is_demo": route.is_demo, "updated_at": route.updated_at.isoformat(),
        "people": [{"id": item.person.id, "name": item.person.name} for item in people],
        "node_count": db.scalar(select(func.count()).select_from(RouteCanvasNode).where(RouteCanvasNode.route_id == route.id)),
        "edge_count": db.scalar(select(func.count()).select_from(RouteCanvasEdge).where(RouteCanvasEdge.route_id == route.id)),
        "card_count": db.scalar(select(func.count()).select_from(InfoCard).where(InfoCard.route_id == route.id)),
    }


def _endpoint_json(endpoint: Endpoint) -> dict:
    return {
        "id": endpoint.id, "host_id": endpoint.host_id, "host_name": endpoint.host.name,
        "port": endpoint.port, "protocol": endpoint.protocol, "purpose": endpoint.purpose,
        "service_name": endpoint.service_name, "panel_id": endpoint.panel_id,
        "panel_name": endpoint.panel.name if endpoint.panel else None, "notes": endpoint.notes,
        "status": endpoint.status, "split_mode": endpoint.split_mode, "is_demo": endpoint.is_demo,
        "host": {
            "id": endpoint.host.id, "name": endpoint.host.name, "address": endpoint.host.address,
            "region": endpoint.host.region, "provider": endpoint.host.provider, "aliases": endpoint.host.aliases,
            "role": endpoint.host.role, "notes": endpoint.host.notes,
        },
    }


def workspace_json(db: Session, route: Route) -> dict:
    nodes = db.scalars(
        select(RouteCanvasNode).where(RouteCanvasNode.route_id == route.id)
        .options(joinedload(RouteCanvasNode.endpoint).joinedload(Endpoint.host), joinedload(RouteCanvasNode.endpoint).joinedload(Endpoint.panel))
        .order_by(RouteCanvasNode.created_at)
    ).unique().all()
    edges = db.scalars(
        select(RouteCanvasEdge).where(RouteCanvasEdge.route_id == route.id)
        .options(joinedload(RouteCanvasEdge.connection).joinedload(Connection.panel))
        .order_by(RouteCanvasEdge.created_at)
    ).unique().all()
    cards = db.scalars(select(InfoCard).where(InfoCard.route_id == route.id).order_by(InfoCard.sort_order, InfoCard.created_at)).all()
    return {
        "route": route_summary(db, route),
        "nodes": [{
            "id": item.id, "endpoint_id": item.endpoint_id, "x": item.x, "y": item.y,
            "label_override": item.label_override, "display": _loads(item.display_json, {}),
            "endpoint": _endpoint_json(item.endpoint),
        } for item in nodes],
        "edges": [{
            "id": item.id, "source_node_id": item.source_node_id, "target_node_id": item.target_node_id,
            "connection_id": item.connection_id, "panel_id": item.connection.panel_id,
            "panel_name": item.connection.panel.name if item.connection.panel else None,
            "forward_type": item.connection.forward_type, "description": item.connection.description,
            "verification_status": item.connection.verification_status, "label": item.label,
            "style": _loads(item.style_json, {}),
        } for item in edges],
        "cards": [{
            "id": item.id, "anchor_type": item.anchor_type, "node_id": item.node_id,
            "edge_id": item.edge_id, "endpoint_id": item.endpoint_id, "title": item.title,
            "color": item.color, "description": item.description, "fields": _loads(item.fields_json, []),
            "position_x": item.position_x, "position_y": item.position_y, "sort_order": item.sort_order,
        } for item in cards],
    }


def _set_people(db: Session, route: Route, person_ids: list[str]) -> None:
    unique_ids = list(dict.fromkeys(person_ids))
    if unique_ids:
        found = set(db.scalars(select(Person.id).where(Person.id.in_(unique_ids))).all())
        missing = [value for value in unique_ids if value not in found]
        if missing:
            raise HTTPException(status_code=422, detail="使用者不存在")
    db.execute(delete(RoutePerson).where(RoutePerson.route_id == route.id))
    for person_id in unique_ids:
        db.add(RoutePerson(route_id=route.id, person_id=person_id))


def _apply_summary(db: Session, route: Route, payload: RouteSummaryInput) -> None:
    route.name = payload.name.strip()
    route.notes = payload.notes
    route.tags = json.dumps(list(dict.fromkeys(value.strip() for value in payload.tags if value.strip())), ensure_ascii=False)
    route.status = payload.status
    route.updated_at = datetime.now(timezone.utc)
    _set_people(db, route, payload.person_ids)


@router.get("/routes")
def list_workspace_routes(_session: LoginSession = Depends(get_current_session), db: Session = Depends(get_db)):
    routes = db.scalars(select(Route).order_by(Route.updated_at.desc(), Route.name)).all()
    return [route_summary(db, route) for route in routes]


@router.post("/routes", status_code=201)
def create_workspace_route(payload: RouteSummaryInput, _session: LoginSession = Depends(require_csrf), db: Session = Depends(get_db)):
    route = Route(name=payload.name.strip(), notes=payload.notes, status=payload.status, tags="[]")
    db.add(route)
    try:
        db.flush()
        _apply_summary(db, route, payload)
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=409, detail="线路名称已存在") from None
    return route_summary(db, route)


@router.put("/routes/{route_id}")
def update_workspace_route(route_id: str, payload: RouteSummaryInput, _session: LoginSession = Depends(require_csrf), db: Session = Depends(get_db)):
    route = _route_or_404(db, route_id)
    try:
        _apply_summary(db, route, payload)
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=409, detail="线路名称已存在") from None
    return route_summary(db, route)


@router.delete("/routes/{route_id}")
def delete_workspace_route(route_id: str, _session: LoginSession = Depends(require_csrf), db: Session = Depends(get_db)):
    route = _route_or_404(db, route_id)
    assignment_count = db.scalar(select(func.count()).select_from(Assignment).where(Assignment.route_id == route_id))
    if assignment_count:
        raise HTTPException(status_code=409, detail=f"仍被 {assignment_count} 条使用者端口分配引用")
    db.delete(route)
    db.commit()
    return {"ok": True, "global_assets_preserved": True}


@router.get("/routes/{route_id}/graph")
def get_workspace(route_id: str, _session: LoginSession = Depends(get_current_session), db: Session = Depends(get_db)):
    return workspace_json(db, _route_or_404(db, route_id))


@router.put("/routes/{route_id}/graph")
def save_workspace(route_id: str, payload: RouteWorkspaceInput, _session: LoginSession = Depends(require_csrf), db: Session = Depends(get_db)):
    route = _route_or_404(db, route_id)
    node_ids = [item.id for item in payload.nodes]
    edge_ids = [item.id for item in payload.edges]
    if len(node_ids) != len(set(node_ids)) or len(edge_ids) != len(set(edge_ids)):
        raise HTTPException(status_code=422, detail="画布节点或连接 ID 重复")
    endpoint_ids = {item.endpoint_id for item in payload.nodes}
    endpoints = {item.id: item for item in db.scalars(select(Endpoint).where(Endpoint.id.in_(endpoint_ids))).all()} if endpoint_ids else {}
    if set(endpoints) != endpoint_ids:
        raise HTTPException(status_code=422, detail="画布引用了不存在的 Endpoint")
    node_by_id = {item.id: item for item in payload.nodes}
    resolved_edges: list[tuple] = []
    for item in payload.edges:
        source = node_by_id.get(item.source_node_id)
        target = node_by_id.get(item.target_node_id)
        if not source or not target or source.id == target.id:
            raise HTTPException(status_code=422, detail="连接必须引用本线路中两个不同节点")
        if item.panel_id and not db.get(Panel, item.panel_id):
            raise HTTPException(status_code=422, detail="连接引用的面板不存在")
        connection = db.get(Connection, item.connection_id) if item.connection_id else None
        if connection and (connection.upstream_endpoint_id != source.endpoint_id or connection.downstream_endpoint_id != target.endpoint_id):
            raise HTTPException(status_code=422, detail="真实 Connection 与画布连接端点不一致")
        if not connection:
            connection = db.scalar(select(Connection).where(
                Connection.upstream_endpoint_id == source.endpoint_id,
                Connection.downstream_endpoint_id == target.endpoint_id,
            ))
        if not connection:
            connection = Connection(upstream_endpoint_id=source.endpoint_id, downstream_endpoint_id=target.endpoint_id)
            db.add(connection)
            db.flush()
        connection.panel_id = item.panel_id
        connection.forward_type = item.forward_type
        connection.description = item.description
        connection.verification_status = item.verification_status
        resolved_edges.append((item, connection))

    for card in payload.cards:
        if card.anchor_type == "node" and card.node_id not in node_by_id:
            raise HTTPException(status_code=422, detail="信息卡引用的节点不存在")
        if card.anchor_type == "edge" and card.edge_id not in set(edge_ids):
            raise HTTPException(status_code=422, detail="信息卡引用的连接不存在")
        if card.anchor_type == "endpoint" and card.endpoint_id not in endpoints:
            raise HTTPException(status_code=422, detail="信息卡引用的 Endpoint 不在当前线路")

    db.execute(delete(InfoCard).where(InfoCard.route_id == route_id))
    db.execute(delete(RouteCanvasEdge).where(RouteCanvasEdge.route_id == route_id))
    db.execute(delete(RouteCanvasNode).where(RouteCanvasNode.route_id == route_id))
    db.execute(delete(RouteConnection).where(RouteConnection.route_id == route_id))
    db.flush()
    for item in payload.nodes:
        db.add(RouteCanvasNode(
            id=item.id, route_id=route_id, endpoint_id=item.endpoint_id, x=item.x, y=item.y,
            label_override=item.label_override, display_json=json.dumps(item.display, ensure_ascii=False),
        ))
    db.flush()
    seen_connections: set[str] = set()
    for position, (item, connection) in enumerate(resolved_edges):
        db.add(RouteCanvasEdge(
            id=item.id, route_id=route_id, source_node_id=item.source_node_id,
            target_node_id=item.target_node_id, connection_id=connection.id, label=item.label,
            style_json=json.dumps(item.style, ensure_ascii=False),
        ))
        if connection.id not in seen_connections:
            db.add(RouteConnection(route_id=route_id, connection_id=connection.id, position=len(seen_connections)))
            seen_connections.add(connection.id)
    db.flush()
    for card in payload.cards:
        db.add(InfoCard(
            id=card.id, route_id=route_id, anchor_type=card.anchor_type,
            node_id=card.node_id if card.anchor_type == "node" else None,
            edge_id=card.edge_id if card.anchor_type == "edge" else None,
            endpoint_id=card.endpoint_id if card.anchor_type == "endpoint" else None,
            title=card.title, color=card.color, description=card.description,
            fields_json=json.dumps([field.model_dump() for field in card.fields], ensure_ascii=False),
            position_x=card.position_x, position_y=card.position_y, sort_order=card.sort_order,
            is_demo=route.is_demo,
        ))
    route.updated_at = datetime.now(timezone.utc)
    db.commit()
    return workspace_json(db, route)


@router.get("/options")
def workspace_options(_session: LoginSession = Depends(get_current_session), db: Session = Depends(get_db)):
    endpoints = db.scalars(
        select(Endpoint).options(joinedload(Endpoint.host), joinedload(Endpoint.panel)).join(Host).order_by(Host.name, Endpoint.port)
    ).unique().all()
    return {
        "endpoints": [_endpoint_json(item) for item in endpoints],
        "persons": [{"id": item.id, "name": item.name, "notes": item.notes} for item in db.scalars(select(Person).order_by(Person.name)).all()],
        "panels": [{"id": item.id, "name": item.name, "software": item.software} for item in db.scalars(select(Panel).order_by(Panel.name)).all()],
    }


def _contains(value, needle: str) -> bool:
    return needle in str(value or "").lower()


@router.get("/search")
def workspace_search(q: str = Query(min_length=1, max_length=160), _session: LoginSession = Depends(get_current_session), db: Session = Depends(get_db)):
    needle = q.strip().lower()
    results: list[dict] = []
    seen: set[tuple] = set()

    def add(kind: str, object_id: str, route: Route, label: str, detail: str, field: str, focus_type: str, focus_id: str):
        key = (kind, object_id, route.id, field)
        if key not in seen:
            seen.add(key)
            results.append({
                "type": kind, "id": object_id, "label": label, "detail": detail, "match_field": field,
                "route_id": route.id, "route_name": route.name, "focus_type": focus_type, "focus_id": focus_id,
            })

    routes = db.scalars(select(Route)).all()
    route_by_id = {item.id: item for item in routes}
    for route in routes:
        for field, value in (("线路名称", route.name), ("备注", route.notes), ("标签", " ".join(_loads(route.tags, [])))):
            if _contains(value, needle):
                add("route", route.id, route, route.name, str(value), field, "route", route.id)

    route_people = db.scalars(select(RoutePerson).options(joinedload(RoutePerson.person), joinedload(RoutePerson.route))).unique().all()
    for item in route_people:
        if _contains(item.person.name, needle) or _contains(item.person.notes, needle):
            add("person", item.person_id, item.route, item.person.name, item.person.notes, "使用者", "route", item.route_id)

    nodes = db.scalars(
        select(RouteCanvasNode).options(
            joinedload(RouteCanvasNode.route), joinedload(RouteCanvasNode.endpoint).joinedload(Endpoint.host),
            joinedload(RouteCanvasNode.endpoint).joinedload(Endpoint.panel),
        )
    ).unique().all()
    numeric = needle.isdigit()
    for item in nodes:
        endpoint, host = item.endpoint, item.endpoint.host
        fields = [
            ("服务器", host.name), ("IP / 域名", host.address), ("别名", host.aliases),
            ("地区", host.region), ("服务商", host.provider), ("服务器备注", host.notes),
            ("端口", endpoint.port), ("协议", endpoint.protocol), ("用途", endpoint.purpose),
            ("服务名称", endpoint.service_name), ("Endpoint 备注", endpoint.notes),
            ("面板", endpoint.panel.name if endpoint.panel else ""),
            ("面板软件", endpoint.panel.software if endpoint.panel else ""),
        ]
        for field, value in fields:
            matched = str(endpoint.port).startswith(needle) if numeric and field == "端口" and endpoint.port is not None else _contains(value, needle)
            if matched:
                port = f":{endpoint.port}" if endpoint.port is not None else ""
                add("endpoint", endpoint.id, item.route, f"{host.name}{port}", str(value or ""), field, "node", item.id)

    edges = db.scalars(
        select(RouteCanvasEdge).options(joinedload(RouteCanvasEdge.route), joinedload(RouteCanvasEdge.connection).joinedload(Connection.panel))
    ).unique().all()
    for item in edges:
        values = (("转发说明", item.connection.description), ("转发类型", item.connection.forward_type), ("面板", item.connection.panel.name if item.connection.panel else ""))
        for field, value in values:
            if _contains(value, needle):
                add("connection", item.connection_id, item.route, item.label or "转发连接", str(value or ""), field, "edge", item.id)

    cards = db.scalars(select(InfoCard).options(joinedload(InfoCard.route))).unique().all()
    for card in cards:
        for field, value in (("信息卡名称", card.title), ("信息卡说明", card.description)):
            if _contains(value, needle):
                add("card", card.id, card.route, card.title, str(value), field, "card", card.id)
        for custom in _loads(card.fields_json, []):
            if _contains(custom.get("name"), needle):
                add("card", card.id, card.route, card.title, str(custom.get("name")), "自定义字段名称", "card", card.id)
            if _contains(custom.get("value"), needle):
                add("card", card.id, card.route, card.title, f"{custom.get('name')}：{custom.get('value')}", "自定义字段内容", "card", card.id)

    return {"query": q.strip(), "results": results[:100], "truncated": len(results) > 100, "limit": 100}
