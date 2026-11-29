#!/usr/bin/env node
/**
 * Arcade 0.25.0 D06+D07 — 组3/组4职业与委托文案导入门禁（纯 Node，零依赖）。
 *
 * 运行：node tools/career_story_copy_b_test.mjs
 * 可选：设置 CAREER_STORY_COPY_B_SOURCE_DIR 指向开发包 story/，同时逐字段直比源 JSON。
 * 未设置时使用由源 JSON 投影计算的冻结 SHA-256，CI/独立 worktree 不依赖仓库外路径。
 *
 * 覆盖：8 origins、48 commissions、288 个展示字段逐字一致、真实 ID/tier 一一对应、
 * 精确 schema（无 objective/reward/unlock 等字段）、无内部 token、无新增 ID。
 * 不启动 Chrome、不访问网络、不写仓库。
 * 退出码：0 全部通过；1 断言失败；2 装配失败。
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const CONTENT_DIR = path.join(ROOT, 'apps', 'arcade', 'career', 'content');
const CATALOG_FILE = path.join(CONTENT_DIR, 'commissions.json');
const DRAFT_VERSION = '0.25.0';
const PROFESSION_FIELDS = Object.freeze([
  'roleLabel', 'clue', 'firstLetter', 'firstArrival', 'laterLetter', 'laterArrival',
  'defer', 'retry', 'repeat', 'acceptedLabel', 'deferLabel', 'firstWorkId',
]);
const COMMISSION_FIELDS = Object.freeze(['title', 'brief', 'success', 'journal']);
const TOP_FIELDS = Object.freeze(['draftVersion', 'professions', 'commissions']);
const GROUPS = Object.freeze([
  {
    file: 'story-professions-3.json',
    games: Object.freeze(['snake-run', 'mole-whack', 'block-drop', 'star-raid']),
  },
  {
    file: 'story-professions-4.json',
    games: Object.freeze(['road-rush', 'shadow-leap', 'pendulum-tower', 'gold-miner']),
  },
]);
const GAME_IDS = Object.freeze(GROUPS.flatMap((group) => group.games));
const COMMISSION_IDS = Object.freeze(GAME_IDS.flatMap((gameId) =>
  Array.from({ length: 6 }, (_, index) => `${gameId}.T${index + 1}`)));

/* 源文件 SHA-256（开发包 story/professions.json 与 story/commissions.json）。 */
const SOURCE_FILE_HASHES = Object.freeze({
  'professions.json': '0a15a5f8ca7cbd004b1e60a5f10996fb4658525326a0ff6596203ff09878445f',
  'commissions.json': 'b707720f250b5862fc08c9b1e4101876a7849c47cf6c8647bb2a6e4de81a0fc6',
});

