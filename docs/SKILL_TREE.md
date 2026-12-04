# Skill tree

本文件按维护能力而不是目录罗列项目。每个节点给出职责、主要路径、数据/API、影响范围和验证入口。

## A. 线路系统

### A1. 线路总览与两种视图

- 职责：显示固定添加顺序的独立业务线路；按使用者只是同一份 Route 数据的投影。
- 路径：`RouteOverview.vue`、`BusinessRouteRecord.vue`、`ViewToggle.vue`。
- API：`GET /api/business-routes`、`GET /api/business-routes/search/all`。
- 数据：Route、RouteStep、RouteSplitOutput、RoutePerson、Person。
- 依赖：前端 api/contracts/types，Vue Router query。
- 修改影响：列表、搜索、展开状态、关系图和编辑器入口。
- 测试：`v120-line-centric`、`v12x-task1-home`、`v123-task05-insertion-order`。
- 注意：编辑不改变 `sort_order`；不要把按使用者实现成复制数据。

### A2. 全局搜索

- 职责：搜索线路、人员、节点字段、端口、标签、备注和自定义补充信息。
- 路径：`business_routes.py`，兼容搜索位于 `graph.py`/`main.py`。
- API：`GET /api/business-routes/search/all?q=`、兼容 `GET /api/search?q=`。
- 数据：线路聚合及兼容资产表。
- 测试：后端搜索测试、`acceptance.spec.ts`、线路 E2E。
- 注意：隐藏 IP 身份名称和记账密码不进入线路搜索。

### A3. 基础链路与完整编辑

- 职责：编辑有序前置、IX、落地等基础步骤，允许直接填写当前已知字段。
- 路径：`BusinessRouteEditor.vue`、`business_routes.py`、`schemas.py`。
- API：业务线路 POST/PUT/DELETE。
- 数据：RouteStep；可选引用 Host、Endpoint、Panel，但引用不是必需。
- 测试：`v123-task01-editor-modal`、`v123-task04-free-route-fields`、`v124-task01-port-reference-removal`。
- 注意：字段分为协议/转发类型、传输、来源面板、别名和用户备注；不要重新引入强制全局端口选择器。

### A4. 分流配置

- 职责：AI/全流量二选一、多出口、出口归属落地、自动空草稿和空记录过滤。
- 路径：`BusinessRouteEditor.vue`、`RouteSplitOutput`、`BusinessRouteInput`。
- API：随业务线路 POST/PUT 原子保存。
- 数据：`route_split_outputs`，`landing_position` 指向线路步骤位置。
- 展示：`BusinessRouteRecord.vue` 将单出口作为落地后的连续卡片，将多出口作为并行分支；编辑器视觉连续但 payload 仍分成 `steps` 与 `split_outputs`。
- 测试：`v123-task02-split-config`、`v126-task02-split-auto-expand`、`v130-task01-route-split-cards`。
- 注意：自定义补充信息独立；不能把多出口画成串行链；模式切换不能清空出口；多个落地不能猜测归属。

### A5. 关系图

- 职责：按需查看线路结构、节点选择、拖动、内联/直接字段编辑。
- 路径：`BusinessRouteGraph.vue`、`BusinessRouteGraphCreator.vue`、Cytoscape/Dagre。
- 数据/API：使用当前业务线路 JSON，保存仍走业务线路 PUT。
- 测试：`v12x-task2-graph-edit`、v1.2.2/v1.2.3 图测试、`v125-graph-light-blue`。
- 注意：保持用户拖动布局；清爽浅蓝节点配色是当前设计基线；关系图不是主数据模型。

### A6. IP 识别库与隐藏提示

- 职责：IP 到服务器名称的独立人工映射；卡片和图上按需提示。
- 路径：`DataManager.vue`、`IpIdentityHint.vue`、`ipIdentities.ts`、`IpIdentity`。
- API：`/api/ip-identities` CRUD。
- 数据：`ip_identities`，规范化 IP 唯一。
- 测试：v1.2.4 三组用例、v1.2.6 视觉用例、后端 IP 测试。
- 注意：映射不写入线路、节点 label 或搜索结果；手机触摸关闭行为有专项回归。

### A7. 兼容资产管理

- 职责：Panel、Host、Endpoint、Connection、Person、Assignment 的维护及旧 JSON 兼容。
- 路径：`DataManager.vue`、`main.py`、`backup.py`、`graph.py`。
- API：对应 `/api/*` CRUD、`/api/backup/*`。
- 注意：这些表仍被历史数据和可选引用使用；不能因线路中心化而直接删除。

## B. 记账系统

