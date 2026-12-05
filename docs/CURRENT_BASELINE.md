# Current baseline

Updated: 2026-12-05 (Asia/Shanghai)

## Version and Git

- Current production release: v1.3.14 / `release/v1.3.14`, Release Commit `ff87b0782f511e08be105ecf98087699ff8f65d3`.
- The attested v1.3.14 Artifact passed two consecutive clean Debian 12 installations, production deployment gates, v1.3.14 -> v1.3.11 -> v1.3.14 rollback/forward and an isolated disaster-recovery rehearsal.
- v1.3.14 stable-resume fix Tag: `fix/103-v1314-stable-release-resume`.
- v1.3.13 stream-entry fix Tag: `fix/102-v1313-stream-installer-persistence`.
- v1.3.12 task Tags: `feature/091-v1312-manual-backup-only`, `feature/092-v1312-one-click-installer`, `feature/093-v1312-kernel-reboot-resume`, `test/096-v1312-installer-state-machine`, `fix/097-v1312-security-repository-bootstrap`, `fix/098-v1312-public-attestation-bundle`, `fix/099-v1312-runtime-venv-permissions`, `feature/100-v1312-acme-environment-selection` and `fix/101-v1312-ext4-regression-classification`.
- v1.3.11 is the production Runtime that actually ran immediately before v1.3.14 and remains the verified rollback baseline.
- v1.3.13 is the immediately preceding formal Release Tag, but its clean-install resume validation failed before application/Caddy/ACME installation, so it was never deployed to production.
- v1.3.12 is also a historical formal Release; its first formal clean-install exposed the streamed-entry persistence defect before application installation, so it did not become the final production Runtime.
- v1.3.10 is an earlier historical production release. Its historical Artifact and acceptance evidence remain valid but do not describe either the current Runtime or its immediate predecessor.
- v1.3.11 runtime fix Tag: `fix/086-v1311-route-history-context`.
- v1.3.11 test-maintenance Tags: `test/084-v1310-legacy-isolation`, `test/085-v1310-v122-dedicated-runner`, `test/087-v1310-search-result-order` and `test/088-v1310-dual-create-cleanup`; they do not change runtime behavior.
- v1.3.10 independent task Tags: `fix/080-v1310-edit-context` and `feature/081-v1310-row-quick-edit`.
- v1.3.10 test-maintenance Tag: `test/082-v1310-edit-context-compat`; it changes historical tests only, not runtime behavior.
- v1.3.9 independent task Tags: `feature/073-v139-resource-amount-grid`, `feature/075-v139-merchant-first-form`, `feature/076-v139-currency-option-labels` and `feature/077-v139-merchant-combobox`.
- v1.3.9 test-maintenance Tags: `test/074-v139-resource-amount-compat` and `test/078-v139-amount-grid-compat`; these change historical tests only, not runtime behavior.
- v1.3.8 independent task Tags: `fix/065-v138-expiry-status-colors`, `feature/066-v138-expired-resource-view`, `feature/067-v138-merchant-first-column`, `feature/068-v138-resource-second-column` and `feature/070-v138-inline-address-copy`.
- v1.3.8 test-maintenance Tags: `test/069-v138-resource-empty-label` and `test/071-v138-expiry-mobile-navigation`; these change tests only, not runtime behavior.
- v1.3.7 independent graph-label Tag: `fix/063-v137-graph-label-lines`.
- v1.3.6 independent currency Tag: `feature/061-v136-fixed-rates-cad`.
- v1.3.5 independent task Tags: `feature/056-v135-server-config`, `feature/057-v135-resource-overview-links`, `fix/058-v135-resource-grid-alignment` and `feature/059-v135-route-card-rows`.
- The post-v1.3.4 test-only fixture isolation fix remains tagged `fix/054-v134-e2e-real-data-isolation`.
- v1.3.4 historically fixed ownership for root-invoked database backups and the Fernet recovery key; that ownership guarantee remains relevant to manual backups even though current default deployment no longer schedules them.
- v1.3.3 removes stale SQLite WAL/SHM sidecars after stopping the application and before restoring verified database backups, preventing old WAL pages from replacing restored data.
- v1.3.2 fixes isolate the Task 02 E2E fixture from business data and replace deployment Gate v1 with the duration/progress-aware Gate v2 policy.
- CI Artifact architecture feature Tag: `feature/047-v131-ci-artifact-deployment`.
- CI frontend SBOM working-directory fix Tag: `fix/048-v131-frontend-sbom-cwd`.
- CI detached-checksum working-directory fix Tag: `fix/049-v131-artifact-checksum-cwd`.
- Supply-chain policy Tag: `security/050-v131-pinned-ci-provenance`.
- v1.3.0 independent task Tags: `feature/036`, `fix/037`, `security/038`, `fix/039`, `perf/040`, `qa/041`, `fix/042`, `fix/043`, `feature/044`, `feature/045` and `feature/046` with their full `-v130-*` names in Git.
- Current runtime release: `release/v1.3.14`.
- Local branch: `main`.
- Public repository: `https://github.com/torr9522/dx-glxt`.
- Visibility / default branch: Public / `main`.
- Resolve any release Commit with `git rev-list -n 1 release/vX.Y.Z`; do not assume current `main` is byte-identical to the latest runtime release after test/documentation maintenance.
- Remote branches: only `main`.
- Only `main` is a publishable branch; feature and release markers are Annotated Tags, not remote branches.

