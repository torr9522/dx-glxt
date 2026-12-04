#!/usr/bin/env bash
set -euo pipefail

repo_root=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
run_root=$(mktemp -d /tmp/dx-glxt-v122.XXXXXX)
data_dir="$run_root/data"
static_dir="$run_root/static"
password_file="$run_root/admin-password"
server_log="$run_root/uvicorn.log"
server_pid=

cleanup() {
  if [[ -n "$server_pid" ]] && kill -0 "$server_pid" 2>/dev/null; then
    kill "$server_pid"
    wait "$server_pid" 2>/dev/null || true
  fi
  if [[ "${DX_GLXT_KEEP_TEST_DATA:-0}" == 1 ]]; then
    echo "V122_TEST_ROOT=$run_root"
    return
  fi
  case "$run_root" in
    /tmp/dx-glxt-v122.*) rm -rf -- "$run_root" ;;
    *) echo "Refusing to remove unexpected test path: $run_root" >&2 ;;
  esac
}
trap cleanup EXIT

mkdir -p "$data_dir" "$static_dir"
printf '%s\n' 'E2E-only-password-8472' >"$password_file"

(
  cd "$repo_root/frontend"
  ./node_modules/.bin/vue-tsc -b
  VITE_API_TIMEOUT_MS=500 VITE_API_RETRY_DELAY_MS=0 \
    ./node_modules/.bin/vite build --outDir "$static_dir" --emptyOutDir
)

cat >"$static_dir/v122-test-build.json" <<'JSON'
{"suite":"v122-startup-lifecycle","api_timeout_ms":500,"api_retry_delay_ms":0}
JSON

LINEATLAS_DATA_DIR="$data_dir" \
  "$repo_root/.venv/bin/python" -m backend.app.admin_cli \
  --username e2e_admin --password-file "$password_file" --load-demo

port=${DX_GLXT_TEST_PORT:-$($repo_root/.venv/bin/python -c 'import socket; s=socket.socket(); s.bind(("127.0.0.1", 0)); print(s.getsockname()[1]); s.close()')}
LINEATLAS_DATA_DIR="$data_dir" \
LINEATLAS_STATIC_DIR="$static_dir" \
LINEATLAS_COOKIE_SECURE=false \
  "$repo_root/.venv/bin/uvicorn" backend.app.main:app --host 127.0.0.1 --port "$port" >"$server_log" 2>&1 &
server_pid=$!

for _ in $(seq 1 100); do
  if curl --fail --silent "http://127.0.0.1:$port/api/health" >/dev/null; then
    break
  fi
  if ! kill -0 "$server_pid" 2>/dev/null; then
    cat "$server_log" >&2
    exit 1
  fi
  sleep 0.1
done
curl --fail --silent "http://127.0.0.1:$port/api/health" >/dev/null

set +e
(
  cd "$repo_root/frontend"
  DX_GLXT_BASE_URL="http://127.0.0.1:$port" \
  DX_GLXT_EVIDENCE_DIR="${DX_GLXT_EVIDENCE_DIR:-$repo_root/evidence/v122-startup-lifecycle}" \
    ./node_modules/.bin/playwright test tests/v122-task1-startup-lifecycle.spec.ts "$@"
)
test_status=$?
set -e

kill "$server_pid"
wait "$server_pid" 2>/dev/null || true
server_pid=

line_db="$data_dir/lineatlas.db"
accounting_db="$data_dir/accounting.db"
[[ $(sqlite3 "$line_db" 'select count(*) from routes;') == 6 ]]
[[ $(sqlite3 "$line_db" "select count(*) from routes where name like 'E2E_TEST%';") == 0 ]]
[[ $(sqlite3 "$line_db" 'pragma integrity_check;') == ok ]]
[[ -z $(sqlite3 "$line_db" 'pragma foreign_key_check;') ]]
[[ $(sqlite3 "$accounting_db" 'pragma integrity_check;') == ok ]]
[[ -z $(sqlite3 "$accounting_db" 'pragma foreign_key_check;') ]]

echo 'V122_FIXTURE_ROUTES=6'
echo 'V122_E2E_TEST_RESIDUE=0'
echo 'V122_DATABASE_INTEGRITY=PASS'
echo 'V122_FOREIGN_KEY_VIOLATIONS=0'
exit "$test_status"
