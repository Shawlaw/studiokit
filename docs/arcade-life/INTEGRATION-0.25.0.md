# Arcade 0.25.0 集成与验证

- 版本链：0.25.0 / SW `studiokit-arcade-0.25.0-v1`
- 基线：0.24.6 任务状态提交 `6f83b8b`（0.24.6 候选为 `3098af0`）；集成分支 `feat/arcade-0.25.0`
- 设计 / 回滚：[`DESIGN-0.25.0.md`](../../apps/arcade/DESIGN-0.25.0.md)
- 状态：2026-11-30 已双端发布
- 授权依据：Owner 发版前要求独立复审，复审 RELEASE_OK 后明确选择「授权发版」（`OWNER_AUTHORIZATION: PUBLISH_TO_MAIN`）；任务记录 T163
- 发布提交：`df80409`（main，自 `a67eed9` fast-forward 46 个提交、112 个文件，一并带出 0.24.4 / 0.24.5 / 0.24.6）
- [Actions `46364823488`](https://github.com/Shawlaw/studiokit/actions/runs/46364823488)：Validate and build、Arcade static gates、Deploy GitHub Pages、Deploy Cloudflare Pages、Verify both deployments 全部成功
- 本地 `verify_deploy.py`：**113/113** 文件在 GitHub Pages 与 Cloudflare Pages 逐字节一致；Arcade 0.25.0（engine / sw / registry）、Badge 2.2.1、Venue 0.2.0
- 双端 Chromium 实测 22/22：中心页 0.25.0、16 张卡、390px 零溢出、零 console error；28 项美术清单、叙事文案分片、含 `trigger`/`requiredFacts` 的回响内容与场景 SVG 在线可取；游戏页 career bridge 在项目子路径与根路径下均可用、零加载错误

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

## 3.2 发版前复查修复（当前候选）

Owner 要求继续复查并修复后，独立探针复现并修复以下问题：

- 阅读游标曾以整份 discovery snapshot 回写，两个并发标签会互相覆盖；改为 `career-db.updateStoryRead()` 单事务合并，保留既有 `narrativeCursor` 字段，并按代次、封存、未来 schema 与重置守卫。新增 B27–B30 与 worker 游标测试。
- 首次 `commissions.json` 503 曾被缓存为成功；改为缺失文件可重试、空目录不配置成功，港口错误卡与 `retryCareerCatalog()` 使用真实重试。
- C4 完成后曾自动推荐并选中第一条终局；改为推荐/预览/显式确认分离，`story-scenes` 只接受真实 active/issued/ready-to-submit/selected 路线。
- E01–E16 曾仅凭职业接受显示；内容增加显式 `trigger`/`requiredFacts`，运行时只认真实 arrival/start/receipt 与此前已提交事实。
- 恢复状态曾只映射少数情况且缺少动作；现覆盖 15 种状态，工作卡、收据、港口与经历页均有对应恢复入口。
- 两个标签曾可同时签发不同终局；`career-db.createRun()` 在同一 readwrite 事务内检查 live/ready-to-submit 终局与已结算 C5/标记行，同路线复用原票，异路线返回 `occupied`，已结算返回 `already-resolved`。
- 首页打开的终局曾生成 `/apps/games/...` 404；bridge 将项目相对 `arcadeBase` 注入独立 ending commission 实例与 fallback URL。
- 章节页曾把所有终局按钮保持可用；现读取权威 live runs，仅保留当前路线可操作。
- 发版前独立复审（`8aec426` 之前）在真实 Chrome 复现两个此前被误判的问题并已修复：**B1** 已发布的 0.24.3 港口不按 live run 禁用终局，老玩家「试 A 后再点 B」会留下两条 live 终局 run，升级后被单终局守卫判为冲突且无路可走——新增 `career-db.resolveEndingConflict()`（单事务，保留所选、其余标记 `abandoned`，不删行、不发奖），港口与章节面板渲染带路线标题的「继续「X」」，选定后复用原票；**M1** 短视口「展开剧情」会把 `c5.choice` 记为已读，之后「返回三种方案」或终局失败后回到港口都看不到三选一——港口在 C4 已完成、无在途终局且此前场景已读时显式以 `reread` 取回三选一。修复过程中 reviewer 又抓到港口冲突按钮标题取自不存在的 API（全部回落为同一文案），已改用 `listEndings()` 并补文案断言。`error-codes` 补充 `occupied` / `already-resolved` 玩家文案。
- 28 个 SVG 全部接入：9 个场景、3 个人物肖像、16 个职业图标；URL 保持项目相对。
- 正式门禁注册表补入 0.24.4–0.25.0 新增 action/story/loader/migration/recovery/profession-state 测试，以及 `career_db`、跨职业到港、同路线互斥和真实 story runtime Chrome 门禁。

最终候选 `8aec426` 的 L3 release profile 已于 3281.85s 内完成：76/76 gates PASS，`release passed (not full)`。其中包含 aggregate static 0 failed、96 static 34/34 与 E2E 16/16 games / 96/96 tiers / 3792/3792 checks、mobile 336/336、smoke 120/120、voluntary end 46/46、cross-profession arrival 10/10、DB 46/46（含 B31 旧档收敛）、story runtime 13/13（含 320px 终局三选一布局、短视口展开→预览→返回、双 live 旧档选路）、full flow 660/660 与 PWA 18/18。早前一轮（`db21aee`，76/76，日志 `0250-release-final3.log`）发现的 4 项旧断言/时序问题已逐项修复；本轮因产品代码变更而在新候选上完整重跑。独立 reviewer 对 `8aec426` 给出 RELEASE_OK（仅覆盖其审过的范围，不替代 full profile / 真机）。证据日志：`D:\LocalAgentWorkspace\Arcade-Career-Next\0250-release-8aec426.log`。

## 4. 未运行 / 未验证

- L3 release profile：PASS，76/76，`release passed (not full)`（候选 `8aec426`，3281.85s）
- full profile / 真机 / 真人试玩：UNVERIFIED。未打 tag、未改变仓库可见性。
- 独立 reviewer 遗留的非阻塞项：冲突状态下港口 `c4.light` 场景不再出现「继续阅读」，只能走顶部冲突出口（预期行为）；港口标签带「星塔回响·」前缀而章节面板为短标题，两处措辞不完全一致。
- 旧 `career_world_state_test.mjs` 的信箱入口断言在 `95c95f8` 基线同样失败，未纳入 release profile，未冒充本轮通过。

## 5. 发布过程记录

- 第一次推送 `689d12e`（仅比 `8aec426` 多一个文档提交）触发 [Actions `46364071330`](https://github.com/Shawlaw/studiokit/actions/runs/46364071330)：`Validate and build` 成功，但 `Arcade static gates` 失败，三个部署作业被跳过——**线上未发生任何变更**。
- 根因：本轮把 `career_story_copy_a` 登记进 static profile，而该门禁硬依赖仓库外的作者原稿（`../Arcade-Career-Next/story`），在 CI 上必然「缺少文件」。本地通过只因本机存在原稿；同一范围内的 `career_story_copy_b` 早已采用「由原稿计算冻结 SHA-256」的设计，因此不受影响。
- 修复 `df80409`（仅改该测试文件）：改为与 copy_b 相同的双模式——冻结哈希由作者原稿计算（两个源文件哈希与 copy_b 已冻结值一致），CI 上以冻结源记录哈希校验每条导入记录并如实报告 `directCompares=0`；源可用时再做逐字段直比；显式指定却缺失的源目录以退出码 2 失败。隔离 worktree 中完整 static profile 64/64 且日志无本机路径；篡改单个字段后两种模式均失败。
- 该修复未触及 `apps/` 与 `shared/`（与通过 76/76 的 `8aec426` 字节一致），Chrome 门禁未重跑；static profile 在本仓库与隔离 worktree 各重跑一次通过。
- 第二次推送 `df80409` 触发 Actions `46364823488` 五项全绿，随后完成上述 `verify_deploy.py` 与双端 Chromium 实测。
