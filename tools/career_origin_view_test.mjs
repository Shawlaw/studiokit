#!/usr/bin/env node
/**
 * 0.24.5 B03：首次发现事实与首次接受来源的只读投影门禁。
 * 零依赖；只使用真实生涯内容，不写 state / flags / 奖励。
 * 运行：node tools/career_origin_view_test.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CAREER = path.join(ROOT, 'apps/arcade/career');
const CONTENT = path.join(CAREER, 'content');
const V = require(path.join(CAREER, 'profession-view.js'));
const S = require(path.join(CAREER, 'profession-state.js'));
const readJson = (name) => JSON.parse(fs.readFileSync(path.join(CONTENT, name), 'utf8'));
const registry = readJson('registry.json');
const commissions = readJson('commissions.json');
const clues = readJson('clues.json');
const worldWork = readJson('world-work.json');
const chapter = readJson('chapter-01.json');

const catalog = {
  games: registry.games,
  professions: registry.professions,
  commissions: commissions.commissions,
  clues: clues.clues,
  tools: [],
  worldWorkIds: worldWork.commissionIds,
  worldWork,
};
const A = { professionId: 'nature.miner', gameId: 'gold-miner' };
const B = { professionId: 'research.archivist', gameId: 'memory-flip' };
const C = { professionId: 'adventure.pilot', gameId: 'star-raid' };
const T1 = '2026-11-27T01:00:00.000Z';
const T2 = '2026-11-27T02:00:00.000Z';
const T3 = '2026-11-27T03:00:00.000Z';
const T4 = '2026-11-27T04:00:00.000Z';

let total = 0;
let passed = 0;
const failures = [];
function check(name, ok, detail) {
  total += 1;
  if (ok) passed += 1;
  else failures.push(name + ': ' + String(detail === undefined ? '' : detail));
}
function eq(name, actual, expected) {
  check(name, JSON.stringify(actual) === JSON.stringify(expected),
    'expected ' + JSON.stringify(expected) + ' got ' + JSON.stringify(actual));
}
function clone(value) { return JSON.parse(JSON.stringify(value)); }
function snapshot(value) { return JSON.stringify(value); }
function deepFreeze(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    Object.keys(value).forEach((key) => deepFreeze(value[key]));
  }
  return value;
}
function row(rows, key, id) {
  return rows.find((entry) => entry && entry[key] === id) || null;
}
function gameOf(professionId) {
  return catalog.games.find((game) => game.professions.includes(professionId));
}
function professionOf(professionId) {
  return row(catalog.professions, 'professionId', professionId);
}
function jobOf(professionId, tier = 1) {
  return catalog.commissions.find((entry) => entry.professionId === professionId
    && entry.commissionId.endsWith('.T' + tier)) || null;
}
function clueOf(gameId) {
  return row(catalog.clues, 'gameId', gameId);
}
function originOf(gameId) {
  return row(chapter.origins, 'gameId', gameId);
}
function contextFor(extra) {
  return Object.assign({
    surface: 'port',
    worldFlags: [],
    storyEvidence: [],
    clearedCommissions: [],
    activeRuns: [],
    history: [],
    walletKnown: true,
    availableIds: [],
    archived: false,
  }, extra || {});
}
function project(state, context) {
  return V.projectCareerView({ state, catalog, context: context || contextFor() });
}
function discover(state, professionId, gameId, at) {
  const result = S.recordGlimpsed(state, {
    catalog, professionId, gameId, clueId: clueOf(gameId).clueId, at,
  });
  if (!result.ok) throw new Error('discover fixture failed: ' + result.reason);
  return result.state;
}
function read(state, professionId, gameId, at) {
  const result = S.recordRead(state, {
    catalog, professionId, gameId, clueId: clueOf(gameId).clueId, at,
  });
  if (!result.ok) throw new Error('read fixture failed: ' + result.reason);
  return result.state;
}
function accept(state, professionId, gameId, at) {
  const result = S.acceptInvitation(state, { catalog, professionId, gameId, at });
  if (!result.ok) throw new Error('accept fixture failed: ' + result.reason);
  return result.state;
}
function acceptedState(professionId, gameId, at) {
  let state = S.initialState(at);
  state = discover(state, professionId, gameId, at);
  state = read(state, professionId, gameId, at);
  return accept(state, professionId, gameId, at);
}
function hiddenStringsFor(professionId, gameId) {
  const profession = professionOf(professionId);
  const game = gameOf(professionId);
  const clue = clueOf(gameId);
  const origin = originOf(gameId);
  return [
    professionId, profession.displayName, gameId, game.displayName, clue.clueId,
    jobOf(professionId, 1).commissionId, origin.opening, origin.c0Letter.from,
    origin.c0Letter.address,
  ];
}

/* OV-00 所有夹具都来自真实内容；key 不存在时失败，不用合成 ID 掩盖漂移。 */
{
  check('OV-00 real registry/content versions unchanged',
    registry.schemaVersion === 1 && registry.contentVersion === '0.18.0'
    && chapter.schemaVersion === 1 && chapter.contentVersion === '0.18.0');
  [A, B, C].forEach((entry) => {
    const game = row(registry.games, 'gameId', entry.gameId);
    const profession = row(registry.professions, 'professionId', entry.professionId);
    const clue = row(clues.clues, 'gameId', entry.gameId);
    const job = jobOf(entry.professionId);
    const origin = row(chapter.origins, 'gameId', entry.gameId);
    check('OV-00 real game key ' + entry.gameId, !!game && game.professions.includes(entry.professionId));
    check('OV-00 real profession key ' + entry.professionId, !!profession);
    check('OV-00 real clue key ' + entry.gameId, !!clue && clue.clueId === 'CL-' + entry.gameId);
    check('OV-00 real commission key ' + entry.professionId, !!job && job.gameId === entry.gameId);
    check('OV-00 real origin key ' + entry.gameId,
      !!origin && origin.professionId === entry.professionId && !!origin.c0Letter.body);
  });
  check('OV-00 real world-work keys exist', worldWork.commissionIds.every((id) =>
    !!row(commissions.commissions, 'commissionId', id)));
}

