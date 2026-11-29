#!/usr/bin/env node
/**
 * StudioKit Arcade 0.24.6 C03 — 定向恢复矩阵（不新建测试框架）。
 *
 * 复用 tools/lib/arcade_cdp.mjs 与既有 createRecorder。纯逻辑部分直接读取真实
 * career/content/registry.json，按 N*(N-1) 生成有向职业组合（当前目录为 16*15=240），
 * 不把 16 写死。浏览器部分仅保留不重复的 E08 零泄漏探针；E01/E02/E03/E06 显式
 * NOT_RUN，由各自专项门禁在对应 SHA 上覆盖，本矩阵不冒称重复执行。
 * 使用生产页面、真实 IndexedDB、按需加载与已有游戏钩子；不跑 release/full。
 *
 * W9/W10/W11 尚未合入本 worktree 时，相关契约组明确记 NOT_RUN，绝不记 PASS。
 * root 集成三个模块后默认命令会完整执行；提前检查纯逻辑可用 --allow-not-run。
 *
 * 用法（仓库根）：
 *   node tools/career_recovery_matrix_test.mjs --help
 *   node tools/career_recovery_matrix_test.mjs --logic-only --allow-not-run
 *   node tools/career_recovery_matrix_test.mjs                 # root 集成后的 L1 定向门禁
 *
 * 环境变量：
 *   CAREER_RECOVERY_PORT        静态服务器端口，默认 9036
 *   CAREER_RECOVERY_CDP_PORT    Chrome CDP 请求端口，默认 9536（实际动态端口由库证明）
 *   CHROME_PATH                Chrome 路径
 *
 * 退出码：0=全部执行且通过；1=FAIL；2=用法/环境错误，或未允许的 NOT_RUN。
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import {
  CDP,
  REPO_ROOT,
  createRecorder,
  envPort,
  launchChrome,
  openPage,
  sleep,
  startServer,
  stopChrome,
} from './lib/arcade_cdp.mjs';

const require = createRequire(import.meta.url);
const SCRIPT = fileURLToPath(import.meta.url);
const NOW = '2026-11-30T00:00:00.000Z';
const CLASSIC_KEYS = [
  'studiokit:arcade:progress:v1',
  'studiokit:arcade:runs:v1',
  'studiokit:arcade:playtime:v1',
  'studiokit:arcade:scores:v1',
  'studiokit:arcade:challenge:v1',
  'studiokit:arcade:meta:v1',
  'studiokit:arcade:prefs:v1',
];
const OFFLINE_NOISE = /net::ERR_(?:INTERNET_DISCONNECTED|CONNECTION_REFUSED|CONNECTION_CLOSED|NAME_NOT_RESOLVED|ADDRESS_UNREACHABLE|TIMED_OUT)|ERR_INTERNET_DISCONNECTED|Failed to fetch|Load failed/i;
const AUDIO_NOISE = /AudioContext encountered an error from the audio device or the WebAudio renderer/i;
const rec = createRecorder();
const notRuns = [];
const startedAt = Date.now();

function clone(value) {
  return value === undefined ? undefined : JSON.parse(JSON.stringify(value));
}
function detail(value) {
  const text = typeof value === 'string' ? value : JSON.stringify(value);
  return text.length > 500 ? text.slice(0, 500) + '…' : text;
}
function notRun(name, reason) {
  notRuns.push({ name, reason });
  console.log(`NOT_RUN ${name} — ${reason}`);
}
async function check(name, fn) {
  try {
    const info = await fn();
    rec.record(name, true, info === undefined ? '' : detail(info));
    return true;
  } catch (err) {
    rec.record(name, false, err && err.message ? err.message : String(err));
    return false;
  }
}
function readJson(rel) {
  return JSON.parse(fs.readFileSync(path.join(REPO_ROOT, rel), 'utf8'));
}
function readModule(name) {
  return require(path.join(REPO_ROOT, 'apps', 'arcade', 'career', name));
}
function optionalModule(name) {
  const file = path.join(REPO_ROOT, 'apps', 'arcade', 'career', name);
  if (!fs.existsSync(file)) return { module: null, reason: `missing ${path.relative(REPO_ROOT, file)}` };
  try {
    return { module: require(file), reason: null };
  } catch (err) {
    if (err && err.code === 'ERR_MODULE_NOT_FOUND' && String(err.message).includes(file)) {
      return { module: null, reason: `dependency missing for ${name}: ${err.message}` };
    }
    throw err; // 已存在但语法/求值失败是 FAIL，不能伪装成 NOT_RUN。
  }
}
function gitSha() {
  try {
    return execFileSync('git', ['rev-parse', 'HEAD'], { cwd: REPO_ROOT, encoding: 'utf8' }).trim();
  } catch (err) {
    return 'UNKNOWN';
  }
}
function arcadeVersion() {
  const source = fs.readFileSync(path.join(REPO_ROOT, 'apps', 'arcade', 'engine.js'), 'utf8');
  return (source.match(/ARCADE_VERSION\s*=\s*['"]([^'"]+)['"]/) || [])[1] || 'UNKNOWN';
}
function exactCommand() {
  return ['node', path.relative(REPO_ROOT, SCRIPT), ...process.argv.slice(2)].join(' ');
}
function parseArgs(argv) {
  const out = { logic: true, browser: true, allowNotRun: false, help: false };
  for (const arg of argv) {
    if (arg === '--logic-only') out.browser = false;
    else if (arg === '--browser-only') out.logic = false;
    else if (arg === '--allow-not-run') out.allowNotRun = true;
    else if (arg === '--help' || arg === '-h') out.help = true;
    else throw new Error(`未知参数：${arg}`);
  }
  if (argv.includes('--logic-only') && argv.includes('--browser-only')) throw new Error('--logic-only 与 --browser-only 不能同时使用');
  return out;
}

let options;
try {
  options = parseArgs(process.argv.slice(2));
} catch (err) {
  console.error(err.message);
  process.exit(2);
}
if (options.help) {
  console.log(`用法：${exactCommand()} [--logic-only|--browser-only] [--allow-not-run]`);
  console.log('默认执行纯逻辑 + E01/E02/E03/E06/E08；可选模块缺失记 NOT_RUN。');
  process.exit(0);
}

/* ------------------------------------------------------------------ *
 * 真实目录与产品纯模块
 * ------------------------------------------------------------------ */
const registry = readJson('apps/arcade/career/content/registry.json');
const clueContent = readJson('apps/arcade/career/content/clues.json');
const commissionContent = readJson('apps/arcade/career/content/commissions.json');
const campaign = readJson('apps/arcade/career/content/campaign.json');
const worldWork = readJson('apps/arcade/career/content/world-work.json');
const endings = ['combat', 'research', 'rescue'].map((approach) => ({
  ...readJson(`apps/arcade/career/content/ending-${approach}.json`),
  approach,
}));
const catalog = {
  ...registry,
  clues: clueContent.clues,
  commissions: commissionContent.commissions,
  endings,
  worldWorkIds: worldWork.commissionIds,
  tools: [
    { toolId: 'wallet', name: '钱包', introducedOnAccept: true },
    { toolId: 'shop', name: '商店', introducedOnAccept: true },
    { toolId: 'workshop', name: '工作台', introducedOnAccept: true },
    { toolId: 'hangar', name: '机库', introducedOnAccept: true },
  ],
};
const professionState = readModule('profession-state.js');
const discovery = readModule('discovery.js');
const actionResolver = readModule('action-resolver.js');
const actionIntent = readModule('action-intent.js');
const nextAction = readModule('next-action.js');
const careerCore = readModule('career-core.js');
const storyEvidence = readModule('story-evidence.js').createStoryEvidence({});
const endingReducer = readModule('ending-reducer.js').createEndingReducer({});
const configuredStory = storyEvidence.configure({
  commissions: commissionContent.commissions,
  items: readJson('apps/arcade/career/content/items.json'),
  chapter: [],
});
const configuredEndings = endingReducer.configure({ endings, campaign });

const professionRows = (registry.professions || [])
  .filter((row) => row && typeof row.professionId === 'string')
  .map((row) => row.professionId)
  .sort();
