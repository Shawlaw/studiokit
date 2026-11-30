#!/usr/bin/env node
/**
 * Arcade 0.25.0 D04+D05 — 组1/组2职业与委托文案导入门禁（纯 Node，零依赖）。
 *
 * 运行：node tools/career_story_copy_a_test.mjs
 * 可选：设置 CAREER_STORY_COPY_A_SOURCE_DIR 指向开发包 story/，同时逐字段直比源 JSON。
 * 未设置时使用由源 JSON 投影计算的冻结 SHA-256，CI/独立 worktree 不依赖仓库外路径。
 * （与 career_story_copy_b_test.mjs 同一设计；冻结哈希由作者原稿计算，不是由导入结果反推。）
 *
 * 覆盖：8 origins、48 commissions、288 个展示字段逐字一致、真实 ID/tier 一一对应、
 * 精确 schema（无 objective/reward/unlock 等字段）、无内部 token、无新增 ID。
 * 不启动 Chrome、不访问网络、不写仓库。
 * 退出码：0 全部通过；1 断言失败；2 装配失败（显式指定的源缺失或与冻结源不一致）。
 */
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = fileURLToPath(new URL('../', import.meta.url));
const contentRoot = join(repoRoot, 'apps/arcade/career/content');
const groups = [
  ['memory-flip', 'merge-2048', 'blackjack', 'gomoku'],
  ['solitaire', 'snowbells', 'brick-breaker', 'gravity-flip'],
];
const gameIds = groups.flat();
const professionFields = [
  'roleLabel',
  'clue',
  'firstLetter',
  'firstArrival',
  'laterLetter',
  'laterArrival',
  'defer',
  'retry',
  'repeat',
  'acceptedLabel',
  'deferLabel',
  'firstWorkId',
];
const commissionFields = ['title', 'brief', 'success', 'journal'];
const internalTokenPatterns = [
  /\{\{|\}\}|\[\[|\]\]/u,
  /\b(?:CL|MAP|E|FLAG|NPC|SCENE)-[A-Za-z0-9][A-Za-z0-9_.-]*/u,
  /\b(?:research|intel|engineering|nature|adventure)\.[a-z][a-z0-9_.-]*/u,
  /\bC[0-5]\.[A-Za-z0-9_.-]+/u,
  /\b(?:commission|profession|scene|npc|chapter|flag|evidence|item)(?:Id|Key|Ref)\b/iu,
];

/* 源文件 SHA-256（开发包 story/professions.json 与 story/commissions.json；与 copy_b 冻结值相同）。
   下方哈希均由作者原稿计算；重新生成时运行 derive-copy-a-hashes.mjs，不得由导入结果反推。 */
const SOURCE_FILE_HASHES = Object.freeze({
  'professions.json': '0a15a5f8ca7cbd004b1e60a5f10996fb4658525326a0ff6596203ff09878445f',
  'commissions.json': 'b707720f250b5862fc08c9b1e4101876a7849c47cf6c8647bb2a6e4de81a0fc6',
});

const ORIGIN_HASHES = Object.freeze({
  'memory-flip': '18156abeb27b6a6f7ca0628334f4d9bb2811455fef32fe86878718114c8fc2ed',
  'merge-2048': '3cf99a17d75e5eeefb936e2517d6f0e394b9ecfa6597678a4c9a185aa172316d',
  'blackjack': '997111d0842e12a9352f7f9acd3e501a869304d987bf0a3eaba68c2a4cac3749',
  'gomoku': '81451adb12b669e97ec42c6ba25794eaee3ddc14206e42b8f02955deb741f4be',
  'solitaire': 'f8b1f98d8d419250f1abadad91e8a1bf494b8c17b467ab68a40c1de2dbf2e443',
  'snowbells': '6c1f6504c31dd559f88bd31dc74c9c2c4d8508ff1ac6abd4cd18ff0498cd9e9e',
  'brick-breaker': '3157c528752e584fa4ae3ef61460439611ee594288a8c14f7a50e97eec1a97c3',
  'gravity-flip': 'd64637b6846fa151b22209548f0d4d110f6d0d772524f6e835aec51ecd9bb800',
});

