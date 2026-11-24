import json
import os
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any

from fastapi import Depends, FastAPI, HTTPException, Query, Request, Response, UploadFile, status
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from sqlalchemy import func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, joinedload

from .auth import (
    COOKIE_NAME,
    check_login_rate,
    cleanup_sessions,
    clear_login_rate,
    create_session,
    get_current_session,
    get_db,
    hash_token,
    password_hash,
    record_failed_login,
    require_csrf,
)
from .backup import BACKUP_DIR, create_snapshot, export_data, import_data
from .database import Base, SessionLocal, engine
from .graph import possible_paths, search_relationships
from .models import Assignment, Connection, Endpoint, Host, LoginSession, Panel, Person, Route, RouteConnection, User
from .schemas import AssignmentInput, ConnectionInput, Credentials, EndpointInput, HostInput, ImportPayload, PanelInput, PersonInput, RouteInput, SetupInput
from .seed import load_demo_data


@asynccontextmanager
async def lifespan(_app: FastAPI):
    Base.metadata.create_all(engine)
    with SessionLocal() as db:
        cleanup_sessions(db)
    yield


app = FastAPI(title="LineAtlas API", version="1.0.0", docs_url=None, redoc_url=None, lifespan=lifespan)


@app.middleware("http")
async def security_headers(request: Request, call_next):
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "same-origin"
    response.headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=()"
    if request.url.path.startswith("/api/"):
        response.headers["Cache-Control"] = "no-store"
    return response


def auth_payload(session: LoginSession) -> dict[str, Any]:
    return {"authenticated": True, "username": session.user.username, "csrf_token": session.csrf_token}


@app.get("/api/health")
def health():
    return {"status": "ok", "version": "1.0.0"}


@app.get("/api/auth/status")
def auth_status(request: Request, db: Session = Depends(get_db)):
    has_admin = db.scalar(select(func.count()).select_from(User)) > 0
    token = request.cookies.get(COOKIE_NAME)
    if not token:
        return {"setup_required": not has_admin, "authenticated": False}
    session = db.scalar(select(LoginSession).where(LoginSession.token_hash == hash_token(token)).options(joinedload(LoginSession.user)))
    if not session:
        return {"setup_required": not has_admin, "authenticated": False}
    return {"setup_required": False, **auth_payload(session)}


@app.post("/api/auth/setup", status_code=201)
def setup(payload: SetupInput, response: Response, db: Session = Depends(get_db)):
    if db.scalar(select(func.count()).select_from(User)):
        raise HTTPException(status_code=409, detail="管理员已创建")
    user = User(username=payload.username, password_hash=password_hash.hash(payload.password))
    db.add(user)
    db.commit()
    db.refresh(user)
    if payload.load_demo:
        load_demo_data(db)
    session = create_session(db, user, response)
    return auth_payload(session)


@app.post("/api/auth/login")
def login(payload: Credentials, request: Request, response: Response, db: Session = Depends(get_db)):
    client_ip = request.client.host if request.client else "unknown"
    check_login_rate(client_ip)
    user = db.scalar(select(User).where(User.username == payload.username))
    if not user or not password_hash.verify(payload.password, user.password_hash):
        record_failed_login(client_ip)
        raise HTTPException(status_code=401, detail="用户名或密码错误")
    clear_login_rate(client_ip)
    session = create_session(db, user, response)
    return auth_payload(session)


@app.post("/api/auth/logout")
def logout(response: Response, session: LoginSession = Depends(require_csrf), db: Session = Depends(get_db)):
    db.delete(session)
    db.commit()
    response.delete_cookie(COOKIE_NAME, path="/")
    return {"ok": True}


def panel_json(item: Panel) -> dict:
    return {"id": item.id, "name": item.name, "software": item.software, "ownership": item.ownership, "notes": item.notes, "is_demo": item.is_demo}


def host_json(item: Host) -> dict:
    return {"id": item.id, "name": item.name, "address": item.address, "region": item.region, "provider": item.provider, "aliases": item.aliases, "role": item.role, "notes": item.notes, "is_demo": item.is_demo}