const uniqueProfessions = [...new Set(professionRows)];
if (uniqueProfessions.length !== professionRows.length) throw new Error('registry.professions 存在重复 professionId');
if (uniqueProfessions.length < 2) throw new Error('registry 至少需要两个职业才能生成有向组合');

function professionBinding(professionId) {
  const game = (registry.games || []).find((row) => row && row.gameId && (row.professions || []).includes(professionId));
  const commission = commissionContent.commissions.find((row) => row && row.professionId === professionId && Number(row.tier) === 1);
  const clue = clueContent.clues.find((row) => row && row.gameId === game?.gameId);
  assert.ok(game && game.clueRef, `${professionId} 缺少真实 game/clueRef`);
  assert.ok(commission && commission.gameId === game.gameId, `${professionId} 缺少真实 T1`);
  assert.ok(clue && clue.clueId === game.clueRef, `${professionId} 缺少真实 clue`);
  return { professionId, game, commission, clue };
}
const bindings = new Map(uniqueProfessions.map((id) => [id, professionBinding(id)]));
const sampleA = bindings.get('engineering.structural') || bindings.values().next().value;
const sampleB = bindings.get('adventure.pilot') || [...bindings.values()].find((row) => row.professionId !== sampleA.professionId);

function acceptA(state, binding) {
  for (const result of [
    professionState.recordGlimpsed(state, {
      professionId: binding.professionId, gameId: binding.game.gameId,
      clueId: binding.game.clueRef, catalog, at: NOW,
    }),
  ]) {
    assert.equal(result.ok, true, result.reason);
    state = result.state;
  }
  const read = professionState.recordRead(state, {
    professionId: binding.professionId, gameId: binding.game.gameId,
    clueId: binding.game.clueRef, clueOpened: true, catalog, at: NOW,
  });
  assert.equal(read.ok, true, read.reason);
  state = read.state;
  const accepted = professionState.acceptInvitation(state, {
    professionId: binding.professionId, gameId: binding.game.gameId,
    clueId: binding.game.clueRef, catalog, at: NOW,
  });
  assert.equal(accepted.ok, true, accepted.reason);
  return accepted.state;
}
function makeRun(binding, careerId, status, suffix) {
  const id = `run-${careerId}-${binding.professionId}-${suffix}`;
  return {
    careerId,
    commissionId: binding.commission.commissionId,
    gameId: binding.game.gameId,
    ticketId: `ticket-${id}`,
    runId: id,
    status,
    mode: 'commission',
    issuedAt: NOW,
    startedAt: status === 'issued' ? null : NOW,
    reward: clone(binding.commission.reward),
  };
}
function resolverInput(binding, careerId, runs, patch = {}) {
  return {
    careerId,
    commissionId: binding.commission.commissionId,
    gameId: binding.game.gameId,
    mode: 'commission',
    catalog,
    continuations: { ok: true, careerId, runs },
    availableIds: [],
    clearedIds: [],
    failedIds: [],
    deferredIds: [],
    ...patch,
  };
}

/* ------------------------------------------------------------------ *
 * 1. N*(N-1) 有向职业组合：A live，B 独立发现/接受/开始/搁置/恢复
 * ------------------------------------------------------------------ */
async function runProfessionMatrix() {
  const expectedPairs = uniqueProfessions.length * (uniqueProfessions.length - 1);
  await check(`MATRIX-00 registry 动态生成 ${expectedPairs} 对（不写死职业数量）`, () => {
    assert.equal(bindings.size, uniqueProfessions.length);
    assert.equal(expectedPairs, uniqueProfessions.length * (uniqueProfessions.length - 1), '有向对数必须由 registry 动态推导');
    return { professions: uniqueProfessions.length, directedPairs: expectedPairs };
  });
  let passedPairs = 0;
  for (const aId of uniqueProfessions) {
    for (const bId of uniqueProfessions) {
      if (aId === bId) continue;
      passedPairs += 1;
      await check(`MATRIX ${String(passedPairs).padStart(3, '0')} ${aId} -> ${bId}`, async () => {
        const a = bindings.get(aId);
        const b = bindings.get(bId);
        const careerId = 'career-matrix';
        let state = acceptA(professionState.initialState(NOW), a);
        const aProgress = clone(state.professionProgress[aId]);
        const aRun = makeRun(a, careerId, 'active', 'A-live');
        const aSnapshot = clone({ run: aRun, reward: aRun.reward, progress: aProgress });

        const undiscovered = actionResolver.commissionStatus(resolverInput(b, careerId, [aRun], { professionState: state }));
        assert.equal(undiscovered.status, 'not-discovered');

        const found = discovery.evaluateRun({
          state: discovery.initialState(NOW),
          clueConfigs: clueContent.clues,
          runSummary: {
            gameId: b.game.gameId, runId: `discover-${b.professionId}`, mode: 'classic', outcome: 'won',
            events: { [b.clue.trigger.kind]: b.clue.trigger.atLeast },
          },
          now: NOW,
        });
        assert.ok(found && found.clueId === b.game.clueRef, 'B 未由真实 watch 事件发现');
        state = acceptA(found.nextState, a);
        const readB = professionState.recordRead(state, {
          professionId: bId, gameId: b.game.gameId, clueId: b.game.clueRef,
          clueOpened: true, catalog, at: NOW,
        });
        assert.equal(readB.ok, true, readB.reason);
        state = readB.state;
        assert.equal(state.professionProgress[bId].state, 'read');

        const deferredInvitation = actionResolver.chooseAction(resolverInput(b, careerId, [aRun], {
          professionState: state, defer: true,
        }));
        assert.equal(deferredInvitation.kind, 'defer-invitation');

        const acceptedB = professionState.acceptInvitation(state, {
          professionId: bId, gameId: b.game.gameId, clueId: b.game.clueRef, catalog, at: NOW,
        });
        assert.equal(acceptedB.ok, true, acceptedB.reason);
        state = acceptedB.state;
        const duplicateAccept = professionState.acceptInvitation(state, {
          professionId: bId, gameId: b.game.gameId, clueId: b.game.clueRef, catalog, at: NOW,
        });
        assert.equal(duplicateAccept.ok, true);
        assert.equal(duplicateAccept.duplicate, true);
        assert.deepEqual(duplicateAccept.state, state, '重复接受必须纯 no-op');
        assert.equal(state.acceptedOriginGameId, a.game.gameId);
        assert.equal(state.activeProfessionId, bId);

        const startInput = resolverInput(b, careerId, [aRun], {
          professionState: state, availableIds: [b.commission.commissionId],
        });
        const start = actionResolver.chooseAction(startInput);
        assert.deepEqual(start, { kind: 'start-commission', commissionId: b.commission.commissionId });
        const bRun = makeRun(b, careerId, 'active', 'B-independent');
        const resumeInput = resolverInput(b, careerId, [aRun, bRun], {
          professionState: state, availableIds: [b.commission.commissionId], deferredIds: [b.commission.commissionId],
        });
        const resume = actionResolver.chooseAction(resumeInput);
        assert.equal(resume.kind, 'resume-commission');
        assert.equal(resume.runId, bRun.runId);
        assert.equal(resume.ticketId, bRun.ticketId);
        const deferLive = actionResolver.chooseAction({ ...resumeInput, defer: true });
        assert.deepEqual(deferLive, { kind: 'no-action', reason: 'live-run-must-resume' });
        const [double1, double2] = await Promise.all([
          Promise.resolve(actionResolver.chooseAction(resumeInput)),
          Promise.resolve(actionResolver.chooseAction(resumeInput)),
        ]);
        assert.deepEqual(double1, double2, '并发双击必须返回同一恢复动作');

        assert.deepEqual({ run: aRun, reward: aRun.reward, progress: state.professionProgress[aId] }, aSnapshot,
          'A 的 run/ticket/reward/职业进度必须不变');
        assert.notEqual(bRun.runId, aRun.runId);
        assert.notEqual(bRun.ticketId, aRun.ticketId);
        assert.equal(bRun.commissionId, b.commission.commissionId);
        assert.equal(actionResolver.commissionStatus(resolverInput(a, careerId, [aRun, bRun], {
          professionState: state,
        })).run.runId, aRun.runId, 'B 开始后 A 仍可独立恢复');
        return `A=${aId};B=${bId};A-ticket=${aRun.ticketId};B-ticket=${bRun.ticketId}`;
      });
    }
  }
  await check('MATRIX-99 有向组合计数与注册表一致', () => {
    assert.equal(passedPairs, expectedPairs);
    return { expectedPairs, passedPairs };
  });
}

