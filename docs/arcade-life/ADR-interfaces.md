# ADR-0001 Arcade Life 运行时接口冻结（0.15–0.18）

- 状态：Accepted（B02，0.15 起生效）
- 日期：2026-11-22
- 适用：`apps/arcade/` 下新增的 `career/` 运行时与 16 款游戏页的只读适配
- 约束来源：仓库 `AGENTS.md`、`docs/BASELINE.md`；外部开发包的《产品不可变量》《隐藏发现》《架构与数据》《扩展契约 V1.1》
- 面向读者：实现 Worker、独立 Reviewer、后续版本维护者

本 ADR 只冻结**接口与数据契约**，不记录剧情路线、谜底、阈值答案与策划文案。运行时内容放在 `apps/arcade/career/content/*.json`，由内容任务维护；公开文档与提交信息不得复述其解谜含义。

## 1. 背景与不可破坏边界

0.15 的目标是：**没有显眼的“生涯模式”入口**，16 款游戏都能通过各自真实的有效游玩事件被动产生一条不剧透线索；玩家主动追踪后才逐步进入世界；**任何观察都不发放货币或材料**。

本 ADR 冻结以下边界，后续实现不得突破：

1. `apps/arcade/engine.js` 的既有存储 key / Schema / 玩法逻辑不改；经典、挑战（78 关）、禅模式、星海割草、星海经典星币与机库全部保持原样。
2. 新运行时只允许放在 `apps/arcade/career/`；游戏页只允许按第 14 节的最小适配契约加脚本标签与事件调用。
3. 游戏页（DOM）**永远不能**提交余额、材料、奖励金额或自定义 `txId`。货币与物品只由 `career-core` 依据内容定义和真实事件计算，由 `career-db` 原子提交。
4. 不引入 npm / 打包器 / 框架 / CDN / 远程字体 / 后端 / 遥测；纯静态、离线优先。
5. 生涯数据与经典数据物理隔离：生涯使用独立 IndexedDB；不得写 `studiokit:arcade:meta:v1` 或 `studiokit:arcade:runs:v1`。
6. 新代码不得要求先完成某款游戏、也不得把“16 / 6 / 96 / 六章”写成运行时上限；注册表必须数据驱动（见第 6 节与第 15 节）。
7. 生涯模块任何异常都 **fail-open**：经典游戏与原有记录不受影响；不能因为生涯报错阻塞游戏结算。

## 2. 文件与加载顺序

```
apps/arcade/career/
  registry.js            数据驱动注册表（纯函数，可在 Node 直接 require）
  discovery.js           发现状态机与线索判定（纯函数）
  career-core.js         经济/领奖/故事谓词等纯逻辑（无 DOM、无 IDB）
  career-db.js           IndexedDB 事务层（浏览器）
  bridge.js              游戏页引导：定义 window.ArcadeCareer、装载依赖、缓冲事件
  router.js              gameId / 基路径 / 内容 URL 解析
  content/clues.json     0.15 线索内容（运行时内容）
  content/registry.json  游戏清单 / 职业 / 委托 / 故事节点（按版本扩展）
  ui/clue-surface.js     结算处微线索（0.15）
  ui/clue-surface.css
  ui/mailbox.js          旧港信箱 / 信件（0.15）
  ui/settings.js         线索偏好开关（0.15）
  ui/town.js             城镇告示板（0.16）
  ui/hangar.js           机库 / 飞船（0.16）
  ui/receipt.js          收据 / 钱包（0.16）
  ui/market.js           商店（0.17）
  ui/workshop.js         工作台（0.17）
  entry-router.js        16 源归一化入口（0.15）
  backup.js              生涯独立备份 / 迁移（0.15）
  star-combat-config.js  机体参数提纯（0.16）
  commission-core.js     委托生命周期（0.16）
  rental.js              租机（0.16）
  alternatives.js        非战斗替代路径（0.16）
  materials.js           五材（0.17）
  professions.js         职业（0.17）
  story-evidence.js      章级证据（0.17）
  crafting.js            制造（0.17）
```

- 纯函数模块（`registry.js`、`discovery.js`、`career-core.js`、`router.js` 的纯函数部分）必须同时满足：浏览器中挂到 `window.ArcadeCareer`；Node 中可 `require()`（文件末尾 `if (typeof module !== 'undefined' && module.exports) module.exports = api;`）。
- B02 的落盘面（经主控批准的任务面扩展，登记在仓库外 `variance.md`）：`docs/arcade-life/ADR-interfaces.md`、`apps/arcade/career/registry.js`、`apps/arcade/career/content/registry.json`、`tools/career_registry_test.mjs`。其余文件所有权见开发任务 DAG。
- 浏览器中只用普通 `<script>`（非 ES Module），保持 `file://` 下“原游戏可玩”的既有兼容。
- **游戏页只加载一个入口脚本**：`<script src="../career/bridge.js"></script>`。`bridge.js` 同步定义 `window.ArcadeCareer` 后异步串行装载 `router.js → registry.js → discovery.js → career-core.js → career-db.js → ui/*`，再 `fetch` 对应 content JSON。
- 依赖装载失败、`fetch` 失败、IndexedDB 不可用（含 `file://`）时：`ArcadeCareer.available` 为 `false`；`observe` 仍可安全调用（只进内存），`finish` 静默返回 `null`；页面不出现任何生涯 UI；经典结算照常。
- 生命周期：`bridge.js` 在 `DOMContentLoaded` 前完成同步绑定；内容装载在后台进行；游戏结算时若装载未完成，`finish()` 会等待 `ready` Promise（带超时），超时则放弃并保持经典体验。

## 3. 事件模型

### 3.1 观察事件（经典/挑战/禅/割草只读）

游戏页在**真实模拟状态提交之后**调用：

```js
window.ArcadeCareer.observe('pair.match', { board: 4, pairs: 3 });
```

- 第一个参数 `kind`：注册表 `watch` 声明过的点分事件名（如 `tower.floor_stable`）。未声明的事件被丢弃。
- 第二个参数 `payload`：只允许普通 JSON 原始值（string/number/boolean，扁平对象，≤2 KB）；不得含 DOM 节点、函数、金额、`txId`、`careerId`。
- `bridge` 负责补齐信封字段，游戏不得自行提供 `eventId`、`runId`、`careerRunId`、`sourceMode`：

```json
{
  "schemaVersion": 1,
  "eventId": "<runId>:<seq>",
  "runId": "<uuid>",
  "careerRunId": null,
  "gameId": "pendulum-tower",
  "kind": "tower.floor_stable",
  "stage": "run",
  "seq": 4,
  "payload": { "floor": 6 },
  "sourceMode": "classic"
}
```

- `stage` 取值：`"run"`（局内真实状态提交点）或 `"settle"`（自然结算处）；默认 `"run"`。
- 事件名唯一权威来源是 `apps/arcade/career/content/registry.json` 的 `watch[].kind`，`docs/arcade-life/ACTUAL-HOOKS.md` 记录其真实函数锚点；ADR 中的示例只作形状说明，`tower.stable_floors` 等历史候选名一律以 registry 冻结名为准（当前为 `tower.floor_stable`）。
- 序号单调递增、每个事件 `eventId` 唯一；同一页面刷新后 `runId` 重新生成。
- `observe()` 不做持久化写入（允许内存缓冲），不产生任何奖励或货币副作用。
- 结算时游戏页调用一次：

```js
window.ArcadeCareer.finish({
  mode: 'classic',            // classic | challenge | zen | commission
  outcome: 'won',             // won | lost | quit | abandoned
  stats: { pairsMatched: 12, level: 6, moves: 34 }
});
```

`finish()` 才允许触发一次发现判定、微线索 UI 与（0.16 起的）委托完成判定。`mow`（星海割草）不调用 `finish`，也不产生任何生涯记录，只允许在局内以 `observe` 记录纯线索证据（0.15 不启用）。

### 3.2 委托事件（0.16 起，只能来自 ticket）

```js
window.ArcadeCareer.recordCommissionEvent(ticketId, 'boss.defeated', { level: 3, theme: 'electromagnetic' });
```

- 仅当 `ticketId` 与本页 `bridge` 从 `sessionStorage` 读取的当前 ticket 一致时被接受。
- 事件同样由 `bridge` 补信封，`careerRunId` 来自 ticket 对应的 DB run 记录。
- 受 `sourceMode: 'commission'` 与 `modeGuard` 限制：挑战/禅/割草局的事件绝不进入委托判定。
- 结算：`window.ArcadeCareer.settleCommission(ticketId, { outcome, stats })`，由 `commission-core` 校验 DB 中 run 状态、统计事件、计算奖励计划，再交给 `career-db` 单事务 `settleAndClaim`。游戏页不传任何金额。

### 3.3 launchTicket（0.15 冻结形状，0.16 使用）

ticket 由 `commission-core` 在世界内签发，写入 `sessionStorage['studiokit:arcade:career:ticket']`（按标签页隔离），bridge 在游戏页读取；DB `runs` 记录保存 `ticketId + nonce + status` 作为权威。

```json
{
  "schemaVersion": 1,
  "ticketId": "tkt-<uuid>",
  "nonce": "<>=32 hex chars>",
  "careerId": "<careerId>",
  "commissionId": "<stable-id>",
  "gameId": "<gameId>",
  "mode": "commission",
  "seed": "<string>",
  "issuedAt": "ISO-8601",
  "expiresAt": null,
  "rulesetVersion": 1,
  "contentVersion": "<contentVersion>"
}
```

- 游戏页只能提交 `ticketId` 与真实事件；`nonce` 由 bridge 从 sessionStorage 读取并与 DB run 记录比对，游戏 payload 不得包含 nonce/金额/txId。
- ticket 在结算/放弃/刷新后清理；过期或与 DB 不一致的 ticket 拒绝结算（`{ok:false, reason:'ticket'}`），不扣款、不发奖。
- 静态站点无服务端密钥：本契约只防正常环境的重复/错单/跨标签，不承诺抵抗浏览器开发者工具篡改（这是有意识接受的边界，见产品不可变量）。


## 4. 发现状态机

`discovery.js` 输出纯函数：

```js
const api = {
  STAGES: ['DORMANT','GLIMPSED','CURIOUS','LOCAL','RESIDENT','EXPLORER'],
  initialState(),
  normalizeState(raw),
  normalizeClueBundle(raw),        // {schemaVersion, contentVersion, clues, errors, warnings}
  evaluateRun({ state, clueConfigs, runSummary, hintsEnabled, now }),   // -> { clueId, reason, nextState, clue, discovery } | null
  reduce(state, action, deps),     // deps = { clueConfigs }；返回 { state, clue?, transition?, invalid? }
  discoveredClueIds(state), hasClue(state, clueId), stageOf(state),
};
```

- 状态单调前进：`DORMANT → GLIMPSED → CURIOUS → LOCAL → RESIDENT → EXPLORER`。
- “关闭线索提示”是显示偏好（`hintsEnabled=false`），**不是**状态覆盖；已发现线索、信件与生涯资产不丢失，重新开启后继续可见。
- `reduce` 支持的动作：`RUN_ENDED`、`CLUE_OPENED`、`LETTER_FOLLOWED`、`CONTRACT_SIGNED`、`FIRST_RUN_COMPLETED`、`SET_HINTS`。
- 判定规则（接口层，不写具体阈值）：
  - 每局最多产出 1 条线索；同一次 `RUN_ENDED` 命中多条时按内容配置顺序取第一条未发现的。
  - 线索来自该游戏 `watch` 声明的事件计数达到内容阈值，**或**同一游戏累计有效局达到内容配置的保底局数（`guarantee.maxEligibleRuns`，首季要求 ≤ 3 且确定可达）。
  - 只有 `classic` / `challenge` / `zen` 计入“有效局”；`mow` 不计；暂停、未结算、中途退出不算有效局。
  - 线索不等于货币；`GLIMPSED` 只写发现证据，不创建钱包、`careerId` 或任何资产。
