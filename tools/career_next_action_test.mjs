#!/usr/bin/env node
/**
 * Arcade 0.24.5 B00 — next-action L0/L1 纯 Node 门禁（零依赖）
 *
 * 只读取仓库真实目录与既有 action-intent / action-resolver，不启动浏览器、
 * 不写仓库文件、不调用发布门禁。运行：node tools/career_next_action_test.mjs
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
const MODULE_PATH = path.join(ROOT, 'apps', 'arcade', 'career', 'next-action.js');
const INTENT_PATH = path.join(ROOT, 'apps', 'arcade', 'career', 'action-intent.js');
const RESOLVER_PATH = path.join(ROOT, 'apps', 'arcade', 'career', 'action-resolver.js');
const CONTENT = path.join(ROOT, 'apps', 'arcade', 'career', 'content');

const source = fs.readFileSync(MODULE_PATH, 'utf8');
const nextAction = require(MODULE_PATH);
const actionIntent = require(INTENT_PATH);
const actionResolver = require(RESOLVER_PATH);

function readJson(name) {
  return JSON.parse(fs.readFileSync(path.join(CONTENT, name), 'utf8'));
}

function deepFreeze(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    Object.keys(value).forEach((key) => deepFreeze(value[key]));
  }
  return value;
}

const registry = readJson('registry.json');
const clueContent = readJson('clues.json');
const commissionContent = readJson('commissions.json');
const worldWork = readJson('world-work.json');
const approaches = ['combat', 'research', 'rescue'];
const endings = approaches.map((approach) => {
  const row = readJson(`ending-${approach}.json`);
  return { approach, commissionId: row.commissionId, gameId: row.gameId, available: true };
});
const catalog = deepFreeze({
  ...registry,
  clues: clueContent.clues,
  commissions: commissionContent.commissions,
  endings,
  worldWorkIds: worldWork.commissionIds,
});

const CAREER = 'career-0001';
const MEMORY = 'research.archivist';
const MINER = 'nature.miner';
const MEMORY_GAME = 'memory-flip';
const MINER_GAME = 'gold-miner';
const MEMORY_CLUE = 'CL-memory-flip';
const MINER_CLUE = 'CL-gold-miner';
const MEMORY_T1 = 'memory-flip.T1';
const MINER_T1 = 'gold-miner.T1';
const ENDING_COMBAT = 'ending.combat';
const AT = '2026-11-30T00:00:00.000Z';
const modules = deepFreeze({ actionIntent, actionResolver });

const endingGames = Object.fromEntries(endings.map((row) => [row.commissionId, row.gameId]));

function professionState(memoryState = 'accepted', minerState = 'accepted') {
  return deepFreeze({
    professionVersion: 1,
    stage: 'RESIDENT',
    firstSourceGame: MEMORY_GAME,
    firstClueId: MEMORY_CLUE,
    acceptedOriginGameId: MEMORY_GAME,
    activeProfessionId: MEMORY,
    hintsEnabled: true,
    clues: {
      [MEMORY_CLUE]: { clueId: MEMORY_CLUE, sourceGame: MEMORY_GAME, seenAt: AT, openedAt: AT, dismissed: false },
      [MINER_CLUE]: { clueId: MINER_CLUE, sourceGame: MINER_GAME, seenAt: AT, openedAt: AT, dismissed: false },
    },
    professionProgress: {
      [MEMORY]: { state: memoryState, paused: false, discoveredAt: AT, readAt: AT, acceptedAt: memoryState === 'accepted' ? AT : null },
      [MINER]: { state: minerState, paused: false, discoveredAt: AT, readAt: AT, acceptedAt: minerState === 'accepted' ? AT : null },
    },
  });
}

function run(overrides = {}) {
  return Object.assign({
    careerId: CAREER,
    commissionId: MEMORY_T1,
    gameId: MEMORY_GAME,
    runId: 'run-memory-1',
    ticketId: 'ticket-memory-1',
    status: 'active',
    mode: 'commission',
    issuedAt: AT,
    startedAt: AT,
  }, overrides);
}

function receipt(overrides = {}) {
  return Object.assign({
    careerId: CAREER,
    commissionId: MEMORY_T1,
    gameId: MEMORY_GAME,
    runId: 'run-memory-1',
    ticketId: 'ticket-memory-1',
    receiptId: 'run-memory-1',
    claimedAt: AT,
  }, overrides);
}

function baseInput(patch = {}) {
  return Object.assign({
    modules,
    careerId: CAREER,
    mode: 'commission',
    state: professionState('accepted'),
    catalog,
    availableIds: [MEMORY_T1, MINER_T1, ...endings.map((row) => row.commissionId)],
    continuations: { ok: true, careerId: CAREER, runs: [] },
    clearedIds: [],
    deferredIds: [],
    receipts: [],
  }, patch);
}

let passed = 0;
const failures = [];
function test(name, fn) {
  try {
    fn();
    passed += 1;
    console.log('PASS ' + name);
  } catch (error) {
    const message = error && error.message ? error.message : String(error);
    failures.push({ name, message });
    console.error('FAIL ' + name + ' :: ' + message);
  }
}

function assertAction(value, expected, label) {
  assert.ok(value && typeof value === 'object', `${label}: object`);
  assert.equal(value.kind, expected, `${label}: kind`);
  assert.ok(nextAction.KINDS.includes(value.kind), `${label}: union kind`);
  assert.ok(Array.isArray(value.requiredIds), `${label}: requiredIds array`);
  assert.ok(typeof value.label === 'string' && value.label.length, `${label}: visible label`);
  assert.ok(typeof value.deferLabel === 'string' && value.deferLabel.length, `${label}: deferLabel`);
  assert.ok(value.recovery && typeof value.recovery === 'object', `${label}: recovery`);
  assert.ok(!('grants' in value) && !('reward' in value) && !('credits' in value), `${label}: no reward invented`);
  value.requiredIds.forEach((field) => {
    assert.ok(validId(value[field]), `${label}: required id ${field}`);
  });
  return value;
}

function validId(value) {
  return typeof value === 'string' && /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(value);
}

function noAction(result, reason, label) {
  assert.equal(result.kind, 'no-action', `${label}: no-action`);
  if (reason !== undefined) assert.equal(result.reason, reason, `${label}: reason`);
  assert.equal(result.recovery.action, typeof reason === 'string' && reason.includes('return') ? 'return' : result.recovery.action, `${label}: recovery shape`);
  return result;
}

function endingRouteFor(approach, patch = {}) {
  const endingId = `ending.${approach}`;
  const gameId = endingGames[endingId];
  return deepFreeze(Object.assign({
    ok: true,
    readOnly: true,
    configured: true,
    contentReady: true,
    careerId: CAREER,
    approach,
    endingId,
    commissionId: endingId,
    gameId,
    c4: true,
    state: 'choice-required',
    resolved: false,
    label: approaches.indexOf(approach) === 0 ? '走旧港的武力路线' : `走${approach}路线`,
    action: { kind: 'ending-start', status: 'available', available: true, requiredIds: ['careerId', 'endingId'], ids: { careerId: CAREER, endingId } },
    returnAction: { kind: 'return-to', beforeConfirmation: true, preservesLiveRun: true, abandonRequired: false },
    effects: { writes: false, acceptsProfession: false, switchesProfession: false, grantsReward: false, setsEndingFlag: false },
  }, patch));
}

function chapterPlan(patch = {}) {
  return deepFreeze(Object.assign({
    ok: true,
    readOnly: true,
    chapterId: 'C2',
    complete: false,
    gaps: [],
    acceptedProfessionIds: [MEMORY, MINER],
    contributions: [],
    collaborations: [],
    submitConditions: { ready: true, requiredFlags: [], requiredEvidence: [], requiredCommissions: [], routes: [], blockers: [] },
    recommendedAction: {
      kind: 'chapter-submit',
      requiredIds: ['chapterId'],
      label: '把这一段交回港口',
      deferLabel: '稍后再交',
      recovery: { action: 'defer', label: '稍后再交', reason: null },
    },
    proof: {},
    economy: { credits: 0, items: {} },
  }, patch));
}

/* ------------------------------------------------------------------ *
 * UMD / 静态边界 / 判别联合
 * ------------------------------------------------------------------ */