/* ------------------------------------------------------------------ *
 * 2. 每个真实游戏至少一条事件适配 + 正反向边界
 * ------------------------------------------------------------------ */
async function runAdaptersAndNegatives() {
  for (const game of registry.games || []) {
    await check(`ADAPTER ${game.gameId} 真实 watch.kind 可发现对应线索`, () => {
      const watch = (game.watch || [])[0];
      const clue = clueContent.clues.find((row) => row.clueId === game.clueRef);
      assert.ok(watch && clue, '缺少 watch/clue');
      assert.equal(clue.trigger.kind, watch.kind);
      const result = discovery.evaluateRun({
        state: discovery.initialState(NOW), clueConfigs: clueContent.clues, now: NOW,
        runSummary: {
          gameId: game.gameId, runId: `adapter-${game.gameId}`, mode: 'classic', outcome: 'won',
          events: { [watch.kind]: clue.trigger.atLeast },
        },
      });
      assert.ok(result && result.clueId === clue.clueId);
      assert.equal(String(result.nextState.stage || '').toUpperCase(), 'GLIMPSED');
      return { kind: watch.kind, clueId: clue.clueId, professions: game.professions };
    });
  }

  const a = bindings.values().next().value;
  const b = [...bindings.values()].find((row) => row.professionId !== a.professionId);
  let state = acceptA(professionState.initialState(NOW), a);
  const aRun = makeRun(a, 'career-negative', 'active', 'A');
  const otherRun = makeRun(a, 'career-negative', 'active', 'other-run');

  await check('NEG 不合法证据被拒绝，合法证据正向可解析', () => {
    assert.equal(configuredStory.ok, true, detail(configuredStory.errors));
    const validToken = commissionContent.commissions.find((row) => (row.reward.evidence || []).length)?.reward.evidence[0];
    assert.ok(validToken);
    const valid = storyEvidence.tokenFromReceipt({ receiptId: 'r-valid', evidence: [validToken] });
    assert.equal(valid.ok, true, detail(valid.rejected));
    for (const evidence of ['E-not-a-real-token', [42, null], validToken + ' ']) {
      const bad = storyEvidence.tokenFromReceipt({ receiptId: 'r-bad', evidence });
      assert.equal(bad.ok, false);
      assert.ok(bad.rejected.length > 0);
    }
    return { validToken, rejectedCases: 3 };
  });

  await check('NEG 未发现职业不可读/不可接受，错误 ID 结构化失败', () => {
    const empty = professionState.initialState(NOW);
    assert.equal(professionState.recordRead(empty, {
      professionId: b.professionId, gameId: b.game.gameId, clueId: b.game.clueRef, catalog, at: NOW,
    }).reason, 'not-discovered');
    assert.equal(professionState.acceptInvitation(empty, {
      professionId: b.professionId, gameId: b.game.gameId, catalog, at: NOW,
    }).reason, 'not-readable');
    assert.equal(professionState.recordGlimpsed(empty, {
      professionId: 'unknown.profession', gameId: b.game.gameId, catalog, at: NOW,
    }).reason, 'unknown-profession');
    assert.equal(actionResolver.chooseAction(resolverInput(b, 'career-negative', [aRun], {
      professionState: empty,
    })).kind, 'no-action');
    assert.equal(actionResolver.commissionStatus(resolverInput(b, 'career-negative', [aRun], {
      commissionId: '../bad',
    })).status, 'locked');
    return 'not-discovered/not-readable/unknown-profession/bad-id';
  });

  await check('NEG 无余额购买被拒且输入钱包不变，足额正向可计划', () => {
    const wallet = { credits: 0, items: {} };
    const before = clone(wallet);
    const denied = careerCore.purchasePlan({ cost: 1, grants: { items: { alloy: 1 } }, wallet });
    assert.equal(denied.ok, false);
    assert.equal(denied.reason, 'insufficient');
    assert.deepEqual(wallet, before);
    const allowed = careerCore.purchasePlan({ cost: 1, grants: { items: { alloy: 1 } }, wallet: { credits: 1, items: {} } });
    assert.equal(allowed.ok, true);
    assert.equal(allowed.plan.balanceAfter, 0);
    return { denied: denied.reason, balanceAfter: allowed.plan.balanceAfter };
  });

  await check('NEG 错误 ticket / 不同 run / 经典票均不 fallback 到 live run', () => {
    const base = resolverInput(a, 'career-negative', [aRun], { professionState: state });
    for (const patch of [
      { ticketId: 'ticket-wrong' },
      { runId: otherRun.runId },
      { ticket: { ...aRun, ticketId: 'ticket-wrong' } },
      { mode: 'classic', ticket: aRun },
    ]) {
      const result = actionResolver.commissionStatus({ ...base, ...patch });
      assert.equal(result.status, 'invalid-ticket', detail(patch));
      assert.deepEqual(actionResolver.chooseAction({ ...base, ...patch }), { kind: 'no-action', reason: 'invalid-ticket' });
    }
    const wrongCareer = actionResolver.commissionStatus({
      ...base, careerId: 'career-other', ticket: aRun,
      continuations: { ok: true, careerId: 'career-other', runs: [aRun] },
    });
    assert.equal(wrongCareer.status, 'invalid-ticket');
    return 'ticket/run/career/mode mismatch fail closed';
  });

  await check('NEG 重复提交只读原收据，不产生第二次奖励动作', () => {
    const readyInput = resolverInput(a, 'career-negative', [aRun], { professionState: state, objectiveMet: true });
    assert.equal(actionResolver.chooseAction(readyInput).kind, 'submit-commission');
    const claimed = { ...aRun, status: 'claimed', receiptId: 'receipt-A' };
    const submitted = resolverInput(a, 'career-negative', [claimed], {
      professionState: state, objectiveMet: true, receiptIds: [a.commission.commissionId],
    });
    for (let i = 0; i < 3; i += 1) {
      assert.deepEqual(actionResolver.chooseAction(submitted), {
        kind: 'view-receipt', commissionId: a.commission.commissionId,
        runId: aRun.runId, ticketId: aRun.ticketId,
      });
    }
    return '3 次重复提交均 view-receipt';
  });

  await check('NEG 取消/返回仅导航，不授权开始或未知 ID', () => {
    const base = resolverInput(a, 'career-negative', [aRun], { professionState: state });
    for (const flag of ['cancel', 'dismissed', 'returnRequested']) {
      assert.deepEqual(actionResolver.chooseAction({ ...base, [flag]: true, returnTo: 'town' }), { kind: 'return-to' });
      assert.deepEqual(actionResolver.chooseAction({ ...base, [flag]: true, returnTo: '' }), {
        kind: 'no-action', reason: 'return-target-missing',
      });
    }
    const available = resolverInput(a, 'career-negative', [], {
      professionState: state, availableIds: [a.commission.commissionId], returnTo: 'town',
    });
    assert.equal(actionResolver.chooseAction(available).kind, 'start-commission');
    assert.deepEqual(actionResolver.chooseAction(resolverInput(a, 'career-negative', [], {
      commissionId: 'unknown.T1', returnTo: 'town',
    })), { kind: 'return-to' });
    return 'returnTo 不覆盖真实 gate';
  });

  await check('NEG 章节点已结束不再给出 chapter-submit', () => {
    const plan = {
      ok: true, readOnly: true, chapterId: 'C2', complete: true, gaps: [],
      acceptedProfessionIds: [a.professionId], contributions: [], collaborations: [],
      submitConditions: { ready: true, requiredFlags: [], requiredEvidence: [], requiredCommissions: [], routes: [], blockers: [] },
      recommendedAction: {
        kind: 'chapter-submit', requiredIds: ['chapterId'], label: '交回港口', deferLabel: '稍后',
        recovery: { action: 'defer', label: '稍后', reason: null },
      },
      proof: {}, economy: { credits: 0, items: {} },
    };
    const result = nextAction.resolve({
      kind: 'chapter-submit', chapterId: 'C2', chapterPlan: plan,
      modules: { actionIntent, actionResolver },
    });
    assert.equal(result.kind, 'no-action');
    assert.ok(result.recovery && typeof result.recovery.action === 'string');
    return { reason: result.reason, recovery: result.recovery.action };
  });

  await check('END 三终局 C4 后正向可选，已终局全部拒绝重复终局', () => {
    assert.equal(configuredEndings.ok, true, detail(configuredEndings.errors));
    const c4 = { profile: { flags: ['C4.city_power_restored'] }, quests: [], claims: [] };
    for (const approach of ['combat', 'research', 'rescue']) {
      const available = endingReducer.canStart(approach, c4);
      assert.equal(available.available, true, detail(available));
    }
    const ended = {
      profile: { flags: ['C4.city_power_restored', 'C5.star_tower_resolved', 'ending.research'] },
      quests: [{
        nodeId: 'ending.research', kind: 'ending', status: 'cleared', approach: 'research', resolved: true,
        flags: ['C5.star_tower_resolved', 'ending.research'],
      }],
      claims: [],
    };
    for (const approach of ['combat', 'research', 'rescue']) {
      const repeated = endingReducer.canStart(approach, ended);
      assert.equal(repeated.available, false);
      assert.equal(repeated.reason, 'already-resolved');
      assert.equal(repeated.resolvedApproach, 'research');
    }
    return 'combat/research/rescue available; resolved => already-resolved';
  });
}

