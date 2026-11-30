#!/usr/bin/env node
/** 主动收工门禁：黄金矿工、影跃、雪铃、2048 与星海突击。 */
import { REPO_ROOT, createRecorder, envPort, launchChrome, openPage, sleep, startServer, stopChrome } from './lib/arcade_cdp.mjs';

const port = envPort('ARCADE_END_PORT', Number(process.argv.find((a) => a.startsWith('--port='))?.slice(7) || '8988'));
const cdpPort = envPort('ARCADE_END_CDP_PORT', Number(process.argv.find((a) => a.startsWith('--cdp-port='))?.slice(11) || '9488'));
const base = `http://127.0.0.1:${port}`;
const { record, assert, summary } = createRecorder();
const only = process.argv.find((a) => a.startsWith('--game='))?.slice(7) || null;
const scoreExpr = {
  'gold-miner': '__arcadeTest.info().money',
  'shadow-leap': '__arcadeTest.joyInfo().score',
  snowbells: '__arcadeTest.joyInfo().score',
  'merge-2048': '__arcadeTest.info().score',
  'star-raid': '__arcadeTest.info().score',
};
const stateExpr = {
  'gold-miner': '__arcadeTest.challengeInfo().state',
  'shadow-leap': '__arcadeTest.joyInfo().state',
  snowbells: '__arcadeTest.joyInfo().state',
  'merge-2048': '__arcadeTest.info().state',
  'star-raid': '__arcadeTest.info().state',
};
const viewports = [[320, 568, true], [375, 667, true], [390, 844, true], [430, 932, true], [1280, 800, false]];

async function layout(cdp, label) {
  for (const [width, height, mobile] of viewports) {
    await cdp.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile });
    const result = await cdp.evaluate(`(() => {
      const buttons = [...document.querySelectorAll('.overlay-panel > button:not([hidden])')];
      const rects = buttons.map(button => button.getBoundingClientRect());
      return {
        labels: buttons.map(button => button.textContent.trim()),
        visible: rects.every(r => r.width >= 44 && r.height >= 44 && r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight),
        gaps: rects.slice(1).map((r, i) => Math.round(r.top - rects[i].bottom)),
      };
    })()`);
    record(`${label} ${width}px 暂停操作可见且间距统一`, result.visible && result.gaps.every(gap => gap === 8), JSON.stringify(result));
  }
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
}

async function prepare(cdp, gameId) {
  await cdp.navigate(base + '/apps/arcade/');
  await cdp.evaluate(`Arcade.Progress.resetGame(${JSON.stringify(gameId)})`);
  await cdp.navigate(`${base}/apps/arcade/games/${gameId}.html#test`);
  await cdp.waitFor('!!window.__arcadeTest');
  await cdp.click('[data-ov-btn]');
  await sleep(160);
}

async function finishClassic(cdp, gameId, label, earn) {
  await prepare(cdp, gameId);
  const before = await cdp.evaluate(`(async () => { ${earn}; return window.__arcadeTest.joyInfo ? window.__arcadeTest.joyInfo() : window.__arcadeTest.info(); })()`);
  await cdp.waitFor(`${scoreExpr[gameId]} > 0`);
  const scoreBeforePause = await cdp.evaluate(scoreExpr[gameId]);
  await cdp.click('[data-pause]');
  await cdp.waitFor(`document.querySelector('[data-overlay]') && !document.querySelector('[data-overlay]').hidden`);
  const score = await cdp.evaluate(scoreExpr[gameId]);
  assert(score > 0 && score === scoreBeforePause, `${label} 暂停保留当前成绩`, JSON.stringify({ scoreBeforePause, score }));
  const exit = await cdp.text('[data-ov-btn2]');
  record(`${label} 暂停页提供主动收工`, /结束本局并记录|返航结算/.test(exit || ''), exit);
  await layout(cdp, label);
  await cdp.evaluate(`(() => { const button = document.querySelector('[data-ov-btn2]'); button.click(); button.click(); })()`);
  await cdp.waitFor(`!document.querySelector('[data-overlay].is-fresh') && !document.querySelector('[data-overlay]').hidden`);
  const result = await cdp.evaluate(`(() => ({
    title: document.querySelector('[data-ov-title]').textContent,
    scores: Arcade.Scores.list({ gameId: ${JSON.stringify(gameId)}, mode: 'classic' }),
    saved: !!Arcade.RunSave.get(${JSON.stringify(gameId)}),
    state: ${stateExpr[gameId]},
    credits: ${JSON.stringify(gameId)} === 'star-raid' ? __arcadeTest.info().credits : null,
  }))()`);
  record(`${label} 按当前成绩结算且只记录一次`, result.scores.length === 1 && result.scores[0].score === score && !result.saved && result.state === 'over', JSON.stringify({ before, result }));
  record(`${label} 使用主动收工标题`, /主动收工|主动返航/.test(result.title), result.title);
  record(`${label} 积分记录标注主动收尾`, /主动收工|主动返航|主动收局/.test(result.scores[0]?.detail || ''), result.scores[0]?.detail);
  if (gameId === 'star-raid') {
    record(`${label} 只按当前战绩发放星币`, result.credits === Math.floor(score / 16), JSON.stringify({ score, credits: result.credits }));
  }
  assert(cdp.errors.length === 0, `${label} console errors: ${cdp.errors.join(' | ')}`);
}

const server = await startServer({ root: REPO_ROOT, port });
let browser;
let cdp;
try {
  browser = await launchChrome({ port: cdpPort });
  cdp = await openPage({ port: cdpPort, width: 390, height: 844 });
  const scenarios = [
    ['gold-miner', '黄金矿工', `__arcadeTest.setMoney(325);`],
    ['shadow-leap', '影跃', `__arcadeTest.setPosition(210, 200);`],
    ['snowbells', '雪铃', `__arcadeTest.forceHit(0);`],
    ['merge-2048', '2048', `__arcadeTest.setBoard([[2,2,0,0],[0,0,0,0],[0,0,0,0],[0,0,0,0]]); __arcadeTest.moveNow('left');`],
    ['star-raid', '星海突击', `for (let i = 0; i < 3; i++) { __arcadeTest.advance(1); __arcadeTest.killAllEnemies(); }`],
  ];
  for (const [gameId, label, earn] of scenarios) {
    if (only && only !== gameId) continue;
    await finishClassic(cdp, gameId, label, earn);
  }
} finally {
  cdp?.close();
  if (browser) await stopChrome(browser);
  await new Promise(resolve => server.close(resolve));
}
const result = summary();
process.exitCode = result.failed ? 1 : 0;
