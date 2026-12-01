#!/usr/bin/env bash
set -euo pipefail

artifact_root=${1:-$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)}
cd "$artifact_root"

required=(
  BUILD_INFO
  manifest.json
  requirements-runtime.lock
  SHA256SUMS
  backend/app/main.py
  frontend/dist/index.html
  install/install-runtime.sh
)
for path in "${required[@]}"; do
  [[ -e "$path" ]] || { echo "artifact is missing $path" >&2; exit 1; }
done

sha256sum -c SHA256SUMS
python3 - "$artifact_root" <<'PY'
import hashlib
import json
import platform
import sys
from pathlib import Path

root = Path(sys.argv[1])
manifest = json.loads((root / 'manifest.json').read_text())
if manifest['project'] != 'DX-GLXT':
    raise SystemExit('unexpected project')
if manifest['target'] != {
    'architecture': 'x86_64',
    'os': 'Debian 12',
    'python_abi': 'CPython 3.11',
}:
    raise SystemExit('unexpected target metadata')
if platform.machine() not in {'x86_64', 'AMD64'}:
    raise SystemExit(f'unsupported architecture: {platform.machine()}')
if sys.version_info[:2] != (3, 11):
    raise SystemExit(f'CPython 3.11 required, got {sys.version.split()[0]}')
lock = root / manifest['runtime_lock']['file']
actual = hashlib.sha256(lock.read_bytes()).hexdigest()
if actual != manifest['runtime_lock']['sha256']:
    raise SystemExit('runtime lock hash mismatch')
listed = {entry['file']: entry for entry in manifest['wheelhouse']}
actual_wheels = {path.name: path for path in (root / 'wheelhouse').glob('*.whl')}
if set(listed) != set(actual_wheels):
    raise SystemExit('wheelhouse manifest does not match files')
for name, path in actual_wheels.items():
    digest = hashlib.sha256(path.read_bytes()).hexdigest()
    if digest != listed[name]['sha256']:
        raise SystemExit(f'wheel hash mismatch: {name}')
print(f"artifact_version={manifest['version']}")
print(f"git_commit={manifest['git_commit']}")
print(f"wheel_count={len(actual_wheels)}")
PY
