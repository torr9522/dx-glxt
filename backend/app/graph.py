from collections import defaultdict, deque
from dataclasses import dataclass

from sqlalchemy import String, cast, or_, select
from sqlalchemy.orm import Session, joinedload

from .models import Assignment, Connection, Endpoint, Host, Panel, Person, Route, RouteConnection


MAX_DEPTH = 12
MAX_PATHS = 80
MAX_CONTEXTS = 40
MAX_GRAPH_NODES = 160


def endpoint_dict(endpoint: Endpoint) -> dict:
    return {
        "id": endpoint.id,
        "port": endpoint.port,
        "protocol": endpoint.protocol,
        "purpose": endpoint.purpose,
        "service_name": endpoint.service_name,
        "status": endpoint.status,
        "split_mode": endpoint.split_mode,
        "notes": endpoint.notes,
        "is_demo": endpoint.is_demo,
        "host": {
            "id": endpoint.host.id,
            "name": endpoint.host.name,
            "address": endpoint.host.address,
            "region": endpoint.host.region,
            "role": endpoint.host.role,
        },
        "panel": {"id": endpoint.panel.id, "name": endpoint.panel.name, "software": endpoint.panel.software}
        if endpoint.panel
        else None,
    }


def connection_dict(connection: Connection) -> dict:
    return {
        "id": connection.id,
        "upstream_endpoint_id": connection.upstream_endpoint_id,
        "downstream_endpoint_id": connection.downstream_endpoint_id,
        "forward_type": connection.forward_type,
        "description": connection.description,
        "verification_status": connection.verification_status,
        "panel": {"id": connection.panel.id, "name": connection.panel.name} if connection.panel else None,
    }


def _load_graph(db: Session):
    endpoints = db.scalars(
        select(Endpoint).options(joinedload(Endpoint.host), joinedload(Endpoint.panel))
    ).unique().all()
    connections = db.scalars(select(Connection).options(joinedload(Connection.panel))).unique().all()
    endpoint_by_id = {item.id: item for item in endpoints}
    outgoing: dict[str, list[Connection]] = defaultdict(list)
    incoming: dict[str, list[Connection]] = defaultdict(list)
    for connection in connections:
        outgoing[connection.upstream_endpoint_id].append(connection)
        incoming[connection.downstream_endpoint_id].append(connection)
    return endpoint_by_id, outgoing, incoming


@dataclass
class TraceBudget:
    paths: int = 0
    truncated: bool = False


def _tree(
    endpoint_id: str,
    direction: str,
    endpoint_by_id: dict[str, Endpoint],
    outgoing: dict[str, list[Connection]],
    incoming: dict[str, list[Connection]],
    budget: TraceBudget,
    seen: frozenset[str],
    depth: int,
) -> dict:
    endpoint = endpoint_by_id[endpoint_id]
    node = {
        "endpoint": endpoint_dict(endpoint),
        "shared": len(incoming[endpoint_id]) > 1 or len(outgoing[endpoint_id]) > 1,
        "cycle": endpoint_id in seen,
        "depth_limited": depth >= MAX_DEPTH,
        "children": [],
    }
    if node["cycle"] or node["depth_limited"]:
        if node["depth_limited"]:
            budget.truncated = True
        return node
    edges = outgoing[endpoint_id] if direction == "downstream" else incoming[endpoint_id]
    if not edges:
        budget.paths += 1
        if budget.paths >= MAX_PATHS:
            budget.truncated = True
        return node
    next_seen = seen | {endpoint_id}
    for edge in edges:
        if budget.paths >= MAX_PATHS:
            budget.truncated = True
            break
        next_id = edge.downstream_endpoint_id if direction == "downstream" else edge.upstream_endpoint_id
        child = _tree(next_id, direction, endpoint_by_id, outgoing, incoming, budget, next_seen, depth + 1)
        node["children"].append({"connection": connection_dict(edge), "node": child})
    return node


