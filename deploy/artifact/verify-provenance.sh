#!/usr/bin/env bash
set -euo pipefail

[[ $# -eq 1 ]] || { echo "usage: $0 ARTIFACT.tar.gz" >&2; exit 2; }
command -v gh >/dev/null || {
  echo "GitHub CLI is required only for provenance verification" >&2
  exit 1
}
gh attestation verify "$1" --repo torr9522/dx-glxt
