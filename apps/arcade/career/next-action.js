/*!
 * StudioKit Arcade Life — 玩家可见下一步行动（0.24.5 B00 / W5）
 *
 * 纯 UMD：浏览器挂 window.ArcadeCareer.nextAction（另镜像
 * window.ArcadeCareerNextAction），Node 中 module.exports 返回同一 API。
 * 无 DOM / 存储 / 网络 / 时钟 / 随机数 / 写入；只读消费调用方注入的投影与模块。
 * 本模块只选择并返回新对象，不签发票据、不推进委托、不提交章节、不结算终局、
 * 不发放任何奖励，也不修改旧 story.nextAction。
 *
 * resolve(input) 的权威输入：
 *   kind: 目标 kind（可省略；省略时由真实 projection / 唯一事实推导）
 *   careerId, mode, state/professionState, catalog, availableIds, continuations/runs,
 *   clearedIds, deferredIds, receipts/receiptIds, objectiveMet,
 *   commissionId, runId, ticketId, ticket, chapterId, clueId, professionId, gameId,
 *   approach, confirmed, chapterPlan, endingRoute, projection, returnTo
 *   modules: {actionIntent, actionResolver, routePlanner, endingReducer}
 * 浏览器未注入 modules 时，只读查找 ArcadeCareer 上的同名模块；模块缺失即
 * no-action，绝不用本地重新实现核心 gate 来“补一个按钮”。
 *
 * 输出 kind 固定为十项判别联合；每个动作带 requiredIds（字段名数组）、实际 id、
 * 玩家可见 label / deferLabel 与 recovery。所有错误路径都是可恢复 no-action。
 * returnTo 只作为导航元数据读取，不作为任何业务授权依据。
 */
