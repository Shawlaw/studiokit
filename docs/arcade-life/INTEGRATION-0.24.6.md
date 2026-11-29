# Arcade 0.24.6 集成与验证

- 版本链：0.24.6 / SW `studiokit-arcade-0.24.6-v1`
- 基线：0.24.5 候选 `a8a8c65`；集成分支 `feat/arcade-0.24.6`
- 设计 / 回滚：[`DESIGN-0.24.6.md`](../../apps/arcade/DESIGN-0.24.6.md)
- 状态：候选完成，等待独立复审；未 push、未发布，`PUBLISH_TO_MAIN` 未授权

## 1. 并行实现与所有权

| 任务 | owner / worktree | commit |
|---|---|---|
| C00 loader gate | w9-loader | `99dab98` |
| C01 migration | w10-migration-retry（首派失败、无提交后重派） | `593606c` |
| C02 error codes | w11-errors | `fe0e89b` |
| C03 recovery matrix | w12-recovery | `2a8e810` |
| bridge/town/SW/版本/文档 | coordinator | 本集成提交 |

## 2. 已执行验证

| 命令 | 级别 | 结果 | 耗时 |
|---|---|---:|---:|
| `node tools/career_loader_gate_test.mjs` | L1 | 19/19 | <1s |
| `node tools/career_migration_test.mjs` | L1 | 26/26 | <1s |
| `node tools/career_error_codes_test.mjs` | L1 | 33/33 | <1s |
| `node tools/career_recovery_matrix_test.mjs --logic-only --allow-not-run` | L1 | 275/275，NOT_RUN 0 | 0.207s |
| `node tools/career_recovery_matrix_test.mjs --allow-not-run` | L1 | 276/276，NOT_RUN 7 | 2.426s |
| `py -3 tools/validate_site.py` | L0 | PASS | <1s（复审修复后） |
| `node tools/career_pwa_offline_test.mjs` | L1 | 18/18 | 19.416s（复审修复后） |
| `node tools/career_flow_e2e_test.mjs --crossover-only` | L2 | 239/239 | ~58s |
| `node tools/career_cross_profession_arrival_test.mjs` | L2 | 10/10 | ~6s |
| `node tools/career_flow_e2e_test.mjs` | L2 | 658/658 | 180.875s |

矩阵的 W10 夹具在当前版本均已是 professionVersion 1，实际验证的是 no-op 保真；真实迁移由 `career_migration_test` 覆盖。E01–E07 在本矩阵显式 NOT_RUN，不构成同 SHA 通过证据；映射为：E01/E02 由 crossover/跨职业到港，E03 由 PWA/offline 与 loader-gate 纯状态机，E04/E05 由 full flow 658/658，E06 由 backup/archive 专项，E07 由 flow viewport 与 compact touch 门禁。集成记录不将这些 NOT_RUN 计为 PASS。首次集成时矩阵的 adapter fixture 误查 discovery state 的 `professionProgress`、loader gate 调用未显式传 `now`、备份模块未预热，均已修正；未降低业务断言。

## 2.1 独立复审与修复

首轮 Reviewer：`REQUEST_CHANGES`，1 Blocker（validate_site.py 硬编码 0.24.3）、4 Major（loader/migration 未装载、成功态误记、recovery 不可执行、矩阵覆盖说明过强）。已修复：同步强制版本断言；loader/migration 改为启动期纯模块并真实接入 `openCareerUi`；只用 `ok===true` 记成功，失败记 reason 并可 `retryCareerUi()` 重开；town 按真实 `result.reason` 生成文案与“重新试一次”按钮；修正 PWA 测试版本/预载清单并复跑 18/18；矩阵和集成记录明确 E01–E07 共 7 项 NOT_RUN 不构成同 SHA PASS。修复后 validate_site PASS、纯门禁全绿、full 658/658、crossover 239/239、PWA 18/18。

## 3. 未运行 / 未验证

- L3 release / full profile：NOT_RUN（本版本未获发布授权）。
- 真机 / 真人试玩：UNVERIFIED。
- 未 push、未 tag、未部署、未改变仓库可见性。
