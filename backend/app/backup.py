import json
import os
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from .models import (
    Assignment, Connection, Endpoint, Host, InfoCard, Panel, Person, Route, RouteCanvasEdge,
    RouteCanvasNode, RouteConnection, RoutePerson,
)


BACKUP_DIR = Path(os.getenv("LINEATLAS_BACKUP_DIR", Path(__file__).resolve().parents[2] / "backups"))
BACKUP_DIR.mkdir(parents=True, exist_ok=True)


TABLES = [Panel, Host, Endpoint, Connection, Route, RouteConnection, Person, Assignment, RoutePerson, RouteCanvasNode, RouteCanvasEdge, InfoCard]


def export_data(db: Session) -> dict[str, Any]:
    panels = db.scalars(select(Panel)).all()
    hosts = db.scalars(select(Host)).all()
    endpoints = db.scalars(select(Endpoint)).all()
    connections = db.scalars(select(Connection)).all()
    routes = db.scalars(select(Route)).all()
    route_connections = db.scalars(select(RouteConnection)).all()
    persons = db.scalars(select(Person)).all()
    assignments = db.scalars(select(Assignment)).all()
    route_people = db.scalars(select(RoutePerson)).all()
    canvas_nodes = db.scalars(select(RouteCanvasNode)).all()
    canvas_edges = db.scalars(select(RouteCanvasEdge)).all()
    info_cards = db.scalars(select(InfoCard)).all()

    def common(item):
        return {"id": item.id, "notes": item.notes, "is_demo": item.is_demo}

    return {
        "format": "lineatlas.v2",
        "exported_at": datetime.now(timezone.utc).isoformat(),
        "panels": [{**common(x), "name": x.name, "software": x.software, "ownership": x.ownership} for x in panels],
        "hosts": [{**common(x), "name": x.name, "address": x.address, "region": x.region, "provider": x.provider, "aliases": x.aliases, "role": x.role} for x in hosts],
        "endpoints": [{**common(x), "host_id": x.host_id, "port": x.port, "protocol": x.protocol, "purpose": x.purpose, "service_name": x.service_name, "panel_id": x.panel_id, "status": x.status, "split_mode": x.split_mode} for x in endpoints],
        "connections": [{"id": x.id, "upstream_endpoint_id": x.upstream_endpoint_id, "downstream_endpoint_id": x.downstream_endpoint_id, "panel_id": x.panel_id, "forward_type": x.forward_type, "description": x.description, "verification_status": x.verification_status, "is_demo": x.is_demo} for x in connections],
        "routes": [{**common(x), "name": x.name, "status": x.status, "tags": json.loads(x.tags or "[]"), "connection_ids": [s.connection_id for s in sorted(x.segments, key=lambda s: s.position)]} for x in routes],
        "persons": [{**common(x), "name": x.name} for x in persons],
        "assignments": [{"id": x.id, "person_id": x.person_id, "endpoint_id": x.endpoint_id, "route_id": x.route_id, "notes": x.notes, "is_demo": x.is_demo} for x in assignments],
        "route_people": [{"id": x.id, "route_id": x.route_id, "person_id": x.person_id, "notes": x.notes} for x in route_people],
        "canvas_nodes": [{"id": x.id, "route_id": x.route_id, "endpoint_id": x.endpoint_id, "x": x.x, "y": x.y, "label_override": x.label_override, "display": json.loads(x.display_json or "{}")} for x in canvas_nodes],
        "canvas_edges": [{"id": x.id, "route_id": x.route_id, "source_node_id": x.source_node_id, "target_node_id": x.target_node_id, "connection_id": x.connection_id, "label": x.label, "style": json.loads(x.style_json or "{}")} for x in canvas_edges],
        "info_cards": [{"id": x.id, "route_id": x.route_id, "anchor_type": x.anchor_type, "node_id": x.node_id, "edge_id": x.edge_id, "endpoint_id": x.endpoint_id, "title": x.title, "color": x.color, "description": x.description, "fields": json.loads(x.fields_json or "[]"), "position_x": x.position_x, "position_y": x.position_y, "sort_order": x.sort_order, "is_demo": x.is_demo} for x in info_cards],
    }


