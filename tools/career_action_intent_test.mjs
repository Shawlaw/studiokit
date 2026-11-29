// StudioKit Arcade 0.24.4 A01 — action-intent L0/L1 pure Node gate (zero dependencies).
// Run only with: node tools/career_action_intent_test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const modulePath = fileURLToPath(new URL('../apps/arcade/career/action-intent.js', import.meta.url));
const source = fs.readFileSync(modulePath, 'utf8');
const intent = require(modulePath);

function readJson(name) {
  return JSON.parse(fs.readFileSync(fileURLToPath(new URL('../apps/arcade/career/content/' + name, import.meta.url)), 'utf8'));
}

function deepFreeze(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    Object.keys(value).forEach((key) => deepFreeze(value[key]));
  }
  return value;
}

const registry = readJson('registry.json');
const clues = readJson('clues.json');
const commissions = readJson('commissions.json');
const worldWork = readJson('world-work.json');
const endings = ['combat', 'research', 'rescue'].map((approach) => {
  const row = readJson('ending-' + approach + '.json');
  return { approach, commissionId: row.commissionId, gameId: row.gameId, available: true };
});
const catalog = deepFreeze({
  schemaVersion: registry.schemaVersion,
  contentVersion: registry.contentVersion,
  games: registry.games,
  professions: registry.professions,
  clues: clues.clues,
  commissions: commissions.commissions,
  endings,
  worldWorkIds: worldWork.commissionIds,
});

const ARCHIVIST = 'research.archivist';
const MINER = 'nature.miner';
const MEMORY_GAME = 'memory-flip';
const MINER_GAME = 'gold-miner';
const MEMORY_CLUE = 'CL-memory-flip';
const MINER_CLUE = 'CL-gold-miner';
const MEMORY_T1 = 'memory-flip.T1';
const MINER_T1 = 'gold-miner.T1';
const ENDING = 'ending.combat';
const CAREER = 'career-0001';
const AT = '2026-11-29T12:00:00.000Z';

function progress(state, paused = false) {
  return deepFreeze({
    professionVersion: 1,
    stage: 'CURIOUS',
    firstSourceGame: MEMORY_GAME,
    firstClueId: MEMORY_CLUE,
    acceptedOriginGameId: null,
    activeProfessionId: null,
    hintsEnabled: true,
    portSeenAt: null,
    careerSignedAt: null,
    updatedAt: AT,
    clues: {
      [MEMORY_CLUE]: {
        clueId: MEMORY_CLUE,
        sourceGame: MEMORY_GAME,
        firstSeenRunId: null,
        seenAt: AT,
        openedAt: AT,
        dismissed: false,
      },
      [MINER_CLUE]: {
        clueId: MINER_CLUE,
        sourceGame: MINER_GAME,
        firstSeenRunId: null,
        seenAt: AT,
        openedAt: AT,
        dismissed: false,
      },
    },
    runs: {},
    professionProgress: {
      [ARCHIVIST]: {
        state,
        paused,
        discoveredAt: AT,
        readAt: AT,
        acceptedAt: state === 'accepted' || state === 'developed' || state === 'completed' ? AT : null,
        completedAt: null,
      },
    },
  });
}

function acceptedState() {
  const state = progress('accepted');
  return deepFreeze({
    ...state,
    acceptedOriginGameId: MEMORY_GAME,
    activeProfessionId: ARCHIVIST,
    professionProgress: {
      ...state.professionProgress,
      [MINER]: {
        state: 'accepted',
        paused: false,
        discoveredAt: AT,
        readAt: AT,
        acceptedAt: AT,
        completedAt: null,
      },
    },
  });
}

function ctx(state, patch = {}) {
  return deepFreeze(Object.assign({
    careerId: CAREER,
    state,
    catalog,
    availableIds: [MEMORY_T1, MINER_T1, ENDING],
    continuations: { ok: true, careerId: CAREER, runs: [] },
    now: AT,
  }, patch));
}

function run(overrides = {}) {
  return Object.assign({
    runId: 'run-0001',
    ticketId: 'tkt-0001',
    commissionId: MEMORY_T1,
    gameId: MEMORY_GAME,
    status: 'active',
    issuedAt: AT,
    startedAt: AT,
  }, overrides);
}

function continuations(runs, careerId = CAREER) {
  return { ok: true, careerId, runs: runs.map(deepFreeze) };
}

let passed = 0;
const failures = [];
function test(name, fn) {
  try {
    fn();
    passed += 1;
    console.log('PASS ' + name);
  } catch (error) {
    failures.push({ name, message: error && error.message ? error.message : String(error) });
    console.log('FAIL ' + name + ' :: ' + (error && error.message ? error.message : String(error)));
  }
}

