# Arcade 0.24.5 集成与验证

- 版本链：0.24.5 / SW `studiokit-arcade-0.24.5-v1`
- 基线：0.24.4 候选 `3f2f198`；集成分支 `feat/arcade-0.24.5`
- 设计 / 回滚：[`DESIGN-0.24.5.md`](../../apps/arcade/DESIGN-0.24.5.md)
- 状态：候选完成，等待独立复审；未 push、未发布，`PUBLISH_TO_MAIN` 未授权

## 1. 并行实现与所有权

| 任务 | owner / worktree | commit |
|---|---|---|
| B00 next action | w5-next-action | `bce769d` |
| B01 chapter plan | w6-chapter-plan | `e408e57` |
| B02 ending route | w7-ending-route | `a9027f0` |
| B03 origin view | w8-origin-view | `a9f25bc` |
| bridge/town/world-state/版本/文档 | coordinator | 本集成提交 |

## 2. 已执行验证

| 命令 | 级别 | 结果 | 耗时 |
|---|---|---:|---:|
| `node tools/career_next_action_test.mjs` | L1 | 23/23 | <1s |
| `node tools/career_chapter_plan_test.mjs` | L1 | 1349/1349 | 0.870s（worker） |
| `node tools/career_route_planner_test.mjs` | L1 | 214/214 | 2.451s（worker） |
| `node tools/career_ending_route_test.mjs` | L1 | 13/13 | <1s |
| `node tools/career_ending_reducer_test.mjs` | L1 | 35/35 | <1s |
| `node tools/career_origin_view_test.mjs` | L1 | 73/73 | <1s |
| `node tools/career_origin_letter_test.mjs` | L1 | 5/5 | <1s（复审修复后） |
| `node tools/career_profession_view_test.mjs` | L1 | 614/614 | <1s |
| `node tools/career_action_intent_test.mjs` | L1 | 19/19 | <1s |
| `node tools/career_action_resolver_test.mjs` | L1 | 40/40 + 240/240 | <1s |
| `node tools/career_flow_e2e_test.mjs --tower-only` | L2 | 81/81 | 22s |
| `node tools/career_flow_e2e_test.mjs --crossover-only` | L2 | 239/239 | 58.7s |
| `node tools/career_flow_e2e_test.mjs` | L2 | 658/658 | 178.722s |
| `node tools/career_cross_profession_arrival_test.mjs` | L2 | 10/10 | 6s |

## 3. 失败指纹与修复

- 首次集成后全量首航出现 2 个 `RESUME` BLOCKED：sessionStorage 票据在续单后消失。定位为 `attachNextActionV2` 在 C1 阶段提前 `ensureLazyModule('ending')` 触发 ending 模块 configure，扰动本标签票据恢复；改为只在 C4/终局事实出现后按需加载，tower-only 81/81、full 658/658。
- 0.24.4 基线 full 曾残留 `FIRST-ARRIVAL 重开信件不再重播到港面板` FAIL：首单是世界通用工作时，按职业 pending 未被消费。修复为单一 pending 职业允许世界工作消费其首到港；不改票据/奖励。full 658/658。
- 上述修复均未降低断言；未通过“重复整套失败测试”掩盖问题。

## 3.1 独立复审与修复

首轮 Reviewer：`REQUEST_CHANGES`，0 Blocker / 2 Major。M1：`bridge.originLetter()/originIntro()` 仍可能取首次发现源，与 profession-view/world-state 的“首次接受来源”口径不一致；已加 `publicOriginGame()`，身份建立后只公开可映射到已接受职业的 `acceptedOriginGameId`，未建身份时保留首封来信。M2：`endingRoute()` 产出 `ending-submit` 时 union 无对应 kind，主行动退化为 `no-action`；已在 `next-action.js` 将 `ending-submit` 映射为 `ending-resume` 并保留 run/ticket 与“提交星塔结果”文案，真实提交仍走既有 ending 生命周期。新增 `ENDING-03b` 23/23；修复后 full 658/658、crossover 239/239、tower 81/81、cross-arrival 10/10 全绿。增量复审发现 `career_origin_letter_test` 的 VM fixture 注入点随源码变更失效（非产品行为回归）：已更新注入片段，保持原断言强度，5/5 通过；集成表计数同步为 23/23。

## 4. 未运行 / 未验证

- L3 release / full profile：NOT_RUN（本版本未获发布授权，集中门禁留待实际候选）。
- 真机 / 真人试玩：UNVERIFIED。
- 未 push、未 tag、未部署、未改变仓库可见性。
