/*!
 * StudioKit Arcade Life — action intent normalization / authorization (0.24.4 A01).
 *
 * 纯 UMD：浏览器挂 window.ArcadeCareer.actionIntent，Node 可直接 require()。
 * 无 DOM / IndexedDB / localStorage / 网络 / 时钟 / 随机数；时间只从 context.now
 * 或既有状态证据读取，本模块不生成时间，也不写库、不改状态、不发奖励。
 *
 * normalize(input)
 *   {kind, careerId?, gameId?, professionId?, clueId?, commissionId?, runId?,
 *    ticketId?, returnTo?} → {ok:true,intent} | {ok:false,reason}
 *
 * authorize(intent, context)
 *   context = {careerId, state, catalog, availableIds?, continuations?, now?}
 *   → {ok:true,allowed:true,intent} | {ok:false,reason}
 *
 * 安全口径：
 * - open-invitation / defer-invitation 只读导航，不建立接受事实；accept-invitation
 *   必须是独立显式意图且已有真实 read 证据。重复接受返回相同允许结果（幂等 no-op）。
 * - return-to 的 returnTo 仅作返回元数据；normalize 会剥掉其业务 ID，authorize 不读取它。
 * - 所有稳定 ID 都按白名单字段校验；职业/游戏/线索/委托只从调用方注入的真实
 *   catalog 与 state.professionProgress 派生，缺失或错配都返回可恢复 reason。
 * - continuations 兼容 commission-core.continuations() 冻结形状：
 *   {ok:true,careerId,runs:[{runId,ticketId,commissionId,gameId,status}]}；也接受裸数组。
 *   正式 core 只有 issued/active；注入快照的 ready-to-submit 视为可提交的 active。
 *   票据 action 必须命中同一 run 的 career / game / run / ticket。
 *
 * reason 是机器码，不进入玩家文案。所有入口对坏输入 fail closed 且不抛异常。
 */
