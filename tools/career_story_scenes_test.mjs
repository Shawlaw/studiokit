import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
const root = new URL('../', import.meta.url);
const modulePath = fileURLToPath(new URL('apps/arcade/career/story-scenes.js', root));
const contentPath = fileURLToPath(new URL('apps/arcade/career/content/story-campaign.json', root));
const source = readFileSync(modulePath, 'utf8');
const content = JSON.parse(readFileSync(contentPath, 'utf8'));
const api = require(modulePath);

let passed = 0;
const failures = [];
function test(name, fn) {
  try {
    fn();
    passed += 1;
    console.log(`ok ${passed} - ${name}`);
  } catch (error) {
    failures.push({ name, error });
    console.error(`not ok - ${name}`);
    console.error(error && error.stack ? error.stack : error);
  }
}
function facts(...flags) {
  return { discovered: true, professionAccepted: true, flags };
}
function throughC4(...extra) {
  return facts('C0.port_seen', 'C1.signal_fragment', 'C2.research_complete', 'C3.truth_found', 'C4.city_power_restored', ...extra);
}
function read(...sceneIds) {
  return { readSceneIds: sceneIds };
}
function select(input) {
  return api.select({ content, ...input });
}
function displayText(scene) {
  return [
    ...(scene.paragraphs || []),
    ...(scene.speaker || []),
    scene.routeText || '',
    scene.actionLabel || '',
    scene.deferLabel || '',
    ...(scene.choices || []).flatMap((choice) => [choice.label, choice.summary, choice.actionLabel]),
    ...(scene.actions || []).map((action) => action.label)
  ].join('\n');
}
function deepFreeze(value) {
  if (!value || typeof value !== 'object' || Object.isFrozen(value)) return value;
  Object.freeze(value);
  Object.values(value).forEach(deepFreeze);
  return value;
}

const EXPECTED_IDS = [
  'c0.clue', 'c0.arrive',
  'c1.work', 'c1.handoff', 'c1.record',
  'c2.gap', 'c2.decode', 'c2.record',
  'c3.clock', 'c3.verify', 'c3.record',
  'c4.dark', 'c4.handoff', 'c4.light',
  'c5.choice',
  'c5.combat.prelude', 'c5.combat.result',
  'c5.research.prelude', 'c5.research.result',
  'c5.rescue.prelude', 'c5.rescue.result',
  'epilogue'
];
const EXPECTED_VARIANTS = {
  'c1.handoff': ['alternative', 'noncombat', 'rental', 'work_ship'],
  'c2.decode': ['alternative', 'market', 'mining', 'research'],
  'c3.verify': ['alternative', 'archive', 'ecology', 'explore'],
  'c4.handoff': ['alternative', 'build', 'logistics', 'maintenance'],
  'c5.combat.prelude': ['combat'],
  'c5.combat.result': ['combat'],
  'c5.research.prelude': ['research'],
  'c5.research.result': ['research'],
  'c5.rescue.prelude': ['rescue'],
  'c5.rescue.result': ['rescue'],
  epilogue: ['combat', 'rescue', 'research']
};
const GAME_IDS = [
  'memory-flip', 'merge-2048', 'blackjack', 'gomoku', 'solitaire', 'snowbells',
  'brick-breaker', 'gravity-flip', 'snake-run', 'mole-whack', 'block-drop',
  'star-raid', 'road-rush', 'shadow-leap', 'pendulum-tower', 'gold-miner'
];

test('L1 content validates all 22 stable scene IDs and 36 variants', () => {
  const result = api.validate(content);
  assert.equal(result.ok, true, result.errors.join('\n'));
  assert.deepEqual(result.sceneIds, EXPECTED_IDS);
  assert.equal(result.sceneCount, 36);
  assert.equal(new Set(content.scenes.map((row) => row.sceneId)).size, 22);
  assert.equal(new Set(content.scenes.map((row) => `${row.sceneId}#${row.variant}`)).size, 36);
});

test('every scene preserves chapter IDs, 1–3 paragraphs and aligned speakers', () => {
  for (const row of content.scenes) {
    const expectedChapter = row.sceneId === 'epilogue' ? 'EPILOGUE' : row.sceneId.slice(0, 2).toUpperCase();
    assert.equal(row.chapterId, expectedChapter, row.sceneId);
    assert.ok(row.paragraphs.length >= 1 && row.paragraphs.length <= 3, row.sceneId);
    assert.equal(row.speaker.length, row.paragraphs.length, row.sceneId);
    assert.ok(row.paragraphs.every((text) => text === text.trim() && text.length > 0), row.sceneId);
    assert.ok(row.speaker.every((name) => name === name.trim() && name.length > 0), row.sceneId);
  }
});

