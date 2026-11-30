/*!
 * StudioKit Arcade Career — 0.25.0 continuity resolver (D08).
 * Pure UMD: no DOM, storage, network, clock or writes. The caller supplies
 * committed facts plus the real arrival/start/receipt trigger; this module only
 * selects already-authored strings.
 */
(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module === 'object' && module && module.exports) module.exports = api;
  if (root && typeof root === 'object') {
    root.ArcadeCareer = root.ArcadeCareer || {};
    root.ArcadeCareer.storyContinuity = api;
  }
}(typeof window !== 'undefined' ? window : null, function () {
  'use strict';

  function isObject(value) { return !!value && typeof value === 'object' && !Array.isArray(value); }

  function isIdentifier(value) {
    return typeof value === 'string' && /^[a-z0-9-]+\.[A-Za-z0-9-]+$/.test(value);
  }

  function validTrigger(trigger) {
    if (!isObject(trigger)) return false;
    if (Object.keys(trigger).some(function (key) { return key !== 'kind' && key !== 'gameId' && key !== 'commissionId'; })) return false;
    if (trigger.kind === 'arrival') return typeof trigger.gameId === 'string' && /^[a-z0-9-]+$/.test(trigger.gameId) && !Object.prototype.hasOwnProperty.call(trigger, 'commissionId');
    if (trigger.kind === 'commission-start' || trigger.kind === 'receipt') return isIdentifier(trigger.commissionId) && !Object.prototype.hasOwnProperty.call(trigger, 'gameId');
    return false;
  }

  function requiredFacts(row) {
    if (!isObject(row)) return [];
    if (!Array.isArray(row.requiredFacts) || row.requiredFacts.length === 0) return [];
    return row.requiredFacts.filter(function (item, index, all) {
      return isIdentifier(item) && all.indexOf(item) === index;
    });
  }

  function validateContent(content) {
    if (!isObject(content) || !Array.isArray(content.crossovers) || !isObject(content.states)) return null;
    var ids = Object.create(null);
    var valid = content.crossovers.every(function (row) {
      if (!isObject(row) || !/^E[0-9]{2}$/.test(row.id) || ids[row.id]) return false;
      if (!validTrigger(row.trigger) || !Array.isArray(row.requiredFacts) || row.requiredFacts.length === 0) return false;
      if (requiredFacts(row).length !== row.requiredFacts.length) return false;
      if (row.trigger.kind !== 'arrival' && requiredFacts(row).some(function (token) { return token.split('.')[0] === row.trigger.commissionId.split('.')[0]; })) return false;
      if (typeof row.conditional !== 'string' || !row.conditional || typeof row.fallback !== 'string' || !row.fallback) return false;
      ids[row.id] = true;
      return true;
    });
    return valid ? content : null;
  }

  function findRow(content, id) {
    if (typeof id !== 'string') return null;
    return content.crossovers.filter(function (row) { return row.id === id; })[0] || null;
  }

  function sameTrigger(left, right) {
    if (!validTrigger(left) || !validTrigger(right) || left.kind !== right.kind) return false;
    return left.kind === 'arrival' ? left.gameId === right.gameId : left.commissionId === right.commissionId;
  }

  function resolveCrossover(content, id, input) {
    var validContent = validateContent(content);
    if (!validContent || !isObject(input) || !validTrigger(input.trigger)) return null;
    var row = findRow(validContent, id);
    if (!row) return null;
    if (!sameTrigger(row.trigger, input.trigger)) return null;
    var acceptedGames = Array.isArray(input.acceptedGameIds) ? input.acceptedGameIds : null;
    if (!acceptedGames || acceptedGames.some(function (gameId) { return typeof gameId !== 'string' || !gameId; })) return null;
    var facts = isObject(input.facts) ? input.facts : null;
    if (!facts) return null;
    var required = requiredFacts(row);
    var games = [row.trigger.kind === 'arrival' ? row.trigger.gameId : row.trigger.commissionId.split('.')[0]];
    required.forEach(function (token) { games.push(token.split('.')[0]); });
    games = games.filter(function (gameId, index, all) { return all.indexOf(gameId) === index; });
    if (!games.every(function (gameId) { return acceptedGames.indexOf(gameId) >= 0; })) return null;
    var met = required.every(function (token) { return Object.prototype.hasOwnProperty.call(facts, token) && facts[token] === true; });
    return {
      id: id,
      text: met ? row.conditional : row.fallback,
      conditional: met,
      requiredFacts: required,
    };
  }

  function triggerOf(content, id) {
    var validContent = validateContent(content);
    var row = validContent ? findRow(validContent, id) : null;
    if (!row) return null;
    var trigger = row.trigger;
    return trigger.kind === 'arrival'
      ? { kind: trigger.kind, gameId: trigger.gameId }
      : { kind: trigger.kind, commissionId: trigger.commissionId };
  }

  function resolveState(content, key) {
    var states = validateContent(content) ? content.states : null;
    if (!states || !Object.prototype.hasOwnProperty.call(states, key)) return null;
    var row = states[key];
    return { key: key, text: row.text || '', cta: row.cta || '' };
  }

  return Object.freeze({
    resolveCrossover: resolveCrossover,
    resolveState: resolveState,
    requiredFacts: requiredFacts,
    triggerOf: triggerOf,
  });
}));
