#!/usr/bin/env node
/**
 * Arcade Career 0.24.5 B02 — endingRoute 只读终局路线门禁（L0/L1，零依赖）。
 *
 * 覆盖：三条终局各自「确认 → 开始 → 恢复 → 一次提交 → 尾声」；重复与并发拒绝；
 * 错误 approach / 错配 run；C4 未达不泄露未选正文；单职业可达且职业状态不变；
 * 不自动接受职业；content 与真实 endingId / commissionId / gameId 对齐；
 * attach 跨页恢复与既有 reducer 的 C5 唯一性、幂等、零经济写入。
 *
 * 只读取仓库真实内容并 require 真实 ending-reducer / commission-core；
 * DB 与 storage 是内存假实现，不启动 Chrome，不写仓库文件。
 * 运行：node tools/career_ending_route_test.mjs
 * 退出：0 全通过；1 断言失败；2 装配失败。
 */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const require = createRequire(import.meta.url);

const PATH = {
  reducer: path.join(ROOT, 'apps', 'arcade', 'career', 'ending-reducer.js'),
  commission: path.join(ROOT, 'apps', 'arcade', 'career', 'commission-core.js'),
  profession: path.join(ROOT, 'apps', 'arcade', 'career', 'profession-state.js'),
  combat: path.join(ROOT, 'apps', 'arcade', 'career', 'content', 'ending-combat.json'),
  research: path.join(ROOT, 'apps', 'arcade', 'career', 'content', 'ending-research.json'),
  rescue: path.join(ROOT, 'apps', 'arcade', 'career', 'content', 'ending-rescue.json'),
  campaign: path.join(ROOT, 'apps', 'arcade', 'career', 'content', 'campaign.json'),
  registry: path.join(ROOT, 'apps', 'arcade', 'career', 'content', 'registry.json'),
  clues: path.join(ROOT, 'apps', 'arcade', 'career', 'content', 'clues.json'),
};

const NOW = '2026-11-30T00:00:00.000Z';
const CAREER = 'career-w7-ending';
const C4 = 'C4.city_power_restored';
const C5 = 'C5.star_tower_resolved';
const ORDER = ['combat', 'research', 'rescue'];
const GAME = { combat: 'star-raid', research: 'merge-2048', rescue: 'road-rush' };
const EVENT = {
  combat: { kind: 'boss.defeated', payload: { theme: 'mothership' } },
  research: { kind: 'tile.created', payload: { value: 520 } },
  rescue: { kind: 'distance.reached', payload: { meters: 5200 } },
};
const ALL_FLAGS = ['C0.port_seen', 'C1.signal_fragment', 'C2.research_complete', 'C3.truth_found', C4];

let total = 0;
let passed = 0;
const failures = [];

function eq(actual, expected, label) {
  const a = JSON.stringify(actual);
  const b = JSON.stringify(expected);
  if (a !== b) throw new Error(`${label || 'eq'}: expected ${b} got ${a}`);
}
function ok(value, label) {
  if (!value) throw new Error(label || 'expected truthy');
}
function short(value) {
  const text = typeof value === 'string' ? value : JSON.stringify(value);
  return text && text.length > 180 ? `${text.slice(0, 180)}…` : text;
}
async function check(name, fn) {
  total += 1;
  try {
    const info = await fn();
    passed += 1;
    console.log(`PASS  ${name}${info ? ` — ${short(info)}` : ''}`);
  } catch (err) {
    const message = err && err.message ? err.message : String(err);
    failures.push(`${name}: ${message}`);
    console.log(`FAIL  ${name} — ${message}`);
  }
}
function clone(value) {
  return value === undefined ? undefined : JSON.parse(JSON.stringify(value));
}
function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

let Ending = null;
let Commission = null;
let Profession = null;
let Catalog = null;
let Campaign = null;
let Endings = null;
let Source = null;

