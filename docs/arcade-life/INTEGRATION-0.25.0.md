# Arcade 0.25.0 集成与验证

- 版本链：0.25.0 / SW `studiokit-arcade-0.25.0-v1`
- 基线：0.24.6 任务状态提交 `6f83b8b`（0.24.6 候选为 `3098af0`）；集成分支 `feat/arcade-0.25.0`
- 设计 / 回滚：[`DESIGN-0.25.0.md`](../../apps/arcade/DESIGN-0.25.0.md)
- 状态：GATE_PASSED / APPROVE（候选 `1415a56`）；未 push、未发布，`PUBLISH_TO_MAIN` 未授权

## 1. D00 映射冻结

- 校验命令：`py -3 D:\LocalAgentWorkspace\Arcade-Career-Next\tools\check_catalog.py D:\LocalAgentWorkspace\StudioKit`。
- 结果：exit 0；16 origins / 96 unique commission IDs / 28 parseable SVGs；missing `[]`、unknown `[]`、duplicate `0`；C0–C5、三终局、NPC 映射通过。
- 语义决策：草稿 `title` 只作 displayTitle；真实 objective/reward/unlock/tier/ID 权威不变；“按钮：”等编剧标注不进显示正文；0.26 十条生活文案不落盘。详见仓库外 `D00-0250-mapping.local.md`。

## 2. 并行实现与所有权

| 任务 | owner / worktree | commit |
|---|---|---|
| D01+D03 story scenes/campaign | w13-story-core | `6791122` |
| D02 scoped UI style | w14-ui-style | `a687f1c` |
| D04+D05 copy groups 1–2 | w15-copy-a | `933127e` |
| D06+D07 copy groups 3–4 | w16-copy-b | `f395ab7` |
| D08/D09/D10 + 版本/文档 | coordinator | 本集成提交 |

## 3. 已执行验证

| 命令 | 级别 | 结果 | 耗时 |
|---|---|---:|---:|
| `node tools/career_story_scenes_test.mjs` | L1 | 30/30 | <1s |
| `node tools/career_story_continuity_test.mjs` | L1 | 8/8 | <1s |
| `node tools/career_story_assets_test.mjs` | L1 | PASS | <1s |
| `node tools/career_story_copy_a_test.mjs` | L1 | 288 字段逐字一致 | <1s |
| `node tools/career_story_copy_b_test.mjs` | L1 | 193/193 | <1s |
| `node tools/career_ui_style_test.mjs` | L1 | 15/15 | <1s |
| `py -3 tools/validate_site.py` | L0 | PASS | <1s |
| `node tools/career_flow_e2e_test.mjs` | L2 | 660/660 | 192.900s |
| `node tools/career_flow_e2e_test.mjs --crossover-only` | L2 | 240/240 | ~64s |
| `node tools/career_cross_profession_arrival_test.mjs` | L2 | 10/10 | ~6s |
| `node tools/career_pwa_offline_test.mjs` | L1 | 18/18 | ~19s |

集成中真实浏览器门禁发现两处问题并修复：场景 SVG 相对路径在游戏页误解析为 `games/career/...`；375×548 短视口场景段落推低主行动。已改为按 `careerDir/base` 解析资产，并在短视口提供完整 44px“展开剧情”入口、压缩留白且保留正文可达；修复后 full 660/660、PWA 18/18、crossover 240/240。未降低断言。

## 3.1 独立复审与修复

首轮 Reviewer：`REQUEST_CHANGES`，3 Blocker（scene 事实/游标/CTA 断链、96 份 copy 与 16 引入无消费者、E01–E16/状态文案未接入）、1 Major（短视口隐藏整章）、3 Minor（场景 alt、未加载的全局 tokens.css、基线表述）。已修复：从真实 story snapshot 取 quests/claims/wallet/profile，按 C4 才加载 ending；chapterPlan/endingRoute 改为真实投影；narrativeCursor 增加纯阅读游标并在 careerView 完成前串行写入，避免与 commission.start 代次竞争；港口 StoryCard 消费正式 actionLabel 与 storyBrief，邀请/消息消费正式 firstArrival/laterLetter，收据消费 storySuccess；E01–E16 按已接受游戏与 committed facts 解析并抑制旧交汇重复；短视口仅隐藏插画/说话人、正文保留单行可达；场景 alt 从 manifest label 生成；删除未加载的全局 tokens.css。flow 测试同步到 0.25 正式文案/CTA 契约，未降低业务断言。

修复后 L0/L1 全绿；full flow 658/658、crossover 239/239、跨职业到港 10/10、PWA 18/18。后续增量复审继续闭环，最终结果见下文。

第二轮 Reviewer 指出：planner/ending 变量重复覆盖、阅读游标自动推进、CTA 与动作错配、title/journal/工作卡 copy 未消费、连续性去重/状态/旧交汇抑制未闭环、短视口正文不可展开、profession-state 形状门禁未同步。已再次修复：移除重复赋值；阅读游标改由 `markStoryRead` 在玩家提交/展开/收下回响时写入；chapter-submit CTA 走真实 actionV2，委托 CTA 保持真实 start；标题/摘要/工作卡/经历消费正式 copy；E01–E16 增加已读去重与状态文案入口；旧交汇保留真实落库/经历契约但在新回响存在时隐藏旧节点，避免可见重复；短视口增加 44px“展开剧情”；状态门禁同步 additive cursor 形状。再次 full 658/658、crossover 239/239、跨职业到港 10/10、PWA 18/18、profession-state 439/439。

第三轮 Reviewer 指出 4 个 Major：短视口展开按钮被裁切、repeat 误作离开 CTA、阅读保存与业务动作并发、15 条状态仅映射 2 条。已修复：展开按钮改为完整 44px 热区并压缩短视口留白；repeat 仅作重复工作叙事；所有业务 CTA 串行等待 `markStoryRead` 并同步内存状态；15 条状态均建立生产条件映射与 `recoveryStates` 投影。flow 新增展开热区、正文可达与游标落盘断言；最终 full 660/660、crossover 240/240、跨职业到港 10/10、PWA 18/18、profession-state 439/439。

最终 Reviewer 增量确认 `职业搁置` 只认 paused、`前置尚未达标` 只认 locked、`空工作` 排除重叠状态，并加入显式 `recoveryPriority` 与 CONT-08。`1415a56` APPROVE。

## 4. 未运行 / 未验证

- L3 release / full profile：NOT_RUN（本版本未获发布授权）。
- 真机 / 真人试玩：UNVERIFIED。
- 未 push、未 tag、未部署、未改变仓库可见性。
