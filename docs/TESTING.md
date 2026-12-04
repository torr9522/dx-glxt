# Testing

## Automated backend

```bash
.venv/bin/pytest -q backend/tests
```

`backend/tests/test_lineatlas.py` covers authentication/CSRF, search, migrations, business routes, split outputs, IPIdentity, JSON compatibility, accounting CRUD, merchant delete protection, due-date boundaries, Fernet storage/reveal, database isolation and backup/restore.

The v1.3.11 backend regression records **70 PASS** and one known third-party Starlette/anyio warning. It includes Shanghai expiry boundaries, the mutually exclusive overview/expired derived scopes, full-table statistics, reclassification after edits and renewals, schema-5 server configuration, authenticated overview fields, URL safety, eight fixed currencies and CAD estimate coverage. The dedicated short-timeout startup lifecycle suite records 14 PASS. The final normal-build historical/modern matrix records 98 PASS, 26 explicit conditional skips, zero failures and zero unrun tests.

The original pre-cleanup broad matrix remains evidence, not a current result: 96 PASS, 11 declared conditional SKIP, 4 FAIL and 13 serial NOT_RUN. Its direct failures were the v120 Route-history product regression, two v122 first tests run without the dedicated short-timeout build, and a fixed-count test polluted by the failed v120 teardown. Every original FAIL/NOT_RUN is enumerated in the private handoff report; the final matrix does not collapse these distinct causes into an "old failure" label.

v1.3.10 candidate and production acceptance used real headed Google Chrome 158 at 1920×1080, 1440×900 and 1366×768. UI-only fixtures verified bottom-row detail editing, collapsed quick editing, cancellation, overview/expired scopes, Merchant grouping, search, row-anchor and focus restoration, action-column geometry and full UI cleanup. It used locator clicks, keyboard input and mouse-wheel scrolling without `page.evaluate()`, direct API mutation or direct database writes. The final production run had zero Console errors, failed requests and `E2E_` residue. Four preceding production-driver attempts failed on explicit cleanup/navigation synchronization and remain recorded as FAIL; safe cleanup and baseline audits passed before each rerun.

v1.3.11 Route-history acceptance used installed headed Google Chrome 158, visible locator input/clicks, mouse-wheel scrolling and a pointer click on the actual Chrome Back control. It restored Route search, person view, local status filter and a reachable row anchor, reset temporary expansion, and recorded zero Console errors or failed requests. This acceptance ran against an isolated fresh dual database. A post-deployment production attempt stopped at authentication because no non-mutating DX-GLXT acceptance credential was available; the test did not create users, call APIs or write production data and is not represented as a production UI PASS.

## Frontend type check and production build

```bash
npm --prefix frontend run build
```

This runs `vue-tsc -b && vite build`. The v1.3.0 baseline entry is 132.17 kB raw / 50.32 kB gzip; the largest on-demand graph-engine chunk is 419.47 kB raw / 134.28 kB gzip, below Vite's default 500 kB warning threshold.

## Browser tests

Playwright configuration is `frontend/playwright.config.ts`. Specs are split by historical feature so a change can run the smallest relevant set before full regression.

Test layers are explicit:

- Current core and normal-build historical compatibility: run `npx playwright test tests/dx-glxt-e2e.spec.ts tests/v*.spec.ts` from `frontend` against a fresh dual database. Desktop/mobile mutual exclusions and v122's build marker are conditional SKIP; any other SKIP or any NOT_RUN is an error unless the process itself failed.
- v122 startup lifecycle: run `scripts/run-v122-browser-regression.sh`. It owns a temporary dual database, loads exactly six DEMO Routes, builds static assets with `VITE_API_TIMEOUT_MS=500` and `VITE_API_RETRY_DELAY_MS=0`, validates the build marker, and gates integrity/FK/residue on teardown.
- Headed desktop acceptance: use installed Google Chrome with visible locator clicks, keyboard input, pointer/wheel scrolling and browser controls. It is not replaced by headless Playwright or API mutation.
- Real Android acceptance: external and conditional on an authorized physical/cloud device. Missing authorization is BLOCKED, never PASS or a desktop-emulation substitute.

PASS means the assertion executed successfully; FAIL means an executed assertion or setup/teardown failed; conditional SKIP means the test declared and reported an unmet project/build/device condition; NOT_RUN means execution never reached that test and must be zero outside a process-level fatal failure.

Key suites:

