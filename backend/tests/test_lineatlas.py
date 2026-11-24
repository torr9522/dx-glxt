import os
import sqlite3
import shutil
from pathlib import Path

TEST_DIR = Path("/tmp/lineatlas-pytest")
shutil.rmtree(TEST_DIR, ignore_errors=True)
os.environ["LINEATLAS_DATA_DIR"] = str(TEST_DIR)
os.environ["LINEATLAS_BACKUP_DIR"] = str(TEST_DIR / "backups")
os.environ["LINEATLAS_COOKIE_SECURE"] = "false"

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, func, select

from backend.app.database import Base, SessionLocal, engine
from backend.app.main import app
from backend.app.migrations import run_migrations
from backend.app.models import Assignment, Connection, Endpoint, Host, InfoCard, Route, RouteCanvasNode, RoutePerson


@pytest.fixture()
def client():
    Base.metadata.drop_all(engine)
    Base.metadata.create_all(engine)
    with TestClient(app) as test_client:
        yield test_client


def setup_admin(client: TestClient, load_demo: bool = True):
    response = client.post("/api/auth/setup", json={"username": "admin", "password": "Test-only-password-8472", "load_demo": load_demo})
    assert response.status_code == 201, response.text
    return response.json()["csrf_token"]


def headers(csrf: str):
    return {"X-CSRF-Token": csrf}


def get_json(client: TestClient, path: str):
    response = client.get(path)
    assert response.status_code == 200, response.text
    return response.json()


def flatten_tree(node: dict):
    yield node
    for child in node["children"]:
        yield from flatten_tree(child["node"])


def test_authentication_csrf_and_private_access(client: TestClient):
    assert client.get("/api/hosts").status_code == 401
    csrf = setup_admin(client, load_demo=False)
    assert client.get("/api/hosts").status_code == 200
    assert client.post("/api/hosts", json={"name": "x"}).status_code == 403
    created = client.post("/api/hosts", headers=headers(csrf), json={"name": "测试主机", "role": "other"})
    assert created.status_code == 201
    assert client.post("/api/auth/setup", json={"username": "other", "password": "Another-password-9021"}).status_code == 409


def test_search_18080_keeps_same_port_on_different_hosts_separate(client: TestClient):
    setup_admin(client)
    result = get_json(client, "/api/search?q=18080")
    direct = [item for item in result["matches"] if item["type"] == "endpoint"]
    labels = {item["label"] for item in direct}
    assert "[DEMO] 示例入口 A:18080" in labels
    assert "[DEMO] 示例落地 A:18080" in labels
    assert len(direct) == 2
    assert len({item["id"] for item in direct}) == 2


def test_search_qix_returns_all_branches(client: TestClient):
    setup_admin(client)
    result = get_json(client, "/api/search?q=示例交换点 B")
    assert any(item["label"] == "[DEMO] 示例交换点 B:18102" for item in result["matches"])
    context = next(item for item in result["contexts"] if item["focus"]["host"]["name"] == "[DEMO] 示例交换点 B")
    names = {node["endpoint"]["host"]["name"] for node in flatten_tree(context["downstream"])}
    assert {"[DEMO] 示例落地 B", "[DEMO] 示例出口 A出口", "[DEMO] 示例出口 B出口", "[DEMO] 示例落地 D"}.issubset(names)
    upstream_names = {node["endpoint"]["host"]["name"] for node in flatten_tree(context["upstream"])}
    assert "[DEMO] 示例入口 A" in upstream_names


def test_person_search_returns_multiple_routes(client: TestClient):
    setup_admin(client)
    result = get_json(client, "/api/search?q=示例用户甲")
    assert any(item["type"] == "person" and item["label"] == "[DEMO] 示例用户甲" for item in result["matches"])
    person_assignments = {
        assignment["route"]["name"]
        for context in result["contexts"]
        for assignment in context["assignments"]
        if assignment["person"]["name"] == "[DEMO] 示例用户甲" and assignment["route"]
    }
    assert "[DEMO] 示例交换点 A → 示例出口 A" in person_assignments
    assert "[DEMO] 示例交换点 B → ExampleCloud → 示例出口 A" in person_assignments