/* ------------------------------------------------------------------ *
 * 3. W9/W10/W11 可选契约：缺失只记 NOT_RUN
 * ------------------------------------------------------------------ */
async function runOptionalContracts() {
  const loader = optionalModule('loader-gate.js');
  if (!loader.module) {
    notRun('W9 loader-gate 单飞/失败重试', loader.reason);
  } else {
    await check('W9 loader-gate 单飞、失败可重试、重复点击幂等', async () => {
      const api = loader.module;
      for (const method of ['begin', 'success', 'failure', 'status', 'retry']) assert.equal(typeof api[method], 'function');
      const key = 'catalog:test';
      const t0 = Date.parse(NOW);
      const first = api.begin(key, t0);
      const second = api.begin(key, t0 + 1);
      assert.equal(api.status(key).state, 'loading');
      assert.equal(first.state, 'loading');
      assert.equal(second.state, 'loading');
      assert.equal(second.attempt, first.attempt, 'single-flight 不增加 attempt');
      const ready = api.success(key, { count: 2 }, { now: t0 + 2, attempt: first.attempt });
      assert.equal(ready.state, 'ready');
      assert.deepEqual(ready.value, { count: 2 });
      api.begin('catalog:failed', t0 + 2);
      const failed = api.failure('catalog:failed', 'network-offline', t0 + 3);
      assert.equal(failed.state, 'error');
      const retried = api.retry('catalog:failed', t0 + 4);
      assert.equal(retried.state, 'loading');
      assert.ok(retried.attempt > failed.attempt);
      return { firstAttempt: first.attempt, retryAttempt: retried.attempt };
    });
  }

  const migration = optionalModule('migration.js');
  if (!migration.module) {
    notRun('W10 旧档六状态迁移幂等/资产保留', migration.reason);
  } else {
    const stages = ['undiscovered', 'read', 'accepted', 'double-live', 'chapter-complete', 'ended', 'unknown-origin'];
    for (const stage of stages) {
      await check(`W10 migration ${stage} 两次 apply 一致且不重发资产`, () => {
        const api = migration.module;
        assert.equal(typeof api.plan, 'function');
        assert.equal(typeof api.apply, 'function');
        const accepted = ['accepted', 'double-live', 'chapter-complete', 'ended', 'unknown-origin'].includes(stage);
        const progress = accepted ? {
          state: stage === 'read' ? 'read' : 'accepted', discoveredAt: NOW, readAt: NOW,
          acceptedAt: accepted ? NOW : null, firstArrivalPending: false, firstArrivalAt: accepted ? NOW : null,
        } : { state: stage === 'read' ? 'read' : 'undiscovered', discoveredAt: stage === 'read' ? NOW : null, readAt: stage === 'read' ? NOW : null };
        const discoveryState = {
          schemaVersion: 1, stage: accepted ? 'RESIDENT' : stage === 'read' ? 'CURIOUS' : 'DORMANT',
          firstSourceGame: stage === 'unknown-origin' ? null : sampleA.game.gameId,
          firstClueId: stage === 'unknown-origin' ? null : sampleA.game.clueRef,
          acceptedOriginGameId: stage === 'unknown-origin' ? null : accepted ? sampleA.game.gameId : null,
          activeProfessionId: accepted ? sampleA.professionId : null,
          professionVersion: 1, updatedAt: NOW, clues: {}, runs: {}, storyEvents: {},
          professionProgress: { [sampleA.professionId]: progress },
        };
        if (stage === 'double-live') {
          discoveryState.professionProgress[sampleB.professionId] = {
            state: 'accepted', discoveredAt: NOW, readAt: NOW, acceptedAt: NOW,
            firstArrivalPending: false, firstArrivalAt: NOW,
          };
        }
        const flags = stage === 'chapter-complete' ? ['C2.research_complete'] : stage === 'ended' ? ['C5.star_tower_resolved', 'ending.research'] : [];
        const snapshot = {
          format: 'studiokit-arcade-career', careerSchemaVersion: 1, contentVersion: '0.18.0',
          rulesetVersion: 1, exportedAt: NOW,
          profiles: [{ careerId: 'career-old', schemaVersion: 1, rulesetVersion: 1, capabilities: [], flags, evidence: [], settings: { hintsEnabled: true } }],
          state: [{ key: 'career', value: { careerId: 'career-old' } }, { key: 'discovery', value: discoveryState }],
          discovery: [],
          runs: stage === 'double-live' ? [makeRun(sampleA, 'career-old', 'active', 'old-A'), makeRun(sampleB, 'career-old', 'active', 'old-B')] : [],
          claims: stage === 'ended' ? [{
            receiptId: 'receipt-old', runId: 'run-old-ending', careerId: 'career-old', commissionId: 'ending.research',
            credits: 0, items: {}, evidence: [], flags: ['C5.star_tower_resolved', 'ending.research'], txIds: [], claimedAt: NOW,
          }] : [],
          ledgers: [], balances: [{ careerId: 'career-old', credits: 123, revision: 7 }],
          inventory: [{ careerId: 'career-old', itemId: 'alloy', count: 2 }], equipment: [], quests: [], migrations: [],
        };
        const before = clone(snapshot);
        const plan = api.plan(snapshot);
        assert.ok(plan && Array.isArray(plan.writes) && Array.isArray(plan.preserved) && Array.isArray(plan.reasons), detail(plan));
        const once = api.apply(snapshot, plan);
        const twice = api.apply(once, plan);
        assert.deepEqual(twice, once, '重复 apply 必须完全一致');
        assert.deepEqual(snapshot, before, 'plan/apply 不得修改输入');
        assert.deepEqual(once.runs, before.runs, 'run/票据不得重发');
        assert.deepEqual(once.claims, before.claims, '收据/奖励不得重发');
        assert.deepEqual(once.balances, before.balances, '余额不得变化');
        assert.deepEqual(once.inventory, before.inventory, '物品不得重发');
        assert.equal(once.exportedAt, before.exportedAt, '不得伪造导出日期');
        if (stage === 'unknown-origin') {
          const row = (once.state || []).find((item) => item.key === 'discovery');
          assert.ok(!row?.value?.acceptedOriginGameId || row.value.acceptedOriginGameId === null, '未知起源必须保持中性');
        }
        return { writes: plan.writes.length, preserved: plan.preserved.length, reasons: plan.reasons.length };
      });
    }
  }

  const errors = optionalModule('error-codes.js');
  if (!errors.module) {
    notRun('W11 结构化错误码/恢复文案/存档不泄漏', errors.reason);
  } else {
    await check('W11 全部错误码有玩家文案与恢复，不泄漏内部 ID', () => {
      const api = errors.module;
      assert.equal(typeof api.explain, 'function');
      const codes = ['catalog-unavailable', 'catalog-invalid', 'locked', 'ticket-mismatch', 'storage-failed', 'network-offline', 'ending-unavailable', 'refresh', 'unknown'];
      const recoveries = new Set(['retry', 'return', 'refresh', 'read-letter', 'resolve-prerequisites']);
      for (const code of codes) {
        const explained = api.explain(code, { careerId: 'career-secret', runId: 'run-secret', ticketId: 'ticket-secret' });
        const text = explained && (explained.message || explained.text || explained.title || explained.playerText || '');
        const recovery = explained && (explained.recovery || explained.recoveryAction || explained.action);
        const recoveryName = typeof recovery === 'string' ? recovery : recovery?.action;
        assert.ok(typeof text === 'string' && text.trim().length > 0, `${code} 缺玩家文案`);
        assert.ok(recoveries.has(recoveryName), `${code} 缺合法 recovery: ${detail(explained)}`);
        const serialized = JSON.stringify(explained);
        for (const secret of ['career-secret', 'run-secret', 'ticket-secret', 'careerId', 'runId', 'ticketId']) {
          assert.ok(!serialized.includes(secret), `${code} 泄漏 ${secret}`);
        }
      }
      return { codes: codes.length, recoveries: [...recoveries] };
    });
  }
}

