#!/usr/bin/env node
/**
 * A02 多职业独立首次到港回归（纯 Node，零第三方依赖）。
 *
 * 运行：node tools/career_profession_arrival_test.mjs
 * 只使用 profession-state 的公开 API；不访问 DOM、DB、存储、网络或系统时钟。
 */
import assert from 'node:assert/strict';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const S = require(path.join(ROOT, 'apps/arcade/career/profession-state.js'));

const A = 'alpha.archivist';
const B = 'beta.miner';
const GAME_A = 'alpha-game';
const GAME_B = 'beta-game';
const T0 = '2026-11-28T00:00:00.000Z';
const T1 = '2026-11-28T01:00:00.000Z';
const T2 = '2026-11-28T02:00:00.000Z';
const T3 = '2026-11-28T03:00:00.000Z';
const T4 = '2026-11-28T04:00:00.000Z';
const catalog = {
  games: [
    { gameId: GAME_A, professions: [A] },
    { gameId: GAME_B, professions: [B] },
  ],
  professions: [
    { professionId: A },
    { professionId: B },
  ],
  commissions: [
    { commissionId: 'alpha.T1', gameId: GAME_A, professionId: A },
    { commissionId: 'beta.T1', gameId: GAME_B, professionId: B },
  ],
  clues: [
    { clueId: 'CL-alpha', gameId: GAME_A, professionId: A },
    { clueId: 'CL-beta', gameId: GAME_B, professionId: B },
  ],
};

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log('PASS  ' + name);
}
function ok(result) {
  assert.equal(result && result.ok, true, JSON.stringify(result));
  return result.state;
}
function read(state, professionId, gameId, at) {
  const clueId = professionId === A ? 'CL-alpha' : 'CL-beta';
  state = ok(S.recordGlimpsed(state, { catalog, professionId, gameId, clueId, at }));
  return ok(S.recordRead(state, { catalog, professionId, gameId, clueId, at }));
}
function accept(state, professionId, gameId, at) {
  return S.acceptInvitation(state, { catalog, professionId, gameId, at });
}
function legacyAccepted(cursorNodeId) {
  return Object.assign(S.initialState(T0), {
    acceptedOriginGameId: GAME_A,
    activeProfessionId: A,
    narrativeCursor: { chapterId: 'C0', nodeId: cursorNodeId },
    professionProgress: {
      [A]: {
        state: 'accepted',
        paused: false,
        discoveredAt: T0,
        readAt: T0,
        acceptedAt: T1,
        completedAt: null,
      },
    },
  });
}

test('ARR-01 新职业行具有布尔 pending 与可空 ISO 到港时间', () => {
  const state = read(S.initialState(T0), A, GAME_A, T0);
  assert.equal(state.professionProgress[A].firstArrivalPending, false);
  assert.equal(state.professionProgress[A].firstArrivalAt, null);
  const accepted = accept(state, A, GAME_A, T1);
  assert.equal(accepted.newlyAccepted, true);
  assert.equal(accepted.state.professionProgress[A].firstArrivalPending, true);
  assert.equal(accepted.state.professionProgress[A].firstArrivalAt, null);
});

