import os
import sqlite3
import shutil
from datetime import date, datetime, timedelta, timezone
from decimal import Decimal
from pathlib import Path

TEST_DIR = Path("/tmp/lineatlas-pytest")
shutil.rmtree(TEST_DIR, ignore_errors=True)
os.environ["LINEATLAS_DATA_DIR"] = str(TEST_DIR)
os.environ["LINEATLAS_BACKUP_DIR"] = str(TEST_DIR / "backups")
os.environ["LINEATLAS_COOKIE_SECURE"] = "false"

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, func, select, text
from sqlalchemy.exc import OperationalError
from sqlalchemy.orm import Session

from backend.app.database import Base, SessionLocal, engine
from backend.app.accounting_database import AccountingBase, AccountingSessionLocal, accounting_engine
import backend.app.accounting as accounting_module
from backend.app.accounting import today_local
from backend.app.accounting_dates import shift_calendar_months
from backend.app.accounting_migrations import run_accounting_migrations
from backend.app.accounting_models import Merchant, Resource
from backend.app.accounting_rates import estimate_cny
from backend.app.credential_crypto import credential_key_path
from backend.app.main import app
from backend.app.migrations import run_migrations
from backend.app.models import Assignment, Connection, Endpoint, Host, Route, RoutePerson, RouteStep


@pytest.fixture()
def client():
    Base.metadata.drop_all(engine)
    Base.metadata.create_all(engine)
    AccountingBase.metadata.drop_all(accounting_engine)
    AccountingBase.metadata.create_all(accounting_engine)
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
    assert client.get("/api/ip-identities").status_code == 401
    csrf = setup_admin(client, load_demo=False)
    assert client.get("/api/hosts").status_code == 200
    assert client.post("/api/hosts", json={"name": "x"}).status_code == 403
    created = client.post("/api/hosts", headers=headers(csrf), json={"name": "测试主机", "role": "other"})
    assert created.status_code == 201
    assert client.post("/api/auth/setup", json={"username": "other", "password": "Another-password-9021"}).status_code == 409


def test_ip_identity_crud_normalizes_addresses_and_enforces_unique_ip(client: TestClient):
    csrf = setup_admin(client, load_demo=False)
    created = client.post(
        "/api/ip-identities",
        headers=headers(csrf),
        json={"ip_address": "192.0.2.121", "server_name": "  example server alpha  "},
    )
    assert created.status_code == 201, created.text
    assert created.json()["ip_address"] == "192.0.2.121"
    assert created.json()["server_name"] == "example server alpha"

    ipv6 = client.post(
        "/api/ip-identities",
        headers=headers(csrf),
        json={"ip_address": "2001:0db8:0:0:0:0:0:1", "server_name": "example server alpha"},
    )
    assert ipv6.status_code == 201, ipv6.text
    assert ipv6.json()["ip_address"] == "2001:db8::1"

    duplicate = client.post(
        "/api/ip-identities",
        headers=headers(csrf),
        json={"ip_address": "192.0.2.121", "server_name": "冲突名称"},
    )
    assert duplicate.status_code == 409
    assert duplicate.json()["detail"] == "该 IP 已存在，请编辑原记录"
    assert client.post(
        "/api/ip-identities",
        headers=headers(csrf),
        json={"ip_address": "not-an-ip", "server_name": "无效"},
    ).status_code == 422

    updated = client.put(
        f"/api/ip-identities/{created.json()['id']}",
        headers=headers(csrf),
        json={"ip_address": "192.0.2.121", "server_name": "ExampleCloud server"},
    )
    assert updated.status_code == 200, updated.text
    assert updated.json()["server_name"] == "ExampleCloud server"
    assert [item["ip_address"] for item in get_json(client, "/api/ip-identities")] == [
        "192.0.2.121",
        "2001:db8::1",
    ]


def test_ip_identity_delete_does_not_modify_business_route(client: TestClient):
    csrf = setup_admin(client, load_demo=False)
    route_payload = business_payload("E2E_TEST IP 映射隔离", "E2E_TEST IP 用户", "2029-10-01")
    route_payload["steps"][2]["address"] = "192.0.2.121"
    route = client.post("/api/business-routes", headers=headers(csrf), json=route_payload)
    assert route.status_code == 201, route.text
    identity = client.post(
        "/api/ip-identities",
        headers=headers(csrf),
        json={"ip_address": "192.0.2.121", "server_name": "example server alpha"},
    )
    assert identity.status_code == 201, identity.text

    deleted = client.delete(f"/api/ip-identities/{identity.json()['id']}", headers=headers(csrf))
    assert deleted.status_code == 200, deleted.text
    assert get_json(client, "/api/ip-identities") == []
    preserved = next(item for item in get_json(client, "/api/business-routes") if item["id"] == route.json()["id"])
    assert preserved["steps"][2]["address"] == "192.0.2.121"


def test_ip_identity_backup_round_trip_and_old_backup_compatibility(client: TestClient):
    csrf = setup_admin(client, load_demo=False)
    identity = client.post(
        "/api/ip-identities",
        headers=headers(csrf),
        json={"ip_address": "192.0.2.121", "server_name": "example server alpha"},
    )
    assert identity.status_code == 201, identity.text
    exported = get_json(client, "/api/backup/export")
    assert exported["ip_identities"] == [{
        "id": identity.json()["id"],
        "ip_address": "192.0.2.121",
        "server_name": "example server alpha",
    }]
    restored = client.post("/api/backup/import", headers=headers(csrf), json={"data": exported, "mode": "replace"})
    assert restored.status_code == 200, restored.text
    assert get_json(client, "/api/ip-identities")[0]["server_name"] == "example server alpha"

    old_backup = dict(exported)
    old_backup.pop("ip_identities")
    restored_old = client.post("/api/backup/import", headers=headers(csrf), json={"data": old_backup, "mode": "replace"})
    assert restored_old.status_code == 200, restored_old.text
    assert get_json(client, "/api/ip-identities") == []


def test_ip_identity_name_search_uses_normalized_exact_ip_without_exposing_name(client: TestClient):
    csrf = setup_admin(client, load_demo=False)
    identity = client.post(
        "/api/ip-identities",
        headers=headers(csrf),
        json={"ip_address": "2001:db8::1", "server_name": "example server alpha"},
    )
    assert identity.status_code == 201, identity.text

    payload = business_payload("E2E_TEST IP 身份搜索", "E2E_TEST IP 搜索用户", "2030-01-01")
    expanded_ipv6 = "2001:0db8:0:0:0:0:0:1"
    payload["steps"][2]["address"] = expanded_ipv6
    payload["split_outputs"][0]["address"] = expanded_ipv6
    route = client.post("/api/business-routes", headers=headers(csrf), json=payload)
    assert route.status_code == 201, route.text
    assert route.json()["steps"][2]["normalized_ip"] == "2001:db8::1"
    assert route.json()["split_outputs"][0]["normalized_ip"] == "2001:db8::1"
    route_updated_at = route.json()["updated_at"]

    search = get_json(client, "/api/business-routes/search/all?q=example%20server%20alpha")
    assert search["total"] == 1
    assert search["results"][0]["route"]["id"] == route.json()["id"]
    identity_hits = [hit for hit in search["results"][0]["hits"] if "IP 识别" in hit["field"]]
    assert len(identity_hits) == 2
    assert {hit["value"] for hit in identity_hits} == {expanded_ipv6}
    assert "example server alpha" not in str(search["results"])

    renamed = client.put(
        f"/api/ip-identities/{identity.json()['id']}",
        headers=headers(csrf),
        json={"ip_address": "2001:db8::1", "server_name": "ExampleCloud server"},
    )
    assert renamed.status_code == 200, renamed.text
    assert get_json(client, "/api/business-routes/search/all?q=example%20server%20alpha")["total"] == 0
    assert get_json(client, "/api/business-routes/search/all?q=ExampleCloud%20server")["total"] == 1
    unchanged = next(item for item in get_json(client, "/api/business-routes") if item["id"] == route.json()["id"])
    assert unchanged["updated_at"].removesuffix("+00:00") == route_updated_at.removesuffix("+00:00")

    deleted = client.delete(f"/api/ip-identities/{identity.json()['id']}", headers=headers(csrf))
    assert deleted.status_code == 200, deleted.text
    assert get_json(client, "/api/business-routes/search/all?q=ExampleCloud%20server")["total"] == 0
    preserved = next(item for item in get_json(client, "/api/business-routes") if item["id"] == route.json()["id"])
    assert preserved["steps"][2]["address"] == expanded_ipv6


def test_login_failure_success_cookie_and_session_restore(client: TestClient):
    csrf = setup_admin(client, load_demo=False)
    logout = client.post("/api/auth/logout", headers=headers(csrf))
    assert logout.status_code == 200
    assert client.get("/api/auth/status").json() == {"setup_required": False, "authenticated": False}

    failed = client.post("/api/auth/login", json={"username": "admin", "password": "Wrong-password-8472"})
    assert failed.status_code == 401
    assert failed.json() == {"detail": "用户名或密码错误"}

    logged_in = client.post("/api/auth/login", json={"username": "admin", "password": "Test-only-password-8472"})
    assert logged_in.status_code == 200
    assert logged_in.json()["setup_required"] is False
    assert logged_in.json()["authenticated"] is True
    assert logged_in.json()["username"] == "admin"
    assert logged_in.json()["csrf_token"]
    assert "HttpOnly" in logged_in.headers["set-cookie"]
    assert "SameSite=strict" in logged_in.headers["set-cookie"]

    restored = client.get("/api/auth/status")
    assert restored.status_code == 200
    assert restored.json()["authenticated"] is True
    assert restored.json()["username"] == "admin"