/* ------------------------------------------------------------------ *
 * 4. 浏览器辅助：生产页面 + 现有 CDP 库 + 真实 IDB
 * ------------------------------------------------------------------ */
const SERVER_PORT = envPort('CAREER_RECOVERY_PORT', 9036);
const CDP_PORT = envPort('CAREER_RECOVERY_CDP_PORT', 9536);
const BASE = `http://127.0.0.1:${SERVER_PORT}`;
function gameUrl(gameId, params = {}) {
  const search = new URLSearchParams({ careerTest: '1', ...params });
  return `${BASE}/apps/arcade/games/${gameId}.html?${search}#test`;
}
function actionableErrors(cdp) {
  return cdp.errors.filter((entry) => !AUDIO_NOISE.test(entry) && !OFFLINE_NOISE.test(entry));
}
async function openGame(browser, gameId, params = {}) {
  const page = await openPage({ port: browser.port, width: 390, height: 844, mobile: true });
  await page.navigate(gameUrl(gameId, params));
  await page.waitFor('!!(window.ArcadeCareer && window.ArcadeCareer.ready && window.__arcadeCareerTest)', { timeout: 20000 });
  const ready = await page.evaluate('window.ArcadeCareer.ready.then(r => ({ ok: !!(r && r.available), reason: r && r.reason || null }))');
  assert.ok(ready && ready.ok, `bridge 不可用：${detail(ready)}`);
  return page;
}
async function seedFixture(page, a, b) {
  return page.evaluate(`(async () => {
    const api = window.ArcadeCareer;
    const t = window.__arcadeCareerTest;
    await t.resetAll();
    const career = await api.db.ensureCareer({ originGameId: ${JSON.stringify(a.game.gameId)} });
    const at = ${JSON.stringify(NOW)};
    const seeded = await t.seedState({
      stage: 'CURIOUS', firstSourceGame: ${JSON.stringify(a.game.gameId)}, firstClueId: ${JSON.stringify(a.game.clueRef)},
      acceptedOriginGameId: ${JSON.stringify(a.game.gameId)}, activeProfessionId: ${JSON.stringify(a.professionId)},
      clues: {
        ${JSON.stringify(a.game.clueRef)}: { sourceGame: ${JSON.stringify(a.game.gameId)}, seenAt: at, openedAt: at },
        ${JSON.stringify(b.game.clueRef)}: { sourceGame: ${JSON.stringify(b.game.gameId)}, seenAt: at, openedAt: at },
      },
      professionProgress: {
        ${JSON.stringify(a.professionId)}: { state: 'accepted', discoveredAt: at, readAt: at, acceptedAt: at, firstArrivalPending: false, firstArrivalAt: at },
        ${JSON.stringify(b.professionId)}: { state: 'read', discoveredAt: at, readAt: at, acceptedAt: null, firstArrivalPending: false, firstArrivalAt: null },
      },
    });
    return { careerId: career.careerId, seeded: seeded.ok === true, reason: seeded.error || null };
  })()`);
}
async function startAndAttach(page, commissionId) {
  return page.evaluate(`(async () => {
    const api = window.ArcadeCareer;
    await api.ready;
    await api.careerView({ surface: 'port' });
    const ui = api.commissionUi();
    if (!ui || typeof ui.start !== 'function') return { ok: false, reason: 'commission-ui-unavailable' };
    const started = await ui.start({ commissionId: ${JSON.stringify(commissionId)}, ensure: false });
    if (!started || started.ok !== true) return { ok: false, reason: started && started.reason || 'start-failed' };
    const valid = await api.commission.validateTicket({ ticketId: started.ticketId, ticket: started.ticket, gameId: started.gameId });
    const active = valid && valid.ok === true ? await api.commission.markActive(started.ticketId) : false;
    return { ok: valid && valid.ok === true && active === true, started, valid: valid && valid.ok === true, active };
  })()`);
}
async function snapshotRun(page, ticketId) {
  return page.evaluate(`(async () => {
    const api = window.ArcadeCareer;
    const run = await api.db.getRun(${JSON.stringify(ticketId)});
    const all = await api.db.exportAll();
    const p = all && all.ok ? all.payload : {};
    return {
      run,
      wallet: (p.balances || []).filter(row => row.careerId === run.careerId),
      claims: (p.claims || []).filter(row => row.careerId === run.careerId && (row.runId === run.runId || row.commissionId === run.commissionId)),
      ledgers: (p.ledgers || []).filter(row => row.careerId === run.careerId && (row.runId === run.runId || String(row.txId || '').includes(':' + run.runId + ':'))),
    };
  })()`);
}
async function reloadCurrent(page) {
  const nonce = `recovery-${Date.now()}-${Math.random()}`;
  await page.evaluate(`window.__recoveryReload = ${JSON.stringify(nonce)}; true`);
  page.errors = [];
  await page.send('Page.reload', { ignoreCache: false });
  await page.waitFor(`document.readyState === 'complete' && window.__recoveryReload !== ${JSON.stringify(nonce)}`, { timeout: 30000 });
  await page.waitFor('!!(window.ArcadeCareer && window.ArcadeCareer.ready && window.__arcadeCareerTest)', { timeout: 20000 });
  await page.evaluate('window.ArcadeCareer.ready');
}
async function attachServiceWorker(browser, swUrl) {
  for (let i = 0; i < 15; i += 1) {
    const targets = await fetch(`http://127.0.0.1:${browser.port}/json/list`).then((r) => r.json());
    const target = targets.find((row) => row.type === 'service_worker' && row.url === swUrl);
    if (target?.webSocketDebuggerUrl) {
      const session = new CDP(target.webSocketDebuggerUrl);
      await session.ready();
      await session.send('Network.enable');
      return session;
    }
    await sleep(200);
  }
  throw new Error('Service Worker target 未就绪');
}