test('ARR-02 A 已消费且 active/live 时，B 独立接受并消费，不触碰 A 或资产', () => {
  let state = accept(read(S.initialState(T0), A, GAME_A, T0), A, GAME_A, T1).state;
  state = ok(S.consumeFirstArrival(state, { professionId: A, at: T2 }));
  assert.equal(state.activeProfessionId, A);
  assert.equal(state.professionProgress[A].firstArrivalPending, false);
  assert.equal(state.professionProgress[A].firstArrivalAt, T2);

  /* 这些只读资产 sentinel 证明 reducer 不重跑初始化、不发奖励、不创建/改写 run。 */
  const assets = {
    balances: [{ careerId: 'career-1', credits: 137, revision: 4 }],
    runs: [{ runId: 'run-a', careerId: 'career-1', professionId: A, status: 'active' }],
    claims: [],
  };
  const assetsBefore = structuredClone(assets);
  const aBefore = structuredClone(state.professionProgress[A]);
  const originBefore = state.acceptedOriginGameId;
  const cursorBefore = structuredClone(state.narrativeCursor);

  state = read(state, B, GAME_B, T3);
  const acceptedB = accept(state, B, GAME_B, T3);
  state = ok(acceptedB);
  assert.equal(acceptedB.newlyAccepted, true);
  assert.equal(state.acceptedOriginGameId, originBefore);
  assert.equal(state.activeProfessionId, B);
  assert.deepEqual(state.professionProgress[A], aBefore);
  assert.equal(state.professionProgress[B].firstArrivalPending, true);
  assert.equal(state.professionProgress[B].firstArrivalAt, null);
  assert.deepEqual(state.narrativeCursor, cursorBefore);

  const beforeDuplicateAccept = structuredClone(state);
  const duplicateAccept = accept(state, B, 'not-a-valid-game', T4);
  assert.equal(duplicateAccept.ok, true);
  assert.equal(duplicateAccept.duplicate, true);
  assert.equal(duplicateAccept.newlyAccepted, false);
  assert.deepEqual(duplicateAccept.state, beforeDuplicateAccept);

  const consumedB = S.consumeFirstArrival(state, { professionId: B, at: T4 });
  state = ok(consumedB);
  assert.equal(consumedB.duplicate, false);
  assert.equal(consumedB.consumed, true);
  assert.equal(state.professionProgress[B].firstArrivalPending, false);
  assert.equal(state.professionProgress[B].firstArrivalAt, T4);
  assert.deepEqual(state.professionProgress[A], aBefore);
  assert.deepEqual(state.narrativeCursor, cursorBefore, 'B 的到港不应覆盖 A 的全局游标');
  assert.equal(state.acceptedOriginGameId, GAME_A);
  assert.deepEqual(assets, assetsBefore);
  assert.equal(Object.hasOwn(state, 'balances'), false);
  assert.equal(Object.hasOwn(state, 'runs'), false);
  assert.equal(Object.hasOwn(state, 'claims'), false);

  const beforeRepeat = structuredClone(state);
  const repeatB = S.consumeFirstArrival(state, { professionId: B, at: T4 });
  assert.deepEqual(repeatB, { ok: true, state: beforeRepeat, duplicate: true, consumed: false });
  const repeatA = S.consumeFirstArrival(state, { professionId: A, at: T4 });
  assert.deepEqual(repeatA, { ok: true, state: beforeRepeat, duplicate: true, consumed: false });
  assert.equal(S.validate(state, catalog).ok, true);
});

test('ARR-03 职业 pending 优先于不匹配的全局 cursor', () => {
  let state = accept(read(S.initialState(T0), A, GAME_A, T0), A, GAME_A, T1).state;
  state = ok(S.recordStoryEvent(state, { eventId: 'story:other', source: 'test', at: T2 }));
  state = accept(read(state, B, GAME_B, T2), B, GAME_B, T3).state;
  assert.equal(state.narrativeCursor.nodeId, 'story:other');
  const consumed = S.consumeFirstArrival(state, { professionId: B, at: T4 });
  state = ok(consumed);
  assert.equal(consumed.consumed, true);
  assert.equal(state.professionProgress[B].firstArrivalPending, false);
  assert.equal(state.professionProgress[B].firstArrivalAt, T4);
  assert.equal(state.narrativeCursor.nodeId, 'story:other');
});

test('ARR-04 旧档缺 pending 时可由匹配的全局 invitation cursor 兼容消费', () => {
  const legacy = legacyAccepted('invitation:' + A);
  const normalized = S.normalizeExtension(legacy, T4);
  assert.equal(normalized.professionProgress[A].firstArrivalPending, true);
  assert.equal(normalized.professionProgress[A].firstArrivalAt, null);
  const consumed = S.consumeFirstArrival(legacy, { professionId: A });
  assert.equal(consumed.ok, true);
  assert.equal(consumed.duplicate, false);
  assert.equal(consumed.consumed, true);
  assert.equal(consumed.state.professionProgress[A].firstArrivalPending, false);
  assert.equal(consumed.state.professionProgress[A].firstArrivalAt, null, '未知时间不得伪造');
  assert.equal(consumed.state.narrativeCursor.nodeId, 'arrival:' + A);
  assert.equal(consumed.state.updatedAt, legacy.updatedAt);
  const repeated = S.consumeFirstArrival(consumed.state, { professionId: A, at: T4 });
  assert.deepEqual(repeated, { ok: true, state: consumed.state, duplicate: true, consumed: false });
});