- 状态持久化到 DB `state` 与 `discovery` 两个 store（见第 7 节），由 `career-db` 以单事务提交。

## 5. 内容契约

### 5.1 线索内容 `content/clues.json`

```json
{
  "schemaVersion": 1,
  "contentVersion": "0.15.0",
  "clues": [
    {
      "clueId": "CL-<gameId>",
      "gameId": "<gameId>",
      "family": "industrial | signal | record | bio | route",
      "title": "戏内物件短名",
      "ambientLabel": "结算处可点按的短标签",
      "ambientText": "戏内一句话",
      "letter": {
        "sender": "戏内署名",
        "body": "40–70 字信件正文",
        "address": "折光港地址（戏内语言）",
        "actionLabel": "投递/看告示"
      },
      "trigger": { "kind": "<watch.kind>", "atLeast": 1 },
      "guarantee": { "maxEligibleRuns": 3 },
      "next": { "kind": "letter" }
    }
  ]
}
```

- `clueId` 一旦发布不得复用、改名或改变所属 `gameId`；文案可润色。
- `trigger.kind` 必须出现在对应游戏 manifest 的 `watch` 列表中；`atLeast` 为整数。
- 每条线索必须有确定性保底，不允许随机掉落。
- 文案遵守“戏内物件、无模式口吻、不出现 RPG/签到/奖励/概率”的规则；不得在 README / CHANGELOG / 提交信息复述。

### 5.2 注册表 `content/registry.json`

```json
{
  "schemaVersion": 1,
  "contentVersion": "0.15.0",
  "games": [
    {
      "gameId": "<stable-id>",
      "displayName": "游戏名",
      "adapterVersion": 1,
      "discoverable": true,
      "clueRef": "CL-<gameId>",
      "professions": ["<professionId>"],
      "capabilities": ["<capability>"],
      "watch": [
        { "kind": "pair.match", "payload": { "board": "number" }, "modes": ["classic", "challenge"] }
      ]
    }
  ],
  "professions": [
    { "professionId": "<stable-id>", "displayName": "职业名", "domain": "engineering | research | nature | intel | adventure", "capabilities": [] }
  ],
  "commissions": [
    {
      "commissionId": "<stable-id>",
      "gameId": "<gameId>",
      "professionId": "<professionId>",
      "tier": 1,
      "tierUnlock": "RESIDENT | chapter-flag",
      "objective": { "kind": "<watch.kind>", "atLeast": 1, "context": {} },
      "reward": { "credits": 0, "items": {}, "evidence": [], "flags": [] },
      "repeatSalaryCredits": 0,
      "handoff": { "text": "", "evidence": [] },
      "failure": { "hint": "" },
      "minValidEngagement": 0
    }
  ],
  "story": {
    "schemaVersion": 1,
    "nodes": [
      { "nodeId": "<stable-id>", "chapter": "C0", "requires": { "all": [] }, "grants": { "flags": [], "evidence": [], "capabilities": [] } }
    ],
    "edges": [ { "from": "<nodeId>", "to": "<nodeId>" } ]
  }
}
```

- `gameId`、`professionId`、`commissionId`、`nodeId` 都是稳定 ID；新增游戏不需要修改旧游戏源码、共享钱包、旧账本或旧章节文件。
- `gameId` 与 `professionId` 多对多；同一游戏 `professions` 可为空（仅线索），`commissions` 可为 0..N。
- `objective.context` 语义（冻结）：字段名对应事件 payload 字段。取值可以是原始值（严格相等），或 `{ "gte": number }` / `{ "lte": number }` / `{ "gte": number, "lte": number }`（数值区间，含端点）。payload 缺少 context 声明的字段 → 不匹配；payload 多余字段忽略。`registry.matchContext(context, payload)` 是唯一判定函数；`registry.js` 对非法 context 字段做丢弃并告警。例：`{"theme":"electromagnetic","level":{"gte":3}}` 只匹配电磁星区且 level≥3 的真实事件。
- 注册表 API（`registry.js`，纯函数）：
  - `createRegistry(bundle)` → 实例
  - `listGames()` / `getGame(gameId)`
  - `listProfessions()` / `getProfession(professionId)`
  - `listCommissions({ gameId?, professionId?, tier? })` / `getCommission(commissionId)`（单一过滤返回对应集合并集；同时给 gameId+professionId 时为交集）
  - `matchContext(context, payload)` → boolean（委托目标 context 判定）
  - `resolveStory(conditions, ctx)` → boolean（见第 8 节谓词）
  - `listStoryNodes(chapter?)` / `satisfiedStoryNodes(ctx)`
- 返回值只读：`getGame/getCommission/list*` 返回深拷贝（调用方修改不会污染注册表实例）。
- 运行时禁止出现 `GAMES.length === 16`、`missions.length === 96`、`chapterId === 'C3'` 之类的规模/顺序断言；`ARRAY[16]`、两两写死的游戏数组一律不允许。

## 6. 故事条件谓词（0.15 冻结，0.18 使用）

条件是不可变 JSON，支持 AND / OR：

```
condition :=
  { "all": [condition, ...] }
| { "any": [condition, ...] }
| { "capability": "<id>" }
| { "evidence": "<id>" }
| { "chapterFlag": "<flag>" }
| { "item": "<itemId>", "atLeast": 1 }
| { "credits": { "atLeast": 0 } }
| { "commissionCleared": "<commissionId>" }
```

- `resolveStory` 只读上下文 `{ capabilities:Set, evidence:Set, flags:Set, items:Map, credits:number, cleared:Set }`。
- 任何章节不得把单个游戏的单个委托写成唯一必需项；至少存在一条不依赖该游戏的替代条件（内容评审负责，测试用图可达性验证）。
- 空 `all`/`any` 的语义：`all: []` 为真，`any: []` 为假。

## 7. 存储与事务

### 7.1 IndexedDB

- 数据库名：`studiokit:arcade:career`；schema 版本 `careerSchemaVersion = 1`。
- Object stores（keyPath）：

| store | keyPath | 用途 |
|---|---|---|
| `state` | `key` | 发现状态机快照（`key: 'discovery'`）、偏好、schema/content 版本；`key: 'career'` 是当前生涯指针（`{key:'career', careerId, updatedAt}`，由 `ensureCareer` 单事务写入） |
| `discovery` | `clueId` | 每条线索的 `sourceGame / firstSeenRun / seenAt / openedAt / dismissed` |
| `profiles` | `careerId` | 生涯身份与设置；只有玩家在世界内签收工作/租机后才创建 |
| `runs` | `runId` | 委托局 ticket、状态、事件摘要 |
| `claims` | `runId` | 领奖幂等凭据（**唯一**） |
| `ledgers` | `txId` | 不可变流水；索引 `runId` |
| `balances` | `careerId` | `credits` + `revision` |
| `inventory` | `[careerId, itemId]` | 材料/收藏数量 |
| `equipment` | `careerId` | 飞船所有权、当前机体、模块 |
| `quests` | `[careerId, nodeId]` | 章节/委托进度与证据引用 |
| `migrations` | `id` | 迁移记录（`appliedAt`、`inputHash`） |

- 所有跨表变更在同一 `readwrite` 事务内提交：`claims`、`ledgers`、`balances`、`inventory`、`quests` 要么全部成功要么全部回滚。禁止用 `localStorage` 的 get+set 实现领奖。
- `claims` 的 `runId` 是唯一键：第二次领取必须返回**同一收据**且零新增奖励；并发/多标签下捕获 `ConstraintError` 后重读既有 claim 返回。
- 余额永不为负；购买/制造在事务内先校验余额与库存，再扣减并写入流水。
- 每个 `txId` 由 core 生成且可重放：`tx:<runId>:<step>` 或 `tx:<purchaseId>:<step>`；同一 `txId` 不会二次入账。

### 7.2 与经典存储的隔离

- 生涯运行时**只读**引擎公开 API（`A.GameMeta.get` 等）来复用经典参数；**不得**调用 `A.GameMeta.set/clear`、`A.RunSave.save` 或 `A.Progress.recordPlay` 来记录生涯数据。
- `A.GameMeta.set` 是**整对象覆盖**（engine.js:1449-1456）：任何仍需要写 `meta:v1` 的模块必须“读-合并-写”，不得只写自己的分量；0.16 星海职业委托只读 `get`，不写 `set`。
- 中心页“清除记录”的既有行为不变；新增“清除当前生涯”必须独立二次确认（0.15 起实现，见 `career-db.js` 的 `resetCareer()`）。
- 备份格式与导入详见第 10 节。

### 7.3 career-db 公开方法（0.15 冻结）

`apps/arcade/career/career-db.js` 浏览器挂 `window.ArcadeCareer.db`，Node `require()` 返回同一 API（IDB 调用在 Node 返回 `{ok:false, reason:'no-indexeddb'}`）：

```js
{
  DB_NAME, DB_VERSION, SCHEMA_VERSION, STORES,
  open() -> Promise<{ok, db?, error?}>, close(),
  isAvailable() -> Promise<boolean>,
  getDiscoveryState() -> Promise<state|null>,
  saveDiscoveryState(state) -> Promise<{ok, error?}>,     // 全量覆盖写 state store key 'discovery'
  listDiscovery() -> Promise<records[]>,
  putDiscovery(records) -> Promise<{ok, count, error?}>,  // 单事务批量 put
  getProfile(careerId) -> Promise<profile|null>,
  ensureCareer({originGameId, now}) -> Promise<{ok, careerId?, profile?, balance?, created?, error?}>,
  createRun(run) -> Promise<{ok, error?}>, getRun(runId), updateRun(runId, patch),
  getClaim(runId) -> Promise<claim|null>,
  settleAndClaim({runId, careerId, nonce, receipt, plan, now}) -> Promise<{ok, duplicate?, receipt?, error?, reason?}>,
  purchase({careerId, purchaseId, cost, grants, now}) -> Promise<{ok, duplicate?, receipt?, error?, reason?}>,
  readWallet(careerId) -> Promise<{ok, credits, items, equipment, error?}>,
  readQuestState(careerId) / putQuests(careerId, quests),
  resetCareer(careerId) -> Promise<{ok, error?}>,
  resetDiscovery() -> Promise<{ok, error?}>,
  exportAll() -> Promise<{ok, payload?, error?}>,
  importAll(snapshot, {mode}) -> Promise<{ok, error?}>,
}
```

- 所有写方法失败必须返回结构化失败（`{ok:false, reason, error?}`），禁止静默成功；事务内不得 `await` 非 IDB Promise。
- `open()` 负责连接缓存、`versionchange` 关闭、`onblocked` 超时；`indexedDB` 不可用时 `isAvailable=false`，不得回退 localStorage。

## 8. 奖励与领奖（0.16 起使用，0.15 冻结）

- 唯一入口：`career-db.settleAndClaim({runId, careerId, nonce, receipt, plan, now})`；返回：

```json
{
  "ok": true,
  "duplicate": false,
  "receipt": {
    "receiptId": "<runId>",
    "careerId": "<careerId>",
    "commissionId": "<commissionId>",
    "credits": 70,
    "items": {},
    "evidence": [],
    "flags": [],
    "txIds": ["tx:<runId>:1"],
    "claimedAt": "ISO-8601",
    "rulesetVersion": 1,
    "contentVersion": "0.16.0"
  }
}
```

