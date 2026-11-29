/*!
 * Arcade Life 0.25 story scene selector (D01).
 * Pure UMD: window.ArcadeCareer.storyScenes / module.exports.
 * Content is injected as parsed JSON; this module never fetches or parses Markdown.
 */
(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && module && module.exports) {
    module.exports = factory();
    return;
  }
  var api = factory();
  root.ArcadeCareer = root.ArcadeCareer || {};
  if (root.ArcadeCareer.storyScenes !== api) {
    try {
      root.ArcadeCareer.storyScenes = api;
    } catch (err) {
      /* A read-only host must not make content selection throw. */
    }
  }
})(typeof window !== 'undefined' ? window : globalThis, function storyScenesFactory() {
  'use strict';

  var APPROACHES = ['combat', 'research', 'rescue'];
  var CHAPTERS = ['C0', 'C1', 'C2', 'C3', 'C4', 'C5'];
  var ROUTES = {
    C1: ['work_ship', 'rental', 'noncombat', 'alternative'],
    C2: ['research', 'mining', 'market', 'alternative'],
    C3: ['explore', 'ecology', 'archive', 'alternative'],
    C4: ['build', 'logistics', 'maintenance', 'alternative']
  };
  var MILESTONES = {
    C0: 'C0.port_seen',
    C1: 'C1.signal_fragment',
    C2: 'C2.research_complete',
    C3: 'C3.truth_found',
    C4: 'C4.city_power_restored',
    C5: 'C5.star_tower_resolved'
  };
  var SCENE_ORDER = [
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
  var SCENE_INDEX = makeIndex(SCENE_ORDER);
  var REQUIRED_FIELDS = [
    'sceneId', 'chapterId', 'variant', 'speaker', 'paragraphs',
    'actionKind', 'requireFacts'
  ];

  function isObject(value) {
    return !!value && typeof value === 'object' && !Array.isArray(value);
  }
  function hasOwn(object, key) {
    return !!object && Object.prototype.hasOwnProperty.call(object, key);
  }
  function makeIndex(values) {
    var out = Object.create(null);
    values.forEach(function (value, index) { out[value] = index; });
    return out;
  }
  function copy(value) {
    if (value === undefined) return undefined;
    try {
      return JSON.parse(JSON.stringify(value));
    } catch (err) {
      return null;
    }
  }
  function tokens(value) {
    var out = [];
    if (Array.isArray(value)) out = value.slice();
    else if (typeof Set !== 'undefined' && value instanceof Set) out = Array.from(value);
    else if (typeof value === 'string') out = [value];
    else if (isObject(value)) {
      Object.keys(value).forEach(function (key) {
        if (value[key] === true) out.push(key);
      });
    }
    return out.filter(function (item) { return typeof item === 'string' && item.length > 0; });
  }
  function addTokens(set, value) {
    tokens(value).forEach(function (token) { set[token] = true; });
  }
  function validApproach(value) {
    return APPROACHES.indexOf(value) >= 0;
  }
  function chapterOf(sceneId) {
    if (sceneId === 'epilogue') return 'EPILOGUE';
    if (typeof sceneId !== 'string') return null;
    var match = /^(c[0-5])\./.exec(sceneId);
    return match && CHAPTERS.indexOf(match[1].toUpperCase()) >= 0 ? match[1].toUpperCase() : null;
  }
  function sceneKey(sceneId, variant) {
    return sceneId + '#' + (variant || 'base');
  }

  function readContent(content) {
    var rows = Array.isArray(content) ? content : (isObject(content) && Array.isArray(content.scenes) ? content.scenes : null);
    if (!rows) return { ok: false, errors: ['story-content-invalid'], rows: [] };
    var errors = [];
    var accepted = [];
    var keys = Object.create(null);
    var ids = Object.create(null);
    rows.forEach(function (row, index) {
      var label = 'scene[' + index + ']';
      if (!isObject(row)) {
        errors.push(label + ':not-object');
        return;
      }
      REQUIRED_FIELDS.forEach(function (field) {
        if (!hasOwn(row, field)) errors.push(label + ':missing-' + field);
      });
      if (SCENE_INDEX[row.sceneId] === undefined) {
        errors.push(label + ':unknown-sceneId');
        return;
      }
      if (!ids[row.sceneId]) ids[row.sceneId] = true;
      if (row.chapterId !== chapterOf(row.sceneId)) errors.push(label + ':chapter-mismatch');
      if (typeof row.variant !== 'string' || !row.variant) errors.push(label + ':variant-invalid');
      if (!Array.isArray(row.paragraphs) || row.paragraphs.length < 1 || row.paragraphs.length > 3
        || row.paragraphs.some(function (text) { return typeof text !== 'string' || !text.trim(); })) {
        errors.push(label + ':paragraphs-invalid');
      }
      if (!Array.isArray(row.speaker) || row.speaker.length !== (Array.isArray(row.paragraphs) ? row.paragraphs.length : -1)
        || row.speaker.some(function (name) { return typeof name !== 'string' || !name.trim(); })) {
        errors.push(label + ':speaker-invalid');
      }
      if (typeof row.actionKind !== 'string' || !row.actionKind) errors.push(label + ':actionKind-invalid');
      if (!Array.isArray(row.requireFacts) || row.requireFacts.some(function (fact) { return typeof fact !== 'string' || !fact; })) {
        errors.push(label + ':requireFacts-invalid');
      }
      if (hasOwn(row, 'deferLabel') && typeof row.deferLabel !== 'string') errors.push(label + ':deferLabel-invalid');
      if (hasOwn(row, 'assetKey') && typeof row.assetKey !== 'string') errors.push(label + ':assetKey-invalid');
      if (hasOwn(row, 'actionLabel') && typeof row.actionLabel !== 'string') errors.push(label + ':actionLabel-invalid');
      if (hasOwn(row, 'routeText') && typeof row.routeText !== 'string') errors.push(label + ':routeText-invalid');
      if (hasOwn(row, 'actions')) {
        if (!Array.isArray(row.actions) || !row.actions.length) errors.push(label + ':actions-invalid');
        else row.actions.forEach(function (action) {
          if (!isObject(action) || typeof action.label !== 'string' || !action.label
            || typeof action.actionKind !== 'string' || !action.actionKind
            || (hasOwn(action, 'requireFacts') && (!Array.isArray(action.requireFacts)
              || action.requireFacts.some(function (fact) { return typeof fact !== 'string' || !fact; })))) {
            errors.push(label + ':action-invalid');
          }
        });
      }
      if (hasOwn(row, 'approach') && !validApproach(row.approach)) errors.push(label + ':approach-invalid');
      if (hasOwn(row, 'choices')) {
        if (!Array.isArray(row.choices) || row.choices.length !== 3) errors.push(label + ':choices-invalid');
        else {
          var choiceApproaches = [];
          row.choices.forEach(function (choice) {
            if (!isObject(choice) || !validApproach(choice.approach)
              || typeof choice.label !== 'string' || typeof choice.summary !== 'string'
              || typeof choice.actionLabel !== 'string') {
              errors.push(label + ':choice-invalid');
              return;
            }
            choiceApproaches.push(choice.approach);
          });
          if (choiceApproaches.slice().sort().join(',') !== APPROACHES.slice().sort().join(',')) {
            errors.push(label + ':choices-incomplete');
          }
        }
      }
      var key = sceneKey(row.sceneId, row.variant);
      if (keys[key]) errors.push(label + ':duplicate-variant');
      else keys[key] = true;
      accepted.push(row);
    });
    SCENE_ORDER.forEach(function (sceneId) {
      if (!ids[sceneId]) errors.push('missing-scene:' + sceneId);
    });
    accepted.sort(function (a, b) {
      var order = SCENE_INDEX[a.sceneId] - SCENE_INDEX[b.sceneId];
      if (order) return order;
      var left = String(a.variant);
      var right = String(b.variant);
      return left < right ? -1 : (left > right ? 1 : 0);
    });
    return { ok: errors.length === 0, errors: errors, rows: accepted };
  }

  function addFacts(set, source) {
    if (Array.isArray(source) || typeof source === 'string' || (typeof Set !== 'undefined' && source instanceof Set)) {
      addTokens(set, source);
    } else if (isObject(source)) {
      Object.keys(source).forEach(function (key) {
        if (source[key] === true) set[key] = true;
      });
      addTokens(set, source.flags);
    }
  }

  function addRouteSource(state, source) {
    if (!isObject(source)) return;
    CHAPTERS.forEach(function (chapterId) {
      if (chapterId === 'C0' || chapterId === 'C5' || !hasOwn(source, chapterId)) return;
      var value = source[chapterId];
      if (value === true) {
        state['chapter.' + chapterId + '.ready'] = true;
      } else if (typeof value === 'string') {
        state['route.' + chapterId + '.' + value] = true;
      } else if (Array.isArray(value)) {
        value.forEach(function (routeId) {
          if (ROUTES[chapterId].indexOf(routeId) >= 0) state['route.' + chapterId + '.' + routeId] = true;
        });
      } else if (isObject(value)) {
        var met = value.satisfied === true || value.met === true || value.ready === true;
        if (met && ROUTES[chapterId].indexOf(value.routeId) >= 0) {
          state['route.' + chapterId + '.' + value.routeId] = true;
        }
        if (value.alternative === true || value.collaboration === true) {
          state['route.' + chapterId + '.alternative'] = true;
        }
      }
    });
  }

  function addPlan(state, plan) {
    if (!isObject(plan) || plan.ok === false) return;
    var chapterId = plan.chapterId;
    if (CHAPTERS.indexOf(chapterId) < 1 || CHAPTERS.indexOf(chapterId) > 4) return;
    var conditions = isObject(plan.submitConditions) ? plan.submitConditions : null;
    if (conditions && conditions.ready === true) state['chapter.' + chapterId + '.ready'] = true;
    if (conditions && Array.isArray(conditions.routes)) {
      conditions.routes.forEach(function (route) {
        if (isObject(route) && route.met === true && ROUTES[chapterId].indexOf(route.routeId) >= 0) {
          state['route.' + chapterId + '.' + route.routeId] = true;
        }
      });
    }
    var workAvailable = Array.isArray(plan.contributions) && plan.contributions.some(function (action) {
      return isObject(action) && (action.actionable === true || action.available === true);
    });
    var assistanceAvailable = Array.isArray(plan.assistance) && plan.assistance.some(function (action) {
      return isObject(action) && (action.actionable === true || action.available === true);
    });
    if (workAvailable || assistanceAvailable) state['chapter.' + chapterId + '.route_available'] = true;
  }

  function normalizeFacts(input) {
    var set = Object.create(null);
    var source = isObject(input) && hasOwn(input, 'facts') ? input.facts : {};
    addFacts(set, source);
    if (isObject(input)) {
      addFacts(set, input.flags);
      if (isObject(input.facts)) {
        addFacts(set, input.facts.committedFlags);
        addFacts(set, input.facts.receiptFlags);
      }
    }
    if (set['discovery.triggered'] || set.discovered === true || set['clue.discovered'] === true) set['discovery.triggered'] = true;
    if (set.portSeen === true) set[MILESTONES.C0] = true;
    if (set.professionAccepted === true || set['profession.accepted'] === true) set['profession.accepted'] = true;

    var routeSources = [];
    if (isObject(source)) {
      routeSources.push(source.routes, source.satisfiedRoutes, source.routeFacts);
      if (isObject(source.chapterPlans)) Object.keys(source.chapterPlans).forEach(function (key) { addPlan(set, source.chapterPlans[key]); });
      if (isObject(source.readyChapters)) addRouteSource(set, source.readyChapters);
      if (isObject(source.chapterReady)) addRouteSource(set, source.chapterReady);
      if (Array.isArray(source.readyChapters)) source.readyChapters.forEach(function (chapterId) { set['chapter.' + chapterId + '.ready'] = true; });
    }
    if (isObject(input)) {
      routeSources.push(input.routes, input.satisfiedRoutes, input.routeFacts, input.chapterPlans);
      if (isObject(input.chapterPlans)) Object.keys(input.chapterPlans).forEach(function (key) { addPlan(set, input.chapterPlans[key]); });
      addPlan(set, input.chapterPlan);
      if (isObject(input.projection)) {
        routeSources.push(input.projection.routes, input.projection.satisfiedRoutes, input.projection.chapterPlans);
        if (isObject(input.projection.chapterPlans)) Object.keys(input.projection.chapterPlans).forEach(function (key) { addPlan(set, input.projection.chapterPlans[key]); });
      }
    }
    routeSources.forEach(function (routeSource) { addRouteSource(set, routeSource); });

    ['C1', 'C2', 'C3', 'C4'].forEach(function (chapterId) {
      var matched = ROUTES[chapterId].some(function (routeId) { return set['route.' + chapterId + '.' + routeId] === true; });
      if (!matched && set['chapter.' + chapterId + '.ready'] === true) set['route.' + chapterId + '.alternative'] = true;
    });

    var selected = null;
    if (isObject(source)) {
      if (validApproach(source.selectedApproach)) selected = source.selectedApproach;
      else if (validApproach(source.approach)) selected = source.approach;
    }
    APPROACHES.forEach(function (approach) {
      if (set['ending.' + approach + '.selected'] === true && !selected) selected = approach;
    });
    var endingRoute = isObject(input) ? input.endingRoute : null;
    if (!selected && isObject(endingRoute) && validApproach(endingRoute.approach)) {
      var routeState = typeof endingRoute.state === 'string' ? endingRoute.state : '';
      if (['', 'available', 'confirmation-required', 'active', 'issued', 'ready-to-submit', 'selected'].indexOf(routeState) >= 0) {
        selected = endingRoute.approach;
      }
    }
    if (selected) set['ending.' + selected + '.selected'] = true;

    if (isObject(endingRoute) && endingRoute.resolved === true && validApproach(endingRoute.resolvedApproach)) {
      addTokens(set, endingRoute.flags);
      set[MILESTONES.C5] = true;
      set['ending.' + endingRoute.resolvedApproach] = true;
    }
    var resolved = null;
    var resolvedCount = 0;
    APPROACHES.forEach(function (approach) {
      if (set['ending.' + approach] === true) {
        resolved = approach;
        resolvedCount += 1;
      }
    });
    if (resolvedCount > 1 || (resolved && !set[MILESTONES.C5])) {
      return { set: set, selected: selected, resolved: null, conflict: true, invalidChain: false };
    }
    if (resolved) {
      if (!selected) selected = resolved;
      set['ending.' + selected + '.selected'] = true;
      set['ending.any'] = true;
    }
    var invalidChain = false;
    for (var i = 1; i < CHAPTERS.length; i += 1) {
      if (set[MILESTONES[CHAPTERS[i]]] && !set[MILESTONES[CHAPTERS[i - 1]]]) invalidChain = true;
    }
    if (!set['profession.accepted'] && (set[MILESTONES.C1] || set[MILESTONES.C2]
      || set[MILESTONES.C3] || set[MILESTONES.C4] || set[MILESTONES.C5])) invalidChain = true;
    return { set: set, selected: selected, resolved: resolved, conflict: false, invalidChain: invalidChain };
  }

  function hasFacts(state, required) {
    return required.every(function (fact) { return state.set[fact] === true; });
  }
  function positiveEligible(scene, state) {
    if (state.conflict && (scene.sceneId === 'epilogue' || /\.result$/.test(scene.sceneId))) return false;
    if (!hasFacts(state, scene.requireFacts)) return false;
    if (/^c5\.(combat|research|rescue)\.prelude$/.test(scene.sceneId)) {
      var preludeApproach = scene.sceneId.split('.')[1];
      if (state.selected !== preludeApproach) return false;
    }
    if (/^c5\.(combat|research|rescue)\.result$/.test(scene.sceneId)) {
      var resultApproach = scene.sceneId.split('.')[1];
      if (!state.set[MILESTONES.C5] || state.resolved !== resultApproach) return false;
    }
    if (scene.sceneId === 'epilogue' && (!state.resolved || (scene.approach && scene.approach !== state.resolved))) return false;
    return true;
  }
  function activeSceneIds(state) {
    if (!state.set['discovery.triggered']) return [];
    if (!state.set[MILESTONES.C0]) return ['c0.clue'];
    if (!state.set['profession.accepted']) return ['c0.arrive'];
    if (!state.set[MILESTONES.C1]) return ['c1.work', 'c1.handoff'];
    if (!state.set[MILESTONES.C2]) return ['c1.record', 'c2.gap', 'c2.decode'];
    if (!state.set[MILESTONES.C3]) return ['c2.record', 'c3.clock', 'c3.verify'];
    if (!state.set[MILESTONES.C4]) return ['c3.record', 'c4.dark', 'c4.handoff'];
    if (state.set[MILESTONES.C5]) {
      return state.resolved ? ['c5.' + state.resolved + '.result', 'epilogue'] : [];
    }
    if (state.selected) return ['c5.' + state.selected + '.prelude', 'c4.light'];
    return ['c4.light', 'c5.choice'];
  }
  function publicScene(scene, state) {
    var out = {};
    REQUIRED_FIELDS.forEach(function (field) { out[field] = copy(scene[field]); });
    ['deferLabel', 'assetKey', 'actionLabel', 'routeText', 'approach', 'choices'].forEach(function (field) {
      if (hasOwn(scene, field)) out[field] = copy(scene[field]);
    });
    if (hasOwn(scene, 'actions')) {
      out.actions = scene.actions.filter(function (action) {
        return hasFacts(state, Array.isArray(action.requireFacts) ? action.requireFacts : []);
      }).map(copy);
    }
    return out;
  }
  function unavailable(reason, requestedSceneId) {
    return {
      sceneId: requestedSceneId || null,
      chapterId: chapterOf(requestedSceneId),
      variant: 'unavailable',
      speaker: [],
      paragraphs: [],
      actionKind: 'no-action',
      requireFacts: [],
      fallback: { recoverable: true, reason: reason }
    };
  }
  function readCursor(input) {
    var raw = hasOwn(input, 'cursor') ? input.cursor : input.readCursor;
    var out = {
      sceneId: null, variant: null, approach: null, intent: typeof input.intent === 'string' ? input.intent : 'resume',
      readSceneIds: Object.create(null), readKeys: Object.create(null), skipped: Object.create(null)
    };
    if (Array.isArray(raw)) tokens(raw).forEach(function (sceneId) { out.readSceneIds[sceneId] = true; });
    else if (typeof raw === 'string') out.sceneId = raw;
    else if (isObject(raw)) {
      out.sceneId = typeof raw.sceneId === 'string' ? raw.sceneId : (typeof raw.lastSceneId === 'string' ? raw.lastSceneId : null);
      out.variant = typeof raw.variant === 'string' ? raw.variant : null;
      out.approach = validApproach(raw.approach) ? raw.approach : null;
      out.intent = typeof raw.intent === 'string' ? raw.intent : out.intent;
      tokens(raw.readSceneIds).forEach(function (sceneId) { out.readSceneIds[sceneId] = true; });
      tokens(raw.readKeys).forEach(function (key) { out.readKeys[key] = true; });
      tokens(raw.skippedSceneIds).forEach(function (sceneId) { out.skipped[sceneId] = true; });
      if (typeof raw.skipSceneId === 'string') out.skipped[raw.skipSceneId] = true;
    }
    if (typeof input.intent === 'string') out.intent = input.intent;
    if (typeof input.sceneId === 'string') out.sceneId = input.sceneId;
    if (typeof input.variant === 'string') out.variant = input.variant;
    if (input.approachSelected === true && validApproach(input.approach)) out.approach = input.approach;
    tokens(input.readSceneIds).forEach(function (sceneId) { out.readSceneIds[sceneId] = true; });
    tokens(input.readKeys).forEach(function (key) { out.readKeys[key] = true; });
    if (out.intent === 'skip' && out.sceneId) out.skipped[out.sceneId] = true;
    return out;
  }
  function wasRead(scene, cursor) {
    return cursor.readSceneIds[scene.sceneId] === true || cursor.readKeys[sceneKey(scene.sceneId, scene.variant)] === true;
  }
  function matchesCursor(scene, cursor) {
    if (cursor.variant && cursor.variant !== scene.variant) return false;
    if (cursor.approach && scene.approach && cursor.approach !== scene.approach) return false;
    return true;
  }
  function choose(rows, state, cursor, ids, explicit) {
    var candidates = rows.filter(function (scene) {
      return ids.indexOf(scene.sceneId) >= 0 && positiveEligible(scene, state) && matchesCursor(scene, cursor);
    });
    if (explicit) {
      if (cursor.intent === 'skip') candidates = candidates.filter(function (scene) { return !cursor.skipped[scene.sceneId]; });
      var reread = candidates.filter(function (scene) { return !wasRead(scene, cursor) || cursor.intent === 'reread'; });
      return reread.length ? reread[0] : null;
    }
    var fresh = candidates.filter(function (scene) { return !cursor.skipped[scene.sceneId] && !wasRead(scene, cursor); });
    if (fresh.length) return fresh[0];
    if (cursor.intent === 'reread' && candidates.length) return candidates[0];
    return null;
  }

  function selectUnsafe(input) {
    var options = isObject(input) ? input : {};
    var content = readContent(hasOwn(options, 'content') ? options.content : options.campaign);
    var requested = typeof options.sceneId === 'string' ? options.sceneId
      : (isObject(options.cursor) && typeof options.cursor.sceneId === 'string' ? options.cursor.sceneId : null);
    if (!content.ok) return unavailable('story-content-invalid', requested);
    var state = normalizeFacts(options);
    if (state.conflict) return unavailable('conflicting-ending-facts', requested);
    if (state.invalidChain) return unavailable('chapter-facts-mismatch', requested);
    var cursor = readCursor(options);
    var activeIds = activeSceneIds(state);
    var explicit = (typeof options.sceneId === 'string' && cursor.intent !== 'skip') || cursor.intent === 'reread';
    if (explicit) {
      if (!cursor.sceneId || SCENE_INDEX[cursor.sceneId] === undefined) return unavailable('unknown-scene', requested);
      var selected = choose(content.rows, state, cursor, [cursor.sceneId], true);
      if (!selected) return unavailable('scene-facts-mismatch', cursor.sceneId);
      return publicScene(selected, state);
    }
    if (cursor.sceneId && SCENE_INDEX[cursor.sceneId] !== undefined) {
      var resumed = choose(content.rows, state, cursor, activeIds, false);
      if (resumed && resumed.sceneId === cursor.sceneId) return publicScene(resumed, state);
      if (cursor.intent === 'resume' && activeIds.indexOf(cursor.sceneId) >= 0) {
        var exact = choose(content.rows, state, cursor, [cursor.sceneId], false);
        if (exact) return publicScene(exact, state);
      }
    }
    var next = choose(content.rows, state, cursor, activeIds, false);
    if (!next) {
      if (state.conflict) return unavailable('conflicting-ending-facts', requested);
      if (!state.set['discovery.triggered']) return unavailable('discovery-fact-missing', requested);
      if (!activeIds.length) return unavailable('scene-not-available', requested);
      return unavailable('scene-already-read', requested);
    }
    return publicScene(next, state);
  }

  function select(input) {
    try {
      return selectUnsafe(input);
    } catch (err) {
      return unavailable('story-select-exception', null);
    }
  }

  function validate(content) {
    var result = readContent(content);
    return {
      ok: result.ok,
      errors: result.errors.slice(),
      sceneIds: SCENE_ORDER.slice(),
      sceneCount: result.rows.length
    };
  }

  return Object.freeze({ select: select, validate: validate });
});
