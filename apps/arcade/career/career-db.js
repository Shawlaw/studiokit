/*!
 * StudioKit Arcade Life — 独立生涯 IndexedDB 事务层（0.15，D15-03）
 *
 * 浏览器挂到 window.ArcadeCareer.db；Node 中 module.exports 为同一 API 对象
 * （Node 没有 indexedDB 时所有 IDB 函数返回结构化失败 {ok:false, reason:'no-indexeddb'}，
 *  读函数按 return 类型返回 null / [] / 空钱包，绝不回退 localStorage）。
 *
 * 硬约束（docs/arcade-life/ADR-interfaces.md §7 / §8 / §10，STORAGE-AUDIT.md §4）：
 * - 唯一 IDB：studiokit:arcade:career，schema 版本 1，11 个 store；
 * - 跨表变更全部在同一 readwrite 事务内完成，失败即 abort（零半成品）；
 * - claims 以 runId 唯一；重复领取返回原收据且零增量；
 * - ledgers 以 txId 唯一，购买用 txId='purchase:<purchaseId>' 去重；
 * - 事务内禁止 await 非 IDB Promise：本文件全部用回调链，没有任何 await；
 * - versionchange 主动关闭连接；open blocked 3s 后结构化返回 {ok:false, reason:'blocked'}；
 * - 不写任何 studiokit:arcade:* localStorage 键。
 */