test('normalize 接受全部合法 kind 且只保留白名单字段', () => {
  const inputs = intent.KINDS.map((kind) => {
    const base = { kind };
    if (kind.indexOf('invitation') >= 0) Object.assign(base, { clueId: MEMORY_CLUE, gameId: MEMORY_GAME, professionId: ARCHIVIST });
    if (kind.indexOf('commission') >= 0) Object.assign(base, { commissionId: MEMORY_T1, runId: 'run-0001', ticketId: 'tkt-0001' });
    if (kind === 'view-receipt') Object.assign(base, { runId: 'run-0001' });
    if (kind === 'start-ending') base.commissionId = ENDING;
    if (kind === 'resume-ending') Object.assign(base, { commissionId: ENDING, runId: 'run-0001' });
    if (kind === 'return-to') base.returnTo = { surface: 'receipt' };
    return base;
  });
  assert.equal(intent.KINDS.length, 11);
  inputs.forEach((input) => {
    const result = intent.normalize(input);
    assert.equal(result.ok, true, input.kind + ': ' + result.reason);
    assert.equal(result.intent.kind, input.kind);
    Object.keys(result.intent).forEach((key) => {
      assert.ok(['kind', 'careerId', 'gameId', 'professionId', 'clueId', 'commissionId', 'runId', 'ticketId', 'returnTo'].includes(key));
    });
  });
});

test('未知 kind 返回结构化错误', () => {
  assert.deepEqual(intent.normalize({ kind: 'grant-reward' }), { ok: false, reason: 'unknown-kind' });
  assert.deepEqual(intent.normalize({ kind: '' }), { ok: false, reason: 'missing-kind' });
});

test('缺失 ID 返回可恢复错误，不抛出', () => {
  assert.equal(intent.normalize({ kind: 'accept-invitation' }).reason, 'missing-clue-id');
  assert.equal(intent.normalize({ kind: 'submit-commission', commissionId: MEMORY_T1, runId: 'run-0001' }).reason, 'missing-ticket-id');
  assert.equal(intent.authorize({ kind: 'start-commission' }, ctx(acceptedState())).reason, 'missing-commission-id');
});

test('未知 ID 返回结构化错误', () => {
  const result = intent.authorize({
    kind: 'open-invitation', clueId: 'CL-not-real', gameId: MEMORY_GAME, professionId: ARCHIVIST,
  }, ctx(progress('glimpsed')));
  assert.equal(result.ok, false);
  assert.equal(result.reason, 'unknown-clue');
});

test('读信只授权读取，不写入也不接受', () => {
  const state = progress('glimpsed');
  const before = JSON.stringify(state);
  const open = intent.authorize({
    kind: 'open-invitation', clueId: MEMORY_CLUE, gameId: MEMORY_GAME, professionId: ARCHIVIST,
  }, ctx(state));
  assert.equal(open.ok, true);
  assert.equal(open.allowed, true);
  assert.equal(open.intent.kind, 'open-invitation');
  assert.equal(open.intent.accepted, undefined);
  assert.equal(open.intent.grants, undefined);
  assert.equal(JSON.stringify(state), before);
  assert.equal(intent.authorize({
    kind: 'accept-invitation', clueId: MEMORY_CLUE, gameId: MEMORY_GAME, professionId: ARCHIVIST,
  }, ctx(state)).reason, 'not-read');
});

test('显式接受与重复接受均允许，重复为幂等 no-op', () => {
  const readContext = ctx(progress('read'));
  const acceptedContext = ctx(acceptedState());
  const input = { kind: 'accept-invitation', clueId: MEMORY_CLUE, gameId: MEMORY_GAME, professionId: ARCHIVIST };
  const first = intent.authorize(input, readContext);
  const again = intent.authorize(input, acceptedContext);
  assert.equal(first.ok, true);
  assert.equal(again.ok, true);
  assert.deepEqual(first.intent, again.intent);
  assert.equal(again.intent.kind, 'accept-invitation');
});

