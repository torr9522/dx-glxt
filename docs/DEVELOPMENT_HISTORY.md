# Development history

本历史来自 Git Commit、Annotated Tag、源码和正式交付报告。无法由证据确认的动机或日期会明确标注。Commit ID 为首次公开前脱敏重写后的公开历史 ID。

## v1.0 baseline — 关系管理起点

- 问题/原设计：初始 LineAtlas 以 Panel、Host、Endpoint、Connection、Route、Person、Assignment 关系为中心。
- 方案：建立可运行基线、认证、关系搜索、路径与图形查看。
- Commit：`e986f40`；Tag：`baseline/v1.0.0`。
- 限制：仓库没有 `release/v1.0.0`；更早发布过程未能从现有证据确认。

## v1.1.0 — 搜索、导航、管理和品牌

1. `8bdc363` / `feature/001-assignment-partial-search`：Assignment 备注进入搜索，端口支持前缀匹配。
2. `1b75bc1` / `feature/002-optional-fields-wizard-api`：可选 IX、schema 2、JSON 往返和事务线路向导。
3. `6b21fc5` / `feature/003-search-navigation-graph`：URL 搜索状态、历史导航、节点检查和图恢复控制。
4. `042301a` / `feature/004-management-workflow`：明确加载/失败状态、安全表单和保存前审阅。
5. `779c221` / `feature/005-dx-glxt-light-theme`：从历史品牌转为 DX-GLXT 白底浅蓝视觉。

`release/v1.1.0` 指向 `85afbbe`。QA Tag 记录了隔离桌面/手机回归，但 QA Tag 不属于公开功能/正式 Tag 发布集合。

## v1.1.0-patch1 — 使用者搜索上下文

- 问题：使用者/Assignment 搜索未充分展示直接分配端点的上下文。
- 方案：`c2f78e1` / `feature/006-person-search-context` 扩展直接上下文并默认展开相关线路。
- 正式节点：`2d1a00f` / `release/v1.1.0-patch1`。

## v1.2.0 — 自由画布停止与业务线路中心化

- 曾尝试：`161b90d` / `feature/007-v120-canvas-data-model` 引入自由画布/卡片模型。
- 决策：下一提交 `003987b` 明确 Revert。自由画布没有进入正式版本；原因的完整产品讨论未能从 Git 单独确认，最终源码显示主线改为业务线路中心化。
- 数据方案：`96451d6` / `feature/008-v120-line-centric-data` 增加 Route 业务字段、有序 RouteStep、RoutePerson 和兼容迁移。
- UI 方案：`c6d9968` / `feature/009-v120-route-workspace` 让线路总览成为主工作区，提供按线路/按使用者、展开编辑、全局搜索和按需 Cytoscape 图。
- 测试：当时 Tag 证据记录 23 个后端测试及桌面/手机回归。
- 正式节点：`2a78eec` / `release/v1.2.0`，schema 3。
- 取舍：保留旧 Connection/Assignment/API/JSON 兼容，不强制合并全局资产。

## v1.2.1 — 首页、图编辑和入口收敛

- `99db283` / feature 010：清理首页残留搜索状态并改善线路可读性。
- `dd1812d` / feature 011：关系图内联编辑、替换和顺序控制。
- `ed74ac6` / feature 012：移除不可达搜索组件和重复旧向导 UI，明确页面入口。
- `823ca9a` / feature 013：表单与关系图两种线路创建入口。
- `748f4ed` / fix 014：更新节点后保留手动拖动布局。
- Tag：`release/v1.2.1` 指向 `67716ef`；Tag 日期为 2026-11-26。历史 Tag 消息提到当时生产部署受主机存储恢复影响；更多细节不在公开证据中推断。

## v1.2.2 — 请求生命周期和关系图直接编辑

- 问题：启动/API 失败可能长时间无反馈，旧响应可能覆盖新状态；图中修改需绕行完整编辑器。
- `03a65f8` / feature 015：有界请求生命周期、超时/取消与错误展示。
- `c15166f` / feature 016：关系图检查器直接编辑节点字段。
- 正式节点：`e9a8cb5` / `release/v1.2.2`。

## v1.2.3 — 完整线路编辑模型成熟

