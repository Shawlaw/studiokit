// StudioKit Arcade 0.25.0 D02 — scoped career UI style gate (L0/L1, zero dependencies).
// Run only with: node tools/career_ui_style_test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const readStyle = (name) => fs.readFileSync(fileURLToPath(new URL(`../apps/arcade/career/ui/${name}`, import.meta.url)), 'utf8');
const stripComments = (source) => source.replace(/\/\*[\s\S]*?\*\//g, '');

// This deliberately small CSS reader only inspects static rules/declarations. It
// understands strings, functions and grouped at-rules; it is not a CSS engine.
function parseCss(source) {
  const css = stripComments(source);
  const rules = [];
  const keyframes = [];
  function skipSpace(index) {
    while (/\s/.test(css[index] || '')) index += 1;
    return index;
  }
  function splitTopLevel(text, delimiter) {
    const parts = [];
    let start = 0;
    let depth = 0;
    let quote = '';
    for (let i = 0; i < text.length; i += 1) {
      const char = text[i];
      if (quote) {
        if (char === '\\') i += 1;
        else if (char === quote) quote = '';
        continue;
      }
      if (char === '"' || char === "'") quote = char;
      else if (char === '(' || char === '[') depth += 1;
      else if (char === ')' || char === ']') depth -= 1;
      else if (char === delimiter && depth === 0) {
        parts.push(text.slice(start, i).trim());
        start = i + 1;
      }
    }
    parts.push(text.slice(start).trim());
    return parts.filter(Boolean);
  }
  function declarations(body) {
    return splitTopLevel(body, ';').map((entry) => {
      const colon = entry.indexOf(':');
      return colon < 0 ? null : { name: entry.slice(0, colon).trim().toLowerCase(), value: entry.slice(colon + 1).trim() };
    }).filter(Boolean);
  }
  function walk(start, end, context = '') {
    let index = start;
    while (index < end) {
      index = skipSpace(index);
      if (index >= end) break;
      if (css[index] === '}') {
        assert.fail(`unexpected closing brace in ${context || 'top level'}`);
      }
      const open = css.indexOf('{', index);
      if (open < 0 || open >= end) assert.fail(`unclosed rule in ${context || 'top level'}`);
      const prelude = css.slice(index, open).trim();
      let depth = 1;
      let close = open + 1;
      let quote = '';
      while (close < end && depth) {
        const char = css[close];
        if (quote) {
          if (char === '\\') close += 1;
          else if (char === quote) quote = '';
        } else if (char === '"' || char === "'") quote = char;
        else if (char === '{') depth += 1;
        else if (char === '}') depth -= 1;
        close += 1;
      }
      assert.equal(depth, 0, `unclosed block: ${prelude}`);
      const body = css.slice(open + 1, close - 1);
      if (/^@(?:media|supports|layer|container|document|scope)\b/i.test(prelude)) {
        const nestedStart = rules.length;
        walk(open + 1, close - 1, prelude);
        rules.push({ context, prelude, selectors: [], declarations: rules.slice(nestedStart).flatMap((rule) => rule.declarations), atRule: true });
      } else if (/^@keyframes\b/i.test(prelude)) {
        keyframes.push(prelude.replace(/^@keyframes\s+/i, '').trim());
      } else if (prelude.startsWith('@')) {
        rules.push({ context, prelude, selectors: [], declarations: declarations(body), atRule: true });
      } else {
        rules.push({ context, prelude, selectors: splitTopLevel(prelude, ','), declarations: declarations(body), atRule: false });
      }
      index = close;
    }
  }
  walk(0, css.length);
  return { rules, keyframes };
}

const tokens = parseCss(readStyle('tokens.css'));
const components = parseCss(readStyle('components.css'));
const allRules = [...tokens.rules, ...components.rules];
const styleRules = allRules.filter((rule) => !rule.atRule);
const rootRules = styleRules.filter((rule) => rule.context === '' && rule.selectors.length === 1 && rule.selectors[0] === '.ac-career-ui');
const rootDeclarations = Object.fromEntries(rootRules.flatMap((rule) => rule.declarations.map(({ name, value }) => [name, value])));
const findRule = (selector) => styleRules.find((rule) => rule.selectors.includes(selector));
const declaration = (selector, property) => styleRules
  .filter((rule) => rule.selectors.includes(selector))
  .flatMap((rule) => rule.declarations)
  .findLast((entry) => entry.name === property)?.value;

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

const exactTokens = {
  '--ac-career-ui-bg': '#171b21',
  '--ac-career-ui-surface': '#20252c',
  '--ac-career-ui-story': '#292822',
  '--ac-career-ui-gold': '#d6b477',
  '--ac-career-ui-gold-light': '#e6d4ac',
  '--ac-career-ui-muted': '#aeb6c2',
  '--ac-career-ui-shell': '#171b21',
  '--ac-career-ui-card': '#20252c',
  '--ac-career-ui-paper': '#292822',
  '--ac-career-ui-primary': '#d6b477',
  '--ac-career-ui-title': '#e6d4ac',
  '--ac-career-ui-secondary': '#aeb6c2',
  '--ac-career-ui-panel': '440px',
  '--ac-career-ui-radius': '10px',
  '--ac-career-ui-panel-radius': '16px',
  '--ac-career-ui-action-radius': '8px',
  '--ac-career-ui-tabs-radius': '10px',
  '--ac-career-ui-tab-radius': '8px',
  '--ac-career-ui-harbor-radius': '8px',
  '--ac-career-ui-touch-size': '44px',
  '--ac-career-ui-focus-width': '2px'
};

test('S01 0.25 蓝灰暖金与既有 token 均在 .ac-career-ui 精确定义', () => {
  assert.ok(rootRules.length > 0, 'missing top-level .ac-career-ui token rule');
  for (const [name, expected] of Object.entries(exactTokens)) {
    assert.equal(rootDeclarations[name], expected, name);
  }
});

test('S02 career token 不在 :root/html/body 或媒体查询中重新定义', () => {
  for (const rule of styleRules) {
    for (const selector of rule.selectors) {
      if (/^(?::root|html|body|\*)(?:\b|[.:#\[])/.test(selector)) {
        assert.ok(!rule.declarations.some(({ name }) => name.startsWith('--ac-career-ui-')), selector);
      }
    }
    if (rule.context !== '' && rule.declarations.some(({ name }) => /^--ac-career-ui-(?:shell|card|paper|primary|title|secondary)$/.test(name))) {
      assert.fail(`palette token leaked into ${rule.context}`);
    }
  }
});

test('S03 每条普通 selector 以 .ac-career-ui 或命名空间滚动锁为根', () => {
  for (const rule of styleRules) {
    assert.ok(rule.selectors.length > 0, rule.prelude);
    for (const selector of rule.selectors) {
      assert.ok(
        /^\.ac-career-ui(?=$|[_\-\s.:#\[])/.test(selector) || /^html\.ac-career-ui-scroll-lock(?=$|[-\s.:#\[])/.test(selector),
        `unscoped selector: ${selector}`
      );
    }
  }
});

test('S04 keyframes 全部使用 ac-career-ui- 命名空间', () => {
  for (const name of [...tokens.keyframes, ...components.keyframes]) {
    assert.match(name, /^ac-career-ui-[\w-]+$/);
  }
});

test('S05 无 @import、远程 url、远程字体或协议相对资源', () => {
  const source = stripComments(`${readStyle('tokens.css')}\n${readStyle('components.css')}`);
  assert.doesNotMatch(source, /@import\b/i);
  assert.doesNotMatch(source, /url\(\s*['"]?(?:https?:)?\/\//i);
  assert.doesNotMatch(source, /@font-face\b/i);
  assert.doesNotMatch(source, /(?:src|href)\s*=\s*['"](?:https?:)?\/\//i);
});

test('S06 !important 仅用于局部隐藏、局部减动效与命名空间滚动锁', () => {
  for (const rule of styleRules) {
    if (!rule.declarations.some(({ value }) => /!\s*important\b/i.test(value))) continue;
    assert.match(`${rule.context} ${rule.prelude}`, /\[hidden\]|data-reduced-motion|ac-career-ui-scroll-lock|prefers-reduced-motion/);
  }
});

test('S07 通用按钮/热区与摘要具备 44px 最小宽高', () => {
  const rule = styleRules.find((entry) => entry.selectors.includes('.ac-career-ui button'));
  assert.ok(rule, 'missing generic button rule');
  for (const property of ['min-width', 'min-height']) {
    const value = rule.declarations.find(({ name }) => name === property)?.value;
    assert.ok(value === '44px' || value === 'var(--ac-career-ui-touch-size)', `${property}: ${value}`);
  }
  assert.equal(rootDeclarations['--ac-career-ui-touch-size'], '44px');
  assert.equal(declaration('.ac-career-ui summary', 'min-height'), 'var(--ac-career-ui-touch-size)');
});

test('S08 shell ≤440px、窄屏留 12px 两侧且无固定高度', () => {
  assert.equal(declaration('.ac-career-ui__panel', 'width'), 'min(var(--ac-career-ui-panel), calc(100% - 24px))');
  assert.match(declaration('.ac-career-ui__panel', 'max-height'), /min\(86dvh, calc\(100dvh - 24px/);
  assert.equal(declaration('.ac-career-ui__panel', 'height'), undefined);
  assert.equal(declaration('.ac-career-ui__panel', 'min-height'), '0');
  assert.equal(declaration('.ac-career-ui__body', 'overflow-y'), 'auto');
});

test('S09 内部滚动隔离且长内容不被裁切', () => {
  assert.equal(declaration('.ac-career-ui__body', 'overflow-x'), 'hidden');
  assert.equal(declaration('.ac-career-ui__body', 'overscroll-behavior'), 'contain');
  assert.equal(declaration('.ac-career-ui__body', 'min-height'), '0');
  assert.equal(declaration('.ac-career-ui__scene img', 'object-fit'), 'contain');
  assert.equal(declaration('.ac-career-ui__scene svg', 'height'), 'auto');
  assert.equal(declaration('.ac-career-ui__panel', 'overflow'), 'hidden');
});

test('S10 focus-visible 为局部 2px 暖金描边', () => {
  const rule = findRule('.ac-career-ui button:focus-visible');
  assert.equal(rule?.declarations.find(({ name }) => name === 'outline')?.value, 'var(--ac-career-ui-focus-width) solid var(--ac-career-ui-gold-light)');
  assert.equal(rootDeclarations['--ac-career-ui-focus-width'], '2px');
  assert.equal(rootDeclarations['--ac-career-ui-focus-offset'], '3px');
});

test('S11 prefers-reduced-motion 与显式 reducedMotion 双保险', () => {
  const media = components.rules.filter((rule) => rule.atRule && /^@media\s*\(prefers-reduced-motion:\s*reduce\)/i.test(rule.prelude));
  assert.ok(media.length > 0, 'missing prefers-reduced-motion media query');
  assert.ok(styleRules.some((rule) => rule.selectors.includes('.ac-career-ui[data-reduced-motion="true"]')));
  const combined = stripComments(readStyle('components.css'));
  assert.match(combined, /prefers-reduced-motion:\s*reduce/i);
  for (const property of ['animation', 'transition', 'transform', 'scroll-behavior']) {
    assert.ok(media.some((rule) => rule.declarations.some(({ name, value }) => name === property && /^(?:none|auto)\s*!important$/i.test(value))), property);
  }
});

test('S12 圆角只使用 8/10/16 与圆形 50%', () => {
  for (const rule of styleRules) {
    for (const { name, value } of rule.declarations) {
      if (name !== 'border-radius') continue;
      for (const radius of value.split('/').map((part) => part.trim())) {
        assert.ok(['8px', '10px', '16px', '50%'].includes(radius) || radius.startsWith('var(--ac-career-ui-'), `${rule.prelude}: ${value}`);
      }
    }
  }
  for (const name of ['--ac-career-ui-action-radius', '--ac-career-ui-tabs-radius', '--ac-career-ui-tab-radius', '--ac-career-ui-harbor-radius', '--ac-career-ui-radius', '--ac-career-ui-panel-radius']) {
    assert.ok(['8px', '10px', '16px'].includes(rootDeclarations[name]), name);
  }
});

test('S13 StoryCard/章节/终局/经历所需局部样式类齐备', () => {
  for (const selector of [
    '.ac-career-ui__story-eyebrow',
    '.ac-career-ui__story-summary',
    '.ac-career-ui__scene',
    '.ac-career-ui__scene img',
    '.ac-career-ui__scene-caption',
    '.ac-career-ui__chapter',
    '.ac-career-ui__chapter-speaker',
    '.ac-career-ui__chapter-paragraphs',
    '.ac-career-ui__chapter-card',
    '.ac-career-ui__ending-choices',
    '.ac-career-ui__ending-choice',
    '.ac-career-ui__ending-choice input',
    '.ac-career-ui__ending-choice-title',
    '.ac-career-ui__ending-choice-cost',
    '.ac-career-ui button.ac-career-ui__ending-confirm',
    '.ac-career-ui__journal-entry',
    '.ac-career-ui__journal-date'
  ]) {
    assert.ok(findRule(selector), `missing ${selector}`);
  }
});

test('S14 终局选项保留 44px 触控、可见焦点与合法文本对比', () => {
  assert.equal(declaration('.ac-career-ui__ending-choice', 'min-height'), 'var(--ac-career-ui-touch-size)');
  assert.equal(declaration('.ac-career-ui__ending-choice:focus-within', 'outline'), 'var(--ac-career-ui-focus-width) solid var(--ac-career-ui-title)');
  assert.equal(declaration('.ac-career-ui__ending-choice input', 'accent-color'), 'var(--ac-career-ui-primary)');
  assert.equal(declaration('.ac-career-ui__ending-choice-cost', 'color'), 'var(--ac-career-ui-secondary)');
});

test('S15 主/次/纸/标题 token 被新组件实际消费', () => {
  assert.equal(declaration('.ac-career-ui__panel', 'background'), 'var(--ac-career-ui-shell)');
  assert.equal(declaration('.ac-career-ui__surface', 'background'), 'var(--ac-career-ui-card)');
  assert.equal(declaration('.ac-career-ui__letter', 'background'), 'var(--ac-career-ui-paper)');
  assert.equal(declaration('.ac-career-ui button.ac-career-ui__action--primary', 'background'), 'var(--ac-career-ui-primary)');
  assert.equal(declaration('.ac-career-ui__title', 'color'), 'var(--ac-career-ui-title)');
  assert.equal(declaration('.ac-career-ui__muted', 'color'), 'var(--ac-career-ui-secondary)');
});

if (failures.length) {
  console.error(`career UI style: ${passed} passed, ${failures.length} failed`);
  for (const failure of failures) console.error(`FAIL ${failure.name}\n${failure.message}`);
  process.exitCode = 1;
} else {
  console.log(`career UI style: ${passed}/${passed} passed`);
}
