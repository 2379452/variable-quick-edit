/**
 * 变量速改 · 变量监控
 *
 * 只监控当前聊天的「楼层变量」：
 * - 后台轮询与酒馆消息事件触发时，监控最新有效楼层变量及当前正在查看的历史楼层；
 * - 新增楼层或切换 Swipe 时，直接与上一有效楼层对比 diff，不再仅设基线跳过；
 * - 变更记录只保留最近 3 个聊天楼层，按 chatId 连同已记录楼层键与最近快照持久化到 localStorage，跨刷新保留。
 */

import {
  diffVariables,
  getChatId,
  getSwipeInfo,
  hasOpenChat,
  isContainer,
  getChatArray,
  getAtPath,
  normalizeSwipesData,
  onTavernEvent,
  readMessageVariables,
  safeStringify,
  storageGet,
  storageRemove,
  storageSet,
  tavernEventTypes,
} from './core.js';

const POLL_MS = 2200;
const QUICK_POLL_DELAY_MS = 350;
const MAX_ENTRIES = 300;
const KEEP_RECENT_FLOORS = 3;
const MAX_PERSISTED_CHATS = 8;
const MAX_MEMORY_SNAPSHOTS = 16;
const MAX_PERSISTED_SNAPSHOTS = 3;
const MAX_KNOWN_KEYS = 40;
const MONITOR_INDEX_KEY = 'monitor:index';

function chatStorageKey(chatId) {
  return `monitor:chat:${encodeURIComponent(String(chatId || ''))}`;
}

function isRealChatId(chatId) {
  return Boolean(chatId) && chatId !== 'no-chat';
}

function hasVariablesData(data) {
  if (!isContainer(data)) return false;
  return Array.isArray(data) ? data.length > 0 : Object.keys(data).length > 0;
}

function messageKey(messageId, swipeIndex) {
  return `message:${messageId}:${swipeIndex}`;
}

function parseMessageKey(key) {
  const [kind, messageId, swipeIndex] = String(key || '').split(':');
  if (kind !== 'message') return null;
  const id = Number(messageId);
  const swipe = Number(swipeIndex);
  if (!Number.isInteger(id) || id < 0 || !Number.isInteger(swipe) || swipe < 0) return null;
  return { messageId: id, swipeIndex: swipe };
}

function trimRecentFloorEntries(entries, chat = getChatArray()) {
  if (!Array.isArray(entries) || entries.length === 0) return [];
  const recentIds = new Set();
  for (let id = chat.length - 1; id >= 0 && recentIds.size < KEEP_RECENT_FLOORS; id -= 1) {
    if (isMessageFloor(chat[id])) recentIds.add(id);
  }
  if (recentIds.size === 0) return [];
  const kept = entries.filter(
    entry => entry && entry.scope === 'message' && recentIds.has(entry.messageId),
  );
  if (kept.length > MAX_ENTRIES) return kept.slice(kept.length - MAX_ENTRIES);
  return kept;
}

function mergeEntries(current, additions, chat = getChatArray()) {
  const entries = trimRecentFloorEntries([...current, ...additions], chat);
  const keptIds = new Set(entries.map(entry => entry.id));
  let added = 0;
  for (const entry of additions) {
    if (entry && keptIds.has(entry.id)) added += 1;
  }
  return { entries, added };
}

function isMessageFloor(message) {
  return message && !message.is_system;
}

// 记录仅保留最近三层，但作为对比基线的有效变量可能在更早的楼层。
function findLatestVariableFloor(chat = getChatArray(), before = chat.length) {
  for (let id = before - 1; id >= 0; id -= 1) {
    if (!isMessageFloor(chat[id])) continue;
    const info = getSwipeInfo(id);
    const data = readMessageVariables(id, info.current);
    if (hasVariablesData(data)) {
      return {
        messageId: id,
        swipeIndex: info.current,
        key: messageKey(id, info.current),
        data,
      };
    }
  }
  return null;
}

