/**
 * 变量速改 · 变量监控
 *
 * 只监控当前聊天的「聊天变量」：
 * - 在后台轮询与酒馆消息事件触发时，持续对比聊天变量变化；
 * - 新增楼层、切换 Swipe 或页面刷新/重载时不会丢失基线与历史记录；
 * - 按 chatId 将历史变更与最新快照持久化到 localStorage，跨刷新保留。
 */

import {
  diffVariables,
  getChatId,
  getSwipeInfo,
  hasOpenChat,
  isContainer,
  latestMessageId,
  listMessages,
  onTavernEvent,
  readChatVariables,
  safeStringify,
  storageGet,
  storageRemove,
  storageSet,
  tavernEventTypes,
} from './core.js';

const POLL_MS = 2200;
const QUICK_POLL_DELAY_MS = 350;
const MAX_ENTRIES = 300;
const MAX_PERSISTED_CHATS = 8;
const MONITOR_INDEX_KEY = 'monitor:index';

function chatStorageKey(chatId) {
  return `monitor:chat:${encodeURIComponent(String(chatId || ''))}`;
}

function isRealChatId(chatId) {
  return Boolean(chatId) && chatId !== 'no-chat';
}

function currentFloorContext() {
  try {
    const messages = listMessages();
    const id = latestMessageId(messages);
    if (id >= 0) {
      const info = getSwipeInfo(id);
      return {
        messageId: id,
        swipeIndex: info.current,
        floorKey: `message:${id}:${info.current}`,
      };
    }
  } catch {
    /* ignore */
  }
  return { messageId: null, swipeIndex: null, floorKey: '' };
}

