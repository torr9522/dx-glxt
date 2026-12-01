#!/usr/bin/env bash
set -euo pipefail

[[ $# -eq 3 ]] || {
  echo "usage: $0 ARTIFACT.tar.gz EXPECTED_COMMIT EXPECTED_REF" >&2
  exit 2
}
command -v gh >/dev/null || {
  echo "GitHub CLI is required only for provenance verification" >&2
  exit 1
}
gh attestation verify "$1" \
  --repo torr9522/dx-glxt \
  --signer-workflow torr9522/dx-glxt/.github/workflows/ci.yml \
  --source-digest "$2" \
  --source-ref "$3" \
  --deny-self-hosted-runners