- 奖励金额由 `career-core.rewardPlan(commission, eventDigest, context)` 计算：
  - `credits = clamp(baseByMission + objectiveBonus + masteryBonus, 0, payoutCap)`；数值来自内容配置与 ruleset，不在游戏页。
  - 首次完成特有条件奖励只发一次；同一委托的**新有效局**可重复领取固定 `repeatSalaryCredits`；同一局重播不发薪。
  - 不得按 `score` 做统一汇率；不得把线索当材料；不得因负余额倒扣。
- `settleAndClaim` 在校验失败时返回 `{ok:false, reason}`，**不写任何记录**。

## 9. 失败与降级

| 场景 | 行为 |
|---|---|
| `fetch` 内容失败 / 404 / 语法错误 | `available=false`；无生涯 UI；经典照常 |
| IndexedDB 不可用 / 配额不足 / `file://` | 不持久化；不弹奖励；控制台 `console.warn` 一次；经典照常 |
| 事务失败 | 不写半成品；返回失败；玩家可重试；不重复扣款 |
| 页面刷新在结算前 | 若 run 状态为 `completed` 未 claim，重试同一事务；已 claim 则展示原收据 |
| 多标签同时结算 | 唯一 `claims` 约束；第二个返回“已在其他窗口结算”的原收据 |
| SW 新旧内容混用 | 内容文件带 `contentVersion`；版本不一致时拒绝委托结算并提示刷新，线索查看照常 |

## 10. 备份与迁移

- 生涯独立备份 `careerLife`：

```json
{
  "format": "studiokit-arcade-career",
  "careerSchemaVersion": 1,
  "contentVersion": "<version>",
  "exportedAt": "ISO-8601",
  "profiles": [], "state": [], "discovery": [], "runs": [], "claims": [],
  "ledgers": [], "balances": [], "inventory": [], "equipment": [], "quests": []
}
```

- 导出/导入由 `career/backup.js` 完成，校验结构、白名单 ID、数量上限、唯一性、引用完整性；导入采用 `staging → validate → migrate → activate`，失败时保留现有生涯。
- 与引擎备份的关系：0.15 只做独立导出/导入；0.16 起在中心页备份中追加可选字段 `careerLife`（异步读取后合成），**旧备份缺该字段时必须保留当前生涯**。
- 迁移：`careerSchemaVersion` 只增不减；每次迁移写 `migrations` 记录并在测试中覆盖旧版本输入。

## 11. 路由

`career/router.js`：

```js
detectGameId(locationLike)   // 语义与 engine.detectCurrentGame 一致：/games/ 之后、去 .html、小写、URL 解码、尾斜杠容错、无后缀兼容
careerBase()                 // 相对 bridge.js 的 apps/arcade/ 基址（GH 子路径 / CF 根路径 / 本地）
contentUrl(name)             // base + 'career/content/' + name
isTestMode(locationLike)     // ?careerTest=1
```

- 不得依赖域名根绝对路径；不得把 `location.pathname` 尾缀当作唯一判据。
- 中心页（`index.html`）不是游戏页，不装载 `bridge.js`；只有玩家主动打开的信箱/城镇入口才加载对应 UI 脚本。

## 12. 版本与锁定

- `careerSchemaVersion = 1`（IDB 结构）；`contentVersion` 随 Arcade 版本递增；`rulesetVersion = 1`（奖励/判定规则）。
- 每次 claim 记录 `rulesetVersion` 与 `contentVersion`；版本不匹配的旧 run 只展示收据，不再重算。
- 经典引擎 `ARCADE_VERSION` 与 SW `VERSION`、`shared/tool-registry.json`、README/AGENTS/BASELINE/CHANGELOG 的版本链按既有流程同步。

## 13. 测试接口

仅在 `?careerTest=1` 时，`bridge.js` 暴露：

```js
window.__arcadeCareerTest = {
  ready,                       // Promise
  state(),                     // 发现状态快照（深拷贝）
  clues(),                     // 当前内容线索（只读）
  simulateRun(summary),        // 纯函数路径：返回 evaluateRun 结果，不写库
  seedState(patch),            // 测试专用：写 DB state/discovery（测试后才允许）
  resetAll(),                  // 清空 career DB（仅测试域）
  lastFinish(),                // 最近一次 finish 的输入与结果
  registry(),                  // 注册表实例只读视图
  db()                         // DB 句柄（只读用途）
};
```

- 生产 URL 不暴露该对象；测试不得依赖 `setTimeout` 竞态，须等待 `ready`。
- **既有 `#test` 探针必须保持静默**：15 款游戏的 `location.hash === '#test'`（blackjack 为 `indexOf`）会暴露真实业务驱动函数（`forceStageClear`、`killAllEnemies`、`advance` 等），smoke/回归会调用它们。`bridge.js` 在“仅 `#test`、无 `?careerTest=1`”时不得持久化、不得渲染 UI、不得发任何奖励；游戏页的 `observe`/`finish` 调用可以无条件保留。career 测试 URL 统一写成 `...?careerTest=1#test`（需要游戏探针时）或 `...?careerTest=1`。
- 新增测试脚本命名：`tools/career_*_test.mjs`，复用 `tools/lib/arcade_cdp.mjs`，使用独立端口环境变量（`CAREER_*_PORT`），不得与 smoke/gameplay 默认端口冲突。


## 14. 游戏页最小适配契约（16 款统一）

```html
<script src="../engine.js"></script>
<script src="../career/bridge.js"></script>
<script src="../challenge/<gameId>.js"></script>
...
<script>
  /* 在脚本顶部获取一次；bridge 同步定义了该对象 */
  const career = window.ArcadeCareer || null;
  ...
  /* 仅在真实状态提交后调用；payload 不含金额/ID */
  if (career) career.observe('<watch.kind>', { /* 真实字段 */ });
  ...
  /* 每个自然结算只调用一次 */
  if (career) career.finish({ mode: 'classic', outcome: won ? 'won' : 'lost', stats: { /* 真实统计 */ } });
</script>
```

- 挑战模式：`mode: 'challenge'`；禅模式：`mode: 'zen'`（仅 `block-drop`）；星海割草不调用 `finish`。
- 结算 UI 由 `bridge`/`ui/clue-surface.js` 负责，游戏页不得自建生涯按钮、不得出现“进入生涯/开始冒险”等 CTA。
- 微线索 UI 规则：仅在结算安全点出现；默认无声音无震动；视觉层级不高于结算次要信息；可点区域 ≥ 44px；键盘可聚焦；屏幕阅读器可读；尊重 `prefers-reduced-motion`；忽略后不重复弹大窗，可从信箱找回。
- 原游戏函数、物理、计分、挑战判定、存档字段**行为零改动**；只允许新增脚本标签、`observe`/`finish` 调用与（必要时）导出测试探针。真实锚点的 payload 约定见 `docs/arcade-life/ACTUAL-HOOKS.md`。
- 观察事件名与注册表 `watch.kind` 以真实状态提交点为准（如 `pair.match`、`tower.floor_stable`），不得为了凑 `candidateEvent` 而伪造不存在的事件；内容侧 `trigger.kind` 必须能对到 `registry.json` 的 `watch` 列表。

## 15. 动态扩展验收（B02 必须通过）

`tools/career_registry_test.mjs`（纯 Node，不依赖 Chrome）必须至少断言：

1. 首季 16 个 `gameId` 全部可注册、`listGames().length === 16`，但代码中没有 16/96 硬编码（用第 17 款注入验证）。
2. 注入虚拟第 17 款 manifest（`gameId: 'virtual-coffee'`，两个职业、1 条线索、0 或 1 条委托）后：`listGames() === 17`；线索可独立发现（线索发现路径由 D15-01 测试覆盖）；委托可枚举；旧 16 款的清单与结算结果不变。
3. 同一游戏关联两个职业、同一职业关联两个游戏时，`listCommissions({gameId})` / `({professionId})` 返回正确并集；同时给两个过滤条件时返回交集。
4. 单游戏 0 条委托但 `discoverable=true` 仍可发现线索；1 条委托可独立结算。
5. 故事谓词：新职业产出的 `capability` 能满足既有节点；去掉该游戏后旧路线仍可满足同一节点（替代条件）。
6. 内容包缺失/版本不兼容时注册表忽略该可选游戏而非整体失败；未知 ID 在备份中保留为 `unavailable`，不静默删除。
7. 本 B02 契约测试只冻结“可注册/可枚举/多对多/谓词/17 款插拔”；线索发现与奖励推导的实际路径由 D15-01/D15-03 的测试覆盖。

## 16. 变更控制

- 任何字段新增：先改本 ADR + `career_registry_test.mjs`/对应 schema 校验，再改实现；旧字段不得删除或改变语义。
- 任何核心接口变化必须给出原因、影响、兼容/迁移方案与新测试，并由独立 Reviewer 复核。
- 与产品不可变量冲突时，不得自行重设计；记录到外部工作目录的 `variance.md`，由主控裁决最小兼容改法。

## 17. UI 模块契约（0.15 冻结）

`bridge.js` 装载 UI 后建立 `window.ArcadeCareerUI`；UI 模块不得自行读写 IndexedDB 或 localStorage，全部通过 bridge 传入的上下文：

```js
window.ArcadeCareerUI = {
  clueSurface: { render({ clue, onOpen, host }), clear() },
  mailbox:     { open(ctx), close() },
  settings:    { open(ctx), close() },
};
```

`ctx`（bridge 构造，只读 + 三个写操作）：

```js
{
  state,                  // 发现状态快照
  saveState(next),        // 持久化发现状态（bridge 负责 DB 单事务；失败返回 {ok:false}）
  setHintsEnabled(bool),  // 偏好开关（写 discovery state，不清任何证据）
  openClue(clueId),       // 打开指定线索信件（记录 CLUE_OPENED）
  followLetter(),         // 记录 LETTER_FOLLOWED → LOCAL；不创建钱包
  resetDiscovery(),       // 二次确认后清除本机线索记录（仅 discovery/state，不清任何生涯资产）
  originIntro(),          // 首源短文案（entry-router 数据驱动）
  clues: [],              // 已校验的线索内容
  registry,               // 注册表实例
  reducedMotion: bool,
  announce(text),         // 屏幕阅读器播报（aria-live polite）
  close(),                // 关闭当前面板
}
```

硬规则：
- 线索 chip：只在结算安全点出现；默认无声音、无震动、不抢焦点；可点区域 ≥44×44px；`role="button"`；`aria-label` 使用“发现一封来源不明的信”一类戏内措辞；可键盘聚焦；忽略后不再重复弹大窗。
- 信箱/设置面板：覆盖当前页面的轻量浮层，必须可关闭（按钮 + Esc）、可焦点返回、不写游记/不自动跳转；320/375/390/430 宽度不溢出；`prefers-reduced-motion` 下无动画。
- 文案：全部戏内语言；禁止“生涯模式 / 解锁 / 奖励 / 签到 / 概率”等按钮式或营销式措辞；不得在 UI 中解释系统规则。
- 样式：所有 career UI 样式集中在 `ui/clue-surface.css`（bridge 装载一次），禁止 `url(/...)` 与外部字体。
- 0.15 不创建钱包/`careerId`；`followLetter()` 只推进到 LOCAL 并展示折光港地址/告示快照。

## 18. 0.16 First Flight 增补契约（冻结）

本节只增补 0.16 需要的运行时接口；0.15 已冻结的部分不变。原则：**职业委托是显式玩家动作**，只在玩家从告示板接单后产生；经典/挑战/禅/割草/旧机库仍零经济、零线索事件变化。

### 18.1 运行时新增文件

