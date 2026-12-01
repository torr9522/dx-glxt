# Deployment

## CI Build → production run

```mermaid
flowchart LR
    T[Git Commit / Annotated Tag] --> A[GitHub Actions]
    A --> F[npm ci + type check + Vite build]
    A --> B[backend tests + hash locks]
    B --> W[binary-only CPython 3.11 wheelhouse]
    F --> R[immutable runtime artifact]
    W --> R
    R --> S[SHA256 + SBOM + attestation]
    S --> P[production: verify + offline install]
    P --> U[loopback Uvicorn]
    U --> C[Caddy HTTPS]
```

The production host never runs npm, Vite, TypeScript, Playwright or a native
compiler. It receives final static files and a complete wheelhouse.

## Artifact contract

The archive contains:

- `backend/`: runtime application source only.
- `frontend/dist/`: final static files, no `node_modules` or source maps.
- `wheelhouse/`: CPython 3.11 Linux x86_64 wheels only.
- `requirements-runtime.lock`: every direct/transitive version and accepted
  file hash.
- `install/`: preflight, verification, offline install, deployment, health and
  explicit rollback tools.
- `manifest.json`, `BUILD_INFO`, `SHA256SUMS` and separate Python/frontend
  CycloneDX SBOMs.

The archive digest is necessarily detached: embedding its own archive digest
would be self-referential. `manifest.json` records the source identity and
runtime-lock/wheel hashes; the adjacent `.sha256` records the archive digest;
GitHub artifact attestation binds that digest to the workflow and Commit.

## Release directories

```text
/opt/lineatlas/releases/vX.Y.Z/  immutable extracted release
/opt/lineatlas/current           atomic symlink to one release
/opt/lineatlas/venv/             one stable, final-path runtime venv
/var/lib/lineatlas/              databases, backups and Fernet key
/etc/lineatlas.env               protected runtime configuration
```

Databases and keys never live in a release directory and never switch with a
source symlink.

## Controlled release

1. Verify target identity, package-manager reliability and storage health.
2. Verify the detached SHA256 and GitHub provenance before extraction.
3. Run the embedded content/wheel/manifest verification.
4. Back up both databases with SQLite Backup API and preserve the matching key.
5. Install locked wheels offline into the final-path venv.
6. Copy to a new immutable version directory.
7. Stop only `lineatlas.service`, atomically switch `current`, then restart.
8. Poll loopback health and HTTPS; validate schemas and encrypted credentials.
9. Keep the prior artifact and its matching pre-migration database/key set.

Both release and rollback tools allow a bounded Uvicorn startup window before
declaring health failure. A single immediate connection refusal after
`systemctl start` is not sufficient evidence of a failed rollback; exhausting
the bounded health loop is.

Stop before any write if the same storage D-state persists, jbd2 enters
D-state, I/O full PSI approaches 10% and remains elevated, or EXT4/block
errors appear. Do not reboot or weaken fsync to force a deployment through.

## Service model

The dedicated service user can write only `/var/lib/lineatlas`. Uvicorn uses
one worker and listens on loopback. Caddy terminates TLS. The daily systemd
timer uses SQLite Backup API for each database independently.