const COMMISSION_HASHES = Object.freeze({
  'memory-flip.T1': '92de29612282c268bc8748c90190fbec8cd8a86976458adf121ddf78f16a06c2',
  'memory-flip.T2': 'b7b4075e67f4422de1e91c58ee8572d127fa245f337b9404794d23b53badac39',
  'memory-flip.T3': '750f5924ffa865ab542f6784472f7d6613963b6fed42b4b6e18423e82e26e248',
  'memory-flip.T4': '709460a15551fb30b9b289e896c04e751eb2f06c66f3042090874d6da8de386a',
  'memory-flip.T5': '7a4dfc117856d0ccde343a6709488e35a5d03596038b84fffc3f8f0ecff5e26a',
  'memory-flip.T6': '6363ee50e11081d58258b2664e156058374786660e11e8f1452e42e46f73ac2a',
  'merge-2048.T1': '8f5f4840071c5c06bbbba6621a46338ac7860dc100ed242545e2aca106a4de58',
  'merge-2048.T2': 'aca98fbe4890ead1f3b839733ed24fb95bc1a9b21b20401226f821ca89b1e787',
  'merge-2048.T3': '67a3f23f6d3172605a409930dd53b72d5e19b3f02a262531cfa374970216f967',
  'merge-2048.T4': 'd7911f8f04e9ba5359d848591c257dd881cd6bce84996167c02cb5c784f8c659',
  'merge-2048.T5': '292b48c03c4dcd3be204fb0e133f2eb86688964c78eeb72d70864a1bcba6ff0c',
  'merge-2048.T6': '292bad79dedc2f37f4b262d5f74c9491801326666f34aa44e7db1ac90b51b9e8',
  'blackjack.T1': '8a93edb8e520ab349f1f6c1aef6e731d603a91c682052f9fa3f13dd8d85d2ebb',
  'blackjack.T2': '2d71c4322d45be58bb76f0ae25cf8701283080958b1817542dc765bef779c084',
  'blackjack.T3': '4fa86bd56ef65dd19cebb397baf7f56704a8358133c053e9c2c132b3bed59358',
  'blackjack.T4': '25e2e9cfa19566b91d0f59381897eef918f10323ee8e870f407ad358c895c42f',
  'blackjack.T5': '12613080f07815fe4cd755a3a8a632f08cbc0ea834b7e2f5c979ec5e3b92a7e6',
  'blackjack.T6': 'd174fd169499163c95accb94ba8ec8baa7ba6cfae2389116b18b488cc10efb87',
  'gomoku.T1': '21badef847f851e6c1b85c824921d1764e79dd2b357d6ec0dca14ed4f3339abd',
  'gomoku.T2': 'dc32d4847f0e0c3453f0c53e02c69a9483786f697dafa04fec59d7fd05da2bad',
  'gomoku.T3': 'ab093af3a2a6db03c2e0d56205e0c145d6eb342261771061db3ab3e06361fa28',
  'gomoku.T4': '82f14233cc8ee0423870a00608401af52d1765b18692168d5cf49eee46d3174d',
  'gomoku.T5': '7f1c9a165e369a87d65e83d4f7b60f991364bc34f0759f46af2e52001c050d62',
  'gomoku.T6': '33eec8186c1807547e054603f17b19c9e95e687486cd1705561dd32250b97169',
  'solitaire.T1': '967a8ed0e315d2d7b6b7f4af5771257b4be088aab22b670a62d72da52e0e08e3',
  'solitaire.T2': 'd96781b9286b0c02df947db131e5bb03e158af2eee81089df9d2885218113db0',
  'solitaire.T3': '8e7a5ddd80b561601667bd84b9b5ba30f9e8926c0b92c5145aaace20f6d90848',
  'solitaire.T4': '30bbcd83652b50fc266bb82db08cfab3290714f9ab332d9c291bd7b93eb3a072',
  'solitaire.T5': 'ba782ea3f68040cb934ffbc00ce8b6183588d57582b755c28a3481f613f6e89e',
  'solitaire.T6': 'eb0c6316a3a5b99d9e7acfd92c7e0bb12f67557b503b96dc1ee834930b7e78cc',
  'snowbells.T1': '9a22f5a5274aec24c6d91919db79207f6d3e4f461ddefd424a6778cf4acfa99a',
  'snowbells.T2': '0ea70ced4554d9a40a03e8dfdce7015e00a485ceb13a24040aa3d3068c4e7e45',
  'snowbells.T3': '33e2eba94cc5e70d27e3d035db8b1a7e8a7e2ca0e7205baa6eca94ceaacf64ce',
  'snowbells.T4': '06a0452be7cc16e94fc43b72b1532658087c0a31414d695dee10606fa3881d34',
  'snowbells.T5': '798e0ee6c97659086defdcdcd9121b62271ec1454bc391773c138382e3c8dc35',
  'snowbells.T6': '92a35910fe17ada9aff1491f060b88f299dfbb129e2e22b64beb659db7add87c',
  'brick-breaker.T1': 'e861de33dbd994de257ca79ef54753dc72772b57365d74848cc281c613615235',
  'brick-breaker.T2': 'f60de15308c0e0d58da43780f7fa78a47883f6c0e7cd52d979a745168a4162cf',
  'brick-breaker.T3': '8abe94f89a49f1c4a4ea7716870340e05bcd0285d5a037c22178fa7b43227f3b',
  'brick-breaker.T4': '838ba9ca0fe96a488b13d9b87dbfdf359da503b390ee894c4031930565ea252f',
  'brick-breaker.T5': 'eb01c1c0fd3c4271ed1a8da2d1dcc597b6495374600016f8229bb9cb274b5db8',
  'brick-breaker.T6': 'b2d1f93626f7820c6765c5709028cf68b12cb8ad99f72745d8f8c6630de50102',
  'gravity-flip.T1': '5f2e7c436458dd22de0a6a010f7c1178a2dda3ec68dd9ba61707ad6ab05f40c1',
  'gravity-flip.T2': 'e226adfb8773bbf689aa069d40314855f6b5b282938eb7a7a3d752ae87eb772f',
  'gravity-flip.T3': '0688e52a34fedfdada8dbaec8006c0528c66a58a23eef3cab5c369c8560e0c0d',
  'gravity-flip.T4': '1b65b107eb78d4e34e337720cb00145c0a41f827a9325886b8a8520e3daa62c8',
  'gravity-flip.T5': '5cea9b331ef595fa2fc690e667ce31eea9b1b82904db231d59b67f1c0bd1b899',
  'gravity-flip.T6': 'fb50ef21ca0521c283d5577df0f219ccb3e5ec991d1fc91e956e2bed701316c4',
});

