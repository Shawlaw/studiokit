/*!
 * StudioKit Arcade Life — 只读行动裁决（0.24.4 A04）
 *
 * 纯 UMD：浏览器挂 window.ArcadeCareer.actionResolver，Node module.exports 返回同一 API。
 * 只根据调用方提供的目录/职业/连续性快照做裁决；无 DOM、DB、网络、时钟、随机数或写入。
 * 本模块不签发票据、不推进 run、不结算奖励，也不把返回导航当作业务授权。
 */
(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && module && module.exports) {
    module.exports = factory();
    return;
  }
  var api = factory();
  root.ArcadeCareer = root.ArcadeCareer || {};
  root.ArcadeCareer.actionResolver = api;
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  var STATUSES = Object.freeze([
    'not-accepted',
    'locked',
    'not-discovered',
    'deferred',
    'available',
    'issued',
    'active',
    'ready-to-submit',
    'submitted',
    'failed',
    'invalid-ticket',
  ]);
  var ACTION_KINDS = Object.freeze([
    'start-commission',
    'resume-commission',
    'submit-commission',
    'view-receipt',
    'defer-invitation',
    'return-to',
    'no-action',
  ]);
  var LIVE_STATUSES = Object.freeze(['issued', 'active', 'ready-to-submit']);
  var SUBMITTED_STATUSES = Object.freeze(['claimed', 'settled', 'submitted', 'completed']);
  var FAILED_STATUSES = Object.freeze(['failed', 'abandoned', 'cancelled', 'canceled', 'expired', 'draft']);
  var ACCEPTED_STATES = Object.freeze(['accepted', 'developed', 'completed']);
  var DISCOVERED_STATES = Object.freeze(['glimpsed', 'read', 'accepted', 'developed', 'completed']);
  var ID_RE = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,119}$/;
  var GAME_ID_RE = /^[a-z0-9][a-z0-9._-]{1,79}$/;
  var RUN_FIELDS = Object.freeze([
    'careerId', 'commissionId', 'gameId', 'ticketId', 'runId', 'status', 'mode',
    'issuedAt', 'startedAt',
  ]);

  function isObject(value) {
    return !!value && typeof value === 'object' && !Array.isArray(value);
  }

  function validId(value) {
    return typeof value === 'string' && ID_RE.test(value);
  }

  function validGameId(value) {
    return typeof value === 'string' && GAME_ID_RE.test(value);
  }

  function validMode(value) {
    return typeof value === 'string' && /^[a-z][a-z0-9-]{0,31}$/.test(value);
  }

  function hasOwn(object, key) {
    return Object.prototype.hasOwnProperty.call(object, key);
  }

  /* 集合只读：支持数组、{id:true} 与 Set；不修改调用方容器。 */
  function tokenSet(value) {
    var out = Object.create(null);
    if (Array.isArray(value)) {
      for (var i = 0; i < value.length; i += 1) {
        if (validId(value[i])) out[value[i]] = true;
      }
    } else if (value instanceof Set) {
      value.forEach(function (item) {
        if (validId(item)) out[item] = true;
      });
    } else if (isObject(value)) {
      Object.keys(value).forEach(function (key) {
        if (validId(key) && value[key] === true) out[key] = true;
      });
    }
    return out;
  }

  function hasToken(set, value) {
    return validId(value) && set[value] === true;
  }

  function listValues(value) {
    if (Array.isArray(value)) return value.slice();
    if (value instanceof Set) return Array.from(value);
    if (isObject(value)) return Object.keys(value).filter(function (key) { return value[key] === true; });
    return [];
  }

  function commissionFromCatalog(catalog, commissionId) {
    if (!isObject(catalog) || !validId(commissionId)) return null;
    var rows = catalog.commissions;
    if (Array.isArray(rows)) {
      for (var i = 0; i < rows.length; i += 1) {
        if (isObject(rows[i]) && rows[i].commissionId === commissionId) return rows[i];
      }
    } else if (isObject(rows) && isObject(rows[commissionId])) {
      return rows[commissionId];
    }
    return null;
  }

  function copyRun(row, fallbackCareerId) {
    var out = {};
    for (var i = 0; i < RUN_FIELDS.length; i += 1) {
      var key = RUN_FIELDS[i];
      var value = row[key];
      if (key === 'careerId' && value === undefined) value = fallbackCareerId;
      if (value !== undefined) out[key] = value;
    }
    return out;
  }

  function statusResult(status, run, reason, careerId) {
    var out = { status: status };
    if (run) out.run = copyRun(run, careerId);
    if (reason) out.reason = reason;
    return out;
  }

  function noAction(reason) {
    return { kind: 'no-action', reason: reason || 'no-action' };
  }

  function action(kind, commissionId, run, reason) {
    var out = { kind: kind };
    if (commissionId) out.commissionId = commissionId;
    if (run && run.runId) out.runId = run.runId;
    if (run && run.ticketId) out.ticketId = run.ticketId;
    if (reason) out.reason = reason;
    return out;
  }

  function modeOf(input) {
    return input.mode === undefined || input.mode === null || input.mode === ''
      ? 'commission'
      : input.mode;
  }

  function readContinuations(value) {
    if (Array.isArray(value)) return { ok: true, careerId: null, runs: value.slice() };
    if (!isObject(value)) return { ok: false, reason: 'continuations-unavailable', runs: [] };
    if (value.ok === false) {
      return { ok: false, reason: validId(value.reason) ? value.reason : 'continuations-unavailable', runs: [] };
    }
    if (value.ok !== true && !Array.isArray(value.runs)) {
      return { ok: false, reason: 'continuations-unavailable', runs: [] };
    }
    return {
      ok: true,
      careerId: validId(value.careerId) ? value.careerId : null,
      runs: Array.isArray(value.runs) ? value.runs.slice() : [],
    };
  }

  function runRank(row) {
    if (row.status === 'ready-to-submit') return 0;
    if (row.status === 'active') return 1;
    if (row.status === 'issued') return 2;
    if (SUBMITTED_STATUSES.indexOf(row.status) >= 0) return 3;
    return 4;
  }

  function compareRuns(a, b) {
    var rank = runRank(a) - runRank(b);
    if (rank) return rank;
    var left = typeof a.issuedAt === 'string' ? a.issuedAt : '';
    var right = typeof b.issuedAt === 'string' ? b.issuedAt : '';
    if (left !== right) return left < right ? -1 : 1;
    var aId = typeof a.runId === 'string' ? a.runId : '';
    var bId = typeof b.runId === 'string' ? b.runId : '';
    if (aId === bId) return 0;
    return aId < bId ? -1 : 1;
  }

  function selectorOf(input) {
    var ticket = isObject(input.ticket) ? input.ticket : null;
    var supplied = ticket !== null || hasOwn(input, 'ticketId') || hasOwn(input, 'runId');
    var ticketId = hasOwn(input, 'ticketId') ? input.ticketId : undefined;
    var runId = hasOwn(input, 'runId') ? input.runId : undefined;
    if (ticket) {
      if (ticketId === undefined) ticketId = ticket.ticketId;
      if (runId === undefined) runId = ticket.runId;
    }
    return {
      supplied: supplied,
      ticket: ticket,
      ticketId: ticketId,
      runId: runId,
    };
  }

  function rowMatchesSelector(row, selector) {
    if (!selector.supplied) return true;
    if (selector.ticketId !== undefined && row.ticketId !== selector.ticketId) return false;
    if (selector.runId !== undefined && row.runId !== selector.runId) return false;
    return true;
  }

  function invalidTicket(reason) {
    return statusResult('invalid-ticket', null, reason || 'invalid-ticket');
  }

  function validateSelectedRun(input, row, commission, selector, careerId, mode) {
    if (!isObject(row)) return invalidTicket('missing-run');
    if (!validId(row.runId) || !validId(row.ticketId) || !validId(row.commissionId) || !validGameId(row.gameId)) {
      return invalidTicket('incomplete-run');
    }
    if (!validId(row.careerId) || row.careerId !== careerId) return invalidTicket('career-mismatch');
    if (row.mode !== undefined && row.mode !== 'commission') return invalidTicket('mode-mismatch');
    if (mode !== 'commission') return invalidTicket('classic-ticket-not-allowed');
    if (selector.ticket && selector.ticket.mode !== undefined && selector.ticket.mode !== 'commission') {
      return invalidTicket('mode-mismatch');
    }
    if (row.commissionId !== input.commissionId) return invalidTicket('commission-mismatch');
    if (input.gameId !== undefined && input.gameId !== null && input.gameId !== '') {
      if (!validGameId(input.gameId)) return invalidTicket('invalid-game-id');
      if (row.gameId !== input.gameId) return invalidTicket('game-mismatch');
    }
    if (commission && validGameId(commission.gameId) && row.gameId !== commission.gameId) {
      return invalidTicket('game-mismatch');
    }
    if (selector.ticketId !== undefined && selector.ticketId !== row.ticketId) return invalidTicket('ticket-mismatch');
    if (selector.runId !== undefined && selector.runId !== row.runId) return invalidTicket('run-mismatch');
    if (selector.ticket) {
      var ticket = selector.ticket;
      if (!validId(ticket.ticketId) || !validId(ticket.runId) || !validId(ticket.careerId) || !validGameId(ticket.gameId)) {
        return invalidTicket('incomplete-ticket');
      }
      if (ticket.ticketId !== row.ticketId) return invalidTicket('ticket-mismatch');
      if (ticket.runId !== row.runId) return invalidTicket('run-mismatch');
      if (ticket.careerId !== row.careerId || ticket.careerId !== careerId) return invalidTicket('career-mismatch');
      if (ticket.gameId !== row.gameId) return invalidTicket('game-mismatch');
      if (ticket.commissionId !== undefined && ticket.commissionId !== row.commissionId) return invalidTicket('commission-mismatch');
    }
    if (LIVE_STATUSES.indexOf(row.status) < 0 && SUBMITTED_STATUSES.indexOf(row.status) < 0 && FAILED_STATUSES.indexOf(row.status) < 0) {
      return invalidTicket('invalid-run-status');
    }
    return null;
  }

  function gateResult(input, commission) {
    var professionId = input.professionId || (commission && commission.professionId) || null;
    var state = isObject(input.professionState) ? input.professionState : null;
    var progress = state && isObject(state.professionProgress) && isObject(state.professionProgress[professionId])
      ? state.professionProgress[professionId]
      : null;
    var progressState = progress && typeof progress.state === 'string' ? progress.state : 'undiscovered';
    var acceptedDeclared = input.acceptedProfessionIds !== undefined;
    var discoveredDeclared = input.discoveredIds !== undefined;
    var accepted = tokenSet(input.acceptedProfessionIds);
    var discovered = tokenSet(input.discoveredIds);
    var acceptedKnown = acceptedDeclared || ACCEPTED_STATES.indexOf(progressState) >= 0;
    var discoveredKnown = discoveredDeclared || state !== null || DISCOVERED_STATES.indexOf(progressState) >= 0;

    if (hasToken(tokenSet(input.lockedIds), input.commissionId)) {
      return { status: 'locked', reason: 'locked' };
    }
    if (discoveredDeclared && !hasToken(discovered, professionId)) {
      return { status: 'not-discovered', reason: 'not-discovered' };
    }
    if (state && progressState === 'undiscovered') {
      return { status: 'not-discovered', reason: 'not-discovered' };
    }
    if (acceptedDeclared && !hasToken(accepted, professionId)) {
      return { status: 'not-accepted', reason: 'not-accepted' };
    }
    if (ACCEPTED_STATES.indexOf(progressState) >= 0 || hasToken(accepted, professionId)) {
      return { status: 'locked', reason: 'not-available' };
    }
    if (discoveredKnown) return { status: 'not-accepted', reason: 'not-accepted' };
    /* 固定字段没有职业 gate 事实时保持保守：不能把“不在 availableIds”猜成可接。 */
    return { status: 'not-accepted', reason: 'acceptance-unverified' };
  }

  function readinessOf(input, row) {
    if (typeof input.objectiveMet === 'boolean') return input.objectiveMet;
    return row.status === 'ready-to-submit' || row.objectiveMet === true || row.readyToSubmit === true || row.canSubmit === true;
  }

  function commissionStatus(input) {
    try {
      if (!isObject(input)) return statusResult('locked', null, 'invalid-input');
      if (!validId(input.commissionId)) return statusResult('locked', null, 'invalid-commission-id');
      if (!validId(input.careerId)) return statusResult('not-accepted', null, 'not-accepted');
      var mode = modeOf(input);
      if (!validMode(mode)) return statusResult('locked', null, 'invalid-mode');
      var commission = commissionFromCatalog(input.catalog, input.commissionId);
      if (input.catalog !== undefined && input.catalog !== null && !commission) {
        return statusResult('locked', null, 'missing-commission');
      }
      var selector = selectorOf(input);
      var continuation = readContinuations(input.continuations);
      var cleared = tokenSet(input.clearedIds);
      var failed = tokenSet(input.failedIds);
      var deferred = tokenSet(input.deferredIds);
      var receipts = tokenSet(input.receiptIds);
      var hasReceipt = hasToken(receipts, input.commissionId);
      var rows = [];

      if (continuation.ok) {
        if (continuation.careerId && continuation.careerId !== input.careerId) {
          return selector.supplied ? invalidTicket('career-mismatch') : statusResult('locked', null, 'career-mismatch');
        }
        for (var i = 0; i < continuation.runs.length; i += 1) {
          var candidate = continuation.runs[i];
          if (!isObject(candidate)) continue;
          if (candidate.careerId !== undefined && candidate.careerId !== input.careerId) continue;
          if (candidate.mode !== undefined && candidate.mode !== mode) continue;
          if (candidate.commissionId === input.commissionId) {
            /* 0.20 冻结形状可省略 careerId；continuations 已是该生涯的只读投影。
               仅在内存副本补齐，绝不修改调用方快照；显式异 careerId 仍会被过滤。 */
            rows.push(candidate.careerId === undefined
              ? Object.assign({}, candidate, { careerId: input.careerId })
              : candidate);
          }
        }
        rows.sort(compareRuns);
      }

      if (selector.supplied) {
        if (!continuation.ok) return invalidTicket(continuation.reason);
        if (mode !== 'commission') return invalidTicket('classic-ticket-not-allowed');
        var selected = null;
        for (var j = 0; j < rows.length; j += 1) {
          if (rowMatchesSelector(rows[j], selector)) {
            selected = rows[j];
            break;
          }
        }
        if (!selected) return invalidTicket('ticket-not-found');
        var selectedError = validateSelectedRun(input, selected, commission, selector, input.careerId, mode);
        if (selectedError) return selectedError;
        if (SUBMITTED_STATUSES.indexOf(selected.status) >= 0) {
          return statusResult('submitted', selected, 'already-submitted');
        }
        if (FAILED_STATUSES.indexOf(selected.status) >= 0) {
          return statusResult('failed', selected, 'run-failed');
        }
        if (readinessOf(input, selected) && selected.status !== 'issued') {
          return statusResult('ready-to-submit', selected, 'objective-met');
        }
        return statusResult(selected.status, selected);
      }

      /* live run 必须先于历史 terminal、deferred/available：暂缓的是接单邀请，不是已在进行的局。 */
      if (rows.length) {
        var live = null;
        for (var n = 0; n < rows.length; n += 1) {
          if (LIVE_STATUSES.indexOf(rows[n].status) >= 0) {
            live = rows[n];
            break;
          }
        }
        if (live) {
          var liveError = validateSelectedRun(input, live, commission, { supplied: false }, input.careerId, mode);
          if (liveError) return liveError;
          if (readinessOf(input, live) && live.status !== 'issued') {
            return statusResult('ready-to-submit', live, 'objective-met');
          }
          return statusResult(live.status, live);
        }
      }

      /* 没有 live 时，同委托 terminal run 是重复提交/失败的真实证据，优先于静态集合。 */
      if (rows.length) {
        var terminal = null;
        for (var k = 0; k < rows.length; k += 1) {
          if (SUBMITTED_STATUSES.indexOf(rows[k].status) >= 0 || FAILED_STATUSES.indexOf(rows[k].status) >= 0) {
            terminal = rows[k];
            break;
          }
        }
        if (terminal && SUBMITTED_STATUSES.indexOf(terminal.status) >= 0) {
          return statusResult('submitted', terminal, 'already-submitted');
        }
        if (terminal) return statusResult('failed', terminal, 'run-failed');
        return invalidTicket('invalid-run-status');
      }

      if (hasToken(cleared, input.commissionId) || hasReceipt) {
        return statusResult('submitted', null, 'already-submitted');
      }
      if (hasToken(failed, input.commissionId)) return statusResult('failed', null, 'commission-failed');

      if (hasToken(deferred, input.commissionId)) return statusResult('deferred', null, 'deferred');
      if (mode !== 'commission') return statusResult('locked', null, 'mode-not-commission');

      var available = tokenSet(input.availableIds);
      if (hasToken(available, input.commissionId)) {
        if (!continuation.ok) return statusResult('locked', null, continuation.reason);
        return statusResult('available');
      }
      return gateResult(input, commission);
    } catch (err) {
      return statusResult('locked', null, 'invalid-input');
    }
  }

  function validReturnTo(value) {
    return (typeof value === 'string' && value.trim().length > 0) || isObject(value);
  }

  function knownInvitation(input, commission) {
    return !!commission || hasToken(tokenSet(input.availableIds), input.commissionId)
      || hasToken(tokenSet(input.deferredIds), input.commissionId)
      || hasToken(tokenSet(input.discoveredIds), input.professionId || (commission && commission.professionId));
  }

  function deriveCommissionId(input) {
    if (validId(input.commissionId)) return input.commissionId;
    var selector = selectorOf(input);
    var continuation = readContinuations(input.continuations);
    if (selector.supplied) {
      if (selector.ticket && validId(selector.ticket.commissionId)) return selector.ticket.commissionId;
      if (!continuation.ok) return null;
      var matches = [];
      for (var i = 0; i < continuation.runs.length; i += 1) {
        var row = continuation.runs[i];
        if (isObject(row) && rowMatchesSelector(row, selector)) matches.push(row);
      }
      if (matches.length === 1 && validId(matches[0].commissionId)) return matches[0].commissionId;
      return null;
    }
    if (continuation.ok) {
      var live = continuation.runs.filter(function (row) {
        return isObject(row) && LIVE_STATUSES.indexOf(row.status) >= 0
          && (row.careerId === undefined || row.careerId === input.careerId)
          && (row.mode === undefined || row.mode === modeOf(input));
      });
      if (live.length === 1 && validId(live[0].commissionId)) return live[0].commissionId;
    }
    var available = listValues(input.availableIds).filter(validId).sort();
    if (available.length === 1) return available[0];
    return null;
  }

  function chooseAction(input) {
    try {
      if (!isObject(input)) return noAction('invalid-input');
      if (input.cancel === true || input.dismissed === true || input.returnRequested === true) {
        return validReturnTo(input.returnTo)
          ? { kind: 'return-to' }
          : noAction('return-target-missing');
      }
      var commissionId = deriveCommissionId(input);
      if (!validId(commissionId)) {
        if (selectorOf(input).supplied) return noAction('invalid-ticket');
        if (validReturnTo(input.returnTo)) return { kind: 'return-to' };
        return noAction('missing-commission-id');
      }
      var scoped = {};
      Object.keys(input).forEach(function (key) { scoped[key] = input[key]; });
      scoped.commissionId = commissionId;
      var result = commissionStatus(scoped);
      var run = result.run || null;
      var reason = result.reason || result.status;

      if (input.defer === true || input.deferInvitation === true) {
        var commission = commissionFromCatalog(input.catalog, commissionId);
        if ((result.status === 'not-accepted' || result.status === 'not-discovered' || result.status === 'deferred' || result.status === 'available')
          && knownInvitation(scoped, commission)) {
          return action('defer-invitation', commissionId, null, 'invitation-deferred');
        }
        return noAction(result.status === 'issued' || result.status === 'active' || result.status === 'ready-to-submit'
          ? 'live-run-must-resume'
          : reason);
      }

      if (result.status === 'invalid-ticket') return noAction('invalid-ticket');
      if (result.status === 'available') return action('start-commission', commissionId);
      if (result.status === 'issued' || result.status === 'active') return action('resume-commission', commissionId, run);
      if (result.status === 'ready-to-submit') return action('submit-commission', commissionId, run);
      if (result.status === 'submitted') return action('view-receipt', commissionId, run);
      if (result.status === 'deferred') {
        if (input.resumeDeferred === true
          && hasToken(tokenSet(input.availableIds), commissionId)
          && readContinuations(input.continuations).ok) {
          return action('start-commission', commissionId);
        }
        return noAction('deferred');
      }
      if (result.status === 'failed') return noAction('commission-failed');
      if (validReturnTo(input.returnTo)) return { kind: 'return-to' };
      return noAction(reason);
    } catch (err) {
      return noAction('invalid-input');
    }
  }

  return Object.freeze({
    STATUSES: STATUSES,
    ACTION_KINDS: ACTION_KINDS,
    commissionStatus: commissionStatus,
    chooseAction: chooseAction,
  });
});