| 文件 | 职责 | 装载 |
|---|---|---|
| `career/commission-core.js` | 委托目录、ticket、真实事件摘要、目标判定、奖励计划、结算/恢复（纯 UMD，Node 可 require） | 可选依赖 |
| `career/star-combat-config.js` | 生涯机体参数（经典读旧 hangar；生涯读 equipment） | 可选依赖 |
| `career/rental.js` | 免费租机、限制与失败不扣费 | 可选依赖 |
| `career/alternatives.js` | 委托代办/非战斗路径 | 可选依赖 |
| `career/ui/town.js` | 港口告示板/最小城市面板 | 可选 UI |
| `career/ui/hangar.js` | 飞船商店、拥有/切换、租用入口 | 可选 UI |
| `career/ui/receipt.js` | 钱包与交易收据 | 可选 UI |
| `career/content/commissions.json` | 0.16 的 4 条 T1/T2 委托（0.17 扩到 96） | 内容 |
| `career/content/items.json` | 飞船/模块/材料价格与参数 | 内容 |
| `career/content/chapter-01.json` | C0/C1 戏内信件与路径（16 起源差异） | 内容 |

所有新增模块必须：普通 `<script>`（非 module）、UMD（浏览器挂 `window.ArcadeCareer*`，Node `module.exports`）、无网络、无 localStorage、无 DOM 依赖（UI 模块除外）、`contentVersion` 与运行时版本一致。

### 18.2 委托目录 schema（`content/commissions.json`）

```json
{
  "contentVersion": "0.16.0",
  "commissions": [{
    "commissionId": "<gameId>.<T1|T2|...>",
    "gameId": "<16 款之一>",
    "professionId": "<registry 职业 ID>",
    "title": "戏内短标题（≤24 字）",
    "summary": "戏内一句话目标（≤60 字，无系统术语）",
    "issuer": "戏内发布者",
    "objective": { "kind": "<registry watch kind>", "atLeast": 4, "context": { "level": 1 } },
    "objectiveBonus": 0,
    "startParams": { "startLevel": 1, "themeId": "storm" },
    "reward": { "credits": 70, "items": { "alloy": 1 }, "evidence": ["E-C1-site"], "flags": ["C1.work_done"] },
    "repeatSalaryCredits": 25,
    "unlock": { "all": [{ "kind": "chapterFlag", "value": "C0.arrived" }] },
    "risk": "low|medium|high",
    "durationHint": "戏内时长提示"
  }]
}
```

判定规则（复用 `career-core.validateCommission` / `rewardPlan`，`commission-core` 只负责编排与事件采集）：
- 事件摘要 `career-core.summarizeEvents(events)`：`kind → count`，payload 标量汇总为 `facets`；
- `objective.atLeast` 是**同一 run 内该 kind 的事件次数**；层塔用 `tower.floor_stable` 次数（每稳定一层一次，倒塌不产生），星海用 `boss.defeated` 次数；
- `objective.context` 对事件 payload 字段做逐字段相等匹配（如 `{level:3,theme:'storm'}`），也可用 `stats` 字段回退；
- `mode` 必须为 `'commission'`；`gameId` 必须与委托一致；`mow/zen/challenge` 事件不计入（bridge 只采经典事件）；
- 首次达标发 `reward`；同一委托重复达标只发 `repeatSalaryCredits`；奖励上限由 `career-core.RULESET` 兜底；
- `outcome` 只影响收据文本，不替代事件判定；判定失败也返回可归因文本（不伪造成功）。

### 18.3 ticket 与导航

- 接单：`commission.start({commissionId})` → DB `createRun`（`mode:'commission'`，`status:'issued'`）→ 生成 ticket：
```js
{ ticketId, nonce, careerId, commissionId, gameId, startParams, issuedAt, rulesetVersion, contentVersion, seed, attempt }
```
- ticket 存 `sessionStorage['studiokit:arcade:career:ticket.v1']`（仅当前标签页；**不是** localStorage）；同时 run 行含 ticket 的 `ticketId/nonce`。
- 导航：`../games/<gameId>.html?career=<ticketId>`（相对路径；CF 无后缀同样生效）。启动前先 `ensureCareer`（首次接单创建生涯）。
- 游戏页 bridge 启动时：URL `career` 参数与 sessionStorage ticket 的 `ticketId/gameId` 匹配且 DB run 存在 → 进入 commission 模式；否则忽略并保持经典（fail-open，不产生任何经济记录）。
- 结算：`commission.settle({ticketId, events, outcome, stats})` → 目标判定 → `db.settleAndClaim` → 收据；成功/失败都清除 sessionStorage ticket；同一 run 重复结算返回原收据（幂等）。
- 恢复：刷新/暂停后同 ticket 可重开；run 状态 `issued → active → settled/abandoned`；`pagehide` 只做尽力更新，不阻塞；结算幂等保证不重复发钱。`abandon` 不发奖、不倒扣。
- 旧 RunSave（`studiokit:arcade:runs:v1`）不被职业 run 读写；星海/层塔职业 run 的 `serialize()` 必须返回 null。

### 18.4 bridge 增补 API（0.16）

```js
ArcadeCareer.commissionRun // null | { ticketId, careerId, commissionId, gameId, startParams, commission, status }
ArcadeCareer.commission    // commission-core 模块（listAvailable/start/settle/abandon/recordEvent/…）
ArcadeCareer.isCommissionRun() // boolean
ArcadeCareer.openTown()    // 打开告示板；UI 缺失返回 {ok:false, reason:'ui-unavailable'}
ArcadeCareer.openHangar()  // 飞船商店
ArcadeCareer.openReceipt() // 钱包/收据
```

- commission 模式下 `observe(kind,payload)` 只进入本 run 的 `commissionEvents`（不进入发现缓冲、不渲染微线索、不写 discovery）；返回是否被接受。
- commission 模式下 `finish({mode,outcome,stats})` 只结算委托，返回 `{ok, receipt|failure, duplicate?}`；不写 discovery、不发线索；结算后同一页再结算走经典发现逻辑。
- 无 ticket / ticket 不匹配 / commission-core 缺失 / DB 不可用：完全回到 0.15 行为，`commissionRun=null`。

### 18.5 DB 增补 API（§7.3 的可加项）

```js
getEquipment(careerId) -> Promise<{ok, equipment?} | {ok:false, reason}>
writeEquipment({careerId, patch, now}) -> Promise<{ok, equipment?} | {ok:false, reason}>
```

- 单事务读-合并-写；`patch` 只允许扁平 token 键（`isToken`），值为 boolean/string/非负有限数/普通对象；不可写 `careerId/updatedAt`；不存在的生涯返回 `no-wallet`。
- equipment 扁平键约定：`ship:<shipId>:owned = true`、`equippedShip = '<shipId>'`、`module:<moduleId>:level = <n>`；旧 hangar（`studiokit:arcade:meta:v1` 的 `formula:1`）永不被职业读写。
- 购买飞船走 `purchase({cost, costItems:<材料>, grants:{equipment:{'ship:<id>:owned': true}}})`：`costItems` 与信用点在同一事务内校验/扣减（材料不足返回 `insufficient-items`、零写入）；`grants.items` 只表示购买附带的材料增量，不能表达成本。切换/租用走 `writeEquipment`（零成本，不入账本，不发奖）。

### 18.6 items.json schema

```json
{ "contentVersion": "0.16.0",
  "ships": [{ "shipId": "old-wing", "name": "旧翼", "price": 260, "rental": true,
    "stats": { "lives": 3, "energy": 100, "firepower": 1, "speed": 1, "magnet": 1 },
    "description": "戏内一句话" }],
  "modules": [{ "moduleId": "hull", "name": "装甲", "levels": [{ "level": 1, "cost": 80, "stats": {} }] }],
  "materials": [{ "itemId": "alloy", "name": "合金" }] }
```
价格不得由游戏页提交；`purchase` 的 `cost` 只来自内容 + 玩家动作。旧机库 0.14 的 `formula:1` 与星币公式不动。

### 18.7 UI 契约

- 所有面板：`render(ctx)` / `open(ctx)` / `close()`；`ctx = { api, commission, careerId, profile, wallet, commissions, items, gameId, ui, announce, openTown, openHangar, openReceipt, openSettings, reducedMotion }`。
- 入口：只在玩家已把线索推进到 `LOCAL`（信件给出地址）后，由信件面板提供“按地址投递/去港口”动作打开 town；中心页/游戏页首屏**不得**出现生涯 CTA 或车辆/商店按钮。
- 告示板列出可接委托（标题/一句话目标/戏内报酬/接单按钮）；接单后跳转对应游戏页；可关闭、Esc、焦点返回、320–430 不溢出、按钮 ≥44px。
- 机库：免费租用机置顶；购买/切换需明确点击；余额不足/材料不足给出可归因文本；不自动扣款。
- 收据：每次余额/材料变动必须有唯一 `txId`；同 run 重复打开显示原收据；失败显示原因，不伪造成功。
- 所有 UI 文案为戏内语言；禁止“生涯模式/职业系统/奖励/签到/概率”等按钮式或营销式措辞。

### 18.8 游戏页生涯模式契约（0.16 仅层塔、星海）

- 层塔：接单后进入经典玩法；目标按真实 `tower.floor_stable`（`aggregate:'max'`,`field:'floor'`）判定；倒塌不产生稳定层；不写挑战记录；`serialize()` 在职业 run 返回 null。
- 星海：`startParams.startLevel/themeId` 决定起始关与主题；职业 run 内 `classicLike` 为真（掉落/能量按经典公式，但星币不结算、旧机库不读写、挑战/割草/HUD 状态不污染）；Boss/关卡主题用真实游戏状态事件；`settleCredits()`、`recordPlay()`、`serialize()` 在职业 run 内跳过；结算走独立职业收据。
- 两页都必须在首屏可理解目标（戏内一句话 + 进度），不强制跳转、不打断局内；无 ticket 时行为与 0.15 完全一致。

### 18.9 前置修复（0.16 必做，B00-C 登记）

- 星海 `A.GameMeta.set` 路径改为读-合并-写（禁止整对象覆盖旧机库）；HUD/机库内部仍用同一 `formula:1` 读取。
- 星海 `mode === 'classic'` 硬编码改为 `classicLike`（`classic || careerCommission`）；`mow/zen/challenge` 仍排除。
- 层塔 `serialize()` 补 `mode === 'classic'` 门禁（职业 run 返回 null）。
- 任何前置修复都不得改变 0.14 经典/挑战/割草的数值或记录。

### 18.10 测试接口增补

`?careerTest=1` 额外暴露：`commissionRun()`、`commissionState()`、`events()`（commission 缓冲）、`settleNow(outcome)`、`townUI()`、`hangarUI()`、`receiptUI()`；仅测试 URL 存在，生产 URL 不可命中。

### 18.11 明确不做（0.16）

- 不新增顶层游戏模式入口；不改中心页卡片结构；不做每日/签到/概率/推送。
- 不做真实时间等待、不做云存档/账号；不做 96 委托与六章结局（0.17/0.18）。

## 19. 0.17 活世界增补契约（冻结）

0.17 在 0.16 首航闭环上扩到 **16 游戏 × 6 阶 = 96 委托**、五材/商店/制造/职业成长/证据与路线；T1–T3 对外可见，T4–T6 必须实现并用受控故事旗标 fixture 证明，但运行时由 C3/C4/C5 剧情旗标解锁（禁止提前剧透）。

### 19.1 新增运行时文件

| 文件 | 职责 |
|---|---|
| `career/commission-schema.js` | 96 委托内容 schema 校验、tier/gate 规则、事件目录校验（纯 UMD） |
| `career/materials.js` | 五类材料目录、买卖价、来源、别名（`crystal→starcrystal`） |
| `career/crafting.js` | 模块制造计划/预览/材料与信用点校验（不写库） |
| `career/professions.js` | 16 职业的学徒/熟练/专家等级与可选订单（不自动改游戏） |
| `career/story-evidence.js` | 委托/路线产生的证据标记：去重、不可重放、C2–C4 上下文 |
| `career/route-planner.js` | 单职业主线必需品路线（工作/研究/贸易/租机/代办） |
| `career/ui/market.js` | 材料买卖面板（固定价差、原子事务、失败可归因） |
| `career/ui/workshop.js` | 制造台：模块预览/制造/拥有状态 |
| `tools/career_mission_fixture_runner.mjs` | 通用 fixture 装载/校验/驱动（D17-02） |
| `tools/career_fixture_<gameId>.mjs` | 每游戏 6 阶成功/失败驱动（D17-03..18） |