function isPlainObject(value) {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}
function sha256(value) {
  return crypto.createHash('sha256').update(value).digest('hex');
}
function canonical(value) {
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
  if (isPlainObject(value)) {
    return '{' + Object.keys(value).sort()
      .map((key) => JSON.stringify(key) + ':' + canonical(value[key])).join(',') + '}';
  }
  return JSON.stringify(value);
}
function project(record, fields) {
  return Object.fromEntries(fields.map((field) => [field, record[field]]));
}
function recordHash(record, fields) {
  return sha256(canonical(project(record, fields)));
}

function readJson(path) {
  assert.ok(existsSync(path), `缺少文件：${path}`);
  return JSON.parse(readFileSync(path, 'utf8'));
}

function indexUnique(items, key, count) {
  assert.equal(items.length, count, `${key} 源条目数量应为 ${count}`);
  const index = new Map();
  for (const item of items) {
    assert.ok(!index.has(item[key]), `源 ${key} 重复：${item[key]}`);
    index.set(item[key], item);
  }
  return index;
}

function assertNoInternalToken(value, location) {
  for (const [field, text] of Object.entries(value)) {
    if (field === 'firstWorkId') continue;
    assert.equal(typeof text, 'string', `${location}.${field} 必须为字符串`);
    for (const pattern of internalTokenPatterns) {
      assert.doesNotMatch(text, pattern, `${location}.${field} 含内部 token`);
    }
  }
}

/**
 * 源解析：
 * - 显式设置 CAREER_STORY_COPY_A_SOURCE_DIR / argv[2] 时必须可用且与冻结源一致，否则装配失败（exit 2）；
 * - 未显式设置时，仅当仓库旁恰好存在开发包才做直比，否则按冻结源记录哈希校验（CI / 独立 worktree）。
 */