def _context_for_endpoint(db: Session, endpoint_id: str, endpoint_by_id, outgoing, incoming) -> dict:
    upstream_budget = TraceBudget()
    downstream_budget = TraceBudget()
    upstream = _tree(endpoint_id, "upstream", endpoint_by_id, outgoing, incoming, upstream_budget, frozenset(), 0)
    downstream = _tree(endpoint_id, "downstream", endpoint_by_id, outgoing, incoming, downstream_budget, frozenset(), 0)

    graph_endpoint_ids = {endpoint_id}
    graph_connection_ids: set[str] = set()
    queue = deque([(endpoint_id, 0)])
    graph_truncated = False
    while queue:
        current, depth = queue.popleft()
        if depth >= MAX_DEPTH:
            graph_truncated = True
            continue
        for edge in [*incoming[current], *outgoing[current]]:
            graph_connection_ids.add(edge.id)
            adjacent = edge.upstream_endpoint_id if edge.downstream_endpoint_id == current else edge.downstream_endpoint_id
            if adjacent not in graph_endpoint_ids:
                if len(graph_endpoint_ids) >= MAX_GRAPH_NODES:
                    graph_truncated = True
                    continue
                graph_endpoint_ids.add(adjacent)
                queue.append((adjacent, depth + 1))

    all_connections = {edge.id: edge for edges in outgoing.values() for edge in edges}
    assignments = db.scalars(
        select(Assignment)
        .where(Assignment.endpoint_id.in_(graph_endpoint_ids))
        .options(joinedload(Assignment.person), joinedload(Assignment.route))
    ).unique().all()
    return {
        "focus": endpoint_dict(endpoint_by_id[endpoint_id]),
        "upstream": upstream,
        "downstream": downstream,
        "assignments": [
            {
                "id": item.id,
                "person": {"id": item.person.id, "name": item.person.name},
                "endpoint_id": item.endpoint_id,
                "route": {"id": item.route.id, "name": item.route.name} if item.route else None,
                "notes": item.notes,
                "direct": item.endpoint_id == endpoint_id,
            }
            for item in assignments
        ],
        "graph": {
            "nodes": [endpoint_dict(endpoint_by_id[item_id]) for item_id in graph_endpoint_ids],
            "edges": [connection_dict(all_connections[item_id]) for item_id in graph_connection_ids],
        },
        "limits": {
            "max_depth": MAX_DEPTH,
            "max_paths": MAX_PATHS,
            "upstream_truncated": upstream_budget.truncated,
            "downstream_truncated": downstream_budget.truncated,
            "graph_truncated": graph_truncated,
        },
    }


