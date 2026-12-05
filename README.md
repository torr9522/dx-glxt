# DX-GLXT

DX-GLXT 是一个私人线路与服务器资源管理系统。线路系统用于手工记录业务线路、基础链路、分流出口、使用者和 IP 身份信息；记账系统用于独立管理服务器资源、商家、费用、账号和到期提醒。

所有业务信息均由用户手工维护。项目不连接转发面板、订阅、代理核心或外部节点 API，不自动同步外部数据，也不控制代理运行。

当前代码版本为 **v1.3.14**，采用 CI Artifact-only 发布；当前生产 Runtime 与候选/发布状态的区别见 [当前交接基线](docs/CURRENT_BASELINE.md)。运行目录、环境变量和部分兼容接口仍使用历史名称 `lineatlas`。

## 核心能力

- 一条记录代表一条独立业务线路；相同路径可有多条不同业务记录。
- 按线路 / 按使用者查看同一份线路数据，支持全局搜索和固定添加顺序。
- 有序基础链路与分流出口分开存储；详情中无出口显示三段基础链路、单出口连续显示第四卡片、多出口显示并行分支。
- Cytoscape.js 关系图用于辅助查看和直接编辑，不是录入前置条件。
- 独立 IP 识别库提供隐藏式 Tooltip，不改变线路搜索或节点文本。
- 一条记账记录代表一个独立购买资源；支持按服务器 / 按商家查看。
- 资源 CRUD、服务器配置、六列资源总览、金额/预估 CNY、账号/安全续费链接、上海日期到期状态、七天过期宽限与派生过期视图、联系方式搜索、日期软绑定、固定币种/汇率、续期和 Fernet 加密的凭据保存。
- 资源编辑器支持本地化币种选项，以及有边界、可键盘操作、明确确认新增的商家搜索 Combobox。
- 资源编辑保存或取消后保持当前搜索、分组、展开行、可见锚点和合理焦点；共享列表行提供位于续期左侧的快捷编辑入口。
- 线路与记账总览均使用边界清楚的独立卡片行，并保持桌面列对齐和移动端响应式布局。
- 全站语义 Typography tokens 统一页面、表格、表单、导航、弹窗和关系图字号。
- 线路与记账使用不同 SQLite 文件、Engine、Session、迁移和备份恢复流程。

## 技术栈

- 前端：Vue 3、TypeScript、Vite、Vue Router、Cytoscape.js、Playwright。
- 后端：FastAPI、SQLAlchemy 2、Pydantic 2、SQLite、cryptography/Fernet。
- 认证：Argon2id 密码哈希、不透明服务端会话、HttpOnly Cookie、CSRF Token。
- 运行：Caddy、systemd、SQLite Backup API、按需手动备份。

## 架构边界

```text
Vue SPA ── /api ── FastAPI
                     ├── lineatlas.db   线路、认证、IP 识别（schema 7）
                     └── accounting.db  商家、资源、服务器配置、加密凭据（schema 5）
```

两个业务系统共用登录和界面外壳，但业务数据没有跨库外键。`Resource` 不引用线路、节点或 IP 识别记录。

## 快速开始

```bash
python3 -m venv .venv
.venv/bin/pip install -r backend/requirements-dev.txt
npm --prefix frontend ci

LINEATLAS_DATA_DIR="$PWD/.local-data" \
LINEATLAS_COOKIE_SECURE=false \
.venv/bin/uvicorn backend.app.main:app --host 127.0.0.1 --port 8765
```

另开终端运行前端开发服务器：

```bash
npm --prefix frontend run dev -- --host 127.0.0.1
```

首次打开应用时创建管理员。开发环境会在 `LINEATLAS_DATA_DIR` 下创建两个空数据库和记账密钥；不要把它们提交到 Git。

完整说明见 [开发指南](docs/DEVELOPMENT_GUIDE.md) 和 [安装指南](docs/INSTALLATION.md)。

## 生产一键安装

全新的 Debian 12 amd64 主机可从正式 v1.3.14 Release 运行原生安装器：