Private infrastructure identities are maintained in the private handoff report, not this public repository. A historical DX-GLXT host or domain that the user has reassigned to another purpose is outside the DX-GLXT asset boundary: future DX-GLXT work must not connect to, probe, deploy to or modify it. That access prohibition does not by itself mean the host is cancelled, absent or erroneous.

The Commit ID changed because first-publication history cleanup replaced production identifiers and removed a private prototype. A verified offline Bundle and mapping are intentionally outside this public repository. Tag names/messages and development topology are preserved.

## Database

- Line database: independent `lineatlas.db`, schema 7.
- Accounting database: independent `accounting.db`, schema 5. The additive schema 4→5 migration adds nullable `resources.compute_spec`, `disk_spec`, `server_location` and `traffic_spec` without rewriting existing rows.
- Accounting key: separate Fernet key file and recovery copy.
- No cross-database foreign keys or automatic synchronization.

## Completed capability

- Business-line-centered Route list, person projection, global search and fixed addition order.
- Ordered base steps, optional asset references, AI/full split modes, multiple outputs and automatic empty draft.
- Cytoscape relation graph, direct editing, touched-position preservation and light-blue palette.
- Relation-graph addresses and ports use separate label lines; complete addresses do not wrap at dot boundaries, while the canvas keeps owner Tooltips without a duplicate information glyph.
- IP identity CRUD and hidden desktop/touch Tooltip.
- Grouped navigation and independent accounting Resource/Merchant system.
- Server/Merchant views, search, CRUD, due alerts and authenticated password reveal.
- Typed or calendar-selected purchase/expiry dates, eight fixed currencies and automatic fixed-rate estimated CNY.
- Fixed billing-cycle Select, soft calendar-month date assistance, transactional renewal and searchable free-form resource contact.
- Optional server configuration fields in resource create/edit/detail, with blank values stored as NULL.
- Authenticated resource overview account and safe renewal links; passwords and ciphertext remain excluded.
- Shared Shanghai-business-date expiry badges, a seven-day post-expiry grace period and mutually exclusive overview/expired derived views without database movement or scheduled jobs.
- Merchant/account first and Resource/address second in the shared resource-row layout, with an inline accessible exact-address copy control.
- Shared six-column Resource Grid with original amount/currency and stored estimated CNY; overview and expired scopes use the same implementation.
- Resource editor Merchant-first form order, localized currency labels with unchanged code values, and a bounded searchable Merchant Combobox with explicit creation intent.
- Resource edits preserve scope, search, grouping, expansion, stable row anchor and originating focus; shared rows expose an event-isolated quick edit action before renewal.
- Shared resource Grid tracks across header/data/actions and responsive vertical mobile cards.
- Independent route card rows with unchanged fields, ordering and interaction behavior.
- Global Typography tokens for navigation, tables, forms, dialogs, auxiliary text and graph labels.
- Browser Back from another route restores Route search, route/person view, local status filter and reachable scroll context while resetting temporary expansion state.
- Separate database migrations and backup/restore.

