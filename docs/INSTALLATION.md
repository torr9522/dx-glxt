# Installation

This is a generic installation using the fictional host `dx-glxt.example.com`. Adapt paths deliberately; never paste production secrets into the repository.

## Requirements

- Linux host with Python 3.11+ and Node.js/npm compatible with the lock file.
- Caddy (or another TLS reverse proxy) and systemd for the provided templates.
- A dedicated service user with write access only to the data directory.

## Build application

```bash
git clone https://github.com/torr9522/dx-glxt.git /opt/lineatlas/app
cd /opt/lineatlas/app
python3 -m venv /opt/lineatlas/venv
/opt/lineatlas/venv/bin/pip install -r backend/requirements.txt
npm --prefix frontend ci
npm --prefix frontend run build
```

## Create runtime directories

```bash
sudo useradd --system --home /var/lib/lineatlas --shell /usr/sbin/nologin lineatlas
sudo install -d -o lineatlas -g lineatlas -m 0700 /var/lib/lineatlas
sudo install -d -o lineatlas -g lineatlas -m 0700 /var/lib/lineatlas/backups
```

Create `/etc/lineatlas.env` from `deploy/lineatlas.env.example`. Keep it root-owned and not world-readable. Do not pre-create or share the Fernet key; the application creates it with mode 0600 at the configured path.

## Install service and proxy

Review hard-coded paths in `deploy/lineatlas.service`, then:

```bash
sudo install -m 0644 deploy/lineatlas.service /etc/systemd/system/lineatlas.service
sudo systemctl daemon-reload
sudo systemctl enable --now lineatlas.service
```

Use `deploy/Caddyfile` as a template and replace only the fictional domain in the server's private Caddy configuration. Do not commit the real domain.

```bash
curl http://127.0.0.1:8765/api/health
```

After HTTPS works, create the first administrator in the browser. Keep `LINEATLAS_COOKIE_SECURE=true` in TLS deployments.

## Install timed backup

```bash
sudo install -m 0644 deploy/lineatlas-backup.service /etc/systemd/system/
sudo install -m 0644 deploy/lineatlas-backup.timer /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now lineatlas-backup.timer
```

Trigger the oneshot once and inspect both database backups and the key recovery copy before relying on the timer.

## Final checks

- `/api/health` reports v1.3.0.
- HTTPS login/setup works.
- `lineatlas.db` schema 7 and `accounting.db` schema 4.
- Both integrity checks are `ok`, both foreign key checks return zero rows.
- Data and key modes are restrictive; Caddy and application services are active.
- No DEMO data is loaded unless an administrator explicitly requests it.
