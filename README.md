# DX-GLXT v1.1

DX-GLXT 是私人线路关系记录与查询系统，历史名称为 LineAtlas。它只保存手工录入的数据，不连接转发面板、代理核心或外部节点 API。

运行层为兼容现有部署继续保留 `lineatlas` 目录、环境变量、systemd 服务名称和 `lineatlas.v1` JSON 格式；这些兼容标识不代表产品品牌。

## 架构

- Vue 3 + TypeScript 前端，Cytoscape.js 仅用于当前查询子图的辅助展示。
- FastAPI + SQLAlchemy 后端。
- SQLite 持久化，启用外键约束和 WAL。
- Argon2id 密码哈希、服务端不透明会话、HttpOnly/Secure/SameSite Cookie、CSRF 校验。
- Caddy HTTPS 反向代理，应用只监听本机地址。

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
cd frontend && npx playwright test
```