### 19.2 96 委托内容 schema（`content/commissions.json`）

```json
{ "contentVersion": "0.17.0", "commissions": [{
  "commissionId": "pendulum-tower.T1",
  "gameId": "pendulum-tower",
  "professionId": "engineering.structural",
  "tier": 1,
  "title": "戏内短标题（T4–T6 用中性工单名，避免剧透）",
  "summary": "一句话可验证目标（T1–T3 可见；T4–T6 只写玩法事实）",
  "issuer": "旧港职业中心",
  "objective": { "kind": "tower.floor_stable", "atLeast": 4, "context": {}, "minValue": { "field": "meters", "value": 500 } },
  "objectiveBonus": 0,
  "startParams": { "startLevel": 1, "themeId": "patrol" },
  "reward": { "credits": 70, "items": {}, "evidence": ["E-…"], "flags": [] },
  "repeatSalaryCredits": 75,
  "unlock": { "all": [{ "commissionCleared": "pendulum-tower.T1" }] },
  "chapterGate": null,
  "risk": "low|medium|high",
  "durationHint": "约 2–5 分钟"
}]}
```

规则：
- `objective.kind` 必须来自 19.4 的真实事件目录；`atLeast` 是同 run 事件次数；`minValue` 对 payload 数值字段取最大值（`career-core` 已扩展，reason=`value-not-met`）；`context` 仍为逐字段相等。
- tier 解锁：T1 无前置；T2 需 T1 `commissionCleared`；T3 需 T2；T4 另需 `C3.truth_found`；T5 另需 `C4.city_power_restored`；T6 另需 `C5.star_tower_resolved`。`unlock` 由 `commission-core` + `registry.conditionMatches` 求值。
- 首次奖励只发一次（claim/quest 去重）；每个新的有效 run 发 `repeatSalaryCredits`；金额/材料上限由 `career-core.RULESET` 兜底。
- `reward.evidence` 只放稳定 token（`E-<commissionId>`、`MAP-…`、`BP-…`、`DEC-…`），不得是可交易材料；`flags` 只放 `C1.*/C2.*/C3.*` 等稳定剧情 token。
- 公开内容禁止：结局树、谜底、阈值之外的解释、外部策划路径、Agent Prompt。T4–T6 标题必须中性（见内容字段）。
- `startParams`：星海按 tier 设 `startLevel`/`themeId`（patrol/asteroid/storm/blockade/nebula/mothership）；其他游戏默认 `{}`，游戏页不得自造起始条件。

### 19.3 职业隔离（16 款全部，0.17 起强制）

当 `ArcadeCareer.isCommissionRun()` 为真：
- 页面显示一行戏内目标（只 title + 目标，320/375 ≤2 行）；
- 真实事件 `career.observe(kind,payload)` 走 bridge 的委托缓冲（不进发现/微线索）；
- 结算调用 `career.finish({mode:'classic',…})`，由 bridge 结算委托；页面不得自行发钱/写库；
- **不得写** `studiokit:arcade:runs:v1`、`progress/scores/challenge`（即跳过 `A.Progress.recordPlay`/`A.Scores`/RunSave/挑战记录/GameMeta）；经典页的 `serialize()` 在职业 run 返回 null；
- 挑战/禅/割草入口在职业 run 内不可进入；无 ticket 时与 0.16 行为一致。
- 每款游戏的 `#test`/`?careerTest=1` 不得因职业分支新增生产入口。

### 19.4 真实事件目录（0.17 新增/复用；payload 字段必须逐字一致）

| gameId | 事件 kind（payload） |
|---|---|
| memory-flip | `pair.match`（已有）；`session.finish`（level, matches, outcome） |
| merge-2048 | `tile.created`（value；合并/生成时提交）；`tile.merged`（已有） |
| blackjack | `hand.settled`（已有；用其计数） |
| gomoku | `move.legal`（moves）；`session.finish`（result, moves） |
| solitaire | `stock.face_up`（count）；`foundation.move`（count）；`move.legal`（moves；0.17 高阶调度补充） |
| snowbells | `bell.rung`（已有）；`bell.unique`（bellId, count）；`height.reached`（height） |
| brick-breaker | `brick.destroyed`（已有）；`stage.clear`（level） |
| gravity-flip | `gravity.flip`（已有）；`distance.reached`（meters） |
| snake-run | `fruit.eaten`（已有） |
| mole-whack | `mole.hit`（已有）；`combo.reached`（combo） |
| block-drop | `lines.cleared`（已有） |
| star-raid | `enemy.killed`/`boss.defeated`（已有）；`wave.completed`（level, theme） |
| road-rush | `overtake`（已有）；`distance.reached`（meters） |
| shadow-leap | `height.reached`（meters）；`scroll.collected`（scrollId） |
| pendulum-tower | `tower.floor_stable`（floor；每稳定一层一次，倒塌不计） |
| gold-miner | `mineral.returned`（value） |

- 所有事件必须在真实状态提交后产生；不得由 DOM 文本/最高分/计分板反推；同一局同一次动作只发一次。
- 值阈值事件（distance/height/tile/combo）可在变化时多次发送，`minValue` 取最大；不得为达标伪造跳变。

### 19.5 材料/市场/制造

- 五材：`building`（建材）、`alloy`（合金）、`electronics`（电子元件）、`starcrystal`（星晶）、`biomass`（生物材料）；`crystal` 为 0.16 遗留别名，读取时映射到 `starcrystal`。
- 固定买卖价（买/卖）：45/22、80/38、65/30、100/48、55/25；`卖价 ≤ 买价×0.6`，禁止无损往返。
- `market.js`：`listMarket()`、`previewBuy/Sell`、`buy({items})`（`db.purchase`，材料入账）、`sell({items})`（`db.sellItems` 原子：扣库存→加信用点→ledger `kind:'sale'`，同一 `saleId` 幂等）；不得由 UI 提交价格。
- 制造：`crafting.plan({moduleId})` 返回 `{ok,cost,costItems,grants}`；UI 用 `db.purchase({cost,costItems,grants:{equipment:{'module:<id>:owned':true}}})` 原子制造；重复制造同一模块返回已有/幂等，不得重复扣费。
- 模块：`phase-shield`、`cargo-magnet`、`energy-cell`；只在生涯星海战斗生效，不改经典/挑战/割草。

### 19.6 职业/证据/路线

- `professions.js`：按已清委托数与职业域推导 `apprentice|veteran|expert`；只影响可选订单/展示，不自动通关、不改经典得分倍率；同一生涯可并行多职业。
- `story-evidence.js`：`recordFromReceipt(receipt)` 只接受稳定 evidence token，去重、不可重放；同一 token 重复返回 duplicate；为 C2–C4 提供 `storyFlags()` 只读上下文。
- `route-planner.js`：输入职业/钱包/已完成委托，输出一条不依赖战斗的合理路线（工作/研究/贸易/租机/代办），并标注缺失材料/信用点；不得把某 gameId 作为唯一前置。

### 19.7 DB 增补（§7.3 可加项）

```js
sellItems({ careerId, saleId, items, now }) -> {ok, receipt, credits, items} // 原子卖材料
```
- 价格由调用方（market.js，基于内容）计算为 `plan` 传入，但 DB 必须重算/校验库存与余额上限；`saleId` 幂等；失败零写入。
- 不改 11 stores / DB_VERSION；0.16 数据（含 `crystal` 库存）继续可读，UI 显示时走别名映射。

### 19.8 fixture 契约（`tools/career_fixture_<gameId>.mjs`）

```js
export const gameId = 'pendulum-tower';
export const tiers = {
  1: { async success(ctx) { /* 用真实钩子达成目标；返回 {events, stats} */ },
       async failure(ctx) { /* 至少一个可归因失败；返回 {events, stats} */ } },
  // 2..6
};
export async function cleanup(ctx) {}
```
- `ctx = { cdp, page, port, tier, helpers }`；`helpers` 由 runner 提供：`startCommission(tier)`、`navigateGame()`、`readState()`、`reload()`、`settle()`、`snapshot()`。
- 每 tier 至少 success/failure；T4–T6 fixture 需先注入受控剧情旗标（helper `seedStoryFlags([...])`）再启动；不得改生产可见性。
- runner 负责 suspension/receipt/claim 通用证据；fixture 只负责把真实游戏状态驱动到目标附近。

### 19.9 UI

- 告示板新增「商店」「制造台」入口（数据来自 `materials/crafting`）；材料/模块价格只读内容；按钮 ≥44px；320–430 无溢出；关闭/Esc/焦点返回。
- 所有面板仍只从信件/告示板打开；中心页无 CTA；不新增顶层入口。

## 20. 0.18 星塔回响增补契约（冻结）

0.18 在 0.17 活世界上补完 **C0–C5 六章、三终局与后日常**。仍无顶层生涯 CTA：故事只从 LOCAL 线索信的旧港入口进入，章节面板在信箱/告示板内，不弹窗、不打断经典。

### 20.1 故事内容与状态

| 文件 | 作用 |
|---|---|
| `career/content/campaign.json` | 六章入口/路线/旗标、三终局、后日常文本（运行时） |
| `career/content/chapter-00..05.json` | 每章戏内叙述与必须知道的事实 |
| `career/content/ending-{combat,research,rescue}.json` | 三终局的真实游戏目标/起始参数/旗标/后日谈 |
| `career/content/side-stories.json` | 5 个线索家族的可选解释（不提供唯一必需资源） |
| `career/content/npc.json` | E-7/阿砾/黎序 的章节回信 |
| `career/campaign-core.js` | 章节/路线/终局状态的纯推导与同步 |
| `career/ending-reducer.js` | 三终局的一次性汇合、C5 旗标/结局记录/幂等 |
| `career/ui/world-state.js` | 章节面板、终局选择、港口状态微变化（不碰经典画布） |

旗标：C0 `C0.port_seen`；C1 `C1.signal_fragment`；C2 `C2.research_complete`；C3 `C3.truth_found`；C4 `C4.city_power_restored`；C5 `C5.star_tower_resolved` + `ending.{combat|research|rescue}`。C2–C4 由 `story-evidence` 多路径产生；campaign-core 只补齐 C0/C1 与展示状态，不改写已授予旗标。

### 20.2 campaign-core.js（UMD 纯函数）

- `configure({campaign, chapters, npc, sideStories, commissions, evidence})` → `{ok, chapterCount, endingCount, errors}`；绝不抛。
- `state({quests, claims, profile, wallet})` → `{chapters:[{chapterId,state:'locked'|'available'|'active'|'complete',routes:[{routeId,available,complete,hint}],mustKnow,handoff}], currentChapter, endings:[{approach,available}], endingChosen, epilogue}`。
- `routeRequirementsMet(route, ctx)`：支持 `allFlags/anyFlags/anyCommissions/anyChaosFlags/evidenceAll/evidenceAny` 的 AND/OR 组合；禁止单一 gameId 作为唯一前置（validate 检查）。
- `syncFlags({careerId, db})`：只补 C0/C1（C0 由信箱打开，C1 由第一份有效工单/飞行/代办旗标），幂等；C2–C4 不重复写；DB 失败返回结构化错误，不谎报。
- `endingOptions()` / `epilogueFor(approach)`：三终局在 C4 完成后可选；后日常文本按 approach 差异。
- `validate()`：六章 C0–C5 有入口/出口/必须事实；每章 ≥2 条替代路线（C5 为三终局；C0 序章允许 1 条入口）；三终局均可从任一起源到达；side-stories 不提供唯一必需资源；npc 至少每章一条回信。
- 静态边界：无 DOM/IDB/网络；`syncFlags` 只经注入 db。

