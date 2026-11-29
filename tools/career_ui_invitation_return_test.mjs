#!/usr/bin/env node
/**
 * Arcade 0.24.4 A03 — zero-dependency Node/VM gate for invitation.js.
 *
 * Loads the real UMD adapter in an isolated VM with a compact DOM/component
 * stub. It checks the per-profession first-arrival projection, returnTo
 * passthrough and dismissal routing, defer/accept idempotence, explicit first
 * commission, and fail-open behavior. No browser, server, build or npm.
 *
 * Run: node tools/career_ui_invitation_return_test.mjs
 * Exit: 0 = all pass, 1 = failures, 2 = missing input.
 */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const RELATIVE = 'apps/arcade/career/ui/invitation.js';
const FILE = path.join(ROOT, RELATIVE);
if (!fs.existsSync(FILE)) {
  console.error('missing input: ' + RELATIVE);
  process.exit(2);
}
const SOURCE = fs.readFileSync(FILE, 'utf8');

let pass = 0;
const failures = [];
function check(name, ok, detail) {
  if (ok) { pass += 1; console.log('PASS ' + name); return; }
  failures.push(name + (detail === undefined ? '' : ' | ' + JSON.stringify(detail)));
  console.log('FAIL ' + name + (detail === undefined ? '' : ' | ' + JSON.stringify(detail)));
}
function eq(name, actual, expected) { check(name, Object.is(actual, expected), { actual, expected }); }
async function drain() { for (let i = 0; i < 200; i += 1) await Promise.resolve(); }

class MiniElement {
  constructor(tag, doc) {
    this.nodeType = 1;
    this.tagName = String(tag).toUpperCase();
    this.ownerDocument = doc;
    this.parentNode = null;
    this.children = [];
    this.attrs = Object.create(null);
    this.listeners = Object.create(null);
    this.disabled = false;
    this.className = '';
    this._text = '';
  }
  get textContent() {
    return this._text || this.children.map((child) => child.textContent).join('');
  }
  set textContent(value) { this._text = String(value === null || value === undefined ? '' : value); }
  setAttribute(name, value) {
    this.attrs[String(name)] = String(value);
    if (name === 'disabled') this.disabled = true;
  }
  getAttribute(name) { return Object.prototype.hasOwnProperty.call(this.attrs, name) ? this.attrs[name] : null; }
  appendChild(node) { if (node) { node.parentNode = this; this.children.push(node); } return node; }
  addEventListener(type, fn) { (this.listeners[type] || (this.listeners[type] = [])).push(fn); }
  click() {
    if (this.disabled) return false;
    (this.listeners.click || []).slice().forEach((fn) => fn.call(this, { type: 'click' }));
    return true;
  }
}

function makeDocument() {
  const docListeners = Object.create(null);
  return {
    body: new MiniElement('body', null),
    activeElement: null,
    createElement(tag) { return new MiniElement(tag, this); },
    addEventListener(type, fn) { (docListeners[type] || (docListeners[type] = [])).push(fn); },
    removeEventListener(type, fn) {
      docListeners[type] = (docListeners[type] || []).filter((entry) => entry !== fn);
    },
    escape() {
      (docListeners.keydown || []).slice().forEach((fn) => fn({ key: 'Escape', keyCode: 27, preventDefault() {}, stopImmediatePropagation() {} }));
    },
  };
}

