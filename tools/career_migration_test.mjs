#!/usr/bin/env node
/**
 * Arcade 0.24.6 C01 — pure legacy snapshot migration gate (L0/L1).
 * Zero dependencies: Node built-ins only; no browser, DB, server, clock, or network.
 * Run: node tools/career_migration_test.mjs
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const FILE = path.join(ROOT, 'apps', 'arcade', 'career', 'migration.js');
const SOURCE = fs.readFileSync(FILE, 'utf8');
const MIGRATION = require(FILE);
const FORMAT = 'studiokit-arcade-career';
const STORES = ['profiles', 'state', 'discovery', 'runs', 'claims', 'ledgers', 'balances', 'inventory', 'equipment', 'quests', 'migrations'];
const T0 = '2026-11-20T00:00:00.000Z';
const T1 = '2026-11-21T00:00:00.000Z';
const T2 = '2026-11-22T00:00:00.000Z';
const CAREER = 'career-real-001';
const P1 = 'nature.miner';
const P2 = 'research.archivist';
const G1 = 'gold-miner';
const G2 = 'memory-flip';
const C1 = 'gold-miner.T1';
const C2 = 'memory-flip.T1';

const results = [];
function check(name, fn) {
  try {
    fn();
    results.push({ name, ok: true });
    console.log('PASS  ' + name);
  } catch (err) {
    results.push({ name, ok: false, error: err });
    console.log('FAIL  ' + name + ' — ' + (err && err.message ? err.message : String(err)));
  }
}
function clone(value) {
  return value === undefined ? undefined : JSON.parse(JSON.stringify(value));
}
function same(a, b) {
  assert.deepEqual(a, b);
}
function codes(plan) {
  return plan.reasons.map((row) => row.code);
}
function discovery(snapshot) {
  return snapshot.state.find((row) => row.key === 'discovery');
}
function extension(snapshot) {
  return discovery(snapshot).value;
}
function reasonHas(plan, code) {
  assert.ok(codes(plan).includes(code), 'missing reason ' + code + ': ' + JSON.stringify(plan.reasons));
}
function assertOnlyDiscoveryWrite(plan) {
  assert.equal(plan.writes.length, 1);
  assert.equal(plan.writes[0].store, 'state');
  assert.equal(plan.writes[0].key, 'discovery');
  assert.equal(plan.writes[0].row.key, 'discovery');
}
function assertStoresExceptDiscovery(before, after) {
  for (const name of STORES.filter((entry) => entry !== 'state')) same(after[name], before[name], name + ' changed');
  same(after.state.filter((row) => row.key !== 'discovery'), before.state.filter((row) => row.key !== 'discovery'), 'non-discovery state changed');
}
function assertTwice(snapshot, plan) {
  const first = MIGRATION.apply(snapshot, plan);
  const second = MIGRATION.apply(first, plan);
  same(second, first, 'second apply differs');
  assert.notStrictEqual(first, snapshot, 'apply returned input reference');
  assertStoresExceptDiscovery(snapshot, first);
  return first;
}

const CATALOG = {
  games: [
    { gameId: G1, professions: [P1] },
    { gameId: G2, professions: [P2] },
  ],
  professions: [{ professionId: P1 }, { professionId: P2 }],
  clues: [
    { clueId: 'CL-gold-real', gameId: G1, professionId: P1 },
    { clueId: 'CL-memory-real', gameId: G2, professionId: P2 },
  ],
  commissions: [
    { commissionId: C1, gameId: G1, professionId: P1 },
    { commissionId: C2, gameId: G2, professionId: P2 },
    { commissionId: 'ending.research', gameId: G2, professionId: P2 },
  ],
};

function profile(extra = {}) {
  return Object.assign({
    careerId: CAREER,
    schemaVersion: 1,
    originGameId: null,
    createdAt: T0,
    updatedAt: T0,
    capabilities: [],
    flags: [],
    evidence: [],
    settings: {},
  }, extra);
}
function stateValue(extra = {}) {
  return Object.assign({
    stage: 'DORMANT',
    firstSourceGame: null,
    firstClueId: null,
    hintsEnabled: true,
    portSeenAt: null,
    careerSignedAt: null,
    explorerAt: null,
    clues: {},
    runs: {},
  }, extra);
}
function fixture(options = {}) {
  const withProfile = options.profile !== false;
  const withPointer = options.pointer !== false;
  const value = options.value || stateValue();
  const out = {
    format: FORMAT,
    careerSchemaVersion: 1,
    contentVersion: '0.18.0',
    rulesetVersion: 1,
    exportedAt: T2,
    profiles: withProfile ? [options.profileRow || profile()] : [],
    state: [{ key: 'discovery', schemaVersion: 1, updatedAt: options.rowUpdatedAt === undefined ? T0 : options.rowUpdatedAt, value }],
    discovery: [],
    runs: [],
    claims: [],
    ledgers: [],
    balances: withProfile ? [{ careerId: CAREER, credits: 80, revision: 0, createdAt: T0, updatedAt: T0 }] : [],
    inventory: [],
    equipment: [],
    quests: [],
    migrations: [],
  };
  if (withPointer) out.state.push({ key: 'career', schemaVersion: 1, updatedAt: T0, value: { careerId: CAREER, originGameId: null, createdAt: T0 } });
  for (const name of ['discovery', 'runs', 'claims', 'ledgers', 'balances', 'inventory', 'equipment', 'quests', 'migrations']) {
    if (options[name]) out[name] = clone(options[name]);
  }
  if (options.unknownTopLevel) out.note = options.unknownTopLevel;
  return out;
}
function planOf(snapshot, catalog = CATALOG) {
  return MIGRATION.plan({ snapshot, catalog });
}

check('M01 CommonJS API is frozen and exposes only plan/apply', () => {
  same(Object.keys(MIGRATION).sort(), ['apply', 'plan']);
  assert.ok(Object.isFrozen(MIGRATION));
  assert.equal(typeof MIGRATION.plan, 'function');
  assert.equal(typeof MIGRATION.apply, 'function');
});

check('M02 Browser UMD mounts window.ArcadeCareer.migration without module', () => {
  const sandbox = { JSON, Object, Array, Number, Date, String, Math };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(SOURCE, sandbox, { filename: 'migration.js' });
  assert.equal(typeof sandbox.window.ArcadeCareer.migration.plan, 'function');
  assert.equal(typeof sandbox.window.ArcadeCareer.migration.apply, 'function');
  assert.equal(sandbox.ArcadeCareer, sandbox.window.ArcadeCareer);
});

check('M03 未发现：加性 profession v1，不建身份/不猜起源/不写奖励', () => {
  const snapshot = fixture();
  const before = clone(snapshot);
  const plan = planOf(snapshot);
  assertOnlyDiscoveryWrite(plan);
  reasonHas(plan, 'not-discovered');
  const after = assertTwice(snapshot, plan);
  const value = extension(after);
  assert.equal(value.professionVersion, 1);
  same(value.professionProgress, {});
  assert.equal(value.acceptedOriginGameId, null);
  assert.equal(value.activeProfessionId, null);
  assert.equal(value.stage, 'DORMANT');
  same(snapshot, before, 'plan/apply mutated input');
  same(MIGRATION.plan({ snapshot: after, catalog: CATALOG }).writes, []);
});

check('M04 已读：只恢复 read，不把线索当成接受', () => {
  const fact = { clueId: 'CL-gold-real', sourceGame: G1, seenAt: T0, openedAt: T1, dismissed: false };
  const snapshot = fixture({
    profile: false,
    pointer: false,
    value: stateValue({ stage: 'CURIOUS', firstSourceGame: G1, firstClueId: fact.clueId, clues: { [fact.clueId]: fact } }),
    discovery: [fact],
  });
  const plan = planOf(snapshot);
  assertOnlyDiscoveryWrite(plan);
  reasonHas(plan, 'read-preserved');
  const after = assertTwice(snapshot, plan);
  const progress = extension(after).professionProgress[P1];
  assert.equal(progress.state, 'read');
  assert.equal(progress.readAt, T1);
  assert.equal(progress.acceptedAt, null);
  assert.equal(extension(after).acceptedOriginGameId, null);
  same(extension(after).clues, snapshot.state[0].value.clues);
  same(after.discovery, snapshot.discovery);
});

check('M05 已接受：显式旧职业/时间/起源保留，真实 career ID 不变', () => {
  const snapshot = fixture({
    profileRow: profile({ originGameId: G1, acceptedProfessionIds: [P1], acceptedAt: { [P1]: T1 }, activeProfessionId: P1, flags: ['REAL-FLAG'] }),
    claims: [{ runId: 'run-real-001', careerId: CAREER, commissionId: C1, credits: 0, items: {}, flags: [], claimedAt: T1 }],
  });
  const plan = planOf(snapshot);
  reasonHas(plan, 'accepted-preserved');
  const after = assertTwice(snapshot, plan);
  assert.equal(after.profiles[0].careerId, CAREER);
  assert.equal(after.claims[0].runId, 'run-real-001');
  assert.equal(extension(after).professionProgress[P1].state, 'accepted');
  assert.equal(extension(after).professionProgress[P1].acceptedAt, T1);
  assert.equal(extension(after).acceptedOriginGameId, G1);
  assert.equal(extension(after).activeProfessionId, P1);
  same(after.profiles[0].flags, ['REAL-FLAG']);
});

check('M06 双 live：两个 run 独立保留，分别恢复职业，不代选 active', () => {
  const snapshot = fixture({
    runs: [
      { runId: 'run-live-a', careerId: CAREER, gameId: G1, commissionId: C1, mode: 'commission', status: 'active', issuedAt: T1, nonce: 'nonce-a' },
      { runId: 'run-live-b', careerId: CAREER, gameId: G2, commissionId: C2, mode: 'commission', status: 'issued', issuedAt: T0, nonce: 'nonce-b' },
    ],
  });
  const plan = planOf(snapshot);
  reasonHas(plan, 'dual-live-preserved');
  const after = assertTwice(snapshot, plan);
  same(after.runs, snapshot.runs);
  assert.equal(after.runs.length, 2);
  assert.notEqual(after.runs[0].runId, after.runs[1].runId);
  assert.equal(extension(after).professionProgress[P1].state, 'accepted');
  assert.equal(extension(after).professionProgress[P2].state, 'accepted');
  assert.equal(extension(after).activeProfessionId, null);
  assert.equal(extension(after).acceptedOriginGameId, G2);
});

check('M07 同时刻双 live：起源有歧义时保持中性', () => {
  const snapshot = fixture({
    runs: [
      { runId: 'run-live-a', careerId: CAREER, gameId: G1, commissionId: C1, mode: 'commission', status: 'active', issuedAt: T1 },
      { runId: 'run-live-b', careerId: CAREER, gameId: G2, commissionId: C2, mode: 'commission', status: 'issued', issuedAt: T1 },
    ],
  });
  const plan = planOf(snapshot);
  reasonHas(plan, 'ambiguous-origin');
  const after = assertTwice(snapshot, plan);
  assert.equal(extension(after).acceptedOriginGameId, null);
  assert.equal(extension(after).activeProfessionId, null);
});

check('M08 完成章：quest 原样保留，不新增章节 flags/奖励', () => {
  const quest = { careerId: CAREER, nodeId: 'C1.port_seen', commissionId: C1, status: 'cleared', clearedAt: T1, flags: ['CHAPTER-REAL'], evidence: ['EV-REAL'] };
  const snapshot = fixture({ quests: [quest] });
  const plan = planOf(snapshot);
  reasonHas(plan, 'chapter-preserved');
  const after = assertTwice(snapshot, plan);
  same(after.quests, [quest]);
  assert.equal(extension(after).professionProgress[P1].state, 'accepted');
  assert.equal(extension(after).professionProgress[P1].completedAt, null);
  assert.equal(Object.hasOwn(extension(after), 'flags'), false);
});

check('M09 已终局：ending claim/ledger/余额原样，零奖励不重发', () => {
  const claim = { runId: 'run-ending-real', careerId: CAREER, commissionId: 'ending.research', gameId: G2, credits: 0, items: {}, evidence: [], flags: [], claimedAt: T2 };
  const ledger = { txId: 'tx:ending:real', careerId: CAREER, runId: claim.runId, kind: 'ending', credits: 0, items: {}, at: T2 };
  const snapshot = fixture({
    profileRow: profile({ flags: ['C5.star_tower_resolved'] }),
    claims: [claim],
    ledgers: [ledger],
    balances: [{ careerId: CAREER, credits: 123, revision: 7, createdAt: T0, updatedAt: T2 }],
  });
  const plan = planOf(snapshot);
  reasonHas(plan, 'ending-preserved');
  const after = assertTwice(snapshot, plan);
  same(after.claims, [claim]);
  same(after.ledgers, [ledger]);
  same(after.balances, snapshot.balances);
  assert.equal(after.balances[0].credits, 123);
  assert.equal(extension(after).professionProgress[P2].state, 'accepted');
  same(after.profiles[0].flags, ['C5.star_tower_resolved']);
  same(MIGRATION.apply(after, plan), after);
});

check('M10 重复迁移：同一 plan 两次 apply 完全一致，重规划零写', () => {
  const snapshot = fixture({ runs: [{ runId: 'run-repeat', careerId: CAREER, gameId: G1, commissionId: C1, mode: 'commission', status: 'active', issuedAt: T1 }] });
  const plan = planOf(snapshot);
  const first = MIGRATION.apply(snapshot, plan);
  const second = MIGRATION.apply(first, plan);
  same(second, first);
  const again = planOf(first);
  same(again.writes, []);
  reasonHas(again, 'already-current');
  same(MIGRATION.apply(first, again), first);
});

check('M11 未知时间：acceptedAt/origin 为 null，不伪造日期', () => {
  const snapshot = fixture({
    rowUpdatedAt: 'legacy-unknown-time',
    value: stateValue({ updatedAt: 'legacy-unknown-time' }),
    runs: [{ runId: 'run-no-time', careerId: CAREER, gameId: G1, commissionId: C1, mode: 'commission', status: 'active' }],
  });
  const plan = planOf(snapshot);
  reasonHas(plan, 'unknown-time');
  reasonHas(plan, 'unknown-origin');
  const after = assertTwice(snapshot, plan);
  assert.equal(extension(after).professionProgress[P1].acceptedAt, null);
  assert.equal(extension(after).acceptedOriginGameId, null);
  assert.equal(extension(after).updatedAt, 'legacy-unknown-time');
  assert.equal(discovery(after).updatedAt, 'legacy-unknown-time');
});

check('M12 无 catalog：显式接受仍可迁移，委托映射不猜', () => {
  const snapshot = fixture({
    profileRow: profile({ acceptedProfessionIds: [P1], acceptedAt: { [P1]: T1 } }),
    runs: [{ runId: 'run-catalog-less', careerId: CAREER, gameId: G2, commissionId: C2, mode: 'commission', status: 'active', issuedAt: T0 }],
  });
  const plan = MIGRATION.plan(snapshot);
  reasonHas(plan, 'catalog-unavailable');
  const after = assertTwice(snapshot, plan);
  assert.equal(extension(after).professionProgress[P1].state, 'accepted');
  assert.equal(Object.hasOwn(extension(after).professionProgress, P2), false);
  assert.equal(extension(after).acceptedOriginGameId, null);
});

check('M13 直接快照内 catalog 与 {snapshot,catalog} 包装等价', () => {
  const snapshot = fixture({ value: stateValue({ clues: { 'CL-gold-real': { clueId: 'CL-gold-real', sourceGame: G1, seenAt: T0, openedAt: T1 } } }) });
  snapshot.catalog = clone(CATALOG);
  same(MIGRATION.plan(snapshot), planOf(snapshot));
});

check('M14 损坏输入 fail closed：不抛异常、不写计划', () => {
  const cyclic = fixture();
  cyclic.self = cyclic;
  const cases = [
    null,
    [],
    'snapshot',
    Object.assign(fixture(), { format: 'wrong-format' }),
    Object.assign(fixture(), { careerSchemaVersion: 2 }),
    Object.assign(fixture(), { careerSchemaVersion: 0 }),
    Object.assign(fixture(), { profiles: {} }),
    Object.assign(fixture(), { unknownStore: [] }),
    Object.assign(fixture(), { state: [null] }),
    Object.assign(fixture(), { state: [fixture().state[0], clone(fixture().state[0])] }),
    cyclic,
  ];
  const canonical = fixture();
  delete canonical.quests;
  cases.push(canonical);
  const badDiscoveryValue = fixture();
  badDiscoveryValue.state[0].value = [];
  cases.push(badDiscoveryValue);
  const throwingInput = {};
  Object.defineProperty(throwingInput, 'snapshot', { get() { throw new Error('bad getter'); } });
  cases.push(throwingInput);
  for (const input of cases) {
    const plan = MIGRATION.plan(input);
    same(plan.writes, []);
    assert.ok(plan.reasons.length > 0);
  }
  const badValue = fixture({ value: stateValue({ professionProgress: [] }) });
  reasonHas(MIGRATION.plan({ snapshot: badValue, catalog: CATALOG }), 'bad-discovery-extension');
  assert.equal(MIGRATION.apply(null, { writes: [] }), null);
});

check('M15 未来 professionVersion：拒绝且未知字段零写', () => {
  const snapshot = fixture({ value: stateValue({ professionVersion: 7, futureOnly: { keep: true }, acceptedOriginGameId: G1 }) });
  const before = clone(snapshot);
  const plan = planOf(snapshot);
  same(plan.writes, []);
  reasonHas(plan, 'future-version');
  same(MIGRATION.apply(snapshot, plan), before);
});

check('M16 缺少既有 discovery 行：零写，不新建 state/key', () => {
  const snapshot = fixture({ claims: [{ runId: 'run-no-row', careerId: CAREER, commissionId: C1, credits: 0, claimedAt: T1 }] });
  snapshot.state = snapshot.state.filter((row) => row.key !== 'discovery');
  const plan = planOf(snapshot);
  same(plan.writes, []);
  reasonHas(plan, 'missing-discovery-row');
  same(MIGRATION.apply(snapshot, plan), snapshot);
});

check('M17 当前 professionVersion：纯 no-op，不重写 updatedAt', () => {
  const snapshot = fixture({ value: stateValue({ professionVersion: 1, professionProgress: {}, updatedAt: T1 }) });
  const plan = planOf(snapshot);
  same(plan.writes, []);
  reasonHas(plan, 'already-current');
  same(MIGRATION.apply(snapshot, plan), snapshot);
});

check('M18 零奖励重发：claim/ledger/balance/inventory 行数与值不变', () => {
  const snapshot = fixture({
    claims: [{ runId: 'run-zero', careerId: CAREER, commissionId: C1, credits: 0, items: {}, txIds: ['tx:zero:1'], claimedAt: T1 }],
    ledgers: [{ txId: 'tx:zero:1', careerId: CAREER, runId: 'run-zero', kind: 'credits', credits: 0, items: {}, at: T1 }],
    inventory: [{ careerId: CAREER, itemId: 'mat.real', count: 0, updatedAt: T1 }],
  });
  const plan = planOf(snapshot);
  const after = assertTwice(snapshot, plan);
  for (const name of ['claims', 'ledgers', 'balances', 'inventory']) same(after[name], snapshot[name]);
  assert.equal(after.claims.length, 1);
  assert.equal(after.ledgers.length, 1);
});

check('M19 真实 ID 保持：career/run/receipt/tx/clue 原样', () => {
  const clue = { clueId: 'CL-real-id', sourceGame: G1, seenAt: T0, openedAt: T1 };
  const snapshot = fixture({
    value: stateValue({ clues: { [clue.clueId]: clue } }),
    discovery: [clue],
    runs: [{ runId: 'run-real-id', careerId: CAREER, gameId: G1, commissionId: C1, mode: 'commission', status: 'claimed', issuedAt: T0 }],
    claims: [{ runId: 'run-real-id', careerId: CAREER, commissionId: C1, credits: 0, claimedAt: T1 }],
    ledgers: [{ txId: 'tx:real-id', careerId: CAREER, runId: 'run-real-id', kind: 'credits', credits: 0, at: T1 }],
  });
  const after = assertTwice(snapshot, planOf(snapshot));
  assert.equal(after.profiles[0].careerId, CAREER);
  assert.equal(after.runs[0].runId, 'run-real-id');
  assert.equal(after.claims[0].runId, 'run-real-id');
  assert.equal(after.ledgers[0].txId, 'tx:real-id');
  assert.equal(after.discovery[0].clueId, 'CL-real-id');
  assert.equal(Object.hasOwn(extension(after), 'careerId'), false);
  assert.equal(Object.hasOwn(extension(after), 'runId'), false);
});

check('M20 未知顶层标量/行字段/旧线索字段原样保留', () => {
  const snapshot = fixture({
    unknownTopLevel: 'future-scalar',
    value: stateValue({ clues: { 'CL-gold-real': { clueId: 'CL-gold-real', sourceGame: G1, seenAt: T0, openedAt: T1, futureFact: { keep: 1 } } }, futureLegacy: { keep: true } }),
  });
  snapshot.profiles[0].futureProfile = { keep: true };
  snapshot.state[0].futureRow = 'keep';
  const after = assertTwice(snapshot, planOf(snapshot));
  assert.equal(after.note, 'future-scalar');
  same(after.profiles[0].futureProfile, { keep: true });
  assert.equal(discovery(after).futureRow, 'keep');
  same(extension(after).futureLegacy, { keep: true });
  same(extension(after).clues['CL-gold-real'].futureFact, { keep: 1 });
});

check('M21 既有部分扩展严格保真，不覆盖/null 不改旧 progress', () => {
  const existingProgress = { [P1]: { state: 'read', readAt: T1, futureProgress: true } };
  const snapshot = fixture({
    value: stateValue({
      acceptedOriginGameId: null,
      activeProfessionId: null,
      narrativeCursor: { chapterId: 'C4', nodeId: 'real-node' },
      storyEvents: { 'story:real': { at: T1, source: 'real' } },
      professionProgress: existingProgress,
      updatedAt: T1,
    }),
    claims: [{ runId: 'run-partial', careerId: CAREER, commissionId: C1, credits: 0, claimedAt: T2 }],
    runs: [{ runId: 'run-partial-p2', careerId: CAREER, gameId: G2, commissionId: C2, mode: 'commission', status: 'active', issuedAt: T0 }],
  });
  const after = assertTwice(snapshot, planOf(snapshot));
  assert.equal(extension(after).acceptedOriginGameId, null);
  assert.equal(extension(after).activeProfessionId, null);
  same(extension(after).narrativeCursor, { chapterId: 'C4', nodeId: 'real-node' });
  same(extension(after).storyEvents, { 'story:real': { at: T1, source: 'real' } });
  same(extension(after).professionProgress[P1], existingProgress[P1]);
  assert.equal(extension(after).professionProgress[P2].state, 'accepted');
  assert.equal(extension(after).professionProgress[P2].acceptedAt, T0);
  assert.equal(extension(after).updatedAt, T1);
});

check('M22 classic/failed run 不构成职业接受证据', () => {
  const snapshot = fixture({
    runs: [
      { runId: 'run-classic', careerId: CAREER, gameId: G1, commissionId: C1, mode: 'classic', status: 'active', issuedAt: T1 },
      { runId: 'run-failed', careerId: CAREER, gameId: G2, commissionId: C2, mode: 'commission', status: 'failed', issuedAt: T0 },
    ],
  });
  const after = assertTwice(snapshot, planOf(snapshot));
  same(extension(after).professionProgress, {});
  assert.equal(extension(after).acceptedOriginGameId, null);
});

check('M23 plan 确定性且返回深拷贝，调用方修改 plan 不改输入', () => {
  const snapshot = fixture({ runs: [{ runId: 'run-deterministic', careerId: CAREER, gameId: G1, commissionId: C1, mode: 'commission', status: 'active', issuedAt: T1 }] });
  const before = clone(snapshot);
  const a = planOf(snapshot);
  const b = planOf(snapshot);
  same(a, b);
  a.writes[0].row.value.professionProgress[P1].acceptedAt = '2099-01-01T00:00:00.000Z';
  same(snapshot, before);
  const clean = planOf(snapshot);
  const after = MIGRATION.apply(snapshot, clean);
  after.profiles[0].careerId = 'mutated';
  after.state[0].value.stage = 'mutated';
  same(snapshot, before);
});

check('M24 apply 拒绝伪造/越权 plan：其他 store、新行、改旧字段、奖励、假日期', () => {
  const snapshot = fixture({ value: stateValue({ clues: { 'CL-gold-real': { clueId: 'CL-gold-real', sourceGame: G1, seenAt: T0, openedAt: T1 } } }) });
  const plan = planOf(snapshot);
  const variants = [];
  const otherStore = clone(plan);
  otherStore.writes[0].store = 'balances';
  variants.push(otherStore);
  const changedLegacy = clone(plan);
  changedLegacy.writes[0].row.value.stage = 'EXPLORER';
  variants.push(changedLegacy);
  const addedFlags = clone(plan);
  addedFlags.writes[0].row.value.flags = ['FAKE'];
  variants.push(addedFlags);
  const addedReward = clone(plan);
  addedReward.writes[0].row.value.rewards = { credits: 999 };
  variants.push(addedReward);
  const addedUnknown = clone(plan);
  addedUnknown.writes[0].row.value.futureExtension = 'not-v1';
  variants.push(addedUnknown);
  const fakeDate = clone(plan);
  fakeDate.writes[0].row.value.professionProgress[P1].readAt = '2099-01-01T00:00:00.000Z';
  variants.push(fakeDate);
  const multiple = clone(plan);
  multiple.writes.push(clone(multiple.writes[0]));
  variants.push(multiple);
  variants.push({ writes: [] });
  variants.push({ writes: [{ store: 'state', key: 'career', row: { key: 'career', value: { careerId: 'fake' } } }] });
  const throwingPlan = {};
  Object.defineProperty(throwingPlan, 'writes', { get() { throw new Error('bad plan getter'); } });
  variants.push(throwingPlan);
  for (const variant of variants) same(MIGRATION.apply(snapshot, variant), snapshot);
  const noRow = fixture();
  noRow.state = noRow.state.filter((row) => row.key !== 'discovery');
  same(MIGRATION.apply(noRow, plan), noRow);
});

check('M25 无指针单 profile 缺少 balance 时不猜身份、不写扩展', () => {
  const snapshot = fixture({ pointer: false });
  snapshot.balances = [];
  const plan = planOf(snapshot);
  same(plan.writes, []);
  reasonHas(plan, 'incomplete-legacy-profile');
  same(MIGRATION.apply(snapshot, plan), snapshot);
});

check('M26 源码静态边界：无 DOM/存储/网络/时钟执行/随机/奖励写入', () => {
  const code = SOURCE.split('\n').filter((line) => {
    const text = line.trim();
    return !(text.startsWith('*') || text.startsWith('/*') || text.startsWith('//'));
  }).join('\n');
  const banned = ['localStorage', 'sessionStorage', 'document.', 'window.document', 'indexedDB', 'XMLHttpRequest', 'fetch(', 'navigator.', 'WebSocket', 'new Date', 'Date.now', 'Math.random', 'setTimeout', 'setInterval', '.put(', '.add(', '.delete('];
  const hits = banned.filter((token) => code.includes(token));
  assert.deepEqual(hits, []);
  assert.ok(!code.includes('studiokit:arcade:career'));
});

let failed = 0;
for (const row of results) if (!row.ok) failed += 1;
console.log('');
if (failed) {
  console.log(failed + ' failed / ' + results.length + ' checks');
  process.exitCode = 1;
} else {
  console.log('CAREER MIGRATION PASS (' + results.length + '/' + results.length + ')');
}