/* OV-01 先发现 A、后接受 B：发现事实保留，公开来源只是 B 的中性游戏事实。 */
{
  let state = S.initialState(T1);
  state = discover(state, A.professionId, A.gameId, T1);
  state = discover(state, B.professionId, B.gameId, T2);
  state = read(state, B.professionId, B.gameId, T2);
  state = accept(state, B.professionId, B.gameId, T3);
  eq('OV-01 firstSourceGame remains first discovery', state.firstSourceGame, A.gameId);
  eq('OV-01 firstDiscoveredGameId remains first discovery', state.firstDiscoveredGameId, A.gameId);
  eq('OV-01 acceptedOriginGameId records first acceptance', state.acceptedOriginGameId, B.gameId);
  eq('OV-01 A remains unaccepted', state.professionProgress[A.professionId].state, 'glimpsed');

  const context = contextFor({ availableIds: [jobOf(B.professionId).commissionId] });
  const before = { state: snapshot(state), catalog: snapshot(catalog), context: snapshot(context) };
  const view = project(state, context);
  eq('OV-01 public origin is neutral accepted game fact', view.originGameId, B.gameId);
  eq('OV-01 active profession is later acceptance', view.activeProfessionId, B.professionId);
  eq('OV-01 only accepted profession projected', view.professions.map((entry) => entry.professionId), [B.professionId]);
  check('OV-01 accepted available work projected', view.commissions.some((entry) =>
    entry.commissionId === jobOf(B.professionId).commissionId && entry.category === 'profession'), snapshot(view.commissions));
  check('OV-01 world work stays generic', view.commissions.filter((entry) => entry.worldWork)
    .every((entry) => entry.category === 'world' && !Object.prototype.hasOwnProperty.call(entry, 'professionId')));
  check('OV-01 unaccepted A has zero projection presence',
    hiddenStringsFor(A.professionId, A.gameId).every((text) => !snapshot(view).includes(text)),
    snapshot(view));
  check('OV-01 public origin never falls back to discovery',
    !Object.prototype.hasOwnProperty.call(view, 'firstSourceGame')
    && !Object.prototype.hasOwnProperty.call(view, 'firstDiscoveredGameId'));
  eq('OV-01 projection does not mutate state/catalog/context', {
    state: snapshot(state), catalog: snapshot(catalog), context: snapshot(context),
  }, before);
  eq('OV-01 projection does not write flags/rewards', {
    worldFlags: state.worldFlags,
    rewards: state.rewards,
    acceptedOriginGameId: state.acceptedOriginGameId,
    firstDiscoveredGameId: state.firstDiscoveredGameId,
  }, { worldFlags: undefined, rewards: undefined, acceptedOriginGameId: B.gameId, firstDiscoveredGameId: A.gameId });
}

/* OV-02 已接受 A 后再接受 B：身份来源不变，A 的 live run 仍是只读历史。 */
{
  let state = S.initialState(T1);
  state = discover(state, A.professionId, A.gameId, T1);
  state = read(state, A.professionId, A.gameId, T1);
  state = accept(state, A.professionId, A.gameId, T1);
  state = discover(state, B.professionId, B.gameId, T2);
  state = read(state, B.professionId, B.gameId, T2);
  state = accept(state, B.professionId, B.gameId, T3);
  const aRun = {
    commissionId: jobOf(A.professionId, 2).commissionId,
    runId: 'live-A-2', status: 'active', careerId: 'career-origin-test',
  };
  const context = contextFor({ activeRuns: [aRun], availableIds: [jobOf(B.professionId).commissionId] });
  const view = project(state, context);
  eq('OV-02 later acceptance cannot rewrite origin', state.acceptedOriginGameId, A.gameId);
  eq('OV-02 first discovery remains unchanged', state.firstDiscoveredGameId, A.gameId);
  eq('OV-02 public origin remains A', view.originGameId, A.gameId);
  eq('OV-02 active profession may switch to B', view.activeProfessionId, B.professionId);
  eq('OV-02 both accepted professions remain', view.professions.map((entry) => entry.professionId), [A.professionId, B.professionId].sort());
  const projectedRun = view.commissions.find((entry) => entry.commissionId === aRun.commissionId);
  check('OV-02 A live run not cancelled by B acceptance',
    !!projectedRun && projectedRun.historicalOnly === true && projectedRun.readOnly === true,
    snapshot(projectedRun));
  eq('OV-02 historical A run cannot become actionable', V.canAcceptCommission({
    state, catalog, context, commissionId: aRun.commissionId,
  }), { ok: false, reason: 'historical-only' });
  check('OV-02 B first work remains actionable', V.canAcceptCommission({
    state, catalog, context, commissionId: jobOf(B.professionId).commissionId,
  }).ok === true);
}

