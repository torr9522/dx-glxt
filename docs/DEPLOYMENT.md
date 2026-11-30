# Deployment

## Reference topology

```mermaid
flowchart LR
    U[Browser] -->|HTTPS dx-glxt.example.com| C[Caddy]
    C -->|127.0.0.1:8765| F[Uvicorn / FastAPI]
    F --> S[Vue static dist]
    F --> L[(lineatlas.db)]
    F --> A[(accounting.db)]
    F --> K[accounting.key]
    T[systemd timer] --> B[sqlite_backup.py]
```

The application listens only on loopback. Caddy terminates TLS and adds HSTS, content-type, frame and referrer headers. The public template contains no real host information.

## Service model

`deploy/lineatlas.service` runs as a dedicated `lineatlas` user with `NoNewPrivileges`, private tmp, strict system protection and only the data directory writable. Uvicorn uses one worker because SQLite writes and in-process login-rate state are intentionally simple for this private deployment.

`deploy/lineatlas.env.example` documents data, backup, static and key paths. The installed `/etc/lineatlas.env` and generated keys are runtime assets, not source artifacts.

## Controlled release

1. Confirm authorized target, current Commit/Tag and service state.
2. Check filesystem free space, D-state processes, I/O pressure and current-boot storage errors. Stop if storage is unhealthy; do not reboot the host as a workaround.
3. Build and test in staging, never in the live source directory.
4. Create verified SQLite Backup API copies of both databases and preserve the matching Fernet key recovery copy.
5. Archive current source/env manifest to a protected rollback location.
6. Install pinned Python/npm dependencies and build frontend.
7. Stop only the application for the shortest switch window, atomically switch the staged release, then start it.
8. Poll localhost health, then HTTPS; if health does not stabilize, execute the pre-verified rollback.
9. Run desktop/mobile human acceptance and database integrity checks.

Do not modify DNS, Caddy, firewall or unrelated services during a normal application release.

## Health and logs

- Process: `systemctl is-active lineatlas`.
- Health: `GET /api/health` returns expected version.
- Proxy: HTTPS status and security headers.
- Logs: application journal contains no traceback/status 500 and must not contain credentials.
- Timer: active/enabled and latest oneshot successful.

## Permissions

- Data/backups/key: service-owned, no broad read access; key and backups mode 0600.
- Source/static: not writable by the service where possible.
- Environment: root/service readable only when it contains private settings.

The deployment guide describes architecture, not a universal copy/paste production command. Record every real target and checksum in a private deployment report, never in this public repository.
