#!/usr/bin/env node
/** 0.25 runtime regressions. DB fixtures establish entry states. Player actions use the real page and UI. */
import assert from 'node:assert/strict';
import { createRecorder, launchChrome, openPage, sleep, startServer, stopChrome } from './lib/arcade_cdp.mjs';

const { record, summary } = createRecorder();
const server = await startServer({ port: 0 });
const origin = `http://127.0.0.1:${server.address().port}`;
const game = `${origin}/apps/arcade/games/pendulum-tower.html`;
const testUrl = `${game}?careerTest=1#test`;
const Q = JSON.stringify;
const panel = '[data-career-panel="town"]';
const arrival = '[data-career-panel="arrival"]';
const receipt = '[data-career-card="receipt"]';
const testReady = '!!window.__arcadeCareerTest && !!window.ArcadeCareer?.retryCareerUi';

async function showTown(cdp) {
  const opened = await cdp.evaluate('window.ArcadeCareer.openTown()');
  try {
    await cdp.waitFor(`!!document.querySelector(${Q(panel + ' [data-port-tabpanel="home"]')})`);
  } catch (error) {
    const diagnostic = await cdp.evaluate(`({opened:${Q(opened)},panels:[...document.querySelectorAll('[data-career-panel]')].map(node=>({panel:node.getAttribute('data-career-panel'),text:node.innerText})),state:ArcadeCareer.state().stage})`);
    throw new Error(Q(diagnostic), { cause: error });
  }
}

async function waitForNode(cdp, selector) {
  await cdp.waitFor(`!!document.querySelector(${Q(selector)})`, { timeout: 15000 });
}

async function click(cdp, selector) {
  await waitForNode(cdp, selector);
  await cdp.click(selector);
}

const ack = (surface, id) => `${surface} div:has(> [data-continuity-id="${id}"]) button`;

