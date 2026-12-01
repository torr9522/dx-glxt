# Development guide

## Verified toolchain

The publication workstation used Python 3.11.2, Node.js 26.13.0 and npm 12.2.2. Application dependencies are pinned in `backend/requirements*.txt` and `frontend/package-lock.json`; use the lock files rather than upgrading opportunistically.

## Prepare

```bash
git clone https://github.com/torr9522/dx-glxt.git
cd dx-glxt
python3 -m venv .venv
.venv/bin/pip install -r backend/requirements-dev.txt
npm --prefix frontend ci
```

Create an isolated data directory. Do not point local development at a production path:

```bash
mkdir -p .local-data/backups
export LINEATLAS_DATA_DIR="$PWD/.local-data"
export LINEATLAS_BACKUP_DIR="$PWD/.local-data/backups"
export LINEATLAS_COOKIE_SECURE=false
```

Optional overrides:

- `LINEATLAS_DATABASE_URL`: line database SQLAlchemy URL.
- `LINEATLAS_ACCOUNTING_DATABASE_URL`: accounting database URL.
- `LINEATLAS_ACCOUNTING_KEY_FILE`: Fernet key path.
- `LINEATLAS_SESSION_DAYS`: login duration, default 7.
- `LINEATLAS_STATIC_DIR`: built frontend path.

Do not commit real environment files. The app creates empty databases and a 0600 Fernet key on first start.

## Run

Backend from repository root:

```bash
.venv/bin/uvicorn backend.app.main:app --host 127.0.0.1 --port 8765 --reload
```

Frontend dev server in another terminal:

```bash
npm --prefix frontend run dev -- --host 127.0.0.1
```

Open the Vite URL. The dev proxy sends `/api` to port 8765. On first use, create the administrator through the setup screen.

## Database initialization and migration

`main.py` runs line and accounting migrations during FastAPI lifespan before ORM `create_all`. Never edit an already released migration in place. Add a new integer version and tests that exercise both empty initialization and upgrade from the previous schema.

For inspection:

```bash
sqlite3 .local-data/lineatlas.db 'select max(version) from schema_migrations; pragma integrity_check; pragma foreign_key_check;'
sqlite3 .local-data/accounting.db 'select max(version) from accounting_schema_migrations; pragma integrity_check; pragma foreign_key_check;'
```

If the `sqlite3` CLI is unavailable, use Python's standard `sqlite3` module. Never copy a live WAL database as the sole backup; use the Backup API.

## Test and build

```bash
.venv/bin/pytest -q backend/tests
npm --prefix frontend run build
```

The build command runs `vue-tsc -b` before Vite. For browser tests, start an isolated backend and set:

```bash
DX_GLXT_BASE_URL=http://127.0.0.1:8765 \
npx --prefix frontend playwright test frontend/tests/v126-task03-accounting-system.spec.ts
```

The specs expect an authenticated/known test environment according to their own setup; inspect a spec before running it against any non-isolated instance. Full guidance is in `TESTING.md`.

Mobile acceptance targets Google Chrome on Android. Record the physical/cloud device model, Android and Chrome versions, hardware resolution, CSS viewport and touch result. If no real device is available, run the `mobile-chromium` 390×844 touch profile and label it Chrome mobile emulation; its Android user agent and touch APIs do not turn the Linux browser process into a real Android result. iOS Safari is not a DX-GLXT release gate.

## Debugging map

- 401/403: inspect Session Cookie, `/api/auth/status` and `X-CSRF-Token`.
- Old UI response overwrites new state: inspect request AbortSignal/sequence handling in `api.ts` and the owning component.
- SQLite locked/WAL issue: check all Sessions close, Engine paths, storage health and WAL files; do not disable foreign keys.
- Accounting decrypt failure: verify the configured key matches the database backup; do not generate a replacement over an existing key path.
- Missing frontend: run production build or use Vite; FastAPI only mounts static files if the configured directory exists.
- Cytoscape layout regression: distinguish initial Dagre layout from preserved touched positions.

## Frontend typography

新增或修改界面时复用 `frontend/src/styles.css` 中的语义 tokens：

- `--font-page-title`、`--font-section-title`、`--font-card-title` 用于标题层级。
- `--font-body`、`--font-table`、`--font-control` 用于正文、表格和表单值。
- `--font-label`、`--font-nav`、`--font-button` 用于标签、导航和命令。
- `--font-status`、`--font-help`、`--font-meta` 只用于状态与次要信息。

普通正文、表格和导航原则上不得低于 14px，表单输入不得低于 15px，辅助文字不得低于 12px。不要新增 9–11px 的业务文字，不要用 `* { font-size: ... !important; }`，也不要用字号隐藏图标按钮之外的可见命令。Placeholder 与输入值使用同一控件字号；日期、金额、IP 和端口应保留清晰的数字对齐。

字体变更必须同时在 1440×900 桌面和 390×844 触摸视口检查。至少覆盖导航、表格、详情、弹窗、Select、日期输入、Tooltip、空状态和关系图，并核对无横向页面溢出、文字重叠或底部操作按钮遮挡。可运行：

```bash
DX_GLXT_BASE_URL=http://127.0.0.1:8765 \
DX_GLXT_TYPOGRAPHY_PHASE=after \
npx --prefix frontend playwright test frontend/tests/v127-typography.spec.ts
```

## Frontend icons

Use named imports from the official `@lucide/vue` package, for example `import { Search } from '@lucide/vue'`. Keep icon size, stroke width, accessible label and surrounding touch target in the owning component. Do not import the complete icon catalog, replace commands with Emoji, or return to the deprecated `lucide-vue-next` package. After a package update, build and inspect navigation, search/edit/delete actions, graph tools and accounting controls on desktop and mobile; a successful type check alone does not prove that every SVG rendered.

## Frontend loading performance

Top-level pages in `router.ts` are lazy route factories. Keep Cytoscape imports behind the async relation-graph components; importing `GraphView.vue` from the application shell or route-list static path will move the graph engine back into the first view. `vite.config.ts` deliberately has only two manual graph chunks. Do not raise `chunkSizeWarningLimit` to hide a regression or create one vendor chunk per small package.

For a bundle change, record the pre/post raw and gzip table from `npm run build`, then use `v130-task05-bundle-loading.spec.ts` to prove the accounting, management, backup and graph chunks are absent from the initial route view and arrive when opened. Also exercise the actual graph and accounting features; chunk names alone are not a functional test.

## Change workflow

Read `AGENTS.md`, keep scope narrow, add tests, update related docs, inspect `git diff`, scan for secrets, then create one Commit and one Annotated Tag for an independent function. Production actions require separate authorization and the deployment checklist.

## Private report archive

`/1原/` is a single-report handoff location, not a durable evidence store. Its
root must contain exactly one current DX-GLXT full-summary Markdown and no
subdirectories or auxiliary files. Before replacing that report, inventory
every existing entry and record its size, timestamps and SHA256.

Move prior full reports to the private
`evidence/reports/historical/` tree and focused audits to
`evidence/reports/audits/`. Keep deployment, migration, incident, screenshot,
browser-trace, log, Artifact and manifest evidence in their matching private
subtrees. Verify each moved file by size and SHA256 before removing the source
copy; never overwrite a same-named target or delete the only copy. Evidence
belongs outside `/1原/`, remains ignored by Git, and may contain no material
that is uploaded to a public Release. Files for another project must go to
that project's private archive rather than DX-GLXT's tree.