def create_snapshot(db: Session, label: str = "manual") -> Path:
    safe_label = "".join(char for char in label if char.isalnum() or char in "-_")[:40] or "backup"
    stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    path = BACKUP_DIR / f"lineatlas-{stamp}-{safe_label}.json"
    path.write_text(json.dumps(export_data(db), ensure_ascii=False, indent=2), encoding="utf-8")
    os.chmod(path, 0o600)
    return path


def clear_business_data(db: Session) -> None:
    for model in reversed(TABLES):
        db.execute(delete(model))
    db.flush()


def _add_current(db: Session, payload: dict[str, Any]) -> dict[str, Any]:
    warnings: list[str] = []
    for item in payload.get("panels", []):
        db.add(Panel(**{key: item.get(key) for key in ("id", "name", "software", "ownership", "notes", "is_demo") if key in item}))
    for item in payload.get("hosts", []):
        db.add(Host(**{key: item.get(key) for key in ("id", "name", "address", "region", "provider", "aliases", "role", "notes", "is_demo") if key in item}))
    db.flush()
    for item in payload.get("endpoints", []):
        db.add(Endpoint(**{key: item.get(key) for key in ("id", "host_id", "port", "protocol", "purpose", "service_name", "panel_id", "notes", "status", "split_mode", "is_demo") if key in item}))
    db.flush()
    for item in payload.get("connections", []):
        db.add(Connection(**{key: item.get(key) for key in ("id", "upstream_endpoint_id", "downstream_endpoint_id", "panel_id", "forward_type", "description", "verification_status", "is_demo") if key in item}))
    for item in payload.get("persons", []):
        db.add(Person(**{key: item.get(key) for key in ("id", "name", "notes", "is_demo") if key in item}))
    db.flush()
    for item in payload.get("routes", []):
        values = {key: item.get(key) for key in ("id", "name", "notes", "status", "is_demo") if key in item}
        values["tags"] = json.dumps(item.get("tags", []), ensure_ascii=False)
        route = Route(**values)
        db.add(route)
        db.flush()
        for position, connection_id in enumerate(item.get("connection_ids", [])):
            db.add(RouteConnection(route_id=route.id, connection_id=connection_id, position=position))
    db.flush()
    for item in payload.get("assignments", []):
        db.add(Assignment(**{key: item.get(key) for key in ("id", "person_id", "endpoint_id", "route_id", "notes", "is_demo") if key in item}))
    db.flush()
    for item in payload.get("route_people", []):
        db.add(RoutePerson(**{key: item.get(key) for key in ("id", "route_id", "person_id", "notes") if key in item}))
    for item in payload.get("canvas_nodes", []):
        values = {key: item.get(key) for key in ("id", "route_id", "endpoint_id", "x", "y", "label_override") if key in item}
        values["display_json"] = json.dumps(item.get("display", {}), ensure_ascii=False)
        db.add(RouteCanvasNode(**values))
    db.flush()
    for item in payload.get("canvas_edges", []):
        values = {key: item.get(key) for key in ("id", "route_id", "source_node_id", "target_node_id", "connection_id", "label") if key in item}
        values["style_json"] = json.dumps(item.get("style", {}), ensure_ascii=False)
        db.add(RouteCanvasEdge(**values))
    db.flush()
    for item in payload.get("info_cards", []):
        values = {key: item.get(key) for key in ("id", "route_id", "anchor_type", "node_id", "edge_id", "endpoint_id", "title", "color", "description", "position_x", "position_y", "sort_order", "is_demo") if key in item}
        values["fields_json"] = json.dumps(item.get("fields", []), ensure_ascii=False)
        db.add(InfoCard(**values))
    return {"format": payload.get("format", "lineatlas.v1"), "warnings": warnings}


