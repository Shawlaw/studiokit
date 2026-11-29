# Arcade 0.24.2 首页来信弹窗修复

- 基线：已发布 0.24.1，`main` 提交 `1b8ebce`
- 版本：0.24.2 / SW `studiokit-arcade-0.24.2-v1`；2026-11-29 已双端发布，发布提交 `f8a5b7c`
- 契约：[`ADR-interfaces.md`](../../docs/arcade-life/ADR-interfaces.md) §24
- 验证：[`INTEGRATION-0.24.2.md`](../../docs/arcade-life/INTEGRATION-0.24.2.md)

## 1. 问题

1. 层塔的经典结算产出「验收单背面」线索后，信件正文以「我」开头，但落款是一份复写联；玩家无法判断说话的人是谁。
2. 暂缓接受后，首页「继续旧港来信」仍指向 `games/pendulum-tower.html?careerLetter=1`。点击会先跳回层塔，再在游戏页读线索；由于旧入口没有先装载新版组件，看到的是旧版信箱 UI。

复现路径：层塔真实落稳两层后结算 → 点击新线索字条 → 暂缓 → 返回街机厅 → 点击「继续旧港来信」。

## 2. 修复

- 首页的「旧港有一封来信 / 继续旧港来信」改为按钮，原地调用 `openHubCareerPanel('letter')`；按需加载 bridge，关闭后回到原按钮与滚动位置。
- bridge 的 `letter` 面板入口先重读发现状态，再沿用既有线索选择规则，通过 `openClue()` 打开同一张新版字条；读信与暂缓不建立生涯身份、不接单。
- 首页 / 旧深链的 `openClue(..., { requireNewUi: true })` 在标记已读前装载新版 UI、两份样式与职业投影模块；组件或任一必需样式未就绪时返回错误，不先写已读再显示旧界面。普通游戏页仍保留既有旧 UI 降级。
- 首页 bridge 脚本加载上限 8 秒；生涯 CSS 请求上限 5 秒并可中止。脚本 / 样式 / 懒加载失败后允许重试，首页显示可见提示，不永久卡在加载态。
- 面板关闭后才刷新首页入口；若来信入口因此隐藏，焦点回落到仍可见的「旧港生涯」或「生涯设置」。
- `?careerLetter=1` 深链复用同一个读信入口，供已保存链接与旧路由使用；封存时给出解冻提示。
- 层塔信改为由「吊装验收组记录员」自述：说明暂缓签字、原件位置，并明确玩家拿到的是复写联。对应叙事 shard 同步身份与指代。
- 版本链升至 0.24.2，SW 缓存键改为 `studiokit-arcade-0.24.2-v1`，避免已安装 PWA 把新首页与旧 bridge / 旧文案混用。

## 3. 不变量

- 不新增 IndexedDB store、localStorage key 或 Schema；`contentVersion`、IDB 版本、经典玩法数值与关卡不变。
- 未读、已读未投递、封存、完全重置和身份建立后的首页入口状态仍沿用现有只读探针。
- 接受邀请与接单仍是两个独立的显式动作；首页按钮只打开字条。
- 无远程资源、后端、分析或新构建依赖；GitHub Pages 子路径与 Cloudflare 根路径均使用相对资源。

## 4. 验证

- `career_passive_entry_test`：入口 DOM、按钮语义、只读状态与 44px 热区。
- `career_mailbox_flow_test`、`career_narrative_voice_test`、`career_narrative_content_test`：信箱动作与叙事视角 / 内容结构。
- `career_flow_e2e_test`：真实层塔结算 → 字条身份 → 暂缓 → 首页续读同一张新版字条 → 桌面/四档窄屏 → Esc、焦点与滚动恢复 → 旧深链；另用已入港 + 未读 fixture 验证入口隐藏后的回焦，并覆盖首航、邀请、港口与终局。
- `arcade_smoke.mjs`：中心页、16 款游戏、生涯入口与封存回归。
- `arcade_pwa_update_test` 与 `career_pwa_offline_test`：0.24.2 版本握手、升级广播、预载迁移与离线往返。
- `validate_site.py`、`build_site.py`、`git diff --check`、`node --check` 与 `check_readme_links.py`。

实际结果与未验证项见 [`INTEGRATION-0.24.2.md`](../../docs/arcade-life/INTEGRATION-0.24.2.md)。真机触控与真人试玩 UNVERIFIED。

## 5. 回滚

- 代码层回退首页按钮与 `letter` 面板入口；保留 `?careerLetter=1` 深链兼容时，需同时恢复旧版入口行为，避免新旧 UI 混用。
- 文案层可单独回退 `clues.json` 和 `shard-04.json` 的两处文本，不影响存储。
- 无需数据迁移；已读状态与封存标记保持原语义。正式生产回退需使用递增版本与新的 SW 缓存键，让已安装 PWA 获取新页面。