- `v120-line-centric`: list/person view, editing and migration-era workflows.
- `v12x-task2-graph-edit`: graph editing and layout.
- `v123-task02-split-config`: base/split separation.
- `v124-task02/03`: IP library and hidden Tooltip.
- `v125-graph-light-blue`: graph palette.
- `v126-task01/02/03`: IP visual, split auto draft and accounting.
- `v127-accounting-resource-form`: typed/picked dates, fixed currency selection and automatic estimated CNY.
- `v127-typography`: full-site visible-font audit and matching desktop/mobile screenshots.
- `v138-expiry-resource-lifecycle`: shared status text/colors, seven-day grace boundaries, mutually exclusive resource scopes, navigation, shared column order and inline address-copy interaction.
- `v139-task01` through `v139-task04`: shared amount Grid, editor field order, currency label/value separation and the bounded explicit-create Merchant Combobox.
- `v130-task01-route-split-cards`: no/single/multiple split-output route cards and editor CRUD.
- `v130-task02-collapse-state-reset`: creates uniquely named route/resource/merchant fixtures, verifies route/resource/group collapse across reload, navigation and browser history while search/view state remains, and removes only its own records in `finally`. It must pass on an empty database and alongside unrelated pre-existing data, with zero `E2E_TEST_` residue in both databases.
- `v130-task04-lucide-migration`: visible SVG geometry, critical icon locations and Console/Vue errors after the official package migration.
- `v130-task05-bundle-loading`: initial route resource set, route-level lazy loading, on-demand Cytoscape/Dagre and measured graph/accounting open time.
- `v130-task07-accounting-period-select`: native Select options, repeated create/edit switching, save/reopen and desktop/mobile touch behavior.
- Task 08 estimated-CNY wording regression reuses `v127-accounting-resource-form`: create/edit labels and expanded detail must show `预估 CNY`, while the former UI label must be absent.
- `v130-task09-accounting-date-binding`: 1/3/6/12-month forward and reverse calculation, month-end/leap-year/cross-year clamping, last-user-edit anchoring, one-time/other freedom, save/reopen stability and desktop/mobile interaction.
- `v130-task10-resource-renewal`: list/detail entry points, cancel safety, four cycle previews, unexpired/expired/no-expiry bases, month clamping, transactional save, field/password preservation, due-state refresh and desktop/mobile scrollability.
- `v130-task11-resource-contact`: schema 3→4 idempotent migration, old-record null compatibility, desktop contact/domain row, mobile stacking, create/edit/detail/search/clear and renewal preservation.
- `v135-task01-server-configuration`: schema 4→5 migration, optional server fields, create/edit/clear/detail, backup/restore and ciphertext/key continuity.
- `v135-task02-resource-overview-links`: authenticated account and renewal-link overview, HTTP(S)/bare-domain/Telegram normalization, dangerous-protocol rejection and secret exclusion.
- `v135-task03-resource-grid-alignment`: shared desktop/notebook grid tracks, fixed renewal-action column, long-value wrapping and mobile vertical fallback.
- `v135-task04-route-card-rows`: route card-row visuals plus API-to-DOM field equality, route/person views, search, status filter, expand and edit behavior.

Post-v1.3.4 browser fixtures must create unique data, wait for the specific response/state they mutate, and perform failure-path cleanup through the API. They must not assume the first route, an empty IP Identity table, a single merchant group, an empty backup list or a fixed Chinese search value. The final desktop Google Chrome regression recorded 21 PASS and 673 meaningful Trace-counted UI actions with zero `E2E_TEST_` residue.

Use a fresh temporary `LINEATLAS_DATA_DIR`, a test-only administrator and TEST-NET fixture values. Never point destructive specs at production. Save screenshots/Trace outside the public Git tree or under ignored `evidence/`.

## Manual release acceptance

Automation does not replace human inspection. Validate:

- Desktop Google Chrome 1440×900.
- Real Android Google Chrome where available, recording Android/Chrome/device/viewport details.
- Fallback Chrome mobile emulation at 390×844 with `isMobile=true`, `hasTouch=true`, reported explicitly as emulation rather than a real-device PASS.
- Login, navigation, route/person views, search, editors, relation graph and Tooltip.
- AI/full split auto-expansion, multiple outputs, cancel and save/reopen.
- IP library readability and touch targets.
- Accounting server/merchant views, CRUD, search, due states and password reveal/hide.
- Separate line/accounting backup and restore.

iOS Safari is not required. A Chrome/Chromium process on desktop remains an emulation even when it uses an Android user agent, device scale factor and touch APIs.

The startup lifecycle suite expects a deliberately short API timeout. Build its isolated static assets with `VITE_API_TIMEOUT_MS=500 VITE_API_RETRY_DELAY_MS=0`, run the suite, then rebuild without those variables before any general regression or deployment. Do not ship the short-timeout test build.

## Database checks

For each database independently:

```sql
PRAGMA integrity_check;
PRAGMA foreign_key_check;
```

Expected values are `ok` and zero rows. Also confirm the line and accounting paths differ, schema versions are 7 and 5, and test identifiers have zero residue.

## Compatibility and migration

- Initialize both databases from empty.
- Upgrade a copy from the previous line schema.
- Export/import current `lineatlas.v1` JSON and legacy fixture where relevant.
- Verify fixed route order and all optional fields.
- Restore each SQLite backup only to its matching database.
- Verify a restored accounting ciphertext can be decrypted with the recovery key.

## Security checks

- Gitleaks current tree and full Git history.
- Known-production-value scan using an approved local list.
- No database/key/env/browser state in `git ls-files`.
- Password absent from list/detail/search/log/Console and ciphertext absent from API.
- CSRF required for every mutation and reveal.
- `pip-audit -r backend/requirements-dev.txt` from a disposable audit environment.
- `npm --prefix frontend audit` after a clean `npm ci`.
- Dependabot alert counts and severities queried from GitHub after the audited commit is pushed; do not equate a locally clean scan with a recalculated remote result.

## Reporting

Record the exact command, environment, pass/fail/skip counts, warnings, artifacts and cleanup. Do not turn SKIP, PARTIAL or a script error into PASS without a successful rerun and explanation.

## Runtime Artifact release gates

Every release workflow must pass backend tests and the frontend type/build gate
before packaging. It then downloads every runtime wheel with
`--require-hashes --only-binary=:all:`, rejects any sdist, and installs the
wheelhouse with networking disabled in Debian 12 / CPython 3.11. It validates
both CycloneDX SBOMs, embedded file hashes, detached archive SHA256 and GitHub
artifact attestation. A missing or failed gate means no deployable release.

Production validation separately records venv creation time, offline install
time, Artifact extraction time, PSI, D-state and storage errors. CI success
does not substitute for desktop Chrome, Android Chrome or database/key restore
acceptance.
