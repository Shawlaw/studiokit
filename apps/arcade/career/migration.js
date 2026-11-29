/*!
 * StudioKit Arcade Life — legacy snapshot migration planner (0.24.6 C01).
 *
 * Pure UMD: window.ArcadeCareer.migration / module.exports.
 * No DOM, storage, network, clock, random source, reward, or ticket side effects.
 *
 * plan(input) accepts a career backup snapshot, or {snapshot, catalog}. It only
 * plans additive profession-v1 fields inside an existing state/discovery row.
 * apply(snapshot, plan) returns a detached snapshot and applies only that row.
 * Missing discovery rows, current/future versions, and damaged input are no-ops.
 */
(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && module && module.exports) {
    module.exports = factory();
    return;
  }
  root.ArcadeCareer = root.ArcadeCareer || {};
  root.ArcadeCareer.migration = factory();
})(typeof window !== 'undefined' ? window : globalThis, function migrationFactory() {
  'use strict';

  var FORMAT = 'studiokit-arcade-career';
  var SCHEMA_VERSION = 1;
  var PROFESSION_VERSION = 1;
  var MAX_ROWS = 20000;
  var STORES = ['profiles', 'state', 'discovery', 'runs', 'claims', 'ledgers', 'balances', 'inventory', 'equipment', 'quests', 'migrations'];
  var STORE_SET = Object.create(null);
  var META_SET = { format: true, careerSchemaVersion: true, contentVersion: true, rulesetVersion: true, exportedAt: true, catalog: true };
  var KEY_FIELDS = {
    profiles: ['careerId'],
    state: ['key'],
    discovery: ['clueId'],
    runs: ['runId'],
    claims: ['runId'],
    ledgers: ['txId'],
    balances: ['careerId'],
    inventory: ['careerId', 'itemId'],
    equipment: ['careerId'],
    quests: ['careerId', 'nodeId'],
    migrations: ['id'],
  };
  var LIVE_STATUSES = ['issued', 'active', 'ready-to-submit'];
  var ACCEPTED_STATES = ['accepted', 'developed', 'completed'];
  var DISCOVERED_STATES = ['glimpsed', 'read', 'accepted', 'developed', 'completed'];
  var EXTENSION_FIELDS = ['professionVersion', 'firstDiscoveredGameId', 'acceptedOriginGameId', 'activeProfessionId', 'narrativeCursor', 'storyEvents', 'professionProgress', 'updatedAt'];
  var PROGRESS_FIELDS = ['state', 'paused', 'discoveredAt', 'readAt', 'acceptedAt', 'completedAt', 'firstArrivalPending', 'firstArrivalAt'];
  var EXTENSION_SET = Object.create(null);
  var PROGRESS_SET = Object.create(null);
  var ID_RE = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,119}$/;
  var GAME_RE = /^[a-z0-9][a-z0-9._-]{1,79}$/;
  var ISO_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?(?:Z|[+-]\d{2}:\d{2})$/;

  STORES.forEach(function (name) { STORE_SET[name] = true; });
  EXTENSION_FIELDS.forEach(function (name) { EXTENSION_SET[name] = true; });
  PROGRESS_FIELDS.forEach(function (name) { PROGRESS_SET[name] = true; });

  function hasOwn(value, key) {
    return !!value && Object.prototype.hasOwnProperty.call(value, key);
  }

  function isObject(value) {
    return !!value && typeof value === 'object' && !Array.isArray(value);
  }

  function validId(value) {
    return typeof value === 'string' && ID_RE.test(value);
  }

  function validGameId(value) {
    return typeof value === 'string' && GAME_RE.test(value);
  }

  function iso(value) {
    return typeof value === 'string' && ISO_RE.test(value) && Number.isFinite(Date.parse(value)) ? value : null;
  }

  function clone(value) {
    if (value === undefined) return undefined;
    try {
      var text = JSON.stringify(value);
      return typeof text === 'string' ? JSON.parse(text) : undefined;
    } catch (err) {
      return undefined;
    }
  }

  function sameJson(a, b) {
    return JSON.stringify(a) === JSON.stringify(b);
  }

  function rows(value, name) {
    return Array.isArray(value[name]) ? value[name] : [];
  }

  function reason(code, path, detail) {
    var out = { code: code };
    if (path) out.path = path;
    if (detail) out.detail = detail;
    return out;
  }

  function emptyPlan(reasons, preserved) {
    return { writes: [], preserved: preserved || [], reasons: reasons || [] };
  }

  function rowKey(name, row) {
    var fields = KEY_FIELDS[name] || [];
    return fields.map(function (field) { return row[field]; });
  }

  function keyId(parts) {
    return parts.map(String).join('\u0000');
  }

  function validateSnapshot(raw) {
    if (!isObject(raw)) return { ok: false, code: 'invalid-input', path: 'snapshot' };
    var snapshot = clone(raw);
    if (!isObject(snapshot)) return { ok: false, code: 'invalid-input', path: 'snapshot' };
    if (hasOwn(snapshot, 'format') && snapshot.format !== FORMAT) {
      return { ok: false, code: 'bad-format', path: 'format' };
    }
    if (hasOwn(snapshot, 'careerSchemaVersion')) {
      var version = snapshot.careerSchemaVersion;
      if (!Number.isInteger(version) || version < 0) return { ok: false, code: 'bad-version', path: 'careerSchemaVersion' };
      if (version > SCHEMA_VERSION) return { ok: false, code: 'future-version', path: 'careerSchemaVersion' };
      if (version < SCHEMA_VERSION) return { ok: false, code: 'no-migration', path: 'careerSchemaVersion' };
    }
    if (snapshot.format === FORMAT) {
      for (var s = 0; s < STORES.length; s += 1) {
        var store = STORES[s];
        if (!hasOwn(snapshot, store) && store !== 'migrations') {
          return { ok: false, code: 'missing-store', path: store };
        }
      }
    }
    var unknownStores = Object.keys(snapshot).filter(function (key) {
      return !STORE_SET[key] && !META_SET[key] && Array.isArray(snapshot[key]);
    });
    if (unknownStores.length) return { ok: false, code: 'unknown-store', path: unknownStores[0] };
    for (var i = 0; i < STORES.length; i += 1) {
      var name = STORES[i];
      if (!hasOwn(snapshot, name)) continue;
      var list = snapshot[name];
      if (!Array.isArray(list)) return { ok: false, code: 'bad-store', path: name };
      if (list.length > MAX_ROWS) return { ok: false, code: 'too-many-rows', path: name };
      var seen = Object.create(null);
      for (var j = 0; j < list.length; j += 1) {
        var row = list[j];
        if (!isObject(row)) return { ok: false, code: 'bad-record', path: name + '[' + j + ']' };
        var parts = rowKey(name, row);
        if (!parts.every(function (part) { return typeof part === 'string' && part.length > 0; })) {
          return { ok: false, code: 'bad-record-key', path: name + '[' + j + ']' };
        }
        var id = keyId(parts);
        if (seen[id]) return { ok: false, code: 'duplicate-key', path: name + '[' + j + ']' };
        seen[id] = true;
      }
    }
    return { ok: true, snapshot: snapshot };
  }

  function validateExtension(value) {
    var objectFields = ['narrativeCursor', 'storyEvents', 'professionProgress'];
    for (var i = 0; i < objectFields.length; i += 1) {
      if (hasOwn(value, objectFields[i]) && !isObject(value[objectFields[i]])) return objectFields[i];
    }
    var gameFields = ['firstDiscoveredGameId', 'acceptedOriginGameId'];
    for (var j = 0; j < gameFields.length; j += 1) {
      if (hasOwn(value, gameFields[j]) && value[gameFields[j]] !== null && !validGameId(value[gameFields[j]])) return gameFields[j];
    }
    if (hasOwn(value, 'activeProfessionId') && value.activeProfessionId !== null && !validId(value.activeProfessionId)) return 'activeProfessionId';
    return null;
  }

  function catalogMaps(catalog) {
    var maps = { games: Object.create(null), professions: Object.create(null), clues: Object.create(null), commissions: Object.create(null), available: false };
    if (!isObject(catalog)) return maps;
    maps.available = true;
    (Array.isArray(catalog.games) ? catalog.games : []).forEach(function (game) {
      if (!isObject(game) || !validGameId(game.gameId)) return;
      maps.games[game.gameId] = Array.isArray(game.professions) ? game.professions.filter(validId) : [];
    });
    (Array.isArray(catalog.professions) ? catalog.professions : []).forEach(function (profession) {
      if (isObject(profession) && validId(profession.professionId)) maps.professions[profession.professionId] = true;
    });
    (Array.isArray(catalog.clues) ? catalog.clues : []).forEach(function (clue) {
      if (isObject(clue) && validId(clue.clueId)) maps.clues[clue.clueId] = clue;
    });
    (Array.isArray(catalog.commissions) ? catalog.commissions : []).forEach(function (commission) {
      if (isObject(commission) && validId(commission.commissionId)) maps.commissions[commission.commissionId] = commission;
    });
    return maps;
  }

  function knownProfession(maps, id) {
    return validId(id) && (!maps.available || maps.professions[id] === true);
  }

  function knownGame(maps, id) {
    return validGameId(id) && (!maps.available || hasOwn(maps.games, id));
  }

  function gameForProfession(maps, professionId) {
    if (!maps.available) return null;
    var found = Object.keys(maps.games).filter(function (gameId) {
      return maps.games[gameId].indexOf(professionId) >= 0;
    }).sort();
    return found.length === 1 ? found[0] : null;
  }

  function clueFacts(snapshot) {
    var out = Object.create(null);
    rows(snapshot, 'discovery').forEach(function (row) {
      if (!isObject(row) || !validId(row.clueId)) return;
      out[row.clueId] = Object.assign({}, row);
    });
    rows(snapshot, 'state').forEach(function (row) {
      if (!isObject(row) || row.key !== 'discovery' || !isObject(row.value) || !isObject(row.value.clues)) return;
      var clues = row.value.clues;
      if (Array.isArray(clues)) {
        clues.forEach(function (fact) {
          if (isObject(fact) && validId(fact.clueId)) out[fact.clueId] = Object.assign({}, out[fact.clueId] || {}, fact);
        });
        return;
      }
      Object.keys(clues).forEach(function (clueId) {
        if (!isObject(clues[clueId])) return;
        out[clueId] = Object.assign({}, out[clueId] || {}, clues[clueId], { clueId: clueId });
      });
    });
    return out;
  }

  function selectProfile(snapshot) {
    var profiles = rows(snapshot, 'profiles');
    var pointers = rows(snapshot, 'state').filter(function (row) { return isObject(row) && row.key === 'career'; });
    if (pointers.length > 1) return { ok: false, code: 'ambiguous-career' };
    if (pointers.length === 1) {
      var pointer = pointers[0];
      if (!isObject(pointer.value) || !validId(pointer.value.careerId)) return { ok: false, code: 'bad-career-pointer' };
      var found = profiles.find(function (row) { return isObject(row) && row.careerId === pointer.value.careerId; });
      if (!found) return { ok: false, code: 'orphan-career-pointer' };
      return { ok: true, profile: found, careerId: found.careerId };
    }
    if (profiles.length === 1 && isObject(profiles[0]) && validId(profiles[0].careerId)) {
      var complete = rows(snapshot, 'balances').some(function (row) { return isObject(row) && row.careerId === profiles[0].careerId; });
      return complete
        ? { ok: true, profile: profiles[0], careerId: profiles[0].careerId }
        : { ok: false, code: 'incomplete-legacy-profile' };
    }
    if (profiles.length > 1) return { ok: false, code: 'ambiguous-career' };
    return { ok: true, profile: null, careerId: null };
  }

  function inCareer(row, careerId) {
    return isObject(row) && !!careerId && row.careerId === careerId;
  }

  function evidenceTime(row) {
    if (!isObject(row)) return null;
    return iso(row.at) || iso(row.acceptedAt) || iso(row.clearedAt) || iso(row.claimedAt)
      || iso(row.settledAt) || iso(row.createdAt) || iso(row.issuedAt) || iso(row.updatedAt);
  }

  function addEvidence(evidence, professionId, at, source, gameId, maps) {
    if (!knownProfession(maps, professionId)) return;
    var stamp = iso(at);
    var prior = evidence[professionId];
    if (!prior || (stamp && (!prior.at || Date.parse(stamp) < Date.parse(prior.at)))) {
      evidence[professionId] = { at: stamp, source: source, gameId: knownGame(maps, gameId) ? gameId : null };
    }
  }

  function progressRow(at, state, extra) {
    var out = {
      state: state,
      paused: false,
      discoveredAt: at,
      readAt: null,
      acceptedAt: null,
      completedAt: null,
      firstArrivalPending: false,
      firstArrivalAt: null,
    };
    if (isObject(extra)) Object.keys(extra).forEach(function (key) { out[key] = clone(extra[key]); });
    return out;
  }

  function deriveClues(facts, maps, progress, reasons) {
    Object.keys(facts).sort().forEach(function (clueId) {
      var fact = facts[clueId];
      var catalogClue = maps.clues[clueId] || null;
      var sourceGame = knownGame(maps, fact.sourceGame) ? fact.sourceGame
        : catalogClue && knownGame(maps, catalogClue.gameId) ? catalogClue.gameId : null;
      var explicit = validId(fact.professionId) ? fact.professionId : catalogClue && validId(catalogClue.professionId) ? catalogClue.professionId : null;
      var ids = explicit ? [explicit] : sourceGame && maps.available && maps.games[sourceGame] && maps.games[sourceGame].length === 1 ? maps.games[sourceGame] : [];
      var seenAt = iso(fact.seenAt) || iso(fact.openedAt);
      var openedAt = iso(fact.openedAt);
      ids.forEach(function (professionId) {
        if (!knownProfession(maps, professionId)) return;
        if (!hasOwn(progress, professionId)) {
          progress[professionId] = progressRow(seenAt, openedAt ? 'read' : 'glimpsed');
          if (openedAt) progress[professionId].readAt = openedAt;
        }
      });
      if (!ids.length && (explicit || sourceGame)) reasons.push(reason('unknown-clue-mapping', 'discovery.clues.' + clueId));
      if ((fact.openedAt !== undefined && fact.openedAt !== null && !openedAt) || (fact.seenAt !== undefined && fact.seenAt !== null && !seenAt)) {
        reasons.push(reason('unknown-time', 'discovery.clues.' + clueId));
      }
    });
  }

  function deriveAcceptance(snapshot, careerId, maps, progress, reasons) {
    var evidence = Object.create(null);
    var profile = selectProfile(snapshot);
    if (!profile.ok || !profile.profile) return evidence;
    var row = profile.profile;
    (Array.isArray(row.acceptedProfessionIds) ? row.acceptedProfessionIds : []).forEach(function (professionId) {
      var at = row.acceptedAt && isObject(row.acceptedAt) ? row.acceptedAt[professionId] : null;
      addEvidence(evidence, professionId, at, 'profile', row.originGameId, maps);
    });
    ['quests', 'claims', 'runs'].forEach(function (store) {
      rows(snapshot, store).filter(function (entry) { return inCareer(entry, careerId); }).forEach(function (entry) {
        var commissionId = validId(entry.commissionId) ? entry.commissionId : validId(entry.nodeId) ? entry.nodeId : null;
        var commission = commissionId ? maps.commissions[commissionId] : null;
        var professionId = validId(entry.professionId) ? entry.professionId : commission && validId(commission.professionId) ? commission.professionId : null;
        if (!professionId) return;
        if (store === 'runs') {
          var status = typeof entry.status === 'string' ? entry.status : '';
          if (['failed', 'abandoned', 'cancelled', 'canceled', 'expired', 'draft'].indexOf(status) >= 0) return;
          if (entry.mode && entry.mode !== 'commission') return;
        }
        if (store === 'quests' && ['accepted', 'active', 'issued', 'cleared', 'completed'].indexOf(entry.status) < 0) return;
        var gameId = entry.gameId || (commission && commission.gameId) || null;
        addEvidence(evidence, professionId, evidenceTime(entry), store.slice(0, -1), gameId, maps);
      });
    });
    Object.keys(evidence).sort().forEach(function (professionId) {
      if (hasOwn(progress, professionId)) return;
      var fact = evidence[professionId];
      progress[professionId] = progressRow(fact.at, 'accepted');
      progress[professionId].acceptedAt = fact.at;
      if (!fact.at) reasons.push(reason('unknown-time', 'professionProgress.' + professionId + '.acceptedAt'));
    });
    return evidence;
  }

  function acceptedProgress(progress) {
    return Object.keys(progress).filter(function (id) {
      return isObject(progress[id]) && ACCEPTED_STATES.indexOf(progress[id].state) >= 0;
    });
  }

  function deriveOrigin(profile, progress, evidence, maps, reasons) {
    var accepted = acceptedProgress(progress);
    if (!accepted.length) return null;
    if (profile && knownGame(maps, profile.originGameId)) return profile.originGameId;
    var candidates = [];
    accepted.forEach(function (professionId) {
      var fact = evidence[professionId];
      var at = isObject(progress[professionId]) ? iso(progress[professionId].acceptedAt) : null;
      var gameId = fact && knownGame(maps, fact.gameId) ? fact.gameId : gameForProfession(maps, professionId);
      if (at && gameId) candidates.push({ at: at, gameId: gameId, professionId: professionId });
    });
    if (!candidates.length) {
      reasons.push(reason('unknown-origin'));
      return null;
    }
    candidates.sort(function (a, b) {
      var delta = Date.parse(a.at) - Date.parse(b.at);
      return delta || (a.gameId < b.gameId ? -1 : a.gameId > b.gameId ? 1 : 0);
    });
    var earliest = candidates[0];
    var tied = candidates.filter(function (item) { return Date.parse(item.at) === Date.parse(earliest.at); });
    if (tied.some(function (item) { return item.gameId !== earliest.gameId; })) {
      reasons.push(reason('ambiguous-origin'));
      return null;
    }
    return earliest.gameId;
  }

  function preservedList(snapshot, writePlanned) {
    var out = ['format', 'careerSchemaVersion', 'runs', 'claims', 'ledgers', 'balances', 'inventory', 'equipment', 'quests', 'migrations', 'flags', 'assets', 'timestamps', 'unknown-fields'];
    if (!writePlanned) out.push('discovery');
    else out.push('discovery:legacy-fields');
    rows(snapshot, 'profiles').forEach(function (row) {
      if (isObject(row) && validId(row.careerId)) out.push('career:' + row.careerId);
    });
    rows(snapshot, 'runs').forEach(function (row) {
      if (isObject(row) && validId(row.runId)) out.push('run:' + row.runId);
    });
    rows(snapshot, 'claims').forEach(function (row) {
      if (isObject(row) && validId(row.runId)) out.push('receipt:' + row.runId);
    });
    return out;
  }

  function planCore(input) {
    var wrapped = isObject(input) && isObject(input.snapshot);
    var raw = wrapped ? input.snapshot : input;
    var validated = validateSnapshot(raw);
    if (!validated.ok) return emptyPlan([reason(validated.code, validated.path)]);
    var snapshot = validated.snapshot;
    var catalog = wrapped ? input.catalog : snapshot.catalog;
    var maps = catalogMaps(catalog);
    var preserved = preservedList(snapshot, false);
    var discoveryRows = rows(snapshot, 'state').filter(function (row) { return isObject(row) && row.key === 'discovery'; });
    if (discoveryRows.length > 1) return emptyPlan([reason('duplicate-key', 'state.discovery')], preserved);
    if (!discoveryRows.length) return emptyPlan([reason('missing-discovery-row')], preserved);
    var discoveryRow = discoveryRows[0];
    if (!isObject(discoveryRow.value)) return emptyPlan([reason('bad-discovery-value', 'state.discovery.value')], preserved);
    var value = discoveryRow.value;
    var badExtension = validateExtension(value);
    if (badExtension) return emptyPlan([reason('bad-discovery-extension', 'state.discovery.value.' + badExtension)], preserved);
    if (hasOwn(value, 'professionVersion')) {
      var professionVersion = value.professionVersion;
      if (!Number.isInteger(professionVersion) || professionVersion < 1) return emptyPlan([reason('bad-profession-version', 'state.discovery.value.professionVersion')], preserved);
      if (professionVersion > PROFESSION_VERSION) return emptyPlan([reason('future-version', 'state.discovery.value.professionVersion')], preserved);
      return emptyPlan([reason('already-current')], preserved);
    }
    var selected = selectProfile(snapshot);
    if (!selected.ok) return emptyPlan([reason(selected.code)], preserved);
    var facts = clueFacts(snapshot);
    var hasFacts = Object.keys(facts).length > 0;
    var hasCareer = !!selected.profile;
    var liveRuns = rows(snapshot, 'runs').filter(function (row) { return inCareer(row, selected.careerId) && LIVE_STATUSES.indexOf(row.status) >= 0; });
    var ending = rows(snapshot, 'claims').some(function (row) { return inCareer(row, selected.careerId) && typeof row.commissionId === 'string' && row.commissionId.indexOf('ending.') === 0; })
      || rows(snapshot, 'ledgers').some(function (row) { return inCareer(row, selected.careerId) && row.kind === 'ending'; })
      || rows(snapshot, 'quests').some(function (row) { return inCareer(row, selected.careerId) && /(?:^|:)C5\.star_tower_resolved$/.test(row.nodeId || ''); });
    var chapterDone = rows(snapshot, 'quests').some(function (row) {
      return inCareer(row, selected.careerId) && /(?:^|:)C[0-5]\./.test(row.nodeId || '') && ['cleared', 'completed'].indexOf(row.status) >= 0;
    });
    if (!hasCareer && !hasFacts && !liveRuns.length && !ending && !chapterDone) {
      return emptyPlan([reason('not-found')], preserved);
    }

    var reasons = [];
    if (!maps.available) reasons.push(reason('catalog-unavailable'));
    var progress = isObject(value.professionProgress) ? clone(value.professionProgress) : Object.create(null);
    if (!isObject(value.professionProgress)) progress = Object.create(null);
    deriveClues(facts, maps, progress, reasons);
    var evidence = deriveAcceptance(snapshot, selected.careerId, maps, progress, reasons);
    var nextValue = clone(value);
    nextValue.professionVersion = PROFESSION_VERSION;
    if (!hasOwn(value, 'firstDiscoveredGameId')) {
      nextValue.firstDiscoveredGameId = knownGame(maps, value.firstSourceGame) ? value.firstSourceGame : null;
    }
    if (!hasOwn(value, 'acceptedOriginGameId')) {
      nextValue.acceptedOriginGameId = deriveOrigin(selected.profile, progress, evidence, maps, reasons);
    }
    if (!hasOwn(value, 'activeProfessionId')) {
      var explicitActive = selected.profile && validId(selected.profile.activeProfessionId) ? selected.profile.activeProfessionId : null;
      nextValue.activeProfessionId = explicitActive && hasOwn(progress, explicitActive) && ACCEPTED_STATES.indexOf(progress[explicitActive].state) >= 0 ? explicitActive : null;
    }
    if (!hasOwn(value, 'narrativeCursor')) nextValue.narrativeCursor = { chapterId: 'C0', nodeId: null };
    if (!hasOwn(value, 'storyEvents')) nextValue.storyEvents = {};
    if (!hasOwn(value, 'professionProgress')) {
      nextValue.professionProgress = clone(progress);
    } else {
      Object.keys(progress).forEach(function (id) {
        if (!hasOwn(value.professionProgress, id)) {
          nextValue.professionProgress[id] = clone(progress[id]);
          reasons.push(reason('additive-progress', 'professionProgress.' + id));
        }
      });
    }
    if (!hasOwn(value, 'updatedAt')) nextValue.updatedAt = iso(value.updatedAt);
    if (liveRuns.length > 1) reasons.push(reason('dual-live-preserved', 'runs', String(liveRuns.length)));
    if (ending) reasons.push(reason('ending-preserved'));
    else if (chapterDone) reasons.push(reason('chapter-preserved'));
    else if (acceptedProgress(progress).length) reasons.push(reason('accepted-preserved'));
    else if (Object.keys(progress).some(function (id) { return DISCOVERED_STATES.indexOf(progress[id].state) >= 0; })) reasons.push(reason('read-preserved'));
    else reasons.push(reason('not-discovered'));

    var nextRow = clone(discoveryRow);
    nextRow.value = nextValue;
    var write = { store: 'state', key: 'discovery', row: nextRow };
    return { writes: [write], preserved: preservedList(snapshot, true), reasons: reasons };
  }

  function plan(input) {
    try {
      return planCore(input);
    } catch (err) {
      return emptyPlan([reason('invalid-input')]);
    }
  }

  function collectTimes(value, out) {
    if (typeof value === 'string') {
      if (iso(value)) out[value] = true;
      return;
    }
    if (!value || typeof value !== 'object') return;
    Object.keys(value).forEach(function (key) {
      if (key !== 'catalog' && key !== 'snapshot') collectTimes(value[key], out);
    });
  }

  function validPlannedTimes(original, next, knownTimes) {
    var timeFields = ['updatedAt', 'discoveredAt', 'readAt', 'acceptedAt', 'completedAt', 'firstArrivalAt'];
    var ok = true;
    function visit(left, right) {
      if (!right || typeof right !== 'object') return;
      timeFields.forEach(function (field) {
        if (!hasOwn(right, field) || right[field] === null) return;
        if (hasOwn(left, field) && left[field] === right[field]) return;
        if (!knownTimes[right[field]]) ok = false;
      });
      Object.keys(right).forEach(function (key) {
        visit(isObject(left) ? left[key] : undefined, right[key]);
      });
    }
    visit(original, next);
    return ok;
  }

  function noAddedGrants(original, next) {
    var banned = { flags: true, grants: true, rewards: true, credits: true, items: true };
    function visit(left, right) {
      if (!right || typeof right !== 'object') return true;
      var keys = Object.keys(right);
      for (var i = 0; i < keys.length; i += 1) {
        var key = keys[i];
        if (banned[key] && !hasOwn(left, key)) return false;
        if (left && typeof left === 'object' && !visit(left[key], right[key])) return false;
      }
      return true;
    }
    return visit(original, next);
  }

  function additiveValue(original, next) {
    if (!isObject(next)) return false;
    var nextKeys = Object.keys(next);
    for (var n = 0; n < nextKeys.length; n += 1) {
      if (!hasOwn(original, nextKeys[n]) && !EXTENSION_SET[nextKeys[n]]) return false;
    }
    var keys = Object.keys(original);
    for (var i = 0; i < keys.length; i += 1) {
      var key = keys[i];
      if (key === 'professionVersion') continue;
      if (key === 'professionProgress' && isObject(original[key]) && isObject(next[key])) {
        var ids = Object.keys(original[key]);
        for (var j = 0; j < ids.length; j += 1) {
          if (!sameJson(original[key][ids[j]], next[key][ids[j]])) return false;
        }
        var addedIds = Object.keys(next[key]);
        for (var a = 0; a < addedIds.length; a += 1) {
          if (hasOwn(original[key], addedIds[a])) continue;
          var added = next[key][addedIds[a]];
          if (!isObject(added)) return false;
          var addedKeys = Object.keys(added);
          for (var b = 0; b < addedKeys.length; b += 1) {
            if (!PROGRESS_SET[addedKeys[b]]) return false;
          }
        }
        continue;
      }
      if (!sameJson(original[key], next[key])) return false;
    }
    if (!hasOwn(original, 'storyEvents') && !sameJson(next.storyEvents, {})) return false;
    if (!hasOwn(original, 'narrativeCursor') && !sameJson(next.narrativeCursor, { chapterId: 'C0', nodeId: null })) return false;
    if (!hasOwn(original, 'updatedAt') && next.updatedAt !== null) return false;
    if (!hasOwn(original, 'professionProgress')) {
      var progressIds = Object.keys(next.professionProgress || {});
      for (var p = 0; p < progressIds.length; p += 1) {
        var progress = next.professionProgress[progressIds[p]];
        if (!isObject(progress)) return false;
        var progressKeys = Object.keys(progress);
        for (var q = 0; q < progressKeys.length; q += 1) {
          if (!PROGRESS_SET[progressKeys[q]]) return false;
        }
      }
    }
    return true;
  }

  function applyCore(snapshot, migrationPlan) {
    var validated = validateSnapshot(snapshot);
    if (!validated.ok) return null;
    var base = validated.snapshot;
    if (!isObject(migrationPlan) || !Array.isArray(migrationPlan.writes)) return base;
    if (!migrationPlan.writes.length) return base;
    if (migrationPlan.writes.length !== 1) return base;
    var write = migrationPlan.writes[0];
    if (!isObject(write) || write.store !== 'state' || write.key !== 'discovery' || !isObject(write.row)) return base;
    if (write.row.key !== 'discovery' || !isObject(write.row.value)) return base;
    var matches = rows(base, 'state').filter(function (row) { return isObject(row) && row.key === 'discovery'; });
    if (matches.length !== 1) return base;
    var original = matches[0];
    if (!isObject(original.value) || hasOwn(original.value, 'professionVersion')) return base;
    if (write.row.value.professionVersion !== PROFESSION_VERSION) return base;
    var originalKeys = Object.keys(original);
    for (var i = 0; i < originalKeys.length; i += 1) {
      var originalKey = originalKeys[i];
      if (originalKey !== 'value' && !sameJson(original[originalKey], write.row[originalKey])) return base;
    }
    var plannedKeys = Object.keys(write.row);
    for (var j = 0; j < plannedKeys.length; j += 1) {
      var plannedKey = plannedKeys[j];
      if (plannedKey !== 'key' && plannedKey !== 'value' && !hasOwn(original, plannedKey)) return base;
    }
    if (!additiveValue(original.value, write.row.value)) return base;
    if (!noAddedGrants(original.value, write.row.value)) return base;
    var knownTimes = Object.create(null);
    collectTimes(base, knownTimes);
    if (!validPlannedTimes(original.value, write.row.value, knownTimes)) return base;
    var out = clone(base);
    var index = out.state.findIndex(function (row) { return isObject(row) && row.key === 'discovery'; });
    out.state[index] = clone(write.row);
    return out;
  }

  function apply(snapshot, migrationPlan) {
    var validated;
    try {
      validated = validateSnapshot(snapshot);
    } catch (err) {
      return null;
    }
    if (!validated.ok) return null;
    try {
      return applyCore(validated.snapshot, migrationPlan);
    } catch (err) {
      return validated.snapshot;
    }
  }

  return Object.freeze({ plan: plan, apply: apply });
});