- `715e89c` / feature 017：完整线路编辑在独立弹窗中进行。
- `8d303a5` / feature 018：基础链路和分流出口分表/分区，出口可归属落地并支持多个。
- `f669f38` / feature 019：统一关系图标签并简化检查器。
- `5862d3c` / feature 020：节点字段自由填写，协议/转发类型、传输、来源面板和用户备注分离。
- `196ef9f` / feature 021：使用 `sort_order` 固定添加顺序，编辑不重排。
- 正式节点：`c48c69a` / `release/v1.2.3`。

## v1.2.4 — 端口引用清理与 IP 身份

- `93b45d4` / feature 022：移除全局 Endpoint 引用选择器，避免录入前理解复杂资产结构；后端兼容保留。
- `1f7defd` / feature 023：独立 IPIdentity 表和 CRUD。
- `f0990a6` / feature 024：卡片/图中的隐藏式 IP 服务器名称提示，且不污染搜索和节点 label。
- `7e21db4` / fix 025、`e51854f` / fix 026：手机 Tooltip 关闭、图焦点和触摸保持修复。
- 正式节点：`e51854f` / `release/v1.2.4`，线路 schema 7。

## v1.2.5 — 关系图浅蓝视觉

- 问题：关系图多色节点与网站白底浅蓝主题不统一。
- 方案：`fd6d7d2` / feature 027 统一默认、Hover、选中、边和箭头色；不改变 Cytoscape 布局/交互。
- 正式节点：`44ece9b` / `release/v1.2.5`。

## v1.2.6 — 可读性、分流草稿与独立记账

### IP 识别视觉

- `8a9e9d8` / feature 028。
- 局部增大标题、IP、服务器名称、行高和触摸目标；不改全站字体或数据。

### AI/全流量分流自动展开

- `0c1fdbb` / feature 029。
- 选择模式后立即创建纯前端空草稿；已有出口不重复；完全空草稿保存时过滤；多出口和无损模式切换保留。

### 独立记账系统

- `add3239` / feature 030。
- 分组导航和通用 ViewToggle；Merchant/Resource；按服务器/按商家；资源搜索、CRUD、到期提醒。
- 新建独立 accounting.db schema 1、Engine/Session/迁移/备份；没有线路外键。
- 密码使用 Fernet；列表和搜索不返回密码，只有 CSRF 保护的主动 reveal。
- 当时完整报告记录 43 个后端测试、桌面/手机触摸 PASS、双库 integrity/FK PASS；真实 iOS Safari NOT TESTED。

正式节点：`720e30e` / `release/v1.2.6`。首次公开前的私人历史中该同义提交 ID 为 `b3e42d83b04d644881074d9902f5d1276fdeee67`；因清除生产信息与原型化 fixture 而重写为公开 ID，功能与 Tag 语义不变。

## First public publication

首次公开发布在 v1.2.6 之后增加知识库、CI 和历史脱敏，不改变 v1.2.6 运行逻辑。原始私有历史通过离线 Bundle 保存；公开历史删除私人原型并用 TEST-NET/虚构值替换真实环境信息。

首次 GitHub CI 暴露出一个迁移测试依赖本机绝对 evidence 路径；本地“全新克隆”仍能看到同机路径，所以没有提前暴露。`b8da78a` / `fix/031-public-ci-migration-fixture` 改为在临时目录构造纯虚构 schema 2 数据并真实迁移到 schema 7，恢复 43 PASS，让测试真正独立于旧会话和私人文件。

公开仓库状态、安全设置和未解决依赖告警以 `CURRENT_BASELINE.md` 为准。

## v1.2.7 — 记账录入与全站字体体系

### 记账资源表单

- 问题：原生日期控件在目标浏览器中不便直接键入，货币允许任意文本，且缺少用户手填的人民币估算。
- 方案：`4fc98c3` / `feature/032-v127-accounting-resource-form` 提供 ISO 文本输入与原生日历按钮双入口；货币固定七种常用值并保留旧值兼容；新增可空 `estimated_cny`。
- 数据：记账 schema 1 → 2 只增加 nullable Numeric(14,2) 列；线路 schema 保持 7。
- 测试：后端增加迁移、币种兼容和金额测试；Playwright 覆盖桌面/手机新增、编辑、回填、详情与清理。

### 全站 Typography