## Runtime architecture

GitHub Actions builds/tests Vue and Python dependencies, emits an attested immutable runtime Artifact, and production verifies and installs it offline. Runtime remains Vue static files → Caddy HTTPS → loopback Uvicorn/FastAPI → two SQLite databases. systemd manages the application; backup is operator-initiated through the UI/API or bundled manual tool, with no default timer. Production does not contain the frontend build chain.

The Artifact contains a hash-locked CPython 3.11 wheelhouse, final `frontend/dist`, backend runtime source, install/health/rollback scripts, Manifest, detached archive digest and Python/frontend CycloneDX SBOMs. Runtime data and Fernet keys are always external.

## Verified v1.3.14 release and recovery gates

- Formal Artifact `dx-glxt-v1.3.14-linux-amd64.tar.gz` has SHA256 `e2a13515740ef31e234182414c0fcd8a5b870ed4cf450fd2310bfd1ec49a3600`; its detached/internal hashes, Manifest/BUILD_INFO, dual CycloneDX SBOMs, 22 binary wheels, zero sdist and GitHub Artifact Attestation passed.
- The first formal v1.3.12 clean-install command exposed a stream-only defect before application installation: copying the still-open process-substitution `/dev/fd` produced a truncated resume script. No application assets, kernel update, certificate request or production change occurred, and that attempt is not counted as a clean install.
- `fix/102-v1313-stream-installer-persistence` makes stable mode persist only the separately downloaded Release installer after detached SHA256 and GitHub-hosted Artifact Attestation verification against the selected Annotated Tag and Commit.
- Formal v1.3.13 clean-install A then bootstrapped a minimal Debian host and installed and booted the fixed security kernel, but stable resume rejected the verified source Commit/ref loaded from root-owned state as candidate-only. It stopped before application, Caddy or ACME installation, is not counted as a clean install and made no production change.
- `fix/103-v1314-stable-release-resume` permits only stable resume state to carry a SHA40 source Commit and `refs/tags/release/vX.Y.Z`, while fresh stable invocations still reject source-identity injection and candidate artifact inputs remain candidate-only.
- The state-machine regression now completes both candidate and stable streamed-entry resume paths, requires byte-identical persistence, re-verifies installer/archive provenance and removes the temporary unit and state after success. Main and Tag CI, backend, frontend, binary-only wheelhouse and provenance passed before the v1.3.14 release commit.
- Formal clean-install A and B each started from newly reimaged minimal Debian 12 systems with the same immutable v1.3.14 Release. Each installed and booted the fixed Debian security kernel, resumed automatically after reboot, removed temporary resume state, completed native systemd/Caddy installation, passed schema/integrity checks and left the scheduled backup timer absent.
- Repeated cycles and clean-install A used ACME Staging. Clean-install B also passed first with Staging, then the retained host made the task's only Production ACME request and passed trusted TLS. No Staging failure silently fell back to Production.
- Production deployment used the attested v1.3.14 Artifact. Manual-only backup policy remained in force, business counts/digests and schemas 7/5 stayed unchanged, and rollback/forward returned production to v1.3.14.
- A maintenance-window SQLite Backup API snapshot preserved both databases and the matching Fernet key in one verified offline package. An isolated native host restored that package, matched schema, counts, integrity, foreign keys and both business digests, survived reboot and passed headed Chrome acceptance. Acceptance fixtures were removed by restoring the original snapshot again; the isolated application and Caddy were then disabled and stopped.

## Verified v1.3.12 candidate gates