```bash
apt-get update && DEBIAN_FRONTEND=noninteractive apt-get install -y ca-certificates curl wget && \
  bash <(curl -fsSL https://github.com/torr9522/dx-glxt/releases/download/release/v1.3.14/install-dx-glxt.sh) \
  --domain dx-glxt.example.com --acme-environment production \
  --release v1.3.14 --yes --auto-reboot
```

反复重装和验收必须把 ACME 环境改为 `staging`；只有确定保留、不再重装的最终服务器才使用 `production`。安装器可能升级安全内核、自动重启并通过一次性 systemd 单元续跑。新安装默认不启用定时备份，只保留按需手动备份/恢复能力。完整前置条件、wget 等价入口、供应链验证、内核/EXT4 门禁和幂等边界见 [安装指南](docs/INSTALLATION.md)。

一键安装器仅适用于专用全新主机。已有其他网站、入口代理或共享服务的服务器必须使用[共享主机迁移流程](docs/SHARED_HOST_MIGRATION.md)，不得运行一键安装器或让单个应用接管整机配置。

## 验证

```bash
.venv/bin/pytest -q backend/tests
npm --prefix frontend run build
```

浏览器测试需要先启动隔离后端，再按 [测试指南](docs/TESTING.md) 设置 `DX_GLXT_BASE_URL`。API 测试不能替代桌面和手机触摸验收。

## 生产发布模型

生产发布采用 CI Artifact-only：GitHub Actions 完成前端构建、后端测试、
CPython 3.11 wheelhouse、双 SBOM、SHA256 和 provenance。生产服务器只验证
Artifact、在最终路径建立 venv、从本地 wheelhouse 离线安装并运行静态文件与
FastAPI。生产服务器禁止安装 Node/npm、运行 `npm ci`/Vite/Playwright 或编译
Rust/C/C++。完整流程见 [安装指南](docs/INSTALLATION.md) 和
[部署指南](docs/DEPLOYMENT.md)。

## 文档导航

- [当前交接基线](docs/CURRENT_BASELINE.md)
- [技能树](docs/SKILL_TREE.md)
- [系统架构](docs/ARCHITECTURE.md)
- [数据模型](docs/DATA_MODEL.md)
- [API 参考](docs/API_REFERENCE.md)
- [设计决策](docs/DESIGN_DECISIONS.md)
- [开发历史](docs/DEVELOPMENT_HISTORY.md)
- [开发、安装与测试](docs/DEVELOPMENT_GUIDE.md)
- [部署、升级与回滚](docs/DEPLOYMENT.md)
- [共享主机安全迁移](docs/SHARED_HOST_MIGRATION.md)
- [双数据库备份恢复](docs/BACKUP_RESTORE.md)
- [安全边界](docs/SECURITY.md)
- [版本规则](docs/VERSIONING.md)
- [版本变更](CHANGELOG.md)

新接手者应先阅读本文件、[AGENTS.md](AGENTS.md)、`CURRENT_BASELINE`、`ARCHITECTURE`、`SKILL_TREE`、`DESIGN_DECISIONS` 和 `DEVELOPMENT_HISTORY`。

## 版本与 Tag

- 正式版本：`release/vX.Y.Z`。
- 独立功能：`feature/NNN-*`；修复使用 `fix/NNN-*`。
- Tag 必须是 Annotated Tag，历史 Tag 不移动、不覆盖。
- 一个独立功能对应一个 Commit 和一个 Annotated Tag；发布前执行完整回归。

详见 [版本规则](docs/VERSIONING.md)。

## 安全与隐私

公开仓库不包含生产域名、服务器地址、真实线路、数据库、密钥、Cookie、Session、浏览器状态或原始验收证据。示例仅使用 `example.invalid` 与 RFC 5737 TEST-NET 地址。

请勿在 Issue 中提交真实配置、拓扑或凭据。安全问题处理方式见 [SECURITY.md](SECURITY.md)。

## 许可证状态

当前仓库**尚未选择正式开源许可证**。公开可浏览源码不等于授予复制、修改、再分发或商用许可。第三方依赖仍分别受其自身许可证约束。
