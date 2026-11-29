#!/usr/bin/env node
/** A02/A03/A04：第二职业独立引入、原职业 live run 恢复的定向状态转移门禁。 */
import { REPO_ROOT, createRecorder, envPort, launchChrome, openPage, startServer, stopChrome } from './lib/arcade_cdp.mjs';

const port = envPort('ARCADE_CROSS_ARRIVAL_PORT', 9032);
const cdpPort = envPort('ARCADE_CROSS_ARRIVAL_CDP', 9532);
const base = `http://127.0.0.1:${port}`;
const { record, assert, summary } = createRecorder();

const server = await startServer({ root: REPO_ROOT, port });
let browser;
let cdp;
try {
  browser = await launchChrome({ port: cdpPort });
  cdp = await openPage({ port: cdpPort, width: 390, height: 844 });
  await cdp.navigate(`${base}/apps/arcade/games/star-raid.html?careerTest=1#test`);
  await cdp.waitFor('!!(window.ArcadeCareer && window.__arcadeCareerTest)', { timeout: 20000 });
  const prepared = await cdp.evaluate(`(async () => {
    const api = window.ArcadeCareer;
    const t = window.__arcadeCareerTest;
    await api.ready;
    await api.careerView({ surface: 'port' });
    await t.resetAll();
    const career = await api.db.ensureCareer({ originGameId: 'pendulum-tower' });
    const at = new Date().toISOString();
    const seeded = await t.seedState({
      stage: 'CURIOUS',
      firstSourceGame: 'pendulum-tower',
      firstClueId: 'CL-pendulum-tower',
      acceptedOriginGameId: 'pendulum-tower',
      activeProfessionId: 'engineering.structural',
      clues: {
        'CL-pendulum-tower': { sourceGame: 'pendulum-tower', seenAt: at, openedAt: at },
        'CL-star-raid': { sourceGame: 'star-raid', seenAt: at, openedAt: at },
        'CL-gomoku': { sourceGame: 'gomoku', seenAt: at, openedAt: at },
      },
      professionProgress: {
        'engineering.structural': { state: 'accepted', discoveredAt: at, readAt: at, acceptedAt: at, firstArrivalAt: at, firstArrivalPending: false },
        'adventure.pilot': { state: 'read', discoveredAt: at, readAt: at },
        'intel.tactics': { state: 'read', discoveredAt: at, readAt: at },
      },
    });
    const runId = 'run-cross-' + Date.now().toString(16);
    const run = await api.db.createRun({
      runId, careerId: career.careerId, gameId: 'pendulum-tower',
      mode: 'commission', sourceMode: 'commission', commissionId: 'pendulum-tower.T1',
      status: 'active', issuedAt: at, startedAt: at, nonce: 'cross-nonce-' + Date.now(),
      contentVersion: '0.18.0', schemaVersion: 1, rulesetVersion: 1,
    });
    return { careerId: career.careerId, seeded: seeded.ok, runId, runOk: run.ok === true, reason: run.reason || null };
  })()`);
  record('定向夹具建立原职业 live run 且第二职业已读未接受', prepared.seeded && prepared.runOk && !!prepared.runId, JSON.stringify(prepared));
  assert(prepared.seeded && prepared.runOk, 'fixture failed: ' + JSON.stringify(prepared));

  const before = await cdp.evaluate(`(async () => {
    const api = window.ArcadeCareer;
    return {
      state: api.state(),
      run: await api.db.getRun(${JSON.stringify(prepared.runId)}),
    };
  })()`);

  const accepted = await cdp.evaluate(`(async () => {
    const api = window.ArcadeCareer;
    const result = await api.acceptProfessionInvitation({ professionId: 'adventure.pilot', gameId: 'star-raid' });
    const state = api.state();
    const invitation = api.invitationForClue('CL-star-raid', true);
    const view = await api.careerView({ surface: 'port' });
    return {
      result,
      origin: state.acceptedOriginGameId,
      active: state.activeProfessionId,
      b: state.professionProgress['adventure.pilot'],
      invitation,
      pending: view && view.story && view.story.firstArrival ? view.story.firstArrival : null,
    };
  })()`);
  record('接受第二职业不改变起源、当前职业与原职业状态', accepted.result.ok === true
    && accepted.origin === 'pendulum-tower'
    && accepted.active === 'adventure.pilot'
    && accepted.b.state === 'accepted'
    && before.state.professionProgress['engineering.structural'].state === 'accepted', JSON.stringify(accepted));
  record('后接受职业拥有自己的首次到港 pending', accepted.b.firstArrivalPending === true && accepted.invitation && accepted.invitation.firstArrival === true, JSON.stringify({ b: accepted.b, invitation: accepted.invitation }));
  record('港口投影只恢复该职业的未消费引入', accepted.pending && accepted.pending.professionId === 'adventure.pilot' && accepted.pending.gameId === 'star-raid' && accepted.pending.clueId === 'CL-star-raid', JSON.stringify(accepted.pending));
  record('接受第二职业不自动接单', await cdp.evaluate('window.ArcadeCareer.commissionRun === null'), '');

  const runAfterAccept = await cdp.evaluate(`(async () => await window.ArcadeCareer.db.getRun(${JSON.stringify(prepared.runId)}))()`);
  record('原职业 live run 的票据/状态在跨域接受后不变', !!runAfterAccept && runAfterAccept.runId === before.run.runId && runAfterAccept.status === 'active' && runAfterAccept.commissionId === 'pendulum-tower.T1', JSON.stringify({ before: before.run, after: runAfterAccept }));

  const startB = await cdp.evaluate(`(async () => {
    const api = window.ArcadeCareer;
    const ui = api.commissionUi();
    const result = await ui.start({ commissionId: 'star-raid.T1', careerId: ${JSON.stringify(prepared.careerId)} });
    const state = api.state();
    const run = result.ok === true ? await api.db.getRun(result.runId) : null;
    return { result, b: state.professionProgress['adventure.pilot'], run };
  })()`);
  record('第二职业首单由真实 commission.start 开启且消费自己的引入', startB.result.ok === true && startB.b.firstArrivalPending !== true && !!startB.b.firstArrivalAt && !!startB.run && startB.run.commissionId === 'star-raid.T1', JSON.stringify(startB));

  const resumeDiag = await cdp.evaluate(`(async () => {
    const api = window.ArcadeCareer;
    return {
      active: api.state().activeProfessionId,
      listed: await api.db.listRuns({ careerId: ${JSON.stringify(prepared.careerId)}, statuses: ['issued', 'active'], mode: 'commission', commissionId: 'pendulum-tower.T1' }),
    };
  })()`);
  record('恢复前原职业 live run 仍被权威查询列出', resumeDiag.listed && resumeDiag.listed.ok === true && resumeDiag.listed.runs.length === 1, JSON.stringify(resumeDiag));

  const restored = await (async () => {
    await cdp.evaluate(`(async () => {
      await window.ArcadeCareer.openMailbox({ clueId: 'CL-gomoku' });
      return true;
    })()`);
    await cdp.waitFor(`!!document.querySelector('[data-career-panel="mailbox"] [data-clue-id="CL-gomoku"][aria-current="true"]')`, { timeout: 15000 });
    await cdp.evaluate(`(async () => {
      await window.ArcadeCareer.openInvitation({
        clueId: 'CL-gomoku',
        firstArrival: false,
        returnTo: { kind: 'port', panel: 'mailbox', clueId: 'CL-gomoku' },
      });
      return true;
    })()`);
    await cdp.waitFor(`!!document.querySelector('[data-career-panel="arrival"] [data-action="defer-invitation"]')`, { timeout: 15000 });
    const invitationAttrs = await cdp.evaluate(`(() => [...document.querySelectorAll('[data-career-panel]')].map((panel) => ({ panel: panel.getAttribute('data-career-panel'), mode: panel.getAttribute('data-invitation-mode'), returnPanel: panel.getAttribute('data-return-panel'), defer: !!panel.querySelector('[data-action="defer-invitation"]') })))()`);
    await cdp.click('[data-career-panel="arrival"] [data-action="defer-invitation"]');
    await cdp.evaluate('new Promise((resolve) => setTimeout(resolve, 1500))');
    return cdp.evaluate(`(() => {
      const rows = [...document.querySelectorAll('[data-career-panel="mailbox"] [data-clue-id]')].map((row) => ({ id: row.getAttribute('data-clue-id'), current: row.getAttribute('aria-current') }));
      const row = rows.filter((item) => item.id === 'CL-gomoku')[0] || null;
      return { row, rows: rows.slice(0, 6), panels: [...document.querySelectorAll('[data-career-panel]')].map((node) => node.getAttribute('data-career-panel')), invitationOpen: !!document.querySelector('[data-career-panel="arrival"] [data-action="defer-invitation"]'), invitationAttrs: ${JSON.stringify(invitationAttrs)} };
    })()`);
  })();
  record('邀请拒绝后恢复原信箱条目而非默认选中', !!restored.row && restored.row.current === 'true' && restored.invitationOpen === false, JSON.stringify(restored));

  const finalRun = await cdp.evaluate(`(async () => await window.ArcadeCareer.db.getRun(${JSON.stringify(prepared.runId)}))()`);
  record('双职业操作后原委托奖励/票据仍未被改写', !!finalRun && finalRun.status === 'active' && finalRun.commissionId === 'pendulum-tower.T1' && finalRun.careerId === prepared.careerId, JSON.stringify(finalRun));
  assert(cdp.errors.length === 0, 'console errors: ' + cdp.errors.join(' | '));
} finally {
  cdp?.close();
  if (browser) await stopChrome(browser);
  await new Promise((resolve) => server.close(resolve));
}
const result = summary();
process.exitCode = result.failed ? 1 : 0;
