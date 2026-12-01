#!/usr/bin/env bash
set -euo pipefail

usage() {
  echo "usage: $0 TARGET_RELEASE LINE_DB_BACKUP ACCOUNTING_DB_BACKUP KEY_BACKUP" >&2
  exit 2
}
[[ $# -eq 4 ]] || usage
[[ ${EUID:-$(id -u)} -eq 0 ]] || { echo "run as root" >&2; exit 1; }
target=$(readlink -f "$1")
line_backup=$(readlink -f "$2")
accounting_backup=$(readlink -f "$3")
key_backup=$(readlink -f "$4")
base=${LINEATLAS_BASE_DIR:-/opt/lineatlas}
data_dir=${LINEATLAS_DATA_DIR:-/var/lib/lineatlas}
venv="$base/venv"

for path in "$target" "$line_backup" "$accounting_backup" "$key_backup"; do
  [[ -e "$path" ]] || { echo "missing rollback asset: $path" >&2; exit 1; }
done
"$target/install/verify-artifact.sh" "$target"
"$target/install/install-runtime.sh" "$target" "$venv"

systemctl stop lineatlas.service
"$venv/bin/python" - "$line_backup" "$accounting_backup" <<'PY'
import sqlite3, sys
for path in sys.argv[1:]:
    with sqlite3.connect(f'file:{path}?mode=ro', uri=True) as db:
        if db.execute('PRAGMA integrity_check').fetchone()[0] != 'ok':
            raise SystemExit(f'invalid rollback database: {path}')
        if db.execute('PRAGMA foreign_key_check').fetchall():
            raise SystemExit(f'foreign-key violation in rollback database: {path}')
PY
# A live SQLite database can retain WAL/SHM sidecars after the service stops.
# Replaying those files against a restored main database can silently replace
# pages from the selected backup, so remove only these database sidecars first.
rm -f \
  "$data_dir/lineatlas.db-wal" \
  "$data_dir/lineatlas.db-shm" \
  "$data_dir/accounting.db-wal" \
  "$data_dir/accounting.db-shm"
install -o lineatlas -g lineatlas -m 0600 "$line_backup" "$data_dir/lineatlas.db"
install -o lineatlas -g lineatlas -m 0600 "$accounting_backup" "$data_dir/accounting.db"
install -o lineatlas -g lineatlas -m 0600 "$key_backup" "$data_dir/accounting.key"
temp_link="$base/.current.rollback.$$"
ln -s "$target" "$temp_link"
mv -Tf "$temp_link" "$base/current"
systemctl start lineatlas.service
version=$(python3 - "$target/manifest.json" <<'PY'
import json, sys
print(json.load(open(sys.argv[1], encoding='utf-8'))['version'])
PY
)
for _ in $(seq 1 20); do
  if "$target/install/health-check.sh" \
    http://127.0.0.1:8765/api/health "$version"; then
    exit 0
  fi
  sleep 1
done

echo "rollback health check failed" >&2
exit 1