- 问题：历史页面大量使用 7–11px 固定字号，导航、表格、表单、弹窗和关系图层级不一致。
- 方案：`94ee339` / `feature/033-v127-typography-system` 建立语义 tokens 与组件绑定；正文/表格/控件、状态/辅助信息各自保留层级，不使用全局强制字号。
- 关系图：规范 `label` 数据保持不变，新增只用于渲染的软换行 `display_label`，在不改 Dagre 布局和配色的前提下避免长名称/地址重叠。
- 测试：同尺寸前后截图覆盖主要页面和弹窗；最终桌面 26px 页面标题、手机 24px、导航 14px、按钮 15px，可见文字无 12px 以下项。

## v1.2.8 — 固化汇率自动估算人民币

- 问题：v1.2.7 将 `estimated_cny` 设计为用户手填字段，并保留非标准旧币种；实际录入需要根据购买金额自动给出人民币估值。
- 方案：`feed9ee` / `feature/034-v128-accounting-fixed-rates` 将估值改为前端即时只读展示、后端权威计算并持久化。USD 固定为 6.7000；HKD/JPY/EUR/GBP/SGD 由 ECB 2026-11-30 参考汇率换算后固化，CNY 为 1.0000。运行时不访问汇率服务。
- 数据：记账 schema 2 → 3；首次迁移将非标准旧币种规范为 USD，并按固化汇率重算已有记录。线路 schema 继续保持 7。
- 测试：后端覆盖七币种四舍五入、迁移幂等、非法币种和手工估值拒绝；Playwright 覆盖日期双模式、自动估值、币种切换、详情、桌面和手机触摸。

## v1.2.9 — CI 业务日期一致性

- 问题：到期边界测试使用 CI 运行器的本地日期，而产品逻辑使用 `Asia/Shanghai` 自然日；在 UTC 与上海跨日窗口会出现一日偏差。
- 方案：`efa7275` / `fix/035-v129-accounting-business-date-test` 让测试复用产品的 `today_local()`，不改变产品逻辑、API 或数据库。
- 测试：本地定向测试与 45 项完整后端测试通过；远程 CI 结果以 GitHub Actions 实际运行记录为准。

## v1.3.0 — 长期维护专项

### 完整线路展示

- 问题：基础步骤与分流出口在详情和编辑器中被表现为两个无关模块，不能直接读出完整业务连接。
- 方案：无出口只显示基础链路；单出口作为落地后的连续第四卡片；多出口作为落地后的并行分支区域。编辑器把两个既有集合放入连续的完整链路编辑区域。
- 边界：没有修改 `Route`、`RouteStep`、`RouteSplitOutput`、`landing_position`、API 或数据库 schema，多出口仍是独立模型而不是普通步骤。
- 测试：`v130-task01-route-split-cards.spec.ts` 在 1440×900 和 390×844 触摸视口覆盖无出口、AI/全流量单/多出口、修改、删除一个、删除最后一个和保存重开。

### 临时展开状态

- 根因：线路展开 ID 写入 URL query，且线路/记账页面被 `KeepAlive` 缓存；记账数据重载还会默认展开全部商家组。
- 方案：线路、资源和商家组改为页面局部临时状态，在页面激活/停用时清空；不清空搜索、筛选或视图模式，页内编辑器/关系图也不触发重置。
- 测试：`v130-task02-collapse-state-reset.spec.ts` 在桌面和手机触摸视口验证刷新、跨系统切换、后退/前进、搜索保留、资源详情和商家分组。

### 依赖安全治理

- 审计基线：GitHub 显示 23 条 manifest-level Dependabot alerts（12 High、5 Moderate、6 Low），对应 12 个唯一公告；同一运行依赖同时出现在 `requirements.txt` 和通过 `-r` 引用它的开发清单中，因此部分公告重复计数。前端 `npm audit` 为 0。
- 修复：按每个上游公告的最高最低安全门槛，将 `cryptography` 46.0.7 → 50.0.0、`python-multipart` 0.0.20 → 0.0.31、开发依赖 `pytest` 8.3.4 → 9.0.3；独立 `pip-audit` 还发现 FastAPI 0.115.6 间接锁定的 Starlette 0.41.3 有漏洞，因此采用首个官方支持 Starlette 1.0+ 的 FastAPI 0.133.0，并明确固定最高最低安全门槛 Starlette 1.3.1。没有执行 `audit --force` 或无关依赖树升级。
- 兼容边界：应用只使用 Fernet，不使用 cryptography 49/50 发生破坏性变化的旧类型别名、证书或有限域 DH 接口；FastAPI/Starlette 升级以全新 Python 环境、完整后端测试、认证/表单/备份路径和独立 `pip-audit` 作为实际兼容性证据。