function assemble() {
  Ending = require(PATH.reducer);
  Commission = require(PATH.commission);
  Profession = require(PATH.profession);
  Campaign = readJson(PATH.campaign);
  const endingFiles = { combat: PATH.combat, research: PATH.research, rescue: PATH.rescue };
  Endings = Object.fromEntries(ORDER.map((approach) => [approach, readJson(endingFiles[approach])]));
  const registry = readJson(PATH.registry);
  const clues = readJson(PATH.clues);
  Catalog = {
    games: registry.games,
    professions: registry.professions,
    commissions: [],
    clues: clues.clues,
    worldWorkIds: [],
  };
  Source = fs.readFileSync(PATH.reducer, 'utf8');
  ok(typeof Ending.createEndingReducer === 'function', '缺少 createEndingReducer');
  ok(typeof Ending.createEndingReducer({}).endingRoute === 'function', '缺少 endingRoute 导出');
  ok(ORDER.every((approach) => Endings[approach].commissionId === `ending.${approach}`), 'ending 文件 ID 异常');
}

function createStorage() {
  const map = new Map();
  return {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => map.set(key, String(value)),
    removeItem: (key) => map.delete(key),
  };
}

function createDb(options = {}) {
  const state = {
    careerId: CAREER,
    flags: clone(options.flags || ALL_FLAGS),
    quests: [],
    runs: {},
    claims: {},
    ledgers: [],
    calls: [],
    professions: clone(options.professionState || null),
  };
  const log = (name, payload) => state.calls.push({ name, payload: clone(payload) });
  const count = (name) => state.calls.filter((entry) => entry.name === name).length;
  const quests = () => clone(state.quests);
  const claims = () => clone(Object.values(state.claims));
  const runs = () => clone(Object.values(state.runs));
  const db = {
    state,
    count,
    quests,
    claims,
    runs,
    async getState(key) {
      log('getState', key);
      if (key === 'career') return { key: 'career', careerId: state.careerId, originGameId: null };
      if (key === 'discovery') return { key: 'discovery', value: state.professions };
      return null;
    },
    async getArchiveState() {
      return { ok: true, archived: false, careerId: state.careerId, archivedAt: null };
    },
    async getDiscoveryState() {
      return clone(state.professions);
    },
    async getProfile(careerId) {
      log('getProfile', careerId);
      return careerId === state.careerId
        ? { careerId, flags: state.flags.slice(), schemaVersion: 1, rulesetVersion: 1, capabilities: [] }
        : null;
    },
    async readQuestState(careerId) {
      log('readQuestState', careerId);
      const rows = quests().filter((row) => row.careerId === careerId);
      const byNode = {};
      rows.forEach((row) => { byNode[row.nodeId] = clone(row); });
      return { ok: true, careerId, quests: rows, byNode };
    },
    async putQuests(careerId, rows) {
      log('putQuests', { careerId, rows });
      (rows || []).forEach((row) => {
        state.quests = state.quests.filter((item) => !(item.careerId === careerId && item.nodeId === row.nodeId));
        state.quests.push(clone({ ...row, careerId }));
      });
      return { ok: true, count: rows.length };
    },
    async createRun(run) {
      log('createRun', run);
      if (!run || !run.runId) return { ok: false, reason: 'bad-run' };
      if (state.runs[run.runId]) return { ok: true, duplicate: true, run: clone(state.runs[run.runId]) };
      state.runs[run.runId] = clone({ ...run, createdAt: NOW, updatedAt: NOW });
      return { ok: true, duplicate: false, run: clone(state.runs[run.runId]) };
    },
    async getRun(runId) {
      log('getRun', runId);
      return state.runs[runId] ? clone(state.runs[runId]) : null;
    },
    async updateRun(runId, patch) {
      log('updateRun', { runId, patch });
      if (!state.runs[runId]) return { ok: false, reason: 'missing-run' };
      state.runs[runId] = clone({ ...state.runs[runId], ...patch, updatedAt: NOW });
      return { ok: true, run: clone(state.runs[runId]) };
    },
    async getClaim(runId) {
      log('getClaim', runId);
      return state.claims[runId] ? clone(state.claims[runId]) : null;
    },
    async readLedger(careerId) {
      return clone(state.ledgers.filter((row) => row.careerId === careerId));
    },
    async settleAndClaim(input) {
      log('settleAndClaim', input);
      const options = input || {};
      const run = state.runs[options.runId];
      if (!run || run.careerId !== options.careerId || run.nonce !== options.nonce) return { ok: false, reason: 'bad-run' };
      if (state.claims[options.runId]) return { ok: true, duplicate: true, receipt: clone(state.claims[options.runId]) };
      const plan = options.plan || {};
      const receipt = {
        receiptId: options.runId,
        careerId: options.careerId,
        commissionId: run.commissionId,
        credits: Math.max(0, Math.floor(Number(plan.credits) || 0)),
        items: clone(plan.items || {}),
        evidence: clone(plan.evidence || []),
        flags: clone(plan.flags || []),
        txIds: [],
        claimedAt: NOW,
        contentVersion: options.contentVersion || '0.18.0',
      };
      state.claims[options.runId] = clone(receipt);
      state.runs[options.runId] = { ...state.runs[options.runId], status: 'claimed', claimedAt: NOW };
      state.quests = state.quests.filter((row) => !(row.careerId === options.careerId && row.nodeId === run.commissionId));
      state.quests.push({
        careerId: options.careerId,
        nodeId: run.commissionId,
        kind: 'commission',
        status: 'cleared',
        flags: receipt.flags.slice(),
        clearedAt: NOW,
      });
      return { ok: true, duplicate: false, receipt: clone(receipt) };
    },
    addRun(run) {
      state.runs[run.runId] = clone({ ...run, createdAt: NOW, updatedAt: NOW });
      return clone(state.runs[run.runId]);
    },
    addQuest(row) {
      state.quests.push(clone({ ...row, careerId: CAREER }));
    },
    markReady(runId) {
      if (state.runs[runId]) {
        state.runs[runId].status = 'ready-to-submit';
        state.runs[runId].objectiveMet = true;
      }
    },
  };
  return db;
}