### 20.3 ending-reducer.js（三终局汇合）

- 复用 `commission-core` 工厂，用三份 ending 内容建独立实例；ending 行在 `configureEndings` 时转换为 commission 行（`reward.flags=ending flags`，`unlock` 需 `C4.city_power_restored`）。
- `startEnding({approach})` → 复用 commission.start（ticket/DB 幂等）；只允许 C4 后、未被其他终局占用；`commissions.open` 行不出现于 96 告示板。
- `settleEnding` → commission.settle 成功后，一次性写 `C5.star_tower_resolved` + `ending.<approach>` quest 行与 profile/quest 标记；同一生涯只能有一个主线首次通关（`C5` 唯一），重复返回原收据/duplicate，零新增奖励。
- `endingOf(quests,claims)` 只读推导；`epilogue` 来自 campaign；三终局经济等价（ending 工钱 0，首次旗标只发一次；后续自由职业/挑战不受限）。
- 失败/放弃：可重试，不消耗 C5；不得把失败标记为通关。

### 20.4 故事 UI 与入口

- 信箱在 C0 之后显示「旧港来信」章节入口；告示板显示当前章节/下一章与终局选择（C4 后）。无顶层 CTA、无强制弹窗、可跳过阅读；章节面板可重复打开。
- `ui/world-state.js`：`open(ctx)/close()/render(ctx)`；章节卡片（标题/状态/一条戏内提示）、可选支线、终局三选一、后日谈；只改生涯浮层内的灯光/广播文本，绝不修改经典游戏画布、局内档或难度。
- 320–430 无溢出、按钮 ≥44px、Esc 只关最上层、焦点返回、reduced-motion；无 careerId 时只读。
- 职业 run 中若打开章节面板不改变 run/事件；章节面板不写入经典键。

### 20.5 测试

- `tools/career_graph_reachability_test.mjs`：16 起源 × 3 终局 = 48 条主线路径可达；每章替代路径可达；无不可回收道具/唯一职业死锁；不硬编码 16/96。
- `tools/career_campaign_e2e_test.mjs`：真实 Chrome 跑通至少三条不同可玩路线（C0→C5），验证分支/结局旗标保留、重复结算幂等、导入/恢复后不复制剧情奖励、经典 5 键不变。
- Graph/E2E 不得 mock 关键游戏事件；T4–T6 与三终局使用受控故事旗标 fixture 时必须在证据中标注。

### 20.6 版本与发布

- 0.18.0 版本链与 SW `studiokit-arcade-0.18.0-v1`。SW/verify_deploy 含 campaign/chapter/ending/npc/side/campaign-core/ending-reducer/world-state。
- 任何发布需 Owner `OWNER_AUTHORIZATION: PUBLISH_TO_MAIN`。G18 需独立审核并记录真机／读屏器验证情况。

### 20.7 已开启生涯后的首页（0.18.1）

- 在经典街机首次发现和开启生涯之前，首页维持原入口。首页只读已存在数据库的 `state['career']` 和对应 `profiles`，确认生涯身份后显示视图切换。
- 首次默认经典。可在首页临时切换到生涯，或用「默认打开」保存 `prefs:v1.hallDefaultView`。切换视图不关闭生涯或重置任何进度。
- 生涯视图复用游戏页的告示板、信箱与已解锁章节。宿主页只向已存在的生涯提供这些快捷入口。首页不加载 bridge，章节仍以 C0 旗标为前提。
- 应用版本为 0.18.1，离线缓存键为 `studiokit-arcade-0.18.1-v3`，生涯内容版本沿用 0.18.0。

### 20.8 错过来信后的回访入口（后续增补，向后兼容）

> 0.24.2 起首页来信改为原地 `letter` 面板，当前入口以 §24 为准；以下 `?careerLetter=1` 规则保留给旧深链与历史兼容。

- 首页仅在经典视图目录上方显示次级入口。它扩展既有只读事务，读取同一 `state` store 中 `key='discovery'` 行的 `value.clues` / `value.stage` / `value.portSeenAt`（即现有 `getDiscoverySnapshot` 的数据形状），不读取也不写入新对象库。至少一条真实已发现线索（`sourceGame` 有效）尚未打开时显示「旧港有一封来信」；没有未读、但至少一条已读且严格仍处于 `GLIMPSED`/`CURIOUS` 且 `portSeenAt` 为空时显示「继续旧港来信」。无真实线索、阶段已越过 `CURIOUS`、已经投递、IDB 不可用或读档异常时隐藏。读取不得打开数据库建新库、`onupgradeneeded` 必须中止、不得装载 bridge 或触发剧情。
- 两类回访共用相对链接 `games/pendulum-tower.html?careerLetter=1`。在游戏页侧，`?careerLetter=1` 是显式点击后才生效的回访入口，不改变既有 `careerPanel` / `story` 查询路由；不切换首页视图、不自动投递、不自动开局、不创建生涯身份或续玩存档。
- 游戏页 bridge 在 `?careerLetter=1` 下，待 ready 后以已加载的最新发现状态校验：优先选择未读线索；若无未读且严格未投递（阶段仍为 `GLIMPSED`/`CURIOUS` 且 `portSeenAt` 为空），则选择已发现且内容配置中真实存在的首条线索。随后调用现有 `openClue()`（未读时记录 `CLUE_OPENED`），打开原信件信箱，并沿用既有读信路径的 C0 同步与返回街机厅链接。无合格线索、阶段已越过 `CURIOUS` 或已经投递时静默。既有 `?careerPanel=*` 仍需生涯身份、`?story=1` 仍需 C0 旗标，均不受影响。
- 首次发现仍只来自真实有效结算的 `RUN_ENDED`；`finish` 返回的“本次新发现”语义不变，也不重复写 `discovery`。在后续 classic/challenge/zen 有效结算中，若成功事务后的最新状态保留同一游戏的未读线索且 `hintsEnabled !== false`，bridge 可重显该未读线索的 chip；跨标签已读以事务合并后状态为准，已读线索不重显。已读但未投递的线索只在玩家显式点击首页回访入口、由 `?careerLetter=1` 打开原信件，不在新的结算中重现。URL 回访、信箱浏览与线索 chip 均不改变玩法、掉率、数值或经典存储。
- 入口复用现有信箱/线索校验和现有返回街机厅路径。保留 chip ≥44px 热区、键盘激活、焦点安全及 `prefers-reduced-motion`；不新增 storage key、store、schema 或远程依赖。

### 20.9 主线推荐接口（独立增补，向后兼容）

- `campaign.recommend({quests, claims, profile, wallet, availableIds, storyEvidence})` 为同步只读函数，返回 `null` 或 `{commissionId, goal, reason, kind}`。`availableIds` 必须由调用方先以 `commission.listAvailable` 校验，推荐层只从中选择；`kind` 为 `'milestone' | 'step'`。
- `goal` / `reason` 只使用玩家语言的委托标题与章节语言，不输出内部 token、旗标名或奖励代码；保留 `campaign.state` 既有形状与内容/旗标兼容。
- 缺 `storyEvidence`、阶段不明、终局已开放、章节已完成、`availableIds` 为空或没有可执行后续时返回 `null`；绝不推荐锁定单、已首次清掉的单，也不新增经济前置。
- 优先真实路线：C1 层塔 T1「港口实习」，C2 记忆翻牌 T1「旧档案夹」→ T2「差一张的照片」，C3 影跃 T1 → T2，C4 层塔 T2 + 五子棋 T1「布局练习」→ T2「破解防线」；2048.T2 不产 E，不能替代 E 路线。C1 星海 T1「首次巡航」仅在主单不可用时作次选；C2/C3 首选不可用时才落到其它路线中的真实可接单。
- 候选完成性以实际 `commission.reward` 与 `storyEvidence.storyFlags` 验算；C1 完成口径直接复用 `campaign.syncFlags` 的入口/路线判定，不平行复制通关公式。替代候选只从 `storyEvidence.missingFor` / route-planner 能提供的真实未完成条件派生，优先非战斗。
- 中间单固定标 `'step'`，只有当前单足以完成本章时才标 `'milestone'`，不会因本单完章就承诺终局。纯函数：无 DOM/IDB/网络/存储写入，不改变任何 localStorage key、Schema、缓存版本或内容文件；测试见 `tools/career_recommendation_test.mjs`。

## 21. 0.20 首航 V2 只读接口增补（向后兼容，冻结）

本节只增补 0.20 首航可读性所需的三个**只读**接口/字段；0.15–0.18 已冻结的 IDB Schema、localStorage key、`contentVersion`（仍 `0.18.0`）与事件模型均不变。三者都只从既有内容/DB 派生，不创建身份、不建 run、不写 storage、不导航。

### 21.1 `originLetter()`（首封来信身份与正文）

- 位置：`bridge.js` 暴露 `api.originLetter()`，并作为 `uiContext().originLetter` 传给 UI 模块；与既有 `originIntro()` 并存，互不覆盖。
- 形状：`{ sourceGame, professionId, opening, c0Letter: { from, body, address } }`；按 discovery 状态 `firstSourceGame` 在 `chapter-01.json` 的 `origins[]` 中定位，正文直接取 `origins[i].c0Letter.body`。
- 失败语义：找不到首源游戏、内容未装载或条目缺 `c0Letter.body` 时返回 `null`（不编造正文，lead 冻结）。UI 用稳定字段读取，不再自行翻章节 map。

### 21.2 `chapterZero`（C0 章节内容只读快照）

- 位置：`uiContext().chapterZero`，由 bridge 从 `internal.chapterFiles.C0` 深拷贝注入（`null` 表示内容未装载）。
- 用途：mailbox / town / world-state 以稳定字段读取 C0 章节正文与身份句，避免 UI 侧依赖 `chapters` map 的具体形状；只读，调用方修改不污染内部内容。

### 21.3 `continuations()`（只读生涯连续性查询）

- 位置：`commission-core.js` 的 `continuations({ careerId? })`，bridge 同时在 `ctx.commission.continuations` 与 `ctx.careerContinuations`（同一函数）暴露；仅 `?careerTest=1` 下另暴露 `api.careerContinuations` 供测试查询。
- 形状（成功）：`{ ok: true, careerId: string|null, runs: [{ runId, ticketId, commissionId, gameId, status: 'issued'|'active', issuedAt, startedAt|null }] }`；失败 `{ ok: false, reason, careerId: null, runs: [] }`，绝不把读失败伪装成空列表。
- 语义：只读 DB `runs`，仅按 `status ∈ {issued, active}` 且 `mode === 'commission'` 过滤（失败 / 放弃 / 结算不算）；`careerId` 缺省时读 `state` store 的生涯指针，指针不存在返回 `{ok:true, careerId:null, runs:[]}`。排序稳定：active 优先 → `issuedAt` 升序 → `runId` 字典序。
- 查询只读。折光港「眼下」用返回的 `commissionId` 提供继续入口，显式点击时调用 `commission.start({ commissionId, continueOnly: true })` 并用成功结果的 `url` 导航。核心从数据库恢复在途委托和原票。若另一标签已结算，返回 `no-run`，保留既有数据与票据。C5 终局 run（`ending.<approach>`）从这组入口中过滤。
- 测试：`tools/career_continuation_test.mjs`。
## 22. 0.21 生涯封存 / 完全重置（冻结，向后兼容）