def search_relationships(db: Session, query: str) -> dict:
    query = query.strip()
    if not query:
        return {"query": query, "matches": [], "contexts": [], "truncated": False}
    like = f"%{query}%"
    endpoint_by_id, outgoing, incoming = _load_graph(db)
    focus_ids: list[str] = []
    matches: list[dict] = []

    endpoint_filters = [
        Endpoint.purpose.ilike(like), Endpoint.service_name.ilike(like), Endpoint.notes.ilike(like),
        Host.name.ilike(like), Host.address.ilike(like), Host.aliases.ilike(like), Host.notes.ilike(like),
    ]
    numeric_query = query.isdigit() and 1 <= int(query) <= 65535
    if numeric_query:
        endpoint_filters.append(cast(Endpoint.port, String).like(f"{query}%"))
    endpoint_matches = db.scalars(
        select(Endpoint).join(Host).where(or_(*endpoint_filters)).options(joinedload(Endpoint.host), joinedload(Endpoint.panel))
    ).unique().all()
    endpoint_matches.sort(key=lambda item: (0 if numeric_query and item.port == int(query) else 1, item.host.name, item.port or 0))
    for endpoint in endpoint_matches:
        focus_ids.append(endpoint.id)
        port_suffix = f":{endpoint.port}" if endpoint.port is not None else ""
        matches.append({"type": "endpoint", "id": endpoint.id, "label": f"{endpoint.host.name}{port_suffix}", "detail": endpoint.purpose or endpoint.service_name})

    panels = db.scalars(select(Panel).where(or_(Panel.name.ilike(like), Panel.software.ilike(like), Panel.notes.ilike(like)))).all()
    for panel in panels:
        matches.append({"type": "panel", "id": panel.id, "label": panel.name, "detail": panel.software})
        focus_ids.extend(item.id for item in endpoint_by_id.values() if item.panel_id == panel.id)
        for edges in outgoing.values():
            for edge in edges:
                if edge.panel_id == panel.id:
                    focus_ids.extend([edge.upstream_endpoint_id, edge.downstream_endpoint_id])

    routes = db.scalars(select(Route).where(or_(Route.name.ilike(like), Route.notes.ilike(like)))).all()
    for route in routes:
        matches.append({"type": "route", "id": route.id, "label": route.name, "detail": route.notes})
        segments = db.scalars(select(RouteConnection).where(RouteConnection.route_id == route.id)).all()
        connection_by_id = {edge.id: edge for edges in outgoing.values() for edge in edges}
        for segment in segments:
            edge = connection_by_id.get(segment.connection_id)
            if edge:
                focus_ids.extend([edge.upstream_endpoint_id, edge.downstream_endpoint_id])

    persons = db.scalars(select(Person).where(or_(Person.name.ilike(like), Person.notes.ilike(like)))).all()
    for person in persons:
        matches.append({"type": "person", "id": person.id, "label": person.name, "detail": person.notes})
        assignments = db.scalars(select(Assignment).where(Assignment.person_id == person.id)).all()
        focus_ids.extend(item.endpoint_id for item in assignments)

    assignment_matches = db.scalars(
        select(Assignment)
        .where(Assignment.notes.ilike(like))
        .options(
            joinedload(Assignment.person),
            joinedload(Assignment.route),
            joinedload(Assignment.endpoint).joinedload(Endpoint.host),
        )
    ).unique().all()
    for assignment in assignment_matches:
        endpoint_label = assignment.endpoint.host.name
        if assignment.endpoint.port is not None:
            endpoint_label += f":{assignment.endpoint.port}"
        route_detail = f" · {assignment.route.name}" if assignment.route else ""
        matches.append({
            "type": "assignment",
            "id": assignment.id,
            "label": f"{assignment.person.name} → {endpoint_label}",
            "detail": f"分配备注：{assignment.notes}{route_detail}",
        })
        focus_ids.append(assignment.endpoint_id)

    connections = db.scalars(select(Connection).where(Connection.description.ilike(like))).all()
    for edge in connections:
        matches.append({"type": "connection", "id": edge.id, "label": "转发关系", "detail": edge.description})
        focus_ids.extend([edge.upstream_endpoint_id, edge.downstream_endpoint_id])

    unique_focus = list(dict.fromkeys(focus_ids))
    truncated = len(unique_focus) > MAX_CONTEXTS
    contexts = [
        _context_for_endpoint(db, endpoint_id, endpoint_by_id, outgoing, incoming)
        for endpoint_id in unique_focus[:MAX_CONTEXTS]
        if endpoint_id in endpoint_by_id
    ]
    return {"query": query, "matches": matches[:100], "contexts": contexts, "truncated": truncated, "max_contexts": MAX_CONTEXTS}


def possible_paths(db: Session, start_endpoint_id: str, end_endpoint_id: str) -> dict:
    endpoint_by_id, outgoing, _incoming = _load_graph(db)
    if start_endpoint_id not in endpoint_by_id or end_endpoint_id not in endpoint_by_id:
        return {"paths": [], "truncated": False}
    paths: list[list[str]] = []
    truncated = False

    def walk(current: str, seen: set[str], edges: list[str], depth: int) -> None:
        nonlocal truncated
        if len(paths) >= MAX_PATHS:
            truncated = True
            return
        if depth > MAX_DEPTH:
            truncated = True
            return
        if current == end_endpoint_id:
            paths.append(edges[:])
            return
        for connection in outgoing[current]:
            target = connection.downstream_endpoint_id
            if target in seen:
                continue
            walk(target, seen | {target}, [*edges, connection.id], depth + 1)

    walk(start_endpoint_id, {start_endpoint_id}, [], 0)
    return {"paths": paths, "truncated": truncated, "max_paths": MAX_PATHS, "max_depth": MAX_DEPTH}
