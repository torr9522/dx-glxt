# Backup and restore

## Boundaries

- Line system: `lineatlas.db`, schema 7; JSON export/snapshots and SQLite operational backup.
- Accounting system: `accounting.db`, schema 2; independent SQLite backup.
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

## Scheduled backup

`deploy/lineatlas-backup.timer` invokes `deploy/sqlite_backup.py`. The script requires both databases and the key, backs up both independently, validates both, creates/verifies key recovery and removes database backups older than 30 days. Retention must be reviewed against local policy.

## Restore drill

Perform drills on an isolated directory:

1. Record checksums and schema/counts.
2. Restore line and accounting backups to different paths.
3. Run both integrity/FK checks.
4. Start the app with isolated environment URLs.
5. Confirm line data is unchanged by accounting actions and vice versa.
6. Confirm accounting credentials decrypt with the recovery key.

Never use production data in public fixtures or CI.