let browser;
let page;
let peer;
try {
  browser = await launchChrome({ attempts: 1 });
  page = await openPage({ port: browser.port, width: 390, height: 844 });
  await page.send('Page.addScriptToEvaluateOnNewDocument', { source: `
    const nativeFetch = window.fetch.bind(window);
    window.catalogAttempts = 0;
    window.fetch = (...args) => {
      if (String(args[0]).split('?')[0].endsWith('/commissions.json') && ++window.catalogAttempts === 1) {
        return Promise.resolve(new Response('', { status: 503 }));
      }
      return nativeFetch(...args);
    };
  ` });
  await page.navigate(testUrl);
  await page.waitFor(testReady, { timeout: 15000 });
  const seeded = await page.evaluate(`(async () => {
    const api = window.ArcadeCareer;
    await api.ready;
    const career = await api.db.ensureCareer({ originGameId: 'pendulum-tower' });
    const at = new Date().toISOString();
    const games = ['pendulum-tower', 'star-raid', 'blackjack', 'gomoku'];
    const professions = ['engineering.structural', 'adventure.pilot', 'intel.risk', 'intel.tactics'];
    const state = await window.__arcadeCareerTest.seedState({
      stage: 'RESIDENT', portSeenAt: at, careerSignedAt: at,
      firstSourceGame: 'pendulum-tower', firstClueId: 'CL-pendulum-tower',
      acceptedOriginGameId: 'pendulum-tower', activeProfessionId: professions[0],
      clues: Object.fromEntries(games.map(id => ['CL-' + id, { sourceGame: id, seenAt: at, openedAt: at }])),
      professionProgress: Object.fromEntries(professions.map((id, index) => [id, {
        state: 'accepted', discoveredAt: at, readAt: at, acceptedAt: at, firstArrivalPending: index === 1,
      }])),
    });
    return { careerId: career.careerId, ok: state.ok };
  })()`);
  assert.ok(seeded.ok && seeded.careerId, Q(seeded));
  await showTown(page);
  const retry = `${panel} #port-retry`;
  await waitForNode(page, retry);
  assert.equal(await page.evaluate('window.catalogAttempts'), 1);
  assert.equal(await page.evaluate('window.ArcadeCareer.loaderStatus("town").state'), 'error');
  await click(page, retry);
  await waitForNode(page, `${panel} [data-scene-id="c1.work"]`);
  assert.equal(await page.evaluate('window.catalogAttempts'), 2);
  assert.ok(await page.evaluate(`(async () => (await window.ArcadeCareer.careerView({surface:'work'})).commissions.length > 0)()`));
  record('503 catalog response can be retried from the actual port button', true);

  assert.equal(await page.evaluate(`document.querySelectorAll(${Q(panel + ' [data-continuity-id]')}).length`), 0);
  assert.equal(await page.evaluate(`(async () => (await window.ArcadeCareer.careerView({surface:'journal'})).story.continuityHistory.length)()`), 0);
  record('accepting two professions alone does not create receipts or queued echoes', true);

  const workEcho = await page.evaluate(`(async () => {
    const careerId = ${Q(seeded.careerId)};
    const at = new Date().toISOString();
    await ArcadeCareer.db.putQuests(careerId, [
      { nodeId: 'pendulum-tower.T1', kind: 'commission', status: 'cleared', clearedAt: at, firstClearedAt: at },
      { nodeId: 'star-raid.T2', kind: 'commission', status: 'cleared', clearedAt: at, firstClearedAt: at },
    ]);
    const before = await ArcadeCareer.careerView({ surface: 'work' });
    const availableBefore = before.commissions.some(row => row.commissionId === 'pendulum-tower.T2' && row.unlocked !== false);
    const echoBefore = before.commissions.some(row => row.storyEcho && row.storyEcho.id === 'E02');
    const created = await ArcadeCareer.db.createRun({
      runId: 'run-runtime-e02', careerId, gameId: 'pendulum-tower', commissionId: 'pendulum-tower.T2',
      mode: 'commission', sourceMode: 'commission', status: 'issued', nonce: 'runtime-e02',
    });
    const after = await ArcadeCareer.careerView({ surface: 'work' });
    return { availableBefore, echoBefore, created: created.ok === true, echoAfter: after.commissions.some(row => row.storyEcho && row.storyEcho.id === 'E02') };
  })()`);
  assert.deepEqual(workEcho, { availableBefore: true, echoBefore: false, created: true, echoAfter: true }, Q(workEcho));
  record('commission-start echo requires a real issued run, not an available offer', true);

  await page.send('Emulation.setDeviceMetricsOverride', { deviceScaleFactor: 1, mobile: true, width: 375, height: 548 });
  const expand = `${panel} .ac-career-ui__story-expand`;
  await click(page, expand);
  await page.waitFor(`(async () => (await ArcadeCareer.db.getDiscoveryState()).narrativeCursor.storyReadSceneIds.includes('c1.work'))()`);
  await page.send('Emulation.setDeviceMetricsOverride', { deviceScaleFactor: 1, mobile: true, width: 390, height: 844 });

  await page.evaluate(`ArcadeCareer.openInvitation({clueId:'CL-star-raid',firstArrival:true})`);
  await waitForNode(page, `${arrival} [data-continuity-id="E01"]`);
  await click(page, ack(arrival, 'E01'));
  await page.waitFor(`(async () => (await ArcadeCareer.db.getDiscoveryState()).narrativeCursor.storyContinuityReadIds.includes('E01'))()`);
  peer = await openPage({ port: browser.port, width: 390, height: 844 });
  await peer.navigate(testUrl);
  await peer.waitFor(testReady, { timeout: 15000 });
  const cursor = await peer.evaluate('ArcadeCareer.ready.then(() => ArcadeCareer.state().narrativeCursor)');
  assert.ok(cursor.storyReadSceneIds.includes('c1.work'));
  assert.ok(cursor.storyContinuityReadIds.includes('E01'));
  const reopened = await peer.evaluate(`ArcadeCareer.openInvitation({clueId:'CL-star-raid',firstArrival:true})`);
  assert.equal(reopened?.ok, true, Q(reopened));
  await waitForNode(peer, `${arrival} [data-action="leave-arrival"]`).catch(async (error) => {
    const diagnostic = await peer.evaluate(`({state: ArcadeCareer.state().professionProgress['adventure.pilot'], invite:ArcadeCareer.invitationForClue('CL-star-raid',true), panels:[...document.querySelectorAll('[data-career-panel]')].map(panel=>({mode:panel.getAttribute('data-invitation-mode'),text:panel.innerText}))})`);
    throw new Error(Q(diagnostic), { cause: error });
  });
  assert.equal(await peer.evaluate(`!!document.querySelector(${Q(arrival + ' [data-continuity-id="E01"]')})`), false);
  record('real expansion and echo acknowledgement persist across tabs', true);

  const receipts = await peer.evaluate(`(async () => {
    const db = ArcadeCareer.db;
    const careerId = ${Q(seeded.careerId)};
    const orders = ['gomoku.T2', 'blackjack.T3', 'gomoku.T3'];
    const out = [];
    for (const commissionId of orders) {
      const gameId = commissionId.split('.')[0];
      const runId = 'run-runtime-story-' + commissionId.replace('.', '-');
      const nonce = 'runtime-' + runId;
      const created = await db.createRun({ runId, careerId, gameId, commissionId, mode: 'commission', sourceMode: 'commission', status: 'completed', nonce });
      if (!created.ok) throw new Error(JSON.stringify(created));
      const settled = await db.settleAndClaim({ runId, careerId, nonce, plan: { credits: 0, items: {}, evidence: [], flags: [] } });
      if (!settled.ok) throw new Error(JSON.stringify(settled));
      out.push(runId);
    }
    return out;
  })()`);
  for (const [runId, id] of [[receipts[1], 'E14'], [receipts[2], 'E16']]) {
    const opened = await peer.evaluate(`ArcadeCareer.openReceipt({runId:${Q(runId)}})`);
    if (!opened.ok) {
      const info = await peer.evaluate(`(async()=>({claim:await ArcadeCareer.db.getClaim(${Q(runId)}),entry:await ArcadeCareer.db.readHubEntry(),run:await ArcadeCareer.db.getRun(${Q(runId)})}))()`);
      assert.equal(opened.ok, true, Q({opened, info}));
    }
    await waitForNode(peer, `${receipt} [data-continuity-id="${id}"]`);
    await click(peer, ack(receipt, id));
    await peer.waitFor(`(async () => (await ArcadeCareer.db.getDiscoveryState()).narrativeCursor.storyContinuityReadIds.includes(${Q(id)}))()`);
  }
  await showTown(peer);
  await click(peer, `${panel} [role="tab"][data-tab="journal"]`);
  await waitForNode(peer, `${panel} [data-port-tabpanel="journal"] [data-continuity-id="E16"]`);
  assert.ok(await peer.evaluate(`!!document.querySelector(${Q(panel + ' [data-continuity-id="E14"]')})`));
  await peer.evaluate(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`);
  record('E14 and E16 appear in their committed receipts, are saved, and remain readable in journal', true);

  const c4 = await peer.evaluate(`(async () => {
    const flags = ['C0.port_seen','C1.signal_fragment','C2.research_complete','C3.truth_found','C4.city_power_restored'];
    return ArcadeCareer.db.putQuests(${Q(seeded.careerId)}, flags.map(flag => ({nodeId:'story:'+flag,kind:'story',status:'cleared',flags:[flag]})));
  })()`);
  assert.equal(c4.ok, true);
  await showTown(peer);
  await click(peer, `${panel} #port-view-ending-choice`);
  await waitForNode(peer, `${panel} [data-scene-id="c5.choice"]`);
  assert.equal(await peer.evaluate(`document.querySelectorAll(${Q(panel + ' [id^="port-preview-ending-"]')}).length`), 3);
  /* 终局三选一是 0.25 新增 UI，只在 C4 后出现：现有布局门禁覆盖不到，这里在窄屏实测。 */
  const endingLayout = `[...document.querySelectorAll(${Q(panel + ' [data-scene-actions] button')})].map((node) => {
    const r = node.getBoundingClientRect();
    return { id: node.id, w: Math.round(r.width), h: Math.round(r.height), left: Math.round(r.left), right: Math.round(r.right), visible: node.getClientRects().length > 0 };
  })`;
  const overflow = `document.documentElement.scrollWidth - document.documentElement.clientWidth`;
  const narrowLayout = async (label) => {
    await peer.send('Emulation.setDeviceMetricsOverride', { deviceScaleFactor: 1, mobile: true, width: 320, height: 568 });
    await sleep(200);
    const facts = await peer.evaluate(`({ buttons: ${endingLayout}, overflow: ${overflow}, width: innerWidth })`);
    assert.ok(facts.buttons.length >= 2 && facts.buttons.length <= 3, label + ' ' + Q(facts));
    for (const button of facts.buttons) {
      assert.ok(button.visible && button.h >= 44 && button.left >= 0 && button.right <= facts.width, label + ' ' + Q(facts));
    }
    assert.ok(facts.overflow <= 0, label + ' horizontal overflow ' + Q(facts));
    await peer.send('Emulation.setDeviceMetricsOverride', { deviceScaleFactor: 1, mobile: true, width: 390, height: 844 });
    await sleep(150);
  };
  await narrowLayout('c5.choice 320px');
  /* M1 回归：短视口「展开剧情」会把 c5.choice 记为已读；之后「返回三种方案」必须仍能回到三选一。 */
  await peer.send('Emulation.setDeviceMetricsOverride', { deviceScaleFactor: 1, mobile: true, width: 390, height: 568 });
  await sleep(200);
  await click(peer, `${panel} .ac-career-ui__story-expand`);
  await peer.waitFor(`(async () => (await ArcadeCareer.db.getDiscoveryState()).narrativeCursor.storyReadSceneIds.includes('c5.choice'))()`);
  await peer.send('Emulation.setDeviceMetricsOverride', { deviceScaleFactor: 1, mobile: true, width: 390, height: 844 });
  await sleep(150);
  await click(peer, `${panel} #port-preview-ending-rescue`);
  await waitForNode(peer, `${panel} [data-scene-id="c5.rescue.prelude"]`);
  await narrowLayout('c5.prelude 320px');
  await click(peer, `${panel} #port-back-ending-choice`);
  await waitForNode(peer, `${panel} [data-scene-id="c5.choice"]`);
  assert.equal(await peer.evaluate(`document.querySelectorAll(${Q(panel + ' [id^="port-preview-ending-"]')}).length`), 3);
  record('short viewport: expanding the choice scene then returning keeps all three ending choices', true);
  const live = `(async () => (await ArcadeCareer.db.listRuns({careerId:${Q(seeded.careerId)},mode:'commission'})).runs.filter(row=>row.commissionId.startsWith('ending.')))()`;
  assert.deepEqual(await peer.evaluate(live), []);
  await click(peer, `${panel} #port-preview-ending-research`);
  await waitForNode(peer, `${panel} [data-scene-id="c5.research.prelude"]`);
  await click(peer, `${panel} #port-start-ending-research`);
  await peer.waitFor(`location.pathname.endsWith('/merge-2048.html') && /[?&]career=/.test(location.search)`, { timeout: 15000 });
  await peer.waitFor(`window.ArcadeCareer?.commissionRun?.commissionId === 'ending.research'`, { timeout: 15000 });
  const endingRuns = await peer.evaluate(live);
  assert.equal(endingRuns.length, 1, Q(endingRuns));
  assert.equal(endingRuns[0].commissionId, 'ending.research');
  record('C4 to ending choice to preview/back to explicit confirmation issues the chosen ticket once', true);

  await page.evaluate('ArcadeCareer.openCampaign()');
  await waitForNode(page, '[data-career-panel="world-state"] [data-approach="combat"]').catch(async (error) => {
    const diagnostic = await page.evaluate(`({panel:document.querySelector('[data-career-panel="world-state"]')?.innerText,html:document.querySelector('[data-career-panel="world-state"]')?.innerHTML.slice(-4000)})`);
    throw new Error(Q(diagnostic), { cause: error });
  });
  const endingPanel = await page.evaluate(`({active:document.querySelector('[data-career-panel="world-state"] [data-ending-visible]')?.getAttribute('data-ending-active'),conflict:document.querySelector('[data-career-panel="world-state"] [data-ending-visible]')?.getAttribute('data-ending-conflict'),disabled:document.querySelector('[data-career-panel="world-state"] [data-approach="combat"]')?.disabled,text:document.querySelector('[data-career-panel="world-state"]')?.innerText})`);
  assert.equal(endingPanel.active, 'research', Q(endingPanel));
  assert.equal(endingPanel.disabled, true, Q(endingPanel));
  assert.equal((await page.evaluate(live)).length, 1);
  record('a second tab cannot issue a different ending route', true);

  await peer.navigate(`${origin}/apps/arcade/?careerTest=1#test`);
  await peer.waitFor(`!!document.querySelector('[data-career-entry]') && !document.querySelector('[data-career-entry]').hidden`, { timeout: 15000 });
  await click(peer, '[data-career-entry]');
  await peer.waitFor(testReady, { timeout: 15000 });
  await showTown(peer);
  await waitForNode(peer, `${panel} [data-scene-id="c5.research.prelude"]`);
  await click(peer, `${panel} #port-start-ending-research`);
  await peer.waitFor(`location.pathname === '/apps/arcade/games/merge-2048.html' && /[?&]career=/.test(location.search)`, { timeout: 15000 });
  assert.equal((await page.evaluate(live)).length, 1);
  record('ending resume from the Arcade home uses the correct project-relative URL', true);

  await peer.navigate(`${game}?career=run-runtime-invalid&careerTest=1#test`);
  await peer.waitFor(testReady, { timeout: 15000 });
  await showTown(peer);
  const reloadRecord = `${panel} [data-story-recovery="票据异常"] button`;
  await click(peer, reloadRecord);
  await peer.waitFor(`!document.querySelector(${Q(reloadRecord)})`);
  assert.equal((await peer.evaluate(live)).length, 1);
  record('invalid ticket is recoverable via actual reload button, leaving the valid ending ticket intact', true);

  /* B1 回归：0.18–0.24.3 的港口不按 live run 禁用终局，老玩家可能留下两条 live 终局 run。
     模拟旧档：以产品真实写出的 ending.research run 行为模板、用真实 ending.combat 规范化行做快照，
     绕过新守卫直接写入；此前已有一条在途的 ending.research。 */
  const legacyRuns = await page.evaluate(`(async () => {
    const db = ArcadeCareer.db;
    const careerId = ${Q(seeded.careerId)};
    await ArcadeCareer.openCampaign();
    const instance = ArcadeCareer.ending && typeof ArcadeCareer.ending.getCommission === 'function' ? ArcadeCareer.ending.getCommission() : null;
    const combat = instance && typeof instance.getCommissions === 'function'
      ? instance.getCommissions().find((row) => row.commissionId === 'ending.combat') : null;
    if (!combat) throw new Error('ending.combat normalized row unavailable');
    const templates = (await db.listRuns({ careerId, mode: 'commission', statuses: ['issued', 'active', 'ready-to-submit'] }))
      .runs.filter((row) => row.commissionId === 'ending.research');
    if (templates.length !== 1) throw new Error('research template run missing: ' + JSON.stringify(templates));
    const template = await db.getRun(templates[0].runId);
    const now = new Date().toISOString();
    const row = Object.assign({}, template, {
      runId: 'run-runtime-legacy-combat', ticketId: 'run-runtime-legacy-combat',
      gameId: combat.gameId, commissionId: combat.commissionId,
      nonce: '0a1b2c3d4e5f60718293a4b5c6d7e8f0', status: 'issued', createdAt: now, updatedAt: now, issuedAt: now,
      commissionSnapshot: combat,
    });
    delete row.abandonedAt; delete row.startedAt;
    const opened = await db.open();
    await new Promise((resolve, reject) => {
      const tx = opened.db.transaction(['runs'], 'readwrite');
      tx.objectStore('runs').put(row);
      tx.oncomplete = resolve; tx.onerror = () => reject(tx.error); tx.onabort = () => reject(tx.error);
    });
    return (await db.listRuns({ careerId, mode: 'commission', statuses: ['issued', 'active', 'ready-to-submit'] }))
      .runs.filter((run) => run.commissionId.startsWith('ending.')).map((run) => run.commissionId).sort();
  })()`);
  assert.deepEqual(legacyRuns, ['ending.combat', 'ending.research'], Q(legacyRuns));
  await peer.evaluate(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`);
  await peer.waitFor(`!document.querySelector(${Q(panel)})`);
  await showTown(peer);
  await waitForNode(peer, `${panel} [data-ending-conflict="true"] [id="port-resume-ending-combat"]`);
  assert.equal(await peer.evaluate(`document.querySelectorAll(${Q(panel + ' [data-ending-conflict] [id^="port-resume-ending-"]')}).length`), 2);
  /* 玩家要据此做不可逆的选择：两个按钮必须各自带路线标题、互相可分辨，不能回落到同一个兜底文案。 */
  const conflictLabels = await peer.evaluate(`[...document.querySelectorAll(${Q(panel + ' [data-ending-conflict] [id^="port-resume-ending-"]')})].map((node) => [node.id, node.innerText.trim()])`);
  assert.equal(new Set(conflictLabels.map(([, label]) => label)).size, 2, Q(conflictLabels));
  for (const [, label] of conflictLabels) assert.match(label, /^继续「.+」$/, Q(conflictLabels));
  assert.equal(await peer.evaluate(`!!document.querySelector(${Q(panel + ' [id^="port-preview-ending-"]')})`), false);
  record('legacy save with two live ending runs offers a labelled way forward in the port', true);
  await page.evaluate('ArcadeCareer.openCampaign()');
  await waitForNode(page, '[data-career-panel="world-state"] [data-ending-conflict="true"] [data-ending-resume="combat"]');
  assert.equal(await page.evaluate(`document.querySelectorAll('[data-career-panel="world-state"] [data-ending-resume]').length`), 2);
  assert.equal(await page.evaluate(`document.querySelectorAll('[data-career-panel="world-state"] [data-approach]:not([data-ending-resume])').length`), 0);
  record('legacy save conflict offers the same way forward in the chapter panel', true);
  await click(peer, `${panel} [data-ending-conflict] [id="port-resume-ending-combat"]`);
  await peer.waitFor(`location.pathname === '/apps/arcade/games/star-raid.html' && /[?&]career=/.test(location.search)`, { timeout: 15000 });
  await peer.waitFor(`window.ArcadeCareer?.commissionRun?.commissionId === 'ending.combat'`, { timeout: 15000 });
  const resolvedRuns = await page.evaluate(`(async () => (await ArcadeCareer.db.listRuns({ careerId: ${Q(seeded.careerId)}, mode: 'commission', statuses: ['issued', 'active', 'ready-to-submit', 'abandoned'] })).runs.filter((row) => row.commissionId.startsWith('ending.')).map((row) => [row.commissionId, row.status, row.runId]).sort())()`);
  assert.deepEqual(resolvedRuns.map(([id]) => id), ['ending.combat', 'ending.research'], Q(resolvedRuns));
  assert.ok(['issued', 'active'].includes(resolvedRuns[0][1]), 'chosen route must stay live ' + Q(resolvedRuns));
  assert.equal(resolvedRuns[1][1], 'abandoned', 'other route must be abandoned ' + Q(resolvedRuns));
  assert.equal(resolvedRuns[0][2], 'run-runtime-legacy-combat', 'kept route must reuse its original ticket ' + Q(resolvedRuns));
  record('choosing one route abandons the other and resumes the chosen original ticket', true);
  summary();
} finally {
  peer?.close();
  page?.close();
  if (browser) await stopChrome(browser);
  server.close();
}