function sanitizePersistedEntries(rawEntries, chatId) {
  if (!Array.isArray(rawEntries)) return [];
  const entries = [];
  for (const item of rawEntries) {
    if (!item || typeof item !== 'object') continue;
    if (item.scope !== 'chat') continue;
    if (!Array.isArray(item.path) || typeof item.kind !== 'string') continue;

    const entry = {
      id: Number.isFinite(Number(item.id)) ? Number(item.id) : entries.length + 1,
      at: Number.isFinite(Number(item.at)) ? Number(item.at) : Date.now(),
      chatId: String(item.chatId || chatId),
      scope: 'chat',
      messageId: Number.isInteger(item.messageId) && item.messageId >= 0 ? item.messageId : null,
      swipeIndex: Number.isInteger(item.swipeIndex) && item.swipeIndex >= 0 ? item.swipeIndex : null,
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

export class VariableMonitor {
  constructor({ onChange = () => {}, isManual = null } = {}) {
    this.onChange = onChange;
    this.isManual = isManual || (() => Date.now() - this.lastLocalWriteAt < 5000);

    this.entries = [];
    this.snapshots = new Map();
    this.chatId = getChatId();
    this.latestKey = null;
    this.chatText = '';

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

  bindTavernEvents() {
    this.unbindTavernEvents();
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
    this.syncChatState({ emitReset: true });
  }

  loadStateForChat(chatId) {
    if (!isRealChatId(chatId)) {
      return { entries: [], seq: 0, snapshot: null };
    }
    const saved = storageGet(chatStorageKey(chatId), null);
    if (!saved || typeof saved !== 'object') {
      return { entries: [], seq: 0, snapshot: null };
    }
    const entries = sanitizePersistedEntries(saved.entries, chatId);
    const maxEntryId = entries.reduce((max, entry) => Math.max(max, entry.id), 0);
    const seq = Math.max(maxEntryId, Number(saved.seq) || 0);
    const snapshot = isContainer(saved.snapshot) ? saved.snapshot : null;
    return { entries, seq, snapshot };
  }

  persistState() {
    if (!hasOpenChat() || !isRealChatId(this.chatId)) return;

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

    const key = `vqe:${chatStorageKey(this.chatId)}`;
    const snapshot = this.snapshots.get('chat') ?? null;

    const tryWrite = (entriesToSave, snapshotToSave) => {
      try {
        localStorage.setItem(
          key,
          JSON.stringify({
            chatId: this.chatId,
            seq: this.seq,
            entries: entriesToSave,
            snapshot: snapshotToSave,
          }),
        );
        return true;
      } catch {
        return false;
      }
    };

    if (tryWrite(this.entries, snapshot)) return;
    for (const limit of [150, 80, 30, 10]) {
      const trimmed = this.entries.slice(-limit);
      if (tryWrite(trimmed, snapshot)) {
        this.entries = trimmed;
        return;
      }
    }
    tryWrite(this.entries.slice(-20), null);
  }

  syncChatState({ emitReset = false } = {}) {
    if (!hasOpenChat() || !isRealChatId(this.chatId)) {
      this.entries = [];
      this.snapshots.clear();
      this.latestKey = null;
      this.chatText = '';
      this.seq = 0;
      if (emitReset) this.emit('reset');
      return;
    }

    const saved = this.loadStateForChat(this.chatId);
    this.entries = saved.entries;
    this.seq = saved.seq;
    this.snapshots.clear();

    const floor = currentFloorContext();
    this.latestKey = floor.floorKey || null;

    let current = {};
    try {
      current = readChatVariables();
    } catch {
      current = {};
    }
    const currentText = safeStringify(current);

    if (saved.snapshot) {
      const before = saved.snapshot;
      const beforeText = safeStringify(before);
      this.snapshots.set('chat', before);
      this.chatText = beforeText;
      if (emitReset) this.emit('reset');

      if (!this.paused && currentText !== beforeText) {
        const changes = diffVariables(before, current);
        this.snapshots.set('chat', current);
        this.chatText = currentText;
        const nextEntries = [];
        this.pushChanges(nextEntries, changes, {
          scope: 'chat',
          messageId: floor.messageId,
          swipeIndex: floor.swipeIndex,
        });
        if (nextEntries.length > 0) {
          this.entries.push(...nextEntries);
          if (this.entries.length > MAX_ENTRIES) {
            this.entries.splice(0, this.entries.length - MAX_ENTRIES);
          }
          this.persistState();
          this.emit('entries', nextEntries.length);
          return;
        }
      }

      this.snapshots.set('chat', current);
      this.chatText = currentText;
      this.persistState();
      return;
    }

    this.snapshots.set('chat', current);
    this.chatText = currentText;
    this.persistState();
    if (emitReset) this.emit('reset');
  }

  captureBaselines() {
    if (!hasOpenChat() || !isRealChatId(this.chatId)) return;
    try {
      const floor = currentFloorContext();
      this.latestKey = floor.floorKey || null;
      const snapshot = readChatVariables();
      this.snapshots.set('chat', snapshot);
      this.chatText = safeStringify(snapshot);
      this.persistState();
    } catch {
      /* ignore */
    }
  }

  setActiveMessage() {
    /* 只监控聊天变量，不再跟踪单独的楼层浏览快照 */
  }

  clearActiveMessage() {
    /* 只监控聊天变量，保留接口兼容 */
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
      this.syncChatState({ emitReset: true });
      return;
    }

    if (!hasOpenChat() || !isRealChatId(chatId)) return;

    const nextEntries = [];
    try {
      this.pollChat(nextEntries);
    } catch (error) {
      console.warn('[变量速改] 聊天变量监控读取失败', error);
      return;
    }

    this.lastPollAt = Date.now();
    if (nextEntries.length === 0) return;

    this.entries.push(...nextEntries);
    if (this.entries.length > MAX_ENTRIES) {
      this.entries.splice(0, this.entries.length - MAX_ENTRIES);
    }
    this.persistState();
    this.emit('entries', nextEntries.length);
  }

  pollChat(nextEntries) {
    const floor = currentFloorContext();
    this.latestKey = floor.floorKey || null;

    const data = readChatVariables();
    const dataText = safeStringify(data);
    const before = this.snapshots.get('chat');
    if (!before) {
      this.snapshots.set('chat', data);
      this.chatText = dataText;
      this.persistState();
      return;
    }
    if (dataText === this.chatText) return;

    const changes = diffVariables(before, data);
    this.snapshots.set('chat', data);
    this.chatText = dataText;
    this.pushChanges(nextEntries, changes, {
      scope: 'chat',
      messageId: floor.messageId,
      swipeIndex: floor.swipeIndex,
    });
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
        messageId: meta.messageId ?? null,
        swipeIndex: meta.swipeIndex ?? null,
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
