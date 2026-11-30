/*!
 * StudioKit Arcade Life — player-facing error explanations (0.24.6 C02).
 *
 * 纯 UMD：浏览器挂 window.ArcadeCareer.errorCodes，Node 使用 module.exports。
 * 只做映射，不写存储、不联网、不记日志、不读时钟，也不执行 recovery。
 * explain(code, ctx) 始终返回 {text, recovery:{action, label?}, code}。
 *
 * ctx 仅识别布尔提示：hasInvitation / needsInvitation / prerequisitesPending /
 * inGame / writePending / hasCachedLetter。其他字段（包括 returnTo）一律忽略；
 * 返回目的地只是导航元数据，不能解锁工作、兑换票据或授权任何业务动作。
 * 不读取或拼接 ctx 中的 ID、存档、异常消息与任意文案，避免泄漏内部细节。
 */
(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && module && module.exports) {
    module.exports = factory();
    return;
  }
  root.ArcadeCareer = root.ArcadeCareer || {};
  root.ArcadeCareer.errorCodes = factory();
})(typeof window !== 'undefined' ? window : globalThis, function errorCodesFactory() {
  'use strict';

  var DEFINITIONS = Object.freeze({
    'catalog-unavailable': Object.freeze({
      text: '告示板今天没把单子备好，你想先看看别的吗？',
      action: 'retry',
      label: '重试取工单'
    }),
    'catalog-invalid': Object.freeze({
      text: '告示板今天没把单子备好，你想先看看别的吗？',
      action: 'return',
      label: '看看别的工作'
    }),
    locked: Object.freeze({
      text: '你想接的这张单子还没开放，要不要看看别的？',
      action: 'return',
      label: '看看别的工作'
    }),
    'ticket-mismatch': Object.freeze({
      text: '这份工作记录需要重新核对。',
      action: 'retry',
      label: '重新读取工作记录'
    }),
    'storage-failed': Object.freeze({
      text: '港务处的册子翻不开，你想过一会儿再试吗？',
      action: 'retry',
      label: '稍后再试'
    }),
    'network-offline': Object.freeze({
      text: '现在连不上港口的消息，等接上以后再试吧。',
      action: 'retry',
      label: '联网后再试'
    }),
    'ending-unavailable': Object.freeze({
      text: '这一段还没有完成。港口会留着你的选择，你可以再试，也可以稍后再决定。',
      action: 'retry',
      label: '再试一次'
    }),
    occupied: Object.freeze({
      text: '已经有一条终局路线在进行中，先把它走完。',
      action: 'return',
      label: '回港口看看'
    }),
    'already-resolved': Object.freeze({
      text: '星塔的事已经有了结果，港口会记住你当时的选择。',
      action: 'return',
      label: '回港口看看'
    }),
    refresh: Object.freeze({
      text: '港口的内容刚更新过，刷新页面后再继续。',
      action: 'refresh',
      label: '刷新页面'
    }),
    unknown: Object.freeze({
      text: '告示板那边卡了一下，你想过一会儿再试吗？',
      action: 'retry',
      label: '稍后再试'
    })
  });

  function readFlag(ctx, key) {
    if (!ctx || typeof ctx !== 'object') return false;
    try {
      return ctx[key] === true;
    } catch (error) {
      return false;
    }
  }

  function explain(code, ctx) {
    var key = typeof code === 'string' && Object.prototype.hasOwnProperty.call(DEFINITIONS, code)
      ? code
      : 'unknown';
    var definition = DEFINITIONS[key];
    var text = definition.text;
    var action = definition.action;
    var label = definition.label;

    if (key === 'catalog-unavailable' && readFlag(ctx, 'hasInvitation')) {
      text = '工单没能取到，先把这份邀请留好。';
    } else if (key === 'catalog-invalid' && readFlag(ctx, 'hasInvitation')) {
      text = '邀请上的字迹对不上，先把它留好，回去以后再核对。';
    } else if (key === 'locked' && readFlag(ctx, 'needsInvitation')) {
      text = '港务处还没记上你的名字，你想先去信箱看看地址吗？';
      action = 'read-letter';
      label = '去信箱看看';
    } else if (key === 'locked' && readFlag(ctx, 'prerequisitesPending')) {
      text = '这张单还需要前一段交接完成。';
      action = 'resolve-prerequisites';
      label = '去完成前一段交接';
    } else if (key === 'ticket-mismatch' && readFlag(ctx, 'inGame')) {
      text = '这局先停在这里，这份工作记录需要重新核对。';
      action = 'return';
      label = '回折光港核对';
    } else if (key === 'storage-failed' && readFlag(ctx, 'writePending')) {
      text = '这笔记录还没写进册子，先别重复操作，等会儿再试。';
    } else if (key === 'network-offline' && readFlag(ctx, 'inGame')) {
      text = '这局先留在本机，等连上港口再接着试。';
    } else if (key === 'refresh' && readFlag(ctx, 'hasCachedLetter')) {
      text = '这封信先留着，刷新页面后再回港口看。';
    } else if (key === 'unknown' && readFlag(ctx, 'inGame')) {
      text = '港口那边卡了一下，先回游戏，稍后再来。';
      action = 'return';
      label = '回到游戏';
    }

    return {
      text: text,
      recovery: { action: action, label: label },
      code: key
    };
  }

  return Object.freeze({ explain: explain });
});