### Lucide 官方包迁移

- 根因：npm 已将整个 `lucide-vue-next` 包标记弃用，并明确要求使用官方 `@lucide/vue`，不是单个图标或接口的弃用。
- 方案：迁移到固定版本 `@lucide/vue` 1.84.0；所有组件继续使用原有同名静态导入，保留图标组件属性、CSS 尺寸/颜色/线宽和 tree-shaking，没有引入其他图标库或 Emoji。
- 验证：全局搜索旧包名、TypeScript、生产构建、桌面/手机关键页面 SVG 渲染和 Console 都是独立验收项；包迁移不与后续 Bundle 拆分混合。

### Vite Bundle 按需加载

- 基线：Task 04 后的单一主 JS 为 799.89 kB（gzip 257.59 kB），四个业务页面、编辑器和 Cytoscape/Dagre 都由首屏静态导入。
- 方案：四个顶层页面改为 Vue Router 动态导入；线路表单、关系图编辑和关系图创建使用异步组件；图引擎与布局依赖拆为两个可缓存、仍按需加载的 manual chunks。没有调高 Vite warning 阈值。
- 结果：入口降至 132.17 kB（gzip 50.32 kB），原始体积减少 83.48%、gzip 减少 80.47%；最大按需 chunk 为 graph-engine 419.47 kB，构建不再出现 500 kB warning。桌面和手机网络证据确认首屏不请求记账、数据管理、备份或图引擎。

### Android Chrome 验收规范

- 规则：今后移动发布门槛以 Google Chrome Android 为目标，不再要求 iOS Safari；真实设备与桌面 Chrome 触摸仿真必须分开报告。
- 本轮环境：没有 ADB/实体或授权云手机，因此真实 Android Chrome 为 NOT TESTED；使用 Chrome for Testing 159.0.8154.6、Android 11/Pixel 5 UA、390×844、触摸/粗指针仿真完成 31 PASS，另有 5 个明确 desktop-only SKIP。
- QA 修复：IP 可读性测试改为创建并清理隔离 TEST-NET fixture；旧页面入口测试对齐当前四个手机导航入口；专用短超时套件与默认生产构建分开执行。双库 integrity/FK 通过且 E2E_TEST 残留为 0。

### 付款周期固定 Select

- 根因：资源表单使用 `<input list>` / datalist，浏览器把当前文本和候选建议混合处理，选中后再次打开不稳定，且原选项缺少季付、半年付。
- 方案：新增共享的六值周期定义，新增/编辑统一使用原生 Select（月付、季付、半年付、年付、一次性、其他，可空）；后端 schema 同步拒绝非固定非空值。
- 测试：桌面和手机触摸连续切换全部六个选项，创建、编辑、保存和重新打开；后端覆盖非法周期 422。

### 预估 CNY 文案统一

- 新增、编辑与资源详情将旧中文标签统一显示为“预估 CNY”。
- 这是纯展示文案调整；`estimated_cny` 字段、七币种固定汇率、前端预览和后端权威重算均不变。

### 付款周期与日期软绑定

- 月付/季付/半年付/年付分别是 1/3/6/12 个日历月；目标月无对应日时夹取到月末，不使用固定天数或 UTC 时间戳。
- 选择/切换周期时仅计算一次，以当前编辑会话最近主动修改的日期为锚；两日期均空时，首次输入的有效日期补齐另一个。
- 自动计算后立即恢复独立编辑；手动调整、组件回填和保存都不重算。一次性/其他始终是自由日期模式。

### 服务器资源续期

- 列表和详情均提供续期入口；独立弹窗展示当前资源快照、四种续期周期和保存前的三个日期对比。
- 未到期（含当天到期）从原到期日延长；已过期/无到期日从 Asia/Shanghai 当天起算。服务端权威重算并事务更新周期和两日期。
- 第一版不建账单/订单历史；资源身份、金额、币种、预估 CNY、凭据、密码密文和备注全部保留。

### 资源联系方式与身份布局

