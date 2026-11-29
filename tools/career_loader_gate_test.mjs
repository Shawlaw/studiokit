// StudioKit Arcade 0.24.6 C00 — loader-gate L0/L1 pure Node gate (zero dependencies).
// Run only with: node tools/career_loader_gate_test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const modulePath = fileURLToPath(new URL('../apps/arcade/career/loader-gate.js', import.meta.url));
const source = fs.readFileSync(modulePath, 'utf8');
const gate = require(modulePath);
const started = process.hrtime.bigint();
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

function fresh() {
  delete require.cache[require.resolve(modulePath)];
  return require(modulePath);
}

function idle() {
  return { state: 'idle', attempt: 0 };
}

function loading(attempt = 1) {
  return { state: 'loading', attempt };
}

function plain(value) {
  return JSON.parse(JSON.stringify(value));
}

function deepFreeze(value, seen = new WeakSet()) {
  if (value && typeof value === 'object' && !seen.has(value)) {
    seen.add(value);
    Object.freeze(value);
    Object.keys(value).forEach((key) => deepFreeze(value[key], seen));
  }
  return value;
}

test('UMD CommonJS 导出完整 API，未知 key 为 idle', () => {
  assert.deepEqual(Object.keys(gate).sort(), ['begin', 'failure', 'retry', 'status', 'success']);
  Object.keys(gate).forEach((name) => assert.equal(typeof gate[name], 'function'));
  assert.deepEqual(gate.status('missing'), idle());
});

test('UMD 浏览器导出保留 ArcadeCareer 其他成员且不依赖 DOM', () => {
  const marker = { bridge: true };
  const context = { window: { ArcadeCareer: { marker } } };
  vm.runInNewContext(source, context, { filename: 'loader-gate.js' });
  assert.equal(context.window.ArcadeCareer.marker, marker);
  assert.equal(typeof context.window.ArcadeCareer.loaderGate.begin, 'function');
  const browserGate = context.window.ArcadeCareer.loaderGate;
  assert.deepEqual(plain(browserGate.begin('catalog', { now: 1 })), loading());
  assert.deepEqual(plain(browserGate.success('catalog', { version: '0.24.6' }, { now: 2 })), {
    state: 'ready', attempt: 1, value: { version: '0.24.6' },
  });
});

test('UMD 同时提供 module.exports 与 window 命名空间', () => {
  const context = { window: {}, module: { exports: {} } };
  vm.runInNewContext(source, context, { filename: 'loader-gate.js' });
  assert.equal(context.module.exports, context.window.ArcadeCareer.loaderGate);
});

test('源码无 DOM、网络、存储或时钟 API 执行', () => {
  assert.doesNotMatch(source, /\b(?:Date|setTimeout|setInterval|queueMicrotask|fetch|XMLHttpRequest|document|localStorage|sessionStorage|indexedDB|performance)\b/);
  const context = { window: {} };
  ['Date', 'setTimeout', 'setInterval', 'fetch', 'XMLHttpRequest', 'document', 'localStorage', 'sessionStorage', 'indexedDB'].forEach((name) => {
    Object.defineProperty(context, name, { get() { throw new Error('forbidden global: ' + name); } });
  });
  assert.doesNotThrow(() => vm.runInNewContext(source, context));
});

test('并发 begin 单飞：重复点击不新增 attempt、不重置开始时间', () => {
  const local = fresh();
  const first = local.begin('catalog', { now: 100 });
  assert.deepEqual(first, loading());
  for (let i = 0; i < 25; i += 1) {
    assert.deepEqual(local.begin('catalog', { now: 100 + i }), first);
  }
  assert.deepEqual(local.status('catalog'), first);
  assert.deepEqual(local.success('catalog', 'bytes', { now: 126, attempt: 1 }), {
    state: 'ready', attempt: 1, value: 'bytes',
  });
});

