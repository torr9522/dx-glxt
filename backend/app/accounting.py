from datetime import date, datetime
from decimal import Decimal
from typing import Literal
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, joinedload

from .accounting_backup import create_accounting_backup, list_accounting_backups, restore_accounting_backup
from .accounting_database import get_accounting_db
from .accounting_dates import PERIODIC_BILLING_MONTHS, renewal_period
from .accounting_models import Merchant, Resource
from .accounting_rates import estimate_cny
from .accounting_schemas import SUPPORTED_CURRENCIES, MerchantInput, ResourceInput, ResourceRenewalInput
from .auth import get_current_session, require_csrf
from .credential_crypto import CredentialDecryptionError, decrypt_password, encrypt_password
from .models import LoginSession


router = APIRouter(prefix="/api/accounting", tags=["accounting"])
BUSINESS_TIMEZONE = ZoneInfo("Asia/Shanghai")
SORT_STEP = 1000


def today_local() -> date:
    return datetime.now(BUSINESS_TIMEZONE).date()


def expiration(expires_on: date | None) -> tuple[str, int | None]:
    if expires_on is None:
        return "unrecorded", None
    days = (expires_on - today_local()).days
    if days < 0:
        return "expired", days
    if days == 0:
        return "today", 0
    if days <= 7:
        return "within_7_days", days
    return "future", days


def resource_view(expires_on: date | None) -> Literal["overview", "expired"]:
    status, days = expiration(expires_on)
    if status == "expired" and days is not None and days < -7:
        return "expired"
    return "overview"


def merchant_json(item: Merchant) -> dict:
    return {
        "id": item.id,
        "name": item.name,
        "resource_count": len(item.resources),
        "created_at": item.created_at,
        "updated_at": item.updated_at,
    }


def amount_json(value: Decimal | None) -> str | None:
    return format(value, ".2f") if value is not None else None


def resource_json(item: Resource, *, detail: bool = False) -> dict:
    status, days = expiration(item.expires_on)
    payload = {
        "id": item.id,
        "name": item.name,
        "merchant_id": item.merchant_id,
        "merchant_name": item.merchant.name if item.merchant else "",
        "acquisition_method": item.acquisition_method,
        "address": item.address,
        "contact": item.contact or "",
        "domain": item.domain,
        "purchase_amount": amount_json(item.purchase_amount),
        "estimated_cny": amount_json(item.estimated_cny),
        "currency": item.currency,
        "billing_cycle": item.billing_cycle,
        "purchase_date": item.purchase_date,
        "expires_on": item.expires_on,
        "renewal_url": item.renewal_url,
        "account": item.account,
        "compute_spec": item.compute_spec or "",
        "disk_spec": item.disk_spec or "",
        "server_location": item.server_location or "",
        "traffic_spec": item.traffic_spec or "",
        "notes": item.notes,
        "sort_order": item.sort_order,
        "expiration_status": status,
        "days_until_expiry": days,
        "resource_view": resource_view(item.expires_on),
        "has_password": bool(item.password_ciphertext),
        "created_at": item.created_at,
        "updated_at": item.updated_at,
    }
    return payload


def load_resource(db: Session, item_id: str) -> Resource:
    item = db.scalar(select(Resource).where(Resource.id == item_id).options(joinedload(Resource.merchant)))
    if not item:
        raise HTTPException(status_code=404, detail="资源不存在")
    return item


def normalized_merchant_key(name: str) -> str:
    return name.strip().casefold()


def resolve_merchant(db: Session, merchant_id: str | None, merchant_name: str) -> Merchant | None:
    if merchant_id:
        merchant = db.get(Merchant, merchant_id)
        if not merchant:
            raise HTTPException(status_code=422, detail="所选商家不存在")
        return merchant
    if not merchant_name:
        return None
    key = normalized_merchant_key(merchant_name)
    existing = db.scalar(select(Merchant).where(Merchant.name_key == key))
    if existing:
        return existing
    merchant = Merchant(name=merchant_name, name_key=key)
    db.add(merchant)
    db.flush()
    return merchant


def resource_values(payload: ResourceInput) -> dict:
    values = payload.model_dump(exclude={"merchant_id", "merchant_name", "password", "clear_password"})
    for key in ("compute_spec", "disk_spec", "server_location", "traffic_spec"):
        values[key] = values[key] or None
    values["estimated_cny"] = estimate_cny(payload.purchase_amount, payload.currency)
    return values