def test_shared_exit_has_multiple_upstreams_and_shared_marker(client: TestClient):
    setup_admin(client)
    result = get_json(client, "/api/search?q=示例出口 A出口")
    context = next(item for item in result["contexts"] if item["focus"]["host"]["name"] == "[DEMO] 示例出口 A出口")
    assert context["upstream"]["shared"] is True
    upstream_hosts = {child["node"]["endpoint"]["host"]["name"] for child in context["upstream"]["children"]}
    assert "[DEMO] 示例落地 A" in upstream_hosts
    assert "[DEMO] 示例落地 B" in upstream_hosts
    assert len(upstream_hosts) >= 2


def test_three_people_share_one_landing_without_duplicate_host(client: TestClient):
    setup_admin(client)
    result = get_json(client, "/api/search?q=18080")
    context = next(item for item in result["contexts"] if item["focus"]["host"]["name"] == "[DEMO] 示例落地 A")
    people = {item["person"]["name"] for item in context["assignments"] if item["endpoint_id"] == context["focus"]["id"]}
    assert people == {"[DEMO] 示例用户甲", "[DEMO] 示例用户乙", "[DEMO] 示例用户丙"}
    hosts = get_json(client, "/api/hosts")
    assert sum(item["name"] == "[DEMO] 示例落地 A" for item in hosts) == 1


def test_unrelated_port_on_same_host_is_not_connected(client: TestClient):
    setup_admin(client)
    result = get_json(client, "/api/search?q=18999")
    context = next(item for item in result["contexts"] if item["focus"]["port"] == 18999)
    assert context["focus"]["host"]["name"] == "[DEMO] 示例入口 A"
    assert len(context["graph"]["nodes"]) == 1
    assert context["graph"]["edges"] == []
    assert context["upstream"]["children"] == []
    assert context["downstream"]["children"] == []


def test_cycle_detection_prevents_infinite_recursion(client: TestClient):
    csrf = setup_admin(client)
    endpoints = get_json(client, "/api/endpoints")
    source = next(item for item in endpoints if item["host_name"] == "[DEMO] 示例出口 A出口")
    target = next(item for item in endpoints if item["host_name"] == "[DEMO] 示例入口 A" and item["port"] == 18001)
    response = client.post("/api/connections", headers=headers(csrf), json={
        "upstream_endpoint_id": source["id"], "downstream_endpoint_id": target["id"], "forward_type": "cycle_test", "verification_status": "pending",
    })
    assert response.status_code == 201, response.text
    result = get_json(client, "/api/search?q=18001")
    context = next(item for item in result["contexts"] if item["focus"]["id"] == target["id"])
    nodes = list(flatten_tree(context["downstream"]))
    assert len(nodes) < 80
    assert any(node["cycle"] for node in nodes)


def test_dependency_delete_and_discontinuous_route_are_rejected(client: TestClient):
    csrf = setup_admin(client)
    hosts = get_json(client, "/api/hosts")
    gz = next(item for item in hosts if item["name"] == "[DEMO] 示例入口 A")
    response = client.delete(f"/api/hosts/{gz['id']}", headers=headers(csrf))
    assert response.status_code == 409
    connections = get_json(client, "/api/connections")
    first = connections[0]
    discontinuous = next(item for item in connections if item["upstream_endpoint_id"] != first["downstream_endpoint_id"] and item["id"] != first["id"])
    response = client.post("/api/routes", headers=headers(csrf), json={"name": "不连续线路", "connection_ids": [first["id"], discontinuous["id"]], "status": "active"})
    assert response.status_code == 422
    assert "不连续" in response.json()["detail"]


def test_backup_and_legacy_prototype_migration(client: TestClient):
    csrf = setup_admin(client, load_demo=False)
    legacy = {
        "nodes": [{"id": "n1", "name": "入口", "type": "前置", "ip": "10.0.0.1", "note": ""}, {"id": "n2", "name": "IX", "type": "IX 中转", "ip": "", "note": ""}, {"id": "n3", "name": "落地", "type": "落地", "ip": "", "note": ""}],
        "links": [{"id": "e1", "from": "n1", "to": "n2", "fromPort": "18080", "toPort": "5000", "panel": "旧面板", "note": ""}, {"id": "e2", "from": "n2", "to": "n3", "fromPort": "6000", "toPort": "443", "panel": "旧面板", "note": ""}],
        "routes": [{"id": "r1", "name": "旧线路", "linkIds": ["e1", "e2"]}],
        "allocations": [{"id": "a1", "person": "迁移用户", "nodeId": "n3", "port": "443", "routeId": "r1", "note": ""}],
    }
    response = client.post("/api/backup/import", headers=headers(csrf), json={"data": legacy, "mode": "replace"})
    assert response.status_code == 200, response.text
    imported = response.json()
    assert imported["format"] == "prototype.v1"
    assert any("待核实衔接" in warning for warning in imported["warnings"])
    connections = get_json(client, "/api/connections")
    assert any(item["forward_type"] == "confirmed_internal_handoff" and item["verification_status"] == "pending" for item in connections)
    exported = get_json(client, "/api/backup/export")
    assert exported["format"] == "lineatlas.v2"
    assert len(exported["assignments"]) == 1
    assert exported["canvas_nodes"] and exported["canvas_edges"]
    snapshot = client.post("/api/backup/create", headers=headers(csrf))
    assert snapshot.status_code == 200
    assert (TEST_DIR / "backups" / snapshot.json()["filename"]).is_file()


