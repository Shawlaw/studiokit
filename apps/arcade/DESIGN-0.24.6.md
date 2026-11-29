# Arcade 0.24.6：恢复、异步加载与结构化错误

- 版本：0.24.6 / SW `studiokit-arcade-0.24.6-v1`
- 基线：0.24.5 候选 `a8a8c65`
- 状态：本地发布候选，未 push、未发布、无 `PUBLISH_TO_MAIN`
- 验证：[`INTEGRATION-0.24.6.md`](../../docs/arcade-life/INTEGRATION-0.24.6.md)

## 1. 变更

- 新增纯 UMD `career/loader-gate.js`：按 key 的 single-flight、失败可重试、重复点击幂等；调用方显式提供时间，模块无 DOM/网络/存储副作用。bridge 在面板打开链路上记录 begin/success/failure，并提供只读 `loaderStatus()` / `retryCareerUi()`。
- 新增纯 UMD `career/migration.js`：旧档快照的幂等 `plan/apply`，只规划既有 discovery 行内的 profession v1 加性字段；保留 run/receipt、资产、flags 与真实 ID，不写 flags、不重发奖励、不伪造日期。bridge 暴露只读计划/应用门面，实际写仍须业务事务校验。
- 新增纯 UMD `career/error-codes.js`：九类结构化错误到戏内文案与可执行 recovery 的映射；`uiUnavailable()` 与港口接单失败提示复用文案，不泄漏内部 ID/状态词；`returnTo` 不参与授权。
- SW `CORE_PATHS` 加入三个新模块，保持离线一致；版本链同步 0.24.6。

## 2. 不变量

- 不新增 IndexedDB store、localStorage key 或 Schema；`contentVersion 0.18.0`、`professionVersion 1`、IDB v1 / 11 stores、经典玩法数值与存档 ID 不变。
- 不修改 objective、reward、unlock、tier、commissionId、章节 gate 与既有 action contract。
- 迁移只做纯计划/快照变换；跨标签票据与并发提交仍由 career-db/commission-core 事务裁决。
- 错误文案不展示内部状态码、长 ID或未接受职业；未发现内容零泄漏。

## 3. 回滚

回退三个新模块、bridge/town/SW 接线、版本链与相关测试/文档至 `a8a8c65`。无数据迁移；新模块为加性。生产回退仍需递增 SW `VERSION` 并验证双端缓存切换。