function resolveSource() {
  const explicit = String(process.env.CAREER_STORY_COPY_A_SOURCE_DIR || process.argv[2] || '').trim();
  const candidates = explicit
    ? [{ dir: resolve(explicit), required: true }]
    : [{ dir: resolve(repoRoot, '../Arcade-Career-Next/story'), required: false }];
  for (const { dir, required } of candidates) {
    const professionsFile = join(dir, 'professions.json');
    const commissionsFile = join(dir, 'commissions.json');
    const present = existsSync(professionsFile) && existsSync(commissionsFile);
    if (!present) {
      if (required) {
        console.error(`ASSEMBLY FAIL  显式指定的开发包源缺失：${professionsFile} / ${commissionsFile}`);
        process.exit(2);
      }
      return { mode: 'frozen source-record SHA-256', dir: '', professions: null, commissions: null };
    }
    for (const [name, file] of [['professions.json', professionsFile], ['commissions.json', commissionsFile]]) {
      const actualHash = sha256(readFileSync(file));
      if (actualHash !== SOURCE_FILE_HASHES[name]) {
        console.error(`ASSEMBLY FAIL  ${name} SHA-256 与冻结源不一致：${actualHash}（${file}）`);
        process.exit(2);
      }
    }
    return {
      mode: 'external JSON + frozen SHA-256',
      dir,
      professions: readJson(professionsFile),
      commissions: readJson(commissionsFile),
    };
  }
  return { mode: 'frozen source-record SHA-256', dir: '', professions: null, commissions: null };
}

const source = resolveSource();
console.log('D04+D05 source mode: ' + source.mode);

const actualRegistry = readJson(join(contentRoot, 'registry.json'));
const actualCommissions = readJson(join(contentRoot, 'commissions.json'));
const actualGameById = indexUnique(actualRegistry.games, 'gameId', 16);
const actualCommissionById = indexUnique(actualCommissions.commissions, 'commissionId', 96);
const allowedIds = new Set([...actualGameById.keys(), ...actualCommissionById.keys()]);

let sourceProfessionById = null;
let sourceCommissionById = null;
if (source.professions && source.commissions) {
  assert.equal(source.professions.draftVersion, '0.25.0');
  assert.equal(source.commissions.draftVersion, '0.25.0');
  sourceProfessionById = indexUnique(source.professions.items, 'gameId', 16);
  sourceCommissionById = indexUnique(source.commissions.items, 'commissionId', 96);
}

/* 冻结哈希表必须恰好覆盖本组 8 origins / 48 commissions。 */
const expectedCommissionIds = gameIds.flatMap((gameId) =>
  Array.from({ length: 6 }, (_, tierIndex) => `${gameId}.T${tierIndex + 1}`));
assert.deepEqual(Object.keys(ORIGIN_HASHES), gameIds, '冻结 origin 哈希表必须精确覆盖本组 8 个游戏');
assert.deepEqual(Object.keys(COMMISSION_HASHES), expectedCommissionIds, '冻结 commission 哈希表必须精确覆盖本组 48 个委托');
for (const hash of [...Object.values(ORIGIN_HASHES), ...Object.values(COMMISSION_HASHES)]) {
  assert.match(hash, /^[0-9a-f]{64}$/, '冻结哈希必须为 64 位十六进制');
}

let originCount = 0;
let commissionCount = 0;
let exactFieldCount = 0;
let frozenMatchCount = 0;
let directCompareCount = 0;
const importedCommissionIds = new Set();

