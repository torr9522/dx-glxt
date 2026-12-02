# Rollback

## Required rollback set

A rollback unit is not code alone. Preserve together:

- prior release artifact, manifest, detached SHA256 and source Commit/Tag;
- the runtime lock and wheelhouse inside that artifact;
- line and accounting SQLite Backup API copies from the same cutover window;
- the Fernet key/recovery copy that decrypts the accounting ciphertext;
- environment and systemd/Caddy configuration snapshots.

v1.2.9 is paired with accounting schema 3 and v1.3.0 through v1.3.4 are paired
with schema 4. A schema-5 release must preserve its matching schema-5 database
backup. The supported emergency downgrade restores the matching database set;
it does not merely switch code and leave an unreviewed schema behind.

## Controlled rollback

`install/rollback.sh` intentionally requires four explicit arguments: target
release, line database backup, accounting database backup and key backup. It
verifies the artifact and both databases, reinstalls that artifact's wheels
offline into the stable final-path venv, stops only the application, restores
the selected assets, switches `current`, starts the service and checks the
expected version. After the service stops, it removes only the two databases'
`-wal` and `-shm` sidecars before copying the selected main database files.
Retaining sidecars from the previous live database can replay stale pages over
the restored backup and is therefore prohibited.

Restoring a backup discards later writes. First preserve the failed/newer live
databases as forensic forward-recovery copies. Never infer permission to
discard those writes.

## Database and key rules

- Never restore a line backup to `accounting.db` or vice versa.
- `integrity_check` must be `ok`; `foreign_key_check` must return zero rows.
- Do not generate a replacement Fernet key when restoring historical
  ciphertext.
- Verify a known credential decrypts without logging or displaying its value.
- Keep databases outside immutable release directories.

## Former server recovery

If a previous host remains the authorized fallback, start only its DX-GLXT
application and timer using the recorded commands. Do not modify its Caddy,
other sites, databases or backups. Reopening the old host and the new host for
simultaneous writes is prohibited.