/* 每个源记录仅投影运行时字段后按 canonical JSON 计算的 SHA-256。 */
const ORIGIN_HASHES = Object.freeze({
  'snake-run': 'a42e866909476c0c0c6ce394fab7fc8770074621ec18def3acd3e0d5efd055fb',
  'mole-whack': '81016f97bb377174cd263b1e7b0de2dbda4fe1df23c2090e2057f1cf75685c53',
  'block-drop': 'a69821abe6b92625fcde240b40b78a59490d085e346cfd83d551d14732cf7ae0',
  'star-raid': '748c6767e15f8c4551960f37b960208c4ba59aecb7fba18a7fd5c61492df958a',
  'road-rush': 'a3aed5ece322b8e966ae91b7b843d3ed905b8d4e789a430ea445140a9d072001',
  'shadow-leap': '035a881926a9f640e34798f431318f75918d9d2519e440dc631ad74cf3d2881c',
  'pendulum-tower': '34dadd6678ee66217b29e5a6c93146097b4c4bd6226c9f49e86c03c21f2f8c58',
  'gold-miner': '9b0f3483712b3f999f29e581e359b155b856e4f8e74db7ce0d554e9bc42eb069',
});
const COMMISSION_HASHES = Object.freeze({
  'snake-run.T1': '7a68069577d8c7650870cc6d6d65294cd906fd4d56bc20a15815a0a70d37bfbd',
  'snake-run.T2': '0a9b08b2d14df6ac93ade609a2cbb52e12e7e25db58c95a22f571b751a411676',
  'snake-run.T3': 'c4e5c4262f0a45413b16e8ebb2b7e46af21a653da27e6bb786abd2900de92124',
  'snake-run.T4': 'dc4a4270aa47248c1ee2fe102679feb5970c5d0740935e8c90b784a42708e0ad',
  'snake-run.T5': '48c6c9a923d7d8e75b0155410fea68a380653947081e20609b3e1426b0594944',
  'snake-run.T6': '48bf17cf83d1b173ea4f5212d727ad95b4503b18e7840caf28a7afb33699628b',
  'mole-whack.T1': 'db8f3479cf4069a4c1948a31768825f8ba13ee3255a0b933ecacb2c17f72cd14',
  'mole-whack.T2': '2b853a8733578ea97ec5238a2b802742fa4531b0febe9f6a49f05120b5e836eb',
  'mole-whack.T3': '86493263c89f93f8d2efb861325af40f45cced66846b8e083151084c293d7217',
  'mole-whack.T4': 'adc4b625707173c9209f7a4007cff0eb162b4fd1d0cc53c69c297863c1557db0',
  'mole-whack.T5': '493c3fd32685a7e6f494f16fc9f9ffd1bbe5764b023ca47ddbb56a7d1eb538fa',
  'mole-whack.T6': '91af39d9f4acca68517181d99533bf5ca68dc0dd175cfcd696f72331fd73025e',
  'block-drop.T1': '4f830fa490c4235366383e9a241504ea405dd2216924dadd26098373a60fe12e',
  'block-drop.T2': 'e1542e5f40cfb565eafdb344ad000cfdf925a6d69314c5596c4238fedee7810a',
  'block-drop.T3': 'ca8949c361a958c5e1301c571e32baf0cde30de94fdf06fe0e619b22eee888ce',
  'block-drop.T4': '6eca469e7ed530ddadcfa2d49b292ee578a55969dca3342c0c871bd2850c279c',
  'block-drop.T5': '42e1ab7371949249dbf20c77d352a329110267abe43e10e40595720f579a4e50',
  'block-drop.T6': 'e584bbc3b4bc853f61bde044fdec9def1ac93d5ccab75cf0932ddfdf8208cb61',
  'star-raid.T1': 'bd9bde538edf3689fa86ef089637021269facd6c511afed17527cdd3e22713ad',
  'star-raid.T2': '1afd894688f7e50f4a411276b70888b544fe030589d1fc67cce40bd8690a2809',
  'star-raid.T3': 'b1fdfc2439076341559d3eea33fea8e57270752565b4bc76c365b9701bdc2ea9',
  'star-raid.T4': 'a9919761a4e262fd227d7d795356c331478831b7361e32d5ea1c753549870176',
  'star-raid.T5': '6be0b376b242290b52637c1a1768bae92940473e86f93fc800269a3e3abb825a',
  'star-raid.T6': 'de3daa5872134f9d8729272d1fa6968f3404e93e393a51d1b36129c532265ae2',
  'road-rush.T1': '8fca7bac85fafb9f5cbc4fd1ed64eba5d32cfcb94531ef30ade008757c7991bf',
  'road-rush.T2': '91d032c7ebd5a354076c40d5d7ce5efd7ca25ac930c83065fa0fa478acb661c3',
  'road-rush.T3': '784f5474030fc56fec63241da0b52b0e0ae6fcb11a72ea41978bb675b2417b67',
  'road-rush.T4': '3a637608abb707469d3a18cc46f0f6971da6288e0b12bf30edd98ac7fd3a25df',
  'road-rush.T5': '56d6ec6962df02a194b3d0a47606902c4dbba3cc358a6e694a5758163deab282',
  'road-rush.T6': '7f852fc04214e1cf416053bf4f7904d1a107eb4e2c18ec260ee2398348cefac2',
  'shadow-leap.T1': 'f50515df511e6258772035c4d0534e205bbf6b759231660aa88d7a9e40707de2',
  'shadow-leap.T2': '90ebc0abeaf82401a842175077b994b2583c2dd7db4328bdaab6c21562cb7310',
  'shadow-leap.T3': 'c6f5742bf8abc1d6a2339f56403d4960cd7eb1c4c154adb61b96d6a35c0ff486',
  'shadow-leap.T4': '957c126e31405ad1aaf8d308ac4e3daca952bb1cf14d260e424880fd4b7458a8',
  'shadow-leap.T5': 'ab977e3a7719f1e1dfe2b5585170190b5ae82e4c64aef9bf9e7365228b5671fe',
  'shadow-leap.T6': 'c2163eb2c7effb27095667c5187096d684e334e0f9db2e4f1f1f03ad339ca2a5',
  'pendulum-tower.T1': '589047eabc25ee5225fe4662c4b081240b083698da5a9448e4c4ffeb176715e8',
  'pendulum-tower.T2': '47d0a21061dc50ba9a2b84d9f4366bd31b84ecd6275c8ab6cb49945997e2cdd1',
  'pendulum-tower.T3': '23022493346dcbf6fb7c6b3e9c831bfe540aaf45253175e8ddeb51f7abc35d28',
  'pendulum-tower.T4': '6933a31de287dcd85513a40808c168344eeccc8bb2becaf1e2a936ad5fe858f6',
  'pendulum-tower.T5': '31b115704776047bd4358be11dc7d0463a1f456d7da3151d54d342992e1c4e3a',
  'pendulum-tower.T6': '87cd66908583960207f6a6eaa604b4803738192ea3fc5014d34d3e8a023e9ebd',
  'gold-miner.T1': '95f267c6414ace6795b66385b1fdd60a34a705211bcbfab4067c93c82fad4f0f',
  'gold-miner.T2': 'bb35083823cf0e9ba96f582d5858858270817f587f119a8255619c976dfe9746',
  'gold-miner.T3': 'b43531442eb84d464ddedf3a48bfae06ef7c3139bb3505a0488d545daa468dbd',
  'gold-miner.T4': '9308862001bddff6c7a699c51477541fe101fa295489f061210881659becf9e9',
  'gold-miner.T5': 'bb61b507d93b5062898e984a2f4e4e37d767e0068841ec6c3995e829cd4162f9',
  'gold-miner.T6': 'ab45f06bb09be5fbeba107c23ffedc659cf589559d542f964ae8bb14a4076ff7',
});

