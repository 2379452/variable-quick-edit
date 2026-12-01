/**
 * 变量速改 · 变量监控
 *
 * 后台低频轮询当前聊天的「聊天变量」和「最新楼层变量」，
 * 用 diff 记录变化（路径、旧值、新值），供监控页展示和回滚。
 */

import {
  clone,
  diffVariables,
  getCharacterInfo,
  getCharacterKey,
  getChatId,
  getSwipeInfo,
  hasOpenChat,
  latestMessageId,
  listMessages,
  readCharacterVariables,
  readChatVariables,
  readMessageVariables,
  safeStringify,
} from './core.js';

const POLL_MS = 2200;
const MAX_ENTRIES = 300;

export class VariableMonitor {
  constructor({ onChange = () => {}, isManual = null } = {}) {
    this.onChange = onChange;
    this.isManual = isManual || (() => Date.now() - this.lastLocalWriteAt < 5000);

    this.entries = [];
    this.snapshots = new Map();
    this.chatId = getChatId();
    this.latestKey = null;
    this.activeKey = null;
    this.activeMessage = null;
    this.characterKey = '';
    this.characterName = '';

    this.paused = false;
    this.timer = null;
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
    this.captureBaselines();
    this.timer = window.setInterval(() => this.poll(), POLL_MS);
    document.addEventListener('visibilitychange', this.onVisibility);
  }