- accounting schema 4 以可重复的加法迁移新增可空 `resources.contact`；旧记录保持 NULL/空显示，不修改其他数据。
- 资源身份第三行在桌面端为“联系方式 | 域名”，手机端依响应式表单顺序纵向堆叠。联系方式是不强制格式的独立文本，不与登录账号/备注合并。
- 联系方式进入资源搜索，但搜索响应仍不包含账号和密码；续期只更新周期/日期，`contact` 保留。

## v1.3.5 — 服务器配置与总览排版

- `feature/056-v135-server-config` 独立增加 accounting schema 5、四个可空服务器配置字段及其表单、详情、API、迁移和备份恢复支持。
- `feature/057-v135-resource-overview-links` 独立增加已认证资源总览账号与安全续费链接；密码和密文继续排除，危险协议不生成可点击链接。
- `fix/058-v135-resource-grid-alignment` 独立统一资源表头、数据和操作列的 Grid 轨道，并提供移动端纵向回退；不改变字段或 API。
- `feature/059-v135-route-card-rows` 独立把线路连续表格视觉改为有间距的卡片行；字段、顺序、搜索、筛选、视图、展开、编辑、API 和 schema 均保持不变。
- 四项功能可分别回滚；正式 `release/v1.3.5` 仅在完整 CI、Artifact 与部署门禁通过后建立发布事实。

## v1.3.6 — 固化汇率刷新与 CAD

- `feature/061-v136-fixed-rates-cad` 将面板八种货币统一到加拿大央行 2026-12-01 日均汇率；通过 CAD 官方报价交叉换算为 CNY 并固化四位小数。
- 新增 CAD 选择、前端即时估值和后端权威计算；`10 CAD` 预估为 `46.71 CNY`，AUD 等未知币种继续拒绝。
- 运行时不访问外部汇率服务；线路 schema 保持 7，记账 schema 保持 5，历史已存估值不在启动时批量改写。

## v1.3.7 — 关系图地址与端口分行

- `fix/063-v137-graph-label-lines` 将关系图节点的地址和端口拆成独立标签行，完整 IPv4 不再因点号软换行，端口统一使用 `端口 数值`。
- 画布标签不再显示重复的 `ⓘ`；节点 Hover/触摸归属 Tooltip、右侧详情信息按钮、选择、编辑和拓扑数据保持不变。
- 线路 schema 仍为 7，记账 schema 仍为 5；本次没有 API、数据库或业务数据变更。

## v1.3.8 — 资源到期生命周期与列表层级

- `fix/065-v138-expiry-status-colors` 独立统一上海业务日期状态、文字和浅蓝底色；`feature/066-v138-expired-resource-view` 独立增加七天宽限和互斥的派生过期视图，不复制或搬迁记录。
- `feature/067-v138-merchant-first-column` 与 `feature/068-v138-resource-second-column` 分别调整共享列表第一、第二列；`feature/070-v138-inline-address-copy` 独立增加紧凑的精确地址复制交互。
- 五项运行变更可分别回滚；线路 schema 仍为 7，记账 schema 仍为 5，关系图和真实业务数据不变。`test/069-v138-resource-empty-label` 与 `test/071-v138-expiry-mobile-navigation` 仅维护测试契约。

## v1.3.9 — 资源金额列与商家录入交互

- `feature/073-v139-resource-amount-grid` 为资源总览和过期资源增加共享金额列；原始金额/币种和已有预估 CNY 直接展示，固定汇率、估值计算和 schema 不变。
- `feature/075-v139-merchant-first-form` 独立交换编辑器首行字段顺序；`feature/076-v139-currency-option-labels` 只本地化编辑器币种文案，CNY 和真实代码值不变。
- `feature/077-v139-merchant-combobox` 用有界可搜索 Combobox 替换原生 datalist，显式确认新增商家并优先复用规范化完全匹配记录；键盘、ARIA、内部滚动与事务回滚均有回归覆盖。
- 四项运行变更可分别回滚；线路 schema 仍为 7，记账 schema 仍为 5。`test/074-v139-resource-amount-compat` 与 `test/078-v139-amount-grid-compat` 仅更新历史测试契约。

## v1.3.10 — 资源编辑上下文与行级快捷编辑

