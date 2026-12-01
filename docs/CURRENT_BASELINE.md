# Current baseline

Updated: 2026-12-01 (Asia/Shanghai)

## Version and Git

- Application version: v1.2.9.
- Formal Annotated Tag: `release/v1.2.9`.
- Current Fix Commit: `efa7275` (business-date CI test alignment).
- Current Fix Tag: `fix/035-v129-accounting-business-date-test`.
- Previous Feature Commit/Tag: `feed9ee` / `feature/034-v128-accounting-fixed-rates` (fixed-rate automatic CNY estimates).
- Previous v1.2.7 Feature Tags: `feature/032-v127-accounting-resource-form` and `feature/033-v127-typography-system`.
- Previous v1.2.6 public release Commit: `720e30ee73ae077c1cc291405dabd1f2da50f0c7`.
- Local branch: `main`.
- Public repository: `https://github.com/torr9522/dx-glxt`.
- Visibility / default branch: Public / `main`.
- Release Commit is the Commit annotated by `release/v1.2.9`; resolve it with `git rev-list -n 1 release/v1.2.9` after checkout.
- Remote branches: only `main`.
- Only `main` is a publishable branch; feature and release markers are Annotated Tags, not remote branches.

The Commit ID changed because first-publication history cleanup replaced production identifiers and removed a private prototype. A verified offline Bundle and mapping are intentionally outside this public repository. Tag names/messages and development topology are preserved.

## Database

- Line database: independent `lineatlas.db`, schema 7.
- Accounting database: independent `accounting.db`, schema 4 on the v1.3.0 candidate; production remains schema 3 until the guarded release deployment.
- Accounting key: separate Fernet key file and recovery copy.
- No cross-database foreign keys or automatic synchronization.

## Completed capability

- Business-line-centered Route list, person projection, global search and fixed addition order.
- Ordered base steps, optional asset references, AI/full split modes, multiple outputs and automatic empty draft.
- Cytoscape relation graph, direct editing, touched-position preservation and light-blue palette.
- IP identity CRUD and hidden desktop/touch Tooltip.
- Grouped navigation and independent accounting Resource/Merchant system.
- Server/Merchant views, search, CRUD, due alerts and authenticated password reveal.
- Typed or calendar-selected purchase/expiry dates, seven fixed currencies and automatic fixed-rate estimated CNY.
- Fixed billing-cycle Select, soft calendar-month date assistance, transactional renewal and searchable free-form resource contact.
- Global Typography tokens for navigation, tables, forms, dialogs, auxiliary text and graph labels.
- Separate database migrations and backup/restore.

## Runtime architecture

Vue SPA → Caddy HTTPS → loopback Uvicorn/FastAPI → two SQLite databases. systemd manages application and daily backup timer. Public docs intentionally omit all actual production addresses and data.

## Verified v1.2.9 local release status

The isolated local release checks recorded:

- Backend: 45 PASS.
- Frontend type check / production build: PASS (existing large bundle warning).
- Desktop Chromium 1440×900: PASS.
- Mobile touch Chromium 390×844: PASS.
- Expiry-boundary tests use the same `Asia/Shanghai` business date as production.
- v1.2.9 release evidence: line schema 7 and accounting schema 3 integrity checks were ok; the v1.3.0 isolated candidate verifies line schema 7 and accounting schema 4 with zero foreign-key violations.
- Test residue: 0.
- Real iOS Safari: NOT TESTED.

The private deployment report is the source of truth for production backup, migration and real HTTPS acceptance. Public documentation intentionally excludes actual production addresses and data.

## First-publication preparation verification

- First-publication tree backend: 43 PASS, one known third-party deprecation warning.
- Frontend type check and production build: PASS; existing >500 kB bundle warning remains.
- Gitleaks on 51 public-history commits: 0 findings.
- Gitleaks on the publishable `git archive` tree: 0 findings.
- Known private-value scan across every Commit, Commit/Tag message and path: 0 findings.
- Forbidden database/key/session/evidence paths in the publishable tree: 0 after the environment template was renamed to `.env.example`.

The ignored local `evidence/` directory contains authenticated Playwright traces and is deliberately not publishable. A full local scan found generic-token signatures only inside those ignored traces; raw evidence remains private per retention policy.

## Public remote verification

- GitHub Actions CI on `b8da78a...`: backend success, frontend success.
- The first CI run failed honestly because one migration test referenced a private absolute fixture path. `fix/031-public-ci-migration-fixture` replaced it with a synthetic schema 2 database; the rerun passed all 43 tests.
- Fresh public clone: required source/docs/locks present, one remote branch, published Tags visible, forbidden private files 0, Gitleaks 0, dependency installation PASS, backend 43 PASS, frontend build PASS.
- Secret Scanning and Push Protection: enabled.
- Dependabot alerts and Dependency Graph/SBOM: enabled.
- Non-provider secret patterns and validity checks: requested but the repository API still reports disabled.
- Automatic Dependabot security updates/fixes: disabled after they created remote branches; alerts remain enabled and no dependency PR was merged.

The commit containing this paragraph is intentionally not self-referential; use `git rev-parse origin/main` for the exact current main object and compare it with the remote during handoff.

## Known limitations

- Real iOS Safari has not been tested on a physical device.
- Vite reports a main bundle larger than 500 kB; no runtime/build failure, but code splitting remains future work.
- Accounting has no external notifications, payments, automatic renewal, external sync or key-rotation UI.
- Login rate limiting is in-process and intended for the current private deployment scale.
- No formal open-source license has been selected.
- GitHub currently reports 23 open dependency alerts (12 high, 5 moderate, 6 low). They were not auto-upgraded because dependency upgrades were outside the first-publication scope; review them in a dedicated, tested dependency task.

## Next recommendations

1. Add physical iOS Safari acceptance when a device is available.
2. Evaluate Vite route/component chunking as a dedicated performance task.
3. Design tested Fernet key rotation before adding any rotation UI.