- A native Debian 12 amd64 installer now verifies the selected repository, release tag and commit, detached/internal hashes, Manifest, BUILD_INFO, dual SBOMs, binary-only wheelhouse and GitHub-hosted Artifact Attestation before installation. It does not deploy containers or build application assets on the target host.
- New deployments are manual-backup-only: the API, UI and manual dual-database backup/restore tools remain, while no scheduled backup timer is installed or enabled.
- The kernel gate installs the current Debian security kernel, distinguishes the known `6.1.192-1` EXT4 regression from merely older packages, reboots when the fixed installed kernel is not running, resumes once through a root-only systemd unit and removes all temporary resume assets after success.
- The real clean-host candidate cycle started without curl, wget or CA certificates, booted the current fixed Debian kernel, automatically resumed, completed schema 7/5 initialization, native systemd/Caddy installation, Staging HTTPS, headed Chrome acceptance, safe idempotency refusal, zero-residue cleanup and a second reboot. Integrity and foreign-key checks passed; no scheduled backup was present.
- Repeated installation explicitly selected Let's Encrypt Staging. The test certificate subject matched the requested example host, its issuer was marked Staging, and the Caddy evidence contained zero Production ACME directory requests. Production ACME is never an automatic fallback.
- These are candidate gates, not production deployment facts. Formal v1.3.12 clean-install A/B, production deployment, rollback/forward and disaster-recovery evidence are recorded only after they occur.

## Verified v1.3.11 release gates

- Original broad-history evidence: 96 PASS, 4 FAIL, 11 conditional SKIP and 13 NOT_RUN. The four direct failures were v120 history context, two cascade fixed-count failures caused by its leaked fixtures, and desktop/mobile v122 startup tests running against a normal build; the 13 NOT_RUN were serial cascade, not hidden product results.
- Final normal-build matrix on a fresh dual database: 98 PASS, 26 explicit project/build-conditional SKIP, 0 FAIL and 0 NOT_RUN. The dedicated v122 runner independently records 14 PASS with an automated six-Route DEMO fixture, 500ms/0ms build marker, residue 0, integrity `ok` and FK 0.
- Backend regression: 70 PASS with one known third-party warning. Production frontend type check/build: PASS. The v120 focused regression records 4 PASS and two project-conditional skips.
- Headed Google Chrome 158 used visible locator input/clicks, mouse-wheel scrolling and a real toolbar Back click. Search, person view, local status filter and reachable row context restored; temporary expansion reset; Console errors and failed requests were zero.
- Tag Actions run `47253063435` and rerun main Actions `47253058806` passed all jobs and Attestation. The first main attempt's only failure was a transient GitHub OIDC discovery timeout; the successful rerun is retained rather than hiding the original infrastructure failure.
- Formal Artifact `dx-glxt-v1.3.11-linux-amd64.tar.gz` has SHA256 `9e01ab72a6ac3ea59b1b1eb36ad48f102d221f50c3fe9837e9ead2e16ba9867b`; detached/internal hashes, Manifest/BUILD_INFO, dual CycloneDX SBOMs, 22 binary wheels, zero sdist and GitHub provenance passed.
- Artifact-only deployment, Gate v2 and v1.3.11 -> v1.3.10 -> v1.3.11 rollback/forward passed. Production remains at 10 Routes, 32 Resources, 22 Merchants and schemas 7/5; integrity is `ok`, FK and E2E residue are zero, Fernet recovery pairing and both business digests are unchanged.
- The change does not modify topology, credentials, amounts, dates, Fernet ciphertext or production business data. Real Android Chrome remains blocked without an authorized device.

## Verified v1.3.10 release gates