本节只增补 0.21 的**生涯归档数据接口**与设置 UI 约定。不新增 IndexedDB store、localStorage key、IDB 版本 / Schema（`studiokit:arcade:career` v1 / 11 stores 不变），不修改 `contentVersion`（仍 `0.18.0`）、`rulesetVersion`、玩法数值或经典记录；0.15–0.20 已冻结接口继续有效。

### 22.1 career-db.js 封存 API

- 封存状态写在既有 `state` store 的 `key='career-archive'` 行：`value = {careerId: string|null, archivedAt: string|null}`，`schemaVersion: 1`，`updatedAt: ISO 时间`。无此行即未封存。绝不删除 `discovery-generation` 来“封存”，也不使用 `__coreTest` / `deleteDatabase` 做生产重置。
- `getArchiveState()` → `Promise<{ok:true, archived:boolean, careerId:string|null, archivedAt:string|null}>`；无标记返回 `archived:false, careerId:null, archivedAt:null`。只读；失败返回 `{ok:false, reason, error}`，绝不把读失败伪装为未封存。
- `setCareerArchived(archived:boolean, {careerId?:string, now?:string}={})` → `Promise<{ok:true, archived:boolean, careerId:string|null, generation:number}>`。`true` 写/覆盖标记（保留首次 `archivedAt`；`careerId` 缺省时沿用既有标记或 `null`），**不删任何数据/live run**；`false` 删除标记并把 `discovery-generation` 递增 1（使旧标签持有的代次失效）。失败返回结构化 `{ok:false, reason, error}`，事务 abort、零写入。
- `resetAllCareer()` → `Promise<{ok:true, generation:number, retiredCareerCount:number}>`；单事务清空全部 11 个 store 的玩家数据（含 `career-archive` 与 `discovery-generation`），然后写入递增后的 generation，并在同一事务保留最多 256 个 `state['former-career:<careerId>']` 内部退役标记。退役标记只用于拒绝完全重置/单生涯重置/替换导入前已打开的旧标签回写，不随备份导出，不参与游戏逻辑；受上限约束，超出上限的最早退役 ID 不再保证阻断。只操作生涯 IDB；绝不触碰任何 `studiokit:arcade:*` 经典 localStorage 键（progress/runs/playtime/scores/challenge/meta/prefs）。不可回滚，调用方必须二次确认并先导出档案。失败结构化且整事务回滚。
- `assertCareerWritable(ctx, reasonPrefix?)`：**同步**事务内守卫，只在 `txRun` 的 `readwrite` body 内调用。它在同一事务内以 `IDBRequest` 回调重读 `career-archive`，若封存则 `ctx.fail('career-archived', <prefix>+':career-archived')`，由 txRun abort 整个写入事务。写入前判定、不先写后判，杜绝半提交；调用方不得用事务外的旧快照代替此守卫。

### 22.2 事务内写门禁覆盖范围

- 已统一在以下写方法的事务 body 内调用 `assertCareerWritable`：`saveDiscoveryState` / `mergeDiscoveryState` / `putDiscovery` / `saveState` / `bumpDiscoveryGeneration` / `resetDiscovery` / `putProfile` / `ensureCareer` / `createRun` / `updateRun` / `settleAndClaim` / `settleEndingAndClaim` / `repairEndingRecords` / `purchase` / `writeEquipment` / `sellItems` / `reserveEnding` / `releaseEnding` / `reserveCommissionFirstClear` / `releaseCommissionFirstClear` / `putQuests` / `putQuestsGuarded`。
- 封存时这些写方法统一返回失败，失败原因包含 `career-archived`（`reason` 或 `error`），且整库零变化；只读方法（`getState` / `getProfile` / `readWallet` / `listRuns` / `readQuestState` / `exportAll` 等）不受影响。
- 不覆盖的显式管理员操作：`setCareerArchived`（解冻必须可写标记）、`resetAllCareer`（必须先清空）、`importAll`（replace 以文件为准，允许覆盖封存状态，属于显式恢复动作）、`__coreTest.clearAll`（测试辅助）。
- `assertCareerActive(ctx, careerId, reasonPrefix?)`：同步事务内辅助，供带 `careerId` 的写路径调用；同一事务重读 `former-career:<careerId>`，命中则 `ctx.fail('career-reset', ...)` 并 abort。已覆盖 `ensureCareer` / `putProfile` / `createRun` / `updateRun` / `settleAndClaim` / `settleEndingAndClaim` / `repairEndingRecords` / `purchase` / `writeEquipment` / `sellItems` / `reserveEnding` / `reserveCommissionFirstClear` / `putQuests` / `putQuestsGuarded`。`releaseEnding` / `releaseCommissionFirstClear` 只删除预留 marker，不新增生涯资产；`saveState` / `mergeDiscoveryState` / `putDiscovery` 无 careerId 参数，沿用发现代次与动作存在性守卫，不声称提供旧身份隔离。
- bridge 侧仍应在写路径前用 `getArchiveState()` 预检并尽早拒绝/隐藏 UI，但这只是优化；**最终裁决必须依赖上述事务内守卫**，旧标签/旧页持有的过期状态不得绕过。

### 22.3 备份标记与导入语义

- 封存标记随既有 `state` store 的 `career-archive` 行原样进出备份（不新增顶层字段，不改 `PAYLOAD_KEYS` 顺序与 `careerSchemaVersion: 1`）。`backup.js` 新增纯函数 `getArchiveStateFromPayload(payload)` → `{archived, careerId, archivedAt}` 或 `null`（重复行/非法值返回 `null`，不得当未封存导入；无该行返回未封存）。
- `validateStateRows` 对 `career-archive` 行校验 `value` 为对象、`careerId` 为可选合法 ID、`archivedAt` 为可选 ISO 时间字符串；坏档整体拒绝、零写库。
- `importCareerLife(text, {mode:'replace'})` 以文件状态为准：文件无标记时 `db.importAll` 的 replace 会清掉本机标记（解冻）；文件有标记时恢复封存。旧档（缺 format / 缺版本 / 缺 store / 空生涯）仍返回 `{ok:true, preserved:true, reason:'legacy', mode:'none'}` 且零写库；旧档无标记视为未封存的兼容状态，绝不删除用户数据。
- `merge` 模式语义不变（按 career-db 的既有合并规则）；封存不是经济/剧情资源，不参与重复领取判定。

### 22.4 settings.js UI 约定（ctx 契约）

- `uiContext()` 可选字段：`archived?:boolean` 或 `archiveState?:{archived:boolean,...}`；可选方法：`freezeCareer?()` / `unfreezeCareer?()` / `resetAllCareer?()`。三者都不存在时封存区块整块不渲染，旧 bridge 行为零变化；个别方法缺失时对应按钮隐藏/禁用，不得报错。
- 封存需二次确认（先出现确认文案与「取消 / 确认封存」，未确认时绝不调用 `freezeCareer`）；解冻可单击但需成功回执。
- 完全重置需**二次确认 + 输入框精确等于「重置生涯」四个字**；短语不符只提示、绝不调用 `resetAllCareer`。确认文案必须说明不可撤销且经典记录不受影响，并提示先导出档案。
- 导出继续复用 `ctx.backup.exportCareerLife()`（已有功能），失败显示具体原因，不静默吞错。任何封存/解冻/重置失败都在可见状态行与 `aria-live` 区域提示；输入/按钮保持 ≥44px、Tab 焦点与 Esc 只关最上层、返回原焦点、`prefers-reduced-motion` 下无动画。
- 保留既有「街机里的神秘线索」开关与「清除本机线索记录」二次确认；封存后 bridge 隐藏线索/生涯内容入口，设置面板只保留封存/解冻/重置/档案。

### 22.5 多标签与失败语义

- 封存/解冻/重置都是单事务操作；多标签并发以 IDB 事务串行化为准。写方法的事务内守卫重读同一 `state` 行，旧标签用旧的 `archived:false` 预检结果也必须在事务内被拒绝。
- 解冻推进 `discovery-generation`；完全重置/单生涯重置/replace 导入把被替换的旧 careerId 登记为有界退役标记，旧标签对这些 ID 的 `createRun` / `settle` / `purchase` / `putQuests` 等写在事务内返回 `career-reset`。退役标记不随备份迁移；最多 256 个，超出上限的最早 ID 不再保证阻断。发现状态写路径无 careerId，仍以代次和动作存在性守卫为准。
- 任何 IDB 失败（blocked / 事务超时 / 约束冲突 / 连接丢失）均返回结构化 `{ok:false, reason, error}`；`txRun` 统一 abort，禁止部分 store 已写、部分未写。
- 经典隔离：本节所有 API 只读/写 `studiokit:arcade:career` 生涯库；不引入网络、分析、远程资源；不改任何经典 localStorage key 的值或 Schema。

### 22.6 测试

- `tools/career_archive_test.mjs`：纯 Node + VM 内存 IDB 桩，覆盖 API 形状、封存往返与数据保留、11 stores 完全重置与经典键零触碰、事务内 guard 零半提交、备份标记往返/replace 以文件为准/旧档兼容、settings 确认门与失败提示、静态边界。不启动 Chrome。
- 既有 `career_db_test.mjs` / `career_backup_test.mjs` 的 A 组（Node-only）继续全通过。

## 23. 0.22 独立职业披露与平行起源（冻结，向后兼容）

本节冻结 0.22 的最小状态、事务、投影与文件所有权。它只增补既有 `state['discovery']` 快照内的字段，**不新增 IndexedDB store、IDB 版本、localStorage key，也不改 `contentVersion`（仍 `0.18.0`）与 `rulesetVersion`。0.15–0.21 的接口、封存守卫、经典隔离和奖励规则全部继续有效。职业 ID 的唯一权威来源是 `content/registry.json` 的 `professions[]`，职业与游戏的映射来自 `games[].professions[]`，不得从展示名、游戏数量或固定数组推导。

### 23.1 状态单一真源与纯 reducer

现有 `state['discovery'].value` 中的 `stage / clues / runs / firstSourceGame / firstClueId / portSeenAt / careerSignedAt / hintsEnabled` 仍是发现事实的真相；只追加以下扩展字段（全部可缺省，旧档读到的缺省值是 `undiscovered`）：

```json
{
  "professionVersion": 1,
  "firstDiscoveredGameId": "gold-miner | null",
  "acceptedOriginGameId": "gold-miner | null",
  "activeProfessionId": "nature.miner | null",
  "narrativeCursor": { "chapterId": "C0", "nodeId": "story:C0.port_seen | null" },
  "storyEvents": { "story:C0.port_seen": { "at": "ISO", "source": "clue | commission | world" } },
  "professionProgress": {
    "nature.miner": {
      "state": "undiscovered | glimpsed | read | accepted | developed | completed",
      "paused": false,
      "discoveredAt": null, "readAt": null, "acceptedAt": null, "completedAt": null
    }
  }
}
```

