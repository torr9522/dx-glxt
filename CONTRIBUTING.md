# Contributing

DX-GLXT 当前没有选择开源许可证。公开可读不代表已授予修改或再分发权；提交贡献前请先确认维护者接受方式。

开发前阅读 `AGENTS.md` 与 `docs/CURRENT_BASELINE.md`。保持单一变更范围，基于隔离数据库测试，不提交任何真实环境信息。新增数据库字段必须提供版本化迁移和回滚说明；新增依赖必须说明必要性、锁定版本并核对许可证。

提交应使用清晰的 Conventional Commit 风格，例如 `feat(accounting): ...`、`fix(routes): ...`、`docs(public): ...`。Pull Request 应说明问题、设计取舍、修改文件、测试结果、数据迁移和已知限制。

最低检查：

```bash
.venv/bin/pytest -q backend/tests
npm --prefix frontend run build
```

UI 修改还需桌面和手机触摸浏览器验收。禁止上传真实数据库、密钥、生产地址、真实线路、Cookie、Session、Trace 或截图。