def renewal_preview(item: Resource, billing_cycle: str) -> dict:
    if billing_cycle not in PERIODIC_BILLING_MONTHS:
        raise HTTPException(status_code=422, detail="续期周期必须从月付、季付、半年付或年付中选择")
    business_today = today_local()
    purchase_date, expires_on, basis = renewal_period(item.expires_on, billing_cycle, business_today)
    return {
        "resource_id": item.id,
        "billing_cycle": billing_cycle,
        "business_date": business_today,
        "original_expires_on": item.expires_on,
        "new_purchase_date": purchase_date,
        "new_expires_on": expires_on,
        "basis": basis,
    }


def validate_currency(currency: str) -> None:
    if currency and currency not in SUPPORTED_CURRENCIES:
        raise HTTPException(status_code=422, detail="货币必须从固定选项中选择")


def commit_or_conflict(db: Session, message: str) -> None:
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(status_code=409, detail=message) from exc


@router.get("/merchants")
def list_merchants(_session: LoginSession = Depends(get_current_session), db: Session = Depends(get_accounting_db)):
    items = db.scalars(select(Merchant).options(joinedload(Merchant.resources)).order_by(Merchant.created_at, Merchant.id)).unique().all()
    return [merchant_json(item) for item in items]


@router.post("/merchants", status_code=201)
def create_merchant(payload: MerchantInput, _session: LoginSession = Depends(require_csrf), db: Session = Depends(get_accounting_db)):
    key = normalized_merchant_key(payload.name)
    if db.scalar(select(Merchant).where(Merchant.name_key == key)):
        raise HTTPException(status_code=409, detail="该商家已存在，请使用已有商家")
    item = Merchant(name=payload.name, name_key=key)
    db.add(item)
    commit_or_conflict(db, "该商家已存在，请使用已有商家")
    db.refresh(item)
    return merchant_json(item)


@router.put("/merchants/{item_id}")
def update_merchant(item_id: str, payload: MerchantInput, _session: LoginSession = Depends(require_csrf), db: Session = Depends(get_accounting_db)):
    item = db.get(Merchant, item_id)
    if not item:
        raise HTTPException(status_code=404, detail="商家不存在")
    key = normalized_merchant_key(payload.name)
    duplicate = db.scalar(select(Merchant).where(Merchant.name_key == key, Merchant.id != item_id))
    if duplicate:
        raise HTTPException(status_code=409, detail="该商家已存在，请使用已有商家")
    item.name = payload.name
    item.name_key = key
    commit_or_conflict(db, "该商家已存在，请使用已有商家")
    db.refresh(item)
    return merchant_json(item)


@router.delete("/merchants/{item_id}")
def delete_merchant(item_id: str, _session: LoginSession = Depends(require_csrf), db: Session = Depends(get_accounting_db)):
    item = db.get(Merchant, item_id)
    if not item:
        raise HTTPException(status_code=404, detail="商家不存在")
    count = db.scalar(select(func.count()).select_from(Resource).where(Resource.merchant_id == item_id)) or 0
    if count:
        raise HTTPException(status_code=409, detail="该商家仍有关联资源，请先重新分配或解除关联")
    db.delete(item)
    db.commit()
    return {"ok": True}


@router.get("/resources")
def list_resources(
    q: str = "",
    view: Literal["all", "overview", "expired"] = "all",
    _session: LoginSession = Depends(get_current_session),
    db: Session = Depends(get_accounting_db),
):
    statement = select(Resource).outerjoin(Resource.merchant).options(joinedload(Resource.merchant)).order_by(Resource.sort_order, Resource.id)
    query = q.strip()
    if query:
        term = f"%{query}%"
        statement = statement.where(or_(
            Resource.name.ilike(term), Merchant.name.ilike(term), Resource.acquisition_method.ilike(term),
            Resource.address.ilike(term), Resource.contact.ilike(term), Resource.domain.ilike(term), Resource.account.ilike(term),
            Resource.renewal_url.ilike(term), Resource.notes.ilike(term),
        ))
    items = db.scalars(statement).unique().all()
    if view != "all":
        items = [item for item in items if resource_view(item.expires_on) == view]
    return [resource_json(item) for item in items]


@router.get("/resources/{item_id}")
def get_resource(item_id: str, _session: LoginSession = Depends(get_current_session), db: Session = Depends(get_accounting_db)):
    return resource_json(load_resource(db, item_id), detail=True)


@router.get("/resources/{item_id}/renewal-preview")
def preview_resource_renewal(
    item_id: str,
    billing_cycle: str,
    _session: LoginSession = Depends(get_current_session),
    db: Session = Depends(get_accounting_db),
):
    return renewal_preview(load_resource(db, item_id), billing_cycle)


