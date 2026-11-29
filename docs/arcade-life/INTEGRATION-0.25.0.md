# Arcade 0.25.0 集成与验证

- 版本链：0.25.0 / SW `studiokit-arcade-0.25.0-v1`
- 基线：0.24.6 候选 `6f83b8b`；集成分支 `feat/arcade-0.25.0`
- 设计 / 回滚：[`DESIGN-0.25.0.md`](../../apps/arcade/DESIGN-0.25.0.md)
- 状态：候选完成，等待独立复审；未 push、未发布，`PUBLISH_TO_MAIN` 未授权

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
| `node tools/career_story_continuity_test.mjs` | L1 | 6/6 | <1s |
| `node tools/career_story_assets_test.mjs` | L1 | PASS | <1s |
| `node tools/career_story_copy_a_test.mjs` | L1 | 288 字段逐字一致 | <1s |
| `node tools/career_story_copy_b_test.mjs` | L1 | 193/193 | <1s |
| `node tools/career_ui_style_test.mjs` | L1 | 15/15 | <1s |
| `py -3 tools/validate_site.py` | L0 | PASS | <1s |
| `node tools/career_flow_e2e_test.mjs` | L2 | 658/658 | 190.583s |
| `node tools/career_flow_e2e_test.mjs --crossover-only` | L2 | 239/239 | ~58s |
| `node tools/career_cross_profession_arrival_test.mjs` | L2 | 10/10 | ~6s |
| `node tools/career_pwa_offline_test.mjs` | L1 | 18/18 | ~19s |

集成中真实浏览器门禁发现两处问题并修复：场景 SVG 相对路径在游戏页误解析为 `games/career/...`；375×548 短视口场景段落推低主行动。已改为按 `careerDir/base` 解析资产并在 ≤620px 高视口隐藏场景节点；修复后 full 658/658、PWA 18/18、crossover 239/239。未降低断言。

## 4. 未运行 / 未验证

- L3 release / full profile：NOT_RUN（本版本未获发布授权）。
- 真机 / 真人试玩：UNVERIFIED。
- 未 push、未 tag、未部署、未改变仓库可见性。
