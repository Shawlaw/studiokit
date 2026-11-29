#!/usr/bin/env node
/**
 * Arcade 0.24.4 A04 — action-resolver 纯 Node 门禁（L0/L1）
 *
 * 零依赖：只使用 Node 内置模块与仓库真实职业/委托目录。
 * 覆盖真实 16×15=240 有向职业组合（目录驱动计数）、live run 复用、票据三元匹配、
 * 经典局隔离、重复提交/双击幂等、错误 ID、搁置/恢复、取消/返回。
 * 不启动浏览器、不写仓库文件。运行：node tools/career_action_resolver_test.mjs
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
const MODULE_PATH = path.join(ROOT, 'apps', 'arcade', 'career', 'action-resolver.js');
const REGISTRY_PATH = path.join(ROOT, 'apps', 'arcade', 'career', 'content', 'registry.json');
const COMMISSIONS_PATH = path.join(ROOT, 'apps', 'arcade', 'career', 'content', 'commissions.json');

const source = fs.readFileSync(MODULE_PATH, 'utf8');
const resolver = require(MODULE_PATH);
const registry = JSON.parse(fs.readFileSync(REGISTRY_PATH, 'utf8'));
const commissionContent = JSON.parse(fs.readFileSync(COMMISSIONS_PATH, 'utf8'));
const catalog = Object.freeze({
  ...registry,
  commissions: Object.freeze(commissionContent.commissions.map((row) => Object.freeze({ ...row }))),
});
const professions = registry.professions.map((row) => row.professionId).sort();
const CAREER_A = 'career-A';
const CAREER_B = 'career-B';
const NOW = '2026-11-29T00:00:00.000Z';
const ACTION_KEYS = new Set(['kind', 'commissionId', 'runId', 'ticketId', 'reason']);
const STATUS_KEYS = new Set(['status', 'run', 'reason']);
const RUN_KEYS = new Set([
  'careerId', 'commissionId', 'gameId', 'ticketId', 'runId', 'status', 'mode', 'issuedAt', 'startedAt',
]);

let total = 0;
let passed = 0;
let pairPassed = 0;
const failures = [];

function clone(value) {
  return value === undefined ? value : JSON.parse(JSON.stringify(value));
}

function freezeDeep(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    Object.keys(value).forEach((key) => freezeDeep(value[key]));
  }
  return value;
}

function check(name, fn) {
  total += 1;
  try {
    fn();
    passed += 1;
  } catch (err) {
    const message = err && err.message ? err.message : String(err);
    failures.push(`${name}: ${message}`);
    console.error(`FAIL ${name} — ${message}`);
  }
}

function assertAction(value, label) {
  assert.ok(value && typeof value === 'object', `${label}: action object`);
  assert.ok(resolver.ACTION_KINDS.includes(value.kind), `${label}: frozen kind`);
  Object.keys(value).forEach((key) => assert.ok(ACTION_KEYS.has(key), `${label}: unexpected action key ${key}`));
  assert.ok(!JSON.stringify(value).includes('credits'), `${label}: resolver must not invent rewards`);
  return value;
}

function assertStatus(value, label) {
  assert.ok(value && typeof value === 'object', `${label}: status object`);
  assert.ok(resolver.STATUSES.includes(value.status), `${label}: frozen status`);
  Object.keys(value).forEach((key) => assert.ok(STATUS_KEYS.has(key), `${label}: unexpected status key ${key}`));
  if (value.run) {
    Object.keys(value.run).forEach((key) => assert.ok(RUN_KEYS.has(key), `${label}: unexpected run key ${key}`));
    assert.ok(!('reward' in value.run), `${label}: reward stays in source snapshot only`);
  }
  return value;
}

function makeRun(commission, careerId, status, suffix) {
  const id = suffix || `${careerId}-${commission.commissionId}`;
  return {
    careerId,
    commissionId: commission.commissionId,
    gameId: commission.gameId,
    ticketId: `ticket-${id}`,
    runId: `run-${id}`,
    status,
    mode: 'commission',
    issuedAt: NOW,
    startedAt: status === 'issued' ? null : NOW,
    reward: clone(commission.reward || { credits: 0, items: {} }),
  };
}

function makeTicket(run, patch) {
  return {
    ticketId: run.ticketId,
    runId: run.runId,
    careerId: run.careerId,
    commissionId: run.commissionId,
    gameId: run.gameId,
    mode: 'commission',
    ...(patch || {}),
  };
}

function baseInput(commissionId, patch) {
  return {
    commissionId,
    mode: 'commission',
    careerId: CAREER_A,
    availableIds: [],
    continuations: { ok: true, careerId: CAREER_A, runs: [] },
    clearedIds: [],
    failedIds: [],
    deferredIds: [],
    ...(patch || {}),
  };
}

function commissionFor(professionId, tier) {
  const row = commissionContent.commissions.find((item) => item.professionId === professionId && item.tier === tier);
  assert.ok(row, `missing real tier ${tier} commission for ${professionId}`);
  return row;
}

/* ------------------------------------------------------------------ *
 * UMD / 静态边界
 * ------------------------------------------------------------------ */

