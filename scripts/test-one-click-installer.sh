#!/usr/bin/env bash
set -euo pipefail

repo_root=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)

docker run --rm -i \
  -v "$repo_root:/src:ro" \
  debian:12-slim \
  bash -s <<'CONTAINER'
set -euo pipefail

export DEBIAN_FRONTEND=noninteractive
apt-get update >/dev/null
apt-get install -y --no-install-recommends \
  ca-certificates curl wget jq python3 tar gzip coreutils util-linux procps \
  iproute2 findutils gawk >/dev/null

# Exercise the installer's security-source bootstrap from a minimal image that
# exposes only the base Bookworm repository.
cat > /etc/apt/sources.list.d/debian.sources <<'EOF'
Types: deb
URIs: http://deb.debian.org/debian
Suites: bookworm
Components: main
Signed-By: /usr/share/keyrings/debian-archive-keyring.gpg
EOF

fake_bin=/tmp/fake-bin
mkdir -p "$fake_bin" /run/systemd/system /boot/grub /etc/caddy
printf '%s\n' '6.1.0-test-old' > /tmp/fake-kernel
printf '%s\n' '6.1.190-1' > /tmp/fake-old-kernel-version
touch /tmp/systemctl.log /tmp/gh.log /tmp/curl.log
cat > /boot/grub/grub.cfg <<'EOF'
menuentry 'Debian test fixed kernel' {
    linux /boot/vmlinuz-6.1.0-test-fixed root=/dev/test ro
}
EOF
printf ':80 { respond "bootstrap" }\n' > /etc/caddy/Caddyfile
touch /boot/vmlinuz-6.1.0-test-fixed

cat > "$fake_bin/apt-get" <<'EOF'
#!/usr/bin/env bash
exit 0
EOF
cat > "$fake_bin/uname" <<'EOF'
#!/usr/bin/env bash
if [[ "${1:-}" == -r ]]; then
  cat /tmp/fake-kernel
else
  exec /usr/bin/uname "$@"
fi
EOF
cat > "$fake_bin/dpkg-query" <<'EOF'
#!/usr/bin/env bash
if [[ "$*" == *'${db:Status-Abbrev}'* ]]; then
  echo 'ii  linux-image-6.1.0-test-old=6.1.190-1'
  echo 'ii  linux-image-6.1.0-test-fixed=6.1.192-3'
elif [[ "${*: -1}" == *test-fixed ]]; then
  printf '%s' '6.1.192-3'
else
  cat /tmp/fake-old-kernel-version
fi
EOF
cat > "$fake_bin/journalctl" <<'EOF'
#!/usr/bin/env bash
exit 0
EOF
cat > "$fake_bin/ps" <<'EOF'
#!/usr/bin/env bash
exit 0
EOF
cat > "$fake_bin/ip" <<'EOF'
#!/usr/bin/env bash
if [[ "$*" == '-4 route show default' ]]; then
  echo 'default via 203.0.113.1 dev eth0'
elif [[ "$*" == '-4 route get 1.1.1.1' ]]; then
  echo '1.1.1.1 via 203.0.113.1 dev eth0 src 203.0.113.10'
else
  exit 1
fi
EOF
cat > "$fake_bin/getent" <<'EOF'
#!/usr/bin/env bash
echo '203.0.113.10 STREAM node.example.test'
EOF
cat > "$fake_bin/ss" <<'EOF'
#!/usr/bin/env bash
exit 0
EOF
cat > "$fake_bin/gh" <<'EOF'
#!/usr/bin/env bash
printf '%s\n' "$*" >> /tmp/gh.log
exit 0
EOF
cat > "$fake_bin/systemctl" <<'EOF'
#!/usr/bin/env bash
printf '%s\n' "$*" >> /tmp/systemctl.log
case "${1:-}" in
  is-enabled)
    if [[ "${2:-}" == lineatlas-backup.timer ]]; then
      echo disabled
      exit 1
    fi
    echo enabled
    ;;
  is-active)
    if [[ "${2:-}" == lineatlas-backup.timer ]]; then
      echo inactive
      exit 3
    fi
    echo active
    ;;
  list-timers)
    exit 0
    ;;
  reboot)
    touch /tmp/reboot-requested
    ;;