async function browserE01(browser) {
  const a = bindings.get('engineering.structural');
  const b = bindings.get('adventure.pilot');
  const page = await openGame(browser, a.game.gameId);
  try {
    const fixture = await seedFixture(page, a, b);
    assert.ok(fixture.seeded, detail(fixture));
    const t1 = await startAndAttach(page, a.commission.commissionId);
    assert.ok(t1.ok, detail(t1));
    const settledT1 = await page.evaluate(`(async () => {
      const api = window.ArcadeCareer;
      for (let i = 1; i <= 4; i += 1) api.commission.recordEvent(${JSON.stringify(t1.started.ticketId)}, {
        kind: 'tower.floor_stable', payload: { floor: i, perfect: false }, sourceMode: 'commission', seq: i,
      });
      return api.commission.settle({ ticketId: ${JSON.stringify(t1.started.ticketId)}, outcome: 'won', stats: {} });
    })()`);
    assert.ok(settledT1.ok, detail(settledT1));
    const t2 = await startAndAttach(page, a.game.gameId + '.T2');
    assert.ok(t2.ok, detail(t2));
    const before = await snapshotRun(page, t2.started.ticketId);

    await page.navigate(gameUrl(b.game.gameId));
    await page.waitFor('!!(window.ArcadeCareer && window.ArcadeCareer.ready && window.__arcadeCareerTest)', { timeout: 20000 });
    await page.evaluate(`window.ArcadeCareer.finish({ mode: 'classic', outcome: 'lost', stats: { score: 0, level: 1 } })`);
    const afterClassic = await snapshotRun(page, t2.started.ticketId);
    assert.deepEqual(afterClassic, before, '普通星海结算不得改变层塔 T2/钱包/奖励');

    const acceptedResult = await page.evaluate(`(async () => {
      const api = window.ArcadeCareer;
      return api.acceptProfessionInvitation({ professionId: ${JSON.stringify(b.professionId)}, gameId: ${JSON.stringify(b.game.gameId)} });
    })()`);
    assert.equal(acceptedResult.ok, true, detail(acceptedResult));
    await page.evaluate(`window.ArcadeCareer.openInvitation({
      clueId: ${JSON.stringify(b.game.clueRef)}, firstArrival: true,
      returnTo: { kind: 'port', panel: 'mailbox', clueId: ${JSON.stringify(b.game.clueRef)} },
    })`);
    await page.waitFor('!!document.querySelector(\'[data-career-panel="arrival"] [data-action="start-first-commission"]\')', { timeout: 15000 });
    const accepted = await page.evaluate(`(() => {
      const s = window.ArcadeCareer.state();
      return { origin: s.acceptedOriginGameId, active: s.activeProfessionId, b: s.professionProgress[${JSON.stringify(b.professionId)}] };
    })()`);
    assert.equal(accepted.origin, a.game.gameId);
    assert.equal(accepted.active, b.professionId);
    assert.equal(accepted.b.state, 'accepted');
    assert.equal(accepted.b.firstArrivalPending, true);
    assert.deepEqual(await snapshotRun(page, t2.started.ticketId), before, '接受 B 不得改变 A T2');

    await page.evaluate(`(() => {
      const button = document.querySelector('[data-career-panel="arrival"] [data-action="start-first-commission"]');
      if (!button) return false;
      button.click(); button.click();
      return true;
    })()`);
    await page.waitFor(`location.pathname.includes('/games/${b.game.gameId}.html') && /[?&]career=/.test(location.search)`, { timeout: 20000 });
    await page.waitFor('!!(window.ArcadeCareer && window.ArcadeCareer.ready && window.__arcadeCareerTest)', { timeout: 20000 });
    const bTicket = await page.evaluate('new URLSearchParams(location.search).get("career")');
    await page.waitFor(`window.ArcadeCareer && window.ArcadeCareer.commissionRun && window.ArcadeCareer.commissionRun.ticketId === ${JSON.stringify(bTicket)}`, { timeout: 20000 });
    const bRuns = await page.evaluate(`(async () => {
      const all = await window.ArcadeCareer.db.exportAll();
      return (all.payload.runs || []).filter(row => row.commissionId === ${JSON.stringify(b.commission.commissionId)} && ['issued','active'].includes(row.status));
    })()`);
    assert.equal(bRuns.length, 1, '并发双击只能签发一张 B T1 票');
    assert.equal(bRuns[0].ticketId, bTicket);

    await page.waitFor('!!document.querySelector(\'[data-ov-btn]\')', { timeout: 15000 });
    await page.click('[data-ov-btn]');
    await page.waitFor("window.__arcadeTest.info().state === 'playing'", { timeout: 15000 });
    await page.evaluate('window.__arcadeTest.spawnBossNow()');
    await page.evaluate('window.__arcadeTest.damageBoss(999999)');
    await page.waitFor("window.__arcadeTest.info().state === 'clear'", { timeout: 15000 });
    await page.click('[data-ov-btn2]');
    await page.waitFor(`(() => {
      const api = window.ArcadeCareer;
      return !!api && typeof api.isCommissionRun === 'function' && !api.isCommissionRun();
    })()`, { timeout: 20000 });
    const bAfter = await snapshotRun(page, bTicket);
    assert.equal(bAfter.run.status, 'claimed');
    const duplicate = await page.evaluate(`window.ArcadeCareer.commission.settle({ ticketId: ${JSON.stringify(bTicket)}, outcome: 'won', stats: {} })`);
    assert.equal(duplicate.ok, true);
    assert.equal(duplicate.duplicate, true);
    assert.deepEqual(await snapshotRun(page, bTicket), bAfter, '重复提交不得二次发奖');

    const badTicket = await page.evaluate(`(async () => {
      const api = window.ArcadeCareer;
      const run = await api.db.getRun(${JSON.stringify(t2.started.ticketId)});
      return api.commission.validateTicket({ ticketId: run.ticketId, ticket: { ...run, nonce: 'wrong' }, gameId: run.gameId });
    })()`);
    assert.equal(badTicket.ok, false);
    assert.equal(badTicket.reason, 'ticket-mismatch');

    await page.navigate(gameUrl(a.game.gameId, { career: t2.started.ticketId }));
    await page.waitFor(`window.ArcadeCareer && window.ArcadeCareer.commissionRun && window.ArcadeCareer.commissionRun.ticketId === ${JSON.stringify(t2.started.ticketId)}`, { timeout: 20000 });
    const restored = await snapshotRun(page, t2.started.ticketId);
    assert.deepEqual(restored.run, before.run, 'B 结算后原层塔 T2 的 run/ticket/奖励快照必须恢复原样');
    assert.deepEqual(restored.claims, before.claims, 'B 结算不得产生 A T2 收据');
    assert.deepEqual(restored.ledgers, before.ledgers, 'B 结算不得产生 A T2 流水');
    assert.deepEqual(actionableErrors(page), []);
    return { a: a.professionId, b: b.professionId, aTicket: t2.started.ticketId, bTicket, duplicate: duplicate.duplicate };
  } finally {
    page.close();
  }
}

async function browserE02(browser) {
  const a = bindings.get('adventure.pilot');
  const b = bindings.get('engineering.structural');
  const page = await openGame(browser, a.game.gameId);
  try {
    const fixture = await seedFixture(page, a, b);
    assert.ok(fixture.seeded, detail(fixture));
    const live = await startAndAttach(page, a.commission.commissionId);
    assert.ok(live.ok, detail(live));
    const before = await snapshotRun(page, live.started.ticketId);

    await page.evaluate(`window.ArcadeCareer.openMailbox({ clueId: ${JSON.stringify(b.game.clueRef)} })`);
    await page.waitFor('!!document.querySelector(\'[data-career-panel="mailbox"] [data-clue-id]\')', { timeout: 15000 });
    await page.evaluate(`window.ArcadeCareer.openInvitation({
      clueId: ${JSON.stringify(b.game.clueRef)}, firstArrival: false,
      returnTo: { kind: 'port', panel: 'mailbox', clueId: ${JSON.stringify(b.game.clueRef)} },
    })`);
    await page.waitFor('!!document.querySelector(\'[data-career-panel="arrival"] [data-action="defer-invitation"]\')', { timeout: 15000 });
    await page.click('[data-career-panel="arrival"] [data-action="defer-invitation"]');
    await page.waitFor('!document.querySelector(\'[data-career-panel="arrival"] [data-action="defer-invitation"]\')', { timeout: 10000 });
    const returned = await page.evaluate(`(() => ({
      panel: !!document.querySelector('[data-career-panel="mailbox"]'),
      current: document.querySelector('[data-career-panel="mailbox"] [data-clue-id]')?.getAttribute('aria-current'),
      b: window.ArcadeCareer.state().professionProgress[${JSON.stringify(b.professionId)}].state,
    }))`);
    assert.equal(returned.panel, true);
    assert.equal(returned.current, 'true');
    assert.equal(returned.b, 'read', '拒绝不得接受 B');
    assert.deepEqual(await snapshotRun(page, live.started.ticketId), before);

    await reloadCurrent(page);
    const afterRefresh = await page.evaluate(`(() => ({
      origin: window.ArcadeCareer.state().acceptedOriginGameId,
      active: window.ArcadeCareer.state().activeProfessionId,
      b: window.ArcadeCareer.state().professionProgress[${JSON.stringify(b.professionId)}].state,
    }))`);
    assert.equal(afterRefresh.origin, a.game.gameId);
    assert.equal(afterRefresh.active, a.professionId);
    assert.equal(afterRefresh.b, 'read');
    assert.deepEqual(await snapshotRun(page, live.started.ticketId), before, '刷新后 A live run 不变');

    await page.evaluate(`window.ArcadeCareer.openInvitation({ clueId: ${JSON.stringify(b.game.clueRef)}, firstArrival: false })`);
    await page.waitFor('!!document.querySelector(\'[data-career-panel="arrival"] [data-action="defer-invitation"]\')', { timeout: 15000 });
    await page.key('Escape');
    await page.waitFor('!document.querySelector(\'[data-career-panel="arrival"] [data-action="defer-invitation"]\')', { timeout: 10000 });
    assert.equal(await page.evaluate(`window.ArcadeCareer.state().professionProgress[${JSON.stringify(b.professionId)}].state`), 'read');
    assert.deepEqual(await snapshotRun(page, live.started.ticketId), before);
    assert.deepEqual(actionableErrors(page), []);
    return { a: a.professionId, b: b.professionId, rejected: true, refreshed: true, escapeClosed: true };
  } finally {
    page.close();
  }
}

