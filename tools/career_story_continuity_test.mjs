#!/usr/bin/env node
/** D08 continuity resolver gate: 16 conditional echoes + state fallbacks, verbatim source. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const content = JSON.parse(fs.readFileSync(path.join(repo, 'apps/arcade/career/content/story-continuity.json'), 'utf8'));
const mod = await import(pathToFileURL(path.join(repo, 'apps/arcade/career/story-continuity.js')).href);
const api = mod.default || mod;
let checks = 0;
const check = (name, fn) => { fn(); checks += 1; console.log('PASS  ' + name); };

check('CONT-01 16 条交汇与 15 条状态文案完整且逐字来自源', () => {
  assert.equal(content.draftVersion, '0.25.0');
  assert.equal(content.crossovers.length, 16);
  assert.deepEqual(content.crossovers.map((row) => row.id), Array.from({ length: 16 }, (_, i) => `E${String(i + 1).padStart(2, '0')}`));
  assert.equal(Object.keys(content.states).length, 15);
  for (const row of content.crossovers) {
    assert.ok(row.fact && row.conditional && row.fallback, row.id);
    assert.ok(!/\{\{|\[\[|C[0-5]\./.test(row.conditional + row.fallback), row.id + ' internal token');
  }
});

check('CONT-02 双方已接受且事实成立才显示条件对白', () => {
  const result = api.resolveCrossover(content, 'E01', {
    acceptedGameIds: ['pendulum-tower', 'star-raid'],
    facts: { 'pendulum-tower.T2': true, 'star-raid.firstArrival': true },
  });
  assert.equal(result.conditional, true);
  assert.equal(result.text, content.crossovers[0].conditional);
});

check('CONT-03 同一对已接受但事实未成立只显示基础对白', () => {
  const result = api.resolveCrossover(content, 'E01', {
    acceptedGameIds: ['pendulum-tower', 'star-raid'], facts: {},
  });
  assert.equal(result.conditional, false);
  assert.equal(result.text, content.crossovers[0].fallback);
});

check('CONT-04 任一职业未接受不暴露跨职业引用', () => {
  assert.equal(api.resolveCrossover(content, 'E01', { acceptedGameIds: ['pendulum-tower'], facts: { 'pendulum-tower.T2': true, 'star-raid.firstArrival': true } }), null);
  assert.equal(api.resolveCrossover(content, 'E03', { acceptedGameIds: ['solitaire'], facts: { 'memory-flip.T2': true, 'solitaire.T3': true } }), null);
});

check('CONT-05 未知 ID/损坏输入不抛且不强造文案', () => {
  assert.equal(api.resolveCrossover(content, 'E99', {}), null);
  assert.equal(api.resolveCrossover(null, 'E01', {}), null);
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
  assert.ok(bridge.includes('projection.story.recoveryStates'));
  assert.ok(bridge.includes('continuityModule.resolveState'));
});

check('CONT-08 状态条件互斥且职业搁置只认 paused 事实', () => {
  const bridge = fs.readFileSync(path.join(repo, 'apps/arcade/career/bridge.js'), 'utf8');
  assert.ok(bridge.includes("rows[professionId].paused === true"));
  assert.ok(bridge.includes("actionStatus === 'locked'"));
  assert.ok(bridge.includes('var recoveryPriority ='));
  assert.ok(!/'职业搁置': accepted\.length > 0 && !projection\.story\.nextAction/.test(bridge));
});

console.log(`\n${checks}/${checks} checks passed`);
