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
| `node tools/career_recovery_matrix_test.mjs --allow-not-run` | L1 | 276/276，NOT_RUN 4 | 2.295s |
| `node tools/career_flow_e2e_test.mjs --crossover-only` | L2 | 239/239 | ~58s |
| `node tools/career_cross_profession_arrival_test.mjs` | L2 | 10/10 | ~6s |
| `node tools/career_flow_e2e_test.mjs` | L2 | 658/658 | 180.875s |

矩阵中 E01/E02 由 `career_flow_e2e_test --crossover-only` 与 `career_cross_profession_arrival_test` 以真实业务动作覆盖；E03/E06 由 PWA/backup 专项覆盖，因此在矩阵里显式 `NOT_RUN`，没有用弱夹具伪造 PASS。首次集成时矩阵的 adapter fixture 误查 discovery state 的 `professionProgress`、loader gate 调用未显式传 `now`、备份模块未预热，均已修正；未降低业务断言。

## 3. 未运行 / 未验证

- L3 release / full profile：NOT_RUN（本版本未获发布授权）。
- 真机 / 真人试玩：UNVERIFIED。
- 未 push、未 tag、未部署、未改变仓库可见性。