- Two independent runtime changes have separate atomic Commits and Annotated Tags; the post-change historical compatibility adjustment has its own annotated test Tag.
- Backend regression: 70 PASS. Frontend TypeScript and production build: PASS. Dedicated short-timeout startup lifecycle: 14 PASS. Fresh-database modern browser regression: 96 PASS and 10 project-conditional skips, with zero failures or unrun tests.
- Raw broad history sweep: 96 PASS, 11 conditional skips, 4 failures and 13 serially unrun cases. The failures are the retained v1.2.0 browser-history assertion, its two-row fixture contamination, and desktop/mobile v1.2.2 startup cases intentionally run without their dedicated short-timeout build; no v1.3.10 product specification failed.
- GitHub Actions release Tag run `47239316831` and main run `47239313346`: all jobs PASS. Formal Artifact `dx-glxt-v1.3.10-linux-amd64.tar.gz` has SHA256 `239307bf3dc9b31eb5e8eda601c76a5e19bb9538a1bb31abd913e174a1b3e882`; attestation, detached/internal hashes, Manifest/BUILD_INFO, dual CycloneDX SBOMs, 22 binary wheels and zero sdist all pass.
- Artifact-only production deployment, HTTPS, Gate v2 and v1.3.10 → v1.3.9 → v1.3.10 rollback/forward: PASS. Production remains on schemas 7/5 with 10 Routes, 32 Resources and 22 Merchants; pre/post line and accounting business digests are identical, integrity is `ok`, foreign-key violations and E2E residue are zero, and active/recovery Fernet keys match.
- Real headed Google Chrome 158 production acceptance at 1920×1080, 1440×900 and 1366×768 used UI-only fixture creation and cleanup, locator clicks, keyboard input and mouse-wheel scrolling. Overview/expired detail save, collapsed quick edit, cancel, Merchant view, search, action layout, focus and row anchors passed with zero Console errors, failed requests or residue. Four earlier acceptance-driver attempts failed honestly on cleanup/navigation synchronization; their raw evidence is retained, production was restored to its exact baseline after each, and none was reported as PASS.
- Line schema remains 7 and accounting schema remains 5. Resource ordering, search, grouping, expiry classification, renewal rules, Routes, Merchants, Resources, credentials, amounts, dates and Fernet ciphertext are outside the change set. Real Android Chrome remains BLOCKED until an authorized device exists.

## Verified v1.3.9 release gates

- Four independent runtime changes have separate atomic Commits and Annotated Tags; two amount-grid test compatibility corrections have separate annotated test Tags.
- Backend regression: 70 PASS. Frontend TypeScript and production build: PASS. Documented short-timeout startup lifecycle: 14 PASS. Fresh-database modern browser regression: 86 PASS and 10 project-conditional skips, with line/accounting schemas 7/5, integrity `ok`, zero foreign-key violations and zero `E2E_TEST_` residue.
- Raw broad history sweep: 84 PASS, 11 conditional skips, 6 failures and 13 serially unrun cases before the compatibility correction. It retains the known `v120-line-centric` browser-history assertion; its failed cleanup contaminated a later fixed-count history test. The startup suite requires its documented short-timeout build and six-route DEMO fixture. The stale v1.3.8 five-column assertion was corrected by `test/078-v139-amount-grid-compat`, then passed desktop/mobile and in the fresh modern sweep.
- Line schema remains 7 and accounting schema remains 5. Runtime exchange rates, Resource/Merchant/Route rows, credentials, Fernet keys and graph topology are outside the change set.
- GitHub Actions release Tag run `47057290149` and main run `47057284904`: all jobs PASS.
- Artifact `dx-glxt-v1.3.9-linux-amd64.tar.gz`: SHA256 `c3705c3e42780c083e6955a9634cf9741199d5f48e4d79b9af619cad5e418e0b`. GitHub provenance, 139-item internal SHA256SUMS, Manifest/BUILD_INFO, dual CycloneDX SBOMs, 22 binary wheels and zero source distributions: PASS.
- GitHub Release, Artifact-only production deployment, HTTPS, Gate v2 and v1.3.9 → v1.3.8 → v1.3.9 rollback/forward acceptance: PASS. Production remained on line/accounting schemas 7/5, with 10 Routes, 30 Resources and 21 Merchants.
- Real Google Chrome 158 production acceptance at 1920×1080, 1440×900 and 1366×768 verified the shared six-column Grid, amount/estimated-CNY display, exact 22px address copy, Merchant-first form order, currency label/value separation, bounded searchable Combobox, explicit-only Merchant creation, keyboard operation and fixture cleanup. Console errors, failed requests and final `E2E_TEST_` residue were zero.
- Current and pre-deployment snapshot business rows match table-for-table after deployment and rollback/forward; both databases have integrity `ok`, zero foreign-key violations and the active/recovery Fernet key files match. Real Android Chrome remains BLOCKED until an authorized device exists.

