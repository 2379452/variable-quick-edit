/**
 * 变量速改 · 数据层
 *
 * 设计目标：
 * - 优先走「酒馆助手」(JS-Slash-Runner) 的变量接口，保证和它的变量管理器读写同一份数据；
 * - 没有酒馆助手时退回 SillyTavern 原生对象，至少让聊天变量可编辑；
 * - 楼层变量支持任意 swipe（酒馆助手原生接口只能写当前 swipe，所以非当前 swipe 走 setChatMessages）。
 */

export const EXT_ID = 'variable-quick-edit';
export const VERSION = '0.6.2';

const hasWindow = typeof window !== 'undefined';

/* ------------------------------------------------------------------ */
/* 基础工具                                                           */
/* ------------------------------------------------------------------ */

export function clone(value) {
  if (value === undefined) return undefined;
  try {
    if (typeof structuredClone === 'function') return structuredClone(value);
  } catch {
    /* fallthrough */
  }
  try {
    return JSON.parse(JSON.stringify(value));
  } catch {
    return value;
  }
}

export function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function isContainer(value) {
  return Array.isArray(value) || isPlainObject(value);
}

export function typeOf(value) {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  return typeof value;
}

export function typeLabel(type) {
  return (
    {
      string: '文本',
      number: '数字',
      boolean: '布尔',
      null: '空值',
      array: '数组',
      object: '对象',
    }[type] || '值'
  );
}

export function typeGlyph(type) {
  return (
    {
      string: 'S',
      number: '#',
      boolean: '◐',
      null: '∅',
      array: '[]',
      object: '{}',
    }[type] || '?'
  );
}

export function entriesOf(value) {
  if (Array.isArray(value)) return value.map((item, index) => [index, item]);
  if (isPlainObject(value)) return Object.entries(value);
  return [];
}

export function getRootCount(value) {
  return entriesOf(value).length;
}

export function pathKey(path) {
  return JSON.stringify(path);
}

export function pathToText(path) {
  return (path || []).map(String).join('.');
}

/**
 * 把 "stat_data.主角.生命值" / "a.b[0].c" 解析成路径数组。
 * 变量名里带点的情况无法用这个语法表达，只能从树里点。
 */
export function parsePathText(input) {
  const text = String(input ?? '').trim();
  if (!text) return [];
  const parts = [];
  const re = /([^.[\]]+)|\[(\d+)\]/g;
  let match;
  while ((match = re.exec(text))) {
    if (match[1] !== undefined) parts.push(match[1].trim());
    else parts.push(Number(match[2]));
  }
  return parts.filter(part => part !== '');
}

/**
 * 修复抽屉专用的可编辑路径格式。
 *
 * 与 pathToText 的区别：
 * - 数组下标写成 [0]，不会退化成字符串 "0"；
 * - 键里带点、引号、括号时写成 ["a.b"]，避免按点硬拆；
 * - 空路径返回空字符串。
 */