test('all route and ending variants are present without duplicate IDs', () => {
  for (const [sceneId, variants] of Object.entries(EXPECTED_VARIANTS)) {
    assert.deepEqual(
      content.scenes.filter((row) => row.sceneId === sceneId).map((row) => row.variant).sort(),
      variants,
      sceneId
    );
  }
  for (const sceneId of EXPECTED_IDS.filter((id) => !EXPECTED_VARIANTS[id])) {
    assert.deepEqual(content.scenes.filter((row) => row.sceneId === sceneId).map((row) => row.variant), ['base']);
  }
});

test('writer tags and internal condition tokens never enter display text', () => {
  for (const row of content.scenes) {
    const text = displayText(row);
    assert.ok(!text.includes('【') && !text.includes('】'), row.sceneId);
    assert.ok(!text.includes('route.C') && !text.includes('ending.') && !text.includes('C5.star_tower_resolved'), row.sceneId);
    for (const gameId of GAME_IDS) assert.ok(!text.includes(gameId), `${row.sceneId}:${gameId}`);
  }
});

test('asset keys are limited to the frozen scene and ending manifest keys', () => {
  const allowed = new Set(['c0', 'c1', 'c2', 'c3', 'c4', 'c5', 'end-combat', 'end-research', 'end-rescue']);
  for (const row of content.scenes) {
    assert.ok(allowed.has(row.assetKey), `${row.sceneId}:${row.assetKey}`);
    if (row.sceneId.endsWith('.prelude')) assert.equal(row.assetKey, 'c5');
    if (row.sceneId.endsWith('.result') || row.sceneId === 'epilogue') assert.equal(row.assetKey, `end-${row.approach}`);
  }
});

test('C5 choice keeps all three approaches and their exact player-facing summaries', () => {
  const scene = content.scenes.find((row) => row.sceneId === 'c5.choice');
  assert.deepEqual(scene.choices, [
    {
      approach: 'combat', label: '武力解除',
      summary: '停止旧防御核心，尽快解除危险；部分旧设施将封存，港口需要人工巡防。',
      actionLabel: '了解解除方案'
    },
    {
      approach: 'research', label: '理性重启',
      summary: '修正许可信号，保留可以继续使用的基础设施；需要严格确认新规则，并留下人工复核。',
      actionLabel: '了解重启方案'
    },
    {
      approach: 'rescue', label: '运输救援',
      summary: '把补给和人员送入可用通道，优先恢复安全交接；危险区暂留隔离，城市逐步接管。',
      actionLabel: '了解救援方案'
    }
  ]);
  assert.equal(scene.actionKind, 'ending-choice');
});

test('C1 handoff branch text is separate from its three common paragraphs', () => {
  const rows = content.scenes.filter((row) => row.sceneId === 'c1.handoff');
  for (const row of rows) assert.equal(row.paragraphs.length, 3);
  assert.equal(rows.find((row) => row.variant === 'work_ship').routeText, '你带回的工作记录中，确实出现了相同的标记。');
  assert.equal(rows.find((row) => row.variant === 'rental').routeText, '航报中的旧呼号和纸上的字母排列相同。');
  assert.equal(rows.find((row) => row.variant === 'noncombat').routeText, '港务处送来一份经核实的副联，两份记录一致。');
  assert.equal(Object.hasOwn(rows.find((row) => row.variant === 'alternative'), 'routeText'), false);
});

