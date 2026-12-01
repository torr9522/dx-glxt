import os
from pathlib import Path
import subprocess


ROOT = Path(__file__).resolve().parents[2]
PREFLIGHT = ROOT / "deploy" / "artifact" / "preflight.sh"


def _write_command(directory: Path, name: str, body: str) -> None:
    path = directory / name
    path.write_text(f"#!/usr/bin/env bash\nset -eu\n{body}\n", encoding="utf-8")
    path.chmod(0o755)


def run_preflight(
    tmp_path: Path,
    *,
    journal: str = "",
    process_snapshot: str = "",
    pressure_avg10: float = 0.0,
    mount: str = "/dev/sda1 ext4 rw,relatime",
    dpkg_audit: str = "",
) -> subprocess.CompletedProcess[str]:
    fake_bin = tmp_path / "bin"
    fake_bin.mkdir()
    proc_root = tmp_path / "proc"
    (proc_root / "pressure").mkdir(parents=True)
    (proc_root / "pressure" / "io").write_text(
        f"some avg10=0.00 avg60=0.00 avg300=0.00 total=0\n"
        f"full avg10={pressure_avg10:.2f} avg60=0.00 avg300=0.00 total=0\n",
        encoding="utf-8",
    )

    _write_command(fake_bin, "journalctl", "printf '%s\\n' \"${FAKE_JOURNAL:-}\"")
    _write_command(fake_bin, "ps", "printf '%s\\n' \"${FAKE_PS:-}\"")
    _write_command(fake_bin, "findmnt", "printf '%s\\n' \"$FAKE_FINDMNT\"")
    _write_command(fake_bin, "dpkg", "printf '%s' \"${FAKE_DPKG_AUDIT:-}\"")
    _write_command(fake_bin, "df", "echo 'fake df'")
    _write_command(fake_bin, "free", "echo 'fake free'")

    env = {
        **os.environ,
        "PATH": f"{fake_bin}:{os.environ['PATH']}",
        "DX_GLXT_PROC_ROOT": str(proc_root),
        "FAKE_JOURNAL": journal,
        "FAKE_PS": process_snapshot,
        "FAKE_FINDMNT": mount,
        "FAKE_DPKG_AUDIT": dpkg_audit,
    }
    return subprocess.run(
        ["bash", str(PREFLIGHT)],
        cwd=ROOT,
        env=env,
        text=True,
        capture_output=True,
        check=False,
    )


def test_gate_v2_observes_transient_d_state_and_psi_without_failing(tmp_path: Path):
    result = run_preflight(
        tmp_path,
        process_snapshot="D 123 jbd2/sda1-8 jbd2_journal_commit_transaction",
        pressure_avg10=14.18,
    )

    assert result.returncode == 0, result.stderr
    assert "gate v2 observe: transient D-state snapshot found" in result.stderr
    assert "gate_v2_observe=io_full_avg10_14.18%" in result.stderr
    assert "gate_v2=PASS" in result.stdout


def test_gate_v2_stops_on_kernel_hard_signature(tmp_path: Path):
    result = run_preflight(
        tmp_path,
        journal="kernel: BUG: unable to handle page fault in ext4_mb_load_buddy_gfp",
    )

    assert result.returncode == 1
    assert "gate v2 hard stop: current-boot kernel/filesystem/block errors found" in result.stderr


def test_gate_v2_stops_on_read_only_root(tmp_path: Path):
    result = run_preflight(tmp_path, mount="/dev/sda1 ext4 ro,relatime")

    assert result.returncode == 1
    assert "gate v2 hard stop: root filesystem is not read-write" in result.stderr


def test_gate_v2_stops_on_incomplete_dpkg_state(tmp_path: Path):
    result = run_preflight(tmp_path, dpkg_audit="The following packages are unpacked but not configured:\n linux-image")

    assert result.returncode == 1
    assert "gate v2 hard stop: dpkg audit is not empty" in result.stderr
