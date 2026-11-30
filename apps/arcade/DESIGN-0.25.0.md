# Arcade 0.25.0：留一盏灯（运行时接入）

- 版本：0.25.0 / SW `studiokit-arcade-0.25.0-v1`
- 基线：0.24.6 任务状态提交 `6f83b8b`（0.24.6 候选为 `3098af0`）
- 状态：2026-11-30 已双端发布（main `df80409`，Actions `46364823488`，Owner 在独立复审 RELEASE_OK 后授权 `PUBLISH_TO_MAIN`）；full profile / 真机 / 真人 UNVERIFIED
- 验证：[`INTEGRATION-0.25.0.md`](../../docs/arcade-life/INTEGRATION-0.25.0.md)

## 1. 范围

- 将已批准定稿的 C0–C5/三终局/尾声、16 套职业引入与 96 份委托展示文案、16 条条件回响与状态文案，作为加性运行时数据接入；保留 stable ID、真实 objective/reward/unlock/tier 与存档 ID。
- 新增只读 `story-scenes.js` / `story-continuity.js`，按真实事实和阅读游标选取 scene；阅读游标与业务 flags 分离，跳过/重读不写章节旗标、不发奖励。
- 港口眼下卡按真实 scene 渲染场景 SVG、说话人与段落；短视口隐藏场景插画以保证主行动可见；所有 UI 仍在 `.ac-career-ui` 局部命名空间。
- 28 个提供的 SVG 复制到 `career/art/assets/` 并加入 SW 核心缓存；无 CDN、外链、远程字体或第三方请求。
- 未复制完整剧透策划、参考截图、原始讨论或私有进度文件到仓库；仓库内只保留必要运行时文案/资产。

## 2. 不变量

- 不新增 IndexedDB store、localStorage key 或 Schema；`contentVersion 0.18.0`、`professionVersion 1`、IDB v1 / 11 stores、经典玩法数值不变。
- 新文案只挂接真实 commissionId/gameId/chapterId/sceneId；不改目标、奖励、前置、章节 gate 或结算器。
- 未发现职业零泄漏；回响条件不成立只显示基础文案；未选终局正文不可见；不自动接受职业、不触发任务清单式剧透。
- 0.24.4–0.24.6 的行动授权、恢复门与错误文案继续作为权威，0.25 只消费其结果。

## 3. 回滚

回退 story 模块、story 内容 JSON、art 资产、bridge/town/CSS、版本链与相关测试/文档至 0.24.6 / SW `studiokit-arcade-0.24.6-v1`。无数据迁移；所有新增内容为加性且旧模块/内容缺失时降级到 0.24.6 展示。生产回退仍需递增 SW `VERSION` 并验证双端缓存切换。