def test_request_id_is_sanitized_and_echoed(client: TestClient):
    supplied = client.get("/api/health", headers={"X-Request-ID": "audit-request-1234"})
    assert supplied.headers["x-request-id"] == "audit-request-1234"
    generated = client.get("/api/health", headers={"X-Request-ID": "invalid value with spaces"})
    assert generated.headers["x-request-id"] != "invalid value with spaces"
    assert len(generated.headers["x-request-id"]) == 36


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
        assert migrated.exec_driver_sql("SELECT MAX(version) FROM schema_migrations").scalar_one() == 7


def business_payload(name: str, person: str, expiry: str, note: str = ""):
    return {
        "name": name,
        "status": "active",
        "expires_on": expiry,
        "tags": ["E2E_TEST", "家宽"],
        "source": "自有面板 A",
        "split_mode": "ai",
        "notes": note,
        "extra": {"商家别名": "E2E_TEST_VENDOR", "业务域名": "line.example.test"},
        "person_ids": [],
        "new_person_names": [person],
        "steps": [
            {"role": "entry", "label": "示例入口", "address": "192.0.2.10", "port": 18080, "protocol_type": "GOST 多端口", "transport": "TCP+UDP", "panel_name": "自有面板 A"},
            {"role": "ix", "label": "示例交换点 B", "domain": "qix.example.test", "port": None, "aliases": "前海中转"},
            {"role": "landing", "label": "示例落地 E", "address": "198.51.100.20", "port": 443, "protocol_type": "Shadowsocks", "transport": "TCP"},
        ],
        "split_outputs": [
            {"landing_position": 2, "label": "示例出口 A", "address": "203.0.113.30", "port": 8443, "protocol_type": "SOCKS5", "transport": "TCP", "panel_name": "N5-UI", "notes": "最终出口"},
        ],
    }


def test_business_route_list_empty_and_response_contract(client: TestClient):
    csrf = setup_admin(client, load_demo=False)
    empty = client.get("/api/business-routes")
    assert empty.status_code == 200
    assert empty.json() == []

    created = client.post(
        "/api/business-routes",
        headers=headers(csrf),
        json=business_payload("E2E_TEST CONTRACT", "E2E_TEST CONTRACT PERSON", "2028-08-08"),
    )
    assert created.status_code == 201, created.text
    item = client.get("/api/business-routes").json()[0]
    assert set(item) == {
        "id", "name", "status", "expires_on", "tags", "source", "split_mode", "notes", "extra",
        "sort_order", "steps", "split_outputs", "people", "path_summary", "is_demo", "created_at", "updated_at",
    }
    assert set(item["steps"][0]) == {
        "id", "position", "role", "role_label", "label", "host_id", "endpoint_id", "address", "normalized_ip",
        "domain", "port", "protocol_type", "transport", "panel_id", "panel_name", "aliases", "notes", "asset_linked",
    }
    assert set(item["people"][0]) == {"id", "name", "notes"}
    assert set(item["split_outputs"][0]) == {
        "id", "position", "landing_position", "label", "host_id", "endpoint_id", "address", "normalized_ip",
        "domain", "port", "protocol_type", "transport", "panel_id", "panel_name", "aliases", "notes", "asset_linked",
    }
    assert len(item["steps"]) == 3 and len(item["split_outputs"]) == 1


def test_split_output_is_independent_from_base_steps_and_validates_mode_and_landing(client: TestClient):
    csrf = setup_admin(client, load_demo=False)
    payload = business_payload("E2E_TEST SPLIT MODEL", "E2E_TEST SPLIT PERSON", "2029-01-01")
    payload["split_outputs"].append({
        "landing_position": 2, "label": "第二出口", "domain": "second.example.test", "port": 9443,
    })
    created = client.post("/api/business-routes", headers=headers(csrf), json=payload)
    assert created.status_code == 201, created.text
    route = created.json()
    assert [step["role"] for step in route["steps"]] == ["entry", "ix", "landing"]
    assert [output["label"] for output in route["split_outputs"]] == ["示例出口 A", "第二出口"]
    assert all(output["landing_position"] == 2 for output in route["split_outputs"])

    no_mode = {**payload, "name": "E2E_TEST SPLIT NO MODE", "split_mode": None}
    response = client.post("/api/business-routes", headers=headers(csrf), json=no_mode)
    assert response.status_code == 422 and response.json()["detail"] == "填写分流出口前必须选择分流模式"

    wrong_landing = {**payload, "name": "E2E_TEST SPLIT WRONG LANDING"}
    wrong_landing["split_outputs"] = [{**payload["split_outputs"][0], "landing_position": 1}]
    response = client.post("/api/business-routes", headers=headers(csrf), json=wrong_landing)
    assert response.status_code == 422 and response.json()["detail"] == "分流出口归属的落地节点不存在"

    mixed_step = {**payload, "name": "E2E_TEST SPLIT MIXED"}
    mixed_step["steps"] = [*payload["steps"], {"role": "exit", "label": "错误出口"}]
    assert client.post("/api/business-routes", headers=headers(csrf), json=mixed_step).status_code == 422


def test_business_route_query_exception_returns_500(client: TestClient, monkeypatch: pytest.MonkeyPatch):
    setup_admin(client, load_demo=False)
    original_scalars = Session.scalars

    def fail_route_query(self, statement, *args, **kwargs):
        if "FROM routes" in str(statement):
            raise OperationalError("SELECT routes", {}, RuntimeError("isolated query failure"))
        return original_scalars(self, statement, *args, **kwargs)

    monkeypatch.setattr(Session, "scalars", fail_route_query)
    with TestClient(app, raise_server_exceptions=False) as failure_client:
        failure_client.cookies.update(client.cookies)
        response = failure_client.get("/api/business-routes", headers={"X-Request-ID": "db-failure-test-1234"})
    assert response.status_code == 500
    assert response.headers["x-request-id"] == "db-failure-test-1234"
    assert response.json() == {
        "detail": "服务暂时不可用，请稍后重试",
        "request_id": "db-failure-test-1234",
    }
    assert "isolated query failure" not in response.text


def test_auth_database_exception_returns_500_without_internal_details(client: TestClient, monkeypatch: pytest.MonkeyPatch):
    setup_admin(client, load_demo=False)
    original_scalar = Session.scalar

    def fail_auth_query(self, statement, *args, **kwargs):
        if "FROM users" in str(statement):
            raise OperationalError("SELECT users", {}, RuntimeError("isolated auth failure"))
        return original_scalar(self, statement, *args, **kwargs)

    monkeypatch.setattr(Session, "scalar", fail_auth_query)
    with TestClient(app, raise_server_exceptions=False) as failure_client:
        response = failure_client.get("/api/auth/status")
    assert response.status_code == 500
    assert "isolated auth failure" not in response.text


def test_business_routes_keep_same_path_records_independent_and_searchable(client: TestClient):
    csrf = setup_admin(client, load_demo=False)
    first_payload = business_payload("E2E_TEST 示例用户甲香港线路", "E2E_TEST 示例用户甲", "2026-12-30", "示例用户甲专属备注")
    second_payload = business_payload("E2E_TEST 示例用户乙香港线路", "E2E_TEST 示例用户乙", "2027-01-15", "示例用户乙专属备注")
    first = client.post("/api/business-routes", headers=headers(csrf), json=first_payload)
    second = client.post("/api/business-routes", headers=headers(csrf), json=second_payload)
    assert first.status_code == 201, first.text
    assert second.status_code == 201, second.text
    assert first.json()["path_summary"] == second.json()["path_summary"]
    assert first.json()["id"] != second.json()["id"]

    updated_payload = {**first_payload, "expires_on": "2028-05-06", "notes": "仅修改示例用户甲"}
    updated = client.put(f"/api/business-routes/{first.json()['id']}", headers=headers(csrf), json=updated_payload)
    assert updated.status_code == 200, updated.text
    routes = get_json(client, "/api/business-routes")
    zhang = next(item for item in routes if item["id"] == first.json()["id"])
    li = next(item for item in routes if item["id"] == second.json()["id"])
    assert zhang["expires_on"] == "2028-05-06" and zhang["notes"] == "仅修改示例用户甲"
    assert li["expires_on"] == "2027-01-15" and li["notes"] == "示例用户乙专属备注"

    for query, field in (
        ("示例用户甲", "使用者"),
        ("180", "前置端口"),
        ("示例交换点 B", "IX名称"),
        ("203.0.113.30", "分流出口 IP/地址"),
        ("line.example.test", "补充信息 · 业务域名"),
        ("最终出口", "分流出口备注"),
        ("GOST 多端口", "前置协议 / 转发类型"),
        ("TCP%2BUDP", "前置传输方式"),
        ("自有面板 A", "前置面板"),
        ("SOCKS5", "分流出口协议 / 转发类型"),
        ("N5-UI", "分流出口面板"),
    ):
        result = get_json(client, f"/api/business-routes/search/all?q={query}")
        assert result["results"], query
        assert any(hit["field"] == field for item in result["results"] for hit in item["hits"]), query


