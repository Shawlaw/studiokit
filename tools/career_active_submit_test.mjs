#!/usr/bin/env node
/** 真实职业票 + 真实事件 + 真实暂停按钮「提交委托」门禁。 */
import { REPO_ROOT, createRecorder, envPort, launchChrome, openPage, sleep, startServer, stopChrome } from './lib/arcade_cdp.mjs';

const port = envPort('ARCADE_SUBMIT_PORT', Number(process.argv.find((a) => a.startsWith('--port='))?.slice(7) || '8989'));
const cdpPort = envPort('ARCADE_SUBMIT_CDP_PORT', Number(process.argv.find((a) => a.startsWith('--cdp-port='))?.slice(11) || '9489'));
const base = `http://127.0.0.1:${port}`;
const { record, assert, summary } = createRecorder();

const setups = {
  'merge-2048': { commissionId: 'merge-2048.T1', professionId: 'research.lattice', clueId: 'CL-merge-2048' },
  'star-raid': { commissionId: 'star-raid.T1', professionId: 'adventure.pilot', clueId: 'CL-star-raid' },
};

async function setup(cdp, gameId) {
  const cfg = setups[gameId];
  await cdp.navigate(`${base}/apps/arcade/games/${gameId}.html?careerTest=1#test`);
  await cdp.waitFor('!!(window.ArcadeCareer && window.ArcadeCareer.ready && window.__arcadeCareerTest)', { timeout: 20000 });
  await cdp.evaluate(`(async () => {
    await window.ArcadeCareer.ready;
    await window.ArcadeCareer.careerView({ surface: 'work' });
    return !!window.ArcadeCareer.commission;
  })()`);
  const prepared = await cdp.evaluate(`(async () => {
    const api = window.ArcadeCareer;
    const t = window.__arcadeCareerTest;
    const at = new Date().toISOString();
    await t.resetAll();
    const career = await api.db.ensureCareer({ originGameId: ${JSON.stringify(gameId)} });
    const seeded = await t.seedState({
      stage: 'CURIOUS', firstSourceGame: ${JSON.stringify(gameId)}, firstClueId: ${JSON.stringify(cfg.clueId)},
      clues: { ${JSON.stringify(cfg.clueId)}: { sourceGame: ${JSON.stringify(gameId)}, seenAt: at, openedAt: at } },
      professionProgress: { ${JSON.stringify(cfg.professionId)}: { state: 'read', discoveredAt: at, readAt: at, paused: false } },
    });
    const accepted = await api.acceptProfessionInvitation({ professionId: ${JSON.stringify(cfg.professionId)}, gameId: ${JSON.stringify(gameId)} });
    const started = await api.commission.start({ commissionId: ${JSON.stringify(cfg.commissionId)}, careerId: career.careerId });
    return {
      careerId: career.careerId, seeded: seeded.ok, accepted: accepted.ok === true,
      ok: started.ok === true, ticketId: started.ticketId || null, reason: started.reason || null,
    };
  })()`);
  assert(prepared.ok && prepared.seeded && prepared.accepted && prepared.ticketId, `${gameId} 无法建立真实职业票: ${JSON.stringify(prepared)}`);
  await cdp.navigate(`${base}/apps/arcade/games/${gameId}.html?career=${encodeURIComponent(prepared.ticketId)}&careerTest=1#test`);
  await cdp.waitFor(`(() => {
    const api = window.ArcadeCareer;
    return !!(api && api.isCommissionRun && api.isCommissionRun() && window.__arcadeTest && window.__arcadeTest.careerInfo && window.__arcadeTest.careerInfo().isCommission);
  })()`, { timeout: 20000 });
  return prepared;
}

async function classicKeys(cdp) {
  return cdp.evaluate(`(() => {
    const keys = ['studiokit:arcade:progress:v1', 'studiokit:arcade:runs:v1', 'studiokit:arcade:scores:v1', 'studiokit:arcade:challenge:v1', 'studiokit:arcade:meta:v1'];
    const out = {};
    keys.forEach((key) => { out[key] = localStorage.getItem(key); });
    return out;
  })()`);
}

async function run(cdp, gameId, label, earn) {
  const prepared = await setup(cdp, gameId);
  const before = await classicKeys(cdp);
  if (gameId === 'merge-2048') {
    await cdp.evaluate(`__arcadeTest.setBoard([[16,16,0,0],[0,0,0,0],[0,0,0,0],[0,0,0,0]])`);
    await cdp.evaluate(`__arcadeTest.moveNow('left')`);
  } else {
    await cdp.evaluate(`(() => { const b = document.querySelector('[data-ov-btn]'); if (b && !b.hidden) b.click(); return true; })()`);
    await cdp.waitFor(`__arcadeTest.info().state === 'playing'`);
    await cdp.evaluate(`__arcadeTest.spawnBossNow()`);
    await cdp.evaluate(`__arcadeTest.damageBoss(999999)`);
    await cdp.waitFor(`__arcadeTest.info().state === 'clear'`);
    await cdp.evaluate(`document.querySelector('[data-ov-btn]').click()`);
    await cdp.waitFor(`__arcadeTest.info().state === 'playing'`);
  }
  await earn(cdp);
  await cdp.click('[data-pause]');
  const button = await cdp.evaluate(`(() => {
    const b = document.querySelector('[data-ov-btn2]');
    return { text: b && b.textContent, hidden: !b || b.hidden, rect: b ? { w: Math.round(b.getBoundingClientRect().width), h: Math.round(b.getBoundingClientRect().height) } : null };
  })()`);
  record(`${label} 真实职业目标达成后暂停页出现「提交委托」`, button.text === '提交委托' && !button.hidden && button.rect.w >= 44 && button.rect.h >= 44, JSON.stringify(button));
  await cdp.click('[data-ov-btn2]');
  await cdp.waitFor(`(() => {
    const t = window.__arcadeCareerTest;
    return !!t && !window.ArcadeCareer.isCommissionRun() && !!t.lastFinish();
  })()`, { timeout: 15000 });
  const result = await cdp.evaluate(`(async () => {
    const api = window.ArcadeCareer;
    const finish = window.__arcadeCareerTest.lastFinish();
    const claim = api.db && typeof api.db.getClaim === 'function' ? await api.db.getClaim(${JSON.stringify(prepared.ticketId)}) : null;
    return {
      settled: !api.isCommissionRun(),
      finishReason: finish && finish.reason ? finish.reason : null,
      input: finish && finish.input ? finish.input : null,
      claim: !!(claim && claim.ok !== false),
      receipt: !!(claim && (claim.receipt || claim.credits !== undefined)),
    };
  })()`);
  record(`${label} 点击后原委托结算为 won 且只提交一次`, result.settled && result.claim && result.receipt && result.input?.outcome === 'won' && result.finishReason === 'commission', JSON.stringify(result));
  record(`${label} 生涯提交未污染经典存储`, JSON.stringify(await classicKeys(cdp)) === JSON.stringify(before));
  assert(cdp.errors.length === 0, `${label} console errors: ${cdp.errors.join(' | ')}`);
}

const server = await startServer({ root: REPO_ROOT, port });
let browser;
let cdp;
try {
  browser = await launchChrome({ port: cdpPort });
  cdp = await openPage({ port: cdpPort, width: 390, height: 844 });
  await run(cdp, 'merge-2048', '2048', async () => { await sleep(100); });
  await run(cdp, 'star-raid', '星海突击', async () => { await sleep(100); });
} finally {
  cdp?.close();
  if (browser) await stopChrome(browser);
  await new Promise((resolve) => server.close(resolve));
}
const result = summary();
process.exitCode = result.failed ? 1 : 0;
