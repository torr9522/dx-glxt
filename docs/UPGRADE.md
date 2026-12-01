# Upgrade

## Before upgrade

1. Read release notes, migration source and rollback plan.
2. Verify current Commit/Tag, clean source and actual database schema versions.
3. Check storage health, free space, D-state processes and I/O pressure.
4. Back up lineatlas.db and accounting.db independently with SQLite Backup API.
5. Run integrity/FK checks on the backups and preserve the accounting key recovery copy.
6. Preserve current source, environment manifest and dependency locks in a protected rollback directory.

## Stage

```bash
python3 -m venv .venv
.venv/bin/pip install -r backend/requirements-dev.txt
npm --prefix frontend ci
.venv/bin/pytest -q backend/tests
npm --prefix frontend run build
```

Test migrations on copies, including empty initialization and previous-version upgrade. Never test against live data.

For v1.3.0, the line database remains schema 7. Accounting schema 3 → 4 only adds nullable `resources.contact`; the migration is idempotent and does not rewrite existing resources. Verify a copy of the real schema-3 accounting database before deployment. A code-only rollback to v1.2.9 may retain schema 4 because the old ORM ignores the extra column; do not drop the column. Restoring a schema-3 backup is a separate, explicit data-loss decision and requires the matching Fernet key.

## Deploy

Install to a staging release directory, verify VERSION/Commit/build, stop only the app, switch atomically and restart. Migrations execute during FastAPI lifespan. Poll loopback health before opening user traffic.

## Post-upgrade

- Expected health version and HTTPS.
- Both schema versions and both integrity/FK checks.
- Login, line overview/manage/graph/IP identity, accounting views/CRUD/reminders/password and both backup areas.
- Desktop and mobile touch acceptance.
- No test residue, no new log errors, timer healthy.

## Failure

Do not continue through migration or I/O errors. Keep evidence and follow `ROLLBACK.md`. Database restoration is a separate destructive choice; code rollback alone is preferred when additive schema remains compatible.