def test_sqlite_persists_after_new_client_session(client: TestClient):
    csrf = setup_admin(client, load_demo=False)
    response = client.post("/api/persons", headers=headers(csrf), json={"name": "持久化用户", "notes": "重启测试"})
    assert response.status_code == 201
    with SessionLocal() as db:
        host_count = len(db.scalars(select(Host)).all())
        assert host_count == 0
    client.cookies.clear()
    login = client.post("/api/auth/login", json={"username": "admin", "password": "Test-only-password-8472"})
    assert login.status_code == 200
    people = get_json(client, "/api/persons")
    assert any(item["name"] == "持久化用户" for item in people)


def test_path_search_has_explicit_limits(client: TestClient):
    setup_admin(client)
    with SessionLocal() as db:
        start = db.scalar(select(Endpoint).join(Host).where(Host.name == "[DEMO] 示例入口 A", Endpoint.port == 18002))
        end = db.scalar(select(Endpoint).join(Host).where(Host.name == "[DEMO] 示例出口 B出口"))
    result = get_json(client, f"/api/paths?start_endpoint_id={start.id}&end_endpoint_id={end.id}")
    assert result["paths"]
    assert result["max_paths"] == 80
    assert result["max_depth"] == 12


def test_assignment_notes_search_is_classified_and_locates_target(client: TestClient):
    csrf = setup_admin(client)
    assignments = get_json(client, "/api/assignments")
    target = assignments[0]
    marker = "E2E_TEST_ASSIGNMENT_ONLY_8472"
    response = client.put(
        f"/api/assignments/{target['id']}",
        headers=headers(csrf),
        json={
            "person_id": target["person_id"],
            "endpoint_id": target["endpoint_id"],
            "route_id": target["route_id"],
            "notes": marker,
        },
    )
    assert response.status_code == 200, response.text
    result = get_json(client, f"/api/search?q={marker}")
    match = next(item for item in result["matches"] if item["type"] == "assignment")
    assert match["id"] == target["id"]
    assert "分配备注" in match["detail"]
    assert target["person_name"] in match["label"]
    context = next(item for item in result["contexts"] if item["focus"]["id"] == target["endpoint_id"])
    located = next(item for item in context["assignments"] if item["id"] == target["id"])
    assert located["direct"] is True
    assert located["route"]["id"] == target["route_id"]
    assert not any(item["type"] == "person" for item in result["matches"])


def test_partial_port_search_prefers_exact_and_keeps_hosts_separate(client: TestClient):
    setup_admin(client)
    partial = get_json(client, "/api/search?q=180")
    labels = [item["label"] for item in partial["matches"] if item["type"] == "endpoint"]
    assert "[DEMO] 示例入口 A:18080" in labels
    assert "[DEMO] 示例落地 A:18080" in labels
    exact = get_json(client, "/api/search?q=18080")
    exact_labels = [item["label"] for item in exact["matches"] if item["type"] == "endpoint"]
    assert exact_labels[:2] == ["[DEMO] 示例入口 A:18080", "[DEMO] 示例落地 A:18080"]


