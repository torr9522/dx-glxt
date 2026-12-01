#!/usr/bin/env bash
set -euo pipefail

url=${1:-http://127.0.0.1:8765/api/health}
expected_version=${2:-}
python3 - "$url" "$expected_version" <<'PY'
import json
import sys
import urllib.request

url, expected = sys.argv[1:]
with urllib.request.urlopen(url, timeout=10) as response:
    if response.status != 200:
        raise SystemExit(f'health status={response.status}')
    payload = json.load(response)
if payload.get('status') != 'ok':
    raise SystemExit(f'unhealthy payload: {payload!r}')
if expected and payload.get('version') != expected:
    raise SystemExit(f"expected version {expected}, got {payload.get('version')}")
print(json.dumps(payload, sort_keys=True))
PY
