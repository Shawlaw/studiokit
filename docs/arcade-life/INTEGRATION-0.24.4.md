# Arcade 0.24.4 集成与验证

- 版本链：0.24.4 / SW `studiokit-arcade-0.24.4-v1`
- 基线：已发布 0.24.3，真实 `origin/main` `a67eed9`；本地集成分支 `feat/arcade-0.24.4`
- 设计 / 回滚：[`DESIGN-0.24.4.md`](../../apps/arcade/DESIGN-0.24.4.md)
- 状态：候选完成，等待独立复审；未 push、未发布，`PUBLISH_TO_MAIN` 未授权

## 1. A00 事实核验

- `git fetch origin main --tags --prune` 成功；本地 HEAD 与 `origin/main` 同为 `a67eed9`，工作树干净。
- 实际版本：引擎/注册表/中心页/SW 均为 0.24.3；0.24.3 集成记录中的 release 53/53 与双端 113/113 为同 SHA 可信证据，不重复跑。
- 开发包目录校验：`check_catalog.py` PASS（16 origins / 96 unique IDs / 28 parseable SVG / C0–C5、三终局、NPC 映射）；标题差异按契约只作 displayTitle。
- 用户路径定点复现：`node tools/career_flow_e2e_test.mjs --crossover-only` 在基线 239/239 PASS，真实走过层塔 T1→T2→星海 T1→后接受 second profession→双职业经历。既有修复标记 VERIFIED，不重复开发。

## 2. 并行实现与文件所有权

| 任务 | owner / worktree | commit |
|---|---|---|
| A01 action intent | w1-intent / `StudioKit-wt-0244-intent` | `6953c97` + `f7df423` |
| A02 per-profession arrival | w2-arrival / `StudioKit-wt-0244-arrival` | `fee826f` |
| A03 invitation return | w4-invitation / `StudioKit-wt-0244-invitation` | `313803c` |
| A04 action resolver | w3-resolver / `StudioKit-wt-0244-resolver` | `e0369f5` |
| bridge/mailbox/town/版本/文档 | coordinator / 主工作树 | 本集成提交 |

接口与文件所有权冻结在仓库外 `INTERFACES.local.md`；worker 只跑 L0/L1，未跑 release/full。

## 3. 已执行验证

| 命令 | 级别 | 结果 | 耗时 |
|---|---|---:|---:|
| `py -3 D:\LocalAgentWorkspace\Arcade-Career-Next\tools\check_catalog.py D:\LocalAgentWorkspace\StudioKit` | L0 | PASS | — |
| `node tools/career_flow_e2e_test.mjs --static-only` | L0 | 24/24 | 0.19s |
| `node tools/career_flow_e2e_test.mjs --crossover-only` | L2 | 239/239 | 57.379s（基线）/57.956s（集成） |
| `node tools/career_action_intent_test.mjs` | L1 | 19/19 | <1s |
| `node tools/career_action_resolver_test.mjs` | L1 | 40/40 + 240/240 | <1s |
| `node tools/career_profession_state_test.mjs` | L1 | 439/439 | <1s |
| `node tools/career_profession_arrival_test.mjs` | L1 | 10/10 | <1s |
| `node tools/career_ui_invitation_adapters_test.mjs` | L1 | 142/142 | <1s |
| `node tools/career_ui_invitation_return_test.mjs` | L1 | 49/49 | <1s |
| `node tools/career_cross_profession_arrival_test.mjs` | L2 | 9/9 | 4.656s |
| `node --check`（bridge/mailbox/town/新模块） | L0 | PASS | — |

失败指纹：定向跨职业门禁首轮用 raw `api.commission.start`，未经过 UI 门面而未消费首到港；改用与 UI 同源的 `commissionUi()` 后通过。合成 fixture 的 ticket 深链激活不作为通过依据，已移除该项；真实深链恢复由 `--crossover-only` 覆盖。未降低任何断言。

## 4. 未运行 / 未验证

- L3 release / full profile：NOT_RUN（本版本未获发布授权，集中门禁留待实际候选）。
- 真机 / 真人试玩：UNVERIFIED。
- 未 push、未 tag、未部署、未修改仓库可见性。
