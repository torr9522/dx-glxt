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

On a server that already hosts unrelated applications, the clean-host installer
is out of scope. Preserve the existing ingress, services, listeners and
firewall; use the pre/post baselines, isolated Runtime paths, graceful proxy
reload and application-only rollback in [Shared-host migration](SHARED_HOST_MIGRATION.md).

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

Deployment uses Gate v2. A snapshot with at most two D-state tasks, a brief
jbd2 D-state, or a short I/O full PSI spike above 10% is recorded as transient
pressure when commands and disk counters keep progressing; it does not fail a
deployment by itself. Pause the next write stage and collect stacks when jbd2
remains in D-state for 30 seconds, three D-state tasks persist for 30 seconds,
or I/O full PSI avg10 remains at least 25% for 30 seconds. Continue only after
the warning fully recovers and no hard signature exists.

Immediately stop new writes for a kernel BUG/Oops/panic/NULL dereference,
`ext4_mb_load_buddy_gfp`, an EXT4 journal abort, a read-only root remount,
Buffer I/O or block timeout/reset/error, incomplete dpkg state, or filesystem
inconsistency. Also hard-stop when jbd2 or an apt/dpkg write has no disk
progress for 90 seconds, five D-state tasks persist for 60 seconds, or I/O full
PSI avg10 remains at least 60% for 60 seconds. Never kill a D-state task,
weaken fsync, or force a reboot merely to continue deployment.

## Service model

The dedicated service user can write only `/var/lib/lineatlas`. Uvicorn uses
one worker and listens on loopback. Caddy terminates TLS. DX-GLXT installs no
scheduled backup timer by default. Operators invoke the UI/API or bundled
manual tool when a consistent dual-database backup is required, and preserve
the matching Fernet recovery key with that backup set.
