import os
import sqlite3
from datetime import datetime, timedelta, timezone
from pathlib import Path


data_dir = Path(os.environ.get("LINEATLAS_DATA_DIR", "/var/lib/lineatlas"))
backup_dir = Path(os.environ.get("LINEATLAS_BACKUP_DIR", "/var/lib/lineatlas/backups"))
line_source = data_dir / "lineatlas.db"
accounting_source = data_dir / "accounting.db"
accounting_key = Path(os.environ.get("LINEATLAS_ACCOUNTING_KEY_FILE", data_dir / "accounting.key"))
backup_dir.mkdir(parents=True, exist_ok=True)

if not line_source.is_file():
    raise SystemExit("LineAtlas database does not exist")
if not accounting_source.is_file():
    raise SystemExit("Accounting database does not exist")
if not accounting_key.is_file():
    raise SystemExit("Accounting credential key does not exist")

stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")


def align_ownership(source: Path, destination: Path) -> None:
    """Keep root-invoked release backups readable by the runtime service user."""
    if os.geteuid() == 0:
        source_stat = source.stat()
        os.chown(destination, source_stat.st_uid, source_stat.st_gid)


def backup_database(source: Path, destination: Path) -> None:
    with sqlite3.connect(source) as source_db, sqlite3.connect(destination) as destination_db:
        source_db.backup(destination_db)
    os.chmod(destination, 0o600)
    align_ownership(source, destination)
    with sqlite3.connect(destination) as check:
        if check.execute("PRAGMA integrity_check").fetchone()[0] != "ok":
            raise SystemExit(f"Backup integrity check failed: {destination.name}")
        if check.execute("PRAGMA foreign_key_check").fetchall():
            raise SystemExit(f"Backup foreign key check failed: {destination.name}")


backup_database(line_source, backup_dir / f"lineatlas-db-{stamp}.sqlite3")
backup_database(accounting_source, backup_dir / f"accounting-db-{stamp}.sqlite3")

key_recovery = backup_dir / "accounting-key-recovery.key"
if key_recovery.exists():
    align_ownership(accounting_key, key_recovery)
if key_recovery.exists() and key_recovery.read_bytes() != accounting_key.read_bytes():
    raise SystemExit("Accounting recovery key does not match the active key")
if not key_recovery.exists():
    key_recovery.write_bytes(accounting_key.read_bytes())
os.chmod(key_recovery, 0o600)
align_ownership(accounting_key, key_recovery)

cutoff = datetime.now(timezone.utc) - timedelta(days=30)
for pattern in ("lineatlas-db-*.sqlite3", "accounting-db-*.sqlite3"):
    for item in backup_dir.glob(pattern):
        modified = datetime.fromtimestamp(item.stat().st_mtime, timezone.utc)
        if modified < cutoff:
            item.unlink()