def _hydrate_canvas_for_routes(db: Session) -> None:
    for route in db.scalars(select(Route)).all():
        if db.scalar(select(RouteCanvasNode.id).where(RouteCanvasNode.route_id == route.id).limit(1)):
            continue
        node_by_endpoint: dict[str, RouteCanvasNode] = {}
        for position, segment in enumerate(sorted(route.segments, key=lambda value: value.position)):
            connection = db.get(Connection, segment.connection_id)
            if not connection:
                continue
            for endpoint_id, x in ((connection.upstream_endpoint_id, 100 + position * 220), (connection.downstream_endpoint_id, 300 + position * 220)):
                if endpoint_id not in node_by_endpoint:
                    node_by_endpoint[endpoint_id] = RouteCanvasNode(route_id=route.id, endpoint_id=endpoint_id, x=x, y=160)
                    db.add(node_by_endpoint[endpoint_id])
            db.flush()
            db.add(RouteCanvasEdge(
                route_id=route.id, source_node_id=node_by_endpoint[connection.upstream_endpoint_id].id,
                target_node_id=node_by_endpoint[connection.downstream_endpoint_id].id, connection_id=connection.id,
            ))
    db.flush()
    existing = {(item.route_id, item.person_id) for item in db.scalars(select(RoutePerson)).all()}
    for assignment in db.scalars(select(Assignment).where(Assignment.route_id.is_not(None))).all():
        key = (assignment.route_id, assignment.person_id)
        if key not in existing:
            db.add(RoutePerson(route_id=assignment.route_id, person_id=assignment.person_id))
            existing.add(key)


def _legacy_role(value: str) -> str:
    return {"前置": "entry", "IX 中转": "ix", "落地": "landing", "家宽出口": "exit"}.get(value, "other")


