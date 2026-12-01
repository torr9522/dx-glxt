#!/usr/bin/env bash
set -euo pipefail

[[ ${EUID:-$(id -u)} -eq 0 ]] || { echo "run as root" >&2; exit 1; }
artifact_root=${1:-$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)}
base=${LINEATLAS_BASE_DIR:-/opt/lineatlas}
release_root="$base/releases"
current="$base/current"
venv="$base/venv"
env_file=${LINEATLAS_ENV_FILE:-/etc/lineatlas.env}
service=${LINEATLAS_SERVICE:-lineatlas.service}

[[ -f "$env_file" ]] || {
  echo "missing protected environment file: $env_file" >&2
  exit 1
}
"$artifact_root/install/preflight.sh"
"$artifact_root/install/verify-artifact.sh" "$artifact_root"
version=$(python3 - "$artifact_root/manifest.json" <<'PY'
import json, sys
print(json.load(open(sys.argv[1], encoding='utf-8'))['version'])
PY
)
release_dir="$release_root/v$version"
[[ ! -e "$release_dir" ]] || {
  echo "immutable release already exists: $release_dir" >&2
  exit 1
}

install -d -m 0755 "$release_root"
install -d -m 0755 "$release_dir"
cp -a "$artifact_root/." "$release_dir/"
"$release_dir/install/install-runtime.sh" "$release_dir" "$venv"
chmod -R a-w "$release_dir"

if systemctl is-active --quiet "$service"; then
  "$venv/bin/python" "$release_dir/install/sqlite_backup.py"
  systemctl stop "$service"
fi

previous_target=$(readlink -f "$current" 2>/dev/null || true)
temp_link="$base/.current.v$version.$$"
ln -s "$release_dir" "$temp_link"
mv -Tf "$temp_link" "$current"

if ! systemctl start "$service"; then
  if [[ -n "$previous_target" ]]; then
    rollback_link="$base/.current.rollback.$$"
    ln -s "$previous_target" "$rollback_link"
    mv -Tf "$rollback_link" "$current"
    systemctl start "$service" || true
  fi
  exit 1
fi

for _ in $(seq 1 20); do
  if "$release_dir/install/health-check.sh" \
    http://127.0.0.1:8765/api/health "$version"; then
    exit 0
  fi
  sleep 1
done

echo "release health check failed; use verified database backups for rollback" >&2
exit 1
