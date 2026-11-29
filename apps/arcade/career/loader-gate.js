/*!
 * StudioKit Arcade Career — pure loader readiness gate (0.24.6 C00).
 *
 * UMD: window.ArcadeCareer.loaderGate in a browser; module.exports in Node.
 * The caller owns all I/O and supplies explicit finite `now` values:
 *   begin(key, { now }), retry(key, { now })
 *   success(key, value, { now, attempt }), failure(key, reason, { now, attempt })
 * A finite number may be used instead of { now }. `attempt` is optional, but should
 * be echoed from begin() when an older request may settle after a retry.
 *
 * Invalid input never throws and never changes existing state. Values are opaque:
 * they are retained by reference, never inspected or mutated. Public snapshots do
 * not expose internal timestamps. No timers, wall-clock reads, I/O, or persistence.
 */
(function (root, factory) {
  'use strict';

  var api = factory();
  if (typeof module === 'object' && module !== null && module.exports) {
    module.exports = api;
  }
  if (root && typeof root === 'object') {
    try {
      if (!root.ArcadeCareer || typeof root.ArcadeCareer !== 'object') {
        root.ArcadeCareer = {};
      }
      root.ArcadeCareer.loaderGate = api;
    } catch (ignored) {
      /* A hostile global must not make this pure module fail to load. */
    }
  }
}(typeof window !== 'undefined' ? window : null, function () {
  'use strict';

  var KEY_LIMIT = 200;
  var REASON_LIMIT = 500;
  var MAX_ATTEMPT = 9007199254740991;
  var entries = Object.create(null);

  function validKey(key) {
    return typeof key === 'string' && key.length > 0 && key.length <= KEY_LIMIT && key.trim().length > 0;
  }

  function idle() {
    return { state: 'idle', attempt: 0 };
  }

  function snapshot(entry) {
    if (!entry) return idle();
    var result = { state: entry.state, attempt: entry.attempt };
    if (entry.state === 'ready') result.value = entry.value;
    if (entry.state === 'error') result.reason = entry.reason;
    return result;
  }

  function status(key) {
    return snapshot(validKey(key) ? entries[key] : null);
  }

  function readContext(input) {
    var context = input;
    if (typeof input === 'number') context = { now: input };
    if (!context || typeof context !== 'object' || Array.isArray(context)) return null;
    var now = context.now;
    var attempt = context.attempt;
    if (typeof now !== 'number' || !isFinite(now)) return null;
    if (attempt !== undefined && (
      typeof attempt !== 'number' || !isFinite(attempt) || Math.floor(attempt) !== attempt ||
      attempt < 1 || attempt > MAX_ATTEMPT
    )) return null;
    return { now: now, attempt: attempt };
  }

  function currentAfterBadInput(key) {
    return status(key);
  }

  function begin(key, input) {
    if (!validKey(key)) return idle();
    try {
      var context = readContext(input);
      if (!context) return currentAfterBadInput(key);
      var previous = entries[key];
      if (previous && context.now < previous.lastAt) return snapshot(previous);
      if (previous && (previous.state === 'loading' || previous.state === 'ready')) {
        return snapshot(previous);
      }
      var attempt = previous ? previous.attempt + 1 : 1;
      if (attempt > MAX_ATTEMPT) return snapshot(previous);
      var entry = { state: 'loading', attempt: attempt, startedAt: context.now, lastAt: context.now };
      entries[key] = entry;
      return snapshot(entry);
    } catch (ignored) {
      return currentAfterBadInput(key);
    }
  }

  function success(key, value, input) {
    if (!validKey(key)) return idle();
    try {
      var context = readContext(input);
      var entry = entries[key];
      if (!context || !entry || entry.state !== 'loading') return snapshot(entry);
      if (context.now < entry.lastAt || context.now < entry.startedAt) return snapshot(entry);
      if (context.attempt !== undefined && context.attempt !== entry.attempt) return snapshot(entry);
      entry.state = 'ready';
      entry.value = value;
      entry.lastAt = context.now;
      return snapshot(entry);
    } catch (ignored) {
      return currentAfterBadInput(key);
    }
  }

  function failure(key, reason, input) {
    if (!validKey(key)) return idle();
    if (typeof reason !== 'string' || reason.trim().length === 0 || reason.length > REASON_LIMIT) {
      return currentAfterBadInput(key);
    }
    try {
      var context = readContext(input);
      var entry = entries[key];
      if (!context || !entry || entry.state !== 'loading') return snapshot(entry);
      if (context.now < entry.lastAt || context.now < entry.startedAt) return snapshot(entry);
      if (context.attempt !== undefined && context.attempt !== entry.attempt) return snapshot(entry);
      entry.state = 'error';
      entry.reason = reason;
      entry.lastAt = context.now;
      return snapshot(entry);
    } catch (ignored) {
      return currentAfterBadInput(key);
    }
  }

  function retry(key, input) {
    if (!validKey(key)) return idle();
    var entry = entries[key];
    if (!entry || entry.state !== 'error') return snapshot(entry);
    return begin(key, input);
  }

  return {
    begin: begin,
    success: success,
    failure: failure,
    status: status,
    retry: retry,
  };
}));
