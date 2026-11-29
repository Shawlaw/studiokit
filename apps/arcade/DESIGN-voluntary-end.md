# Arcade 0.24.3：生涯接续、主动收工与黄金矿工误触修复

- 版本：0.24.3 / SW `studiokit-arcade-0.24.3-v1`
- 基线：已发布 0.24.2，`main` 提交 `a910cfe`
- 授权：Owner 明确指示发布，视为 `OWNER_AUTHORIZATION: PUBLISH_TO_MAIN`
- 状态：2026-11-29 已双端发布，发布提交 `96feb10`，[Actions `46251386590`](https://github.com/Shawlaw/studiokit/actions/runs/46251386590) 全绿，双端 113/113 一致
- 验证：[`INTEGRATION-0.24.3.md`](../../docs/arcade-life/INTEGRATION-0.24.3.md)
- 不新增存储 key / store / Schema，不改经典玩法数值与生涯内容版本。

## 1. 变更

- 层塔、黄金矿工、影跃、雪铃、2048 的经典局：暂停页提供「结束本局并记录」，按当前成绩结算一次并清局内档。结算文案用「主动收工」；星海突击用「返航结算」。
- 2048 与星海突击的生涯 run：暂停页在目标已由真实事件达成时显示「提交委托」，否则可「结束本局」；只走 `career.finish`，不写经典进度、分数、机库或挑战记录。2048 合出目标后直接结束也会提交原委托。
- 黄金矿工：画布内的「达标 · 立即进入下一关」按钮移除，改为暂停页的「提前进入下一关」；达标提示只保留在画布顶部。经典局另可主动收工，挑战关的暂停页提供「结算通关」与「退出挑战」。
- 暂停与结算按钮统一下边距为 8px、全宽且热区 ≥44px；所有五档视口下按钮在首屏可见。

## 2. 不变量

- 不新增 localStorage key、IndexedDB store、Schema、内容版本或网络依赖。
- 经典积分公式、关卡数值、道具次数、挑战判定、星海割草不记分规则不变；星海星币仍为 `floor(score / 16) + creditsBonus`。
- 职业结算仍由 bridge / commission-core 裁决；页面只提交真实事件，不发奖励。
- 按钮防重复由各页的 `state`、`recordSaved`、`careerFinishCalled` / `careerBattle.settled` 与共享结算防误触窗口共同保证。

## 3. 验证

- `arcade_voluntary_end_test`：五款游戏 × 五档视口，46/46。
- 层塔定向生涯流程 81/81；生涯端到端 658/658；街机冒烟 120/120；紧凑触控 18/18。
- 黄金矿工 / 2048 挑战专项、黄金矿工 / 2048 / 星海突击六阶委托夹具均通过；静态门禁 45/45。
- 真机触控、full 聚合未验证。

## 4. 回滚

回退层塔、黄金矿工、影跃、雪铃、2048、星海六个游戏页，`arcade.css`、`index.html`、`engine.js`、`sw.js`、`shared/tool-registry.json`，以及本批次的测试断言、新增门禁和文档；回退版本链时同时归回 0.24.2 / SW `studiokit-arcade-0.24.2-v1`。无需数据迁移；不删除任何既有存档或生涯记录。生产回退仍需递增 SW `VERSION` 并验证双端缓存切换。