esac
exit 0
EOF
cat > "$fake_bin/caddy" <<'EOF'
#!/usr/bin/env bash
[[ "${1:-}" == validate ]]
EOF
cat > "$fake_bin/curl" <<'EOF'
#!/usr/bin/env bash
args=$*
printf '%s\n' "$args" >> /tmp/curl.log
output=
url=
while (( $# > 0 )); do
  if [[ "$1" == -o ]]; then
    output=$2
    shift 2
    continue
  fi
  if [[ "$1" == http* ]]; then
    url=$1
  fi
  shift
done
case "$url" in
  */releases/tags/*|*/releases/latest)
    response=$(cat /tmp/stream-release.json)
    ;;
  */git/ref/tags/*)
    response='{"object":{"type":"tag","sha":"bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"}}'
    ;;
  */git/tags/*)
    response='{"object":{"sha":"cccccccccccccccccccccccccccccccccccccccc"}}'
    ;;
  */attestations/sha256:*)
    response='{"attestations":[{"bundle":{"test":"offline-attestation-bundle"}}]}'
    ;;
  https://fixtures.example/install-dx-glxt.sh)
    if [[ -n "$output" ]]; then
      cp /src/deploy/install-dx-glxt.sh "$output"
    else
      cat /src/deploy/install-dx-glxt.sh
    fi
    exit 0
    ;;
  https://fixtures.example/install-dx-glxt.sh.sha256)
    response="$(sha256sum /src/deploy/install-dx-glxt.sh | awk '{print $1}')  install-dx-glxt.sh"
    ;;
  https://fixtures.example/dx-glxt-v1.3.12-linux-amd64.tar.gz)
    cp /tmp/dx-glxt-v1.3.12-linux-amd64.tar.gz "$output"
    exit 0
    ;;
  https://fixtures.example/dx-glxt-v1.3.12-linux-amd64.tar.gz.sha256)
    cp /tmp/dx-glxt-v1.3.12-linux-amd64.tar.gz.sha256 "$output"
    exit 0
    ;;
  *)
    health_version=$(cat /tmp/fake-health-version 2>/dev/null || printf '%s' '1.3.11')
    response="{\"status\":\"ok\",\"version\":\"$health_version\"}"
    ;;