def test_business_routes_keep_insertion_order_across_update_search_and_delete(client: TestClient):
    csrf = setup_admin(client, load_demo=False)
    payloads = [
        business_payload(f"E2E_TEST ORDER {name}", f"E2E_TEST PERSON {name}", "2029-01-01", "ORDER_SEARCH")
        for name in ("FIRST", "SECOND", "THIRD")
    ]
    created = [
        client.post("/api/business-routes", headers=headers(csrf), json=payload).json()
        for payload in payloads
    ]
    assert [item["sort_order"] for item in created] == [1000, 2000, 3000]
    assert [item["name"] for item in get_json(client, "/api/business-routes")] == [
        "E2E_TEST ORDER FIRST", "E2E_TEST ORDER SECOND", "E2E_TEST ORDER THIRD",
    ]

    updated_payload = {**payloads[0], "name": "E2E_TEST ORDER FIRST UPDATED", "notes": "ORDER_SEARCH UPDATED"}
    updated = client.put(
        f"/api/business-routes/{created[0]['id']}", headers=headers(csrf), json=updated_payload,
    )
    assert updated.status_code == 200, updated.text
    assert updated.json()["sort_order"] == 1000
    assert [item["id"] for item in get_json(client, "/api/business-routes")] == [item["id"] for item in created]

    search = get_json(client, "/api/business-routes/search/all?q=ORDER_SEARCH")
    assert [item["route"]["id"] for item in search["results"]] == [item["id"] for item in created]
    deleted = client.delete(f"/api/business-routes/{created[1]['id']}", headers=headers(csrf))
    assert deleted.status_code == 200, deleted.text
    fourth_payload = business_payload("E2E_TEST ORDER FOURTH", "E2E_TEST PERSON FOURTH", "2029-01-01")
    fourth = client.post("/api/business-routes", headers=headers(csrf), json=fourth_payload)
    assert fourth.status_code == 201, fourth.text
    assert fourth.json()["sort_order"] == 4000
    assert [item["id"] for item in get_json(client, "/api/business-routes")] == [
        created[0]["id"], created[2]["id"], fourth.json()["id"],
    ]


def test_business_route_can_reference_shared_asset_without_copying_it(client: TestClient):
    csrf = setup_admin(client)
    endpoints = get_json(client, "/api/endpoints")
    shared = next(item for item in endpoints if item["host_name"] == "[DEMO] 示例出口 A出口")
    hosts_before = len(get_json(client, "/api/hosts"))
    payload_a = business_payload("E2E_TEST 共享资产 A", "E2E_TEST 甲", "2027-02-01")
    payload_b = business_payload("E2E_TEST 共享资产 B", "E2E_TEST 乙", "2027-03-01")
    for payload in (payload_a, payload_b):
        payload["split_outputs"][-1] = {"landing_position": 2, "label": "示例出口 A业务别名", "endpoint_id": shared["id"]}
        response = client.post("/api/business-routes", headers=headers(csrf), json=payload)
        assert response.status_code == 201, response.text
        assert response.json()["split_outputs"][-1]["endpoint_id"] == shared["id"]
    assert len(get_json(client, "/api/hosts")) == hosts_before
    routes = get_json(client, "/api/business-routes")
    linked = [item for item in routes if item["name"].startswith("E2E_TEST 共享资产")]
    assert len(linked) == 2
    assert {item["split_outputs"][-1]["endpoint_id"] for item in linked} == {shared["id"]}


def test_graph_node_snapshot_edit_does_not_mutate_shared_asset_or_other_route(client: TestClient):
    csrf = setup_admin(client)
    endpoints = get_json(client, "/api/endpoints")
    shared = next(item for item in endpoints if item["host_name"] == "[DEMO] 示例出口 A出口")
    original_endpoint = dict(shared)

    first_payload = business_payload("E2E_TEST 图内编辑 A", "E2E_TEST 图内甲", "2028-02-01")
    second_payload = business_payload("E2E_TEST 图内编辑 B", "E2E_TEST 图内乙", "2028-03-01")
    first_payload["split_outputs"][-1] = {"landing_position": 2, "label": "A 线路出口", "endpoint_id": shared["id"]}
    second_payload["split_outputs"][-1] = {"landing_position": 2, "label": "B 线路出口", "endpoint_id": shared["id"]}
    first = client.post("/api/business-routes", headers=headers(csrf), json=first_payload)
    second = client.post("/api/business-routes", headers=headers(csrf), json=second_payload)
    assert first.status_code == 201, first.text
    assert second.status_code == 201, second.text

    first_payload["split_outputs"][-1] = {
        "landing_position": 2,
        "label": "A 线路出口已修改",
        "endpoint_id": shared["id"],
        "address": "192.0.2.77",
        "notes": "只属于 A 线路",
    }
    updated = client.put(
        f"/api/business-routes/{first.json()['id']}",
        headers=headers(csrf),
        json=first_payload,
    )
    assert updated.status_code == 200, updated.text
    assert updated.json()["split_outputs"][-1]["address"] == "192.0.2.77"

    routes = get_json(client, "/api/business-routes")
    untouched = next(item for item in routes if item["id"] == second.json()["id"])
    assert untouched["split_outputs"][-1]["label"] == "B 线路出口"
    assert untouched["split_outputs"][-1]["address"] != "192.0.2.77"
    endpoint_after = next(item for item in get_json(client, "/api/endpoints") if item["id"] == shared["id"])
    assert endpoint_after == original_endpoint


def test_business_route_backup_round_trip_preserves_steps_people_and_optional_fields(client: TestClient):
    csrf = setup_admin(client, load_demo=False)
    payload = business_payload("E2E_TEST 往返线路", "E2E_TEST 往返用户", "2029-09-09", "备份备注")
    created = client.post("/api/business-routes", headers=headers(csrf), json=payload)
    assert created.status_code == 201, created.text
    exported = get_json(client, "/api/backup/export")
    assert exported["route_steps"] and exported["route_split_outputs"] and exported["route_people"]
    restored = client.post("/api/backup/import", headers=headers(csrf), json={"data": exported, "mode": "replace"})
    assert restored.status_code == 200, restored.text
    route = next(item for item in get_json(client, "/api/business-routes") if item["name"] == payload["name"])
    assert route["expires_on"] == "2029-09-09"
    assert route["people"][0]["name"] == "E2E_TEST 往返用户"
    assert route["steps"][1]["port"] is None
    assert route["split_outputs"][0]["label"] == "示例出口 A"
    assert route["steps"][0]["protocol_type"] == "GOST 多端口"
    assert route["steps"][0]["transport"] == "TCP+UDP"
    assert route["steps"][0]["panel_name"] == "自有面板 A"
    assert route["split_outputs"][0]["protocol_type"] == "SOCKS5"
    assert route["split_outputs"][0]["notes"] == "最终出口"
    assert route["extra"]["业务域名"] == "line.example.test"


def test_schema_v3_migration_backfills_ordered_steps_and_people(tmp_path: Path):
    database = tmp_path / "schema2-line-fixture.sqlite3"
    migration_engine = create_engine(f"sqlite:///{database}")
    Base.metadata.create_all(migration_engine)
    with migration_engine.begin() as connection:
        connection.exec_driver_sql("DROP TABLE route_split_outputs")
        connection.exec_driver_sql("DROP TABLE route_steps")
        connection.exec_driver_sql("DROP TABLE route_people")
        connection.exec_driver_sql("DROP TABLE ip_identities")
        connection.exec_driver_sql(
            "CREATE TABLE schema_migrations (version INTEGER PRIMARY KEY, applied_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)"
        )
        connection.exec_driver_sql("INSERT INTO schema_migrations(version) VALUES (2)")
        connection.exec_driver_sql(
            """INSERT INTO panels
            (id,name,software,ownership,notes,is_demo,created_at,updated_at)
            VALUES ('panel-fixture','Fixture Panel','','owned','',0,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP)"""
        )
        for host_id, name, role, address in (
            ("host-entry", "Fixture Entry", "entry", "192.0.2.10"),
            ("host-landing", "Fixture Landing", "landing", "198.51.100.20"),
        ):
            connection.exec_driver_sql(
                """INSERT INTO hosts
                (id,name,address,region,provider,aliases,role,notes,is_demo,created_at,updated_at)
                VALUES (?,?,?,'','','',?,'',0,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP)""",
                (host_id, name, address, role),
            )
        for endpoint_id, host_id, port in (
            ("endpoint-entry", "host-entry", 18080),
            ("endpoint-landing", "host-landing", 18443),
        ):
            connection.exec_driver_sql(
                """INSERT INTO endpoints
                (id,host_id,port,protocol,purpose,service_name,panel_id,notes,status,split_mode,is_demo,created_at,updated_at)
                VALUES (?,?,?,'tcp_udp','','','panel-fixture','','active',NULL,0,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP)""",
                (endpoint_id, host_id, port),
            )
        connection.exec_driver_sql(
            """INSERT INTO connections
            (id,upstream_endpoint_id,downstream_endpoint_id,panel_id,forward_type,description,verification_status,is_demo,created_at,updated_at)
            VALUES ('connection-fixture','endpoint-entry','endpoint-landing','panel-fixture','port_forward','','verified',0,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP)"""
        )
        connection.exec_driver_sql(
            """INSERT INTO routes
            (id,name,notes,status,expires_on,tags,source,split_mode,extra_data,sort_order,is_demo,created_at,updated_at)
            VALUES ('route-fixture','Fixture Route','','active',NULL,'','',NULL,'{}',0,0,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP)"""
        )
        connection.exec_driver_sql(
            "INSERT INTO route_connections(id,route_id,connection_id,position) VALUES ('route-connection-fixture','route-fixture','connection-fixture',0)"
        )
        connection.exec_driver_sql(
            """INSERT INTO persons(id,name,notes,is_demo,created_at,updated_at)
            VALUES ('person-fixture','Fixture User','',0,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP)"""
        )
        connection.exec_driver_sql(
            """INSERT INTO assignments
            (id,person_id,endpoint_id,route_id,notes,is_demo,created_at,updated_at)
            VALUES ('assignment-fixture','person-fixture','endpoint-landing','route-fixture','Fixture assignment',0,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP)"""
        )
    run_migrations(migration_engine)
    with migration_engine.connect() as migrated:
        assert migrated.exec_driver_sql("SELECT MAX(version) FROM schema_migrations").scalar_one() == 7
        route_count = migrated.exec_driver_sql("SELECT COUNT(*) FROM routes").scalar_one()
        assert migrated.exec_driver_sql("SELECT COUNT(DISTINCT route_id) FROM route_steps").scalar_one() == route_count
        assert migrated.exec_driver_sql("SELECT COUNT(*) FROM route_people").scalar_one() >= 1
        assert migrated.exec_driver_sql("PRAGMA integrity_check").scalar_one() == "ok"
        assert migrated.exec_driver_sql("PRAGMA foreign_key_check").all() == []


