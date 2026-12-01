# Current baseline

Updated: 2026-12-02 (Asia/Shanghai)

## Version and Git

- Application version candidate: v1.3.4.
- Planned Formal Annotated Tag: `release/v1.3.4` (created only after the v1.3.4 release gates pass).
- Previous Formal Annotated Tag: `release/v1.3.3`.
- v1.3.4 preserves runtime-service ownership for release-switch database backups and the Fernet recovery key, so the unprivileged scheduled backup remains operational.
- v1.3.3 removes stale SQLite WAL/SHM sidecars after stopping the application and before restoring verified database backups, preventing old WAL pages from replacing restored data.
- v1.3.2 fixes isolate the Task 02 E2E fixture from business data and replace deployment Gate v1 with the duration/progress-aware Gate v2 policy.
- CI Artifact architecture feature Tag: `feature/047-v131-ci-artifact-deployment`.
- CI frontend SBOM working-directory fix Tag: `fix/048-v131-frontend-sbom-cwd`.
- CI detached-checksum working-directory fix Tag: `fix/049-v131-artifact-checksum-cwd`.
- Supply-chain policy Tag: `security/050-v131-pinned-ci-provenance`.
- v1.3.0 independent task Tags: `feature/036`, `fix/037`, `security/038`, `fix/039`, `perf/040`, `qa/041`, `fix/042`, `fix/043`, `feature/044`, `feature/045` and `feature/046` with their full `-v130-*` names in Git.
- Previous formal release: `release/v1.2.9` at `408df8b7e92e1f59ff98729cc3a0104a3386bba8`.
- Local branch: `main`.
- Public repository: `https://github.com/torr9522/dx-glxt`.
- Visibility / default branch: Public / `main`.
- Release Commit is the Commit annotated by `release/v1.3.0`; resolve it with `git rev-list -n 1 release/v1.3.0` after checkout.
- Remote branches: only `main`.
- Only `main` is a publishable branch; feature and release markers are Annotated Tags, not remote branches.

The Commit ID changed because first-publication history cleanup replaced production identifiers and removed a private prototype. A verified offline Bundle and mapping are intentionally outside this public repository. Tag names/messages and development topology are preserved.

## Database

- Line database: independent `lineatlas.db`, schema 7.
- Accounting database: independent `accounting.db`, schema 4. The v1.3.0 deployment migrates schema 3 additively by adding nullable `resources.contact`.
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

GitHub Actions builds/tests Vue and Python dependencies, emits an attested immutable runtime Artifact, and production verifies and installs it offline. Runtime remains Vue static files → Caddy HTTPS → loopback Uvicorn/FastAPI → two SQLite databases. systemd manages the application and daily backup timer. Production does not contain the frontend build chain.

The Artifact contains a hash-locked CPython 3.11 wheelhouse, final `frontend/dist`, backend runtime source, install/health/rollback scripts, Manifest, detached archive digest and Python/frontend CycloneDX SBOMs. Runtime data and Fernet keys are always external.

## Verified v1.3.1 artifact gates

- Backend isolated hash-lock environment: 48 PASS.
- Frontend `npm ci`, TypeScript and Vite production build: PASS.
- Runtime lock: all direct/transitive versions pinned with hashes; test lock is separate.
- Wheelhouse: 22 wheels, no source distributions; `uvicorn[standard]` build extras removed from production.
- Debian 12 x86_64 / CPython 3.11 container offline install and import smoke test: PASS.
- Local Artifact internal hashes, detached SHA256 and final-path venv/shebang validation: PASS.
- Remote GitHub Actions, attestation and real-server installation remain required release gates until recorded as completed.

## Verified v1.3.0 local release status

The isolated local release checks recorded:

- Backend: 48 PASS; one upstream Starlette/anyio deprecation warning.
- Frontend TypeScript / production build: PASS; entry 132.17 kB raw / 50.32 kB gzip, largest on-demand chunk 419.47 kB, no 500 kB warning.
- Desktop Chromium 1440×900: PASS.
- Chrome mobile touch emulation 390×844: PASS. Real Android Chrome: NOT TESTED because no physical/cloud device was available.
- Expiry-boundary tests use the same `Asia/Shanghai` business date as production.
- Unified candidate regression: 22 PASS across desktop/mobile projects, with at least 654 interaction-site executions; line schema 7 and accounting schema 4 integrity checks were `ok`, foreign-key violations 0.
- Test residue: 0.
- `npm audit` and `pip-audit`: no known vulnerabilities in committed manifests at the local release gate. Remote Dependabot recalculation and GitHub Actions remain post-push gates.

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

- Real Android Chrome was not available; 390×844 Chrome mobile/touch emulation is not a real-device PASS. iOS Safari is outside the current release gate.
- Accounting has no external notifications, payment/order history, external sync or key-rotation UI. Renewal only rolls the resource's current effective period.
- Login rate limiting is in-process and intended for the current private deployment scale.
- No formal open-source license has been selected.
- The pre-fix GitHub baseline was 23 manifest-level alerts (12 high, 5 moderate, 6 low). Local audited manifests are clean; the current remote count must be queried after pushing the dependency commit and must not be inferred from local scans.

## Next recommendations

1. Add real Android Chrome acceptance when a physical or authorized cloud device is available.
2. Design tested Fernet key rotation before adding any rotation UI.
3. Consider renewal history only if an actual order/payment audit requirement emerges.
