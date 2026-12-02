# API reference

基准前缀为 `/api`。除 `/health`、首次 `/auth/setup` 和 `/auth/login` 外，所有 API 需要有效的 `lineatlas_session` HttpOnly Cookie。所有写操作还需要 `X-CSRF-Token`，值来自认证状态/登录响应。

常见错误：400 参数/路径关系错误；401 未登录或过期；403 CSRF；404 不存在；409 唯一约束或依赖冲突；422 Pydantic 校验/恢复校验；429 登录限流；500 备份或解密失败。

## Health and authentication

| Method | Path | Request / response | Auth |
|---|---|---|---|
| GET | `/health` | `{status, version}` | Public |
| GET | `/auth/status` | setup 状态；登录时返回 username/csrf | Optional |
| POST | `/auth/setup` | `{username,password,confirm_password}`；仅无用户时创建管理员 | Public, one-time |
| POST | `/auth/login` | `{username,password}` → auth payload | Public, rate limited |
| POST | `/auth/logout` | 清 Session/Cookie | Session + CSRF |

## Business routes

`BusinessRouteInput`：`name` 必填；可选 `notes/status/expires_on/tags/source/split_mode/extra_data`；`steps[]`；`split_outputs[]`；`people[]`。Step/Output 支持 label、role/landing_position、address、domain、port、protocol、protocol_type、transport、panel_name、aliases、notes 和可选资产 ID。

| Method | Path | Result | Auth |
|---|---|---|---|
| GET | `/business-routes` | 按 `sort_order,id` 的完整线路数组 | Session |
| POST | `/business-routes` | 创建并返回完整线路 | Session + CSRF |
| PUT | `/business-routes/{route_id}` | 原子替换线路聚合内容 | Session + CSRF |
| DELETE | `/business-routes/{route_id}` | `{ok:true}` | Session + CSRF |
| GET | `/business-routes/search/all?q=` | `{query,total,results}` | Session |

## IP identity

请求为 `{ip_address, server_name}`；IP 会规范化，重复地址返回 409。

| Method | Path | Auth |
|---|---|---|
| GET | `/ip-identities` | Session |
| POST | `/ip-identities` | Session + CSRF |
| PUT | `/ip-identities/{id}` | Session + CSRF |
| DELETE | `/ip-identities/{id}` | Session + CSRF |

## Compatibility management APIs

以下实体均有 GET collection、POST collection、PUT item、DELETE item；读取需 Session，写入需 Session+CSRF。

| Entity | Prefix | Important request fields |
|---|---|---|
| Panel | `/panels` | name, software, ownership, notes |
| Host | `/hosts` | name, address, region, provider, aliases, role, notes |
| Endpoint | `/endpoints` | host_id, port, protocol, purpose, service_name, panel_id, status, split_mode |
| Connection | `/connections` | upstream/downstream endpoint, panel, forward_type, verification_status |
| Route (legacy) | `/routes` | name, connection_ids, notes, status |
| Person | `/persons` | name, notes |
| Assignment | `/assignments` | person_id, endpoint_id, optional route_id, notes |

依赖中的对象删除返回 409。兼容 Route API 不应替代新的 Business Route 编辑流程。

辅助读取：

| Method | Path | Purpose |
|---|---|---|
| GET | `/stats` | 兼容资产计数 |
| GET | `/search?q=` | 兼容关系搜索 |
| GET | `/contexts/{endpoint_id}` | 端点上下文 |
| GET | `/paths?start_endpoint_id=&end_endpoint_id=` | 可能路径 |
| POST | `/wizard/routes` | 事务式兼容线路向导 |
| POST | `/demo/load` | 显式加载标为 DEMO 的虚构 fixture |

## Line backup and import

| Method | Path | Purpose | Auth |
|---|---|---|---|
| GET | `/backup/export` | 导出 `lineatlas.v1` JSON | Session |
| POST | `/backup/create` | 创建线路 JSON 快照 | Session + CSRF |
| GET | `/backup/list` | 列出线路快照 | Session |
| POST | `/backup/import` | `{data,mode}`，mode 为 replace/merge | Session + CSRF |
| POST | `/backup/restore/{filename}` | 恢复所选线路快照 | Session + CSRF |