/** Minimal injected 0.23 component contract: actions remain discoverable by [data-action]. */
function loadAdapter(options = {}) {
  const doc = makeDocument();
  const state = { shells: [], buttons: [], renders: [], navigation: [] };
  const button = (props, kind) => {
    const node = doc.createElement('button');
    node.setAttribute('data-action', props.id || '');
    node.setAttribute('data-action-kind', kind);
    node.disabled = !!props.disabled;
    node.addEventListener('click', () => {
      if (!node.disabled && typeof props.onClick === 'function') props.onClick();
    });
    state.buttons.push(node);
    return node;
  };
  const components = {
    CareerShell: {
      create(panelKey) {
        const record = { panelKey, ctx: null, onKeyDown: null, closed: false };
        state.shells.push(record);
        const shell = {
          open(ctx) {
            record.ctx = ctx;
            record.onKeyDown = (event) => {
              if (event.key === 'Escape' && record.ctx && typeof record.ctx.onClose === 'function') record.ctx.onClose();
            };
            doc.addEventListener('keydown', record.onKeyDown, true);
            return { ok: true, panel: doc.createElement('div') };
          },
          render(ctx) {
            record.ctx = ctx;
            state.renders.push(ctx);
            return { ok: true, panel: doc.createElement('div') };
          },
          close() {
            const ctx = record.ctx;
            record.ctx = null;
            record.closed = true;
            if (record.onKeyDown) doc.removeEventListener('keydown', record.onKeyDown, true);
            if (ctx && typeof ctx.onClose === 'function') ctx.onClose();
            return true;
          },
        };
        return shell;
      },
    },
    PrimaryAction: (props) => button(props, 'primary'),
    SecondaryAction: (props) => button(props, 'secondary'),
    NPCDialogue: () => doc.createElement('section'),
    StoryCard: () => doc.createElement('article'),
  };
  const sandbox = {
    document: options.withoutDocument ? undefined : doc,
    console, Promise, Object, Array, String, Number, Boolean, JSON, Math, Date, RegExp, Error, Set, Map, URL,
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  if (!options.withoutComponents) {
    sandbox.ArcadeCareerUI = {
      components,
      harbor: { render: options.withoutHarbor ? null : () => doc.createElement('svg') },
    };
  }
  vm.createContext(sandbox);
  vm.runInContext(SOURCE, sandbox, { filename: RELATIVE });
  const ui = sandbox.ArcadeCareerUI.invitation;
  return { ui, doc, state };
}

function buttonOf(state, action) {
  return state.buttons.filter((node) => node.getAttribute('data-action') === action).slice(-1)[0] || null;
}
function portView(professionId, commissionId) {
  return {
    schemaVersion: 1,
    originGameId: 'gold-miner',
    professions: [{ professionId, displayName: '遗迹探险家', state: 'accepted' }],
    commissions: [{ commissionId, professionId, category: 'profession', title: '港口后的第一单' }],
    story: {},
    tools: [],
  };
}
function laterContext(overrides = {}) {
  const professionId = 'adventure.relicseeker';
  const commissionId = 'shadow-leap.T1';
  const returnTo = { kind: 'port', panel: 'town', clueId: 'CL-shadow-leap', gameId: 'shadow-leap' };
  const calls = { surfaces: [], accept: [], start: [], consume: [], returns: [] };
  const ctx = {
    clueId: 'CL-shadow-leap',
    careerId: 'career-existing',
    state: { acceptedOriginGameId: 'gold-miner' },
    invitation: {
      professionId, gameId: 'shadow-leap', displayName: '遗迹探险家',
      state: 'accepted', firstArrival: true, canAccept: false,
    },
    narrative: {
      [professionId]: {
        title: '后接受职业的首次到港',
        freshIntro: ['后接受职业自己的到港说明。'],
        existingIntro: ['已消费后的普通说明。'],
        firstCommissionId: commissionId,
        acceptLabel: '收下邀请',
        deferLabel: '以后再说',
        leaveLabel: '暂时离开港口',
        firstActionLabel: '接下这份工作',
      },
    },
    careerView({ surface }) {
      calls.surfaces.push(surface);
      return Promise.resolve(portView(professionId, commissionId));
    },
    acceptProfessionInvitation(input) {
      calls.accept.push(input);
      return Promise.resolve({ ok: true, created: false, newlyAccepted: true });
    },
    startCommission(input) {
      calls.start.push(input);
      return Promise.resolve({ ok: true, url: '' });
    },
    consumeFirstArrival(input) {
      calls.consume.push(input);
      return Promise.resolve({ ok: true });
    },
    onReturnTo(target) { calls.returns.push(target); },
    returnTo: returnTo,
    announce() {},
    ...overrides,
  };
  return { ctx, calls, returnTo, professionId, commissionId };
}

/* ------------------------------------------------------------------ *
 * Pure derive: per-profession first arrival and exact returnTo shape.
 * ------------------------------------------------------------------ */

{
  const { ui } = loadAdapter();
  const { ctx, calls, returnTo, commissionId } = laterContext();
  const optionsReturnTo = { kind: 'game-result', gameId: 'gold-miner', commissionId: 'gold-miner.T1' };
  const fromOptions = await ui.derive(ctx, { returnTo: optionsReturnTo });
  check('A03 later profession first arrival is freshIntro without origin assumption',
    fromOptions.ok === true && fromOptions.mode === 'freshIntro' && fromOptions.created === true
    && fromOptions.firstCommission?.commissionId === commissionId, fromOptions);
  eq('A03 pending first arrival widens only the port view', calls.surfaces.join(','), 'port');
  check('A03 opts.returnTo is passed through by identity', fromOptions.returnTo === optionsReturnTo);
  const fromContext = await ui.derive(ctx);
  check('A03 ctx.returnTo is the fallback', fromContext.returnTo === returnTo);
  check('A03 returnTo carries no acceptance or commission authorization',
    fromContext.accepted === true && fromContext.invitation.canAccept === false && ctx.calls === undefined);
  const noMarker = await ui.derive({ ...ctx, firstArrival: true, invitation: { ...ctx.invitation, firstArrival: false } });
  check('A03 a later profession cannot be introduced by a stale context flag',
    noMarker.mode === 'existingIntro' && noMarker.firstCommission === null, noMarker.mode);
  const unread = await ui.derive({ ...ctx, state: {}, invitation: { ...ctx.invitation, state: 'read', canAccept: true, firstArrival: false } });
  check('A03 read invitation never becomes accepted by derive',
    unread.accepted === false && unread.invitation.canAccept === true && unread.firstCommission === null);
  const unavailable = await ui.derive({ clueId: 'CL-missing', returnTo });
  check('A03 missing invitation is recoverable and keeps returnTo',
    unavailable.ok === false && unavailable.reason === 'invitation-unavailable' && unavailable.returnTo === returnTo);
}

{
  const { ui } = loadAdapter();
  const seen = [];
  const raw = { professionId: 'nature.miner', gameId: 'gold-miner', state: 'glimpsed', canAccept: true };
  const derived = await ui.derive({
    clueId: 'CL-gold-miner',
    invitationForClue(id) { seen.push(id); return Promise.resolve(raw); },
    careerView() { return Promise.resolve(null); },
  });
  eq('A03 clueId is still used for the gated invitation reader', seen.join(','), 'CL-gold-miner');
  check('A03 glimpsed invitation is never acceptable', derived.ok === true && derived.invitation.canAccept === false);
  const override = await ui.derive({
    clueId: 'CL-gold-miner',
    invitationForClue() { throw new Error('option invitation must win'); },
    careerView() { return Promise.resolve(null); },
  }, { invitation: { professionId: 'adventure.relicseeker', gameId: 'shadow-leap', state: 'read', canAccept: true } });
  check('A03 option invitation preserves profession/game source',
    override.invitation.professionId === 'adventure.relicseeker' && override.invitation.gameId === 'shadow-leap');
}

/* ------------------------------------------------------------------ *
 * Explicit first work and idempotent acceptance.
 * ------------------------------------------------------------------ */

{
  const { ui, state } = loadAdapter();
  const { ctx, calls, commissionId } = laterContext();
  const opened = ui.open(ctx);
  eq('A03 pending later arrival opens', opened.ok, true);
  await drain();
  check('A03 no accept button on an accepted pending arrival', !buttonOf(state, 'accept-invitation'));
  const start = buttonOf(state, 'start-first-commission');
  check('A03 first work is projected but not started automatically',
    !!start && calls.start.length === 0 && calls.consume.length === 0 && calls.returns.length === 0);
  start?.click();
  await drain();
  check('A03 explicit click starts exactly the authorized work with ensure:false',
    calls.start.length === 1 && calls.start[0].commissionId === commissionId && calls.start[0].ensure === false, calls.start);
  eq('A03 first arrival is consumed after the real start', calls.consume.length, 1);
  eq('A03 starting work does not trigger the dismissal return', calls.returns.length, 0);
  ui.close();
}

{
  const { ui, state } = loadAdapter();
  const { ctx, calls, returnTo } = laterContext({
    invitation: {
      professionId: 'adventure.relicseeker', gameId: 'shadow-leap',
      state: 'read', canAccept: true,
    },
    acceptProfessionInvitation(input) {
      calls.accept.push(input);
      return Promise.resolve({ ok: true, created: false, newlyAccepted: true });
    },
  });
  ui.open(ctx);
  await drain();
  eq('A03 read invitation has no first work before accept', buttonOf(state, 'start-first-commission'), null);
  const accept = buttonOf(state, 'accept-invitation');
  check('A03 read invitation exposes one controlled accept action', !!accept);
  accept?.click();
  await drain();
  eq('A03 accept does not start commission', calls.start.length, 0);
  eq('A03 accept does not return before dismissal', calls.returns.length, 0);
  const defer = buttonOf(state, 'defer-invitation');
  defer?.click();
  await drain();
  check('A03 defer returns the same returnTo object exactly once',
    calls.returns.length === 1 && calls.returns[0] === returnTo, calls.returns);
  eq('A03 defer never accepts', calls.accept.length, 1);
}

{
  const { ui, state } = loadAdapter();
  const { ctx, calls } = laterContext({
    invitation: { professionId: 'adventure.relicseeker', gameId: 'shadow-leap', state: 'read', canAccept: true },
    acceptProfessionInvitation(input) {
      calls.accept.push(input);
      return new Promise((resolve) => { ctx._resolveAccept = () => resolve({ ok: true, created: false, newlyAccepted: true }); });
    },
  });
  ui.open(ctx);
  await drain();
  const accept = buttonOf(state, 'accept-invitation');
  accept?.click();
  accept?.click();
  await drain();
  eq('A03 duplicate accept clicks call the facade once while busy', calls.accept.length, 1);
  ctx._resolveAccept();
  await drain();
  accept?.click();
  await drain();
  eq('A03 repeat accept after success remains a no-op', calls.accept.length, 1);
  eq('A03 repeat accept never starts work', calls.start.length, 0);
  ui.close();
}

{
  const { ui, state } = loadAdapter();
  const { ctx, calls } = laterContext({
    invitation: { professionId: 'adventure.relicseeker', gameId: 'shadow-leap', state: 'read', canAccept: false },
  });
  ui.open(ctx);
  await drain();
  check('A03 unread/unavailable invitation exposes no accept action',
    !buttonOf(state, 'accept-invitation') && calls.accept.length === 0);
  ui.close();
}

/* ------------------------------------------------------------------ *
 * Every dismissal route closes the shell then returns to the original context.
 * ------------------------------------------------------------------ */

const readInvitation = { professionId: 'adventure.relicseeker', gameId: 'shadow-leap', state: 'read', canAccept: true };
const dismissCases = [
  ['defer action', (harness) => buttonOf(harness.state, 'defer-invitation')?.click(), { invitation: readInvitation }],
  ['leave action', (harness) => buttonOf(harness.state, 'leave-arrival')?.click()],
  ['header close', (harness) => harness.state.shells[0].ctx.onClose()],
  ['Escape', (harness) => harness.doc.escape()],
  ['API close', (harness) => harness.ui.close()],
];
for (const [name, dismiss, overrides] of dismissCases) {
  const harness = loadAdapter();
  const { ctx, calls, returnTo } = laterContext(overrides);
  harness.ui.open(ctx);
  await drain();
  dismiss(harness);
  await drain();
  check('A03 ' + name + ' returns the same object once after shell close',
    calls.returns.length === 1 && calls.returns[0] === returnTo && harness.state.shells.every((shell) => shell.closed === true),
    { returns: calls.returns.length, shells: harness.state.shells.map((shell) => shell.closed) });
  harness.ui.close();
  eq('A03 ' + name + ' repeated close is inert', calls.returns.length, 1);
}

{
  const { ui, state } = loadAdapter();
  const { ctx, calls, returnTo } = laterContext({ invitation: readInvitation });
  delete ctx.onReturnTo;
  ctx.api = { onReturnTo(target) { calls.returns.push(target); } };
  ui.open(ctx);
  await drain();
  buttonOf(state, 'defer-invitation')?.click();
  await drain();
  check('A03 api.onReturnTo is the documented fallback',
    calls.returns.length === 1 && calls.returns[0] === returnTo);
}

{
  const { ui, state } = loadAdapter();
  const { ctx, calls } = laterContext();
  ui.open(ctx);
  await drain();
  ui.open({ ...ctx, returnTo: { kind: 'receipt', panel: 'receipt' } });
  await drain();
  eq('A03 internal render replacement does not navigate', calls.returns.length, 0);
  eq('A03 internal render replacement keeps one live shell', state.shells.filter((shell) => !shell.closed).length, 1);
  ui.close();
  eq('A03 explicit close after replacement navigates once', calls.returns.length, 1);
}

/* ------------------------------------------------------------------ *
 * Degradation: no component shell, no harbor, no return callback.
 * ------------------------------------------------------------------ */

{
  const bare = loadAdapter({ withoutComponents: true });
  let threw = null;
  let opened = null;
  try { opened = bare.ui.open({ returnTo: { kind: 'port' } }); } catch (err) { threw = err; }
  eq('A03 missing components returns ui-unavailable', opened && opened.ok, false);
  check('A03 missing components never throws', threw === null, String(threw));
  const missingDocument = loadAdapter({ withoutDocument: true });
  let docError = null;
  let noDoc = null;
  try { noDoc = missingDocument.ui.open({}); } catch (err) { docError = err; }
  eq('A03 missing document returns ui-unavailable', noDoc && noDoc.ok, false);
  check('A03 missing document never throws', docError === null, String(docError));
  const derived = await bare.ui.derive({});
  eq('A03 derive degrades to a structured failure', derived.ok, false);
}

{
  const { ui, state } = loadAdapter({ withoutHarbor: true });
  const { ctx, calls, returnTo } = laterContext();
  let threw = null;
  try { ui.open(ctx); await drain(); } catch (err) { threw = err; }
  check('A03 missing harbor degrades without throwing', threw === null, String(threw));
  check('A03 missing harbor still renders an actionable fallback',
    state.renders.some((render) => render.state === 'error' || render.state === 'normal'));
  ui.close();
  check('A03 fallback close still returns once',
    calls.returns.length === 1 && calls.returns[0] === returnTo);
}

if (failures.length) {
  console.error('FAILED ' + failures.length + ': ' + failures.join('; '));
  process.exit(1);
}
console.log('A03 invitation return checks passed: ' + pass + '/' + pass);