- `fix/080-v1310-edit-context` 以稳定资源 ID 保存编辑入口、展开状态和相对视口锚点，在异步 refetch 后恢复行位置与焦点；保存、取消和失败不会清空搜索、分组或当前资源范围。
- `feature/081-v1310-row-quick-edit` 在共享资源行中把“编辑”放在“续期”左侧，复用原编辑器和 API，并阻止行展开与续期事件冒泡；详情区原有编辑、续期和删除保持不变。
- `test/082-v1310-edit-context-compat` 仅让三个历史规格识别保存后已经保持展开的状态，不修改运行行为。线路 schema 仍为 7，记账 schema 仍为 5，真实业务数据不变。

## v1.3.11 — 历史导航语义与测试分层收敛

- `fix/086-v1311-route-history-context` 修复 KeepAlive 线路页在停用期间响应 `/manage` query 并清空缓存状态的问题；浏览器 Back 恢复搜索、视图、状态筛选和可达滚动位置，临时展开状态仍按当前语义重置。
- `test/084-v1310-legacy-isolation` 为 v120 增加唯一 Fixture 和失败安全 teardown；`test/085-v1310-v122-dedicated-runner` 自动准备六线路 DEMO 双库、专用短超时构建和完整性门禁。
- `test/087-v1310-search-result-order` 移除与固定添加顺序冲突的位置断言；`test/088-v1310-dual-create-cleanup` 补齐双模式 Route/Person 的 `afterEach` 清理。四项测试维护不改变运行行为。
- 普通构建最终历史/现代矩阵 98 PASS、26 条件 SKIP、0 FAIL、0 NOT_RUN；v122 专用构建 14 PASS。线路 schema 7、记账 schema 5 和业务数据不变。

## v1.3.12 — 原生一键安装、手动备份与可恢复内核门禁

- `feature/091-v1312-manual-backup-only` 保留双库手动备份/恢复脚本、API 和页面，但新安装不再复制或启用定时备份 timer。
- `feature/092-v1312-one-click-installer` 增加 Debian 12 amd64 原生安装入口；`feature/093-v1312-kernel-reboot-resume` 在安全内核尚未启动时通过一次性 systemd unit 自动重启续跑。
- `test/096-v1312-installer-state-machine` 固定安装、重启和清理状态机；`fix/097`、`fix/098`、`fix/099` 分别修复最小系统安全源、公开 Attestation bundle 解析和最终 venv 权限。
- `feature/100-v1312-acme-environment-selection` 要求显式选择 Staging 或 Production，重复安装不允许从 Staging 静默回退；`fix/101-v1312-ext4-regression-classification` 只把 `6.1.192-1` 标记为命中已知回归，同时仍强制更早的过期内核升级并实际启动当前修复内核。
- 候选真实净机验收覆盖缺失下载工具自动补齐、内核升级/重启/续跑、原生 systemd/Caddy、Staging HTTPS、首次管理员 UI、headed Chrome、幂等拒绝、空双库恢复和再次重启；正式 ACME 请求为零。正式净安装、生产部署和恢复演练不在候选证据中提前宣称完成。

## v1.3.13 — 公开流式入口完整持久化

- 第一次正式 v1.3.12 净安装在应用部署前发现：`bash <(curl ...)` 运行时复制 `${BASH_SOURCE[0]}` 会从已经消费的 pipe 位置生成截断续跑脚本。该轮没有升级内核、安装应用或请求证书，不计入连续净安装。
- `fix/102-v1313-stream-installer-persistence` 先解析正式 Annotated Tag/Commit，再验证同一 Release installer 的 detached SHA256 与 GitHub-hosted Attestation，最后持久化完整脚本；archive Attestation 复用同一验证函数。
- 状态机新增 process-substitution 回归，验证持久化脚本字节一致、shell 语法完整以及 source Commit/ref 固定。v1.3.13 以新 Release 从净安装 A 重新开始，不覆盖 v1.3.12 Tag 或资产。

## v1.3.14 — 稳定 Release 内核重启续跑校验