  stop() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    document.removeEventListener('visibilitychange', this.onVisibility);
  }

  reset() {
    this.entries = [];
    this.snapshots.clear();
    this.latestKey = null;
    this.activeKey = null;
    this.activeMessage = null;
    this.characterKey = '';
    this.characterName = '';
    this.chatId = getChatId();
    this.captureBaselines();
    this.emit('reset');
  }

  captureBaselines() {
    if (!hasOpenChat()) return;
    try {
      this.snapshots.set('chat', clone(readChatVariables()));
    } catch {
      /* ignore */
    }

    try {
      const messages = listMessages();
      const id = latestMessageId(messages);
      if (id >= 0) {
        const info = getSwipeInfo(id);
        const key = `message:${id}:${info.current}`;
        this.latestKey = key;
        this.snapshots.set(key, clone(readMessageVariables(id, info.current)));
      }
    } catch {
      /* ignore */
    }

    if (this.activeMessage) {
      const { messageId, swipeIndex } = this.activeMessage;
      const key = `message:${messageId}:${swipeIndex}`;
      this.activeKey = key;
      try {
        this.snapshots.set(key, clone(readMessageVariables(messageId, swipeIndex)));
      } catch {
        /* ignore */
      }
    }

    try {
      const info = getCharacterInfo();
      if (info) {
        const key = getCharacterKey(info);
        this.characterKey = key;
        this.characterName = info.name;
        this.snapshots.set(`character:${key}`, clone(readCharacterVariables()));
      } else {
        this.characterKey = '';
        this.characterName = '';
      }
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
    const key = `message:${id}:${swipe}`;
    if (key === this.activeKey) return;

    const previous = this.activeKey;
    this.activeMessage = { messageId: id, swipeIndex: swipe };
    this.activeKey = key;
    if (previous && previous !== this.latestKey) this.snapshots.delete(previous);
    if (!this.snapshots.has(key)) {
      try {
        this.snapshots.set(key, clone(readMessageVariables(id, swipe)));
      } catch {
        /* ignore */
      }
    }
  }

  clearActiveMessage() {
    if (this.activeKey && this.activeKey !== this.latestKey) {
      this.snapshots.delete(this.activeKey);
    }
    this.activeKey = null;
    this.activeMessage = null;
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
        this.entries = [];
        this.snapshots.clear();
        this.latestKey = null;
        this.activeKey = null;
        this.activeMessage = null;
        this.characterKey = '';
        this.characterName = '';
      }
      this.captureBaselines();
    }
    this.emit('paused');
  }

  clear() {
    this.entries = [];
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
      this.entries = [];
      this.snapshots.clear();
      this.latestKey = null;
      this.activeKey = this.activeMessage
        ? `message:${this.activeMessage.messageId}:${this.activeMessage.swipeIndex}`
        : null;
      this.captureBaselines();
      this.emit('reset');
      return;
    }

    if (!hasOpenChat()) return;

    const nextEntries = [];
    try {
      this.pollChat(nextEntries);
      this.pollLatest(nextEntries);
      this.pollActive(nextEntries);
      this.pollCharacter(nextEntries);
    } catch (error) {
      console.warn('[变量速改] 变量监控读取失败', error);
      return;
    }

    this.lastPollAt = Date.now();
    if (nextEntries.length === 0) return;

    this.entries.push(...nextEntries);
    if (this.entries.length > MAX_ENTRIES) {
      this.entries.splice(0, this.entries.length - MAX_ENTRIES);
    }
    this.emit('entries', nextEntries.length);
  }

  pollChat(nextEntries) {
    const data = clone(readChatVariables());
    const before = this.snapshots.get('chat');
    if (!before) {
      this.snapshots.set('chat', data);
      return;
    }
    if (safeStringify(before) === safeStringify(data)) return;

    const changes = diffVariables(before, data);
    this.snapshots.set('chat', data);
    this.pushChanges(nextEntries, changes, { scope: 'chat', messageId: null, swipeIndex: null });
  }

  pollLatest(nextEntries) {
    const messages = listMessages();
    const id = latestMessageId(messages);
    if (id < 0) return;

    const info = getSwipeInfo(id);
    const key = `message:${id}:${info.current}`;
    if (key !== this.latestKey) {
      const previous = this.latestKey;
      this.latestKey = key;
      this.snapshots.set(key, clone(readMessageVariables(id, info.current)));
      if (previous && previous !== this.activeKey) this.snapshots.delete(previous);
      return;
    }

    const data = clone(readMessageVariables(id, info.current));
    const before = this.snapshots.get(key);
    if (!before) {
      this.snapshots.set(key, data);
      return;
    }
    if (safeStringify(before) === safeStringify(data)) return;

    const changes = diffVariables(before, data);
    this.snapshots.set(key, data);
    this.pushChanges(nextEntries, changes, {
      scope: 'message',
      messageId: id,
      swipeIndex: info.current,
    });
  }

  pollActive(nextEntries) {
    if (!this.activeMessage || this.activeKey === this.latestKey) return;
    const { messageId, swipeIndex } = this.activeMessage;
    const data = clone(readMessageVariables(messageId, swipeIndex));
    const before = this.snapshots.get(this.activeKey);
    if (!before) {
      this.snapshots.set(this.activeKey, data);
      return;
    }
    if (safeStringify(before) === safeStringify(data)) return;

    const changes = diffVariables(before, data);
    this.snapshots.set(this.activeKey, data);
    this.pushChanges(nextEntries, changes, { scope: 'message', messageId, swipeIndex });
  }

  pollCharacter(nextEntries) {
    const info = getCharacterInfo();
    if (!info) {
      if (this.characterKey) {
        const previous = this.characterKey;
        this.characterKey = '';
        this.characterName = '';
        this.snapshots.delete(`character:${previous}`);
        this.entries = this.entries.filter(entry => entry.scope !== 'character');
        this.emit('character');
      }
      return;
    }
    const key = getCharacterKey(info);

    if (key !== this.characterKey) {
      const previous = this.characterKey;
      this.characterKey = key;
      this.characterName = info.name;
      this.snapshots.set(`character:${key}`, clone(readCharacterVariables()));
      if (previous) this.snapshots.delete(`character:${previous}`);
      this.entries = this.entries.filter(
        entry => entry.scope !== 'character' || entry.characterKey === key,
      );
      this.emit('character');
      return;
    }

    const data = clone(readCharacterVariables());
    const before = this.snapshots.get(`character:${key}`);
    if (!before) {
      this.snapshots.set(`character:${key}`, data);
      return;
    }
    if (safeStringify(before) === safeStringify(data)) return;

    const changes = diffVariables(before, data);
    this.snapshots.set(`character:${key}`, data);
    this.pushChanges(nextEntries, changes, {
      scope: 'character',
      messageId: null,
      swipeIndex: null,
      characterKey: key,
      characterName: info.name,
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
        messageId: meta.messageId,
        swipeIndex: meta.swipeIndex,
        characterKey: meta.characterKey ?? '',
        characterName: meta.characterName ?? '',
        manual,
      });
    }
  }

  emit(reason, newCount = 0) {
    this.onChange({ reason, entries: this.entries, newCount });
  }
}