test('C0–C4 default selection follows real milestones and read cursor', () => {
  assert.equal(select({ facts: facts() }).sceneId, 'c0.clue');
  const arrived = { discovered: true, flags: ['C0.port_seen'] };
  assert.equal(select({ facts: arrived }).sceneId, 'c0.arrive');
  assert.equal(select({ facts: arrived, cursor: read('c0.arrive') }).fallback.reason, 'scene-already-read');
  assert.equal(select({ facts: arrived }).sceneId, 'c0.arrive');
  const accepted = facts('C0.port_seen');
  assert.equal(select({ facts: accepted }).sceneId, 'c1.work');
  assert.equal(select({ facts: facts('C0.port_seen', 'C1.signal_fragment') }).sceneId, 'c1.record');
  assert.equal(select({ facts: facts('C0.port_seen', 'C1.signal_fragment'), cursor: read('c1.record') }).sceneId, 'c2.gap');
  assert.equal(select({ facts: facts('C0.port_seen', 'C1.signal_fragment', 'C2.research_complete') }).sceneId, 'c2.record');
  assert.equal(select({ facts: facts('C0.port_seen', 'C1.signal_fragment', 'C2.research_complete'), cursor: read('c2.record') }).sceneId, 'c3.clock');
  assert.equal(select({ facts: facts('C0.port_seen', 'C1.signal_fragment', 'C2.research_complete', 'C3.truth_found') }).sceneId, 'c3.record');
  assert.equal(select({ facts: facts('C0.port_seen', 'C1.signal_fragment', 'C2.research_complete', 'C3.truth_found'), cursor: read('c3.record') }).sceneId, 'c4.dark');
  assert.equal(select({ facts: facts('C0.port_seen', 'C1.signal_fragment', 'C2.research_complete', 'C3.truth_found', 'C4.city_power_restored') }).sceneId, 'c4.light');
  assert.equal(select({ facts: facts('C0.port_seen', 'C1.signal_fragment', 'C2.research_complete', 'C3.truth_found', 'C4.city_power_restored'), cursor: read('c4.light') }).sceneId, 'c5.choice');
});

test('C1 handoff selects only a satisfied real route or legal alternative', () => {
  for (const routeId of ['work_ship', 'rental', 'noncombat']) {
    const scene = select({ facts: { ...facts('C0.port_seen'), routes: { C1: { routeId, met: true } } }, cursor: read('c1.work') });
    assert.equal(scene.sceneId, 'c1.handoff');
    assert.equal(scene.variant, routeId);
    assert.equal(scene.actionKind, 'chapter-submit');
  }
  const alternative = select({ facts: { ...facts('C0.port_seen'), routes: { C1: { alternative: true } } }, cursor: read('c1.work') });
  assert.equal(alternative.variant, 'alternative');
  assert.equal(Object.hasOwn(alternative, 'routeText'), false);
  const blocked = select({ sceneId: 'c1.handoff', facts: { ...facts('C0.port_seen'), routes: { C1: { routeId: 'rental', met: false } } } });
  assert.equal(blocked.fallback.reason, 'scene-facts-mismatch');
  assert.deepEqual(blocked.paragraphs, []);
});

test('multi-CTA scenes preserve exact labels and hide unavailable conditional actions', () => {
  const gap = content.scenes.find((row) => row.sceneId === 'c2.gap');
  assert.deepEqual(gap.actions, [
    { label: '核对现有记录', actionKind: 'chapter-work' },
    { label: '请港务处协助', actionKind: 'assistance', requireFacts: ['chapter.C2.route_available'] }
  ]);
  const clock = content.scenes.find((row) => row.sceneId === 'c3.clock');
  assert.deepEqual(clock.actions.map((action) => action.label), ['核对已有线索', '继续本职业可推进的工作']);
  const early = select({ facts: facts('C0.port_seen', 'C1.signal_fragment'), cursor: read('c1.record') });
  assert.deepEqual(early.actions.map((action) => action.label), ['核对现有记录']);
  const available = select({
    facts: facts('C0.port_seen', 'C1.signal_fragment'),
    chapterPlan: { ok: true, chapterId: 'C2', assistance: [{ kind: 'assistance', actionable: true }] },
    cursor: read('c1.record')
  });
  assert.deepEqual(available.actions.map((action) => action.label), ['核对现有记录', '请港务处协助']);
});

test('C2 decode gates research/mining/market and collaboration text', () => {
  for (const routeId of ['research', 'mining', 'market', 'alternative']) {
    const scene = select({
      facts: { ...facts('C0.port_seen', 'C1.signal_fragment'), routes: { C2: routeId } },
      cursor: read('c1.record', 'c2.gap')
    });
    assert.equal(scene.sceneId, 'c2.decode');
    assert.equal(scene.variant, routeId);
    assert.ok(scene.paragraphs[1].includes('P-07 是中继密钥'));
  }
});

