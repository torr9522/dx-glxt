# Data model

字段以 v1.3.0 SQLAlchemy 模型为准。所有 UUID 主键均为 36 字符字符串；大多数实体带 UTC `created_at` / `updated_at`。

## Line database: `lineatlas.db` (schema 7)

### Panel (`panels`)

`id`; `name`(必填、唯一、索引); `software`; `ownership`(`owned/shared/third_party`); `notes`; `is_demo`。被 Endpoint、Connection 和可选线路节点引用，删除受 RESTRICT 保护。

### Host (`hosts`)

`id`; `name`(必填、唯一、索引); `address`; `region`; `provider`; `aliases`; `role`(`entry/ix/landing/exit/other`); `notes`; `is_demo`。一对多 Endpoint；被线路步骤/出口可选引用时 RESTRICT。

### IpIdentity (`ip_identities`)

`id`; `ip_address`(IPv4/IPv6 规范化、唯一、索引); `server_name`(索引)。独立于 Host 和 Route，无外键。

### Endpoint (`endpoints`)

`id`; `host_id`(必填、RESTRICT); `port`(可空，1–65535); `protocol`(可空); `purpose`; `service_name`; `panel_id`(可空、RESTRICT); `notes`; `status`; `split_mode`; `is_demo`。唯一约束 `(host_id, port, protocol)`。

### Connection (`connections`)

`id`; `upstream_endpoint_id`; `downstream_endpoint_id`; `panel_id`(可空); `forward_type`; `description`; `verification_status`; `is_demo`。端点/面板删除均 RESTRICT；端点对唯一。

### Route (`routes`)

`id`; `name`(必填、唯一、索引); `notes`; `status`; `expires_on`; `tags`; `source`; `split_mode`(`ai/full_proxy/NULL`); `extra_data`(JSON 文本); `sort_order`; `is_demo`。

Route 是业务中心。删除 Route 会 CASCADE 删除 RouteConnection、RouteStep、RouteSplitOutput、RoutePerson；不会删除其引用的全局资产或 Person。

### RouteConnection (`route_connections`)

兼容的 Route/Connection 有序连接表：`route_id`(CASCADE); `connection_id`(RESTRICT); `position`。唯一 `(route_id, position)` 和 `(route_id, connection_id)`。

### RouteStep (`route_steps`)

`route_id`(CASCADE); `position`; `role`; `label`; 可空 `host_id`/`endpoint_id`/`panel_id`(RESTRICT); `address`; `domain`; `port`; `protocol`; `protocol_type`; `transport`; `panel_name`; `aliases`; `notes`。唯一 `(route_id, position)`。

直接字段是业务快照；可选引用用于复用已知资产，不要求先创建全局对象。

### RouteSplitOutput (`route_split_outputs`)

字段与 RouteStep 的网络/显示字段一致，另有 `landing_position` 指向同一线路中的落地步骤位置。`route_id` CASCADE，资产引用 RESTRICT，唯一 `(route_id, position)`。基础链路和分流出口不混表。

### RoutePerson (`route_people`)

`route_id`(CASCADE); `person_id`(RESTRICT); `notes`。唯一 `(route_id, person_id)`，用于按使用者投影。

### Person (`persons`)

`id`; `name`(唯一、索引); `notes`; `is_demo`。

### Assignment (`assignments`)

兼容的人员/端点分配：`person_id`、`endpoint_id`、可空 `route_id` 均 RESTRICT；`notes`; `is_demo`。

### User / LoginSession

- User：`username` 唯一；`password_hash` 为 Argon2id，不保存密码。
- LoginSession：`user_id` CASCADE；`token_hash` 唯一；`csrf_token`; `expires_at`; `created_at`。浏览器原始 token 不入库。

### Migration history

`schema_migrations(version, applied_at)` 记录版本。源码可确认：

- schema 2：可选 IX/端点及分流相关兼容改动。
- schema 3：业务线路字段、RouteStep、RoutePerson 等线路中心化结构。
- schema 4–7：按后续版本逐步加入分流输出、自由字段、排序和 IPIdentity；精确 SQL 以 `migrations.py` 为准。

迁移只向前执行并在 ORM 建表前运行。任何新变更都必须追加版本，不得修改已发布迁移语义。

## Accounting database: `accounting.db` (schema 5)

### Merchant (`merchants`)

`id`; `name`(必填、索引); `name_key`(trim+casefold、唯一、索引); 时间戳。一对多 Resource。删除商家时 Resource 外键为 RESTRICT；API 在删除前返回 409。

### Resource (`resources`)

`id`; `name`(必填); 可空 `merchant_id`(RESTRICT); `acquisition_method`; `address`; 可空 `contact`(String 500); `domain`; `purchase_amount`(Numeric 14,2、非负); `estimated_cny`(Numeric 14,2、非负、可空); `currency`; `billing_cycle`; `purchase_date`; `expires_on`; `renewal_url`; 可空 `compute_spec`、`disk_spec`、`server_location`、`traffic_spec`(TEXT); `account`; `password_ciphertext`; `notes`; `sort_order`; 时间戳。

`password_ciphertext` 只保存 Fernet 密文。API 列表/详情不返回该字段；`sort_order` 固定添加顺序。Resource 不包含 Route、RouteStep、Connection、Host、Endpoint 或 IpIdentity 外键。

### Migration history

`accounting_schema_migrations(version, applied_at)` 由 `accounting_migrations.py` 管理，独立于线路 schema。schema 1 建立 Merchant/Resource；schema 2 以加法迁移增加可空 `estimated_cny`；schema 3 将非标准旧币种规范为 USD，并按固化汇率重算已有预估 CNY；schema 4 以加法迁移增加可空 `contact`；schema 5 以加法迁移增加四个可空服务器配置 TEXT 字段，旧记录保持 NULL。

## Delete and isolation rules

- 删除线路不会删除 Person、Host、Endpoint、Panel 或记账资源。
- 删除记账资源不会修改任何线路表。
- 被资源引用的 Merchant 不能删除；不会级联资源。
- 两个数据库的备份、恢复和完整性检查必须独立执行。
- Fernet 密钥不是数据库字段；恢复记账库时必须同步验证密钥恢复副本。
