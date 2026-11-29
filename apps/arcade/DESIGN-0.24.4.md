# Arcade 0.24.4：跨职业入口闭环与统一行动授权

- 版本：0.24.4 / SW `studiokit-arcade-0.24.4-v1`
- 基线：已发布 0.24.3，`main` `a67eed970cab3be1a949dc70f64c912505e09e69`
- 状态：本地发布候选，未 push、未发布、无 `PUBLISH_TO_MAIN`
- 验证：[`INTEGRATION-0.24.4.md`](../../docs/arcade-life/INTEGRATION-0.24.4.md)

## 1. 变更

- 新增纯 UMD `career/action-intent.js`：冻结 11 类行动意图，`normalize/authorize` 只做只读授权；读信不等于接受，`returnTo` 不能越权，未知/错配 ID 返回可恢复错误。
- 新增纯 UMD `career/action-resolver.js`：`commissionStatus/chooseAction` 只读裁决接单、续单、提交、回执、终局、返回与无动作；同 `commissionId+mode` 优先复用 live run，票据必须匹配 career/game/run，异职业独立。
- `profession-state.js` 为每个职业记录 `firstArrivalPending/firstArrivalAt`，后接受职业也能拥有独立首次引入；重复消费幂等，旧档全局 cursor 兼容，旧档已接受不重播。
- bridge 把 resolver/授权结果加性附到 `careerView.story.actionStatus/actionIntent`，港口眼下据此识别继续/提交状态；公共入口委托仍由 commission-core 事务裁决。
- 邀请返回固定形状 `{kind,panel,gameId?,commissionId?,runId?,clueId?}`，由 bridge 的 `onReturnTo` 恢复原信箱/港口/回执上下文；拒绝与关闭不接单、不发奖。
- `commissionUi()` 是与 UI 同源的权威门面访问器（包含受控 `start`，最终授权仍在 commission-core 事务内），`resolveAction()`/`inspectCommissionAction()` 为只读调试/定向门禁入口；未新增绕过核心的写权限。

## 2. 不变量

- 不新增 IndexedDB store、localStorage key 或 Schema；`contentVersion 0.18.0`、`professionVersion 1`、IDB v1 / 11 stores 不变。
- 不修改 objective、reward、unlock、tier、commissionId、chapter gate 与经典玩法数值；不写章节 flags 或假 receipt。
- 冻结只读接口 `originLetter()` / `chapterZero()` / `continuations()` 签名不变。
- 玩家可见 UI 不显示内部状态词、事件 ID 或未接受职业；未发现内容无占位、数量或推荐泄漏。

## 3. 回滚

回退 `bridge.js`、`ui/mailbox.js`、`ui/town.js`、`profession-state.js`、两个新模块、相关测试与版本链至 0.24.3 / SW `studiokit-arcade-0.24.3-v1`。无需数据迁移；新字段是既有 discovery 行内的加性字段，旧档按缺省兼容。生产回退仍需递增 SW `VERSION` 并验证双端缓存切换。