### B1. 资源总览与双视图

- 职责：统计总数/7 天内/过期，按服务器列出或按商家稳定分组。
- 路径：`AccountingOverview.vue`、`AccountingResourceRecord.vue`、`ViewToggle.vue`。
- API：resources、merchants、overview。
- 数据：同一份 Resource；视图切换不写库。
- 测试：`v126-task03-accounting-system`、后端 accounting 测试。

### B2. Merchant

- 职责：自由新增、大小写折叠去重、改名和安全删除。
- 路径：`accounting.py`、`accounting_models.py`。
- 数据：Merchant(name, name_key)；一个商家多个资源。
- 删除：RESTRICT；仍被引用返回 409，不级联资源。
- 注意：资源表单可直接输入名称并复用/创建商家。

### B3. Resource

- 职责：一个独立购买资源的名称、来源、地址、联系方式、原币金额、预估 CNY、周期、日期、续费、账号和备注。
- 路径：`AccountingResourceEditor.vue`、`accounting.py`、`accounting_schemas.py`。
- 搜索：名称、商家、获取方式、地址、联系方式、域名、账号、续费网站、备注；不含密码。
- 排序：`sort_order` 固定添加顺序，编辑不移动。
- 注意：日期支持手输和原生日历；币种只允许八种固定值；预估 CNY 按固化汇率自动换算并由后端权威保存。不引用 Route/Node/IPIdentity，不同步外部数据或实时汇率。

### B4. 到期提醒

- 职责：按 Asia/Shanghai 自然日计算过期、今天、1–7 天、未来、未记录。
- 路径：`accounting.py::expiration`、AccountingOverview。
- API：`GET /api/accounting/overview`。
- 测试：0、1、7、8、负数和空值边界。

### B5. 账号密码

- 职责：Fernet 认证加密、默认隐藏、主动 reveal/复制。
- 路径：`credential_crypto.py`、Resource.password_ciphertext、编辑器/记录组件。
- API：`POST /api/accounting/resources/{id}/password/reveal`，需要 Session+CSRF。
- 注意：列表/详情不返回密文或明文；密钥不进 Git；恢复数据库必须匹配密钥。

### B6. 记账备份恢复

- 职责：独立 SQLite 在线备份、完整性检查、恢复前回滚副本和密钥一致性。
- 路径：`accounting_backup.py`、`BackupView.vue`、`deploy/sqlite_backup.py`。
- API：`/api/accounting/backup/*`。
- 注意：绝不覆盖线路库。

## C. 数据层

### C1. 线路数据库

- 路径：`database.py`、`models.py`、`migrations.py`。
- 文件：`lineatlas.db`，当前 schema 7。
- 特性：独立 Engine/Session、foreign_keys=ON、WAL、版本化加法迁移。
- 验证：迁移测试、JSON 往返、integrity/FK pragma。

### C2. 记账数据库

- 路径：`accounting_database.py`、`accounting_models.py`、`accounting_migrations.py`。
- 文件：`accounting.db`，当前 schema 5。
- 特性：独立 Engine/Session/迁移表，不含线路外键。

### C3. JSON 兼容

- 路径：`backup.py`。
- 格式：当前导出仍以 `lineatlas.v1` 为兼容标识；导入支持当前与旧结构。
- 注意：JSON 只覆盖线路业务，不包含 accounting.db。

## D. 认证与安全

- 管理员：User + Argon2id；首次 setup 只允许无用户时执行。
- Session：随机 token、数据库只存 SHA-256、HttpOnly/Secure/SameSite Cookie。
- CSRF：所有状态变更比对 `X-CSRF-Token`。
- API 生命周期：`api.ts` 超时/取消，后端明确状态码。
- 日志：不记录密码/密钥；前端不向 Console 写凭据。
- 安全 Header：FastAPI 与 Caddy 双层补充。
- 测试：认证、CSRF、密码密文、reveal、搜索排除和失败密钥。

## E. 运行层

- FastAPI/Uvicorn：`backend/app/main.py`、`deploy/lineatlas.service`。
- Vue/Vite：`frontend/`；构建产物不入 Git。
- Caddy：`deploy/Caddyfile` 是脱敏模板。
- 手动双库备份：`deploy/sqlite_backup.py`；默认部署不启用 timer 或 cron。
- 健康检查：`GET /api/health`。
- 安装/部署/升级/回滚：分别阅读 `INSTALLATION`、`DEPLOYMENT`、`UPGRADE`、`ROLLBACK`。
- 维护注意：生产操作先检查存储、D 状态进程、I/O pressure，再进行备份和发布；异常时停止而不是重启整机。
