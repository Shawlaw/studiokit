#!/usr/bin/env node
/**
 * 0.24.5 B01 chapterPlan 只读章节规划门禁（纯 Node，L0/L1；无 Chrome）。
 *
 * 用真实目录（campaign / commissions / chapter-01 / registry / items /
 * world-work / alternatives / story-evidence）构造最小可信状态：
 * - 16 个职业逐一作为唯一已接受职业，从 C1 推进到 C4；
 * - 每一章都必须由真实工单 / 世界通用工作 / 真实代办可达，路径无循环；
 * - 已清委托、证据与旗标只用真实收据推导，不向输入注入假章节旗标；
 * - 无任何未接受职业出现在贡献/协作/推荐动作中；
 * - 资金从 0 开始可达，付费代办在未付钱时不可执行且给出真实缺口；
 * - 既有 plan/explain/validate 导出与输出形状完全兼容。
 *
 * 可用 CHAPTER_PLAN_PROFESSIONS=prof.a,prof.b 参数化子集；缺省覆盖全部真实职业。
 * 运行：node tools/career_chapter_plan_test.mjs
 * 退出码：0 全 PASS；1 有 FAIL；2 用法错误。
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

if (process.argv.slice(2).length > 0) {
  console.error('usage: node tools/career_chapter_plan_test.mjs（不接受位置参数，可用 CHAPTER_PLAN_PROFESSIONS 环境变量）');
  process.exit(2);
}

const require = createRequire(import.meta.url);
const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, '..');
const CAREER_DIR = path.join(REPO_ROOT, 'apps', 'arcade', 'career');
const CONTENT_DIR = path.join(CAREER_DIR, 'content');

const routePlanner = require(path.join(CAREER_DIR, 'route-planner.js'));
const storyEvidence = require(path.join(CAREER_DIR, 'story-evidence.js'));
const alternatives = require(path.join(CAREER_DIR, 'alternatives.js'));

const readJson = (name) => JSON.parse(fs.readFileSync(path.join(CONTENT_DIR, name), 'utf8'));
const CAMPAIGN = readJson('campaign.json');
const COMMISSIONS = readJson('commissions.json');
const CHAPTER = readJson('chapter-01.json');
const REGISTRY = readJson('registry.json');
const ITEMS = readJson('items.json');
const WORLD_WORK = readJson('world-work.json');
const COMMISSION_BY_ID = new Map(COMMISSIONS.commissions.map((commission) => [commission.commissionId, commission]));
const PROFESSIONS = REGISTRY.professions.map((profession) => profession.professionId).sort();
const WORLD_IDS = WORLD_WORK.commissionIds.slice().sort();
const OFFERS = ['alt.courier', 'alt.records'].map((id) => alternatives.getOffer(id)).filter(Boolean);

const results = [];
function check(name, ok, detail) {
  results.push({ name, ok: !!ok, detail: ok ? '' : detail === undefined ? '' : String(detail) });
}
function checkEq(name, actual, expected) {
  check(name, actual === expected, 'expected ' + JSON.stringify(expected) + ' got ' + JSON.stringify(actual));
}
function eq(name, actual, expected) {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  check(name, a === e, 'expected ' + e + ' got ' + a);
}
function clone(value) {
  return JSON.parse(JSON.stringify(value));
}
function unique(values) {
  return Array.from(new Set(values));
}

function configurePlanner() {
  const evidence = storyEvidence.createStoryEvidence({});
  const evidenceConfig = evidence.configure({ commissions: COMMISSIONS, chapter: CHAPTER, items: ITEMS });
  const planner = routePlanner.create();
  const config = planner.configure({
    commissions: COMMISSIONS,
    items: ITEMS,
    chapter: CHAPTER,
    registry: REGISTRY,
    evidence,
    worldWork: WORLD_WORK,
    campaign: CAMPAIGN,
    alternatives: { offers: OFFERS },
  });
  return { planner, evidence, evidenceConfig, config };
}

const fixture = configurePlanner();

function unlockMet(commission, cleared, flags) {
  function walk(node) {
    if (!node || typeof node !== 'object') return false;
    if (Array.isArray(node.all)) return node.all.every(walk);
    if (Array.isArray(node.any)) return node.any.length > 0 && node.any.some(walk);
    if (typeof node.commissionCleared === 'string') return cleared.has(node.commissionCleared);
    if (typeof node.chapterFlag === 'string') return flags.has(node.chapterFlag);
    return false;
  }
  return walk(commission.unlock || { all: [] });
}

function storyFlagsOf(claims, quests, baseFlags) {
  const report = fixture.evidence.storyFlags({ claims, quests, flags: baseFlags, wallet: { credits: 0, items: {} } });
  if (!report || report.ok !== true) return [];
  return unique(['C0.port_seen'].concat(report.allFlags || [])).sort();
}

function availableFor(professionId, cleared, flags) {
  const available = [];
  COMMISSIONS.commissions.forEach((commission) => {
    const own = commission.professionId === professionId;
    const world = WORLD_IDS.includes(commission.commissionId);
    if (!own && !world) return;
    if (cleared.has(commission.commissionId)) return;
    if (!unlockMet(commission, cleared, flags)) return;
    available.push(commission.commissionId);
  });
  return unique(available).sort();
}

function claimFor(commissionId) {
  const commission = COMMISSION_BY_ID.get(commissionId);
  if (!commission) return null;
  return {
    commissionId,
    evidence: (commission.reward.evidence || []).slice(),
    flags: (commission.reward.flags || []).slice(),
  };
}

function initialState(professionId) {
  return {
    professionId,
    claims: [],
    quests: [],
    cleared: new Set(),
    rented: false,
    wallet: { credits: 0, items: {}, equipment: {} },
  };
}

function applyStep(state, step) {
  if (!step || step.requiresSpecificProfession !== false) return false;
  const cost = step.cost || { credits: 0, items: {} };
  state.wallet.credits -= Number(cost.credits || 0);
  Object.entries(cost.items || {}).forEach(([itemId, count]) => {
    state.wallet.items[itemId] = (state.wallet.items[itemId] || 0) - count;
    if (state.wallet.items[itemId] <= 0) delete state.wallet.items[itemId];
  });
  const grant = step.grants || {};
  state.wallet.credits += Number(grant.credits || 0);
  Object.entries(grant.items || {}).forEach(([itemId, count]) => {
    state.wallet.items[itemId] = (state.wallet.items[itemId] || 0) + count;
  });
  if (step.mechanism === 'rental') {
    state.rented = true;
    return true;
  }
  if (step.mechanism === 'profession-commission') {
    const commission = COMMISSION_BY_ID.get(step.commissionId);
    if (!commission) return false;
    state.cleared.add(step.commissionId);
    state.claims.push(claimFor(step.commissionId));
    return true;
  }
  if (step.mechanism === 'errand') {
    const offer = OFFERS.find((item) => item.offerId === step.offerId);
    if (!offer) return false;
    state.quests.push({ nodeId: offer.offerId, kind: 'alternative', status: 'cleared', flags: offer.flags.slice(), evidence: offer.evidence.slice() });
    return true;
  }
  return step.mechanism === 'market-material';
}

function planFor(state, chapterId, extra = {}) {
  const flags = storyFlagsOf(state.claims, state.quests, ['C0.port_seen']);
  const cleared = Array.from(state.cleared).sort();
  return fixture.planner.chapterPlan(Object.assign({
    chapterId,
    flags,
    evidence: [],
    cleared,
    available: availableFor(state.professionId, state.cleared, new Set(flags)),
    acceptedProfessionIds: [state.professionId],
    discoveredProfessionIds: [state.professionId],
    activeProfessionId: state.professionId,
    wallet: state.wallet,
    quests: state.quests,
    claims: state.claims,
    runs: [],
    catalog: { campaign: CAMPAIGN },
  }, extra));
}

/* ------------------------------------------------------------------ A API / 兼容 */

