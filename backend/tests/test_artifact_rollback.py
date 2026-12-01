from pathlib import Path
import sqlite3


ROOT = Path(__file__).resolve().parents[2]
ROLLBACK = ROOT / "deploy" / "artifact" / "rollback.sh"


def test_rollback_removes_sqlite_sidecars_before_restoring_main_databases():
    script = ROLLBACK.read_text(encoding="utf-8")

    stop_index = script.index("systemctl stop lineatlas.service")
    remove_index = script.index('rm -f \\\n  "$data_dir/lineatlas.db-wal"')
    line_install_index = script.index('"$line_backup" "$data_dir/lineatlas.db"')
    accounting_install_index = script.index(
        '"$accounting_backup" "$data_dir/accounting.db"'
    )

    assert stop_index < remove_index < line_install_index
    assert remove_index < accounting_install_index
    for sidecar in (
        "lineatlas.db-wal",
        "lineatlas.db-shm",
        "accounting.db-wal",
        "accounting.db-shm",
    ):
        assert f'"$data_dir/{sidecar}"' in script


def test_removing_sqlite_sidecars_preserves_the_selected_backup(tmp_path: Path):
    live = tmp_path / "lineatlas.db"
    backup = tmp_path / "backup.sqlite3"

    with sqlite3.connect(backup) as db:
        db.execute("CREATE TABLE marker(value TEXT NOT NULL)")
        db.execute("INSERT INTO marker VALUES ('from-backup')")

    writer = sqlite3.connect(live)
    writer.execute("PRAGMA journal_mode=WAL")
    writer.execute("PRAGMA wal_autocheckpoint=0")
    writer.execute("CREATE TABLE marker(value TEXT NOT NULL)")
    writer.execute("INSERT INTO marker VALUES ('stale-live-wal')")
    writer.commit()

    assert Path(f"{live}-wal").exists()
    writer.close()

    for suffix in ("-wal", "-shm"):
        Path(f"{live}{suffix}").unlink(missing_ok=True)
    live.write_bytes(backup.read_bytes())

    with sqlite3.connect(live) as restored:
        assert restored.execute("SELECT value FROM marker").fetchone()[0] == "from-backup"
