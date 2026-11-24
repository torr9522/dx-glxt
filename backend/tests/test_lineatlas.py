import os
import shutil
from pathlib import Path

TEST_DIR = Path("/tmp/lineatlas-pytest")
shutil.rmtree(TEST_DIR, ignore_errors=True)
os.environ["LINEATLAS_DATA_DIR"] = str(TEST_DIR)
os.environ["LINEATLAS_BACKUP_DIR"] = str(TEST_DIR / "backups")
os.environ["LINEATLAS_COOKIE_SECURE"] = "false"

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select

from backend.app.database import Base, SessionLocal, engine
from backend.app.main import app
from backend.app.models import Endpoint, Host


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
    assert exported["format"] == "lineatlas.v1"
    assert len(exported["assignments"]) == 1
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