test('成功幂等：ready 后重复 begin 或旧回调不替换 value', () => {
  const local = fresh();
  local.begin('catalog', { now: 1 });
  const value = Object.freeze({ version: 'new' });
  const ready = local.success('catalog', value, { now: 2, attempt: 1 });
  assert.deepEqual(ready, { state: 'ready', attempt: 1, value });
  assert.equal(ready.value, value);
  assert.deepEqual(local.begin('catalog', { now: 3 }), ready);
  assert.deepEqual(local.success('catalog', 'stale', { now: 4, attempt: 1 }), ready);
  assert.deepEqual(local.failure('catalog', 'late-error', { now: 5, attempt: 1 }), ready);
  assert.deepEqual(local.retry('catalog', { now: 6 }), ready);
});

test('失败保留 reason 且失败回调幂等', () => {
  const local = fresh();
  local.begin('catalog', { now: 10 });
  const failed = local.failure('catalog', 'catalog-unavailable', { now: 11, attempt: 1 });
  assert.deepEqual(failed, { state: 'error', attempt: 1, reason: 'catalog-unavailable' });
  assert.deepEqual(local.failure('catalog', 'different', { now: 12, attempt: 1 }), failed);
  assert.deepEqual(local.success('catalog', 'late', { now: 13, attempt: 1 }), failed);
});

test('retry 仅从 error 开始新 attempt，加载/ready/idle 重复点击安全', () => {
  const local = fresh();
  assert.deepEqual(local.retry('catalog', { now: 0 }), idle());
  local.begin('catalog', { now: 1 });
  assert.deepEqual(local.retry('catalog', { now: 2 }), loading());
  local.failure('catalog', 'network-offline', { now: 3 });
  assert.deepEqual(local.retry('catalog', { now: 4 }), loading(2));
  assert.deepEqual(local.retry('catalog', { now: 5 }), loading(2));
  assert.deepEqual(local.begin('catalog', { now: 6 }), loading(2));
  assert.deepEqual(local.success('catalog', 'ok', { now: 7 }), { state: 'ready', attempt: 2, value: 'ok' });
  assert.deepEqual(local.retry('catalog', { now: 8 }), { state: 'ready', attempt: 2, value: 'ok' });
});

test('begin 可从 error 显式重试并递增 attempt', () => {
  const local = fresh();
  local.begin('catalog', { now: 1 });
  local.failure('catalog', 'catalog-invalid', { now: 2 });
  assert.deepEqual(local.begin('catalog', { now: 3 }), loading(2));
  assert.deepEqual(local.failure('catalog', 'locked', { now: 4 }), { state: 'error', attempt: 2, reason: 'locked' });
  assert.deepEqual(local.begin('catalog', { now: 5 }), loading(3));
});

test('错 key 隔离且原型名 key 安全', () => {
  const local = fresh();
  local.begin('catalog', { now: 1 });
  assert.deepEqual(local.success('other', 'wrong', { now: 2 }), idle());
  assert.deepEqual(local.failure('other', 'wrong', { now: 2 }), idle());
  assert.deepEqual(local.retry('other', { now: 2 }), idle());
  assert.deepEqual(local.status('catalog'), loading());
  assert.deepEqual(local.status('other'), idle());
  assert.deepEqual(local.begin('__proto__', { now: 1 }), loading());
  assert.deepEqual(local.begin('constructor', { now: 1 }), loading());
  assert.deepEqual(local.success('__proto__', 'safe', { now: 2 }), { state: 'ready', attempt: 1, value: 'safe' });
  assert.deepEqual(local.status('constructor'), loading());
  assert.deepEqual(local.status('toString'), idle());
});

test('显式时间拒绝倒退结算，不读取隐式当前时间', () => {
  const local = fresh();
  local.begin('catalog', { now: 100 });
  assert.deepEqual(local.success('catalog', 'early', { now: 99 }), loading());
  assert.deepEqual(local.failure('catalog', 'early', 98), loading());
  assert.deepEqual(local.begin('catalog', 99), loading());
  assert.deepEqual(local.success('catalog', 'on-time', 100), { state: 'ready', attempt: 1, value: 'on-time' });

  local.begin('second', { now: 200 });
  local.failure('second', 'network-offline', { now: 210 });
  assert.deepEqual(local.retry('second', { now: 209 }), { state: 'error', attempt: 1, reason: 'network-offline' });
  assert.deepEqual(local.retry('second', { now: 210 }), loading(2));
  assert.deepEqual(local.success('second', 'early-retry-result', { now: 209, attempt: 2 }), loading(2));
  assert.deepEqual(local.success('second', 'ok', { now: 210, attempt: 2 }), { state: 'ready', attempt: 2, value: 'ok' });
});

