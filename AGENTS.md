# DX-GLXT agent handoff

开始任何任务前，依次阅读：

1. `README.md`
2. `AGENTS.md`
3. `docs/CURRENT_BASELINE.md`
4. `docs/ARCHITECTURE.md`
5. `docs/SKILL_TREE.md`
6. `docs/DESIGN_DECISIONS.md`
7. `docs/DEVELOPMENT_HISTORY.md`

随后按任务读取 `DATA_MODEL`、`API_REFERENCE`、`TESTING`、`DEPLOYMENT`、`BACKUP_RESTORE` 或 `ACCOUNTING`。

## 不可跨越的边界

- 生产环境不是开发环境。本地和隔离数据库可以操作，生产运行层未经明确授权不得改变。
- 不把真实生产域名、IP、线路、配置、数据库、密钥、Cookie、Session、日志或截图提交到 Git。
- 不操作其他项目、仓库、服务器、网站、DNS、Caddy 或 systemd 服务。
- 不用 DEMO 数据覆盖真实数据，不把测试数据留在生产库。
- 线路与记账是两个独立业务数据域；不得添加隐式跨库引用。
- 生产只部署经过 SHA256、Manifest 和 GitHub provenance 验证的 CI Runtime Artifact。
- 生产禁止安装 Node/npm/Playwright/构建工具，禁止运行 npm ci、Vite build、前端类型检查或联网源码编译。
- Python venv 必须直接创建在最终路径；生产只从 Artifact wheelhouse 使用 `--no-index --require-hashes --only-binary` 安装。

## 开发规则

1. 先理解最终目标，不把最初建议默认当成正确实现。
2. 先检查现有实现、历史决策和测试，再修改。
3. 遇到不确定行为先查官方文档和成熟实现，不凭猜测修改。
4. 优先复用现有组件和数据流，不重复造轮子，不为小需求重构整套系统。
5. 一个独立功能一个 Commit，一个独立功能一个 Annotated Tag。
6. 不覆盖、移动或删除历史 Tag。
7. 数据库变更必须有版本化迁移、兼容性说明和回滚方案。
8. 生产操作前必须使用 SQLite Backup API 备份并验证完整性与外键。
9. 线路库和记账库必须分别备份、分别恢复；记账凭据恢复同时考虑 Fernet 密钥。
10. 自动化 API 测试不能替代真实浏览器操作。
11. UI 变更至少验收桌面 Chrome 与 390×844 手机触摸 Chrome。移动端优先使用真实 Android Chrome；只有仿真时必须明确写 `Chrome mobile emulation`，不得冒充真机 PASS。本项目不要求 iOS Safari 作为发布门槛。
12. 报告只写实际结果，`PARTIAL`、`SKIP`、`NOT TESTED` 不得写成 `PASS`。
13. 失败时保留证据、说明影响，不通过禁用安全保护或跳过测试伪造成功。
14. 修改范围保持最小；不混入无关格式化、依赖升级或业务重构。
15. UI 字号使用 `styles.css` 的语义 Typography tokens；正常业务文字不得使用 9–11px，也不得用全局 `!important` 强制统一字号。

## 私人报告与 evidence 生命周期

- `/1原/` 根目录只允许保留当前最新的一份 DX-GLXT 完整汇总 Markdown；不得在其中创建子目录或堆积历史报告、截图、日志、Trace、数据库、压缩包或临时文件。
- 每轮生成新汇总报告后，旧汇总报告迁至私有 `evidence/reports/historical/`；专项审计迁至 `evidence/reports/audits/`，部署、迁移、事故、截图、浏览器 Trace、日志、Artifact 与 Manifest 分别进入对应私有 evidence 分类。
- 迁移前后记录原路径、目标路径、大小和 SHA256；目标重名时保留两个版本，不覆盖，不删除唯一副本，并维持报告到关联 evidence 的可追溯关系。
- 原始 evidence 永久保留，除非用户明确授权删除。真实生产日志、截图、数据库、凭据、密钥、Cookie、Session 和私人报告不得提交到 Git 或放入公开 Release；仓库 `.gitignore` 必须继续忽略 `evidence/` 和敏感运行产物。
- 发现其他项目资料时迁入对应项目的私人归档，不得混入 DX-GLXT evidence。

## 代码导航

- FastAPI 入口：`backend/app/main.py`
- 线路业务 API：`backend/app/business_routes.py`
- 线路模型/迁移：`backend/app/models.py`、`backend/app/migrations.py`
- 记账 API/模型：`backend/app/accounting.py`、`backend/app/accounting_models.py`
- 认证与 CSRF：`backend/app/auth.py`
- 凭据加密：`backend/app/credential_crypto.py`
- 前端入口和路由：`frontend/src/App.vue`、`frontend/src/router.ts`
- 线路视图：`frontend/src/components/RouteOverview.vue`
- 记账视图：`frontend/src/components/AccountingOverview.vue`
- 自动化测试：`backend/tests/`、`frontend/tests/`
- 部署模板：`deploy/`
- Artifact 构建：`scripts/build-release-artifact.sh`、`.github/workflows/ci.yml`
- Artifact 生产工具：`deploy/artifact/`

## 最低完成门槛

在风险相称的范围内至少运行：

```bash
.venv/bin/pytest -q backend/tests
npm --prefix frontend run build
```

涉及数据库时检查 `PRAGMA integrity_check` 和 `PRAGMA foreign_key_check`；涉及 UI 时执行对应 Playwright 用例并人工检查。发布时还必须从全新克隆验证，不依赖未提交文件。

提交前执行 `git status --short`、敏感信息扫描和明确的 diff 复核。不要提交 `.env`、数据库、密钥、构建输出、浏览器状态或 evidence。
