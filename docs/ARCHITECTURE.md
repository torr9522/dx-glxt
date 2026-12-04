# Architecture

## System view

```mermaid
flowchart LR
    B[Browser: Vue 3 SPA] -->|HTTPS /api| C[Caddy]
    C --> F[FastAPI]
    F --> A[Authentication and CSRF]
    F --> L[Line system]
    F --> R[Accounting system]
    L --> LD[(lineatlas.db\nschema 7)]
    R --> AD[(accounting.db\nschema 5)]
    R --> K[Fernet key file]
    O[Operator or authenticated UI] --> SB[SQLite Backup API]
    SB --> LD
    SB --> AD
    SB --> K
```

`frontend/dist` 由 FastAPI 在构建存在时挂载；开发期可由 Vite 独立提供页面。Caddy 终止 TLS 并反向代理到只监听本机的 Uvicorn。示例部署域名使用 `dx-glxt.example.com`。

## Frontend

`frontend/src/main.ts` 创建 Vue 应用；`router.ts` 定义 `/routes`、`/manage`、`/accounting`、`/backup`，根路径和未知路径回到线路总览。`App.vue` 负责认证门、桌面分组侧栏和手机导航。

主要容器：

- `RouteOverview.vue`：线路列表、搜索、按线路/按使用者和编辑器/关系图入口。
- `BusinessRouteEditor.vue`：有序基础步骤、分流模式、纯前端出口草稿、多出口与保存校验。
- `BusinessRouteGraph.vue`：Cytoscape 关系图、布局保持、节点检查和字段编辑。
- `DataManager.vue`：兼容资产、使用者、分配和 IP 识别 CRUD。
- `AccountingOverview.vue`：资源统计、提醒、搜索、按服务器/按商家和商家管理。
- `BackupView.vue`：线路 JSON/快照与独立记账 SQLite 备份区域。
- `ViewToggle.vue`：两个系统共用的视图切换 UI，不持有业务数据。

`frontend/src/api.ts` 统一请求、CSRF Header、超时和 AbortSignal。请求竞态由调用侧用序列号/取消保护，避免旧响应覆盖新页面状态。

### Temporary expansion state

线路详情、记账资源详情和商家分组展开都只属于当前查看会话。它们保存在各页面组件的局部 `ref` 中，不写 URL、localStorage 或 sessionStorage；`KeepAlive` 页面在 `onActivated` / `onDeactivated` 时清空这些值。线路搜索词和视图模式仍由 URL query 表达，记账搜索词与视图模式仍由缓存组件保留，因此重置展开不会误清业务筛选。编辑器和关系图弹窗在同一页面内打开/关闭，不触发整页展开重置。

### Typography system

全站字体架构集中在 `frontend/src/styles.css`。`:root` 定义页面标题、模块标题、卡片标题、正文、表格、控件、标签、导航、按钮、状态、辅助信息和元数据的语义 tokens；各组件通过末尾的 semantic typography bindings 映射到这些角色，而不是用通配选择器强制同一字号。

正文基准为 15px，表格和导航至少 14px，表单输入为 15px，状态与辅助信息为 12–13px。桌面页面标题为 26px，手机页面标题为 24px。数字、日期、金额、IP 和端口使用 `tabular-nums`，系统字体栈不依赖外部 CDN。Cytoscape 节点标签为 14px、边标签为 12px；节点名和地址加入仅影响显示的软换行机会，以在不改变 Dagre 布局的前提下避免长标签互相覆盖。

Playwright 的 `v127-typography.spec.ts` 在桌面和手机触摸视口遍历主要页面、弹窗、下拉与空状态，记录可见的 12px 以下文字并保存前后截图。字号调整仍需人工检查换行、遮挡和触控区域，自动计算值不能替代视觉验收。

### Icon system

Vue 界面图标来自 Lucide 官方支持包 `@lucide/vue`。各组件按图标名称做静态命名导入，保留 Vite/Rollup tree-shaking；不得从全量图标对象动态查找，也不以 Emoji 替代业务命令图标。尺寸、线宽和颜色继续由既有组件属性与 CSS 决定，因此升级图标数据不会改变导航、按钮和工具栏的布局契约。

### Frontend loading boundaries

Vue Router 对线路总览、数据管理、记账和备份四个页面使用动态导入；登录外壳只包含认证、导航和公共 API 代码。线路总览中的完整线路编辑器、关系图编辑器和关系图创建器也按弹窗入口动态加载，因此只查看线路列表不会下载 Cytoscape。

关系图依赖通过 Vite 的两个稳定 manual chunks 分为 `graph-engine`（Cytoscape）和 `graph-layout`（Dagre 适配及其依赖）。它们仍由关系图组件动态引用，不会进入线路首屏，也没有把公共代码拆成大量微小请求。新增页面应先使用路由级动态导入；只有明显大型且真正按交互打开的模块才增加组件级边界。

## Backend

`backend/app/main.py` 创建 FastAPI、执行两个迁移、注册安全 Header 和路由。线路 CRUD 的兼容 API 留在 `main.py`；业务线路聚合 API 在 `business_routes.py`；记账 API 在 `accounting.py`。

```mermaid
sequenceDiagram
    participant UI as Vue UI
    participant API as FastAPI
    participant Auth as LoginSession
    participant DB as SQLite Session
    UI->>API: Request + HttpOnly session cookie
    API->>Auth: hash token and load session
    Auth-->>API: user + csrf_token
    opt mutating request
      UI->>API: X-CSRF-Token
      API->>Auth: constant-time CSRF compare
    end
    API->>DB: SQLAlchemy transaction
    DB-->>API: model/result
    API-->>UI: JSON or explicit HTTP error
```