test('UMD-01 十项判别联合冻结，Node 与浏览器 UMD 导出同一行为', () => {
  assert.deepEqual([...nextAction.KINDS], [
    'commission-start', 'commission-resume', 'commission-submit', 'chapter-submit',
    'assistance', 'ending-start', 'ending-resume', 'receipt', 'introduction', 'no-action',
  ]);
  assert.ok(Object.isFrozen(nextAction.KINDS));
  const sandbox = { window: { ArcadeCareer: { actionIntent, actionResolver } }, console };
  vm.runInNewContext(source, sandbox, { filename: 'next-action.js' });
  assert.equal(typeof sandbox.window.ArcadeCareer.nextAction.resolve, 'function');
  assert.equal(typeof sandbox.window.ArcadeCareerNextAction.resolve, 'function');
  const result = sandbox.window.ArcadeCareer.nextAction.resolve(baseInput({ commissionId: MEMORY_T1 }));
  assert.equal(result.kind, 'commission-start');
  assert.deepEqual(JSON.parse(JSON.stringify(result.requiredIds)), ['commissionId']);
});

test('UMD-02 源码无 DOM/存储/网络/时钟/随机依赖，也无直接写接口', () => {
  const forbidden = [
    /\bdocument\s*\./, /\blocalStorage\b/, /\bsessionStorage\b/, /\bindexedDB\b/,
    /\bfetch\s*\(/, /\bXMLHttpRequest\b/, /\bWebSocket\b/, /\bDate\s*\./,
    /\bDate\s*\(/, /\bMath\s*\.\s*random\b/, /\bperformance\s*\./,
    /\bsetItem\s*\(/, /\bput\s*\(/, /\bsettle\s*\(/, /\bstartEnding\s*\(/,
  ];
  forbidden.forEach((regex) => assert.ok(!regex.test(source), `forbidden token ${regex}`));
});

/* ------------------------------------------------------------------ *
 * 委托三动作：resume 优先、ready 才 submit、票据严格匹配
 * ------------------------------------------------------------------ */

test('COMMISSION-01 available 生成 commission-start，携带真实委托/职业/游戏 id', () => {
  const action = assertAction(nextAction.resolve(baseInput({ commissionId: MEMORY_T1 })), 'commission-start', 'start');
  assert.equal(action.commissionId, MEMORY_T1);
  assert.equal(action.gameId, MEMORY_GAME);
  assert.equal(action.professionId, MEMORY);
  assert.deepEqual([...action.requiredIds], ['commissionId']);
  assert.ok(action.label.includes('接下'));
  assert.equal(action.recovery.action, 'defer');
});

test('COMMISSION-02 同 commissionId+mode 优先 resume，显式 start 也不能覆盖 live run', () => {
  for (const status of ['issued', 'active']) {
    const input = baseInput({
      commissionId: MEMORY_T1,
      continuations: { ok: true, careerId: CAREER, runs: [run({ status })] },
    });
    for (const kind of ['commission', 'commission-start', undefined]) {
      const action = assertAction(nextAction.resolve({ ...input, kind }), 'commission-resume', `${status}/${kind}`);
      assert.equal(action.runId, 'run-memory-1');
      assert.equal(action.ticketId, 'ticket-memory-1');
      assert.deepEqual([...action.requiredIds], ['runId']);
    }
  }
  const submitted = baseInput({
    commissionId: MEMORY_T1,
    clearedIds: [MEMORY_T1],
    continuations: { ok: true, careerId: CAREER, runs: [run({ status: 'claimed' })] },
    receipts: [receipt({ status: 'claimed' })],
    receiptIds: ['run-memory-1'],
  });
  assert.equal(nextAction.resolve(submitted).kind, 'receipt');
});

test('COMMISSION-03 only active/ready-to-submit with objectiveMet 生成 submit', () => {
  const ready = baseInput({
    commissionId: MEMORY_T1,
    objectiveMet: true,
    continuations: { ok: true, careerId: CAREER, runs: [run({ status: 'ready-to-submit' })] },
  });
  const action = assertAction(nextAction.resolve(ready), 'commission-submit', 'submit');
  assert.deepEqual([...action.requiredIds], ['commissionId', 'runId', 'ticketId']);
  assert.equal(action.runId, 'run-memory-1');

  const activeInput = { ...ready, objectiveMet: false, continuations: { ok: true, careerId: CAREER, runs: [run()] } };
  const active = nextAction.resolve(activeInput);
  assert.equal(active.kind, 'commission-resume');
  const issued = nextAction.resolve({ ...ready, continuations: { ok: true, careerId: CAREER, runs: [run({
    status: 'issued', runId: 'run-issued', ticketId: 'ticket-issued', startedAt: null,
  })] } });
  assert.equal(issued.kind, 'commission-resume');
  assert.equal(issued.runId, 'run-issued');
});

test('COMMISSION-04 票据错配、缺 id、经典 mode 与连续性失败均是可恢复 no-action', () => {
  const input = baseInput({
    commissionId: MEMORY_T1,
    ticketId: 'ticket-wrong',
    continuations: { ok: true, careerId: CAREER, runs: [run()] },
  });
  noAction(nextAction.resolve(input), 'invalid-ticket', 'ticket mismatch');
  noAction(nextAction.resolve(baseInput({ kind: 'commission-submit', commissionId: MEMORY_T1, runId: 'run-memory-1' })), 'missing-ticket-id', 'missing ticket');
  noAction(nextAction.resolve(baseInput({ commissionId: MEMORY_T1, mode: 'classic' })), 'mode-not-commission', 'classic mode');
  noAction(nextAction.resolve(baseInput({ commissionId: MEMORY_T1, continuations: { ok: false, reason: 'db-unavailable', runs: [] } })), 'db-unavailable', 'db failure');
});

test('COMMISSION-05 未接受职业不生成接单/续单按钮', () => {
  const state = professionState('read');
  const input = baseInput({ state, commissionId: MEMORY_T1 });
  noAction(nextAction.resolve(input), 'not-accepted', 'unaccepted');
  const live = nextAction.resolve({ ...input, continuations: { ok: true, careerId: CAREER, runs: [run()] } });
  assert.equal(live.kind, 'no-action');
});

/* ------------------------------------------------------------------ *
 * receipt / introduction
 * ------------------------------------------------------------------ */

test('RECEIPT-01 真实收据 runId 生成 receipt，未知 run 不可查看', () => {
  const input = baseInput({
    kind: 'receipt',
    runId: 'run-memory-1',
    receipts: [receipt()],
    receiptIds: ['run-memory-1'],
  });
  const action = assertAction(nextAction.resolve(input), 'receipt', 'receipt');
  assert.deepEqual([...action.requiredIds], ['runId']);
  assert.equal(action.commissionId, MEMORY_T1);
  assert.equal(action.ticketId, 'ticket-memory-1');
  noAction(nextAction.resolve({ ...input, runId: 'run-nope' }), 'unknown-receipt', 'unknown receipt');
});

test('INTRODUCTION-01 已发现线索可读信，未发现职业和缺 id 都拒绝', () => {
  const input = baseInput({
    kind: 'introduction',
    clueId: MEMORY_CLUE,
    professionId: MEMORY,
    gameId: MEMORY_GAME,
  });
  const action = assertAction(nextAction.resolve(input), 'introduction', 'introduction');
  assert.deepEqual([...action.requiredIds], ['clueId', 'professionId']);
  assert.equal(action.gameId, MEMORY_GAME);
  assert.ok(action.label.includes('按地址投递') || action.label.includes('牌背纸条'));
  noAction(nextAction.resolve({ ...input, clueId: 'CL-not-real' }), 'unknown-clue', 'unknown clue');
  noAction(nextAction.resolve({ ...input, professionId: undefined }), 'missing-profession-id', 'missing profession');
  const undiscovered = deepFreeze({
    professionVersion: 1,
    professionProgress: { [MEMORY]: { state: 'undiscovered' } },
  });
  noAction(nextAction.resolve({ ...input, state: undiscovered }), 'not-discovered', 'undiscovered');
});

/* ------------------------------------------------------------------ *
 * chapter / assistance 只消费真实投影
 * ------------------------------------------------------------------ */

test('CHAPTER-01 缺口齐全且身份真实才生成 chapter-submit', () => {
  const planner = { chapterPlan: () => chapterPlan() };
  const action = assertAction(nextAction.resolve(baseInput({
    kind: 'chapter-submit',
    chapterId: 'C2',
    modules: { ...modules, routePlanner: planner },
  })), 'chapter-submit', 'chapter submit');
  assert.deepEqual([...action.requiredIds], ['chapterId']);
  assert.equal(action.chapterId, 'C2');
  assert.ok(action.label.includes('交回'));
});

test('CHAPTER-02 章节未齐、章节错配、模块缺失都不造空按钮', () => {
  const planner = { chapterPlan: () => chapterPlan({ submitConditions: { ready: false }, recommendedAction: { kind: 'no_action', requiredIds: [] } }) };
  noAction(nextAction.resolve(baseInput({
    kind: 'chapter-submit', chapterId: 'C2', modules: { ...modules, routePlanner: planner },
  })), 'chapter-not-ready', 'chapter gap');
  noAction(nextAction.resolve(baseInput({
    kind: 'chapter-submit', chapterId: 'C2',
  })), 'chapter-plan-unavailable', 'planner missing');
  noAction(nextAction.resolve(baseInput({
    kind: 'chapter-submit', chapterId: 'C2',
    modules: { ...modules, routePlanner: { chapterPlan: () => chapterPlan({ chapterId: 'C3' }) } },
  })), 'chapter-mismatch', 'chapter mismatch');
});

test('ASSISTANCE-01 chapterPlan 的 commission 代办仍走委托授权', () => {
  const plan = chapterPlan({
    recommendedAction: {
      kind: 'assistance',
      mechanism: 'world-work',
      requiredIds: ['chapterId', 'commissionId'],
      commissionId: MEMORY_T1,
      actionable: true,
      affordable: true,
      requiresSpecificProfession: false,
      label: '请港里代交一份工单',
      cost: { credits: 20, items: {} },
    },
  });
  const action = assertAction(nextAction.resolve(baseInput({
    kind: 'assistance',
    chapterId: 'C2',
    modules: { ...modules, routePlanner: { chapterPlan: () => plan } },
  })), 'assistance', 'commission assistance');
  assert.deepEqual([...action.requiredIds], ['chapterId', 'commissionId']);
  assert.equal(action.commissionId, MEMORY_T1);
  assert.equal(action.mechanism, 'world-work');
  assert.equal(action.cost.credits, 20);
  assert.ok(!('grants' in action));
});

test('ASSISTANCE-02 代办/租机/材料协作要求真实 id 与 actionable', () => {
  const plan = chapterPlan({
    recommendedAction: {
      kind: 'assistance',
      mechanism: 'errand',
      requiredIds: ['chapterId', 'offerId'],
      offerId: 'offer.signal-box',
      actionable: true,
      affordable: true,
      requiresSpecificProfession: false,
      label: '请代办窗取回信号匣',
      cost: { credits: 30, items: {} },
    },
  });
  const action = assertAction(nextAction.resolve(baseInput({
    kind: 'chapter-submit',
    chapterId: 'C2',
    modules: { ...modules, routePlanner: { chapterPlan: () => plan } },
  })), 'assistance', 'auto assistance');
  assert.equal(action.offerId, 'offer.signal-box');
  const bad = chapterPlan({ recommendedAction: { ...plan.recommendedAction, actionable: false, offerId: undefined } });
  noAction(nextAction.resolve(baseInput({
    kind: 'assistance', chapterId: 'C2',
    modules: { ...modules, routePlanner: { chapterPlan: () => bad } },
  })), 'missing-assistance-id', 'bad assistance');
});

/* ------------------------------------------------------------------ *
 * 三终局：C4 + 明确 approach + 确认门 + 返回 + 幂等
 * ------------------------------------------------------------------ */

test('ENDING-01 三条路线在 C4、明确 approach 与确认后分别生成 ending-start', () => {
  for (const approach of approaches) {
    const endingId = `ending.${approach}`;
    const action = assertAction(nextAction.resolve(baseInput({
      kind: 'ending-start',
      approach,
      confirmed: true,
      endingRoute: endingRouteFor(approach),
    })), 'ending-start', `ending ${approach}`);
    assert.equal(action.approach, approach);
    assert.equal(action.endingId, endingId);
    assert.equal(action.commissionId, endingId);
    assert.deepEqual([...action.requiredIds], ['approach']);
    assert.equal(action.returnable, true);
    assert.equal(action.recovery.action, 'return');
  }
});

test('ENDING-02 未确认只给可返回 no-action；C4 未完成 / 锁定 / 越权 effects 拒绝', () => {
  const unconfirmed = nextAction.resolve(baseInput({ kind: 'ending-start', approach: 'combat', endingRoute: endingRouteFor('combat') }));
  noAction(unconfirmed, 'confirmation-required', 'unconfirmed');
  assert.equal(unconfirmed.recovery.action, 'return');
  noAction(nextAction.resolve(baseInput({
    kind: 'ending-start', approach: 'combat', confirmed: true,
    endingRoute: endingRouteFor('combat', { c4: false }),
  })), 'C4-not-met', 'no C4');
  noAction(nextAction.resolve(baseInput({
    kind: 'ending-start', approach: 'combat', confirmed: true,
    endingRoute: endingRouteFor('combat', { c4: true, action: { kind: 'no-action', reason: 'locked' } }),
  })), 'locked', 'locked route');
  noAction(nextAction.resolve(baseInput({
    kind: 'ending-start', approach: 'combat', confirmed: true,
    endingRoute: endingRouteFor('combat', { effects: { grantsReward: true } }),
  })), 'forbidden-ending-effect', 'forbidden effect');
  noAction(nextAction.resolve(baseInput({ kind: 'ending-start', approach: 'unknown', endingRoute: endingRouteFor('combat') })), 'missing-approach', 'unknown approach');
});

test('ENDING-03 在途终局只恢复，票据错配不恢复；完成只读原收据', () => {
  const endingRun = run({
    runId: 'run-ending',
    ticketId: 'ticket-ending',
    commissionId: ENDING_COMBAT,
    gameId: 'star-raid',
  });
  const resumeInput = baseInput({
    kind: 'ending-resume',
    approach: 'combat',
    continuations: { ok: true, careerId: CAREER, runs: [endingRun] },
  });
  const route = endingRouteFor('combat', {
    state: 'active',
    action: { kind: 'ending-resume', status: 'available', available: true, requiredIds: ['careerId', 'endingId', 'runId', 'ticketId'], ids: { runId: 'run-ending', ticketId: 'ticket-ending' } },
  });
  const resumed = assertAction(nextAction.resolve({ ...resumeInput, endingRoute: route }), 'ending-resume', 'ending resume');
  assert.equal(resumed.runId, 'run-ending');
  assert.deepEqual([...resumed.requiredIds], ['approach', 'runId']);
  noAction(nextAction.resolve({ ...resumeInput, ticketId: 'ticket-wrong', endingRoute: route }), 'ticket-mismatch', 'ending ticket mismatch');

  const receiptRoute = endingRouteFor('combat', {
    state: 'complete',
    resolved: true,
    action: { kind: 'receipt', status: 'available', available: true, requiredIds: ['careerId', 'endingId', 'runId'], ids: { runId: 'run-ending', ticketId: 'ticket-ending' } },
  });
  const receiptResult = assertAction(nextAction.resolve(baseInput({
    kind: 'receipt',
    approach: 'combat',
    endingRoute: receiptRoute,
    receipts: [receipt({ runId: 'run-ending', ticketId: 'ticket-ending', commissionId: ENDING_COMBAT, gameId: 'star-raid' })],
    receiptIds: ['run-ending'],
  })), 'receipt', 'ending receipt');
  assert.equal(receiptResult.endingId, ENDING_COMBAT);
  assert.equal(receiptResult.approach, 'combat');
});

test('ENDING-03b 终局 ready-to-submit 映射为 union 内 ending-resume 且不丢票据', () => {
  const readyRun = run({
    runId: 'run-ending-ready',
    ticketId: 'ticket-ending-ready',
    commissionId: ENDING_COMBAT,
    gameId: 'star-raid',
    status: 'ready-to-submit',
  });
  const readyRoute = endingRouteFor('combat', {
    state: 'ready-to-submit',
    action: {
      kind: 'ending-submit',
      status: 'available',
      available: true,
      requiredIds: ['careerId', 'endingId', 'runId', 'ticketId'],
      ids: { runId: 'run-ending-ready', ticketId: 'ticket-ending-ready' },
      label: '提交星塔结果',
    },
  });
  const action = assertAction(nextAction.resolve(baseInput({
    kind: 'ending-resume',
    approach: 'combat',
    endingRoute: readyRoute,
    continuations: { ok: true, careerId: CAREER, runs: [readyRun] },
  })), 'ending-resume', 'ending ready-to-submit');
  assert.equal(action.runId, 'run-ending-ready');
  assert.equal(action.ticketId, 'ticket-ending-ready');
  assert.equal(action.approach, 'combat');
  assert.equal(action.label, '提交星塔结果');
});

/* ------------------------------------------------------------------ *
 * 幂等 / 独立 / 兼容 / 返回元数据 / 纯函数
 * ------------------------------------------------------------------ */

test('IDEMPOTENT-01 双击冻结输入返回完全一致动作，输入零变化', () => {
  const input = deepFreeze(baseInput({
    commissionId: MEMORY_T1,
    objectiveMet: true,
    continuations: { ok: true, careerId: CAREER, runs: [run()] },
  }));
  const before = JSON.stringify(input);
  const first = nextAction.resolve(input);
  const second = nextAction.resolve(input);
  assert.deepEqual(first, second);
  assert.equal(first.kind, 'commission-submit');
  assert.equal(JSON.stringify(input), before);
});

test('ISOLATION-01 跨职业独立：A 的在途单不泄漏到 B，未发现 B 不推荐', () => {
  const state = deepFreeze({
    ...professionState('accepted', 'accepted', 'accepted'),
    professionProgress: {
      [MEMORY]: { state: 'accepted', paused: false, acceptedAt: AT },
      [MINER]: { state: 'undiscovered', paused: false },
    },
  });
  const input = baseInput({
    state,
    continuations: { ok: true, careerId: CAREER, runs: [run()] },
  });
  assert.equal(nextAction.resolve({ ...input, commissionId: MEMORY_T1 }).kind, 'commission-resume');
  noAction(nextAction.resolve({ ...input, commissionId: MINER_T1 }), undefined, 'other profession blocked');
  const minerRun = run({ runId: 'run-miner', ticketId: 'ticket-miner', commissionId: MINER_T1, gameId: MINER_GAME });
  noAction(nextAction.resolve({ ...input, kind: 'commission-resume', commissionId: MEMORY_T1, runId: 'run-miner', ticketId: 'ticket-miner' }), 'invalid-ticket', 'cross-profession run');
  assert.equal(minerRun.commissionId, MINER_T1);
});

test('COMPAT-01 旧 story.nextAction 保持原对象，新对象只由 resolve 生成', () => {
  const oldAction = { kind: 'commission', commissionId: MEMORY_T1, label: '旧按钮' };
  const projection = { story: { nextAction: oldAction, messages: [], history: [] } };
  const before = JSON.stringify(projection);
  const action = nextAction.resolve(baseInput({ projection, commissionId: MEMORY_T1 }));
  assert.equal(action.kind, 'commission-start');
  assert.equal(JSON.stringify(projection), before);
  assert.equal(projection.story.nextAction, oldAction);
  assert.equal(projection.story.nextActionV2, undefined);
});

test('NAV-01 returnTo 只是导航元数据，不携带或授予业务 id', () => {
  const hostile = { kind: 'accept-invitation', commissionId: MEMORY_T1, runId: 'run-memory-1', ticketId: 'ticket-memory-1' };
  const result = nextAction.resolve(baseInput({
    kind: 'introduction',
    clueId: MEMORY_CLUE,
    professionId: MEMORY,
    returnTo: hostile,
  }));
  assert.equal(result.kind, 'introduction');
  assert.equal(result.commissionId, undefined);
  assert.equal(result.runId, undefined);
  assert.equal(result.ticketId, undefined);
  assert.equal(result.returnTo, undefined);
  noAction(nextAction.resolve(baseInput({ kind: 'return-to', returnTo: hostile, commissionId: MEMORY_T1 })), 'return-requested', 'return request');
  noAction(nextAction.resolve(baseInput({ kind: 'unknown-action', returnTo: hostile })), 'unknown-kind', 'unknown kind');
});

test('ERROR-01 未知/畸形/代理输入不抛异常，缺依赖不伪造 action', () => {
  const bad = [undefined, null, 0, Symbol('x'), [], { kind: {} }, { kind: '' }];
  bad.forEach((input) => {
    assert.doesNotThrow(() => nextAction.resolve(input));
    assert.equal(nextAction.resolve(input).kind, 'no-action');
  });
  const hostile = new Proxy({ kind: 'commission-start', commissionId: MEMORY_T1 }, {
    get(target, key) { if (key === 'state') throw new Error('hostile-getter'); return target[key]; },
  });
  assert.doesNotThrow(() => nextAction.resolve(hostile));
  noAction(nextAction.resolve(baseInput({ modules: null })), 'resolver-unavailable', 'missing modules');
});

test('PURE-01 不读时钟/随机数，不修改注入模块或输入目录', () => {
  const realNow = Date.now;
  const realRandom = Math.random;
  const beforeCatalog = JSON.stringify(catalog);
  const beforeModules = Object.keys(modules).sort().join(',');
  Date.now = () => { throw new Error('clock-read'); };
  Math.random = () => { throw new Error('random-read'); };
  try {
    assert.equal(nextAction.resolve(baseInput({ commissionId: MEMORY_T1 })).kind, 'commission-start');
  } finally {
    Date.now = realNow;
    Math.random = realRandom;
  }
  assert.equal(JSON.stringify(catalog), beforeCatalog);
  assert.equal(Object.keys(modules).sort().join(','), beforeModules);
});

const total = passed + failures.length;
if (failures.length) {
  console.error(`career_next_action_test FAIL ${failures.length}/${total}`);
  failures.forEach((failure) => console.error(`  - ${failure.name}: ${failure.message}`));
  process.exitCode = 1;
} else {
  console.log(`career_next_action_test PASS ${passed}/${total}`);
}