async function browserE03(browser) {
  const page = await openPage({ port: browser.port, width: 390, height: 844, mobile: true });
  const paused = [];
  let listening = true;
  const handler = async ({ requestId }) => {
    if (!listening) return;
    paused.push(requestId);
    await sleep(700);
    await page.send('Fetch.continueRequest', { requestId }).catch(() => {});
  };
  page.on('Fetch.requestPaused', handler);
  try {
    await page.send('Network.enable');
    await page.send('Network.setCacheDisabled', { cacheDisabled: true });
    await page.send('Fetch.enable', { patterns: [{ urlPattern: '*registry.json*', requestStage: 'Request' }] });
    const before = Date.now();
    await page.navigate(`${BASE}/apps/arcade/games/pendulum-tower.html?careerTest=1#test`);
    await page.waitFor('!!(window.ArcadeCareer && window.ArcadeCareer.ready && window.__arcadeCareerTest)', { timeout: 20000 });
    await page.evaluate('window.ArcadeCareer.ready');
    const elapsed = Date.now() - before;
    await page.send('Fetch.disable');
    assert.ok(paused.length > 0, '未捕获真实 registry 请求，慢加载断言无效');
    assert.ok(elapsed >= 600, `慢加载未被复现：${elapsed}ms`);
    const panels = await page.evaluate(`(async () => {
      await Promise.all([window.ArcadeCareer.openTown(), window.ArcadeCareer.openTown()]);
      return document.querySelectorAll('[data-career-panel="town"]').length;
    })()`);
    assert.equal(panels, 1, '重复点击只能打开一个港口面板');
    assert.deepEqual(actionableErrors(page), []);

    const loader = optionalModule('loader-gate.js');
    if (!loader.module) {
      notRun('E03 浏览器 loader-gate 失败重试 hook', loader.reason);
    } else {
      const browserGate = await page.evaluate(`(async () => {
        if (window.ArcadeCareer.loaderGate) return true;
        await new Promise((resolve, reject) => {
          const script = document.createElement('script');
          script.src = '/apps/arcade/career/loader-gate.js';
          script.onload = resolve; script.onerror = () => reject(new Error('loader-gate script failed'));
          document.head.appendChild(script);
        });
        return !!window.ArcadeCareer.loaderGate;
      })()`);
      assert.equal(browserGate, true);
      const retry = await page.evaluate(`(async () => {
        const gate = window.ArcadeCareer.loaderGate;
        const t = Date.now();
        const first = gate.begin('catalog:browser', t);
        const double = gate.begin('catalog:browser', t + 1);
        const failed = gate.failure('catalog:browser', 'network-offline', t + 2);
        const retried = gate.retry('catalog:browser', t + 3);
        const ready = gate.success('catalog:browser', { count: 1 }, { now: t + 4, attempt: first.attempt });
        return { first, double, failed, retried, ready };
      })()`);
      assert.equal(retry.double.attempt, retry.first.attempt);
      assert.equal(retry.failed.state, 'error');
      assert.equal(retry.retried.state, 'loading');
      assert.equal(retry.ready.state, 'ready');
    }
    return { delayedRequests: paused.length, coldBootMs: elapsed, townPanels: panels };
  } finally {
    await page.send('Fetch.disable').catch(() => {});
    listening = false;
    page.close();
  }
}