/* OV-03 旧档未知接受来源：既不猜首次发现，也不把未接受 A 映射成身份来源。 */
{
  const acceptedB = acceptedState(B.professionId, B.gameId, T1);
  const unknown = clone(acceptedB);
  unknown.firstSourceGame = null;
  unknown.firstDiscoveredGameId = null;
  unknown.acceptedOriginGameId = null;
  const unknownView = project(unknown);
  eq('OV-03 old save with unknown origin stays neutral', unknownView.originGameId, null);
  check('OV-03 unknown origin does not invent profession/source copy',
    !snapshot(unknownView).includes('firstSourceGame')
    && hiddenStringsFor(A.professionId, A.gameId).every((text) => !snapshot(unknownView).includes(text)),
    snapshot(unknownView));

  const discoveryOnly = clone(acceptedB);
  discoveryOnly.firstSourceGame = A.gameId;
  discoveryOnly.firstDiscoveredGameId = A.gameId;
  discoveryOnly.acceptedOriginGameId = null;
  const discoveryView = project(discoveryOnly);
  eq('OV-03 legacy firstSourceGame is not an acceptance fallback', discoveryView.originGameId, null);
  check('OV-03 discovery-only A does not leak through neutral projection',
    hiddenStringsFor(A.professionId, A.gameId).every((text) => !snapshot(discoveryView).includes(text)),
    snapshot(discoveryView));

  const inconsistent = clone(acceptedB);
  inconsistent.acceptedOriginGameId = A.gameId;
  eq('OV-03 imported origin mapped only to unaccepted A is withheld', project(inconsistent).originGameId, null);
  const missing = clone(acceptedB);
  missing.acceptedOriginGameId = 'removed-game';
  eq('OV-03 unknown content origin is withheld', project(missing).originGameId, null);
}

/* OV-04 未发现职业在所有公开面均无职业、任务、来源人物或文案泄漏。 */
{
  const state = S.initialState(T1);
  const surfaces = V.SURFACES;
  surfaces.forEach((surface) => {
    const context = contextFor({
      surface,
      availableIds: catalog.commissions.map((entry) => entry.commissionId),
      worldFlags: ['C1.signal_fragment', 'C2.research_complete', 'C3.truth_found', 'C4.city_power_restored'],
    });
    const view = project(state, context);
    eq('OV-04 undiscovered projection empty on ' + surface, {
      originGameId: view.originGameId,
      activeProfessionId: view.activeProfessionId,
      professions: view.professions,
      commissions: view.commissions,
      tools: view.tools,
    }, { originGameId: null, activeProfessionId: null, professions: [], commissions: [], tools: [] });
    check('OV-04 undiscovered C zero leakage on ' + surface,
      hiddenStringsFor(C.professionId, C.gameId).every((text) => !snapshot(view).includes(text)),
      snapshot(view));
  });
}

/* OV-05 冻结输入重复投影稳定；只读 gate 不因调用顺序或次数改变结果。 */
{
  const state = acceptedState(B.professionId, B.gameId, T1);
  const context = contextFor({ availableIds: [jobOf(B.professionId).commissionId] });
  const frozenCatalog = deepFreeze(clone(catalog));
  const before = snapshot({ state, catalog: frozenCatalog, context });
  const first = V.projectCareerView({ state, catalog: frozenCatalog, context });
  const second = V.projectCareerView({ state, catalog: frozenCatalog, context });
  eq('OV-05 repeated projection byte-stable', snapshot(first), snapshot(second));
  eq('OV-05 frozen inputs unchanged', snapshot({ state, catalog: frozenCatalog, context }), before);
  eq('OV-05 frozen API/schema compatibility', {
    schemaVersion: V.SCHEMA_VERSION,
    keys: Object.keys(first),
    storyKeys: Object.keys(first.story),
  }, {
    schemaVersion: 1,
    keys: ['schemaVersion', 'originGameId', 'activeProfessionId', 'professions', 'commissions', 'story', 'tools'],
    storyKeys: ['nextAction', 'messages', 'history'],
  });
}

const failed = failures.length;
console.log(passed + '/' + total + ' checks passed');
if (failed) {
  failures.forEach((item, index) => console.error('FAIL  ' + (index + 1) + '. ' + item));
  console.error('FAIL  career origin view test');
  process.exit(1);
}
console.log('PASS  career origin view test');
