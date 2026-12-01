#!/usr/bin/env bash
set -euo pipefail

errors=$(journalctl -k -b --no-pager 2>/dev/null \
  | grep -Ei 'EXT4-fs error|Buffer I/O error|blk_update_request|I/O error|timed out|Aborted journal' \
  || true)
if [[ -n "$errors" ]]; then
  echo "storage preflight failed: current-boot kernel errors found" >&2
  exit 1
fi

d_state=$(ps -e -o stat=,pid=,comm=,wchan:32= | awk '$1 ~ /^D/ {print}')
if [[ -n "$d_state" ]]; then
  echo "storage preflight failed: D-state process found" >&2
  printf '%s\n' "$d_state" >&2
  exit 1
fi

python3 - <<'PY'
from pathlib import Path

lines = Path('/proc/pressure/io').read_text().splitlines()
full = next(line for line in lines if line.startswith('full '))
values = dict(item.split('=', 1) for item in full.split()[1:])
avg10 = float(values['avg10'])
if avg10 >= 10.0:
    raise SystemExit(f'storage preflight failed: io full avg10={avg10:.2f}%')
print(f'io_full_avg10={avg10:.2f}%')
PY

findmnt -no SOURCE,FSTYPE,OPTIONS /
df -hT /
free -h