def test_optional_ix_endpoint_and_landing_split_mode_rules(client: TestClient):
    csrf = setup_admin(client, load_demo=False)
    ix = client.post("/api/hosts", headers=headers(csrf), json={"name": "E2E_TEST_IX", "role": "ix"}).json()
    landing = client.post("/api/hosts", headers=headers(csrf), json={"name": "E2E_TEST_LANDING", "role": "landing"}).json()
    entry = client.post("/api/hosts", headers=headers(csrf), json={"name": "E2E_TEST_ENTRY", "role": "entry"}).json()
    no_port = client.post("/api/endpoints", headers=headers(csrf), json={"host_id": ix["id"], "port": None, "protocol": None, "purpose": "可选内部端口"})
    assert no_port.status_code == 201, no_port.text
    assert no_port.json()["port"] is None and no_port.json()["protocol"] is None
    rejected = client.post("/api/endpoints", headers=headers(csrf), json={"host_id": entry["id"], "port": None, "protocol": None})
    assert rejected.status_code == 422
    split = client.post("/api/endpoints", headers=headers(csrf), json={"host_id": landing["id"], "port": 443, "protocol": None, "split_mode": "ai"})
    assert split.status_code == 201, split.text
    assert split.json()["split_mode"] == "ai"
    bad_split = client.post("/api/endpoints", headers=headers(csrf), json={"host_id": entry["id"], "port": 443, "protocol": "tcp", "split_mode": "full_proxy"})
    assert bad_split.status_code == 422
    search = get_json(client, "/api/search?q=E2E_TEST_IX")
    assert any(item["focus"]["id"] == no_port.json()["id"] for item in search["contexts"])


def test_nullable_endpoint_and_split_mode_backup_round_trip(client: TestClient):
    csrf = setup_admin(client, load_demo=False)
    host = client.post("/api/hosts", headers=headers(csrf), json={"name": "E2E_TEST_BACKUP_IX", "role": "ix"}).json()
    endpoint = client.post("/api/endpoints", headers=headers(csrf), json={"host_id": host["id"], "port": None, "protocol": None, "notes": "optional"}).json()
    exported = get_json(client, "/api/backup/export")
    saved = next(item for item in exported["endpoints"] if item["id"] == endpoint["id"])
    assert saved["port"] is None and saved["protocol"] is None and saved["split_mode"] is None
    imported = client.post("/api/backup/import", headers=headers(csrf), json={"data": exported, "mode": "replace"})
    assert imported.status_code == 200, imported.text
    restored = next(item for item in get_json(client, "/api/endpoints") if item["id"] == endpoint["id"])
    assert restored["port"] is None and restored["protocol"] is None


def test_route_wizard_with_optional_ix_and_without_ix(client: TestClient):
    csrf = setup_admin(client, load_demo=False)
    payload = {
        "name": "E2E_TEST_WIZARD_IX",
        "entry": {"host_name": "E2E_TEST_W_ENTRY", "port": 10001, "protocol": "tcp"},
        "ix": {"host_name": "E2E_TEST_W_IX", "port": None, "protocol": None},
        "landing": {"host_name": "E2E_TEST_W_LANDING", "port": 20001, "protocol": "tcp_udp"},
        "exit": {"host_name": "E2E_TEST_W_EXIT", "port": 30001, "protocol": "tcp"},
        "split_mode": "full_proxy",
    }
    response = client.post("/api/wizard/routes", headers=headers(csrf), json=payload)
    assert response.status_code == 201, response.text
    assert len(response.json()["route"]["connection_ids"]) == 3
    ix = next(item for item in get_json(client, "/api/endpoints") if item["host_name"] == "E2E_TEST_W_IX")
    assert ix["port"] is None and ix["protocol"] is None
    landing = next(item for item in get_json(client, "/api/endpoints") if item["host_name"] == "E2E_TEST_W_LANDING")
    assert landing["split_mode"] == "full_proxy"

    without_ix = {**payload, "name": "E2E_TEST_WIZARD_DIRECT", "ix": None, "exit": None}
    without_ix["entry"] = {"host_name": "E2E_TEST_W_ENTRY_2", "port": 11001, "protocol": None}
    without_ix["landing"] = {"host_name": "E2E_TEST_W_LANDING_2", "port": 21001, "protocol": None}
    response = client.post("/api/wizard/routes", headers=headers(csrf), json=without_ix)
    assert response.status_code == 201, response.text
    assert len(response.json()["route"]["connection_ids"]) == 1


def test_route_wizard_rolls_back_all_new_records_on_failure(client: TestClient):
    csrf = setup_admin(client, load_demo=False)
    before = get_json(client, "/api/stats")
    payload = {
        "name": "E2E_TEST_WIZARD_ROLLBACK",
        "entry": {"host_name": "E2E_TEST_ROLLBACK_ENTRY", "port": 12345},
        "landing": {"host_name": "E2E_TEST_ROLLBACK_LANDING", "port": 22345},
        "person_id": "missing-person-id",
    }
    response = client.post("/api/wizard/routes", headers=headers(csrf), json=payload)
    assert response.status_code == 422
    assert get_json(client, "/api/stats") == before


