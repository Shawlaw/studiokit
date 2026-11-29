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
| `node tools/career_cross_profession_arrival_test.mjs` | L2 | 10/10 | 4.656s（初版）/6.358s（复审修复后） |
| `node tools/career_flow_e2e_test.mjs --crossover-only` | L2 | 239/239 | 57.956s（集成）/57.88s（复审修复后） |
| `node --check`（bridge/mailbox/town/new modules） | L0 | PASS | — |

## 3.1 独立复审与修复

首轮 Reviewer：`REQUEST_CHANGES`，0 Blocker / 1 Major / 2 Minor。Major M1 是邀请返回的 `clueId` 虽传入 bridge，但 `onReturnTo` 只按 panel 打开面板，未恢复原信箱条目。已修复：`openMailbox(input)` 接受 `clueId` 并传给组件；`returnFromInvitation` 把 `clueId/commissionId/runId` 传给对应 opener；`api.openInvitation`/`api.onReturnTo` 作为同源入口暴露；邀请 adapter 在关闭时固定使用打开会话捕获的 returnTo/handler。新增浏览器断言：从未接受的后续职业信件打开邀请并点「以后再说」，原 `CL-gomoku` 条目重新 `aria-current=true`，邀请层关闭。Minor m1 更正 `commissionUi()` 文档为“与 UI 同源的权威门面”；m2 将 `action-intent.js`/`action-resolver.js` 加入 SW `CORE_PATHS`。修复后 10/10、239/239 与两套邀请纯 Node 门禁（142/142、49/49）全绿。

## 4. 未运行 / 未验证

- L3 release / full profile：NOT_RUN（本版本未获发布授权，集中门禁留待实际候选）。
- 真机 / 真人试玩：UNVERIFIED。
- 未 push、未 tag、未部署、未修改仓库可见性。
