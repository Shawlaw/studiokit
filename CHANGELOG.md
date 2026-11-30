# Changelog

StudioKit 门户本身没有独立的 semver；以下按仓库里程碑与工具版本记录。各工具的详细变更见 `apps/<tool>/CHANGELOG.md`。

> 说明：Arcade `0.11.2`–`0.14.0` 的条目于 2026-11-22 依据 [`apps/arcade/CHANGELOG.md`](apps/arcade/CHANGELOG.md) 补齐（本文件当时落后于工具版本），逐条数值与证据以工具 CHANGELOG 与对应 `DESIGN-*.md` 为准。

## Arcade 0.25.0 — 2026-11-30（已双端发布）

- 正式叙事与美术运行时接入；一并带出 0.24.4 / 0.24.5 / 0.24.6。发版前独立复审复现并修复：旧档多条 live 终局 run 无出路（`resolveEndingConflict`）、短视口「返回三种方案」丢失三选一、工作面回响需真实签发 run、跨标签双终局互斥、首页终局 URL 404。
- 发布：Owner 明确授权 `PUBLISH_TO_MAIN`；main `df80409`（自 `a67eed9` fast-forward 46 提交 / 112 文件）；Actions `46364823488` 五项全绿；`verify_deploy.py` 113/113；双端 Chromium 22/22。候选 `8aec426` release 76/76（not full）；full profile 与真机未验证。首次推送因 CI 上 `career_story_copy_a` 依赖仓库外原稿而失败、未部署，改为冻结源哈希后重推成功。详见 `docs/arcade-life/INTEGRATION-0.25.0.md`。

## Arcade 0.24.6 — 2026-11-30（已随 0.25.0 双端发布）

- 恢复稳定性：加载门/迁移/错误码纯模块；full flow 658/658、crossover 239/239。未单独跑 release/full profile，真机未验证。详见 `docs/arcade-life/INTEGRATION-0.24.6.md`。

## Arcade 0.24.5 — 2026-11-30（已随 0.25.0 双端发布）

- 主线行动判别联合、章节规划、终局路线与起源披露收口；full career flow 658/658、crossover 239/239。未单独跑 release/full profile，真机未验证。详见 `docs/arcade-life/INTEGRATION-0.24.5.md`。

## Arcade 0.24.4 — 2026-11-29（已随 0.25.0 于 2026-11-30 双端发布）

- 跨职业入口闭环：统一行动意图/resolver、按职业首次引入、邀请返回上下文。未单独跑 release/full，真机未验证。详见 `docs/arcade-life/INTEGRATION-0.24.4.md`。

## Arcade 0.24.3 — 2026-11-29（已双端发布）

