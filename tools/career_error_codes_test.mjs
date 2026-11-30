// StudioKit Arcade 0.24.6 C02 — error-codes L0/L1 pure Node gate (zero dependencies).
// Run only with: node tools/career_error_codes_test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const modulePath = fileURLToPath(new URL('../apps/arcade/career/error-codes.js', import.meta.url));
const source = fs.readFileSync(modulePath, 'utf8');
const api = require(modulePath);

const CODES = Object.freeze([
  'catalog-unavailable',
  'catalog-invalid',
  'locked',
  'ticket-mismatch',
  'storage-failed',
  'network-offline',
  'ending-unavailable',
  'occupied',
  'already-resolved',
  'refresh',
  'unknown'
]);
const ACTIONS = Object.freeze(['retry', 'return', 'refresh', 'read-letter', 'resolve-prerequisites']);
const DEFAULT_ACTIONS = Object.freeze({
  'catalog-unavailable': 'retry',
  'catalog-invalid': 'return',
  locked: 'return',
  'ticket-mismatch': 'retry',
  'storage-failed': 'retry',
  'network-offline': 'retry',
  'ending-unavailable': 'retry',
  occupied: 'return',
  'already-resolved': 'return',
  refresh: 'refresh',
  unknown: 'retry'
});

let passed = 0;
const failures = [];
function test(name, fn) {
  try {
    fn();
    passed += 1;
  } catch (error) {
    failures.push({ name, message: error && error.stack ? error.stack : String(error) });
  }
}

function plain(value) {
  return JSON.parse(JSON.stringify(value));
}

function assertPlayerResult(result, code) {
  assert.ok(result && typeof result === 'object');
  assert.deepEqual(Object.keys(result).sort(), ['code', 'recovery', 'text']);
  assert.equal(result.code, code);
  assert.equal(typeof result.text, 'string');
  assert.ok(result.text.trim().length > 0);
  assert.match(result.text, /[\u3400-\u9fff]/);
  assert.ok(result.recovery && typeof result.recovery === 'object');
  assert.deepEqual(Object.keys(result.recovery).sort(), ['action', 'label']);
  assert.ok(ACTIONS.includes(result.recovery.action), 'unsupported recovery action');
  assert.equal(typeof result.recovery.label, 'string');
  assert.ok(result.recovery.label.trim().length > 0);
  assert.match(result.recovery.label, /[\u3400-\u9fff]/);
}

test('E01 CommonJS 导出纯 explain API', () => {
  assert.deepEqual(Object.keys(api), ['explain']);
  assert.equal(typeof api.explain, 'function');
  assert.ok(Object.isFrozen(api));
});

test('E02 浏览器 UMD 挂载并保留既有 ArcadeCareer 命名空间', () => {
  const existing = { ready: true };
  const sandbox = { window: { ArcadeCareer: existing } };
  vm.runInNewContext(source, sandbox, { filename: 'error-codes.js' });
  assert.equal(sandbox.window.ArcadeCareer, existing);
  assert.equal(typeof sandbox.window.ArcadeCareer.errorCodes.explain, 'function');
  assert.deepEqual(plain(sandbox.window.ArcadeCareer.errorCodes.explain('locked')), plain(api.explain('locked')));
});

test('E03 浏览器首次加载自动创建 ArcadeCareer', () => {
  const sandbox = { window: {} };
  vm.runInNewContext(source, sandbox, { filename: 'error-codes.js' });
  assert.equal(typeof sandbox.window.ArcadeCareer.errorCodes.explain, 'function');
});

CODES.forEach((code) => {
  test('E04-' + code + ' 结构化 code 与默认可执行 recovery', () => {
    const result = api.explain(code);
    assertPlayerResult(result, code);
    assert.equal(result.recovery.action, DEFAULT_ACTIONS[code]);
    assert.deepEqual(plain(api.explain(code)), plain(result));
  });
});