const INTERNAL_TOKEN_PATTERNS = Object.freeze([
  /\bC[0-5]\.[A-Za-z0-9_.-]+/,
  /\b(?:E|MAP|DEC)-[A-Za-z0-9_.-]+/,
  /\b(?:alt|arrival|ending|evidence|scene|story|commission|profession|career|run|ticket|receipt|npc):[A-Za-z0-9_.-]+/,
  /\b(?:research|combat|logistics|engineering)\.[A-Za-z0-9_.-]+/,
  /\b(?:TODO|TBD|FIXME|XXX)\b/,
  /\{\{[^}]+\}\}/,
  /__[A-Za-z0-9_]+__/,
  /[A-Za-z]:\\|\/apps\/|\/tools\/|Arcade-Career-Next|story-professions-/,
]);
const COMMISSION_ID_PATTERN = /\b[a-z][a-z0-9]*(?:-[a-z0-9]+)+\.T[1-6]\b/g;
const allowedCommissionIds = new Set(COMMISSION_IDS);

let total = 0;
let passed = 0;
const failures = [];
function check(name, ok, detail) {
  total += 1;
  if (ok) {
    passed += 1;
    console.log('PASS  ' + name);
  } else {
    const message = String(detail === undefined ? '' : detail);
    failures.push(name + (message ? ': ' + message : ''));
    console.log('FAIL  ' + name + (message ? ' — ' + message : ''));
  }
}
function isPlainObject(value) {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}
function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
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
function sortedKeys(value) {
  return isPlainObject(value) ? Object.keys(value).sort() : [];
}
function sameKeys(value, expected) {
  const actual = sortedKeys(value);
  const wanted = expected.slice().sort();
  return JSON.stringify(actual) === JSON.stringify(wanted);
}
function walkStrings(value, trail = '$', out = []) {
  if (Array.isArray(value)) {
    value.forEach((child, index) => walkStrings(child, `${trail}[${index}]`, out));
  } else if (isPlainObject(value)) {
    Object.keys(value).forEach((key) => walkStrings(value[key], `${trail}.${key}`, out));
  } else if (typeof value === 'string') {
    out.push([trail, value]);
  }
  return out;
}
function indexUnique(items, key) {
  const index = new Map();
  for (const item of items) {
    if (!isPlainObject(item) || typeof item[key] !== 'string' || index.has(item[key])) return null;
    index.set(item[key], item);
  }
  return index;
}
function expectedTier(commissionId) {
  return Number(commissionId.slice(commissionId.lastIndexOf('.T') + 2));
}