def test_schema_v4_migration_separates_explicit_exit_steps(tmp_path: Path):
    database = tmp_path / "schema3-with-exit.sqlite3"
    migration_engine = create_engine(f"sqlite:///{database}")
    Base.metadata.create_all(migration_engine)
    with migration_engine.begin() as connection:
        connection.exec_driver_sql("DROP TABLE route_split_outputs")
        connection.exec_driver_sql("CREATE TABLE schema_migrations (version INTEGER PRIMARY KEY, applied_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)")
        connection.exec_driver_sql("INSERT INTO schema_migrations(version) VALUES (3)")
        connection.exec_driver_sql(
            """INSERT INTO routes
            (id,name,notes,status,expires_on,tags,source,split_mode,extra_data,is_demo,created_at,updated_at)
            VALUES ('route-v4','迁移线路','','active',NULL,'','','ai','{}',0,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP)"""
        )
        for position, role, label in ((0, "entry", "入口"), (1, "ix", "IX"), (2, "landing", "落地"), (3, "exit", "出口")):
            connection.exec_driver_sql(
                """INSERT INTO route_steps
                (id,route_id,position,role,label,host_id,endpoint_id,address,domain,port,protocol,panel_id,protocol_type,transport,panel_name,aliases,notes,created_at,updated_at)
                VALUES (?,?,?, ?,?,NULL,NULL,'','',NULL,NULL,NULL,'',NULL,'','','',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP)""",
                (f"step-{position}", "route-v4", position, role, label),
            )
    run_migrations(migration_engine)
    with migration_engine.connect() as migrated:
        assert migrated.exec_driver_sql("SELECT MAX(version) FROM schema_migrations").scalar_one() == 7
        assert migrated.exec_driver_sql("SELECT role FROM route_steps ORDER BY position").scalars().all() == ["entry", "ix", "landing"]
        output = migrated.exec_driver_sql("SELECT id, landing_position, label FROM route_split_outputs").one()
        assert tuple(output) == ("step-3", 2, "出口")
        assert migrated.exec_driver_sql("PRAGMA integrity_check").scalar_one() == "ok"
        assert migrated.exec_driver_sql("PRAGMA foreign_key_check").all() == []


def test_schema_v5_migration_separates_protocol_transport_panel_and_user_notes(tmp_path: Path):
    database = tmp_path / "schema4-route-fields.sqlite3"
    connection = sqlite3.connect(database)
    connection.executescript(
        """
        PRAGMA foreign_keys=ON;
        CREATE TABLE schema_migrations (version INTEGER PRIMARY KEY, applied_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
        INSERT INTO schema_migrations(version) VALUES (4);
        CREATE TABLE panels (id VARCHAR(36) PRIMARY KEY, name VARCHAR(160) NOT NULL);
        INSERT INTO panels(id,name) VALUES ('panel-1','旧面板');
        CREATE TABLE route_steps (
          id VARCHAR(36) PRIMARY KEY, protocol VARCHAR(16), panel_id VARCHAR(36), notes TEXT NOT NULL DEFAULT ''
        );
        CREATE TABLE route_split_outputs (
          id VARCHAR(36) PRIMARY KEY, protocol VARCHAR(16), panel_id VARCHAR(36), notes TEXT NOT NULL DEFAULT ''
        );
        INSERT INTO route_steps VALUES ('exact','tcp_udp','panel-1','协议：shadowsocks');
        INSERT INTO route_steps VALUES ('mixed','tcp',NULL,'用户说明\n协议：VLESS');
        INSERT INTO route_split_outputs VALUES ('unknown','quic',NULL,'协议：自定义协议');
        """
    )
    connection.commit()
    connection.close()

    migration_engine = create_engine(f"sqlite:///{database}")
    run_migrations(migration_engine)
    with migration_engine.connect() as migrated:
        exact = migrated.exec_driver_sql(
            "SELECT protocol_type, transport, panel_name, notes FROM route_steps WHERE id='exact'"
        ).one()
        assert tuple(exact) == ("shadowsocks", "TCP+UDP", "旧面板", "")
        mixed = migrated.exec_driver_sql(
            "SELECT protocol_type, transport, notes FROM route_steps WHERE id='mixed'"
        ).one()
        assert tuple(mixed) == ("", "TCP", "用户说明\n协议：VLESS")
        unknown = migrated.exec_driver_sql(
            "SELECT protocol_type, transport, notes FROM route_split_outputs WHERE id='unknown'"
        ).one()
        assert tuple(unknown) == ("自定义协议", "quic", "")
        assert migrated.exec_driver_sql("SELECT MAX(version) FROM schema_migrations").scalar_one() == 7
        assert migrated.exec_driver_sql("PRAGMA integrity_check").scalar_one() == "ok"
        assert migrated.exec_driver_sql("PRAGMA foreign_key_check").all() == []


def test_schema_v6_migration_freezes_previous_visible_route_order(tmp_path: Path):
    database = tmp_path / "schema5-route-order.sqlite3"
    connection = sqlite3.connect(database)
    connection.executescript(
        """
        CREATE TABLE schema_migrations (version INTEGER PRIMARY KEY, applied_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
        INSERT INTO schema_migrations(version) VALUES (5);
        CREATE TABLE routes (id VARCHAR(36) PRIMARY KEY, name VARCHAR(180) NOT NULL, updated_at DATETIME NOT NULL);
        INSERT INTO routes VALUES ('older','第二条','2026-01-01 00:00:00');
        INSERT INTO routes VALUES ('newest','第一条','2026-03-01 00:00:00');
        INSERT INTO routes VALUES ('middle','第三条','2026-02-01 00:00:00');
        """
    )
    connection.commit()
    connection.close()

    migration_engine = create_engine(f"sqlite:///{database}")
    run_migrations(migration_engine)
    with migration_engine.connect() as migrated:
        order = migrated.exec_driver_sql(
            "SELECT id, sort_order FROM routes ORDER BY sort_order, id"
        ).all()
        assert order == [("newest", 1000), ("middle", 2000), ("older", 3000)]
        assert migrated.exec_driver_sql("SELECT MAX(version) FROM schema_migrations").scalar_one() == 7
        assert migrated.exec_driver_sql("PRAGMA integrity_check").scalar_one() == "ok"
        assert migrated.exec_driver_sql("PRAGMA foreign_key_check").all() == []


def test_schema_v7_migration_adds_independent_ip_identity_library(tmp_path: Path):
    database = tmp_path / "schema6-ip-identities.sqlite3"
    connection = sqlite3.connect(database)
    connection.executescript(
        """
        CREATE TABLE schema_migrations (version INTEGER PRIMARY KEY, applied_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
        INSERT INTO schema_migrations(version) VALUES (6);
        CREATE TABLE routes (id VARCHAR(36) PRIMARY KEY, name VARCHAR(180) NOT NULL);
        INSERT INTO routes VALUES ('route-1','保留线路');
        """
    )
    connection.commit()
    connection.close()

    migration_engine = create_engine(f"sqlite:///{database}")
    run_migrations(migration_engine)
    with migration_engine.connect() as migrated:
        assert migrated.exec_driver_sql("SELECT MAX(version) FROM schema_migrations").scalar_one() == 7
        columns = {row[1] for row in migrated.exec_driver_sql("PRAGMA table_info(ip_identities)").all()}
        assert columns == {"id", "ip_address", "server_name", "created_at", "updated_at"}
        indexes = migrated.exec_driver_sql("PRAGMA index_list(ip_identities)").all()
        assert any(row[1] == "ix_ip_identities_ip_address" and row[2] == 1 for row in indexes)
        assert any(row[1] == "ix_ip_identities_server_name" and row[2] == 0 for row in indexes)
        assert migrated.exec_driver_sql("SELECT name FROM routes").scalar_one() == "保留线路"
        assert migrated.exec_driver_sql("PRAGMA integrity_check").scalar_one() == "ok"
        assert migrated.exec_driver_sql("PRAGMA foreign_key_check").all() == []


