# Arcade 0.24.3 集成与验证

- 版本链：0.24.3 / SW `studiokit-arcade-0.24.3-v1`
- 基线：已发布 0.24.2，`main` 提交 `a910cfe`
- 设计 / 回滚：[`DESIGN-voluntary-end.md`](../../apps/arcade/DESIGN-voluntary-end.md)
- 授权依据：Owner 本轮明确指示「都弄完测完了你就发版吧」，授权 `PUBLISH_TO_MAIN`；任务记录 T159
- 状态：2026-11-29 已双端发布
- 发布提交：`96feb10`（main，47 个文件）
- [Actions `46251386590`](https://github.com/Shawlaw/studiokit/actions/runs/46251386590)：Validate and build、Arcade static gates、Deploy GitHub Pages、Deploy Cloudflare Pages、Verify both deployments 全部成功

## 1. 修复范围

- 正式加载注册目录与通用工作资料后初始化委托核心，层塔首次到港可接首单；关页后可从折光港「眼下」继续原委托。
- 首页建档后隐藏旧信续读提示，避免与「旧港生涯」重复；未读来信仍可原地打开。
- 层塔、黄金矿工、影跃、雪铃、2048 经典局支持暂停主动收工；星海经典支持主动返航。
- 2048、星海生涯根据真实事件判断达标，提供「提交委托」；只走既有职业结算，不写经典记录。
- 黄金矿工画布内晋级按钮移除，改为暂停页操作；结算来信收为底部轻提示，按钮间距统一 8px。

## 2. 不变量

- 不新增 IndexedDB store、localStorage key 或 Schema；IDB v1 / 11 stores、`contentVersion 0.18.0` 不变。
- 经典积分公式、关卡数值、道具次数、挑战判定和星海割草不记分规则不变。
- 星海主动返航只按当前战绩结算，未击败 Boss 不获得过关奖励。
- 职业奖励仍由 bridge / commission-core 裁决；页面不自行发奖。

## 3. 已执行验证

| 门禁 | 结果 |
|---|---|
| `arcade_voluntary_end_test` | 46/46；五款游戏 × 320/375/390/430/1280px |
| `arcade_smoke` | 120/120 |
| `arcade_compact_touch_test` | 18/18 |
| `career_flow_e2e_test` | 658/658 |
| 黄金矿工 / 2048 挑战专项 | 全通过 |
| 黄金矿工 / 2048 / 星海突击六阶委托夹具 | 6/6 tiers，全通过 |
| 2048 生涯胜利退出与继续后提交 | 定向 10/10 |
| `career_active_submit` | 6/6；真票据 + 真事件 + 暂停页点击「提交委托」 |
| `arcade_run_all_gates.py --profile static` | 45/45 |
| `arcade_run_all_gates.py --profile release` | **53/53 PASS**，2954.713s，`release passed (not full)` |

## 4. 独立复审

- 第一轮：0 Blocker / 2 Major / 2 Minor。M1 雪铃结算后同页重开的死按钮已修（已结算职业局不再显示主动收工）；M2 补入 `career_active_submit` 6/6，真实点击 2048 / 星海「提交委托」。Minor 已同步：回滚清单改为六个游戏页并包含版本链，授权依据改为 T159。
- 第二轮只读复核：**0 Blocker / 0 Major / 0 Minor，APPROVE**；独立复跑 `career_active_submit` 6/6。

## 5. 部署验证

- 本地提交 fast-forward 合入并推送 `main`：`a910cfe..96feb10`。
- 本地 `verify_deploy.py`：**113/113** 文件在 GitHub Pages 与 Cloudflare Pages 逐字节一致；Arcade 0.24.3、Badge 2.2.1、Venue 0.2.0。
- 两端线上 Chromium：版本 0.24.3、页尾 0.24.3、16 张游戏卡、零横向溢出、零 console error。

## 6. 未验证项

- full profile、iOS / Android 真机触控与真人试玩：UNVERIFIED。
- release 通过不等于 full，不写 `ALL GATES PASSED`。