## Verified v1.3.8 release gates

- Five independent runtime changes have separate atomic Commits and Annotated Tags; two later test-only compatibility fixes also have separate annotated test Tags.
- Backend regression: 70 PASS. Frontend TypeScript and production build: PASS. Startup lifecycle: 14 PASS. Final focused expiry/navigation compatibility rerun on fresh dual databases: 4 PASS and two conditional skips, with integrity `ok`, zero foreign-key violations and zero `E2E_TEST_` residue.
- Broad browser sweep: 75 PASS, 11 conditional skips, three failures and one unrun case. One failure is the explicitly retained pre-existing `v120-line-centric` browser-history assertion; one was its serial fixture contamination; the mobile navigation expectation was corrected by the test-only `test/071-v138-expiry-mobile-navigation` change. Fresh-database reruns of modern specifications passed, so there is no new product failure.
- Line schema remains 7 and accounting schema remains 5. The five changes do not modify production Resources, Merchants, Routes, credentials, Fernet keys or graph topology.
- GitHub Actions release Tag run `46858524685` and main run `46858519041`: all jobs PASS.
- Artifact `dx-glxt-v1.3.8-linux-amd64.tar.gz`: SHA256 `3212b8aa673e20a373d36927ee202ebe46a641fb7faf947803cf1d5ec7d9144c`. GitHub provenance, 139-item internal SHA256SUMS, Manifest/BUILD_INFO, dual CycloneDX SBOMs, 22 binary wheels and zero source distributions: PASS.
- GitHub Release, Artifact-only production deployment, HTTPS, Gate v2, schema/integrity/foreign-key invariance, paired dual-database backup and v1.3.8 → v1.3.7 → v1.3.8 rollback/forward acceptance: PASS.
- Real Google Chrome 158 production acceptance at 1920×1080, 1440×900 and 1366×768 verified Shanghai status text/colors, exact five-column alignment, merchant/account and Resource/address hierarchy, 22px address copy, keyboard access, mutually exclusive scopes, refresh/history, grouping and same-ID renewal return. Console errors, failed requests and final `E2E_TEST_` residue were zero.
- Production remained at 10 Routes, 20 Resources and 10 Merchants with line/accounting schemas 7/5 and byte-stable business-row digests across deployment. Real Android Chrome remains BLOCKED because no authorized physical or cloud device was available.

## Verified v1.3.7 release gates

- The graph address/port label fix has an independent atomic Commit and Annotated Tag.
- Backend 58 PASS, frontend type/build, graph-focused browser regression 12 PASS with two project-conditional skips, and startup lifecycle 14 PASS completed before release preparation.
- GitHub Actions release Tag run `46837900850` and main run `46837895094`: all jobs PASS.
- Artifact `dx-glxt-v1.3.7-linux-amd64.tar.gz`: SHA256 `121abefbbe172b9a7c3bd9fb406c925ab529f2ed08b534f6356efe98ff6bf98b`.
- Internal 138-item SHA256SUMS, Manifest/BUILD_INFO, dual SBOMs, 22 binary wheels, zero source distributions and GitHub Artifact Attestation: PASS.
- GitHub Release, runtime-only deployment, HTTPS, schema/integrity/foreign-key invariance and v1.3.7 → v1.3.6 → v1.3.7 rollback/forward acceptance: PASS; private deployment details remain outside the public repository.
- Real desktop Google Chrome 158 production acceptance at 1920, 1440 and 1366 CSS-pixel widths verified complete address lines, separate `端口 N` lines, hidden canvas information glyphs, retained owner Tooltip and detail-panel information control, stable node/edge counts, zoom/reset controls and clean Console/Network results.
- A broad pre-release browser sweep recorded 66 PASS, 11 conditional skips, two failures and one unrun case. The reproducible failure is a pre-existing v1.2.0 browser-history expectation unrelated to graph labels; the other failure was downstream serial-state contamination and its isolated fresh-database rerun passed. Focused graph and production release gates were unaffected.