(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && module && module.exports) {
    let core = null;
    let professionState = null;
    try {
      if (typeof require === 'function') core = require('./career-core.js');
    } catch (err) {
      core = null;
    }
    try {
      if (typeof require === 'function') professionState = require('./profession-state.js');
    } catch (err) {
      professionState = null;
    }
    module.exports = factory(typeof globalThis !== 'undefined' ? globalThis : this, core, professionState, true);
    return;
  }
  root.ArcadeCareer = root.ArcadeCareer || {};
  root.ArcadeCareer.db = factory(root, null, null, false);
})(typeof window !== 'undefined' ? window : globalThis, function (root, nodeCore, nodeProfessionState, isNode) {
  'use strict';

  const DB_NAME = 'studiokit:arcade:career';
  const DB_VERSION = 1;
  const SCHEMA_VERSION = 1;
  const STORES = Object.freeze([
    'state',
    'discovery',
    'profiles',
    'runs',
    'claims',
    'ledgers',
    'balances',
    'inventory',
    'equipment',
    'quests',
    'migrations',
  ]);
  const STORE_DEFS = Object.freeze({
    state: { keyPath: 'key' },
    discovery: { keyPath: 'clueId' },
    profiles: { keyPath: 'careerId' },
    runs: { keyPath: 'runId' },
    claims: { keyPath: 'runId' },
    ledgers: { keyPath: 'txId', indexes: [{ name: 'runId', keyPath: 'runId', unique: false }] },
    balances: { keyPath: 'careerId' },
    inventory: { keyPath: ['careerId', 'itemId'] },
    equipment: { keyPath: 'careerId' },
    quests: { keyPath: ['careerId', 'nodeId'] },
    migrations: { keyPath: 'id' },
  });
  const KEY_FIELDS = Object.freeze({
    state: 'key',
    discovery: 'clueId',
    profiles: 'careerId',
    runs: 'runId',
    claims: 'runId',
    ledgers: 'txId',
    balances: 'careerId',
    inventory: ['careerId', 'itemId'],
    equipment: 'careerId',
    quests: ['careerId', 'nodeId'],
    migrations: 'id',
  });
  const FORMAT = 'studiokit-arcade-career';
  const STATE_KEY_DISCOVERY = 'discovery';
  const STATE_KEY_CAREER = 'career';
  const STATE_KEY_DISCOVERY_GENERATION = 'discovery-generation';
  /* 0.21 生涯封存标记：仍是既有的 state store 行，不新增 store / key / schema。 */
  const STATE_KEY_CAREER_ARCHIVE = 'career-archive';
  const BLOCKED_TIMEOUT_MS = 3000;
  const TX_TIMEOUT_MS = 15000;
  const MAX_IMPORT_ROWS = 20000;
  const COMMISSION_MODE = 'commission';
  const BLOCKED_RUN_STATUS = Object.freeze(['abandoned', 'failed', 'cancelled', 'expired', 'claimed', 'draft']);
  const CLAIM_STORES = Object.freeze(['claims', 'runs', 'ledgers', 'balances', 'inventory', 'equipment', 'quests']);
  const DEFAULT_CONTENT_VERSION = '0.18.0';
  const ENDING_C5_FLAG = 'C5.star_tower_resolved';
  const PROFESSION_ACTIONS = Object.freeze([
    'GLIMPSED',
    'READ',
    'ACCEPT_INVITATION',
    'SET_ACTIVE',
    'SET_PAUSED',
    'MARK_DEVELOPED',
    'MARK_COMPLETED',
    'RECORD_STORY_EVENT',
    'CONSUME_FIRST_ARRIVAL',
    'MIGRATE_LEGACY',
  ]);
  const PROFESSION_EXTENSION_FIELDS = Object.freeze([
    'professionVersion',
    'firstDiscoveredGameId',
    'acceptedOriginGameId',
    'activeProfessionId',
    'narrativeCursor',
    'storyEvents',
    'professionProgress',
    'updatedAt',
  ]);
  const PROFESSION_REDUCER_METHOD = Object.freeze({
    GLIMPSED: 'recordGlimpsed',
    READ: 'recordRead',
    ACCEPT_INVITATION: 'acceptInvitation',
    SET_ACTIVE: 'setActive',
    SET_PAUSED: 'setPaused',
    MARK_DEVELOPED: 'markDeveloped',
    MARK_COMPLETED: 'markCompleted',
    RECORD_STORY_EVENT: 'recordStoryEvent',
    CONSUME_FIRST_ARRIVAL: 'consumeFirstArrival',
  });

  /* ------------------------------------------------------------------ *
   * 基础工具（纯 JS，无 IDB）
   * ------------------------------------------------------------------ */

  function coreApi() {
    if (nodeCore) return nodeCore;
    if (root && root.ArcadeCareer && root.ArcadeCareer.core) return root.ArcadeCareer.core;
    return null;
  }

  /** 惰性解析：浏览器脚本装载顺序不固定；未装载时纯旧档路径仍可工作。 */
  function professionStateApi() {
    if (nodeProfessionState) return nodeProfessionState;
    if (root && root.ArcadeCareer && root.ArcadeCareer.professionState) return root.ArcadeCareer.professionState;
    return null;
  }

  const ISO_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?(?:Z|[+-]\d{2}:\d{2})$/;

  function validIso(value) {
    if (typeof value !== 'string' || !ISO_RE.test(value)) return false;
    return Number.isFinite(Date.parse(value));
  }

  function validStoryReadId(value) {
    return typeof value === 'string' && /^[A-Za-z0-9][A-Za-z0-9._:-]{0,63}$/.test(value);
  }

  function mergeStoryReadIds(rawIds, readId) {
    const unique = new Set();
    (Array.isArray(rawIds) ? rawIds : []).forEach((id) => {
      if (validStoryReadId(id)) unique.add(id);
    });
    if (readId) unique.add(readId);
    return Array.from(unique).slice(-64);
  }

  function sameStoryCursorField(current, next) {
    if (Array.isArray(current) && Array.isArray(next)) {
      return current.length === next.length && current.every((id, index) => id === next[index]);
    }
    return current === next;
  }

  /** 合法 ISO 单调合并；任一非法时保留可用的合法值。 */
  function laterIso(current, candidate) {
    if (!validIso(current)) return validIso(candidate) ? candidate : current || null;
    if (!validIso(candidate)) return current;
    return Date.parse(candidate) > Date.parse(current) ? candidate : current;
  }

  function isObject(value) {
    return !!value && typeof value === 'object' && !Array.isArray(value);
  }

  /* 0.16 遗留材料别名：库存/成本/流水统一按 starcrystal 记账，读取时归并。 */
  function canonicalItemId(itemId) {
    return itemId === 'crystal' ? 'starcrystal' : itemId;
  }

  function canonicalItemMap(items) {
    const out = {};
    Object.keys(items || {}).forEach((itemId) => {
      const key = canonicalItemId(itemId);
      out[key] = (out[key] || 0) + Math.max(0, Math.floor(Number(items[itemId]) || 0));
    });
    return out;
  }

  function nowIso() {
    return new Date().toISOString();
  }

  function errorText(err) {
    if (!err) return 'unknown-error';
    if (typeof err === 'string') return err;
    try {
      const name = err.name ? String(err.name) : '';
      const message = err.message ? String(err.message) : '';
      if (name && message) return name + ': ' + message;
      return name || message || 'unknown-error';
    } catch (e) {
      return 'unknown-error';
    }
  }

  function failure(reason, error) {
    return { ok: false, reason: reason || 'failed', error: error === undefined ? reason || 'failed' : error };
  }

  function jsonClone(value) {
    if (value === undefined) return undefined;
    try {
      const text = JSON.stringify(value);
      if (typeof text !== 'string') return undefined;
      return JSON.parse(text);
    } catch (err) {
      return undefined;
    }
  }

  function sequence(tasks, done) {
    let index = 0;
    const next = () => {
      if (index >= tasks.length) {
        done();
        return;
      }
      const task = tasks[index];
      index += 1;
      task(next);
    };
    next();
  }

  function rowKey(storeName, row) {
    const fields = KEY_FIELDS[storeName];
    if (!fields || !row) return undefined;
    if (Array.isArray(fields)) return fields.map((field) => row[field]);
    return row[fields];
  }

  function sameKey(a, b) {
    if (Array.isArray(a) || Array.isArray(b)) {
      if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
      for (let i = 0; i < a.length; i += 1) if (String(a[i]) !== String(b[i])) return false;
      return true;
    }
    return String(a) === String(b);
  }

  function factoryRef() {
    try {
      if (root && root.indexedDB) return root.indexedDB;
      if (typeof indexedDB !== 'undefined' && indexedDB) return indexedDB;
    } catch (err) {
      /* ignore */
    }
    return null;
  }

  /* ------------------------------------------------------------------ *
   * 连接管理
   * ------------------------------------------------------------------ */

  let cachedDb = null;
  let pendingOpen = null;

  function upgradeSchema(db, tx) {
    STORES.forEach((name) => {
      const def = STORE_DEFS[name];
      let store = null;
      if (!db.objectStoreNames.contains(name)) store = db.createObjectStore(name, { keyPath: def.keyPath });
      else store = tx.objectStore(name);
      (def.indexes || []).forEach((index) => {
        if (!store.indexNames.contains(index.name)) store.createIndex(index.name, index.keyPath, { unique: index.unique === true });
      });
    });
  }

  /**
   * 打开（并缓存）连接。重复调用幂等；blocked 3s 后结构化失败。
   * @returns {Promise<{ok:boolean, db?:IDBDatabase, error?:string, reason?:string}>}
   */
  function openDb() {
    if (cachedDb) return Promise.resolve({ ok: true, db: cachedDb });
    if (pendingOpen) return pendingOpen;
    const factory = factoryRef();
    if (!factory) return Promise.resolve(failure('no-indexeddb', 'indexeddb-unavailable'));
    pendingOpen = new Promise((resolve) => {
      let settled = false;
      let upgradeError = null;
      let blockedTimer = null;
      const finish = (value) => {
        if (settled) return;
        settled = true;
        if (blockedTimer) {
          clearTimeout(blockedTimer);
          blockedTimer = null;
        }
        resolve(value);
      };
      blockedTimer = setTimeout(() => finish(failure('blocked', 'open-blocked')), BLOCKED_TIMEOUT_MS);
      let request;
      try {
        request = factory.open(DB_NAME, DB_VERSION);
      } catch (err) {
        finish(failure('open-failed', errorText(err)));
        return;
      }
      request.onupgradeneeded = (event) => {
        try {
          upgradeSchema(request.result, request.transaction);
        } catch (err) {
          upgradeError = errorText(err);
        }
      };
      request.onblocked = () => {
        /* 旧连接还没关：让 blockedTimer 决定，绝不永久挂起 */
      };
      request.onsuccess = () => {
        const db = request.result;
        if (settled) {
          try {
            db.close();
          } catch (err) {
            /* ignore */
          }
          return;
        }
        if (upgradeError) {
          try {
            db.close();
          } catch (err) {
            /* ignore */
          }
          finish(failure('upgrade-failed', upgradeError));
          return;
        }
        cachedDb = db;
        db.onversionchange = () => {
          try {
            db.close();
          } catch (err) {
            /* ignore */
          }
          if (cachedDb === db) cachedDb = null;
        };
        db.onclose = () => {
          if (cachedDb === db) cachedDb = null;
        };
        finish({ ok: true, db });
      };
      request.onerror = () => finish(failure('open-failed', errorText(request.error)));
    }).finally(() => {
      pendingOpen = null;
    });
    return pendingOpen;
  }

  /**
   * 事务运行器：body 必须是同步函数（只在 IDB 回调里继续），任何失败都 abort 并结构化返回。
   * @param {string[]} storeNames
   * @param {'readonly'|'readwrite'} mode
   * @param {(ctx:object)=>void} body
   * @returns {Promise<{ok:boolean, result?:any, reason?:string, error?:string}>}
   */
  function txRun(storeNames, mode, body, retried) {
    return openDb()
      .then((opened) => {
        if (!opened.ok) return failure(opened.reason || 'no-indexeddb', opened.error);
        return new Promise((resolve) => {
          let tx;
          try {
            tx = opened.db.transaction(storeNames, mode);
          } catch (err) {
            cachedDb = null;
            resolve(failure('connection-lost', errorText(err)));
            return;
          }
          let settled = false;
          let resultValue = null;
          let failureInfo = null;
          let guardTimer = null;
          const settle = (value) => {
            if (settled) return;
            settled = true;
            if (guardTimer) {
              clearTimeout(guardTimer);
              guardTimer = null;
            }
            resolve(value);
          };
          const fail = (reason, error) => {
            if (!failureInfo) failureInfo = { reason: reason || 'failed', error: error === undefined ? reason || 'failed' : error };
            try {
              tx.abort();
            } catch (err) {
              settle(failure(failureInfo.reason, failureInfo.error));
            }
          };
          tx.oncomplete = () => settle(failureInfo ? failure(failureInfo.reason, failureInfo.error) : { ok: true, result: resultValue });
          tx.onabort = () => settle(failureInfo ? failure(failureInfo.reason, failureInfo.error) : failure('aborted', errorText(tx.error)));
          tx.onerror = () => {
            if (!failureInfo) failureInfo = { reason: 'aborted', error: errorText(tx.error) };
          };
          guardTimer = setTimeout(() => fail('timeout', 'transaction-timeout'), TX_TIMEOUT_MS);
          const ctx = {
            tx,
            store(name) {
              return tx.objectStore(name);
            },
            bind(request, onOk) {
              request.onerror = () => fail('request-failed', errorText(request.error));
              request.onsuccess = () => {
                try {
                  onOk(request.result);
                } catch (err) {
                  fail('exception', errorText(err));
                }
              };
              return request;
            },
            bindConstraint(request, reason, onOk) {
              request.onerror = (event) => {
                if (event && typeof event.preventDefault === 'function') event.preventDefault();
                const err = request.error;
                fail(err && err.name === 'ConstraintError' ? 'constraint' : reason, errorText(err));
              };
              request.onsuccess = () => {
                try {
                  onOk(request.result);
                } catch (err) {
                  fail('exception', errorText(err));
                }
              };
              return request;
            },
            fail,
            done(value) {
              resultValue = value;
            },
          };
          try {
            body(ctx);
          } catch (err) {
            fail('exception', errorText(err));
          }
        });
      })
      .then((res) => {
        if (!retried && res && res.ok === false && res.reason === 'connection-lost') return txRun(storeNames, mode, body, true);
        return res;
      });
  }

  function futureProfessionState(value) {
    const state = professionStateApi();
    if (!state) return false;
    const version = Number(value && value.professionVersion);
    return Number.isInteger(version) && version > state.PROFESSION_VERSION;
  }

  /**
   * 发现快照的单一扩展合并规则：
   * - 当前版本只补/规整 profession-state 已知字段，未知 legacy 字段原样保留；
   * - 任一端为未来版本时，未知扩展按 extensionOf 原样保留，经典 clues/runs 仍可继续演进。
   */
  function mergeDiscoveryExtension(base, incoming, at, acceptIncomingExtension) {
    const acceptIncoming = acceptIncomingExtension !== false;
    const state = professionStateApi();
    const source = isObject(incoming) ? jsonClone(incoming) : {};
    if (!state) {
      const out = jsonClone(base || {}) || {};
      Object.keys(source).forEach((field) => {
        if (acceptIncoming || PROFESSION_EXTENSION_FIELDS.indexOf(field) < 0) out[field] = jsonClone(source[field]);
      });
      if (!acceptIncoming) {
        PROFESSION_EXTENSION_FIELDS.forEach((field) => {
          if (Object.prototype.hasOwnProperty.call(base || {}, field)) out[field] = jsonClone(base[field]);
          else delete out[field];
        });
      }
      out.updatedAt = laterIso(out.updatedAt, at);
      return out;
    }
    const baseFuture = futureProfessionState(base);
    const incomingFuture = acceptIncoming && futureProfessionState(source);
    if (baseFuture || incomingFuture) {
      const futureSource = baseFuture ? base : source;
      const preserved = state.extensionOf(futureSource) || {};
      const out = baseFuture ? source : jsonClone(source) || {};
      Object.keys(preserved).forEach((field) => {
        out[field] = jsonClone(preserved[field]);
      });
      out.updatedAt = laterIso(laterIso(preserved.updatedAt, out.updatedAt), at);
      return out;
    }
    const normalizedBase = state.normalizeExtension(isObject(base) ? base : {}, at);
    const normalizedIncoming = state.normalizeExtension(source, at);
    const out = source;
    PROFESSION_EXTENSION_FIELDS.forEach((field) => {
      if (acceptIncoming && Object.prototype.hasOwnProperty.call(source, field)) out[field] = jsonClone(normalizedIncoming[field]);
      else out[field] = jsonClone(normalizedBase[field]);
    });
    const merged = state.mergeIntoDiscovery(out, out, at) || out;
    if (merged && isObject(merged)) merged.updatedAt = laterIso(laterIso(base && base.updatedAt, source.updatedAt), at);
    return merged;
  }

  function normalizeStoredDiscovery(value, at) {
    if (!isObject(value)) return null;
    return mergeDiscoveryExtension(value, value, validIso(value.updatedAt) ? value.updatedAt : at);
  }

  function replaceDiscoveryExtension(value, extension, at) {
    const out = isObject(value) ? jsonClone(value) || {} : {};
    if (isObject(extension)) {
      Object.keys(extension).forEach((field) => {
        if (field !== 'updatedAt') out[field] = jsonClone(extension[field]);
      });
    }
    if (validIso(at)) out.updatedAt = laterIso(out.updatedAt, at);
    return out;
  }

  /* ------------------------------------------------------------------ *
   * 发现状态（state / discovery）
   * ------------------------------------------------------------------ */

  function getDiscoveryState() {
    return txRun(['state'], 'readonly', (ctx) => {
      ctx.bind(ctx.store('state').get(STATE_KEY_DISCOVERY), (row) => {
        if (!row || typeof row !== 'object') {
          ctx.done(null);
          return;
        }
        const value = Object.prototype.hasOwnProperty.call(row, 'value') ? row.value : null;
        ctx.done(normalizeStoredDiscovery(value, row.updatedAt));
      });
    }).then((res) => (res.ok ? res.result : null));
  }

  function readDiscoveryGeneration(ctx, done) {
    ctx.bind(ctx.store('state').get(STATE_KEY_DISCOVERY_GENERATION), (row) => {
      const value = row && Number.isFinite(Number(row.value)) && Number(row.value) >= 0 ? Math.floor(Number(row.value)) : 0;
      done(value);
    });
  }

  function writeDiscoveryGeneration(ctx, value, done) {
    ctx.bind(ctx.store('state').put({
      key: STATE_KEY_DISCOVERY_GENERATION,
      schemaVersion: SCHEMA_VERSION,
      value: Math.max(0, Math.floor(Number(value) || 0)),
      updatedAt: nowIso(),
    }), done);
  }

  /* ------------------------------------------------------------------ *
   * 0.21 生涯封存（career-archive state 行）
   *
   * - 封存只写标记，保留全部数据/live run；解冻删除标记并推进 discovery-generation，
   *   使旧标签持有的代次失效。
   * - assertCareerWritable 是同步 helper，供 readwrite 事务 body 内调用：同一事务内
   *   通过 IDBRequest 回调重读标记，封存则 ctx.fail('career-archived', ...) abort，
   *   绝不先写后判，杜绝半提交。
   * ------------------------------------------------------------------ */

  function normalizeArchiveRow(row) {
    if (!row || typeof row !== 'object' || !isObject(row.value)) return null;
    const value = row.value;
    const careerId = typeof value.careerId === 'string' && value.careerId ? value.careerId : null;
    const archivedAt = typeof value.archivedAt === 'string' && value.archivedAt ? value.archivedAt : null;
    if (!careerId && !archivedAt) return null;
    return { careerId, archivedAt };
  }

  function readCareerArchive(ctx, done) {
    ctx.bind(ctx.store('state').get(STATE_KEY_CAREER_ARCHIVE), (row) => {
      done(normalizeArchiveRow(row));
    });
  }

  /** 同步事务内封存守卫：封存时 ctx.fail('career-archived', ...)（当前事务整体 abort）。 */
  function assertCareerWritable(ctx, reasonPrefix) {
    const prefix = typeof reasonPrefix === 'string' && reasonPrefix ? reasonPrefix : 'career-write';
    readCareerArchive(ctx, (archive) => {
      if (archive) ctx.fail('career-archived', prefix + ':career-archived');
    });
  }

  /* 退役生涯在完全重置/替换导入后仍留在库里，但已不属于当前身份，旧标签不得再写。 */
  const FORMER_CAREER_MARKER = 'former-career';
  const FORMER_CAREER_PREFIX = FORMER_CAREER_MARKER + ':';
  const FORMER_CAREER_LIMIT = 256;

  function formerCareerKey(careerId) {
    return FORMER_CAREER_PREFIX + careerId;
  }

  function rememberFormerCareer(ctx, careerId, done) {
    const core = coreApi();
    if (!core || !core.isValidCareerId(careerId)) {
      if (typeof done === 'function') done();
      return;
    }
    const store = ctx.store('state');
    ctx.bind(store.get(formerCareerKey(careerId)), (existing) => {
      if (existing) {
        if (typeof done === 'function') done();
        return;
      }
      ctx.bind(store.getAll(), (rows) => {
        const keys = (Array.isArray(rows) ? rows : [])
          .filter((row) => row && typeof row.key === 'string' && row.key.indexOf(FORMER_CAREER_PREFIX) === 0)
          .map((row) => row.key)
          .sort();
        const retire = (removeDone) => {
          if (keys.length < FORMER_CAREER_LIMIT) {
            removeDone();
            return;
          }
          const remove = (index) => {
            if (index >= keys.length - FORMER_CAREER_LIMIT + 1) {
              removeDone();
              return;
            }
            ctx.bind(store.delete(keys[index]), () => remove(index + 1));
          };
          remove(0);
        };
        retire(() => ctx.bind(store.put({
          key: formerCareerKey(careerId),
          schemaVersion: SCHEMA_VERSION,
          updatedAt: nowIso(),
          value: { careerId, retiredAt: nowIso() },
        }), () => {
          if (typeof done === 'function') done();
        }));
      });
    });
  }

  function assertCareerActive(ctx, careerId, reasonPrefix) {
    if (!careerId) return;
    const prefix = typeof reasonPrefix === 'string' && reasonPrefix ? reasonPrefix : 'career-write';
    ctx.bind(ctx.store('state').get(formerCareerKey(careerId)), (row) => {
      if (row) ctx.fail('career-reset', prefix + ':career-reset');
    });
  }

  /**
   * 只读封存状态：{ok:true, archived:boolean, careerId:string|null, archivedAt:string|null}。
   * 无标记（含 DB 不可用时）archived:false；读失败也返回结构化失败，不伪装为未封存。
   */
  function getArchiveState() {
    return txRun(['state'], 'readonly', (ctx) => {
      readCareerArchive(ctx, (archive) => {
        ctx.done({
          ok: true,
          archived: !!archive,
          careerId: archive ? archive.careerId : null,
          archivedAt: archive ? archive.archivedAt : null,
        });
      });
    }).then((res) => (res.ok ? res.result : failure(res.reason, res.error)));
  }

  /**
   * 封存 / 解冻：setCareerArchived(true, {careerId, now}) 写标记；false 删除标记并递增代次。
   * 成功返回 {ok:true, archived, careerId, generation}；失败结构化且事务 abort。
   */
  function setCareerArchived(archived, options) {
    const opts = isObject(options) ? options : {};
    const want = archived === true;
    const at = typeof opts.now === 'string' && opts.now ? opts.now : nowIso();
    return txRun(['state'], 'readwrite', (ctx) => {
      readCareerArchive(ctx, (current) => {
        if (want) {
          const careerId = typeof opts.careerId === 'string' && opts.careerId
            ? opts.careerId
            : current && current.careerId ? current.careerId : null;
          const row = {
            key: STATE_KEY_CAREER_ARCHIVE,
            schemaVersion: SCHEMA_VERSION,
            updatedAt: at,
            value: { careerId, archivedAt: current && current.archivedAt ? current.archivedAt : at },
          };
          ctx.bind(ctx.store('state').put(row), () => {
            readDiscoveryGeneration(ctx, (generation) => {
              ctx.done({ ok: true, archived: true, careerId, generation });
            });
          });
          return;
        }
        ctx.bind(ctx.store('state').delete(STATE_KEY_CAREER_ARCHIVE), () => {
          readDiscoveryGeneration(ctx, (generation) => {
            const next = generation + 1;
            writeDiscoveryGeneration(ctx, next, () => {
              ctx.done({ ok: true, archived: false, careerId: current ? current.careerId : null, generation: next });
            });
          });
        });
      });
    }).then((res) => (res.ok ? res.result : failure(res.reason, res.error)));
  }

  function getDiscoveryGeneration() {
    return txRun(['state'], 'readonly', (ctx) => {
      readDiscoveryGeneration(ctx, (value) => ctx.done({ ok: true, generation: value }));
    }).then((res) => (res.ok ? res.result : failure(res.reason, res.error)));
  }

  function bumpDiscoveryGeneration() {
    return txRun(['state'], 'readwrite', (ctx) => {
      assertCareerWritable(ctx, 'bump-generation');
      readDiscoveryGeneration(ctx, (value) => {
        const next = value + 1;
        writeDiscoveryGeneration(ctx, next, () => ctx.done({ ok: true, generation: next }));
      });
    }).then((res) => (res.ok ? res.result : failure(res.reason, res.error)));
  }

  function getDiscoverySnapshot(options) {
    const includeLegacyMigration = options && options.includeLegacyMigration === true;
    return txRun(includeLegacyMigration ? ['state', 'quests'] : ['state'], 'readonly', (ctx) => {
      const stateStore = ctx.store('state');
      readDiscoveryGeneration(ctx, (generation) => {
        ctx.bind(stateStore.get(STATE_KEY_DISCOVERY), (row) => {
          const raw = row && isObject(row.value) ? row.value : null;
          const result = { ok: true, state: normalizeStoredDiscovery(raw, row && row.updatedAt), generation };
          /* Normalize adds the current version to the snapshot even for older disk rows. */
          if (!includeLegacyMigration || (raw && raw.professionVersion !== undefined)) {
            ctx.done(result);
            return;
          }
          if (raw && isObject(raw.clues) && Object.keys(raw.clues).length) {
            ctx.done(Object.assign(result, { legacyProfessionMigrationPending: true }));
            return;
          }
          ctx.bind(stateStore.get(STATE_KEY_CAREER), (pointer) => {
            if (pointer) {
              ctx.done(Object.assign(result, { legacyProfessionMigrationPending: true }));
              return;
            }
            ctx.bind(ctx.store('quests').getAll(), (quests) => {
              ctx.done(Object.assign(result, { legacyProfessionMigrationPending: legacyStoryCareerIds(quests, coreApi()).size > 0 }));
            });
          });
        });
      });
    }).then((res) => (res.ok ? res.result : failure(res.reason, res.error)));
  }

  function normalizeDiscoveryGeneration(options) {
    const value = isObject(options) ? options.generation : undefined;
    return Number.isFinite(Number(value)) && Number(value) >= 0 ? Math.floor(Number(value)) : null;
  }

  function requireDiscoveryGeneration(ctx, options, reasonPrefix, done) {
    const prefix = typeof reasonPrefix === 'string' && reasonPrefix ? reasonPrefix : 'discovery-write';
    const expected = normalizeDiscoveryGeneration(options);
    readDiscoveryGeneration(ctx, (current) => {
      if (expected === null) {
        ctx.done({ ok: false, reason: 'missing-generation', generation: current });
        return;
      }
      if (expected !== current) {
        ctx.done({ ok: false, reason: 'stale-generation', generation: current });
        return;
      }
      done(current);
    });
  }

  function saveDiscoveryState(state, options) {
    const value = state === undefined ? null : state;
    const at = nowIso();
    return txRun(['state'], 'readwrite', (ctx) => {
      assertCareerWritable(ctx, 'save-discovery-state');
      requireDiscoveryGeneration(ctx, options, 'save-discovery-state', () => {
        ctx.bind(ctx.store('state').get(STATE_KEY_DISCOVERY), (existingRow) => {
          const existing = existingRow && isObject(existingRow.value) ? existingRow.value : null;
          const merged = mergeDiscoveryExtension(existing, value, validIso(at) ? at : nowIso(), false);
          const rowUpdatedAt = laterIso(existingRow && existingRow.updatedAt, merged.updatedAt);
          if (isObject(merged)) merged.updatedAt = rowUpdatedAt;
          const row = { key: STATE_KEY_DISCOVERY, schemaVersion: SCHEMA_VERSION, updatedAt: rowUpdatedAt, value: merged };
          ctx.bind(ctx.store('state').put(row), () => ctx.done({ ok: true }));
        });
      });
    }).then((res) => (res.ok ? res.result : failure(res.reason, res.error)));
  }

  function updateStoryRead(request) {
    if (!isObject(request)) return Promise.resolve(failure('bad-story-read'));
    const sceneId = validStoryReadId(request.sceneId) ? request.sceneId : null;
    const continuityId = validStoryReadId(request.continuityId) ? request.continuityId : null;
    if (!sceneId && !continuityId) return Promise.resolve(failure('bad-story-read'));
    if (!professionStateApi()) return Promise.resolve(failure('profession-state-unavailable'));
    const at = nowIso();
    return txRun(['state'], 'readwrite', (ctx) => {
      assertCareerWritable(ctx, 'update-story-read');
      requireDiscoveryGeneration(ctx, request, 'update-story-read', (generation) => {
        const stateStore = ctx.store('state');
        ctx.bind(stateStore.get(STATE_KEY_DISCOVERY), (stateRow) => {
          const existing = stateRow && isObject(stateRow.value) ? stateRow.value : null;
          if (futureProfessionState(existing)) {
            ctx.done({ ok: false, reason: 'future-profession-version', generation });
            return;
          }
          const merged = isObject(existing) ? jsonClone(existing) : {};
          const currentCursor = isObject(merged.narrativeCursor) ? merged.narrativeCursor : {};
          const hasStoryCursor = Object.prototype.hasOwnProperty.call(currentCursor, 'storySceneId')
            || Object.prototype.hasOwnProperty.call(currentCursor, 'storyReadSceneIds')
            || Object.prototype.hasOwnProperty.call(currentCursor, 'storyContinuityReadIds');
          const nextStorySceneId = sceneId || currentCursor.storySceneId || null;
          const nextStoryReadSceneIds = mergeStoryReadIds(currentCursor.storyReadSceneIds, sceneId);
          const nextStoryContinuityReadIds = mergeStoryReadIds(currentCursor.storyContinuityReadIds, continuityId);
          if (sameStoryCursorField(currentCursor.storySceneId, nextStorySceneId)
            && sameStoryCursorField(currentCursor.storyReadSceneIds, nextStoryReadSceneIds)
            && sameStoryCursorField(currentCursor.storyContinuityReadIds, nextStoryContinuityReadIds)
            && hasStoryCursor) {
            ctx.done({ ok: true, state: merged, generation });
            return;
          }
          merged.narrativeCursor = Object.assign({}, currentCursor, {
            storySceneId: nextStorySceneId,
            storyReadSceneIds: nextStoryReadSceneIds,
            storyContinuityReadIds: nextStoryContinuityReadIds,
          });
          merged.updatedAt = laterIso(merged.updatedAt, at);
          ctx.bind(stateStore.put({
            key: STATE_KEY_DISCOVERY,
            schemaVersion: SCHEMA_VERSION,
            updatedAt: laterIso(stateRow && stateRow.updatedAt, merged.updatedAt),
            value: merged,
          }), () => ctx.done({ ok: true, state: merged, generation }));
        });
      });
    }).then((res) => (res.ok ? res.result : failure(res.reason, res.error)));
  }

  const DISCOVERY_STAGE_ORDER = Object.freeze(['DORMANT', 'GLIMPSED', 'CURIOUS', 'LOCAL', 'RESIDENT', 'EXPLORER']);

  function discoveryStageRank(stage) {
    const index = DISCOVERY_STAGE_ORDER.indexOf(stage);
    return index < 0 ? 0 : index;
  }

  function mergeDiscoveryClueMaps(existingClues, incomingClues) {
    const out = Object.assign({}, isObject(existingClues) ? existingClues : {});
    const right = isObject(incomingClues) ? incomingClues : {};
    Object.keys(right).forEach((clueId) => {
      const left = out[clueId];
      const add = right[clueId];
      if (!isObject(left)) {
        if (isObject(add)) out[clueId] = jsonClone(add);
        return;
      }
      if (!isObject(add)) return;
      const merged = Object.assign({}, left, add);
      merged.openedAt = left.openedAt || add.openedAt || null;
      merged.dismissed = left.dismissed === true || add.dismissed === true;
      merged.seenAt = left.seenAt && add.seenAt
        ? (String(left.seenAt) < String(add.seenAt) ? left.seenAt : add.seenAt)
        : (left.seenAt || add.seenAt || null);
      merged.updatedAt = String(left.updatedAt || '') > String(add.updatedAt || '') ? left.updatedAt : add.updatedAt;
      out[clueId] = merged;
    });
    return out;
  }

  function mergeDiscoveryRunsMaps(existingRuns, incomingRuns, actionType, action) {
    const left = isObject(existingRuns) ? existingRuns : {};
    const right = isObject(incomingRuns) ? incomingRuns : {};
    const merged = Object.assign({}, right);
    Object.keys(left).forEach((gameId) => {
      const current = left[gameId] || {};
      const incoming = merged[gameId] || {};
      if (actionType === 'RUN_ENDED' && action.run && action.run.gameId === gameId) {
        const baseCount = action.baseRuns && action.baseRuns[gameId] ? Number(action.baseRuns[gameId].eligibleRuns) || 0 : 0;
        const incomingCount = Number(incoming.eligibleRuns) || 0;
        const delta = Math.max(0, incomingCount - baseCount);
        merged[gameId] = Object.assign({}, current, incoming, {
          eligibleRuns: (Number(current.eligibleRuns) || 0) + delta,
          lastRunAt: incoming.lastRunAt || current.lastRunAt,
          lastRunId: incoming.lastRunId || current.lastRunId,
        });
        return;
      }
      const leftEligible = Number(current.eligibleRuns) || 0;
      const rightEligible = Number(incoming.eligibleRuns) || 0;
      merged[gameId] = Object.assign({}, current, incoming, {
        eligibleRuns: Math.max(leftEligible, rightEligible),
        lastRunAt: String(current.lastRunAt || '') > String(incoming.lastRunAt || '') ? current.lastRunAt : incoming.lastRunAt,
        lastRunId: String(current.lastRunAt || '') > String(incoming.lastRunAt || '') ? current.lastRunId : incoming.lastRunId,
      });
    });
    return merged;
  }

  /** T02 冻结形状：professionEvents:[{action,input}] 优先，否则 professionEvent:{action,input}。 */
  function professionEventsFromAction(action, actionType, at) {
    if (!isObject(action)) return [];
    const list = Array.isArray(action.professionEvents)
      ? action.professionEvents
      : isObject(action.professionEvent) ? [action.professionEvent] : [];
    /* 只有真实结算/读信事件才允许驱动职业状态；SAVE_STATE / SET_HINTS / LETTER_FOLLOWED 不得改写。 */
    if (actionType !== 'RUN_ENDED' && actionType !== 'CLUE_OPENED') return [];
    return list.map((event) => {
      if (!isObject(event) || typeof event.action !== 'string') return null;
      const input = Object.assign({}, isObject(event.input) ? event.input : {});
      if (input.catalog === undefined) input.catalog = action.catalog;
      if (input.gameId === undefined) input.gameId = action.gameId;
      if (input.clueId === undefined) input.clueId = action.clueId;
      if (input.clueOpened === undefined && actionType === 'CLUE_OPENED') input.clueOpened = true;
      if (input.at === undefined) input.at = validIso(action.at) ? action.at : at;
      return {
        action: event.action,
        input,
        at: validIso(input.at) ? input.at : at,
        rawState: Object.prototype.hasOwnProperty.call(event, 'state') || Object.prototype.hasOwnProperty.call(event, 'extension'),
      };
    }).filter(Boolean);
  }

  function applyProfessionClueFacts(value, events, at) {
    const out = isObject(value) ? value : {};
    events.forEach((event) => {
      if (event.action !== 'GLIMPSED' && event.action !== 'READ') return;
      const input = event.input || {};
      const clueId = typeof input.clueId === 'string' ? input.clueId : '';
      const gameId = typeof input.gameId === 'string' ? input.gameId : '';
      if (!clueId || !gameId) return;
      if (!isObject(out.clues)) out.clues = {};
      const prior = isObject(out.clues[clueId]) ? out.clues[clueId] : {};
      const row = Object.assign({}, prior, {
        clueId,
        sourceGame: prior.sourceGame || gameId,
        firstSeenRunId: prior.firstSeenRunId || null,
        seenAt: prior.seenAt || at,
        openedAt: event.action === 'READ' && input.clueOpened === true ? (prior.openedAt || at) : (prior.openedAt || null),
        dismissed: prior.dismissed === true,
        updatedAt: laterIso(prior.updatedAt, at),
      });
      out.clues[clueId] = row;
      if (!out.firstSourceGame) out.firstSourceGame = gameId;
      if (!out.firstClueId) out.firstClueId = clueId;
    });
    return out;
  }

  /**
   * 同事务读-合并-写发现状态：按动作在当前 DB 状态上归约。
   * - SET_HINTS 只改偏好，不拿旧快照重写线索/阶段；
   * - CLUE_OPENED / LETTER_FOLLOWED 要求当前 DB 仍有线索，否则零写入；
   * - RUN_ENDED 用基线 delta 累计计数，线索保留并集；
   * - SAVE_STATE 合并线索（保留 openedAt/dismissed）与阶段单调前进，不能擦掉另一页的已读记录。
   */
  function mergeDiscoveryState(state, discoveryRecords, options) {
    const core = coreApi();
    if (!core) return Promise.resolve(failure('core-unavailable'));
    if (!isObject(state)) return Promise.resolve(failure('bad-state'));
    const action = isObject(options) ? options.action : null;
    const actionType = action && typeof action.type === 'string' ? action.type : '';
    const value = jsonClone(state) || {};
    const records = Array.isArray(discoveryRecords)
      ? discoveryRecords
      : isObject(discoveryRecords)
        ? [discoveryRecords]
        : [];
    const at = nowIso();
    return txRun(['state', 'discovery'], 'readwrite', (ctx) => {
      assertCareerWritable(ctx, 'merge-discovery');
      const stateStore = ctx.store('state');
      readDiscoveryGeneration(ctx, (currentGeneration) => {
        const requestedGeneration = action && Number.isFinite(Number(action.generation)) ? Math.floor(Number(action.generation)) : null;
        if (requestedGeneration === null) {
          ctx.done({ ok: false, reason: 'missing-generation', generation: currentGeneration });
          return;
        }
        if (requestedGeneration !== currentGeneration) {
          ctx.done({ ok: false, reason: 'stale-generation', generation: currentGeneration });
          return;
        }
        ctx.bind(stateStore.get(STATE_KEY_DISCOVERY), (existingRow) => {
          const existing = existingRow && isObject(existingRow.value) ? existingRow.value : null;
          const existingClues = existing && isObject(existing.clues) ? existing.clues : null;
          if (actionType === 'CLUE_OPENED') {
            const clueId = action && typeof action.clueId === 'string' ? action.clueId : '';
            if (!existingClues || !clueId || !existingClues[clueId]) {
              ctx.done({ ok: false, reason: 'not-discovered', generation: currentGeneration, state: existing || null });
              return;
            }
          }
          if (actionType === 'LETTER_FOLLOWED' && (!existingClues || Object.keys(existingClues).length === 0)) {
            ctx.done({ ok: false, reason: 'not-discovered', generation: currentGeneration, state: existing || null });
            return;
          }
          let merged;
          if (!existing) {
            merged = jsonClone(value) || {};
          } else if (actionType === 'SET_HINTS') {
            merged = jsonClone(existing) || {};
            merged.hintsEnabled = value.hintsEnabled !== false;
          } else {
            merged = jsonClone(existing) || {};
            merged.hintsEnabled = existing.hintsEnabled !== false;
            merged.clues = mergeDiscoveryClueMaps(existing.clues, value.clues);
            merged.stage = discoveryStageRank(value.stage) > discoveryStageRank(existing.stage) ? value.stage : existing.stage;
            merged.runs = mergeDiscoveryRunsMaps(existing.runs, value.runs, actionType, action);
            merged.firstSourceGame = existing.firstSourceGame || value.firstSourceGame || null;
            merged.firstClueId = existing.firstClueId || value.firstClueId || null;
            merged.portSeenAt = existing.portSeenAt || value.portSeenAt || null;
            merged.careerSignedAt = existing.careerSignedAt || value.careerSignedAt || null;
            merged.explorerAt = existing.explorerAt || value.explorerAt || null;
          }
          let professionMeta = null;
          const events = professionEventsFromAction(action, actionType, at);
          if (events.length) {
            const ps = professionStateApi();
            if (!ps) {
              ctx.done({ ok: false, reason: 'profession-state-unavailable', generation: currentGeneration });
              return;
            }
            for (let i = 0; i < events.length; i += 1) {
              const event = events[i];
              if (event.rawState) {
                ctx.done({ ok: false, reason: 'bad-profession-state', generation: currentGeneration });
                return;
              }
              if (event.action !== 'GLIMPSED' && event.action !== 'READ') {
                ctx.done({ ok: false, reason: 'bad-profession-action', generation: currentGeneration, error: 'bad-profession-action:' + JSON.stringify(event.action) + ':' + typeof event.action });
                return;
              }
              const method = PROFESSION_REDUCER_METHOD[event.action];
              if (!method || typeof ps[method] !== 'function') {
                ctx.done({ ok: false, reason: 'bad-profession-action', generation: currentGeneration, error: 'bad-profession-action:' + event.action + ':' + method + ':' + typeof ps[method] });
                return;
              }
              const currentExtension = ps.extensionOf(merged) || ps.initialState(event.at);
              const reduced = ps[method](currentExtension, Object.assign({}, event.input, { at: event.at }));
              if (!reduced.ok) {
                ctx.done({ ok: false, reason: reduced.reason || 'profession-reducer-failed', generation: currentGeneration });
                return;
              }
              merged = replaceDiscoveryExtension(merged, reduced.state, at);
              if (!professionMeta) professionMeta = {};
              if (reduced.duplicate === true) professionMeta.duplicate = true;
              if (reduced.newlyAccepted === true) professionMeta.newlyAccepted = true;
            }
            merged = applyProfessionClueFacts(merged, events, at);
          }
          merged = mergeDiscoveryExtension(existing || {}, merged, at);
          const rowUpdatedAt = laterIso(existingRow && existingRow.updatedAt, merged.updatedAt);
          if (isObject(merged)) merged.updatedAt = rowUpdatedAt;
          const row = { key: STATE_KEY_DISCOVERY, schemaVersion: SCHEMA_VERSION, updatedAt: rowUpdatedAt, value: merged };
          ctx.bind(stateStore.put(row), () => {
            const store = ctx.store('discovery');
            const tasks = records.map((record) => (next) => {
              if (!isObject(record) || typeof record.clueId !== 'string' || !core.isToken(record.clueId)) { next(); return; }
              const copy = jsonClone(record) || {};
              ctx.bind(store.get(copy.clueId), (existingRecord) => {
                const prior = isObject(existingRecord) ? existingRecord : null;
                const mergedRecord = Object.assign({}, prior || {}, copy);
                mergedRecord.clueId = copy.clueId;
                mergedRecord.openedAt = (prior && prior.openedAt) || copy.openedAt || null;
                mergedRecord.dismissed = (prior && prior.dismissed === true) || copy.dismissed === true;
                mergedRecord.seenAt = prior && prior.seenAt && copy.seenAt
                  ? (String(prior.seenAt) < String(copy.seenAt) ? prior.seenAt : copy.seenAt)
                  : ((prior && prior.seenAt) || copy.seenAt || null);
                mergedRecord.updatedAt = laterIso(mergedRecord.updatedAt, typeof copy.updatedAt === 'string' ? copy.updatedAt : at);
                ctx.bind(store.put(mergedRecord), next);
              });
            });
            if (actionType === 'CLUE_OPENED' && action && typeof action.clueId === 'string') {
              tasks.push((next) => {
                ctx.bind(store.get(action.clueId), (recordRow) => {
                  const mergedRecord = Object.assign({ clueId: action.clueId }, isObject(recordRow) ? recordRow : {}, {
                    openedAt: (isObject(recordRow) && recordRow.openedAt) || (action.at && String(action.at)) || at,
                    updatedAt: laterIso(isObject(recordRow) && recordRow.updatedAt, at),
                  });
                  ctx.bind(store.put(mergedRecord), next);
                });
              });
            }
            const doneValue = { ok: true, value: merged, generation: currentGeneration };
            if (professionMeta) Object.keys(professionMeta).forEach((key) => { doneValue[key] = professionMeta[key]; });
            sequence(tasks, () => ctx.done(doneValue));
          });
        });
      });
    }).then((res) => (res.ok ? res.result : failure(res.reason, res.error)));
  }

  function listDiscovery() {
    return txRun(['discovery'], 'readonly', (ctx) => {
      ctx.bind(ctx.store('discovery').getAll(), (rows) => ctx.done(Array.isArray(rows) ? rows : []));
    }).then((res) => (res.ok ? res.result : []));
  }

  function normalizeDiscoveryRecord(raw, at) {
    /* 未知字段原样保留，避免未来内容/职业扩展在普通发现写入时被裁掉。 */
    const record = jsonClone(raw) || {};
    record.clueId = raw.clueId;
    record.sourceGame = typeof raw.sourceGame === 'string' ? raw.sourceGame : null;
    record.firstSeenRunId = typeof raw.firstSeenRunId === 'string' ? raw.firstSeenRunId : null;
    record.seenAt = typeof raw.seenAt === 'string' ? raw.seenAt : null;
    record.openedAt = typeof raw.openedAt === 'string' ? raw.openedAt : null;
    record.dismissed = raw.dismissed === true;
    record.updatedAt = typeof raw.updatedAt === 'string' ? raw.updatedAt : at;
    return record;
  }

  function putDiscovery(records, options) {
    const core = coreApi();
    const list = Array.isArray(records) ? records : isObject(records) ? [records] : null;
    if (!list) return Promise.resolve(failure('bad-records'));
    for (let i = 0; i < list.length; i += 1) {
      const record = list[i];
      if (!isObject(record) || !core || !core.isToken(record.clueId)) return Promise.resolve(failure('bad-record'));
    }
    const at = nowIso();
    return txRun(['state', 'discovery'], 'readwrite', (ctx) => {
      assertCareerWritable(ctx, 'put-discovery');
      requireDiscoveryGeneration(ctx, options, 'put-discovery', () => {
        const store = ctx.store('discovery');
        const tasks = list.map((record) => (next) => {
          ctx.bind(store.put(normalizeDiscoveryRecord(record, at)), next);
        });
        sequence(tasks, () => ctx.done({ ok: true, count: list.length }));
      });
    }).then((res) => (res.ok ? res.result : failure(res.reason, res.error)));
  }

  /* ------------------------------------------------------------------ *
   * 兼容适配层（非 ADR 必需接口）
   *
   * D15-04 的 bridge.js 在并行开发中以“候选方法名探测”的方式适配生涯 DB
   * （saveState / getState / putDiscovery(单条)），为了不修改他人文件，
   * 这里提供同名薄包装；语义与 saveDiscoveryState / getDiscoveryState 完全一致：
   * - saveState({key:'discovery', ...state}) → state store 行 {key, value: state}
   * - getState(key) → 扁平 {key, ...state}（bridge 侧 discovery.normalizeState 需要扁平对象）
   * ------------------------------------------------------------------ */

  function saveState(record, options) {
    if (!isObject(record)) return Promise.resolve(failure('bad-state'));
    const key = typeof record.key === 'string' && record.key && record.key.length <= 120 ? record.key : STATE_KEY_DISCOVERY;
    const copy = jsonClone(record) || {};
    delete copy.key;
    const requestedGeneration = isObject(options) ? options.generation : copy.generation;
    delete copy.generation;
    const keys = Object.keys(copy);
    const value = keys.length === 1 && Object.prototype.hasOwnProperty.call(record, 'value') ? record.value : copy;
    const generationOptions = { generation: requestedGeneration };
    const at = nowIso();
    /* 封存禁止改写任何生涯 state 行（包括 discovery 与 career 指针）。 */
    if (key === STATE_KEY_CAREER_ARCHIVE) return Promise.resolve(failure('archive-reserved'));
    return txRun(['state'], 'readwrite', (ctx) => {
      assertCareerWritable(ctx, 'save-state');
      requireDiscoveryGeneration(ctx, generationOptions, 'save-state', () => {
        const write = (finalValue, updatedAt) => {
          const row = { key, schemaVersion: SCHEMA_VERSION, updatedAt: updatedAt || at, value: finalValue };
          ctx.bind(ctx.store('state').put(row), () => ctx.done({ ok: true }));
        };
        if (key !== STATE_KEY_DISCOVERY) {
          write(value);
          return;
        }
        ctx.bind(ctx.store('state').get(STATE_KEY_DISCOVERY), (existingRow) => {
          const existing = existingRow && isObject(existingRow.value) ? existingRow.value : null;
          const merged = mergeDiscoveryExtension(existing, value, at, false);
          const rowUpdatedAt = laterIso(existingRow && existingRow.updatedAt, merged.updatedAt);
          if (isObject(merged)) merged.updatedAt = rowUpdatedAt;
          write(merged, rowUpdatedAt);
        });
      });
    }).then((res) => (res.ok ? res.result : failure(res.reason, res.error)));
  }

  function getState(key) {
    const name = typeof key === 'string' && key && key.length <= 120 ? key : STATE_KEY_DISCOVERY;
    return txRun(['state'], 'readonly', (ctx) => {
      ctx.bind(ctx.store('state').get(name), (row) => {
        if (!row || typeof row !== 'object') {
          ctx.done(null);
          return;
        }
        if (!Object.prototype.hasOwnProperty.call(row, 'value')) {
          ctx.done(jsonClone(row) || null);
          return;
        }
        const value = row.value;
        if (value && typeof value === 'object' && !Array.isArray(value)) {
          const flat = name === STATE_KEY_DISCOVERY
            ? normalizeStoredDiscovery(value, row.updatedAt) || {}
            : jsonClone(value) || {};
          flat.key = name;
          ctx.done(flat);
          return;
        }
        ctx.done(value === undefined ? null : value);
      });
    }).then((res) => (res.ok ? res.result : null));
  }

  /* ------------------------------------------------------------------ *
   * 生涯身份 / 初始钱包
   * ------------------------------------------------------------------ */

  function legacyStoryCareerIds(quests, core) {
    const rows = core && Array.isArray(quests) ? quests : [];
    return new Set(rows.filter((row) =>
      row && core.isValidCareerId(row.careerId) &&
      (row.nodeId === 'story:C0.port_seen' || row.nodeId === 'C0.port_seen') &&
      (row.status === undefined || row.status === 'cleared')
    ).map((row) => row.careerId));
  }

  /** 首页与告示板深链共用的只读探针。已有库才打开，整次判定使用同一事务快照。 */
  async function readHubEntry() {
    const core = coreApi();
    const factory = factoryRef();
    if (!core || !factory) return failure('hub-entry-unavailable');
    let db;
    try {
      if (typeof factory.databases === 'function') {
        const databases = await factory.databases();
        if (!databases.some((entry) => entry.name === DB_NAME)) return { ok: true };
      }
      db = await new Promise((resolve, reject) => {
        const request = factory.open(DB_NAME);
        let blocked = false;
        request.onupgradeneeded = () => request.transaction.abort();
        request.onsuccess = () => {
          if (blocked) request.result.close();
          else resolve(request.result);
        };
        request.onerror = () => reject(request.error);
        request.onblocked = () => {
          blocked = true;
          reject(new Error('open-blocked'));
        };
      });
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(['state', 'profiles', 'balances', 'quests'], 'readonly');
        const state = tx.objectStore('state');
        const profiles = tx.objectStore('profiles');
        const balances = tx.objectStore('balances');
        const quests = tx.objectStore('quests');
        const result = { ok: true, started: false, archived: false, careerId: null, issue: null };
        tx.oncomplete = () => resolve(result);
        tx.onabort = () => reject(tx.error);
        const read = (request, done) => { request.onsuccess = () => done(request.result); };

        function acceptIdentity(id, profile) {
          result.started = true;
          read(balances.get(id), (balance) => {
            if (profile && balance) result.careerId = id;
            else result.issue = 'incomplete-career';
          });
        }

        function findLegacyIdentity() {
          read(quests.getAll(), (rows) => {
            const ids = legacyStoryCareerIds(rows, core);
            const activeIds = [];
            let pending = ids.size;
            for (const id of ids) {
              read(state.get(formerCareerKey(id)), (former) => {
                if (!former) activeIds.push(id);
                pending -= 1;
                if (pending > 0) return;
                if (activeIds.length === 1) {
                  const [legacyId] = activeIds;
                  read(profiles.get(legacyId), (profile) => acceptIdentity(legacyId, profile));
                } else if (activeIds.length > 1) {
                  result.started = true;
                  result.issue = 'ambiguous-career';
                }
              });
            }
          });
        }

        read(state.get(STATE_KEY_CAREER_ARCHIVE), (row) => {
          // 解冻会删除标记。只要仍有合法标记，就沿用 DB 写入守卫的判定。
          result.archived = !!normalizeArchiveRow(row) || row?.value?.archived === true;
        });
        read(state.get(STATE_KEY_DISCOVERY), (row) => {
          const discovery = row?.value;
          if (!isObject(discovery?.clues)) return;
          const clues = Object.values(discovery.clues).filter((clue) => isObject(clue) && !!clue.sourceGame);
          result.unreadLetter = clues.some((clue) => !clue.openedAt);
          const pendingDelivery = !discovery.portSeenAt && (discovery.stage === 'GLIMPSED' || discovery.stage === 'CURIOUS');
          result.followUpLetter = !result.unreadLetter && pendingDelivery && clues.some((clue) => !!clue.openedAt);
        });
        read(state.get(STATE_KEY_CAREER), (pointer) => {
          const id = (pointer?.value || pointer)?.careerId;
          if (!core.isValidCareerId(id)) return findLegacyIdentity();
          read(state.get(formerCareerKey(id)), (former) => {
            if (former) return findLegacyIdentity();
            read(profiles.get(id), (profile) => {
              if (profile) acceptIdentity(id, profile);
              else findLegacyIdentity();
            });
          });
        });
      });
    } catch (err) {
      return failure('hub-entry-unavailable', errorText(err));
    } finally {
      if (db) db.close();
    }
  }

  function getProfile(careerId) {
    const core = coreApi();
    if (!core || !core.isValidCareerId(careerId)) return Promise.resolve(null);
    return txRun(['profiles'], 'readonly', (ctx) => {
      ctx.bind(ctx.store('profiles').get(careerId), (row) => ctx.done(row || null));
    }).then((res) => (res.ok ? res.result : null));
  }

  function putProfile(profile) {
    const core = coreApi();
    if (!core) return Promise.resolve(failure('core-unavailable'));
    if (!isObject(profile) || !core.isValidCareerId(profile.careerId)) return Promise.resolve(failure('bad-profile'));
    const at = nowIso();
    return txRun(['state', 'profiles'], 'readwrite', (ctx) => {
      assertCareerWritable(ctx, 'put-profile');
      assertCareerActive(ctx, profile.careerId, 'put-profile');
      ctx.bind(ctx.store('profiles').get(profile.careerId), (existing) => {
        const record = jsonClone(profile) || {};
        record.careerId = profile.careerId;
        record.schemaVersion = SCHEMA_VERSION;
        record.createdAt = existing && typeof existing.createdAt === 'string' ? existing.createdAt : typeof profile.createdAt === 'string' ? profile.createdAt : at;
        record.updatedAt = at;
        ctx.bind(ctx.store('profiles').put(record), () => ctx.done({ profile: record }));
      });
    }).then((res) => (res.ok ? Object.assign({ ok: true }, res.result) : failure(res.reason, res.error)));
  }

  function createInitialCareerRecords(ctx, core, originGameId, at, done) {
    let initial;
    try {
      initial = core.initialCareer({ originGameId, now: at });
    } catch (err) {
      ctx.fail('core-error', errorText(err));
      return;
    }
    if (!initial || !isObject(initial.profile) || !isObject(initial.balance) || !isObject(initial.ledger)) {
      ctx.fail('core-incompatible');
      return;
    }
    const careerId = initial.profile.careerId;
    const pointer = {
      key: STATE_KEY_CAREER,
      schemaVersion: SCHEMA_VERSION,
      updatedAt: at,
      value: { careerId, originGameId: initial.profile.originGameId, createdAt: at },
    };
    ctx.bindConstraint(ctx.store('profiles').add(initial.profile), 'write-failed', () => {
      ctx.bindConstraint(ctx.store('balances').add(initial.balance), 'write-failed', () => {
        ctx.bindConstraint(ctx.store('ledgers').add(initial.ledger), 'write-failed', () => {
          ctx.bind(ctx.store('state').put(pointer), () => {
            done({
              ok: true,
              created: true,
              careerId,
              profile: initial.profile,
              balance: initial.balance,
            });
          });
        });
      });
    });
  }

  function writeInitialCareer(ctx, core, originGameId, at) {
    createInitialCareerRecords(ctx, core, originGameId, at, (created) => ctx.done(created));
  }

  function ensureCareer(input) {
    const core = coreApi();
    if (!core) return Promise.resolve(failure('core-unavailable'));
    const options = isObject(input) ? input : {};
    const at = typeof options.now === 'string' && options.now ? options.now : nowIso();
    const originGameId = typeof options.originGameId === 'string' ? options.originGameId : null;
    return txRun(['state', 'profiles', 'balances', 'ledgers'], 'readwrite', (ctx) => {
      assertCareerWritable(ctx, 'ensure-career');
      ctx.bind(ctx.store('state').get(STATE_KEY_CAREER), (pointer) => {
        const value = pointer && isObject(pointer.value) ? pointer.value : null;
        const careerId = value && core.isValidCareerId(value.careerId) ? value.careerId : null;
        if (!careerId) {
          writeInitialCareer(ctx, core, originGameId, at);
          return;
        }
        ctx.bind(ctx.store('state').get(formerCareerKey(careerId)), (former) => {
          if (former) {
            ctx.fail('career-reset', 'ensure-career:career-reset');
            return;
          }
          ctx.bind(ctx.store('profiles').get(careerId), (profile) => {
            if (!profile) {
              writeInitialCareer(ctx, core, originGameId, at);
              return;
            }
            ctx.bind(ctx.store('balances').get(careerId), (balance) => {
              ctx.done({ ok: true, created: false, careerId, profile, balance: balance || null });
            });
          });
        });
      });
    }).then((res) => (res.ok ? res.result : failure(res.reason, res.error)));
  }

  function readAllRows(ctx, storeName, done) {
    ctx.bind(ctx.store(storeName).getAll(), (rows) => done(Array.isArray(rows) ? rows : []));
  }

  function sameProfessionExtension(a, b) {
    const stable = (value) => {
      if (Array.isArray(value)) return value.map(stable);
      if (isObject(value)) {
        const out = {};
        Object.keys(value).sort().forEach((key) => {
          if (key !== 'updatedAt') out[key] = stable(value[key]);
        });
        return out;
      }
      return value;
    };
    return JSON.stringify(stable(a || {})) === JSON.stringify(stable(b || {}));
  }

  function findCompleteLegacyProfile(ctx, core, quests, profiles, done) {
    const survivingIds = [];
    const stateStore = ctx.store('state');
    const checkIds = Array.from(legacyStoryCareerIds(quests, core), (id) => (next) => {
      ctx.bind(stateStore.get(formerCareerKey(id)), (former) => {
        if (!former) survivingIds.push(id);
        next();
      });
    });
    sequence(checkIds, () => {
      const profile = survivingIds.length === 1 && profiles.find((row) => row && row.careerId === survivingIds[0]);
      if (!profile) return done(null);
      ctx.bind(ctx.store('balances').get(profile.careerId), (balance) => done(balance ? profile : null));
    });
  }

  /**
   * 0.22 唯一职业状态落盘入口。所有守卫、代次、reducer 与身份/扩展写入都在同一 IDB 事务内。
   * created 只由调用前是否已有合法 career 指针决定；newlyAccepted 只由 reducer 决定。
   */
  function applyProfessionEvent(request) {
    const ps = professionStateApi();
    const core = coreApi();
    const options = isObject(request) ? request : {};
    const action = typeof options.action === 'string' ? options.action : '';
    if (!ps) return Promise.resolve(failure('profession-state-unavailable'));
    if (PROFESSION_ACTIONS.indexOf(action) < 0) return Promise.resolve(failure('bad-profession-action'));
    if (!core) return Promise.resolve(failure('core-unavailable'));
    const input = isObject(options.input) ? jsonClone(options.input) || {} : {};
    let at = nowIso();
    if (options.now !== undefined) {
      if (!validIso(options.now)) return Promise.resolve(failure('bad-now'));
      at = options.now;
    } else if (input.at !== undefined) {
      if (!validIso(input.at)) return Promise.resolve(failure('bad-at'));
      at = input.at;
    }
    const generation = normalizeDiscoveryGeneration(options);
    if (generation === null) return Promise.resolve(failure('missing-generation'));
    const stores = action === 'ACCEPT_INVITATION'
      ? ['state', 'discovery', 'profiles', 'balances', 'ledgers']
      : action === 'MIGRATE_LEGACY'
        ? ['state', 'discovery', 'profiles', 'balances', 'quests', 'claims', 'runs']
        : ['state', 'discovery'];
    return txRun(stores, 'readwrite', (ctx) => {
      assertCareerWritable(ctx, 'apply-profession-event');
      requireDiscoveryGeneration(ctx, { generation }, 'apply-profession-event', () => {
        ctx.bind(ctx.store('state').get(STATE_KEY_CAREER), (pointerRow) => {
          const pointerValue = pointerRow && isObject(pointerRow.value) ? pointerRow.value : null;
          if (pointerRow && (!pointerValue || !core.isValidCareerId(pointerValue.careerId))) {
            ctx.done({ ok: false, reason: 'bad-career-pointer', generation });
            return;
          }
          const careerId = pointerValue ? pointerValue.careerId : null;
          const checkFormer = (formerRow) => {
            if (formerRow) {
              ctx.done({ ok: false, reason: 'career-reset', error: 'apply-profession-event:career-reset', generation });
              return;
            }
            ctx.bind(ctx.store('state').get(STATE_KEY_DISCOVERY), (stateRow) => {
              const existing = stateRow && isObject(stateRow.value) ? stateRow.value : null;
              if (futureProfessionState(existing)) {
                ctx.done({ ok: false, reason: 'future-profession-version', generation });
                return;
              }
              if (action === 'MIGRATE_LEGACY' && input.onlyUnversioned === true && existing && existing.professionVersion !== undefined) {
                ctx.done({ ok: true, duplicate: true, generation, careerId });
                return;
              }
              const currentExtension = ps.extensionOf(existing) || ps.initialState(at);
              const clueId = typeof input.clueId === 'string' && input.clueId ? input.clueId : null;
              const legacyClue = clueId && existing && isObject(existing.clues) ? existing.clues[clueId] : null;
              const finish = (reduced, metadata, finalExtension) => {
                const recoveredProfile = metadata && metadata.recoveredProfile;
                const needsLegacyMarker = metadata && metadata.legacyProfile && (!existing || existing.professionVersion === undefined);
                const migrationUnchanged = action === 'MIGRATE_LEGACY' && !recoveredProfile && !needsLegacyMarker
                  && sameProfessionExtension(currentExtension, finalExtension);
                const duplicate = reduced.duplicate === true || metadata && metadata.duplicate === true || migrationUnchanged;
                const newlyAccepted = reduced.newlyAccepted === true;
                const unchanged = duplicate || migrationUnchanged;
                const response = {
                  ok: true,
                  generation,
                  created: false,
                  careerId,
                  newlyAccepted,
                  duplicate,
                };
                if (metadata && Array.isArray(metadata.derived)) response.derived = metadata.derived;
                if (unchanged) {
                  ctx.done(response);
                  return;
                }
                const value = replaceDiscoveryExtension(existing, finalExtension, at);
                if (clueId && (action === 'GLIMPSED' || action === 'READ')) {
                  value.clues = isObject(value.clues) ? value.clues : {};
                  const sourceGame = input.gameId || (legacyClue && legacyClue.sourceGame) || null;
                  if (sourceGame) {
                    value.clues[clueId] = Object.assign({}, isObject(value.clues[clueId]) ? value.clues[clueId] : {}, {
                      clueId,
                      sourceGame: (value.clues[clueId] && value.clues[clueId].sourceGame) || sourceGame,
                      seenAt: (value.clues[clueId] && value.clues[clueId].seenAt) || at,
                      openedAt: action === 'READ' && input.clueOpened === true
                        ? ((value.clues[clueId] && value.clues[clueId].openedAt) || at)
                        : ((value.clues[clueId] && value.clues[clueId].openedAt) || null),
                      updatedAt: at,
                    });
                  }
                }
                const rowUpdatedAt = laterIso(stateRow && stateRow.updatedAt, value.updatedAt);
                if (isObject(value)) value.updatedAt = rowUpdatedAt;
                const row = { key: STATE_KEY_DISCOVERY, schemaVersion: SCHEMA_VERSION, updatedAt: rowUpdatedAt, value };
                const writeState = (finalCareerId, created) => {
                  response.careerId = finalCareerId;
                  response.created = created === true;
                  ctx.bind(ctx.store('state').put(row), () => ctx.done(response));
                };
                const createThenWrite = () => {
                  createInitialCareerRecords(ctx, core, input.gameId, at, (created) => writeState(created.careerId, true));
                };
                if (action === 'ACCEPT_INVITATION' && newlyAccepted && !careerId) {
                  createThenWrite();
                  return;
                }
                if (recoveredProfile) {
                  const recoveredId = recoveredProfile.careerId;
                  ctx.bind(ctx.store('state').put({
                    key: STATE_KEY_CAREER, schemaVersion: SCHEMA_VERSION, updatedAt: at,
                    value: { careerId: recoveredId, originGameId: finalExtension.acceptedOriginGameId,
                      createdAt: validIso(recoveredProfile.createdAt) ? recoveredProfile.createdAt : at },
                  }), () => writeState(recoveredId, false));
                  return;
                }
                if (clueId && (action === 'GLIMPSED' || action === 'READ')) {
                  ctx.bind(ctx.store('discovery').get(clueId), (prior) => {
                    const priorRow = isObject(prior) ? prior : {};
                    const sourceGame = input.gameId || legacyClue && legacyClue.sourceGame || priorRow.sourceGame || null;
                    const record = Object.assign({}, priorRow, {
                      clueId,
                      sourceGame,
                      firstSeenRunId: priorRow.firstSeenRunId || null,
                      seenAt: priorRow.seenAt || at,
                      openedAt: action === 'READ' && input.clueOpened === true ? (priorRow.openedAt || at) : (priorRow.openedAt || null),
                      dismissed: priorRow.dismissed === true,
                      updatedAt: laterIso(priorRow.updatedAt, at),
                    });
                    ctx.bind(ctx.store('discovery').put(record), () => writeState(careerId, false));
                  });
                  return;
                }
                writeState(careerId, false);
              };
              const reduceNow = (reducerInput) => {
                const method = PROFESSION_REDUCER_METHOD[action];
                if (typeof ps[method] !== 'function') {
                  ctx.done({ ok: false, reason: 'bad-profession-action', generation });
                  return;
                }
                if (action === 'ACCEPT_INVITATION') {
                  if (typeof reducerInput.gameId !== 'string' || !reducerInput.gameId) {
                    ctx.done({ ok: false, reason: 'missing-game-id', error: 'missing-game-id', generation });
                    return;
                  }
                  /* acceptInvitation 的 duplicate 分支先于 mappingError；DB 先用同一 reducer 的
                     recordGlimpsed 做无副作用映射探针，确保重复调用也不能绕过 catalog/game/clue。 */
                  const mappingProbe = ps.recordGlimpsed(currentExtension, Object.assign({}, reducerInput, { at }));
                  if (!mappingProbe.ok) {
                    ctx.done({ ok: false, reason: mappingProbe.reason, error: mappingProbe.reason, generation });
                    return;
                  }
                }
                const reduced = ps[method](currentExtension, Object.assign({}, reducerInput, { at }));
                if (!reduced.ok) {
                  ctx.done({ ok: false, reason: reduced.reason, error: reduced.reason, generation });
                  return;
                }
                if (action !== 'RECORD_STORY_EVENT') {
                  const validation = ps.validate(reduced.state, reducerInput.catalog);
                  if (!validation.ok) {
                    ctx.done({ ok: false, reason: validation.reason, error: validation.reason, generation });
                    return;
                  }
                }
                finish(reduced, {}, reduced.state);
              };
              if (action === 'MIGRATE_LEGACY') {
                readAllRows(ctx, 'profiles', (profiles) => {
                  readAllRows(ctx, 'quests', (quests) => {
                    readAllRows(ctx, 'claims', (claims) => {
                      readAllRows(ctx, 'runs', (runs) => {
                        const restore = (profile) => {
                          const inCareer = (row) => !!profile && isObject(row) && row.careerId === profile.careerId;
                          const records = {
                            clues: existing && existing.clues,
                            profile,
                            quests: quests.filter(inCareer),
                            claims: claims.filter(inCareer),
                            runs: runs.filter(inCareer),
                          };
                          const migrated = ps.deriveLegacyAcceptance(currentExtension, { catalog: input.catalog, records, now: at });
                          if (!migrated.ok) {
                            ctx.done({ ok: false, reason: migrated.reason, generation });
                            return;
                          }
                          finish(migrated, {
                            derived: migrated.derived,
                            legacyProfile: profile,
                            recoveredProfile: !careerId && profile,
                          }, migrated.state);
                        };
                        if (careerId) restore(profiles.find((row) => row && row.careerId === careerId) || null);
                        else findCompleteLegacyProfile(ctx, core, quests, profiles, restore);
                      });
                    });
                  });
                });
                return;
              }
              if (action === 'READ' && clueId && input.clueOpened !== true) {
                ctx.bind(ctx.store('discovery').get(clueId), (recordRow) => {
                  const row = isObject(recordRow) ? recordRow : null;
                  const opened = !!row && !!row.openedAt || !!legacyClue && !!legacyClue.openedAt;
                  input.clueOpened = opened;
                  reduceNow(input);
                });
                return;
              }
              reduceNow(input);
            });
          };
          if (!careerId) checkFormer(null);
          else ctx.bind(ctx.store('state').get(formerCareerKey(careerId)), checkFormer);
        });
      });
    }).then((res) => {
      if (res.ok) {
        if (res.result && res.result.ok === false) return Object.assign({}, res.result, { generation });
        return Object.assign({ ok: true }, res.result || {}, { generation });
      }
      return Object.assign(failure(res.reason, res.error), { generation });
    });
  }

  /* ------------------------------------------------------------------ *
   * 委托 run
   * ------------------------------------------------------------------ */

  function sanitizeRun(raw, at) {
    const core = coreApi();
    const clone = jsonClone(raw) || {};
    const record = {
      runId: raw.runId,
      careerId: core && core.isValidCareerId(raw.careerId) ? raw.careerId : null,
      gameId: typeof raw.gameId === 'string' && raw.gameId ? raw.gameId : null,
      commissionId: typeof raw.commissionId === 'string' && raw.commissionId ? raw.commissionId : null,
      nonce: typeof raw.nonce === 'string' && raw.nonce.length <= 200 ? raw.nonce : null,
      mode: typeof raw.mode === 'string' && raw.mode.length <= 32 ? raw.mode : null,
      sourceMode: typeof raw.sourceMode === 'string' && raw.sourceMode.length <= 32 ? raw.sourceMode : null,
      status: typeof raw.status === 'string' && raw.status.length <= 32 ? raw.status : 'active',
      createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : at,
      updatedAt: at,
      schemaVersion: SCHEMA_VERSION,
    };
    Object.keys(clone).forEach((key) => {
      if (Object.prototype.hasOwnProperty.call(record, key)) return;
      record[key] = clone[key];
    });
    return record;
  }

  /* 只有这两个状态算“还活着”：结算/领奖/失败/放弃/取消/过期都不是可继续的 run。 */
  const RUN_LIVE_STATUS = Object.freeze(['issued', 'active']);

  /**
   * 只读列出 runs（生涯连续性查询；不创建生涯、不建 run、不写任何 store）。
   * 入参是硬过滤条件：careerId 必须是合法生涯 id，statuses/mode/commissionId 都是精确匹配；
   * 不传 statuses 时只返回 live 状态（保护调用方不会误把结算/失败 run 当成可继续）。
   *
   * 返回带 ok 的结构，使「读取失败」不会被 UI 误读为「没有 run」：
   *   成功 { ok:true, runs:[...] }；失败 { ok:false, reason, runs:[] }。
   * rulesetVersion/contentVersion/nonce/startParams 等字段原样来自 run 行，不做重写。
   */
  function listRuns(input) {
    const core = coreApi();
    if (!core) return Promise.resolve({ ok: false, reason: 'core-unavailable', error: null, runs: [] });
    const options = isObject(input) ? input : {};
    const careerId = core.isValidCareerId(options.careerId) ? options.careerId : null;
    if (careerId === null && options.careerId !== undefined) {
      return Promise.resolve({ ok: false, reason: 'bad-career-id', error: null, runs: [] });
    }
    const statuses = Array.isArray(options.statuses)
      ? options.statuses.filter((value) => typeof value === 'string')
      : RUN_LIVE_STATUS.slice();
    const mode = typeof options.mode === 'string' && options.mode ? options.mode : null;
    const commissionId = typeof options.commissionId === 'string' && options.commissionId ? options.commissionId : null;
    return txRun(['runs'], 'readonly', (ctx) => {
      ctx.bind(ctx.store('runs').getAll(), (rows) => {
        const matched = (Array.isArray(rows) ? rows : []).filter((row) => {
          if (!isObject(row)) return false;
          if (careerId !== null && row.careerId !== careerId) return false;
          if (statuses.indexOf(row.status) < 0) return false;
          if (mode !== null && row.mode !== mode) return false;
          if (commissionId !== null && row.commissionId !== commissionId) return false;
          return true;
        });
        ctx.done(matched);
      });
    }).then((res) => (res.ok && Array.isArray(res.result)
      ? { ok: true, runs: res.result }
      : { ok: false, reason: res.reason || 'read-failed', error: res.error || null, runs: [] }));
  }

  function createRun(run) {
    const core = coreApi();
    if (!core) return Promise.resolve(failure('core-unavailable'));
    if (!isObject(run) || !core.isValidRunId(run.runId)) return Promise.resolve(failure('bad-run'));
    const at = nowIso();
    const record = sanitizeRun(run, at);
    const ending = record.mode === COMMISSION_MODE && ENDING_APPROACHES.some((approach) => endingMarkerNode(approach) === record.commissionId);
    return txRun(ending ? ['state', 'quests', 'runs'] : ['state', 'runs'], 'readwrite', (ctx) => {
      assertCareerWritable(ctx, 'create-run');
      assertCareerActive(ctx, record.careerId, 'create-run');
      const store = ctx.store('runs');
      ctx.bind(store.get(record.runId), (existing) => {
        if (existing) {
          const same = existing.careerId === record.careerId && existing.nonce === record.nonce && existing.gameId === record.gameId;
          if (same) {
            ctx.done({ ok: true, duplicate: true, run: existing });
            return;
          }
          ctx.fail('conflict');
          return;
        }
        /* 同生涯+同委托已有 live run 时复用原票（同一 readwrite 事务内判定+写入，多标签并发不会重复建票）。
           mode 必须一致，避免误并 C5 终局/经典/其它来源的 run；失败/放弃不在 live 集合，不会被复活。 */
        if (!record.careerId || !record.commissionId || !record.mode) {
          ctx.bindConstraint(store.add(record), 'write-failed', () => ctx.done({ ok: true, duplicate: false, run: record }));
          return;
        }
        const findOrCreate = () => ctx.bind(store.getAll(), (rows) => {
          const live = (Array.isArray(rows) ? rows : []).filter((row) =>
            isObject(row) && row.careerId === record.careerId && row.mode === record.mode &&
            (RUN_LIVE_STATUS.includes(row.status) || (ending && row.status === 'ready-to-submit'))
          );
          const same = live.find((row) => row.commissionId === record.commissionId);
          if (same) {
            ctx.done({ ok: true, duplicate: true, reused: true, run: same });
            return;
          }
          const otherEnding = ending && live.find((row) => ENDING_APPROACHES.some((approach) => endingMarkerNode(approach) === row.commissionId));
          if (otherEnding) {
            ctx.done({ ok: false, reason: 'occupied', activeApproach: otherEnding.commissionId.slice('ending.'.length) });
            return;
          }
          ctx.bindConstraint(store.add(record), 'write-failed', () => ctx.done({ ok: true, duplicate: false, run: record }));
        });
        if (!ending) {
          findOrCreate();
          return;
        }
        readEndingRows(ctx, record.careerId, (endingRows) => {
          const resolved = resolvedEndingFromRows(endingRows);
          if (resolved) ctx.done({ ok: false, reason: 'already-resolved', resolvedApproach: resolved.approach });
          else findOrCreate();
        });
      });
    }).then((res) => (res.ok ? res.result : failure(res.reason, res.error)));
  }

  /**
   * 旧档收敛：0.18–0.24.3 的港口不按 live run 禁用终局，玩家可能留下多条 live 终局 run，
   * 升级后会被单终局守卫判为冲突而无路可走。玩家显式选一条继续时调用：
   * - 同一 readwrite 事务内把其余 live 终局 run 标记为 abandoned（原票作废、不可再结算）；
   * - 保留的那条不改动，随后 commission.start 会按同委托复用它；
   * - 不删任何行、不发奖、不碰已结算的 C5/终局记录；保留项不是 live 终局时零写入。
   */
  function resolveEndingConflict(input) {
    const core = coreApi();
    if (!core) return Promise.resolve(failure('core-unavailable'));
    const options = isObject(input) ? input : {};
    const careerId = core.isValidCareerId(options.careerId) ? options.careerId : null;
    const keepId = typeof options.commissionId === 'string' ? options.commissionId : '';
    if (!careerId || !ENDING_APPROACHES.some((approach) => endingMarkerNode(approach) === keepId)) {
      return Promise.resolve(failure('bad-request'));
    }
    return txRun(['state', 'runs'], 'readwrite', (ctx) => {
      assertCareerWritable(ctx, 'resolve-ending-conflict');
      assertCareerActive(ctx, careerId, 'resolve-ending-conflict');
      ctx.bind(ctx.store('runs').getAll(), (rows) => {
        const liveEnding = (Array.isArray(rows) ? rows : []).filter((row) =>
          isObject(row) && row.careerId === careerId && row.mode === COMMISSION_MODE &&
          ENDING_APPROACHES.some((approach) => endingMarkerNode(approach) === row.commissionId) &&
          (RUN_LIVE_STATUS.includes(row.status) || row.status === 'ready-to-submit')
        );
        const keep = liveEnding.find((row) => row.commissionId === keepId);
        if (!keep) {
          ctx.done({ ok: false, reason: 'keep-not-live', live: liveEnding.map((row) => row.commissionId) });
          return;
        }
        const others = liveEnding.filter((row) => row !== keep);
        if (!others.length) {
          ctx.done({ ok: true, duplicate: true, kept: keep, abandoned: [] });
          return;
        }
        const at = nowIso();
        const tasks = others.map((row) => (next) => {
          /* 与 commission-core.abandon 写出的行同形：status + abandonedAt。 */
          ctx.bind(ctx.store('runs').put(Object.assign({}, row, { status: 'abandoned', abandonedAt: at, updatedAt: at })), next);
        });
        sequence(tasks, () => ctx.done({
          ok: true,
          duplicate: false,
          kept: keep,
          abandoned: others.map((row) => row.commissionId),
        }));
      });
    }).then((res) => (res.ok ? res.result : failure(res.reason, res.error)));
  }

  function getRun(runId) {
    const core = coreApi();
    if (!core || !core.isValidRunId(runId)) return Promise.resolve(null);
    return txRun(['runs'], 'readonly', (ctx) => {
      ctx.bind(ctx.store('runs').get(runId), (row) => ctx.done(row || null));
    }).then((res) => (res.ok ? res.result : null));
  }

  function updateRun(runId, patch, expectedStatus) {
    const core = coreApi();
    if (!core) return Promise.resolve(failure('core-unavailable'));
    if (!core.isValidRunId(runId)) return Promise.resolve(failure('bad-run-id'));
    if (!isObject(patch)) return Promise.resolve(failure('bad-patch'));
    const at = nowIso();
    return txRun(['state', 'runs'], 'readwrite', (ctx) => {
      assertCareerWritable(ctx, 'update-run');
      ctx.bind(ctx.store('runs').get(runId), (existing) => {
        assertCareerActive(ctx, existing && existing.careerId, 'update-run');
        if (!existing) {
          ctx.fail('missing-run');
          return;
        }
        const current = typeof existing.status === 'string' ? existing.status : '';
        if (typeof expectedStatus === 'string' && expectedStatus && current !== expectedStatus) {
          ctx.fail('run-state');
          return;
        }
        const target = typeof patch.status === 'string' ? patch.status : null;
        /* claimed 是终态：迟到失败/放弃不得覆盖已领奖记录。 */
        if (current === 'claimed' && target && target !== 'claimed') {
          ctx.fail('run-state');
          return;
        }
        /* failed/abandoned 不可被迟到的 active 重新拉起；重试必须签新票。 */
        if ((current === 'failed' || current === 'abandoned') && target === 'active') {
          ctx.fail('run-state');
          return;
        }
        const merged = jsonClone(existing) || {};
        const mergedPatch = jsonClone(patch);
        if (mergedPatch === undefined) {
          ctx.fail('bad-patch');
          return;
        }
        Object.keys(mergedPatch).forEach((key) => {
          if (key === 'runId' || key === 'careerId') return;
          const value = mergedPatch[key];
          if (value === undefined) delete merged[key];
          else merged[key] = value;
        });
        merged.updatedAt = at;
        ctx.bind(ctx.store('runs').put(merged), () => ctx.done({ ok: true, run: merged }));
      });
    }).then((res) => (res.ok ? res.result : failure(res.reason, res.error)));
  }

  /* ------------------------------------------------------------------ *
   * 领奖（settleAndClaim）：claims / ledgers / balances / inventory / quests / equipment
   * ------------------------------------------------------------------ */

  const RECEIPT_FIELDS = Object.freeze([
    'receiptId',
    'careerId',
    'commissionId',
    'credits',
    'items',
    'evidence',
    'flags',
    'txIds',
    'claimedAt',
    'rulesetVersion',
    'contentVersion',
  ]);

  function receiptOf(row) {
    if (!row || typeof row !== 'object') return null;
    const receipt = {};
    RECEIPT_FIELDS.forEach((field) => {
      if (field === 'receiptId') receipt.receiptId = row.receiptId || row.runId || null;
      else if (field === 'credits') receipt.credits = Number.isFinite(Number(row.credits)) ? Math.max(0, Math.floor(Number(row.credits))) : 0;
      else if (field === 'items') receipt.items = isObject(row.items) ? row.items : {};
      else if (field === 'evidence') receipt.evidence = Array.isArray(row.evidence) ? row.evidence.slice() : [];
      else if (field === 'flags') receipt.flags = Array.isArray(row.flags) ? row.flags.slice() : [];
      else if (field === 'txIds') receipt.txIds = Array.isArray(row.txIds) ? row.txIds.slice() : [];
      else if (field === 'rulesetVersion') receipt.rulesetVersion = Number.isFinite(Number(row.rulesetVersion)) ? Math.floor(Number(row.rulesetVersion)) : 1;
      else receipt[field] = row[field] === undefined ? null : row[field];
    });
    return receipt;
  }

  function getClaim(runId) {
    const core = coreApi();
    if (!core || !core.isValidRunId(runId)) return Promise.resolve(null);
    return txRun(['claims'], 'readonly', (ctx) => {
      ctx.bind(ctx.store('claims').get(runId), (row) => ctx.done(row || null));
    }).then((res) => (res.ok ? res.result : null));
  }

  function readClaimReceipt(runId) {
    return txRun(['claims'], 'readonly', (ctx) => {
      ctx.bind(ctx.store('claims').get(runId), (row) => ctx.done(row || null));
    }).then((res) => (res.ok ? res.result : null));
  }

  function writeLedgerSteps(ctx, core, steps, meta, done) {
    const store = ctx.store('ledgers');
    const tasks = steps.map((step) => (next) => {
      const row = {
        txId: step.txId,
        schemaVersion: SCHEMA_VERSION,
        runId: meta.runId,
        careerId: meta.careerId,
        step: step.step,
        kind: step.kind,
        credits: step.credits || 0,
        items: step.items || {},
        evidence: step.evidence || [],
        flags: step.flags || [],
        at: meta.now,
        rulesetVersion: core.RULESET_VERSION,
        contentVersion: meta.contentVersion,
      };
      ctx.bindConstraint(store.add(row), 'write-failed', next);
    });
    sequence(tasks, done);
  }

  function incrementInventory(ctx, core, careerId, items, at, done) {
    const clean = canonicalItemMap(items);
    const ids = Object.keys(clean);
    const store = ctx.store('inventory');
    const tasks = ids.map((itemId) => (next) => {
      ctx.bind(store.get([careerId, itemId]), (existing) => {
        const prev = existing && Number.isFinite(Number(existing.count)) ? Math.max(0, Math.floor(Number(existing.count))) : 0;
        const cap = core.RULESET.inventoryStackCap;
        const row = {
          careerId,
          itemId,
          count: Math.min(prev + clean[itemId], cap),
          updatedAt: at,
        };
        ctx.bind(store.put(row), next);
      });
    });
    sequence(tasks, done);
  }

  /** 0.16/0.17：材料成本原子扣减（0.16 crystal 归并到 starcrystal；不足时在事务内 fail）。 */
  function applyInventoryCosts(ctx, core, careerId, costItems, at, done) {
    const need = canonicalItemMap(costItems);
    const ids = Object.keys(need);
    if (!ids.length) {
      done();
      return;
    }
    const store = ctx.store('inventory');
    ctx.bind(store.getAll(), (rows) => {
      const owned = {};
      const rawByCanonical = {};
      (Array.isArray(rows) ? rows : []).forEach((row) => {
        if (!row || row.careerId !== careerId || typeof row.itemId !== 'string') return;
        const key = canonicalItemId(row.itemId);
        const count = Math.max(0, Math.floor(Number(row.count) || 0));
        owned[key] = (owned[key] || 0) + count;
        if (!rawByCanonical[key]) rawByCanonical[key] = {};
        rawByCanonical[key][row.itemId] = (rawByCanonical[key][row.itemId] || 0) + count;
      });
      for (let i = 0; i < ids.length; i += 1) {
        if ((owned[ids[i]] || 0) < need[ids[i]]) {
          ctx.fail('insufficient-items');
          return;
        }
      }
      const tasks = [];
      ids.forEach((itemId) => {
        let left = need[itemId];
        const rawKeys = Object.keys(rawByCanonical[itemId] || {});
        /* 优先消耗 0.16 遗留 crystal 行，再消耗 starcrystal，最后其它原始行（五材通用）。 */
        const ordered = ['crystal', 'starcrystal'].filter((rawId) => rawKeys.indexOf(rawId) >= 0)
          .concat(rawKeys.filter((rawId) => rawId !== 'crystal' && rawId !== 'starcrystal'));
        ordered.forEach((rawId) => {
          if (left <= 0) return;
          const rawCount = rawByCanonical[itemId] && rawByCanonical[itemId][rawId] ? rawByCanonical[itemId][rawId] : 0;
          if (!rawCount) return;
          const take = Math.min(left, rawCount);
          left -= take;
          const remaining = rawCount - take;
          tasks.push((next) => {
            if (remaining === 0) {
              ctx.bind(store.delete([careerId, rawId]), next);
              return;
            }
            ctx.bind(store.put({ careerId, itemId: rawId, count: remaining, updatedAt: at }), next);
          });
        });
      });
      sequence(tasks, done);
    });
  }

  function mergeEquipment(ctx, careerId, grants, at, done) {
    const keys = Object.keys(grants || {});
    if (!keys.length) {
      done();
      return;
    }
    const store = ctx.store('equipment');
    ctx.bind(store.get(careerId), (existing) => {
      const row = existing && isObject(existing) ? jsonClone(existing) : { careerId };
      row.careerId = careerId;
      keys.forEach((key) => {
        if (key === 'careerId' || key === 'updatedAt') return;
        row[key] = grants[key];
      });
      row.updatedAt = at;
      ctx.bind(store.put(row), done);
    });
  }

  function writeCommissionQuest(ctx, core, careerId, commissionId, plan, at, done, meta) {
    if (!core.isToken(commissionId)) {
      done();
      return;
    }
    const info = isObject(meta) ? meta : {};
    const existing = isObject(info.existing) ? info.existing : null;
    const mergeList = (base, add) => {
      const out = [];
      const seen = {};
      base.concat(add).forEach((value) => {
        if (typeof value !== 'string' || !value || seen[value]) return;
        seen[value] = true;
        out.push(value);
      });
      return out.sort();
    };
    const row = existing
      ? jsonClone(existing) || {}
      : {
          careerId,
          nodeId: commissionId,
          kind: 'commission',
          status: 'cleared',
          clearedAt: at,
          evidence: [],
          flags: [],
          schemaVersion: SCHEMA_VERSION,
        };
    row.status = 'cleared';
    row.evidence = mergeList(Array.isArray(row.evidence) ? row.evidence : [], plan.evidence || []);
    row.flags = mergeList(Array.isArray(row.flags) ? row.flags : [], plan.flags || []);
    if (!row.clearedAt) row.clearedAt = at;
    if (info.isFirst === true) {
      row.firstClearReceiptId = info.firstClearReceiptId;
      row.firstClearedAt = row.clearedAt;
    } else if (!row.firstClearReceiptId && info.firstClearReceiptId) {
      row.firstClearReceiptId = info.firstClearReceiptId;
    }
    row.updatedAt = at;
    row.schemaVersion = SCHEMA_VERSION;
    ctx.bind(ctx.store('quests').put(row), done);
  }

  function receiptMismatch(provided, expected, core) {
    const receipt = isObject(provided) ? provided : {};
    if (receipt.receiptId !== undefined && receipt.receiptId !== (expected.receiptId || expected.runId)) return 'receipt-mismatch';
    if (receipt.careerId !== undefined && receipt.careerId !== expected.careerId) return 'receipt-mismatch';
    if (receipt.credits !== undefined && Number(receipt.credits) !== expected.credits) return 'receipt-mismatch';
    if (receipt.items !== undefined) {
      const left = jsonClone(receipt.items);
      const right = jsonClone(expected.items);
      if (JSON.stringify(left) !== JSON.stringify(right)) return 'receipt-mismatch';
    }
    if (receipt.txIds !== undefined) {
      if (!Array.isArray(receipt.txIds) || receipt.txIds.length !== expected.txIds.length) return 'receipt-mismatch';
      for (let i = 0; i < receipt.txIds.length; i += 1) if (receipt.txIds[i] !== expected.txIds[i]) return 'receipt-mismatch';
    }
    if (receipt.commissionId !== undefined && receipt.commissionId !== expected.commissionId) return 'receipt-mismatch';
    return null;
  }

  /**
   * 单事务领奖：claims 唯一 + ledgers 唯一 + 钱包/库存/任务/装备增量。
   * 重复领取返回原收据且零增量；任何校验失败 abort（零写入）。
   * @param {{runId:string, careerId:string, nonce:string, receipt?:object, plan:object, now?:string, contentVersion?:string}} input
   * @returns {Promise<{ok:boolean, duplicate?:boolean, receipt?:object, reason?:string, error?:string}>}
   */
  /**
   * 旧档补发首通检测（只读）：旧 commission-first 占位 + 已有收据全是重复薪资、
   * quest 无首通旗标/证据/引用。返回 true 时下一张成功票按首通计划发一次。
   */
  function hasPendingFirstClear(input) {
    const core = coreApi();
    if (!core) return Promise.resolve(failure('core-unavailable'));
    const options = isObject(input) ? input : {};
    const careerId = options.careerId;
    const commissionId = options.commissionId;
    const repeatCredits = Number(options.repeatCredits);
    const firstCredits = Number(options.firstCredits);
    if (!core.isValidCareerId(careerId) || !core.isToken(commissionId)) return Promise.resolve(failure('bad-input'));
    if (!Number.isFinite(repeatCredits) || !Number.isFinite(firstCredits) || firstCredits === repeatCredits) {
      return Promise.resolve({ ok: true, pending: false });
    }
    const markerId = 'commission-first:' + careerId + ':' + commissionId;
    return txRun(['migrations', 'claims', 'quests'], 'readonly', (ctx) => {
      ctx.bind(ctx.store('migrations').get(markerId), (markerRow) => {
        if (!markerRow || markerRow.kind !== 'commission-first') {
          ctx.done({ ok: true, pending: false });
          return;
        }
        ctx.bind(ctx.store('quests').get([careerId, commissionId]), (questRow) => {
          const flags = questRow && Array.isArray(questRow.flags) ? questRow.flags : [];
          const evidence = questRow && Array.isArray(questRow.evidence) ? questRow.evidence : [];
          if (!questRow || questRow.status !== 'cleared' || questRow.firstClearReceiptId || flags.length || evidence.length) {
            ctx.done({ ok: true, pending: false });
            return;
          }
          ctx.bind(ctx.store('claims').getAll(), (rows) => {
            const related = (Array.isArray(rows) ? rows : []).filter((row) => row && row.careerId === careerId && row.commissionId === commissionId);
            const allRepeat = related.length > 0 && related.every((row) => {
              const credits = Number(row.credits);
              const rowFlags = Array.isArray(row.flags) ? row.flags : [];
              const rowEvidence = Array.isArray(row.evidence) ? row.evidence : [];
              return credits === repeatCredits && rowFlags.length === 0 && rowEvidence.length === 0;
            });
            ctx.done({ ok: true, pending: allRepeat, claims: related.length });
          });
        });
      });
    }).then((res) => (res.ok ? res.result : failure(res.reason, res.error)));
  }

  function settleAndClaim(input) {
    const core = coreApi();
    if (!core) return Promise.resolve(failure('core-unavailable'));
    const options = isObject(input) ? input : {};
    const runId = options.runId;
    const careerId = options.careerId;
    const nonce = options.nonce;
    if (!core.isValidRunId(runId)) return Promise.resolve(failure('bad-run-id'));
    if (!core.isValidCareerId(careerId)) return Promise.resolve(failure('bad-career-id'));
    if (typeof nonce !== 'string' || !nonce || nonce.length > 200) return Promise.resolve(failure('bad-nonce'));
    const planCheck = core.validateClaimPlan(options.plan);
    if (!planCheck.ok) return Promise.resolve(failure(planCheck.reason || 'bad-plan'));
    const plan = core.normalizePlan(options.plan);
    let repeatPlan = null;
    if (options.repeatPlan !== undefined) {
      const repeatCheck = core.validateClaimPlan(options.repeatPlan);
      if (!repeatCheck.ok) return Promise.resolve(failure(repeatCheck.reason || 'bad-repeat-plan'));
      repeatPlan = core.normalizePlan(options.repeatPlan);
    }
    const at = typeof options.now === 'string' && options.now ? options.now : nowIso();
    const contentVersion =
      typeof options.contentVersion === 'string' && options.contentVersion
        ? options.contentVersion
        : typeof core.DEFAULT_CONTENT_VERSION === 'string'
          ? core.DEFAULT_CONTENT_VERSION
          : DEFAULT_CONTENT_VERSION;
    const providedReceipt = isObject(options.receipt) ? options.receipt : null;
    return txRun(['state'].concat(CLAIM_STORES), 'readwrite', (ctx) => {
      assertCareerWritable(ctx, 'settle-and-claim');
      assertCareerActive(ctx, careerId, 'settle-and-claim');
      ctx.bind(ctx.store('claims').get(runId), (existing) => {
        if (existing) {
          if (existing.careerId && existing.careerId !== careerId) {
            ctx.fail('career-mismatch');
            return;
          }
          ctx.done({ ok: true, duplicate: true, receipt: receiptOf(existing) });
          return;
        }
        ctx.bind(ctx.store('runs').get(runId), (run) => {
          if (!run) {
            ctx.fail('missing-run');
            return;
          }
          if (run.careerId !== careerId) {
            ctx.fail('career-mismatch');
            return;
          }
          if (run.nonce !== nonce) {
            ctx.fail('nonce-mismatch');
            return;
          }
          const status = typeof run.status === 'string' ? run.status : '';
          if (status && BLOCKED_RUN_STATUS.indexOf(status) >= 0) {
            ctx.fail('run-state');
            return;
          }
          if (typeof run.mode === 'string' && run.mode && run.mode !== COMMISSION_MODE) {
            ctx.fail('mode-not-allowed');
            return;
          }
          if (typeof run.sourceMode === 'string' && run.sourceMode && run.sourceMode !== COMMISSION_MODE) {
            ctx.fail('mode-not-allowed');
            return;
          }
          /* run 里的 commissionId 优先；若调用方 receipt 声明了不同值，保守拒绝（零写入）。 */
          const runCommissionId = core.isToken(run.commissionId) ? run.commissionId : null;
          const providedCommissionId =
            isObject(providedReceipt) && core.isToken(providedReceipt.commissionId) ? providedReceipt.commissionId : null;
          if (runCommissionId && providedCommissionId && runCommissionId !== providedCommissionId) {
            ctx.fail('receipt-mismatch');
            return;
          }
          const commissionId = runCommissionId || providedCommissionId;
          /* 首通归属由同一领奖事务内读到的 quest 行决定；旧预留 marker 不消耗首通。 */
          ctx.bind(commissionId ? ctx.store('quests').get([careerId, commissionId]) : null, (questRow) => {
            const wasCleared = !!(questRow && questRow.status === 'cleared');
            const historicalFirstRef = questRow && typeof questRow.firstClearReceiptId === 'string' && questRow.firstClearReceiptId;
            const canUseRepeat = !!repeatPlan;
            const retroFirstClear = options.retroFirstClear === true && wasCleared && !historicalFirstRef;
            const isFirst = retroFirstClear || (!wasCleared && !historicalFirstRef);
            const selected = isFirst || !canUseRepeat ? plan : repeatPlan;
            const firstClearReceiptId = isFirst ? runId : historicalFirstRef || null;
            let receipt;
            try {
              receipt = core.buildReceipt({ runId, careerId, commissionId, plan: selected, now: at, contentVersion });
            } catch (err) {
              ctx.fail('core-error', errorText(err));
              return;
            }
            if (!receipt) {
              ctx.fail('bad-receipt');
              return;
            }
            if (providedReceipt) {
              const mismatch = receiptMismatch(providedReceipt, receipt);
              if (mismatch) {
                ctx.fail(mismatch);
                return;
              }
            }
            const steps = core.claimTxSteps(runId, selected);
            const tasks = [
              (next) => writeLedgerSteps(ctx, core, steps, { runId, careerId, now: at, contentVersion }, next),
              (next) => {
                ctx.bind(ctx.store('balances').get(careerId), (balance) => {
                  if (!balance) {
                    ctx.fail('no-wallet');
                    return;
                  }
                  const prev = core.clampInt(balance.credits, 0, core.RULESET.balanceCap, 0);
                  const nextCredits = prev + selected.credits;
                  if (nextCredits > core.RULESET.balanceCap) {
                    ctx.fail('balance-cap');
                    return;
                  }
                  const row = {
                    careerId,
                    credits: nextCredits,
                    revision: core.clampInt(balance.revision, 0, Number.MAX_SAFE_INTEGER, 0) + 1,
                    createdAt: typeof balance.createdAt === 'string' ? balance.createdAt : at,
                    updatedAt: at,
                  };
                  ctx.bind(ctx.store('balances').put(row), () => next(row));
                });
              },
              (next) => incrementInventory(ctx, core, careerId, selected.items, at, next),
              (next) => mergeEquipment(ctx, careerId, selected.equipment || {}, at, next),
              (next) => writeCommissionQuest(ctx, core, careerId, commissionId, selected, at, next, {
                existing: questRow || null,
                isFirst: isFirst && canUseRepeat,
                firstClearReceiptId: firstClearReceiptId,
              }),
              (next) => {
                const row = Object.assign({ runId, schemaVersion: SCHEMA_VERSION }, receipt);
                ctx.bindConstraint(ctx.store('claims').add(row), 'constraint', next);
              },
              (next) => {
                const updated = jsonClone(run) || {};
                updated.status = 'claimed';
                updated.claimedAt = at;
                updated.receiptId = runId;
                updated.updatedAt = at;
                ctx.bind(ctx.store('runs').put(updated), next);
              },
            ];
            sequence(tasks, () => ctx.done({ ok: true, duplicate: false, receipt, repeat: !isFirst && canUseRepeat, firstClear: isFirst && canUseRepeat }));
          });
        });
      });
    }).then((res) => {
      if (res.ok) return res.result;
      if (res.reason === 'constraint') {
        return readClaimReceipt(runId).then((row) => (row ? { ok: true, duplicate: true, receipt: receiptOf(row) } : failure('constraint', res.error)));
      }
      return failure(res.reason, res.error);
    });
  }

  /* ------------------------------------------------------------------ *
   * 终局单事务：唯一 C5 + 终局标记 + 收据 + 流水 + run 状态
   * ------------------------------------------------------------------ */

  const ENDING_C5_NODE = 'story:C5.star_tower_resolved';
  const ENDING_APPROACHES = Object.freeze(['combat', 'research', 'rescue']);

  function endingMarkerNode(approach) {
    return 'ending.' + approach;
  }

  function mergeTokenList(base, add) {
    const out = [];
    const seen = {};
    (Array.isArray(base) ? base : []).concat(Array.isArray(add) ? add : []).forEach((value) => {
      if (typeof value !== 'string' || !value || seen[value]) return;
      seen[value] = true;
      out.push(value);
    });
    return out.sort();
  }

  function writeEndingQuestRows(ctx, core, careerId, approach, receipt, at, done) {
    const receiptId = receipt.receiptId || receipt.runId;
    const markerId = endingMarkerNode(approach);
    const questStore = ctx.store('quests');
    ctx.bind(questStore.get([careerId, markerId]), (previousMarker) => {
      ctx.bind(questStore.get([careerId, ENDING_C5_NODE]), (previousFlag) => {
        const flags = mergeTokenList([ENDING_C5_FLAG, markerId], previousMarker && previousMarker.flags);
        const evidence = mergeTokenList(receipt.evidence, previousMarker && previousMarker.evidence);
        const flagRow = {
          careerId,
          nodeId: ENDING_C5_NODE,
          kind: 'story-flag',
          status: 'cleared',
          flag: ENDING_C5_FLAG,
          flags: [ENDING_C5_FLAG],
          chapter: 'C5',
          approach,
          sourceReceipt: receiptId,
          receiptId,
          clearedAt: (previousFlag && previousFlag.clearedAt) || at,
          updatedAt: at,
          schemaVersion: SCHEMA_VERSION,
        };
        const markerRow = {
          careerId,
          nodeId: markerId,
          kind: 'ending',
          status: 'cleared',
          approach,
          commissionId: markerId,
          chapter: 'C5',
          flags,
          evidence,
          receiptId,
          sourceReceipt: receiptId,
          resolved: true,
          clearedAt: (previousMarker && previousMarker.clearedAt) || at,
          updatedAt: at,
          schemaVersion: SCHEMA_VERSION,
        };
        const tasks = [
          (next) => ctx.bind(questStore.put(flagRow), next),
          (next) => ctx.bind(questStore.put(markerRow), next),
        ];
        sequence(tasks, done);
      });
    });
  }

  function readEndingRows(ctx, careerId, done) {
    const store = ctx.store('quests');
    const rows = {};
    const want = [ENDING_C5_NODE].concat(ENDING_APPROACHES.map(endingMarkerNode));
    const tasks = want.map((nodeId) => (next) => {
      ctx.bind(store.get([careerId, nodeId]), (row) => { rows[nodeId] = row || null; next(); });
    });
    sequence(tasks, () => done(rows));
  }

  function resolvedEndingFromRows(rows) {
    const c5 = rows && rows[ENDING_C5_NODE];
    if (c5 && (c5.status === 'cleared' || c5.flags && c5.flags.indexOf(ENDING_C5_FLAG) >= 0)) {
      const approach = ENDING_APPROACHES.indexOf(c5.approach) >= 0 ? c5.approach : null;
      return { approach, receiptId: c5.receiptId || c5.sourceReceipt || null, source: 'c5' };
    }
    for (let i = 0; i < ENDING_APPROACHES.length; i += 1) {
      const approach = ENDING_APPROACHES[i];
      const row = rows && rows[endingMarkerNode(approach)];
      if (row && (row.resolved === true || row.status === 'cleared')) {
        return { approach, receiptId: row.receiptId || row.sourceReceipt || null, source: 'marker' };
      }
    }
    return null;
  }

  /**
   * 终局领奖：唯一性、收据、流水、balance/inventory/equipment、C5 与终局行在同一事务。
   * 别的路线已完成 → already-resolved 且零写入；同票据已有收据 → duplicate + 补写规范行。
   */
  function settleEndingAndClaim(input) {
    const core = coreApi();
    if (!core) return Promise.resolve(failure('core-unavailable'));
    const options = isObject(input) ? input : {};
    const runId = options.runId;
    const careerId = options.careerId;
    const approach = options.approach;
    const nonce = options.nonce;
    if (!core.isValidRunId(runId)) return Promise.resolve(failure('bad-run-id'));
    if (!core.isValidCareerId(careerId)) return Promise.resolve(failure('bad-career-id'));
    if (ENDING_APPROACHES.indexOf(approach) < 0) return Promise.resolve(failure('bad-approach'));
    if (typeof nonce !== 'string' || !nonce) return Promise.resolve(failure('bad-nonce'));
    const planCheck = core.validateClaimPlan(options.plan);
    if (!planCheck.ok) return Promise.resolve(failure(planCheck.reason || 'bad-plan'));
    const plan = core.normalizePlan(options.plan);
    const at = typeof options.now === 'string' && options.now ? options.now : nowIso();
    const contentVersion = typeof options.contentVersion === 'string' && options.contentVersion ? options.contentVersion : DEFAULT_CONTENT_VERSION;
    return txRun(['state'].concat(CLAIM_STORES), 'readwrite', (ctx) => {
      assertCareerWritable(ctx, 'settle-ending');
      assertCareerActive(ctx, careerId, 'settle-ending');
      ctx.bind(ctx.store('claims').get(runId), (existingClaim) => {
        readEndingRows(ctx, careerId, (rows) => {
          const canonicalResolved = resolvedEndingFromRows(rows);
          const canonicalReceiptId = canonicalResolved && canonicalResolved.receiptId ? canonicalResolved.receiptId : null;
          if (canonicalReceiptId && canonicalReceiptId !== runId) {
            ctx.done({ ok: false, reason: 'already-resolved', settled: false, wrote: false, resolvedApproach: canonicalResolved.approach || null, receipt: null, flagWritten: false });
            return;
          }
          const fixClaim = (claim, done) => {
            const receipt = receiptOf(claim);
            const resolved = resolvedEndingFromRows(rows);
            const resolvedApproach = resolved && resolved.approach ? resolved.approach : approach;
            if (resolved && resolved.approach && resolved.approach !== approach) {
              done({ ok: false, reason: 'already-resolved', settled: false, wrote: false, resolvedApproach: resolved.approach, receipt: null, flagWritten: false });
              return;
            }
            writeEndingQuestRows(ctx, core, careerId, approach, receipt, at, () => {
              ctx.bind(ctx.store('runs').get(runId), (run) => {
                if (!run) { done({ ok: true, duplicate: true, receipt, wrote: false }); return; }
                if (run.status === 'claimed') { done({ ok: true, duplicate: true, receipt, wrote: false }); return; }
                const updated = jsonClone(run) || {};
                updated.status = 'claimed';
                updated.claimedAt = receipt.claimedAt || at;
                updated.receiptId = runId;
                updated.updatedAt = at;
                ctx.bind(ctx.store('runs').put(updated), () => done({ ok: true, duplicate: true, receipt, wrote: false }));
              });
            });
          };
          if (existingClaim) {
            if (existingClaim.careerId && existingClaim.careerId !== careerId) {
              ctx.fail('career-mismatch');
              return;
            }
            fixClaim(existingClaim, (value) => ctx.done(value));
            return;
          }
          ctx.bind(ctx.store('runs').get(runId), (run) => {
            if (!run) { ctx.fail('missing-run'); return; }
            if (run.careerId !== careerId) { ctx.fail('career-mismatch'); return; }
            if (run.nonce !== nonce) { ctx.fail('nonce-mismatch'); return; }
            if (run.commissionId !== endingMarkerNode(approach)) { ctx.fail('receipt-mismatch'); return; }
            const status = typeof run.status === 'string' ? run.status : '';
            if (status && BLOCKED_RUN_STATUS.indexOf(status) >= 0) { ctx.fail('run-state'); return; }
            const resolved = resolvedEndingFromRows(rows);
            /* 每个生涯只认一张规范终局收据；已有任何终局（同路线不同票也算）都拒绝新写入。 */
            if (resolved) {
              ctx.done({ ok: false, reason: 'already-resolved', settled: false, wrote: false, resolvedApproach: resolved.approach || approach, receipt: null, flagWritten: false });
              return;
            }
            let receipt;
            try {
              receipt = core.buildReceipt({ runId, careerId, commissionId: endingMarkerNode(approach), plan, now: at, contentVersion });
            } catch (err) {
              ctx.fail('core-error', errorText(err));
              return;
            }
            if (!receipt) { ctx.fail('bad-receipt'); return; }
            const providedReceipt = isObject(options.receipt) ? options.receipt : null;
            if (providedReceipt) {
              const mismatch = receiptMismatch(providedReceipt, receipt, core);
              if (mismatch) { ctx.fail(mismatch); return; }
            }
            const steps = core.claimTxSteps(runId, plan);
            const tasks = [
              (next) => writeLedgerSteps(ctx, core, steps, { runId, careerId, now: at, contentVersion }, next),
              (next) => {
                ctx.bind(ctx.store('balances').get(careerId), (balance) => {
                  if (!balance) { ctx.fail('no-wallet'); return; }
                  const prev = core.clampInt(balance.credits, 0, core.RULESET.balanceCap, 0);
                  const nextCredits = prev + plan.credits;
                  if (nextCredits > core.RULESET.balanceCap) { ctx.fail('balance-cap'); return; }
                  const row = {
                    careerId,
                    credits: nextCredits,
                    revision: core.clampInt(balance.revision, 0, Number.MAX_SAFE_INTEGER, 0) + 1,
                    createdAt: typeof balance.createdAt === 'string' ? balance.createdAt : at,
                    updatedAt: at,
                  };
                  ctx.bind(ctx.store('balances').put(row), () => next());
                });
              },
              (next) => incrementInventory(ctx, core, careerId, plan.items, at, next),
              (next) => mergeEquipment(ctx, careerId, plan.equipment || {}, at, next),
              (next) => writeEndingQuestRows(ctx, core, careerId, approach, receipt, at, next),
              (next) => {
                const row = Object.assign({ runId, schemaVersion: SCHEMA_VERSION }, receipt);
                ctx.bindConstraint(ctx.store('claims').add(row), 'constraint', next);
              },
              (next) => {
                const updated = jsonClone(run) || {};
                updated.status = 'claimed';
                updated.claimedAt = at;
                updated.receiptId = runId;
                updated.updatedAt = at;
                ctx.bind(ctx.store('runs').put(updated), next);
              },
            ];
            sequence(tasks, () => ctx.done({ ok: true, duplicate: false, receipt, wrote: true, settled: true, approach, flagsWritten: [ENDING_C5_FLAG, endingMarkerNode(approach)] }));
          });
        });
      });
    }).then((res) => {
      if (res.ok) return res.result;
      if (res.reason === 'constraint') {
        return readClaimReceipt(runId).then((row) => (row ? { ok: true, duplicate: true, receipt: receiptOf(row), wrote: false } : failure('constraint', res.error)));
      }
      return failure(res.reason, res.error);
    });
  }

  /**
   * 幂等修复历史半提交/旧预留：从正常入口调用。
   * - 有一个合法终局收据：补齐规范 C5 与对应终局行，run 恢复 claimed，复用原收据 ID/时间。
   * - 多个收据：以规范 C5/标记链接的收据为准，否则按 claimedAt/receiptId 确定性选择。
   * - 只有旧 ending-reservation 占位：删除占位，让新票据可重新开始。
   * - 不新增 claim/ledger/余额/库存。
   */
  function repairEndingRecords(input) {
    const core = coreApi();
    if (!core) return Promise.resolve(failure('core-unavailable'));
    const options = isObject(input) ? input : {};
    const careerId = options.careerId;
    if (!core.isValidCareerId(careerId)) return Promise.resolve(failure('bad-career-id'));
    return txRun(['state', 'claims', 'runs', 'quests', 'migrations'], 'readwrite', (ctx) => {
      assertCareerWritable(ctx, 'repair-ending');
      assertCareerActive(ctx, careerId, 'repair-ending');
      const claimsStore = ctx.store('claims');
      const questsStore = ctx.store('quests');
      const migrationsStore = ctx.store('migrations');
      const readAll = (store, done) => { ctx.bind(store.getAll(), (rows) => done(Array.isArray(rows) ? rows : [])); };
      readAll(claimsStore, (claimRows) => {
        readAll(questsStore, (questRows) => {
          readAll(migrationsStore, (migrationRows) => {
            const endingClaims = claimRows
              .filter((row) => row && row.careerId === careerId && typeof row.commissionId === 'string' && row.commissionId.indexOf('ending.') === 0)
              .sort((a, b) => {
                const left = String(a.claimedAt || '');
                const right = String(b.claimedAt || '');
                if (left !== right) return left < right ? -1 : 1;
                return String(a.receiptId || a.runId || '') < String(b.receiptId || b.runId || '') ? -1 : 1;
              });
            const c5 = questRows.filter((row) => row && row.careerId === careerId && row.nodeId === ENDING_C5_NODE)[0] || null;
            const markers = {};
            ENDING_APPROACHES.forEach((approach) => {
              markers[approach] = questRows.filter((row) => row && row.careerId === careerId && row.nodeId === endingMarkerNode(approach))[0] || null;
            });
            let canonical = null;
            const c5ReceiptId = c5 && (c5.receiptId || c5.sourceReceipt);
            if (c5ReceiptId) canonical = endingClaims.filter((row) => (row.receiptId || row.runId) === c5ReceiptId)[0] || null;
            if (!canonical) {
              for (let i = 0; i < ENDING_APPROACHES.length && !canonical; i += 1) {
                const marker = markers[ENDING_APPROACHES[i]];
                const receiptId = marker && (marker.receiptId || marker.sourceReceipt);
                if (receiptId) canonical = endingClaims.filter((row) => (row.receiptId || row.runId) === receiptId)[0] || null;
              }
            }
            if (!canonical && c5 && ENDING_APPROACHES.indexOf(c5.approach) >= 0) {
              canonical = endingClaims.filter((row) => row.commissionId === endingMarkerNode(c5.approach))[0] || null;
            }
            if (!canonical && endingClaims.length) canonical = endingClaims[0];
            const staleReservations = migrationRows.filter((row) => row && row.kind === 'ending-reservation' && row.careerId === careerId);
            if (!canonical) {
              const tasks = staleReservations.map((row) => (next) => ctx.bind(migrationsStore.delete(row.id), next));
              sequence(tasks, () => ctx.done({ ok: true, repaired: false, clearedReservations: staleReservations.length, canonicalReceiptId: null }));
              return;
            }
            const approach = typeof canonical.commissionId === 'string' ? canonical.commissionId.slice('ending.'.length) : '';
            if (ENDING_APPROACHES.indexOf(approach) < 0) {
              ctx.done({ ok: true, repaired: false, clearedReservations: staleReservations.length, canonicalReceiptId: canonical.receiptId || canonical.runId });
              return;
            }
            const receipt = receiptOf(canonical);
            const receiptId = receipt.receiptId || canonical.runId;
            const at = typeof canonical.claimedAt === 'string' && canonical.claimedAt ? canonical.claimedAt : nowIso();
            writeEndingQuestRows(ctx, core, careerId, approach, receipt, at, () => {
              const tasks = [];
              tasks.push((next) => {
                ctx.bind(ctx.store('runs').get(receipt.runId || canonical.runId), (run) => {
                  if (!run || run.status === 'claimed') { next(); return; }
                  const updated = jsonClone(run) || {};
                  updated.status = 'claimed';
                  updated.claimedAt = at;
                  updated.receiptId = receipt.runId || canonical.runId;
                  updated.updatedAt = nowIso();
                  ctx.bind(ctx.store('runs').put(updated), next);
                });
              });
              staleReservations.forEach((row) => tasks.push((next) => ctx.bind(migrationsStore.delete(row.id), next)));
              sequence(tasks, () => ctx.done({
                ok: true,
                repaired: true,
                canonicalReceiptId: receiptId,
                approach,
                c5Present: !!c5,
                markerPresent: !!markers[approach],
                clearedReservations: staleReservations.length,
                claims: endingClaims.length,
              }));
            });
          });
        });
      });
    }).then((res) => (res.ok ? res.result : failure(res.reason, res.error)));
  }

  /* ------------------------------------------------------------------ *
   * 购买（purchases 用 ledgers 的 txId='purchase:<purchaseId>' 去重）
   * ------------------------------------------------------------------ */

  function purchaseReceiptFromLedger(row) {
    if (!row || typeof row !== 'object') return null;
    return {
      schemaVersion: SCHEMA_VERSION,
      kind: 'purchase',
      receiptId: row.txId,
      purchaseId: row.purchaseId,
      careerId: row.careerId,
      cost: Number(row.cost) || 0,
      items: isObject(row.items) ? row.items : {},
      equipment: isObject(row.equipment) ? row.equipment : {},
      txIds: [row.txId],
      balanceAfter: Number.isFinite(Number(row.balanceAfter)) ? Number(row.balanceAfter) : null,
      purchasedAt: row.at || null,
      rulesetVersion: Number(row.rulesetVersion) || 1,
      contentVersion: typeof row.contentVersion === 'string' ? row.contentVersion : '',
    };
  }

  function readInventoryMap(ctx, careerId, cb) {
    ctx.bind(ctx.store('inventory').getAll(), (rows) => {
      const items = {};
      (Array.isArray(rows) ? rows : []).forEach((row) => {
        if (!row || row.careerId !== careerId || typeof row.itemId !== 'string') return;
        /* 0.16 遗留别名：旧库存里的 crystal 统一并按 0.17 的 starcrystal 计。 */
        const itemId = row.itemId === 'crystal' ? 'starcrystal' : row.itemId;
        const count = Math.max(0, Math.floor(Number(row.count) || 0));
        items[itemId] = (items[itemId] || 0) + count;
      });
      cb(items);
    });
  }

  /**
   * 单事务购买：余额检查 + 扣款 + 库存/装备增量；同一 purchaseId 双击只扣一次。
   * @param {{careerId:string, purchaseId:string, cost:number, grants?:object, now?:string, contentVersion?:string}} input
   * @returns {Promise<{ok:boolean, duplicate?:boolean, receipt?:object, reason?:string, error?:string}>}
   */
  function purchase(input) {
    const core = coreApi();
    if (!core) return Promise.resolve(failure('core-unavailable'));
    const options = isObject(input) ? input : {};
    const careerId = options.careerId;
    const purchaseId = options.purchaseId;
    if (!core.isValidCareerId(careerId)) return Promise.resolve(failure('bad-career-id'));
    if (!core.isToken(purchaseId)) return Promise.resolve(failure('bad-purchase-id'));
    const cost = options.cost;
    if (typeof cost !== 'number' || !Number.isFinite(cost) || Math.floor(cost) !== cost || cost <= 0 || cost > core.RULESET.maxPurchaseCost) {
      return Promise.resolve(failure('bad-cost'));
    }
    const grants = isObject(options.grants) ? options.grants : {};
    const costItems = isObject(options.costItems) ? options.costItems : {};
    const at = typeof options.now === 'string' && options.now ? options.now : nowIso();
    const contentVersion =
      typeof options.contentVersion === 'string' && options.contentVersion
        ? options.contentVersion
        : typeof core.DEFAULT_CONTENT_VERSION === 'string'
          ? core.DEFAULT_CONTENT_VERSION
          : DEFAULT_CONTENT_VERSION;
    const txId = 'purchase:' + purchaseId;
    return txRun(['state', 'ledgers', 'balances', 'inventory', 'equipment'], 'readwrite', (ctx) => {
      assertCareerWritable(ctx, 'purchase');
      assertCareerActive(ctx, careerId, 'purchase');
      ctx.bind(ctx.store('ledgers').get(txId), (existing) => {
        if (existing) {
          ctx.done({ ok: true, duplicate: true, receipt: existing.receipt || purchaseReceiptFromLedger(existing) });
          return;
        }
        ctx.bind(ctx.store('balances').get(careerId), (balance) => {
          if (!balance) {
            ctx.fail('no-wallet');
            return;
          }
          readInventoryMap(ctx, careerId, (items) => {
            let planResult;
            try {
              planResult = core.purchasePlan({ cost, costItems, grants, wallet: { credits: balance.credits, items } });
            } catch (err) {
              ctx.fail('core-error', errorText(err));
              return;
            }
            if (!planResult.ok) {
              ctx.fail(planResult.reason || 'purchase-rejected');
              return;
            }
            const plan = planResult.plan;
            const receipt = {
              schemaVersion: SCHEMA_VERSION,
              kind: 'purchase',
              receiptId: txId,
              purchaseId,
              careerId,
              cost: plan.cost,
              costItems: plan.costItems,
              items: plan.items,
              equipment: plan.equipment,
              txIds: [txId],
              balanceAfter: plan.balanceAfter,
              purchasedAt: at,
              rulesetVersion: core.RULESET_VERSION,
              contentVersion,
            };
            const ledgerRow = {
              txId,
              schemaVersion: SCHEMA_VERSION,
              kind: 'purchase',
              careerId,
              purchaseId,
              step: 1,
              credits: plan.creditsDelta,
              cost: plan.cost,
              costItems: plan.costItems,
              items: plan.items,
              equipment: plan.equipment,
              balanceAfter: plan.balanceAfter,
              at,
              rulesetVersion: core.RULESET_VERSION,
              contentVersion,
              receipt,
            };
            const tasks = [
              (next) => ctx.bind(ctx.store('equipment').get(careerId), (equipmentRow) => {
                const patch = isObject(plan.equipment) ? plan.equipment : {};
                const current = isObject(equipmentRow) ? equipmentRow : {};
                const keys = Object.keys(patch);
                const expectedLevel = options.expectedLevel;
                for (let i = 0; i < keys.length; i += 1) {
                  const match = /^module:([A-Za-z0-9_-]+):level$/.exec(keys[i]);
                  if (!match) continue;
                  const target = Number(patch[keys[i]]);
                  const existing = Number(current[keys[i]]);
                  const owned = Number.isFinite(existing) ? existing : 0;
                  if (Number.isFinite(target) && target <= owned) {
                    ctx.fail('already-owned');
                    return;
                  }
                  if (Number.isFinite(expectedLevel) && Math.floor(expectedLevel) >= 0 && Math.floor(expectedLevel) !== owned) {
                    ctx.fail('price-changed');
                    return;
                  }
                }
                next();
              }),
              (next) => ctx.bindConstraint(ctx.store('ledgers').add(ledgerRow), 'constraint', next),
              (next) => {
                const row = {
                  careerId,
                  credits: plan.balanceAfter,
                  revision: core.clampInt(balance.revision, 0, Number.MAX_SAFE_INTEGER, 0) + 1,
                  createdAt: typeof balance.createdAt === 'string' ? balance.createdAt : at,
                  updatedAt: at,
                };
                ctx.bind(ctx.store('balances').put(row), next);
              },
              (next) => applyInventoryCosts(ctx, core, careerId, plan.costItems, at, next),
              (next) => incrementInventory(ctx, core, careerId, plan.items, at, next),
              (next) => mergeEquipment(ctx, careerId, plan.equipment, at, next),
            ];
            sequence(tasks, () => ctx.done({ ok: true, duplicate: false, receipt }));
          });
        });
      });
    }).then((res) => {
      if (res.ok) return res.result;
      if (res.reason === 'constraint') {
        return txRun(['ledgers'], 'readonly', (ctx) => {
          ctx.bind(ctx.store('ledgers').get(txId), (row) => ctx.done(row || null));
        }).then((readBack) => {
          const row = readBack.ok ? readBack.result : null;
          return row ? { ok: true, duplicate: true, receipt: row.receipt || purchaseReceiptFromLedger(row) } : failure('constraint', res.error);
        });
      }
      return failure(res.reason, res.error);
    });
  }

  /* ------------------------------------------------------------------ *
   * 钱包 / 任务读取与写入
   * ------------------------------------------------------------------ */

  function emptyWallet(reason, error) {
    return { ok: false, reason: reason || 'wallet-unavailable', error: error || reason || 'wallet-unavailable', credits: 0, items: {}, equipment: {} };
  }

  function readWallet(careerId) {
    const core = coreApi();
    if (!core) return Promise.resolve(emptyWallet('core-unavailable'));
    if (!core.isValidCareerId(careerId)) return Promise.resolve(emptyWallet('bad-career-id'));
    return txRun(['balances', 'inventory', 'equipment'], 'readonly', (ctx) => {
      ctx.bind(ctx.store('balances').get(careerId), (balance) => {
        readInventoryMap(ctx, careerId, (items) => {
          ctx.bind(ctx.store('equipment').get(careerId), (equipment) => {
            ctx.done({
              ok: true,
              careerId,
              exists: !!balance,
              credits: balance ? core.clampInt(balance.credits, 0, core.RULESET.balanceCap, 0) : 0,
              revision: balance ? core.clampInt(balance.revision, 0, Number.MAX_SAFE_INTEGER, 0) : 0,
              items,
              equipment: isObject(equipment) ? equipment : {},
            });
          });
        });
      });
    }).then((res) => (res.ok ? res.result : emptyWallet(res.reason, res.error)));
  }

  /** ADR §18.5：读取生涯装备（扁平键；旧挂机库不在本表）。 */
  function getEquipment(careerId) {
    const core = coreApi();
    if (!core) return Promise.resolve(failure('core-unavailable'));
    if (!core.isValidCareerId(careerId)) return Promise.resolve(failure('bad-career-id'));
    return txRun(['equipment', 'balances'], 'readonly', (ctx) => {
      ctx.bind(ctx.store('balances').get(careerId), (balance) => {
        if (!balance) {
          ctx.fail('no-wallet');
          return;
        }
        ctx.bind(ctx.store('equipment').get(careerId), (row) => {
          const equipment = isObject(row) ? jsonClone(row) : { careerId };
          delete equipment.careerId;
          delete equipment.updatedAt;
          ctx.done({ ok: true, careerId, equipment });
        });
      });
    }).then((res) => (res.ok ? res.result : failure(res.reason, res.error)));
  }

  /**
   * ADR §18.5：单事务读-合并-写扁平装备键（飞船拥有/切换、模块等级）。
   * patch 只接受 token 键；不可写 careerId/updatedAt；零成本，不入账本。
   */
  function writeEquipment(input) {
    const core = coreApi();
    if (!core) return Promise.resolve(failure('core-unavailable'));
    const options = isObject(input) ? input : {};
    const careerId = options.careerId;
    const patch = isObject(options.patch) ? options.patch : null;
    if (!core.isValidCareerId(careerId)) return Promise.resolve(failure('bad-career-id'));
    if (!patch) return Promise.resolve(failure('bad-equipment'));
    const keys = Object.keys(patch);
    if (keys.length > 32) return Promise.resolve(failure('bad-equipment'));
    const clean = {};
    for (let i = 0; i < keys.length; i += 1) {
      const key = keys[i];
      if (!core.isToken(key) || key === 'careerId' || key === 'updatedAt') return Promise.resolve(failure('bad-equipment'));
      const value = patch[key];
      if (!(value === null || typeof value === 'boolean' || typeof value === 'string' || (typeof value === 'number' && Number.isFinite(value) && value >= 0) || isObject(value))) {
        return Promise.resolve(failure('bad-equipment'));
      }
      clean[key] = value === null ? null : typeof value === 'object' ? jsonClone(value) : value;
    }
    const at = typeof options.now === 'string' && options.now ? options.now : nowIso();
    return txRun(['state', 'equipment', 'balances'], 'readwrite', (ctx) => {
      assertCareerWritable(ctx, 'write-equipment');
      assertCareerActive(ctx, careerId, 'write-equipment');
      ctx.bind(ctx.store('balances').get(careerId), (balance) => {
        if (!balance) {
          ctx.fail('no-wallet');
          return;
        }
        ctx.bind(ctx.store('equipment').get(careerId), (existing) => {
          const row = existing && isObject(existing) ? jsonClone(existing) : { careerId };
          row.careerId = careerId;
          keys.forEach((key) => {
            row[key] = jsonClone(clean[key]);
          });
          row.updatedAt = at;
          ctx.bind(ctx.store('equipment').put(row), () => {
            const equipment = jsonClone(row);
            delete equipment.careerId;
            delete equipment.updatedAt;
            ctx.done({ ok: true, careerId, equipment });
          });
        });
      });
    }).then((res) => (res.ok ? res.result : failure(res.reason, res.error)));
  }

  /** ADR §18.5：最近流水（钱包/收据 UI 只读展示；按 careerId 过滤，最多 limit 条）。 */
  function readLedger(careerId, limit, options) {
    const core = coreApi();
    if (!core) return Promise.resolve({ ok: false, reason: 'core-unavailable', rows: [] });
    if (!core.isValidCareerId(careerId)) return Promise.resolve({ ok: false, reason: 'bad-career-id', rows: [] });
    const max = core.clampInt(limit, 1, 100, 30);
    const marketItem = isObject(options) && core.isToken(options.firstMarketPurchaseOf) ? options.firstMarketPurchaseOf : null;
    const marketPrefix = marketItem ? 'market-buy:' + careerId + ':' + marketItem + ':' : null;
    return txRun(['ledgers'], 'readonly', (ctx) => {
      ctx.bind(ctx.store('ledgers').getAll(), (rows) => {
        const list = (Array.isArray(rows) ? rows : [])
          .filter((row) => row && row.careerId === careerId && (!marketItem || (
            row.kind === 'purchase' && typeof row.purchaseId === 'string' && row.purchaseId.startsWith(marketPrefix)
            && isObject(row.receipt) && isObject(row.receipt.items) && row.receipt.items[marketItem] > 0
          )))
          .sort((a, b) => {
            const order = String(b.at || b.clearedAt || '').localeCompare(String(a.at || a.clearedAt || ''));
            return marketItem ? -order : order;
          })
          .slice(0, max)
          .map((row) => {
            const out = {
              txId: row.txId,
              kind: row.kind,
              runId: row.runId || null,
              credits: Number(row.credits) || 0,
              items: isObject(row.items) ? row.items : {},
              cost: Number(row.cost) || 0,
              at: row.at || row.clearedAt || null,
            };
            if (isObject(row.receipt)) out.receipt = row.receipt;
            return out;
          });
        ctx.done({ ok: true, careerId, rows: list });
      });
    }).then((res) => (res.ok ? res.result : { ok: false, reason: res.reason, error: res.error, rows: [] }));
  }

  /** ADR §19.7：原子卖材料：扣库存 → 加信用点 → 写 sale 流水；saleId 幂等、失败零写入。 */
  function sellItems(input) {
    const core = coreApi();
    if (!core) return Promise.resolve(failure('core-unavailable'));
    const options = isObject(input) ? input : {};
    const careerId = options.careerId;
    const saleId = options.saleId;
    if (!core.isValidCareerId(careerId)) return Promise.resolve(failure('bad-career-id'));
    if (!core.isToken(saleId)) return Promise.resolve(failure('bad-sale-id'));
    const items = isObject(options.items) ? options.items : null;
    const credits = options.credits;
    if (!items) return Promise.resolve(failure('bad-items'));
    if (typeof credits !== 'number' || !Number.isFinite(credits) || Math.floor(credits) !== credits || credits <= 0 || credits > core.RULESET.payoutCap) {
      return Promise.resolve(failure('bad-credits'));
    }
    const cleanItems = {};
    const ids = Object.keys(items);
    if (!ids.length || ids.length > core.RULESET.itemKindsCap) return Promise.resolve(failure('bad-items'));
    for (let i = 0; i < ids.length; i += 1) {
      const itemId = ids[i];
      const count = items[itemId];
      if (!core.isToken(itemId)) return Promise.resolve(failure('bad-items'));
      if (!Number.isFinite(count) || Math.floor(count) !== count || count <= 0 || count > core.RULESET.itemCapPerItem) {
        return Promise.resolve(failure('bad-items'));
      }
      cleanItems[itemId] = count;
    }
    const canonicalItems = canonicalItemMap(cleanItems);
    const canonicalIds = Object.keys(canonicalItems);
    const at = typeof options.now === 'string' && options.now ? options.now : nowIso();
    const contentVersion =
      typeof options.contentVersion === 'string' && options.contentVersion
        ? options.contentVersion
        : typeof core.DEFAULT_CONTENT_VERSION === 'string'
          ? core.DEFAULT_CONTENT_VERSION
          : DEFAULT_CONTENT_VERSION;
    const txId = 'sale:' + saleId;
    return txRun(['state', 'ledgers', 'balances', 'inventory'], 'readwrite', (ctx) => {
      assertCareerWritable(ctx, 'sell-items');
      assertCareerActive(ctx, careerId, 'sell-items');
      ctx.bind(ctx.store('ledgers').get(txId), (existing) => {
        if (existing) {
          ctx.done({ ok: true, duplicate: true, receipt: existing.receipt || null });
          return;
        }
        ctx.bind(ctx.store('balances').get(careerId), (balance) => {
          if (!balance) {
            ctx.fail('no-wallet');
            return;
          }
          readInventoryMap(ctx, careerId, (owned) => {
            for (let i = 0; i < canonicalIds.length; i += 1) {
              const itemId = canonicalIds[i];
              if ((owned[itemId] || 0) < canonicalItems[itemId]) {
                ctx.fail('insufficient-items');
                return;
              }
            }
            const nextCredits = core.clampInt(balance.credits, 0, core.RULESET.balanceCap, 0) + credits;
            if (nextCredits > core.RULESET.balanceCap) {
              ctx.fail('balance-cap');
              return;
            }
            const receipt = {
              receiptId: txId,
              kind: 'sale',
              careerId,
              saleId,
              credits,
              items: jsonClone(canonicalItems),
              soldAt: at,
              balanceAfter: nextCredits,
              rulesetVersion: core.RULESET_VERSION,
              contentVersion,
            };
            const ledgerRow = {
              txId,
              schemaVersion: SCHEMA_VERSION,
              kind: 'sale',
              careerId,
              saleId,
              step: 1,
              credits,
              items: jsonClone(canonicalItems),
              at,
              rulesetVersion: core.RULESET_VERSION,
              contentVersion,
              receipt,
            };
            const tasks = [
              (next) => ctx.bindConstraint(ctx.store('ledgers').add(ledgerRow), 'constraint', next),
              (next) => {
                const row = {
                  careerId,
                  credits: nextCredits,
                  revision: core.clampInt(balance.revision, 0, Number.MAX_SAFE_INTEGER, 0) + 1,
                  createdAt: typeof balance.createdAt === 'string' ? balance.createdAt : at,
                  updatedAt: at,
                };
                ctx.bind(ctx.store('balances').put(row), next);
              },
              (next) => applyInventoryCosts(ctx, core, careerId, canonicalItems, at, next),
            ];
            sequence(tasks, () => ctx.done({ ok: true, duplicate: false, receipt }));
          });
        });
      });
    }).then((res) => {
      if (res.ok) return res.result;
      if (res.reason === 'constraint') return failure('duplicate-sale', res.error);
      return failure(res.reason, res.error);
    });
  }

  function readQuestState(careerId) {
    const core = coreApi();
    if (!core) return Promise.resolve({ ok: false, reason: 'core-unavailable', quests: [] });
    if (!core.isValidCareerId(careerId)) return Promise.resolve({ ok: false, reason: 'bad-career-id', quests: [] });
    return txRun(['quests'], 'readonly', (ctx) => {
      ctx.bind(ctx.store('quests').getAll(), (rows) => {
        const quests = (Array.isArray(rows) ? rows : []).filter((row) => row && row.careerId === careerId);
        const byNode = {};
        quests.forEach((row) => {
          if (typeof row.nodeId === 'string') byNode[row.nodeId] = row;
        });
        ctx.done({ ok: true, careerId, quests, byNode });
      });
    }).then((res) => (res.ok ? res.result : { ok: false, reason: res.reason, error: res.error, quests: [] }));
  }

  /**
   * 0.18 终局唯一性预留：migrations 以 marker id 唯一，跨标签只有一个事务能 add 成功。
   * 成功者才继续 settle；失败者零收据/零流水/零旗标。
   */
  function reserveEnding(input) {
    const core = coreApi();
    if (!core) return Promise.resolve(failure('core-unavailable'));
    const options = isObject(input) ? input : {};
    const careerId = options.careerId;
    const markerId = options.markerId;
    const ticketId = options.ticketId;
    const approach = options.approach;
    if (!core.isValidCareerId(careerId)) return Promise.resolve(failure('bad-career-id'));
    if (!core.isToken(markerId) || !core.isToken(ticketId)) return Promise.resolve(failure('bad-ending-marker'));
    const at = nowIso();
    return txRun(['state', 'migrations', 'runs'], 'readwrite', (ctx) => {
      assertCareerWritable(ctx, 'reserve-ending');
      assertCareerActive(ctx, careerId, 'reserve-ending');
      const store = ctx.store('migrations');
      const runs = ctx.store('runs');
      ctx.bind(store.get(markerId), (existing) => {
        if (existing) {
          if (existing.ticketId === ticketId) {
            /* 同票据刷新/重试：继续使用自己的预留，凭活跃 claim 幂等取回收据。 */
            ctx.done({ ok: true, resumed: true, row: jsonClone(existing) });
            return;
          }
          /* 其它票据：持有者 run 仍活跃才拒绝；已结束/丢失则回收残留预留。 */
          ctx.bind(runs.get(existing.ticketId), (ownerRun) => {
            var reclaimable = !ownerRun || ['failed', 'abandoned', 'cancelled', 'expired'].indexOf(ownerRun.status) >= 0;
            if (!reclaimable) {
              ctx.done({ ok: false, duplicate: true, existing: jsonClone(existing) });
              return;
            }
            ctx.bind(store.delete(markerId), () => {
              const row = {
                id: markerId,
                kind: 'ending-reservation',
                careerId,
                ticketId,
                approach: typeof approach === 'string' ? approach : '',
                appliedAt: at,
                fromVersion: 0,
                toVersion: 0,
              };
              ctx.bindConstraint(store.add(row), 'constraint', () => ctx.done({ ok: true, row }, null));
            });
          });
          return;
        }
        const row = {
          id: markerId,
          kind: 'ending-reservation',
          careerId,
          ticketId,
          approach: typeof approach === 'string' ? approach : '',
          appliedAt: at,
          fromVersion: 0,
          toVersion: 0,
        };
        ctx.bindConstraint(store.add(row), 'constraint', () => ctx.done({ ok: true, row }, null));
      });
    }).then((res) => {
      if (res.ok) return res.result;
      if (res.reason === 'constraint') return { ok: false, duplicate: true, existing: null };
      return failure(res.reason, res.error);
    });
  }

  function releaseEnding(markerId, ticketId) {
    const core = coreApi();
    if (!core) return Promise.resolve(failure('core-unavailable'));
    if (!core.isToken(markerId)) return Promise.resolve(failure('bad-ending-marker'));
    return txRun(['state', 'migrations'], 'readwrite', (ctx) => {
      assertCareerWritable(ctx, 'release-ending');
      const store = ctx.store('migrations');
      ctx.bind(store.get(markerId), (existing) => {
        if (!existing || existing.kind !== 'ending-reservation') {
          ctx.done({ ok: true, released: false });
          return;
        }
        /* 只有预留持有者本人能释放；放弃其它票据不得解除赢家预留。 */
        if (typeof ticketId === 'string' && ticketId && existing.ticketId !== ticketId) {
          ctx.done({ ok: true, released: false, reason: 'not-owner' });
          return;
        }
        ctx.bind(store.delete(markerId), () => ctx.done({ ok: true, released: true }));
      });
    }).then((res) => (res.ok ? res.result : failure(res.reason, res.error)));
  }

  /** 同一生涯同一委托只能有一个首通：quests 已清 → repeat；同票据中断可恢复；他人活跃占位 → repeat。 */
  function reserveCommissionFirstClear(input) {
    const core = coreApi();
    if (!core) return Promise.resolve(failure('core-unavailable'));
    const options = isObject(input) ? input : {};
    const careerId = options.careerId;
    const commissionId = options.commissionId;
    const ticketId = options.ticketId;
    if (!core.isValidCareerId(careerId)) return Promise.resolve(failure('bad-career-id'));
    if (!core.isToken(commissionId)) return Promise.resolve(failure('bad-commission-id'));
    if (!core.isToken(ticketId)) return Promise.resolve(failure('bad-ticket'));
    const markerId = 'commission-first:' + careerId + ':' + commissionId;
    return txRun(['state', 'migrations', 'quests', 'runs'], 'readwrite', (ctx) => {
      assertCareerWritable(ctx, 'reserve-first-clear');
      assertCareerActive(ctx, careerId, 'reserve-first-clear');
      const quests = ctx.store('quests');
      ctx.bind(quests.get([careerId, commissionId]), (questRow) => {
        if (questRow && questRow.status === 'cleared') {
          ctx.done({ ok: false, duplicate: true, reason: 'already-cleared' });
          return;
        }
        const migrations = ctx.store('migrations');
        const runs = ctx.store('runs');
        const addMarker = (done) => {
          const row = {
            id: markerId,
            kind: 'commission-first',
            careerId,
            commissionId,
            ticketId,
            appliedAt: nowIso(),
            fromVersion: 0,
            toVersion: 0,
          };
          ctx.bindConstraint(migrations.add(row), 'constraint', () => done({ ok: true, markerId }));
        };
        ctx.bind(migrations.get(markerId), (existing) => {
          if (existing) {
            if (existing.ticketId === ticketId) {
              ctx.done({ ok: true, resumed: true, markerId });
              return;
            }
            ctx.bind(runs.get(existing.ticketId), (ownerRun) => {
              var reclaimable = !ownerRun || ['failed', 'abandoned', 'cancelled', 'expired'].indexOf(ownerRun.status) >= 0;
              if (!reclaimable) {
                ctx.done({ ok: false, duplicate: true, reason: 'already-reserved' });
                return;
              }
              ctx.bind(migrations.delete(markerId), () => addMarker((value) => ctx.done(value)));
            });
            return;
          }
          addMarker((value) => ctx.done(value));
        });
      });
    }).then((res) => {
      if (res.ok) return res.result;
      if (res.reason === 'constraint') return { ok: false, duplicate: true, reason: 'already-reserved' };
      return failure(res.reason, res.error);
    });
  }

  function releaseCommissionFirstClear(markerId, ticketId) {
    const core = coreApi();
    if (!core) return Promise.resolve(failure('core-unavailable'));
    if (!core.isToken(markerId)) return Promise.resolve(failure('bad-marker'));
    return txRun(['state', 'migrations'], 'readwrite', (ctx) => {
      assertCareerWritable(ctx, 'release-first-clear');
      const store = ctx.store('migrations');
      ctx.bind(store.get(markerId), (existing) => {
        if (!existing || existing.kind !== 'commission-first') {
          ctx.done({ ok: true, released: false });
          return;
        }
        if (typeof ticketId === 'string' && ticketId && existing.ticketId !== ticketId) {
          ctx.done({ ok: true, released: false, reason: 'not-owner' });
          return;
        }
        ctx.bind(store.delete(markerId), () => ctx.done({ ok: true, released: true }));
      });
    }).then((res) => (res.ok ? res.result : failure(res.reason, res.error)));
  }

  function putQuests(careerId, quests) {    const core = coreApi();
    if (!core) return Promise.resolve(failure('core-unavailable'));
    if (!core.isValidCareerId(careerId)) return Promise.resolve(failure('bad-career-id'));
    let list = quests;
    if (isObject(quests)) list = Object.keys(quests).map((key) => quests[key]);
    if (!Array.isArray(list)) return Promise.resolve(failure('bad-quests'));
    const at = nowIso();
    const records = [];
    for (let i = 0; i < list.length; i += 1) {
      const raw = list[i];
      if (!isObject(raw) || !core.isToken(raw.nodeId)) return Promise.resolve(failure('bad-quest'));
      const row = jsonClone(raw) || {};
      row.careerId = careerId;
      row.nodeId = raw.nodeId;
      row.schemaVersion = SCHEMA_VERSION;
      row.updatedAt = at;
      records.push(row);
    }
    return txRun(['state', 'quests'], 'readwrite', (ctx) => {
      assertCareerWritable(ctx, 'put-quests');
      assertCareerActive(ctx, careerId, 'put-quests');
      const store = ctx.store('quests');
      const tasks = records.map((record) => (next) => ctx.bind(store.put(record), next));
      sequence(tasks, () => ctx.done({ ok: true, count: records.length }));
    }).then((res) => (res.ok ? res.result : failure(res.reason, res.error)));
  }

  /**
   * 章节旗标写事务守卫：同一事务内重核发现代次与“当前仍有线索”，
   * 防止回信箱检查通过后被替换导入，旧请求仍把 C0 写进新档。
   */
  function putQuestsGuarded(careerId, quests, guard) {
    const core = coreApi();
    if (!core) return Promise.resolve(failure('core-unavailable'));
    if (!core.isValidCareerId(careerId)) return Promise.resolve(failure('bad-career-id'));
    let list = quests;
    if (isObject(quests)) list = Object.keys(quests).map((key) => quests[key]);
    if (!Array.isArray(list)) return Promise.resolve(failure('bad-quests'));
    const at = nowIso();
    const records = [];
    for (let i = 0; i < list.length; i += 1) {
      const raw = list[i];
      if (!isObject(raw) || !core.isToken(raw.nodeId)) return Promise.resolve(failure('bad-quest'));
      const row = jsonClone(raw) || {};
      row.careerId = careerId;
      row.nodeId = raw.nodeId;
      row.schemaVersion = SCHEMA_VERSION;
      row.updatedAt = at;
      records.push(row);
    }
    const expectedGeneration = guard && Number.isFinite(Number(guard.generation)) ? Math.floor(Number(guard.generation)) : null;
    const requireClue = !!(guard && guard.requireClue === true);
    return txRun(['state', 'discovery', 'quests'], 'readwrite', (ctx) => {
      assertCareerWritable(ctx, 'put-quests-guarded');
      assertCareerActive(ctx, careerId, 'put-quests-guarded');
      readDiscoveryGeneration(ctx, (currentGeneration) => {
        if (expectedGeneration !== null && expectedGeneration !== currentGeneration) {
          ctx.done({ ok: false, reason: 'stale-generation', generation: currentGeneration });
          return;
        }
        ctx.bind(ctx.store('state').get(STATE_KEY_DISCOVERY), (stateRow) => {
          const stateValue = stateRow && isObject(stateRow.value) ? stateRow.value : null;
          const hasClue = !!(stateValue && isObject(stateValue.clues) && Object.keys(stateValue.clues).length > 0);
          if (requireClue && !hasClue) {
            ctx.done({ ok: false, reason: 'no-clue', generation: currentGeneration });
            return;
          }
          const store = ctx.store('quests');
          const tasks = records.map((record) => (next) => ctx.bind(store.put(record), next));
          sequence(tasks, () => ctx.done({ ok: true, count: records.length, generation: currentGeneration }));
        });
      });
    }).then((res) => (res.ok ? res.result : failure(res.reason, res.error)));
  }

  /* ------------------------------------------------------------------ *
   * 重置 / 备份
   * ------------------------------------------------------------------ */

  function deleteRows(ctx, storeName, predicate) {
    return (next) => {
      const store = ctx.store(storeName);
      ctx.bind(store.getAll(), (rows) => {
        const targets = (Array.isArray(rows) ? rows : []).filter(predicate);
        const tasks = targets.map((row) => (done) => ctx.bind(store.delete(rowKey(storeName, row)), done));
        sequence(tasks, next);
      });
    };
  }

  /**
   * 清除单个生涯（profile/balances/inventory/equipment/quests/claims/ledgers/runs），
   * 单事务；不影响其它 careerId 的记录。
   */
  function resetCareer(careerId) {
    const core = coreApi();
    if (!core) return Promise.resolve(failure('core-unavailable'));
    if (!core.isValidCareerId(careerId)) return Promise.resolve(failure('bad-career-id'));
    return txRun(['state', 'profiles', 'balances', 'equipment', 'inventory', 'quests', 'claims', 'ledgers', 'runs'], 'readwrite', (ctx) => {
      const inCareer = (row) => !!row && row.careerId === careerId;
      const tasks = [
        (next) => ctx.bind(ctx.store('profiles').delete(careerId), next),
        (next) => ctx.bind(ctx.store('balances').delete(careerId), next),
        (next) => ctx.bind(ctx.store('equipment').delete(careerId), next),
        deleteRows(ctx, 'inventory', inCareer),
        deleteRows(ctx, 'quests', inCareer),
        deleteRows(ctx, 'claims', inCareer),
        deleteRows(ctx, 'ledgers', inCareer),
        deleteRows(ctx, 'runs', inCareer),
        (next) => {
          ctx.bind(ctx.store('state').get(STATE_KEY_CAREER), (pointer) => {
            if (pointer && isObject(pointer.value) && pointer.value.careerId === careerId) {
              ctx.bind(ctx.store('state').delete(STATE_KEY_CAREER), next);
              return;
            }
            next();
          });
        },
        (next) => rememberFormerCareer(ctx, careerId, next),
      ];
      sequence(tasks, () => ctx.done({ ok: true, careerId }));
    }).then((res) => (res.ok ? res.result : failure(res.reason, res.error)));
  }

  /** 清除发现状态（state 的 'discovery' 记录 + 整个 discovery store），不动生涯资产。 */
  function resetDiscovery() {
    return txRun(['state', 'discovery'], 'readwrite', (ctx) => {
      assertCareerWritable(ctx, 'reset-discovery');
      readDiscoveryGeneration(ctx, (current) => {
        const next = current + 1;
        const tasks = [
          (nextTask) => ctx.bind(ctx.store('discovery').clear(), nextTask),
          (nextTask) => ctx.bind(ctx.store('state').delete(STATE_KEY_DISCOVERY), nextTask),
          (nextTask) => writeDiscoveryGeneration(ctx, next, nextTask),
        ];
        sequence(tasks, () => ctx.done({ ok: true, generation: next }));
      });
    }).then((res) => (res.ok ? res.result : failure(res.reason, res.error)));
  }

  function retiredIdsIn(snapshot) {
    const ids = [];
    const stateRows = snapshot && Array.isArray(snapshot.state) ? snapshot.state : [];
    stateRows.forEach((row) => {
      if (!row || typeof row.key !== 'string') return;
      if (row.key === STATE_KEY_CAREER && row.value && typeof row.value.careerId === 'string') ids.push(row.value.careerId);
      if (row.key.indexOf(FORMER_CAREER_PREFIX) === 0 && row.value && typeof row.value.careerId === 'string') ids.push(row.value.careerId);
    });
    return ids;
  }

  /**
   * 0.21 完全重置：单事务清空 11 个 store，但保留有界退役身份标记与新一代次，
   * 使完全重置前已打开的旧标签不能继续通过 createRun/updateRun/settle/purchase 回写。
   * 只操作生涯 IDB，绝不触碰任何 classic localStorage key；不可回滚，调用方需二次确认。
   */
  function resetAllCareer() {
    return txRun(STORES, 'readwrite', (ctx) => {
      const stateStore = ctx.store('state');
      ctx.bind(stateStore.getAll(), (stateRows) => {
        const pointer = stateRows.find((row) => row && row.key === STATE_KEY_CAREER);
        const currentCareerId = pointer && pointer.value && typeof pointer.value.careerId === 'string' ? pointer.value.careerId : null;
        const retiredIds = retiredIdsIn({ state: stateRows }).filter((id) => id !== currentCareerId);
        readDiscoveryGeneration(ctx, (current) => {
          const next = current + 1;
          const tasks = STORES.map((name) => (nextTask) => ctx.bind(ctx.store(name).clear(), nextTask));
          tasks.push((nextTask) => writeDiscoveryGeneration(ctx, next, nextTask));
          retiredIds.slice(-(FORMER_CAREER_LIMIT - 1)).forEach((careerId) => {
            tasks.push((nextTask) => ctx.bind(stateStore.put({
              key: formerCareerKey(careerId),
              schemaVersion: SCHEMA_VERSION,
              updatedAt: nowIso(),
              value: { careerId, retiredAt: nowIso() },
            }), nextTask));
          });
          /* 当前身份最后写入且不参与 slice，保证达到上限时本轮退役标记不会被挤掉。 */
          if (currentCareerId) {
            tasks.push((nextTask) => ctx.bind(stateStore.put({
              key: formerCareerKey(currentCareerId),
              schemaVersion: SCHEMA_VERSION,
              updatedAt: nowIso(),
              value: { careerId: currentCareerId, retiredAt: nowIso() },
            }), nextTask));
          }
          sequence(tasks, () => ctx.done({ ok: true, generation: next, retiredCareerCount: retiredIds.slice(-(FORMER_CAREER_LIMIT - 1)).length + (currentCareerId ? 1 : 0) }));
        });
      });
    }).then((res) => (res.ok ? res.result : failure(res.reason, res.error)));
  }

  function exportAll(options) {
    const core = coreApi();
    const opts = typeof options === 'string' ? { contentVersion: options } : isObject(options) ? options : {};
    const contentVersion =
      typeof opts.contentVersion === 'string' && opts.contentVersion
        ? opts.contentVersion
        : core && typeof core.DEFAULT_CONTENT_VERSION === 'string'
          ? core.DEFAULT_CONTENT_VERSION
          : DEFAULT_CONTENT_VERSION;
    const exportedAt = typeof opts.exportedAt === 'string' && opts.exportedAt ? opts.exportedAt : nowIso();
    return txRun(STORES, 'readonly', (ctx) => {
      const data = {};
      const names = STORES.slice();
      const tasks = names.map((name) => (next) => {
        ctx.bind(ctx.store(name).getAll(), (rows) => {
          data[name] = Array.isArray(rows) ? rows : [];
          next();
        });
      });
      sequence(tasks, () => {
        const payload = {
          format: FORMAT,
          careerSchemaVersion: SCHEMA_VERSION,
          contentVersion,
          exportedAt,
        };
        STORES.forEach((name) => {
          payload[name] = data[name] || [];
        });
        /* 发现代次与退役身份标记是本机防旧标签回写的内部元数据，不随旧港档案迁移。 */
        if (Array.isArray(payload.state)) {
          payload.state = payload.state.filter((row) => !row || (row.key !== STATE_KEY_DISCOVERY_GENERATION && !(typeof row.key === 'string' && row.key.indexOf(FORMER_CAREER_PREFIX) === 0)));
        }
        ctx.done(payload);
      });
    }).then((res) => (res.ok ? { ok: true, payload: res.result } : failure(res.reason, res.error)));
  }

  function validateSnapshot(snapshot) {
    if (!isObject(snapshot)) return { ok: false, reason: 'bad-snapshot', error: 'snapshot-not-object' };
    if (snapshot.format !== FORMAT) return { ok: false, reason: 'bad-format', error: 'expected:' + FORMAT };
    if (Number(snapshot.careerSchemaVersion) !== SCHEMA_VERSION) {
      return { ok: false, reason: 'unsupported-schema', error: 'careerSchemaVersion=' + JSON.stringify(snapshot.careerSchemaVersion) };
    }
    const entries = {};
    const counts = {};
    for (let i = 0; i < STORES.length; i += 1) {
      const name = STORES[i];
      const raw = snapshot[name];
      if (!Array.isArray(raw)) return { ok: false, reason: 'bad-snapshot', error: 'missing-store:' + name };
      if (raw.length > MAX_IMPORT_ROWS) return { ok: false, reason: 'too-many-rows', error: name + ':' + raw.length };
      const seen = [];
      const clean = [];
      for (let j = 0; j < raw.length; j += 1) {
        const record = raw[j];
        if (!isObject(record)) return { ok: false, reason: 'bad-record', error: name + '[' + j + ']' };
        const key = rowKey(name, record);
        const usable = Array.isArray(key) ? key.every((part) => typeof part === 'string' && part) : typeof key === 'string' && key;
        if (!usable) return { ok: false, reason: 'bad-record', error: name + '[' + j + '].key' };
        for (let k = 0; k < seen.length; k += 1) {
          if (sameKey(seen[k], key)) return { ok: false, reason: 'duplicate-key', error: name + ':' + String(key) };
        }
        seen.push(key);
        const clone = jsonClone(record);
        if (clone === undefined) return { ok: false, reason: 'bad-record', error: name + '[' + j + '].json' };
        clean.push(clone);
      }
      entries[name] = clean;
      counts[name] = clean.length;
    }
    return { ok: true, entries, counts };
  }

  /**
   * 导入快照：先整体校验（staging），再单事务替换（或合并）；不做迁移（迁移在 backup.js）。
   * @param {object} snapshot
   * @param {{mode?:'replace'|'merge'}} [options]
   */
  function importAll(snapshot, options) {
    const opts = isObject(options) ? options : {};
    const mode = opts.mode === 'merge' ? 'merge' : 'replace';
    const validated = validateSnapshot(snapshot);
    if (!validated.ok) return Promise.resolve(failure(validated.reason, validated.error));
    return txRun(STORES, 'readwrite', (ctx) => {
      const stateStore = ctx.store('state');
      ctx.bind(stateStore.getAll(), (currentRows) => {
        const retiredIds = retiredIdsIn({ state: currentRows });
        readDiscoveryGeneration(ctx, (currentGeneration) => {
          const nextGeneration = currentGeneration + 1;
          const entries = {};
          STORES.forEach((name) => {
            entries[name] = (validated.entries[name] || []).filter((record) => {
              return !(name === 'state' && record && record.key === STATE_KEY_DISCOVERY_GENERATION);
            });
          });
          const tasks = [];
          if (mode === 'replace') {
            STORES.forEach((name) => tasks.push((next) => ctx.bind(ctx.store(name).clear(), next)));
            retiredIdsIn({ state: validated.entries.state || [] }).forEach((id) => retiredIds.push(id));
          }
          STORES.forEach((name) => {
            const store = ctx.store(name);
            entries[name].forEach((record) => {
              tasks.push((next) => ctx.bindConstraint(store.put(record), 'write-failed', next));
            });
          });
          tasks.push((next) => writeDiscoveryGeneration(ctx, nextGeneration, next));
          Array.from(new Set(retiredIds)).filter((id) => {
            const imported = mode === 'replace' && retiredIdsIn({ state: entries.state || [] }).indexOf(id) >= 0;
            return !imported;
          }).slice(-FORMER_CAREER_LIMIT).forEach((careerId) => {
            tasks.push((nextTask) => ctx.bind(stateStore.put({
              key: formerCareerKey(careerId),
              schemaVersion: SCHEMA_VERSION,
              updatedAt: nowIso(),
              value: { careerId, retiredAt: nowIso() },
            }), nextTask));
          });
          sequence(tasks, () => ctx.done({ ok: true, mode, counts: validated.counts, generation: nextGeneration }));
        });
      });
    }).then((res) => (res.ok ? res.result : failure(res.reason, res.error)));
  }

  /* ------------------------------------------------------------------ *
   * 测试辅助（仅供 tools/career_db_test.mjs；生产代码不得依赖）
   * ------------------------------------------------------------------ */

  function deleteDatabase() {
    const factory = factoryRef();
    if (!factory) return Promise.resolve(failure('no-indexeddb', 'indexeddb-unavailable'));
    try {
      if (cachedDb) {
        try {
          cachedDb.close();
        } catch (err) {
          /* ignore */
        }
        cachedDb = null;
      }
    } catch (err) {
      /* ignore */
    }
    return new Promise((resolve) => {
      let settled = false;
      let timer = null;
      const finish = (value) => {
        if (settled) return;
        settled = true;
        if (timer) {
          clearTimeout(timer);
          timer = null;
        }
        resolve(value);
      };
      timer = setTimeout(() => finish(failure('blocked', 'delete-blocked')), BLOCKED_TIMEOUT_MS);
      let request;
      try {
        request = factory.deleteDatabase(DB_NAME);
      } catch (err) {
        finish(failure('delete-failed', errorText(err)));
        return;
      }
      request.onsuccess = () => finish({ ok: true });
      request.onerror = () => finish(failure('delete-failed', errorText(request.error)));
      request.onblocked = () => {
        /* blockedTimer 兜底 */
      };
    });
  }

  const coreTest = {
    STORES: STORES.slice(),
    STORE_DEFS,
    txRun,
    open: openDb,
    close() {
      return api.close();
    },
    deleteDatabase,
    clearAll() {
      return txRun(STORES, 'readwrite', (ctx) => {
        const tasks = STORES.map((name) => (next) => ctx.bind(ctx.store(name).clear(), next));
        sequence(tasks, () => ctx.done({ ok: true }));
      }).then((res) => (res.ok ? res.result : failure(res.reason, res.error)));
    },
    countRecords(storeName) {
      if (STORES.indexOf(storeName) < 0) return Promise.resolve(-1);
      return txRun([storeName], 'readonly', (ctx) => {
        ctx.bind(ctx.store(storeName).count(), (count) => ctx.done(count));
      }).then((res) => (res.ok ? res.result : -1));
    },
    getDb() {
      return cachedDb;
    },
  };

  /* ------------------------------------------------------------------ *
   * 对外 API
   * ------------------------------------------------------------------ */

  const api = {
    DB_NAME,
    DB_VERSION,
    SCHEMA_VERSION,
    STORES: STORES.slice(),
    STATE_KEY_CAREER_ARCHIVE,
    FORMAT,
    open: openDb,
    close() {
      const db = cachedDb;
      cachedDb = null;
      if (!db) return { ok: true, closed: false };
      try {
        db.close();
        return { ok: true, closed: true };
      } catch (err) {
        return failure('close-failed', errorText(err));
      }
    },
    isAvailable() {
      if (!factoryRef()) return Promise.resolve(false);
      if (cachedDb) return Promise.resolve(true);
      return openDb().then((opened) => opened.ok === true);
    },
    getDiscoveryState,
    saveDiscoveryState,
    mergeDiscoveryState,
    updateStoryRead,
    getDiscoveryGeneration,
    bumpDiscoveryGeneration,
    getDiscoverySnapshot,
    applyProfessionEvent,
    /* 0.21 生涯封存 / 完全重置（state 行，不新增 store / key / schema）。 */
    getArchiveState,
    setCareerArchived,
    assertCareerWritable,
    listDiscovery,
    putDiscovery,
    /* 兼容适配层（非 ADR 必需）：供 D15-04 bridge.js 探测名使用，语义同 discovery 读写。 */
    saveState,
    getState,
    readHubEntry,
    getProfile,
    putProfile,
    ensureCareer,
    createRun,
    listRuns,
    getRun,
    resolveEndingConflict,
    updateRun,
    getClaim,
    settleAndClaim,
    hasPendingFirstClear,
    settleEndingAndClaim,
    repairEndingRecords,
    purchase,
    sellItems,
    reserveEnding,
    releaseEnding,
    reserveCommissionFirstClear,
    releaseCommissionFirstClear,
    readWallet,
    getEquipment,
    writeEquipment,
    readLedger,
    readQuestState,
    putQuests,
    putQuestsGuarded,
    resetCareer,
    resetDiscovery,
    resetAllCareer,
    exportAll,
    importAll,
    __coreTest: coreTest,
  };

  return api;
});
