# Rollback

## Code rollback

Prefer switching to the preserved previous release directory and environment manifest, then restart only the application and verify health/login. Current line migrations are designed additively; older code may ignore newer tables/columns, but confirm the specific release notes first.

## Line database recovery

1. Stop the application.
2. Preserve the current line database with SQLite Backup API as a forensic/forward-recovery copy.
3. Select a verified `lineatlas.db` backup from the intended timestamp.
4. Dispose/close application connections and restore only to the line database path.
5. Run integrity/FK/schema checks before restart.

Restoring an older database discards later writes. Never do it automatically just because code rollback is needed.

## Accounting recovery

Use only an `accounting-db-*.sqlite3` backup. Verify the active/recovery Fernet key matches the ciphertext lineage, preserve the current accounting database, restore, then test a known credential reveal through the authenticated UI.

Never restore a line backup into accounting.db or an accounting backup into lineatlas.db.

Accounting schema 4 only adds nullable `resources.contact`. The v1.2.9/schema-3 code path ignores the extra column, so a code-only rollback may retain the schema-4 database after integrity/FK verification. Do not drop the column during rollback. Restore a pre-migration accounting backup only as an explicit data-loss decision, after preserving the newer database and matching Fernet key.

## Key recovery

The accounting key is not derivable from the database. Restore the protected `accounting-key-recovery.key` to the configured key path with owner `lineatlas:lineatlas` and mode 0600. A wrong/new key makes existing passwords undecryptable; do not overwrite a valid key speculatively.

## Service recovery

After source/data/key are internally consistent, start the app, poll localhost health, validate HTTPS, login, both systems and timer. Record exact assets/checksums and any intentionally lost time range in a private incident report.