def endpoint_json(item: Endpoint) -> dict:
    return {
        "id": item.id, "host_id": item.host_id, "host_name": item.host.name, "port": item.port, "protocol": item.protocol,
        "purpose": item.purpose, "service_name": item.service_name, "panel_id": item.panel_id,
        "panel_name": item.panel.name if item.panel else None, "notes": item.notes, "status": item.status, "is_demo": item.is_demo,
    }


def connection_json(item: Connection) -> dict:
    return {
        "id": item.id, "upstream_endpoint_id": item.upstream_endpoint_id, "downstream_endpoint_id": item.downstream_endpoint_id,
        "upstream_label": f"{item.upstream.host.name}:{item.upstream.port}", "downstream_label": f"{item.downstream.host.name}:{item.downstream.port}",
        "panel_id": item.panel_id, "panel_name": item.panel.name if item.panel else None, "forward_type": item.forward_type,
        "description": item.description, "verification_status": item.verification_status, "is_demo": item.is_demo,
    }


def route_json(item: Route) -> dict:
    segments = sorted(item.segments, key=lambda value: value.position)
    return {
        "id": item.id, "name": item.name, "notes": item.notes, "status": item.status, "is_demo": item.is_demo,
        "connection_ids": [segment.connection_id for segment in segments],
        "connection_labels": [f"{segment.connection.upstream.host.name}:{segment.connection.upstream.port} → {segment.connection.downstream.host.name}:{segment.connection.downstream.port}" for segment in segments],
    }


def person_json(item: Person) -> dict:
    return {"id": item.id, "name": item.name, "notes": item.notes, "is_demo": item.is_demo}


def assignment_json(item: Assignment) -> dict:
    return {
        "id": item.id, "person_id": item.person_id, "person_name": item.person.name, "endpoint_id": item.endpoint_id,
        "endpoint_label": f"{item.endpoint.host.name}:{item.endpoint.port}", "route_id": item.route_id,
        "route_name": item.route.name if item.route else None, "notes": item.notes, "is_demo": item.is_demo,
    }


@app.get("/api/stats")
def stats(_session: LoginSession = Depends(get_current_session), db: Session = Depends(get_db)):
    return {
        "panels": db.scalar(select(func.count()).select_from(Panel)),
        "hosts": db.scalar(select(func.count()).select_from(Host)),
        "endpoints": db.scalar(select(func.count()).select_from(Endpoint)),
        "connections": db.scalar(select(func.count()).select_from(Connection)),
        "routes": db.scalar(select(func.count()).select_from(Route)),
        "persons": db.scalar(select(func.count()).select_from(Person)),
        "assignments": db.scalar(select(func.count()).select_from(Assignment)),
    }


@app.get("/api/search")
def search(q: str = Query(min_length=1, max_length=160), _session: LoginSession = Depends(get_current_session), db: Session = Depends(get_db)):
    return search_relationships(db, q)


@app.get("/api/paths")
def paths(start_endpoint_id: str, end_endpoint_id: str, _session: LoginSession = Depends(get_current_session), db: Session = Depends(get_db)):
    return possible_paths(db, start_endpoint_id, end_endpoint_id)


@app.get("/api/panels")
def list_panels(_session: LoginSession = Depends(get_current_session), db: Session = Depends(get_db)):
    return [panel_json(item) for item in db.scalars(select(Panel).order_by(Panel.name)).all()]


@app.post("/api/panels", status_code=201)
def create_panel(payload: PanelInput, _session: LoginSession = Depends(require_csrf), db: Session = Depends(get_db)):
    item = Panel(**payload.model_dump())
    db.add(item)
    commit_or_conflict(db, "面板名称已存在")
    return panel_json(item)


@app.put("/api/panels/{item_id}")
def update_panel(item_id: str, payload: PanelInput, _session: LoginSession = Depends(require_csrf), db: Session = Depends(get_db)):
    item = get_or_404(db, Panel, item_id)
    apply_values(item, payload.model_dump())
    commit_or_conflict(db, "面板名称已存在")
    return panel_json(item)


@app.delete("/api/panels/{item_id}")
def delete_panel(item_id: str, _session: LoginSession = Depends(require_csrf), db: Session = Depends(get_db)):
    item = get_or_404(db, Panel, item_id)
    endpoint_count = db.scalar(select(func.count()).select_from(Endpoint).where(Endpoint.panel_id == item_id))
    connection_count = db.scalar(select(func.count()).select_from(Connection).where(Connection.panel_id == item_id))
    ensure_no_dependencies(endpoint_count + connection_count, f"仍被 {endpoint_count} 个端口和 {connection_count} 条关系引用")
    return delete_item(db, item)