check('UMD-01 Node 与浏览器导出同一 API，kind/status 集合冻结', () => {
  const sandbox = { window: {} };
  vm.runInNewContext(source, sandbox, { filename: MODULE_PATH });
  const browser = sandbox.window.ArcadeCareer.actionResolver;
  assert.equal(typeof browser.commissionStatus, 'function');
  assert.equal(typeof browser.chooseAction, 'function');
  assert.deepEqual(Array.from(browser.ACTION_KINDS), Array.from(resolver.ACTION_KINDS));
  assert.deepEqual(Array.from(browser.STATUSES), Array.from(resolver.STATUSES));
  assert.ok(Object.isFrozen(resolver.ACTION_KINDS));
  assert.ok(Object.isFrozen(resolver.STATUSES));
  assert.ok(Object.isFrozen(resolver));
  assert.throws(() => resolver.ACTION_KINDS.push('fake'), TypeError);
});

check('UMD-02 源码无 DOM/DB/网络/时钟/随机/存储写入依赖', () => {
  const forbidden = [
    /\bdocument\s*\./, /\blocalStorage\b/, /\bsessionStorage\b/, /\bindexedDB\b/,
    /\bfetch\s*\(/, /\bXMLHttpRequest\b/, /\bWebSocket\b/, /\bDate\s*\./,
    /\bDate\s*\(/, /\bMath\s*\.\s*random\b/, /\bperformance\s*\./,
  ];
  forbidden.forEach((regex) => assert.ok(!regex.test(source), `forbidden runtime token ${regex}`));
});

/* ------------------------------------------------------------------ *
 * 固定字段与状态机
 * ------------------------------------------------------------------ */

check('STATUS-01 固定字段可独立裁决 available/start，不依赖目录或职业扩展', () => {
  const commissionId = commissionFor(professions[0], 1).commissionId;
  const input = baseInput(commissionId, { availableIds: [commissionId] });
  assert.equal(assertStatus(resolver.commissionStatus(input)).status, 'available');
  assert.deepEqual(assertAction(resolver.chooseAction(input)), {
    kind: 'start-commission', commissionId,
  });
});

check('STATUS-02 同 commission+mode 的 issued/active live run 优先复用', () => {
  const commission = commissionFor(professions[0], 2);
  for (const status of ['issued', 'active']) {
    const run = makeRun(commission, CAREER_A, status);
    const input = baseInput(commission.commissionId, {
      availableIds: [commission.commissionId],
      deferredIds: [commission.commissionId],
      continuations: { ok: true, careerId: CAREER_A, runs: [run] },
    });
    const result = assertStatus(resolver.commissionStatus(input));
    assert.equal(result.status, status);
    assert.equal(result.run.runId, run.runId);
    assert.deepEqual(assertAction(resolver.chooseAction(input)), {
      kind: 'resume-commission', commissionId: commission.commissionId, runId: run.runId, ticketId: run.ticketId,
    });
  }
});

check('STATUS-03 active 且真实 objectiveMet 才 submit；issued 不因同一标志跳过恢复', () => {
  const commission = commissionFor(professions[0], 1);
  const active = makeRun(commission, CAREER_A, 'active', 'ready');
  const input = baseInput(commission.commissionId, {
    continuations: { ok: true, careerId: CAREER_A, runs: [active] },
    objectiveMet: true,
  });
  assert.equal(assertStatus(resolver.commissionStatus(input)).status, 'ready-to-submit');
  assert.deepEqual(assertAction(resolver.chooseAction(input)), {
    kind: 'submit-commission', commissionId: commission.commissionId, runId: active.runId, ticketId: active.ticketId,
  });
  const issued = { ...active, status: 'issued', runId: 'run-issued', ticketId: 'ticket-issued' };
  const issuedInput = { ...input, continuations: { ok: true, careerId: CAREER_A, runs: [issued] } };
  assert.equal(assertStatus(resolver.commissionStatus(issuedInput)).status, 'issued');
  assert.equal(assertAction(resolver.chooseAction(issuedInput)).kind, 'resume-commission');
});

check('STATUS-04 submitted/cleared/receipt 只 view-receipt，failed 不产生奖励动作', () => {
  const commission = commissionFor(professions[0], 1);
  const claimed = makeRun(commission, CAREER_A, 'claimed', 'claimed');
  const submitted = baseInput(commission.commissionId, {
    continuations: { ok: true, careerId: CAREER_A, runs: [claimed] },
  });
  assert.equal(assertStatus(resolver.commissionStatus(submitted)).status, 'submitted');
  assert.deepEqual(assertAction(resolver.chooseAction(submitted)), {
    kind: 'view-receipt', commissionId: commission.commissionId, runId: claimed.runId, ticketId: claimed.ticketId,
  });
  for (const patch of [{ clearedIds: [commission.commissionId] }, { receiptIds: [commission.commissionId] }]) {
    const input = baseInput(commission.commissionId, patch);
    assert.equal(assertStatus(resolver.commissionStatus(input)).status, 'submitted');
    assert.equal(assertAction(resolver.chooseAction(input)).kind, 'view-receipt');
  }
  const failed = makeRun(commission, CAREER_A, 'failed', 'failed');
  const failedInput = baseInput(commission.commissionId, {
    continuations: { ok: true, careerId: CAREER_A, runs: [failed] },
  });
  assert.equal(assertStatus(resolver.commissionStatus(failedInput)).status, 'failed');
  assert.deepEqual(assertAction(resolver.chooseAction(failedInput)), { kind: 'no-action', reason: 'commission-failed' });
});

check('STATUS-05 deferred 不伪造开始；显式恢复仍需 available 与成功连续性快照', () => {
  const commission = commissionFor(professions[0], 1);
  const deferred = baseInput(commission.commissionId, { deferredIds: [commission.commissionId] });
  assert.equal(assertStatus(resolver.commissionStatus(deferred)).status, 'deferred');
  assert.deepEqual(assertAction(resolver.chooseAction(deferred)), { kind: 'no-action', reason: 'deferred' });
  const resumed = { ...deferred, availableIds: [commission.commissionId], resumeDeferred: true };
  assert.equal(assertAction(resolver.chooseAction(resumed)).kind, 'start-commission');
  const unavailable = { ...resumed, continuations: { ok: false, reason: 'db-unavailable', runs: [] } };
  assert.deepEqual(assertAction(resolver.chooseAction(unavailable)), { kind: 'no-action', reason: 'deferred' });
});

check('STATUS-06 保守 gate：无身份 not-accepted，已接受未开放 locked，未发现不推荐', () => {
  const commission = commissionFor(professions[0], 1);
  assert.equal(assertStatus(resolver.commissionStatus(baseInput(commission.commissionId, { careerId: '' }))).status, 'not-accepted');
  const accepted = baseInput(commission.commissionId, { catalog, acceptedProfessionIds: [commission.professionId] });
  assert.equal(assertStatus(resolver.commissionStatus(accepted)).status, 'locked');
  assert.equal(assertAction(resolver.chooseAction(accepted)).kind, 'no-action');
  const undiscovered = baseInput(commission.commissionId, {
    catalog,
    professionState: { professionProgress: { [commission.professionId]: { state: 'undiscovered' } } },
  });
  assert.equal(assertStatus(resolver.commissionStatus(undiscovered)).status, 'not-discovered');
  assert.equal(assertAction(resolver.chooseAction(undiscovered)).kind, 'no-action');
  const read = { ...undiscovered, professionState: { professionProgress: { [commission.professionId]: { state: 'read' } } } };
  assert.equal(assertStatus(resolver.commissionStatus(read)).status, 'not-accepted');
});

check('STATUS-07 读失败不伪装为空集；available 也不能绕过连续性失败', () => {
  const commission = commissionFor(professions[0], 1);
  const input = baseInput(commission.commissionId, {
    availableIds: [commission.commissionId],
    continuations: { ok: false, reason: 'db-unavailable', runs: [] },
  });
  const result = assertStatus(resolver.commissionStatus(input));
  assert.equal(result.status, 'locked');
  assert.equal(result.reason, 'db-unavailable');
  assert.deepEqual(assertAction(resolver.chooseAction(input)), { kind: 'no-action', reason: 'db-unavailable' });
});

check('STATUS-08 多 live 稳定选择 active；live 优先于历史 submitted/deferred/available', () => {
  const commission = commissionFor(professions[0], 1);
  const issued = makeRun(commission, CAREER_A, 'issued', 'a-issued');
  const active = makeRun(commission, CAREER_A, 'active', 'z-active');
  const claimed = makeRun(commission, CAREER_A, 'claimed', 'old-claimed');
  for (const runs of [[issued, active, claimed], [claimed, active, issued]]) {
    const input = baseInput(commission.commissionId, {
      availableIds: [commission.commissionId],
      deferredIds: [commission.commissionId],
      continuations: { ok: true, careerId: CAREER_A, runs },
    });
    assert.equal(assertStatus(resolver.commissionStatus(input)).status, 'active');
    assert.equal(assertAction(resolver.chooseAction(input)).runId, active.runId);
  }
});

/* ------------------------------------------------------------------ *
 * 票据 / 模式 / 身份隔离
 * ------------------------------------------------------------------ */

check('TICKET-01 正确 ticket 的 career/game/run/ticket/commission 全部匹配', () => {
  const commission = commissionFor(professions[0], 1);
  const run = makeRun(commission, CAREER_A, 'active', 'valid');
  const input = baseInput(commission.commissionId, {
    catalog,
    gameId: commission.gameId,
    ticket: makeTicket(run),
    continuations: { ok: true, careerId: CAREER_A, runs: [run] },
  });
  assert.equal(assertStatus(resolver.commissionStatus(input)).status, 'active');
  assert.equal(assertAction(resolver.chooseAction(input)).kind, 'resume-commission');
});

check('TICKET-02 career/game/run/ticket/commission 任一错配均 invalid-ticket', () => {
  const commission = commissionFor(professions[0], 1);
  const run = makeRun(commission, CAREER_A, 'active', 'mismatch');
  const patches = [
    { careerId: CAREER_B },
    { gameId: registry.games.find((game) => game.gameId !== commission.gameId).gameId },
    { runId: 'run-other' },
    { ticketId: 'ticket-other' },
    { commissionId: commissionFor(professions[0], 2).commissionId },
  ];
  for (const patch of patches) {
    const input = baseInput(commission.commissionId, {
      catalog,
      ticket: makeTicket(run, patch),
      continuations: { ok: true, careerId: CAREER_A, runs: [run] },
    });
    assert.equal(assertStatus(resolver.commissionStatus(input), JSON.stringify(patch)).status, 'invalid-ticket');
    assert.deepEqual(assertAction(resolver.chooseAction(input), JSON.stringify(patch)), { kind: 'no-action', reason: 'invalid-ticket' });
  }
  const wrongGame = baseInput(commission.commissionId, {
    gameId: registry.games.find((game) => game.gameId !== commission.gameId).gameId,
    ticket: makeTicket(run),
    continuations: { ok: true, careerId: CAREER_A, runs: [run] },
  });
  assert.equal(assertStatus(resolver.commissionStatus(wrongGame)).status, 'invalid-ticket');
});

check('TICKET-03 错误/缺失 ticket ID、不完整 ticket、未知 run 均不 fallback 到 live run', () => {
  const commission = commissionFor(professions[0], 1);
  const run = makeRun(commission, CAREER_A, 'active', 'fallback');
  const continuation = { ok: true, careerId: CAREER_A, runs: [run] };
  const inputs = [
    baseInput(commission.commissionId, { ticketId: 'ticket-missing', continuations: continuation }),
    baseInput(commission.commissionId, { runId: 'run-missing', continuations: continuation }),
    baseInput(commission.commissionId, { ticket: { careerId: CAREER_A, gameId: run.gameId }, continuations: continuation }),
  ];
  inputs.forEach((input, index) => {
    assert.equal(assertStatus(resolver.commissionStatus(input), `bad ticket ${index}`).status, 'invalid-ticket');
    assert.deepEqual(assertAction(resolver.chooseAction(input)), { kind: 'no-action', reason: 'invalid-ticket' });
  });
});

check('TICKET-04 经典局不能消费职业 ticket，也不能推荐职业开始', () => {
  const commission = commissionFor(professions[0], 1);
  const run = makeRun(commission, CAREER_A, 'active', 'classic');
  const withTicket = baseInput(commission.commissionId, {
    mode: 'classic',
    gameId: commission.gameId,
    ticket: makeTicket(run),
    continuations: { ok: true, careerId: CAREER_A, runs: [run] },
  });
  const result = assertStatus(resolver.commissionStatus(withTicket));
  assert.equal(result.status, 'invalid-ticket');
  assert.equal(result.reason, 'classic-ticket-not-allowed');
  assert.deepEqual(assertAction(resolver.chooseAction(withTicket)), { kind: 'no-action', reason: 'invalid-ticket' });
  const noTicket = baseInput(commission.commissionId, { mode: 'classic', availableIds: [commission.commissionId] });
  assert.equal(assertStatus(resolver.commissionStatus(noTicket)).status, 'locked');
  assert.equal(assertAction(resolver.chooseAction(noTicket)).kind, 'no-action');
});

check('TICKET-05 异 career run 独立；冻结形状缺 careerId 时按已 Scope 快照兼容', () => {
  const commission = commissionFor(professions[0], 1);
  const other = makeRun(commission, CAREER_B, 'active', 'other-career');
  const input = baseInput(commission.commissionId, {
    availableIds: [commission.commissionId],
    continuations: { ok: true, careerId: CAREER_A, runs: [other] },
  });
  assert.equal(assertStatus(resolver.commissionStatus(input)).status, 'available');
  assert.equal(assertAction(resolver.chooseAction(input)).kind, 'start-commission');
  const legacy = makeRun(commission, CAREER_A, 'active', 'legacy-shape');
  delete legacy.careerId;
  const legacyInput = baseInput(commission.commissionId, {
    continuations: { ok: true, careerId: CAREER_A, runs: [legacy] },
  });
  const legacyResult = assertStatus(resolver.commissionStatus(legacyInput));
  assert.equal(legacyResult.status, 'active');
  assert.equal(legacyResult.run.careerId, CAREER_A);
  assert.ok(!('careerId' in legacy), 'source row must not be mutated');
});

check('TICKET-06 continuation career 信封错配不能跨生涯复用', () => {
  const commission = commissionFor(professions[0], 1);
  const run = makeRun(commission, CAREER_A, 'active', 'envelope');
  const input = baseInput(commission.commissionId, {
    continuations: { ok: true, careerId: CAREER_B, runs: [run] },
  });
  assert.equal(assertStatus(resolver.commissionStatus(input)).status, 'locked');
  const withTicket = { ...input, ticketId: run.ticketId };
  assert.equal(assertStatus(resolver.commissionStatus(withTicket)).status, 'invalid-ticket');
});

/* ------------------------------------------------------------------ *
 * 幂等 / 错误 / 取消 / 返回
 * ------------------------------------------------------------------ */

check('IDEMPOTENT-01 并发双击同一冻结快照返回完全一致动作且零输入变化', () => {
  const commission = commissionFor(professions[0], 1);
  const run = makeRun(commission, CAREER_A, 'active', 'double');
  const input = freezeDeep(baseInput(commission.commissionId, {
    catalog,
    ticket: makeTicket(run),
    continuations: { ok: true, careerId: CAREER_A, runs: [run] },
  }));
  const before = JSON.stringify(input);
  const first = assertAction(resolver.chooseAction(input));
  const second = assertAction(resolver.chooseAction(input));
  assert.deepEqual(first, second);
  assert.equal(JSON.stringify(input), before);
  assert.equal(first.kind, 'resume-commission');
});

check('IDEMPOTENT-02 重复提交只读原收据；不二次 submit/不发奖励', () => {
  const commission = commissionFor(professions[0], 1);
  const run = makeRun(commission, CAREER_A, 'active', 'repeat-submit');
  const ready = baseInput(commission.commissionId, {
    objectiveMet: true,
    continuations: { ok: true, careerId: CAREER_A, runs: [run] },
  });
  assert.equal(assertAction(resolver.chooseAction(ready)).kind, 'submit-commission');
  const after = {
    ...ready,
    clearedIds: [commission.commissionId],
    continuations: { ok: true, careerId: CAREER_A, runs: [{ ...run, status: 'claimed' }] },
  };
  for (let i = 0; i < 3; i += 1) {
    assert.deepEqual(assertAction(resolver.chooseAction(after)), {
      kind: 'view-receipt', commissionId: commission.commissionId, runId: run.runId, ticketId: run.ticketId,
    });
  }
});

check('ERROR-01 未知/缺失/畸形 ID 与恶意 getter 只返回可恢复结果，不抛出', () => {
  const commission = commissionFor(professions[0], 1);
  for (const commissionId of [undefined, null, '', 'bad id', 'x'.repeat(121)]) {
    const input = baseInput(commissionId);
    assert.doesNotThrow(() => resolver.commissionStatus(input));
    assert.doesNotThrow(() => resolver.chooseAction(input));
    assert.equal(assertAction(resolver.chooseAction(input)).kind, 'no-action');
  }
  const missingCatalog = baseInput(commission.commissionId, { catalog, commissionId: 'unknown.T1' });
  assert.equal(assertStatus(resolver.commissionStatus(missingCatalog)).status, 'locked');
  const hostile = {};
  Object.defineProperty(hostile, 'commissionId', { enumerable: true, get() { throw new Error('hostile-getter'); } });
  assert.deepEqual(assertStatus(resolver.commissionStatus(hostile)), { status: 'locked', reason: 'invalid-input' });
  assert.deepEqual(assertAction(resolver.chooseAction(hostile)), { kind: 'no-action', reason: 'invalid-input' });
  for (const value of [null, undefined, 'bad', 7, []]) {
    assert.deepEqual(assertStatus(resolver.commissionStatus(value)), { status: 'locked', reason: 'invalid-input' });
    assert.deepEqual(assertAction(resolver.chooseAction(value)), { kind: 'no-action', reason: 'invalid-input' });
  }
});

check('NAV-01 取消/关闭有 returnTo 才 return-to；缺目标可恢复 no-action', () => {
  const commission = commissionFor(professions[0], 1);
  for (const flag of ['cancel', 'dismissed', 'returnRequested']) {
    const input = baseInput(commission.commissionId, { [flag]: true, returnTo: 'games/star-raid.html' });
    assert.deepEqual(assertAction(resolver.chooseAction(input)), { kind: 'return-to' });
    assert.deepEqual(assertAction(resolver.chooseAction({ ...input, returnTo: '' })), {
      kind: 'no-action', reason: 'return-target-missing',
    });
  }
});

check('NAV-02 returnTo 只是回退导航，不覆盖真实 start/resume，也不授权未知 ID', () => {
  const commission = commissionFor(professions[0], 1);
  const available = baseInput(commission.commissionId, {
    availableIds: [commission.commissionId], returnTo: 'town',
  });
  assert.equal(assertAction(resolver.chooseAction(available)).kind, 'start-commission');
  const run = makeRun(commission, CAREER_A, 'active', 'nav');
  const live = baseInput(commission.commissionId, {
    continuations: { ok: true, careerId: CAREER_A, runs: [run] }, returnTo: 'town',
  });
  assert.equal(assertAction(resolver.chooseAction(live)).kind, 'resume-commission');
  assert.deepEqual(assertAction(resolver.chooseAction(baseInput('unknown.T1', { returnTo: 'town' }))), { kind: 'return-to' });
});

check('DEFER-01 已知邀请可 defer；live/terminal 不允许把 defer 当业务动作', () => {
  const commission = commissionFor(professions[0], 1);
  const discovered = baseInput(commission.commissionId, {
    catalog,
    professionState: { professionProgress: { [commission.professionId]: { state: 'read' } } },
    defer: true,
  });
  assert.deepEqual(assertAction(resolver.chooseAction(discovered)), {
    kind: 'defer-invitation', commissionId: commission.commissionId, reason: 'invitation-deferred',
  });
  const run = makeRun(commission, CAREER_A, 'active', 'no-defer-live');
  const live = baseInput(commission.commissionId, {
    continuations: { ok: true, careerId: CAREER_A, runs: [run] }, defer: true,
  });
  assert.deepEqual(assertAction(resolver.chooseAction(live)), { kind: 'no-action', reason: 'live-run-must-resume' });
  const terminal = baseInput(commission.commissionId, { clearedIds: [commission.commissionId], defer: true });
  assert.equal(assertAction(resolver.chooseAction(terminal)).kind, 'no-action');
});

check('DERIVE-01 省略 commissionId 时只从唯一 live/唯一 available 派生，多个候选不盲选', () => {
  const first = commissionFor(professions[0], 1);
  const second = commissionFor(professions[1], 1);
  const run = makeRun(first, CAREER_A, 'active', 'derive');
  const live = baseInput(undefined, { continuations: { ok: true, careerId: CAREER_A, runs: [run] } });
  assert.equal(assertAction(resolver.chooseAction(live)).commissionId, first.commissionId);
  const one = baseInput(undefined, { availableIds: [first.commissionId] });
  assert.equal(assertAction(resolver.chooseAction(one)).commissionId, first.commissionId);
  const many = baseInput(undefined, { availableIds: [first.commissionId, second.commissionId] });
  assert.deepEqual(assertAction(resolver.chooseAction(many)), { kind: 'no-action', reason: 'missing-commission-id' });
});

/* ------------------------------------------------------------------ *
 * 240 个真实有向职业组合：A live 不变，B 独立发现/阅读/接受/开始/搁置/恢复
 * ------------------------------------------------------------------ */

for (const professionA of professions) {
  check(`PAIR-240 ${professionA} → 其余职业`, () => {
    const commissionA = commissionFor(professionA, 2);
    const runA = makeRun(commissionA, CAREER_A, 'active', `A-${professionA}`);
    const ticketA = makeTicket(runA);
    const receiptA = { receiptId: `receipt-${professionA}`, credits: commissionA.reward.credits };
    const originalRunA = clone(runA);
    const originalTicketA = clone(ticketA);
    const originalRewardA = clone(commissionA.reward);

    for (const professionB of professions) {
      if (professionB === professionA) continue;
      const commissionB = commissionFor(professionB, 1);
      const label = `${professionA} -> ${professionB}`;
      let state = {
        professionVersion: 1,
        professionProgress: {
          [professionA]: { state: 'accepted' },
          [professionB]: { state: 'undiscovered' },
        },
      };
      let availableIds = [commissionA.commissionId];
      let deferredIds = [];
      let runs = [runA];
      const invoke = (commissionId, patch) => resolver.chooseAction(baseInput(commissionId, {
        catalog,
        professionState: state,
        availableIds,
        deferredIds,
        continuations: { ok: true, careerId: CAREER_A, runs },
        ...(patch || {}),
      }));
      const assertAUnchanged = () => {
        assert.deepEqual(runA, originalRunA, `${label}: A run mutated`);
        assert.deepEqual(ticketA, originalTicketA, `${label}: A ticket mutated`);
        assert.deepEqual(commissionA.reward, originalRewardA, `${label}: A reward mutated`);
        assert.deepEqual(receiptA, { receiptId: `receipt-${professionA}`, credits: originalRewardA.credits }, `${label}: A receipt mutated`);
        assert.deepEqual(runs[0], originalRunA, `${label}: A continuation mutated`);
      };

      assert.equal(assertAction(invoke(commissionA.commissionId, { ticket: ticketA }), label).kind, 'resume-commission', label);
      assert.equal(assertStatus(resolver.commissionStatus(baseInput(commissionB.commissionId, {
        catalog, professionState: state, availableIds,
        continuations: { ok: true, careerId: CAREER_A, runs },
      })), label).status, 'not-discovered', label);
      assert.equal(assertAction(invoke(commissionB.commissionId), label).kind, 'no-action', label);
      assertAUnchanged();

      state = clone(state);
      state.professionProgress[professionB].state = 'glimpsed';
      assert.equal(assertAction(invoke(commissionB.commissionId), label).kind, 'no-action', label);
      state.professionProgress[professionB].state = 'read';
      assert.equal(assertStatus(resolver.commissionStatus(baseInput(commissionB.commissionId, {
        catalog, professionState: state, availableIds,
        continuations: { ok: true, careerId: CAREER_A, runs },
      })), label).status, 'not-accepted', label);
      assertAUnchanged();

      state.professionProgress[professionB].state = 'accepted';
      availableIds = [commissionA.commissionId, commissionB.commissionId];
      assert.equal(assertAction(invoke(commissionB.commissionId), label).kind, 'start-commission', label);
      deferredIds = [commissionB.commissionId];
      assert.equal(assertAction(invoke(commissionB.commissionId, { defer: true }), label).kind, 'defer-invitation', label);
      assert.equal(assertAction(invoke(commissionB.commissionId), label).reason, 'deferred', label);
      deferredIds = [];
      assert.equal(assertAction(invoke(commissionB.commissionId, { resumeDeferred: true }), label).kind, 'start-commission', label);
      assertAUnchanged();

      const runB = makeRun(commissionB, CAREER_A, 'issued', `B-${professionB}`);
      runs = [runA, runB];
      const resumedB = assertAction(invoke(commissionB.commissionId, { ticket: makeTicket(runB) }), label);
      assert.equal(resumedB.kind, 'resume-commission', label);
      assert.equal(resumedB.runId, runB.runId, label);
      assert.equal(resumedB.ticketId, runB.ticketId, label);
      assert.equal(assertAction(invoke(commissionA.commissionId, { ticket: ticketA }), label).runId, runA.runId, label);
      assertAUnchanged();
      pairPassed += 1;
    }
  });
}

check('PAIR-240 目录驱动计数为 16×15=240，且每个有向组合完整通过', () => {
  assert.equal(professions.length, 16, 'real registry profession count changed; review expected pair budget');
  assert.equal(pairPassed, professions.length * (professions.length - 1));
  assert.equal(pairPassed, 240);
});

console.log(`action-resolver: ${passed}/${total} checks passed; ${pairPassed}/240 directed profession pairs passed`);
if (failures.length) {
  console.error(`failure fingerprints:\n${failures.join('\n')}`);
  process.exitCode = 1;
}