function sanitizePersistedEntries(rawEntries, chatId) {
  if (!Array.isArray(rawEntries)) return [];
  const entries = [];
  for (const item of rawEntries) {
    if (!item || typeof item !== 'object') continue;
    if (item.scope !== 'message') continue;
    if (!Array.isArray(item.path) || typeof item.kind !== 'string') continue;
    if (!Number.isInteger(item.messageId) || item.messageId < 0) continue;

    const entry = {
      id: Number.isFinite(Number(item.id)) ? Number(item.id) : entries.length + 1,
      at: Number.isFinite(Number(item.at)) ? Number(item.at) : Date.now(),
      chatId: String(item.chatId || chatId),
      scope: 'message',
      messageId: item.messageId,
      swipeIndex: Number.isInteger(item.swipeIndex) && item.swipeIndex >= 0 ? item.swipeIndex : 0,
      characterKey: '',
      characterName: '',
      manual: Boolean(item.manual),
      path: item.path.slice(),
      kind: item.kind,
    };
    if (item.kind !== 'added') entry.oldValue = item.oldValue;
    if (item.kind !== 'removed') entry.newValue = item.newValue;
    if (typeof item.delta === 'number') entry.delta = item.delta;
    entries.push(entry);
  }
  if (entries.length > MAX_ENTRIES) {
    return entries.slice(entries.length - MAX_ENTRIES);
  }
  return entries;
}