@app.get("/api/hosts")
def list_hosts(_session: LoginSession = Depends(get_current_session), db: Session = Depends(get_db)):
    return [host_json(item) for item in db.scalars(select(Host).order_by(Host.name)).all()]


@app.post("/api/hosts", status_code=201)
def create_host(payload: HostInput, _session: LoginSession = Depends(require_csrf), db: Session = Depends(get_db)):
    item = Host(**payload.model_dump())
    db.add(item)
    commit_or_conflict(db, "服务器名称已存在")
    return host_json(item)


@app.put("/api/hosts/{item_id}")
def update_host(item_id: str, payload: HostInput, _session: LoginSession = Depends(require_csrf), db: Session = Depends(get_db)):
    item = get_or_404(db, Host, item_id)
    apply_values(item, payload.model_dump())
    commit_or_conflict(db, "服务器名称已存在")
    return host_json(item)


@app.delete("/api/hosts/{item_id}")
def delete_host(item_id: str, _session: LoginSession = Depends(require_csrf), db: Session = Depends(get_db)):
    item = get_or_404(db, Host, item_id)
    count = db.scalar(select(func.count()).select_from(Endpoint).where(Endpoint.host_id == item_id))
    ensure_no_dependencies(count, f"仍包含 {count} 个端口，请先处理端口")
    return delete_item(db, item)


@app.get("/api/endpoints")
def list_endpoints(_session: LoginSession = Depends(get_current_session), db: Session = Depends(get_db)):
    items = db.scalars(select(Endpoint).options(joinedload(Endpoint.host), joinedload(Endpoint.panel)).join(Host).order_by(Host.name, Endpoint.port)).unique().all()
    return [endpoint_json(item) for item in items]


@app.post("/api/endpoints", status_code=201)
def create_endpoint(payload: EndpointInput, _session: LoginSession = Depends(require_csrf), db: Session = Depends(get_db)):
    validate_refs(db, (Host, payload.host_id), (Panel, payload.panel_id))
    item = Endpoint(**payload.model_dump())
    db.add(item)
    commit_or_conflict(db, "该服务器上已存在相同端口和协议")
    return endpoint_json(load_endpoint(db, item.id))


@app.put("/api/endpoints/{item_id}")
def update_endpoint(item_id: str, payload: EndpointInput, _session: LoginSession = Depends(require_csrf), db: Session = Depends(get_db)):
    validate_refs(db, (Host, payload.host_id), (Panel, payload.panel_id))
    item = get_or_404(db, Endpoint, item_id)
    apply_values(item, payload.model_dump())
    commit_or_conflict(db, "该服务器上已存在相同端口和协议")
    return endpoint_json(load_endpoint(db, item.id))


@app.delete("/api/endpoints/{item_id}")
def delete_endpoint(item_id: str, _session: LoginSession = Depends(require_csrf), db: Session = Depends(get_db)):
    item = get_or_404(db, Endpoint, item_id)
    connection_count = db.scalar(select(func.count()).select_from(Connection).where(or_(Connection.upstream_endpoint_id == item_id, Connection.downstream_endpoint_id == item_id)))
    assignment_count = db.scalar(select(func.count()).select_from(Assignment).where(Assignment.endpoint_id == item_id))
    ensure_no_dependencies(connection_count + assignment_count, f"仍被 {connection_count} 条关系和 {assignment_count} 条分配引用")
    return delete_item(db, item)


@app.get("/api/connections")
def list_connections(_session: LoginSession = Depends(get_current_session), db: Session = Depends(get_db)):
    return [connection_json(item) for item in load_connections(db)]


@app.post("/api/connections", status_code=201)
def create_connection(payload: ConnectionInput, _session: LoginSession = Depends(require_csrf), db: Session = Depends(get_db)):
    validate_connection_payload(db, payload)
    item = Connection(**payload.model_dump())
    db.add(item)
    commit_or_conflict(db, "相同的端口关系已存在")
    return connection_json(load_connection(db, item.id))


