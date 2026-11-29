# Arcade 0.24.2 集成与验证

- 版本链：0.24.2 / SW `studiokit-arcade-0.24.2-v1`
- 基线：已发布 0.24.1，`main` 提交 `1b8ebce`
- 设计 / 回滚：[`DESIGN-letter-home.md`](../../apps/arcade/DESIGN-letter-home.md)
- 状态：已双端发布；Owner 明确授权 `OWNER_AUTHORIZATION: PUBLISH_TO_MAIN`
- 发布提交：`f8a5b7c`（main）
- [Actions `46227833278`](https://github.com/Shawlaw/studiokit/actions/runs/46227833278)：Validate and build、Arcade static gates、Deploy GitHub Pages、Deploy Cloudflare Pages、Verify both deployments 全部成功

## 1. 修复范围

- 首页「旧港有一封来信 / 继续旧港来信」改为按钮，按需加载 bridge 后原地打开新版字条，不再跳层塔。
- 读信、暂缓与续读不建立生涯身份或接单；接受邀请与接单仍是两个显式动作。
- 关闭或暂缓后恢复焦点与滚动；已入港场景读完后入口隐藏，焦点回落到「旧港生涯」。
- 旧 `?careerLetter=1` 深链复用同一读信入口；封存与加载失败有明确提示。
- 层塔信由「吊装验收组记录员」自述，明确玩家持有复写联、原件已送到塔架档案柜。
- 版本链与 SW 缓存键升至 0.24.2，避免新首页与旧 bridge / 旧文案混用。

## 2. 不变量

- 不新增 IndexedDB store、localStorage key 或 Schema；IDB v1 / 11 stores、`contentVersion 0.18.0`、经典玩法数值不变。
- 普通游戏页线索保留旧 UI 降级；只有首页与旧深链使用 `requireNewUi` 严格门禁。
- 首页 bridge 注入 8 秒超时；生涯 CSS 请求 5 秒 Abort；两份必需样式全部就绪后才写 `openedAt`，失败允许重试。
- 无远程资源、后端、分析或新构建依赖。

## 3. 门禁结果

| 门禁 | 结果 |
|---|---|
| `career_flow_e2e_test` | 621/621；含层塔真实结算、首页续读、已入港回焦、Esc、滚动锁、旧深链、首航、邀请、港口与终局 |
| `arcade_smoke` | 119/119 |
| `arcade_pwa_update_test` | 11/11 |
| `career_pwa_offline_test` | 18/18 |
| `career_passive_entry_test` | 71/71 |
| `career_mailbox_flow_test` | 56/56 |
| `career_narrative_voice_test` | 30/30 |
| `career_narrative_content_test` | 628/628 |
| `career_origin_letter_test` | 5/5 |
| `career_legacy_baseline_test` | 78/78 |
| `career_profession_extension_test` | 92/92 |
| `validate_site.py` / `build_site.py` / `check_readme_links.py` | PASS |
| `node --check` / `git diff --check` | PASS |
| `arcade_run_all_gates.py --profile release` | 首轮 50/51（测试脚本误删 URL 快照变量）；补回后最终 **51/51 PASS**，2902.738s，`release passed (not full)` |

## 4. 独立复审

- 第一轮发现版本缓存、关闭刷新时机、加载超时、严格 UI 门禁与错误提示问题；已逐项修复。
- 第二轮发现已入港接受邀请后的回焦、普通游戏页降级范围、深链失败提示与半套 CSS 问题；已逐项修复。
- 最终只读复审：无 Blocker / Major；未运行长测，长测结果以本表为准。

## 5. 部署验证

- 已 fast-forward 合并并推送 `main`：`1b8ebce..f8a5b7c`。
- 本地 `verify_deploy.py`：**112/112** 文件在 GitHub Pages 与 Cloudflare Pages 逐字节一致；Arcade 0.24.2、Badge 2.2.1、Venue 0.2.0。
- 两端线上 Chromium：首页版本 0.24.2、16 张游戏卡、来信按钮存在、无横向溢出、零 console error。

## 6. 未验证项

- release profile 通过但 `fully_passed: false`；未运行 full，不宣称 `ALL GATES PASSED`。
- iOS / Android 真机触控、PWA 实机升级与真人试玩：UNVERIFIED。