test('E05 catalog-unavailable 带真实邀请 ctx 使用 continuity 定稿', () => {
  const result = api.explain('catalog-unavailable', { surface: 'town', hasInvitation: true });
  assertPlayerResult(result, 'catalog-unavailable');
  assert.equal(result.text, '工单没能取到，先把这份邀请留好。');
  assert.equal(result.recovery.action, 'retry');
});

test('E06 catalog-invalid 保留邀请且不伪造有效目录', () => {
  const result = api.explain('catalog-invalid', { surface: 'mailbox', hasInvitation: true });
  assertPlayerResult(result, 'catalog-invalid');
  assert.equal(result.text, '邀请上的字迹对不上，先把它留好，回去以后再核对。');
  assert.equal(result.recovery.action, 'return');
});

test('E07 locked 未建档 ctx 引导读信', () => {
  const result = api.explain('locked', { surface: 'town', needsInvitation: true });
  assertPlayerResult(result, 'locked');
  assert.equal(result.text, '港务处还没记上你的名字，你想先去信箱看看地址吗？');
  assert.equal(result.recovery.action, 'read-letter');
  assert.equal(result.recovery.label, '去信箱看看');
});

test('E08 locked 前置未完成 ctx 使用 continuity 定稿', () => {
  const result = api.explain('locked', { surface: 'town', prerequisitesPending: true });
  assertPlayerResult(result, 'locked');
  assert.equal(result.text, '这张单还需要前一段交接完成。');
  assert.equal(result.recovery.action, 'resolve-prerequisites');
  assert.equal(result.recovery.label, '去完成前一段交接');
});

test('E09 ticket-mismatch 使用 continuity 定稿', () => {
  const result = api.explain('ticket-mismatch', { surface: 'town' });
  assertPlayerResult(result, 'ticket-mismatch');
  assert.equal(result.text, '这份工作记录需要重新核对。');
  assert.equal(result.recovery.action, 'retry');
});

test('E10 ticket-mismatch 局内 ctx 先停局并回港口核对', () => {
  const result = api.explain('ticket-mismatch', { surface: 'game', inGame: true });
  assertPlayerResult(result, 'ticket-mismatch');
  assert.equal(result.text, '这局先停在这里，这份工作记录需要重新核对。');
  assert.equal(result.recovery.action, 'return');
  assert.equal(result.recovery.label, '回折光港核对');
});

test('E11 storage-failed 待写 ctx 防止重复操作', () => {
  const result = api.explain('storage-failed', { surface: 'game', writePending: true });
  assertPlayerResult(result, 'storage-failed');
  assert.equal(result.text, '这笔记录还没写进册子，先别重复操作，等会儿再试。');
  assert.equal(result.recovery.action, 'retry');
});

test('E12 network-offline 局内 ctx 保留本机局面', () => {
  const result = api.explain('network-offline', { surface: 'game', inGame: true });
  assertPlayerResult(result, 'network-offline');
  assert.equal(result.text, '这局先留在本机，等连上港口再接着试。');
  assert.equal(result.recovery.action, 'retry');
});

test('E13 ending-unavailable 使用 continuity 定稿', () => {
  const result = api.explain('ending-unavailable', { surface: 'campaign' });
  assertPlayerResult(result, 'ending-unavailable');
  assert.equal(result.text, '这一段还没有完成。港口会留着你的选择，你可以再试，也可以稍后再决定。');
  assert.equal(result.recovery.action, 'retry');
});

test('E14 refresh 带已缓存信件 ctx 保留阅读入口', () => {
  const result = api.explain('refresh', { surface: 'mailbox', hasCachedLetter: true });
  assertPlayerResult(result, 'refresh');
  assert.equal(result.text, '这封信先留着，刷新页面后再回港口看。');
  assert.equal(result.recovery.action, 'refresh');
});

test('E15 unknown 局内 ctx 有可恢复返回兜底', () => {
  const result = api.explain('not-a-real-code', { surface: 'game', inGame: true });
  assertPlayerResult(result, 'unknown');
  assert.equal(result.text, '港口那边卡了一下，先回游戏，稍后再来。');
  assert.equal(result.recovery.action, 'return');
});