def accounting_resource_payload(name: str, **overrides):
    payload = {
        "name": name,
        "merchant_name": "ExampleCloud",
        "acquisition_method": "论坛收购",
        "address": "203.0.113.26",
        "contact": "NS 用户名：abc123",
        "domain": "resource.example.test",
        "purchase_amount": "88.50",
        "currency": "USD",
        "billing_cycle": "年付",
        "purchase_date": "2026-11-01",
        "expires_on": (date.today() + timedelta(days=7)).isoformat(),
        "renewal_url": "https://billing.example.test/renew",
        "compute_spec": "1C1G",
        "disk_spec": "50G SSD",
        "server_location": "示例区域",
        "traffic_spec": "100G/月",
        "account": "private-account@example.test",
        "password": "Secret-resource-password-126",
        "notes": "独立资源备注",
    }
    payload.update(overrides)
    return payload


def test_accounting_schema_v5_normalizes_currency_and_adds_optional_fields(tmp_path: Path):
    database = tmp_path / "accounting-schema1.sqlite3"
    connection = sqlite3.connect(database)
    connection.executescript(
        """
        PRAGMA foreign_keys=ON;
        CREATE TABLE accounting_schema_migrations (
          version INTEGER PRIMARY KEY, applied_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        );
        INSERT INTO accounting_schema_migrations(version) VALUES (1);
        CREATE TABLE merchants (
          id VARCHAR(36) PRIMARY KEY, name VARCHAR(160) NOT NULL, name_key VARCHAR(160) NOT NULL,
          created_at DATETIME NOT NULL, updated_at DATETIME NOT NULL
        );
        CREATE TABLE resources (
          id VARCHAR(36) PRIMARY KEY, name VARCHAR(180) NOT NULL,
          merchant_id VARCHAR(36) REFERENCES merchants(id) ON DELETE RESTRICT,
          acquisition_method VARCHAR(160) NOT NULL, address VARCHAR(255) NOT NULL,
          domain VARCHAR(255) NOT NULL, purchase_amount NUMERIC(14, 2),
          currency VARCHAR(24) NOT NULL, billing_cycle VARCHAR(80) NOT NULL,
          purchase_date DATE, expires_on DATE, renewal_url VARCHAR(1000) NOT NULL,
          account VARCHAR(320) NOT NULL, password_ciphertext TEXT NOT NULL,
          notes TEXT NOT NULL, sort_order INTEGER NOT NULL,
          created_at DATETIME NOT NULL, updated_at DATETIME NOT NULL
        );
        INSERT INTO resources VALUES (
          'resource-legacy','保留资源',NULL,'','','',36.90,'AUD','年付','2026-01-02','2027-01-02',
          '','','','保留备注',1000,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP
        );
        """
    )
    connection.commit()
    connection.close()

    migration_engine = create_engine(f"sqlite:///{database}")
    run_accounting_migrations(migration_engine)
    run_accounting_migrations(migration_engine)
    with migration_engine.connect() as migrated:
        assert migrated.exec_driver_sql(
            "SELECT MAX(version) FROM accounting_schema_migrations"
        ).scalar_one() == 5
        columns = {row[1] for row in migrated.exec_driver_sql("PRAGMA table_info(resources)").all()}
        assert "estimated_cny" in columns
        assert "contact" in columns
        assert {"compute_spec", "disk_spec", "server_location", "traffic_spec"} <= columns
        preserved = migrated.exec_driver_sql(
            "SELECT name, purchase_amount, currency, estimated_cny, contact, compute_spec, disk_spec, "
            "server_location, traffic_spec, notes FROM resources WHERE id='resource-legacy'"
        ).one()
        assert tuple(preserved) == (
            "保留资源", 36.9, "USD", 245.86, None, None, None, None, None, "保留备注",
        )
        assert migrated.exec_driver_sql("PRAGMA integrity_check").scalar_one() == "ok"
        assert migrated.exec_driver_sql("PRAGMA foreign_key_check").all() == []


def test_accounting_schema_v5_upgrades_schema3_idempotently(tmp_path: Path):
    database = tmp_path / "accounting-schema3.sqlite3"
    connection = sqlite3.connect(database)
    connection.executescript(
        """
        CREATE TABLE accounting_schema_migrations (
          version INTEGER PRIMARY KEY, applied_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        );
        INSERT INTO accounting_schema_migrations(version) VALUES (1), (3);
        CREATE TABLE resources (
          id VARCHAR(36) PRIMARY KEY, purchase_amount NUMERIC(14, 2),
          estimated_cny NUMERIC(14, 2), currency VARCHAR(24) NOT NULL
        );
        INSERT INTO resources(id,purchase_amount,estimated_cny,currency)
        VALUES ('schema3-resource',36.90,247.23,'USD');
        """
    )
    connection.commit()
    connection.close()

    migration_engine = create_engine(f"sqlite:///{database}")
    run_accounting_migrations(migration_engine)
    run_accounting_migrations(migration_engine)
    with migration_engine.connect() as migrated:
        assert migrated.exec_driver_sql(
            "SELECT MAX(version) FROM accounting_schema_migrations"
        ).scalar_one() == 5
        columns = {row[1] for row in migrated.exec_driver_sql("PRAGMA table_info(resources)").all()}
        assert "contact" in columns
        assert {"compute_spec", "disk_spec", "server_location", "traffic_spec"} <= columns
        assert migrated.exec_driver_sql(
            "SELECT contact FROM resources WHERE id='schema3-resource'"
        ).scalar_one_or_none() is None
        assert migrated.exec_driver_sql("PRAGMA integrity_check").scalar_one() == "ok"


def test_accounting_schema_v5_upgrades_schema4_without_changing_existing_data(tmp_path: Path):
    database = tmp_path / "accounting-schema4.sqlite3"
    connection = sqlite3.connect(database)
    connection.executescript(
        """
        PRAGMA foreign_keys=ON;
        CREATE TABLE accounting_schema_migrations (
          version INTEGER PRIMARY KEY, applied_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        );
        INSERT INTO accounting_schema_migrations(version) VALUES (1), (3), (4);
        CREATE TABLE merchants (
          id VARCHAR(36) PRIMARY KEY, name VARCHAR(160) NOT NULL, name_key VARCHAR(160) NOT NULL,
          created_at DATETIME NOT NULL, updated_at DATETIME NOT NULL
        );
        CREATE TABLE resources (
          id VARCHAR(36) PRIMARY KEY, name VARCHAR(180) NOT NULL,
          merchant_id VARCHAR(36) REFERENCES merchants(id) ON DELETE RESTRICT,
          acquisition_method VARCHAR(160) NOT NULL, address VARCHAR(255) NOT NULL,
          contact VARCHAR(500), domain VARCHAR(255) NOT NULL,
          purchase_amount NUMERIC(14, 2), estimated_cny NUMERIC(14, 2),
          currency VARCHAR(24) NOT NULL, billing_cycle VARCHAR(80) NOT NULL,
          purchase_date DATE, expires_on DATE, renewal_url VARCHAR(1000) NOT NULL,
          account VARCHAR(320) NOT NULL, password_ciphertext TEXT NOT NULL,
          notes TEXT NOT NULL, sort_order INTEGER NOT NULL,
          created_at DATETIME NOT NULL, updated_at DATETIME NOT NULL
        );
        INSERT INTO resources VALUES (
          'schema4-resource','schema 4 resource',NULL,'official','203.0.113.44',
          'contact','resource.example.test',9.99,66.93,'USD','monthly',
          '2026-01-01','2027-01-01','https://example.test','account','opaque-ciphertext',
          'preserved notes',1000,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP
        );
        """
    )
    connection.commit()
    connection.close()

    migration_engine = create_engine(f"sqlite:///{database}")
    run_accounting_migrations(migration_engine)
    run_accounting_migrations(migration_engine)
    with migration_engine.connect() as migrated:
        assert migrated.exec_driver_sql(
            "SELECT MAX(version) FROM accounting_schema_migrations"
        ).scalar_one() == 5
        assert migrated.exec_driver_sql(
            "SELECT COUNT(*) FROM accounting_schema_migrations WHERE version = 5"
        ).scalar_one() == 1
        columns = {row[1] for row in migrated.exec_driver_sql("PRAGMA table_info(resources)").all()}
        assert {"compute_spec", "disk_spec", "server_location", "traffic_spec"} <= columns
        preserved = migrated.exec_driver_sql(
            "SELECT name, account, password_ciphertext, notes, compute_spec, disk_spec, "
            "server_location, traffic_spec FROM resources WHERE id='schema4-resource'"
        ).one()
        assert tuple(preserved) == (
            "schema 4 resource", "account", "opaque-ciphertext", "preserved notes",
            None, None, None, None,
        )
        assert migrated.exec_driver_sql("PRAGMA integrity_check").scalar_one() == "ok"
        assert migrated.exec_driver_sql("PRAGMA foreign_key_check").all() == []