@router.post("/resources", status_code=201)
def create_resource(payload: ResourceInput, _session: LoginSession = Depends(require_csrf), db: Session = Depends(get_accounting_db)):
    validate_currency(payload.currency)
    merchant = resolve_merchant(db, payload.merchant_id, payload.merchant_name)
    maximum = db.scalar(select(func.max(Resource.sort_order))) or 0
    item = Resource(**resource_values(payload), merchant_id=merchant.id if merchant else None, sort_order=maximum + SORT_STEP)
    if payload.password:
        item.password_ciphertext = encrypt_password(payload.password)
    db.add(item)
    commit_or_conflict(db, "资源保存失败")
    return resource_json(load_resource(db, item.id), detail=True)


@router.put("/resources/{item_id}")
def update_resource(item_id: str, payload: ResourceInput, _session: LoginSession = Depends(require_csrf), db: Session = Depends(get_accounting_db)):
    item = load_resource(db, item_id)
    validate_currency(payload.currency)
    merchant = resolve_merchant(db, payload.merchant_id, payload.merchant_name)
    for key, value in resource_values(payload).items():
        setattr(item, key, value)
    item.merchant_id = merchant.id if merchant else None
    if payload.clear_password:
        item.password_ciphertext = ""
    elif payload.password:
        item.password_ciphertext = encrypt_password(payload.password)
    commit_or_conflict(db, "资源保存失败")
    return resource_json(load_resource(db, item.id), detail=True)


@router.post("/resources/{item_id}/renew")
def renew_resource(
    item_id: str,
    payload: ResourceRenewalInput,
    _session: LoginSession = Depends(require_csrf),
    db: Session = Depends(get_accounting_db),
):
    item = load_resource(db, item_id)
    preview = renewal_preview(item, payload.billing_cycle)
    item.billing_cycle = payload.billing_cycle
    item.purchase_date = preview["new_purchase_date"]
    item.expires_on = preview["new_expires_on"]
    commit_or_conflict(db, "资源续期失败")
    return resource_json(load_resource(db, item.id), detail=True)


@router.delete("/resources/{item_id}")
def delete_resource(item_id: str, _session: LoginSession = Depends(require_csrf), db: Session = Depends(get_accounting_db)):
    item = load_resource(db, item_id)
    db.delete(item)
    db.commit()
    return {"ok": True}


@router.post("/resources/{item_id}/password/reveal")
def reveal_resource_password(item_id: str, _session: LoginSession = Depends(require_csrf), db: Session = Depends(get_accounting_db)):
    item = load_resource(db, item_id)
    if not item.password_ciphertext:
        return {"password": ""}
    try:
        return {"password": decrypt_password(item.password_ciphertext)}
    except CredentialDecryptionError as exc:
        raise HTTPException(status_code=500, detail="凭据无法解密，请检查记账密钥") from exc


@router.get("/overview")
def overview(_session: LoginSession = Depends(get_current_session), db: Session = Depends(get_accounting_db)):
    items = db.scalars(select(Resource).options(joinedload(Resource.merchant)).order_by(Resource.sort_order, Resource.id)).unique().all()
    evaluated = [(item, *expiration(item.expires_on)) for item in items]
    due = [item for item, status, _days in evaluated if status in {"expired", "today", "within_7_days"}]
    return {
        "total": len(items),
        "due_within_7_days": sum(1 for _item, status, _days in evaluated if status in {"today", "within_7_days"}),
        "expired": sum(1 for _item, status, _days in evaluated if status == "expired"),
        "alerts": [resource_json(item) for item in due],
        "timezone": "Asia/Shanghai",
    }


@router.post("/backup/create")
def backup_create(_session: LoginSession = Depends(require_csrf)):
    try:
        path = create_accounting_backup("manual")
    except (OSError, RuntimeError) as exc:
        raise HTTPException(status_code=500, detail=f"记账备份失败：{exc}") from exc
    return {"ok": True, "filename": path.name}


@router.get("/backup/list")
def backup_list(_session: LoginSession = Depends(get_current_session)):
    return list_accounting_backups()


@router.post("/backup/restore/{filename}")
def backup_restore(filename: str, _session: LoginSession = Depends(require_csrf)):
    try:
        rollback = restore_accounting_backup(filename)
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail="记账备份不存在") from exc
    except (ValueError, OSError, RuntimeError) as exc:
        raise HTTPException(status_code=422, detail=f"记账恢复失败：{exc}") from exc
    return {"ok": True, "rollback_filename": rollback.name}
