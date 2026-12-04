# Security architecture

## Authentication and sessions

- Administrator password: `pwdlib` recommended Argon2id hash.
- Session token: random URL-safe value in HttpOnly Cookie; database stores only SHA-256.
- Cookie: Secure in production, SameSite=Strict, path `/`, finite max age.
- Session expiration checked server-side; logout deletes the row and Cookie.
- Login failures: in-process per-client 8 attempts/15 minutes limiter.

The limiter is not a distributed WAF; deployments exposed beyond a private audience should add proxy-level controls.

## CSRF and headers

Every mutation, restore and password reveal requires `X-CSRF-Token` compared with `secrets.compare_digest`. FastAPI/Caddy add HSTS (at TLS proxy), nosniff, DENY framing, same-origin referrer policy and remove server disclosure.

## Accounting credentials

- Fernet authenticated encryption from `cryptography`, no custom cipher.
- Key path comes from `LINEATLAS_ACCOUNTING_KEY_FILE`, created atomically with 0600.
- Ciphertext only in accounting.db; no plaintext/masked value in list API or search.
- Reveal is explicit, authenticated and CSRF protected.
- Key and recovery copy never enter Git or web static paths.
- Logs and frontend Console must not include password, key, Cookie or Session.

Fernet protects data at rest from a database-only disclosure. A process or OS user that can read both database and key can decrypt it; host permissions remain essential.

## Database and backup protection

Foreign keys and WAL are enabled per connection. Backups use SQLite Backup API, mode 0600, integrity/FK checks and separate line/accounting targets. Restoring accounting data requires the matching key.

## Dependency security maintenance

Runtime and test dependencies are explicitly pinned. A security maintenance task must correlate GitHub Dependabot alerts with the upstream advisory and changelog, determine whether the package is used at runtime, and select the smallest compatible version that clears every applicable patched-version threshold. Do not use `npm audit fix --force` or broad, unreviewed dependency upgrades to make an alert counter disappear.

The v1.3.0 audit raised `cryptography` to 50.0.0, `python-multipart` to 0.0.31 and the development-only `pytest` to 9.0.3. These are the highest minimum safe thresholds across the 12 unique advisories then reported (23 manifest-level alerts because runtime dependencies also appear through the development requirements file). An independent `pip-audit` also found the old FastAPI constraint resolved to vulnerable Starlette 0.41.3. FastAPI 0.133.0 is its first release with official Starlette 1.0+ support, so the audit pins FastAPI 0.133.0 and Starlette 1.3.1, the highest applicable minimum patched Starlette version.

The application uses Fernet rather than the cryptography APIs changed in 49/50; multipart parsing, authentication/session middleware and the complete backend suite are regression gates. Frontend production and development dependencies had zero `npm audit` findings at that audit point.

Run Python scanning from an isolated audit environment rather than adding the scanner to application dependencies:

```bash
python3 -m venv /tmp/dx-glxt-pip-audit
/tmp/dx-glxt-pip-audit/bin/pip install pip-audit
/tmp/dx-glxt-pip-audit/bin/pip-audit -r backend/requirements-dev.txt
npm --prefix frontend audit
```

GitHub can take time to recalculate Dependabot after a push. The local scanner, committed manifests, remote alert state and CI result must be reported separately rather than inferring one from another.

## Public repository boundary

Never commit:

- real domains, server/business IPs, topology or provider mappings;
- `.env`, private keys, Fernet key, tokens, Cookies or Sessions;
- SQLite files/WAL/backups, production JSON exports;
- browser storage state, Trace, HAR, screenshots or raw logs with private data.

Examples use `example.invalid`, `example.com` and RFC 5737 TEST-NET ranges. `.gitignore` is defense in depth, not a substitute for review and secret scanning.

Before public push scan current tree and all Git objects with Gitleaks (or equivalent mature scanner), inspect paths/messages/Annotated Tag messages and run a known-production-value denylist locally. Do not bypass GitHub Push Protection.

Historical infrastructure references never grant current operational authority. When the user reassigns a former DX-GLXT host or domain to another independent purpose, it leaves the DX-GLXT asset boundary immediately. DX-GLXT agents must not connect to, probe or modify it, and must not infer from that prohibition that the asset was cancelled or that its current DNS is stale.

## Artifact supply-chain boundary

The runtime archive is accepted only when three independent checks agree:

1. GitHub artifact attestation binds its digest to `torr9522/dx-glxt`, the
   exact workflow, source Commit/ref and a GitHub-hosted runner.
2. The detached SHA256 protects the transferred archive.
3. Embedded `SHA256SUMS` and `manifest.json` protect every runtime file, lock
   and wheel.

Runtime and test Python locks are separate. Production uses `--no-index`,
`--require-hashes` and `--only-binary`; it cannot silently fall back to PyPI or
native compilation. The archive and SBOM contain no `.env`, databases, keys,
host identities, cookies or sessions.

Workflow actions are pinned to full release Commit SHAs, and the Debian 12
CPython 3.11 smoke-test container is pinned by image digest. Version comments
remain beside the SHAs for review and automated maintenance.

## Vulnerability reporting

Follow root `SECURITY.md`. Do not publish exploit details or private data in an Issue. The repository currently does not publish a private email address.