export function pathToEditableText(path) {
  let text = '';
  for (const segment of path || []) {
    if (typeof segment === 'number') {
      text += `[${segment}]`;
      continue;
    }
    const value = String(segment);
    if (/^[^.[\]"']+$/.test(value)) {
      text += text ? `.${value}` : value;
    } else {
      text += `[${JSON.stringify(value)}]`;
    }
  }
  return text;
}

/**
 * 解析可编辑路径：a.b、a[0]、a["带.点的键"]、/a/b（JSON Pointer）。
 * 解析失败会抛错，避免把带点的键悄悄拆错。
 */
export function parseEditablePath(input) {
  const text = String(input ?? '').trim();
  if (!text) return [];

  if (text.startsWith('/')) {
    return text
      .split('/')
      .slice(1)
      .filter(segment => segment !== '')
      .map(segment => segment.replace(/~1/g, '/').replace(/~0/g, '~'));
  }

  const parts = [];
  let buffer = '';
  let index = 0;
  const flush = () => {
    if (buffer !== '') {
      parts.push(buffer);
      buffer = '';
    }
  };

  while (index < text.length) {
    const char = text[index];
    if (char === '.') {
      flush();
      index += 1;
      continue;
    }
    if (char === '[') {
      flush();
      let end = index + 1;
      let quote = null;
      let escaped = false;
      for (; end < text.length; end += 1) {
        const current = text[end];
        if (quote) {
          if (escaped) escaped = false;
          else if (current === '\\') escaped = true;
          else if (current === quote) quote = null;
          continue;
        }
        if (current === '"' || current === "'") {
          quote = current;
          continue;
        }
        if (current === ']') break;
      }
      if (end >= text.length) throw new Error('路径里的 [ 没有闭合');
      const inner = text.slice(index + 1, end).trim();
      if (/^\d+$/.test(inner)) {
        parts.push(Number(inner));
      } else if (inner.startsWith('"') || inner.startsWith("'")) {
        const activeQuote = inner[0];
        if (inner[inner.length - 1] !== activeQuote) throw new Error('路径里的引号没有闭合');
        if (activeQuote === '"') {
          try {
            parts.push(JSON.parse(inner));
          } catch {
            throw new Error('路径里的引号没有闭合');
          }
        } else {
          parts.push(inner.slice(1, -1).replace(/\\'/g, "'").replace(/\\\\/g, '\\'));
        }
      } else if (inner !== '') {
        parts.push(inner);
      } else {
        throw new Error('路径里的 [] 不能为空');
      }
      index = end + 1;
      continue;
    }
    buffer += char;
    index += 1;
  }
  flush();
  return parts;
}

export function isPathPrefix(prefix, path) {
  if (!Array.isArray(prefix) || !Array.isArray(path) || prefix.length > path.length) {
    return false;
  }
  return prefix.every((segment, index) => String(segment) === String(path[index]));
}

/**
 * 移动前检查：目标中间层必须是容器、目标不能已存在、不能移进自己内部。
 * 返回 null 表示可以移动，否则返回给用户看的原因。
 */
export function validatePathMove(root, from, to) {
  if (!Array.isArray(from) || !Array.isArray(to) || from.length === 0 || to.length === 0) {
    return '路径不能为空';
  }
  if (isPathPrefix(from, to) && isPathPrefix(to, from)) return '目标路径和当前路径相同';
  if (getAtPath(root, from) === undefined) return '源变量已经不存在了';
  if (isPathPrefix(from, to)) return '不能把变量移动到它自己内部';

  for (let index = 1; index < to.length; index += 1) {
    const prefix = to.slice(0, index);
    const existing = getAtPath(root, prefix);
    if (existing !== undefined && !isContainer(existing)) {
      return `目标路径的「${prefix.map(String).join(' › ')}」不是对象/数组，继续会覆盖它`;
    }
  }
  if (getAtPath(root, to) !== undefined) return '目标路径已经存在';
  return null;
}

export function safeNumberFromString(text) {
  const value = String(text ?? '').trim();
  if (!/^-?(0|[1-9]\d*)(\.\d+)?$/.test(value)) {
    return { ok: false, reason: '不是纯数字' };
  }
  if (/^-?0\d/.test(value)) {
    return { ok: false, reason: '前导零可能是有意义的编号' };
  }
  if (value.replace(/[-.]/g, '').length > 15) {
    return { ok: false, reason: '超过安全精度范围' };
  }
  const number = Number(value);
  if (!Number.isFinite(number)) {
    return { ok: false, reason: '不是有限数字' };
  }
  return { ok: true, value: number };
}

function hasOwn(object, key) {
  return Object.prototype.hasOwnProperty.call(object, key);
}

/** 防止 __proto__ 之类的键污染原型。 */
function safeSet(object, key, value) {
  if (key === '__proto__' || key === 'constructor' || key === 'prototype') {
    Object.defineProperty(object, key, {
      value,
      writable: true,
      enumerable: true,
      configurable: true,
    });
    return;
  }
  object[key] = value;
}

export function getAtPath(root, path) {
  let current = root;
  for (const key of path || []) {
    if (current === null || current === undefined) return undefined;
    if (!hasOwn(Object(current), key)) return undefined;
    current = current[key];
  }
  return current;
}

export function setAtPath(root, path, value) {
  if (!path || path.length === 0) return value;
  let current = root;
  for (let index = 0; index < path.length - 1; index += 1) {
    const key = path[index];
    if (!isContainer(current[key])) {
      const nextKey = path[index + 1];
      safeSet(current, key, typeof nextKey === 'number' ? [] : {});
    }
    current = current[key];
  }
  safeSet(current, path[path.length - 1], value);
  return root;
}

export function deleteAtPath(root, path) {
  if (!path || path.length === 0) return false;
  const parent = getAtPath(root, path.slice(0, -1));
  if (!isContainer(parent)) return false;
  const key = path[path.length - 1];
  if (Array.isArray(parent)) {
    const index = Number(key);
    if (!Number.isInteger(index) || index < 0 || index >= parent.length) return false;
    parent.splice(index, 1);
    return true;
  }
  if (!hasOwn(parent, key)) return false;
  delete parent[key];
  return true;
}

export function jsonEqual(a, b) {
  if (a === b) return true;
  if (typeof a !== typeof b) return false;
  if (a === null || b === null) return false;
  if (typeof a !== 'object') return false;
  try {
    return JSON.stringify(a) === JSON.stringify(b);
  } catch {
    return false;
  }
}

export function safeStringify(value) {
  try {
    const text = JSON.stringify(value);
    return text === undefined ? 'null' : text;
  } catch {
    return '';
  }
}

export function previewOf(value) {
  const type = typeOf(value);
  if (type === 'string') {
    const text = String(value).replace(/\r?\n/g, ' ⏎ ').replace(/\s+/g, ' ').trim();
    if (!text) return '""';
    return text.length > 72 ? `${text.slice(0, 72)}…` : text;
  }
  if (type === 'array') return `[${value.length}]`;
  if (type === 'object') return `{${Object.keys(value).length}}`;
  if (type === 'null') return 'null';
  return String(value);
}

/* ------------------------------------------------------------------ */
/* 酒馆 / 酒馆助手                                                     */
/* ------------------------------------------------------------------ */

export function getTavernHelper() {
  return hasWindow ? window.TavernHelper : undefined;
}

function getContext() {
  try {
    if (!hasWindow) return {};
    const st = window.SillyTavern;
    if (st && typeof st.getContext === 'function') return st.getContext() || {};
  } catch (error) {
    console.warn('[变量速改] 读取 SillyTavern 上下文失败', error);
  }
  return {};
}

export function getChatArray() {
  const fromContext = getContext().chat;
  if (Array.isArray(fromContext)) return fromContext;
  if (hasWindow && Array.isArray(window.chat)) return window.chat;
  return [];
}

export function getChatMetadata() {
  const context = getContext();
  if (context.chatMetadata && typeof context.chatMetadata === 'object') return context.chatMetadata;
  if (hasWindow && window.chat_metadata && typeof window.chat_metadata === 'object') return window.chat_metadata;
  return {};
}

export function getChatId() {
  const context = getContext();
  const metadata = getChatMetadata();
  return String(
    context.chatId ??
      context.chatMetadata?.chat_id ??
      metadata?.chat_id ??
      metadata?.integrity ??
      'no-chat',
  );
}

export function hasOpenChat() {
  const context = getContext();
  if (context.chatId) return true;
  if (context.characterId !== undefined && context.characterId !== null) return true;
  if (hasWindow && window.this_chid !== undefined && window.this_chid !== null) return true;
  return getChatArray().length > 0;
}

export function normalizeMessageId(messageId, chat = getChatArray()) {
  const id = Number(messageId);
  if (!Number.isFinite(id)) return -1;
  return id < 0 ? chat.length + id : id;
}

export function getMessage(messageId) {
  const id = normalizeMessageId(messageId);
  return id >= 0 ? getChatArray()[id] : undefined;
}

export function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

function normalizeSwipeValue(value) {
  return isContainer(value) ? value : {};
}

/**
 * 酒馆里的 variables 可能是：
 * - [{...}, {...}] 正常数组；
 * - {"0": {...}} 旧版/提示词模板兼容格式；
 * - {...} 单 swipe 的普通对象。
 */
export function normalizeSwipesData(message) {
  const raw = message?.variables;
  const swipeCount = Array.isArray(message?.swipes) ? message.swipes.length : 0;
  const rawArrayLength = Array.isArray(raw) ? raw.length : 0;
  let count = Math.max(1, swipeCount, rawArrayLength);

  if (Array.isArray(raw)) {
    return Array.from({ length: count }, (_, index) => normalizeSwipeValue(raw[index]));
  }

  if (isPlainObject(raw)) {
    const keys = Object.keys(raw);
    const numericKeys = keys.filter(key => /^\d+$/.test(key));
    if (keys.length > 0 && numericKeys.length === keys.length) {
      count = Math.max(count, ...numericKeys.map(key => Number(key) + 1));
      return Array.from({ length: count }, (_, index) => normalizeSwipeValue(raw[index]));
    }
    if (count <= 1) return [raw];
    return Array.from({ length: count }, (_, index) => normalizeSwipeValue(raw[index]));
  }

  return Array.from({ length: count }, () => ({}));
}

export function getSwipeInfo(messageId) {
  const message = getMessage(messageId);
  if (!message) return { count: 0, current: 0 };
  const count = normalizeSwipesData(message).length;
  const rawCurrent = Number.isInteger(message.swipe_id) ? message.swipe_id : 0;
  return { count, current: clamp(rawCurrent, 0, Math.max(0, count - 1)) };
}

export function readChatVariables() {
  const helper = getTavernHelper();
  if (helper && typeof helper.getVariables === 'function') {
    try {
      const value = helper.getVariables({ type: 'chat' });
      return isContainer(value) ? clone(value) : {};
    } catch (error) {
      console.warn('[变量速改] 酒馆助手读取聊天变量失败，改用原生对象', error);
    }
  }
  const metadata = getChatMetadata();
  return isContainer(metadata?.variables) ? clone(metadata.variables) : {};
}

export function writeChatVariables(data) {
  const helper = getTavernHelper();
  if (helper && typeof helper.replaceVariables === 'function') {
    helper.replaceVariables(clone(data), { type: 'chat' });
    return;
  }

  const metadata = getChatMetadata();
  if (!metadata || typeof metadata !== 'object') {
    throw new Error('找不到当前聊天的变量容器');
  }
  metadata.variables = clone(data);

  const context = getContext();
  const save =
    context.saveMetadataDebounced ||
    context.saveMetadata ||
    (hasWindow ? window.saveMetadataDebounced || window.saveMetadata : undefined);
  if (typeof save !== 'function') {
    throw new Error('当前酒馆没有提供聊天变量保存接口');
  }
  return save();
}

/* ------------------------------------------------------------------ */
/* 角色变量                                                           */
/* ------------------------------------------------------------------ */

export function getCharacterInfo() {
  const context = getContext();
  const rawId = context.characterId ?? (hasWindow ? window.this_chid : undefined);
  if (rawId === undefined || rawId === null || rawId === '' || rawId === -1) return null;

  const list = context.characters || (hasWindow ? window.characters : undefined);
  const character = Array.isArray(list) ? list[Number(rawId)] : undefined;
  if (!character) return null;

  return {
    id: String(rawId),
    name: character.name || '当前角色',
    avatar: character.avatar || '',
  };
}

export function getCharacterKey(info = getCharacterInfo()) {
  if (!info) return '';
  return info.avatar || `${info.id}:${info.name}`;
}

export function isCharacterWritable() {
  const helper = getTavernHelper();
  return Boolean(helper && typeof helper.replaceVariables === 'function');
}

export function readCharacterVariables() {
  const helper = getTavernHelper();
  if (helper && typeof helper.getVariables === 'function') {
    try {
      const value = helper.getVariables({ type: 'character' });
      return isContainer(value) ? clone(value) : {};
    } catch (error) {
      console.warn('[变量速改] 酒馆助手读取角色变量失败，改用角色卡数据', error);
    }
  }

  const info = getCharacterInfo();
  if (!info) return {};
  const context = getContext();
  const list = context.characters || (hasWindow ? window.characters : undefined);
  const character = Array.isArray(list) ? list[Number(info.id)] : undefined;
  const value = character?.data?.extensions?.tavern_helper?.variables;
  return isContainer(value) ? clone(value) : {};
}

export function writeCharacterVariables(data) {
  const helper = getTavernHelper();
  if (helper && typeof helper.replaceVariables === 'function') {
    helper.replaceVariables(clone(data), { type: 'character' });
    return;
  }
  throw new Error('保存角色变量需要酒馆助手（JS-Slash-Runner）');
}

export function readMessageVariables(messageId, swipeIndex) {
  const message = getMessage(messageId);
  if (!message) return {};
  const list = normalizeSwipesData(message);
  const index = clamp(Number(swipeIndex) || 0, 0, Math.max(0, list.length - 1));
  const value = list[index];
  return isContainer(value) ? clone(value) : {};
}

/**
 * 写楼层变量。
 *
 * 酒馆助手的 replaceVariables 只会写「当前显示」的 swipe，所以：
 * - 当前 swipe：走 replaceVariables（兼容性最好）；
 * - 其他 swipe：走 setChatMessages({ swipes_data })（酒馆助手内部会保存，不刷新界面）。
 */
export function writeMessageVariables(messageId, swipeIndex, data) {
  const id = normalizeMessageId(messageId);
  const message = getChatArray()[id];
  if (!message) throw new Error('要保存的消息楼层不存在');

  const list = normalizeSwipesData(message);
  const index = clamp(Number(swipeIndex) || 0, 0, Math.max(0, list.length - 1));
  list[index] = clone(data);

  const current = Number.isInteger(message.swipe_id) ? message.swipe_id : 0;
  const helper = getTavernHelper();

  if (index === current && helper && typeof helper.replaceVariables === 'function') {
    helper.replaceVariables(clone(data), { type: 'message', message_id: id });
    return;
  }

  if (helper && typeof helper.setChatMessages === 'function') {
    return helper.setChatMessages([{ message_id: id, swipes_data: list }], { refresh: 'none' });
  }

  message.variables = list;
  const context = getContext();
  const save =
    context.saveChat ||
    context.saveChatConditional ||
    (hasWindow ? window.saveChatConditional || window.saveChat : undefined);
  if (typeof save !== 'function') {
    throw new Error('当前酒馆没有提供聊天记录保存接口');
  }
  return save();
}

function previewMessage(text) {
  return String(text ?? '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/\{\{[^}]*\}\}/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 26);
}

function messageHasVariables(message) {
  const raw = message?.variables;
  if (Array.isArray(raw)) {
    return raw.some(item => isContainer(item) && Object.keys(item).length > 0);
  }
  if (isPlainObject(raw)) return Object.keys(raw).length > 0;
  return false;
}

export function listMessages() {
  const chat = getChatArray();
  const messages = [];
  chat.forEach((message, index) => {
    if (!message || message.is_system) return;
    const swipeCount = Math.max(
      1,
      Array.isArray(message.swipes) ? message.swipes.length : 0,
      Array.isArray(message.variables) ? message.variables.length : 0,
    );
    messages.push({
      id: index,
      name: message.name || (message.is_user ? '我' : 'AI'),
      isUser: Boolean(message.is_user),
      swipes: swipeCount,
      preview: previewMessage(message.mes),
      hasVariables: messageHasVariables(message),
    });
  });
  return messages;
}

export function latestMessageId(messages = listMessages()) {
  return messages.length > 0 ? messages[messages.length - 1].id : -1;
}

export function tavernEventTypes() {
  const context = getContext();
  if (context.eventTypes && typeof context.eventTypes === 'object') return context.eventTypes;
  if (hasWindow && window.event_types && typeof window.event_types === 'object') return window.event_types;
  return {};
}

export function onTavernEvent(eventName, handler) {
  if (!eventName) return () => {};
  const context = getContext();
  const eventSource = context.eventSource || (hasWindow ? window.eventSource : undefined);
  if (!eventSource || typeof eventSource.on !== 'function') return () => {};
  try {
    eventSource.on(eventName, handler);
  } catch (error) {
    console.warn('[变量速改] 监听事件失败', eventName, error);
    return () => {};
  }
  return () => {
    try {
      eventSource.off?.(eventName, handler);
    } catch {
      /* ignore */
    }
  };
}

/* ------------------------------------------------------------------ */
/* 本地小存储                                                          */
/* ------------------------------------------------------------------ */

export function storageGet(key, fallback) {
  try {
    const raw = localStorage.getItem(`vqe:${key}`);
    return raw === null ? fallback : JSON.parse(raw);
  } catch {
    return fallback;
  }
}

export function storageSet(key, value) {
  try {
    localStorage.setItem(`vqe:${key}`, JSON.stringify(value));
  } catch {
    /* ignore */
  }
}

export function storageRemove(key) {
  try {
    localStorage.removeItem(`vqe:${key}`);
  } catch {
    /* ignore */
  }
}

/* ------------------------------------------------------------------ */
/* 搜索                                                               */
/* ------------------------------------------------------------------ */

/**
 * 在变量树里搜索键名、路径和原始值。
 * @returns {{items: Array<{path:any[],value:any,exact?:boolean}>, truncated: boolean}}
 */
export function collectMatches(root, query, limit = 300) {
  const text = String(query ?? '').trim();
  if (!text) return { items: [], truncated: false };

  const lower = text.toLowerCase();
  const pathQuery = lower.replace(/\s*[›>\/]\s*/g, '.').replace(/\s+/g, '');
  const looksLikePath = /[.[\]]/.test(text);
  const items = [];
  const seen = new Set();
  let truncated = false;

  const push = (path, value, exact = false) => {
    const key = pathKey(path);
    if (seen.has(key)) return;
    seen.add(key);
    items.push({ path, value, exact });
  };

  if (looksLikePath) {
    const exactPath = parsePathText(text);
    const exactValue = getAtPath(root, exactPath);
    if (exactValue !== undefined) push(exactPath, exactValue, true);
  }

  let visited = 0;
  const walk = (node, path, depth) => {
    if (truncated || depth > 40) return;
    for (const [key, value] of entriesOf(node)) {
      visited += 1;
      if (visited > 30000) {
        truncated = true;
        return;
      }
      if (items.length >= limit) {
        truncated = true;
        return;
      }

      const currentPath = [...path, key];
      const keyText = String(key);
      const pathText = pathToText(currentPath).toLowerCase();
      const keyHit = keyText.toLowerCase().includes(lower) || (looksLikePath && pathText.includes(pathQuery));

      if (keyHit) push(currentPath, value);

      const type = typeOf(value);
      if (type === 'object' || type === 'array') {
        walk(value, currentPath, depth + 1);
      } else if (type !== 'null' && String(value).toLowerCase().includes(lower)) {
        push(currentPath, value);
      }
    }
  };

  walk(root, [], 0);
  return { items, truncated };
}

/* ------------------------------------------------------------------ */
/* 差异对比（变量监控）                                                 */
/* ------------------------------------------------------------------ */

/**
 * 对比两份变量，输出发生变化的叶子路径。
 * 数组按下标对比；新增/删除整个对象时只记一条，避免刷屏。
 */
export function diffVariables(previous, next, { maxChanges = 200 } = {}) {
  const changes = [];

  const push = (path, kind, oldValue, newValue) => {
    if (changes.length >= maxChanges) return;
    const change = { path, kind };
    if (kind !== 'added') change.oldValue = clone(oldValue);
    if (kind !== 'removed') change.newValue = clone(newValue);
    if (typeof oldValue === 'number' && typeof newValue === 'number') {
      change.delta = newValue - oldValue;
    }
    changes.push(change);
  };

  const walk = (before, after, path) => {
    if (changes.length >= maxChanges) return;
    if (before === after) return;

    if (isContainer(before) && isContainer(after) && Array.isArray(before) === Array.isArray(after)) {
      const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
      for (const key of keys) {
        if (changes.length >= maxChanges) return;
        const inBefore = hasOwn(before, key);
        const inAfter = hasOwn(after, key);
        const currentPath = [...path, Array.isArray(before) ? Number(key) : key];
        if (!inBefore && inAfter) push(currentPath, 'added', undefined, after[key]);
        else if (inBefore && !inAfter) push(currentPath, 'removed', before[key], undefined);
        else walk(before[key], after[key], currentPath);
      }
      return;
    }

    if (before === undefined) push(path, 'added', undefined, after);
    else if (after === undefined) push(path, 'removed', before, undefined);
    else push(path, 'changed', before, after);
  };

  walk(previous, next, []);
  return changes;
}

/* ------------------------------------------------------------------ */
/* 编辑状态 / 自动保存 / 撤销                                           */
/* ------------------------------------------------------------------ */

const MAX_HISTORY = 25;

export class VariableStore {
  constructor({ onChange = () => {}, onStatus = () => {} } = {}) {
    this.onChange = onChange;
    this.onStatus = onStatus;

    this.scope = 'chat';
    this.chatId = getChatId();
    this.messageId = null;
    this.swipeIndex = 0;
    this.characterKey = '';

    this.data = {};
    this.baseline = safeStringify(this.data);
    this.writeContext = null;

    this.dirty = false;
    this.forceSave = false;
    this.pending = null;
    this.undoStack = [];
    this.redoStack = [];

    this.timer = null;
    this.savePromise = null;
    this.status = { state: 'idle', at: null, error: null };
  }

  get key() {
    return `${this.scope}:${this.messageId ?? ''}:${this.swipeIndex}`;
  }

  get isDirty() {
    return this.dirty;
  }

  get isSaving() {
    return Boolean(this.savePromise);
  }

  setStatus(state, error = null) {
    this.status = {
      state,
      error,
      at: state === 'saved' || state === 'synced' ? Date.now() : this.status.at,
    };
    this.onStatus(this.status);
  }

  async load(scope, { messageId = null, swipeIndex = 0 } = {}) {
    await this.flush();

    this.chatId = getChatId();
    this.scope = ['chat', 'message', 'character'].includes(scope) ? scope : 'chat';
    this.messageId = this.scope === 'message' ? Number(messageId) : null;
    this.swipeIndex = this.scope === 'message' ? Number(swipeIndex) || 0 : 0;
    this.characterKey = this.scope === 'character' ? getCharacterKey(getCharacterInfo()) : '';

    let data = {};
    if (this.scope === 'message') {
      const info = getSwipeInfo(this.messageId);
      this.swipeIndex = clamp(this.swipeIndex, 0, Math.max(0, info.count - 1));
      data = readMessageVariables(this.messageId, this.swipeIndex);
    } else if (this.scope === 'character') {
      data = readCharacterVariables();
    } else {
      data = readChatVariables();
    }
    if (!isContainer(data)) data = {};

    this.data = clone(data);
    this.baseline = safeStringify(this.data);
    this.writeContext = {
      scope: this.scope,
      messageId: this.messageId,
      swipeIndex: this.swipeIndex,
      chatId: this.chatId,
      characterKey: this.characterKey,
    };

    this.dirty = false;
    this.forceSave = false;
    this.pending = null;
    this.undoStack = [];
    this.redoStack = [];
    this.clearTimer();
    this.setStatus('idle');
    this.onChange({ reason: 'load' });
  }

  beginEdit(label) {
    if (this.pending) return;
    this.pending = { label, data: clone(this.data) };
  }

  endEdit() {
    this.pending = null;
  }

  commitPending() {
    if (!this.pending) return;
    const pending = this.pending;
    this.pending = null;
    this.undoStack.push(pending);
    if (this.undoStack.length > MAX_HISTORY) this.undoStack.shift();
    this.redoStack = [];
  }

  setValue(path, value) {
    if (!path || path.length === 0) {
      this.replaceAll(value, { label: '替换根变量' });
      return;
    }
    const current = getAtPath(this.data, path);
    if (jsonEqual(current, value)) return;
    this.commitPending();
    setAtPath(this.data, path, value);
    this.markDirty('value', path);
  }

  replaceNode(path, value) {
    if (!path || path.length === 0) {
      this.replaceAll(value, { label: '整体替换' });
      return;
    }
    const current = getAtPath(this.data, path);
    if (jsonEqual(current, value)) return;

    if (this.pending) {
      this.commitPending();
    } else {
      this.undoStack.push({ label: `替换 ${path[path.length - 1]}`, data: clone(this.data) });
      if (this.undoStack.length > MAX_HISTORY) this.undoStack.shift();
      this.redoStack = [];
    }
    setAtPath(this.data, path, value);
    this.markDirty('structure', path);
  }

  replaceAll(data, { force = false, label = '整体替换' } = {}) {
    if (!isContainer(data)) throw new Error('变量根必须是对象或数组');
    if (!force && jsonEqual(this.data, data)) return;

    const before = clone(this.data);
    this.pending = null;
    this.data = clone(data);
    this.undoStack.push({ label, data: before });
    if (this.undoStack.length > MAX_HISTORY) this.undoStack.shift();
    this.redoStack = [];
    if (force) this.forceSave = true;
    this.markDirty('structure');
  }

  transaction(label, mutator) {
    this.pending = null;
    const before = clone(this.data);
    mutator(this.data);
    this.undoStack.push({ label, data: before });
    if (this.undoStack.length > MAX_HISTORY) this.undoStack.shift();
    this.redoStack = [];
    this.markDirty('structure');
  }

  addChild(parentPath, key, value) {
    const parent = getAtPath(this.data, parentPath);
    if (!isContainer(parent)) throw new Error('父级不是对象或数组');

    let finalKey;
    if (Array.isArray(parent)) {
      finalKey = parent.length;
    } else {
      finalKey = String(key ?? '').trim();
      if (!finalKey) throw new Error('变量名不能为空');
      if (hasOwn(parent, finalKey)) throw new Error(`变量「${finalKey}」已经存在`);
    }

    this.transaction(`新建 ${finalKey}`, data => {
      const target = getAtPath(data, parentPath);
      if (Array.isArray(target)) target.push(clone(value));
      else safeSet(target, finalKey, clone(value));
    });
    return [...parentPath, finalKey];
  }

  rename(path, nextKey) {
    if (!path || path.length === 0) throw new Error('根变量不能重命名');
    const parent = getAtPath(this.data, path.slice(0, -1));
    if (!isPlainObject(parent)) throw new Error('只有对象里的键可以重命名');

    const oldKey = path[path.length - 1];
    const finalKey = String(nextKey ?? '').trim();
    if (!finalKey) throw new Error('变量名不能为空');
    if (finalKey === oldKey) return path;
    if (hasOwn(parent, finalKey)) throw new Error(`变量「${finalKey}」已经存在`);

    this.transaction(`重命名 ${oldKey}`, data => {
      const target = getAtPath(data, path.slice(0, -1));
      const entries = Object.entries(target);
      for (const key of Object.keys(target)) delete target[key];
      for (const [key, item] of entries) {
        safeSet(target, key === oldKey ? finalKey : key, item);
      }
    });
    return [...path.slice(0, -1), finalKey];
  }

  movePath(fromPath, toPath) {
    if (!fromPath || fromPath.length === 0) throw new Error('不能移动根变量');
    if (!toPath || toPath.length === 0) throw new Error('目标路径不能为空');
    if (pathKey(fromPath) === pathKey(toPath)) return toPath;

    if (
      toPath.length > fromPath.length &&
      fromPath.every((key, index) => key === toPath[index])
    ) {
      throw new Error('不能把变量移动到它自己的子级');
    }
    if (getAtPath(this.data, fromPath) === undefined) throw new Error('原变量不存在');
    if (getAtPath(this.data, toPath) !== undefined) throw new Error('目标路径已经存在');

    const label = `移动 ${fromPath[fromPath.length - 1]}`;
    this.transaction(label, data => {
      const value = getAtPath(data, fromPath);
      deleteAtPath(data, fromPath);
      setAtPath(data, toPath, value);
    });
    return toPath;
  }

  remove(path) {
    if (!path || path.length === 0) throw new Error('不能删除根变量');
    const parent = getAtPath(this.data, path.slice(0, -1));
    if (!isContainer(parent)) throw new Error('找不到要删除的变量');
    const key = path[path.length - 1];
    const label = `删除 ${key}`;

    this.transaction(label, data => {
      const target = getAtPath(data, path.slice(0, -1));
      if (Array.isArray(target)) target.splice(Number(key), 1);
      else delete target[key];
    });
    return label;
  }

  async undo() {
    await this.flush();
    if (this.undoStack.length === 0) return null;
    const item = this.undoStack.pop();
    this.redoStack.push({ label: item.label, data: clone(this.data) });
    this.data = clone(item.data);
    this.pending = null;
    this.markDirty('undo', null, { immediate: true });
    return item.label;
  }

  async redo() {
    await this.flush();
    if (this.redoStack.length === 0) return null;
    const item = this.redoStack.pop();
    this.undoStack.push({ label: item.label, data: clone(this.data) });
    this.data = clone(item.data);
    this.pending = null;
    this.markDirty('redo', null, { immediate: true });
    return item.label;
  }

  getHistoryState() {
    return {
      canUndo: this.undoStack.length > 0,
      canRedo: this.redoStack.length > 0,
      undoLabel: this.undoStack.length ? this.undoStack[this.undoStack.length - 1].label : '',
      redoLabel: this.redoStack.length ? this.redoStack[this.redoStack.length - 1].label : '',
    };
  }

  initializeEmpty() {
    this.replaceAll({}, { force: true, label: '新建空变量' });
  }

  reloadFromExternal(data) {
    this.data = clone(isContainer(data) ? data : {});
    this.baseline = safeStringify(this.data);
    this.dirty = false;
    this.forceSave = false;
    this.pending = null;
    this.undoStack = [];
    this.redoStack = [];
    this.setStatus('synced');
    this.onChange({ reason: 'external' });
  }

  markDirty(reason, path = null, { immediate = false } = {}) {
    this.dirty = true;
    this.onChange({ reason, path });
    this.setStatus('saving');
    this.scheduleSave(immediate ? 0 : 350);
  }

  clearTimer() {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }

  scheduleSave(delay = 350) {
    this.clearTimer();
    this.timer = setTimeout(() => {
      this.timer = null;
      this.saveNow().catch(error => console.error('[变量速改] 保存异常', error));
    }, delay);
  }

  async saveNow() {
    if (this.savePromise) {
      await this.savePromise;
      if (this.dirty) return this.saveNow();
      return;
    }

    if (!this.dirty && !this.forceSave) {
      if (this.status.state === 'saving') this.setStatus('saved');
      return;
    }

    const context = this.writeContext;
    if (!context || getChatId() !== context.chatId) {
      this.dirty = false;
      this.forceSave = false;
      this.setStatus('error', new Error('聊天已切换，本次修改没有保存'));
      return;
    }
    if (
      context.scope === 'character' &&
      context.characterKey &&
      getCharacterKey(getCharacterInfo()) !== context.characterKey
    ) {
      this.dirty = false;
      this.forceSave = false;
      this.setStatus('error', new Error('角色已切换，本次修改没有保存'));
      return;
    }

    const snapshot = safeStringify(this.data);
    if (!this.forceSave && snapshot === this.baseline) {
      this.dirty = false;
      this.setStatus('saved');
      return;
    }

    this.setStatus('saving');
    const payload = clone(this.data);
    const promise = (async () => {
      try {
        if (context.scope === 'message') {
          await writeMessageVariables(context.messageId, context.swipeIndex, payload);
        } else if (context.scope === 'character') {
          await writeCharacterVariables(payload);
        } else {
          await writeChatVariables(payload);
        }
        this.baseline = snapshot;
        this.forceSave = false;
        this.dirty = safeStringify(this.data) !== snapshot;
        this.setStatus(this.dirty ? 'saving' : 'saved');
      } catch (error) {
        console.error('[变量速改] 保存失败', error);
        this.setStatus('error', error);
      }
    })();

    this.savePromise = promise;
    await promise;
    this.savePromise = null;

    if (this.dirty && this.status.state !== 'error') this.scheduleSave(200);
  }

  async flush() {
    this.clearTimer();
    if (this.savePromise) await this.savePromise;
    if (this.dirty && this.status.state !== 'error') await this.saveNow();
  }

  /** 聊天切换等场景：宁可丢弃，也不要写到新聊天里。 */
  abortPending() {
    this.clearTimer();
    this.dirty = false;
    this.forceSave = false;
    this.pending = null;
    this.writeContext = null;
  }

  async retry() {
    this.forceSave = true;
    this.dirty = true;
    await this.saveNow();
  }
}

