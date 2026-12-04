# Upgrade

## Before upgrade

1. Resolve the Annotated release Tag and compare its Commit with the attested
   artifact.
2. Verify storage, package-manager state, free space, PSI and D-state.
3. Create and validate independent SQLite Backup API copies of both databases.
4. Preserve the active Fernet key and verified recovery copy with mode 0600.
5. Record current artifact, runtime lock, `current` target and service files.

## Build and stage

GitHub Actions—not the production server—runs tests, `npm ci`, type checking,
Vite build, wheel download, Debian 12 offline-install smoke test, SBOM creation,
packaging and attestation. A failure in any gate prevents a deployable artifact.

On production, verify the archive and provenance, extract it, and run:

```bash
sudo extracted/install/deploy-release.sh extracted
```

The script creates no temporary venv and does not access npm or PyPI. It
installs from the bundled wheelhouse, creates an immutable release directory,
backs up live databases when replacing an active release, switches `current`
and checks the exact health version.

## Database compatibility

The line database remains schema 7. Accounting schema 5 additively extends
schema 4 with nullable `resources.compute_spec`, `disk_spec`,
`server_location` and `traffic_spec`. Existing rows remain NULL and no
credential, amount, date or Merchant data is rewritten. Test the schema 4→5
migration on an isolated copy before the live switch and verify record counts,
ciphertext continuity, integrity, foreign keys and decryption.

For the production rollback contract, v1.2.9 code is paired with the preserved
schema-3 accounting backup. Do not treat a code-only downgrade over schema 5 as
the standard rollback, even though the added nullable column may be tolerated.

## Post-upgrade

Verify localhost and HTTPS health, line schema 7, accounting schema 5, both
integrity/FK checks, login, line/search/graph/IP features, accounting CRUD,
renewal/contact/reminders and password reveal. Confirm that no DX-GLXT backup
timer is enabled or active, create an on-demand dual-database/key backup and
complete an isolated restore drill. Report desktop Chrome and Android Chrome
separately; emulation is not a real-device PASS.

Do not retry through migration, storage or integrity failures. Preserve the
evidence and use the exact previous artifact plus its matching database/key
set.
