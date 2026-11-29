import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = fileURLToPath(new URL('../', import.meta.url));
const sourceInput = resolve(
  repoRoot,
  process.argv[2]
    || process.env.CAREER_STORY_SOURCE_ROOT
    || '../Arcade-Career-Next/story',
);
const storyRoot = basename(sourceInput) === 'story'
  ? sourceInput
  : join(sourceInput, 'story');
const contentRoot = join(repoRoot, 'apps/arcade/career/content');
const groups = [
  ['memory-flip', 'merge-2048', 'blackjack', 'gomoku'],
  ['solitaire', 'snowbells', 'brick-breaker', 'gravity-flip'],
];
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

function pick(source, fields) {
  return Object.fromEntries(fields.map((field) => [field, source[field]]));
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

const sourceProfessions = readJson(join(storyRoot, 'professions.json'));
const sourceCommissions = readJson(join(storyRoot, 'commissions.json'));
const actualRegistry = readJson(join(contentRoot, 'registry.json'));
const actualCommissions = readJson(join(contentRoot, 'commissions.json'));

assert.equal(sourceProfessions.draftVersion, '0.25.0');
assert.equal(sourceCommissions.draftVersion, '0.25.0');
const sourceProfessionById = indexUnique(sourceProfessions.items, 'gameId', 16);
const sourceCommissionById = indexUnique(sourceCommissions.items, 'commissionId', 96);
const actualGameById = indexUnique(actualRegistry.games, 'gameId', 16);
const actualCommissionById = indexUnique(actualCommissions.commissions, 'commissionId', 96);
const allowedIds = new Set([...actualGameById.keys(), ...actualCommissionById.keys()]);

let originCount = 0;
let commissionCount = 0;
let exactFieldCount = 0;
const importedCommissionIds = new Set();

for (const [groupIndex, gameIds] of groups.entries()) {
  const groupNumber = groupIndex + 1;
  const groupPath = join(contentRoot, `story-professions-${groupNumber}.json`);
  const imported = readJson(groupPath);
  assert.deepEqual(Object.keys(imported), ['draftVersion', 'professions', 'commissions']);
  assert.equal(imported.draftVersion, '0.25.0');
  assert.deepEqual(Object.keys(imported.professions), gameIds, `组 ${groupNumber} origins 必须精确且有序`);
  assert.equal(Object.keys(imported.professions).length, 4);

  const expectedCommissionIds = gameIds.flatMap((gameId) =>
    Array.from({ length: 6 }, (_, tierIndex) => `${gameId}.T${tierIndex + 1}`));
  assert.deepEqual(Object.keys(imported.commissions), expectedCommissionIds,
    `组 ${groupNumber} commissions 必须为各游戏 T1–T6 且有序`);
  assert.equal(Object.keys(imported.commissions).length, 24);

  for (const gameId of gameIds) {
    const location = `story-professions-${groupNumber}.professions.${gameId}`;
    const sourceProfession = sourceProfessionById.get(gameId);
    assert.ok(sourceProfession, `${gameId} 缺少源 profession`);
    assert.ok(actualGameById.has(gameId), `${gameId} 不在真实游戏目录中`);
    const importedProfession = imported.professions[gameId];
    const expectedProfession = pick(sourceProfession, professionFields);
    assert.deepEqual(importedProfession, expectedProfession, `${location} 必须逐字一致`);
    assert.deepEqual(Object.keys(importedProfession), professionFields, `${location} 含新增或缺失字段`);
    assert.equal(importedProfession.firstWorkId, `${gameId}.T1`);
    assert.ok(allowedIds.has(importedProfession.firstWorkId), `${location}.firstWorkId 不是真实 ID`);
    assertNoInternalToken(importedProfession, location);
    originCount += 1;
    exactFieldCount += professionFields.length;

    for (let tier = 1; tier <= 6; tier += 1) {
      const commissionId = `${gameId}.T${tier}`;
      const commissionLocation = `story-professions-${groupNumber}.commissions.${commissionId}`;
      const sourceCommission = sourceCommissionById.get(commissionId);
      const actualCommission = actualCommissionById.get(commissionId);
      assert.ok(sourceCommission, `${commissionId} 缺少源 commission`);
      assert.ok(actualCommission, `${commissionId} 不在真实委托目录中`);
      assert.equal(sourceCommission.gameId, gameId, `${commissionId} 源 gameId 不匹配`);
      assert.equal(actualCommission.gameId, gameId, `${commissionId} 真实 gameId 不匹配`);
      assert.equal(sourceCommission.tier, tier, `${commissionId} 源 tier 不匹配`);
      assert.equal(actualCommission.tier, tier, `${commissionId} 真实 tier 不匹配`);
      assert.ok(!importedCommissionIds.has(commissionId), `${commissionId} 重复导入`);
      importedCommissionIds.add(commissionId);

      const importedCommission = imported.commissions[commissionId];
      const expectedCommission = pick(sourceCommission, commissionFields);
      assert.deepEqual(importedCommission, expectedCommission, `${commissionLocation} 必须逐字一致`);
      assert.deepEqual(Object.keys(importedCommission), commissionFields,
        `${commissionLocation} 含新增或缺失字段`);
      assertNoInternalToken(importedCommission, commissionLocation);
      commissionCount += 1;
      exactFieldCount += commissionFields.length;
    }
  }
}

assert.equal(originCount, 8);
assert.equal(commissionCount, 48);
assert.equal(importedCommissionIds.size, 48);
assert.equal(exactFieldCount, 8 * professionFields.length + 48 * commissionFields.length);

for (const commissionId of importedCommissionIds) {
  assert.ok(allowedIds.has(commissionId), `新增未知 commission ID：${commissionId}`);
}

console.log(
  `PASS career_story_copy_a_test: origins=${originCount} commissions=${commissionCount} `
  + `exactFields=${exactFieldCount} internalTokens=0 unknownIds=0`,
);