test('C3 verify gates explore/ecology/archive and collaboration text', () => {
  for (const routeId of ['explore', 'ecology', 'archive', 'alternative']) {
    const scene = select({
      facts: { ...facts('C0.port_seen', 'C1.signal_fragment', 'C2.research_complete'), routes: { C3: [routeId] } },
      cursor: read('c2.record', 'c3.clock')
    });
    assert.equal(scene.sceneId, 'c3.verify');
    assert.equal(scene.variant, routeId);
    assert.ok(scene.paragraphs[1].includes('E-7 当时是在救人'));
  }
});

test('C4 handoff gates build/logistics/maintenance and collaboration text', () => {
  for (const routeId of ['build', 'logistics', 'maintenance', 'alternative']) {
    const scene = select({
      facts: { ...facts('C0.port_seen', 'C1.signal_fragment', 'C2.research_complete', 'C3.truth_found'), routes: { C4: routeId } },
      cursor: read('c3.record', 'c4.dark')
    });
    assert.equal(scene.sceneId, 'c4.handoff');
    assert.equal(scene.variant, routeId);
    assert.equal(scene.actionKind, 'chapter-submit');
  }
});

test('chapterPlan submitConditions are accepted as computed route facts', () => {
  const base = facts('C0.port_seen', 'C1.signal_fragment');
  const planned = select({
    facts: base,
    chapterPlan: {
      ok: true, chapterId: 'C2',
      submitConditions: { ready: true, routes: [{ routeId: 'research', met: false }, { routeId: 'mining', met: false }, { routeId: 'market', met: false }] }
    },
    cursor: read('c1.record', 'c2.gap')
  });
  assert.equal(planned.variant, 'alternative');
  const met = select({
    facts: base,
    chapterPlan: { ok: true, chapterId: 'C2', submitConditions: { ready: true, routes: [{ routeId: 'market', met: true }] } },
    cursor: read('c1.record', 'c2.gap')
  });
  assert.equal(met.variant, 'market');
});

test('skip advances only the read cursor and never writes a business flag', () => {
  const input = deepFreeze({
    content,
    facts: { ...facts('C0.port_seen'), routes: { C1: 'work_ship' } },
    cursor: read('c1.work')
  });
  const before = JSON.stringify(input);
  const scene = select(input);
  assert.equal(scene.sceneId, 'c1.handoff');
  assert.equal(JSON.stringify(input), before);
  assert.equal(input.facts.flags.includes('C1.signal_fragment'), false);
  const skipped = select({ facts: input.facts, sceneId: 'c1.work', intent: 'skip' });
  assert.equal(skipped.sceneId, 'c1.handoff');
  assert.equal(skipped.fallback, undefined);
});

test('reread is explicit, recoverable and independent of chapter completion', () => {
  const scene = select({
    facts: facts('C0.port_seen', 'C1.signal_fragment'),
    sceneId: 'c1.work', intent: 'reread'
  });
  assert.equal(scene.sceneId, 'c1.work');
  assert.equal(scene.actionKind, 'commission-auto');
  const choice = select({
    facts: throughC4('C5.star_tower_resolved', 'ending.rescue'),
    sceneId: 'c5.choice', intent: 'reread'
  });
  assert.equal(choice.sceneId, 'c5.choice');
});

test('stale cursor recovers to the current valid scene', () => {
  const scene = select({ facts: facts('C0.port_seen', 'C1.signal_fragment'), cursor: { sceneId: 'c5.rescue.result' } });
  assert.equal(scene.sceneId, 'c1.record');
  assert.equal(scene.fallback, undefined);
});

test('read cursor tokens cannot masquerade as committed facts', () => {
  const scene = select({
    facts: facts('C0.port_seen'),
    cursor: { readSceneIds: ['C1.signal_fragment', 'C2.research_complete', 'C4.city_power_restored', 'C5.star_tower_resolved', 'ending.combat'] }
  });
  assert.equal(scene.sceneId, 'c1.work');
});

test('repeated clicks are deterministic and return isolated objects', () => {
  const input = { content, facts: facts('C0.port_seen', 'C1.signal_fragment'), cursor: read('c1.record', 'c2.gap'), routes: { C2: 'mining' } };
  const first = select(input);
  const second = select(input);
  assert.deepEqual(first, second);
  assert.notEqual(first, second);
  assert.notEqual(first.paragraphs, second.paragraphs);
  assert.notEqual(first.requireFacts, second.requireFacts);
  first.paragraphs[0] = 'mutated';
  first.requireFacts.push('fake');
  assert.deepEqual(select(input), second);
  assert.equal(content.scenes.some((row) => row.paragraphs.includes('mutated')), false);
});