def _add_legacy(db: Session, payload: dict[str, Any]) -> dict[str, Any]:
    warnings = ["检测到原型 nodes/links/routes/allocations 格式，已执行端口级迁移。", "原型未记录协议，迁移端口统一标记为 TCP+UDP。"]
    host_map: dict[str, Host] = {}
    panel_map: dict[str, Panel] = {}
    endpoint_map: dict[tuple[str, int], Endpoint] = {}
    connection_map: dict[str, Connection] = {}

    for node in payload.get("nodes", []):
        host = Host(name=node.get("name") or f"迁移资产 {node.get('id')}", address=node.get("ip", ""), role=_legacy_role(node.get("type", "")), notes=node.get("note", ""))
        db.add(host)
        db.flush()
        host_map[str(node.get("id"))] = host

    def panel_for(name: str) -> Panel | None:
        name = (name or "").strip()
        if not name:
            return None
        if name not in panel_map:
            panel_map[name] = Panel(name=name, software="", ownership="third_party", notes="从原型迁移")
            db.add(panel_map[name])
            db.flush()
        return panel_map[name]

    def endpoint_for(node_id: str, raw_port: Any, panel: Panel | None, purpose: str) -> Endpoint:
        try:
            port = int(raw_port) if raw_port not in (None, "") else None
        except (TypeError, ValueError):
            port = None
            warnings.append(f"资产 {node_id} 存在非法端口，已按未填写端口迁移，请人工核实。")
        key = (node_id, port)
        if key not in endpoint_map:
            endpoint_map[key] = Endpoint(host_id=host_map[node_id].id, port=port, protocol="tcp_udp" if port is not None else None, purpose=purpose, panel_id=panel.id if panel else None, notes="从原型迁移", status="active")
            db.add(endpoint_map[key])
            db.flush()
        return endpoint_map[key]

    for link in payload.get("links", []):
        source_node = str(link.get("from"))
        target_node = str(link.get("to"))
        if source_node not in host_map or target_node not in host_map:
            warnings.append(f"跳过关系 {link.get('id')}：引用不存在的资产。")
            continue
        panel = panel_for(link.get("panel", ""))
        source = endpoint_for(source_node, link.get("fromPort"), panel, "迁移上游端口")
        target = endpoint_for(target_node, link.get("toPort"), panel, "迁移下游端口")
        connection = Connection(upstream_endpoint_id=source.id, downstream_endpoint_id=target.id, panel_id=panel.id if panel else None, forward_type="legacy_migrated", description=link.get("note", ""), verification_status="pending")
        db.add(connection)
        db.flush()
        connection_map[str(link.get("id"))] = connection

    route_map: dict[str, Route] = {}
    internal_bridge_map: dict[tuple[str, str], Connection] = {}
    for legacy_route in payload.get("routes", []):
        selected: list[Connection] = []
        previous: Connection | None = None
        for legacy_link_id in legacy_route.get("linkIds", []):
            current = connection_map.get(str(legacy_link_id))
            if not current:
                warnings.append(f"线路 {legacy_route.get('name')} 跳过不存在的关系 {legacy_link_id}。")
                continue
            if previous and previous.downstream_endpoint_id != current.upstream_endpoint_id:
                previous_endpoint = db.get(Endpoint, previous.downstream_endpoint_id)
                current_endpoint = db.get(Endpoint, current.upstream_endpoint_id)
                if previous_endpoint and current_endpoint and previous_endpoint.host_id == current_endpoint.host_id:
                    bridge_key = (previous_endpoint.id, current_endpoint.id)
                    bridge = internal_bridge_map.get(bridge_key)
                    if not bridge:
                        bridge = Connection(upstream_endpoint_id=previous_endpoint.id, downstream_endpoint_id=current_endpoint.id, forward_type="confirmed_internal_handoff", description="由原型确认线路生成的同机端口衔接，请人工核实", verification_status="pending")
                        db.add(bridge)
                        db.flush()
                        internal_bridge_map[bridge_key] = bridge
                    selected.append(bridge)
                    warnings.append(f"线路 {legacy_route.get('name')} 在同一服务器的不同端口间生成待核实衔接。")
                else:
                    warnings.append(f"线路 {legacy_route.get('name')} 存在不连续关系，已保留关系但未自动伪造跨服务器连接。")
            selected.append(current)
            previous = current
        if not selected:
            continue
        route = Route(name=legacy_route.get("name") or f"迁移线路 {legacy_route.get('id')}", notes="从原型迁移，需人工复核")
        db.add(route)
        db.flush()
        route_map[str(legacy_route.get("id"))] = route
        for position, connection in enumerate(selected):
            db.add(RouteConnection(route_id=route.id, connection_id=connection.id, position=position))

    person_map: dict[str, Person] = {}
    for allocation in payload.get("allocations", []):
        person_name = (allocation.get("person") or "未命名使用者").strip()
        if person_name not in person_map:
            person_map[person_name] = Person(name=person_name, notes="从原型迁移")
            db.add(person_map[person_name])
            db.flush()
        node_id = str(allocation.get("nodeId"))
        if node_id not in host_map:
            warnings.append(f"跳过分配 {allocation.get('id')}：资产不存在。")
            continue
        endpoint = endpoint_for(node_id, allocation.get("port"), None, "迁移分配端口")
        route = route_map.get(str(allocation.get("routeId"))) if allocation.get("routeId") else None
        db.add(Assignment(person_id=person_map[person_name].id, endpoint_id=endpoint.id, route_id=route.id if route else None, notes=allocation.get("note", "")))
    return {"format": "prototype.v1", "warnings": list(dict.fromkeys(warnings))}


def import_data(db: Session, payload: dict[str, Any], mode: str = "replace") -> dict[str, Any]:
    if mode == "replace":
        create_snapshot(db, "before-import")
        clear_business_data(db)
    try:
        if payload.get("format") in {"lineatlas.v1", "lineatlas.v2"} or "hosts" in payload:
            result = _add_current(db, payload)
        elif all(key in payload for key in ("nodes", "links", "routes", "allocations")):
            result = _add_legacy(db, payload)
        else:
            raise ValueError("无法识别的 JSON 格式")
        _hydrate_canvas_for_routes(db)
        db.commit()
    except Exception:
        db.rollback()
        raise
    result["counts"] = {key: len(value) for key, value in export_data(db).items() if isinstance(value, list)}
    return result