for (const [groupIndex, ids] of groups.entries()) {
  const groupNumber = groupIndex + 1;
  const groupPath = join(contentRoot, `story-professions-${groupNumber}.json`);
  const imported = readJson(groupPath);
  assert.deepEqual(Object.keys(imported), ['draftVersion', 'professions', 'commissions']);
  assert.equal(imported.draftVersion, '0.25.0');
  assert.deepEqual(Object.keys(imported.professions), ids, `组 ${groupNumber} origins 必须精确且有序`);
  assert.equal(Object.keys(imported.professions).length, 4);

  const groupCommissionIds = ids.flatMap((gameId) =>
    Array.from({ length: 6 }, (_, tierIndex) => `${gameId}.T${tierIndex + 1}`));
  assert.deepEqual(Object.keys(imported.commissions), groupCommissionIds,
    `组 ${groupNumber} commissions 必须为各游戏 T1–T6 且有序`);
  assert.equal(Object.keys(imported.commissions).length, 24);

  for (const gameId of ids) {
    const location = `story-professions-${groupNumber}.professions.${gameId}`;
    assert.ok(actualGameById.has(gameId), `${gameId} 不在真实游戏目录中`);
    const importedProfession = imported.professions[gameId];
    assert.deepEqual(Object.keys(importedProfession), professionFields, `${location} 含新增或缺失字段`);
    assert.equal(importedProfession.firstWorkId, `${gameId}.T1`);
    assert.ok(allowedIds.has(importedProfession.firstWorkId), `${location}.firstWorkId 不是真实 ID`);
    assertNoInternalToken(importedProfession, location);
    assert.equal(recordHash(importedProfession, professionFields), ORIGIN_HASHES[gameId],
      `${location} 必须逐字匹配冻结源记录`);
    frozenMatchCount += 1;
    if (sourceProfessionById) {
      const sourceProfession = sourceProfessionById.get(gameId);
      assert.ok(sourceProfession, `${gameId} 缺少源 profession`);
      assert.deepEqual(importedProfession, project(sourceProfession, professionFields), `${location} 必须逐字一致`);
      directCompareCount += 1;
    }
    originCount += 1;
    exactFieldCount += professionFields.length;

    for (let tier = 1; tier <= 6; tier += 1) {
      const commissionId = `${gameId}.T${tier}`;
      const commissionLocation = `story-professions-${groupNumber}.commissions.${commissionId}`;
      const actualCommission = actualCommissionById.get(commissionId);
      assert.ok(actualCommission, `${commissionId} 不在真实委托目录中`);
      assert.equal(actualCommission.gameId, gameId, `${commissionId} 真实 gameId 不匹配`);
      assert.equal(actualCommission.tier, tier, `${commissionId} 真实 tier 不匹配`);
      assert.ok(!importedCommissionIds.has(commissionId), `${commissionId} 重复导入`);
      importedCommissionIds.add(commissionId);

      const importedCommission = imported.commissions[commissionId];
      assert.deepEqual(Object.keys(importedCommission), commissionFields,
        `${commissionLocation} 含新增或缺失字段`);
      assertNoInternalToken(importedCommission, commissionLocation);
      assert.equal(recordHash(importedCommission, commissionFields), COMMISSION_HASHES[commissionId],
        `${commissionLocation} 必须逐字匹配冻结源记录`);
      frozenMatchCount += 1;
      if (sourceCommissionById) {
        const sourceCommission = sourceCommissionById.get(commissionId);
        assert.ok(sourceCommission, `${commissionId} 缺少源 commission`);
        assert.equal(sourceCommission.gameId, gameId, `${commissionId} 源 gameId 不匹配`);
        assert.equal(sourceCommission.tier, tier, `${commissionId} 源 tier 不匹配`);
        assert.deepEqual(importedCommission, project(sourceCommission, commissionFields), `${commissionLocation} 必须逐字一致`);
        directCompareCount += 1;
      }
      commissionCount += 1;
      exactFieldCount += commissionFields.length;
    }
  }
}

assert.equal(originCount, 8);
assert.equal(commissionCount, 48);
assert.equal(importedCommissionIds.size, 48);
assert.equal(frozenMatchCount, 8 + 48, '每条导入记录都必须匹配冻结源哈希');
assert.equal(exactFieldCount, 8 * professionFields.length + 48 * commissionFields.length);

for (const commissionId of importedCommissionIds) {
  assert.ok(allowedIds.has(commissionId), `新增未知 commission ID：${commissionId}`);
}

console.log(
  `PASS career_story_copy_a_test: origins=${originCount} commissions=${commissionCount} `
  + `exactFields=${exactFieldCount} frozenMatches=${frozenMatchCount} directCompares=${directCompareCount} `
  + `internalTokens=0 unknownIds=0`,
);