@app.put("/api/connections/{item_id}")
def update_connection(item_id: str, payload: ConnectionInput, _session: LoginSession = Depends(require_csrf), db: Session = Depends(get_db)):
    validate_connection_payload(db, payload)
    item = get_or_404(db, Connection, item_id)
    apply_values(item, payload.model_dump())
    commit_or_conflict(db, "相同的端口关系已存在")
    return connection_json(load_connection(db, item.id))


@app.delete("/api/connections/{item_id}")
def delete_connection(item_id: str, _session: LoginSession = Depends(require_csrf), db: Session = Depends(get_db)):
    item = get_or_404(db, Connection, item_id)
    count = db.scalar(select(func.count()).select_from(RouteConnection).where(RouteConnection.connection_id == item_id))
    ensure_no_dependencies(count, f"仍被 {count} 条确认线路引用")
    return delete_item(db, item)


@app.get("/api/routes")
def list_routes(_session: LoginSession = Depends(get_current_session), db: Session = Depends(get_db)):
    return [route_json(item) for item in load_routes(db)]


@app.post("/api/routes", status_code=201)
def create_route(payload: RouteInput, _session: LoginSession = Depends(require_csrf), db: Session = Depends(get_db)):
    connections = validate_route(db, payload.connection_ids)
    item = Route(name=payload.name, notes=payload.notes, status=payload.status)
    db.add(item)
    db.flush()
    for position, connection in enumerate(connections):
        db.add(RouteConnection(route_id=item.id, connection_id=connection.id, position=position))
    commit_or_conflict(db, "线路名称或连接段重复")
    return route_json(load_route(db, item.id))


@app.put("/api/routes/{item_id}")
def update_route(item_id: str, payload: RouteInput, _session: LoginSession = Depends(require_csrf), db: Session = Depends(get_db)):
    connections = validate_route(db, payload.connection_ids)
    item = get_or_404(db, Route, item_id)
    item.name, item.notes, item.status = payload.name, payload.notes, payload.status
    for segment in list(item.segments):
        db.delete(segment)
    db.flush()
    for position, connection in enumerate(connections):
        db.add(RouteConnection(route_id=item.id, connection_id=connection.id, position=position))
    commit_or_conflict(db, "线路名称或连接段重复")
    return route_json(load_route(db, item.id))


@app.delete("/api/routes/{item_id}")
def delete_route(item_id: str, _session: LoginSession = Depends(require_csrf), db: Session = Depends(get_db)):
    item = get_or_404(db, Route, item_id)
    count = db.scalar(select(func.count()).select_from(Assignment).where(Assignment.route_id == item_id))
    ensure_no_dependencies(count, f"仍被 {count} 条使用者分配引用")
    return delete_item(db, item)


@app.get("/api/persons")
def list_persons(_session: LoginSession = Depends(get_current_session), db: Session = Depends(get_db)):
    return [person_json(item) for item in db.scalars(select(Person).order_by(Person.name)).all()]


@app.post("/api/persons", status_code=201)
def create_person(payload: PersonInput, _session: LoginSession = Depends(require_csrf), db: Session = Depends(get_db)):
    item = Person(**payload.model_dump())
    db.add(item)
    commit_or_conflict(db, "使用者名称已存在")
    return person_json(item)


@app.put("/api/persons/{item_id}")
def update_person(item_id: str, payload: PersonInput, _session: LoginSession = Depends(require_csrf), db: Session = Depends(get_db)):
    item = get_or_404(db, Person, item_id)
    apply_values(item, payload.model_dump())
    commit_or_conflict(db, "使用者名称已存在")
    return person_json(item)


@app.delete("/api/persons/{item_id}")
def delete_person(item_id: str, _session: LoginSession = Depends(require_csrf), db: Session = Depends(get_db)):
    item = get_or_404(db, Person, item_id)
    count = db.scalar(select(func.count()).select_from(Assignment).where(Assignment.person_id == item_id))
    ensure_no_dependencies(count, f"仍有 {count} 条分配，请先处理分配")
    return delete_item(db, item)


