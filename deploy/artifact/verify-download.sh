#!/usr/bin/env bash
set -euo pipefail

[[ $# -eq 2 ]] || { echo "usage: $0 ARTIFACT.tar.gz ARTIFACT.tar.gz.sha256" >&2; exit 2; }
archive=$(readlink -f "$1")
checksum=$(readlink -f "$2")
[[ -f "$archive" && -f "$checksum" ]] || { echo "download is incomplete" >&2; exit 1; }
expected_name=$(awk 'NF == 2 {sub(/^\*/, "", $2); print $2}' "$checksum")
[[ "$expected_name" == "$(basename "$archive")" ]] || {
  echo "detached checksum names a different artifact" >&2
  exit 1
}
(cd "$(dirname "$archive")" && sha256sum -c "$checksum")