(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && module && module.exports) {
    module.exports = factory();
    return;
  }
  root.ArcadeCareer = root.ArcadeCareer || {};
  root.ArcadeCareer.actionIntent = factory();
})(typeof window !== 'undefined' ? window : globalThis, function actionIntentFactory() {
  'use strict';

  var KINDS = Object.freeze([
    'open-invitation',
    'accept-invitation',
    'defer-invitation',
    'start-commission',
    'resume-commission',
    'submit-commission',
    'view-receipt',
    'open-chapter',
    'start-ending',
    'resume-ending',
    'return-to',
  ]);
  var KIND_SET = Object.freeze(KINDS.reduce(function (set, kind) {
    set[kind] = true;
    return set;
  }, Object.create(null)));
  var ID_FIELDS = Object.freeze([
    'careerId', 'gameId', 'professionId', 'clueId', 'commissionId', 'runId', 'ticketId',
  ]);
  var REQUIRED = Object.freeze({
    'open-invitation': ['clueId'],
    'accept-invitation': ['clueId'],
    'defer-invitation': ['clueId'],
    'start-commission': ['commissionId'],
    'resume-commission': ['runId'],
    'submit-commission': ['commissionId', 'runId', 'ticketId'],
    'view-receipt': ['runId'],
    'open-chapter': [],
    'start-ending': ['commissionId'],
    'resume-ending': ['runId'],
    'return-to': [],
  });
  var PROGRESS_RANK = Object.freeze({
    undiscovered: 0,
    glimpsed: 1,
    read: 2,
    accepted: 3,
    developed: 4,
    completed: 5,
  });
  var ID_RE = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;
  var ENDING_RE = /^ending\.[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
  var UNSAFE_KEYS = Object.freeze({ __proto__: true, constructor: true, prototype: true });

  function fail(reason) {
    return { ok: false, reason: reason };
  }

  function allowed(intent) {
    return { ok: true, allowed: true, intent: intent };
  }

  function isObject(value) {
    return !!value && typeof value === 'object' && !Array.isArray(value);
  }

  function hasOwn(value, key) {
    return !!value && Object.prototype.hasOwnProperty.call(value, key);
  }

  function arrayOf(value) {
    return Array.isArray(value) ? value : [];
  }

  function validId(value) {
    return typeof value === 'string' && ID_RE.test(value);
  }

  function badField(field) {
    return 'bad-' + field.replace(/[A-Z]/g, function (ch) { return '-' + ch.toLowerCase(); });
  }

  function findRow(rows, predicate) {
    var matches = arrayOf(rows).filter(function (row) {
      try { return !!predicate(row); } catch (err) { return false; }
    });
    return matches.length === 1 ? matches[0] : null;
  }

  function sanitizeValue(value, depth) {
    if (value === null) return { ok: true, value: null };
    if (typeof value === 'boolean') return { ok: true, value: value };
    if (typeof value === 'string') return { ok: true, value: value.slice(0, 512) };
    if (typeof value === 'number') {
      return Number.isFinite(value) ? { ok: true, value: value } : { ok: false };
    }
    if (depth >= 6) return { ok: false };
    if (Array.isArray(value)) {
      if (value.length > 24) return { ok: false };
      var list = [];
      for (var i = 0; i < value.length; i += 1) {
        var item = sanitizeValue(value[i], depth + 1);
        if (!item.ok) return { ok: false };
        list.push(item.value);
      }
      return { ok: true, value: list };
    }
    if (!isObject(value)) return { ok: false };
    var keys = Object.keys(value).slice(0, 24);
    if (!keys.length) return { ok: false };
    var out = {};
    for (var k = 0; k < keys.length; k += 1) {
      var key = keys[k];
      if (UNSAFE_KEYS[key]) return { ok: false };
      var child = sanitizeValue(value[key], depth + 1);
      if (!child.ok) return { ok: false };
      out[key] = child.value;
    }
    return { ok: true, value: out };
  }

  /** returnTo 只保留 JSON 安全性；业务字段即使嵌在里面也不参与授权。 */
  function sanitizeReturnTo(value) {
    var clean = sanitizeValue(value, 0);
    if (!clean.ok) return undefined;
    if (typeof clean.value === 'string' && !clean.value.trim()) return undefined;
    return clean.value;
  }

  function normalize(input) {
    try {
      var source = typeof input === 'string' ? { kind: input } : input;
      if (!isObject(source)) return fail('invalid-input');
      if (!hasOwn(source, 'kind') || !validId(source.kind)) return fail('missing-kind');
      if (!KIND_SET[source.kind]) return fail('unknown-kind');

      var intent = { kind: source.kind };
      if (source.kind === 'return-to') {
        /* 关键：返回意图只保留 kind + returnTo，业务 ID 一律不随导航传递。 */
        if (!hasOwn(source, 'returnTo')) return fail('missing-return-to');
        var navigation = sanitizeReturnTo(source.returnTo);
        if (navigation === undefined) return fail('bad-return-to');
        intent.returnTo = navigation;
        return { ok: true, intent: intent };
      }

      for (var i = 0; i < ID_FIELDS.length; i += 1) {
        var field = ID_FIELDS[i];
        if (!hasOwn(source, field)) continue;
        if (!validId(source[field])) return fail(badField(field));
        intent[field] = source[field];
      }
      var required = REQUIRED[source.kind] || [];
      for (var r = 0; r < required.length; r += 1) {
        if (!intent[required[r]]) return fail('missing-' + required[r].replace(/[A-Z]/g, function (ch) {
          return '-' + ch.toLowerCase();
        }));
      }
      if (hasOwn(source, 'returnTo')) {
        var returnTo = sanitizeReturnTo(source.returnTo);
        if (returnTo === undefined) return fail('bad-return-to');
        intent.returnTo = returnTo;
      }
      return { ok: true, intent: intent };
    } catch (err) {
      return fail('invalid-input');
    }
  }

  function catalogParts(catalog) {
    if (!isObject(catalog)) return null;
    return {
      games: arrayOf(catalog.games),
      professions: arrayOf(catalog.professions),
      clues: arrayOf(catalog.clues),
      commissions: arrayOf(catalog.commissions),
    };
  }

  function progressOf(state, professionId) {
    var progress = state && isObject(state.professionProgress) ? state.professionProgress : null;
    if (!progress || !validId(professionId)) return null;
    return isObject(progress[professionId]) ? progress[professionId] : null;
  }

  function rankOf(progress) {
    if (!isObject(progress)) return 0;
    var rank = PROGRESS_RANK[progress.state];
    return typeof rank === 'number' ? rank : 0;
  }

  function acceptedProgress(progress) {
    return rankOf(progress) >= PROGRESS_RANK.accepted;
  }

  function clueFactOf(state, clueId) {
    if (!isObject(state)) return null;
    if (isObject(state.clues) && isObject(state.clues[clueId])) return state.clues[clueId];
    if (Array.isArray(state.clues)) {
      return findRow(state.clues, function (row) { return row && row.clueId === clueId; });
    }
    return null;
  }

  function archivedOf(context, state) {
    if (isObject(context) && context.archived === true) return true;
    if (!isObject(state)) return false;
    if (state.archived === true) return true;
    var row = state.careerArchive || state['career-archive'];
    return !!(isObject(row) && typeof row.archivedAt === 'string' && row.archivedAt.length > 0);
  }

  function careerOf(context, intent) {
    if (!isObject(context)) return fail('invalid-context');
    if (!hasOwn(context, 'careerId') || context.careerId === null || context.careerId === undefined || context.careerId === '') {
      return fail('no-career');
    }
    if (!validId(context.careerId)) return fail('bad-context-career-id');
    if (intent.careerId && intent.careerId !== context.careerId) return fail('career-mismatch');
    return { ok: true, careerId: context.careerId };
  }

  function mappingError(parts, professionId, gameId, clueId) {
    if (!parts || !parts.professions.length || !parts.games.length) return 'missing-catalog';
    if (!validId(professionId)) return 'missing-profession-id';
    if (!parts.professions.some(function (row) { return isObject(row) && row.professionId === professionId; })) {
      return 'unknown-profession';
    }
    var game = findRow(parts.games, function (row) { return isObject(row) && row.gameId === gameId; });
    if (!game) return gameId ? 'unknown-game' : 'missing-game-id';
    if (arrayOf(game.professions).indexOf(professionId) < 0) return 'profession-game-mismatch';
    if (clueId) {
      var clue = findRow(parts.clues, function (row) { return isObject(row) && row.clueId === clueId; });
      if (!clue) return 'unknown-clue';
      if (clue.gameId !== gameId) return 'clue-game-mismatch';
      if (clue.professionId && clue.professionId !== professionId) return 'clue-profession-mismatch';
    }
    return null;
  }

  function baseIntent(intent, patch) {
    var out = Object.assign({}, intent);
    if (!isObject(patch)) return out;
    Object.keys(patch).forEach(function (key) {
      if (patch[key] !== undefined && patch[key] !== null) out[key] = patch[key];
    });
    return out;
  }

  function resolveInvitation(intent, state, catalog) {
    var parts = catalogParts(catalog);
    if (!parts) return fail('missing-catalog');
    var clue = findRow(parts.clues, function (row) { return isObject(row) && row.clueId === intent.clueId; });
    if (!clue) return fail('unknown-clue');
    var gameId = intent.gameId || clue.gameId || null;
    if (!validId(gameId)) return fail('missing-game-id');
    var professionId = intent.professionId || clue.professionId || null;
    if (intent.gameId && clue.gameId && intent.gameId !== clue.gameId) return fail('clue-game-mismatch');
    if (!professionId) {
      var game = findRow(parts.games, function (row) { return isObject(row) && row.gameId === gameId; });
      if (!game) return fail('unknown-game');
      var mapped = arrayOf(game.professions).filter(validId);
      if (mapped.length === 1) {
        professionId = mapped[0];
      } else {
        var witnessed = mapped.filter(function (id) {
          return rankOf(progressOf(state, id)) >= PROGRESS_RANK.glimpsed;
        });
        if (witnessed.length !== 1) return fail(witnessed.length ? 'ambiguous-profession' : 'missing-profession-id');
        professionId = witnessed[0];
      }
    }
    var mismatch = mappingError(parts, professionId, gameId, intent.clueId);
    if (mismatch) return fail(mismatch);
    return {
      ok: true,
      gameId: gameId,
      professionId: professionId,
      progress: progressOf(state, professionId),
      fact: clueFactOf(state, intent.clueId),
      intent: baseIntent(intent, { gameId: gameId, professionId: professionId }),
    };
  }

  function authorizeInvitation(intent, context, state) {
    if (!isObject(context)) return fail('invalid-context');
    if (intent.careerId && context.careerId && intent.careerId !== context.careerId) return fail('career-mismatch');
    if (context.careerId !== undefined && context.careerId !== null && context.careerId !== '' && !validId(context.careerId)) {
      return fail('bad-context-career-id');
    }
    var resolved = resolveInvitation(intent, state, context.catalog);
    if (!resolved.ok) return resolved;
    var rank = rankOf(resolved.progress);
    var hasEvidence = rank >= PROGRESS_RANK.glimpsed || !!resolved.fact;
    if (!hasEvidence) return fail('not-discovered');

    if (intent.kind === 'accept-invitation') {
      /* 重复接受是幂等 no-op；本模块不写任何状态，结果只代表“允许调用方事务”。 */
      if (rank >= PROGRESS_RANK.accepted) return allowed(resolved.intent);
      var readEvidence = rank >= PROGRESS_RANK.read;
      if (!readEvidence) return fail('not-read');
      if (resolved.progress && resolved.progress.paused === true) return fail('paused');
      return allowed(resolved.intent);
    }
    /* open-invitation / defer-invitation 只读；从不把读信变成接受。 */
    return allowed(resolved.intent);
  }

  function findCommission(parts, commissionId) {
    return findRow(parts.commissions, function (row) {
      return isObject(row) && row.commissionId === commissionId;
    });
  }

  function isWorldCommission(parts, commission) {
    return !!commission && (
      commission.category === 'world'
      || commission.worldWork === true
      || arrayOf(parts.worldWorkIds).indexOf(commission.commissionId) >= 0
    );
  }

  function anyAcceptedProfession(state, parts) {
    var progress = isObject(state) && isObject(state.professionProgress) ? state.professionProgress : null;
    if (!progress) return null;
    var active = validId(state.activeProfessionId) ? state.activeProfessionId : null;
    if (active && acceptedProgress(progress[active]) && progress[active].paused !== true) {
      if (!parts || parts.professions.some(function (row) { return isObject(row) && row.professionId === active; })) return active;
    }
    var ids = Object.keys(progress).sort();
    for (var i = 0; i < ids.length; i += 1) {
      var id = ids[i];
      if (acceptedProgress(progress[id]) && progress[id].paused !== true
        && (!parts || parts.professions.some(function (row) { return isObject(row) && row.professionId === id; }))) return id;
    }
    return null;
  }

  function resolveCommission(intent, state, catalog) {
    var parts = catalogParts(catalog);
    if (!parts) return fail('missing-catalog');
    var commission = findCommission(parts, intent.commissionId);
    if (!commission) return fail('unknown-commission');
    var world = isWorldCommission(parts, commission);
    var gameId = intent.gameId || commission.gameId || null;
    if (!validId(gameId)) return fail('missing-game-id');
    if (commission.gameId && commission.gameId !== gameId) return fail('commission-game-mismatch');

    var professionId = intent.professionId || null;
    if (world) {
      /* ADR §23.3：世界通用工作可由任一已接受职业承接，不暴露拥有职业。 */
      professionId = professionId || anyAcceptedProfession(state, parts);
      if (!professionId) return fail('not-accepted');
      if (!parts.professions.some(function (row) { return isObject(row) && row.professionId === professionId; })) {
        return fail('unknown-profession');
      }
      if (!parts.games.some(function (row) { return isObject(row) && row.gameId === gameId; })) return fail('unknown-game');
    } else {
      var owner = commission.professionId;
      if (!validId(owner)) return fail('missing-profession-id');
      if (professionId && professionId !== owner) return fail('commission-profession-mismatch');
      professionId = owner;
      var mismatch = mappingError(parts, professionId, gameId, null);
      if (mismatch) return fail(mismatch);
    }

    var progress = progressOf(state, professionId);
    if (!acceptedProgress(progress)) return fail('not-accepted');
    if (progress.paused === true) return fail('paused');
    return {
      ok: true,
      commission: commission,
      world: world,
      gameId: gameId,
      professionId: professionId,
      intent: baseIntent(intent, { gameId: gameId, professionId: professionId }),
    };
  }

  function availableError(context, commissionId, required) {
    if (!hasOwn(context, 'availableIds') || context.availableIds === undefined) {
      return required ? fail('not-available') : null;
    }
    if (!Array.isArray(context.availableIds)) return fail('bad-available-ids');
    return context.availableIds.indexOf(commissionId) >= 0 ? null : fail('not-available');
  }

  function readRuns(context, careerId) {
    var raw = context.continuations;
    if (raw === undefined || raw === null) return { ok: true, runs: [] };
    if (isObject(raw) && raw.ok === false) return fail('continuations-unavailable');
    var rows = null;
    if (Array.isArray(raw)) rows = raw;
    else if (isObject(raw) && Array.isArray(raw.runs)) rows = raw.runs;
    if (!rows) return fail('bad-continuations');
    if (isObject(raw) && validId(raw.careerId) && raw.careerId !== careerId) return fail('career-mismatch');
    return { ok: true, runs: rows };
  }

  function findRun(intent, context, careerId) {
    var listed = readRuns(context, careerId);
    if (!listed.ok) return listed;
    var candidates = listed.runs.filter(function (row) {
      if (!isObject(row) || !validId(row.runId) || !validId(row.ticketId)) return false;
      if (row.status !== 'issued' && row.status !== 'active' && row.status !== 'ready-to-submit') return false;
      if (row.careerId !== undefined && row.careerId !== null && row.careerId !== careerId) return false;
      if (intent.runId && row.runId !== intent.runId) return false;
      if (intent.ticketId && row.ticketId !== intent.ticketId) return false;
      return true;
    });
    if (!candidates.length) return fail(intent.ticketId ? 'ticket-mismatch' : 'unknown-run');
    if (candidates.length > 1) return fail('ambiguous-run');
    var run = candidates[0];
    if (intent.commissionId && run.commissionId !== intent.commissionId) return fail('run-commission-mismatch');
    if (intent.gameId && run.gameId !== intent.gameId) return fail('run-game-mismatch');
    if (intent.ticketId && run.ticketId !== intent.ticketId) return fail('ticket-mismatch');
    return { ok: true, run: run };
  }

  function findEndingRow(catalog, commissionId) {
    var parts = catalogParts(catalog);
    if (!parts) return fail('missing-catalog');
    if (!ENDING_RE.test(commissionId)) return fail('unknown-ending');
    var rows = [];
    arrayOf(catalog.endings).forEach(function (row) {
      if (isObject(row) && row.commissionId === commissionId) rows.push(row);
    });
    if (!rows.length && findCommission(parts, commissionId)) {
      var commission = findCommission(parts, commissionId);
      if (commission) rows.push(commission);
    }
    if (!rows.length) return fail('unknown-ending');
    if (rows.length > 1) return fail('ambiguous-ending');
    return { ok: true, row: rows[0], parts: parts };
  }

  function endingAvailable(context, commissionId, row) {
    var check = availableError(context, commissionId, true);
    if (check) return check;
    if (row && row.available === true) return null;
    return fail('not-available');
  }

  function authorizeEnding(intent, context, state, careerId) {
    if (archivedOf(context, state)) return fail('archived');
    var ending = findEndingRow(context.catalog, intent.commissionId);
    if (!ending.ok) return ending;
    var row = ending.row;
    var gameId = intent.gameId || row.gameId || null;
    if (!validId(gameId)) return fail('missing-game-id');
    if (row.gameId && row.gameId !== gameId) return fail('commission-game-mismatch');
    if (!ending.parts.games.some(function (entry) { return isObject(entry) && entry.gameId === gameId; })) return fail('unknown-game');
    if (!anyAcceptedProfession(state, ending.parts)) return fail('not-accepted');

    var out = baseIntent(intent, { gameId: gameId });
    if (intent.kind === 'start-ending') {
      var gate = endingAvailable(context, intent.commissionId, row);
      if (gate) return gate;
      return allowed(out);
    }

    var found = findRun(intent, context, careerId);
    if (!found.ok) return found;
    if (!found.run.commissionId || !ENDING_RE.test(found.run.commissionId)) return fail('unknown-ending');
    if (found.run.commissionId !== intent.commissionId) return fail('run-commission-mismatch');
    if (found.run.gameId && found.run.gameId !== gameId) return fail('run-game-mismatch');
    return allowed(baseIntent(out, {
      runId: found.run.runId,
      ticketId: found.run.ticketId,
    }));
  }

  function findReceipt(context, intent, careerId) {
    var source = hasOwn(context, 'receipts') ? context.receipts : context.receipt;
    var ids = hasOwn(context, 'receiptIds') ? context.receiptIds : null;
    if (!source && Array.isArray(ids)) {
      if (ids.indexOf(intent.runId) < 0) return fail('unknown-receipt');
      return { ok: true, receipt: null };
    }
    var rows = null;
    if (Array.isArray(source)) rows = source;
    else if (isObject(source) && Array.isArray(source.receipts)) rows = source.receipts;
    else if (isObject(source)) rows = [source];
    if (!rows) return fail('unknown-receipt');
    var matches = rows.filter(function (row) {
      if (!isObject(row)) return false;
      var runId = row.runId || row.receiptId;
      if (intent.runId && runId !== intent.runId) return false;
      if (intent.ticketId && row.ticketId !== intent.ticketId) return false;
      if (intent.commissionId && row.commissionId !== intent.commissionId) return false;
      if (intent.gameId && row.gameId !== intent.gameId) return false;
      return true;
    });
    if (!matches.length) return fail('unknown-receipt');
    if (matches.length > 1) return fail('ambiguous-receipt');
    var receipt = matches[0];
    if (receipt.careerId !== undefined && receipt.careerId !== null && receipt.careerId !== careerId) {
      return fail('career-mismatch');
    }
    if (intent.ticketId && receipt.ticketId !== intent.ticketId) return fail('ticket-mismatch');
    return { ok: true, receipt: receipt };
  }

  function authorize(intentInput, context) {
    try {
      var normalized = normalize(intentInput);
      if (!normalized.ok) return normalized;
      var intent = normalized.intent;

      /* return-to 是纯导航出口：returnTo 内的任何业务字段都不参与授权。 */
      if (intent.kind === 'return-to') return allowed(intent);
      if (!isObject(context)) return fail('invalid-context');

      var state = isObject(context.state) ? context.state
        : isObject(context.professionState) ? context.professionState : null;
      if (archivedOf(context, state)) return fail('archived');

      if (intent.kind === 'open-invitation' || intent.kind === 'defer-invitation' || intent.kind === 'accept-invitation') {
        return authorizeInvitation(intent, context, state);
      }

      var career = careerOf(context, intent);
      if (!career.ok) return career;
      var careerId = career.careerId;

      if (intent.kind === 'open-chapter') {
        if (!state) return fail('no-identity');
        if (!acceptedOriginGameIdExists(state) && !anyAcceptedProfession(state, catalogParts(context.catalog))) {
          return fail('no-identity');
        }
        return allowed(intent);
      }

      if (intent.kind === 'view-receipt') {
        var receipt = findReceipt(context, intent, careerId);
        return receipt.ok ? allowed(intent) : receipt;
      }

      if (intent.kind === 'start-ending' || intent.kind === 'resume-ending') {
        return authorizeEnding(intent, context, state, careerId);
      }

      var resolved = null;
      if (intent.kind === 'start-commission') {
        resolved = resolveCommission(intent, state, context.catalog);
      } else {
        /* resolver 可能只给 runId/ticketId；真实 commissionId 从 continuation 行派生。 */
        var runLookup = findRun(intent, context, careerId);
        if (!runLookup.ok) return runLookup;
        var run = runLookup.run;
        var commissionId = intent.commissionId || run.commissionId;
        if (!validId(commissionId)) return fail('unknown-commission');
        resolved = resolveCommission(baseIntent(intent, {
          commissionId: commissionId,
          gameId: intent.gameId || run.gameId,
        }), state, context.catalog);
        if (!resolved.ok) return resolved;
        if (run.commissionId !== commissionId) return fail('run-commission-mismatch');
        if (run.gameId && resolved.gameId && run.gameId !== resolved.gameId) return fail('run-game-mismatch');
        var liveIntent = baseIntent(resolved.intent, {
          runId: run.runId,
          ticketId: run.ticketId,
        });
        if (intent.kind === 'resume-commission') return allowed(liveIntent);
        if (intent.kind === 'submit-commission') {
          if (run.status !== 'active' && run.status !== 'ready-to-submit') return fail('run-not-active');
          return allowed(liveIntent);
        }
        return fail('unknown-kind');
      }

      if (!resolved.ok) return resolved;
      var available = availableError(context, intent.commissionId, false);
      if (available) return available;
      return allowed(resolved.intent);
    } catch (err) {
      return fail('invalid-input');
    }
  }

  function acceptedOriginGameIdExists(state) {
    return !!(state && typeof state.acceptedOriginGameId === 'string' && state.acceptedOriginGameId.length > 0);
  }

  return {
    KINDS: KINDS,
    normalize: normalize,
    authorize: authorize,
  };
});