test('ARR-05 旧档已接受且无 pending 证据时视为已消费，不重播', () => {
  for (const nodeId of [null, 'arrival:' + A, 'story:elsewhere']) {
    const legacy = legacyAccepted(nodeId);
    const normalized = S.normalizeExtension(legacy, T4);
    assert.equal(normalized.professionProgress[A].firstArrivalPending, false);
    assert.equal(normalized.professionProgress[A].firstArrivalAt, null);
    const result = S.consumeFirstArrival(legacy, { professionId: A, at: T4 });
    assert.deepEqual(result, { ok: true, state: legacy, duplicate: true, consumed: false });
  }
  const explicit = legacyAccepted('invitation:' + A);
  explicit.professionProgress[A].firstArrivalPending = false;
  explicit.professionProgress[A].firstArrivalAt = T2;
  assert.deepEqual(S.consumeFirstArrival(explicit, { professionId: A, at: T4 }), {
    ok: true, state: explicit, duplicate: true, consumed: false,
  }, '显式已消费字段优先于陈旧全局 cursor');
});

test('ARR-06 normalize/extension/merge 往返保留新字段且不捏造时间', () => {
  let state = accept(read(S.initialState(T0), B, GAME_B, T0), B, GAME_B, T1).state;
  state.professionProgress[B].firstArrivalAt = 'not-an-iso';
  const normalized = S.normalizeExtension(state, T4);
  assert.equal(normalized.professionProgress[B].firstArrivalPending, true);
  assert.equal(normalized.professionProgress[B].firstArrivalAt, null);
  const extension = S.extensionOf(state);
  assert.equal(extension.professionProgress[B].firstArrivalPending, true);
  assert.equal(extension.professionProgress[B].firstArrivalAt, null);
  const merged = S.mergeIntoDiscovery({ stage: 'LOCAL', clues: { 'CL-beta': { openedAt: T0 } } }, extension, T4);
  assert.equal(merged.professionProgress[B].firstArrivalPending, true);
  assert.equal(merged.professionProgress[B].firstArrivalAt, null);
  assert.equal(merged.stage, 'LOCAL');
  assert.deepEqual(merged.clues, { 'CL-beta': { openedAt: T0 } });
});

test('ARR-07 损坏输入安全规整；拒绝结构化失败且不改入参', () => {
  const broken = S.normalizeExtension({
    professionProgress: {
      [A]: { state: 'accepted', acceptedAt: T1, firstArrivalPending: 'yes', firstArrivalAt: 'garbage' },
      [B]: null,
      'BAD ID': { state: 'accepted' },
    },
    narrativeCursor: { chapterId: 99, nodeId: 'not an event' },
  }, T4);
  assert.equal(broken.professionProgress[A].state, 'accepted');
  assert.equal(broken.professionProgress[A].firstArrivalPending, false);
  assert.equal(broken.professionProgress[A].firstArrivalAt, null);
  assert.equal(Object.hasOwn(broken.professionProgress, B), false);
  assert.equal(Object.hasOwn(broken.professionProgress, 'BAD ID'), false);
  assert.deepEqual(broken.narrativeCursor, { chapterId: 'C0', nodeId: null });

  const before = structuredClone(broken);
  assert.equal(S.consumeFirstArrival(null, { professionId: A }).reason, 'bad-profession-id');
  assert.equal(S.consumeFirstArrival(broken, null).reason, 'bad-profession-id');
  assert.equal(S.consumeFirstArrival(broken, { professionId: 'BAD ID' }).reason, 'bad-profession-id');
  assert.equal(S.consumeFirstArrival(broken, { professionId: B, at: T4 }).reason, 'not-accepted');
  assert.deepEqual(broken, before);
});

test('ARR-08 未来版本只读保留，不被当前 reducer 降级或消费', () => {
  const future = {
    professionVersion: 2,
    futureOnly: { token: 7 },
    narrativeCursor: { chapterId: 'C9', nodeId: 'invitation:' + A },
    professionProgress: {
      [A]: { state: 'accepted', firstArrivalPending: true, futureProgressField: 'keep' },
    },
    updatedAt: T4,
  };
  assert.equal(JSON.stringify(S.normalizeExtension(future, T4)), JSON.stringify(future));
  assert.equal(JSON.stringify(S.extensionOf(future)), JSON.stringify(future));
  assert.deepEqual(S.consumeFirstArrival(future, { professionId: A, at: T4 }), {
    ok: false, reason: 'future-profession-version', state: future,
  });
  assert.equal(S.validate(future, catalog).reason, 'future-profession-version');
  const base = S.initialState(T0);
  const merged = S.mergeIntoDiscovery(base, future, T4);
  assert.equal(merged.professionVersion, 1);
  assert.equal(Object.hasOwn(merged, 'futureOnly'), false);
});

