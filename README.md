# DX-GLXT v1.2

DX-GLXT 是私人业务线路记录库，历史名称为 LineAtlas。它只保存用户或用户安排的 AI 手工录入的数据，不连接转发面板、订阅、代理核心或外部节点 API。

## 产品模型

- 首页默认展示全部业务线路，一行代表一条独立业务记录。
- 相同物理路径可以建立多条线路，分别保存使用者、到期时间、状态、标签和备注。
- 首页支持按线路和按使用者两种视图，两种视图读取同一份 Route 数据。
- 点击线路后按顺序展开完整链路；普通修改直接在展开区域完成。
- 线路步骤可以引用已有 Host/Endpoint，也可以只记录当前已知的名称、IP、域名或端口。
- 全局搜索覆盖线路、使用者、节点、端口、IP、域名、面板、协议、标签、别名、备注和自定义补充信息。
- Cytoscape.js 仅用于按需打开的辅助关系图，不是录入线路的前置条件。

## 架构

- Vue 3 + TypeScript + Vue Router 前端。
- Cytoscape.js + dagre 辅助关系图。
- FastAPI + SQLAlchemy 后端。
- SQLite schema 3，启用外键约束和 WAL。
- Argon2id 密码哈希、服务端不透明会话、HttpOnly/Secure/SameSite Cookie、CSRF 校验。
- Caddy HTTPS 反向代理，应用只监听本机地址。

运行层为兼容现有部署继续保留 `lineatlas` 目录、环境变量、systemd 服务名称和 `lineatlas.v1` JSON 格式；这些兼容标识不代表产品品牌。

## 数据兼容

schema 3 保留 `Panel`、`Host`、`Endpoint`、`Connection`、`Route`、`RouteConnection`、`Person` 和 `Assignment`。新增：

- Route 业务字段：到期时间、标签、来源、分流模式和自定义补充信息。
- `route_steps`：线路内有序步骤，可选引用全局资产。
- `route_people`：线路与使用者的多对多展示关系。

旧 RouteConnection 和 Assignment 会在迁移时回填新结构，不删除旧表，不自动合并资产。完整回滚说明见 `docs/v1.2-rollback.md`。

## 本地开发

```bash
python3 -m venv .venv
.venv/bin/pip install -r backend/requirements-dev.txt
cd frontend && npm install && npm run build
cd ../backend
LINEATLAS_COOKIE_SECURE=false ../.venv/bin/uvicorn app.main:app --host 127.0.0.1 --port 8765
```

首次打开网站时创建管理员。正式空库默认不载入演示数据。

## 测试

```bash
.venv/bin/pytest -q backend/tests
cd frontend && npm run build
DX_GLXT_BASE_URL=http://127.0.0.1:8765 npx playwright test tests/v120-line-centric.spec.ts
```

真实 iOS Safari 需要实际设备，Chromium 移动仿真不能替代该项验收。