// MagVarUpdate src/variable_def.ts. The shared event bus exists even when
// Mvu is loaded later. Never await our import or edits inside MVU's emit().
function bindMvuDiagnostics(monitor) {
  const runs = new WeakMap();
  const records = monitor.mvuRepairs;
  let sequence = 0;
  let generation = 0;
  const reset = () => {
    generation++;
    records.clear();
  };
  const listen = (name, fn) => monitor.unsubs.push(onTavernEvent(name, fn));
  monitor.unsubs.push(reset);
  listen(tavernEventTypes().CHAT_CHANGED, reset);

  function begin(variables) {
    if (!isContainer(variables)) return;
    const run = { chatId: getChatId(), generation, sequence: ++sequence };
    runs.set(variables, run);
    return run;
  }
  listen('mag_variable_update_started', variables => { begin(variables); });
  listen('mag_command_parsed', (variables, commands) => {
    const run = runs.get(variables) ?? begin(variables);
    if (!run || !Array.isArray(commands)) return;
    run.commands = new Map();
    for (const cmd of commands) {
      if (cmd?.type !== 'set' || typeof cmd.full_match !== 'string') continue;
      const path = cmd.args?.[0];
      if (typeof path !== 'string') continue;
      const key = path.replace(/^(['"])(.*)\1$/, '$2');
      run.commands.set(key, run.commands.has(key) ? null : cmd.full_match);
    }
  });
  listen('mag_variable_update_ended', (variables, previous) => {
    const run = runs.get(variables) ?? begin(variables);
    if (!run || run.ended || !isRealChatId(run.chatId)) return;
    run.ended = true;
    run.previous = previous?.stat_data;
    run.schema = previous?.schema;
    // Some flows (including parseMessage trials) never give a floor. Only
    // accept the last swipe if the exact updated object was actually stored.
    setTimeout(() => {
      if (run.targeted || run.generation !== generation) return;
      const chat = getChatArray();
      const message = chat.at(-1);
      const swipe = message?.swipe_id ?? 0;
      if (isContainer(variables.stat_data) && normalizeSwipesData(message)[swipe]?.stat_data === variables.stat_data) {
        schedule(run, variables, chat.length - 1, swipe);
      }
    }, 0);
  });
  listen('mag_before_message_update', context => {
    const run = runs.get(context?.variables);
    if (!run?.ended || run.targeted) return;
    schedule(run, context.variables, context.message_id, context.swipe_id);
  });

  function schedule(run, variables, id, swipe) {
    if (run.generation !== generation || run.chatId !== getChatId()) return;
    if (!Number.isInteger(id) || id < 0 || !Number.isInteger(swipe) || swipe < 0) return;
    const message = getChatArray()[id];
    if (!message || message.is_system || (message.swipe_id ?? 0) !== swipe) return;
    run.targeted = true;
    const key = JSON.stringify([run.chatId, id, swipe]);
    if (records.get(key)?.sequence > run.sequence) return;
    const record = { message, sequence: run.sequence, chatId: run.chatId, messageId: id, swipeIndex: swipe, scope: 'message' };
    records.delete(key);
    records.set(key, record);
    if (records.size > KEEP_RECENT_FLOORS) records.delete(records.keys().next().value);

    // BEFORE_MESSAGE_UPDATE follows schema processing but precedes persistence.
    // Yield to the writer. Consumers also check the live swipe before use.
    setTimeout(() => diagnose().catch(error => console.warn('[变量速改] MVU 诊断失败', error)), 0);
    async function diagnose() {
      const { detectVariableIssues } = await import('./repair.js');
      if (records.get(key) !== record || !isCurrentMvuFloor(record)) return;
      const stat = variables.stat_data;
      if (!isContainer(stat)) return;
      if (run.schema?.type !== 'object') run.schema = variables.schema;
      record.recheck = makeRecheck(record, run, detectVariableIssues);
      record.recheck(stat);
      if (record.text && monitor.isCurrentMvuRepair(record)) monitor.emit('diagnostics');
    }
  }
}

function makeRecheck(record, run, detectVariableIssues) {
  const { messageId: id, swipeIndex: swipe } = record;
  return stat => {
    const data = { stat_data: stat };
    const changes = isContainer(run.previous)
      ? diffVariables({ stat_data: run.previous }, data)
      : [];
    const entries = changes.map(change => ({ ...change, scope: 'message', messageId: id, swipeIndex: swipe }));
    const label = `MVU · 第 ${id + 1} 楼 · Swipe ${swipe + 1}`;
    const issues = detectVariableIssues(data, { ...record, entries, label, schema: run.schema });
    for (const issue of issues) {
      issue.mvu = true;
      issue.mvuSequence = record.sequence;
      const old = getAtPath(run.previous, issue.path.slice(1));
      const current = getAtPath(data, issue.path);
      if (old !== undefined && safeStringify(current) === safeStringify(issue.value) &&
          safeStringify(old) !== safeStringify(current)) {
        issue.previousValue = old;
      }
      // Report a parsed command only as context, never as proof of failure.
      const parts = issue.path.slice(1);
      if (!parts.length || parts.some(part => /[.\[\]'"]/.test(String(part)))) continue;
      const command = run.commands?.get(parts.join('.'));
      if (command) issue.mvuCommand = command;
    }
    record.text = safeStringify(stat);
    record.issues = issues;
  };
}

function isCurrentMvuFloor(record) {
  return record.chatId === getChatId() && getChatArray()[record.messageId] === record.message &&
    (record.message.swipe_id ?? 0) === record.swipeIndex;
}

export class VariableMonitor {
  constructor({ onChange = () => {}, isManual = null } = {}) {
    this.onChange = onChange;
    this.isManual = isManual || (() => Date.now() - this.lastLocalWriteAt < 5000);

    this.entries = [];
    this.snapshots = new Map();
    this.snapshotTexts = new Map();
    this.knownKeys = [];
    this.chatId = getChatId();
    this.latestKey = null;
    this.activeKey = null;
    this.activeMessage = null;
    this.activeText = '';

    this.mvuRepairs = new Map();
    this.paused = false;
    this.timer = null;
    this.quickPollTimer = null;
    this.unsubs = [];
    this.seq = 0;
    this.lastPollAt = 0;
    this.lastLocalWriteAt = 0;

    this.onVisibility = () => {
      if (!document.hidden) this.poll();
    };
  }

  start() {
    if (this.timer) return;
    this.chatId = getChatId();
    this.syncChatState({ emitReset: false });
    this.timer = window.setInterval(() => this.poll(), POLL_MS);
    document.addEventListener('visibilitychange', this.onVisibility);
    this.bindTavernEvents();
  }

  stop() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    if (this.quickPollTimer) {
      clearTimeout(this.quickPollTimer);
      this.quickPollTimer = null;
    }
    this.unbindTavernEvents();
    document.removeEventListener('visibilitychange', this.onVisibility);
  }

  isCurrentMvuRepair(record) {
    return record.text && isCurrentMvuFloor(record) &&
      safeStringify(normalizeSwipesData(record.message)[record.swipeIndex]?.stat_data) === record.text;
  }

  bindTavernEvents() {
    this.unbindTavernEvents();
    bindMvuDiagnostics(this);
    const types = tavernEventTypes();
    const bind = (name, handler) => {
      const type = types[name];
      if (type) this.unsubs.push(onTavernEvent(type, handler));
    };

    bind('CHAT_CHANGED', () => this.poll());
    for (const eventName of [
      'MESSAGE_RECEIVED',
      'MESSAGE_SENT',
      'GENERATION_ENDED',
      'MESSAGE_SWIPED',
      'MESSAGE_UPDATED',
      'MESSAGE_EDITED',
      'MESSAGE_DELETED',
    ]) {
      bind(eventName, () => this.scheduleQuickPoll());
    }
  }

  unbindTavernEvents() {
    for (const unsubscribe of this.unsubs) {
      try {
        unsubscribe();
      } catch {
        /* ignore */
      }
    }
    this.unsubs = [];
  }

  scheduleQuickPoll() {
    if (this.paused || document.hidden) return;
    this.poll();
    if (this.quickPollTimer) clearTimeout(this.quickPollTimer);
    this.quickPollTimer = window.setTimeout(() => {
      this.quickPollTimer = null;
      this.poll();
    }, QUICK_POLL_DELAY_MS);
  }

  reset() {
    this.chatId = getChatId();
    this.activeKey = null;
    this.activeMessage = null;
    this.activeText = '';
    this.syncChatState({ emitReset: true });
  }

  markKnownKey(key) {
    if (!key) return;
    this.knownKeys = this.knownKeys.filter(item => item !== key);
    this.knownKeys.push(key);
    if (this.knownKeys.length > MAX_KNOWN_KEYS) {
      this.knownKeys.splice(0, this.knownKeys.length - MAX_KNOWN_KEYS);
    }
  }

  setSnapshot(key, data, dataText = safeStringify(data)) {
    if (!key) return;
    if (this.snapshots.has(key)) this.snapshots.delete(key);
    this.snapshots.set(key, data);
    this.snapshotTexts.set(key, dataText);
    this.markKnownKey(key);
    while (this.snapshots.size > MAX_MEMORY_SNAPSHOTS) {
      const oldestKey = this.snapshots.keys().next().value;
      if (oldestKey === this.latestKey || oldestKey === this.activeKey) {
        const preserved = this.snapshots.get(oldestKey);
        this.snapshots.delete(oldestKey);
        this.snapshots.set(oldestKey, preserved);
        if (this.snapshots.size <= 2) break;
        continue;
      }
      this.snapshots.delete(oldestKey);
      this.snapshotTexts.delete(oldestKey);
    }
  }

  loadStateForChat(chatId) {
    if (!isRealChatId(chatId)) {
      return { entries: [], seq: 0, latestKey: null, knownKeys: [], snapshots: {} };
    }
    const saved = storageGet(chatStorageKey(chatId), null);
    if (!saved || typeof saved !== 'object') {
      return { entries: [], seq: 0, latestKey: null, knownKeys: [], snapshots: {} };
    }
    const entries = sanitizePersistedEntries(saved.entries, chatId);
    const maxEntryId = entries.reduce((max, entry) => Math.max(max, entry.id), 0);
    const seq = Math.max(maxEntryId, Number(saved.seq) || 0);
    const latestKey = typeof saved.latestKey === 'string' && parseMessageKey(saved.latestKey)
      ? saved.latestKey
      : null;
    const knownKeys = Array.isArray(saved.knownKeys)
      ? saved.knownKeys.filter(key => typeof key === 'string' && parseMessageKey(key)).slice(-MAX_KNOWN_KEYS)
      : [];
    const snapshots = {};
    if (saved.snapshots && typeof saved.snapshots === 'object' && !Array.isArray(saved.snapshots)) {
      for (const [key, value] of Object.entries(saved.snapshots)) {
        if (parseMessageKey(key) && isContainer(value)) snapshots[key] = value;
      }
    }
    return { entries, seq, latestKey, knownKeys, snapshots };
  }

  persistState() {
    if (!hasOpenChat() || !isRealChatId(this.chatId)) return;
    this.entries = trimRecentFloorEntries(this.entries);

    const index = storageGet(MONITOR_INDEX_KEY, []);
    const nextIndex = Array.isArray(index)
      ? index.filter(id => typeof id === 'string' && isRealChatId(id) && id !== this.chatId)
      : [];
    nextIndex.push(this.chatId);
    while (nextIndex.length > MAX_PERSISTED_CHATS) {
      const evicted = nextIndex.shift();
      if (evicted) storageRemove(chatStorageKey(evicted));
    }
    storageSet(MONITOR_INDEX_KEY, nextIndex);

    const recentSnapshots = {};
    const snapshotEntries = [...this.snapshots.entries()].slice(-MAX_PERSISTED_SNAPSHOTS);
    for (const [snapKey, snapValue] of snapshotEntries) {
      recentSnapshots[snapKey] = snapValue;
    }

    const storageKey = `vqe:${chatStorageKey(this.chatId)}`;
    const tryWrite = (entriesToSave, snapshotsToSave) => {
      try {
        localStorage.setItem(
          storageKey,
          JSON.stringify({
            chatId: this.chatId,
            seq: this.seq,
            latestKey: this.latestKey,
            knownKeys: this.knownKeys,
            entries: entriesToSave,
            snapshots: snapshotsToSave,
          }),
        );
        return true;
      } catch {
        return false;
      }
    };

    if (tryWrite(this.entries, recentSnapshots)) return;
    for (const limit of [150, 80, 30, 10]) {
      const trimmed = this.entries.slice(-limit);
      if (tryWrite(trimmed, recentSnapshots)) {
        this.entries = trimmed;
        return;
      }
    }
    tryWrite(this.entries.slice(-20), {});
  }

  syncChatState({ emitReset = false } = {}) {
    if (!hasOpenChat() || !isRealChatId(this.chatId)) {
      this.entries = [];
      this.snapshots.clear();
      this.snapshotTexts.clear();
      this.knownKeys = [];
      this.latestKey = null;
      this.activeKey = null;
      this.activeMessage = null;
      this.activeText = '';
      this.seq = 0;
      if (emitReset) this.emit('reset');
      return;
    }

    const saved = this.loadStateForChat(this.chatId);
    const loadedEntries = saved.entries;
    this.entries = trimRecentFloorEntries(loadedEntries);
    const entriesTrimmed = this.entries.length !== loadedEntries.length;
    this.seq = saved.seq;
    this.knownKeys = saved.knownKeys;
    this.snapshots.clear();
    this.snapshotTexts.clear();
    for (const [key, value] of Object.entries(saved.snapshots)) {
      this.snapshots.set(key, value);
      this.snapshotTexts.set(key, safeStringify(value));
    }
    this.latestKey = saved.latestKey;

    if (emitReset) this.emit('reset');

    const hasPersistedHistory = saved.knownKeys.length > 0 || Object.keys(saved.snapshots).length > 0;
    try {
      const chat = getChatArray();
      const target = findLatestVariableFloor(chat);
      if (!target) {
        this.persistState();
        return;
      }

      const nextEntries = [];
      if (hasPersistedHistory && !this.paused) {
        this.diffLatestTarget(target, chat, nextEntries);
      } else {
        this.latestKey = target.key;
        this.setSnapshot(target.key, target.data);
        this.persistState();
      }

      if (nextEntries.length > 0) {
        const merged = mergeEntries(this.entries, nextEntries, chat);
        this.entries = merged.entries;
        this.persistState();
        if (merged.added > 0) this.emit('entries', merged.added);
        else if (entriesTrimmed) this.emit('entries', 0);
      } else if (entriesTrimmed) {
        this.persistState();
        this.emit('entries', 0);
      }
    } catch {
      /* ignore */
    }
  }

  captureBaselines() {
    if (!hasOpenChat() || !isRealChatId(this.chatId)) return;
    try {
      const target = findLatestVariableFloor();
      if (target) {
        this.latestKey = target.key;
        this.setSnapshot(target.key, target.data);
      } else {
        this.latestKey = null;
      }
      if (this.activeMessage) {
        const { messageId, swipeIndex } = this.activeMessage;
        const key = messageKey(messageId, swipeIndex);
        this.activeKey = key;
        const snapshot = readMessageVariables(messageId, swipeIndex);
        const text = safeStringify(snapshot);
        this.setSnapshot(key, snapshot, text);
        this.activeText = text;
      }
      this.persistState();
    } catch {
      /* ignore */
    }
  }

  setActiveMessage(messageId, swipeIndex) {
    if (!Number.isFinite(Number(messageId)) || Number(messageId) < 0) {
      this.clearActiveMessage();
      return;
    }
    const id = Number(messageId);
    const swipe = Number(swipeIndex) || 0;
    const key = messageKey(id, swipe);
    if (key === this.activeKey) return;

    this.activeMessage = { messageId: id, swipeIndex: swipe };
    this.activeKey = key;
    if (!this.snapshots.has(key)) {
      try {
        const snapshot = readMessageVariables(id, swipe);
        const text = safeStringify(snapshot);
        this.setSnapshot(key, snapshot, text);
        this.activeText = text;
      } catch {
        /* ignore */
      }
    } else {
      this.activeText = this.snapshotTexts.get(key) || safeStringify(this.snapshots.get(key));
    }
  }

  clearActiveMessage() {
    this.activeKey = null;
    this.activeMessage = null;
    this.activeText = '';
  }

  markLocalWrite() {
    this.lastLocalWriteAt = Date.now();
  }

  togglePause() {
    this.paused = !this.paused;
    if (!this.paused) {
      const chatId = getChatId();
      if (chatId !== this.chatId) {
        this.chatId = chatId;
        this.syncChatState({ emitReset: true });
      } else {
        this.captureBaselines();
      }
    }
    this.emit('paused');
  }

  clear() {
    this.entries = [];
    this.persistState();
    this.emit('cleared');
  }

  getEntry(id) {
    return this.entries.find(entry => entry.id === Number(id)) || null;
  }

  poll() {
    if (this.paused || document.hidden) return;

    const chatId = getChatId();
    if (chatId !== this.chatId) {
      this.chatId = chatId;
      this.activeKey = this.activeMessage
        ? messageKey(this.activeMessage.messageId, this.activeMessage.swipeIndex)
        : null;
      this.activeText = '';
      this.syncChatState({ emitReset: true });
      return;
    }

    if (!hasOpenChat() || !isRealChatId(chatId)) return;

    const chat = getChatArray();
    const trimmedEntries = trimRecentFloorEntries(this.entries, chat);
    const entriesTrimmed = trimmedEntries.length !== this.entries.length;
    this.entries = trimmedEntries;

    const nextEntries = [];
    try {
      this.pollLatest(nextEntries, chat);
      this.pollActive(nextEntries);
    } catch (error) {
      console.warn('[变量速改] 楼层变量监控读取失败', error);
      return;
    }

    this.lastPollAt = Date.now();
    if (nextEntries.length === 0) {
      if (entriesTrimmed) {
        this.persistState();
        this.emit('entries', 0);
      }
      return;
    }

    const merged = mergeEntries(this.entries, nextEntries, chat);
    this.entries = merged.entries;
    this.persistState();
    if (merged.added > 0) this.emit('entries', merged.added);
    else if (entriesTrimmed) this.emit('entries', 0);
  }

  diffLatestTarget(target, chat, nextEntries) {
    const dataText = safeStringify(target.data);
    const prevLatestKey = this.latestKey;
    this.latestKey = target.key;

    if (this.snapshots.has(target.key)) {
      const before = this.snapshots.get(target.key);
      const beforeText = this.snapshotTexts.get(target.key) ?? safeStringify(before);
      if (dataText === beforeText) return;
      const changes = diffVariables(before, target.data);
      this.setSnapshot(target.key, target.data, dataText);
      this.pushChanges(nextEntries, changes, {
        scope: 'message',
        messageId: target.messageId,
        swipeIndex: target.swipeIndex,
      });
      return;
    }

    if (this.knownKeys.includes(target.key)) {
      this.setSnapshot(target.key, target.data, dataText);
      this.persistState();
      return;
    }

    const prevFloor = findLatestVariableFloor(chat, target.messageId);
    let before = null;
    if (prevFloor) {
      before = this.snapshots.get(prevFloor.key) || prevFloor.data;
    } else if (prevLatestKey && this.snapshots.has(prevLatestKey)) {
      before = this.snapshots.get(prevLatestKey);
    } else if (target.messageId > 0 && this.snapshots.size === 0 && this.knownKeys.length === 0) {
      // 聊天此前没有任何有变量的楼层，但中途新楼层首次写入了变量：从空对象对比起
      before = {};
    }

    if (before) {
      const changes = diffVariables(before, target.data);
      this.setSnapshot(target.key, target.data, dataText);
      this.pushChanges(nextEntries, changes, {
        scope: 'message',
        messageId: target.messageId,
        swipeIndex: target.swipeIndex,
      });
      if (nextEntries.length === 0) this.persistState();
      return;
    }

    this.setSnapshot(target.key, target.data, dataText);
    this.persistState();
  }

  pollLatest(nextEntries, chat = getChatArray()) {
    const prevParsed = parseMessageKey(this.latestKey);
    if (
      prevParsed &&
      this.snapshots.has(this.latestKey) &&
      isMessageFloor(chat[prevParsed.messageId])
    ) {
      const current = readMessageVariables(prevParsed.messageId, prevParsed.swipeIndex);
      if (!hasVariablesData(current)) {
        const before = this.snapshots.get(this.latestKey);
        const currentText = safeStringify(current);
        const beforeText = this.snapshotTexts.get(this.latestKey) ?? safeStringify(before);
        if (currentText !== beforeText) {
          const changes = diffVariables(before, current);
          this.setSnapshot(this.latestKey, current, currentText);
          this.pushChanges(nextEntries, changes, {
            scope: 'message',
            messageId: prevParsed.messageId,
            swipeIndex: prevParsed.swipeIndex,
          });
        }
      }
    }

    const target = findLatestVariableFloor(chat);
    if (!target) return;

    this.diffLatestTarget(target, chat, nextEntries);
  }

  pollActive(nextEntries) {
    if (!this.activeMessage || this.activeKey === this.latestKey) return;
    const { messageId, swipeIndex } = this.activeMessage;
    const data = readMessageVariables(messageId, swipeIndex);
    const before = this.snapshots.get(this.activeKey);
    const dataText = safeStringify(data);
    if (!before) {
      this.setSnapshot(this.activeKey, data, dataText);
      this.activeText = dataText;
      return;
    }
    if (dataText === this.activeText) return;

    const changes = diffVariables(before, data);
    this.setSnapshot(this.activeKey, data, dataText);
    this.activeText = dataText;
    this.pushChanges(nextEntries, changes, { scope: 'message', messageId, swipeIndex });
  }

  pushChanges(target, changes, meta) {
    if (!changes.length) return;
    const at = Date.now();
    const manual = this.isManual();
    for (const change of changes) {
      target.push({
        ...change,
        id: ++this.seq,
        at,
        chatId: this.chatId,
        scope: meta.scope,
        messageId: meta.messageId,
        swipeIndex: meta.swipeIndex,
        characterKey: '',
        characterName: '',
        manual,
      });
    }
  }

  emit(reason, newCount = 0) {
    this.onChange({ reason, entries: this.entries, newCount });
  }
}
