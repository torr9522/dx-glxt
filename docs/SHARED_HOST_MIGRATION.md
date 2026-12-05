# Shared-host migration

This workflow is for a Debian 12 production host that already serves unrelated
applications. It is intentionally different from clean-host installation. All
examples use `app.example.invalid` and `127.0.0.1:8765`.

## Hard boundaries

- Do not run `install-dx-glxt.sh` on a shared host. It owns clean-host package,
  kernel, Caddy and reboot decisions that are outside a single application.
- Do not reimage the host, replace its ingress proxy, overwrite a main proxy
  configuration, change the global firewall or claim an occupied port.
- Do not install Node.js, npm, Playwright, build tools or source distributions.
  Deploy only the verified, attested Release Artifact and its binary wheelhouse.
- Do not upgrade the kernel or reboot as part of application deployment. A
  separately authorized maintenance window must baseline every existing site
  and service before and after any host-level maintenance.
- Change only DX-GLXT paths, its dedicated systemd unit and one independent
  proxy site. A failure must roll back DX-GLXT, not the whole shared host.

Stop before writing when an existing directory, user, unit, loopback port or
site name collides with the planned DX-GLXT assets and ownership is uncertain.

## Baseline the shared host

Before installing anything, record enough private evidence to compare the host
after migration without copying unrelated secrets:

1. Confirm host identity, OS, architecture, root filesystem and running kernel.
2. Record failed units, listening ports, firewall rules, disk/memory state and
   the active/enabled/PID/restart state of relevant services.
3. Identify the existing ingress software, version, main configuration and
   include structure. Hash every existing site file that must stay unchanged.
4. Record each existing site's real HTTP/TLS result, certificate identity and a
   minimal non-sensitive response fingerprint. A pre-existing non-200 response
   remains its comparison baseline; do not rewrite another application to make
   the result look healthy.
5. Confirm the proposed DX-GLXT loopback port is free and that `/opt/lineatlas`,
   `/var/lib/lineatlas`, `/etc/lineatlas.env`, `lineatlas.service` and the
   `lineatlas` user do not belong to another project.

Simulate any required package installation first. Permit only minimal runtime
prerequisites, no removals and no unrelated service restarts or upgrades.

## Verify and stage the Runtime

Resolve the formal `release/vX.Y.Z` tag and verify its Commit, detached SHA256,
GitHub Artifact Attestation, signer workflow, source ref, internal
`SHA256SUMS`, Manifest, BUILD_INFO, both SBOMs and binary-only wheelhouse. Never
build from `main` on the production host.

Use the standard independent paths:

```text
/opt/lineatlas/releases/vX.Y.Z/  immutable verified release
/opt/lineatlas/current           atomic release symlink
/opt/lineatlas/venv/             final-path offline venv
/var/lib/lineatlas/              databases, backups and Fernet key
/etc/lineatlas.env               mode 0600 host-specific environment
lineatlas.service                dedicated application unit
127.0.0.1:8765                   preferred private listener
```

Create the venv directly at its final path and install only from the Artifact
wheelhouse with `--no-index --require-hashes --only-binary=:all:`. Keep the
application stopped until verified production data and its matching Fernet key
are restored. Do not install or enable `lineatlas-backup.timer` or add cron.

## Prepare ingress without publishing

Use the existing proxy's supported include or site mechanism. For Caddy, create
one independent site block such as:

```caddyfile
app.example.invalid {
    reverse_proxy 127.0.0.1:8765
}
```

Do not replace the main Caddyfile or alter global ACME, admin, logging, listener
or TLS settings. Validate the complete prospective configuration before an
atomic site-file write. Prepare the configuration but do not load it until the
restored application passes loopback health.

For another ingress implementation, use its native independent-site mechanism.
Do not install a second proxy that competes for ports 80/443. If the existing
proxy cannot safely isolate a new site, stop the migration.

## Freeze, back up and transfer

Keep the source as the only write source until Runtime, ingress validation and
rollback preparation are complete. During the maintenance window:

1. Stop and disable only the source `lineatlas.service`; prove its loopback port
   and write process are gone.
2. Use `sqlite3.Connection.backup` through the bundled backup tool for both
   databases. Do not copy a live main file while ignoring WAL state.
3. Preserve `lineatlas.db`, `accounting.db` and the matching Fernet recovery key
   as one set. Verify schema, integrity, foreign keys, counts, business digests,
   permissions and key pairing before transfer.
4. Transfer through strict host-key-checked encrypted transport into an
   explicit root-only directory. Compare SHA256 before and after transfer.

If source data differs from an older disaster-recovery package, migrate the
newly frozen snapshot. Never overwrite newer production data with an otherwise
valid historical archive.

## Restore and cut over

Keep the target service stopped. Remove only the two target database files'
matching `-wal`/`-shm` sidecars, then install both databases and the paired key
with the documented owner and mode `0600`. Do not restore source proxy files,
certificates, host-specific environment or unrelated assets.

Before starting the service, verify schema 7/5, integrity `ok`, zero foreign-key
violations, source/target counts and business digests, Fernet pairing and any
non-empty ciphertext decryption without logging plaintext. Then:

1. Start and enable only `lineatlas.service`; verify it listens on loopback,
   reports the expected version and has no restart, migration, lock or Fernet
   errors.
2. Revalidate the complete proxy configuration, atomically install the one site
   file and perform a graceful reload. For Caddy use `systemctl reload caddy`,
   never `restart`; verify its MainPID did not change.
3. Validate trusted HTTPS, redirect, health, static assets, Console/Network and
   real headed-browser workflows.
4. Repeat the exact pre-migration checks for every existing site, service,
   listener, site-file hash and firewall rule. Unexplained shared-host changes
   fail the migration.
5. Confirm the source remains stopped/disabled, the target is the only write
   source, fixture residue is zero and scheduled backup remains
   disabled/inactive.

Run one post-migration manual dual-database backup and verify the recovery key.
Retain the frozen source as a rollback host for an observation period; migration
success alone is not authorization to erase or cancel it.

## Application-only rollback

Rollback must remain scoped to DX-GLXT:

1. Stop target `lineatlas.service`.
2. Remove or disable only the new DX-GLXT site file.
3. Validate the complete proxy configuration and gracefully reload it.
4. Prove all pre-existing sites returned to their recorded baseline.
5. Restore the source's matching Runtime/database/key set, then start and enable
   its application service.
6. Change DNS only with separate, explicit DNS authorization, and keep exactly
   one writable application instance throughout.

Never restore the whole shared server to roll back this application. See
[Deployment](DEPLOYMENT.md), [Installation](INSTALLATION.md), [Backup and
restore](BACKUP_RESTORE.md), [Rollback](ROLLBACK.md) and
[Security](SECURITY.md) for the underlying contracts.