@app.get("/api/assignments")
def list_assignments(_session: LoginSession = Depends(get_current_session), db: Session = Depends(get_db)):
    items = db.scalars(select(Assignment).options(joinedload(Assignment.person), joinedload(Assignment.route), joinedload(Assignment.endpoint).joinedload(Endpoint.host)).order_by(Assignment.created_at.desc())).unique().all()
    return [assignment_json(item) for item in items]


@app.post("/api/assignments", status_code=201)
def create_assignment(payload: AssignmentInput, _session: LoginSession = Depends(require_csrf), db: Session = Depends(get_db)):
    validate_assignment(db, payload)
    item = Assignment(**payload.model_dump())
    db.add(item)
    db.commit()
    return assignment_json(load_assignment(db, item.id))


@app.put("/api/assignments/{item_id}")
def update_assignment(item_id: str, payload: AssignmentInput, _session: LoginSession = Depends(require_csrf), db: Session = Depends(get_db)):
    validate_assignment(db, payload)
    item = get_or_404(db, Assignment, item_id)
    apply_values(item, payload.model_dump())
    db.commit()
    return assignment_json(load_assignment(db, item.id))


@app.delete("/api/assignments/{item_id}")
def delete_assignment(item_id: str, _session: LoginSession = Depends(require_csrf), db: Session = Depends(get_db)):
    return delete_item(db, get_or_404(db, Assignment, item_id))


@app.get("/api/backup/export")
def backup_export(_session: LoginSession = Depends(get_current_session), db: Session = Depends(get_db)):
    return export_data(db)


@app.post("/api/backup/create")
def backup_create(_session: LoginSession = Depends(require_csrf), db: Session = Depends(get_db)):
    path = create_snapshot(db, "manual")
    return {"ok": True, "filename": path.name}


@app.get("/api/backup/list")
def backup_list(_session: LoginSession = Depends(get_current_session)):
    files = sorted(BACKUP_DIR.glob("lineatlas-*.json"), key=lambda item: item.stat().st_mtime, reverse=True)
    return [{"filename": item.name, "size": item.stat().st_size, "modified_at": item.stat().st_mtime} for item in files]


@app.post("/api/backup/import")
def backup_import(payload: ImportPayload, _session: LoginSession = Depends(require_csrf), db: Session = Depends(get_db)):
    try:
        return import_data(db, payload.data, payload.mode)
    except (ValueError, IntegrityError) as error:
        raise HTTPException(status_code=422, detail=f"导入失败：{error}") from error


@app.post("/api/backup/restore/{filename}")
def backup_restore(filename: str, _session: LoginSession = Depends(require_csrf), db: Session = Depends(get_db)):
    if Path(filename).name != filename:
        raise HTTPException(status_code=400, detail="非法文件名")
    path = BACKUP_DIR / filename
    if not path.is_file() or not filename.startswith("lineatlas-") or not filename.endswith(".json"):
        raise HTTPException(status_code=404, detail="备份不存在")
    try:
        return import_data(db, json.loads(path.read_text(encoding="utf-8")), "replace")
    except (ValueError, IntegrityError, json.JSONDecodeError) as error:
        raise HTTPException(status_code=422, detail=f"恢复失败：{error}") from error


@app.post("/api/demo/load")
def demo_load(_session: LoginSession = Depends(require_csrf), db: Session = Depends(get_db)):
    return {"ok": True, "counts": load_demo_data(db)}


def get_or_404(db: Session, model, item_id: str):
    item = db.get(model, item_id)
    if not item:
        raise HTTPException(status_code=404, detail="记录不存在")
    return item


def apply_values(item, values: dict) -> None:
    for key, value in values.items():
        setattr(item, key, value)


def commit_or_conflict(db: Session, message: str) -> None:
    try:
        db.commit()
    except IntegrityError as error:
        db.rollback()
        raise HTTPException(status_code=409, detail=message) from error


def ensure_no_dependencies(count: int, message: str) -> None:
    if count:
        raise HTTPException(status_code=409, detail=message)


def delete_item(db: Session, item):
    db.delete(item)
    db.commit()
    return {"ok": True}


def validate_refs(db: Session, *refs) -> None:
    for model, item_id in refs:
        if item_id and not db.get(model, item_id):
            raise HTTPException(status_code=422, detail=f"引用的 {model.__name__} 不存在")