- 修复层塔首次到港接单和关页后续单；首页不再同时显示「继续旧港来信」与「旧港生涯」。
- 层塔、黄金矿工、影跃、雪铃、2048 经典局支持主动收工；2048、星海生涯达标可提交委托，星海经典可返航结算。
- 黄金矿工晋级按钮移出画布，暂停与结算按钮间距统一为 8px。
- 版本链 0.24.3 / SW `studiokit-arcade-0.24.3-v1`；不新增存储 key / Schema，不改经典玩法。发布提交 `96feb10`，[Actions `46251386590`](https://github.com/Shawlaw/studiokit/actions/runs/46251386590) 全绿，双端 113/113 一致。设计见 [`DESIGN-voluntary-end.md`](apps/arcade/DESIGN-voluntary-end.md)，验证见 [`INTEGRATION-0.24.3.md`](docs/arcade-life/INTEGRATION-0.24.3.md)。

## Arcade 0.24.2 — 2026-11-29（已双端发布）

- 首页「旧港有一封来信 / 继续旧港来信」直接在首页打开新版字条；读信、暂缓和续读不建立生涯身份或接单，关闭后恢复焦点与滚动。
- 层塔来信改为由吊装验收组记录员自述，明确复写联身份与原件去向。
- 版本链 0.24.2 / SW `studiokit-arcade-0.24.2-v1`；不新增存储 key / Schema，不改经典玩法。发布提交 `f8a5b7c`，[Actions `46227833278`](https://github.com/Shawlaw/studiokit/actions/runs/46227833278) 全绿，双端 112/112 一致。设计见 [`DESIGN-letter-home.md`](apps/arcade/DESIGN-letter-home.md)，验证见 [`INTEGRATION-0.24.2.md`](docs/arcade-life/INTEGRATION-0.24.2.md)。

## Arcade 0.24.1 — 2026-11-29（已双端发布）

- 折光港底部与街机厅首页页尾原地打开生涯设置，恢复封存、解冻与完全重置入口；完全重置仍要求输入确认词且只清生涯数据。
- 生涯三级弹窗统一标题栏、关闭按钮、面板尺寸与颜色；正文独立滚动且给滚动条留白，标题与港口底部操作保持可见。
- PWA 首页打开或恢复时自动核对线上版本，新 SW 已后台激活但页面仍是旧版时直接显示更新横幅；自动检查失败保持安静，手动检查不变。
- 版本链 0.24.1 / SW `studiokit-arcade-0.24.1-v1`；不新增存储 key / Schema，不改经典玩法与生涯内容版本。设计见 [`DESIGN-0.24.1.md`](apps/arcade/DESIGN-0.24.1.md)，验证口径见 [`INTEGRATION-0.24.1.md`](docs/arcade-life/INTEGRATION-0.24.1.md)。

## Arcade 0.24.0 — 2026-11-28

- 世界主线替代路线：把 C1–C5 已有的替代机制写成戏内成立的故事行动，只引用真实委托 / 代办 / 材料 / 证据，不新增委托与奖励、不改主线唯一解；章节、路线与终局入口补充真实前置与完成条件的公开解释。
- 可选职业交汇：双方都已主动接受才产出叙事与可选回执（16 条职业声明折叠为 10 个事件），同一对只保留一个 owner、只写一次，`effects: []` / `grants` 全零，不发货币、材料、证据或旗标。
- 经历筛选与回读：17 条白名单在投影时解析为可见文案，可按真实人物 / 已接受职业筛选，点击只展开静态回读；`storyEvents` 落盘形状仍只有 `at` / `source`，旧档只追加、不迁移。
- 版本链 0.24.0 / SW `studiokit-arcade-0.24.0-v1`；不新增 IndexedDB store / localStorage key / Schema，`contentVersion 0.18.0` / IDB v1 / 11 stores / 经典玩法数值零改动。
- 累计发布包含 0.22.0 与 0.23.0 的改进；候选通过 release 51/51（not full）。设计见 [`DESIGN-0.24.0.md`](apps/arcade/DESIGN-0.24.0.md)，契约见 [`ADR-0.24-world.md`](docs/arcade-life/ADR-0.24-world.md)，验证口径见 [`INTEGRATION-0.24.0.md`](docs/arcade-life/INTEGRATION-0.24.0.md)。本次升级的线上基线为 0.21.2（见下文）。

## Arcade 0.23.0 — 2026-11-28（本地发布准备，未发布）

- 折光港统一生涯界面：`.ac-career-ui` 局部命名空间的共享组件与精确 token、原型一致的内联港口 SVG、结算线索/字条/首次到港/后续邀请/收据/港口三分栏/工作/经历全部组件化；普通游戏保留各自主题。
- 16 个真实职业各一份短叙事卡（首次到港与已有身份两套介绍、首单、回执、搁置/返回与 0.24 交汇条件）；消息只从已接受职业取 0 或 1 条。
- 首次到港用真实 `port` 投影给出第一份工作且不自动接单；首到港消费后关页重开不再重播序章；终局收据保留「读后日谈」入口。
- 版本链 0.23.0 / SW `studiokit-arcade-0.23.0-v1`；不新增 IndexedDB store / localStorage key / Schema，`contentVersion 0.18.0` / IDB v1 / 11 stores / 经典玩法数值零改动。
- 状态：本地发布准备，未获发布授权、未 push、未发布；门禁结论以 [`INTEGRATION-0.23.0.md`](docs/arcade-life/INTEGRATION-0.23.0.md) 为准。设计见 [`DESIGN-0.23.0.md`](apps/arcade/DESIGN-0.23.0.md)。线上最近发布版本仍为 0.21.2（已双端发布，见下一节）。

## Arcade 0.22.0 — 2026-11-27（GATE_PASSED / RELEASE_READY，本地发布准备，未发布）

- 完善职业独立发现与统一披露：各职业保持平行、被动的发现方式，玩家可见内容由统一口径裁决；不新增职业、委托总量、章节或终局。
- 新增世界通用工作界面：以通用文案呈现，与具体职业解耦，不暴露玩家已拥有的职业；沿用既有委托与奖励，不克隆内容。
- 版本链 0.22.0 / SW `studiokit-arcade-0.22.0-v1`；不新增 IndexedDB store / localStorage key / Schema，`contentVersion 0.18.0` / IDB v1 / 11 stores / 经典玩法数值零改动。
- 状态：GATE_PASSED / RELEASE_READY（本地发布准备，未发布；release 41/41，not full）；未获 `OWNER_AUTHORIZATION: PUBLISH_TO_MAIN`，未 push、未发布，不写 PUBLISHED。设计见 [`DESIGN-0.22.0.md`](apps/arcade/DESIGN-0.22.0.md)，验证口径见 [`INTEGRATION-0.22.0.md`](docs/arcade-life/INTEGRATION-0.22.0.md)。线上最近发布版本仍为 0.21.2（已双端发布，见下一节）。

## Arcade 0.21.2 — 2026-11-26（已双端发布）

- 「旧港生涯 / 回折光港看看」改为在中心页直接打开告示板弹窗，不再先跳层塔游戏页；关闭后恢复首页位置、焦点与滚动。
- 钱包弹窗标题统一为「钱包与收据」；生涯弹窗层级高于独立窗口导航栏，并锁定背景滚动，只滚动面板正文。
- 游戏页顶栏标题行增加左侧留白；320px 保留页面边距，避免标题截断。
- 版本链 0.21.2 / SW `studiokit-arcade-0.21.2-v1`；不改 key / Schema / IDB / 玩法数值。发布前实测：冒烟 119/119、首航 404/404、PWA 18/18、紧凑触控 18/18、入口 71/71、委托 64/64。设计见 [`DESIGN-0.21.2.md`](apps/arcade/DESIGN-0.21.2.md)，验证见 [`INTEGRATION-0.21.2.md`](docs/arcade-life/INTEGRATION-0.21.2.md)。发布提交 `bc50e61`，[Actions 45858201941](https://github.com/Shawlaw/studiokit/actions/runs/45858201941) 全绿，双端 91/91 文件一致。

## Arcade 0.21.1 — 2026-11-26（已双端发布）

- 修正 0.21.0「身份建立后也无内容入口」的过度实现：生涯身份建立后，中心页在经典目录旁常驻「旧港生涯」内容入口（`?careerPanel=town`，44px 热区）；身份建立前仍只有低强调来信小字，封存时隐藏内容入口但保留生涯设置，解冻恢复，完全重置后消失。
- 不恢复生涯视图 / 默认视图切换或常驻告示板 / 信箱 / 章节链接；经典目录、排序、积分与游玩记录不变。只改中心页 HTML / CSS 与对应断言，不改 key / Schema / IDB / 玩法数据；版本链 0.21.1 / SW `studiokit-arcade-0.21.1-v1`，已双端发布。
- 0.21.1 实测：static 35/35、`career_passive_entry` 61/61、`arcade_smoke` 117/117（含四档窄屏、封存 / 解冻 / 重置）、mobile 318/318、PWA 18/18、archive lifecycle 60/60；独立复审 APPROVE。release 41/41、96 全量 3792/3792、首航 404/404 已通过；full 与真机 / 真人 UNVERIFIED；双端发布 90/90 一致。
- 发布提交 `cbfeef6`，Actions `45840350943` 全绿，双端 90/90 一致；设计见 [`DESIGN-0.21.1.md`](apps/arcade/DESIGN-0.21.1.md)，验证口径见 [`INTEGRATION-0.21.1.md`](docs/arcade-life/INTEGRATION-0.21.1.md)。

## Arcade 0.21.0 — 2026-11-26（已双端发布）

- 生涯中心页彻底被动：经典目录无生涯视图 / 默认视图切换 / 常驻告示板、信箱、章节入口；未读 / 未投递来信只以低强调小字在「继续上次」附近找回，页尾新增二级「生涯设置」入口（封存 / 解冻 / 重置 / 档案），封存时隐藏生涯内容入口与结算线索。
- 故事与任务改为面向玩家的第二人称选择式叙事，选项对应真实动作 / 路线 / 终局；NPC 自述仍保留第一人称，不做虚假分支。
- 生涯设置支持可解冻封存（既有 `state` store 的 `career-archive` 行、事务内重读守卫、解冻推进代次、备份携带标记）与**仅生涯数据**完全重置 `resetAllCareer()`（单事务清空 11 stores，不触碰经典 progress / runs / playtime / scores / challenge / meta / prefs，不可撤销且二次确认）。ADR §22 冻结接口。
- 门禁分层 `static` / `release` / `full`：release 结论明确为 `release passed (not full)`，只有 full 全绿才可写 `ALL GATES PASSED`；CI 增加 L0 static job，Chrome 集严格串行，输出真实耗时，不把「没跑」写成「通过」。
- 经典 localStorage key、IDB v1 / 11 stores、`contentVersion 0.18.0`、玩法数值、关卡与挑战数据零变化。版本链 0.21.0 / SW `studiokit-arcade-0.21.0-v1`。
- 最终 static 35/35、release 41/41 `release passed (not full)`、96 委托 3792/3792、首航 339/339、mobile 318/318、smoke 117/117、archive lifecycle 60/60；full 与真机 / 真人仍 UNVERIFIED。
- 发布提交 `14a19b0`，Actions `45750286945` 全部成功，双端 89/89 文件一致，线上 Arcade 0.21.0。首次 CI 静态层失败（旧目录硬编码 / 浅克隆基线）已修复并重跑成功。详见 [`apps/arcade/CHANGELOG.md`](apps/arcade/CHANGELOG.md)、[`DESIGN-0.21.0.md`](apps/arcade/DESIGN-0.21.0.md) 与 [`INTEGRATION-0.21.md`](docs/arcade-life/INTEGRATION-0.21.md)。

## Arcade 0.20.0 — 2026-11-26（已双端发布）

- 生涯首航 V2：错过的旧港来信可从首页找回并一次点击投递进港；告示板首屏只突出按真实规则推导的当前推荐单，中间单标「路线进展」；收据给出工钱 / 剧情物件 / 世界反应三类回报与下一步，支持继续未完成委托。
- 内容以 `start / progress / complete` 节拍向后兼容扩展，新增 ADR §21 冻结 `originLetter()` / `chapterZero()` / `continuations()` 三个只读接口；生涯内容 `contentVersion` 仍 `0.18.0`，IDB v1 / 11 stores / 所有 localStorage key 与玩法数值不变。
- 版本链 0.20.0 / SW `studiokit-arcade-0.20.0-v1`，沿用 0.19 预载迁移策略。
- 单项门禁逐项串行全绿（首航 339/339、campaign E2E 731/731、移动端 318/318、world 145/145、推荐 111/111、路线一致性 94/94、db 38/38、备份 34/34、a11y 75/75、PWA 18/18、紧凑触控 18/18、冒烟 117/117），但无一次聚合 `ALL GATES PASSED`；真机 / 真人首航 UNVERIFIED。
- 发布：Owner 独立复审 APPROVE 后授权；发布提交 `df91715`，Actions `45719028590` 四项成功，双端各 88/88 文件一致，线上为 0.20.0。详见 [`apps/arcade/CHANGELOG.md`](apps/arcade/CHANGELOG.md)、[`DESIGN-0.20.0.md`](apps/arcade/DESIGN-0.20.0.md) 与 [`INTEGRATION-0.20.md`](docs/arcade-life/INTEGRATION-0.20.md)。

## Arcade 0.19.0 — 2026-11-25（已双端发布）

- 矮视口紧凑模式：带地址栏的手机标签页（≤620×700）收起站点壳条和键盘提示行，画布占屏在 375×548 下从 25–32% 提高到 33–47%；开局弹层改为贴底部的底部弹层，选关与机库面板铺满屏幕，所有开局按钮首屏可见。高屏布局不变。
- 11 款实时游戏加入拇指区暂停键；触屏点「继续」后先解冻画面、下一次触控才恢复；结算弹层出现后 450ms 内不接收触摸。
- 单手手感：影跃上滑影冲，雪铃 / 影跃半屏方向锁，砖块计划挡板相对拖动，二十一点 / 记忆翻牌抬起确认，2048 撤销键入行，打地鼠经典模式双指，星海突击空槽收起与窄屏文案精简。
- 修复 4 款游戏挑战选关层「返回开始」无反应、黄金矿工具品坞间隙误放钩、俄罗斯方块矮视口操作键被切；`career_96_missions` 的贪吃蛇夹具同步到固定四向键。
- 合并 0.18.2 后调整 PWA 升级迁移：只继承旧缓存里的预载清单并重新联网取当前版本游戏页，不再复制旧页面字节，避免新引擎配旧页面。
- 新增门禁 `arcade_compact_touch_test`（18 项，真实触控事件）。详细变更与门禁结果见 [`apps/arcade/CHANGELOG.md`](apps/arcade/CHANGELOG.md) 与 [`apps/arcade/DESIGN-0.19.0.md`](apps/arcade/DESIGN-0.19.0.md)。

## Arcade 0.18.2 — 2026-11-25

- 修复 Cloudflare Pages 上预载后断网跨页失败，从 0.18.1 更新可沿用已有游戏预载。

## Arcade 0.18.1 — 2026-11-24

- 首页优先展示最近存档和紧凑游戏目录，记住排序，统计和积分可按需展开。
- 贪吃蛇采用固定四方向与即时滑动。俄罗斯方块道具移到画布上方，主控和暂停保留在下方拇指区。
- 游戏页左上角返回街机厅。已有生涯可切换首页视图并设置下次默认打开的视图。

## Arcade 0.18.0 — 2026-11-24（已双端发布）

- 星塔回响：C0–C5 六章、三条并列终局（武力/研究/救援）与后日常；章节只从信箱/告示板进入，中心页无生涯 CTA。
- 新增 `campaign-core/ending-reducer/ui/world-state` 与 campaign/chapter/ending/npc/side-stories 内容；终局 C5 唯一、幂等、失败可重试。
- 修复 C0 信箱旗标、终局跨页事件缓冲（adopt/attach）、mustKnow/正文/NPC 渲染、C1 代办路线；中心页 C0 后小字回流入口。
- 测试：campaign-core 53/53、ending 34/34、graph 48/48、world 109/109、campaign E2E 701/701；0.17 回归保持。
- GitHub Pages 与 Cloudflare Pages 均已部署提交 `cfd8119`。见 [Actions 发布记录](https://github.com/Shawlaw/studiokit/actions/runs/45411473922)。

## Arcade 0.17.0 — 2026-11-23（已授权发布，Actions 与双端校验待补记）

- 活世界：16×6 共 96 份职业委托（T1–T3 公开、T4–T6 剧情旗标解锁）、五材商店、模块制造台、16 职业成长、剧情证据与单职业路线；玩家仍只从 LOCAL 线索信进入。
- 16 款游戏接入职业目标与真实事件；职业 run 不写经典局内档/Progress/Scores/挑战/旧机库/星币；补齐层塔隔离缺口、影跃/雪铃经典事件恢复。
- `db.sellItems` 原子卖料；`crystal` 别名统一 `starcrystal`；`review` 55 处回看金样。
- 测试：96/96 tiers（3792 checks）、materials 32、professions 213、story 90、route 214、balance 47；smoke 113、reachability 165、a11y 75、db 38、backup 34、PWA 17。
- 未发布：无 `OWNER_AUTHORIZATION: PUBLISH_TO_MAIN`；详见 [`apps/arcade/CHANGELOG.md`](apps/arcade/CHANGELOG.md)、[`DESIGN-0.17.0.md`](apps/arcade/DESIGN-0.17.0.md)、[`INTEGRATION-0.17.md`](docs/arcade-life/INTEGRATION-0.17.md)。

## Arcade 0.16.0 — 2026-11-23（已授权发布，Actions 与双端校验待补记）

- 旧港告示板委托（层塔施工/星海护航 T1/T2）、免费租机、非战斗代办、飞船机库与职业收据；玩家从 LOCAL 线索信按地址进入，游戏页用真实事件结算。
- 新增 `commission-core/star-combat-config/rental/alternatives`、`ui/town|hangar|receipt`、`content/commissions|items|chapter-01`；`purchase` 支持材料 `costItems` 原子扣减。
- 职业 run 不写经典局内档/旧机库/经典积分/星币；0.16 前置修复星海 `GameMeta.set` 读-合并-写与 `classicLike` 门禁。
- 中心页仍无生涯 CTA；版本链 0.16.0 / SW `studiokit-arcade-0.16.0-v1`。未发布：无 `OWNER_AUTHORIZATION: PUBLISH_TO_MAIN`。详见 [`apps/arcade/CHANGELOG.md`](apps/arcade/CHANGELOG.md) 与 [`DESIGN-0.16.0.md`](apps/arcade/DESIGN-0.16.0.md)。

## Arcade 0.15.0 — 2026-11-22（已授权发布，Actions 与双端校验待补记）

- 新增可关闭的被动微线索与独立生涯数据层（`apps/arcade/career/`，IndexedDB `studiokit:arcade:career` v1，11 stores）；16 款游戏在经典游玩中被动产出线索，无显眼生涯入口、不产生货币/材料。
- 经典/挑战（78 关）/禅/星海割草/旧星币与机库零改动；挑战不产生线索事件，星海割草显式排除。
- `sw.js` 升 0.15.0 并预缓存 career 资源；`verify_deploy` 补 career 路径；新测试 `career_*_test.mjs`。
- 未发布：本地分支提交，无 `OWNER_AUTHORIZATION: PUBLISH_TO_MAIN`。详见 [`apps/arcade/CHANGELOG.md`](apps/arcade/CHANGELOG.md) 与 [`DESIGN-0.15.0.md`](apps/arcade/DESIGN-0.15.0.md)。

## Site — 2026-11-22（文档体系重排、归档与状态徽章）

### Changed
- 重写全部 README（根、Arcade、Badge Studio、Venue Compare、`docs/arcade/`、`docs/arcade/0.9/`、模板），统一为「状态 → 用法 → 架构 → 数据 → 测试 → 边界 → 档案」结构；Arcade README 从 89.8 KB 逐版流水压缩为 33 KB 的当前状态文档，版本历史交给 CHANGELOG 与 `DESIGN-*.md`。
- 根 README 新增纯文本状态徽章区、`文档地图` 与工具/脚本索引；新增 `tools/check_readme_links.py` 校验文档的相对链接、章节锚点与表格列数。

### Fixed
- 修正文档与源码不一致的事实：Arcade 版本链（0.12.6/0.13.0 → 0.14.0）、五子棋与纸牌接龙难度（轻松 → 适中）、积分记录覆盖范围（13 → 16 款）、暂停入口归属、Venue Compare 的链接列行为 / 示例存档语义 / 标记坐标夹取 / 导出体积判断、Badge Studio 的共享导航描述与 `py -3` 用法、`docs/ARCHITECTURE.md` 的存储键清单等。
- 根 README 与 `CONTRIBUTING.md` 不再写死易漂移的门禁项数，改为「以实际输出为准」；`validate_site.py` 新增徽章计数守卫，注册表可用工具数与徽章不一致时直接失败。

### Removed
- 删除 `prompts/`（建仓期的一次性启动 / 发布 Prompt，已由 `START-HERE.md` 与 `docs/RELEASE-RUNBOOK.md` 取代；历史留在 git）。
- 0.8.0 / 0.8.1 / 0.8.2 / 0.9.0 的一次性过程记录（规划、事实冻结、契约、独立评审、试玩包、导入报告等 19 份）归档到 [`docs/archive/`](docs/archive/README.md)，正文与内部链接保持可用，全仓库引用同步改写。设计源与生成产物（`docs/arcade/0.9/levels|docs|scripts|impl|tasks`）仍被门禁读取，**不归档**。

## Arcade 0.14.0 — 2026-11-22（已双端发布）

### Added
- **星海割草（无尽演武）**：开始弹层第 4 按钮（引擎可选 `btn4`，其余 15 款不传、零变化）。四种弹种常驻、火力固定 MAX、大杀器 3 槽满载且用后不消耗、脉冲 / 星盾 / 编队无限次；敌潮 0.26s 刷怪、同屏 32、血量 ×3.2，Boss 战 20 架护卫持续补充；掉落 12% 能量核心（8 杀保底）与大量火力核心 / 军械；Boss 四套专属弹幕（扇形齐射 / 螺旋星雨 / 交叉扫射 / 环爆三连）。受击只扣 22% 能量不掉命，能量是唯一瓶颈。

### Changed
- 同种弹种拾取由 `max(剩余, 固定时长)` 改为 `min(180s, 剩余 + 固定时长)`（散射 12s / 激光 10s / 追踪 11s / 速射 9s），浮字与 HUD 显示累计时长。
- 割草不写分数、不给星币、不写局内档（`serialize()` 在 `mode === 'mow'` 返回 `null`），也不参与最高分与积分记录；真实游玩时长仍计入 `Playtime`。无新增 localStorage key / Schema，挑战 6 关数据与判定零改动。

### Verification
- `arcade_smoke` **113/113**（新增叠加时长 / 上限 / 实际拾取、割草常驻无限与密集掉落、Boss 四套弹幕 / 自动进潮 / 受击扣能量 / 无积分、320px 4 按钮与 6 列道具行）；`arcade_pwa_update_test` 9/9、`zen` 17/17、`calm` 17/17、`tower` 23/23、`immersive` 32/32、`gameplay` all 104/104 + base 22/22、挑战矩阵 78 关；`arcade_run_all_gates.py` ALL GATES PASSED。
- 双端发布：提交 `4c90a4c` 推送 `main`；Actions run `45010510889` 四 job 全绿；CI 与本地 `verify_deploy.py` 均 **41/41** 双端一致（arcade 0.14.0 / badge 2.2.1 / venue 0.2.0）；双端线上无头 Chrome 实测 `Arcade.version=0.14.0`、第 4 按钮可见、`mode=mow` 常驻满载且 `score=0`、0 console error；SW `studiokit-arcade-0.14.0-v1`；真机手感 UNVERIFIED。

## Arcade 0.13.3 — 2026-11-22（已双端发布）

### Fixed
- **Cloudflare Pages 无后缀 URL 导致所有游戏计时为 0**：CF Pages 把 `/games/x.html` **308** 到 `/games/x`，而 `detectCurrentGame()` 用 `g.file === 'x.html'` 精确比较 → `currentGame` 恒为 `null` → `Playtime` 不装载、时间片不启动、`recordRound()` 返回 0（积分记录照常写入）。现改为去 `.html` 后缀 + 小写化比较，并兼容尾斜杠、URL 编码与按游戏 id 兜底。
- 历史上已记成 `0ms` 的轮次无法回填；修复后从下一局开始正常累计。诊断页 `apps/arcade/diag.html` 保留供真机复验。

### Verification
- `arcade_smoke` 108 → **109/109**（测试服务器新增无后缀回退）；线上实测 CF 无后缀 URL `currentGame="block-drop"`、游玩 1.6s 记到 1606ms，GitHub Pages 的 `.html` 路径正常，0 console error。
- 双端发布：提交 `b3a8c7e` 推送 `main`；Actions run `45007754972` 四 job 全绿；`verify_deploy.py` **41/41** 双端一致（arcade 0.13.3）；SW `studiokit-arcade-0.13.3-v1`。

## Arcade 0.13.2 — 2026-11-22（已双端发布）

### Fixed
- **PWA「检查更新」显示已安装版本**：`checkForUpdate()` 旧实现直接返回页面自身的 `ARCADE_VERSION`（= 已安装版本），从不读线上版本。现解析线上 `sw.js` 的 `VERSION` 作为最新版本，再与页面 / SW 版本比较，返回 `latestVersion` / `installedVersion` / `pageVersion` / `updateReason`。
- **SW 从不广播新版本**：`firstActivation` 在每个 SW 实例都从 `true` 开始且 `activate` 只调用一次，`!firstActivation` 恒为 `false`，`arcade-sw-update-ready` 从未发出。改为在清理旧缓存前用「旧版本缓存是否存在」判断升级接管后再广播。
- `updateFound` 改为按版本号比较（新 SW 已接管但页面未刷新也提示刷新）；`controllerchange` 不再用 `null` 覆盖已知版本号；读不到线上版本时提示「检查更新失败」而不谎报「已是最新」；SW 不再缓存 `sw.js` 自身请求。
- **iOS 主屏 PWA 游玩时长永久停摆**：`Playtime` 旧实现要求 `focused`，而 `focused` 只在 window `focus` 恢复；iOS 主屏 PWA 回前台常常只有 `visibilitychange`，漏一次 `focus` 后这一页永久不计时（`scores:v1` 仍照写）。现只认「页面可见 + 弹层关闭」，新增 `syncSegment()` 在可见性 / `pageshow` / 用户点按按键 / 15 秒 tick 上自愈，`recordRound()` 结算后续开时间片。

### Verification
- `arcade_pwa_update_test` 6 → **9/9**（新增真实发版链路与读取失败两条）；`arcade_smoke` **108/108**（新增 3 项「漏发 focus」计时回归）；tower 23/23、zen 14/14、calm 17/17、review 5/5、interaction 5/5、immersive 32/32、gameplay all 104/104 + base 22/22、320–430 与 standalone 布局全过。
- 双端发布：提交 `8493cf7` + `78858e0` ff 合入 `main`；Actions run `45002523350` 四 job 全绿；`verify_deploy.py` **41/41** 双端一致（arcade 0.13.2）；双端线上各 8 项全过、0 console error；SW `studiokit-arcade-0.13.2-v1`；真机更新提示时机待 Owner 复测（UNVERIFIED）。

## Arcade 0.13.1 — 2026-11-22（已双端发布）

### Fixed
- iPhone 非全屏 PWA 看不到大杀器道具栏：4 个军械槽并入主道具行（3 主动 + 最多 3 军械，默认 5 列、`bay` 满级 6 列），空槽常显「▢ 军械」，删除第二行与 `has-star-items` 高度规则。
- 核弹改为追踪弹：Boss 在场实时追踪、无 Boss 飞向画面中央，命中后才清弹 / 结算伤害并播放白闪 + 震屏 + 双层冲击波；追踪弹随局内档保存（`run.nukeShots` ≤3）。
- 「机动强化」（`engine` id 不变，兼容老档）：效果由移速 +6% 改为受击无敌 +0.12s/级与拾取吸附 +6%/级（触屏有效），键盘基础移速固定 320。
- 机库面板打开时显式暂停 `Playtime`，收起后不再被计成有效游玩。

### Verification
- `arcade_smoke` **105/105**、tower 23/23、星海挑战 7/7、层塔挑战 6/6、gameplay base 11/11、zen 17/17、calm 7/7、review 5/5、pwa 7/7、interaction 5/5、immersive 32/32、320–430 + standalone 布局 **43/43**。
- 双端发布：提交 `01eb5b4` 推送 `main`；Actions run `44996450758` 四 job 全绿；`verify_deploy.py` **41/41** 双端一致（arcade 0.13.1）；双端线上实测主道具行 5 列、核弹 0.26s 仍在飞行且 Boss 480 血不变、命中后 354 血 + 冲击波 ×2、0 console error；SW `studiokit-arcade-0.13.1-v1`。

## Arcade 0.13.0 — 2026-11-22（已双端发布）

### Added
- 星海突击「星域远征」三层循环（战斗 → 关卡 → 远征）：机库六项永久改装与星币结算（`floor(score / 16)` + 整备「军费补给 +40」）、局内火力等级 1–5、能量与枯竭、临时编队、核弹级大杀器（反物质核弹 / 轨道炮 / 时空锚）、6 星区主题轮转（带分数补偿）、CLEAR 三选一整备（卡池 8 种）、动画与打击反馈。
- 引擎新增通用游戏数据 `A.GameMeta` + key `studiokit:arcade:meta:v1`（机库存于 `games['star-raid'].hangar`，`formula: 1` 锁公式版本）；备份 JSON 新增可选 `gameMeta`，中心页「清除记录」同步清理机库。

### Changed
- **挑战 6 关数据与判定零改动**，挑战分支不读机库、不写星币；`runs:v1` 只在 `data` 内追加 `run` 字段（挑战为 `run: null`），既有 6 个 key 与 Schema 不变。
- 星币只来自游玩得分：没有内购、广告、签到或每日奖励；其余 15 款游戏保持「无跨局成长」约定。

### Verification
- `arcade_smoke` **103/103**（新增 9 项：主题轮转与陨石、火力 1/3/5 弹道、能量消耗 / 枯竭 / 核心恢复、编队与能量归零返航、核弹清弹与 Boss 480→360、CLEAR 三选一、机库购买 / 持久化 / 备份 / 清除、320 与 390 布局）；星海挑战 7/7、tower 23/23 与层塔挑战 6/6（0.12.7 基线同批复跑）、其余门禁全过。
- 双端发布：提交 `faf1772` 推送 `main`；Actions run `44990933121` 四 job 全绿；`verify_deploy.py` **41/41** 双端一致（arcade 0.13.0）；SW `studiokit-arcade-0.13.0-v1`。

## Arcade 0.12.7 — 2026-11-22（已双端发布）

### Fixed
- 层塔高层「太快太难」：0.12.5 把难度上限推到 4000 后，封顶完美窗口只剩 24–28ms（1.4–1.7 帧，短于一次显示刷新，也只有触摸→显示固有延迟 ~78ms 的 1/3），命中靠运气。按人类计时能力重标定：上限 4000→**1500**、起始 g 680→560、两段斜率 34/14→**4/8**（约 146 层封顶）、振幅 `0.80 − 0.0015f`。
- 结果：封顶完美窗口 **28 → 56.5ms**、可落窗口 178 → 335ms；封顶仍是 10 层的 71% 窗口 / 63% 周期。挑战模式完全隔离，关卡摆速仍为 `680 × speedFactor`。

### Verification
- `arcade_tower_test` 21 → **23/23**（新增 TP-14 真实毫秒窗口守卫）；层塔挑战 6/6；smoke 94/94、zen 14/14、calm 17/17、review 5/5、gameplay base 11/11、pwa 7/7、interaction 5/5、immersive 32/32。
- 双端发布：提交 `0d267d9` 推送 `main`；Actions run `44986037865` 四 job 全绿；`verify_deploy.py` **41/41** 双端一致（arcade 0.12.7）；线上实测 0/30/200 层 g 560/680/1500、周期 3085/2800/1885ms、0 console error；SW `studiokit-arcade-0.12.7-v1`。

## Arcade 0.12.6 — 2026-11-22（已双端发布）

### Fixed
- PWA 独立窗口底部按钮比全屏更靠下：`--ac-thumb-lift` 只定义在 `body.arcade-immersive`，安装为 PWA 后拿不到拇指抬升；画布下方与顶栏重复的 `.game-hint` 还占着高度。现在独立窗口套用同一套 36px 抬升、收起重复 hint、去掉残留留白，并把省下的 34px 还给画布。
- 修后 PWA 与全屏按钮距底完全一致（无安全区 42px / 有安全区 70px），画布增大 34px；横屏沿用既有滚动策略。

### Verification
- `arcade_immersive_buttons_test` 16 → **32/32**（新增 IB-06：4 档竖屏 × 2 种安全区 × 2 游戏，断言 PWA 与全屏按钮距底差 ≤2px）；smoke 94/94、tower 21/21、其余门禁全过。
- 双端发布：提交 `c1c2186` 推送 `main`；Actions run `44977911963` 四 job 全绿；`verify_deploy.py` **41/41** 双端一致（arcade 0.12.6）；线上实测 Δ=0（42/42、70/70）、0 console error；SW `studiokit-arcade-0.12.6-v1`。

## Arcade 0.12.5 — 2026-11-22（已双端发布）

### Fixed
- 层塔难度在 30 层就触顶（`min(1700, 680+34f)`），200 层与 30 层手感相同。改为两段式 `min(4000, 680 + 34·min(f,56) + 14·max(0,f−56))`，约 157 层封顶。
- 升速时 `g` 阶跃会悄悄吃掉能量、摆幅从 216px 塌到 154px 并抖动；现在按「当前角度 + 目标振幅」反解速度做**振幅归一**，摆幅恒等目标 `max(0.62, 0.92 − 0.004f)`。挑战模式隔离。

### Verification
- `arcade_tower_test` **21/21**（新增 TP-13 难度曲线：单调性 + 每档更快 + 振幅归一 + 摆幅下限）；实测周期 2800→1154ms、完美窗口 61→24ms、摆幅稳定 159px；层塔挑战 6/6，其余门禁全过。
- 双端发布：提交 `7593b0a` 推送 `main`；Actions run `44973571565` 四 job 全绿；`verify_deploy.py` **41/41** 双端一致（arcade 0.12.5）；SW `studiokit-arcade-0.12.5-v1`。

## Arcade 0.12.4 — 2026-11-22（已双端发布）

### Fixed
- 回归：0.12.3 的 LOD 判据含 `boxes.length > 60`，导致塔一超 60 层，**普通 1:1 近景**也退化成纯色方块（波纹 / 角件 / 编号全丢）。现 LOD **只由缩放决定**（`dense = view.scale < 0.2`），性能改用视口裁剪（1000 层近景每帧只画 23–24 只），结构轮廓只在 `scale < 0.35` 绘制。

### Verification
- `arcade_tower_test` **20/20**（新增 TP-12 `renderLod` 探针：3/40/120/1000 层近景必须 `dense=false`）；smoke 94/94、其余门禁全过。
- 双端发布：提交 `d79d500` 推送 `main`；Actions 四 job 全绿；`verify_deploy.py` **41/41** 双端一致（arcade 0.12.4）；线上实测近景 scale=1 细节保留、全览 0.2913/0.1028/0.0127 完整入屏；SW `studiokit-arcade-0.12.4-v1`。

## Arcade 0.12.3 — 2026-11-22（已双端发布）

### Fixed
- 全览存在缩放下限（`clamp(avail/span, 0.08, 1)`）：200 层需 0.0624 溢出 144px、1000 层需 0.0127 溢出 2704px。现改为 `Math.min(1, avail/span)`，并让 `overviewT` 接近目标时吸附，消除塔顶塔底各溢出十几 px 的残差。

### Added
- 超高塔 LOD（属性色块 + 最小 8px 屏宽脊线 + 结构轮廓，1000 层每帧绘制 ~9000 → ~1000 次 `fillRect`）；层号按屏幕间距抽稀；横幅显示「压缩 0.013×」；`#test` 的 `stackTo` 上限提到 1200。

### Verification
- `arcade_tower_test` **19/19**（新增 TP-11：40/200/1000 层均完整入屏）；实测 scale 0.2913/0.0624/0.0127、屏幕范围均 116–624、0 溢出；smoke 94/94、其余门禁全过。
- 双端发布：提交 `79be219` 推送 `main`；Actions run `44968445299` 四 job 全绿；`verify_deploy.py` **41/41** 双端一致（arcade 0.12.3）；SW `studiokit-arcade-0.12.3-v1`。

## Arcade 0.12.2 — 2026-11-22（已双端发布）

### Added
- 集装箱释放水平速度：吊钩释放时把单摆切向速度 `L·cosθ·θ̇` 经阻尼（`RELEASE_VX_K = 0.45`、上限 240px/s）传给箱子，落体水平匀速 ⇒ 真实抛物线。落点预测改为 `释放点 + vx·t`，画布升级为抛物线 + 释放点虚影 + 预计落点方框，挑战 `releaseWhenAligned()` 同源。`drop.vx` 为可选字段（旧档缺省 0）。

### Verification
- `arcade_tower_test` **18/18**（新增 TP-10：vx 峰值 >50px/s、预测误差 ≤3px）；参数扫描证实 0.45 时完美窗口 63–115ms，比旧的 43–69ms 更宽；实测 vx 峰值 111–134px/s、预测误差 ≤0.6px。
- 双端发布：提交 `7c6a4a9` 推送 `main`；Actions run `44964004148` 四 job 全绿；`verify_deploy.py` **41/41** 双端一致（arcade 0.12.2）；SW `studiokit-arcade-0.12.2-v1`。

## Arcade 0.12.1 — 2026-11-22（已双端发布）

### Fixed
- 层塔「物理不对劲」根因：站立中的塔被 `ctx.rotate(towerLean)` 整体旋转最多 20°，而落点判定 / 堆叠 / 投影全用未旋转坐标 —— 10 层时视觉塔顶已偏 87.6px，玩家对着看到的塔顶松手必然判偏并终局。现塔身始终轴对齐（**所见即所判**），倾斜改为支撑面 + 重心投影可视化与「塔身不稳」预警。
- 经典模式吊臂小车跟随塔顶（挑战仍按关卡固定 `pivotX`），塔顶恒处摆幅中心；完美吸附力矩改用吸附后偏移；全览从「只平移」改为真正的 zoom-to-fit（40 层 0.29×）；落点投影常显并新增「会落空！」预警；结算拉远后保持全塔缩放。

### Verification
- `arcade_tower_test` **17/17**（新增 TP-07 可达性 / TP-08 zoom-to-fit / TP-09 所见即所判）；独立只读审计复核根因与遗留项；其余门禁全过。
- 双端发布：提交 `7d2a80a` 推送 `main`；Actions run `44961843208` 四 job 全绿；`verify_deploy.py` **41/41** 双端一致（arcade 0.12.1）；双端线上各 6/6；SW `studiokit-arcade-0.12.1-v1`。

## Arcade 0.12.0 — 2026-11-22（已双端发布）

### Fixed
- 全屏 / PWA 底部按钮贴底不好够：新增 `--ac-thumb-lift = 36px`（横屏 20px），四档按钮距底 6→42px、安全区 34→70px，toast 同步抬升。
- 层塔「偏置堆叠不塌」物理 bug：根因是 lean 弹簧平衡点恒为 0、盒子 x 从不位移。新增持久重心 / 支撑模型（偏心 × 重量 × 高度为 comMoment，重心超出支撑半宽且明显倾斜即倒塌），配重道具真实减重心。

### Added
- 层塔「🗺 全览」按钮 + 快捷键 3（0.45s 缩放、层号 / 属性 / 重心标尺、全览期间禁止落箱、结算前 0.9s 拉远）；工地集装箱皮肤与 4 种真实生效属性（标准 / 重型 1.65× / 易碎完美 +20 / 奖励 +25）。
- 合并 0.11.5 的三项修复（双击放大防护、五子棋落子按钮重影、预览取消出口）；新增门禁 `arcade_immersive_buttons_test`（16/16）与 `arcade_tower_test`（13/13）。

### Verification
- immersive 16/16、tower 13/13、interaction 5/5、smoke 94/94、zen 14/14、calm 17/17、review 5/5、gameplay base 11/11、层塔挑战 6/6、pwa 7/7、validate/build/inline/node --check 全过；真机手感 UNVERIFIED。
- 双端发布，SW 缓存键 `studiokit-arcade-0.12.0-v1`；无 localStorage key / Schema / 挑战关卡数据变更。

## Arcade 0.11.5 — 2026-11-21（本地提交，已并入 0.12.0）

### Fixed
- 移动端双击误触放大：17 个页面 viewport 统一加 `maximum-scale=1, user-scalable=no`，`arcade.css` 给 html 补 `touch-action: manipulation`，引擎全局拦截 `dblclick` 默认行为。
- 五子棋全屏落子按钮文字重影：画布与 DOM 各画一份「落子」，改为**画布为唯一文字源**、DOM 退化为两枚透明命中层。
- 五子棋预览无操作出口：拆出「取消 / 落子」两枚按钮，取消只清预览、不动棋盘与回合。

### Verification
- 新增 `tools/arcade_interaction_test.mjs`（5/5）；smoke 94/94、zen 14/14、calm 17/17（五子棋自检 18 条）、review 5/5、gameplay base 11/11 全过；真机双击防护待 Owner 复测（UNVERIFIED）。本版未单独发布，随 0.12.0 上线。

## Arcade 0.11.4 — 2026-11-21（已双端发布）

### Fixed
- iPhone PWA 顶部「被模糊」的真身是**中心页共享 shellbar**（`StudioKit / 街机厅 Arcade / 源码 ↗`），此前几轮误改游戏标题栏。真机诊断页逐方案对比后，改为 standalone 下 `position: sticky; top: 0` 让 shellbar 贴顶，使 WebKit 用其深色纯色替换 iOS 26+ 系统顶缘模糊（`fixed` 方案会导致下方贴边，已排除）。临时诊断页随后删除。

### Verification
- `arcade_pwa_update_test` **7/7**（PU-04 新增 sticky 贴顶断言）；smoke 94/94 等全过；滚动 600px 后 shellbar 仍贴顶。
- 双端发布：提交 `87795d7` 推送 `main`；Actions run `44909647508` 四 job 全绿；`verify_deploy.py` **41/41** 双端一致（arcade 0.11.4）；线上确认 `arcade.css` 含 sticky 规则；SW `studiokit-arcade-0.11.4-v1`。

## Arcade 0.11.3 — 2026-11-21（已双端发布）

### Fixed
- iPhone 安装版顶部模糊真机修复：0.11.2 用 CSS 盖不住 iOS 26+ 的系统级顶缘模糊。根因是 `viewport-fit=cover` + 半透明状态栏让页面画到状态栏下方，系统在顶缘叠加模糊。本版移除全部 17 页的 `viewport-fit=cover` 与中心页半透明状态栏 meta，并保留贴顶的固定不透明深色条作为兜底。

### Verification
- `arcade_pwa_update_test` **7/7**（新增 PU-00 元信息防护与 fixed 顶边条断言）；`validate_site.py` 增加防回归断言；smoke 94/94 等全过。
- 双端发布：提交 `82db383` 推送 `main`；Actions run `44904562855` 四 job 全绿；`verify_deploy.py` **41/41** 双端一致（arcade 0.11.3）；两端线上 HTML 确认无 `viewport-fit=cover`；SW `studiokit-arcade-0.11.3-v1`；真机观感待复测（UNVERIFIED）。

## Arcade 0.11.2 — 2026-11-21（已双端发布）

### Added
- PWA 更新检测：中心页「🔄 检查更新」按钮 + 更新横幅（发现新版本时提示「立即刷新 / 稍后」，不自动刷新打断游玩）；SW 激活后主动向受控页面广播版本，`A.Offline` 新增 `checkForUpdate` / `applyUpdate` / `onUpdate` / `swVersion`，首次安装不误报更新。
- iPhone 安装版顶部修复：Arcade shell 导航条改为深色不透明背景、独立窗口安全区铺纯深色底，消除状态栏下的灰白渐层；游戏顶栏提升为独立合成层、舞台 `isolation: isolate` 约束 `backdrop-filter`。

### Verification
- 新增 `tools/arcade_pwa_update_test.mjs`（6/6）；smoke 94/94、zen 14/14、calm 17/17、review 5/5、gameplay base 11/11、validate/build/inline/node --check 全过。
- 双端发布：提交 `f2f1cd1` 推送 `main`；Actions run `44899492208` 四 job 全绿；`verify_deploy.py` **41/41** 双端一致（arcade 0.11.2）；双端线上各 7/7、0 console error；SW `studiokit-arcade-0.11.2-v1`。

## Arcade 0.11.1 — 2026-11-21（已双端发布）

### Changed
- 结算默认恢复高级模糊蒙层；点专用回看按钮后才透明回看，胶囊可唤回结算。
- 回看按钮按游戏定制文案（赛道/矿场/牌桌/果园等），不再统一叫「回看棋盘」。

### Verification
- `tools/arcade_review_test.mjs` 5/5；全量门禁 ALL GATES PASSED；提交 d51c87e 双端发布，verify_deploy 41/41，线上 12/12（默认模糊蒙层 + 按游戏文案 + 回看切换）。

## Arcade 0.11.0 — 2026-11-21（已双端发布）

### Changed
- 结算回看：16 款游戏结算不再用暗色蒙层盖住最终游戏画面；底部结算卡片 + 「回看棋盘 / 查看结算」一键切换，满足玩家回顾终局画面的需求（共享引擎实现，开局/暂停弹层不变）。
- 五子棋棋盘放大：384×384 → 400×400，格距 34 → 36，棋子半径 14 → 15。

### Verification
- 全量门禁 `tools/arcade_run_all_gates.py` ALL PASSED（smoke 94/94、zen 14/14、calm 17/17、review 5/5、gameplay all 104/104、base 22/22）；新增 `tools/arcade_review_test.mjs` 5/5。
- 双端发布：提交 `8453baf` 推送 `main`；Actions run `44774786680` 四 job 全绿（首次 Verify 传播延迟后同 SHA 重跑通过）；`verify_deploy.py` **41/41** 双端一致（Arcade `0.11.0`）；双端线上无头 Chrome 各 6/6（结算回看与棋盘放大生效，0 console error）。

## Arcade 0.10.0 — 2026-11-20（已双端发布）

### Added
- 新增夹具驱动测试工具：`tools/lib/arcade_fixture.mjs`、`tools/arcade_stage_coverage.mjs`、`tools/arcade_design_check.py`、`tools/arcade_run_all_gates.py`。

### Fixed
- 三款棋牌：二十一点庄家 natural 立即结算、同点 push 优先；五子棋异常自动对局不再伪装和棋，320/375 增加 44px DOM 确认按钮；纸牌接龙修正提示谎报死局/无意义 K 倒列，刷新恢复撤销栈与提示，增加重发入口。
- 挑战：层塔 C05/C06 目标进入判定；方块 C04–C06 改成真实不同落点/摆法空间并支持 data 驱动的“无自然重力”；2048 文案与步数上限一致；星海 C03/C04 二次换位；车道 +5 门牌与时长校准；雪铃彩铃收益与雪花乐谱；影跃影门半径 20 与 `requireDash`；重力窗口收窄；矿工双路线与移除运行时参考顺序。

### Changed
- 设计源以 `docs/arcade/0.9/scripts/build_pack.py` 为最终 authoring 源，全链路重生成；新增 contentRevision、按游戏字段白名单、supportedFeatures、`--check` 生成一致性校验；设计包断言 1088 → 1090，生成器自检 2128 → 3020。
- 参考回放测试从硬编码答案改为统一夹具读取；哈希统一 canonical JSON + UTF-8 + LF。

### Verification
- 本地门禁：`arcade_smoke.mjs` 94/94、zen 14/14、`arcade_calm_games_test.mjs` 17/17、gameplay all 104/104、base 22/22、派生文件重生成 143/143。
- 双端发布：提交 `fc37d2b` 推送 `main`；Actions run `44681529684` 的 Validate and build / Deploy GitHub Pages / Deploy Cloudflare Pages / Verify both deployments 四个 job 全部成功；CI 与本地 `tools/verify_deploy.py` 均 **41/41** 文件 SHA-256 双端一致（Arcade `0.10.0` / Badge `2.2.1` / Venue `0.2.0`，manifest `application/manifest+json`）；双端线上无头 Chrome 各 26/26（中心页 0.10.0 + 16 卡 + 三款棋牌注册、三款棋牌 selftest/regression/开始/暂停、0.10.0 挑战数据字段、0 console error）；SW 缓存键 `studiokit-arcade-0.10.0-v1`。

## Arcade 0.8.6 — 2026-11-19（已双端发布）

### Changed
- 13 款游戏经典局与俄罗斯方块禅模式的结算「再来一局」统一回到开始弹层，支持重新选择当前游戏的模式；俄罗斯方块完整复位到经典入口态并显示经典 / 挑战 / 禅模式三入口。2048「继续挑战」与挑战关「重试 / 下一关 / 返回选关」不变。
- 贪吃蛇触屏由绝对方向四按钮改为左右分区的「↺ 左转 / ↻ 右转」双按钮，相对蛇头方向每次转 90°；按钮高 64px，375px 视口每枚宽 170px。经典两级缓冲与挑战方向队列让快速连点按格依次生效，不会单格掉头；键盘、WASD、滑动仍为绝对方向。

### Verification
- `arcade_smoke.mjs` **91/91**（新增 2 项结算模式选择；贪吃蛇覆盖四档竖屏、双按钮、相对转向与连点）、`arcade_zen_scores_test.mjs` **14/14**、`arcade_gameplay_test.mjs --suite=base --repeat=2` **22/22**；`validate_site.py` / `build_site.py` / `node --check` 全部通过。
- localStorage key / Schema、挑战数据、玩法数值与积分规则不变；真机 iOS/Android 双手手感仍 UNVERIFIED。设计与回滚见 `apps/arcade/DESIGN-0.8.6.md`。
- 双端发布：提交 `14a9160` 推送 `main`；Actions `44553437432` 四 job 全成功；CI 与本地 `tools/verify_deploy.py` 均 **38/38** 文件一致（Arcade `0.8.6` / Badge `2.2.1` / Venue `0.2.0`）；双端线上无头 Chrome **20/20**，SW 缓存键 `studiokit-arcade-0.8.6-v1`。

## Arcade 0.8.5 — 2026-11-19（已发布）

### Fixed
- **极速车道玩一会儿卡死、车辆全部消失（阻断级）**：卡车在地平线缩放到 0 时，`drawCar` 的固定像素内缩（`w-4`）变成负宽度，`A.draw.roundRect` 得到负圆角，Canvas `roundRect()` 抛 `RangeError`；异常发生在 `render()` 内使 rAF 永久停链，画面停在“车全部消失”的半帧。修复 `roundRect` 非负半径夹取与 `drawCar` 比例内缩；`createLoop` 增加逐帧异常兜底，单帧绘制错误不再冻结整局。同时回收 `z>2` 的隐形慢车，避免占满 18 车上限后不再发车。
- **极速车道远处车辆凭空放大**：`scaleAt` 旧公式在地平线为 0，而路面仍有 54px 宽；改为与路面同一条透视曲线（地平线保留 16.1% 车身），并在可见范围外 `z=1.02~1.52` 预生成车辆，进入视野时位置、速度与换道意图已确定。
- **贪吃蛇移动端操作不精准**：逻辑画布 420×740 → 360×430 棋盘优先（375×667 棋盘 180→273px），新增四枚 58px 方向按钮（`pointerdown` 即转向、与键盘/滑动同规则、拦截掉头），触屏隐藏重复 hint。
- **贪吃蛇提速太快**：20 个果实后的速度由 11.8 格/秒放缓到 7.7 格/秒（`max(0.12, 0.2−0.0035n)`）。
- **俄罗斯方块积分记录缺当次消去层数**：经典局写入 `lines`/`level`/`detail: "N 行 · Lv.x"`，中心页积分表详情列显示；禅模式与旧记录不变。

### Added
- 极速车道**转向灯换道**：非卡车随机打灯并线（signal 0.55s → moving 0.5s），车灯闪烁 + 车顶箭头 + 目标车道琥珀虚线导引 + 起灯提示音；目标车道被占或会堵死玩家逃生走廊时放弃；碰撞按连续 `lanePos` 判定。
- 极速车道娱乐点：连超（相邻车道超车累计，4.5s 窗口，≥3 连尾流加速）、加速带（3s +0.16，上限 1.2）、维修箱（+1 车况）、每 1000m 车流加密 5 秒、结算 `S+/S/A/B/C` 评价与“评价 · 最高连超 · 超车数”积分详情。
- 贪吃蛇挑战 HUD 移到顶栏，画布底部常驻本关目标。

### Verification
- `arcade_smoke.mjs` **89/89**（新增极速车道与贪吃蛇 2 项，方块追加消去层数断言）、`arcade_zen_scores_test.mjs` **14/14**、`arcade_gameplay_test.mjs --suite=base --repeat=2` **22/22**；`validate_site.py` / `build_site.py` / `node --check` 通过。
- 4× 快进 + 自动驾驶压力跑（约 3 分钟游戏时间）：0 console error、车流持续存在、转向灯车/加速带出现、最高连超 40、最高有效速度 1.20。
- 兼容：localStorage key/Schema、挑战数据与其余 10 款游戏不变；旧局内档缺新字段按保守默认恢复。
- 双端发布：提交 `bdb1176..ee9b45b`（5 个提交：`cf8979e` 极速车道 / `211d8ca` 贪吃蛇 / `16a2a8b` 方块积分 / `35394a2` 测试 / `ee9b45b` 文档）推送 `main`；Actions `44472286080` 的 Validate and build / Deploy GitHub Pages / Deploy Cloudflare Pages / Verify both deployments 四个 job 全部成功；CI 与本地 `tools/verify_deploy.py` 均 **38/38** 文件 SHA-256 双端一致（Arcade `0.8.5` / Badge `2.2.1` / Venue `0.2.0`，manifest `application/manifest+json`）；双端线上无头 Chrome **20/20**（中心页 0.8.5 + 13 卡、SW `VERSION 0.8.5`、极速车道地平线车身 6.43×9.96px + 打灯车 0→1 完成、贪吃蛇棋盘 309px + 4×58px 按钮 + 向下转向、方块运行时 0.8.5、0 console error）；SW 缓存键 `studiokit-arcade-0.8.5-v1`。

## Arcade 0.8.4 — 2026-11-18（已发布）

### Changed
- 俄罗斯方块画布改为**棋盘优先 340×610**（井口 240×480 占画布 79% 高 / 71% 宽，0.8.3 为 65% / 57%）：右侧信息栏 100→76px、顶部信息带 46px、底部 84px 道具坞带；画布外道具行与触屏重复 hint 移除。经典棋盘占屏比 320 13.3%→25.2%、375 15.9%→28.3%、390 23.9%→40.0%、430 25.7%→40.7%，**棋盘面积 +58%～+89%，棋盘格边长 +26%～+36%**。
- 道具坞：经典/挑战 3 格（换块 / 慢落 / 暂停）、禅模式 4 格（+ ❄ 冻结提速），44px 高、≥44×44、单行不换行；快捷键 `1/2/Z` 与禁用态不变。
- 地铁单手暂停：暂停键为道具坞最后一格（屏幕约 78–85% 高度），并支持触屏双击画面任意位置暂停（320ms/30px，鼠标不触发）；顶部按钮、`P`/`Esc`、切后台自动暂停保留，共用 `pauseByUser()`。

### Fixed
- `shared/site.css` 门户 `.tool-icon`（46×46 图标卡）命中街机厅道具按钮同名 class，把 emoji 撑成方块；街机厅改用 `.tool-glyph`，13 款游戏道具按钮恢复 16px emoji。

### Verification
- `arcade_smoke.mjs` **87/87**（新增拇指区暂停/双击暂停 1 项）、`arcade_zen_scores_test.mjs` **14/14**、`arcade_gameplay_test.mjs --suite=base --repeat=2` **22/22**；`validate_site.py` / `build_site.py` / `node --check` 通过。
- 双端发布：提交 `77cb02a..ecfdda4`（3 个提交：`853739c` 道具坞 / `0756490` 地铁单手暂停 / `ecfdda4` 棋盘优先画布）推送 `main`；Actions `44122372096` 的 Validate and build / Deploy GitHub Pages / Deploy Cloudflare Pages / Verify both deployments 四个 job 全部成功；CI 与本地 `tools/verify_deploy.py` 均 **38/38** 文件 SHA-256 双端一致（Arcade `0.8.4` / Badge `2.2.1` / Venue `0.2.0`，manifest `application/manifest+json`）；双端线上无头 Chrome **18/18**（中心页 0.8.4 + 13 卡、SW VERSION 0.8.4、方块页运行时 0.8.4、390×844 棋盘 257×513、道具坞 3 格含暂停 / 禅模式 4 格含冻结、触屏 hint 隐藏、0 console error）；SW 缓存键 `studiokit-arcade-0.8.4-v1`。
- 兼容：localStorage key/Schema（`progress/runs/prefs/playtime/challenge/scores`）、玩法、存档、积分记录与挑战记录全部不变；`#test` 钩子字段不变。

## Arcade 0.8.3 — 2026-11-15（已发布）

### Fixed
- Android 手机浏览器里 StudioKit 顶部导航条上方多出一条空白（Owner 实机反馈：浏览器报告约 40px 顶部安全区，但顶部实际已被浏览器 UI 占据）。共享 `.studiokit-shellbar` 现在只在独立窗口（安装到桌面/主屏幕）应用 `safe-area-inset-top`，并把安全区加在 38px 导航行之外；普通标签页保持 38px、文字垂直居中。
- `site-shell.js` 用 `display-mode: standalone` / `navigator.standalone` 判断独立窗口；`--studiokit-shellbar-h` 在 resize 时同步，旋转后游戏页扣减高度不再使用旧值。
- Arcade 版本全链升至 `0.8.3`（`ARCADE_VERSION`、注册表、中心页版本标记、SW `VERSION` 与缓存键 `studiokit-arcade-0.8.3-v1`），已装 SW 的用户会随版本刷新 `shared/site.css` 与 `site-shell.js`。

### Verification
- `arcade_smoke.mjs` **86/86**（新增浏览器模式安全区回归断言；独立窗口安全区断言改为真实 standalone 模拟，校验 38px 导航行 + 安全区与文字居中）；`arcade_zen_scores_test.mjs` 14/14、`arcade_gameplay_test.mjs --suite=base --repeat=2` 22/22；`validate_site.py` / `build_site.py` / `node --check` 通过。
- 双端发布：提交 `c1727e7` 推送 `main`；Actions `43670060561` 的 Validate and build / Deploy GitHub Pages / Deploy Cloudflare Pages / Verify both deployments 四个 job 全部成功；CI 与本地 `tools/verify_deploy.py` 均 **37/37** 文件 SHA-256 双端一致，线上 Arcade `0.8.3` / Badge `2.2.1`；双端线上无头 Chrome 复测普通浏览器模式（模拟 40px 顶部安全区时 shellbar 仍为 38px、文字居中）与独立窗口（40+38=78px），SW 缓存键 `studiokit-arcade-0.8.3-v1`，0 console error。Owner 的那台 Android 浏览器仍建议发布后复测。

## Arcade 0.8.2 — 2026-11-13（已发布）

### Changed
- 俄罗斯方块控制区压缩（Owner 试玩反馈：按钮区占太多游戏画面）：删除禅模式独立按钮行，冻结/恢复提速并入道具行（同一行第 3 个按钮）；结束本局保留在暂停弹层；禅模式隐藏重复 hint；道具行按钮固定 44px、页面间距与底部留白压缩；画布高度规则回收空间。
- 实测禅模式画布面积相对同版本经典模式 **+18%～+47%**、相对 0.8.1 禅模式 **+41.6%～+126.8%**（320/375/390/430/桌面），画布高度比经典多 56–60px，四档与桌面 0 溢出；经典/挑战/存档/积分记录行为与 localStorage key/Schema 全部不变。

### Verification
- 门禁：`arcade_zen_scores_test.mjs` **14/14**（ZS-04 含控件压缩/画布增量断言）；`arcade_smoke.mjs` **85/85**；`arcade_gameplay_test.mjs --suite=base --repeat=2` **22/22**；`validate_site.py` / `build_site.py` / 全部 `node --check` / `git diff --check` 通过；取舍见 `apps/arcade/DESIGN-0.8.2.md`。
- 双端发布：提交 `077ccf5` 推送 `main`；Actions `43447829596` 的 Validate and build / Deploy GitHub Pages / Deploy Cloudflare Pages / Verify both deployments 四个 job 全部成功；CI 与本地 `tools/verify_deploy.py` 均 **37/37** 文件 SHA-256 双端一致，线上 Arcade `0.8.2` / Badge `2.2.1`；双端线上无头 Chrome **14/14**（门户/中心页 0.8.2 + 13 卡 + 积分区；方块页经典画布 316×558、禅模式 348×614（+56）；3 个道具行按钮 44px、hint 隐藏、无独立按钮行；真实点击冻结按钮切换文案/aria；结算写 zen 记录且经典 high 不变）；SW 缓存键 `studiokit-arcade-0.8.2-v1`。iOS/Android 真机触控与低端机帧率仍 UNVERIFIED。

## Arcade 0.8.1 — 2026-11-13（已发布）

### Added
- 俄罗斯方块禅模式：开始弹层第三入口「🧘 禅模式」，无限游玩（不设 40 行收局与关卡终点）；速度随等级提升，键盘 `Z` / 画布下方「❄ 冻结提速」可停止速率增加，「▶ 恢复提速」立即追平当前等级；顶栏与画布内禅模式 HUD、暂停「结束本局并记录」与井口结束结算；禅模式局内状态写入既有 `runs:v1` data，刷新可恢复；不写经典最高分。
- 中心页积分记录表：新增 `A.Scores` 与独立存储 `studiokit:arcade:scores:v1`（Schema v1，最新在前、最多 300 条）；13 款游戏统一结算点自动收集经典积分，禅模式结算追加 `mode:'zen'` 记录；中心页「游玩统计」之后新增表格（时间 / 游戏 / 模式 / 得分 / 详情），支持游戏与模式筛选、单独清除、导出/导入。
- 0.8.1 设计/契约：`apps/arcade/DESIGN-0.8.1.md`、`docs/archive/0.8.1-CONTRACT.md`、`docs/archive/0.8.1-REVIEW.md`。

### Changed
- `ARCADE_VERSION`、注册表、中心页版本标记与 Service Worker 缓存键统一升至 `0.8.1`；共享弹层支持可选第三按钮（其他游戏零改动）。
- 测试新增 `tools/arcade_zen_scores_test.mjs`（14 场景）；`arcade_smoke.mjs` 85/85 与 `arcade_gameplay_test.mjs --suite=base --repeat=2` 22/22 保持零回归。

### Compatibility
- `progress:v1` / `runs:v1` / `prefs:v1` / `playtime:v1` / `challenge:v1` 的 key 与 Schema 全部未变；只新增 `scores:v1`。旧备份导入时保留当前积分记录；损坏积分数据读取 fail-closed；禅模式不改变经典最高分与挑战记录。

### Verification
- 发布前独立评审：**APPROVE-WITH-NOTES / 0 Blocker / 2 Major / 8 Minor / 9 UNVERIFIED**（`docs/archive/0.8.1-REVIEW.md`）；2 Major（发布声明时序、320/375 窄屏禅模式入口被裁剪）与相关 Minor 已在发布前修复/记录。
- 门禁：`arcade_zen_scores_test.mjs` **14/14**（含新增四档三入口可见断言）；`arcade_smoke.mjs` **85/85**；`arcade_gameplay_test.mjs --suite=base --repeat=2` **22/22**；`validate_site.py` / `build_site.py` / 全部 `node --check` / `git diff --check` 通过；commit-time-policy 2/2 合规。
- 双端发布：提交 `575a766`（功能）+ `41fa79e`（评审修复）推送 `main`；Actions `43423208129` 的 Validate and build / Deploy GitHub Pages / Deploy Cloudflare Pages / Verify both deployments 四个 job 全部成功；`tools/verify_deploy.py` **37/37** 文件 SHA-256 双端一致，线上 Arcade `0.8.1` / Badge `2.2.1`；双端线上无头 Chrome **10/10**（门户/中心页/积分记录区/方块页 0.8.1/禅模式无限/冻结恢复/结算不污染最高分/中心页表格显示禅记录）；SW 缓存键 `studiokit-arcade-0.8.1-v1`。iOS/Android 真机触控、30 分钟以上长局与真人理解度仍 UNVERIFIED。

## Arcade 0.8.0 — 2026-11-13（已发布）

### Added
- 影跃：空中影冲（每次着陆补充一次，Shift/J + 独立触屏按钮）与「影之试炼」挑战模式（影门出口、失败 1 次点击重试、可选卷轴、双路线、失败复盘）；0.8 试炼随后迁移为 0.9 设计包的 C01–C06。
- 挑战模式：导入 Owner 0.9 关卡设计包（13 游戏 × 6 关 = 78 关），每款游戏新增第二种入口「挑战 6 关」：固定盘面/地图/时间轴/车流/障碍/砖阵/铃序/委托/波次/矿图，选关解锁、记录/最佳/assisted/收集、暂停退出、1 次点击重试。
- 平台：`A.Challenge` 共享 API 与独立记录 key `studiokit:arcade:challenge:v1`（导出/导入/清除兼容）；`tools/arcade_09_data.mjs` 校验设计包并幂等生成 13 个运行时数据；挑战 UI 共享样式与 SW 预缓存。

### Changed
- `ARCADE_VERSION`、注册表、中心页版本号与 Service Worker 缓存统一升至 `0.8.0`。
- 影跃 0.8 `mode:'trial'` 旧档安全降级（映射 C01–C03 或提示重开，不静默删档）。

### Compatibility
- `progress:v1` / `runs:v1` / `prefs:v1` / `playtime:v1` 的 key 与 Schema 均未改变；挑战局状态只追加在 `runs:v1` 的 `data`，挑战记录使用独立 `challenge:v1`；挑战不写经典最高分与 Playtime 轮次。

### Verification
- `validate_site.py` / `build_site.py` / 全部 `node --check`（含 13 页内联脚本）通过；`arcade_smoke.mjs` **85/85**；`arcade_gameplay_test.mjs --suite=all --repeat=2` **208/208**（798s）；78 关设计与运行时数据门禁、13 游戏经典入口门禁 PASS；`tools/arcade_09_data.mjs` 重跑字节一致。
- 独立 Reviewer：APPROVE-WITH-NOTES / 0 Blocker（5 项设计差量需 Owner 裁决）；原生 CDP 独立实玩 47/47。
- 双端发布：提交 `95a063f` 推送 `main`；Actions `43369758813` 的 Validate and build / Deploy GitHub Pages / Deploy Cloudflare Pages / Verify both deployments 四个 job 全部成功；`verify_deploy.py` 37/37 文件 SHA-256 双端一致（含 13 个挑战数据脚本），线上 Arcade `0.8.0` / Badge `2.2.1`；双端线上无头 Chrome 12/12。iOS/Android 真机手感与 Owner 两轮试玩仍 UNVERIFIED。

## Arcade 0.7.0 — 2026-11-13（已发布）

### Added
- 13 款游戏全部增加由玩家主动使用的局内道具（每款 2 个；黄金矿工保留原有 4 个并重新平衡），共享 `A.createToolbelt` 统一 UI、次数、禁用态与可选快捷键；没有商店、货币、签到、每日奖励或付费抽奖。
- 自然收尾与即时反馈：2048 合成 2048 后的胜利结算、砖块计划第 3 关圆满收局、重力翻转 3000m 星门、贪吃蛇 20 果实丰收、俄罗斯方块新局 40 行、星海 Boss 击破后的「下一关 / 圆满收局」、极速车道 5000m 终点；以及记忆跳过预览、地鼠得分跳字、影跃落点提示、层塔落点偏差、矿工夹中收益提示等。
- 中心页 🎲「惊喜一下」随机打开一款游戏（连续点击不重复上一款，不附奖励）；页脚「快乐约定」说明无签到/无每日目标。
- 单个游戏页有效游玩累计 20 分钟后的一次性温柔休息提醒：不自动暂停、不反复催促、不写入存储。
- `apps/arcade/DESIGN-0.7.0.md` 记录产品原则、每款数值、兼容与回滚。

### Changed
- `ARCADE_VERSION`、注册表、中心页版本号与 Service Worker 缓存统一升至 `0.7.0`。
- 黄金矿工两项减少浪费的重平衡：瞄准线只在钩爪摆动时计费；强力绞盘改为夹物成功入账才扣次数。

### Compatibility
- `progress:v1` / `runs:v1` / `prefs:v1` / `playtime:v1` 的 key 与 Schema 均未改变；新字段只追加在各游戏 `runs:v1` 的 `data` 内，旧档缺字段按初始补给恢复，存在字段逐项 clamp。

### Verification
- `validate_site.py` / `build_site.py` / `node --check` 与扩展后的 `arcade_smoke.mjs` 通过（共享道具栏、一次性提醒、随机入口、13 款道具真实效果、13 款旧档补给、320/375/390/430 + 横屏 + 安全区、PWA/断网），套件连续两次 85/85。
- 独立复审提出的两个 Major（画布内道具栏遮挡、旧无尽档被强制收尾）已修复并加入回归；`verify_deploy.py` 双端校验清单扩到 24 个文件。
- 提交 `34f03df` 推送 `main`；Actions `43274342320` 的 Validate and build / Deploy GitHub Pages / Deploy Cloudflare Pages / Verify both deployments 全部成功。
- GitHub Pages <https://shawlaw.github.io/studiokit/> 与 Cloudflare Pages <https://studiokit.pages.dev/> 双端 24/24 关键文件 SHA-256 一致；线上 Arcade `0.7.0` / Badge `2.2.1`。iOS/Android 真机试玩与原生全屏仍 UNVERIFIED。

## Arcade 0.6.2 — 2026-11-12

### Fixed
- 黄金矿工：目标金额统一取整。瞄准线按秒扣费会留下小数，之前提前结算进入下一关时会把小数带进目标，HUD/结算出现很长的数字；现在关卡起点按 HUD 显示的整数金额计算，旧档中的小数目标在恢复时也会取整。
- 黄金矿工 HUD 可读性：画布顶部增加深色渐隐背景，金额/关卡/倒计时改用高对比浅色；DOM 子 HUD 的「目标」改为金色胶囊并放大数字，窄屏下仍保持单行。
- 俄罗斯方块：触屏按钮从五键等宽横排改为左右手分区——左手 `←` / `→` 大键横移，右手 `↻` 旋转、`↓` 加速、`⇓` 落底；按钮增高到 64px（320px 下 58px），加入图标 + 文字标签、分组间距与落底实心金色强调，支持左手横移与右手加速双指同按。
- 俄罗斯方块：`加速` 按住按 0.06s/格逐格下落、不立即锁定；`落底` 点按立即锁定并触发短促下沉/金色脉冲/低沉音效，支持的设备附带 16ms 轻震；提示统一为“↓ 按住加速 · ⇓ 点按落底”。
- 俄罗斯方块：移除画布隐藏触摸区（左右半屏横移、中列旋转、底部软降）；点按/按住画布不再误移动或误软降。DAS/ARR 自动连移不再逐格播放 UI 音效。

### Changed
- `ARCADE_VERSION`、`shared/tool-registry.json`、中心页版本号与 Service Worker 缓存统一升至 `0.6.2`；已安装 PWA 会获取新引擎。
- 新增 `apps/arcade/DESIGN-block-controls.md`，记录触屏按钮布局、兼容与回滚边界。

### Verification
- `validate_site.py` / `build_site.py` / `node --check`（home、site-shell、engine、sw）通过。
- `arcade_smoke.mjs` 66/66：覆盖按钮顺序/标签/尺寸/分组、多指同按、画布不劫持、黄金矿工目标取整、320/375/390/430 与安全区。
- GitHub Pages 与 Cloudflare Pages 双端逐文件 SHA-256 一致；线上运行时验证结果见 T031。

### Release
- 提交 `0159437`；Actions `43155182519` 的 `Validate and build`、`Deploy GitHub Pages`、`Deploy Cloudflare Pages`、`Verify both deployments` 全部成功。
- GitHub Pages <https://shawlaw.github.io/studiokit/> 与 Cloudflare Pages <https://studiokit.pages.dev/> 双端 11/11 关键文件 SHA-256 一致；Arcade `0.6.2` / Badge `2.2.1`。

## Site — 2026-11-12

### Added
- 根目录新增 `LICENSE`（MIT，Copyright (c) 2026 Shawlaw）；README 增加源码入口与「许可」说明（含品牌/商标保留与商业使用边界）。
- 门户页头与所有工具页的共享导航条新增「源码」链接，指向 <https://github.com/Shawlaw/studiokit>，新标签页打开并带 `rel="noopener noreferrer"`。

### Changed
- `shared/site-shell.js`：右侧改为操作区容器；窄屏只隐藏 `LOCAL-FIRST TOOLS` 标语，源码链接保留；工具名过长时省略，不再撑宽导航条。
- `tools/validate_site.py`：`LICENSE` 纳入必检文件，新增 MIT 文本、两处源码链接与 `rel=noopener` 校验。
- `docs/DECISIONS.md`：新增 ADR-0005，记录 MIT 取舍、商标保留与后续换协议的前提。
- `docs/ARCHITECTURE.md`：补充共享 shell 现在同时提供源码入口。

### Verification
- `validate_site.py` / `build_site.py` / `node --check shared/site-shell.js` / `node --check shared/home.js` 通过。
- `arcade_smoke.mjs` 66/66（含 320/375/390/430 无横向溢出与刘海安全区 shellbar 高度）。
- CDP 实测 320/390/430：shellbar 高度 38px、`scrollWidth` 等于 `innerWidth`，门户/徽章工作台/街机厅/黄金矿工页链接 `href`、`target="_blank"`、`rel="noopener noreferrer"` 正确；截图复核页头与导航条排版。
- 随 Arcade 0.6.2 发布（提交 `0159437`，Actions `43155182519`），双端逐文件校验通过。

## Arcade 0.6.1 — 2026-11-12

### Fixed
- 星海突击：Boss 从顶部入场穿过时不再与贴顶玩家发生机体碰撞，入场完成前也不会发射弹幕；避免刚进入 Boss 战就被无预警撞掉一条命。
- 回归：Boss 清关断言增加生命 +1 校验，`arcade_smoke.mjs` 仍为 66/66。

### Changed
- `ARCADE_VERSION` / Service Worker 缓存版本升至 `0.6.1`，已安装 PWA 会获取修复后的引擎。

### Release
- 提交 `1c9501e`；Actions `43060497094` validate + build + deploy 成功。
- 线上 <https://shawlaw.github.io/studiokit/apps/arcade/> 验证 0.6.1：Boss 清关生命 3→4、入场无碰撞、叠加/移动/瞄准线/显式全屏与缓存 0.6.1 均通过；iOS/Android 真机仍 UNVERIFIED。

## Arcade 0.6.0 — 2026-11-12

### Added
- 星海突击：每 30 秒普通波次后进入关卡 Boss 战，Boss 有独立血条与三档火力，击破后生命 +1、掉落 3 份 Buff 并进入下一关。
- 星海突击：散射 / 激光 / 追踪 / 速射改为可叠加，普通弹始终发射，HUD 同时显示各 Buff 剩余时间。
- 星海突击：玩家可在整屏纵向移动（46–714，仅避开顶部 HUD）。
- 黄金矿工：第四个道具「瞄准线」（快捷键 4），显示当前钩爪方向与首个命中物，开启后每秒扣 $2，余额不足自动关闭。

### Fixed
- 黄金矿工：连续使用「指哪打哪」后摆幅变小、摆速变慢。摆角与钩爪朝向分离，瞄准只改伸出方向，收钩后恢复原摆动能量；旧档缺少朝向时回退到摆角。
- 全屏：移除“点开始/继续弹层任意位置自动全屏”的 0.4.0 行为，只有 `⛶` / `F` / 弹层按钮显式进入；`prefs.immersive` 仍记录但不再劫持普通触控。
- 中心页「继续上次」长摘要在 320px 撑宽页面：续玩卡片补 `min-width:0`。

### Verification
- `validate_site.py` / `build_site.py` / `node --check` 通过。
- `arcade_smoke.mjs` 66/66：新增矿工摆动能量、瞄准线计费、星海弹种叠加、Boss 清关、全屏移动、点开始不自动全屏与 320px 道具条宽度检查。
- 线上 0.6.0 无头浏览器验证：13 卡、PWA installability 0 错误、缓存键 `studiokit-arcade-0.6.0-v1`、预载 24/24、叠加/移动/Boss/瞄准线/显式全屏与零 JS 错误通过；iOS/Android 真机、系统分享与原生全屏仍 UNVERIFIED。

### Release
- 提交 `6debd77`；Actions `43057971576` validate + build + deploy 成功。
- 线上 <https://shawlaw.github.io/studiokit/apps/arcade/> 已更新到 0.6.0。

## Arcade 0.5.1 — 2026-11-11

### Fixed
- 游玩统计在连续游玩超过 15 秒后停止累计：15 秒定时落盘关闭了当前时间片却没有重新开启，导致第一次落盘后必须暂停/切后台/重新聚焦才继续计时。现在每次落盘后立即开启下一段时间片；暂停、失焦、后台、开始界面仍不计时。
- 修复前的历史统计不会自动补回；需要干净数据时可清除对应游戏记录。

### Changed
- Service Worker 缓存版本升至 `0.5.1`，已安装 PWA 会获取新的 `engine.js`，不会继续使用 0.5.0 的旧缓存。
- 数据 Schema 不变：仍为 `studiokit:arcade:playtime:v1`（Schema v1）及既有 progress/runs/prefs key。

### Verification
- `validate_site.py` / `build_site.py` / `node --check` 通过。
- `arcade_smoke.mjs` 63/63，新增连续游玩 17 秒的回归检查（手动 flush 后 ≥16 秒）。
- 线上 0.5.1 无头浏览器验证：13 卡、PWA installability 0 错误、缓存键 `studiokit-arcade-0.5.1-v1`、预载 24/24、连续游玩 17 秒实测 `17012ms`、矿工连续瞄准与零 JS 错误均通过。

### Release
- 提交 `6739521`；Actions `43008560646` validate + build + deploy 成功。
- 线上 <https://shawlaw.github.io/studiokit/apps/arcade/> 已更新到 0.5.1。iOS/Android 真机安装、系统分享面板与原生全屏仍 UNVERIFIED。

## Arcade 0.5.0 — 2026-11-11

### Added
- 游玩统计：中心页累计/今日/近 7 天时长、完成轮次、7 日柱状图、分游戏时长与最近 30 轮明细；只统计真实游玩时间（暂停/切后台/开始界面不计）。
- `studiokit:arcade:playtime:v1`（Schema v1）；导出/导入备份新增可选 `playtime`，旧备份兼容。
- 分享：中心页合集链接 + 游戏弹层单游戏深链；系统分享优先，剪贴板兜底。
- PWA：`manifest.webmanifest`、`sw.js`、192/512/maskable/Apple Touch 图标；中心页可安装到桌面。
- 离线预载：显式缓存中心页外壳 + 13 款游戏，显示进度；断网可开已预载内容，未预载页显示提示。
- `apps/arcade/DESIGN-0.5.0.md`：统计、分享、缓存策略、兼容与回滚说明。

### Changed
- `ARCADE_VERSION`、注册表、README/CHANGELOG 同步到 0.5.0；既有 progress/runs/prefs key 与 Schema 不变。
- 单游戏清除/全部清除同步清理游玩统计；导入失败回滚 progress/runs/playtime 三个 key。

### Fixed
- 黄金矿工：连续使用「指哪打哪」锁定正下方物品后，摆角被设为 0、角速度清零，收钩回到摆动状态会停在垂直平衡位不再左右摆动。现在瞄准时保留同侧最小角速度，收钩和旧档恢复时也会补起步能量。

### Verification
- `validate_site.py` / `build_site.py` / `node --check` 通过。
- `arcade_smoke.mjs` 63/63：计时与暂停排除、轮次明细、汇总展开、备份兼容、分享兜底、manifest/SW、预载 24 项、停服务器后的中心页/游戏离线打开与未预载提示、矿工连续瞄准三次后恢复摆动。
- 线上运行时验证：13 卡 / PWA 可安装（installability 0 错误）/ SW scope `/studiokit/apps/arcade/` / 预载 24-24 / 矿工连续三轮瞄准后摆角变化 0.4+ / 零 JS 错误。

### Release
- 功能提交 `b8abe41`、摆钩修复 `c8c049d` fast-forward 合入 `main`。
- Actions `42974993445` validate + build + deploy 成功。
- 线上 <https://shawlaw.github.io/studiokit/apps/arcade/> 验证 0.5.0；iOS/Android 真机安装、系统分享面板与原生全屏仍 UNVERIFIED。

## Arcade 0.4.0 — 2026-11-10

### Added
- 13 款游戏共享全屏/沉浸模式：顶栏 `⛶`、开始/暂停弹层入口、键盘 `F`；支持 Fullscreen API 时请求原生全屏并尝试锁定竖屏，不支持或被拒绝时退化为 CSS 沉浸布局（iPhone Safari 走此路径）。
- 全屏偏好记忆：`studiokit:arcade:prefs:v1` 新增 `immersive`，下次从开始/继续弹层进入时自动恢复；主动退出后不再强制。
- 黄金矿工限量道具：🎯 指哪打哪、⏳ 加时 10 秒、💪 强力绞盘；触屏按钮与快捷键 `1 / 2 / 3`，通关按关补给、设上限。
- `apps/arcade/DESIGN-0.4.0.md`：全屏/道具设计、数值、兼容、验收和回滚说明。

### Changed
- 黄金矿工首关摆速由 520 降到 300，随后 380 / 470 / 580 / 700，无尽关 +80/关、上限 1300。
- 道具状态写入既有局内档 Schema v1（`data.tools` / `data.winchArmed`）；旧档缺字段时按初始补给恢复，物品坐标会被抬到道具条上方。
- 手机顶栏为全屏按钮腾位：≤460px 隐藏 DOM HUD、返回链接收成箭头、压缩间距；画布内 HUD 保留，最高分在中心页/结算查看。

### Fixed
- 道具条按实际高度动态计算物品下限，320px 小屏、全屏切换、地址栏收放和旧档恢复都不会把物品压在道具条后面。
- 达标提示按钮从固定视口底边移到画布内、道具条上方；钩爪不再伸到道具条后面。
- 旋转/全屏切换后画布尺寸延迟重算；指针状态增加 `seen` 字段，供瞄准预览使用。

### Release
- 提交 `49bc1aa`（功能）、`1b9ce14`（任务归档）fast-forward 合入 `main`。
- GitHub Actions `42846474565`、`42848635797` 均 validate + build + deploy 成功。
- 线上 <https://shawlaw.github.io/studiokit/apps/arcade/> 验证 0.4.0 / 13 卡 / 全屏与道具可用；`arcade_smoke.mjs` 57/57。

### Docs
- 根目录 README、START-HERE、ARCHITECTURE、ROADMAP、BASELINE、RELEASE-RUNBOOK、DECISIONS、CONTRIBUTING 与 AGENTS 项目事实同步到当前 0.4.0 状态。

## Arcade 0.3.2 — 2026-11-09

### Fixed
- 黄金矿工：夹中的物品只跟随钩爪绘制，原位置不再重复显示。
- 记忆翻牌：改为 6 关由少到多（6→24 张），预览时间 3.2→1.8 秒平滑递减。

### Release
- `tools/arcade_smoke.mjs` 扩至 51 项；提交 `2df2dbd` 经 fast-forward 合入 `main` 并发布。

## Arcade 0.3.1 — 2026-11-09

### Changed
- 按游戏性评审完成公平性、移动端输入和生命周期打磨：多指隔离、pointercancel/失焦清理、44px 暂停按钮、safe-area、移除全页 `user-scalable=no`。
- 雪铃去重、影跃可达平台、星海波次上限、赛车安全走廊、层塔落点投影、黄金矿工前 5 关独立配置。
- `tools/arcade_smoke.mjs` 扩至 49 项。

### Release
- 独立 Reviewer A/B/C/D 复核无 Blocker/Major；`793a6fd` fast-forward 合入 `main`，Actions `42565028915` 成功。

## Arcade 0.3.0 — 2026-11-09

### Added
- 街机厅扩至 13 款竖屏游戏，新增记忆翻牌、2048、砖块计划、重力翻转、贪吃蛇、打地鼠。
- 局内进度自动保存与「继续上次」；中心页搜索、类型筛选、只看玩过、排序、续玩区和 JSON 导出/导入。
- 共享运行时新增 `RunSave`、`createRunAutosave`、`createOverlayUi`、`bindPause`、`showResumePrompt`。

### Release
- 版本 0.3.0 发布；提交 `aba11a9`，Actions `42501786872` 成功。

## Arcade 0.2.0 — 2026-11-08

### Added
- 俄罗斯方块、极速车道、黄金矿工三款 GBA 风格复刻，街机厅扩至 7 款。
- 全部游戏支持键盘 + 触摸双输入；俄罗斯方块触屏按钮面板、车道变道按钮。

## 0.1.0 — 2026-10-31

### Added
- 建立 StudioKit 静态多工具 Monorepo。
- 增加统一门户、工具注册表和工具页共享导航。
- 纳入 Badge Studio v2.2.0；发布前默认示例改为中性内容并升到 v2.2.1。
- 增加单页工具模板、新工具脚手架、站点校验与静态构建脚本。
- 增加 GitHub Pages Actions 部署流程与 Flash Agent 工作约定。

### Fixed
- 共享导航条注入后把实测高度写入 `--studiokit-shellbar-h` CSS 变量；Badge Studio 桌面端视口高度计算扣除该变量，消除 38px 垂直溢出。
- 工具注册表 planned 项版本号改为空字符串，避免门户卡片渲染出 "v—" 徽标。

### Notes
- Rounded Image 仅列入规划，当前版本不包含该工具实现。
