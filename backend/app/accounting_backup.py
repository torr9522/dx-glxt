import os
import shutil
import sqlite3
from datetime import datetime, timezone
from pathlib import Path

from .accounting_database import ACCOUNTING_DB_PATH, accounting_engine
from .credential_crypto import credential_key_path


ACCOUNTING_BACKUP_DIR = Path(os.getenv("LINEATLAS_BACKUP_DIR", ACCOUNTING_DB_PATH.parent / "backups"))
ACCOUNTING_BACKUP_DIR.mkdir(parents=True, exist_ok=True)


def ensure_key_recovery() -> Path:
    source = credential_key_path()
    if not source.is_file():
        raise RuntimeError("记账凭据密钥不存在")
    destination = ACCOUNTING_BACKUP_DIR / "accounting-key-recovery.key"
    if destination.exists() and destination.read_bytes() != source.read_bytes():
        raise RuntimeError("记账凭据恢复密钥与当前密钥不一致")
    if not destination.exists():
        shutil.copyfile(source, destination)
    os.chmod(destination, 0o600)
    return destination


def _backup(source: Path, destination: Path) -> None:
    with sqlite3.connect(source) as source_db, sqlite3.connect(destination) as destination_db:
        source_db.backup(destination_db)
    os.chmod(destination, 0o600)
    with sqlite3.connect(destination) as check:
        if check.execute("PRAGMA integrity_check").fetchone()[0] != "ok":
            raise RuntimeError("记账数据库备份完整性检查失败")
        if check.execute("PRAGMA foreign_key_check").fetchall():
            raise RuntimeError("记账数据库备份外键检查失败")


def create_accounting_backup(label: str = "manual") -> Path:
    safe_label = "".join(char for char in label if char.isalnum() or char in "-_")[:40] or "backup"
    stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    path = ACCOUNTING_BACKUP_DIR / f"accounting-db-{stamp}-{safe_label}.sqlite3"
    _backup(ACCOUNTING_DB_PATH, path)
    ensure_key_recovery()
    return path


def list_accounting_backups() -> list[dict]:
    files = sorted(ACCOUNTING_BACKUP_DIR.glob("accounting-db-*.sqlite3"), key=lambda item: item.stat().st_mtime, reverse=True)
    return [{"filename": item.name, "size": item.stat().st_size, "modified_at": item.stat().st_mtime} for item in files]


def restore_accounting_backup(filename: str) -> Path:
    if Path(filename).name != filename or not filename.startswith("accounting-db-") or not filename.endswith(".sqlite3"):
        raise ValueError("非法记账备份文件名")
    source = ACCOUNTING_BACKUP_DIR / filename
    if not source.is_file():
        raise FileNotFoundError(filename)
    rollback = create_accounting_backup("before-restore")
    ensure_key_recovery()
    accounting_engine.dispose()
    _backup(source, ACCOUNTING_DB_PATH)
    return rollback