def test_schema_v2_migration_preserves_old_endpoint_rows(tmp_path: Path):
    database = tmp_path / "legacy.sqlite3"
    connection = sqlite3.connect(database)
    connection.executescript(
        """
        PRAGMA foreign_keys=ON;
        CREATE TABLE hosts (id VARCHAR(36) PRIMARY KEY);
        CREATE TABLE panels (id VARCHAR(36) PRIMARY KEY);
        CREATE TABLE endpoints (
          id VARCHAR(36) NOT NULL PRIMARY KEY,
          host_id VARCHAR(36) NOT NULL,
          port INTEGER NOT NULL,
          protocol VARCHAR(16) NOT NULL,
          purpose VARCHAR(160) NOT NULL DEFAULT '',
          service_name VARCHAR(160) NOT NULL DEFAULT '',
          panel_id VARCHAR(36), notes TEXT NOT NULL DEFAULT '',
          status VARCHAR(24) NOT NULL DEFAULT 'active',
          is_demo BOOLEAN NOT NULL DEFAULT 0,
          created_at DATETIME NOT NULL, updated_at DATETIME NOT NULL,
          UNIQUE(host_id, port, protocol),
          FOREIGN KEY(host_id) REFERENCES hosts(id),
          FOREIGN KEY(panel_id) REFERENCES panels(id)
        );
        INSERT INTO hosts(id) VALUES ('host-1');
        INSERT INTO endpoints VALUES ('endpoint-1','host-1',18080,'tcp_udp','entry','svc',NULL,'note','active',0,'2026-01-01','2026-01-01');
        """
    )
    connection.commit()
    connection.close()
    migration_engine = create_engine(f"sqlite:///{database}")
    run_migrations(migration_engine)
    with migration_engine.connect() as migrated:
        columns = {row[1]: row for row in migrated.exec_driver_sql("PRAGMA table_info(endpoints)").all()}
        assert columns["port"][3] == 0
        assert columns["protocol"][3] == 0
        assert "split_mode" in columns
        assert migrated.exec_driver_sql("SELECT COUNT(*) FROM endpoints").scalar_one() == 1
        assert migrated.exec_driver_sql("PRAGMA integrity_check").scalar_one() == "ok"
        assert migrated.exec_driver_sql("PRAGMA foreign_key_check").all() == []
        assert migrated.exec_driver_sql("SELECT MAX(version) FROM schema_migrations").scalar_one() == 3


def test_workspace_overview_migrates_routes_and_people(client: TestClient):
    setup_admin(client)
    routes = get_json(client, "/api/workspace/routes")
    assert len(routes) == 6
    qh = next(item for item in routes if item["name"] == "[DEMO] 示例交换点 A → 示例出口 A")
    assert qh["node_count"] == 4
    assert qh["edge_count"] == 3
    assert {item["name"] for item in qh["people"]} == {"[DEMO] 示例用户甲", "[DEMO] 示例用户乙", "[DEMO] 示例用户丙"}
    workspace = get_json(client, f"/api/workspace/routes/{qh['id']}/graph")
    assert len(workspace["nodes"]) == 4
    assert len(workspace["edges"]) == 3
    assert {edge["connection_id"] for edge in workspace["edges"]} == set(get_json(client, "/api/routes")[0 if get_json(client, "/api/routes")[0]["id"] == qh["id"] else next(index for index, item in enumerate(get_json(client, "/api/routes")) if item["id"] == qh["id"])]["connection_ids"])