{
  check('A01 旧导出全部仍为函数', ['configure', 'reset', 'status', 'isConfigured', 'plan', 'worldWorkPath', 'chapterAlternatives', 'explain', 'validate', 'create'].every((name) => typeof routePlanner[name] === 'function'));
  checkEq('A02 chapterPlan 为加性导出', typeof fixture.planner.chapterPlan, 'function');
  checkEq('A03 真实内容配置成功', fixture.config.ok, true);
  checkEq('A04 真实证据模块配置成功', fixture.evidenceConfig.ok, true);
  checkEq('A05 世界通用工作来自真实目录', WORLD_IDS.length, WORLD_WORK.commissionIds.length);
  const sample = fixture.planner.plan({ originGameId: 'memory-flip', professionId: 'research.archivist', wallet: { credits: 0, items: {} }, quests: [], claims: [], flags: [] });
  eq('A06 既有 plan 顶层键集合未变', Object.keys(sample).sort(), [
    'ok', 'reason', 'complete', 'originGameId', 'originName', 'originFirstStep', 'professionId', 'professionName',
    'professionDomain', 'gameId', 'gameDisplayName', 'level', 'levelId', 'levelName', 'levelSource', 'mode',
    'steps', 'blockers', 'alternatives', 'supplies', 'flags', 'cleared', 'workload', 'summaryText', 'contentVersion',
  ].sort());
  check('A07 既有 validate 未回归', fixture.planner.validate().ok === true);
}

