#!/usr/bin/env bash
set -euo pipefail

[[ ${EUID:-$(id -u)} -eq 0 ]] || { echo "run as root" >&2; exit 1; }
artifact_root=${1:-$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)}
env_file=${LINEATLAS_ENV_FILE:-/etc/lineatlas.env}
[[ -f "$env_file" ]] || {
  echo "create the protected environment file before installing units: $env_file" >&2
  exit 1
}
mode=$(stat -c '%a' "$env_file")
[[ "$mode" == 600 || "$mode" == 640 ]] || {
  echo "environment file must be mode 0600 or 0640" >&2
  exit 1
}

if ! getent passwd lineatlas >/dev/null; then
  useradd --system --home-dir /var/lib/lineatlas --shell /usr/sbin/nologin lineatlas
fi
install -d -o lineatlas -g lineatlas -m 0700 /var/lib/lineatlas
install -d -o lineatlas -g lineatlas -m 0700 /var/lib/lineatlas/backups
install -d -o root -g root -m 0755 /opt/lineatlas /opt/lineatlas/releases
install -o root -g root -m 0644 "$artifact_root/config/lineatlas.service" /etc/systemd/system/lineatlas.service
install -o root -g root -m 0644 "$artifact_root/config/lineatlas-backup.service" /etc/systemd/system/lineatlas-backup.service
install -o root -g root -m 0644 "$artifact_root/config/lineatlas-backup.timer" /etc/systemd/system/lineatlas-backup.timer
systemctl daemon-reload
systemctl enable lineatlas.service lineatlas-backup.timer
