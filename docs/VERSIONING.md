# Versioning and Git rules

## Current line

- 当前正式生产版本：v1.3.14 / `release/v1.3.14`，Release Commit `ff87b0782f511e08be105ecf98087699ff8f65d3`。
- 同一 v1.3.14 正式 Artifact 已连续完成两次全新 Debian 12 原生安装、生产部署门禁、v1.3.14 -> v1.3.11 -> v1.3.14 回滚/前滚和隔离灾难恢复演练；v1.3.11 是上一生产回滚基线。
- v1.3.13 在修复内核实际启动后暴露稳定续跑 source identity 校验错误，且在应用与 ACME 前停止；`fix/103-v1314-stable-release-resume` 独立修复并进入 v1.3.14。
- v1.3.12 的正式流式入口在应用安装前发现续跑脚本截断问题，未计入净安装；`fix/102-v1313-stream-installer-persistence` 独立修复并进入 v1.3.13。
- v1.3.12 的手动备份策略、一键安装器、内核重启续跑、安装器测试、安全源、公开 Attestation、venv 权限、ACME 环境和 EXT4 分类均由 `091`–`101` 的独立 Annotated Tag 记录。
- v1.3.11 是 v1.3.14 之前实际运行的生产 Runtime，也是当前验证过的回滚基线；v1.3.13 是紧邻 v1.3.14 的上一正式 Release Tag，但因净安装续跑校验失败而未部署生产，v1.3.12 同样未成为最终生产 Runtime。
- v1.3.10 是更早的历史生产版本；其 Artifact、部署和验收记录属于历史证据，不代表当前 Runtime 或其紧邻前序生产 Runtime。
- v1.3.11 运行修复由 `fix/086-v1311-route-history-context` 标记；`test/084-v1310-legacy-isolation`、`test/085-v1310-v122-dedicated-runner`、`test/087-v1310-search-result-order` 与 `test/088-v1310-dual-create-cleanup` 只维护测试基础设施。
- v1.3.10 的两个运行改动分别由 `fix/080-v1310-edit-context` 与 `feature/081-v1310-row-quick-edit` 标记；`test/082-v1310-edit-context-compat` 只维护测试。
- 线路 schema：7；记账 schema：5。

## Commits

一个独立功能/修复只包含相关源码、测试和文档，使用清晰的 Conventional Commit 风格。不要把多个可独立回滚的任务混入同一 Commit。

## Annotated Tags

- 功能：`feature/NNN-description`。
- 修复：`fix/NNN-description`。
- 正式：`release/vX.Y.Z`。
- QA：历史存在 `qa/*`，用于记录一次验收而不是功能发布。
- Baseline：历史存在 `baseline/*`，不等同正式 release。

所有发布 Tag 必须用 `git tag -a` 创建，并用 `git cat-file -t` 验证结果为 `tag`。编号读取真实 Tag 列表后递增，不猜测、不复用。历史 Tag 不移动、覆盖或删除。

## Release candidates

当前 Git 历史没有可确认的统一 RC Tag 规则，因此不要编造。若引入 RC，应先记录命名、晋级和撤销规则。

## Release process

1. 独立功能 Commit + Annotated Tag。
2. 后端、类型检查、生产构建、迁移/完整性和隔离浏览器测试。
3. 统一真实浏览器回归和数据残留检查。
4. 更新 VERSION/前端版本/健康响应等元数据并创建 release Commit。
5. 创建 `release/vX.Y.Z` Annotated Tag。
6. 部署前备份，部署后健康与真人验收。

正式 Tag 触发 CI Runtime Artifact 构建，但 GitHub Release 页面只在 Artifact
provenance、真实服务器安装和发布验收全部通过后创建。Release 附件必须是该
tag workflow 产生并验证过的 archive 和 detached SHA256，不得本地另行重打包。

## Rollback

代码回滚以发布 Commit/Tag 和同时间点数据备份为一组。加法兼容 schema 可优先切回旧代码；只有明确接受丢弃备份时间之后写入时才回灌数据库。记账库与 Fernet 密钥必须成对恢复。

## Public history note

首次公开前为去除真实生产信息重写了本项目历史。Tag 名称、注释和拓扑保留，但 Commit/Tag object ID 改变。原始私有 `release/v1.2.6` Commit `b3e42d83...` 映射为公开脱敏 Commit `720e30ee73ae077c1cc291405dabd1f2da50f0c7`。映射与 Bundle 只离线保存，不在仓库中发布。