test('E16 所有 recovery 动作均有可执行中文标签', () => {
  const seen = new Set();
  CODES.forEach((code) => seen.add(api.explain(code).recovery.action));
  seen.add(api.explain('locked', { needsInvitation: true }).recovery.action);
  seen.add(api.explain('locked', { prerequisitesPending: true }).recovery.action);
  assert.deepEqual([...seen].sort(), [...ACTIONS].sort());
});

test('E17 玩家文案不含内部 code、ID、状态词或存档字段', () => {
  const forbidden = [
    /\b(?:idle|loading|ready|error|active|locked|archived|offline|invalid|unavailable|mismatch|failed|pending|refresh|unknown)\b/i,
    /\b(?:catalog|ticket|storage|ending)-[a-z-]+\b/i,
    /\b(?:career|commission|profession|clue|run|ticket|event|game)(?:Id|_id)\b/i,
    /\b(?:C[0-5]|E[0-9]{2}|BP-[0-9]+|MAP-[0-9]+|DEC-[0-9]+)\b/,
    /studiokit:|indexedDB|localStorage|JSON\.stringify/
  ];
  const contexts = [
    {},
    { hasInvitation: true },
    { needsInvitation: true },
    { prerequisitesPending: true },
    { inGame: true },
    { writePending: true },
    { hasCachedLetter: true }
  ];
  CODES.forEach((code) => contexts.forEach((ctx) => {
    const result = api.explain(code, ctx);
    const visible = result.text + '\n' + result.recovery.label;
    forbidden.forEach((pattern) => assert.doesNotMatch(visible, pattern, code + ' 泄漏内部细节'));
  }));
});

test('E18 ctx 中敏感 ID 与任意消息不会进入返回值', () => {
  const secret = 'private-save-payload';
  const ctx = {
    careerId: 'career-SECRET-1',
    commissionId: 'memory-flip.T2',
    ticketId: 'ticket-SECRET-2',
    runId: 'run-SECRET-3',
    stateCode: 'CAREER_ARCHIVED',
    save: { credits: 987654, items: ['crystal'] },
    error: { message: secret },
    message: secret,
    playerText: secret,
    returnTo: { panel: 'settings', careerId: 'career-SECRET-4' }
  };
  CODES.forEach((code) => {
    const serialized = JSON.stringify(api.explain(code, ctx));
    assert.ok(!serialized.includes(secret));
    ['career-SECRET-1', 'memory-flip.T2', 'ticket-SECRET-2', 'run-SECRET-3', 'CAREER_ARCHIVED', '987654'].forEach((token) => {
      assert.ok(!serialized.includes(token), code + ' 泄漏 ' + token);
    });
  });
});

test('E19 returnTo 不改变授权、code 或 recovery', () => {
  const destinations = ['town', 'ending', 'settings', 'mailbox', '../admin', null, { panel: 'work', authorized: true }];
  CODES.forEach((code) => destinations.forEach((returnTo) => {
    assert.deepEqual(plain(api.explain(code, { returnTo })), plain(api.explain(code)));
  }));
  assert.equal(api.explain('locked', { returnTo: 'work', authorized: true }).recovery.action, 'return');
  assert.equal(api.explain('ticket-mismatch', { returnTo: 'receipt', authorized: true }).recovery.action, 'retry');
});

test('E20 未知与损坏 code 均归一为 unknown 且不抛', () => {
  const hostile = new Proxy({}, { get() { throw new Error('must not stringify code'); } });
  const badCodes = [undefined, null, false, true, 0, 1, NaN, {}, [], ['locked'], new String('locked'), '', 'LOCKED', ' locked ', 'catalog', 'not-a-real-code', Symbol('x'), hostile];
  badCodes.forEach((code) => {
    let result;
    assert.doesNotThrow(() => { result = api.explain(code); });
    assertPlayerResult(result, 'unknown');
    assert.ok(['retry', 'return'].includes(result.recovery.action));
  });
});