test('旧 attempt 回调不能覆盖 retry 或刷新后的 loading', () => {
  const local = fresh();
  local.begin('catalog', { now: 10 });
  local.failure('catalog', 'network-offline', { now: 11, attempt: 1 });
  local.retry('catalog', { now: 12 });
  assert.deepEqual(local.success('catalog', 'old-success', { now: 13, attempt: 1 }), loading(2));
  assert.deepEqual(local.failure('catalog', 'old-failure', { now: 14, attempt: 1 }), loading(2));
  assert.deepEqual(local.success('catalog', 'new-success', { now: 15, attempt: 2 }), {
    state: 'ready', attempt: 2, value: 'new-success',
  });
});

test('目录 readiness 与 SW 刷新用新 key，不复用旧 ready 字节', () => {
  const local = fresh();
  local.begin('catalog:0.24.5', { now: 1 });
  local.success('catalog:0.24.5', 'old-bytes', { now: 2 });
  assert.deepEqual(local.begin('catalog:0.24.5', { now: 3 }), { state: 'ready', attempt: 1, value: 'old-bytes' });
  assert.deepEqual(local.begin('catalog:0.24.6', { now: 3 }), loading());
  assert.deepEqual(local.success('catalog:0.24.5', 'stale-write', { now: 4 }), {
    state: 'ready', attempt: 1, value: 'old-bytes',
  });
  assert.deepEqual(local.status('catalog:0.24.6'), loading());
  local.failure('catalog:0.24.6', 'refresh', { now: 5 });
  assert.deepEqual(local.retry('catalog:0.24.6', { now: 6 }), loading(2));
  assert.deepEqual(local.success('catalog:0.24.6', 'fresh-bytes', { now: 7 }), {
    state: 'ready', attempt: 2, value: 'fresh-bytes',
  });
});

test('value 是不透明输入：undefined、函数与循环对象均不抛错、不被改写', () => {
  const local = fresh();
  local.begin('undefined', { now: 1 });
  const undefinedResult = local.success('undefined', undefined, { now: 2 });
  assert.equal(undefinedResult.state, 'ready');
  assert.equal(Object.prototype.hasOwnProperty.call(undefinedResult, 'value'), true);
  assert.equal(undefinedResult.value, undefined);

  const fn = function payload() {};
  local.begin('function', { now: 1 });
  assert.equal(local.success('function', fn, { now: 2 }).value, fn);

  const cyclic = { name: 'catalog' };
  cyclic.self = cyclic;
  local.begin('cyclic', { now: 1 });
  const result = local.success('cyclic', cyclic, { now: 2 });
  assert.equal(result.value, cyclic);
  assert.equal(result.value.self, cyclic);
});

test('冻结输入保持不变，返回快照修改不污染内部状态', () => {
  const local = fresh();
  const context = deepFreeze({ now: 100, attempt: 1 });
  const value = deepFreeze({ nested: { version: '0.24.6' }, list: [1, 2, 3] });
  const before = JSON.stringify(value);
  assert.deepEqual(local.begin('catalog', context), loading());
  const ready = local.success('catalog', value, deepFreeze({ now: 101, attempt: 1 }));
  assert.equal(JSON.stringify(value), before);
  assert.deepEqual(context, { now: 100, attempt: 1 });
  assert.equal(local.status('catalog').value, value);

  ready.state = 'error';
  ready.attempt = 99;
  ready.value = 'tampered';
  assert.deepEqual(local.status('catalog'), { state: 'ready', attempt: 1, value });

  local.begin('other', { now: 1 });
  const failed = local.failure('other', 'locked', { now: 2 });
  failed.reason = 'tampered';
  assert.deepEqual(local.status('other'), { state: 'error', attempt: 1, reason: 'locked' });
});