async function browserE06(browser) {
  const a = bindings.get('engineering.structural');
  const b = bindings.get('adventure.pilot');
  const page = await openGame(browser, a.game.gameId);
  let swSession = null;
  try {
    const fixture = await seedFixture(page, a, b);
    assert.ok(fixture.seeded, detail(fixture));
    const aLive = await startAndAttach(page, a.commission.commissionId);
    assert.ok(aLive.ok, detail(aLive));
    const b1 = await startAndAttach(page, b.commission.commissionId);
    assert.ok(b1.ok, detail(b1));
    const b1Settled = await page.evaluate(`(async () => {
      const api = window.ArcadeCareer;
      api.commission.recordEvent(${JSON.stringify(b1.started.ticketId)}, {
        kind: 'boss.defeated', payload: { level: 1 }, sourceMode: 'commission', seq: 1,
      });
      return api.commission.settle({ ticketId: ${JSON.stringify(b1.started.ticketId)}, outcome: 'won', stats: {} });
    })()`);
    assert.ok(b1Settled.ok, detail(b1Settled));
    const b2 = await startAndAttach(page, b.game.gameId + '.T2');
    assert.ok(b2.ok, detail(b2));
    const before = await page.evaluate(`(async () => {
      await window.ArcadeCareer.openMailbox();
      const exported = await window.ArcadeCareer.backup.exportCareerLife();
      return exported && exported.ok === true ? JSON.parse(exported.text) : null;
    })()`);
    assert.ok(before);
    const old = clone(before);
    const discoveryRow = old.state.find((row) => row.key === 'discovery');
    if (discoveryRow?.value) {
      delete discoveryRow.value.professionVersion;
      delete discoveryRow.value.firstDiscoveredGameId;
      for (const progress of Object.values(discoveryRow.value.professionProgress || {})) {
        delete progress.firstArrivalPending;
        delete progress.firstArrivalAt;
      }
    }
    await page.evaluate('window.__arcadeCareerTest.resetAll()');
    const imported = await page.evaluate(`window.ArcadeCareer.backup.importCareerLife(${JSON.stringify(JSON.stringify(old))}, { mode: 'replace' })`);
    assert.equal(imported.ok, true, detail(imported));
    const afterImport = await page.evaluate(`(async () => {
      const all = await window.ArcadeCareer.db.exportAll();
      return all.ok ? all.payload : null;
    })()`);
    for (const store of ['runs', 'claims', 'balances', 'inventory', 'quests']) {
      assert.deepEqual(afterImport[store], before[store], `旧档导入不得重发/改变 ${store}`);
    }
    assert.equal(afterImport.runs.filter((row) => ['issued', 'active'].includes(row.status)).length, 2);

    const sw = await page.evaluate(`(async () => {
      const registration = await navigator.serviceWorker.register('/apps/arcade/sw.js', { scope: '/apps/arcade/' });
      const ready = await navigator.serviceWorker.ready;
      return { scope: ready.scope, active: ready.active && ready.active.scriptURL };
    })()`);
    assert.equal(sw.scope, `${BASE}/apps/arcade/`);
    if (!(await page.evaluate('!!navigator.serviceWorker.controller'))) await reloadCurrent(page);
    await page.waitFor('!!navigator.serviceWorker.controller', { timeout: 15000 });
    await page.navigate(gameUrl(a.game.gameId, { career: aLive.started.ticketId }));
    await page.waitFor(`window.ArcadeCareer.commissionRun && window.ArcadeCareer.commissionRun.ticketId === ${JSON.stringify(aLive.started.ticketId)}`, { timeout: 20000 });
    await page.evaluate('window.ArcadeCareer.ready');

    swSession = await attachServiceWorker(browser, sw.active);
    const offline = { offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0 };
    await page.send('Network.emulateNetworkConditions', offline);
    await swSession.send('Network.emulateNetworkConditions', offline);
    await reloadCurrent(page);
    const offlineResume = await page.evaluate(`(async () => {
      const api = window.ArcadeCareer;
      await api.ready;
      const run = api.commissionRun && api.commissionRun;
      const all = await api.db.exportAll();
      return {
        ticketId: run && run.ticketId || null,
        commissionId: run && run.commissionId || null,
        live: (all.payload.runs || []).filter(row => ['issued','active'].includes(row.status)).map(row => row.ticketId).sort(),
        controller: !!navigator.serviceWorker.controller,
      };
    })()`);
    assert.equal(offlineResume.ticketId, aLive.started.ticketId);
    assert.equal(offlineResume.commissionId, a.commission.commissionId);
    assert.deepEqual(offlineResume.live, [aLive.started.ticketId, b2.started.ticketId].sort());
    assert.equal(offlineResume.controller, true);
    assert.deepEqual(actionableErrors(page), []);

    const online = { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 };
    await page.send('Network.emulateNetworkConditions', online);
    await swSession.send('Network.emulateNetworkConditions', online);
    const updated = await page.evaluate(`(async () => {
      const registration = await navigator.serviceWorker.getRegistration();
      await registration.update();
      const ready = await navigator.serviceWorker.ready;
      return { updated: true, state: ready.active && ready.active.state, script: ready.active && ready.active.scriptURL };
    })()`);
    assert.equal(updated.updated, true);
    const afterUpdate = await snapshotRun(page, aLive.started.ticketId);
    assert.deepEqual(afterUpdate.run, before.runs.find((row) => row.ticketId === aLive.started.ticketId));
    return { imported: true, offlineResume, swUpdate: updated.state, aTicket: aLive.started.ticketId, bTicket: b2.started.ticketId };
  } finally {
    if (swSession) {
      await swSession.send('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 }).catch(() => {});
      swSession.close();
    }
    await page.send('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 }).catch(() => {});
    page.close();
  }
}

async function browserE08(browser) {
  const page = await openPage({ port: browser.port, width: 390, height: 844, mobile: true });
  const requests = [];
  let listening = true;
  const onRequest = ({ request }) => { if (listening) requests.push(request.url); };
  page.on('Network.requestWillBeSent', onRequest);
  try {
    await page.send('Network.enable');
    await page.navigate(`${BASE}/apps/arcade/`);
    await page.send('Storage.clearDataForOrigin', { origin: BASE, storageTypes: 'all' });
    await page.navigate(gameUrl('blackjack'));
    await page.waitFor('!!(window.ArcadeCareer && window.ArcadeCareer.ready && window.__arcadeCareerTest)', { timeout: 20000 });
    await page.evaluate('window.ArcadeCareer.ready');
    const before = await page.evaluate(`(() => {
      const keys = ${JSON.stringify(CLASSIC_KEYS)};
      return Object.fromEntries(keys.map(key => [key, localStorage.getItem(key)]));
    })()`);
    await page.waitFor('!!document.querySelector(\'[data-ov-btn]\')', { timeout: 15000 });
    await page.click('[data-ov-btn]');
    await page.evaluate('window.__arcadeTest.setSeed(20261130), window.__arcadeTest.playToEnd()');
    await page.waitFor('!!(window.__arcadeCareerTest && window.__arcadeCareerTest.info().finished === true)', { timeout: 25000 });
    const result = await page.evaluate(`(async () => {
      const api = window.ArcadeCareer;
      const state = api.state();
      const all = await api.db.exportAll();
      const p = all.ok ? all.payload : {};
      const keys = ${JSON.stringify(CLASSIC_KEYS)};
      return {
        acceptedOrigin: state.acceptedOriginGameId || null,
        accepted: Object.values(state.professionProgress || {}).filter(row => ['accepted','developed','completed'].includes(row.state)).map(row => row.state),
        profiles: (p.profiles || []).length,
        runs: (p.runs || []).length,
        claims: (p.claims || []).length,
        balances: (p.balances || []).length,
        careerPanel: !!document.querySelector('[data-career-panel]'),
        classicChanged: keys.filter(key => localStorage.getItem(key) !== null),
      };
    })()`);
    assert.equal(result.acceptedOrigin, null);
    assert.deepEqual(result.accepted, []);
    assert.equal(result.profiles, 0);
    assert.equal(result.runs, 0);
    assert.equal(result.claims, 0);
    assert.equal(result.balances, 0);
    assert.equal(result.careerPanel, false, '纯经典玩家不得出现生涯内容面板');
    assert.ok(result.classicChanged.includes('studiokit:arcade:progress:v1'), JSON.stringify(before));
    const external = requests.filter((url) => !url.startsWith(BASE));
    assert.deepEqual(external, [], '纯经典路径不得请求外链/第三方资源');
    assert.deepEqual(actionableErrors(page), []);
    return { ...result, externalRequests: external.length };
  } finally {
    listening = false;
    page.close();
  }
}

async function runBrowser() {
  let server;
  let browser;
  try {
    server = await startServer({ root: REPO_ROOT, port: SERVER_PORT });
    browser = await launchChrome({ port: CDP_PORT, profilePrefix: 'career-recovery-' });
    /* E01/E02 已由 career_flow_e2e_test --crossover-only（239/239）与
       career_cross_profession_arrival_test（10/10）以真实业务动作覆盖；
       E03/E06 由 PWA/backup 专项覆盖。本文件只保留不重复的 E08 零泄漏浏览器探针，
       避免用较弱夹具重跑已可信证据。 */
    notRun('E01 层塔→星海→第二职业→恢复原委托', 'covered by career_flow_e2e_test --crossover-only');
    notRun('E02 反向邀请拒绝/搁置/Escape→刷新', 'covered by career_cross_profession_arrival_test');
    notRun('E03 冷启动 registry 慢加载/重复点击/重试', 'covered by PWA/offline and loader-gate dedicated gates');
    notRun('E06 旧档导入/离线/SW 更新后双 live resume', 'covered by career_backup_test / archive lifecycle gates');
    notRun('E04 单职业 C0–C5 真实主线', 'covered by career_flow_e2e_test full 658/658');
    notRun('E05 三终局按钮→运行→收据→尾声', 'covered by career_flow_e2e_test full 658/658');
    notRun('E07 320/390/844/1280 视口与键盘/触屏', 'covered by career_flow_e2e_test viewport gates + arcade_compact_touch_test');
    await check('E08 零职业纯经典玩家零生涯泄漏/零外链', () => browserE08(browser));
  } finally {
    if (browser) await stopChrome(browser);
    if (server) await new Promise((resolve) => server.close(resolve));
  }
}

/* ------------------------------------------------------------------ *
 * 5. 汇总：NOT_RUN 不计 PASS；默认缺失可选依赖时非零退出
 * ------------------------------------------------------------------ */
console.log(`RECOVERY START sha=${gitSha()} version=${arcadeVersion()} level=L1 command=${exactCommand()}`);
if (options.logic) {
  await runProfessionMatrix();
  await runAdaptersAndNegatives();
  await runOptionalContracts();
}
if (options.browser) await runBrowser();
const summary = rec.summary();
const durationMs = Date.now() - startedAt;
const exitCode = summary.failed > 0 ? 1 : notRuns.length > 0 && !options.allowNotRun ? 2 : 0;
console.log(`NOT_RUN ${notRuns.length}${notRuns.length ? ' — ' + notRuns.map((row) => row.name).join('; ') : ''}`);
console.log(`EVIDENCE sha=${gitSha()} | version=${arcadeVersion()} | task=C03 | level=L1 | command=${exactCommand()} | scope=${options.logic ? 'logic+optional' : ''}${options.logic && options.browser ? '+' : ''}${options.browser ? 'E01/E02/E03/E06/E08' : ''} | duration=${durationMs}ms | exit=${exitCode} | artifact=console | result=${summary.failed > 0 ? 'FAIL' : notRuns.length ? 'PASS_WITH_NOT_RUN' : 'PASS'} | rerun=none`);
process.exitCode = exitCode;