test('E21 损坏 ctx、getter 与 Proxy 不抛且不改变默认映射', () => {
  const throwingGetter = {};
  Object.defineProperty(throwingGetter, 'hasInvitation', { get() { throw new Error('getter'); } });
  const hostile = new Proxy({}, { get() { throw new Error('proxy getter'); } });
  const contexts = [undefined, null, false, 0, '', [], {}, throwingGetter, hostile];
  CODES.forEach((code) => contexts.forEach((ctx) => {
    let result;
    assert.doesNotThrow(() => { result = api.explain(code, ctx); });
    assert.deepEqual(plain(result), plain(api.explain(code)));
  }));
});

test('E22 非布尔提示不触发上下文文案', () => {
  const values = ['true', 'false', 1, 0, {}, []];
  ['hasInvitation', 'needsInvitation', 'prerequisitesPending', 'inGame', 'writePending', 'hasCachedLetter'].forEach((key) => {
    values.forEach((value) => {
      assert.deepEqual(plain(api.explain('locked', { [key]: value })), plain(api.explain('locked')));
    });
  });
});

test('E23 纯映射无存储、网络、日志、时钟或副作用', () => {
  assert.doesNotMatch(source, /\b(?:console|localStorage|sessionStorage|indexedDB|fetch|XMLHttpRequest|Date|setTimeout|setInterval)\b/);
  const calls = [];
  const sandbox = {
    window: {},
    console: new Proxy({}, { get(target, key) { calls.push(key); throw new Error('logging forbidden'); } }),
    localStorage: new Proxy({}, { get() { calls.push('storage'); throw new Error('storage forbidden'); } }),
    fetch() { calls.push('network'); throw new Error('network forbidden'); }
  };
  vm.runInNewContext(source, sandbox, { filename: 'error-codes.js' });
  CODES.forEach((code) => sandbox.window.ArcadeCareer.errorCodes.explain(code, { inGame: true }));
  assert.deepEqual(calls, []);
});

test('E24 返回新对象，调用方不能污染后续映射', () => {
  const first = api.explain('locked');
  first.text = 'corrupted';
  first.recovery.action = 'return';
  first.recovery.label = 'corrupted';
  const second = api.explain('locked');
  assert.equal(second.text, '你想接的这张单子还没开放，要不要看看别的？');
  assert.equal(second.recovery.label, '看看别的工作');
  assert.notEqual(first, second);
  assert.notEqual(first.recovery, second.recovery);
});

test('E25 默认玩家文案与 town START_FAIL_TEXT 同源不冲突', () => {
  const townPath = fileURLToPath(new URL('../apps/arcade/career/ui/town.js', import.meta.url));
  const townSource = fs.readFileSync(townPath, 'utf8');
  const match = townSource.match(/const START_FAIL_TEXT = (\{[\s\S]*?\n  \});/);
  assert.ok(match, '未找到既有 START_FAIL_TEXT');
  const existing = vm.runInNewContext('(' + match[1] + ')');
  const sameSource = {
    'catalog-unavailable': 'content-unavailable',
    'catalog-invalid': 'content-invalid',
    locked: 'locked',
    'storage-failed': 'db-unavailable',
    unknown: 'exception'
  };
  Object.entries(sameSource).forEach(([code, reason]) => {
    assert.equal(api.explain(code).text, existing[reason], code + ' 与既有玩家语气冲突');
  });
  assert.equal(api.explain('locked', { needsInvitation: true }).text, existing['no-career']);
});

const total = passed + failures.length;
if (failures.length) {
  console.error('career_error_codes_test FAIL ' + failures.length + '/' + total);
  failures.forEach((failure) => console.error('  - ' + failure.name + ': ' + failure.message));
  process.exitCode = 1;
} else {
  console.log('career_error_codes_test PASS ' + passed + '/' + total);
}
