from pathlib import Path


ROOT = Path(__file__).resolve().parents[2]
INSTALL_UNITS = ROOT / "deploy" / "artifact" / "install-units.sh"
BUILD_ARTIFACT = ROOT / "scripts" / "build-release-artifact.sh"


def test_default_unit_install_enables_only_the_application_service():
    script = INSTALL_UNITS.read_text(encoding="utf-8")

    assert "systemctl enable lineatlas.service" in script
    assert "lineatlas-backup.timer" not in script
    assert "lineatlas-backup.service" not in script


def test_runtime_artifact_keeps_manual_backup_without_scheduled_units():
    script = BUILD_ARTIFACT.read_text(encoding="utf-8")

    assert 'deploy/sqlite_backup.py" "$stage/install/' in script
    assert "lineatlas-backup.timer" not in script
    assert "lineatlas-backup.service" not in script
