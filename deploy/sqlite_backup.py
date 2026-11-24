import os
import sqlite3
from datetime import datetime, timedelta, timezone
from pathlib import Path


data_dir = Path(os.environ.get("LINEATLAS_DATA_DIR", "/var/lib/lineatlas"))
backup_dir = Path(os.environ.get("LINEATLAS_BACKUP_DIR", "/var/lib/lineatlas/backups"))
source = data_dir / "lineatlas.db"
backup_dir.mkdir(parents=True, exist_ok=True)

if not source.is_file():
    raise SystemExit("LineAtlas database does not exist")

stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
destination = backup_dir / f"lineatlas-db-{stamp}.sqlite3"
with sqlite3.connect(source) as source_db, sqlite3.connect(destination) as destination_db:
    source_db.backup(destination_db)
os.chmod(destination, 0o600)

cutoff = datetime.now(timezone.utc) - timedelta(days=30)
for item in backup_dir.glob("lineatlas-db-*.sqlite3"):
    modified = datetime.fromtimestamp(item.stat().st_mtime, timezone.utc)
    if modified < cutoff:
        item.unlink()
