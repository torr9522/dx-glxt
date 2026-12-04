#!/usr/bin/env bash
set -euo pipefail

usage() {
  echo "usage: $0 VERSION TAG COMMIT OUTPUT_DIR" >&2
  exit 2
}

[[ $# -eq 4 ]] || usage
version=$1
git_tag=$2
git_commit=$3
output_dir=$4
repo_root=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
source_date_epoch=${SOURCE_DATE_EPOCH:-$(git -C "$repo_root" show -s --format=%ct "$git_commit")}
artifact_name="dx-glxt-v${version}-linux-amd64"
stage_parent=$(mktemp -d)
stage="$stage_parent/$artifact_name"
trap 'rm -rf "$stage_parent"' EXIT

[[ -f "$repo_root/backend/requirements-runtime.lock" ]] || {
  echo "missing backend/requirements-runtime.lock" >&2
  exit 1
}
[[ -f "$repo_root/frontend/dist/index.html" ]] || {
  echo "frontend/dist has not been built" >&2
  exit 1
}
[[ -d "$repo_root/build/wheelhouse" ]] || {
  echo "build/wheelhouse has not been prepared" >&2
  exit 1
}
[[ -f "$repo_root/build/SBOM-python.cdx.json" ]] || {
  echo "missing Python SBOM" >&2
  exit 1
}
[[ -f "$repo_root/build/SBOM-frontend.cdx.json" ]] || {
  echo "missing frontend SBOM" >&2
  exit 1
}

install -d "$stage/backend" "$stage/frontend" "$stage/wheelhouse" \
  "$stage/install" "$stage/config"
tar -C "$repo_root/backend" \
  --exclude='__pycache__' --exclude='*.pyc' --exclude='*.pyo' \
  -cf - __init__.py app | tar -C "$stage/backend" -xf -
cp -a "$repo_root/frontend/dist" "$stage/frontend/"
cp -a "$repo_root/build/wheelhouse/." "$stage/wheelhouse/"
cp -a "$repo_root/backend/requirements-runtime.lock" "$stage/"
cp -a "$repo_root/deploy/artifact/." "$stage/install/"
cp -a "$repo_root/deploy/sqlite_backup.py" "$stage/install/"
cp -a "$repo_root/deploy/install-dx-glxt.sh" "$stage/install/one-click-install.sh"
cp -a "$repo_root/deploy/lineatlas.service" \
  "$repo_root/deploy/lineatlas.env.example" "$stage/config/"
cp -a "$repo_root/build/SBOM-python.cdx.json" \
  "$repo_root/build/SBOM-frontend.cdx.json" "$stage/"

python_version=$(python3 --version | awk '{print $2}')
node_version=$(node --version)
npm_version=$(npm --version)
python3 "$repo_root/scripts/create-release-manifest.py" \
  --root "$stage" \
  --version "$version" \
  --tag "$git_tag" \
  --commit "$git_commit" \
  --python-version "$python_version" \
  --node-version "$node_version" \
  --npm-version "$npm_version" \
  --source-date-epoch "$source_date_epoch"

cat > "$stage/BUILD_INFO" <<EOF
project=DX-GLXT
version=$version
git_tag=$git_tag
git_commit=$git_commit
source_date_epoch=$source_date_epoch
target_os=debian-12
target_arch=x86_64
python_abi=cp311
EOF

(
  cd "$stage"
  find . -type f ! -name SHA256SUMS -print0 \
    | sort -z \
    | xargs -0 sha256sum > "$stage_parent/SHA256SUMS.tmp"
  mv "$stage_parent/SHA256SUMS.tmp" SHA256SUMS
  sha256sum -c SHA256SUMS
)

install -d "$output_dir"
tar --sort=name --mtime="@$source_date_epoch" --owner=0 --group=0 \
  --numeric-owner -C "$stage_parent" -czf "$output_dir/$artifact_name.tar.gz" \
  "$artifact_name"
(
  cd "$output_dir"
  sha256sum "$artifact_name.tar.gz" > "$artifact_name.tar.gz.sha256"
)
install -m 0755 "$repo_root/deploy/install-dx-glxt.sh" \
  "$output_dir/install-dx-glxt.sh"
(
  cd "$output_dir"
  sha256sum install-dx-glxt.sh > install-dx-glxt.sh.sha256
)
printf '%s\n' "$output_dir/$artifact_name.tar.gz"
