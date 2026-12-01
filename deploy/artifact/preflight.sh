#!/usr/bin/env bash
set -euo pipefail

errors=$(journalctl -k -b --no-pager 2>/dev/null \
  | grep -Ei 'BUG:|Oops:|kernel NULL pointer dereference|ext4_mb_load_buddy_gfp|EXT4-fs error|Aborting journal|Remounting filesystem read-only|Buffer I/O error|blk_update_request.*(error|timeout)|block.*(I/O error|timeout|reset)' \
  || true)
if [[ -n "$errors" ]]; then
  echo "gate v2 hard stop: current-boot kernel/filesystem/block errors found" >&2
  printf '%s\n' "$errors" >&2
  exit 1
fi

d_state=$(ps -e -o stat=,pid=,comm=,wchan:32= | awk '$1 ~ /^D/ {print}')
if [[ -n "$d_state" ]]; then
  echo "gate v2 observe: transient D-state snapshot found" >&2
  printf '%s\n' "$d_state" >&2
fi

proc_root=${DX_GLXT_PROC_ROOT:-/proc}
python3 - "$proc_root/pressure/io" <<'PY'
from pathlib import Path
import sys

lines = Path(sys.argv[1]).read_text().splitlines()
full = next(line for line in lines if line.startswith('full '))
values = dict(item.split('=', 1) for item in full.split()[1:])
avg10 = float(values['avg10'])
if avg10 >= 10.0:
    print(f'gate_v2_observe=io_full_avg10_{avg10:.2f}%', file=sys.stderr)
print(f'io_full_avg10={avg10:.2f}%')
PY

root_mount=$(findmnt -no SOURCE,FSTYPE,OPTIONS /)
read -r _root_source _root_fstype root_options <<< "$root_mount"
if [[ ",$root_options," != *,rw,* ]] || [[ ",$root_options," == *,ro,* ]]; then
  echo "gate v2 hard stop: root filesystem is not read-write" >&2
  printf '%s\n' "$root_mount" >&2
  exit 1
fi

dpkg_audit=$(dpkg --audit)
if [[ -n "$dpkg_audit" ]]; then
  echo "gate v2 hard stop: dpkg audit is not empty" >&2
  printf '%s\n' "$dpkg_audit" >&2
  exit 1
fi

printf '%s\n' "$root_mount"
df -hT /
free -h
echo "gate_v2=PASS"