test('returnTo 不携带业务 ID，也不能越权接受', () => {
  const hostile = {
    kind: 'return-to',
    returnTo: { kind: 'accept-invitation', professionId: ARCHIVIST, commissionId: MEMORY_T1 },
    commissionId: MEMORY_T1,
    runId: 'run-0001',
    ticketId: 'tkt-0001',
  };
  const normalized = intent.normalize(hostile);
  assert.deepEqual(Object.keys(normalized.intent).sort(), ['kind', 'returnTo']);
  const result = intent.authorize(hostile, ctx(acceptedState()));
  assert.equal(result.ok, true);
  assert.equal(result.intent.kind, 'return-to');
  assert.equal(result.intent.commissionId, undefined);
  assert.equal(result.intent.ticketId, undefined);

  const letter = intent.authorize({
    kind: 'open-invitation', clueId: MEMORY_CLUE, gameId: MEMORY_GAME, professionId: ARCHIVIST,
    returnTo: hostile.returnTo,
  }, ctx(progress('read')));
  assert.equal(letter.intent.kind, 'open-invitation');
  assert.equal(letter.intent.professionId, ARCHIVIST);
});

test('职业/游戏真实映射不符返回结构化错误', () => {
  const state = progress('read');
  const wrongGame = intent.authorize({
    kind: 'open-invitation', clueId: MEMORY_CLUE, gameId: MINER_GAME, professionId: ARCHIVIST,
  }, ctx(state));
  assert.equal(wrongGame.reason, 'clue-game-mismatch');
  const wrongProfession = intent.authorize({
    kind: 'open-invitation', clueId: MINER_CLUE, gameId: MINER_GAME, professionId: ARCHIVIST,
  }, ctx(state));
  assert.equal(wrongProfession.reason, 'profession-game-mismatch');
  const wrongCommissionGame = intent.authorize({
    kind: 'start-commission', commissionId: MEMORY_T1, gameId: MINER_GAME, professionId: ARCHIVIST,
  }, ctx(acceptedState()));
  assert.equal(wrongCommissionGame.reason, 'commission-game-mismatch');
});

test('start-commission 按真实目录与 availableIds 授权', () => {
  const state = acceptedState();
  const ok = intent.authorize({ kind: 'start-commission', commissionId: MEMORY_T1 }, ctx(state));
  assert.equal(ok.ok, true);
  assert.equal(ok.intent.gameId, MEMORY_GAME);
  assert.equal(ok.intent.professionId, ARCHIVIST);
  assert.equal(intent.authorize({ kind: 'start-commission', commissionId: MEMORY_T1 }, ctx(state, { availableIds: [] })).reason, 'not-available');
  assert.equal(intent.authorize({ kind: 'start-commission', commissionId: MEMORY_T1 }, ctx(progress('read'))).reason, 'not-accepted');
});

test('resume-commission 从真实 continuation 派生委托', () => {
  const result = intent.authorize({ kind: 'resume-commission', runId: 'run-0001' }, ctx(acceptedState(), {
    continuations: continuations([run()]),
  }));
  assert.equal(result.ok, true);
  assert.equal(result.intent.commissionId, MEMORY_T1);
  assert.equal(result.intent.ticketId, 'tkt-0001');
  assert.equal(result.intent.gameId, MEMORY_GAME);
});

test('票据 mismatch 拒绝 resume/submit', () => {
  const state = acceptedState();
  const context = ctx(state, { continuations: continuations([run()]) });
  const resumed = intent.authorize({
    kind: 'resume-commission', commissionId: MEMORY_T1, runId: 'run-0001', ticketId: 'tkt-wrong',
  }, context);
  assert.equal(resumed.reason, 'ticket-mismatch');
  const submitted = intent.authorize({
    kind: 'submit-commission', commissionId: MEMORY_T1, runId: 'run-0001', ticketId: 'tkt-wrong',
  }, context);
  assert.equal(submitted.reason, 'ticket-mismatch');
  const wrongCareer = intent.authorize({ kind: 'resume-commission', runId: 'run-0001' }, ctx(state, {
    continuations: continuations([run()], 'career-9999'),
  }));
  assert.equal(wrongCareer.reason, 'career-mismatch');
});

test('submit-commission 只接受 active 或 ready-to-submit run 的匹配票据', () => {
  const state = acceptedState();
  const input = { kind: 'submit-commission', commissionId: MEMORY_T1, runId: 'run-0001', ticketId: 'tkt-0001' };
  assert.equal(intent.authorize(input, ctx(state, { continuations: continuations([run()]) })).ok, true);
  assert.equal(intent.authorize(input, ctx(state, { continuations: continuations([run({ status: 'ready-to-submit' })]) })).ok, true);
  assert.equal(intent.authorize(input, ctx(state, { continuations: continuations([run({ status: 'issued' })]) })).reason, 'run-not-active');
});