function configure(db) {
  const reducer = Ending.createEndingReducer({ db, storage: createStorage(), now: () => NOW });
  const config = reducer.configure({
    endings: ORDER.map((approach) => clone(Endings[approach])),
    campaign: clone(Campaign),
    db,
  });
  ok(config.ok === true, `configure 失败: ${short(config.errors)}`);
  return reducer;
}

function scenario(options = {}) {
  const db = createDb(options);
  const reducer = configure(db);
  return { db, reducer };
}

function snapshot(db, approach, extra = {}) {
  return {
    careerId: CAREER,
    approach,
    confirmed: true,
    returnTo: { careerPanel: 'town' },
    quests: db.quests(),
    profile: { flags: db.state.flags.slice() },
    claims: db.claims(),
    continuations: { ok: true, careerId: CAREER, runs: db.runs() },
    ...extra,
  };
}

function recordWin(reducer, ticketId, approach) {
  const event = EVENT[approach];
  return reducer.recordEvent(ticketId, {
    kind: event.kind,
    payload: clone(event.payload),
    sourceMode: 'commission',
    seq: 1,
    at: NOW,
  });
}

function acceptedState(professionIds) {
  let state = Profession.initialState(NOW);
  const registry = Catalog;
  professionIds.forEach((professionId, index) => {
    const game = registry.games.find((row) => row.professions && row.professions.includes(professionId));
    ok(!!game && !!game.clueRef, `fixture 缺少真实职业映射: ${professionId}`);
    const clueId = game.clueRef;
    const at = new Date(Date.parse(NOW) + index * 60000).toISOString();
    for (const [label, apply] of [
      ['glimpsed', () => Profession.recordGlimpsed(state, { professionId, gameId: game.gameId, clueId, catalog: registry, at })],
      ['read', () => Profession.recordRead(state, { professionId, gameId: game.gameId, clueId, catalog: registry, at })],
      ['accepted', () => Profession.acceptInvitation(state, { professionId, gameId: game.gameId, clueId, catalog: registry, at })],
    ]) {
      const result = apply();
      ok(result.ok === true, `fixture ${label} 失败: ${short(result)}`);
      state = result.state;
    }
  });
  return state;
}