esac
if [[ -n "$output" ]]; then printf '%s\n' "$response" > "$output"; else printf '%s\n' "$response"; fi
EOF
chmod 0755 "$fake_bin"/*

# A strict installer umask must not leave the root-owned runtime inaccessible
# to the unprivileged systemd service account.
runtime_fixture=/tmp/runtime-permission-artifact
runtime_venv=/tmp/runtime-permission-venv
runtime_python=/tmp/runtime-permission-python
mkdir -p "$runtime_fixture/install" "$runtime_fixture/wheelhouse"
printf '%s\n' '{"version":"1.3.11"}' > "$runtime_fixture/manifest.json"
touch "$runtime_fixture/requirements-runtime.lock"
cat > "$runtime_fixture/install/preflight.sh" <<'EOF'
#!/usr/bin/env bash
exit 0
EOF
cat > "$runtime_fixture/install/verify-artifact.sh" <<'EOF'
#!/usr/bin/env bash
exit 0
EOF
cat > "$runtime_python" <<'EOF'
#!/usr/bin/env bash
set -euo pipefail
if [[ "${1:-}" == - ]]; then
  printf '%s\n' '1.3.11'
  exit 0
fi
if [[ "${1:-}" == -m && "${2:-}" == venv ]]; then
  target=$3
  install -d -m 0700 "$target/bin" "$target/lib"
  cat > "$target/bin/python" <<'PYTHON'
#!/usr/bin/env bash
exit 0
PYTHON
  cat > "$target/bin/uvicorn" <<UVICORN
#!$target/bin/python
exit 0
UVICORN
  printf '%s\n' 'runtime fixture' > "$target/lib/runtime.py"
  chmod 0700 "$target/bin/python" "$target/bin/uvicorn"
  chmod 0600 "$target/lib/runtime.py"
  exit 0
fi
exit 1
EOF
chmod 0755 "$runtime_fixture/install/"*.sh "$runtime_python"
(
  umask 077
  PYTHON_BIN="$runtime_python" \
    /src/deploy/artifact/install-runtime.sh "$runtime_fixture" "$runtime_venv"
)
test "$(stat -c '%a:%U:%G' "$runtime_venv")" = 755:root:root
test "$(stat -c '%a:%U:%G' "$runtime_venv/bin")" = 755:root:root
test "$(stat -c '%a:%U:%G' "$runtime_venv/bin/uvicorn")" = 755:root:root
test "$(stat -c '%a:%U:%G' "$runtime_venv/lib/runtime.py")" = 644:root:root
test -z "$(find "$runtime_venv" -xdev -perm /022 -print -quit)"
setpriv --reuid=65534 --regid=65534 --clear-groups \
  "$runtime_venv/bin/uvicorn"
! setpriv --reuid=65534 --regid=65534 --clear-groups \
  touch "$runtime_venv/unprivileged-write" 2>/dev/null

commit=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa
tag=feature/093-v1312-kernel-reboot-resume
artifact_name=dx-glxt-v1.3.11-linux-amd64
artifact_stage=/tmp/artifact-stage/$artifact_name
mkdir -p "$artifact_stage/install" "$artifact_stage/config" "$artifact_stage/wheelhouse"
cat > "$artifact_stage/manifest.json" <<EOF
{
  "project": "DX-GLXT",
  "version": "1.3.11",
  "git_tag": "$tag",
  "git_commit": "$commit",
  "sbom": ["SBOM-python.cdx.json", "SBOM-frontend.cdx.json"],
  "wheelhouse": [{"file": "test.whl", "sha256": "test"}]
}
EOF
cat > "$artifact_stage/BUILD_INFO" <<EOF
project=DX-GLXT
version=1.3.11
git_tag=$tag
git_commit=$commit
EOF
touch "$artifact_stage/SBOM-python.cdx.json" "$artifact_stage/SBOM-frontend.cdx.json"
cat > "$artifact_stage/install/verify-artifact.sh" <<'EOF'
#!/usr/bin/env bash
set -euo pipefail
echo artifact_verified
EOF
cat > "$artifact_stage/install/install-units.sh" <<'EOF'
#!/usr/bin/env bash
set -euo pipefail
install -d -m 0700 /var/lib/lineatlas /var/lib/lineatlas/backups
EOF
cat > "$artifact_stage/install/deploy-release.sh" <<'EOF'
#!/usr/bin/env bash
set -euo pipefail
install -d -m 0755 /opt/lineatlas/releases/v1.3.11
ln -s /opt/lineatlas/releases/v1.3.11 /opt/lineatlas/current
EOF
cat > "$artifact_stage/install/health-check.sh" <<'EOF'
#!/usr/bin/env bash
set -euo pipefail
echo '{"status":"ok","version":"1.3.11"}'
EOF
chmod 0755 "$artifact_stage/install"/*.sh
cat > "$artifact_stage/config/lineatlas.env.example" <<'EOF'
LINEATLAS_DATA_DIR=/var/lib/lineatlas
LINEATLAS_BACKUP_DIR=/var/lib/lineatlas/backups
LINEATLAS_STATIC_DIR=/opt/lineatlas/current/frontend/dist
LINEATLAS_COOKIE_SECURE=true
LINEATLAS_SESSION_DAYS=7
LINEATLAS_ACCOUNTING_KEY_FILE=/var/lib/lineatlas/accounting.key
EOF

archive=/tmp/$artifact_name.tar.gz
checksum=$archive.sha256
tar -C /tmp/artifact-stage -czf "$archive" "$artifact_name"
(cd /tmp && sha256sum "$(basename "$archive")" > "$(basename "$checksum")")

export PATH="$fake_bin:$PATH"
/src/deploy/install-dx-glxt.sh \
  --domain node.example.test \
  --acme-environment staging \
  --release v1.3.11 \
  --yes \
  --auto-reboot \
  --candidate \
  --artifact-file "$archive" \
  --checksum-file "$checksum" \
  --expected-commit "$commit" \
  --expected-ref "refs/tags/$tag"

test -f /tmp/reboot-requested
test -f /var/lib/dx-glxt-installer/state.env
test "$(stat -c '%a:%U:%G' /var/lib/dx-glxt-installer/state.env)" = 600:root:root
grep -Fq 'ACME_ENVIRONMENT=staging' /var/lib/dx-glxt-installer/state.env
grep -Fq 'KNOWN_EXT4_REGRESSION_APPLICABLE=NO' \
  /var/lib/dx-glxt-installer/state.env
test -f /etc/systemd/system/dx-glxt-installer-resume.service
grep -Fq 'ExecStart=/usr/local/lib/dx-glxt/install-dx-glxt.sh --resume' \
  /etc/systemd/system/dx-glxt-installer-resume.service
test -f /var/lib/dx-glxt-installer/candidate/"$(basename "$archive")"
grep -Fq 'reboot' /tmp/systemctl.log

printf '%s\n' '6.1.0-test-fixed' > /tmp/fake-kernel
/usr/local/lib/dx-glxt/install-dx-glxt.sh --resume

test ! -e /var/lib/dx-glxt-installer/state.env
test ! -e /etc/systemd/system/dx-glxt-installer-resume.service
test ! -e /var/lib/dx-glxt-installer/candidate
test -f /var/lib/dx-glxt-installer/completion.env
grep -Fq 'STAGE=complete' /var/lib/dx-glxt-installer/completion.env
grep -Fq 'ACME_ENVIRONMENT=staging' \
  /var/lib/dx-glxt-installer/completion.env
grep -Fq \
  'ACME_DIRECTORY=https://acme-staging-v02.api.letsencrypt.org/directory' \
  /var/lib/dx-glxt-installer/completion.env
grep -Fq 'SOURCE_COMMIT=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa' \
  /var/lib/dx-glxt-installer/completion.env
grep -Fq '/attestations/sha256:' /tmp/curl.log
grep -Fq -- '--bundle' /tmp/gh.log
grep -Fq -- '--deny-self-hosted-runners' /tmp/gh.log
grep -Fq 'attestation_source=github_public_api' /var/log/dx-glxt-installer.log
grep -Fq 'disable dx-glxt-installer-resume.service' /tmp/systemctl.log
grep -Fq 'scheduled_backup_timer=absent_or_disabled' /var/log/dx-glxt-installer.log
grep -Fq 'kernel_before=6.1.0-test-old' /var/log/dx-glxt-installer.log
grep -Fq 'kernel_after=6.1.0-test-fixed' /var/log/dx-glxt-installer.log
grep -Fq 'kernel_package_after=6.1.192-3' /var/log/dx-glxt-installer.log
grep -Fq 'auto_resume=PASS' /var/log/dx-glxt-installer.log
grep -Fq 'ext4_regression_gate=PASS' /var/log/dx-glxt-installer.log
grep -Fq 'bookworm_security_source=installed' /var/log/dx-glxt-installer.log
grep -Fq 'bookworm_security_source=present' /var/log/dx-glxt-installer.log
grep -Fq \
  'deb https://security.debian.org/debian-security bookworm-security main' \
  /etc/apt/sources.list.d/dx-glxt-debian-security.list
grep -Fq 'RUNNING_KERNEL=6.1.0-test-fixed' \
  /var/lib/dx-glxt-installer/completion.env
grep -Fq 'RUNNING_KERNEL_PACKAGE=6.1.192-3' \
  /var/lib/dx-glxt-installer/completion.env
grep -Fq 'EXT4_REGRESSION_GATE=PASS' \
  /var/lib/dx-glxt-installer/completion.env
grep -Fq 'KNOWN_EXT4_REGRESSION_APPLICABLE=NO' \
  /var/lib/dx-glxt-installer/completion.env
grep -Fq 'known_ext4_regression_applicable=NO' \
  /var/log/dx-glxt-installer.log
test -f /etc/caddy/conf.d/dx-glxt.caddy
grep -Fq 'node.example.test {' /etc/caddy/conf.d/dx-glxt.caddy
grep -Fq \
  'ca https://acme-staging-v02.api.letsencrypt.org/directory' \
  /etc/caddy/conf.d/dx-glxt.caddy
! grep -Fq \
  'ca https://acme-v02.api.letsencrypt.org/directory' \
  /etc/caddy/conf.d/dx-glxt.caddy
grep -Fq 'acme_environment=staging' /var/log/dx-glxt-installer.log
grep -Fq \
  'staging_certificate_trust_bypass=installer_health_check_only' \
  /var/log/dx-glxt-installer.log
test "$(stat -c '%a' /etc/lineatlas.env)" = 600

# The known EXT4 regression classification is specific to 6.1.192-1. An
# older package still requires an upgrade, but must not be mislabeled as that
# regression; the exact dangerous package must be labeled and stopped for a
# reboot before any application assets are installed.
rm -rf /var/lib/dx-glxt-installer /opt/lineatlas /var/lib/lineatlas \
  /usr/local/lib/dx-glxt
rm -f /etc/lineatlas.env /etc/caddy/conf.d/dx-glxt.caddy \
  /etc/systemd/system/dx-glxt-installer-resume.service \
  /tmp/reboot-requested
printf '%s\n' '6.1.0-test-old' > /tmp/fake-kernel
printf '%s\n' '6.1.192-1' > /tmp/fake-old-kernel-version
: > /var/log/dx-glxt-installer.log

/src/deploy/install-dx-glxt.sh \
  --domain node.example.test \
  --acme-environment staging \
  --release v1.3.11 \
  --yes \
  --auto-reboot \
  --candidate \
  --artifact-file "$archive" \
  --checksum-file "$checksum" \
  --expected-commit "$commit" \
  --expected-ref "refs/tags/$tag"

test -f /tmp/reboot-requested
grep -Fq 'KNOWN_EXT4_REGRESSION_APPLICABLE=YES' \
  /var/lib/dx-glxt-installer/state.env
grep -Fq 'known_ext4_regression_applicable=YES' \
  /var/log/dx-glxt-installer.log
test ! -e /etc/lineatlas.env

# A public one-liner executes the installer from a process-substitution pipe.
# The running /dev/fd entry cannot be copied after Bash has consumed part of
# it, so stable mode must persist the separately hashed and attested Release
# asset. The installed resume script must be complete and byte-identical, then
# accept the pinned stable source identity from its root-owned resume state.
rm -rf /var/lib/dx-glxt-installer /opt/lineatlas /var/lib/lineatlas \
  /usr/local/lib/dx-glxt
rm -f /etc/lineatlas.env /etc/caddy/conf.d/dx-glxt.caddy \
  /etc/systemd/system/dx-glxt-installer-resume.service \
  /tmp/reboot-requested
printf '%s\n' '6.1.0-test-old' > /tmp/fake-kernel
printf '%s\n' '6.1.190-1' > /tmp/fake-old-kernel-version
: > /var/log/dx-glxt-installer.log
: > /tmp/curl.log
: > /tmp/gh.log
stable_artifact_name=dx-glxt-v1.3.12-linux-amd64
stable_artifact_stage=/tmp/stable-artifact-stage/$stable_artifact_name
mkdir -p "$stable_artifact_stage"
cp -a "$artifact_stage/." "$stable_artifact_stage/"
jq \
  '.version = "1.3.12"
   | .git_tag = "release/v1.3.12"
   | .git_commit = "cccccccccccccccccccccccccccccccccccccccc"' \
  "$stable_artifact_stage/manifest.json" \
  > "$stable_artifact_stage/manifest.json.tmp"
mv "$stable_artifact_stage/manifest.json.tmp" \
  "$stable_artifact_stage/manifest.json"
cat > "$stable_artifact_stage/BUILD_INFO" <<'EOF'
project=DX-GLXT
version=1.3.12
git_tag=release/v1.3.12
git_commit=cccccccccccccccccccccccccccccccccccccccc
EOF
stable_archive=/tmp/$stable_artifact_name.tar.gz
stable_checksum=$stable_archive.sha256
tar -C /tmp/stable-artifact-stage -czf "$stable_archive" \
  "$stable_artifact_name"
(cd /tmp && sha256sum "$(basename "$stable_archive")" \
  > "$(basename "$stable_checksum")")
cat > /tmp/stream-release.json <<'EOF'
{
  "tag_name": "release/v1.3.12",
  "draft": false,
  "prerelease": false,
  "assets": [
    {
      "name": "install-dx-glxt.sh",
      "browser_download_url": "https://fixtures.example/install-dx-glxt.sh"
    },
    {
      "name": "install-dx-glxt.sh.sha256",
      "browser_download_url": "https://fixtures.example/install-dx-glxt.sh.sha256"
    },
    {
      "name": "dx-glxt-v1.3.12-linux-amd64.tar.gz",
      "browser_download_url": "https://fixtures.example/dx-glxt-v1.3.12-linux-amd64.tar.gz"
    },
    {
      "name": "dx-glxt-v1.3.12-linux-amd64.tar.gz.sha256",
      "browser_download_url": "https://fixtures.example/dx-glxt-v1.3.12-linux-amd64.tar.gz.sha256"
    }
  ]
}
EOF

if /src/deploy/install-dx-glxt.sh \
  --domain node.example.test \
  --acme-environment staging \
  --release v1.3.12 \
  --yes \
  --expected-commit cccccccccccccccccccccccccccccccccccccccc \
  2> /tmp/stable-source-injection.log; then
  echo 'fresh stable install accepted a candidate source identity' >&2
  exit 1
fi
grep -Fq 'source identity options require --candidate' \
  /tmp/stable-source-injection.log

bash <(cat /src/deploy/install-dx-glxt.sh) \
  --domain node.example.test \
  --acme-environment staging \
  --release v1.3.12 \
  --yes \
  --auto-reboot

test -f /tmp/reboot-requested
test -f /usr/local/lib/dx-glxt/install-dx-glxt.sh
cmp /src/deploy/install-dx-glxt.sh \
  /usr/local/lib/dx-glxt/install-dx-glxt.sh
bash -n /usr/local/lib/dx-glxt/install-dx-glxt.sh
grep -Fq 'RELEASE=v1.3.12' /var/lib/dx-glxt-installer/state.env
grep -Fq 'EXPECTED_COMMIT=cccccccccccccccccccccccccccccccccccccccc' \
  /var/lib/dx-glxt-installer/state.env
grep -Fq 'EXPECTED_REF=refs/tags/release/v1.3.12' \
  /var/lib/dx-glxt-installer/state.env
grep -Fq 'installer_persistence_source=verified_release_asset' \
  /var/log/dx-glxt-installer.log
grep -Fq 'https://fixtures.example/install-dx-glxt.sh' /tmp/curl.log
grep -Fq -- '--source-digest cccccccccccccccccccccccccccccccccccccccc' \
  /tmp/gh.log
grep -Fq -- '--source-ref refs/tags/release/v1.3.12' /tmp/gh.log
test ! -e /etc/lineatlas.env

printf '%s\n' '6.1.0-test-fixed' > /tmp/fake-kernel
printf '%s\n' '1.3.12' > /tmp/fake-health-version
/usr/local/lib/dx-glxt/install-dx-glxt.sh --resume

test ! -e /var/lib/dx-glxt-installer/state.env
test ! -e /etc/systemd/system/dx-glxt-installer-resume.service
test -f /var/lib/dx-glxt-installer/completion.env
grep -Fq 'RELEASE=v1.3.12' /var/lib/dx-glxt-installer/completion.env
grep -Fq 'SOURCE_COMMIT=cccccccccccccccccccccccccccccccccccccccc' \
  /var/lib/dx-glxt-installer/completion.env
grep -Fq 'SOURCE_REF=refs/tags/release/v1.3.12' \
  /var/lib/dx-glxt-installer/completion.env
grep -Fq 'AUTO_RESUME=PASS' /var/lib/dx-glxt-installer/completion.env
grep -Fq 'auto_resume=PASS' /var/log/dx-glxt-installer.log
grep -Fq 'INSTALLATION COMPLETE' /var/log/dx-glxt-installer.log
CONTAINER
