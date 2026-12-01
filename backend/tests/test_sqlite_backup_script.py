import os
from pathlib import Path
import sqlite3
import subprocess
import sys


ROOT = Path(__file__).resolve().parents[2]
SCRIPT = ROOT / "deploy" / "sqlite_backup.py"


def _create_database(path: Path, table: str) -> None:
    with sqlite3.connect(path) as db:
        db.execute(f"CREATE TABLE {table}(id INTEGER PRIMARY KEY)")
        db.execute(f"INSERT INTO {table} DEFAULT VALUES")


def test_root_invoked_backup_keeps_runtime_asset_ownership_and_modes(tmp_path: Path):
    data_dir = tmp_path / "data"
    backup_dir = tmp_path / "backups"
    data_dir.mkdir()
    _create_database(data_dir / "lineatlas.db", "routes")
    _create_database(data_dir / "accounting.db", "resources")
    key = data_dir / "accounting.key"
    key.write_bytes(b"test-only-fernet-key-material")
    key.chmod(0o600)

    result = subprocess.run(
        [sys.executable, str(SCRIPT)],
        env={
            **os.environ,
            "LINEATLAS_DATA_DIR": str(data_dir),
            "LINEATLAS_BACKUP_DIR": str(backup_dir),
            "LINEATLAS_ACCOUNTING_KEY_FILE": str(key),
        },
        text=True,
        capture_output=True,
        check=False,
    )

    assert result.returncode == 0, result.stderr
    assets = [
        *backup_dir.glob("lineatlas-db-*.sqlite3"),
        *backup_dir.glob("accounting-db-*.sqlite3"),
        backup_dir / "accounting-key-recovery.key",
    ]
    assert len(assets) == 3
    for asset in assets:
        assert asset.stat().st_mode & 0o777 == 0o600
        assert asset.stat().st_uid == key.stat().st_uid
        assert asset.stat().st_gid == key.stat().st_gid

    with sqlite3.connect(assets[0]) as line_db:
        assert line_db.execute("SELECT COUNT(*) FROM routes").fetchone()[0] == 1
    with sqlite3.connect(assets[1]) as accounting_db:
        assert accounting_db.execute("SELECT COUNT(*) FROM resources").fetchone()[0] == 1
    assert assets[2].read_bytes() == key.read_bytes()