读取 API 需要有效 Session；新增、修改、删除、恢复和密码 reveal 还需要 CSRF。公开 API 只有 health、setup/login 以及 SPA 静态入口。

## Authentication

管理员密码使用 `pwdlib` 推荐的 Argon2id 哈希。浏览器只持有随机原始 Session Token；数据库保存 SHA-256 token hash、CSRF token 和到期时间。Cookie 为 HttpOnly、SameSite=Strict，生产要求 Secure。登录失败按来源地址在进程内做 15 分钟/8 次限制。

## Database isolation

```mermaid
flowchart TB
    BR[Business routes API] --> LS[Line SessionLocal]
    MG[Management/IP API] --> LS
    AU[Users and sessions] --> LS
    AC[Accounting API] --> AS[AccountingSessionLocal]
    LS --> LDB[(lineatlas.db)]
    AS --> ADB[(accounting.db)]
```

两个 Engine 均为 SQLite 开启 foreign keys 与 WAL。它们没有 SQLAlchemy relationship、外键或自动同步。管理员认证位于线路库；记账路由复用认证依赖，但业务查询使用独立记账 Session。

## Line and split data flow

`BusinessRouteInput` 携带线路字段、`steps`、`split_outputs` 和人员。保存时在单个线路事务中校验可选 Host/Endpoint/Panel 引用，重建该 Route 的有序步骤、分流出口和人员关联。基础链路与出口是不同表；出口通过 `landing_position` 指向当前线路内的落地步骤位置。

选择分流模式且没有出口时，前端立即插入一个空草稿。保存前完全空白草稿被过滤；填写任一业务字段但缺少名称会阻止保存。模式切换不删除草稿或已有出口。

`BusinessRouteRecord.vue` 将两个独立集合组合成一条可读的完整链路，但不改变存储模型：无出口时只渲染基础步骤；单出口作为落地后的连续卡片；多出口作为落地后的并行分支区域，每个出口仍是独立 `RouteSplitOutput`。`BusinessRouteEditor.vue` 同样把基础步骤和分流配置放在一个连续的编辑区域中，保存契约仍分别提交 `steps` 与 `split_outputs`。桌面多出口会收紧基础卡片宽度以同屏展示分支，手机则按连接方向纵向排列。

## Relationship graph

关系图数据来自已加载的业务线路对象。前端把基础步骤和分流出口转换为 Cytoscape nodes/edges，Dagre 负责初始布局。用户拖动后的坐标保存在组件状态；字段更新后的快照合并不会强制重新布局。IP 识别映射由独立 API 加载，只用于 Hover/触摸 Tooltip，不写入节点 label。

## IP identity flow

`IpIdentityInput` 用 Python `ipaddress` 规范化 IPv4/IPv6；`ip_address` 唯一。前端按规范化地址建立 Map，线路卡片和关系图只在交互时显示服务器名称。服务器名称不自动进入线路数据，搜索接口明确排除该隐藏名称。

## Accounting and credential flow

```mermaid
sequenceDiagram
    participant UI
    participant API as Accounting API
    participant F as Fernet
    participant DB as accounting.db
    UI->>API: Save resource + optional password
    API->>F: encrypt(password)
    F-->>API: authenticated ciphertext
    API->>DB: store ciphertext only
    UI->>API: POST password/reveal + CSRF
    API->>DB: load ciphertext
    API->>F: decrypt
    F-->>API: plaintext for this response only
    API-->>UI: plaintext; UI hides by default
```

列表和普通详情不返回明文或密文，只返回 `has_password`。主动 reveal 才解密。搜索不匹配密码，但包含独立的非敏感 `contact` 联系方式。日期以 `Asia/Shanghai` 的自然日计算，今天和未来 1–7 天属于提醒边界，过去日期为已过期。资源金额保留原币种值；`estimated_cny` 由购买金额与固化汇率自动计算，前端即时只读展示，后端保存时权威重算。运行时不访问汇率 API。

## Backup and restore

线路页面支持 `lineatlas.v1` JSON 导出/导入和线路快照。记账页面使用独立 SQLite 在线备份；恢复前先创建同库回滚备份。按需运行的手动脚本分别对两个数据库调用 `sqlite3.Connection.backup`，随后检查 `integrity_check` 与 `foreign_key_check`。Fernet 活动密钥与恢复副本必须一致。默认部署不安装或启用定时备份。

恢复流程禁止跨库：线路备份不能写到记账库，记账备份不能写到线路库。记账库恢复还必须恢复与密文匹配的密钥。

## Runtime

- `deploy/lineatlas.service`：受限 systemd 服务用户、只读系统目录、仅数据目录可写。
- `deploy/Caddyfile`：TLS 入口、安全 Header 和本机反向代理示例。
- `deploy/sqlite_backup.py`：由操作员按需触发双数据库在线备份；默认无 timer 或 cron。
- `/api/health`：进程与版本健康检查。

部署、升级和回滚详见对应文档；公开模板不代表任何真实生产地址。

### CI Artifact boundary

构建边界位于 GitHub Actions。CI 安装 Node/npm 与测试工具，完成 Vue 构建、后端
测试、完整 Python hash lock、binary-only wheelhouse、SBOM 和 provenance。
生产边界仅接收最终 `frontend/dist`、后端运行源码与 wheelhouse，不含
`node_modules`、Playwright、pytest、编译器、真实数据库、环境文件或 Fernet key。

生产目录采用 `/opt/lineatlas/releases/vX.Y.Z` + 原子 `current` symlink；
`/opt/lineatlas/venv` 是直接在最终路径创建的唯一运行 venv。数据库、备份和密钥
固定在 `/var/lib/lineatlas`，不随 release 切换。
