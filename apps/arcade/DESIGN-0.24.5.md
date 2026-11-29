# Arcade 0.24.5：主线行动、终局路线与起源披露收口

- 版本：0.24.5 / SW `studiokit-arcade-0.24.5-v1`
- 基线：0.24.4 候选 `3f2f198`
- 状态：本地发布候选，未 push、未发布、无 `PUBLISH_TO_MAIN`
- 验证：[`INTEGRATION-0.24.5.md`](../../docs/arcade-life/INTEGRATION-0.24.5.md)

## 1. 变更

- 新增纯 UMD `career/next-action.js`：十项判别联合主行动，required ids、玩家文案与可恢复原因齐备；从真实 projection、action-intent、action-resolver、chapterPlan、endingRoute 只读裁决，不签票、不写 flags、不发奖励。
- `route-planner.js` 加性提供 `chapterPlan()`：当前章真实缺口、已接受职业可贡献动作、合法代办/协作成本、提交条件；只引用真实目录，`requiresSpecificProfession` 恒 false。
- `ending-reducer.js` 加性提供 `endingRoute()`：combat/research/rescue 显式路线与 start/resume/submit/receipt/epilogue 状态；确认前可返回，完成一次提交，不改变 C5 唯一与幂等。
- `profession-view.js` 把公开 `originGameId` 限制为可映射到已接受职业的真实来源；首次发现事实仍留在 state，旧档来源未知使用中性投影。bridge 的 `originLetter()/originIntro()` 与 `world-state.originLetterOf()` 同步加同一只读 gate。
- bridge 把 `nextActionV2` 加性附到投影；港口眼下用它驱动统一主行动，旧 `story.nextAction` 保持兼容。ending 模块只在 C4/终局事实出现后按需装载，避免早期加载的配置扰动续单票据。
- 修复跨职业首次引入在“首单是世界通用工作”时未消费的问题：单一 pending 职业时允许真实世界工作消费该引入，票据仍由 commission-core 复用。

## 2. 不变量

- 不新增 IndexedDB store、localStorage key 或 Schema；`contentVersion 0.18.0`、`professionVersion 1`、IDB v1 / 11 stores、经典玩法数值与存档 ID 不变。
- objective、reward、unlock、tier、commissionId、chapter gate 与既有 action contract 不变；新行动只做真实导航/调用既有权威入口。
- 未发现职业零泄漏；未选终局正文不可见；不自动接受职业、不伪造游戏成功或结局 flag。
- 冻结只读接口 `originLetter()` / `chapterZero()` / `continuations()` 签名不变。

## 3. 回滚

回退四个 worker 模块、bridge/town/world-state 接线、版本链与相关测试/文档至 `3f2f198`。无数据迁移；新增字段和投影均为加性。生产回退仍需递增 SW `VERSION` 并验证双端缓存切换。