def test_fixed_currency_rates_round_to_two_decimal_cny():
    expected = {
        "CNY": "10.00",
        "USD": "66.63",
        "HKD": "8.50",
        "JPY": "0.42",
        "EUR": "72.43",
        "GBP": "86.77",
        "SGD": "51.54",
        "CAD": "46.71",
    }
    assert {
        currency: format(estimate_cny(Decimal("10.00"), currency), ".2f")
        for currency in expected
    } == expected
    assert estimate_cny(None, "USD") is None
    assert estimate_cny(Decimal("10.00"), "") is None


def test_accounting_calendar_month_shift_clamps_month_ends():
    assert shift_calendar_months(date(2026, 1, 31), 1) == date(2026, 2, 28)
    assert shift_calendar_months(date(2024, 1, 31), 1) == date(2024, 2, 29)
    assert shift_calendar_months(date(2026, 11, 30), 3) == date(2027, 2, 28)
    assert shift_calendar_months(date(2026, 8, 31), 6) == date(2027, 2, 28)
    assert shift_calendar_months(date(2024, 2, 29), 12) == date(2025, 2, 28)
    assert shift_calendar_months(date(2026, 1, 31), -1) == date(2025, 12, 31)


def test_accounting_resource_renewal_is_atomic_and_preserves_other_fields(client: TestClient, monkeypatch):
    monkeypatch.setattr(accounting_module, "today_local", lambda: date(2026, 12, 1))
    csrf = setup_admin(client, load_demo=False)

    future = client.post(
        "/api/accounting/resources",
        headers=headers(csrf),
        json=accounting_resource_payload(
            "提前续期资源", purchase_date="2025-12-26", expires_on="2026-12-26",
        ),
    )
    assert future.status_code == 201, future.text
    future_id = future.json()["id"]

    preview = client.get(
        f"/api/accounting/resources/{future_id}/renewal-preview",
        params={"billing_cycle": "年付"},
    )
    assert preview.status_code == 200, preview.text
    assert preview.json() == {
        "resource_id": future_id,
        "billing_cycle": "年付",
        "business_date": "2026-12-01",
        "original_expires_on": "2026-12-26",
        "new_purchase_date": "2026-12-26",
        "new_expires_on": "2027-12-26",
        "basis": "current_expiry",
    }
    unchanged = get_json(client, f"/api/accounting/resources/{future_id}")
    assert unchanged["purchase_date"] == "2025-12-26"
    assert unchanged["expires_on"] == "2026-12-26"
    assert client.post(
        f"/api/accounting/resources/{future_id}/renew", json={"billing_cycle": "年付"},
    ).status_code == 403

    renewed = client.post(
        f"/api/accounting/resources/{future_id}/renew",
        headers=headers(csrf),
        json={"billing_cycle": "年付"},
    )
    assert renewed.status_code == 200, renewed.text
    body = renewed.json()
    assert body["billing_cycle"] == "年付"
    assert body["purchase_date"] == "2026-12-26"
    assert body["expires_on"] == "2027-12-26"
    assert body["name"] == "提前续期资源"
    assert body["merchant_name"] == "ExampleCloud"
    assert body["address"] == "203.0.113.26"
    assert body["contact"] == "NS 用户名：abc123"
    assert body["domain"] == "resource.example.test"
    assert body["purchase_amount"] == "88.50"
    assert body["estimated_cny"] == "589.66"
    assert body["renewal_url"] == "https://billing.example.test/renew"
    assert body["account"] == "private-account@example.test"
    assert body["notes"] == "独立资源备注"
    revealed = client.post(
        f"/api/accounting/resources/{future_id}/password/reveal", headers=headers(csrf),
    )
    assert revealed.json() == {"password": "Secret-resource-password-126"}

    for name, original_expiry, cycle, expected_purchase, expected_expiry, basis in (
        ("已过期资源", "2026-11-20", "年付", "2026-12-01", "2027-12-01", "business_today"),
        ("无到期日资源", None, "月付", "2026-12-01", "2027-01-01", "business_today"),
        ("月末资源", "2027-01-31", "月付", "2027-01-31", "2027-02-28", "current_expiry"),
    ):
        created = client.post(
            "/api/accounting/resources",
            headers=headers(csrf),
            json=accounting_resource_payload(name, expires_on=original_expiry, password=""),
        )
        item_id = created.json()["id"]
        preview_body = get_json(
            client, f"/api/accounting/resources/{item_id}/renewal-preview?billing_cycle={cycle}",
        )
        assert preview_body["basis"] == basis
        response = client.post(
            f"/api/accounting/resources/{item_id}/renew",
            headers=headers(csrf),
            json={"billing_cycle": cycle},
        )
        assert response.status_code == 200, response.text
        assert response.json()["purchase_date"] == expected_purchase
        assert response.json()["expires_on"] == expected_expiry

    invalid = client.post(
        f"/api/accounting/resources/{future_id}/renew",
        headers=headers(csrf),
        json={"billing_cycle": "一次性"},
    )
    assert invalid.status_code == 422
    assert "续期周期必须" in invalid.text


def test_accounting_is_private_independent_and_encrypts_credentials(client: TestClient):
    assert client.get("/api/accounting/resources").status_code == 401
    csrf = setup_admin(client, load_demo=False)

    created = client.post(
        "/api/accounting/resources",
        headers=headers(csrf),
        json=accounting_resource_payload("示例资源 A"),
    )
    assert created.status_code == 201, created.text
    resource_id = created.json()["id"]
    assert created.json()["merchant_name"] == "ExampleCloud"
    assert created.json()["estimated_cny"] == "589.66"
    assert created.json()["compute_spec"] == "1C1G"
    assert created.json()["disk_spec"] == "50G SSD"
    assert created.json()["server_location"] == "示例区域"
    assert created.json()["traffic_spec"] == "100G/月"
    assert created.json()["has_password"] is True
    assert "password" not in created.json()

    listed = get_json(client, "/api/accounting/resources")
    assert [item["name"] for item in listed] == ["示例资源 A"]
    assert "password" not in listed[0]
    assert "password_ciphertext" not in listed[0]
    assert listed[0]["account"] == "private-account@example.test"
    assert listed[0]["renewal_url"] == "https://billing.example.test/renew"
    detail = get_json(client, f"/api/accounting/resources/{resource_id}")
    assert detail["account"] == "private-account@example.test"
    assert detail["contact"] == "NS 用户名：abc123"
    assert detail["compute_spec"] == "1C1G"
    assert detail["disk_spec"] == "50G SSD"
    assert detail["server_location"] == "示例区域"
    assert detail["traffic_spec"] == "100G/月"
    assert detail["purchase_date"] == "2026-11-01"
    assert detail["currency"] == "USD"
    assert detail["estimated_cny"] == "589.66"
    assert "password" not in detail

    updated = client.put(
        f"/api/accounting/resources/{resource_id}",
        headers=headers(csrf),
        json=accounting_resource_payload(
            "示例资源 A", purchase_date="2026-12-02", expires_on="2027-12-03",
            currency="HKD", password="",
        ),
    )
    assert updated.status_code == 200, updated.text
    assert updated.json()["purchase_date"] == "2026-12-02"
    assert updated.json()["expires_on"] == "2027-12-03"
    assert updated.json()["currency"] == "HKD"
    assert updated.json()["estimated_cny"] == "75.23"

    invalid_currency = client.post(
        "/api/accounting/resources",
        headers=headers(csrf),
        json=accounting_resource_payload("不支持币种", currency="AUD", password=""),
    )
    assert invalid_currency.status_code == 422
    invalid_billing_cycle = client.post(
        "/api/accounting/resources",
        headers=headers(csrf),
        json=accounting_resource_payload("不支持付款周期", billing_cycle="双月付", password=""),
    )
    assert invalid_billing_cycle.status_code == 422
    assert "付款周期必须从固定选项中选择" in invalid_billing_cycle.text
    manual_estimate = accounting_resource_payload("禁止手填预估 CNY", password="")
    manual_estimate["estimated_cny"] = "999999.99"
    rejected_manual_estimate = client.post(
        "/api/accounting/resources", headers=headers(csrf), json=manual_estimate,
    )
    assert rejected_manual_estimate.status_code == 422
    rejected_legacy_currency = client.put(
        f"/api/accounting/resources/{resource_id}",
        headers=headers(csrf),
        json=accounting_resource_payload("示例资源 A", currency="AUD", password=""),
    )
    assert rejected_legacy_currency.status_code == 422
    accepted_cad = client.put(
        f"/api/accounting/resources/{resource_id}",
        headers=headers(csrf),
        json=accounting_resource_payload("示例资源 A", currency="CAD", password=""),
    )
    assert accepted_cad.status_code == 200
    assert accepted_cad.json()["currency"] == "CAD"
    assert accepted_cad.json()["estimated_cny"] == "413.36"
    amount_without_estimate = client.post(
        "/api/accounting/resources",
        headers=headers(csrf),
        json=accounting_resource_payload("无购买金额", purchase_amount=None, account="", contact="", password=""),
    )
    assert amount_without_estimate.status_code == 201, amount_without_estimate.text
    assert amount_without_estimate.json()["estimated_cny"] is None

    assert client.post(f"/api/accounting/resources/{resource_id}/password/reveal").status_code == 403
    revealed = client.post(f"/api/accounting/resources/{resource_id}/password/reveal", headers=headers(csrf))
    assert revealed.status_code == 200
    assert revealed.json() == {"password": "Secret-resource-password-126"}

    with AccountingSessionLocal() as db:
        stored = db.get(Resource, resource_id)
        assert stored.password_ciphertext
        assert "Secret-resource-password-126" not in stored.password_ciphertext
        assert db.scalar(select(func.count()).select_from(Resource)) == 2
    with SessionLocal() as db:
        assert db.scalar(select(func.count()).select_from(Route)) == 0

    account_search = client.get("/api/accounting/resources", params={"q": "private-account@example.test"})
    assert account_search.status_code == 200
    assert [item["id"] for item in account_search.json()] == [resource_id]
    assert account_search.json()[0]["account"] == "private-account@example.test"
    assert "password" not in account_search.json()[0]
    assert "password_ciphertext" not in account_search.json()[0]
    contact_search = client.get("/api/accounting/resources", params={"q": "abc123"})
    assert contact_search.status_code == 200
    assert [item["id"] for item in contact_search.json()] == [resource_id]
    cleared_contact = client.put(
        f"/api/accounting/resources/{resource_id}",
        headers=headers(csrf),
        json=accounting_resource_payload("示例资源 A", contact="", password=""),
    )
    assert cleared_contact.status_code == 200
    assert cleared_contact.json()["contact"] == ""
    assert client.get("/api/accounting/resources", params={"q": "abc123"}).json() == []
    password_search = client.get("/api/accounting/resources", params={"q": "Secret-resource-password-126"})
    assert password_search.status_code == 200
    assert password_search.json() == []