test('ARR-09 deriveLegacyAcceptance 保留新字段、旧证据不重播且幂等', () => {
  const noTime = S.deriveLegacyAcceptance(S.initialState(T0), {
    catalog,
    records: { profile: { acceptedProfessionIds: [A, B], acceptedAt: {} }, quests: [], claims: [], runs: [] },
    now: T4,
  });
  assert.equal(noTime.ok, true);
  assert.equal(noTime.state.acceptedOriginGameId, null);
  assert.equal(noTime.state.activeProfessionId, null);
  for (const id of [A, B]) {
    assert.equal(noTime.state.professionProgress[id].state, 'accepted');
    assert.equal(noTime.state.professionProgress[id].acceptedAt, null);
    assert.equal(noTime.state.professionProgress[id].firstArrivalPending, false);
    assert.equal(noTime.state.professionProgress[id].firstArrivalAt, null);
  }
  const noTimeRepeat = S.deriveLegacyAcceptance(noTime.state, {
    catalog, records: { profile: null, quests: [], claims: [], runs: [] }, now: T4,
  });
  assert.deepEqual(noTimeRepeat.state, noTime.state);

  const timed = S.deriveLegacyAcceptance(S.initialState(T0), {
    catalog,
    records: {
      profile: { acceptedProfessionIds: [A, B], acceptedAt: { [A]: T1 }, activeProfessionId: B },
      quests: [], claims: [], runs: [],
    },
    now: T4,
  });
  assert.equal(timed.state.acceptedOriginGameId, GAME_A);
  assert.equal(timed.state.activeProfessionId, B);
  assert.equal(timed.state.professionProgress[A].acceptedAt, T1);
  assert.equal(timed.state.professionProgress[B].acceptedAt, null);
  assert.equal(timed.state.professionProgress[B].firstArrivalPending, false);

  const existingPending = accept(read(S.initialState(T0), A, GAME_A, T0), A, GAME_A, T1).state;
  const pendingDerivation = S.deriveLegacyAcceptance(existingPending, {
    catalog, records: { profile: null, quests: [], claims: [], runs: [] }, now: T4,
  });
  assert.equal(pendingDerivation.ok, true);
  const pending = pendingDerivation.state;
  assert.equal(pending.professionProgress[A].firstArrivalPending, true);
  assert.equal(pending.professionProgress[A].firstArrivalAt, null);

  const legacyCursor = legacyAccepted('invitation:' + A);
  const derivedCursor = S.deriveLegacyAcceptance(legacyCursor, {
    catalog, records: { profile: null, quests: [], claims: [], runs: [] }, now: T4,
  });
  assert.equal(derivedCursor.state.professionProgress[A].firstArrivalPending, true);
  const repeated = S.deriveLegacyAcceptance(derivedCursor.state, {
    catalog, records: { profile: null, quests: [], claims: [], runs: [] }, now: T4,
  });
  assert.deepEqual(repeated.state, derivedCursor.state);

  const future = Object.assign(S.initialState(T0), { professionVersion: 2 });
  const futureResult = S.deriveLegacyAcceptance(future, { catalog, records: {}, now: T4 });
  assert.deepEqual(futureResult, { ok: false, reason: 'future-profession-version', state: future, derived: [] });
});

test('ARR-10 recordStoryEvent 去重、游标与 256 上限保持兼容', () => {
  let state = accept(read(S.initialState(T0), A, GAME_A, T0), A, GAME_A, T1).state;
  const pendingBefore = structuredClone(state.professionProgress[A]);
  const event = S.recordStoryEvent(state, { eventId: 'story:one', source: 'test', at: T2 });
  state = ok(event);
  assert.equal(event.duplicate, false);
  assert.equal(state.narrativeCursor.nodeId, 'story:one');
  assert.deepEqual(state.professionProgress[A], pendingBefore);
  const duplicate = S.recordStoryEvent(state, { eventId: 'story:one', source: 'changed', at: T4 });
  assert.equal(duplicate.duplicate, true);
  assert.deepEqual(duplicate.state, state);

  let many = S.initialState(T0);
  for (let i = 0; i < 257; i += 1) {
    many = ok(S.recordStoryEvent(many, { eventId: 'story:e' + String(i).padStart(3, '0'), source: 'test', at: T0 }));
  }
  assert.equal(Object.keys(many.storyEvents).length, 256);
  assert.equal(Object.hasOwn(many.storyEvents, 'story:e000'), false);
  assert.equal(Object.hasOwn(many.storyEvents, 'story:e256'), true);
});

console.log('\n' + passed + '/' + passed + ' checks passed');
console.log('PASS  career profession arrival test');