/* ------------------------------------------------------------------ B 单职业真路线 */

const selected = process.env.CHAPTER_PLAN_PROFESSIONS
  ? unique(process.env.CHAPTER_PLAN_PROFESSIONS.split(',').map((id) => id.trim()).filter(Boolean))
  : PROFESSIONS;
const invalidSelected = selected.filter((id) => !PROFESSIONS.includes(id));
check('B00 参数化职业均来自真实目录', invalidSelected.length === 0, invalidSelected.join(','));

selected.forEach((professionId) => {
  const state = initialState(professionId);
  const chapterReports = [];
  ['C1', 'C2', 'C3', 'C4'].forEach((chapterId) => {
    const report = planFor(state, chapterId);
    chapterReports.push(report);
    const tag = `${professionId}/${chapterId}`;
    check(`${tag} 只读规划成功`, report.ok === true, report.reason || '');
    check(`${tag} 当前章有真实缺口或已可提交`, report.gaps.length > 0 || report.submitConditions.ready === true);
    if (report.submitConditions.ready === true) {
      eq(`${tag} 可提交时推荐 chapter-submit`, report.recommendedAction.kind, 'chapter-submit');
      eq(`${tag} chapter-submit requiredIds`, report.recommendedAction.requiredIds, ['chapterId']);
      return;
    }
    check(`${tag} 当前职业可证明到提交`, report.proof.reachable === true, JSON.stringify(report.gaps).slice(0, 240));
    check(`${tag} 路径非空`, report.proof.steps.length > 0);
    check(`${tag} 无循环`, report.proof.noCycles === true && report.proof.cycles === 0);
    check(`${tag} 只用已接受职业`, report.proof.usesOnlyAcceptedProfessions === true, JSON.stringify(report.proof.professionViolations));
    check(`${tag} 只用真实证据 token`, report.proof.usesOnlyDeclaredTokens === true, JSON.stringify(report.proof.tokenViolations));
    check(`${tag} 无假旗标`, report.proof.noFakeFlags === true, JSON.stringify(report.proof.flagViolations));
    check(`${tag} 资金可达`, report.proof.fundsReachable === true && report.economy.shortfall === 0, JSON.stringify(report.economy));
    check(`${tag} 当前 available 被尊重`, report.proof.currentAvailabilityRespected === true, JSON.stringify(report.proof.availabilityViolations));
    const commissionSteps = report.proof.steps.filter((step) => step.mechanism === 'profession-commission');
    const ids = commissionSteps.map((step) => step.commissionId);
    check(`${tag} 路径不重复委托`, unique(ids).length === ids.length, ids.join(','));
    check(`${tag} 路径委托均为真实 ID`, ids.every((id) => COMMISSION_BY_ID.has(id)), ids.join(','));
    check(`${tag} 路径不引用未接受职业`, ids.every((id) => {
      const commission = COMMISSION_BY_ID.get(id);
      return WORLD_IDS.includes(id) || commission.professionId === professionId;
    }), ids.join(','));
    check(`${tag} 每一步 requiresSpecificProfession 恒 false`, report.proof.steps.every((step) => step.requiresSpecificProfession === false));
    check(`${tag} 贡献不暴露其他职业`, report.contributions.every((entry) => {
      if (entry.category === 'world') return !Object.prototype.hasOwnProperty.call(entry, 'professionId');
      return entry.professionId === professionId;
    }));
    check(`${tag} 协作只引用真实世界工作`, report.collaborations.every((entry) => WORLD_IDS.includes(entry.commissionId) && entry.requiresSpecificProfession === false));
    const action = report.recommendedAction;
    check(`${tag} 推荐动作判别联合合法`, ['commission-start', 'commission-resume', 'commission-submit', 'chapter-submit', 'assistance', 'receipt', 'introduction', 'no_action'].includes(action.kind), action.kind);
    check(`${tag} 推荐动作 requiredIds 非空`, Array.isArray(action.requiredIds) && action.requiredIds.length > 0, JSON.stringify(action));
    if (action.commissionId) check(`${tag} 推荐委托为真实 ID`, COMMISSION_BY_ID.has(action.commissionId), action.commissionId);
    report.proof.steps.slice().sort((a, b) => a.requiredIds.indexOf('chapterId') - b.requiredIds.indexOf('chapterId')).forEach((step) => check(`${tag} 步骤可应用`, applyStep(state, step) === true));
  });
  const finalReport = planFor(state, chapterReports[chapterReports.length - 1].chapterId || 'C4');
  check(`${professionId}/C4 应用全部真实步骤后可提交`, finalReport.submitConditions.ready === true, JSON.stringify(finalReport.gaps).slice(0, 240));
  check(`${professionId}/C4 完成后无未解缺口`, finalReport.gaps.every((gap) => gap.recoverable !== false), JSON.stringify(finalReport.gaps).slice(0, 240));
});