def test_workspace_branch_merge_cards_search_and_asset_protection(client: TestClient):
    csrf = setup_admin(client)
    options = get_json(client, "/api/workspace/options")
    endpoints = {item["host_name"]: item for item in options["endpoints"]}
    people = options["persons"]
    created = client.post("/api/workspace/routes", headers=headers(csrf), json={
        "name": "E2E_TEST 自由线路", "notes": "分支汇聚测试", "tags": ["测试", "共享落地"],
        "status": "standby", "person_ids": [people[0]["id"]],
    })
    assert created.status_code == 201, created.text
    route = created.json()
    nodes = [
        {"id": "node-entry-a", "endpoint_id": endpoints["[DEMO] 示例入口 A"]["id"], "x": 100, "y": 80},
        {"id": "node-entry-b", "endpoint_id": endpoints["[DEMO] 示例交换点 B"]["id"], "x": 100, "y": 240},
        {"id": "node-landing", "endpoint_id": endpoints["[DEMO] 示例落地 A"]["id"], "x": 420, "y": 160},
    ]
    edges = [
        {"id": "edge-a", "source_node_id": "node-entry-a", "target_node_id": "node-landing", "description": "E2E_TEST A 汇聚", "verification_status": "verified"},
        {"id": "edge-b", "source_node_id": "node-entry-b", "target_node_id": "node-landing", "description": "E2E_TEST B 汇聚", "verification_status": "pending"},
    ]
    cards = [
        {"id": "card-route", "anchor_type": "route", "title": "E2E_TEST 商家资料", "color": "blue", "fields": [{"id": "f1", "name": "商家名称", "type": "text", "value": "E2E_TEST_VENDOR_8472"}]},
        {"id": "card-node", "anchor_type": "node", "node_id": "node-landing", "title": "落地资料", "color": "green", "fields": [{"id": "f2", "name": "管理 IP", "type": "address", "value": "198.51.100.77"}]},
        {"id": "card-edge", "anchor_type": "edge", "edge_id": "edge-a", "title": "连接资料", "color": "amber", "fields": [{"id": "f3", "name": "到期日期", "type": "date", "value": "2027-11-24"}]},
    ]
    saved = client.put(f"/api/workspace/routes/{route['id']}/graph", headers=headers(csrf), json={"nodes": nodes, "edges": edges, "cards": cards})
    assert saved.status_code == 200, saved.text
    body = saved.json()
    assert len(body["nodes"]) == 3 and len(body["edges"]) == 2 and len(body["cards"]) == 3
    assert body["edges"][0]["connection_id"] != body["edges"][1]["connection_id"]
    for query, field in (("E2E_TEST_VENDOR_8472", "自定义字段内容"), ("商家名称", "自定义字段名称"), ("198.51.100.77", "自定义字段内容")):
        result = get_json(client, f"/api/workspace/search?q={query}")
        match = next(item for item in result["results"] if item["route_id"] == route["id"])
        assert match["type"] == "card" and match["match_field"] == field
    host_count = len(get_json(client, "/api/hosts"))
    nodes_without_landing = [item for item in nodes if item["id"] != "node-landing"]
    cleared = client.put(f"/api/workspace/routes/{route['id']}/graph", headers=headers(csrf), json={"nodes": nodes_without_landing, "edges": [], "cards": []})
    assert cleared.status_code == 200, cleared.text
    assert len(get_json(client, "/api/hosts")) == host_count
    assert get_json(client, "/api/workspace/search?q=198.51.100.77")["results"] == []


def test_workspace_json_round_trip_preserves_layout_and_cards(client: TestClient):
    csrf = setup_admin(client)
    routes = get_json(client, "/api/workspace/routes")
    route = routes[0]
    workspace = get_json(client, f"/api/workspace/routes/{route['id']}/graph")
    workspace["cards"] = [{
        "id": "round-trip-card", "anchor_type": "route", "title": "往返卡片", "color": "rose",
        "description": "完整保留", "fields": [{"id": "round-field", "name": "端口", "type": "port", "value": 18080}],
        "position_x": None, "position_y": None, "sort_order": 0,
    }]
    payload = {"nodes": [{key: value for key, value in item.items() if key in {"id", "endpoint_id", "x", "y", "label_override", "display"}} for item in workspace["nodes"]], "edges": [{key: value for key, value in item.items() if key in {"id", "source_node_id", "target_node_id", "connection_id", "panel_id", "forward_type", "description", "verification_status", "label", "style"}} for item in workspace["edges"]], "cards": workspace["cards"]}
    assert client.put(f"/api/workspace/routes/{route['id']}/graph", headers=headers(csrf), json=payload).status_code == 200
    exported = get_json(client, "/api/backup/export")
    assert exported["format"] == "lineatlas.v2"
    assert any(item["id"] == "round-trip-card" for item in exported["info_cards"])
    imported = client.post("/api/backup/import", headers=headers(csrf), json={"data": exported, "mode": "replace"})
    assert imported.status_code == 200, imported.text
    restored = get_json(client, f"/api/workspace/routes/{route['id']}/graph")
    assert next(item for item in restored["cards"] if item["id"] == "round-trip-card")["fields"][0]["value"] == 18080