def test_accounting_renewal_url_normalization_and_list_security(client: TestClient):
    assert client.get("/api/accounting/resources").status_code == 401
    csrf = setup_admin(client, load_demo=False)
    cases = (
        ("E2E_TEST bare renewal URL", "dmit.io", "https://dmit.io"),
        ("E2E_TEST Telegram renewal URL", "tg用户名@tophxtg", "https://t.me/tophxtg"),
        ("E2E_TEST bare Telegram URL", "t.me/tophxtg", "https://t.me/tophxtg"),
        ("E2E_TEST unsafe renewal URL", "javascript:alert(1)", "javascript:alert(1)"),
        ("E2E_TEST unsafe data URL", "data:text/html,unsafe", "data:text/html,unsafe"),
    )
    for index, (name, renewal_url, expected) in enumerate(cases):
        response = client.post(
            "/api/accounting/resources",
            headers=headers(csrf),
            json=accounting_resource_payload(
                name, address=f"203.0.113.{150 + index}", renewal_url=renewal_url,
                account=f"overview-{index}@example.test", password="task02-secret",
            ),
        )
        assert response.status_code == 201, response.text
        assert response.json()["renewal_url"] == expected

    listed = get_json(client, "/api/accounting/resources")
    assert [item["renewal_url"] for item in listed] == [expected for _name, _input, expected in cases]
    assert [item["account"] for item in listed] == [
        f"overview-{index}@example.test" for index in range(len(cases))
    ]
    assert all("password" not in item and "password_ciphertext" not in item for item in listed)
    assert "task02-secret" not in str(listed)


def test_accounting_server_configuration_round_trip_and_clear_to_null(client: TestClient):
    csrf = setup_admin(client, load_demo=False)
    empty_payload = accounting_resource_payload(
        "E2E_TEST server configuration empty",
        compute_spec=" ", disk_spec="", server_location="\t", traffic_spec="",
    )
    created = client.post(
        "/api/accounting/resources", headers=headers(csrf), json=empty_payload,
    )
    assert created.status_code == 201, created.text
    resource_id = created.json()["id"]
    assert {created.json()[field] for field in (
        "compute_spec", "disk_spec", "server_location", "traffic_spec",
    )} == {""}

    with AccountingSessionLocal() as db:
        stored = db.get(Resource, resource_id)
        assert stored is not None
        assert (stored.compute_spec, stored.disk_spec, stored.server_location, stored.traffic_spec) == (
            None, None, None, None,
        )
        original_ciphertext = stored.password_ciphertext
        assert original_ciphertext

    partial = accounting_resource_payload(
        "E2E_TEST server configuration partial", password="",
        compute_spec="2C4G", disk_spec="", server_location="Singapore", traffic_spec="",
    )
    updated = client.put(
        f"/api/accounting/resources/{resource_id}", headers=headers(csrf), json=partial,
    )
    assert updated.status_code == 200, updated.text
    assert {
        field: updated.json()[field]
        for field in ("compute_spec", "disk_spec", "server_location", "traffic_spec")
    } == {
        "compute_spec": "2C4G", "disk_spec": "", "server_location": "Singapore", "traffic_spec": "",
    }

    populated = accounting_resource_payload(
        "E2E_TEST server configuration populated", password="",
        compute_spec="4C8G", disk_spec="80G NVMe", server_location="Tokyo", traffic_spec="1TB/month",
    )
    updated = client.put(
        f"/api/accounting/resources/{resource_id}", headers=headers(csrf), json=populated,
    )
    assert updated.status_code == 200, updated.text
    assert [updated.json()[field] for field in (
        "compute_spec", "disk_spec", "server_location", "traffic_spec",
    )] == ["4C8G", "80G NVMe", "Tokyo", "1TB/month"]

    cleared = accounting_resource_payload(
        "E2E_TEST server configuration cleared", password="",
        compute_spec="", disk_spec="  ", server_location="", traffic_spec="\n",
    )
    updated = client.put(
        f"/api/accounting/resources/{resource_id}", headers=headers(csrf), json=cleared,
    )
    assert updated.status_code == 200, updated.text
    assert {updated.json()[field] for field in (
        "compute_spec", "disk_spec", "server_location", "traffic_spec",
    )} == {""}
    assert client.post(
        f"/api/accounting/resources/{resource_id}/password/reveal", headers=headers(csrf),
    ).json() == {"password": "Secret-resource-password-126"}

    with AccountingSessionLocal() as db:
        stored = db.get(Resource, resource_id)
        assert stored is not None
        assert (stored.compute_spec, stored.disk_spec, stored.server_location, stored.traffic_spec) == (
            None, None, None, None,
        )
        assert stored.password_ciphertext == original_ciphertext


def test_accounting_merchants_resources_order_and_restrict_delete(client: TestClient):
    csrf = setup_admin(client, load_demo=False)
    first = client.post("/api/accounting/resources", headers=headers(csrf), json=accounting_resource_payload("示例资源 A"))
    second = client.post(
        "/api/accounting/resources",
        headers=headers(csrf),
        json=accounting_resource_payload("示例资源 B", address="203.0.113.27", password=""),
    )
    third = client.post(
        "/api/accounting/resources",
        headers=headers(csrf),
        json=accounting_resource_payload("示例资源 C", merchant_name="SampleCloud", address="203.0.113.28", password=""),
    )
    assert all(response.status_code == 201 for response in (first, second, third))
    merchants = get_json(client, "/api/accounting/merchants")
    assert [(item["name"], item["resource_count"]) for item in merchants] == [("ExampleCloud", 2), ("SampleCloud", 1)]

    duplicate = client.post("/api/accounting/merchants", headers=headers(csrf), json={"name": " examplecloud "})
    assert duplicate.status_code == 409
    examplecloud = merchants[0]
    blocked = client.delete(f"/api/accounting/merchants/{examplecloud['id']}", headers=headers(csrf))
    assert blocked.status_code == 409
    assert "先重新分配或解除关联" in blocked.json()["detail"]

    before = [item["id"] for item in get_json(client, "/api/accounting/resources")]
    first_detail = get_json(client, f"/api/accounting/resources/{first.json()['id']}")
    update_payload = accounting_resource_payload(
        "示例资源 A 已修改", merchant_id=examplecloud["id"], merchant_name="", password="",
        address=first_detail["address"],
    )
    updated = client.put(f"/api/accounting/resources/{first.json()['id']}", headers=headers(csrf), json=update_payload)
    assert updated.status_code == 200, updated.text
    after = [item["id"] for item in get_json(client, "/api/accounting/resources")]
    assert after == before
    assert get_json(client, f"/api/accounting/resources/{second.json()['id']}")["name"] == "示例资源 B"

    for resource_id in (first.json()["id"], second.json()["id"]):
        detail = get_json(client, f"/api/accounting/resources/{resource_id}")
        unlink_payload = accounting_resource_payload(detail["name"], merchant_name="", merchant_id=None, password="")
        response = client.put(f"/api/accounting/resources/{resource_id}", headers=headers(csrf), json=unlink_payload)
        assert response.status_code == 200, response.text
    assert client.delete(f"/api/accounting/merchants/{examplecloud['id']}", headers=headers(csrf)).status_code == 200
    assert len(get_json(client, "/api/accounting/resources")) == 3


def test_accounting_expiration_boundaries_use_business_dates(client: TestClient):
    csrf = setup_admin(client, load_demo=False)
    today = today_local()
    cases = [
        ("已过期", today - timedelta(days=1), "expired"),
        ("今天到期", today, "today"),
        ("明天到期", today + timedelta(days=1), "within_7_days"),
        ("七天到期", today + timedelta(days=7), "within_7_days"),
        ("八天到期", today + timedelta(days=8), "future"),
        ("未记录", None, "unrecorded"),
    ]
    for name, expires_on, _status in cases:
        payload = accounting_resource_payload(name, merchant_name="", password="", expires_on=expires_on.isoformat() if expires_on else None)
        assert client.post("/api/accounting/resources", headers=headers(csrf), json=payload).status_code == 201
    resources = get_json(client, "/api/accounting/resources")
    assert {item["name"]: item["expiration_status"] for item in resources} == {name: status for name, _date, status in cases}
    overview = get_json(client, "/api/accounting/overview")
    assert overview["total"] == 6
    assert overview["due_within_7_days"] == 3
    assert overview["expired"] == 1
    assert overview["timezone"] == "Asia/Shanghai"
    assert [item["name"] for item in overview["alerts"]] == ["已过期", "今天到期", "明天到期", "七天到期"]


