/*!
 * StudioKit Arcade Career — 0.25.0 continuity resolver (D08).
 * Pure UMD: no DOM, storage, network, clock or writes. The caller supplies
 * committed facts; this module only selects already-authored strings.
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

  var SPECIAL = {
    E01: ['star-raid.firstArrival'],
  };

  function isObject(value) { return !!value && typeof value === 'object' && !Array.isArray(value); }

  function normalizeContent(content) {
    if (!isObject(content) || !Array.isArray(content.crossovers) || !isObject(content.states)) return null;
    return content;
  }

  function requiredFacts(row) {
    if (!isObject(row)) return [];
    var fact = typeof row.fact === 'string' ? row.fact : '';
    var found = fact.match(/[a-z0-9-]+\.T[1-6]/g) || [];
    if (SPECIAL[row.id]) found = found.concat(SPECIAL[row.id]);
    return found.filter(function (item, index, all) { return all.indexOf(item) === index; });
  }

  function resolveCrossover(content, id, input) {
    var rows = normalizeContent(content) ? content.crossovers : [];
    var row = rows.filter(function (item) { return isObject(item) && item.id === id; })[0] || null;
    if (!row) return null;
    var acceptedGames = Array.isArray(input.acceptedGameIds) ? input.acceptedGameIds : [];
    var gameByProfession = isObject(input.gameByProfession) ? input.gameByProfession : {};
    var accepted = Array.isArray(input.acceptedProfessionIds) ? input.acceptedProfessionIds : [];
    accepted.forEach(function (professionId) {
      if (typeof gameByProfession[professionId] === 'string' && acceptedGames.indexOf(gameByProfession[professionId]) < 0) {
        acceptedGames.push(gameByProfession[professionId]);
      }
    });
    var facts = input.facts && typeof input.facts === 'object' ? input.facts : {};
    var required = requiredFacts(row);
    var allAccepted = required.every(function (token) { return acceptedGames.indexOf(token.split('.')[0]) >= 0; });
    if (!allAccepted) return null;
    var met = required.every(function (token) { return facts[token] === true; });
    return {
      id: id,
      text: met ? row.conditional : row.fallback,
      conditional: met,
      requiredFacts: required,
    };
  }

  function resolveState(content, key) {
    var states = normalizeContent(content) ? content.states : null;
    if (!states || !Object.prototype.hasOwnProperty.call(states, key)) return null;
    var row = states[key];
    return { key: key, text: row.text || '', cta: row.cta || '' };
  }

  return Object.freeze({
    resolveCrossover: resolveCrossover,
    resolveState: resolveState,
    requiredFacts: requiredFacts,
  });
}));
