#!/usr/bin/env bash
set -Eeuo pipefail

umask 077

readonly PROJECT="DX-GLXT"
readonly REPOSITORY="torr9522/dx-glxt"
readonly WORKFLOW="torr9522/dx-glxt/.github/workflows/ci.yml"
readonly MIN_FIXED_KERNEL_PACKAGE="6.1.192-2"
readonly ACME_STAGING_DIRECTORY="https://acme-staging-v02.api.letsencrypt.org/directory"
readonly ACME_PRODUCTION_DIRECTORY="https://acme-v02.api.letsencrypt.org/directory"
readonly STATE_DIR="/var/lib/dx-glxt-installer"
readonly STATE_FILE="$STATE_DIR/state.env"
readonly COMPLETION_FILE="$STATE_DIR/completion.env"
readonly LOG_FILE="/var/log/dx-glxt-installer.log"
readonly INSTALLED_SCRIPT="/usr/local/lib/dx-glxt/install-dx-glxt.sh"
readonly RESUME_UNIT="/etc/systemd/system/dx-glxt-installer-resume.service"
readonly CADDY_SNIPPET="/etc/caddy/conf.d/dx-glxt.caddy"
readonly CADDY_IMPORT="import /etc/caddy/conf.d/*.caddy"

domain=""
acme_environment=""
acme_directory=""
requested_release="latest"
assume_yes=false
auto_reboot=false
candidate=false
resume=false
candidate_artifact=""
candidate_checksum=""
expected_commit=""
expected_ref=""
known_ext4_regression_applicable=""
work_dir=""
lock_dir=""
resolved_version=""
resolved_tag=""
selected_release_version=""
release_json=""
persistence_dir=""

usage() {
  cat <<'EOF'
DX-GLXT one-click installer for Debian 12 amd64

Usage:
  install-dx-glxt.sh --domain HOSTNAME --acme-environment MODE \
    [--release latest|vX.Y.Z] --yes [--auto-reboot]

Required:
  --domain HOSTNAME       DNS name whose IPv4 A record points to this host
  --acme-environment MODE TLS certificate environment: staging or production
  --yes                   Confirm installation of DX-GLXT system assets

Options:
  --release VERSION       Stable GitHub Release; default: latest
  --auto-reboot           Permit a required kernel reboot
  --help                  Show this help

Candidate validation options (not for production installation):
  --candidate
  --artifact-file PATH
  --checksum-file PATH
  --expected-commit SHA40
  --expected-ref FULL_REF

The installer does not configure a firewall and does not install or enable a
scheduled backup timer. It never prints an administrator password or Fernet key.
EOF
}

log() {
  printf '[%s] %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$*"
}

die() {
  log "ERROR: $*" >&2
  exit 1
}

stage() {
  log "STAGE: $*"
}

cleanup() {
  if [[ -n "$work_dir" && -d "$work_dir" ]]; then
    rm -rf -- "$work_dir"
  fi
  if [[ -n "$persistence_dir" && -d "$persistence_dir" ]]; then
    rm -rf -- "$persistence_dir"
  fi
  if [[ -n "$lock_dir" && -d "$lock_dir" ]]; then
    rmdir "$lock_dir" 2>/dev/null || true
  fi
}
trap cleanup EXIT