async function main() {
  let source;
  try {
    assemble();
    source = Source.replace(/\/\*[\s\S]*?\*\//g, '');
  } catch (err) {
    console.error(`FAIL  装配失败: ${err && err.stack ? err.stack : err}`);
    console.error('\n0/0 checks passed（装配未完成）');
    return 2;
  }

  await check('A1 三终局确认前只给 confirmation-required 与 return，不展示正文', () => {
    const { db, reducer } = scenario();
    ORDER.forEach((approach) => {
      const input = snapshot(db, approach, { confirmed: false });
      const before = clone(input);
      const result = reducer.endingRoute(input);
      eq(result.ok, true, `${approach} projection ok`);
      eq(result.routes.length, 3, '三条显式 route');
      const route = result.routes.find((row) => row.approach === approach);
      eq(route.start.status, 'confirmation-required', `${approach} start 确认前`);
      eq(route.start.available, false, '未确认不可开始');
      eq(route.start.requiredIds, ['careerId', 'endingId'], 'start 不强制 commissionId');
      ok(route.start.requiredIds.includes('commissionId') === false, 'requiredIds 无 commissionId');
      eq(route.return.status, 'available', '确认前可返回');
      eq(route.return.abandonRequired, false, '返回不放弃');
      eq(route.title, Endings[approach].title, 'C4 已达可展示候选标题用于确认');
      eq(route.summary, Endings[approach].summary, 'C4 已达可展示候选摘要用于确认');
      eq(route.epilogue.status, 'locked', '尾声锁定');
      ok(!Object.hasOwn(route.epilogue, 'text'), '无尾声正文');
      eq(result.action.kind, 'no-action', '未确认无业务动作');
      eq(result.action.reason, 'confirmation-required', '原因');
      eq(result.action.recovery.kind, 'confirm-ending', '恢复为明确确认');
      eq(input, before, '输入未被修改');
      eq(result.effects.writes, false, '无写入');
    });
    return '3 × 确认/返回';
  });

  await check('A2 C4 未达：三路全锁，合法替代为空，仅返回；既有 startEnding 仍拒绝', async () => {
    const { db, reducer } = scenario({ flags: ['C0.port_seen'] });
    const input = snapshot(db, 'combat');
    const result = reducer.endingRoute(input);
    eq(result.c4, false, 'c4=false');
    eq(result.routes.map((row) => row.start.status), ['locked', 'locked', 'locked'], '三路锁定');
    eq(result.legalAlternatives, [], '未达 C4 无其它合法终局');
    eq(result.returnAction.available, true, '只给返回');
    result.routes.forEach((route) => {
      eq(route.title, null, `${route.approach} 不展示标题`);
      eq(route.summary, null, `${route.approach} 不展示正文`);
      eq(route.epilogue.status, 'locked', `${route.approach} 尾声锁定`);
      eq(route.prerequisites.missingFlags, [C4], '缺少真实 C4');
      eq(route.cost, { credits: 0, items: {}, repeatSalaryCredits: 0 }, '零成本');
    });
    ok(!JSON.stringify(result).includes(Campaign.epilogue.combat), '未选结局正文零泄漏');
    const started = await reducer.startEnding({ approach: 'combat', careerId: CAREER });
    eq(started.reason, 'locked', '写路径仍 locked');
    eq(db.count('createRun'), 0, '零建 run');
    return 'locked + return only';
  });

  await check('A3 C4 事实不接受 c4:true / available:true 提示，也不认未清 quest flag', () => {
    const { db, reducer } = scenario({ flags: ['C0.port_seen'] });
    const hinted = snapshot(db, 'combat', { c4: true, availableIds: ['ending.combat'], available: true });
    eq(reducer.endingRoute(hinted).routes[0].start.status, 'locked', '提示不能伪造 C4');
    db.addQuest({ nodeId: 'story:' + C4, status: 'issued', flags: [C4] });
    const uncleared = snapshot(db, 'combat');
    eq(reducer.endingRoute(uncleared).routes[0].start.status, 'locked', '未清 quest 不算事实');
    return 'fail closed';
  });

  for (const approach of ORDER) {
    await check(`B-${approach} ${approach}: 确认 → 开始 → 恢复 → ready → 一次提交 → 尾声`, async () => {
      const { db, reducer } = scenario();
      const confirmedSnapshot = snapshot(db, approach, { confirmed: true });
      const confirmed = reducer.endingRoute(confirmedSnapshot);
      eq(confirmed.routes.find((row) => row.approach === approach).start.status, 'available', '确认后允许开始');
      const started = await reducer.startEnding({ approach, careerId: CAREER });
      eq(started.ok, true, `${approach} start`);
      const startedRoute = reducer.endingRoute(snapshot(db, approach, { confirmed: true }));
      eq(startedRoute.approach, approach, 'approach');
      eq(startedRoute.endingId, `ending.${approach}`, 'endingId');
      eq(startedRoute.gameId, GAME[approach], 'gameId');
      eq(startedRoute.runId, started.ticketId, 'runId 来自真实 run');
      eq(startedRoute.ticketId, started.ticketId, 'ticketId 来自真实 run');
      eq(startedRoute.state, 'active', '在途状态');
      eq(startedRoute.action.kind, 'ending-resume', '恢复动作');
      eq(startedRoute.routes.find((row) => row.approach === approach).start.status, 'already-started', '重复开始被拒');
      eq(startedRoute.action.requiredIds, ['careerId', 'endingId', 'runId', 'ticketId'], '恢复 required ids');

      recordWin(reducer, started.ticketId, approach);
      db.markReady(started.ticketId);
      const ready = reducer.endingRoute(snapshot(db, approach));
      eq(ready.state, 'ready-to-submit', '真实 run 达标');
      eq(ready.action.kind, 'ending-submit', '一次提交');
      eq(ready.action.requiredIds, ['careerId', 'endingId', 'runId', 'ticketId'], '提交 required ids');

      const before = db.count('settleAndClaim');
      const first = await reducer.settleEnding({ ticketId: started.ticketId });
      eq(first.ok, true, '首次提交成功');
      eq(db.count('settleAndClaim'), before + 1, '只结算一次');
      const after = reducer.endingRoute(snapshot(db, approach));
      eq(after.resolved, true, '结局已解析');
      eq(after.resolvedApproach, approach, '正确 approach');
      eq(after.state, 'complete', '完成状态');
      eq(after.receiptId, started.ticketId, '真实收据 id');
      eq(after.action.kind, 'receipt', '完成后只看收据');
      const route = after.routes.find((row) => row.approach === approach);
      eq(route.submit.status, 'already-submitted', '不可二次提交');
      eq(route.receipt.status, 'available', '收据可达');
      eq(route.epilogue.status, 'available', '尾声可达');
      eq(route.epilogue.text, Campaign.epilogue[approach], '尾声来自 campaign');
      after.routes.filter((row) => row.approach !== approach).forEach((other) => {
        eq(other.start.status, 'already-resolved', '其它终局不可再选');
        eq(other.epilogue.status, 'locked', '未选尾声仍锁');
        ok(!Object.hasOwn(other.epilogue, 'text'), '未选尾声无正文');
      });
      const again = await reducer.settleEnding({ ticketId: started.ticketId });
      eq(again.ok, true, '重复结算结构化返回原收据');
      eq(again.duplicate, true, 'duplicate');
      eq(db.count('settleAndClaim'), before + 1, '重复结算零新增交易');
      eq(db.state.quests.filter((row) => row.nodeId === `story:${C5}`).length, 1, 'C5 旗标唯一');
      eq(db.state.ledgers.length, 0, '零经济流水');
      return `${approach} lifecycle`;
    });
  }

  await check('C1 错误 approach / 未知 endingId / 错配凭据全部 fail closed', () => {
    const { db, reducer } = scenario();
    eq(reducer.endingRoute(snapshot(db, 'stealth')).reason, 'unknown-approach', '未知 approach');
    eq(reducer.endingRoute(snapshot(db, 'combat', { endingId: 'ending.stealth' })).reason, 'unknown-ending', '未知 endingId');
    eq(reducer.endingRoute(snapshot(db, 'combat', { commissionId: 'pendulum-tower.T1' })).reason, 'not-an-ending', '普通委托不是终局');
    eq(reducer.endingRoute(snapshot(db, 'combat', { approach: 'research', endingId: 'ending.combat' })).reason, 'ending-mismatch', '显式 approach 与 ID 错配');
    const badRun = db.addRun({
      runId: 'commission-bad-run',
      ticketId: 'commission-bad-run',
      careerId: CAREER,
      commissionId: 'ending.research',
      gameId: GAME.combat,
      mode: 'commission',
      status: 'active',
      nonce: 'n'.repeat(32),
    });
    const wrong = reducer.endingRoute(snapshot(db, 'research', {
      continuations: { ok: true, careerId: CAREER, runs: [badRun] },
      ticketId: 'commission-bad-run',
    }));
    eq(wrong.reason, 'game-mismatch', 'run.gameId 与注册终局错配');
    eq(wrong.routes.length, 0, '错配不返回可操作路线');
    const otherCareer = reducer.endingRoute(snapshot(db, 'combat', {
      careerId: 'career-other',
      continuations: { ok: true, careerId: CAREER, runs: [] },
    }));
    eq(otherCareer.reason, 'career-mismatch', '跨生涯投影不可混用');
    return '6 类拒绝';
  });

  await check('C2 并发/重复在途 run 拒绝，不产生第二个可提交动作', () => {
    const { db, reducer } = scenario();
    db.addRun({
      runId: 'ending-run-combat', ticketId: 'ending-run-combat', careerId: CAREER,
      commissionId: 'ending.combat', gameId: GAME.combat, mode: 'commission', status: 'active', nonce: 'a'.repeat(32),
    });
    db.addRun({
      runId: 'ending-run-rescue', ticketId: 'ending-run-rescue', careerId: CAREER,
      commissionId: 'ending.rescue', gameId: GAME.rescue, mode: 'commission', status: 'issued', nonce: 'b'.repeat(32),
    });
    const result = reducer.endingRoute(snapshot(db, 'combat'));
    eq(result.reason, 'conflicting-runs', '并发被拒');
    eq(result.action.kind, 'no-action', '无可继续动作');
    eq(result.routes.length, 0, '零可操作路线');
    const busy = snapshot(db, 'combat', {
      continuations: { ok: true, careerId: CAREER, runs: [db.runs().find((row) => row.runId === 'ending-run-combat')] },
    });
    const route = reducer.endingRoute(busy);
    eq(route.state, 'active', '单在途可恢复');
    eq(route.routes.find((row) => row.approach === 'research').start.status, 'occupied', '其它终局 occupied');
    return 'conflicting-runs + occupied';
  });

  await check('D1 单职业合法接受后三终局仍可达，职业状态与 activeProfession 不被改动', async () => {
    const professionState = acceptedState(['engineering.structural']);
    const frozen = clone(professionState);
    const { db, reducer } = scenario({ professionState });
    for (const approach of ORDER) {
      const input = snapshot(db, approach, { professionState, acceptedProfessionIds: ['engineering.structural'] });
      const result = reducer.endingRoute(input);
      eq(result.routes.length, 3, `${approach} 三路线显式`);
      eq(result.routes.find((row) => row.approach === approach).start.status, 'available', `${approach} 确认后可达`);
      eq(result.effects.acceptsProfession, false, '不自动接受职业');
      eq(result.effects.switchesProfession, false, '不自动切换职业');
      eq(input.professionState, frozen, '输入职业快照未被修改');
      ok(!JSON.stringify(result).includes('professionId'), '路线不注入职业 ID');
      eq(professionState, frozen, '外部职业状态未变');
    }
    const first = await reducer.startEnding({ approach: 'combat', careerId: CAREER });
    eq(first.ok, true, '单职业可开始终局');
    eq(db.state.professions, frozen, 'startEnding 后职业状态仍不变');
    return '1 accepted profession';
  });

  await check('D2 attach 跨页恢复后仍未自动接受职业且路线可提交', async () => {
    const professionState = acceptedState(['research.lattice']);
    const frozen = clone(professionState);
    const { db, reducer } = scenario({ professionState });
    const started = await reducer.startEnding({ approach: 'research', careerId: CAREER });
    eq(started.ok, true, '原页 start');
    const run = await db.getRun(started.ticketId);
    const reloaded = configure(db);
    eq(reloaded.attach({
      ticketId: started.ticketId,
      ticket: { ticketId: started.ticketId, runId: started.ticketId, commissionId: 'ending.research', gameId: GAME.research, careerId: CAREER, mode: 'commission' },
      run,
    }), true, 'attach 成功');
    const route = reloaded.endingRoute(snapshot(db, 'research', { professionState }));
    eq(route.action.kind, 'ending-resume', 'attach 后从真实 run 恢复');
    eq(route.runId, started.ticketId, '恢复同一票');
    eq(route.effects.acceptsProfession, false, 'attach 不自动接受');
    recordWin(reloaded, started.ticketId, 'research');
    db.markReady(started.ticketId);
    eq(reloaded.endingRoute(snapshot(db, 'research', { professionState })).action.kind, 'ending-submit', '可一次提交');
    const settled = await reloaded.settleEnding({ ticketId: started.ticketId });
    eq(settled.ok, true, 'attach 后提交成功');
    eq(db.state.professions, frozen, '全程职业状态未变');
    return 'attach + profession unchanged';
  });

  await check('E1 三份 ending 与 campaign 的真实 ID / gameId / 成本 / 尾声对齐', () => {
    const { db, reducer } = scenario();
    ORDER.forEach((approach) => {
      const content = Endings[approach];
      const input = snapshot(db, approach);
      input.quests = [{ nodeId: `ending.${approach}`, kind: 'ending', status: 'cleared', approach, resolved: true, flags: [C5, `ending.${approach}`], careerId: CAREER }];
      const result = reducer.endingRoute(input);
      const route = result.routes.find((row) => row.approach === approach);
      eq(result.endingId, content.commissionId, `${approach} endingId`);
      eq(result.commissionId, content.commissionId, `${approach} commissionId`);
      eq(route.gameId, content.gameId, `${approach} gameId`);
      eq(route.gameId, GAME[approach], `${approach} gameId 映射`);
      eq(route.cost, { credits: 0, items: {}, repeatSalaryCredits: 0 }, `${approach} 零成本`);
      eq(route.title, content.title, `${approach} 标题来自真实内容`);
      eq(route.epilogue.text, Campaign.epilogue[approach], `${approach} 尾声来自 campaign`);
      ok(Campaign.endings.some((row) => row.approach === approach && row.flags.includes(content.commissionId)), 'campaign flags 对齐');
      eq(content.repeatSalaryCredits, 0, '内容零重复工资');
      eq(content.flags.slice().sort(), [C5, `ending.${approach}`].sort(), '内容旗标对齐');
    });
    return '3 routes aligned';
  });

  await check('E2 未配置 / 未达 C4 时浏览器与 Node 导出一致，API 加性兼容', () => {
    eq(typeof Ending.endingRoute, 'function', '单例 endingRoute');
    ['configure', 'startEnding', 'settleEnding', 'abandonEnding', 'attach', 'recordEvent', 'endingOf', 'epilogueFor', 'canStart', 'listEndings'].forEach((name) => {
      eq(typeof Ending[name], 'function', `既有 API ${name} 保留`);
    });
    const fresh = Ending.createEndingReducer({});
    eq(fresh.endingRoute({ approach: 'combat', careerId: CAREER }).reason, 'not-configured', '未配置结构化');
    eq(fresh.endingRoute({ approach: 'combat', careerId: CAREER }).returnAction.kind, 'return-to', '未配置仍可返回');
    const sandbox = { window: {}, console };
    vm.createContext(sandbox);
    vm.runInContext(Source, sandbox, { filename: 'ending-reducer.js' });
    ok(typeof sandbox.window.ArcadeCareerEnding.endingRoute === 'function', '浏览器 UMD 导出');
    ok(sandbox.window.ArcadeCareer.ending === sandbox.window.ArcadeCareerEnding, '命名空间镜像未变');
    return 'additive export';
  });

  await check('F1 静态边界：endingRoute 无 DOM/网络/存储/时钟/随机数', () => {
    [/\bdocument\b/, /\bfetch\s*\(/, /XMLHttpRequest/, /localStorage/, /sessionStorage/, /indexedDB/, /Math\.random/]
      .forEach((pattern) => ok(!pattern.test(source), `禁止片段 ${pattern}`));
    ok(Source.includes('function endingRoute(input)'), 'endingRoute 实现存在');
    ok(Source.indexOf('endingRoute: endingRoute,') > 0, 'endingRoute 加性导出');
    return 'static boundary';
  });

  const failed = failures.length;
  console.log('');
  if (failed === 0) {
    console.log(`PASS: ${passed}/${total} checks passed`);
    return 0;
  }
  console.log(`FAIL: ${passed}/${total} checks passed`);
  failures.forEach((item, index) => console.log(`  ${index + 1}. ${item}`));
  return 1;
}

main()
  .then((code) => process.exit(code))
  .catch((err) => {
    console.error(`FAIL  ${err && err.stack ? err.stack : err}`);
    console.error('\n0/0 checks passed（装配未完成）');
    process.exit(2);
  });