## Verified v1.3.6 release gates

- The fixed-rate refresh and CAD support have an independent atomic Commit and Annotated Tag.
- Backend 58 PASS, frontend type/build and focused desktop/mobile browser checks passed before release preparation.
- GitHub Actions release Tag run `46822914356` and main run `46822910692`: all jobs PASS.
- Artifact `dx-glxt-v1.3.6-linux-amd64.tar.gz`: SHA256 `f1e65f0d6a65bf4b8067256e1b17ba0f8dbd508618bf5235e3b9fe3c28585f65`.
- Internal hashes, Manifest/BUILD_INFO, dual SBOMs, 22 binary wheels, zero source distributions and GitHub Artifact Attestation: PASS.
- GitHub Release, runtime-only installation, HTTPS, isolated backup restore and v1.3.6 → v1.3.5 → v1.3.6 rollback/forward acceptance: PASS; private deployment details remain outside the public repository.

## Verified v1.3.5 release gates

- Backend isolated hash-lock environment: 58 PASS; one known upstream Starlette/anyio warning.
- Frontend `npm ci`, TypeScript and Vite production build: PASS.
- Runtime lock: all direct/transitive versions pinned with hashes; test lock is separate.
- Wheelhouse: 22 wheels, no source distributions; `uvicorn[standard]` build extras removed from production.
- Debian 12 x86_64 / CPython 3.11 container offline install and import smoke test: PASS.
- Artifact `dx-glxt-v1.3.5-linux-amd64.tar.gz`: SHA256 `410ff7e84aabd4e9980aadd847d5171dbab631aaf02d168d5f8eedb932c87015`.
- Internal hashes, Manifest, dual SBOMs, detached SHA256, final-path venv/shebang validation and GitHub Artifact Attestation: PASS.
- GitHub Release and runtime-only real-server installation/HTTPS/backup/restore/rollback acceptance: PASS; private deployment details remain outside the public repository.
- Post-release `main` CI run `46815698375`: all jobs PASS at `6999dde5e0dca0072b187ede35659abf765c7e7f`.

## Browser and data acceptance

The final isolated and deployed acceptance recorded:

- Desktop Google Chrome full regression: 21 PASS, with 673 meaningful Trace-counted UI actions.
- Public HTTPS Task 02 fixture-isolation regression: PASS.
- Empty databases, unrelated pre-existing data and non-Chinese data no longer affect the isolated fixtures.
- The deployed v1.3.5 baseline used line schema 7 and accounting schema 5; integrity checks were `ok`, and foreign-key violations and `E2E_TEST_` residue were 0.
- Synthetic nonempty Fernet ciphertext encrypt/reveal/backup/restore: PASS. Whether a private deployment contains historical nonempty ciphertext is intentionally not stated here.
- Desktop Chrome mobile/touch emulation remains separate from real Android Chrome. Real Android Chrome is BLOCKED/NOT TESTED because no authorized physical or cloud Android endpoint was available.
- v1.3.6 real Google Chrome acceptance covered CAD and refreshed fixed-rate calculations. Private operator-data acceptance and backups passed without publishing business records or credentials.
- v1.3.7 real Google Chrome acceptance covered graph label lines, owner/detail information affordances and graph view controls at three desktop widths. Real Android status remains unchanged.
- v1.3.8 real Google Chrome acceptance covered the complete Resource expiry lifecycle and shared list presentation at three desktop widths. Real Android status remains unchanged.
- v1.3.9 real Google Chrome acceptance covered the shared amount Grid and resource editor/Combobox changes at three desktop widths. Real Android status remains unchanged.
- v1.3.10 real headed Google Chrome candidate acceptance covered edit context restoration and the shared row quick-edit action at three desktop widths. Real Android status remains unchanged.

The v1.3.0 performance baseline remains:

- Frontend TypeScript / production build: PASS; entry 132.17 kB raw / 50.32 kB gzip, largest on-demand chunk 419.47 kB, no 500 kB warning.
- Expiry-boundary tests use the same `Asia/Shanghai` business date as production.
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