(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && module && module.exports) {
    module.exports = factory();
    return;
  }
  var api = factory();
  root.ArcadeCareer = root.ArcadeCareer || {};
  root.ArcadeCareerNextAction = api;
  if (root.ArcadeCareer.nextAction !== api) {
    try { root.ArcadeCareer.nextAction = api; } catch (err) { /* 只读宿主：忽略 */ }
  }
})(typeof window !== 'undefined' ? window : globalThis, function nextActionFactory() {
  'use strict';

  var KINDS = Object.freeze([
    'commission-start',
    'commission-resume',
    'commission-submit',
    'chapter-submit',
    'assistance',
    'ending-start',
    'ending-resume',
    'receipt',
    'introduction',
    'no-action',
  ]);
  var KIND_SET = Object.freeze(KINDS.reduce(function (set, kind) {
    set[kind] = true;
    return set;
  }, Object.create(null)));
  var ID_RE = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;
  var MODE_RE = /^[a-z][a-z0-9-]{0,31}$/;
  var APPROACHES = Object.freeze(['combat', 'research', 'rescue']);
  var C4_FLAG = 'C4.city_power_restored';
  var ENDING_PREFIX = 'ending.';
  var LIVE_STATUSES = Object.freeze(['issued', 'active', 'ready-to-submit']);
  var TERMINAL_STATUSES = Object.freeze(['submitted', 'claimed', 'settled', 'completed']);

  var REQUEST_MAP = Object.freeze({
    'auto': 'auto',
    'commission': 'commission-auto',
    'commission-start': 'commission-start',
    'commission-resume': 'commission-resume',
    'commission-submit': 'commission-submit',
    'start-commission': 'commission-auto',
    'resume-commission': 'commission-auto',
    'submit-commission': 'commission-auto',
    'chapter-submit': 'chapter-submit',
    'assistance': 'assistance',
    'ending': 'ending-auto',
    'ending-start': 'ending-auto',
    'ending-resume': 'ending-auto',
    'start-ending': 'ending-auto',
    'resume-ending': 'ending-auto',
    'receipt': 'receipt',
    'view-receipt': 'receipt',
    'introduction': 'introduction',
    'open-invitation': 'introduction',
    'no-action': 'no-action',
    'return-to': 'return-requested',
    'return': 'return-requested',
    'dismiss': 'return-requested',
  });

  var COMMISSION_TARGET = Object.freeze({
    'start-commission': 'commission-start',
    'resume-commission': 'commission-resume',
    'submit-commission': 'commission-submit',
    'view-receipt': 'receipt',
  });
  var OLD_KIND = Object.freeze({
    'commission-start': 'start-commission',
    'commission-resume': 'resume-commission',
    'commission-submit': 'submit-commission',
  });

  var FORBIDDEN_EFFECTS = Object.freeze([
    'grantsReward', 'setsEndingFlag', 'writes', 'acceptsProfession', 'switchesProfession',
  ]);

  function isObject(value) {
    return !!value && typeof value === 'object' && !Array.isArray(value);
  }

  function validId(value) {
    return typeof value === 'string' && ID_RE.test(value);
  }

  function get(value, key) {
    try {
      if (!value || (typeof value !== 'object' && typeof value !== 'function')) return undefined;
      return value[key];
    } catch (err) {
      return undefined;
    }
  }

  function shallow(value) {
    if (!isObject(value)) return null;
    var out = {};
    Object.keys(value).forEach(function (key) {
      out[key] = get(value, key);
    });
    return out;
  }

  function firstDefined() {
    for (var i = 0; i < arguments.length; i += 1) {
      if (arguments[i] !== undefined && arguments[i] !== null) return arguments[i];
    }
    return null;
  }

  function text(value, fallback) {
    return typeof value === 'string' && value.trim() ? value.trim().slice(0, 240) : fallback;
  }

  function tokenList(value) {
    var out = [];
    if (Array.isArray(value)) {
      value.forEach(function (item) {
        if (typeof item === 'string' && item && out.indexOf(item) < 0) out.push(item);
      });
    } else if (value instanceof Set) {
      value.forEach(function (item) {
        if (typeof item === 'string' && item && out.indexOf(item) < 0) out.push(item);
      });
    } else if (isObject(value)) {
      Object.keys(value).forEach(function (key) {
        if (value[key] === true && out.indexOf(key) < 0) out.push(key);
      });
    }
    return out;
  }

  function idList(value, extra) {
    var list = tokenList(value).filter(validId);
    tokenList(extra).forEach(function (item) {
      if (validId(item) && list.indexOf(item) < 0) list.push(item);
    });
    return list;
  }

  function findRow(rows, predicate) {
    if (!Array.isArray(rows)) return null;
    var found = [];
    rows.forEach(function (row) {
      try {
        if (isObject(row) && predicate(row)) found.push(row);
      } catch (err) { /* 坏行只忽略 */ }
    });
    return found.length === 1 ? found[0] : null;
  }

  function copyCost(value) {
    if (!isObject(value)) return null;
    var out = {};
    if (Number.isFinite(Number(value.credits))) out.credits = Math.max(0, Math.floor(Number(value.credits)));
    if (isObject(value.items)) {
      var items = {};
      Object.keys(value.items).forEach(function (key) {
        var count = Number(value.items[key]);
        if (validId(key) && Number.isFinite(count) && count > 0) items[key] = Math.floor(count);
      });
      out.items = items;
    }
    return Object.keys(out).length ? out : null;
  }

  function recoveryFor(reason, fallback) {
    var code = typeof reason === 'string' ? reason : '';
    if (code.indexOf('ticket') >= 0 || code.indexOf('continuation') >= 0 || code === 'invalid-input') {
      return { action: 'refresh', label: '重新核对进度后再试', reason: code };
    }
    if (code.indexOf('discovered') >= 0 || code === 'not-read' || code === 'no-identity') {
      return { action: 'read-letter', label: '先读那封来信', reason: code };
    }
    if (code.indexOf('accepted') >= 0 || code === 'archived') {
      return { action: 'read-letter', label: '先了结眼前的邀请', reason: code };
    }
    if (code.indexOf('chapter') >= 0 || code.indexOf('prerequisite') >= 0 || code === 'locked') {
      return { action: 'resolve-prerequisites', label: '先补齐眼前的事', reason: code };
    }
    if (code.indexOf('return') >= 0 || code === 'confirmation-required') {
      return { action: 'return', label: '先返回原处', reason: code };
    }
    if (code.indexOf('receipt') >= 0) {
      return { action: 'refresh', label: '重新查看收据', reason: code };
    }
    return { action: fallback || 'refresh', label: '稍后再看', reason: code };
  }

  function makeAction(kind, ids, extra) {
    var out = {
      kind: kind,
      requiredIds: Object.freeze((extra && Array.isArray(extra.requiredIds) ? extra.requiredIds : []).slice()),
      label: '',
      deferLabel: '',
      recovery: null,
    };
    if (extra) {
      Object.keys(extra).forEach(function (key) {
        if (key === 'requiredIds') return;
        if (extra[key] !== undefined) out[key] = extra[key];
      });
    }
    for (var i = 0; i < out.requiredIds.length; i += 1) {
      if (!validId(out[out.requiredIds[i]])) {
        return makeAction('no-action', [], {
          label: '暂时没有可做的事',
          deferLabel: '稍后再看',
          recovery: recoveryFor('missing-' + out.requiredIds[i]),
          reason: 'missing-' + out.requiredIds[i],
        });
      }
    }
    out.label = text(out.label, '继续眼前的事');
    out.deferLabel = text(out.deferLabel, '暂时搁置');
    if (!out.recovery) out.recovery = { action: 'defer', label: out.deferLabel, reason: null };
    return out;
  }

  function fail(reason, extra) {
    var out = {
      kind: 'no-action',
      requiredIds: Object.freeze([]),
      label: '暂时没有可做的事',
      deferLabel: '稍后再看',
      reason: text(reason, 'no-action'),
      recovery: recoveryFor(reason, (extra && extra.recoveryAction) || undefined),
    };
    if (extra) {
      Object.keys(extra).forEach(function (key) {
        if (['kind', 'requiredIds', 'label', 'deferLabel', 'reason', 'recovery', 'recoveryAction'].indexOf(key) >= 0) return;
        if (extra[key] !== undefined) out[key] = extra[key];
      });
    }
    return out;
  }

  function moduleOf(modules, career, key, aliases) {
    var direct = get(modules, key);
    if (direct && typeof direct === 'object') return direct;
    var names = [key].concat(aliases || []);
    for (var i = 0; i < names.length; i += 1) {
      var globalModule = get(career, names[i]);
      if (globalModule && typeof globalModule === 'object') return globalModule;
    }
    return null;
  }

  function normalizeInput(input) {
    var source = isObject(input) ? input : {};
    var context = isObject(get(source, 'context')) ? get(source, 'context') : {};
    var projection = isObject(get(source, 'projection')) ? get(source, 'projection') : {};
    var fields = [
      'kind', 'careerId', 'commissionId', 'runId', 'ticketId', 'ticket', 'chapterId',
      'clueId', 'professionId', 'gameId', 'approach', 'confirmed', 'mode', 'surface',
      'state', 'professionState', 'catalog', 'availableIds', 'continuations', 'runs',
      'clearedIds', 'deferredIds', 'failedIds', 'receiptIds', 'receiptRunIds',
      'receipts', 'receipt', 'objectiveMet', 'chapterPlan', 'endingRoute',
      'wallet', 'quests', 'claims', 'evidence', 'storyEvidence',
      'acceptedProfessionIds', 'discoveredProfessionIds', 'activeProfessionId', 'available',
      'firstArrival', 'projection', 'context', 'modules', 'returnTo', 'flags',
      'worldFlags', 'now', 'cancel', 'dismissed', 'returnRequested', 'defer',
      'resumeDeferred', 'intent', 'request', 'nextAction',
    ];
    var options = {};
    fields.forEach(function (key) {
      var value = firstDefined(get(source, key), get(context, key), get(projection, key));
      if (value !== undefined && value !== null) options[key] = value;
    });
    for (var flag of ['cancel', 'dismissed', 'returnRequested']) {
      if (get(source, flag) === true || get(context, flag) === true) options[flag] = true;
    }
    var story = isObject(get(projection, 'story')) ? get(projection, 'story') : {};
    options.projectionStory = story;
    options.projection = projection;
    options.context = context;
    options.modules = isObject(get(source, 'modules')) ? get(source, 'modules') : null;
    return options;
  }

  function requestKindOf(options) {
    var story = options.projectionStory || {};
    var previous = isObject(story.nextAction) ? get(story.nextAction, 'kind') : undefined;
    var raw = firstDefined(
      options.kind,
      get(isObject(options.intent) ? options.intent : null, 'kind'),
      get(isObject(options.request) ? options.request : null, 'kind'),
      get(isObject(options.nextAction) ? options.nextAction : null, 'kind'),
      previous
    );
    if (typeof raw !== 'string' || !raw) return options.kind === undefined && previous === undefined ? 'auto' : null;
    return Object.prototype.hasOwnProperty.call(REQUEST_MAP, raw) ? REQUEST_MAP[raw] : null;
  }

  function normalizeContinuations(options, careerId) {
    var raw = firstDefined(options.continuations, get(options.context, 'continuations'));
    if (Array.isArray(raw)) return { ok: true, careerId: careerId || null, runs: raw.slice() };
    if (isObject(raw)) {
      if (raw.ok === false) return { ok: false, reason: text(raw.reason, 'continuations-unavailable'), careerId: get(raw, 'careerId') || null, runs: [] };
      if (Array.isArray(raw.runs)) return { ok: true, careerId: validId(get(raw, 'careerId')) ? get(raw, 'careerId') : (careerId || null), runs: raw.runs.slice() };
    }
    var runs = firstDefined(options.runs, get(options.context, 'history'), get(options.context, 'activeRuns'));
    if (Array.isArray(runs)) return { ok: true, careerId: careerId || null, runs: runs.slice() };
    return { ok: false, reason: 'continuations-unavailable', careerId: careerId || null, runs: [] };
  }

  function buildContext(options, careerId) {
    var continuations = normalizeContinuations(options, careerId);
    var state = firstDefined(options.state, options.professionState, get(options.context, 'state'));
    var catalog = firstDefined(options.catalog, get(options.context, 'catalog'));
    var receipts = firstDefined(options.receipts, options.receipt, get(options.context, 'receipts'), get(options.context, 'receipt'));
    if (receipts !== null && !Array.isArray(receipts) && !isObject(receipts)) receipts = null;
    var receiptIds = idList(firstDefined(options.receiptIds, get(options.context, 'receiptIds')), options.receiptRunIds);
    var archived = options.context && (get(options.context, 'archived') === true || get(options.context, 'careerArchived') === true)
      || isObject(state) && (get(state, 'archived') === true || !!get(state, 'careerArchive'));
    return {
      careerId: careerId,
      state: isObject(state) ? state : null,
      catalog: isObject(catalog) ? catalog : null,
      availableIds: idList(firstDefined(options.availableIds, get(options.context, 'availableIds'))),
      continuations: continuations,
      clearedIds: idList(firstDefined(options.clearedIds, get(options.context, 'clearedCommissions'))),
      failedIds: idList(firstDefined(options.failedIds, get(options.context, 'failedIds'))),
      deferredIds: idList(firstDefined(options.deferredIds, get(options.context, 'deferredIds'))),
      receiptIds: receiptIds,
      receipts: receipts,
      objectiveMet: options.objectiveMet === true || get(options.context, 'objectiveMet') === true,
      surface: text(options.surface, 'work'),
      archived: archived === true,
      now: options.now,
      mode: text(options.mode, 'commission'),
      flags: tokenList(firstDefined(options.flags, options.worldFlags, get(options.context, 'worldFlags'))),
    };
  }

  function resolverInput(options, ctx, commissionId) {
    var input = {
      commissionId: commissionId,
      mode: ctx.mode,
      careerId: ctx.careerId,
      catalog: ctx.catalog,
      availableIds: ctx.availableIds.slice(),
      continuations: ctx.continuations,
      clearedIds: ctx.clearedIds.slice(),
      failedIds: ctx.failedIds.slice(),
      deferredIds: ctx.deferredIds.slice(),
      receiptIds: ctx.receiptIds.slice(),
      professionState: ctx.state,
      objectiveMet: ctx.objectiveMet,
      resumeDeferred: options.resumeDeferred === true,
    };
    if (options.ticket !== undefined && options.ticket !== null) input.ticket = shallow(options.ticket);
    if (validId(options.ticketId)) input.ticketId = options.ticketId;
    if (validId(options.runId)) input.runId = options.runId;
    if (validId(options.gameId)) input.gameId = options.gameId;
    if (validId(options.professionId)) input.professionId = options.professionId;
    return input;
  }

  function authorizationContext(ctx) {
    return {
      careerId: ctx.careerId,
      state: ctx.state,
      catalog: ctx.catalog,
      availableIds: ctx.availableIds.slice(),
      continuations: ctx.continuations,
      receipts: ctx.receipts,
      receiptIds: ctx.receiptIds.slice(),
      surface: ctx.surface,
      now: ctx.now,
      archived: ctx.archived,
    };
  }

  function commissionTitle(catalog, commissionId) {
    var rows = isObject(catalog) ? catalog.commissions : null;
    var commission = findRow(Array.isArray(rows) ? rows : [], function (row) {
      return get(row, 'commissionId') === commissionId;
    });
    return text(commission && get(commission, 'title'), commissionId);
  }

  function resolveCommission(options, ctx, modules, requested) {
    var resolver = modules.resolver;
    var intent = modules.intent;
    if (!resolver || typeof resolver.chooseAction !== 'function' || typeof resolver.commissionStatus !== 'function') {
      return fail('resolver-unavailable');
    }
    if (!intent || typeof intent.normalize !== 'function' || typeof intent.authorize !== 'function') {
      return fail('intent-unavailable');
    }
    if (!validId(ctx.careerId)) return fail('no-career');
    if (ctx.mode !== 'commission') return fail('mode-not-commission');
    if (ctx.archived) return fail('archived');
    if (requested === 'commission-submit') {
      var submittedTicket = validId(options.ticketId) ? options.ticketId : get(options.ticket, 'ticketId');
      var submittedRun = validId(options.runId) ? options.runId : get(options.ticket, 'runId');
      if (!validId(submittedTicket) || !validId(submittedRun)) return fail('missing-ticket-id');
    }
    if (requested === 'commission-resume' && !validId(options.runId) && !validId(get(options.ticket, 'runId'))) {
      return fail('missing-run-id');
    }

    var scoped = resolverInput(options, ctx, validId(options.commissionId) ? options.commissionId : undefined);
    var chosen;
    try { chosen = resolver.chooseAction(scoped); } catch (err) { return fail('invalid-input'); }
    if (!isObject(chosen) || chosen.kind === 'no-action' || chosen.kind === 'return-to') {
      return fail(text(get(chosen, 'reason'), 'no-action'));
    }
    var commissionId = validId(get(chosen, 'commissionId')) ? get(chosen, 'commissionId') : null;
    if (!commissionId) return fail('missing-commission-id');
    var target = get(COMMISSION_TARGET, chosen.kind);
    if (!target) return fail('unknown-kind');
    if (target === 'receipt' && requested !== 'commission-auto') return fail('action-mismatch', { recoveryAction: 'return' });

    var status;
    try { status = resolver.commissionStatus(Object.assign({}, scoped, { commissionId: commissionId })); } catch (err) { return fail('invalid-input'); }
    var statusName = get(status, 'status');
    var expected = statusName === 'available' ? 'start-commission'
      : statusName === 'ready-to-submit' ? 'submit-commission'
        : LIVE_STATUSES.indexOf(statusName) >= 0 ? 'resume-commission'
          : statusName === 'submitted' ? 'view-receipt' : null;
    if (!expected) return fail(text(get(status, 'reason'), statusName || 'invalid-status'));
    if (expected !== chosen.kind) return fail('action-mismatch');

    var run = isObject(get(status, 'run')) ? get(status, 'run') : null;
    var runId = validId(get(chosen, 'runId')) ? get(chosen, 'runId') : (run && validId(get(run, 'runId')) ? get(run, 'runId') : null);
    var ticketId = validId(get(chosen, 'ticketId')) ? get(chosen, 'ticketId') : (run && validId(get(run, 'ticketId')) ? get(run, 'ticketId') : null);
    if (requested === 'commission-submit' && expected !== 'submit-commission') {
      return fail(runId && ticketId ? 'action-mismatch' : 'missing-ticket-id');
    }
    if (requested === 'commission-resume' && expected === 'start-commission') return fail('missing-run-id');
    if (target === 'commission-resume' && !validId(runId)) return fail('missing-run-id');
    if (target === 'commission-submit' && (!validId(runId) || !validId(ticketId))) return fail('missing-ticket-id');
    if (target === 'receipt' && !validId(runId)) return fail('missing-run-id');

    var oldKind = target === 'receipt' ? 'view-receipt' : get(OLD_KIND, target);
    var authorizeInput = {
      kind: oldKind,
      careerId: ctx.careerId,
      commissionId: commissionId,
      returnTo: null,
    };
    if (validId(runId)) authorizeInput.runId = runId;
    if (validId(ticketId)) authorizeInput.ticketId = ticketId;
    if (validId(options.gameId)) authorizeInput.gameId = options.gameId;
    if (validId(options.professionId)) authorizeInput.professionId = options.professionId;
    var normalized = intent.normalize(authorizeInput);
    if (!normalized || normalized.ok !== true) return fail(text(get(normalized, 'reason'), 'invalid-input'));
    var authorized;
    try { authorized = intent.authorize(normalized.intent, authorizationContext(ctx)); } catch (err) { return fail('invalid-input'); }
    if (!authorized || authorized.ok !== true || authorized.allowed !== true) {
      return fail(text(get(authorized, 'reason'), 'unauthorized'));
    }
    var granted = isObject(get(authorized, 'intent')) ? get(authorized, 'intent') : normalized.intent;
    var gameId = validId(get(granted, 'gameId')) ? get(granted, 'gameId') : null;
    var professionId = validId(get(granted, 'professionId')) ? get(granted, 'professionId') : null;

    if (target === 'receipt') {
      return makeAction('receipt', ['runId'], {
        requiredIds: ['runId'],
        runId: runId,
        ticketId: ticketId,
        commissionId: commissionId,
        gameId: gameId,
        professionId: professionId,
        label: '看看「' + commissionTitle(ctx.catalog, commissionId) + '」的收据',
        deferLabel: '稍后再看收据',
        recovery: { action: 'return', label: '先回到港口', reason: null },
      });
    }
    var title = commissionTitle(ctx.catalog, commissionId);
    var copy = target === 'commission-start'
      ? {
        requiredIds: ['commissionId'],
        commissionId: commissionId,
        gameId: gameId,
        professionId: professionId,
        label: '接下「' + title + '」',
        deferLabel: '暂缓这单',
      }
      : target === 'commission-resume'
        ? {
          requiredIds: ['runId'],
          commissionId: commissionId,
          runId: runId,
          ticketId: ticketId,
          gameId: gameId,
          professionId: professionId,
          label: '继续「' + title + '」',
          deferLabel: '稍后再继续',
        }
        : {
          requiredIds: ['commissionId', 'runId', 'ticketId'],
          commissionId: commissionId,
          runId: runId,
          ticketId: ticketId,
          gameId: gameId,
          professionId: professionId,
          label: '提交「' + title + '」',
          deferLabel: '稍后再提交',
        };
    return makeAction(target, [], Object.assign(copy, {
      mode: 'commission',
      recovery: { action: 'defer', label: copy.deferLabel, reason: null },
    }));
  }

  function findReceiptRow(ctx, runId) {
    if (!ctx.receipts) return null;
    var rows = Array.isArray(ctx.receipts) ? ctx.receipts
      : Array.isArray(get(ctx.receipts, 'receipts')) ? get(ctx.receipts, 'receipts')
        : isObject(get(ctx.receipts, 'byRun')) ? Object.keys(get(ctx.receipts, 'byRun')).map(function (key) { return get(ctx.receipts.byRun, key); })
          : [ctx.receipts];
    return findRow(rows, function (row) {
      return (get(row, 'runId') === runId || get(row, 'receiptId') === runId);
    });
  }

  function resolveReceipt(options, ctx, modules) {
    var intent = modules.intent;
    if (!intent || typeof intent.normalize !== 'function' || typeof intent.authorize !== 'function') return fail('intent-unavailable');
    if (!validId(ctx.careerId)) return fail('no-career');
    var runId = validId(options.runId) ? options.runId : null;
    var commissionId = validId(options.commissionId) ? options.commissionId : null;
    var ticketId = validId(options.ticketId) ? options.ticketId : null;
    if (!runId && ctx.receipts) {
      var rows = Array.isArray(ctx.receipts) ? ctx.receipts
        : Array.isArray(get(ctx.receipts, 'receipts')) ? get(ctx.receipts, 'receipts') : [];
      var match = findRow(rows, function (row) {
        return (!commissionId || get(row, 'commissionId') === commissionId)
          && (!ticketId || get(row, 'ticketId') === ticketId);
      });
      if (match) {
        runId = validId(get(match, 'runId')) ? get(match, 'runId') : (validId(get(match, 'receiptId')) ? get(match, 'receiptId') : null);
        commissionId = commissionId || (validId(get(match, 'commissionId')) ? get(match, 'commissionId') : null);
        ticketId = ticketId || (validId(get(match, 'ticketId')) ? get(match, 'ticketId') : null);
      }
    }
    if (!validId(runId)) return fail('missing-run-id');
    var candidate = { kind: 'view-receipt', runId: runId, careerId: ctx.careerId };
    if (validId(commissionId)) candidate.commissionId = commissionId;
    if (validId(ticketId)) candidate.ticketId = ticketId;
    var normalized = intent.normalize(candidate);
    if (!normalized || normalized.ok !== true) return fail(text(get(normalized, 'reason'), 'invalid-input'));
    var authorized;
    try { authorized = intent.authorize(normalized.intent, authorizationContext(ctx)); } catch (err) { return fail('invalid-input'); }
    if (!authorized || authorized.ok !== true || authorized.allowed !== true) return fail(text(get(authorized, 'reason'), 'unknown-receipt'));
    var row = findReceiptRow(ctx, runId);
    if (row) {
      commissionId = commissionId || (validId(get(row, 'commissionId')) ? get(row, 'commissionId') : null);
      ticketId = ticketId || (validId(get(row, 'ticketId')) ? get(row, 'ticketId') : null);
    }
    return makeAction('receipt', [], {
      requiredIds: ['runId'],
      runId: runId,
      ticketId: ticketId,
      commissionId: commissionId,
      label: '看看这一趟的收据',
      deferLabel: '稍后再看收据',
      recovery: { action: 'return', label: '先回到港口', reason: null },
    });
  }

  function findClue(catalog, clueId) {
    var rows = isObject(catalog) ? catalog.clues : null;
    return findRow(Array.isArray(rows) ? rows : [], function (row) { return get(row, 'clueId') === clueId; });
  }

  function resolveIntroduction(options, ctx, modules) {
    var intent = modules.intent;
    if (!intent || typeof intent.normalize !== 'function' || typeof intent.authorize !== 'function') return fail('intent-unavailable');
    if (!validId(options.clueId)) return fail('missing-clue-id');
    if (!validId(options.professionId)) return fail('missing-profession-id');
    var candidate = {
      kind: 'open-invitation',
      clueId: options.clueId,
      professionId: options.professionId,
    };
    if (validId(options.gameId)) candidate.gameId = options.gameId;
    var normalized = intent.normalize(candidate);
    if (!normalized || normalized.ok !== true) return fail(text(get(normalized, 'reason'), 'invalid-input'));
    var authorized;
    try { authorized = intent.authorize(normalized.intent, authorizationContext(ctx)); } catch (err) { return fail('invalid-input'); }
    if (!authorized || authorized.ok !== true || authorized.allowed !== true) return fail(text(get(authorized, 'reason'), 'not-discovered'));
    var granted = isObject(get(authorized, 'intent')) ? get(authorized, 'intent') : candidate;
    var clue = findClue(ctx.catalog, options.clueId);
    var letter = isObject(get(clue, 'letter')) ? get(clue, 'letter') : {};
    var label = text(get(letter, 'actionLabel'), null)
      || text(get(clue, 'title'), null)
      ? '看看「' + text(get(letter, 'actionLabel'), text(get(clue, 'title'), options.clueId)) + '」'
      : '读一读那封来信';
    return makeAction('introduction', [], {
      requiredIds: ['clueId', 'professionId'],
      clueId: options.clueId,
      professionId: options.professionId,
      gameId: validId(get(granted, 'gameId')) ? get(granted, 'gameId') : null,
      label: label,
      deferLabel: '暂缓这封邀请',
      recovery: { action: 'defer', label: '暂缓这封邀请', reason: null },
    });
  }

  function normalizedKind(value) {
    if (typeof value !== 'string') return null;
    var kind = value.replace(/_/g, '-');
    return KIND_SET[kind] ? kind : null;
  }

  function callChapterPlan(options, modules) {
    var direct = options.chapterPlan;
    if (isObject(direct)) return direct;
    var planner = modules.routePlanner;
    if (!planner || typeof planner.chapterPlan !== 'function') return null;
    var state = isObject(get(options, 'state')) ? options.state : null;
    var progress = state && isObject(get(state, 'professionProgress')) ? state.professionProgress : null;
    var accepted = idList(options.acceptedProfessionIds);
    var discovered = idList(options.discoveredProfessionIds);
    if (progress && !accepted.length && !discovered.length) {
      Object.keys(progress).forEach(function (professionId) {
        var row = isObject(get(progress, professionId)) ? get(progress, professionId) : {};
        var stateName = text(get(row, 'state'), 'undiscovered');
        if (['accepted', 'developed', 'completed'].indexOf(stateName) >= 0) accepted.push(professionId);
        if (['glimpsed', 'read', 'accepted', 'developed', 'completed'].indexOf(stateName) >= 0) discovered.push(professionId);
      });
    }
    var input = Object.assign({}, options, {
      chapterId: validId(options.chapterId) ? options.chapterId : null,
      flags: ctxFlags(options),
      evidence: idList(firstDefined(options.evidence, options.storyEvidence, get(options.context, 'storyEvidence'))),
      available: idList(firstDefined(options.available, options.availableIds, get(options.context, 'availableIds'))),
      acceptedProfessionIds: accepted,
      discoveredProfessionIds: discovered,
      activeProfessionId: validId(options.activeProfessionId) ? options.activeProfessionId : (validId(get(state, 'activeProfessionId')) ? get(state, 'activeProfessionId') : null),
      wallet: firstDefined(options.wallet, get(options.context, 'wallet')),
      quests: firstDefined(options.quests, get(options.context, 'quests')),
      claims: firstDefined(options.claims, get(options.context, 'claims')),
      runs: ctxContinuationRuns(options),
      catalog: ctxCatalog(options),
    });
    var result;
    try { result = planner.chapterPlan(input); } catch (err) { return null; }
    if (!isObject(result) || typeof get(result, 'then') === 'function') return null;
    return result;
  }

  function ctxFlags(options) {
    return tokenList(firstDefined(options.flags, options.worldFlags, get(options.context, 'worldFlags')));
  }

  function ctxContinuationRuns(options) {
    var source = firstDefined(options.continuations, get(options.context, 'continuations'));
    if (Array.isArray(source)) return source.slice();
    if (isObject(source) && Array.isArray(source.runs)) return source.runs.slice();
    return firstDefined(options.runs, get(options.context, 'history'), get(options.context, 'activeRuns'), []);
  }

  function ctxCatalog(options) {
    return firstDefined(options.catalog, get(options.context, 'catalog'));
  }

  function planRecommendation(plan, wanted) {
    if (!isObject(plan)) return null;
    if (get(plan, 'ok') !== true) return null;
    if (get(plan, 'readOnly') === false) return null;
    var rec = isObject(get(plan, 'recommendedAction')) ? get(plan, 'recommendedAction') : null;
    if (!rec) return null;
    var kind = normalizedKind(get(rec, 'kind'));
    if (!kind || kind === 'no-action') return null;
    if (wanted && kind !== wanted) return null;
    return rec;
  }

  function identityAllowed(options, ctx, modules) {
    var intent = modules.intent;
    if (!intent || typeof intent.normalize !== 'function' || typeof intent.authorize !== 'function') return fail('intent-unavailable');
    var normalized = intent.normalize({ kind: 'open-chapter' });
    if (!normalized || normalized.ok !== true) return fail('invalid-input');
    var authorized;
    try { authorized = intent.authorize(normalized.intent, authorizationContext(ctx)); } catch (err) { return fail('invalid-input'); }
    if (!authorized || authorized.ok !== true || authorized.allowed !== true) return fail(text(get(authorized, 'reason'), 'no-identity'));
    return null;
  }

  function resolveChapter(options, ctx, modules, kind) {
    if (!validId(options.chapterId)) return fail('missing-chapter-id');
    var plan = callChapterPlan(options, modules);
    if (!isObject(plan)) return fail('chapter-plan-unavailable');
    if (validId(get(plan, 'chapterId')) && get(plan, 'chapterId') !== options.chapterId) return fail('chapter-mismatch');
    var conditions = isObject(get(plan, 'submitConditions')) ? get(plan, 'submitConditions') : {};
    var rec = planRecommendation(plan, kind === 'assistance' ? 'assistance' : null);
    if (kind === 'chapter-submit' && !rec) return fail('chapter-not-ready');
    if (kind === 'chapter-submit' && rec && ['chapter-submit', 'assistance'].indexOf(normalizedKind(get(rec, 'kind'))) < 0) {
      return fail('chapter-not-ready');
    }
    var denied = identityAllowed(options, ctx, modules);
    if (denied) return denied;

    if (kind === 'chapter-submit' && rec && normalizedKind(get(rec, 'kind')) === 'chapter-submit') {
      var ready = get(conditions, 'ready') === true;
      if (!ready || get(plan, 'complete') === true) return fail('chapter-not-ready');
      if (!rec) return fail('chapter-not-ready');
      var required = idList(get(rec, 'requiredIds'), ['chapterId']);
      if (required.indexOf('chapterId') < 0) required.unshift('chapterId');
      var extra = {
        requiredIds: required,
        chapterId: options.chapterId,
        label: text(get(rec, 'label'), '提交这一段'),
        deferLabel: text(get(rec, 'deferLabel'), '稍后再提交'),
        reason: get(rec, 'reason') || undefined,
      };
      if (validId(get(rec, 'routeId'))) extra.routeId = get(rec, 'routeId');
      if (isObject(get(rec, 'recovery'))) extra.recovery = get(rec, 'recovery');
      return makeAction('chapter-submit', [], extra);
    }

    if (!rec) return fail('assistance-unavailable');
    if (get(rec, 'requiresSpecificProfession') === true) return fail('requires-specific-profession');
    var fields = idList(get(rec, 'requiredIds'), ['chapterId']);
    if (fields.indexOf('chapterId') < 0) fields.unshift('chapterId');
    var assistance = {
      requiredIds: fields,
      chapterId: options.chapterId,
      mechanism: text(get(rec, 'mechanism'), 'errand'),
      label: text(get(rec, 'label'), '请港里搭把手'),
      deferLabel: text(get(rec, 'deferLabel'), '暂时不办'),
      reason: get(rec, 'reason') || undefined,
    };
    ['commissionId', 'offerId', 'shipId', 'itemId', 'professionId', 'clueId'].forEach(function (key) {
      if (validId(get(rec, key))) assistance[key] = get(rec, key);
    });
    var itemIds = tokenList(firstDefined(get(rec, 'itemIds'), get(rec, 'itemId'))).filter(validId);
    if (fields.indexOf('itemIds') >= 0 || fields.indexOf('itemId') >= 0) {
      if (!itemIds.length) return fail('missing-item-id');
      assistance.itemIds = itemIds.slice();
    }
    var hasActionId = ['commissionId', 'offerId', 'shipId', 'itemIds', 'itemId', 'professionId', 'clueId'].some(function (key) {
      return fields.indexOf(key) >= 0 && (Array.isArray(assistance[key]) ? assistance[key].length > 0 : validId(assistance[key]));
    });
    if (!hasActionId) return fail('missing-assistance-id');
    if (rec.actionable === false || rec.affordable === false) return fail('assistance-not-actionable');
    var cost = copyCost(get(rec, 'cost'));
    if (cost) assistance.cost = cost;
    if (isObject(get(rec, 'recovery'))) assistance.recovery = get(rec, 'recovery');

    if (validId(assistance.commissionId)) {
      var commissionCtx = Object.assign({}, ctx, {
        availableIds: idList(ctx.availableIds, [assistance.commissionId]),
      });
      var authority = resolveCommission(Object.assign({}, options, {
        commissionId: assistance.commissionId,
      }), commissionCtx, modules, 'commission-auto');
      if (authority.kind === 'no-action') return authority;
      ['commissionId', 'runId', 'ticketId', 'gameId', 'professionId'].forEach(function (key) {
        if (validId(authority[key])) assistance[key] = authority[key];
      });
    }
    return makeAction('assistance', [], assistance);
  }

  function callEndingRoute(options, modules) {
    var direct = options.endingRoute;
    if (isObject(direct)) return direct;
    var reducer = modules.endingReducer;
    if (!reducer || typeof reducer.endingRoute !== 'function') return null;
    var input = Object.assign({}, options, {
      approach: validId(options.approach) ? options.approach : null,
      confirmed: options.confirmed === true,
    });
    var result;
    try { result = reducer.endingRoute(input); } catch (err) { return null; }
    if (!isObject(result) || typeof get(result, 'then') === 'function') return null;
    return result;
  }

  function endingActionOf(route) {
    var action = isObject(get(route, 'action')) ? get(route, 'action') : null;
    if (!action) {
      var state = text(get(route, 'state'), '');
      if (state === 'active') return { kind: 'ending-resume', ids: route };
      if (state === 'complete') return { kind: 'receipt', ids: route };
      if (get(route, 'available') === true) return { kind: 'ending-start', ids: route };
      return { kind: 'no-action', reason: text(get(route, 'reason'), 'ending-unavailable') };
    }
    var kind = normalizedKind(get(action, 'kind'));
    /* reducer 的 ending-submit 是终局 run 已达标但尚未提交；union 用 ending-resume
       表示该状态，真实提交仍由既有 ending 生命周期在暂停页完成。 */
    if (get(action, 'kind') === 'ending-submit') {
      return {
        kind: 'ending-resume',
        ids: isObject(get(action, 'ids')) ? get(action, 'ids') : route,
        action: Object.assign({}, action, {
          kind: 'ending-resume',
          label: text(get(action, 'label'), '提交星塔结果'),
        }),
      };
    }
    if (kind === 'return-to') return { kind: 'no-action', reason: 'return-requested', action: action };
    if (!kind) return { kind: 'no-action', reason: 'ending-unavailable', action: action };
    return { kind: kind, ids: isObject(get(action, 'ids')) ? get(action, 'ids') : route, action: action };
  }

  function resolveEnding(options, ctx, modules, requested) {
    if (!validId(options.approach) || APPROACHES.indexOf(options.approach) < 0) return fail('missing-approach');
    if (options.cancel === true || options.dismissed === true || options.returnRequested === true) return fail('return-requested');
    var route = callEndingRoute(options, modules);
    if (!isObject(route)) return fail('ending-route-unavailable');
    if (get(route, 'ok') !== true) return fail(text(get(route, 'reason'), 'ending-unavailable'));
    if (get(route, 'readOnly') === false) return fail('ending-route-not-readonly');
    if (validId(get(route, 'approach')) && get(route, 'approach') !== options.approach) return fail('approach-mismatch');
    if (get(route, 'c4') !== true) return fail('C4-not-met');
    var effects = isObject(get(route, 'effects')) ? get(route, 'effects') : null;
    if (effects) {
      for (var i = 0; i < FORBIDDEN_EFFECTS.length; i += 1) {
        if (effects[FORBIDDEN_EFFECTS[i]] === true) return fail('forbidden-ending-effect');
      }
    }

    var selected = endingActionOf(route);
    if (selected.kind === 'no-action') return fail(text(get(selected, 'action') && get(selected.action, 'reason'), selected.reason), { recoveryAction: 'return' });
    if (requested === 'ending-start' && selected.kind === 'ending-resume') return resolveEndingWithAction(options, ctx, modules, route, selected, 'ending-resume');
    if (requested === 'ending-resume' && selected.kind === 'ending-start') return resolveEndingWithAction(options, ctx, modules, route, selected, 'ending-start');
    return resolveEndingWithAction(options, ctx, modules, route, selected, selected.kind);
  }

  function resolveEndingWithAction(options, ctx, modules, route, selected, kind) {
    var ids = isObject(selected.ids) ? selected.ids : {};
    var approach = validId(get(route, 'approach')) ? get(route, 'approach') : options.approach;
    var endingId = validId(get(route, 'endingId')) ? get(route, 'endingId')
      : (validId(get(ids, 'endingId')) ? get(ids, 'endingId') : ENDING_PREFIX + approach);
    var commissionId = validId(get(route, 'commissionId')) ? get(route, 'commissionId') : endingId;
    var gameId = validId(get(route, 'gameId')) ? get(route, 'gameId') : null;
    var runId = validId(get(route, 'runId')) ? get(route, 'runId') : (validId(get(ids, 'runId')) ? get(ids, 'runId') : null);
    var ticketId = validId(get(route, 'ticketId')) ? get(route, 'ticketId') : (validId(get(ids, 'ticketId')) ? get(ids, 'ticketId') : null);
    var returnAction = isObject(get(route, 'returnAction')) ? get(route, 'returnAction') : null;
    var returnable = !returnAction || get(returnAction, 'kind') === 'return-to';
    if (validId(options.ticketId) && options.ticketId !== ticketId) return fail('ticket-mismatch');
    if (validId(options.runId) && options.runId !== runId) return fail('run-mismatch');

    if (kind === 'receipt') {
      if (!validId(runId)) return fail('missing-run-id');
      var receiptResult = resolveReceipt(Object.assign({}, options, {
        runId: runId,
        commissionId: commissionId,
        ticketId: ticketId,
      }), ctx, modules);
      if (receiptResult.kind === 'no-action') return receiptResult;
      receiptResult.endingId = endingId;
      receiptResult.approach = approach;
      receiptResult.returnable = returnable;
      return receiptResult;
    }

    var intent = modules.intent;
    if (!intent || typeof intent.normalize !== 'function' || typeof intent.authorize !== 'function') return fail('intent-unavailable');
    if (!validId(ctx.careerId)) return fail('no-career');
    if (kind === 'ending-start' && options.confirmed !== true) {
      return fail('confirmation-required', { recoveryAction: 'return', approach: approach, endingId: endingId });
    }
    if (kind === 'ending-resume' && (!validId(runId) || !validId(ticketId))) return fail('invalid-ticket');

    var oldKind = kind === 'ending-start' ? 'start-ending' : 'resume-ending';
    var candidate = { kind: oldKind, careerId: ctx.careerId, commissionId: commissionId };
    if (validId(gameId)) candidate.gameId = gameId;
    if (kind === 'ending-resume') {
      candidate.runId = runId;
      candidate.ticketId = ticketId;
    }
    var authCtx = authorizationContext(ctx);
    if (kind === 'ending-start') {
      authCtx.availableIds = idList(ctx.availableIds, [commissionId]);
    }
    var normalized = intent.normalize(candidate);
    if (!normalized || normalized.ok !== true) return fail(text(get(normalized, 'reason'), 'invalid-input'));
    var authorized;
    try { authorized = intent.authorize(normalized.intent, authCtx); } catch (err) { return fail('invalid-input'); }
    if (!authorized || authorized.ok !== true || authorized.allowed !== true) return fail(text(get(authorized, 'reason'), 'unauthorized'));
    var actionLabel = text(get(isObject(selected.action) ? selected.action : {}, 'label'), '');
    var result = kind === 'ending-start'
      ? {
        requiredIds: ['approach'],
        approach: approach,
        endingId: endingId,
        commissionId: commissionId,
        gameId: validId(get(get(authorized, 'intent'), 'gameId')) ? get(get(authorized, 'intent'), 'gameId') : gameId,
        label: actionLabel || text(get(route, 'label'), '走完「' + endingId + '」这条路'),
        deferLabel: '先返回旧港',
      }
      : {
        requiredIds: ['approach', 'runId'],
        approach: approach,
        endingId: endingId,
        commissionId: commissionId,
        runId: runId,
        ticketId: ticketId,
        gameId: validId(get(get(authorized, 'intent'), 'gameId')) ? get(get(authorized, 'intent'), 'gameId') : gameId,
        label: actionLabel || text(get(route, 'label'), '继续「' + endingId + '」这条路'),
        deferLabel: '先返回旧港',
      };
    result.returnable = returnable;
    result.recovery = { action: 'return', label: '确认前可先返回', reason: null };
    return makeAction(kind, [], result);
  }

  function autoRequest(options, ctx, modules) {
    var previous = get(options.projectionStory, 'nextAction');
    var previousKind = isObject(previous) ? normalizedKind(get(previous, 'kind')) : null;
    if (previousKind === 'receipt') return 'receipt';
    if (isObject(previous) && get(previous, 'kind') === 'ending' && validId(get(previous, 'approach'))) return 'ending-auto';
    if (validId(options.chapterId)) return isObject(options.chapterPlan) || (modules.routePlanner && typeof modules.routePlanner.chapterPlan === 'function') ? 'chapter-auto' : 'no-action';
    if (validId(options.approach)) return 'ending-auto';
    if (validId(options.clueId) && validId(options.professionId)) return 'introduction';
    if (validId(options.runId)) return ctx.receipts || ctx.receiptIds.length ? 'receipt' : 'commission-auto';
    if (validId(options.commissionId) || ctx.availableIds.length || ctx.continuations.ok) return 'commission-auto';
    return 'no-action';
  }

  function resolve(input) {
    try {
      var options = normalizeInput(input);
      var request = requestKindOf(options);
      if (request === null) return fail('unknown-kind');
      if (request === 'return-requested' || options.cancel === true || options.dismissed === true || options.returnRequested === true) {
        return fail('return-requested', { recoveryAction: 'return' });
      }
      if (request === 'no-action') return fail('requested-no-action');

      var career = typeof window !== 'undefined' && window && typeof window === 'object' ? window : globalThis;
      var modules = {
        intent: moduleOf(options.modules, get(career, 'ArcadeCareer'), 'actionIntent', []),
        resolver: moduleOf(options.modules, get(career, 'ArcadeCareer'), 'actionResolver', []),
        routePlanner: moduleOf(options.modules, get(career, 'ArcadeCareer'), 'routePlanner', ['ArcadeCareerRoutePlanner']),
        endingReducer: moduleOf(options.modules, get(career, 'ArcadeCareer'), 'endingReducer', ['ending', 'ArcadeCareerEnding']),
      };
      var careerId = validId(options.careerId) ? options.careerId
        : validId(get(options.context, 'careerId')) ? get(options.context, 'careerId') : null;
      var ctx = buildContext(options, careerId);
      if (request === 'auto') request = autoRequest(options, ctx, modules);
      if (request === 'chapter-auto') {
        var plan = callChapterPlan(options, modules);
        var autoRec = planRecommendation(plan, null);
        request = autoRec ? normalizedKind(get(autoRec, 'kind')) : 'no-action';
        if (autoRec && ['commission-start', 'commission-resume', 'commission-submit'].indexOf(request) >= 0) {
          ['commissionId', 'runId', 'ticketId', 'gameId', 'professionId'].forEach(function (field) {
            if (!validId(options[field]) && validId(get(autoRec, field))) options[field] = get(autoRec, field);
          });
        }
      }
      if (request === 'commission-auto' || request === 'commission-start' || request === 'commission-resume' || request === 'commission-submit') {
        return resolveCommission(options, ctx, modules, request);
      }
      if (request === 'receipt' && validId(options.approach)
        && (isObject(options.endingRoute) || modules.endingReducer)) {
        return resolveEnding(options, ctx, modules, request);
      }
      if (request === 'receipt') return resolveReceipt(options, ctx, modules);
      if (request === 'introduction') return resolveIntroduction(options, ctx, modules);
      if (request === 'chapter-submit' || request === 'assistance') return resolveChapter(options, ctx, modules, request);
      if (request === 'ending-auto') return resolveEnding(options, ctx, modules, null);
      return fail('unknown-kind');
    } catch (err) {
      return fail('invalid-input');
    }
  }

  return Object.freeze({
    KINDS: KINDS,
    resolve: resolve,
  });
});