test('异职业委托与 run 互相独立', () => {
  const state = acceptedState();
  const wrongProfession = intent.authorize({
    kind: 'start-commission', commissionId: MEMORY_T1, professionId: MINER,
  }, ctx(state));
  assert.equal(wrongProfession.reason, 'commission-profession-mismatch');
  const wrongRun = intent.authorize({
    kind: 'resume-commission', commissionId: MEMORY_T1, runId: 'run-miner',
  }, ctx(state, {
    continuations: continuations([run({ runId: 'run-miner', ticketId: 'tkt-miner', commissionId: MINER_T1, gameId: MINER_GAME })]),
  }));
  assert.equal(wrongRun.reason, 'run-commission-mismatch');
});

test('view-receipt 需要真实收据归属，未知 run 不可读', () => {
  const state = acceptedState();
  assert.equal(intent.authorize({ kind: 'view-receipt', runId: 'run-0001' }, ctx(state, {
    receiptIds: ['run-0001'],
  })).ok, true);
  assert.equal(intent.authorize({ kind: 'view-receipt', runId: 'run-nope' }, ctx(state, {
    receiptIds: ['run-0001'],
  })).reason, 'unknown-receipt');
});

test('open-chapter 需要已建立身份', () => {
  assert.equal(intent.authorize({ kind: 'open-chapter' }, ctx(acceptedState())).ok, true);
  assert.equal(intent.authorize({ kind: 'open-chapter' }, ctx(progress('read'))).reason, 'no-identity');
});

test('真实 ending 仅在可用门禁与匹配 run 下授权', () => {
  const state = acceptedState();
  assert.equal(intent.authorize({ kind: 'start-ending', commissionId: ENDING }, ctx(state)).ok, true);
  assert.equal(intent.authorize({ kind: 'start-ending', commissionId: ENDING }, ctx(state, { availableIds: [] })).reason, 'not-available');
  const resume = intent.authorize({ kind: 'resume-ending', commissionId: ENDING, runId: 'run-ending' }, ctx(state, {
    continuations: continuations([run({ runId: 'run-ending', ticketId: 'tkt-ending', commissionId: ENDING, gameId: 'star-raid' })]),
  }));
  assert.equal(resume.ok, true);
  assert.equal(resume.intent.ticketId, 'tkt-ending');
  assert.equal(intent.authorize({ kind: 'start-ending', commissionId: 'ending.fake' }, ctx(state)).reason, 'unknown-ending');
});

test('未知与损坏输入不抛异常', () => {
  const bad = [undefined, null, 0, Symbol('x'), [], { kind: {} }, { returnTo: undefined }];
  bad.forEach((input) => {
    const result = intent.normalize(input);
    assert.equal(result.ok, false);
    assert.equal(typeof result.reason, 'string');
    assert.doesNotThrow(() => intent.authorize(input, ctx(acceptedState())));
  });
  const cyclic = { surface: 'receipt' };
  cyclic.self = cyclic;
  assert.equal(intent.normalize({ kind: 'return-to', returnTo: cyclic }).reason, 'bad-return-to');
  const hostile = new Proxy({ kind: 'open-invitation' }, {
    get(target, key) { if (key === 'clueId') throw new Error('getter'); return target[key]; },
  });
  assert.doesNotThrow(() => intent.authorize(hostile, ctx(acceptedState())));
  assert.equal(intent.authorize({ kind: 'start-commission', commissionId: MEMORY_T1 }, null).reason, 'invalid-context');
});

test('UMD 在无 module 的浏览器沙箱挂载且不触碰宿主 API', () => {
  const sandbox = { window: { ArcadeCareer: {} }, console };
  vm.runInNewContext(source, sandbox, { filename: 'action-intent.js' });
  const browserApi = sandbox.window.ArcadeCareer.actionIntent;
  assert.ok(browserApi);
  assert.equal(typeof browserApi.normalize, 'function');
  const normalized = browserApi.normalize({ kind: 'return-to', returnTo: 'summary' });
  assert.deepEqual(JSON.parse(JSON.stringify(normalized)), { ok: true, intent: { kind: 'return-to', returnTo: 'summary' } });
});

test('纯函数不读时钟或随机数', () => {
  const realNow = Date.now;
  const realRandom = Math.random;
  Date.now = () => { throw new Error('clock-read'); };
  Math.random = () => { throw new Error('random-read'); };
  try {
    assert.equal(intent.authorize({ kind: 'start-commission', commissionId: MEMORY_T1 }, ctx(acceptedState())).ok, true);
  } finally {
    Date.now = realNow;
    Math.random = realRandom;
  }
});

const total = passed + failures.length;
if (failures.length) {
  console.error('career_action_intent_test FAIL ' + failures.length + '/' + total);
  failures.forEach((failure) => console.error('  - ' + failure.name + ': ' + failure.message));
  process.exitCode = 1;
} else {
  console.log('career_action_intent_test PASS ' + passed + '/' + total);
}
