#!/usr/bin/env bash
set -euo pipefail

artifact_root=${1:-$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)}
venv_dir=${2:-/opt/lineatlas/venv}
python_bin=${PYTHON_BIN:-python3}

"$artifact_root/install/preflight.sh"
"$artifact_root/install/verify-artifact.sh" "$artifact_root"

version=$($python_bin - "$artifact_root/manifest.json" <<'PY'
import json, sys
print(json.load(open(sys.argv[1], encoding='utf-8'))['version'])
PY
)

if [[ -e "$venv_dir" && ! -x "$venv_dir/bin/python" ]]; then
  echo "refusing invalid existing venv path: $venv_dir" >&2
  exit 1
fi
if [[ ! -e "$venv_dir" ]]; then
  install -d -m 0755 "$(dirname "$venv_dir")"
  "$python_bin" -m venv "$venv_dir"
fi

"$venv_dir/bin/python" -m pip install \
  --disable-pip-version-check \
  --no-index \
  --find-links "$artifact_root/wheelhouse" \
  --require-hashes \
  --only-binary=:all: \
  -r "$artifact_root/requirements-runtime.lock"
"$venv_dir/bin/python" -m pip check

# The one-click installer intentionally runs with umask 077. Keep the runtime
# root-owned and read-only to the service account, while allowing it to traverse
# the venv and execute its entry points.
chown -R root:root "$venv_dir"
chmod -R u=rwX,go=rX "$venv_dir"

shebang=$(head -n 1 "$venv_dir/bin/uvicorn")
[[ "$shebang" == "#!$venv_dir/bin/python" || "$shebang" == "#!$venv_dir/bin/python3" ]] || {
  echo "uvicorn shebang mismatch: expected final venv path" >&2
  exit 1
}
printf 'runtime_version=%s\nvenv=%s\n' "$version" "$venv_dir"