JSON 备份不包含 accounting.db。

## Accounting merchants

Merchant 请求为 `{name}`。响应含 id/name/resource_count/timestamps。

| Method | Path | Auth |
|---|---|---|
| GET | `/accounting/merchants` | Session |
| POST | `/accounting/merchants` | Session + CSRF |
| PUT | `/accounting/merchants/{id}` | Session + CSRF |
| DELETE | `/accounting/merchants/{id}` | Session + CSRF；引用中返回 409 |

## Accounting resources

Resource 输入：`name` 必填；可选 `merchant_id/merchant_name`、acquisition_method、address、contact、domain、purchase_amount、currency、billing_cycle、purchase_date、expires_on、renewal_url、compute_spec、disk_spec、server_location、traffic_spec、account、password、clear_password、notes。四个服务器配置字段均为最长 1000 字符的自由文本，空白规范为数据库 NULL。`contact` 是最长 500 字符的自由文本，不做邮箱/URL 格式限制。续费地址中的裸域名自动补 `https://`，Telegram 用户名自动规范为 `https://t.me/...`；客户端只把 HTTP(S) 地址渲染为链接。金额最多 14 位、2 位小数且非负；日期使用 `YYYY-MM-DD`。币种只接受 CNY/USD/HKD/JPY/EUR/GBP/SGD/CAD；付款周期只接受月付/季付/半年付/年付/一次性/其他或空值。`estimated_cny` 不接受手工录入，由服务端按固化汇率计算并在响应中返回。

经过 Session 认证的列表和详情响应均含 `renewal_url/account`，供资源总览直接显示。二者只含 `has_password`，绝不返回密码明文或密文；未认证请求不返回任何资源信息。

续期预览：`GET /api/accounting/resources/{id}/renewal-preview?billing_cycle=年付`，周期只允许月付/季付/半年付/年付，返回 `business_date/original_expires_on/new_purchase_date/new_expires_on/basis`，不写数据库。确认续期：`POST /api/accounting/resources/{id}/renew`，请求为 `{billing_cycle}` 且需 CSRF；服务端按 Asia/Shanghai 当天重算，在同一事务中更新周期和两个日期。

| Method | Path | Purpose | Auth |
|---|---|---|---|
| GET | `/accounting/resources?q=&view=` | 列表和非密码搜索；`view` 可为 `all`（默认）、`overview` 或 `expired` | Session |
| GET | `/accounting/resources/{id}` | 详情（不含密码） | Session |
| POST | `/accounting/resources` | 新建，可直接创建/复用商家 | Session + CSRF |
| PUT | `/accounting/resources/{id}` | 编辑；空 password 保留旧值 | Session + CSRF |
| DELETE | `/accounting/resources/{id}` | 删除资源 | Session + CSRF |
| POST | `/accounting/resources/{id}/password/reveal` | `{password}`，主动解密 | Session + CSRF |
| GET | `/accounting/overview` | totals、alerts、timezone | Session |

到期状态为 `unrecorded/expired/today/within_7_days/future`，并返回 `days_until_expiry`。
每条资源同时返回派生字段 `resource_view=overview|expired`。过期第 1–7 天仍属于 `overview`，从第 8 天起属于 `expired`；两个视图不复制或修改数据库记录。

## Accounting backup

| Method | Path | Purpose | Auth |
|---|---|---|---|
| POST | `/accounting/backup/create` | SQLite 在线备份 + 密钥副本校验 | Session + CSRF |
| GET | `/accounting/backup/list` | 列出记账备份 | Session |
| POST | `/accounting/backup/restore/{filename}` | 恢复并返回回滚备份名 | Session + CSRF |

备份文件名受前缀/后缀和 basename 校验，不能用于跨库恢复。

## Source of truth

路由与校验的最终事实来源是 `main.py`、`business_routes.py`、`accounting.py`、`schemas.py` 和 `accounting_schemas.py`。修改 API 时必须同步更新本文档和前端 contracts。