- v1.3.13 正式净安装从最小 Debian 12 自动补齐工具，安装并启动 `6.1.192-3 / 6.1.0-57-amd64` 后，一次性续跑把 root-owned state 中固定的 source Commit/ref 错判为 candidate-only 参数。失败发生在应用、Caddy 和 ACME 之前，不计入连续净安装。
- `fix/103-v1314-stable-release-resume` 只允许稳定 `--resume` 从 mode 0600、root-owned state 接受 SHA40 Commit 和 `refs/tags/release/vX.Y.Z`；新鲜稳定命令仍不能注入 source identity，candidate artifact 参数边界保持不变。
- 自动化新增完整稳定流式入口重启续跑，验证同一 Release 的 installer/archive、完成状态和临时 unit/state 清理。v1.3.14 使用新的不可变 Tag 和 Artifact 从全新系统重新开始净安装 A。
- 同一 v1.3.14 Artifact 的全新安装 A/B 均从最小 Debian 12 开始，分别完成当前安全内核安装和实际启动、自动重启续跑、Staging HTTPS、原生 systemd/Caddy、双库 schema 7/5、无默认备份 timer 与重启复验。最终保留主机只在确认不再重装后显式切换一次 Production ACME。
- 生产 Artifact-only 部署、Gate、v1.3.14 -> v1.3.11 -> v1.3.14 回滚/前滚通过，业务数据摘要未变。维护窗口备份随后在隔离原生主机完成双库/key 恢复、重启和 headed Chrome 验收；恢复目标未接管生产，验收 Fixture 清理后重新匹配原始摘要并停止服务。

## v1.3.4 — 定时备份资产所有权

- 发布切换会以 root 运行 SQLite Backup API；首次生成的 Fernet recovery key 曾因此归 root 所有，后续 `lineatlas` 用户运行的定时备份无法读取。
- 备份工具现在仅在 root 调用时，将每个生成资产的 owner/group 对齐到对应活动数据库或 key；0600 权限、内容一致性和完整性检查保持不变。
- 回归测试覆盖双库备份内容、0600、owner/group 和 key 配对。

### v1.3.4 发布后测试隔离收尾

- `ae042ab` / `fix/054-v134-e2e-real-data-isolation` 修复浏览器测试在真实既有数据环境中的五类假设：Node 侧请求未走 SSH 隧道、关系图字段保存竞态、搜索词碰撞、IP Identity 空表假设和记账空库/备份列表假设。
- 测试使用唯一 fixture，等待明确响应并在失败路径通过 API 精确清理；桌面 Google Chrome 完整回归 21 PASS，Trace 统计 673 次有意义交互，双库测试残留为 0。
- 该提交只修改测试，不改变 `release/v1.3.4` Runtime Artifact；运行版本仍由正式 Tag、Artifact SHA256 和 Attestation 确定。

## v1.3.3 — SQLite 恢复 sidecar 安全

- 真实双库迁移演练发现：仅覆盖 SQLite 主文件但保留旧 `-wal/-shm`，会让旧 WAL 在服务重启时重新应用并替换已恢复页面。
- `rollback.sh` 现在先停止应用，再验证备份，随后仅删除两库对应 sidecar，最后复制主库和配套 Fernet key；不改变 schema 或业务数据模型。
- 回归测试固定“停止服务 → 清理 sidecar → 安装备份”的顺序，并验证清理后所选备份内容保持有效。

## v1.3.2 — E2E 隔离与 Gate v2

- Task 02 不再搜索真实库中的固定“示例”字符串，也不再假定第一条线路或唯一商家组；每个桌面/移动项目创建带唯一后缀的线路、资源和商家，并在 `finally` 中精确清理。
- 历史 E2E 与当前线路总览、分流卡和刷新收起契约同步，空库与存在无关中英文记录两种环境均可运行。
- Artifact `preflight.sh` 废除“任何 D-state 或 PSI avg10 10% 即失败”的 Gate v1，采用持续时间、进度和硬错误联合判断的 Gate v2；短暂压力只记录，内核/EXT4/块错误、只读根和 dpkg 不完整仍为零容忍。

## v1.3.1 — CI Artifact-only 生产发布

三台服务器 I/O 事故审计发现，两台新服务器在应用、pip、npm ci 与数据库迁移
开始前，均在 Debian `npm` 数百包解包/配置阶段进入 D-state/JBD2/PSI 异常。
v1.3.1 因此移除生产前端构建链：GitHub Actions 完成构建、测试、完整 hash lock、
binary-only wheelhouse、双 SBOM、SHA256 与 provenance；生产仅验证并离线安装
运行 Artifact。release 目录不可变，venv 在最终路径创建，数据库和 Fernet key
继续作为独立运行资产。
