#!/usr/bin/env node
/** D08 continuity resolver gate: explicit triggers, prior facts and state fallbacks. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const content = JSON.parse(fs.readFileSync(path.join(repo, 'apps/arcade/career/content/story-continuity.json'), 'utf8'));
const mod = await import(pathToFileURL(path.join(repo, 'apps/arcade/career/story-continuity.js')).href);
const api = mod.default || mod;
const expected = [
  { id: 'E01', games: ['pendulum-tower', 'star-raid'], trigger: { kind: 'arrival', gameId: 'star-raid' }, facts: ['pendulum-tower.T2'] },
  { id: 'E02', games: ['star-raid', 'pendulum-tower'], trigger: { kind: 'commission-start', commissionId: 'pendulum-tower.T2' }, facts: ['star-raid.T2'] },
  { id: 'E03', games: ['memory-flip', 'solitaire'], trigger: { kind: 'receipt', commissionId: 'solitaire.T3' }, facts: ['memory-flip.T2'] },
  { id: 'E04', games: ['solitaire', 'memory-flip'], trigger: { kind: 'commission-start', commissionId: 'memory-flip.T3' }, facts: ['solitaire.T3'] },
  { id: 'E05', games: ['merge-2048', 'mole-whack'], trigger: { kind: 'receipt', commissionId: 'mole-whack.T3' }, facts: ['merge-2048.T3'] },
  { id: 'E06', games: ['mole-whack', 'merge-2048'], trigger: { kind: 'commission-start', commissionId: 'merge-2048.T4' }, facts: ['mole-whack.T3'] },
  { id: 'E07', games: ['snowbells', 'snake-run'], trigger: { kind: 'receipt', commissionId: 'snake-run.T3' }, facts: ['snowbells.T3'] },
  { id: 'E08', games: ['snake-run', 'snowbells'], trigger: { kind: 'receipt', commissionId: 'snowbells.T3' }, facts: ['snake-run.T3'] },
  { id: 'E09', games: ['gravity-flip', 'shadow-leap'], trigger: { kind: 'receipt', commissionId: 'shadow-leap.T2' }, facts: ['gravity-flip.T3'] },
  { id: 'E10', games: ['shadow-leap', 'gravity-flip'], trigger: { kind: 'receipt', commissionId: 'gravity-flip.T3' }, facts: ['shadow-leap.T2'] },
  { id: 'E11', games: ['gold-miner', 'block-drop'], trigger: { kind: 'receipt', commissionId: 'block-drop.T2' }, facts: ['gold-miner.T2'] },
  { id: 'E12', games: ['block-drop', 'road-rush'], trigger: { kind: 'receipt', commissionId: 'road-rush.T3' }, facts: ['block-drop.T3'] },
  { id: 'E13', games: ['road-rush', 'block-drop'], trigger: { kind: 'commission-start', commissionId: 'block-drop.T4' }, facts: ['road-rush.T3'] },
  { id: 'E14', games: ['gomoku', 'blackjack'], trigger: { kind: 'receipt', commissionId: 'blackjack.T3' }, facts: ['gomoku.T2'] },
  { id: 'E15', games: ['brick-breaker', 'shadow-leap'], trigger: { kind: 'commission-start', commissionId: 'shadow-leap.T3' }, facts: ['brick-breaker.T3'] },
  { id: 'E16', games: ['blackjack', 'gomoku'], trigger: { kind: 'receipt', commissionId: 'gomoku.T3' }, facts: ['blackjack.T3'] },
];
const settled = (facts) => Object.fromEntries(facts.map((token) => [token, true]));
const inputFor = (row, overrides = {}) => ({ acceptedGameIds: row.games, facts: settled(row.facts), trigger: row.trigger, ...overrides });
let checks = 0;
const check = (name, fn) => { fn(); checks += 1; console.log('PASS  ' + name); };

check('CONT-01 16 条交汇与 15 条状态文案完整且逐字来自源', () => {
  assert.equal(content.draftVersion, '0.25.0');
  assert.equal(content.crossovers.length, 16);
  assert.deepEqual(content.crossovers.map((row) => row.id), Array.from({ length: 16 }, (_, i) => `E${String(i + 1).padStart(2, '0')}`));
  assert.equal(Object.keys(content.states).length, 15);
  for (const row of content.crossovers) {
    assert.ok(row.fact && row.conditional && row.fallback, row.id);
    assert.deepEqual(api.triggerOf(content, row.id), expected.find((item) => item.id === row.id).trigger, row.id);
    assert.deepEqual(api.requiredFacts(row), expected.find((item) => item.id === row.id).facts, row.id);
    assert.ok(!/\{\{|\[\[|C[0-5]\./.test(row.conditional + row.fallback), row.id + ' internal token');
  }
});

check('CONT-02 双方已接受且事实成立才显示条件对白', () => {
  for (const [index, row] of content.crossovers.entries()) {
    const result = api.resolveCrossover(content, row.id, inputFor(expected[index]));
    assert.deepEqual(result, { id: row.id, text: row.conditional, conditional: true, requiredFacts: expected[index].facts });
  }
});

check('CONT-03 同一对已接受但事实未成立只显示基础对白', () => {
  for (const [index, row] of content.crossovers.entries()) {
    const input = inputFor(expected[index]);
    const result = api.resolveCrossover(content, row.id, { ...input, facts: {} });
    assert.deepEqual(result, { id: row.id, text: row.fallback, conditional: false, requiredFacts: expected[index].facts });
    for (const fact of expected[index].facts) {
      assert.equal(api.resolveCrossover(content, row.id, { ...input, facts: { [fact]: false } }).text, row.fallback);
      assert.equal(api.resolveCrossover(content, row.id, { ...input, facts: { [fact]: 1 } }).text, row.fallback);
    }
    const trigger = input.trigger.kind === 'arrival' ? [input.trigger.gameId] : [input.trigger.commissionId];
    assert.equal(api.resolveCrossover(content, row.id, { ...input, facts: settled(trigger) }).text, row.fallback);
  }
});

check('CONT-04 任一职业未接受不暴露跨职业引用', () => {
  for (const [index, row] of content.crossovers.entries()) {
    const input = inputFor(expected[index]);
    for (const gameId of expected[index].games) {
      assert.equal(api.resolveCrossover(content, row.id, { ...input, acceptedGameIds: [gameId] }), null);
    }
    assert.equal(api.resolveCrossover(content, row.id, { ...input, acceptedGameIds: [] }), null);
  }
});

check('CONT-05 未知 ID/损坏输入不抛且不强造文案', () => {
  const validInput = inputFor(expected[0]);
  for (const [badContent, id, input] of [
    [null, 'E01', validInput], [{}, 'E01', validInput], [content, 'E99', validInput], [content, null, validInput],
    [content, 'E01', null], [content, 'E01', {}], [content, 'E01', { ...validInput, trigger: null }],
    [content, 'E01', { ...validInput, trigger: {} }], [content, 'E01', { ...validInput, trigger: { kind: 'arrival' } }],
    [content, 'E01', { ...validInput, trigger: { kind: 'arrival', gameId: '' } }],
    [content, 'E01', { ...validInput, trigger: { kind: 'receipt', commissionId: 'bad' } }],
    [content, 'E01', { ...validInput, acceptedGameIds: 'star-raid' }],
    [content, 'E01', { ...validInput, acceptedGameIds: expected[0].games.concat(null) }],
    [content, 'E01', { ...validInput, facts: null }], [content, 'E01', { ...validInput, facts: [] }],
    [{ ...content, crossovers: [{ ...content.crossovers[0], requiredFacts: [] }] }, 'E01', validInput],
    [{ ...content, crossovers: [{ ...content.crossovers[0], requiredFacts: ['bad'] }] }, 'E01', validInput],
    [{ ...content, crossovers: [{ ...content.crossovers[0], requiredFacts: ['pendulum-tower.T2', 'pendulum-tower.T2'] }] }, 'E01', validInput],
    [{ ...content, crossovers: [{ ...content.crossovers[0], trigger: { kind: 'arrival', gameId: 'star-raid', commissionId: 'star-raid.T2' } }] }, 'E01', validInput],
    [{ ...content, crossovers: [{ ...content.crossovers[0], conditional: null }] }, 'E01', validInput],
    [{ ...content, crossovers: [{ ...content.crossovers[1], trigger: { kind: 'receipt', commissionId: 'pendulum-tower.T2' }, requiredFacts: ['pendulum-tower.T2'] }] }, 'E02', inputFor(expected[1], { trigger: { kind: 'receipt', commissionId: 'pendulum-tower.T2' } })],
    [{ ...content, crossovers: [{ ...content.crossovers[0], trigger: { kind: 'arrival', gameId: 'star-raid', fact: 'ignored' } }] }, 'E01', validInput],
    [{ ...content, crossovers: [content.crossovers[0], content.crossovers[0]] }, 'E01', validInput],
  ]) assert.equal(api.resolveCrossover(badContent, id, input), null, 'corrupt case ' + id + ' / ' + JSON.stringify(input));
  for (const [index, row] of content.crossovers.entries()) {
    const input = inputFor(expected[index]);
    const wrongKind = { ...input.trigger, kind: input.trigger.kind === 'receipt' ? 'commission-start' : 'receipt' };
    assert.equal(api.resolveCrossover(content, row.id, { ...input, trigger: wrongKind }), null, row.id + ' wrong kind');
    const wrongTarget = input.trigger.kind === 'arrival'
      ? { kind: 'arrival', gameId: 'not-the-game' }
      : { kind: input.trigger.kind, commissionId: input.trigger.commissionId + '.other' };
    assert.equal(api.resolveCrossover(content, row.id, { ...input, trigger: wrongTarget }), null, row.id + ' wrong target');
    const wrongAction = input.trigger.kind === 'arrival'
      ? { kind: 'receipt', commissionId: 'star-raid.T2' }
      : { kind: 'arrival', gameId: expected[index].games[1] };
    assert.equal(api.resolveCrossover(content, row.id, { ...input, trigger: wrongAction }), null, row.id + ' wrong action');
    assert.equal(api.resolveCrossover(content, row.id, {
      ...input,
      trigger: { ...wrongAction, ...(input.trigger.kind === 'arrival' ? { commissionId: input.trigger.commissionId } : { gameId: input.trigger.gameId }) },
    }), null, row.id + ' mixed action');
  }
  assert.equal(api.triggerOf(null, 'E01'), null);
  assert.equal(api.triggerOf(content, 'E99'), null);
    assert.equal(api.triggerOf({ ...content, crossovers: [{ ...content.crossovers[0], conditional: null }] }, 'E01'), null);
    assert.equal(api.resolveCrossover(content, 'E01', Object.freeze({ ...validInput, acceptedGameIds: Object.freeze(validInput.acceptedGameIds), facts: Object.freeze(validInput.facts), trigger: Object.freeze(validInput.trigger) })).conditional, true);
    assert.equal(api.resolveCrossover(content, 'E01', { ...validInput, facts: Object.create({ 'pendulum-tower.T2': true }) }).conditional, false);
  assert.equal(api.resolveState(content, 'missing'), null);
});

check('CONT-06 状态文案保留原 CTA 且不泄漏内部状态词', () => {
  const row = api.resolveState(content, '迁移旧档');
  assert.ok(row.text && row.text.includes('旧值班册'));
  const all = Object.values(content.states).map((item) => item.text + item.cta).join('\n');
  assert.ok(!/localStorage|IndexedDB|careerId|runId|ticket/.test(all));
});

check('CONT-07 15 条状态文案均有生产映射与投影出口', () => {
  const bridge = fs.readFileSync(path.join(repo, 'apps/arcade/career/bridge.js'), 'utf8');
  for (const key of Object.keys(content.states)) assert.ok(bridge.includes("'" + key + "'"), key + ' missing production mapping');
  assert.ok(bridge.includes('story.recoveryStates'));
  assert.ok(bridge.includes('continuity.resolveState'));
});

check('CONT-08 已接受、搁置和空态保留各自的正文与按钮契约', () => {
  for (const key of ['职业搁置', '前置尚未达标']) assert.ok(api.resolveState(content, key).cta);
  for (const key of ['空经历', '空工作', '迁移旧档']) assert.equal(api.resolveState(content, key).cta, '');
  assert.notEqual(api.resolveState(content, '空工作').text, api.resolveState(content, '前置尚未达标').text);
});

check('CONT-09 解析与 triggerOf 无突变且不信任同名字段', () => {
  const before = structuredClone({ content, input: inputFor(expected[0]) });
  const input = before.input;
  assert.equal(api.resolveCrossover(content, 'E01', {
    ...input, facts: {}, firstArrival: true, T2: true, commissionCleared: true, arrival: true, gameId: input.trigger.gameId, commissionId: 'pendulum-tower.T2',
  }).conditional, false);
  assert.deepEqual({ content, input }, before);
  assert.deepEqual(api.triggerOf(content, 'E01'), expected[0].trigger);
  const first = api.resolveCrossover(content, 'E01', input);
  first.requiredFacts.push('injected');
  assert.deepEqual(api.resolveCrossover(content, 'E01', input).requiredFacts, expected[0].facts);
  assert.deepEqual({ content, input }, before);
});

console.log(`\n${checks}/${checks} checks passed`);