@pytest.mark.parametrize(
    ("business_today", "expires_on", "expected_status", "expected_days"),
    [
        (date(2026, 12, 2), None, "unrecorded", None),
        (date(2026, 12, 2), date(2026, 12, 10), "future", 8),
        (date(2026, 12, 2), date(2026, 12, 9), "within_7_days", 7),
        (date(2026, 12, 2), date(2026, 12, 3), "within_7_days", 1),
        (date(2026, 12, 2), date(2026, 12, 2), "today", 0),
        (date(2026, 12, 2), date(2026, 12, 1), "expired", -1),
        (date(2026, 1, 31), date(2026, 2, 1), "within_7_days", 1),
        (date(2026, 12, 31), date(2027, 1, 1), "within_7_days", 1),
        (date(2024, 2, 28), date(2024, 2, 29), "within_7_days", 1),
        (date(2024, 2, 29), date(2024, 3, 8), "future", 8),
    ],
)
def test_accounting_expiration_status_boundaries(
    monkeypatch, business_today: date, expires_on: date | None, expected_status: str, expected_days: int | None
):
    monkeypatch.setattr(accounting_module, "today_local", lambda: business_today)
    assert accounting_module.expiration(expires_on) == (expected_status, expected_days)


def test_accounting_business_date_uses_shanghai_when_utc_is_previous_day(monkeypatch):
    class FrozenDateTime(datetime):
        @classmethod
        def now(cls, tz=None):
            value = cls(2026, 12, 1, 16, 30, tzinfo=timezone.utc)
            return value if tz is None else value.astimezone(tz)

    monkeypatch.setattr(accounting_module, "datetime", FrozenDateTime)
    assert accounting_module.today_local() == date(2026, 12, 2)
    assert accounting_module.expiration(date(2026, 12, 2)) == ("today", 0)


def test_accounting_resource_views_apply_seven_complete_day_grace_period(client: TestClient, monkeypatch):
    business_today = date(2026, 12, 2)
    monkeypatch.setattr(accounting_module, "today_local", lambda: business_today)
    csrf = setup_admin(client, load_demo=False)
    cases = [
        ("E2E_TEST 范围 无日期", None, "overview"),
        ("E2E_TEST 范围 未来", business_today + timedelta(days=8), "overview"),
        ("E2E_TEST 范围 当天", business_today, "overview"),
        ("E2E_TEST 范围 过期一天", business_today - timedelta(days=1), "overview"),
        ("E2E_TEST 范围 过期七天", business_today - timedelta(days=7), "overview"),
        ("E2E_TEST 范围 过期八天续期", business_today - timedelta(days=8), "expired"),
        ("E2E_TEST 范围 过期八天清空", business_today - timedelta(days=8), "expired"),
    ]
    created = {}
    for name, expires_on, expected_view in cases:
        response = client.post(
            "/api/accounting/resources",
            headers=headers(csrf),
            json=accounting_resource_payload(
                name,
                merchant_name="",
                password="",
                expires_on=expires_on.isoformat() if expires_on else None,
            ),
        )
        assert response.status_code == 201, response.text
        assert response.json()["resource_view"] == expected_view
        created[name] = response.json()

    all_resources = get_json(client, "/api/accounting/resources")
    overview_resources = get_json(client, "/api/accounting/resources?view=overview")
    expired_resources = get_json(client, "/api/accounting/resources?view=expired")
    all_ids = {item["id"] for item in all_resources}
    overview_ids = {item["id"] for item in overview_resources}
    expired_ids = {item["id"] for item in expired_resources}
    assert len(all_ids) == len(cases)
    assert overview_ids.isdisjoint(expired_ids)
    assert overview_ids | expired_ids == all_ids
    assert len(overview_ids) == 5
    assert len(expired_ids) == 2
    assert len(get_json(client, "/api/accounting/resources?view=overview&q=范围")) == 5
    assert len(get_json(client, "/api/accounting/resources?view=expired&q=范围")) == 2
    assert client.get("/api/accounting/resources?view=invalid").status_code == 422

    stats = get_json(client, "/api/accounting/overview")
    assert stats["total"] == 7
    assert stats["due_within_7_days"] == 1
    assert stats["expired"] == 4

    renewal_name = "E2E_TEST 范围 过期八天续期"
    renewal_id = created[renewal_name]["id"]
    renewed = client.post(
        f"/api/accounting/resources/{renewal_id}/renew",
        headers=headers(csrf),
        json={"billing_cycle": "月付"},
    )
    assert renewed.status_code == 200, renewed.text
    assert renewed.json()["id"] == renewal_id
    assert renewed.json()["resource_view"] == "overview"

    clear_name = "E2E_TEST 范围 过期八天清空"
    clear_id = created[clear_name]["id"]
    cleared = client.put(
        f"/api/accounting/resources/{clear_id}",
        headers=headers(csrf),
        json=accounting_resource_payload(clear_name, merchant_name="", password="", expires_on=None),
    )
    assert cleared.status_code == 200, cleared.text
    assert cleared.json()["id"] == clear_id
    assert cleared.json()["resource_view"] == "overview"

    future_name = "E2E_TEST 范围 未来"
    future_id = created[future_name]["id"]
    archived = client.put(
        f"/api/accounting/resources/{future_id}",
        headers=headers(csrf),
        json=accounting_resource_payload(
            future_name,
            merchant_name="",
            password="",
            expires_on=(business_today - timedelta(days=8)).isoformat(),
        ),
    )
    assert archived.status_code == 200, archived.text
    assert archived.json()["id"] == future_id
    assert archived.json()["resource_view"] == "expired"

    final_all = get_json(client, "/api/accounting/resources")
    final_overview = get_json(client, "/api/accounting/resources?view=overview")
    final_expired = get_json(client, "/api/accounting/resources?view=expired")
    assert {item["id"] for item in final_all} == all_ids
    assert {item["id"] for item in final_overview}.isdisjoint({item["id"] for item in final_expired})
    assert {item["id"] for item in final_overview} | {item["id"] for item in final_expired} == all_ids

    with AccountingSessionLocal() as db:
        assert db.scalar(select(func.count()).select_from(Resource)) == len(cases)
        assert db.execute(text("SELECT MAX(version) FROM accounting_schema_migrations")).scalar_one() == 5
        assert db.execute(text("PRAGMA integrity_check")).scalar_one() == "ok"
        assert db.execute(text("PRAGMA foreign_key_check")).all() == []


def test_accounting_backup_restore_is_independent(client: TestClient):
    csrf = setup_admin(client, load_demo=False)
    host = client.post("/api/hosts", headers=headers(csrf), json={"name": "线路库保留主机", "role": "other"})
    assert host.status_code == 201
    resource = client.post("/api/accounting/resources", headers=headers(csrf), json=accounting_resource_payload("备份资源"))
    assert resource.status_code == 201
    with AccountingSessionLocal() as db:
        original_ciphertext = db.get(Resource, resource.json()["id"]).password_ciphertext
    original_key = credential_key_path().read_bytes()

    backup = client.post("/api/accounting/backup/create", headers=headers(csrf))
    assert backup.status_code == 200, backup.text
    filename = backup.json()["filename"]
    assert filename.startswith("accounting-db-")
    assert any(item["filename"] == filename for item in get_json(client, "/api/accounting/backup/list"))
    assert client.delete(f"/api/accounting/resources/{resource.json()['id']}", headers=headers(csrf)).status_code == 200
    assert get_json(client, "/api/accounting/resources") == []

    restored = client.post(f"/api/accounting/backup/restore/{filename}", headers=headers(csrf))
    assert restored.status_code == 200, restored.text
    assert [item["name"] for item in get_json(client, "/api/accounting/resources")] == ["备份资源"]
    detail = get_json(client, f"/api/accounting/resources/{resource.json()['id']}")
    assert [detail[field] for field in (
        "compute_spec", "disk_spec", "server_location", "traffic_spec",
    )] == ["1C1G", "50G SSD", "示例区域", "100G/月"]
    revealed = client.post(
        f"/api/accounting/resources/{resource.json()['id']}/password/reveal", headers=headers(csrf),
    )
    assert revealed.json() == {"password": "Secret-resource-password-126"}
    with AccountingSessionLocal() as db:
        assert db.get(Resource, resource.json()["id"]).password_ciphertext == original_ciphertext
    assert credential_key_path().read_bytes() == original_key
    assert [item["name"] for item in get_json(client, "/api/hosts")] == ["线路库保留主机"]
    with accounting_engine.connect() as connection:
        assert connection.exec_driver_sql("SELECT MAX(version) FROM accounting_schema_migrations").scalar_one() == 5
        assert connection.exec_driver_sql("PRAGMA integrity_check").scalar_one() == "ok"
        assert connection.exec_driver_sql("PRAGMA foreign_key_check").all() == []
