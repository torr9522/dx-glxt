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

## Public repository boundary

Never commit:

- real domains, server/business IPs, topology or provider mappings;
- `.env`, private keys, Fernet key, tokens, Cookies or Sessions;
- SQLite files/WAL/backups, production JSON exports;
- browser storage state, Trace, HAR, screenshots or raw logs with private data.

Examples use `example.invalid`, `example.com` and RFC 5737 TEST-NET ranges. `.gitignore` is defense in depth, not a substitute for review and secret scanning.

Before public push scan current tree and all Git objects with Gitleaks (or equivalent mature scanner), inspect paths/messages/Annotated Tag messages and run a known-production-value denylist locally. Do not bypass GitHub Push Protection.

## Vulnerability reporting

Follow root `SECURITY.md`. Do not publish exploit details or private data in an Issue. The repository currently does not publish a private email address.