test('损坏 key 对所有 API 均不抛错', () => {
  const local = fresh();
  const keys = [undefined, null, false, true, 0, 1, {}, [], Symbol('key'), () => {}, '', '   ', 'x'.repeat(201)];
  keys.forEach((key) => {
    assert.doesNotThrow(() => local.status(key));
    assert.deepEqual(local.status(key), idle());
    assert.doesNotThrow(() => local.begin(key, { now: 1 }));
    assert.deepEqual(local.begin(key, { now: 1 }), idle());
    assert.doesNotThrow(() => local.success(key, 'value', { now: 1 }));
    assert.deepEqual(local.success(key, 'value', { now: 1 }), idle());
    assert.doesNotThrow(() => local.failure(key, 'unknown', { now: 1 }));
    assert.deepEqual(local.failure(key, 'unknown', { now: 1 }), idle());
    assert.doesNotThrow(() => local.retry(key, { now: 1 }));
    assert.deepEqual(local.retry(key, { now: 1 }), idle());
  });
});

test('损坏时间/attempt 输入不抛错且不改变 loading', () => {
  const local = fresh();
  local.begin('catalog', { now: 10 });
  const throwingNow = { get now() { throw new Error('bad now'); } };
  const throwingAttempt = { now: 10, get attempt() { throw new Error('bad attempt'); } };
  const contexts = [
    undefined, null, false, true, '10', [], {}, { now: undefined }, { now: null },
    { now: NaN }, { now: Infinity }, { now: -Infinity }, { now: '10' },
    { now: 10, attempt: null }, { now: 10, attempt: 0 }, { now: 10, attempt: -1 },
    { now: 10, attempt: 1.5 }, { now: 10, attempt: NaN }, { now: 10, attempt: Infinity },
    { now: 10, attempt: '1' }, throwingNow, throwingAttempt,
  ];
  contexts.forEach((context) => {
    assert.doesNotThrow(() => local.begin('catalog', context));
    assert.deepEqual(local.begin('catalog', context), loading());
    assert.doesNotThrow(() => local.retry('catalog', context));
    assert.deepEqual(local.retry('catalog', context), loading());
    assert.doesNotThrow(() => local.success('catalog', 'bad', context));
    assert.deepEqual(local.success('catalog', 'bad', context), loading());
    assert.doesNotThrow(() => local.failure('catalog', 'unknown', context));
    assert.deepEqual(local.failure('catalog', 'unknown', context), loading());
  });
});

test('损坏 failure reason 不抛错、不吞掉真实加载状态', () => {
  const local = fresh();
  local.begin('catalog', { now: 1 });
  const reasons = [undefined, null, false, 0, {}, [], Symbol('reason'), '', '   ', 'x'.repeat(501)];
  reasons.forEach((reason) => {
    assert.doesNotThrow(() => local.failure('catalog', reason, { now: 2 }));
    assert.deepEqual(local.failure('catalog', reason, { now: 2 }), loading());
  });
  assert.deepEqual(local.failure('catalog', 'unknown', { now: 2 }), { state: 'error', attempt: 1, reason: 'unknown' });
});

test('成功/失败/重试回调在错误状态下保持结构化且可恢复', () => {
  const local = fresh();
  assert.deepEqual(local.success('catalog', 'orphan', { now: 1 }), idle());
  assert.deepEqual(local.failure('catalog', 'orphan', { now: 1 }), idle());
  local.begin('catalog', { now: 1 });
  local.failure('catalog', 'catalog-unavailable', { now: 2 });
  const failed = { state: 'error', attempt: 1, reason: 'catalog-unavailable' };
  assert.deepEqual(local.success('catalog', 'orphan', { now: 3 }), failed);
  assert.deepEqual(local.retry('catalog', { now: 4 }), loading(2));
  assert.deepEqual(local.failure('catalog', 'network-offline', { now: 5 }), {
    state: 'error', attempt: 2, reason: 'network-offline',
  });
  assert.deepEqual(local.status('catalog'), { state: 'error', attempt: 2, reason: 'network-offline' });
});

console.log('loader gate: ' + passed + '/' + (passed + failures.length) + ' passed in ' + Number(process.hrtime.bigint() - started) / 1e6 + ' ms');
if (failures.length) process.exitCode = 1;