test('selected ending route reveals only its prelude before settlement', () => {
  for (const approach of ['combat', 'research', 'rescue']) {
    const scene = select({
      facts: { ...throughC4(), selectedApproach: approach },
      cursor: read('c4.light')
    });
    assert.equal(scene.sceneId, `c5.${approach}.prelude`);
    assert.equal(scene.assetKey, 'c5');
    assert.ok(!displayText(scene).includes('旧警报终于沉默'));
    assert.ok(!displayText(scene).includes('新的许可信号通过复核'));
    assert.ok(!displayText(scene).includes('补给与人工调度完成交接'));
  }
});

test('an approach request without a selected route fact cannot reveal a prelude', () => {
  const scene = select({
    content,
    approach: 'combat',
    facts: throughC4(),
    cursor: read('c4.light')
  });
  assert.equal(scene.sceneId, 'c5.choice');
  const blocked = select({ sceneId: 'c5.combat.prelude', approach: 'combat', facts: throughC4() });
  assert.equal(blocked.fallback.reason, 'scene-facts-mismatch');
  assert.deepEqual(blocked.paragraphs, []);
});

test('endingReducer selected route projection can provide the selected approach', () => {
  const scene = select({
    facts: throughC4(),
    endingRoute: { approach: 'research', state: 'active', resolved: false },
    cursor: read('c4.light')
  });
  assert.equal(scene.sceneId, 'c5.research.prelude');
  for (const state of ['choice-required', 'confirmation-required', 'available', '']) {
    const unselected = select({
      facts: throughC4(),
      endingRoute: { approach: 'research', state, resolved: false },
      cursor: read('c4.light')
    });
    assert.equal(unselected.sceneId, 'c5.choice', state);
  }
});

test('three endings require both committed C5 and matching ending facts', () => {
  for (const approach of ['combat', 'research', 'rescue']) {
    const committed = facts('C0.port_seen', 'C1.signal_fragment', 'C2.research_complete', 'C3.truth_found', 'C4.city_power_restored', 'C5.star_tower_resolved', `ending.${approach}`);
    const result = select({ facts: committed });
    assert.equal(result.sceneId, `c5.${approach}.result`);
    assert.equal(result.approach, approach);
    assert.equal(result.assetKey, `end-${approach}`);
    const epilogue = select({ facts: committed, cursor: read(`c5.${approach}.result`) });
    assert.equal(epilogue.sceneId, 'epilogue');
    assert.equal(epilogue.variant, approach);
    assert.equal(epilogue.assetKey, `end-${approach}`);
    assert.ok(displayText(epilogue).includes('港口的灯依然亮着'));
  }
});

test('endingReducer resolved projection supplies committed result facts without a run write', () => {
  const scene = select({
    facts: throughC4(),
    endingRoute: { resolved: true, resolvedApproach: 'rescue', state: 'complete', flags: ['C5.star_tower_resolved', 'ending.rescue'] }
  });
  assert.equal(scene.sceneId, 'c5.rescue.result');
});

test('partial, mismatched and conflicting ending facts fail closed', () => {
  const c4 = throughC4();
  for (const flags of [
    ['C5.star_tower_resolved'],
    ['ending.combat'],
    ['C5.star_tower_resolved', 'ending.combat', 'ending.research']
  ]) {
    const scene = select({ facts: { ...c4, flags: [...c4.flags, ...flags] } });
    assert.equal(scene.actionKind, 'no-action');
    assert.deepEqual(scene.paragraphs, []);
    assert.equal(scene.fallback.recoverable, true);
  }
  const mismatch = select({
    sceneId: 'c5.combat.result',
    facts: { ...c4, selectedApproach: 'combat', flags: [...c4.flags, 'C5.star_tower_resolved', 'ending.research'] }
  });
  assert.equal(mismatch.fallback.reason, 'scene-facts-mismatch');
  assert.deepEqual(mismatch.paragraphs, []);
  const brokenChain = select({ facts: { discovered: true, professionAccepted: true, flags: ['C0.port_seen', 'C2.research_complete'] } });
  assert.equal(brokenChain.fallback.reason, 'chapter-facts-mismatch');
  const noIdentity = select({ facts: { discovered: true, flags: ['C0.port_seen', 'C1.signal_fragment'] } });
  assert.equal(noIdentity.fallback.reason, 'chapter-facts-mismatch');
});