let shards;
let catalog;
let catalogIndex;
let sourceOrigins = null;
let sourceCommissions = null;
let sourceDir = '';
try {
  shards = GROUPS.map((group) => ({
    group,
    doc: readJson(path.join(CONTENT_DIR, group.file)),
  }));
  catalog = readJson(CATALOG_FILE);
  if (!Array.isArray(catalog.commissions)) throw new Error('真实目录缺少 commissions 数组');
  catalogIndex = indexUnique(catalog.commissions, 'commissionId');
  if (!catalogIndex) throw new Error('真实目录 commissionId 缺失或重复');

  sourceDir = String(process.env.CAREER_STORY_COPY_B_SOURCE_DIR || '').trim();
  if (sourceDir) {
    const professionsFile = path.join(sourceDir, 'professions.json');
    const commissionsFile = path.join(sourceDir, 'commissions.json');
    for (const [name, file] of [['professions.json', professionsFile], ['commissions.json', commissionsFile]]) {
      const actualHash = sha256(fs.readFileSync(file)).toLowerCase();
      if (actualHash !== SOURCE_FILE_HASHES[name]) {
        throw new Error(`${name} SHA-256 与冻结源不一致：${actualHash}`);
      }
    }
    const professionsDoc = readJson(professionsFile);
    const commissionsDoc = readJson(commissionsFile);
    if (professionsDoc.draftVersion !== DRAFT_VERSION || commissionsDoc.draftVersion !== DRAFT_VERSION) {
      throw new Error('开发包 draftVersion 不是 0.25.0');
    }
    if (!Array.isArray(professionsDoc.items) || !Array.isArray(commissionsDoc.items)) {
      throw new Error('开发包 items 必须是数组');
    }
    sourceOrigins = indexUnique(professionsDoc.items, 'gameId');
    sourceCommissions = indexUnique(commissionsDoc.items, 'commissionId');
    if (!sourceOrigins || !sourceCommissions) throw new Error('开发包 ID 缺失或重复');
  }
} catch (error) {
  console.error('ASSEMBLY FAIL  ' + (error && error.message ? error.message : String(error)));
  process.exit(2);
}

console.log('D06+D07 source mode: ' + (sourceDir ? 'external JSON + frozen SHA-256' : 'frozen source-record SHA-256'));

check('A01 真实目录含 96 个唯一 commissionId', catalog.commissions.length === 96 && catalogIndex.size === 96,
  `actual=${catalog.commissions.length}, unique=${catalogIndex.size}`);
check('A02 冻结清单恰为 8 origins / 48 commissions', GAME_IDS.length === 8
  && new Set(GAME_IDS).size === 8 && COMMISSION_IDS.length === 48
  && new Set(COMMISSION_IDS).size === 48);
check('A03 冻结源哈希表覆盖全部记录', sortedKeys(ORIGIN_HASHES).length === 8
  && sortedKeys(COMMISSION_HASHES).length === 48
  && GAME_IDS.every((gameId) => /^[a-f0-9]{64}$/.test(ORIGIN_HASHES[gameId]))
  && COMMISSION_IDS.every((commissionId) => /^[a-f0-9]{64}$/.test(COMMISSION_HASHES[commissionId])));