while [[ $# -gt 0 ]]; do
  case "$1" in
    --domain)
      [[ $# -ge 2 ]] || die "--domain requires a value"
      domain=$2
      shift 2
      ;;
    --acme-environment)
      [[ $# -ge 2 ]] || die "--acme-environment requires a value"
      acme_environment=$2
      shift 2
      ;;
    --release)
      [[ $# -ge 2 ]] || die "--release requires a value"
      requested_release=$2
      shift 2
      ;;
    --yes)
      assume_yes=true
      shift
      ;;
    --auto-reboot)
      auto_reboot=true
      shift
      ;;
    --resume)
      resume=true
      shift
      ;;
    --candidate)
      candidate=true
      shift
      ;;
    --artifact-file)
      [[ $# -ge 2 ]] || die "--artifact-file requires a value"
      candidate_artifact=$2
      shift 2
      ;;
    --checksum-file)
      [[ $# -ge 2 ]] || die "--checksum-file requires a value"
      candidate_checksum=$2
      shift 2
      ;;
    --expected-commit)
      [[ $# -ge 2 ]] || die "--expected-commit requires a value"
      expected_commit=$2
      shift 2
      ;;
    --expected-ref)
      [[ $# -ge 2 ]] || die "--expected-ref requires a value"
      expected_ref=$2
      shift 2
      ;;
    --help|-h)
      usage
      exit 0
      ;;
    *)
      die "unknown argument: $1"
      ;;
  esac
done

[[ ${EUID:-$(id -u)} -eq 0 ]] || die "run as root"

if [[ "$resume" == true ]]; then
  [[ -f "$STATE_FILE" ]] || die "resume state is missing"
  [[ "$(stat -c '%a:%U:%G' "$STATE_FILE")" == "600:root:root" ]] \
    || die "resume state ownership or mode is invalid"
  # The state file is written by this root-owned script with shell-escaped values.
  # shellcheck disable=SC1090
  . "$STATE_FILE"
  [[ "${STAGE:-}" == kernel-reboot-required ]] \
    || die "resume state is not waiting for a kernel reboot"
  domain=${DOMAIN:-}
  acme_environment=${ACME_ENVIRONMENT:-}
  requested_release=${RELEASE:-latest}
  auto_reboot=${AUTO_REBOOT:-false}
  candidate=${CANDIDATE:-false}
  candidate_artifact=${CANDIDATE_ARTIFACT:-}
  candidate_checksum=${CANDIDATE_CHECKSUM:-}
  expected_commit=${EXPECTED_COMMIT:-}
  expected_ref=${EXPECTED_REF:-}
  known_ext4_regression_applicable=${KNOWN_EXT4_REGRESSION_APPLICABLE:-}
  assume_yes=true
fi

[[ "$assume_yes" == true ]] || die "installation requires --yes"
[[ "$domain" =~ ^([A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?\.)+[A-Za-z]{2,63}$ ]] \
  || die "invalid --domain value"
case "$acme_environment" in
  staging)
    acme_directory=$ACME_STAGING_DIRECTORY
    ;;
  production)
    acme_directory=$ACME_PRODUCTION_DIRECTORY
    ;;
  *)
    die "--acme-environment must be staging or production"
    ;;
esac
[[ "$requested_release" == latest || "$requested_release" =~ ^v[0-9]+\.[0-9]+\.[0-9]+$ ]] \
  || die "--release must be latest or vX.Y.Z"

if [[ "$candidate" == true ]]; then
  [[ -f "$candidate_artifact" && -f "$candidate_checksum" ]] \
    || die "candidate mode requires readable artifact and checksum files"
  [[ "$expected_commit" =~ ^[0-9a-f]{40}$ ]] \
    || die "candidate mode requires --expected-commit SHA40"
  [[ "$expected_ref" =~ ^refs/(heads|tags)/ ]] \
    || die "candidate mode requires a full heads/tags --expected-ref"
else
  [[ -z "$candidate_artifact$candidate_checksum" ]] \
    || die "candidate artifact options require --candidate"
  if [[ "$resume" == true ]]; then
    [[ "$expected_commit" =~ ^[0-9a-f]{40}$ ]] \
      || die "stable resume state requires a source commit"
    [[ "$expected_ref" =~ ^refs/tags/release/v[0-9]+\.[0-9]+\.[0-9]+$ ]] \
      || die "stable resume state requires a stable release ref"
  else
    [[ -z "$expected_commit$expected_ref" ]] \
      || die "source identity options require --candidate"
  fi
fi

install -d -o root -g root -m 0700 "$STATE_DIR"
install -d -o root -g root -m 0755 "$(dirname "$INSTALLED_SCRIPT")"
touch "$LOG_FILE"
chmod 0600 "$LOG_FILE"
exec > >(tee -a "$LOG_FILE") 2>&1

lock_dir="$STATE_DIR/install.lock.d"
mkdir "$lock_dir" 2>/dev/null || die "another installer process is active"

log "$PROJECT installer started"
log "log_file=$LOG_FILE"
log "resume=$resume"
log "acme_environment=$acme_environment"
log "acme_directory=$acme_directory"

write_resume_state() {
  {
    printf 'DOMAIN=%q\n' "$domain"
    printf 'ACME_ENVIRONMENT=%q\n' "$acme_environment"
    printf 'RELEASE=%q\n' "$requested_release"
    printf 'AUTO_REBOOT=%q\n' "$auto_reboot"
    printf 'CANDIDATE=%q\n' "$candidate"
    printf 'CANDIDATE_ARTIFACT=%q\n' "$candidate_artifact"
    printf 'CANDIDATE_CHECKSUM=%q\n' "$candidate_checksum"
    printf 'EXPECTED_COMMIT=%q\n' "$expected_commit"
    printf 'EXPECTED_REF=%q\n' "$expected_ref"
    printf 'KNOWN_EXT4_REGRESSION_APPLICABLE=%q\n' \
      "$known_ext4_regression_applicable"
    printf 'STAGE=%q\n' kernel-reboot-required
  } > "$STATE_FILE"
  chmod 0600 "$STATE_FILE"
}

install_resume_unit() {
  cat > "$RESUME_UNIT" <<EOF
[Unit]
Description=Resume DX-GLXT installation after a security-kernel reboot
Wants=network-online.target
After=network-online.target
ConditionPathExists=$STATE_FILE

[Service]
Type=oneshot
ExecStart=$INSTALLED_SCRIPT --resume
TimeoutStartSec=30min

[Install]
WantedBy=multi-user.target
EOF
  chmod 0644 "$RESUME_UNIT"
  systemctl daemon-reload
  systemctl enable dx-glxt-installer-resume.service
}

remove_resume_assets() {
  systemctl disable dx-glxt-installer-resume.service >/dev/null 2>&1 || true
  rm -f "$RESUME_UNIT" "$STATE_FILE"
  rm -rf "$STATE_DIR/candidate"
  systemctl daemon-reload
  systemctl reset-failed dx-glxt-installer-resume.service >/dev/null 2>&1 || true
}

resolve_public_release() {
  local release_api encoded_tag ref_json tag_object_type tag_object_sha tag_json

  if [[ "$requested_release" == latest ]]; then
    release_api="https://api.github.com/repos/$REPOSITORY/releases/latest"
  else
    encoded_tag=$(jq -rn --arg value "release/$requested_release" '$value|@uri')
    release_api="https://api.github.com/repos/$REPOSITORY/releases/tags/$encoded_tag"
  fi
  release_json=$(curl --proto '=https' --tlsv1.2 -fsSL "$release_api")
  resolved_tag=$(jq -er '.tag_name' <<<"$release_json")
  jq -e '.draft == false and .prerelease == false' <<<"$release_json" >/dev/null \
    || die "selected release is draft or prerelease"
  [[ "$resolved_tag" =~ ^release/v[0-9]+\.[0-9]+\.[0-9]+$ ]] \
    || die "unexpected stable release tag: $resolved_tag"
  selected_release_version=${resolved_tag#release/}
  if [[ "$requested_release" != latest && "$selected_release_version" != "$requested_release" ]]; then
    die "release API returned a different version"
  fi
  if [[ "$requested_release" == latest ]]; then
    log "pinned_release_for_resume=$selected_release_version"
  fi
  requested_release=$selected_release_version

  encoded_tag=$(jq -rn --arg value "$resolved_tag" '$value|@uri')
  ref_json=$(curl --proto '=https' --tlsv1.2 -fsSL \
    "https://api.github.com/repos/$REPOSITORY/git/ref/tags/$encoded_tag")
  tag_object_type=$(jq -er '.object.type' <<<"$ref_json")
  tag_object_sha=$(jq -er '.object.sha' <<<"$ref_json")
  [[ "$tag_object_type" == tag ]] || die "release tag must be annotated"
  tag_json=$(curl --proto '=https' --tlsv1.2 -fsSL \
    "https://api.github.com/repos/$REPOSITORY/git/tags/$tag_object_sha")
  expected_commit=$(jq -er '.object.sha' <<<"$tag_json")
  expected_ref="refs/tags/$resolved_tag"
  [[ "$expected_commit" =~ ^[0-9a-f]{40}$ ]] || die "invalid expected source commit"
}

verify_public_attestation() {
  local subject=$1 output_dir=$2 digest response bundle
  digest=$(sha256sum "$subject" | awk '{print $1}')
  response="$output_dir/$(basename "$subject").attestations-response.json"
  bundle="$output_dir/$(basename "$subject").attestations.jsonl"
  curl --disable --proto '=https' --tlsv1.2 -fsSL \
    -H 'Accept: application/vnd.github+json' \
    -H 'X-GitHub-Api-Version: 2022-11-28' \
    "https://api.github.com/repos/$REPOSITORY/attestations/sha256:$digest" \
    -o "$response"
  jq -e '.attestations | type == "array" and length > 0' "$response" >/dev/null \
    || die "GitHub public API returned no attestations for $(basename "$subject")"
  jq -c '.attestations[].bundle | select(type == "object")' "$response" > "$bundle"
  [[ -s "$bundle" ]] \
    || die "GitHub public API returned no usable attestation bundles for $(basename "$subject")"
  gh attestation verify "$subject" \
    --bundle "$bundle" \
    --repo "$REPOSITORY" \
    --signer-workflow "$WORKFLOW" \
    --source-digest "$expected_commit" \
    --source-ref "$expected_ref" \
    --deny-self-hosted-runners
}

persist_installer() {
  if [[ "$candidate" == true ]]; then
    [[ -f "${BASH_SOURCE[0]}" ]] \
      || die "candidate installer must run from a regular file"
    if [[ "$(readlink -f "${BASH_SOURCE[0]}")" != "$INSTALLED_SCRIPT" ]]; then
      install -o root -g root -m 0755 "${BASH_SOURCE[0]}" "$INSTALLED_SCRIPT"
    fi
    log "installer_persistence_source=candidate_file"
    return
  fi

  local installer_url checksum_url installer checksum expected_name
  persistence_dir=$(mktemp -d "$STATE_DIR/installer.XXXXXX")
  installer_url=$(jq -er \
    '.assets[] | select(.name == "install-dx-glxt.sh") | .browser_download_url' \
    <<<"$release_json")
  checksum_url=$(jq -er \
    '.assets[] | select(.name == "install-dx-glxt.sh.sha256") | .browser_download_url' \
    <<<"$release_json")
  installer="$persistence_dir/install-dx-glxt.sh"
  checksum="$persistence_dir/install-dx-glxt.sh.sha256"
  curl --proto '=https' --tlsv1.2 -fL "$installer_url" -o "$installer"
  curl --proto '=https' --tlsv1.2 -fL "$checksum_url" -o "$checksum"
  expected_name=$(awk 'NF == 2 {sub(/^\*/, "", $2); print $2}' "$checksum")
  [[ "$expected_name" == install-dx-glxt.sh ]] \
    || die "installer checksum names a different file"
  (cd "$persistence_dir" && sha256sum -c install-dx-glxt.sh.sha256)
  verify_public_attestation "$installer" "$persistence_dir"
  if [[ ! -f "$INSTALLED_SCRIPT" ]] || ! cmp -s "$installer" "$INSTALLED_SCRIPT"; then
    install -o root -g root -m 0755 "$installer" "$INSTALLED_SCRIPT"
  fi
  log "installer_persistence_source=verified_release_asset"
  rm -rf -- "$persistence_dir"
  persistence_dir=""
}

stage "platform preflight"
[[ -r /etc/os-release ]] || die "missing /etc/os-release"
# shellcheck disable=SC1091
. /etc/os-release
[[ "${ID:-}" == debian && "${VERSION_ID:-}" == 12 ]] \
  || die "only Debian 12 is supported"
log "debian_version=${PRETTY_NAME:-Debian 12}"
[[ "$(dpkg --print-architecture)" == amd64 ]] || die "only amd64 is supported"
[[ -d /run/systemd/system ]] || die "systemd is required"
command -v apt-get >/dev/null || die "apt-get is required"
command -v dpkg >/dev/null || die "dpkg is required"
[[ -z "$(dpkg --audit)" ]] || die "dpkg audit is not clean"
root_options=$(awk '$2 == "/" {print $4; exit}' /proc/mounts)
[[ ",$root_options," == *,rw,* ]] || die "root filesystem is not read-write"

if [[ -e /etc/lineatlas.env || -e /opt/lineatlas/current || -e /var/lib/lineatlas/lineatlas.db || -e /var/lib/lineatlas/accounting.db ]]; then
  die "an existing DX-GLXT installation was found; use the documented upgrade or restore workflow"
fi

stage "bootstrap packages"
export DEBIAN_FRONTEND=noninteractive
apt-get update
apt-get install -y --no-install-recommends \
  ca-certificates curl wget jq unzip tar zstd gnupg util-linux \
  python3 python3-venv openssl iproute2 procps sqlite3

command -v curl >/dev/null || die "curl installation failed"
command -v wget >/dev/null || die "wget installation failed"
command -v jq >/dev/null || die "jq installation failed"
command -v python3 >/dev/null || die "python3 installation failed"

stage "Debian security repository"
if ! grep -RqsE --include='*.list' --include='*.sources' \
  '^[[:space:]]*[^#].*bookworm-security([[:space:]]|$)' \
  /etc/apt/sources.list /etc/apt/sources.list.d 2>/dev/null; then
  cat > /etc/apt/sources.list.d/dx-glxt-debian-security.list <<'EOF'
deb https://security.debian.org/debian-security bookworm-security main
EOF
  chmod 0644 /etc/apt/sources.list.d/dx-glxt-debian-security.list
  log "bookworm_security_source=installed"
else
  log "bookworm_security_source=present"
fi
apt-get update

stage "storage and process health"

hard_errors=$(journalctl -k -b --no-pager 2>/dev/null \
  | grep -Ei 'BUG:|Oops:|kernel NULL pointer dereference|ext4_mb_load_buddy_gfp|EXT4-fs error|Aborting journal|Remounting filesystem read-only|Buffer I/O error|blk_update_request.*(error|timeout)|block.*(I/O error|timeout|reset)' \
  || true)
[[ -z "$hard_errors" ]] || die "kernel, filesystem or block-device hard error detected"

d_state_count=$(ps -e -o stat= | awk '$1 ~ /^D/ {count++} END {print count+0}')
(( d_state_count < 5 )) || die "five or more D-state tasks are present"
if [[ -r /proc/pressure/io ]]; then
  io_full_avg10=$(awk '$1 == "full" {for (i=1;i<=NF;i++) if ($i ~ /^avg10=/) {sub(/^avg10=/,"",$i); print $i}}' /proc/pressure/io)
  awk -v value="${io_full_avg10:-0}" 'BEGIN {exit !(value < 60)}' \
    || die "I/O full PSI avg10 is at least 60%"
  log "io_full_avg10=${io_full_avg10:-0}%"
fi

root_free_kb=$(df -Pk / | awk 'NR == 2 {print $4}')
(( root_free_kb >= 4 * 1024 * 1024 )) || die "at least 4 GiB free disk space is required"
memory_kb=$(awk '/^MemTotal:/ {print $2}' /proc/meminfo)
(( memory_kb >= 512 * 1024 )) || die "at least 512 MiB memory is required"
ip -4 route show default | grep -q . || die "an IPv4 default route is required"

stage "network and DNS preflight"
mapfile -t domain_addresses < <(getent ahostsv4 "$domain" | awk '{print $1}' | sort -u)
(( ${#domain_addresses[@]} > 0 )) || die "domain has no IPv4 A result: $domain"
source_address=$(ip -4 route get 1.1.1.1 | awk '{for (i=1;i<=NF;i++) if ($i == "src") {print $(i+1); exit}}')
printf '%s\n' "${domain_addresses[@]}" | grep -Fxq "$source_address" \
  || die "domain A record does not match this host's default IPv4 source address"
log "domain=$domain"

port_owners=$(ss -H -lntp '( sport = :80 or sport = :443 )' 2>/dev/null || true)
if [[ -n "$port_owners" ]] && grep -vq 'users:(("caddy"' <<<"$port_owners"; then
  die "TCP port 80 or 443 is already used by a non-Caddy process"
fi

stage "GitHub CLI trust bootstrap"
if ! command -v gh >/dev/null; then
  install -d -m 0755 /etc/apt/keyrings
  curl --proto '=https' --tlsv1.2 -fsSL \
    https://cli.github.com/packages/githubcli-archive-keyring.gpg \
    -o /etc/apt/keyrings/githubcli-archive-keyring.gpg
  chmod 0644 /etc/apt/keyrings/githubcli-archive-keyring.gpg
  printf 'deb [arch=%s signed-by=/etc/apt/keyrings/githubcli-archive-keyring.gpg] https://cli.github.com/packages stable main\n' \
    "$(dpkg --print-architecture)" > /etc/apt/sources.list.d/github-cli.list
  apt-get update
  apt-get install -y --no-install-recommends gh
fi
command -v gh >/dev/null || die "GitHub CLI installation failed"

if [[ "$candidate" == true ]]; then
  persist_installer
else
  resolve_public_release
  persist_installer
fi

stage "security kernel update"
kernel_before=$(uname -r)
kernel_before_package="linux-image-$kernel_before"
kernel_before_version=$(dpkg-query -W -f='${Version}' \
  "$kernel_before_package" 2>/dev/null || true)
[[ -n "$kernel_before_version" ]] \
  || die "cannot map the running kernel to an installed Debian package"
log "kernel_before=$kernel_before"
log "kernel_package_before=$kernel_before_version"
log "boot_time=$(uptime -s)"
while IFS= read -r installed_kernel; do
  [[ -n "$installed_kernel" ]] && log "installed_kernel_before=$installed_kernel"
done < <(dpkg-query -W -f='${db:Status-Abbrev} ${Package}=${Version}\n' \
  'linux-image-*' 2>/dev/null \
  | awk '$1 ~ /^ii/ && $2 ~ /^linux-image-([0-9].*)?((cloud-)?amd64)(=|$)/ {print $2}')

apt-get full-upgrade -y
apt-get install -y linux-image-amd64
running_kernel=$(uname -r)
running_kernel_package="linux-image-$running_kernel"
running_kernel_version=$(dpkg-query -W -f='${Version}' \
  "$running_kernel_package" 2>/dev/null || true)
[[ -n "$running_kernel_version" ]] \
  || die "cannot confirm the Debian package for the running kernel"
newest_kernel=$(find /boot -maxdepth 1 -type f -name 'vmlinuz-*' -printf '%f\n' \
  | sed 's/^vmlinuz-//' | sort -V | tail -n 1)
[[ -n "$newest_kernel" ]] || die "no installed kernel image was found"
newest_kernel_package="linux-image-$newest_kernel"
newest_kernel_version=$(dpkg-query -W -f='${Version}' \
  "$newest_kernel_package" 2>/dev/null || true)
[[ -n "$newest_kernel_version" ]] \
  || die "cannot confirm the Debian package for the newest installed kernel"
dpkg --compare-versions "$newest_kernel_version" ge "$MIN_FIXED_KERNEL_PACKAGE" \
  || die "Debian repositories did not provide a kernel at or above the known fixed baseline"
log "newest_installed_kernel=$newest_kernel"
log "newest_installed_kernel_package=$newest_kernel_version"

if [[ -z "$known_ext4_regression_applicable" ]]; then
  known_ext4_regression_applicable=NO
  if dpkg --compare-versions "$running_kernel_version" eq 6.1.192-1; then
    known_ext4_regression_applicable=YES
  fi
fi
log "known_ext4_regression_applicable=$known_ext4_regression_applicable"

if [[ "$running_kernel" != "$newest_kernel" ]] \
  || dpkg --compare-versions "$running_kernel_version" lt "$MIN_FIXED_KERNEL_PACKAGE"; then
  if [[ ! -r /boot/grub/grub.cfg ]] \
    || ! grep -Fq "vmlinuz-$newest_kernel" /boot/grub/grub.cfg; then
    command -v update-grub >/dev/null || die "update-grub is unavailable"
    update-grub
  fi
  grep -Fq "vmlinuz-$newest_kernel" /boot/grub/grub.cfg \
    || die "bootloader does not contain the installed security kernel"

  if [[ "$candidate" == true ]]; then
    install -d -o root -g root -m 0700 "$STATE_DIR/candidate"
    persisted_artifact="$STATE_DIR/candidate/$(basename "$candidate_artifact")"
    persisted_checksum="$STATE_DIR/candidate/$(basename "$candidate_checksum")"
    if [[ "$(readlink -f "$candidate_artifact")" != "$persisted_artifact" ]]; then
      install -o root -g root -m 0600 "$candidate_artifact" "$persisted_artifact"
    fi
    if [[ "$(readlink -f "$candidate_checksum")" != "$persisted_checksum" ]]; then
      install -o root -g root -m 0600 "$candidate_checksum" "$persisted_checksum"
    fi
    candidate_artifact=$persisted_artifact
    candidate_checksum=$persisted_checksum
  fi
  write_resume_state
  log "a fixed installed kernel must be booted before application installation"
  log "installed_kernel=$newest_kernel running_kernel=$running_kernel"
  log "reboot_required=YES"
  if [[ "$auto_reboot" == true ]]; then
    install_resume_unit
    log "auto_reboot=REQUESTED"
    log "automatic resume unit installed; rebooting now"
    sync
    systemctl reboot
    exit 0
  fi
  die "reboot into $newest_kernel and rerun the same installer command"
fi
dpkg --compare-versions "$running_kernel_version" ge "$MIN_FIXED_KERNEL_PACKAGE" \
  || die "refusing a running kernel below the known fixed baseline"
[[ "$running_kernel_version" != 6.1.192-1 ]] \
  || die "refusing known vulnerable Debian kernel package 6.1.192-1"
if [[ "$resume" == true ]]; then
  log "post-reboot kernel validation passed"
  log "auto_resume=PASS"
else
  log "auto_resume=NOT_REQUIRED"
fi
log "reboot_required=NO"
log "kernel_after=$running_kernel"
log "kernel_package_after=$running_kernel_version"
log "known_ext4_regression_applicable=$known_ext4_regression_applicable"
log "ext4_regression_gate=PASS"
while IFS= read -r installed_kernel; do
  [[ -n "$installed_kernel" ]] && log "installed_kernel_after=$installed_kernel"
done < <(dpkg-query -W -f='${db:Status-Abbrev} ${Package}=${Version}\n' \
  'linux-image-*' 2>/dev/null \
  | awk '$1 ~ /^ii/ && $2 ~ /^linux-image-([0-9].*)?((cloud-)?amd64)(=|$)/ {print $2}')

stage "resolve and verify release"
work_dir=$(mktemp -d /var/tmp/dx-glxt-install.XXXXXX)
if [[ "$candidate" == true ]]; then
  cp "$candidate_artifact" "$work_dir/"
  cp "$candidate_checksum" "$work_dir/"
  archive="$work_dir/$(basename "$candidate_artifact")"
  checksum="$work_dir/$(basename "$candidate_checksum")"
  resolved_tag=${expected_ref#refs/tags/}
else
  artifact_name="dx-glxt-${selected_release_version}-linux-amd64.tar.gz"
  archive_url=$(jq -er --arg name "$artifact_name" \
    '.assets[] | select(.name == $name) | .browser_download_url' <<<"$release_json")
  checksum_url=$(jq -er --arg name "$artifact_name.sha256" \
    '.assets[] | select(.name == $name) | .browser_download_url' <<<"$release_json")
  archive="$work_dir/$artifact_name"
  checksum="$work_dir/$artifact_name.sha256"
  curl --proto '=https' --tlsv1.2 -fL "$archive_url" -o "$archive"
  curl --proto '=https' --tlsv1.2 -fL "$checksum_url" -o "$checksum"

fi

[[ "$expected_commit" =~ ^[0-9a-f]{40}$ ]] || die "invalid expected source commit"
expected_archive_name=$(awk 'NF == 2 {sub(/^\*/, "", $2); print $2}' "$checksum")
[[ "$expected_archive_name" == "$(basename "$archive")" ]] \
  || die "detached checksum names a different artifact"
(cd "$work_dir" && sha256sum -c "$(basename "$checksum")")
log "attestation_source=github_public_api"
verify_public_attestation "$archive" "$work_dir"

if tar -tzf "$archive" | grep -Eq '(^/|(^|/)\.\.(/|$))'; then
  die "artifact contains an unsafe path"
fi
tar -xzf "$archive" -C "$work_dir"
artifact_root=$(find "$work_dir" -mindepth 1 -maxdepth 1 -type d -name 'dx-glxt-v*-linux-amd64' -print -quit)
[[ -n "$artifact_root" ]] || die "artifact root directory was not found"
"$artifact_root/install/verify-artifact.sh" "$artifact_root"

python3 - "$artifact_root" "$expected_commit" "$expected_ref" <<'PY'
import json
import sys
from pathlib import Path

root = Path(sys.argv[1])
expected_commit = sys.argv[2]
expected_ref = sys.argv[3]
manifest = json.loads((root / "manifest.json").read_text(encoding="utf-8"))
build = dict(
    line.split("=", 1)
    for line in (root / "BUILD_INFO").read_text(encoding="utf-8").splitlines()
    if "=" in line
)
if manifest["git_commit"] != expected_commit or build.get("git_commit") != expected_commit:
    raise SystemExit("artifact source commit does not match attestation expectation")
tag = expected_ref.removeprefix("refs/tags/")
if build.get("git_tag") != tag or manifest["git_tag"] != tag:
    raise SystemExit("artifact source tag does not match attestation expectation")
for sbom in manifest.get("sbom", []):
    if not (root / sbom).is_file():
        raise SystemExit(f"missing SBOM: {sbom}")
if not manifest.get("wheelhouse"):
    raise SystemExit("wheelhouse manifest is empty")
print(f"verified_version={manifest['version']}")
PY

resolved_version=$(jq -er '.version' "$artifact_root/manifest.json")
if [[ "$candidate" != true ]]; then
  [[ "v$resolved_version" == "$selected_release_version" ]] \
    || die "artifact version does not match release tag"
fi

stage "runtime and service installation"
apt-get install -y --no-install-recommends caddy
install -o root -g root -m 0600 \
  "$artifact_root/config/lineatlas.env.example" /etc/lineatlas.env
"$artifact_root/install/install-units.sh" "$artifact_root"
"$artifact_root/install/deploy-release.sh" "$artifact_root"

stage "Caddy HTTPS configuration"
install -d -o root -g root -m 0755 /etc/caddy/conf.d
if [[ -e "$CADDY_SNIPPET" ]]; then
  die "refusing to overwrite existing Caddy snippet: $CADDY_SNIPPET"
fi
cat > "$CADDY_SNIPPET" <<EOF
$domain {
    tls {
        ca $acme_directory
    }

    encode zstd gzip
    reverse_proxy 127.0.0.1:8765

    header {
        Strict-Transport-Security "max-age=31536000; includeSubDomains"
        X-Content-Type-Options "nosniff"
        X-Frame-Options "DENY"
        Referrer-Policy "same-origin"
        -Server
    }
}
EOF
chmod 0644 "$CADDY_SNIPPET"
grep -Fqx "$CADDY_IMPORT" /etc/caddy/Caddyfile \
  || printf '\n%s\n' "$CADDY_IMPORT" >> /etc/caddy/Caddyfile
caddy validate --config /etc/caddy/Caddyfile
systemctl enable caddy.service
systemctl reload-or-restart caddy.service

stage "final health and policy checks"
"$artifact_root/install/health-check.sh" \
  http://127.0.0.1:8765/api/health "$resolved_version"
public_health=false
public_curl_args=(--proto '=https' --tlsv1.2 -fsS)
if [[ "$acme_environment" == staging ]]; then
  public_curl_args+=(--insecure)
  log "staging_certificate_trust_bypass=installer_health_check_only"
fi
for _ in $(seq 1 60); do
  if payload=$(curl "${public_curl_args[@]}" \
    "https://$domain/api/health" 2>/dev/null) \
    && jq -e --arg version "$resolved_version" \
      '.status == "ok" and .version == $version' <<<"$payload" >/dev/null; then
    public_health=true
    break
  fi
  sleep 2
done
[[ "$public_health" == true ]] || die "public HTTPS health check did not pass"

timer_enabled=$(systemctl is-enabled lineatlas-backup.timer 2>/dev/null || true)
timer_active=$(systemctl is-active lineatlas-backup.timer 2>/dev/null || true)
[[ "$timer_enabled" != enabled && "$timer_active" != active ]] \
  || die "scheduled DX-GLXT backup timer must be disabled"
systemctl list-timers --all --no-legend --no-pager \
  | grep -q 'lineatlas-backup' \
  && die "a scheduled DX-GLXT backup run is still present"

cat > "$COMPLETION_FILE" <<EOF
DOMAIN=$domain
ACME_ENVIRONMENT=$acme_environment
ACME_DIRECTORY=$acme_directory
RELEASE=v$resolved_version
SOURCE_COMMIT=$expected_commit
SOURCE_REF=$expected_ref
RUNNING_KERNEL=$running_kernel
RUNNING_KERNEL_PACKAGE=$running_kernel_version
EXT4_REGRESSION_GATE=PASS
KNOWN_EXT4_REGRESSION_APPLICABLE=$known_ext4_regression_applicable
AUTO_RESUME=$(if [[ "$resume" == true ]]; then echo PASS; else echo NOT_REQUIRED; fi)
STAGE=complete
EOF
chmod 0600 "$COMPLETION_FILE"
remove_resume_assets

log "INSTALLATION COMPLETE"
log "version=v$resolved_version"
log "url=https://$domain"
log "acme_environment=$acme_environment"
log "acme_directory=$acme_directory"
log "lineatlas_service=$(systemctl is-active lineatlas.service)"
log "caddy_service=$(systemctl is-active caddy.service)"
log "scheduled_backup_timer=absent_or_disabled"
log "open the URL to create the first administrator through the setup page"
