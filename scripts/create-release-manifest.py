#!/usr/bin/env python3
"""Create the non-secret manifest embedded in a DX-GLXT runtime artifact."""

from __future__ import annotations

import argparse
import hashlib
import json
from datetime import datetime, timezone
from pathlib import Path


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--root", type=Path, required=True)
    parser.add_argument("--version", required=True)
    parser.add_argument("--tag", required=True)
    parser.add_argument("--commit", required=True)
    parser.add_argument("--python-version", required=True)
    parser.add_argument("--node-version", required=True)
    parser.add_argument("--npm-version", required=True)
    parser.add_argument("--source-date-epoch", type=int, required=True)
    args = parser.parse_args()

    root = args.root.resolve()
    lock = root / "requirements-runtime.lock"
    wheels = [
        {
            "file": path.name,
            "size": path.stat().st_size,
            "sha256": sha256(path),
        }
        for path in sorted((root / "wheelhouse").glob("*.whl"))
    ]
    if not wheels:
        raise SystemExit("wheelhouse is empty")

    manifest = {
        "schema": 1,
        "project": "DX-GLXT",
        "version": args.version,
        "git_tag": args.tag,
        "git_commit": args.commit,
        "build_timestamp": datetime.fromtimestamp(
            args.source_date_epoch, timezone.utc
        ).isoformat(),
        "target": {
            "os": "Debian 12",
            "architecture": "x86_64",
            "python_abi": "CPython 3.11",
        },
        "toolchain": {
            "python": args.python_version,
            "node": args.node_version,
            "npm": args.npm_version,
        },
        "gates": {
            "backend_tests": "passed",
            "frontend_typecheck_and_build": "passed",
            "binary_only_wheelhouse": "passed",
            "offline_install_smoke_test": "passed",
        },
        "runtime_lock": {
            "file": lock.name,
            "sha256": sha256(lock),
        },
        "wheelhouse": wheels,
        "artifact_sha256": "detached file next to the .tar.gz artifact",
        "provenance": "GitHub artifact attestation for the .tar.gz subject",
        "sbom": ["SBOM-python.cdx.json", "SBOM-frontend.cdx.json"],
    }
    (root / "manifest.json").write_text(
        json.dumps(manifest, ensure_ascii=False, indent=2, sort_keys=True) + "\n",
        encoding="utf-8",
    )


if __name__ == "__main__":
    main()