- `professionVersion` 与纯 reducer 的 `PROFESSION_VERSION = 1` 对齐：缺字段按 1 读取；小于 1 走迁移；**大于 1 只读保留未知字段，不回写、不降级、不把新字段强转成旧语义**。读到未来档时披露 gate 按未披露处理，经典游玩不受影响。
- `firstDiscoveredGameId` 是事实（首次线索），可能与 `acceptedOriginGameId` 不同；后者只在玩家**首次主动接受邀请**时写入，一经确定不得因推荐、读取后续线索或接受其他职业而改变。`activeProfessionId` 是玩家选择，可被另一已接受职业替换。
- `paused` 与发现状态正交；搁置不回退状态、不撤销历史、不阻塞世界主线。
- `storyEvents` 的 key 必须是 `namespace:name`（如 `story:C0.port_seen`），去重且按稳定时间持久化；上限 256 条，达到上限按 key 字典序淘汰最早者。技术日志不作为玩家经历。
- `apps/arcade/career/profession-state.js` 是唯一纯 reducer：`initialState / normalizeExtension / mergeIntoDiscovery / extensionOf / recordGlimpsed / recordRead / acceptInvitation / setActive / setPaused / markDeveloped / markCompleted / recordStoryEvent / deriveLegacyAcceptance / validate`。它不读 DOM、DB、时钟或随机数，输入对象不被修改；坏快照只修复扩展字段，不猜测接受事实。
- `recordGlimpsed` / `recordRead` / `acceptInvitation` 必须显式提供 catalog，并校验 `games[].professions[]` 与 `clues[].gameId → game.professions` 映射，错配返回结构化失败；不得用展示名或全局 stage 代替。`recordRead` 还要求已有 `glimpsed` 证据或调用方提供真实 `clueOpened:true`。`acceptInvitation` 要求该职业至少为 `read`，首次接受必须给出合法且映射匹配的 `gameId`；重复接受返回 `duplicate:true`/`newlyAccepted:false` 且状态、当前职业、游标、时间与资产全部不变；切换当前职业只能显式调用 `setActive`。直接 `setActive` 未接受职业必须失败。
- 所有时间证据必须是合法 ISO-8601；坏字符串不是证据，不能升级状态或参与起源排序。`storyEvents` 重复 key 必须返回 `duplicate:true` 且不改正文/时间/游标；超过 256 条按 key 字典序淘汰最早者。
- **持久化往返强制约束**：`discovery.js.normalizeState()` 与 `career-db.js.mergeDiscoveryState()` 必须调用 `professionState.mergeIntoDiscovery/extensionOf` 合并扩展字段；`bridge.currentStateSnapshot()` 读到的扩展必须与行内扩展一致。任何 `RUN_ENDED`、`CLUE_OPENED`、`SAVE_STATE`、封存/解冻/导入后都不得擦除 `acceptedOriginGameId`、`professionProgress` 或 `storyEvents`。T02/T03 必须各自提交跨模块往返 L1，纯模块测试不能代替该证据。

### 23.2 事务边界与 DB ownership

`career-db.js` 是职业状态的唯一落盘 owner；bridge 与 UI 不得自行 `put` 扩展字段。新增单一入口：

```js
applyProfessionEvent({
  action: 'GLIMPSED' | 'READ' | 'ACCEPT_INVITATION' | 'SET_ACTIVE' | 'SET_PAUSED'
        | 'MARK_DEVELOPED' | 'MARK_COMPLETED' | 'RECORD_STORY_EVENT' | 'MIGRATE_LEGACY',
  input: { professionId, gameId, clueId, paused, eventId, source, at, catalog, records },
  generation,
  now
}) -> Promise<{ ok, duplicate?, newlyAccepted?, created?, careerId?, generation, reason?, error? }>
```

- `newlyAccepted` 由纯 reducer 表示“本职业首次接受”；`created` 只由 DB 根据 identity 指针判断“本次是否创建唯一身份”，第二职业首次接受时 `created:false`。二者不得混用。
- 写入前必须在同一事务内执行 `assertCareerWritable`，并使用现有 `generation` 守卫；失败时整事务回滚，bridge 不得显示成功。action → store 作用域：`GLIMPSED/READ/SET_PAUSED/RECORD_STORY_EVENT` 用 `state/discovery`；`SET_ACTIVE` 用 `state/discovery`；`ACCEPT_INVITATION` 首次建立身份时用 `state/discovery/profiles/balances/ledgers`，已有身份只用 `state/discovery`；`MARK_DEVELOPED/MARK_COMPLETED/MIGRATE_LEGACY` 用 `state/discovery`（迁移只读既有 quest/claim/run/store 快照）。同一事务内用调用方 `now` 同时写 reducer 与 row `updatedAt`，禁止事务外拼装半状态。
- `GLIMPSED` / `READ` 由线索事实驱动，与既有 `mergeDiscoveryState` 的线索写入合并为同一事务或由 DB 在同一事务内派生；`ACCEPT_INVITATION` 在首次接受时把 `ensureCareer({originGameId: gameId})` 的身份/指针/余额/初始流水与扩展字段放在同一事务中。`created:true` 仅在本次真正建立唯一身份时出现；已有身份返回 `created:false` 且绝不重跑初始化或发初始奖励。
- 接受邀请只建立故事上下文并把该职业设为当前职业，**不创建 run、不签下首份委托**；接受委托仍走既有 `commission.start` 独立动作。
- `MIGRATE_LEGACY` 只从显式接受集合（有 `acceptedAt[id]` 才参与时间排序）、已完成/已接委托的 `quests`（仅明确 accepted/active/issued/cleared/completed 状态）、有效 `claims`、真实 `runs`（含 `profile.originGameId` 作为已有身份起源证据）回填职业接受证据；线索、全局 stage、catalog unlock、游玩次数、推荐、未读信件、`profile.updatedAt` 和未知时间戳都不算接受证据。身份已有但起源不可证时保留 `originGameId:null`/legacy 状态，按最早**合法时间**的可证实事件恢复；无证据不捏造。没有明确 `activeProfessionId` 证据时保持 `null`，由玩家选择，禁止按职业 ID 字典序自动指派。不补发奖励。
- 封存、完全重置、replace 导入、退役 ID、多标签代次与失败零写入继续遵守 §22；备份仍复用 `careerLife` 既有 11 个 store，不增加顶层字段。

### 23.3 统一披露策略（纯函数）

新增 `career/profession-view.js`（UMD，纯函数，无 DOM/DB/时钟）：

```js
canRevealProfession({ state, catalog, context, professionId, surface }) -> { ok, reason }
canShowCommission({ state, catalog, context, commissionId }) -> { ok, reason }
canAcceptCommission({ state, catalog, context, commissionId }) -> { ok, reason }
getVisibleCommissions({ state, catalog, context }) -> Array<commission>
getNextNarrativeAction({ state, catalog, context }) -> null | { kind, commissionId?, label }
projectCareerView({ state, catalog, context }) -> {
  schemaVersion: 1,
  originGameId, activeProfessionId,
  professions: [/* 仅披露职业，不含隐藏 ID */],
  commissions: [/* 仅可见/真实历史 */],
  story: { nextAction, messages: [], history: [] },
  tools: [/* 仅已引入工具 */]
}
```

- `surface` 取值：`clue | letter | port | work | journal | receipt | message | route | toast | deep-link | shop | crafting | tools`。`context` 显式包含：`now, surface, gameId, openedClueIds, knownNpcIds, worldFlags, storyEvidence, clearedCommissions, activeRuns, history, walletKnown, availableIds, archived`。函数不得自行读取全局、存储或系统时钟。
- 状态语义保持分离：`world unlocked != discovered != accepted != visible != actionable`。委托可见需职业已接受且故事/世界条件允许，**或**存在真实历史记录（历史只读、解释，不自动变为可接）；可接受还需原 `commission-core` 全部前置校验。`availableIds` 必须来自真实可接集合，推荐不可绕过 gate。
- reason code 冻结为 `not-discovered / not-read / not-accepted / paused / wrong-surface / world-locked / story-locked / not-available / historical-only / archived / unknown-profession / unknown-commission / future-version`。码只供测试和诊断，不得进入玩家文案；测试不得用未列举的临时码断言行为。
- 世界通用工作与职业工作的类别必须分离：T05 新增只读 `content/world-work.json`（`commissionIds[]`、通用戏内标题/说明），T04 的 `commission-core` 对这些 ID 允许任一已接受职业承接，但只以世界类别披露，不显示拥有职业名/邀请/进度；其余委托仍属于已接受职业。任何主线路线不得以未接受职业为唯一前置，三终局只检查 C4 世界条件，不要求特定职业。
- `projectCareerView` 只返回允许进入玩家 DOM 的数据：未发现/已读未接受的职业与任务不出现在数组里，也不以 `display:none` 占位；reason code 只供测试/诊断，不渲染给玩家。
- 所有入口（首页、结算、信箱找回、告示板、收据、人物/章节、市场/制造、材料来源、经历、路由推荐、toast、无障碍文本、空状态、导入后首渲染、旧链接与深链）必须调用同一投影或在核心入口执行同一 gate；仅隐藏 DOM 节点不合格。

### 23.4 bridge 接口与入口语义

`bridge.js` 暴露只读投影与受控写门面（都经 §23.2 的 DB 事务）：

```js
ArcadeCareer.professionView        // profession-view 模块
ArcadeCareer.careerView(context)   // 基于当前 state/catalog 的只读投影
ArcadeCareer.acceptProfessionInvitation({ professionId, gameId })
ArcadeCareer.setActiveProfession({ professionId })
ArcadeCareer.setProfessionPaused({ professionId, paused })
```

- `resolveStoryCareer()` 不再对全新档调用 `ensureCareer({})`；无身份时返回 `identityIssue`，剧情/告示板只能只读展示或提示，不得提前建立生涯身份。身份建立后，读信与港口沿用既有 careerId。
- 首次接受后即使立即关闭港口，重新打开仍从持久化扩展字段恢复引入阶段；失败事务不留下半初始化状态。
- 端口深链、`?careerPanel=*`、`?story=1`、`?careerLetter=1` 均先跑投影 gate；未知职业/未接受职业无法借 URL、搜索、调试面板或推荐进入任务详情。

### 23.5 文件所有权（0.22）

| 任务 | 唯一可写文件/目录 | 禁止触碰 |
|---|---|---|
| T01 | `docs/arcade-life/ADR-interfaces.md`、`career/profession-state.js`、`tools/career_profession_state_test.mjs` | 其他运行时 |
| T02 | `career/bridge.js`、`career/discovery.js`、`career/entry-router.js`、`career/router.js`、16 个游戏页的生涯适配锚点、T02 专属测试 | `career-db.js`、`profession-view.js`、UI 模块 |
| T03 | `career/career-db.js`、`career/backup.js`、T03 专属测试 | bridge、UI、内容 JSON |
| T04 | `career/profession-view.js`、`career/commission-core.js`、T04 专属测试 | DB、bridge、UI、内容 JSON |
| T05 | `career/route-planner.js`、`career/campaign-core.js`、`career/content/world-work.json`、T05 专属测试 | 其他模块的独占面 |
| T06 | `career/ui/*`、`apps/arcade/index.html`、`apps/arcade/arcade.css` 中 career 局部规则、T06 专属测试 | bridge、DB、纯模块 |
| 主 Agent | 分支/合并、版本号、SW、README/CHANGELOG、TASKS/queue、发布门禁 | 不覆盖 worker 未提交改动 |

不同 worker 必须各用独立 worktree/分支；跨面改动通过主 Agent 以接口变更请求串行交接，不允许多人同时改同一共享文件或版本号。

## 24. 首页来信弹窗（0.24.2）

- 首页按现有数据库的来信状态提示未读来信。「继续旧港来信」只在生涯身份建立前显示。建档后的常驻入口为「旧港生涯」，真正未读的来信仍可在首页打开。点击来信后按需加载 bridge，并调用 `openHubCareerPanel('letter')`。bridge 重读发现与封存状态，沿用 §20.8 的线索选择顺序，通过 `openClue()` 记录已读并打开新版字条。
- 字条关闭或暂缓后，焦点回到首页的来信按钮；若最新状态已不该显示来信，则回落到仍可见的生涯内容 / 设置入口。接受邀请前只记录读信，接受邀请与接单仍为两个显式动作。已有 `?careerLetter=1` 地址也经同一读信入口打开对应字条。
- 首页 bridge 注入与生涯样式请求有超时；首页 / 旧深链以 `requireNewUi` 严格门禁，新版组件与两份必需样式全部就绪后才写 `openedAt`，失败允许重试并显示提示。普通游戏页保留旧 UI 降级。封存状态返回明确原因，首页与旧深链都提示先解冻。