def load_endpoint(db: Session, item_id: str) -> Endpoint:
    return db.scalar(select(Endpoint).where(Endpoint.id == item_id).options(joinedload(Endpoint.host), joinedload(Endpoint.panel)))


def load_connections(db: Session):
    return db.scalars(select(Connection).options(joinedload(Connection.upstream).joinedload(Endpoint.host), joinedload(Connection.downstream).joinedload(Endpoint.host), joinedload(Connection.panel)).order_by(Connection.created_at.desc())).unique().all()


def load_connection(db: Session, item_id: str) -> Connection:
    return db.scalar(select(Connection).where(Connection.id == item_id).options(joinedload(Connection.upstream).joinedload(Endpoint.host), joinedload(Connection.downstream).joinedload(Endpoint.host), joinedload(Connection.panel)))


def load_routes(db: Session):
    return db.scalars(select(Route).options(joinedload(Route.segments).joinedload(RouteConnection.connection).joinedload(Connection.upstream).joinedload(Endpoint.host), joinedload(Route.segments).joinedload(RouteConnection.connection).joinedload(Connection.downstream).joinedload(Endpoint.host)).order_by(Route.name)).unique().all()


def load_route(db: Session, item_id: str) -> Route:
    return db.scalars(select(Route).where(Route.id == item_id).options(joinedload(Route.segments).joinedload(RouteConnection.connection).joinedload(Connection.upstream).joinedload(Endpoint.host), joinedload(Route.segments).joinedload(RouteConnection.connection).joinedload(Connection.downstream).joinedload(Endpoint.host))).unique().one()


def load_assignment(db: Session, item_id: str) -> Assignment:
    return db.scalar(select(Assignment).where(Assignment.id == item_id).options(joinedload(Assignment.person), joinedload(Assignment.route), joinedload(Assignment.endpoint).joinedload(Endpoint.host)))


def validate_connection_payload(db: Session, payload: ConnectionInput) -> None:
    validate_refs(db, (Endpoint, payload.upstream_endpoint_id), (Endpoint, payload.downstream_endpoint_id), (Panel, payload.panel_id))
    if payload.upstream_endpoint_id == payload.downstream_endpoint_id:
        raise HTTPException(status_code=422, detail="上下游不能是同一个端口")


def validate_route(db: Session, connection_ids: list[str]) -> list[Connection]:
    if len(set(connection_ids)) != len(connection_ids):
        raise HTTPException(status_code=422, detail="线路不能重复包含同一关系")
    connections = [db.get(Connection, item_id) for item_id in connection_ids]
    if any(item is None for item in connections):
        raise HTTPException(status_code=422, detail="线路引用了不存在的关系")
    for previous, current in zip(connections, connections[1:]):
        if previous.downstream_endpoint_id != current.upstream_endpoint_id:
            raise HTTPException(status_code=422, detail="线路关系不连续：上一段下游端口必须等于下一段上游端口")
    return connections


def validate_assignment(db: Session, payload: AssignmentInput) -> None:
    validate_refs(db, (Person, payload.person_id), (Endpoint, payload.endpoint_id), (Route, payload.route_id))
    if payload.route_id:
        endpoint_ids = set()
        for segment in db.scalars(select(RouteConnection).where(RouteConnection.route_id == payload.route_id)).all():
            connection = db.get(Connection, segment.connection_id)
            endpoint_ids.update([connection.upstream_endpoint_id, connection.downstream_endpoint_id])
        if payload.endpoint_id not in endpoint_ids:
            raise HTTPException(status_code=422, detail="所选线路不包含该端口")


STATIC_DIR = Path(os.getenv("LINEATLAS_STATIC_DIR", Path(__file__).resolve().parents[2] / "frontend" / "dist"))
if STATIC_DIR.is_dir():
    assets_dir = STATIC_DIR / "assets"
    if assets_dir.is_dir():
        app.mount("/assets", StaticFiles(directory=assets_dir), name="assets")

    @app.get("/{full_path:path}", include_in_schema=False)
    def spa(full_path: str):
        requested = STATIC_DIR / full_path
        if full_path and requested.is_file() and STATIC_DIR in requested.resolve().parents:
            return FileResponse(requested)
        return FileResponse(STATIC_DIR / "index.html")