const seenOrigins = [];
const seenCommissions = [];
let displayFieldCount = 0;
for (const { group, doc } of shards) {
  const label = group.file;
  check(`${label} 顶层精确 schema`, isPlainObject(doc) && sameKeys(doc, TOP_FIELDS)
    && doc.draftVersion === DRAFT_VERSION, JSON.stringify(sortedKeys(doc)));
  check(`${label} professions/commissions 均为对象`, isPlainObject(doc.professions)
    && isPlainObject(doc.commissions));

  const expectedOrigins = group.games.slice().sort();
  const expectedCommissions = group.games.flatMap((gameId) =>
    Array.from({ length: 6 }, (_, index) => `${gameId}.T${index + 1}`)).sort();
  check(`${label} 恰含本组 4 origins`, sameKeys(doc.professions, expectedOrigins),
    JSON.stringify(sortedKeys(doc.professions)));
  check(`${label} 恰含本组 24 commissions`, sameKeys(doc.commissions, expectedCommissions),
    JSON.stringify(sortedKeys(doc.commissions)));

  for (const gameId of group.games) {
    seenOrigins.push(gameId);
    const origin = doc.professions[gameId];
    check(`${label} ${gameId} origin 精确 12 字段`, isPlainObject(origin)
      && sameKeys(origin, PROFESSION_FIELDS), JSON.stringify(sortedKeys(origin)));
    if (!isPlainObject(origin)) continue;
    displayFieldCount += PROFESSION_FIELDS.length;
    check(`${label} ${gameId} 字段均为非空字符串`, PROFESSION_FIELDS
      .every((field) => typeof origin[field] === 'string' && origin[field].length > 0));
    check(`${label} ${gameId} firstWorkId 对应 T1`, origin.firstWorkId === `${gameId}.T1`,
      String(origin.firstWorkId));
    check(`${label} ${gameId} 逐字匹配冻结源记录`, recordHash(origin, PROFESSION_FIELDS) === ORIGIN_HASHES[gameId],
      `actual=${recordHash(origin, PROFESSION_FIELDS)} expected=${ORIGIN_HASHES[gameId]}`);
    if (sourceOrigins) {
      const source = sourceOrigins.get(gameId);
      check(`${label} ${gameId} 逐字段直比开发包 professions.json`, !!source
        && canonical(project(origin, PROFESSION_FIELDS)) === canonical(project(source, PROFESSION_FIELDS)));
    }

    for (let tier = 1; tier <= 6; tier += 1) {
      const commissionId = `${gameId}.T${tier}`;
      seenCommissions.push(commissionId);
      const commission = doc.commissions[commissionId];
      check(`${label} ${commissionId} 精确 4 字段`, isPlainObject(commission)
        && sameKeys(commission, COMMISSION_FIELDS), JSON.stringify(sortedKeys(commission)));
      if (!isPlainObject(commission)) continue;
      displayFieldCount += COMMISSION_FIELDS.length;
      check(`${label} ${commissionId} 字段均为非空字符串`, COMMISSION_FIELDS
        .every((field) => typeof commission[field] === 'string' && commission[field].length > 0));
      check(`${label} ${commissionId} 逐字匹配冻结源记录`,
        recordHash(commission, COMMISSION_FIELDS) === COMMISSION_HASHES[commissionId],
        `actual=${recordHash(commission, COMMISSION_FIELDS)} expected=${COMMISSION_HASHES[commissionId]}`);
      if (sourceCommissions) {
        const source = sourceCommissions.get(commissionId);
        check(`${label} ${commissionId} 逐字段直比开发包 commissions.json`, !!source
          && source.gameId === gameId && source.tier === tier
          && canonical(project(commission, COMMISSION_FIELDS)) === canonical(project(source, COMMISSION_FIELDS)));
      }
    }
  }

  const tokenFailures = [];
  for (const [trail, text] of walkStrings(doc)) {
    for (const pattern of INTERNAL_TOKEN_PATTERNS) {
      if (pattern.test(text)) tokenFailures.push(`${trail}: ${pattern}`);
    }
    for (const match of text.matchAll(COMMISSION_ID_PATTERN)) {
      if (!allowedCommissionIds.has(match[0])) tokenFailures.push(`${trail}: 新增 ID ${match[0]}`);
    }
  }
  check(`${label} 无内部 token / 占位符 / 私有路径 / 新增 ID`, tokenFailures.length === 0,
    tokenFailures.join('; '));
}

check('B01 汇总恰为 8 个不重复 origins', seenOrigins.length === 8
  && new Set(seenOrigins).size === 8
  && JSON.stringify(seenOrigins.slice().sort()) === JSON.stringify(GAME_IDS.slice().sort()));
check('B02 汇总恰为 48 个不重复 commissions', seenCommissions.length === 48
  && new Set(seenCommissions).size === 48
  && JSON.stringify(seenCommissions.slice().sort()) === JSON.stringify(COMMISSION_IDS.slice().sort()));
check('B03 汇总逐字校验 288 个展示字段', displayFieldCount === 288, `actual=${displayFieldCount}`);

const catalogFailures = [];
for (const commissionId of COMMISSION_IDS) {
  const gameId = commissionId.slice(0, commissionId.lastIndexOf('.T'));
  const tier = expectedTier(commissionId);
  const actual = catalogIndex.get(commissionId);
  if (!actual || actual.gameId !== gameId || actual.tier !== tier) {
    catalogFailures.push(`${commissionId}: expected ${gameId}/T${tier}, actual=${actual
      ? `${actual.gameId}/T${actual.tier}` : 'missing'}`);
  }
}
check('B04 48 个真实 commissionId/gameId/tier 一一对应', catalogFailures.length === 0,
  catalogFailures.join('; '));

if (sourceOrigins && sourceCommissions) {
  const missingOrigins = GAME_IDS.filter((gameId) => !sourceOrigins.has(gameId));
  const missingCommissions = COMMISSION_IDS.filter((commissionId) => !sourceCommissions.has(commissionId));
  check('B05 开发包覆盖本组全部 origin/commission ID', missingOrigins.length === 0
    && missingCommissions.length === 0,
    `missingOrigins=${JSON.stringify(missingOrigins)} missingCommissions=${JSON.stringify(missingCommissions)}`);
}

console.log(`SUMMARY ${passed}/${total} passed; origins=${seenOrigins.length}; commissions=${seenCommissions.length}; fields=${displayFieldCount}; failures=${failures.length}`);
if (failures.length) {
  failures.forEach((failure) => console.error('FAIL DETAIL  ' + failure));
  process.exit(1);
}
process.exit(0);
