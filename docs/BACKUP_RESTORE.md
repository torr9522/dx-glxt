# Backup and restore

## Boundaries

- Line system: `lineatlas.db`, schema 7; JSON export/snapshots and SQLite operational backup.
- Accounting system: `accounting.db`, schema 5; independent SQLite backup.
- Credential key: separate file required to decrypt accounting passwords.

The two database backups are not interchangeable and must remain separately selectable.

## SQLite Backup API

Both `accounting_backup.py` and `deploy/sqlite_backup.py` use `sqlite3.Connection.backup`, which reads a consistent live database including WAL state. A plain `cp` of a live database is not the sole accepted backup.

After each backup:

```sql
PRAGMA integrity_check;
PRAGMA foreign_key_check;
```

Expected results are `ok` and zero rows. Backup files receive mode 0600.

## Line JSON backup

`GET /api/backup/export` exports the compatibility `lineatlas.v1` structure. The UI can create/list/restore server-side snapshots and import with replace/merge modes. It covers line business data, not Merchant/Resource or the Fernet key.

## Accounting backup

`POST /api/accounting/backup/create` creates `accounting-db-<timestamp>-<label>.sqlite3`, validates it and ensures a matching `accounting-key-recovery.key`. If an existing recovery key differs from the active key, backup fails loudly.

Restore validates the basename/prefix/suffix, creates a `before-restore` accounting backup, disposes the accounting Engine and writes only accounting.db.

## Manual operational backup

DX-GLXT does not install, enable or run a scheduled backup timer by default.
Backups are operator-initiated through the UI/API or the bundled
`deploy/sqlite_backup.py` tool. The script requires both databases and the key,
backs up both independently, validates both, creates/verifies the key recovery
copy and removes database backups older than 30 days when it is invoked.
Retention must be reviewed before each operational use.

When an operator or release switch invokes the script as root, generated
backups and the recovery key are explicitly assigned the same owner/group as
their source database or active key. Every migration or restore window must
preserve the two database snapshots and their matching Fernet recovery key as
one recorded recovery set. No cron job, automatic upload, daily, weekly or
monthly backup is part of the default deployment.

## Restore drill

Perform drills on an isolated directory:

1. Record checksums and schema/counts.
2. Restore line and accounting backups to different paths.
3. Run both integrity/FK checks.
4. Start the app with isolated environment URLs.
5. Confirm line data is unchanged by accounting actions and vice versa.
6. Confirm accounting credentials decrypt with the recovery key.

Never use production data in public fixtures or CI.

For a migration onto a server that already hosts unrelated applications, pair
this database/key procedure with [Shared-host migration](SHARED_HOST_MIGRATION.md).
The backup never owns the target host's proxy configuration, hostname,
certificate assets or other services; restoring business data must not replace
them.

The v1.3.14 release gate completed this workflow on an isolated native Debian
12 host using one maintenance-window package containing both SQLite snapshots
and the matching Fernet key. Schema 7/5, row counts, integrity, foreign keys and
both business digests matched before and after reboot. Headed Chrome acceptance
used temporary isolated credentials; the original snapshots were restored
again afterward, fixture residue was zero, and the application and public proxy
were disabled and stopped. This was a recovery rehearsal, not a production
cutover.

## Artifact-era rollback pairing

Each production cutover records the Artifact version/Commit and checksums of
both pre-cutover database backups plus the Fernet recovery key. The database
files are never embedded in or stored below an immutable release directory.

For v1.2.9 rollback, restore its preserved schema-3 accounting database and
matching key together with the v1.2.9 release. For v1.3.0 through v1.3.4,
restore the matching schema-4 database. Releases using schema 5 must keep the
four nullable server-configuration columns with the accounting backup; never
replace a schema-5 database with an unverified older snapshot.
Do not perform the standard rollback by switching only source while retaining
an unreviewed database version. Always preserve a forward-recovery copy before
restoring an older snapshot.