test('future chapter and unchosen ending text is not disclosed early', () => {
  const early = select({ facts: facts('C0.port_seen', 'C1.signal_fragment') });
  const earlyText = displayText(early);
  for (const phrase of ['武力解除', '理性重启', '运输救援', '旧星塔被划入隔离区', '第二次开港', '危险区域保持隔离']) {
    assert.ok(!earlyText.includes(phrase), phrase);
  }
  const blocked = select({ sceneId: 'c5.choice', facts: facts('C0.port_seen', 'C1.signal_fragment') });
  assert.deepEqual(blocked.paragraphs, []);
  assert.equal(blocked.choices, undefined);
  const combat = select({ facts: throughC4('C5.star_tower_resolved', 'ending.combat') });
  const combatText = displayText(combat);
  assert.ok(!combatText.includes('新的许可信号通过复核'));
  assert.ok(!combatText.includes('补给与人工调度完成交接'));
});

test('missing, malformed, duplicate and mismatched content returns recoverable empty fallback', () => {
  const missing = structuredClone(content);
  missing.scenes = missing.scenes.filter((row) => row.sceneId !== 'c2.decode');
  const wrongChapter = structuredClone(content);
  wrongChapter.scenes[0].chapterId = 'C5';
  const duplicate = structuredClone(content);
  duplicate.scenes.push(structuredClone(duplicate.scenes[0]));
  const badSpeaker = structuredClone(content);
  badSpeaker.scenes[0].speaker.pop();
  for (const draft of [null, {}, { scenes: [null] }, missing, wrongChapter, duplicate, badSpeaker]) {
    const scene = api.select({ content: draft, sceneId: 'c2.decode', facts: facts('C1.signal_fragment') });
    assert.equal(scene.actionKind, 'no-action');
    assert.deepEqual(scene.paragraphs, []);
    assert.equal(scene.fallback.recoverable, true);
  }
});

test('pure function boundary accepts frozen inputs and never mutates them', () => {
  const input = deepFreeze({
    content,
    facts: { discovered: true, professionAccepted: true, flags: ['C0.port_seen', 'C1.signal_fragment'], routes: { C2: 'research' } },
    cursor: { sceneId: 'c2.decode', readSceneIds: ['c1.record', 'c2.gap'] }
  });
  const before = JSON.stringify(input);
  assert.equal(select(input).sceneId, 'c2.decode');
  assert.equal(JSON.stringify(input), before);
  assert.doesNotThrow(() => api.select());
  assert.doesNotThrow(() => api.select(null));
  assert.doesNotThrow(() => api.select([]));
  assert.doesNotThrow(() => api.select({ content: { scenes: [{}] } }));
  const hostile = {};
  Object.defineProperty(hostile, 'scenes', { get() { throw new Error('bad content getter'); } });
  const recovered = api.select({ content: hostile });
  assert.equal(recovered.fallback.reason, 'story-select-exception');
  assert.deepEqual(recovered.paragraphs, []);
});

test('browser UMD exposes the same selector through window.ArcadeCareer.storyScenes', () => {
  const context = { window: { ArcadeCareer: { existing: true } } };
  vm.runInNewContext(source, context, { filename: modulePath });
  assert.equal(context.window.ArcadeCareer.existing, true);
  assert.equal(typeof context.window.ArcadeCareer.storyScenes.select, 'function');
  const scene = context.window.ArcadeCareer.storyScenes.select({ content, facts: facts() });
  assert.equal(scene.sceneId, 'c0.clue');
  assert.equal(JSON.stringify(scene), JSON.stringify(select({ facts: facts() })));
});

test('selector source has no DOM, storage, network, clock or Markdown runtime dependency', () => {
  for (const forbidden of ['document.', 'localStorage', 'sessionStorage', 'indexedDB', 'fetch(', 'XMLHttpRequest', 'WebSocket', 'Date.now', 'Math.random', 'markdown-it', 'marked(']) {
    assert.equal(source.includes(forbidden), false, forbidden);
  }
});

console.log(`\nstory scenes: ${passed}/${passed + failures.length} checks passed`);
if (failures.length) {
  console.error(`${failures.length} check(s) failed`);
  process.exitCode = 1;
}