/* ------------------------------------------------------------------ C 资金 / 假旗标 / 未接受职业 */

{
  const state = initialState(PROFESSIONS[0]);
  const poor = planFor(state, 'C1', { wallet: { credits: 0, items: {}, equipment: {} } });
  const paid = poor.assistance.filter((entry) => entry.mechanism === 'errand');
  check('C01 真实代办均存在', paid.length === OFFERS.length);
  check('C02 资金不足时代办不可执行', paid.every((entry) => entry.actionable === false && entry.affordable === false));
  check('C03 资金不足给出真实缺口', paid.every((entry) => Array.isArray(entry.missing) && entry.missing.some((item) => item.kind === 'credits' && item.need > 0)));
  check('C04 资金不足不推荐付费代办', poor.recommendedAction.kind !== 'assistance' || poor.recommendedAction.offerId === undefined);
  const rich = planFor(state, 'C1', { wallet: { credits: 1000, items: { alloy: 2 }, equipment: {} } });
  check('C05 钱与材料齐全后代办可执行', rich.assistance.filter((entry) => entry.mechanism === 'errand').every((entry) => entry.actionable === true));

  const fake = planFor(state, 'C3', { flags: ['C0.port_seen', 'C2.fake_flag', 'C3.truth_found'], evidence: [], cleared: [] });
  check('C06 假章节旗标不构成求解路径', fake.proof.reachable === false || fake.submitConditions.ready === false);
  check('C07 假旗标不进入真实可提交条件', !fake.submitConditions.requiredFlags.includes('C2.fake_flag'));

  const undiscovered = planFor(state, 'C1', { discoveredProfessionIds: [], acceptedProfessionIds: [PROFESSIONS[0]] });
  check('C08 未发现职业不会作为已接受贡献', undiscovered.contributions.filter((entry) => entry.category === 'profession').length === 0);
  check('C09 未发现职业不会成为推荐动作', !undiscovered.recommendedAction.commissionId || WORLD_IDS.includes(undiscovered.recommendedAction.commissionId));

  const frozen = planFor(state, 'C1');
  const snapshot = JSON.stringify(frozen);
  const repeat = planFor(state, 'C1');
  check('C10 chapterPlan 确定性', JSON.stringify(repeat) === snapshot);
  const inputSnapshot = JSON.stringify({ flags: ['C0.port_seen'], wallet: state.wallet, claims: state.claims, quests: state.quests });
  planFor(state, 'C1', { flags: ['C0.port_seen'] });
  check('C11 chapterPlan 不修改输入', JSON.stringify({ flags: ['C0.port_seen'], wallet: state.wallet, claims: state.claims, quests: state.quests }) === inputSnapshot);
  const bad = fixture.planner.chapterPlan({});
  check('C12 坏输入结构化失败且不抛', bad.ok === false && bad.reason === 'input-missing');
  const unknown = fixture.planner.chapterPlan({ chapterId: 'C9' });
  check('C13 未知章节结构化失败', unknown.ok === false);
}

/* ------------------------------------------------------------------ 汇总 */

let failed = 0;
for (const item of results) {
  if (item.ok) console.log('PASS  ' + item.name);
  else {
    failed += 1;
    console.log('FAIL  ' + item.name + (item.detail ? ' — ' + item.detail : ''));
  }
}
console.log('');
console.log(`${results.length - failed}/${results.length} checks passed`);
if (failed > 0) {
  console.error(`FAILED: ${failed} check(s) failed`);
  process.exit(1);
}
console.log('PASS  career chapter plan contract test');
process.exit(0);
