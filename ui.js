/**
 * 变量速改 · 界面层
 *
 * 入口只在「扩展菜单」（右上角魔杖）里，避免占用聊天界面。
 * 手机上全屏显示，桌面端居中弹窗；编辑用底部抽屉，触控目标 >= 44px。
 */

import {
  VERSION,
  VariableStore,
  clamp,
  clone,
  collectMatches,
  deleteAtPath,
  entriesOf,
  getAtPath,
  getCharacterInfo,
  getCharacterKey,
  getChatId,
  getRootCount,
  getSwipeInfo,
  hasOpenChat,
  isCharacterWritable,
  isContainer,
  isPlainObject,
  latestMessageId,
  listMessages,
  onTavernEvent,
  parseEditablePath,
  pathKey,
  pathToEditableText,
  pathToText,
  previewOf,
  readCharacterVariables,
  readChatVariables,
  readMessageVariables,
  safeStringify,
  setAtPath,
  storageGet,
  storageSet,
  tavernEventTypes,
  typeLabel,
  typeOf,
  validatePathMove,
  writeCharacterVariables,
  writeChatVariables,
  writeMessageVariables,
} from './core.js';
import { VariableMonitor } from './monitor.js';
import { detectVariableIssues } from './repair.js';

const MAX_ROWS = 600;

const TECHNICAL_TOP_KEYS = new Set([
  'initialized_lorebooks',
  'post_process_tags',
  '_post_process_worldbook_write_snapshots',
  'addon_archive',
  'schema',
  'date',
]);

const ICONS = {
  sliders:
    '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  undo: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-2"/>',
  redo: '<path d="m15 14 5-5-5-5"/><path d="M20 9H10a6 6 0 0 0 0 12h2"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  code: '<path d="m9 18-6-6 6-6M15 6l6 6-6 6"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.6 9a2.6 2.6 0 1 1 3.4 2.5c-.7.3-1 1-1 1.7v.3"/><path d="M12 17h.01"/>',
  chevron: '<path d="m9 6 6 6-6 6"/>',
  'chevron-left': '<path d="m15 18-6-6 6-6"/>',
  'chevron-right': '<path d="m9 18 6-6-6-6"/>',
  more: '<circle cx="5" cy="12" r="1.7" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.7" fill="currentColor" stroke="none"/><circle cx="19" cy="12" r="1.7" fill="currentColor" stroke="none"/>',
  copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h9"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3M7 7l1 13h8l1-13"/><path d="M10 11v5M14 11v5"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16v4Z"/><path d="m13.5 6.5 4 4"/>',
  locate: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/>',
  refresh: '<path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4v7h-7"/>',
  download: '<path d="M12 4v11"/><path d="m7 10 5 5 5-5"/><path d="M5 20h14"/>',
  upload: '<path d="M12 20V9"/><path d="m7 14 5-5 5 5"/><path d="M5 4h14"/>',
  layers: '<path d="m12 3 9 5-9 5-9-5 9-5Z"/><path d="m3 13 9 5 9-5"/><path d="m3 17 9 5 9-5"/>',
  warning: '<path d="M12 3 2.5 20h19L12 3Z"/><path d="M12 9v5M12 17h.01"/>',
  file: '<path d="M6 3h8l4 4v14H6V3Z"/><path d="M14 3v4h4"/>',
  chat: '<path d="M4 5h16v11H9l-5 4V5Z"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  bell: '<path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9"/><path d="M10 21h4"/>',
  play: '<path d="M8 5v14l11-7L8 5Z"/>',
  pause: '<path d="M8 5v14M16 5v14"/>',
  settings:
    '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .34 1.88l.06.06-2.12 2.12-.06-.06a1.7 1.7 0 0 0-1.88-.34 1.7 1.7 0 0 0-1.03 1.56V21h-3v-.08A1.7 1.7 0 0 0 9.68 19.4a1.7 1.7 0 0 0-1.88.34l-.06.06-2.12-2.12.06-.06A1.7 1.7 0 0 0 6.02 15a1.7 1.7 0 0 0-1.56-1.03H4v-3h.46A1.7 1.7 0 0 0 6.02 9a1.7 1.7 0 0 0-.34-1.88l-.06-.06 2.12-2.12.06.06A1.7 1.7 0 0 0 9.68 5.4 1.7 1.7 0 0 0 10.71 3.84V3h3v.84A1.7 1.7 0 0 0 14.74 5.4a1.7 1.7 0 0 0 1.88-.34l.06-.06 2.12 2.12-.06.06A1.7 1.7 0 0 0 18.4 9a1.7 1.7 0 0 0 1.56 1.03H20v3h-.04A1.7 1.7 0 0 0 18.4 14.1 1.7 1.7 0 0 0 19.4 15Z"/>',
  'eye-off':
    '<path d="m3 3 18 18"/><path d="M10.6 10.6a2 2 0 0 0 2.8 2.8"/><path d="M9.9 5.2A10.8 10.8 0 0 1 12 5c5.2 0 9 5.2 9 7a10.5 10.5 0 0 1-3.2 4.1"/><path d="M6.2 6.2A11.7 11.7 0 0 0 3 12c0 1.8 3.8 7 9 7 1.6 0 3-.4 4.2-1.1"/>',
};

function iconHTML(name, size = 18) {
  const path = ICONS[name] || ICONS.info;
  return `<svg class="vqe-icon" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`;
}

function iconNode(name, size = 18) {
  const template = document.createElement('template');
  template.innerHTML = iconHTML(name, size).trim();
  return template.content.firstElementChild;
}

function el(tag, props = {}, children = []) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === null || value === undefined || value === false) continue;
    if (key === 'className') node.className = value;
    else if (key === 'text') node.textContent = value;
    else if (key === 'html') node.innerHTML = value;
    else if (key === 'dataset') Object.assign(node.dataset, value);
    else if (key === 'style') Object.assign(node.style, value);
    else if (key.startsWith('on') && typeof value === 'function') {
      node.addEventListener(key.slice(2).toLowerCase(), value);
    } else if (value === true) node.setAttribute(key, '');
    else node.setAttribute(key, String(value));
  }
  for (const child of [].concat(children)) {
    if (child === null || child === undefined || child === false) continue;
    node.append(child && child.nodeType ? child : document.createTextNode(String(child)));
  }
  return node;
}

function makeButton(label, { action = '', icon = '', className = 'vqe-btn', title = '', danger = false, primary = false } = {}) {
  const button = el('button', {
    type: 'button',
    className: `${className}${danger ? ' is-danger' : ''}${primary ? ' is-primary' : ''}`,
    title: title || label,
    'aria-label': title || label,
  });
  if (action) button.dataset.act = action;
  if (icon) button.append(iconNode(icon, 16));
  if (label) button.append(el('span', { text: label }));
  return button;
}

function makeIconButton(name, { action = '', label = '', className = 'vqe-icon-btn' } = {}) {
  const button = el('button', {
    type: 'button',
    className,
    title: label,
    'aria-label': label,
  });
  if (action) button.dataset.act = action;
  button.append(iconNode(name, 18));
  return button;
}

function formatTime(timestamp) {
  if (!timestamp) return '';
  try {
    return new Date(timestamp).toLocaleTimeString('zh-CN', {
      hour12: false,
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  } catch {
    return '';
  }
}

function monitorPreviewOf(value) {
  if (typeof value === 'string') {
    return value.length > 300 ? `${value.slice(0, 300)}…` : value || '""';
  }
  if (isContainer(value)) {
    try {
      const text = JSON.stringify(value, null, 2);
      return text.length > 300 ? `${text.slice(0, 300)}…` : text;
    } catch {
      return previewOf(value);
    }
  }
  return previewOf(value);
}

// Variable keys are strings or array indices. JSON null matches exactly one
// path segment, leaving literal "*" keys and existing saved paths intact.
function hiddenLabel(path) {
  return path.includes(null)
    ? path.map(key => key === null ? '【任意成员】' : JSON.stringify(key)).join(' › ')
    : compactPath(path, 6);
}

function compactPath(path, maxSegments = 4) {
  const segments = (path || []).map(String);
  if (segments.length === 0) return '根变量';
  if (segments.length <= maxSegments) return segments.join(' › ');
  return ['…', ...segments.slice(-maxSegments)].join(' › ');
}

function displayKey(path, root) {
  if (!path || path.length === 0) return '根变量';
  const key = path[path.length - 1];
  const parent = getAtPath(root, path.slice(0, -1));
  return Array.isArray(parent) ? `[${key}]` : String(key);
}

function escapeFilename(name) {
  return String(name).replace(/[\\/:*?"<>|]+/g, '_').slice(0, 80);
}

export class VariablePanel {
  constructor(monitor = new VariableMonitor(), unseen = 0) {
    this.store = new VariableStore({
      onChange: event => this.onStoreChange(event),
      onStatus: status => this.onStoreStatus(status),
    });

    this.mounted = false;
    this.isOpen = false;
    const savedTab = storageGet('tab', 'message');
    this.tab = ['message', 'character', 'monitor'].includes(savedTab) ? savedTab : 'message';
    this.search = '';
    this.searchTimer = null;
    this.quickFilterNumericBool = false;
    this.uiSettings = this.loadUiSettings();
    this.hidden = this.loadHidden();

    this.monitor = monitor;
    this.monitorUnseen = unseen;
    this.monitorQuery = '';
    this.monitorShowTechnical = false;
    this.monitorQueryTimer = null;
    this.monitorOpenSections = new Set(['message']);
    this.ignoredRepairs = new Set();
    this.repairIssues = [];
    this.repairContext = null;
    this.repairCache = new WeakMap();
    this.expanded = new Set([pathKey([])]);
    this.expandedByKey = new Map();

    this.messages = [];
    this.messageSignature = '';
    this.messageId = -1;
    this.swipeIndex = 0;
    this.followLatest = true;
    this.followSwipe = true;

    this.sheetKind = null;
    this.sheetPath = null;
    this.actionsPath = null;
    this.jsonContext = null;
    this.lastFocused = null;
    this.returnFocus = null;

    this.rowMap = new Map();
    this.unsubs = [];
    this.pollTimer = null;
    this.syncPending = false;
    this.viewportCleanup = null;

    this.onOverlayClickBound = event => this.onOverlayClick(event);
    this.onDocumentKeyDownBound = event => this.onDocumentKeyDown(event);
    this.onSearchInputBound = () => this.onSearchInput();
    this.onFloorChangeBound = () => this.onFloorChange();
    this.onVisibilityBound = () => this.onVisibility();
    this.onPageHideBound = () => this.store.flush().catch(() => {});
    this.onResizeBound = () => this.updateViewportVars();
  }

  /* ------------------------------------------------------------------ */
  /* 挂载与开关                                                         */
  /* ------------------------------------------------------------------ */

  mount() {
    if (this.mounted) return;
    this.mounted = true;

    this.overlay = el('div', {
      className: 'vqe-overlay',
      'aria-hidden': 'true',
    });
    this.overlay.innerHTML = `
      <div class="vqe-panel" role="dialog" aria-modal="true" aria-labelledby="vqe-title" tabindex="-1">
        <header class="vqe-head">
          <div class="vqe-brand">
            <div class="vqe-logo">${iconHTML('sliders', 16)}</div>
            <div class="vqe-brand-text">
              <h2 class="vqe-title" id="vqe-title">变量速改</h2>
            </div>
          </div>

          <div class="vqe-tabs" role="tablist" aria-label="变量范围">
            <button class="vqe-tab is-active" type="button" role="tab" data-tab="message" aria-selected="true">楼层变量</button>
            <button class="vqe-tab" type="button" role="tab" data-tab="character" aria-selected="false">角色变量</button>
            <button class="vqe-tab" type="button" role="tab" data-tab="monitor" aria-selected="false">
              变量监控
              <span class="vqe-tab-badge" hidden></span>
            </button>
          </div>

          <div class="vqe-head-actions">
            ${iconButtonHTML('undo', '撤销')}
            ${iconButtonHTML('redo', '重做')}
            ${iconButtonHTML('settings', '界面设置')}
            ${iconButtonHTML('close', '关闭')}
          </div>
        </header>

        <div class="vqe-search-row">
          <span class="vqe-search-icon">${iconHTML('search', 15)}</span>
          <input class="vqe-search" type="search" placeholder="搜索变量名或值，例如：生命值" autocomplete="off" spellcheck="false" aria-label="搜索变量">
          <kbd class="vqe-search-kbd" aria-hidden="true">/</kbd>
          <button class="vqe-search-clear" type="button" data-act="clear-search" aria-label="清空搜索">${iconHTML('close', 14)}</button>
        </div>

        <div class="vqe-quickbar">
          <span class="vqe-quickbar-stats">0 项</span>
          <div class="vqe-quickbar-actions">
            <button class="vqe-qbtn" type="button" data-act="expand-all" title="展开全部层级">展开全部</button>
            <button class="vqe-qbtn" type="button" data-act="collapse-all" title="收起全部层级">收起全部</button>
            <button class="vqe-qbtn" type="button" data-act="toggle-quick-filter" aria-pressed="false" title="仅显示数字和布尔变量">仅数字/布尔</button>
            <button class="vqe-qbtn" type="button" data-act="refresh-vars" title="重新读取当前变量">${iconHTML('refresh', 12)}<span>刷新</span></button>
          </div>
        </div>

        <div class="vqe-floor" hidden>
          <button class="vqe-floor-nav" type="button" data-act="prev-floor" aria-label="上一楼">${iconHTML('chevron-left', 18)}</button>
          <div class="vqe-floor-center">
            <select class="vqe-floor-select" aria-label="选择消息楼层"></select>
            <div class="vqe-floor-meta"></div>
          </div>
          <button class="vqe-floor-nav" type="button" data-act="next-floor" aria-label="下一楼">${iconHTML('chevron-right', 18)}</button>
          <button class="vqe-chip-btn" type="button" data-act="latest-floor">最新</button>
        </div>

        <div class="vqe-swipes" hidden></div>
        <div class="vqe-notice" hidden></div>

        <div class="vqe-body">
          <div class="vqe-tree" role="tree" aria-label="变量列表"></div>
        </div>

        <footer class="vqe-foot">
          <div class="vqe-status" data-state="idle" data-act="retry-save" role="status">
            <span class="vqe-dot"></span>
            <span class="vqe-status-text">自动保存已开启</span>
          </div>
          <div class="vqe-foot-count"></div>
          <div class="vqe-foot-actions">
            <button class="vqe-btn small" type="button" data-act="open-filter">
              ${iconHTML('eye-off', 15)}<span>过滤</span><span class="vqe-filter-badge" hidden></span>
            </button>
            <button class="vqe-btn small" type="button" data-act="add-root">${iconHTML('plus', 15)}<span>新建</span></button>
            <button class="vqe-btn small" type="button" data-act="open-json">${iconHTML('code', 15)}<span>JSON</span></button>
          </div>
        </footer>
      </div>

      <div class="vqe-sheet-backdrop" data-close-sheet></div>
      <section class="vqe-sheet" role="dialog" aria-modal="true" aria-labelledby="vqe-sheet-title" tabindex="-1">
        <div class="vqe-sheet-grip" aria-hidden="true"></div>
        <header class="vqe-sheet-head">
          <div class="vqe-sheet-heading">
            <h3 id="vqe-sheet-title"></h3>
            <p class="vqe-sheet-sub"></p>
          </div>
          <button class="vqe-icon-btn" type="button" data-act="sheet-close" aria-label="关闭编辑">${iconHTML('close', 18)}</button>
        </header>
        <div class="vqe-sheet-body"></div>
        <footer class="vqe-sheet-foot"></footer>
      </section>

      <div class="vqe-toasts" role="status" aria-live="polite"></div>
    `;

    document.body.appendChild(this.overlay);

    this.panel = this.overlay.querySelector('.vqe-panel');
    this.tree = this.overlay.querySelector('.vqe-tree');
    this.body = this.overlay.querySelector('.vqe-body');
    this.searchRow = this.overlay.querySelector('.vqe-search-row');
    this.searchInput = this.overlay.querySelector('.vqe-search');
    this.searchKbd = this.overlay.querySelector('.vqe-search-kbd');
    this.searchClear = this.overlay.querySelector('.vqe-search-clear');
    this.quickbar = this.overlay.querySelector('.vqe-quickbar');
    this.quickbarStats = this.overlay.querySelector('.vqe-quickbar-stats');
    this.quickFilterBtn = this.overlay.querySelector('[data-act="toggle-quick-filter"]');
    this.expandAllBtn = this.overlay.querySelector('[data-act="expand-all"]');
    this.collapseAllBtn = this.overlay.querySelector('[data-act="collapse-all"]');
    this.monitorBadge = this.overlay.querySelector('.vqe-tab-badge');
    this.floorBar = this.overlay.querySelector('.vqe-floor');
    this.floorSelect = this.overlay.querySelector('.vqe-floor-select');
    this.floorMeta = this.overlay.querySelector('.vqe-floor-meta');
    this.swipesBar = this.overlay.querySelector('.vqe-swipes');
    this.noticeEl = this.overlay.querySelector('.vqe-notice');
    this.statusEl = this.overlay.querySelector('.vqe-status');
    this.statusText = this.overlay.querySelector('.vqe-status-text');
    this.footCount = this.overlay.querySelector('.vqe-foot-count');
    this.footActions = this.overlay.querySelector('.vqe-foot-actions');
    this.undoBtn = this.overlay.querySelector('[data-act="undo"]');
    this.redoBtn = this.overlay.querySelector('[data-act="redo"]');
    this.tabButtons = [...this.overlay.querySelectorAll('[data-tab]')];

    this.sheetEl = this.overlay.querySelector('.vqe-sheet');
    this.sheetBackdrop = this.overlay.querySelector('.vqe-sheet-backdrop');
    this.sheetTitle = this.overlay.querySelector('#vqe-sheet-title');
    this.sheetSub = this.overlay.querySelector('.vqe-sheet-sub');
    this.sheetBody = this.overlay.querySelector('.vqe-sheet-body');
    this.sheetFoot = this.overlay.querySelector('.vqe-sheet-foot');
    this.toastHost = this.overlay.querySelector('.vqe-toasts');
    this.filterBadge = this.overlay.querySelector('.vqe-filter-badge');
    this.applyUiSettings();

    this.overlay.addEventListener('click', this.onOverlayClickBound);
    this.searchInput.addEventListener('input', this.onSearchInputBound);
    this.searchInput.addEventListener('keydown', event => this.onSearchKeyDown(event));
    this.floorSelect.addEventListener('change', this.onFloorChangeBound);
    document.addEventListener('keydown', this.onDocumentKeyDownBound);
    document.addEventListener('visibilitychange', this.onVisibilityBound);
    window.addEventListener('pagehide', this.onPageHideBound);
    window.addEventListener('resize', this.onResizeBound, { passive: true });

    this.monitor.onChange = event => this.onMonitorChange(event);
    this.monitor.start();
    this.render();
  }

  async open() {
    if (this.isOpen) {
      this.panel.focus({ preventScroll: true });
      return;
    }

    this.returnFocus = document.activeElement;
    if (!hasOpenChat()) this.monitor.reset();
    this.isOpen = true;
    this.overlay.classList.add('is-open');
    this.overlay.setAttribute('aria-hidden', 'false');
    document.documentElement.classList.add('vqe-lock');
    this.updateViewportVars();

    const savedTab = storageGet('tab', this.tab);
    if (['message', 'character', 'monitor'].includes(savedTab)) this.tab = savedTab;
    else this.tab = 'message';
    this.refreshMessages();

    if (this.tab === 'message') {
      const latest = latestMessageId(this.messages);
      if (this.messageId < 0 || !this.messages.some(message => message.id === this.messageId)) {
        this.messageId = latest;
      }
      this.swipeIndex = this.messageId >= 0 ? getSwipeInfo(this.messageId).current : 0;
      this.followLatest = this.messageId === latest;
      this.followSwipe = true;
    }

    if (this.tab === 'monitor') {
      this.monitorUnseen = 0;
      this.monitor.clearActiveMessage();
      this.render();
    } else {
      await this.loadCurrent();
    }
    this.startSync();

    if (!this.isMobile()) this.panel.focus({ preventScroll: true });
    requestAnimationFrame(() => this.overlay.classList.add('is-ready'));
  }

  async close() {
    if (!this.isOpen) return;
    await this.store.flush();
    await this.closeSheet({ silent: true, flush: false });
    this.stopSync();

    this.isOpen = false;
    this.overlay.classList.remove('is-open', 'is-ready');
    this.overlay.setAttribute('aria-hidden', 'true');
    document.documentElement.classList.remove('vqe-lock');
    this.clearViewportVars();
    this.monitor.clearActiveMessage();
    this.search = '';
    if (this.searchInput) this.searchInput.value = '';
    if (this.searchTimer) {
      clearTimeout(this.searchTimer);
      this.searchTimer = null;
    }
    if (this.monitorQueryTimer) {
      clearTimeout(this.monitorQueryTimer);
      this.monitorQueryTimer = null;
    }
    storageSet('tab', this.tab);

    if (this.returnFocus && typeof this.returnFocus.focus === 'function') {
      try {
        this.returnFocus.focus({ preventScroll: true });
      } catch {
        /* ignore */
      }
    }
  }

  isMobile() {
    try {
      return window.matchMedia('(max-width: 640px)').matches;
    } catch {
      return false;
    }
  }

  loadUiSettings() {
    const raw = storageGet('ui', {});
    const settings = {
      accent: '',
      text: '',
      background: '',
      fontFamily: '',
      fontSize: 15,
    };
    if (raw && typeof raw === 'object') {
      for (const key of ['accent', 'text', 'background', 'fontFamily']) {
        if (typeof raw[key] === 'string') settings[key] = raw[key];
      }
      const size = Number(raw.fontSize);
      if (Number.isFinite(size)) settings.fontSize = clamp(Math.round(size), 12, 20);
    }
    return settings;
  }

  saveUiSettings() {
    storageSet('ui', this.uiSettings);
  }

  normalizeFontFamily(value) {
    const text = String(value ?? '').trim();
    if (!text) return '';
    return /[,"']/.test(text) ? text : `"${text}"`;
  }

  applyUiSettings() {
    if (!this.overlay) return;
    const settings = this.uiSettings;
    const values = {
      '--vqe-accent': settings.accent,
      '--vqe-text': settings.text,
      '--vqe-bg': settings.background,
      '--vqe-font': this.normalizeFontFamily(settings.fontFamily),
      '--vqe-font-size': `${settings.fontSize}px`,
    };
    for (const [name, value] of Object.entries(values)) {
      if (value) this.overlay.style.setProperty(name, value);
      else this.overlay.style.removeProperty(name);
    }
  }

  loadHidden() {
    const raw = storageGet('hidden', {});
    const hidden = { chat: [], message: [], character: [] };
    if (raw && typeof raw === 'object') {
      for (const scope of ['chat', 'message', 'character']) {
        if (Array.isArray(raw[scope])) {
          hidden[scope] = raw[scope].filter(path => Array.isArray(path) && path.length > 0);
        }
      }
    }
    return hidden;
  }

  saveHidden() {
    storageSet('hidden', this.hidden);
  }

  hiddenFor(scope = this.tab) {
    return this.hidden[scope] || [];
  }

  isPathHidden(path, scope = this.tab) {
    return this.hiddenFor(scope).some(
      prefix => prefix.length <= path.length && prefix.every((key, index) => key === null || key === path[index]),
    );
  }

  hidePath(path) {
    const scope = this.tab;
    if (!['chat', 'message', 'character'].includes(scope) || !path || path.length === 0) return;
    if (this.isPathHidden(path, scope)) return;

    // Keep narrower rules so removing a group restores the user's earlier filters.
    if (!path.includes(null)) {
      this.hidden[scope] = this.hiddenFor(scope).filter(prefix =>
        prefix.includes(null) || !path.every((key, index) => key === prefix[index]));
    }
    this.hidden[scope].push(path.slice());
    this.saveHidden();
    this.renderTree();
    this.renderFooter();
    if (this.tab === 'monitor') this.renderMonitor();
    this.toast(`已隐藏 ${hiddenLabel(path)}`, {
      type: 'info',
      action: { label: '撤销', onClick: () => this.unhidePath(path, scope) },
    });
  }

  unhidePath(path, scope = this.tab) {
    if (!['chat', 'message', 'character'].includes(scope)) return;
    const key = pathKey(path);
    this.hidden[scope] = this.hiddenFor(scope).filter(item => pathKey(item) !== key);
    this.saveHidden();
    this.renderTree();
    this.renderFooter();
    if (this.tab === 'monitor') this.renderMonitor();
  }

  clearHidden(scope = this.tab) {
    if (!['chat', 'message', 'character'].includes(scope)) return;
    this.hidden[scope] = [];
    this.saveHidden();
    this.renderTree();
    this.renderFooter();
    if (this.tab === 'monitor') this.renderMonitor();
    this.toast('当前范围的隐藏项已恢复', { type: 'success' });
  }

  openBranchFilter(path) {
    const body = el('div', { className: 'vqe-filter-sheet' });
    body.append(el('p', {
      className: 'vqe-hint',
      text: '选择要替换为「任意成员」的层级。仅隐藏匹配的分支及其子项，新成员也会生效。范围与单独隐藏相同，可在「过滤」中恢复。',
    }));
    const apply = makeButton('统一隐藏', { primary: true, icon: 'eye-off' });
    apply.disabled = true;
    let selected;
    // Only inspect sibling paths when opening this sheet, never on a poll.
    for (let index = path.length - 2; index >= 0; index -= 1) {
      const parent = getAtPath(this.store.data, path.slice(0, index));
      const tail = path.slice(index + 1);
      const members = entriesOf(parent).filter(([, value]) =>
        isContainer(value) && getAtPath(value, tail) !== undefined);
      if (!members.length) continue;
      const rule = path.slice();
      rule[index] = null;
      const radio = el('input', { type: 'radio', name: 'vqe-branch-level' });
      radio.addEventListener('change', () => {
        selected = rule;
        apply.disabled = false;
      });
      const examples = members.slice(0, 3).map(([key]) => String(key)).join('、');
      body.append(el('label', { className: 'vqe-filter-row' }, [
        radio,
        el('div', { className: 'vqe-filter-path', style: { whiteSpace: 'normal', overflowWrap: 'anywhere' } }, [
          el('div', { text: hiddenLabel(rule) }),
          el('div', { className: 'vqe-hint', text: `匹配 ${members.length} 项（${examples}${members.length > 3 ? '…' : ''}）` }),
        ]),
      ]));
    }
    apply.addEventListener('click', async () => {
      if (!selected) return;
      await this.closeSheet({ silent: true });
      this.hidePath(selected);
    });
    this.openSheet({
      kind: 'branch-filter', title: '隐藏同类分支', subtitle: pathToText(path), body,
      footer: [makeButton('取消', { action: 'sheet-close' }), apply], focus: false,
    });
  }

  openFilterSheet() {
    const scope = this.tab;
    if (!['chat', 'message', 'character'].includes(scope)) return;
    const scopeLabel = { chat: '聊天变量', message: '楼层变量', character: '角色变量' }[scope];
    const list = this.hiddenFor(scope);
    const body = el('div', { className: 'vqe-filter-sheet' });
    body.append(
      el('p', {
        className: 'vqe-hint',
        text: `当前范围：${scopeLabel}。隐藏只影响显示，不会修改或删除变量数据。`,
      }),
    );

    if (list.length === 0) {
      body.append(
        el('div', { className: 'vqe-monitor-empty' }, [
          el('div', { className: 'vqe-monitor-empty-icon' }, [iconNode('eye-off', 26)]),
          el('strong', { text: '当前范围没有隐藏变量' }),
          el('span', { text: '在变量行右侧的 ⋯ 菜单里选「隐藏变量」，就能把它收起来。' }),
        ]),
      );
    } else {
      const rows = el('div', { className: 'vqe-filter-list' });
      for (const path of list) {
        const row = el('div', { className: 'vqe-filter-row' }, [
          el('span', { className: 'vqe-type vqe-type-null', text: '×' }),
          el('span', {
            className: 'vqe-filter-path',
            style: path.includes(null) ? { whiteSpace: 'normal', overflowWrap: 'anywhere' } : null,
            title: path.includes(null) ? hiddenLabel(path) : pathToText(path),
            text: hiddenLabel(path),
          }),
        ]);
        const restore = makeButton('取消隐藏', {
          action: 'filter-unhide',
          className: 'vqe-btn small',
        });
        restore.dataset.path = JSON.stringify(path);
        row.append(restore);
        rows.append(row);
      }
      body.append(rows);
    }

    const footer = [
      makeButton('全部恢复', {
        action: 'filter-clear',
        icon: 'refresh',
      }),
      makeButton('完成', { action: 'sheet-close', primary: true, icon: 'check' }),
    ];

    this.openSheet({
      kind: 'filter',
      title: '变量过滤',
      subtitle: scopeLabel,
      body,
      footer,
      focus: false,
    });
  }

  openSettingsSheet() {
    const body = el('div', { className: 'vqe-settings' });
    body.append(
      el('div', { className: 'vqe-settings-section' }, [
        el('h4', { text: '界面颜色' }),
        el('p', { className: 'vqe-hint', text: '不选颜色时跟随酒馆主题；点「跟随」可恢复。' }),
      ]),
    );

    const colorField = (label, key, fallback) => {
      const row = el('div', { className: 'vqe-setting-row' });
      const copy = el('div', { className: 'vqe-setting-copy' }, [
        el('strong', { text: label }),
        el('span', { text: '跟随酒馆' }),
      ]);
      const control = el('div', { className: 'vqe-setting-control' });
      const input = el('input', {
        type: 'color',
        className: 'vqe-color-input',
        'aria-label': label,
      });
      input.value = this.uiSettings[key] || fallback;
      const follow = makeButton('跟随', {
        action: 'settings-clear-color',
        className: 'vqe-btn small',
      });
      follow.dataset.key = key;
      input.addEventListener('input', () => {
        this.uiSettings[key] = input.value;
        this.applyUiSettings();
        this.saveUiSettings();
      });
      control.append(input, follow);
      row.append(copy, control);
      return row;
    };

    body.append(
      colorField('主题色', 'accent', '#8fa8ff'),
      colorField('文字色', 'text', '#ececf2'),
      colorField('背景色', 'background', '#1b1b22'),
    );

    const fontSection = el('div', { className: 'vqe-settings-section' }, [
      el('h4', { text: '字体' }),
      el('p', { className: 'vqe-hint', text: '留空跟随酒馆；也可以直接输入 CSS 字体名。' }),
    ]);

    const fontInput = el('input', {
      className: 'vqe-input',
      type: 'text',
      list: 'vqe-font-list',
      placeholder: '例如："Microsoft YaHei", sans-serif',
      autocomplete: 'off',
      spellcheck: 'false',
      'aria-label': '界面字体',
    });
    fontInput.value = this.uiSettings.fontFamily;
    fontInput.addEventListener('input', () => {
      this.uiSettings.fontFamily = fontInput.value;
      this.applyUiSettings();
      this.saveUiSettings();
    });

    const fontList = el('datalist', { id: 'vqe-font-list' });
    for (const value of [
      'system-ui, -apple-system, "Segoe UI", "Microsoft YaHei", sans-serif',
      '"Microsoft YaHei", "PingFang SC", sans-serif',
      '"Noto Sans SC", "Source Han Sans SC", sans-serif',
      '"Songti SC", "SimSun", serif',
      '"KaiTi", "STKaiti", serif',
    ]) {
      fontList.append(el('option', { value }));
    }

    const sizeRow = el('div', { className: 'vqe-setting-row' });
    const sizeCopy = el('div', { className: 'vqe-setting-copy' }, [
      el('strong', { text: '字号' }),
      el('span', { text: '只影响这个面板' }),
    ]);
    const sizeControl = el('div', { className: 'vqe-setting-control' });
    const range = el('input', {
      type: 'range',
      min: '12',
      max: '20',
      step: '1',
      className: 'vqe-range',
      'aria-label': '界面字号',
    });
    range.value = String(this.uiSettings.fontSize);
    const rangeValue = el('span', { className: 'vqe-range-value', text: `${this.uiSettings.fontSize}px` });
    range.addEventListener('input', () => {
      const size = clamp(Number(range.value) || 15, 12, 20);
      this.uiSettings.fontSize = size;
      rangeValue.textContent = `${size}px`;
      this.applyUiSettings();
      this.saveUiSettings();
    });
    sizeControl.append(range, rangeValue);
    sizeRow.append(sizeCopy, sizeControl);

    body.append(fontSection, el('div', { className: 'vqe-setting-field' }, [fontInput, fontList]), sizeRow);

    const footer = [
      makeButton('恢复默认', { action: 'settings-reset', icon: 'refresh' }),
      makeButton('使用说明', { action: 'settings-help', icon: 'help' }),
      makeButton('完成', { action: 'sheet-close', primary: true, icon: 'check' }),
    ];

    this.openSheet({
      kind: 'settings',
      title: '界面设置',
      subtitle: '颜色与字体',
      body,
      footer,
      focus: false,
    });
  }

  /* ------------------------------------------------------------------ */
  /* 数据装载                                                           */
  /* ------------------------------------------------------------------ */

  async setTab(tab) {
    if (!['chat', 'message', 'character', 'monitor'].includes(tab)) return;
    if (this.tab === tab) {
      if (tab === 'monitor') {
        this.monitorUnseen = 0;
        this.renderTabs();
      }
      return;
    }

    await this.closeSheet({ silent: true });
    await this.store.flush();
    if (this.searchTimer) {
      clearTimeout(this.searchTimer);
      this.searchTimer = null;
    }
    if (this.tab !== 'monitor') this.expandedByKey.set(this.expansionKey(), this.expanded);

    this.tab = tab;
    storageSet('tab', tab);
    this.search = '';
    this.searchInput.value = '';
    this.renderSearchClear();

    if (tab === 'monitor') {
      this.monitorUnseen = 0;
      this.monitor.clearActiveMessage();
      this.render();
      return;
    }

    if (tab === 'message') {
      this.refreshMessages();
      const latest = latestMessageId(this.messages);
      if (this.messageId < 0 || !this.messages.some(message => message.id === this.messageId)) {
        this.messageId = latest;
      }
      this.swipeIndex = this.messageId >= 0 ? getSwipeInfo(this.messageId).current : 0;
      this.followLatest = this.messageId === latest;
      this.followSwipe = true;
    } else {
      this.monitor.clearActiveMessage();
    }

    await this.loadCurrent();
  }

  expansionKey() {
    if (this.store.scope === 'character') {
      return `${this.store.chatId}:character:${getCharacterKey(getCharacterInfo())}:${this.store.key}`;
    }
    return `${this.store.chatId}:${this.store.key}`;
  }

  async loadCurrent() {
    this.expandedByKey.set(this.expansionKey(), this.expanded);

    if (this.tab === 'message') {
      if (this.messageId >= 0 && this.messages.some(message => message.id === this.messageId)) {
        const info = getSwipeInfo(this.messageId);
        this.swipeIndex = clamp(this.swipeIndex, 0, Math.max(0, info.count - 1));
        await this.store.load('message', { messageId: this.messageId, swipeIndex: this.swipeIndex });
      } else {
        await this.store.load('message', { messageId: -1, swipeIndex: 0 });
      }
    } else if (this.tab === 'character') {
      await this.store.load('character');
    } else {
      await this.store.load('chat');
    }

    this.expanded = this.expandedByKey.get(this.expansionKey()) || new Set([pathKey([])]);
    if (this.tab === 'message' && this.messageId >= 0) {
      this.monitor.setActiveMessage(this.messageId, this.swipeIndex);
    } else {
      this.monitor.clearActiveMessage();
    }
    if (this.body) this.body.scrollTop = 0;
    this.render();
  }

  refreshMessages() {
    const next = listMessages();
    const signature = next.map(message => `${message.id}:${message.swipes}:${message.hasVariables ? 1 : 0}`).join('|');
    const changed = signature !== this.messageSignature;

    this.messages = next;
    this.messageSignature = signature;

    if (changed) this.renderFloorSelect();

    if (this.tab === 'message') {
      if (next.length === 0) {
        this.messageId = -1;
      } else if (!next.some(message => message.id === this.messageId)) {
        const oldId = this.messageId;
        const after = next.find(message => message.id >= oldId);
        this.messageId = after ? after.id : next[next.length - 1].id;
      }

      if (this.followLatest) {
        this.messageId = latestMessageId(next);
        if (this.messageId >= 0) this.swipeIndex = getSwipeInfo(this.messageId).current;
      } else if (this.messageId >= 0) {
        const info = getSwipeInfo(this.messageId);
        this.swipeIndex = clamp(this.swipeIndex, 0, Math.max(0, info.count - 1));
      }
    }

    this.renderFloor();
    return changed;
  }

  /* ------------------------------------------------------------------ */
  /* 事件同步                                                           */
  /* ------------------------------------------------------------------ */

  startSync() {
    this.stopSync();
    const types = tavernEventTypes();

    const bind = (name, handler) => {
      const type = types[name];
      if (type) this.unsubs.push(onTavernEvent(type, handler));
    };

    bind('CHAT_CHANGED', () => this.onChatChanged());
    bind('MESSAGE_DELETED', () => this.onMessagesChanged('deleted'));
    bind('MESSAGE_SWIPED', messageId => this.onMessageSwiped(messageId));
    bind('MESSAGE_UPDATED', messageId => this.onMessageUpdated(messageId));
    bind('MESSAGE_EDITED', messageId => this.onMessageUpdated(messageId));
    bind('MESSAGE_RECEIVED', () => this.onMessagesChanged('new'));
    bind('MESSAGE_SENT', () => this.onMessagesChanged('new'));
    bind('GENERATION_ENDED', () => this.onMessagesChanged('new'));

    this.pollTimer = window.setInterval(() => this.maybeSync(), 2000);
  }

  stopSync() {
    for (const unsubscribe of this.unsubs) {
      try {
        unsubscribe();
      } catch {
        /* ignore */
      }
    }
    this.unsubs = [];
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
  }

  onVisibility() {
    if (document.hidden) this.store.flush().catch(() => {});
    else if (this.isOpen) this.maybeSync(true);
  }

  async onChatChanged() {
    if (!this.isOpen) return;
    const wasDirty = this.store.isDirty;
    this.store.abortPending();
    await this.closeSheet({ silent: true, flush: false });

    this.messageSignature = '';
    this.expandedByKey.clear();
    this.expanded = new Set([pathKey([])]);
    this.search = '';
    this.searchInput.value = '';
    this.renderSearchClear();
    if (this.searchTimer) {
      clearTimeout(this.searchTimer);
      this.searchTimer = null;
    }
    this.monitorUnseen = 0;
    this.monitorQuery = '';
    this.monitorShowTechnical = false;
    if (this.monitorQueryTimer) {
      clearTimeout(this.monitorQueryTimer);
      this.monitorQueryTimer = null;
    }
    this.monitor.reset();

    this.refreshMessages();
    if (this.tab === 'message') {
      this.followLatest = true;
      this.messageId = latestMessageId(this.messages);
      this.swipeIndex = this.messageId >= 0 ? getSwipeInfo(this.messageId).current : 0;
    }

    await this.loadCurrent();
    if (wasDirty) this.toast('聊天已切换，未保存的修改已丢弃', { type: 'warning' });
    else this.toast('已切换聊天', { type: 'info' });
  }

  async onMessagesChanged(reason) {
    if (!this.isOpen || this.tab !== 'message') {
      this.refreshMessages();
      return;
    }

    const oldId = this.messageId;
    const oldLatest = latestMessageId(this.messages);
    this.refreshMessages();
    const newLatest = latestMessageId(this.messages);

    if (this.messages.length === 0) {
      await this.loadCurrent();
      return;
    }

    if (this.messageId !== oldId) {
      if (this.sheetKind) await this.closeSheet({ silent: true });
      await this.loadCurrent();
      this.toast('当前楼层已变化，已跳到最近的楼层', { type: 'info' });
      return;
    }

    if (reason === 'new' && this.followLatest && newLatest !== oldLatest) {
      if (this.sheetKind) {
        this.followLatest = false;
        this.renderFloor();
        this.toast('有新楼层，编辑完成后点「最新」跳过去', { type: 'info' });
        return;
      }
      await this.selectFloor(newLatest, { follow: true });
      return;
    }

    this.renderFloor();
    this.renderNotice();
    this.render();
    if (reason === 'new' && !this.followLatest) this.toast('有新楼层，点「最新」跳过去', { type: 'info' });
  }

  onMessageSwiped(messageId) {
    if (this.isOpen && this.tab === 'monitor' && this.monitor.mvuRepairs.size) this.renderMonitor();
    if (!this.isOpen || this.tab !== 'message') return;
    if (Number(messageId) !== this.messageId) return;
    if (this.sheetKind) {
      this.syncPending = true;
      return;
    }
    const info = getSwipeInfo(this.messageId);
    if (this.swipeIndex >= info.count) {
      this.swipeIndex = Math.max(0, info.count - 1);
      this.loadCurrent();
      return;
    }
    if (this.followSwipe && info.current !== this.swipeIndex) {
      this.swipeIndex = info.current;
      this.loadCurrent();
      return;
    }
    this.renderFloor();
  }

  onMessageUpdated(messageId) {
    if (!this.isOpen || this.tab !== 'message') return;
    if (Number(messageId) !== this.messageId) return;
    this.maybeSync(true);
    this.renderFloor();
  }

  async maybeSync(force = false) {
    if (!this.isOpen || document.hidden || this.tab === 'monitor') return;
    if (this.store.chatId && getChatId() !== this.store.chatId) {
      await this.onChatChanged();
      return;
    }
    if (
      this.tab === 'character' &&
      this.store.characterKey &&
      this.store.characterKey !== getCharacterKey(getCharacterInfo())
    ) {
      if (this.sheetKind) await this.closeSheet({ silent: true });
      await this.loadCurrent();
      this.toast('角色已切换', { type: 'info' });
      return;
    }
    if (this.sheetKind && this.sheetKind !== 'help') {
      this.syncPending = true;
      return;
    }
    if (this.store.isDirty || this.store.isSaving) {
      this.syncPending = true;
      return;
    }

    if (this.tab === 'message') {
      const loadedMessageId = this.store.messageId;
      this.refreshMessages();
      if (this.store.messageId !== loadedMessageId) {
        await this.loadCurrent();
        return;
      }
      if (this.messageId < 0 || !this.messages.some(message => message.id === this.messageId)) {
        await this.loadCurrent();
        return;
      }
    }

    let external = {};
    try {
      if (this.tab === 'message') external = readMessageVariables(this.messageId, this.swipeIndex);
      else if (this.tab === 'character') external = readCharacterVariables();
      else external = readChatVariables();
    } catch {
      return;
    }
    if (!isContainer(external)) external = {};

    if (safeStringify(external) !== safeStringify(this.store.data)) {
      this.store.reloadFromExternal(external);
      this.render();
      if (force) this.toast('已同步外部修改', { type: 'info' });
    }
    this.syncPending = false;
  }

  /* ------------------------------------------------------------------ */
  /* 渲染                                                               */
  /* ------------------------------------------------------------------ */

  render() {
    if (!this.mounted) return;
    this.searchRow.hidden = this.tab === 'monitor';
    if (this.quickbar) this.quickbar.hidden = this.tab === 'monitor';
    this.renderTabs();
    this.renderFloor();
    this.renderNotice();
    if (this.tab === 'monitor') this.renderMonitor();
    else this.renderTree();
    this.renderQuickbar();
    this.renderFooter();
    this.renderStatus();
    this.renderHistoryButtons();
    this.renderSearchClear();
  }

  computeQuickStats() {
    const stats = { leaves: 0, numbers: 0, booleans: 0, containers: 0 };
    if (!hasOpenChat() || !isContainer(this.store.data)) return stats;
    if (this.tab === 'character' && (!getCharacterInfo() || !isCharacterWritable())) return stats;
    if (this.tab === 'message' && (this.messageId < 0 || this.messages.length === 0)) return stats;

    const walk = (node, path) => {
      for (const [key, value] of entriesOf(node)) {
        const currentPath = [...path, key];
        if (this.isPathHidden(currentPath, this.tab)) continue;
        if (isContainer(value)) {
          stats.containers += 1;
          walk(value, currentPath);
        } else {
          stats.leaves += 1;
          const type = typeOf(value);
          if (type === 'number') stats.numbers += 1;
          else if (type === 'boolean') stats.booleans += 1;
        }
      }
    };
    walk(this.store.data, []);
    return stats;
  }

  renderQuickbar() {
    if (!this.quickbar || this.tab === 'monitor') return;
    const stats = this.computeQuickStats();
    if (this.quickbarStats) {
      if (!hasOpenChat() || !isContainer(this.store.data)) {
        this.quickbarStats.textContent = '等待数据';
      } else if (this.search) {
        this.quickbarStats.textContent = `搜索模式 · ${stats.leaves} 项`;
      } else if (this.quickFilterNumericBool) {
        this.quickbarStats.textContent = `仅数字/布尔 · ${stats.numbers} 数字 · ${stats.booleans} 布尔`;
      } else {
        this.quickbarStats.textContent = `${stats.leaves} 项 · ${stats.numbers} 数字 · ${stats.booleans} 布尔`;
      }
    }
    if (this.quickFilterBtn) {
      this.quickFilterBtn.classList.toggle('is-active', this.quickFilterNumericBool);
      this.quickFilterBtn.setAttribute('aria-pressed', String(this.quickFilterNumericBool));
    }
    const treeReady = hasOpenChat() && isContainer(this.store.data) && getRootCount(this.store.data) > 0;
    if (this.expandAllBtn) this.expandAllBtn.disabled = !treeReady;
    if (this.collapseAllBtn) this.collapseAllBtn.disabled = !treeReady;
  }

  expandAll() {
    if (!isContainer(this.store.data)) return;
    if (this.search) {
      this.search = '';
      this.searchInput.value = '';
      this.renderSearchClear();
    }
    const next = new Set([pathKey([])]);
    const walk = (node, path) => {
      for (const [key, value] of entriesOf(node)) {
        const currentPath = [...path, key];
        if (this.isPathHidden(currentPath, this.tab)) continue;
        if (isContainer(value)) {
          next.add(pathKey(currentPath));
          walk(value, currentPath);
        }
      }
    };
    walk(this.store.data, []);
    this.expanded = next;
    this.renderTree();
  }

  collapseAll() {
    if (this.search) {
      this.search = '';
      this.searchInput.value = '';
      this.renderSearchClear();
    }
    this.expanded = new Set([pathKey([])]);
    this.renderTree();
  }

  toggleQuickFilter() {
    this.quickFilterNumericBool = !this.quickFilterNumericBool;
    if (this.quickFilterNumericBool && isContainer(this.store.data)) {
      const expandMatching = (node, path) => {
        let matched = false;
        for (const [key, value] of entriesOf(node)) {
          const currentPath = [...path, key];
          if (this.isPathHidden(currentPath, this.tab)) continue;
          const t = typeOf(value);
          if (t === 'number' || t === 'boolean') {
            matched = true;
          } else if (isContainer(value)) {
            if (expandMatching(value, currentPath)) {
              this.expanded.add(pathKey(currentPath));
              matched = true;
            }
          }
        }
        return matched;
      };
      expandMatching(this.store.data, []);
    }
    this.renderTree();
    this.renderQuickbar();
  }

  renderTabs() {
    if (this.searchInput) {
      this.searchInput.placeholder =
        {
          chat: '搜索变量名或值，例如：生命值',
          message: '搜索楼层变量名或值',
          character: '搜索角色变量名或值',
        }[this.tab] || '搜索变量名或值';
    }
    for (const button of this.tabButtons) {
      const active = button.dataset.tab === this.tab;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-selected', String(active));
    }

    if (this.monitorBadge) {
      const count = this.monitorUnseen;
      this.monitorBadge.hidden = count === 0 || this.tab === 'monitor';
      this.monitorBadge.textContent = count > 99 ? '99+' : String(count);
    }
  }

  renderFloorSelect() {
    if (!this.floorSelect) return;
    const current = String(this.messageId);
    this.floorSelect.replaceChildren();

    if (this.messages.length === 0) {
      const option = document.createElement('option');
      option.value = '-1';
      option.textContent = '还没有消息';
      option.disabled = true;
      this.floorSelect.append(option);
      this.floorSelect.disabled = true;
      return;
    }

    this.floorSelect.disabled = false;
    for (const message of this.messages) {
      const option = document.createElement('option');
      option.value = String(message.id);
      option.textContent = `第 ${message.id + 1} 楼 · ${message.isUser ? '我' : message.name}${
        message.preview ? ` · ${message.preview}` : ''
      }`;
      this.floorSelect.append(option);
    }
    if (this.messages.some(message => String(message.id) === current)) {
      this.floorSelect.value = current;
    }
  }

  renderFloor() {
    if (!this.floorBar) return;
    const messageMode = this.tab === 'message';
    this.floorBar.hidden = !messageMode;
    this.swipesBar.hidden = true;
    if (!messageMode) return;

    if (this.floorSelect && this.floorSelect.options.length === 0) this.renderFloorSelect();
    if (this.floorSelect && this.messages.length > 0) {
      this.floorSelect.value = String(this.messageId);
    }

    const index = this.messages.findIndex(message => message.id === this.messageId);
    const message = index >= 0 ? this.messages[index] : null;
    const info = this.messageId >= 0 ? getSwipeInfo(this.messageId) : { count: 0, current: 0 };
    const latest = latestMessageId(this.messages);

    if (this.floorMeta) {
      if (!message) {
        this.floorMeta.textContent = this.messages.length ? '请选择楼层' : '当前聊天还没有可编辑的消息';
      } else {
        this.floorMeta.textContent = `第 ${message.id + 1} 楼 · ${message.isUser ? '我' : message.name} · Swipe ${
          this.swipeIndex + 1
        }/${Math.max(1, info.count)}`;
      }
    }

    const prevButton = this.floorBar.querySelector('[data-act="prev-floor"]');
    const nextButton = this.floorBar.querySelector('[data-act="next-floor"]');
    const latestButton = this.floorBar.querySelector('[data-act="latest-floor"]');
    if (prevButton) prevButton.disabled = index <= 0;
    if (nextButton) nextButton.disabled = index < 0 || index >= this.messages.length - 1;
    if (latestButton) {
      latestButton.classList.toggle('is-active', this.messageId === latest);
      latestButton.disabled = this.messages.length === 0;
    }

    if (!message || info.count <= 1) return;

    this.swipesBar.hidden = false;
    this.swipesBar.replaceChildren(
      el('span', { className: 'vqe-swipes-label', text: 'Swipe' }),
      ...Array.from({ length: info.count }, (_, swipe) => {
        const button = el('button', {
          type: 'button',
          className: `vqe-swipe${swipe === this.swipeIndex ? ' is-active' : ''}`,
          text: String(swipe + 1),
          title: `Swipe ${swipe + 1}`,
        });
        button.dataset.swipe = String(swipe);
        return button;
      }),
    );
  }

  renderNotice() {
    if (!this.noticeEl) return;
    this.noticeEl.hidden = true;
    this.noticeEl.replaceChildren();

    const setNotice = (kind, icon, title, text, actions = []) => {
      this.noticeEl.hidden = false;
      this.noticeEl.className = `vqe-notice is-${kind}`;
      const content = el('div', { className: 'vqe-notice-content' }, [
        el('strong', { text: title }),
        el('span', { text }),
      ]);
      const actionWrap = el('div', { className: 'vqe-notice-actions' });
      for (const action of actions) {
        const button = el('button', {
          type: 'button',
          className: 'vqe-notice-btn',
          text: action.label,
        });
        button.dataset.act = action.action;
        actionWrap.append(button);
      }
      this.noticeEl.append(iconNode(icon, 17), content, actionWrap);
    };

    if (!hasOpenChat()) {
      setNotice('info', 'chat', '还没有打开聊天', '先打开一个角色聊天，再回来编辑变量。');
      return;
    }

    if (this.tab === 'character') {
      const character = getCharacterInfo();
      if (!character) {
        setNotice('info', 'user', '还没有打开角色卡', '打开一个角色后，才能查看角色变量。');
      } else if (!isCharacterWritable()) {
        setNotice(
          'warn',
          'warning',
          '角色变量是只读的',
          '保存角色变量需要酒馆助手（JS-Slash-Runner）。',
        );
      }
      return;
    }

    if (this.tab === 'monitor') return;

    if (this.store.status.state === 'error') {
      setNotice('error', 'warning', '保存失败', this.store.status.error?.message || '请稍后重试', [
        { label: '重试', action: 'retry-save' },
      ]);
      return;
    }

    if (this.tab === 'message') {
      if (this.messages.length === 0) {
        setNotice('info', 'chat', '没有可编辑的楼层', '当前聊天还没有消息。');
        return;
      }

      const message = this.messages.find(item => item.id === this.messageId);
      const count = getRootCount(this.store.data);
      if (count === 0) {
        const index = this.messages.findIndex(item => item.id === this.messageId);
        const previous = [...this.messages.slice(0, index)].reverse().find(item => item.hasVariables);
        const actions = [];
        if (previous) actions.push({ label: `复制第 ${previous.id + 1} 楼`, action: 'copy-prev-floor' });
        actions.push({ label: '新建空变量', action: 'init-message-vars' });
        setNotice(
          'warn',
          'info',
          `第 ${this.messageId + 1} 楼还没有变量`,
          '可以直接新建，或把上一楼的变量复制过来。',
          actions,
        );
        return;
      }

      const latest = latestMessageId(this.messages);
      if (message && this.messageId !== latest) {
        setNotice(
          'warn',
          'info',
          '正在编辑历史楼层',
          '修改只作用于这一楼，不会同步到最新楼。',
          [{ label: '跳到最新', action: 'goto-latest' }],
        );
      }
    }
  }

  renderTree() {
    if (!this.tree) return;
    const scrollTop = this.body ? this.body.scrollTop : 0;
    this.tree.replaceChildren();
    this.rowMap.clear();

    if (!hasOpenChat()) {
      this.renderEmpty({
        icon: 'chat',
        title: '还没有打开聊天',
        text: '打开一个角色聊天后，这里会显示它的变量。',
      });
      return;
    }

    if (this.tab === 'message' && (this.messageId < 0 || this.messages.length === 0)) {
      this.renderEmpty({
        icon: 'layers',
        title: '没有可编辑的楼层',
        text: '当前聊天还没有消息，先聊一句再回来。',
      });
      return;
    }

    if (this.tab === 'character') {
      const character = getCharacterInfo();
      if (!character) {
        this.renderEmpty({
          icon: 'user',
          title: '还没有打开角色卡',
          text: '打开一个角色后，这里会显示它自己的变量。',
        });
        return;
      }
      if (!isCharacterWritable()) {
        this.renderEmpty({
          icon: 'warning',
          title: '角色变量需要酒馆助手',
          text: '安装酒馆助手（JS-Slash-Runner）后，才能保存角色变量。',
        });
        return;
      }
    }

    if (this.search) {
      this.renderSearch();
      if (this.body) this.body.scrollTop = scrollTop;
      return;
    }

    if (!isContainer(this.store.data)) {
      this.renderEmpty({
        icon: 'code',
        title: '变量根不是对象',
        text: '请用 JSON 模式查看和修改。',
        actions: [{ label: '打开 JSON', action: 'open-json' }],
      });
      return;
    }

    const rootCount = getRootCount(this.store.data);
    if (rootCount === 0) {
      const isMessage = this.tab === 'message';
      this.renderEmpty({
        icon: 'code',
        title: isMessage ? '这一楼还没有变量' : '当前聊天还没有变量',
        text: isMessage ? '可以新建空变量，或从上一楼复制。' : '新建第一个变量，或从 JSON 导入。',
        actions: [
          { label: '新建变量', action: 'add-root' },
          ...(isMessage ? [{ label: '新建空变量', action: 'init-message-vars' }] : []),
          { label: '打开 JSON', action: 'open-json' },
        ],
      });
      return;
    }

    let rendered = 0;
    let truncated = false;

    const hasQuickMatch = (value, path) => {
      if (this.isPathHidden(path, this.tab)) return false;
      const t = typeOf(value);
      if (t === 'number' || t === 'boolean') return true;
      if (isContainer(value)) {
        return entriesOf(value).some(([k, v]) => hasQuickMatch(v, [...path, k]));
      }
      return false;
    };

    const walk = (node, path, depth) => {
      for (const [key, value] of entriesOf(node)) {
        if (rendered >= MAX_ROWS) {
          truncated = true;
          return;
        }
        const currentPath = [...path, key];
        if (this.isPathHidden(currentPath, this.tab)) continue;
        if (this.quickFilterNumericBool && !hasQuickMatch(value, currentPath)) continue;
        const container = isContainer(value);
        const expanded = container && this.expanded.has(pathKey(currentPath));
        const row = this.makeRow(key, value, currentPath, depth, Array.isArray(node), expanded);
        this.tree.append(row);
        this.rowMap.set(pathKey(currentPath), row);
        rendered += 1;

        if (container && expanded) walk(value, currentPath, depth + 1);
      }
    };

    walk(this.store.data, [], 0);

    if (rendered === 0 && rootCount > 0) {
      if (this.quickFilterNumericBool) {
        this.renderEmpty({
          icon: 'sliders',
          title: '没有匹配的数字或布尔变量',
          text: '当前筛选仅显示数字和布尔类型，切换回全部即可查看其他变量。',
          actions: [{ label: '显示全部变量', action: 'toggle-quick-filter' }],
        });
      } else {
        this.renderEmpty({
          icon: 'eye-off',
          title: '变量都被隐藏了',
          text: '可以在「过滤」里取消隐藏，或点下面的按钮恢复全部。',
          actions: [
            { label: '管理过滤', action: 'open-filter' },
            { label: '全部恢复', action: 'filter-clear' },
          ],
        });
      }
      this.renderQuickbar();
      return;
    }

    if (truncated) {
      this.tree.append(
        el('div', {
          className: 'vqe-truncated',
          text: `内容较多，只显示前 ${MAX_ROWS} 行；用搜索可以更快找到变量。`,
        }),
      );
    }
    this.renderQuickbar();
    if (this.body) this.body.scrollTop = scrollTop;
  }

  makeRow(key, value, path, depth, isArrayParent, expanded) {
    const type = typeOf(value);
    const container = isContainer(value);
    const canEdit = this.canEditCurrent();
    const row = el('div', {
      className: `vqe-row${container ? ' is-container' : ' is-leaf'}${expanded ? ' is-expanded' : ''}`,
      role: 'treeitem',
      title: pathToText(path),
    });
    row.dataset.path = JSON.stringify(path);
    row.dataset.type = type;
    row.style.setProperty('--vqe-depth', String(Math.min(depth, 12)));
    if (container) row.setAttribute('aria-expanded', String(Boolean(expanded)));

    const caret = el('span', {
      className: `vqe-caret${container ? '' : ' is-leaf'}`,
      'data-act': 'toggle',
      'aria-hidden': 'true',
    });
    caret.append(iconNode('chevron', 12));

    const keyEl = el('span', {
      className: 'vqe-key',
      text: isArrayParent ? `[${key}]` : String(key),
    });

    const valueEl = el('span', {
      className: `vqe-value vqe-value-${type}`,
      text: previewOf(value),
    });

    let inlineCtrl = null;
    if (type === 'boolean') {
      const toggleBtn = el('button', {
        type: 'button',
        className: `vqe-inline-toggle${value ? ' is-on' : ''}`,
        'data-act': 'inline-toggle',
        role: 'switch',
        'aria-checked': String(Boolean(value)),
        'aria-label': `切换 ${key}`,
        title: `点击切换为 ${!value}`,
        disabled: !canEdit,
      });
      toggleBtn.append(
        el('span', { className: 'vqe-inline-toggle-track' }, [
          el('span', { className: 'vqe-inline-toggle-thumb' }),
        ]),
      );
      inlineCtrl = toggleBtn;
    } else if (type === 'number') {
      const stepper = el('div', { className: 'vqe-inline-stepper' });
      const decBtn = el('button', {
        type: 'button',
        className: 'vqe-inline-step',
        'data-act': 'inline-dec',
        'aria-label': `${key} 减 1`,
        title: '-1',
        disabled: !canEdit,
      });
      decBtn.append(iconNode('minus', 12));
      const incBtn = el('button', {
        type: 'button',
        className: 'vqe-inline-step',
        'data-act': 'inline-inc',
        'aria-label': `${key} 加 1`,
        title: '+1',
        disabled: !canEdit,
      });
      incBtn.append(iconNode('plus', 12));
      stepper.append(decBtn, incBtn);
      inlineCtrl = stepper;
    }

    const more = el('button', {
      type: 'button',
      className: 'vqe-more',
      'data-act': 'row-actions',
      'aria-label': '变量操作',
      title: '变量操作',
    });
    more.append(iconNode('more', 16));

    row.append(caret, keyEl, valueEl);
    if (inlineCtrl) row.append(inlineCtrl);
    row.append(more);
    return row;
  }

  renderSearch() {
    const matches = collectMatches(this.store.data, this.search, 300);
    const items = matches.items.filter(item => !this.isPathHidden(item.path, this.tab));
    const truncated = matches.truncated;
    const head = el('div', { className: 'vqe-search-head' }, [
      el('span', { text: items.length ? `找到 ${items.length} 个结果` : '没有匹配的变量' }),
      truncated ? el('span', { className: 'vqe-search-note', text: '只显示前 300 条' }) : null,
    ]);
    this.tree.append(head);

    if (items.length === 0) {
      this.renderEmpty({
        icon: 'search',
        title: '没有匹配的变量',
        text: '试试只输入变量名的一部分，或换一个关键词。',
        actions: [{ label: '清空搜索', action: 'clear-search' }],
      });
      return;
    }

    for (const item of items) {
      const result = el('div', {
        className: `vqe-result${item.exact ? ' is-exact' : ''}`,
        role: 'button',
        tabindex: '0',
        title: pathToText(item.path),
      });
      result.dataset.path = JSON.stringify(item.path);

      const main = el('div', { className: 'vqe-result-main' }, [
        el('div', { className: 'vqe-result-path' }, [
          item.exact ? el('span', { className: 'vqe-exact-badge', text: '精确' }) : null,
          el('span', { text: compactPath(item.path) }),
        ]),
        el('div', { className: 'vqe-result-value' }, [
          el('span', { text: previewOf(item.value) }),
        ]),
      ]);

      const locate = el('button', {
        type: 'button',
        className: 'vqe-result-locate',
        'data-act': 'result-locate',
        'aria-label': '在树中定位',
        title: '在树中定位',
      });
      locate.append(iconNode('locate', 16));
      result.append(main, locate);
      this.tree.append(result);
    }
  }

  renderEmpty({ icon, title, text, actions = [] }) {
    const wrap = el('div', { className: 'vqe-empty' });
    const iconWrap = el('div', { className: 'vqe-empty-icon' });
    iconWrap.append(iconNode(icon, 30));
    wrap.append(
      iconWrap,
      el('h3', { text: title }),
      el('p', { text }),
    );
    if (actions.length) {
      const actionWrap = el('div', { className: 'vqe-empty-actions' });
      for (const action of actions) {
        actionWrap.append(makeButton(action.label, { action: action.action, className: 'vqe-btn small' }));
      }
      wrap.append(actionWrap);
    }
    this.tree.append(wrap);
  }

  isTechnicalEntry(entry) {
    const top = String(entry.path[0] ?? '');
    return top.startsWith('_') || TECHNICAL_TOP_KEYS.has(top) || pathToText(entry.path).includes('_post_process');
  }

  collectRepairContexts() {
    if (!hasOpenChat()) return [];
    const contexts = [];
    const seen = new Set();
    const add = context => {
      const key = `${context.scope}|${context.messageId ?? ''}|${context.swipeIndex ?? ''}`;
      if (seen.has(key)) return;
      seen.add(key);
      contexts.push(context);
    };

    const parseMessageKey = key => {
      const [kind, messageId, swipeIndex] = String(key || '').split(':');
      if (kind !== 'message') return null;
      return { messageId: Number(messageId), swipeIndex: Number(swipeIndex) };
    };

    const chatId = getChatId();

    if (this.monitor.chatId !== chatId) return [];
    if (this.monitor.latestKey) {
      const parsed = parseMessageKey(this.monitor.latestKey);
      const data = this.monitor.snapshots.get(this.monitor.latestKey);
      if (parsed && isContainer(data)) {
        add({
          scope: 'message',
          ...parsed,
          chatId,
          label: `第 ${parsed.messageId + 1} 楼`,
          data,
        });
      }
    }

    if (this.monitor.activeKey && this.monitor.activeKey !== this.monitor.latestKey) {
      const parsed = parseMessageKey(this.monitor.activeKey);
      const data = this.monitor.snapshots.get(this.monitor.activeKey);
      if (parsed && isContainer(data)) {
        add({
          scope: 'message',
          ...parsed,
          chatId,
          label: `第 ${parsed.messageId + 1} 楼（历史）`,
          data,
        });
      }
    }

    return contexts;
  }

  collectRepairIssues() {
    const issues = [];
    const seen = new Set();
    const include = found => {
      if (found.truncated) issues.truncated = true;
      for (const issue of found) {
        if (seen.has(issue.id) || this.ignoredRepairs.has(issue.id)) continue;
        if (this.isPathHidden(issue.path, issue.scope)) continue;
        seen.add(issue.id);
        issues.push(issue);
      }
    };
    const diagnosed = new Map();
    for (const record of this.monitor.mvuRepairs.values()) {
      if (!this.monitor.isCurrentMvuRepair(record)) continue;
      include(record.issues);
      diagnosed.set(record.messageId, record);
    }
    for (const context of this.collectRepairContexts()) {
      const record = diagnosed.get(context.messageId);
      const skipStatData = Boolean(record && record.swipeIndex === context.swipeIndex);
      // A just-written floor can be newer than the monitor snapshot.
      if (skipStatData && safeStringify(context.data.stat_data) !== record.text) {
        context.data = readMessageVariables(context.messageId, context.swipeIndex);
      }
      const entries = this.monitor.entries.filter(entry => {
        if (entry.scope !== context.scope) return false;
        if (context.scope === 'message') {
          return (
            entry.messageId === context.messageId &&
            entry.swipeIndex === context.swipeIndex
          );
        }
        return true;
      });
      const entrySignature = `${skipStatData}:${entries.length}:${entries[0]?.id ?? ''}:${entries[entries.length - 1]?.id ?? ''}`;
      let found =
        context.data && typeof context.data === 'object'
          ? this.repairCache.get(context.data)
          : null;
      if (!found || found.entrySignature !== entrySignature) {
        found = detectVariableIssues(context.data, {
          scope: context.scope,
          messageId: context.messageId,
          swipeIndex: context.swipeIndex,
          chatId: context.chatId,
          characterKey: context.characterKey,
          label: context.label,
          skipStatData,
          entries,
        });
        found.entrySignature = entrySignature;
        if (context.data && typeof context.data === 'object') {
          this.repairCache.set(context.data, found);
        }
      }
      include(found);
    }
    const rank = { error: 0, warning: 1, info: 2 };
    issues.sort((left, right) => {
      const severity = (rank[left.severity] ?? 9) - (rank[right.severity] ?? 9);
      if (severity !== 0) return severity;
      const confidence = (left.confidence === 'high' ? 0 : 1) - (right.confidence === 'high' ? 0 : 1);
      if (confidence !== 0) return confidence;
      return String(left.title).localeCompare(String(right.title), 'zh-Hans-CN');
    });
    return issues;
  }

  openRepairSheet(issue) {
    const body = el('div', { className: 'vqe-repair' });
    const targetPath = issue.targetPath || issue.path;
    const isSet = issue.repairKind === 'set';
    const isUnwrap = issue.repairKind === 'unwrap';
    const isRootUnwrap = isUnwrap && (!targetPath || targetPath.length === 0);

    body.append(
      el('div', { className: 'vqe-repair-info' }, [
        el('div', { className: 'vqe-repair-info-row' }, [
          el('span', { className: 'vqe-label', text: '当前变量' }),
          el('code', { className: 'vqe-repair-code', text: pathToEditableText(issue.path) || '根层' }),
        ]),
        el('div', { className: 'vqe-repair-info-row' }, [
          el('span', { className: 'vqe-label', text: '当前值' }),
          el('code', { className: 'vqe-repair-code', text: issue.value === undefined ? '—' : previewOf(issue.value) }),
        ]),
        el('div', { className: 'vqe-repair-info-row' }, [
          el('span', { className: 'vqe-label', text: '所在位置' }),
          el('span', { className: 'vqe-repair-scope', text: issue.label }),
        ]),
        issue.mvuCommand
          ? el('div', { className: 'vqe-repair-info-row' }, [
              el('span', { className: 'vqe-label', text: '同路径已解析命令' }),
              el('code', { className: 'vqe-repair-code', text: issue.mvuCommand }),
            ])
          : null,
        issue.severity
          ? el('div', { className: 'vqe-repair-info-row' }, [
              el('span', { className: 'vqe-label', text: '级别' }),
              el('span', {
                className: `vqe-repair-severity is-${issue.severity}`,
                text:
                  issue.severity === 'error'
                    ? '错误'
                    : issue.severity === 'info'
                      ? '提醒'
                      : '疑似',
              }),
              el('span', {
                className: 'vqe-repair-confidence',
                text: issue.confidence === 'high' ? '高置信' : '需确认',
              }),
            ])
          : null,
      ].filter(Boolean)),
      el('div', { className: 'vqe-repair-suggestion' }, [
        el('strong', { text: '修复意见' }),
        el('span', { text: issue.suggestion }),
      ]),
    );

    let targetInput = null;
    if (!isSet) {
      const field = el('div', { className: 'vqe-field' }, [
        el('label', { className: 'vqe-label', text: isUnwrap ? '提升到哪一层' : '修复后的路径' }),
      ]);
      targetInput = el('input', {
        className: 'vqe-input',
        type: 'text',
        autocomplete: 'off',
        spellcheck: 'false',
        'aria-label': '修复后的路径',
      });
      targetInput.value = isRootUnwrap ? '（根层）' : pathToEditableText(targetPath);
      targetInput.readOnly = isUnwrap;
      const preview = el('p', { className: 'vqe-hint' });
      const updatePreview = () => {
        if (isRootUnwrap) {
          preview.textContent = '修复后会把这些子项提升到根层';
          return;
        }
        try {
          const parts = parseEditablePath(targetInput.value);
          preview.textContent = parts.length
            ? `修复后会变成：${parts.map(String).join(' › ')}`
            : '目标路径不能为空';
        } catch (error) {
          preview.textContent = error.message || '路径格式不正确';
        }
      };
      targetInput.addEventListener('input', updatePreview);
      updatePreview();
      field.append(targetInput, preview);
      body.append(field);
    }

    let valueInput = null;
    if (isSet) {
      const field = el('div', { className: 'vqe-field' }, [
        el('label', { className: 'vqe-label', text: '修复后的值' }),
      ]);
      valueInput = el('input', {
        className: 'vqe-input',
        type: 'text',
        autocomplete: 'off',
        spellcheck: 'false',
        'aria-label': '修复后的值',
      });
      if (issue.targetValueText !== undefined) {
        valueInput.value = issue.targetValueText;
      } else if (issue.targetValue === null) {
        valueInput.value = 'null';
      } else if (issue.targetValue === undefined) {
        valueInput.value = '';
      } else {
        valueInput.value = String(issue.targetValue);
      }
      const hint = el('p', {
        className: 'vqe-hint',
        text: '数字、布尔、null 和 JSON 会按 JSON 解析；解析失败时按普通文本写入。',
      });
      field.append(valueInput, hint);
      body.append(field);
    }

    const error = el('div', { className: 'vqe-field-error', hidden: true });
    body.append(error);

    this.repairContext = { issue, targetInput, valueInput, error };

    this.openSheet({
      kind: 'repair',
      title: '修复变量',
      subtitle: issue.title,
      body,
      footer: [
        makeButton('取消', { action: 'sheet-close' }),
        makeButton('应用修复', { action: 'repair-apply', primary: true, icon: 'check' }),
      ],
      focus: Boolean(targetInput || valueInput),
    });
  }

  assertRepairContext(issue) {
    if ((issue.scope === 'message' || issue.scope === 'chat') && issue.chatId && issue.chatId !== getChatId()) {
      throw new Error('聊天已经切换，请重新检测后再修复');
    }
    if (issue.scope === 'message') {
      const exists = listMessages().some(message => message.id === issue.messageId);
      if (!exists) throw new Error('这条问题所在的楼层已经不存在了，请重新检测');
    }
    if (issue.scope === 'character') {
      const currentKey = getCharacterKey(getCharacterInfo());
      if (issue.characterKey && currentKey && issue.characterKey !== currentKey) {
        throw new Error('角色已经切换，请重新检测后再修复');
      }
    }
  }

  async writeRepairData(issue, data) {
    this.assertRepairContext(issue);
    if (issue.scope === 'chat') {
      await writeChatVariables(data);
    } else if (issue.scope === 'message') {
      await writeMessageVariables(issue.messageId, issue.swipeIndex, data);
    } else if (issue.scope === 'character') {
      await writeCharacterVariables(data);
    } else {
      throw new Error('这个范围不支持修复');
    }
  }

  async applyRepair() {
    const context = this.repairContext;
    if (!context) return;
    const { issue, targetInput, valueInput, error } = context;
    const fail = message => {
      error.hidden = false;
      error.textContent = message;
    };

    try {
      if (issue.mvu && !Array.from(this.monitor.mvuRepairs.values()).some(
        record => record.issues?.includes(issue) && this.monitor.isCurrentMvuRepair(record),
      )) {
        fail('MVU 变量或 Swipe 已变化，请重新检查后再修复');
        return;
      }
      this.assertRepairContext(issue);
      const data =
        issue.scope === 'chat'
          ? readChatVariables()
          : issue.scope === 'message'
            ? readMessageVariables(issue.messageId, issue.swipeIndex)
            : readCharacterVariables();

      let inverse;

      if (issue.repairKind === 'unwrap') {
        const wrapper = getAtPath(data, issue.path);
        const parentPath = issue.targetPath || issue.path.slice(0, -1);
        const parent = getAtPath(data, parentPath);
        if (!isContainer(wrapper) || !isContainer(parent) || Array.isArray(parent)) {
          fail('当前变量结构已经变化，或目标层不是对象，请重新检测');
          return;
        }
        const keys = [];
        for (const [key] of entriesOf(wrapper)) {
          if (Object.prototype.hasOwnProperty.call(parent, key)) {
            fail(`目标层级已经有「${key}」，请先处理冲突`);
            return;
          }
          keys.push(key);
        }
        for (const [key, value] of entriesOf(wrapper)) {
          setAtPath(data, [...parentPath, key], value);
        }
        deleteAtPath(data, issue.path);
        inverse = {
          kind: 'wrap',
          parentPath,
          wrapperPath: issue.path,
          keys,
          asArray: Array.isArray(wrapper),
        };
      } else if (issue.repairKind === 'set') {
        const nextValue = this.parseRepairValue(issue, valueInput?.value);
        const previous = getAtPath(data, issue.path);
        if (previous === undefined) {
          fail('这个变量已经不存在了');
          return;
        }
        this.assertWritablePath(data, issue.path);
        setAtPath(data, issue.path, nextValue);
        inverse = { kind: 'set', path: issue.path, value: clone(previous) };
      } else if (issue.repairKind === 'move') {
        const nextPath = parseEditablePath(targetInput?.value || '');
        const problem = validatePathMove(data, issue.path, nextPath);
        if (problem) {
          fail(problem);
          return;
        }
        const value = getAtPath(data, issue.path);
        deleteAtPath(data, issue.path);
        setAtPath(data, nextPath, value);
        inverse = { kind: 'move', from: nextPath, to: issue.path };
      } else {
        fail('这条问题没有可自动应用的修复，请手动处理');
        return;
      }

      await this.writeRepairData(issue, data);
      await this.afterRepairWrite(issue);
      await this.closeSheet({ silent: true });
      this.toast(`已修复 ${compactPath(issue.path)}`, {
        type: 'success',
        action: {
          label: '撤销',
          onClick: () => this.undoRepair(issue, inverse),
        },
      });
    } catch (errorObject) {
      fail(errorObject.message || '修复失败');
    }
  }

  parseRepairValue(issue, input) {
    const text = String(input ?? '').trim();
    if (text === '') throw new Error('请输入修复后的值');
    if (issue.kind === 'number_as_string' || issue.kind === 'number_as_string_unsafe') {
      const number = Number(text);
      if (!Number.isFinite(number)) throw new Error('这里需要一个数字');
      return number;
    }
    if (issue.kind === 'boolean_as_string') {
      if (text === 'true') return true;
      if (text === 'false') return false;
      throw new Error('这里需要 true 或 false');
    }
    try {
      return JSON.parse(text);
    } catch {
      return text;
    }
  }

  assertWritablePath(data, path) {
    for (let index = 1; index < path.length; index += 1) {
      const existing = getAtPath(data, path.slice(0, index));
      if (existing !== undefined && !isContainer(existing)) {
        throw new Error(`路径的「${path.slice(0, index).map(String).join(' › ')}」不是对象/数组，继续会覆盖它`);
      }
    }
  }

  async restoreMvuValue(issue, record, undo = false) {
    try {
      if (!record || !Array.from(this.monitor.mvuRepairs.values()).includes(record) ||
          !this.monitor.isCurrentMvuRepair(record) || (!undo && !record.issues.includes(issue))) {
        throw new Error('楼层、Swipe 或变量已变化，请重新检查');
      }
      this.assertRepairContext(issue);
      const data = readMessageVariables(issue.messageId, issue.swipeIndex);
      const parent = getAtPath(data, issue.path.slice(0, -1));
      if (!isContainer(parent)) throw new Error('上级路径已变化');
      const current = getAtPath(data, issue.path);
      if (undo) {
        if (safeStringify(current) !== safeStringify(issue.previousValue)) throw new Error('变量已变化，无法撤销');
        if (issue.value === undefined) deleteAtPath(data, issue.path);
        else setAtPath(data, issue.path, clone(issue.value));
      } else {
        if (issue.previousValue === undefined || safeStringify(current) !== safeStringify(issue.value)) {
          throw new Error('当前值已变化，请重新检查');
        }
        setAtPath(data, issue.path, clone(issue.previousValue));
      }
      await this.writeRepairData(issue, data);
      await this.afterRepairWrite(issue);
      if (undo) this.toast('已撤销恢复', { type: 'info' });
      else this.toast('已恢复更新前的值', {
        type: 'success',
        action: { label: '撤销', onClick: () => this.restoreMvuValue(issue, record, true) },
      });
    } catch (error) {
      this.toast(error.message || '恢复失败', { type: 'error' });
    }
  }

  async afterRepairWrite(issue) {
    if (issue.mvu) {
      for (const record of this.monitor.mvuRepairs.values()) {
        if (record.chatId === getChatId() && record.messageId === issue.messageId &&
            record.swipeIndex === issue.swipeIndex && record.sequence === issue.mvuSequence) {
          const data = readMessageVariables(issue.messageId, issue.swipeIndex);
          if (isContainer(data.stat_data)) record.recheck(data.stat_data);
        }
      }
    }
    this.monitor.markLocalWrite();
    this.monitor.poll();
    const viewing =
      (issue.scope === 'chat' && this.tab === 'chat') ||
      (issue.scope === 'message' &&
        this.tab === 'message' &&
        this.messageId === issue.messageId &&
        this.swipeIndex === issue.swipeIndex) ||
      (issue.scope === 'character' && this.tab === 'character');
    if (viewing) await this.loadCurrent();
    if (this.tab === 'monitor') this.renderMonitor();
  }

  async undoRepair(issue, inverse) {
    try {
      this.assertRepairContext(issue);
      const data =
        issue.scope === 'chat'
          ? readChatVariables()
          : issue.scope === 'message'
            ? readMessageVariables(issue.messageId, issue.swipeIndex)
            : readCharacterVariables();

      if (inverse.kind === 'move') {
        const problem = validatePathMove(data, inverse.from, inverse.to);
        if (problem) throw new Error(problem);
        const value = getAtPath(data, inverse.from);
        deleteAtPath(data, inverse.from);
        setAtPath(data, inverse.to, value);
      } else if (inverse.kind === 'wrap') {
        const parent = getAtPath(data, inverse.parentPath);
        if (!isContainer(parent) || Array.isArray(parent)) {
          throw new Error('撤销失败：目标层已经不是对象');
        }
        if (getAtPath(data, inverse.wrapperPath) !== undefined) {
          throw new Error('撤销失败：原来的包裹层已经存在，可能已经被其他更新改过');
        }
        const wrapper = inverse.asArray ? [] : {};
        for (const key of inverse.keys) {
          const targetPath = [...inverse.parentPath, key];
          const value = getAtPath(data, targetPath);
          if (value === undefined) {
            throw new Error(`撤销失败：「${key}」已经不存在`);
          }
          setAtPath(wrapper, [key], value);
          deleteAtPath(data, targetPath);
        }
        setAtPath(data, inverse.wrapperPath, wrapper);
      } else if (inverse.kind === 'set') {
        this.assertWritablePath(data, inverse.path);
        setAtPath(data, inverse.path, clone(inverse.value));
      }

      await this.writeRepairData(issue, data);
      await this.afterRepairWrite(issue);
      this.toast('已撤销修复', { type: 'info' });
    } catch (errorObject) {
      this.toast(errorObject.message || '撤销修复失败', { type: 'error' });
    }
  }

  async locateRepairIssue(issue) {
    if (issue.scope === 'chat') {
      if (this.tab !== 'chat') await this.setTab('chat');
    } else if (issue.scope === 'message') {
      this.refreshMessages();
      if (!this.messages.some(message => message.id === issue.messageId)) {
        this.toast('这条问题所在的楼层已经不存在了', { type: 'warn' });
        return;
      }
      if (this.tab !== 'message') await this.setTab('message');
      if (this.messageId !== issue.messageId) {
        await this.selectFloor(issue.messageId, { follow: false });
      }
      if (this.swipeIndex !== issue.swipeIndex) {
        await this.selectSwipe(issue.swipeIndex);
      }
    } else if (this.tab !== 'character') {
      await this.setTab('character');
    }

    if (getAtPath(this.store.data, issue.path) === undefined) {
      this.toast('这个变量已经不存在了', { type: 'warn' });
      return;
    }
    this.openEditor(issue.path);
  }

  renderMonitor() {
    if (!this.tree) return;
    const scrollTop = this.body ? this.body.scrollTop : 0;
    this.tree.replaceChildren();
    this.rowMap.clear();
    this.monitorUnseen = 0;
    this.renderTabs();

    if (!hasOpenChat()) {
      this.renderEmpty({
        icon: 'bell',
        title: '还没有打开聊天',
        text: '打开一个角色聊天后，变量监控会自动开始记录变化。',
      });
      return;
    }

    const wrap = el('div', { className: 'vqe-monitor' });

    const filter = el('input', {
      className: 'vqe-input vqe-monitor-filter',
      type: 'text',
      placeholder: '筛选路径或值',
      autocomplete: 'off',
      spellcheck: 'false',
      'aria-label': '筛选变量变化',
    });
    filter.value = this.monitorQuery;
    const applyFilter = () => {
      const value = filter.value;
      const position = filter.selectionStart;
      if (this.monitorQueryTimer) clearTimeout(this.monitorQueryTimer);
      this.monitorQueryTimer = setTimeout(() => {
        if (this.tab !== 'monitor') return;
        this.monitorQuery = value.trim();
        this.renderMonitor();
        const next = this.tree.querySelector('.vqe-monitor-filter');
        if (next) {
          next.focus({ preventScroll: true });
          next.setSelectionRange(position, position);
        }
      }, 220);
    };
    // 输入法组合期间不重绘，避免打断中文输入；组合结束后再筛选。
    filter.addEventListener('input', event => {
      if (event.isComposing) return;
      applyFilter();
    });
    filter.addEventListener('compositionend', applyFilter);

    const technicalLabel = el('label', { className: 'vqe-check' });
    const technicalInput = el('input', { type: 'checkbox' });
    technicalInput.checked = this.monitorShowTechnical;
    technicalInput.addEventListener('change', () => {
      this.monitorShowTechnical = technicalInput.checked;
      this.renderMonitor();
    });
    technicalLabel.append(technicalInput, el('span', { text: '技术项' }));

    const allEntries = [...this.monitor.entries].reverse().filter(entry => entry.scope === 'message');
    const clearButton = makeButton('清空', {
      action: 'monitor-clear',
      icon: 'trash',
      className: 'vqe-btn small',
    });
    clearButton.disabled = allEntries.length === 0;
    const tools = el('div', { className: 'vqe-monitor-tools' }, [filter, technicalLabel, clearButton]);

    const list = el('div', { className: 'vqe-monitor-sections' });
    const query = this.monitorQuery.toLowerCase();
    const entries = allEntries.filter(entry => {
      if (this.isPathHidden(entry.path, 'message')) return false;
      if (!this.monitorShowTechnical && this.isTechnicalEntry(entry)) return false;
      if (!query) return true;
      const text = `${pathToText(entry.path)} ${monitorPreviewOf(entry.newValue)}`.toLowerCase();
      return text.includes(query);
    });

    const repairIssues = this.collectRepairIssues();
    this.repairIssues = repairIssues;

    if (allEntries.length === 0 && repairIssues.length === 0) {
      list.append(
        el('div', { className: 'vqe-monitor-empty' }, [
          el('div', { className: 'vqe-monitor-empty-icon' }, [iconNode('bell', 26)]),
          el('strong', { text: '还没有检测到楼层变量变化' }),
          el('span', { text: '只监控楼层变量；AI 更新、脚本写入或你手动修改后，会跨刷新保留最近 3 楼的变更记录。' }),
        ]),
      );
    } else if (entries.length === 0 && repairIssues.length === 0) {
      list.append(
        el('div', { className: 'vqe-monitor-empty' }, [
          el('div', { className: 'vqe-monitor-empty-icon' }, [iconNode('search', 26)]),
          el('strong', { text: '没有符合筛选的变化' }),
          el('span', { text: '可能被关键词、技术项或楼层变量的「过滤」隐藏了；取消过滤后会重新显示。' }),
          makeButton('清空筛选', {
            action: 'monitor-clear-filter',
            icon: 'close',
            className: 'vqe-btn small',
          }),
        ]),
      );
    } else {
      list.append(
        el('div', {
          className: 'vqe-monitor-section-hint',
          text: '只监控楼层变量；待修复单独列出，变更记录只保留最近 3 楼并跨刷新保留。',
        }),
      );

      const repairSeverity = repairIssues.reduce(
        (counts, issue) => {
          const key = issue.severity === 'error' || issue.severity === 'info' ? issue.severity : 'warning';
          counts[key] += 1;
          return counts;
        },
        { error: 0, warning: 0, info: 0 },
      );

      for (const section of [
        { key: 'repair', title: '待修复变量', icon: 'warning' },
        { key: 'message', title: '楼层变量', icon: 'layers' },
      ]) {
        const isRepair = section.key === 'repair';
        const scopeEntries = isRepair ? [] : entries.filter(entry => entry.scope === section.key);
        const open = this.monitorOpenSections.has(section.key);
        const first = scopeEntries[0];
        const countValue = isRepair ? repairIssues.length : scopeEntries.length;
        const subtitle = isRepair
          ? repairIssues.length > 0
            ? `错误 ${repairSeverity.error} · 疑似 ${repairSeverity.warning} · 提醒 ${repairSeverity.info}${repairIssues.truncated ? ' · 已截断' : ''}`
            : '没有发现明显问题'
          : first
            ? `最近第 ${first.messageId + 1} 楼 · Swipe ${(first.swipeIndex ?? 0) + 1}`
            : '只监控楼层变量';

        const card = el('div', {
          className: `vqe-monitor-section${open ? ' is-open' : ''}${isRepair && repairIssues.length > 0 ? ' is-warning' : ''}`,
        });
        const header = el('button', {
          type: 'button',
          className: 'vqe-monitor-section-head',
          'data-act': 'monitor-section',
          'data-scope': section.key,
          'aria-expanded': String(open),
        });
        const icon = el('span', { className: 'vqe-monitor-section-icon' }, [
          iconNode(section.icon, 16),
        ]);
        const label = el('span', { className: 'vqe-monitor-section-title' }, [
          el('strong', { text: section.title }),
          el('span', { text: subtitle }),
        ]);
        const count = el('span', {
          className: 'vqe-monitor-section-count',
          text: String(countValue),
        });
        const caret = el('span', { className: 'vqe-monitor-section-caret' }, [
          iconNode('chevron', 14),
        ]);
        header.append(icon, label, count, caret);
        card.append(header);

        if (open) {
          const bodyEl = el('div', { className: 'vqe-monitor-section-body' });
          if (isRepair) {
            if (repairIssues.length === 0) {
              bodyEl.append(
                el('div', {
                  className: 'vqe-monitor-section-empty',
                  text: '没有发现明显的路径或类型问题。',
                }),
              );
            } else {
              for (const issue of repairIssues) bodyEl.append(this.makeRepairCard(issue));
              if (repairIssues.truncated) {
                bodyEl.append(
                  el('div', {
                    className: 'vqe-monitor-section-empty',
                    text: '问题较多，这里只显示前 120 条；处理完一部分后会自动继续显示后面的项。',
                  }),
                );
              }
            }
          } else if (scopeEntries.length === 0) {
            bodyEl.append(
              el('div', {
                className: 'vqe-monitor-section-empty',
                text: '这个分组还没有检测到变化。',
              }),
            );
          } else {
            this.appendMonitorGroups(bodyEl, scopeEntries);
          }
          card.append(bodyEl);
        }
        list.append(card);
      }
    }

    wrap.append(tools, list);
    this.tree.append(wrap);
    if (this.body) this.body.scrollTop = scrollTop;
  }

  makeRepairCard(issue) {
    const severity = issue.severity || 'warning';
    const card = el('div', { className: `vqe-repair-card is-${severity}` });
    const head = el('div', { className: 'vqe-repair-card-head' }, [
      el('span', {
        className: 'vqe-repair-path',
        title: pathToText(issue.path),
        text: compactPath(issue.path, 6),
      }),
      el('span', {
        className: `vqe-repair-severity is-${severity}`,
        text: severity === 'error' ? '错误' : severity === 'info' ? '提醒' : '疑似',
      }),
      el('span', {
        className: 'vqe-repair-confidence',
        text: issue.confidence === 'high' ? '高置信' : '需确认',
      }),
      el('span', { className: 'vqe-repair-label', text: issue.label }),
    ]);
    const title = el('div', { className: 'vqe-repair-title', text: issue.title });
    const suggestion = el('div', { className: 'vqe-repair-suggestion', text: issue.suggestion });
    const actions = el('div', { className: 'vqe-repair-actions' });
    const fix = el('button', {
      type: 'button',
      className: 'vqe-repair-btn is-primary',
      text: issue.repairKind === 'none' ? '需手动' : '修复',
      'data-act': 'repair-open',
    });
    fix.dataset.id = issue.id;
    if (issue.repairKind === 'none') fix.disabled = true;
    const locate = el('button', {
      type: 'button',
      className: 'vqe-repair-btn',
      text: '定位',
      'data-act': 'repair-locate',
    });
    locate.dataset.id = issue.id;
    const ignore = el('button', {
      type: 'button',
      className: 'vqe-repair-btn',
      text: '忽略',
      'data-act': 'repair-ignore',
    });
    ignore.dataset.id = issue.id;
    if (issue.previousValue !== undefined) {
      const record = Array.from(this.monitor.mvuRepairs.values()).find(item => item.issues?.includes(issue));
      const restore = makeButton('恢复原值', { className: 'vqe-repair-btn' });
      restore.addEventListener('click', () => this.restoreMvuValue(issue, record));
      actions.style.flexWrap = 'wrap';
      actions.append(restore);
      suggestion.append(el('div', {
        text: `更新前：${previewOf(issue.previousValue)} → 当前：${issue.value === undefined ? '已删除' : previewOf(issue.value)}`,
      }));
    }
    if (issue.repairKind !== 'none' || issue.previousValue === undefined) actions.append(fix);
    actions.append(locate, ignore);
    card.append(head, title, suggestion, actions);
    return card;
  }

  appendMonitorGroups(container, entries) {
    const groups = [];
    let current = null;
    for (const entry of entries) {
      const key = `${entry.scope}|${entry.messageId ?? ''}|${entry.swipeIndex ?? ''}|${entry.characterKey || ''}`;
      if (!current || current.key !== key) {
        current = {
          key,
          scope: entry.scope,
          messageId: entry.messageId,
          swipeIndex: entry.swipeIndex,
          characterName: entry.characterName,
          items: [],
        };
        groups.push(current);
      }
      current.items.push(entry);
    }

    for (const group of groups) {
      const groupEl = el('div', { className: 'vqe-monitor-group' });
      const scopeText =
        group.scope === 'chat'
          ? Number.isInteger(group.messageId) && group.messageId >= 0
            ? `聊天变量 · 第 ${group.messageId + 1} 楼 · Swipe ${(group.swipeIndex ?? 0) + 1}`
            : '聊天变量'
          : group.scope === 'character'
            ? group.characterName || '角色变量'
            : `第 ${group.messageId + 1} 楼 · Swipe ${group.swipeIndex + 1}`;
      groupEl.append(
        el('div', { className: 'vqe-monitor-group-head' }, [
          el('span', { className: 'vqe-monitor-scope', text: scopeText }),
          el('span', { className: 'vqe-monitor-group-count', text: `${group.items.length} 项` }),
        ]),
      );
      for (const entry of group.items) groupEl.append(this.makeMonitorEntry(entry));
      container.append(groupEl);
    }
  }

  makeMonitorEntry(entry) {
    const row = el('div', { className: 'vqe-monitor-entry' });
    row.dataset.id = String(entry.id);

    const main = el('div', { className: 'vqe-monitor-main' });
    const pathLine = el('div', { className: 'vqe-monitor-path' }, [
      el('span', {
        className: 'vqe-monitor-path-text',
        title: pathToText(entry.path) || '根变量',
        text: compactPath(entry.path, 5),
      }),
      el('span', {
        className: `vqe-source${entry.manual ? ' is-manual' : ''}`,
        text: entry.manual ? '你' : '外部',
        title: entry.manual ? '这次修改来自变量速改' : '这次修改来自 AI / 其他脚本',
      }),
      entry.at
        ? el('span', {
            className: 'vqe-monitor-time',
            text: formatTime(entry.at),
          })
        : null,
    ].filter(Boolean));

    const diff = el('div', { className: 'vqe-monitor-diff' });
    const fullTitle = () => {
      if (entry.kind === 'removed') return '变量已删除';
      try {
        return JSON.stringify(entry.newValue, null, 2);
      } catch {
        return '';
      }
    };

    if (entry.kind === 'added') {
      diff.append(
        el('span', { className: 'vqe-diff-tag is-add', text: '新增' }),
        el('span', { className: 'vqe-diff-new', text: monitorPreviewOf(entry.newValue) }),
      );
    } else if (entry.kind === 'removed') {
      diff.append(el('span', { className: 'vqe-diff-tag is-remove', text: '已删除' }));
    } else {
      diff.append(
        el('span', { className: 'vqe-diff-tag', text: '修改后' }),
        el('span', { className: 'vqe-diff-new', text: monitorPreviewOf(entry.newValue) }),
      );
    }
    diff.title = fullTitle();

    main.append(pathLine, diff);

    const actions = el('div', { className: 'vqe-monitor-actions' });
    const locate = el('button', {
      type: 'button',
      className: 'vqe-monitor-btn',
      'data-act': 'monitor-locate',
      text: '定位',
      title: '跳到这个变量',
    });
    locate.dataset.id = String(entry.id);
    const restore = el('button', {
      type: 'button',
      className: 'vqe-monitor-btn',
      'data-act': 'monitor-restore',
      text: '恢复',
      title: '回退这次修改',
    });
    restore.dataset.id = String(entry.id);
    actions.append(locate, restore);
    row.append(main, actions);
    return row;
  }

  renderFooter() {
    if (!this.footCount) return;
    const addButton = this.overlay.querySelector('[data-act="add-root"]');
    const jsonButton = this.overlay.querySelector('[data-act="open-json"]');
    const filterButton = this.overlay.querySelector('[data-act="open-filter"]');

    if (this.filterBadge) {
      const count = this.hiddenFor(this.tab).length;
      this.filterBadge.hidden = count === 0;
      this.filterBadge.textContent = count > 9 ? '9+' : String(count);
    }
    if (filterButton) filterButton.disabled = this.tab === 'monitor';

    if (this.tab === 'monitor') {
      this.footCount.textContent = '';
      if (addButton) addButton.disabled = true;
      if (jsonButton) jsonButton.disabled = true;
      if (this.footActions) this.footActions.hidden = true;
      return;
    }
    if (this.footActions) this.footActions.hidden = false;

    const count = getRootCount(this.store.data);
    this.footCount.textContent = count ? `${count} 个根变量` : '';
    const canEdit = this.canEditCurrent();
    if (addButton) addButton.disabled = !canEdit || !isContainer(this.store.data);
    if (jsonButton) jsonButton.disabled = !canEdit;
  }

  canEditCurrent() {
    if (this.tab === 'character') {
      return Boolean(getCharacterInfo()) && isCharacterWritable();
    }
    if (!hasOpenChat()) return false;
    if (this.tab === 'message') {
      return this.messageId >= 0 && this.messages.some(message => message.id === this.messageId);
    }
    return this.tab === 'chat';
  }

  renderStatus() {
    if (!this.statusEl) return;

    if (this.tab === 'monitor') {
      this.statusEl.dataset.state = 'monitor';
      this.statusText.textContent = !hasOpenChat()
        ? '等待打开聊天'
        : `${this.monitor.entries.length} 条记录`;
      this.statusEl.tabIndex = -1;
      this.statusEl.setAttribute('role', 'status');
      this.statusEl.title = !hasOpenChat()
        ? '打开聊天后开始监控'
        : '变量变化会自动记录';
      return;
    }

    const status = this.store.status;
    const state = status.state || 'idle';
    this.statusEl.dataset.state = state;
    const text =
      state === 'saving'
        ? '保存中…'
        : state === 'saved'
          ? `已保存 ${formatTime(status.at)}`
          : state === 'synced'
            ? `已同步 ${formatTime(status.at)}`
            : state === 'error'
              ? '保存失败 · 点此重试'
              : '自动保存已开启';
    this.statusText.textContent = text;
    this.statusEl.tabIndex = state === 'error' ? 0 : -1;
    this.statusEl.setAttribute('role', state === 'error' ? 'button' : 'status');
    this.statusEl.title = state === 'error' ? status.error?.message || '点击重试' : text;
  }

  renderHistoryButtons() {
    if (!this.undoBtn || !this.redoBtn) return;
    if (this.tab === 'monitor') {
      this.undoBtn.disabled = true;
      this.redoBtn.disabled = true;
      this.undoBtn.title = '监控页不执行变量编辑的撤销';
      this.redoBtn.title = '监控页不执行变量编辑的重做';
      return;
    }
    const history = this.store.getHistoryState();
    this.undoBtn.disabled = !history.canUndo;
    this.redoBtn.disabled = !history.canRedo;
    this.undoBtn.title = history.canUndo ? `撤销：${history.undoLabel}` : '没有可撤销的操作';
    this.redoBtn.title = history.canRedo ? `重做：${history.redoLabel}` : '没有可重做的操作';
  }

  renderSearchClear() {
    if (!this.searchClear) return;
    const hasQuery = Boolean(this.searchInput?.value);
    this.searchClear.hidden = this.tab === 'monitor' || !hasQuery;
    if (this.searchKbd) {
      this.searchKbd.hidden = this.tab === 'monitor' || hasQuery;
    }
  }

  updateRow(path) {
    const row = this.rowMap.get(pathKey(path));
    if (!row) return;
    const value = getAtPath(this.store.data, path);
    const valueEl = row.querySelector('.vqe-value');
    const type = typeOf(value);
    if (valueEl) {
      valueEl.textContent = previewOf(value);
      valueEl.className = `vqe-value vqe-value-${type}`;
    }
    if (type === 'boolean') {
      const toggleBtn = row.querySelector('[data-act="inline-toggle"]');
      if (toggleBtn) {
        toggleBtn.classList.toggle('is-on', Boolean(value));
        toggleBtn.setAttribute('aria-checked', String(Boolean(value)));
        toggleBtn.title = `点击切换为 ${!value}`;
      }
    }
    row.classList.remove('is-inline-flash');
    void row.offsetWidth;
    row.classList.add('is-inline-flash');
    clearTimeout(row._vqeFlashTimer);
    row._vqeFlashTimer = setTimeout(() => row.classList.remove('is-inline-flash'), 480);
  }

  onStoreChange(event) {
    if (!this.mounted) return;
    if (this.tab === 'monitor') {
      this.renderMonitor();
      this.renderFooter();
      this.renderStatus();
      return;
    }
    if (event.reason === 'value') {
      this.updateRow(event.path);
      this.renderStatus();
      this.renderHistoryButtons();
      return;
    }
    if (event.reason === 'load' || event.reason === 'external') {
      this.render();
      return;
    }
    this.renderTree();
    this.renderNotice();
    this.renderFooter();
    this.renderStatus();
    this.renderHistoryButtons();
  }

  onStoreStatus() {
    const state = this.store.status.state;
    if (state === 'saved') this.monitor.markLocalWrite();
    if (state === 'error') {
      this.toast(this.store.status.error?.message || '变量保存失败', { type: 'error' });
    }
    this.renderStatus();
    this.renderNotice();
  }

  onMonitorChange(event) {
    if (event.reason === 'reset') {
      this.monitorUnseen = 0;
      if (this.isOpen) {
        this.renderTabs();
        if (this.tab === 'monitor') {
          this.renderMonitor();
          this.renderFooter();
          this.renderStatus();
        }
      }
      return;
    }
    if (!this.isOpen) {
      if (event.reason === 'entries') {
        this.monitorUnseen = Math.min(999, this.monitorUnseen + (event.newCount || 0));
      }
      return;
    }
    if (event.reason === 'entries' && this.tab !== 'monitor') {
      this.monitorUnseen = Math.min(999, this.monitorUnseen + (event.newCount || 0));
      this.renderTabs();
      return;
    }
    if (this.tab === 'monitor') {
      this.renderMonitor();
      this.renderFooter();
      this.renderStatus();
    }
  }

  /* ------------------------------------------------------------------ */
  /* 面板交互                                                           */
  /* ------------------------------------------------------------------ */

  onOverlayClick(event) {
    const closeSheetTarget = event.target.closest('[data-close-sheet]');
    if (closeSheetTarget) {
      this.closeSheet();
      return;
    }

    const inlineTarget = event.target.closest(
      '[data-act="inline-toggle"], [data-act="inline-dec"], [data-act="inline-inc"]',
    );
    if (inlineTarget) {
      event.stopPropagation();
      this.handleAction(inlineTarget.dataset.act, inlineTarget, event);
      return;
    }

    const actionTarget = event.target.closest('[data-act]');
    if (actionTarget) {
      this.handleAction(actionTarget.dataset.act, actionTarget, event);
      return;
    }

    const tabTarget = event.target.closest('[data-tab]');
    if (tabTarget) {
      this.setTab(tabTarget.dataset.tab);
      return;
    }

    const swipeTarget = event.target.closest('[data-swipe]');
    if (swipeTarget) {
      this.selectSwipe(Number(swipeTarget.dataset.swipe));
      return;
    }

    const row = event.target.closest('.vqe-row');
    if (row) {
      let path;
      try {
        path = JSON.parse(row.dataset.path);
      } catch {
        return;
      }
      const value = getAtPath(this.store.data, path);
      if (isContainer(value)) this.toggleExpand(path);
      else this.openEditor(path);
      return;
    }

    const result = event.target.closest('.vqe-result');
    if (result) {
      try {
        this.openEditor(JSON.parse(result.dataset.path));
      } catch {
        /* ignore */
      }
      return;
    }

    if (event.target === this.overlay) this.close();
  }

  onSearchInput() {
    if (this.searchTimer) clearTimeout(this.searchTimer);
    this.searchTimer = setTimeout(() => {
      this.searchTimer = null;
      if (this.tab === 'monitor') return;
      this.search = this.searchInput.value.trim();
      this.renderSearchClear();
      this.renderTree();
    }, 160);
  }

  onSearchKeyDown(event) {
    if (event.key === 'Enter') {
      const first = this.tree.querySelector('.vqe-result');
      if (first) {
        event.preventDefault();
        try {
          this.openEditor(JSON.parse(first.dataset.path));
        } catch {
          /* ignore */
        }
      }
    } else if (event.key === 'Escape') {
      this.clearSearch();
    }
  }

  onFloorChange() {
    const id = Number(this.floorSelect.value);
    if (!Number.isFinite(id) || id < 0) return;
    this.selectFloor(id, { follow: false });
  }

  onDocumentKeyDown(event) {
    if (!this.isOpen) return;

    if (event.key === 'Escape') {
      event.preventDefault();
      if (this.sheetKind) this.closeSheet();
      else this.close();
      return;
    }

    const target = event.target;
    const typing =
      target instanceof HTMLElement &&
      (target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        target.tagName === 'SELECT' ||
        target.isContentEditable);

    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z' && !typing) {
      event.preventDefault();
      if (event.shiftKey) this.doRedo();
      else this.doUndo();
      return;
    }
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'y' && !typing) {
      event.preventDefault();
      this.doRedo();
      return;
    }

    if (event.key === '/' && !typing && !this.sheetKind && this.tab !== 'monitor') {
      event.preventDefault();
      this.searchInput.focus();
      return;
    }

    if ((event.key === 'Enter' || event.key === ' ') && target instanceof HTMLElement) {
      if (target.classList.contains('vqe-result')) {
        event.preventDefault();
        try {
          this.openEditor(JSON.parse(target.dataset.path));
        } catch {
          /* ignore */
        }
        return;
      }
      if (target.classList.contains('vqe-row')) {
        event.preventDefault();
        const path = JSON.parse(target.dataset.path);
        const value = getAtPath(this.store.data, path);
        if (isContainer(value)) this.toggleExpand(path);
        else this.openEditor(path);
        return;
      }
    }

    if (event.key === 'Tab') this.trapFocus(event);
  }

  trapFocus(event) {
    const container = this.sheetKind ? this.sheetEl : this.panel;
    if (!container) return;
    const focusable = [...container.querySelectorAll(
      'button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])',
    )].filter(node => node.getClientRects().length > 0 || node === document.activeElement);
    if (focusable.length === 0) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && (document.activeElement === first || !container.contains(document.activeElement))) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && (document.activeElement === last || !container.contains(document.activeElement))) {
      event.preventDefault();
      first.focus();
    }
  }

  clearSearch() {
    this.search = '';
    this.searchInput.value = '';
    this.renderSearchClear();
    this.renderTree();
  }

  toggleExpand(path) {
    const key = pathKey(path);
    if (this.expanded.has(key)) this.expanded.delete(key);
    else this.expanded.add(key);
    this.renderTree();
  }

  scrollToPath(path) {
    const row = this.rowMap.get(pathKey(path));
    if (!row) return;
    row.scrollIntoView({ block: 'center', behavior: 'smooth' });
    row.classList.add('is-flash');
    setTimeout(() => row.classList.remove('is-flash'), 1200);
  }

  locatePath(path) {
    this.search = '';
    this.searchInput.value = '';
    this.renderSearchClear();
    for (let index = 0; index <= path.length; index += 1) {
      this.expanded.add(pathKey(path.slice(0, index)));
    }
    this.renderTree();
    setTimeout(() => this.scrollToPath(path), 30);
  }

  /* ------------------------------------------------------------------ */
  /* 楼层与 swipe                                                       */
  /* ------------------------------------------------------------------ */

  async selectFloor(id, { follow = false } = {}) {
    if (!Number.isFinite(id) || id < 0) return;
    if (this.tab === 'message' && id === this.messageId && this.messages.some(message => message.id === id)) {
      this.followLatest = follow || id === latestMessageId(this.messages);
      this.renderFloor();
      return;
    }

    await this.closeSheet({ silent: true });
    await this.store.flush();
    this.expandedByKey.set(this.expansionKey(), this.expanded);

    this.messageId = id;
    this.swipeIndex = getSwipeInfo(id).current;
    this.followLatest = follow || id === latestMessageId(this.messages);
    this.followSwipe = true;
    await this.loadCurrent();
  }

  stepFloor(direction) {
    if (this.messages.length === 0) return;
    const index = this.messages.findIndex(message => message.id === this.messageId);
    const nextIndex = clamp(index < 0 ? 0 : index + direction, 0, this.messages.length - 1);
    this.selectFloor(this.messages[nextIndex].id, {
      follow: this.messages[nextIndex].id === latestMessageId(this.messages),
    });
  }

  gotoLatest() {
    const latest = latestMessageId(this.messages);
    if (latest >= 0) this.selectFloor(latest, { follow: true });
  }

  async selectSwipe(index) {
    if (!Number.isFinite(index) || index < 0) return;
    const info = getSwipeInfo(this.messageId);
    if (index >= info.count || index === this.swipeIndex) return;

    await this.closeSheet({ silent: true });
    await this.store.flush();
    this.expandedByKey.set(this.expansionKey(), this.expanded);
    this.swipeIndex = index;
    this.followSwipe = false;
    await this.loadCurrent();
  }

  /* ------------------------------------------------------------------ */
  /* 编辑抽屉                                                           */
  /* ------------------------------------------------------------------ */

  async openSheet({ kind, title, subtitle = '', body, footer, path = null, focus = true }) {
    if (document.activeElement && this.sheetEl.contains(document.activeElement)) {
      document.activeElement.blur();
    }
    this.sheetKind = kind;
    this.sheetPath = path;

    this.sheetTitle.textContent = title;
    this.sheetSub.textContent = subtitle;
    this.sheetSub.hidden = !subtitle;
    this.sheetBody.replaceChildren(body);
    this.sheetFoot.replaceChildren(...(footer || []));
    this.sheetEl.classList.add('is-open');
    this.sheetBackdrop.classList.add('is-open');
    this.sheetBody.scrollTop = 0;

    requestAnimationFrame(() => {
      if (focus && !this.isMobile()) {
        const target = this.sheetBody.querySelector('input, textarea, select');
        if (target) target.focus({ preventScroll: true });
        else this.sheetEl.focus({ preventScroll: true });
      } else {
        this.sheetEl.focus({ preventScroll: true });
      }
    });
  }

  async closeSheet({ silent = false, flush = true } = {}) {
    if (!this.sheetKind) return;
    const kind = this.sheetKind;

    if (kind === 'editor') {
      const active = this.sheetBody.querySelector('input, textarea');
      if (active && document.activeElement === active) active.blur();
      this.store.endEdit();
    } else {
      this.store.endEdit();
    }
    if (flush && kind === 'editor') {
      await this.store.flush();
    }

    this.sheetEl.classList.remove('is-open');
    this.sheetBackdrop.classList.remove('is-open');
    this.sheetBody.replaceChildren();
    this.sheetFoot.replaceChildren();
    this.sheetKind = null;
    this.sheetPath = null;
    this.actionsPath = null;
    this.jsonContext = null;
    if (kind === 'repair') this.repairContext = null;

    if (this.tab === 'monitor') this.renderMonitor();
    else {
      this.renderTree();
      this.renderFloor();
    }
    this.renderFooter();
    this.renderStatus();
    this.renderHistoryButtons();

    if (!silent) this.panel.focus({ preventScroll: true });
    if (this.syncPending) {
      this.syncPending = false;
      setTimeout(() => this.maybeSync(true), 60);
    }
  }

  openEditor(path) {
    if (!this.canEditCurrent()) {
      this.toast('当前范围不可编辑', { type: 'error' });
      return;
    }
    const value = getAtPath(this.store.data, path);
    if (value === undefined) {
      this.toast('这个变量已经不存在了', { type: 'error' });
      return;
    }

    const type = typeOf(value);
    const key = displayKey(path, this.store.data);
    const container = isContainer(value);
    this.store.beginEdit(`编辑 ${key}`);

    const body = el('div', { className: 'vqe-editor' });
    const crumb = el('div', { className: 'vqe-crumb' }, [
      el('span', { className: 'vqe-crumb-text', title: pathToText(path), text: compactPath(path, 5) }),
      el('button', {
        type: 'button',
        className: 'vqe-crumb-copy',
        'data-act': 'sheet-copy-path',
        'aria-label': '复制路径',
        title: '复制路径',
      }, [iconNode('copy', 14)]),
    ]);
    body.append(crumb);

    const typeRow = el('div', { className: 'vqe-type-row' }, [
      el('span', { className: 'vqe-type-name', text: typeLabel(type) }),
      container
        ? el('span', { className: 'vqe-type-note', text: `${getRootCount(value)} 项` })
        : null,
    ]);
    body.append(typeRow);

    if (type === 'number') body.append(this.buildNumberEditor(path, value));
    else if (type === 'string') body.append(this.buildStringEditor(path, value));
    else if (type === 'boolean') body.append(this.buildBooleanEditor(path, value));
    else if (type === 'null') body.append(this.buildNullEditor(path));
    else body.append(this.buildContainerEditor(path, value));

    body.append(
      el('p', {
        className: 'vqe-hint',
        text: '修改会自动保存；顶部工具栏可以撤销。',
      }),
    );

    const footer = [];
    const left = el('div', { className: 'vqe-sheet-foot-left' });
    if (path.length > 0) {
      left.append(makeButton('删除', { action: 'sheet-delete', danger: true, icon: 'trash' }));
      const parent = getAtPath(this.store.data, path.slice(0, -1));
      if (isPlainObject(parent)) left.append(makeButton('重命名', { action: 'sheet-rename', icon: 'edit' }));
    }
    if (container) left.append(makeButton('添加子项', { action: 'sheet-add', icon: 'plus' }));
    footer.push(left);

    const right = el('div', { className: 'vqe-sheet-foot-right' }, [
      makeButton('JSON', { action: 'sheet-json', icon: 'code' }),
      makeButton('完成', { action: 'sheet-done', primary: true, icon: 'check' }),
    ]);
    footer.push(right);

    this.openSheet({
      kind: 'editor',
      title: `编辑 · ${key}`,
      subtitle: '',
      body,
      footer,
      path,
    });
  }

  buildNumberEditor(path, value) {
    const wrap = el('div', { className: 'vqe-field' });
    wrap.append(el('label', { className: 'vqe-label', text: '数值' }));

    const row = el('div', { className: 'vqe-number-editor' });
    const minus = el('button', { type: 'button', className: 'vqe-step-btn', 'aria-label': '减一' });
    minus.append(iconNode('minus', 18));
    const input = el('input', {
      className: 'vqe-input vqe-number-input',
      type: 'text',
      inputmode: 'decimal',
      autocomplete: 'off',
      spellcheck: 'false',
      'aria-label': '变量数值',
    });
    input.value = String(value);
    const plus = el('button', { type: 'button', className: 'vqe-step-btn', 'aria-label': '加一' });
    plus.append(iconNode('plus', 18));
    row.append(minus, input, plus);

    const error = el('div', { className: 'vqe-field-error', hidden: true });
    const presets = el('div', { className: 'vqe-step-row' });
    for (const delta of [-10, -1, 1, 10]) {
      const button = el('button', {
        type: 'button',
        className: 'vqe-step-chip',
        text: delta > 0 ? `+${delta}` : String(delta),
      });
      button.dataset.act = 'step';
      button.dataset.delta = String(delta);
      presets.append(button);
    }

    const commit = () => {
      const text = input.value.trim().replace(/[,，]/g, '');
      if (!text) {
        input.classList.add('is-invalid');
        error.hidden = false;
        error.textContent = '请输入数字';
        return false;
      }
      const number = Number(text);
      if (!Number.isFinite(number)) {
        input.classList.add('is-invalid');
        error.hidden = false;
        error.textContent = '这不是有效数字';
        return false;
      }
      input.classList.remove('is-invalid');
      error.hidden = true;
      this.store.setValue(path, number);
      return true;
    };

    let timer = null;
    input.addEventListener('input', () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(commit, 140);
    });
    input.addEventListener('blur', () => {
      if (timer) clearTimeout(timer);
      if (commit()) {
        const current = getAtPath(this.store.data, path);
        if (typeof current === 'number') input.value = String(current);
      }
    });
    input.addEventListener('keydown', event => {
      if (event.key === 'Enter') {
        event.preventDefault();
        input.blur();
      }
    });

    const adjust = delta => {
      const current = getAtPath(this.store.data, path);
      const base = typeof current === 'number' && Number.isFinite(current) ? current : 0;
      const next = Math.round((base + delta) * 1e6) / 1e6;
      this.store.setValue(path, next);
      input.value = String(next);
      input.classList.remove('is-invalid');
      error.hidden = true;
    };
    minus.addEventListener('click', () => adjust(-1));
    plus.addEventListener('click', () => adjust(1));

    wrap.append(row, presets, error, el('p', { className: 'vqe-hint', text: '可直接输入，也可用 − / + 或下面的步进按钮。' }));
    return wrap;
  }

  buildStringEditor(path, value) {
    const wrap = el('div', { className: 'vqe-field' });
    wrap.append(el('label', { className: 'vqe-label', text: '文本' }));
    const textarea = el('textarea', {
      className: 'vqe-input vqe-textarea',
      rows: '5',
      spellcheck: 'false',
      'aria-label': '变量文本',
    });
    textarea.value = String(value);
    const counter = el('div', { className: 'vqe-counter', text: `${textarea.value.length} 字` });

    const resize = () => {
      textarea.style.height = 'auto';
      textarea.style.height = `${Math.min(Math.max(textarea.scrollHeight, 120), 280)}px`;
    };

    let timer = null;
    textarea.addEventListener('input', () => {
      counter.textContent = `${textarea.value.length} 字`;
      resize();
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => this.store.setValue(path, textarea.value), 180);
    });
    textarea.addEventListener('blur', () => {
      if (timer) clearTimeout(timer);
      this.store.setValue(path, textarea.value);
    });

    wrap.append(textarea, counter, el('p', { className: 'vqe-hint', text: '换行会原样保存；长文本可以滚动编辑。' }));
    setTimeout(() => {
      if (textarea.isConnected) resize();
    }, 0);
    return wrap;
  }

  buildBooleanEditor(path, value) {
    const wrap = el('div', { className: 'vqe-field' });
    wrap.append(el('label', { className: 'vqe-label', text: '开关' }));

    const row = el('div', { className: 'vqe-boolean-row' });
    const button = el('button', {
      type: 'button',
      className: 'vqe-switch',
      role: 'switch',
      'aria-checked': String(Boolean(value)),
      'aria-label': '布尔值开关',
    }, [el('span', { className: 'vqe-switch-knob' })]);
    const label = el('span', { className: 'vqe-boolean-label', text: value ? 'true（是）' : 'false（否）' });

    button.addEventListener('click', () => {
      const next = button.getAttribute('aria-checked') !== 'true';
      button.setAttribute('aria-checked', String(next));
      label.textContent = next ? 'true（是）' : 'false（否）';
      this.store.setValue(path, next);
    });

    row.append(button, label);
    wrap.append(row, el('p', { className: 'vqe-hint', text: '点开关即可切换，自动保存。' }));
    return wrap;
  }

  buildNullEditor(path) {
    const wrap = el('div', { className: 'vqe-field' });
    wrap.append(el('label', { className: 'vqe-label', text: '空值' }));
    wrap.append(el('p', { className: 'vqe-null-text', text: '当前值是 null。改成其他类型后才能继续编辑：' }));
    const row = el('div', { className: 'vqe-null-actions' }, [
      makeButton('文本', { action: 'null-to-string', className: 'vqe-btn small' }),
      makeButton('数字', { action: 'null-to-number', className: 'vqe-btn small' }),
      makeButton('布尔', { action: 'null-to-boolean', className: 'vqe-btn small' }),
    ]);
    wrap.append(row);
    return wrap;
  }

  buildContainerEditor(path, value) {
    const wrap = el('div', { className: 'vqe-field' });
    const isArray = Array.isArray(value);
    wrap.append(
      el('label', { className: 'vqe-label', text: isArray ? '数组内容' : '对象内容' }),
      el('p', {
        className: 'vqe-container-summary',
        text: isArray ? `共 ${value.length} 项。点下面的子项可以直接编辑。` : `共 ${Object.keys(value).length} 个键。点下面的子项可以直接编辑。`,
      }),
    );

    const entries = entriesOf(value).slice(0, 12);
    if (entries.length === 0) {
      wrap.append(el('p', { className: 'vqe-hint', text: isArray ? '这是一个空数组。' : '这是一个空对象。' }));
    } else {
      const chips = el('div', { className: 'vqe-child-chips' });
      for (const [key, item] of entries) {
        const chip = el('button', {
          type: 'button',
          className: 'vqe-child-chip',
          title: `${isArray ? `[${key}]` : key} · ${typeLabel(typeOf(item))}`,
        }, [
          el('span', { className: 'vqe-child-key', text: isArray ? `[${key}]` : String(key) }),
          el('span', { className: 'vqe-child-value', text: previewOf(item) }),
        ]);
        chip.addEventListener('click', () => this.openEditor([...path, key]));
        chips.append(chip);
      }
      wrap.append(chips);
      if (entries.length < (isArray ? value.length : Object.keys(value).length)) {
        wrap.append(el('p', { className: 'vqe-hint', text: '只显示前 12 项，更多内容请用左侧的 + 或 JSON 编辑。' }));
      }
    }
    return wrap;
  }

  openAddSheet(parentPath = []) {
    if (!this.canEditCurrent()) {
      this.toast('当前没有可编辑的变量范围', { type: 'error' });
      return;
    }
    const parent = getAtPath(this.store.data, parentPath);
    if (!isContainer(parent)) {
      this.toast('不能往这个值里添加子项', { type: 'error' });
      return;
    }

    const isArray = Array.isArray(parent);
    const state = { type: 'string', value: '', bool: false };
    const body = el('div', { className: 'vqe-editor' });

    if (!isArray) {
      const keyField = el('div', { className: 'vqe-field' }, [
        el('label', { className: 'vqe-label', text: '变量名' }),
        el('input', { className: 'vqe-input', type: 'text', placeholder: '例如：生命值', autocomplete: 'off' }),
      ]);
      body.append(keyField);
    } else {
      body.append(
        el('p', {
          className: 'vqe-container-summary',
          text: `将添加到数组末尾，索引为 ${parent.length}。`,
        }),
      );
    }

    const typeField = el('div', { className: 'vqe-field' }, [
      el('label', { className: 'vqe-label', text: '类型' }),
    ]);
    const typeRow = el('div', { className: 'vqe-type-chips' });
    for (const [type, label] of [
      ['string', '文本'],
      ['number', '数字'],
      ['boolean', '布尔'],
      ['object', '对象'],
      ['array', '数组'],
      ['null', '空值'],
    ]) {
      const button = el('button', {
        type: 'button',
        className: `vqe-type-chip${type === state.type ? ' is-active' : ''}`,
        text: label,
      });
      button.dataset.type = type;
      button.addEventListener('click', () => {
        state.type = type;
        for (const item of typeRow.querySelectorAll('[data-type]')) {
          item.classList.toggle('is-active', item.dataset.type === type);
        }
        renderValue();
      });
      typeRow.append(button);
    }
    typeField.append(typeRow);
    body.append(typeField);

    const valueField = el('div', { className: 'vqe-field' });
    const error = el('div', { className: 'vqe-field-error', hidden: true });
    const renderValue = () => {
      valueField.replaceChildren(el('label', { className: 'vqe-label', text: '值' }));
      if (state.type === 'string' || state.type === 'number') {
        const input = el('input', {
          className: 'vqe-input',
          type: 'text',
          inputmode: state.type === 'number' ? 'decimal' : 'text',
          autocomplete: 'off',
          placeholder: state.type === 'number' ? '例如：100' : '例如：正常',
        });
        input.value = state.value;
        input.addEventListener('input', () => {
          state.value = input.value;
        });
        valueField.append(input);
      } else if (state.type === 'boolean') {
        const button = el('button', {
          type: 'button',
          className: 'vqe-switch',
          role: 'switch',
          'aria-checked': String(Boolean(state.bool)),
          'aria-label': '初始布尔值',
        }, [el('span', { className: 'vqe-switch-knob' })]);
        const label = el('span', { className: 'vqe-boolean-label', text: state.bool ? 'true（是）' : 'false（否）' });
        button.addEventListener('click', () => {
          state.bool = button.getAttribute('aria-checked') !== 'true';
          button.setAttribute('aria-checked', String(state.bool));
          label.textContent = state.bool ? 'true（是）' : 'false（否）';
        });
        valueField.append(el('div', { className: 'vqe-boolean-row' }, [button, label]));
      } else if (state.type === 'null') {
        valueField.append(el('p', { className: 'vqe-hint', text: '创建后值为 null，可在 JSON 模式里再改。' }));
      } else {
        valueField.append(
          el('p', {
            className: 'vqe-hint',
            text: state.type === 'array' ? '创建空数组，创建后可继续添加子项。' : '创建空对象，创建后可继续添加子项。',
          }),
        );
      }
    };
    renderValue();
    body.append(valueField, error);

    const keyInput = body.querySelector('input[type="text"]');
    const footer = [
      makeButton('取消', { action: 'sheet-close' }),
      makeButton(isArray ? '添加到数组' : '创建变量', { action: 'add-submit', primary: true, icon: 'check' }),
    ];

    this.addContext = {
      parentPath,
      isArray,
      state,
      keyInput,
      error,
    };

    this.openSheet({
      kind: 'add',
      title: isArray ? '添加数组项' : '新建变量',
      subtitle: parentPath.length ? `在 ${pathToText(parentPath)} 下` : '根目录',
      body,
      footer,
      path: parentPath,
    });
  }

  submitAdd() {
    const context = this.addContext;
    if (!context) return;
    const { parentPath, isArray, state, keyInput, error } = context;

    const fail = message => {
      error.hidden = false;
      error.textContent = message;
    };

    const key = isArray ? null : keyInput?.value.trim();
    if (!isArray && !key) {
      fail('请填写变量名');
      keyInput?.focus();
      return;
    }

    let value;
    if (state.type === 'string') value = state.value;
    else if (state.type === 'number') {
      const number = Number(String(state.value).trim().replace(/[,，]/g, ''));
      if (!Number.isFinite(number)) {
        fail('请输入有效数字');
        return;
      }
      value = number;
    } else if (state.type === 'boolean') value = Boolean(state.bool);
    else if (state.type === 'null') value = null;
    else if (state.type === 'array') value = [];
    else value = {};

    try {
      const newPath = this.store.addChild(parentPath, key, value);
      this.expanded.add(pathKey(parentPath));
      this.closeSheet({ silent: true });
      this.renderTree();
      this.toast(`已创建 ${displayKey(newPath, this.store.data)}`, { type: 'success' });
      setTimeout(() => this.openEditor(newPath), 120);
    } catch (errorObject) {
      fail(errorObject.message || '创建失败');
    }
  }

  openRenameSheet(path) {
    if (!path || path.length === 0) return;
    const parent = getAtPath(this.store.data, path.slice(0, -1));
    if (!isPlainObject(parent)) return;

    const oldKey = String(path[path.length - 1]);
    const body = el('div', { className: 'vqe-editor' });
    const field = el('div', { className: 'vqe-field' }, [
      el('label', { className: 'vqe-label', text: '新的变量名' }),
      el('input', { className: 'vqe-input', type: 'text', autocomplete: 'off' }),
    ]);
    const input = field.querySelector('input');
    input.value = oldKey;
    const error = el('div', { className: 'vqe-field-error', hidden: true });
    body.append(field, error, el('p', { className: 'vqe-hint', text: '只改键名，不改变值的类型和内容。' }));

    this.renameContext = { path, input, error, oldKey };

    this.openSheet({
      kind: 'rename',
      title: `重命名 · ${oldKey}`,
      subtitle: pathToText(path.slice(0, -1)) || '根目录',
      body,
      footer: [
        makeButton('取消', { action: 'sheet-close' }),
        makeButton('保存', { action: 'rename-submit', primary: true, icon: 'check' }),
      ],
      path,
    });
  }

  submitRename() {
    const context = this.renameContext;
    if (!context) return;
    try {
      const newPath = this.store.rename(context.path, context.input.value);
      this.closeSheet({ silent: true });
      this.renderTree();
      this.toast('已重命名', { type: 'success' });
      setTimeout(() => this.openEditor(newPath), 120);
    } catch (error) {
      context.error.hidden = false;
      context.error.textContent = error.message || '重命名失败';
    }
  }

  confirmDelete(path) {
    if (!path || path.length === 0) return;
    const key = displayKey(path, this.store.data);
    const body = el('div', { className: 'vqe-editor' }, [
      el('p', { className: 'vqe-delete-warning', text: `确定删除「${key}」吗？` }),
      el('p', { className: 'vqe-hint', text: '子项会一起删除；删除后可以用顶部的撤销按钮恢复。' }),
    ]);

    this.deleteContext = { path };

    this.openSheet({
      kind: 'delete',
      title: '删除变量',
      subtitle: pathToText(path),
      body,
      footer: [
        makeButton('取消', { action: 'sheet-close' }),
        makeButton('删除', { action: 'delete-confirm', danger: true, icon: 'trash' }),
      ],
      path,
    });
  }

  confirmDeleteSubmit() {
    const context = this.deleteContext;
    if (!context) return;
    const key = displayKey(context.path, this.store.data);
    try {
      this.store.remove(context.path);
      this.closeSheet({ silent: true });
      this.renderTree();
      this.toast(`已删除 ${key}`, {
        type: 'success',
        action: { label: '撤销', onClick: () => this.doUndo() },
      });
    } catch (error) {
      this.toast(error.message || '删除失败', { type: 'error' });
    }
  }

  openActions(path) {
    const value = getAtPath(this.store.data, path);
    if (value === undefined) return;
    const container = isContainer(value);
    const parent = path.length > 0 ? getAtPath(this.store.data, path.slice(0, -1)) : null;
    const key = displayKey(path, this.store.data);

    const body = el('div', { className: 'vqe-action-list' });
    const actions = [
      { label: '编辑', icon: 'edit', action: 'actions-edit' },
      { label: '在树中定位', icon: 'locate', action: 'actions-locate' },
    ];
    if (container) actions.push({ label: '添加子项', icon: 'plus', action: 'actions-add' });
    if (isPlainObject(parent)) actions.push({ label: '重命名', icon: 'edit', action: 'actions-rename' });
    actions.push(
      { label: '隐藏变量', icon: 'eye-off', action: 'actions-hide' },
      ...(path.length > 1 ? [{ label: '隐藏同类分支', icon: 'eye-off', action: 'actions-hide-group' }] : []),
      { label: '复制路径', icon: 'copy', action: 'actions-copy-path' },
      { label: '复制值', icon: 'copy', action: 'actions-copy-value' },
      { label: '删除', icon: 'trash', action: 'actions-delete', danger: true },
    );

    for (const action of actions) {
      const button = el('button', {
        type: 'button',
        className: `vqe-action${action.danger ? ' is-danger' : ''}`,
      }, [
        el('span', { className: 'vqe-action-icon' }, [iconNode(action.icon, 17)]),
        el('span', { text: action.label }),
      ]);
      button.dataset.act = action.action;
      body.append(button);
    }

    this.actionsPath = path;

    this.openSheet({
      kind: 'actions',
      title: key,
      subtitle: pathToText(path) || '根变量',
      body,
      footer: [makeButton('关闭', { action: 'sheet-close' })],
      path,
      focus: false,
    });
  }

  openJsonSheet(path, { root = false } = {}) {
    if (!this.canEditCurrent()) {
      this.toast('当前没有可编辑的变量范围', { type: 'error' });
      return;
    }
    const isRoot = root || path === null;
    const value = isRoot ? this.store.data : getAtPath(this.store.data, path);
    if (!isRoot && value === undefined) {
      this.toast('这个变量已经不存在了', { type: 'error' });
      return;
    }

    const title = isRoot ? 'JSON 总览' : `JSON 编辑 · ${displayKey(path, this.store.data)}`;
    const body = el('div', { className: 'vqe-editor' });
    if (isRoot) {
      body.append(
        el('p', {
          className: 'vqe-json-warning',
          text: '这里会整体覆盖当前范围的变量。应用前建议先点「导出」备份。',
        }),
      );
    }

    const textarea = el('textarea', {
      className: 'vqe-json-input',
      spellcheck: 'false',
      'aria-label': 'JSON 内容',
    });
    textarea.value = JSON.stringify(value, null, 2);
    const error = el('div', { className: 'vqe-field-error', hidden: true });
    const toolbar = el('div', { className: 'vqe-json-tools' });
    for (const [label, icon, action] of [
      ['格式化', 'layers', 'json-format'],
      ['复制', 'copy', 'json-copy'],
      ['导入', 'upload', 'json-import'],
      ['导出', 'download', 'json-export'],
    ]) {
      toolbar.append(makeButton(label, { action, icon, className: 'vqe-btn small' }));
    }

    const fileInput = el('input', {
      type: 'file',
      accept: '.json,application/json',
      hidden: true,
    });
    fileInput.addEventListener('change', async () => {
      const file = fileInput.files?.[0];
      if (!file) return;
      try {
        textarea.value = await file.text();
        error.hidden = true;
        this.toast('已读入文件，检查后点「应用」', { type: 'info' });
      } catch {
        error.hidden = false;
        error.textContent = '读取文件失败';
      } finally {
        fileInput.value = '';
      }
    });

    body.append(toolbar, textarea, error, fileInput);

    this.jsonContext = { isRoot, path: isRoot ? [] : path, textarea, error };

    this.openSheet({
      kind: 'json',
      title,
      subtitle: isRoot ? (this.tab === 'chat' ? '当前聊天变量' : `第 ${this.messageId + 1} 楼变量`) : pathToText(path),
      body,
      footer: [
        makeButton('取消', { action: 'sheet-close' }),
        makeButton('应用', { action: 'json-apply', primary: true, icon: 'check' }),
      ],
      path: isRoot ? null : path,
      focus: false,
    });
  }

  applyJson() {
    const context = this.jsonContext;
    if (!context) return;
    let parsed;
    try {
      parsed = JSON.parse(context.textarea.value);
    } catch (error) {
      context.error.hidden = false;
      context.error.textContent = `JSON 格式错误：${error.message}`;
      return;
    }

    if (context.isRoot && !isPlainObject(parsed)) {
      context.error.hidden = false;
      context.error.textContent = '变量根必须是一个 JSON 对象（{ ... }）';
      return;
    }

    try {
      if (context.isRoot) {
        this.store.replaceAll(parsed, { label: 'JSON 整体替换', force: true });
      } else {
        this.store.replaceNode(context.path, parsed);
      }
      this.closeSheet({ silent: true });
      this.renderTree();
      this.toast('JSON 已应用', {
        type: 'success',
        action: { label: '撤销', onClick: () => this.doUndo() },
      });
    } catch (error) {
      context.error.hidden = false;
      context.error.textContent = error.message || '应用失败';
    }
  }

  formatJson() {
    const context = this.jsonContext;
    if (!context) return;
    try {
      const parsed = JSON.parse(context.textarea.value);
      context.textarea.value = JSON.stringify(parsed, null, 2);
      context.error.hidden = true;
    } catch (error) {
      context.error.hidden = false;
      context.error.textContent = `JSON 格式错误：${error.message}`;
    }
  }

  importJsonFile() {
    const context = this.jsonContext;
    if (!context) return;
    const input = this.sheetBody.querySelector('input[type="file"]');
    input?.click();
  }

  exportJson() {
    const context = this.jsonContext;
    if (!context) return;
    let data;
    try {
      data = JSON.parse(context.textarea.value);
    } catch {
      data = context.isRoot ? this.store.data : getAtPath(this.store.data, context.path);
    }
    const scope = context.isRoot ? (this.tab === 'chat' ? '聊天变量' : `楼层${this.messageId + 1}`) : '变量';
    const name = escapeFilename(`变量-${scope}-${new Date().toISOString().slice(0, 10)}.json`);
    this.downloadJson(name, data);
  }

  openHelp() {
    const body = el('div', { className: 'vqe-help' });
    body.append(
      el('p', { className: 'vqe-help-intro', text: '把常用操作压缩到一屏，手机上也能单手改数值。' }),
      el('ul', {}, [
        el('li', { text: '点一行：对象/数组展开，普通值打开编辑。' }),
        el('li', { text: '搜索：支持变量名、值和点路径，例如 stat_data.主角.金钱。' }),
        el('li', { text: '数字：可直接输入，或用 − / +、±10 快速调整。' }),
        el('li', { text: '只管理楼层变量和角色变量；聊天变量标签页已移除。' }),
        el('li', { text: '楼层变量：先选楼层，再选 swipe；历史楼层不会自动同步到最新楼。' }),
        el('li', { text: '角色变量：读写角色卡自己的变量。' }),
        el('li', { text: '所有修改自动保存，顶部撤销/重做可以回退。' }),
        el('li', { text: '界面设置：右上角齿轮，可以改主题色、文字色、背景色、字体和字号。' }),
        el('li', { text: '过滤：变量行 ⋯ → 隐藏变量或隐藏同类分支；底部「过滤」可以恢复。' }),
        el('li', { text: '变量监控：只显示当前楼层的楼层变化和角色变化，不显示时间戳；修改结果最多显示 3 行。' }),
        el('li', { text: '待修复变量：提示键名带点、空白键名、重复层级、status_current_variables 前缀、数字变字符串，可手动修复。' }),
        el('li', { text: '被「过滤」隐藏的变量，不会出现在变量监控里。' }),
        el('li', { text: '监控里的「技术项」默认隐藏，打开后可以看到 schema、缓存等变化。' }),
        el('li', { text: '读写走酒馆助手的变量接口，与它的变量管理器保持同一份数据。' }),
      ]),
      el('p', { className: 'vqe-help-foot', text: `变量速改 v${VERSION} · 需要酒馆助手（JS-Slash-Runner）以获得完整功能` }),
    );

    this.openSheet({
      kind: 'help',
      title: '使用说明',
      subtitle: '变量速改',
      body,
      footer: [makeButton('知道了', { action: 'sheet-close', primary: true, icon: 'check' })],
      focus: false,
    });
  }

  /* ------------------------------------------------------------------ */
  /* 操作分发                                                           */
  /* ------------------------------------------------------------------ */

  async handleAction(action, element) {
    switch (action) {
      case 'close':
        await this.close();
        return;
      case 'undo':
        await this.doUndo();
        return;
      case 'redo':
        await this.doRedo();
        return;
      case 'help':
        this.openHelp();
        return;
      case 'settings':
        this.openSettingsSheet();
        return;
      case 'settings-clear-color': {
        const key = element.dataset.key;
        if (key && Object.prototype.hasOwnProperty.call(this.uiSettings, key)) {
          this.uiSettings[key] = '';
          this.applyUiSettings();
          this.saveUiSettings();
          this.openSettingsSheet();
        }
        return;
      }
      case 'settings-reset':
        this.uiSettings = {
          accent: '',
          text: '',
          background: '',
          fontFamily: '',
          fontSize: 15,
        };
        this.applyUiSettings();
        this.saveUiSettings();
        this.openSettingsSheet();
        this.toast('界面设置已恢复默认', { type: 'success' });
        return;
      case 'settings-help':
        await this.closeSheet({ silent: true });
        this.openHelp();
        return;
      case 'retry-save':
        if (this.store.status.state === 'error') this.store.retry();
        return;
      case 'clear-search':
        this.clearSearch();
        return;
      case 'expand-all':
        this.expandAll();
        return;
      case 'collapse-all':
        this.collapseAll();
        return;
      case 'toggle-quick-filter':
        this.toggleQuickFilter();
        return;
      case 'refresh-vars':
        await this.loadCurrent();
        this.toast('已刷新当前变量', { type: 'info', inline: true });
        return;
      case 'inline-toggle': {
        if (!this.canEditCurrent()) {
          this.toast('当前范围不可编辑', { type: 'warn', inline: true });
          return;
        }
        const row = element.closest('.vqe-row');
        if (!row) return;
        let path;
        try {
          path = JSON.parse(row.dataset.path);
        } catch {
          return;
        }
        const current = getAtPath(this.store.data, path);
        if (typeof current !== 'boolean') return;
        const next = !current;
        this.store.setValue(path, next);
        this.toast(`${displayKey(path, this.store.data)} → ${next}`, {
          type: 'success',
          inline: true,
        });
        return;
      }
      case 'inline-dec':
      case 'inline-inc': {
        if (!this.canEditCurrent()) {
          this.toast('当前范围不可编辑', { type: 'warn', inline: true });
          return;
        }
        const row = element.closest('.vqe-row');
        if (!row) return;
        let path;
        try {
          path = JSON.parse(row.dataset.path);
        } catch {
          return;
        }
        const current = getAtPath(this.store.data, path);
        if (typeof current !== 'number' || !Number.isFinite(current)) return;
        const delta = action === 'inline-inc' ? 1 : -1;
        const next = Math.round((current + delta) * 1e6) / 1e6;
        this.store.setValue(path, next);
        this.toast(`${displayKey(path, this.store.data)}: ${current} → ${next}`, {
          type: 'info',
          inline: true,
        });
        return;
      }
      case 'prev-floor':
        this.stepFloor(-1);
        return;
      case 'next-floor':
        this.stepFloor(1);
        return;
      case 'latest-floor':
        this.gotoLatest();
        return;
      case 'add-root':
        if (this.canEditCurrent()) this.openAddSheet([]);
        return;
      case 'open-json':
        if (this.canEditCurrent()) this.openJsonSheet(null, { root: true });
        return;
      case 'monitor-section': {
        const scope = element.dataset.scope;
        if (scope) {
          if (this.monitorOpenSections.has(scope)) this.monitorOpenSections.delete(scope);
          else this.monitorOpenSections.add(scope);
          this.renderMonitor();
        }
        return;
      }
      case 'monitor-clear-filter':
        this.monitorQuery = '';
        this.monitorShowTechnical = false;
        this.renderMonitor();
        return;
      case 'monitor-clear':
        this.monitor.clear();
        this.monitorUnseen = 0;
        this.renderMonitor();
        this.renderFooter();
        this.renderStatus();
        this.toast('已清空当前聊天的监控记录', { type: 'info' });
        return;
      case 'repair-open': {
        const issue = this.repairIssues.find(item => item.id === element.dataset.id);
        if (issue) this.openRepairSheet(issue);
        return;
      }
      case 'repair-locate': {
        const issue = this.repairIssues.find(item => item.id === element.dataset.id);
        if (issue) this.locateRepairIssue(issue);
        return;
      }
      case 'repair-ignore': {
        if (element.dataset.id) {
          this.ignoredRepairs.add(element.dataset.id);
          this.renderMonitor();
          this.toast('本次会话已忽略这条提示', { type: 'info' });
        }
        return;
      }
      case 'repair-apply':
        this.applyRepair();
        return;
      case 'monitor-locate': {
        const entry = this.monitor.getEntry(element.dataset.id);
        if (entry) this.locateMonitorEntry(entry);
        return;
      }
      case 'monitor-restore': {
        const entry = this.monitor.getEntry(element.dataset.id);
        if (entry) this.restoreMonitorEntry(entry);
        return;
      }
      case 'open-filter':
        this.openFilterSheet();
        return;
      case 'filter-unhide': {
        try {
          const path = JSON.parse(element.dataset.path);
          this.unhidePath(path);
          this.openFilterSheet();
        } catch {
          /* ignore */
        }
        return;
      }
      case 'filter-clear':
        this.clearHidden();
        this.openFilterSheet();
        return;
      case 'goto-latest':
        this.gotoLatest();
        return;
      case 'init-message-vars':
        this.store.initializeEmpty();
        this.render();
        this.toast('已初始化空变量，接着添加第一个变量', { type: 'success' });
        setTimeout(() => this.openAddSheet([]), 160);
        return;
      case 'copy-prev-floor':
        this.copyPreviousFloor();
        return;
      case 'toggle': {
        const row = element.closest('.vqe-row');
        if (row) this.toggleExpand(JSON.parse(row.dataset.path));
        return;
      }
      case 'row-actions': {
        const row = element.closest('.vqe-row');
        if (row) this.openActions(JSON.parse(row.dataset.path));
        return;
      }
      case 'result-locate': {
        const result = element.closest('.vqe-result');
        if (result) this.locatePath(JSON.parse(result.dataset.path));
        return;
      }
      case 'sheet-close':
        await this.closeSheet();
        return;
      case 'sheet-done':
        await this.closeSheet();
        return;
      case 'sheet-copy-path':
        await this.copyPath(this.sheetPath || []);
        return;
      case 'sheet-delete':
        if (this.sheetPath) this.confirmDelete(this.sheetPath);
        return;
      case 'sheet-rename':
        if (this.sheetPath) this.openRenameSheet(this.sheetPath);
        return;
      case 'sheet-add':
        if (this.sheetPath) this.openAddSheet(this.sheetPath);
        return;
      case 'sheet-json':
        this.openJsonSheet(this.sheetPath || [], { root: (this.sheetPath || []).length === 0 });
        return;
      case 'step': {
        const delta = Number(element.dataset.delta) || 0;
        const input = this.sheetBody.querySelector('.vqe-number-input');
        const path = this.sheetPath;
        if (!path) return;
        const current = getAtPath(this.store.data, path);
        const base = typeof current === 'number' && Number.isFinite(current) ? current : 0;
        const next = Math.round((base + delta) * 1e6) / 1e6;
        this.store.setValue(path, next);
        if (input) {
          input.value = String(next);
          input.classList.remove('is-invalid');
        }
        return;
      }
      case 'null-to-string':
      case 'null-to-number':
      case 'null-to-boolean': {
        if (!this.sheetPath) return;
        const next =
          action === 'null-to-string' ? '' : action === 'null-to-number' ? 0 : false;
        this.store.setValue(this.sheetPath, next);
        this.openEditor(this.sheetPath);
        return;
      }
      case 'json-format':
        this.formatJson();
        return;
      case 'json-copy':
        await this.copyText(this.jsonContext?.textarea.value || '', 'JSON 已复制');
        return;
      case 'json-import':
        this.importJsonFile();
        return;
      case 'json-export':
        this.exportJson();
        return;
      case 'json-apply':
        this.applyJson();
        return;
      case 'add-submit':
        this.submitAdd();
        return;
      case 'rename-submit':
        this.submitRename();
        return;
      case 'delete-confirm':
        this.confirmDeleteSubmit();
        return;
      case 'actions-edit':
        if (this.actionsPath) {
          const path = this.actionsPath;
          await this.closeSheet({ silent: true });
          this.openEditor(path);
        }
        return;
      case 'actions-locate':
        if (this.actionsPath) {
          const path = this.actionsPath;
          await this.closeSheet({ silent: true });
          this.locatePath(path);
        }
        return;
      case 'actions-add':
        if (this.actionsPath) {
          const path = this.actionsPath;
          await this.closeSheet({ silent: true });
          this.openAddSheet(path);
        }
        return;
      case 'actions-rename':
        if (this.actionsPath) {
          const path = this.actionsPath;
          await this.closeSheet({ silent: true });
          this.openRenameSheet(path);
        }
        return;
      case 'actions-hide-group':
        if (this.actionsPath) this.openBranchFilter(this.actionsPath);
        return;
      case 'actions-hide':
        if (this.actionsPath) {
          const path = this.actionsPath;
          await this.closeSheet({ silent: true });
          this.hidePath(path);
        }
        return;
      case 'actions-copy-path':
        if (this.actionsPath) {
          const path = this.actionsPath;
          await this.closeSheet({ silent: true });
          await this.copyPath(path);
        }
        return;
      case 'actions-copy-value':
        if (this.actionsPath) {
          const path = this.actionsPath;
          await this.closeSheet({ silent: true });
          await this.copyValue(path);
        }
        return;
      case 'actions-delete':
        if (this.actionsPath) {
          const path = this.actionsPath;
          await this.closeSheet({ silent: true });
          this.confirmDelete(path);
        }
        return;
      default:
        return;
    }
  }

  async doUndo() {
    if (this.tab === 'monitor') return;
    if (this.sheetKind && this.sheetKind !== 'help') await this.closeSheet({ silent: true });
    const label = await this.store.undo();
    this.render();
    if (label) {
      this.toast(`已撤销：${label}`, {
        type: 'info',
        action: { label: '重做', onClick: () => this.doRedo() },
      });
    } else {
      this.toast('没有可撤销的操作', { type: 'info' });
    }
  }

  async doRedo() {
    if (this.tab === 'monitor') return;
    if (this.sheetKind && this.sheetKind !== 'help') await this.closeSheet({ silent: true });
    const label = await this.store.redo();
    this.render();
    if (label) this.toast(`已重做：${label}`, { type: 'success' });
    else this.toast('没有可重做的操作', { type: 'info' });
  }

  copyPreviousFloor() {
    const index = this.messages.findIndex(message => message.id === this.messageId);
    const previous = [...this.messages.slice(0, index)].reverse().find(message => message.hasVariables);
    if (!previous) {
      this.toast('上一楼没有可复制的变量', { type: 'error' });
      return;
    }
    try {
      const info = getSwipeInfo(previous.id);
      let data = {};
      for (let swipe = 0; swipe < Math.max(1, info.count); swipe += 1) {
        const candidate = readMessageVariables(previous.id, swipe);
        if (getRootCount(candidate) > 0) {
          data = candidate;
          break;
        }
      }
      this.store.replaceAll(data, { force: true, label: `复制第 ${previous.id + 1} 楼` });
      this.render();
      this.toast(`已复制第 ${previous.id + 1} 楼的变量`, {
        type: 'success',
        action: { label: '撤销', onClick: () => this.doUndo() },
      });
    } catch (error) {
      this.toast(error.message || '复制失败', { type: 'error' });
    }
  }

  async locateMonitorEntry(entry) {
    if (entry.chatId && entry.chatId !== getChatId()) {
      this.toast('聊天已经切换，这条记录不再适用', { type: 'warn' });
      return;
    }
    if (entry.scope === 'chat') {
      if (this.tab !== 'chat') await this.setTab('chat');
    } else if (entry.scope === 'character') {
      const currentKey = getCharacterKey(getCharacterInfo());
      if (entry.characterKey && entry.characterKey !== currentKey) {
        this.toast('角色已经切换，这条记录不再适用', { type: 'warn' });
        return;
      }
      if (this.tab !== 'character') await this.setTab('character');
    } else {
      this.refreshMessages();
      if (!this.messages.some(message => message.id === entry.messageId)) {
        this.toast('这条变化所在的楼层已经被删除了', { type: 'warn' });
        return;
      }
      if (this.tab !== 'message') await this.setTab('message');
      if (this.messageId !== entry.messageId) {
        await this.selectFloor(entry.messageId, { follow: false });
      }
      if (this.swipeIndex !== entry.swipeIndex) {
        await this.selectSwipe(entry.swipeIndex);
      }
    }

    if (getAtPath(this.store.data, entry.path) === undefined) {
      this.toast(
        entry.kind === 'removed'
          ? '这个变量已经被删除，可以点「恢复」找回'
          : '这个变量已经不存在了',
        { type: 'warn' },
      );
      return;
    }
    this.openEditor(entry.path);
  }

  async restoreMonitorEntry(entry) {
    if (entry.chatId && entry.chatId !== getChatId()) {
      this.toast('聊天已经切换，不能恢复旧聊天的变量', { type: 'warn' });
      return;
    }
    if (entry.scope === 'character') {
      const currentKey = getCharacterKey(getCharacterInfo());
      if (entry.characterKey && entry.characterKey !== currentKey) {
        this.toast('角色已经切换，不能恢复旧角色的变量', { type: 'warn' });
        return;
      }
    }
    try {
      let data =
        entry.scope === 'chat'
          ? readChatVariables()
          : entry.scope === 'character'
            ? readCharacterVariables()
            : readMessageVariables(entry.messageId, entry.swipeIndex);

      if (entry.path.length === 0) {
        data = entry.kind === 'added' ? {} : clone(entry.oldValue);
      } else if (entry.kind === 'added') {
        deleteAtPath(data, entry.path);
      } else {
        setAtPath(data, entry.path, clone(entry.oldValue));
      }

      if (entry.scope === 'chat') await writeChatVariables(data);
      else if (entry.scope === 'character') await writeCharacterVariables(data);
      else await writeMessageVariables(entry.messageId, entry.swipeIndex, data);

      this.monitor.markLocalWrite();
      this.monitor.poll();

      const viewing =
        (entry.scope === 'chat' && this.tab === 'chat') ||
        (entry.scope === 'character' && this.tab === 'character') ||
        (entry.scope === 'message' &&
          this.tab === 'message' &&
          this.messageId === entry.messageId &&
          this.swipeIndex === entry.swipeIndex);
      if (viewing) await this.loadCurrent();

      this.toast(`已恢复 ${compactPath(entry.path)}`, { type: 'success' });
      if (this.tab === 'monitor') {
        this.renderMonitor();
        this.renderFooter();
      }
    } catch (error) {
      this.toast(error.message || '恢复失败', { type: 'error' });
    }
  }

  /* ------------------------------------------------------------------ */
  /* 小工具                                                             */
  /* ------------------------------------------------------------------ */

  async copyPath(path) {
    await this.copyText(pathToText(path) || '根变量', '路径已复制');
  }

  async copyValue(path) {
    const value = getAtPath(this.store.data, path);
    const text = typeof value === 'string' ? value : JSON.stringify(value, null, 2);
    await this.copyText(text ?? '', '值已复制');
  }

  async copyText(text, successMessage = '已复制') {
    try {
      await navigator.clipboard.writeText(text);
      this.toast(successMessage, { type: 'success' });
      return;
    } catch {
      /* fallthrough */
    }
    try {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      textarea.style.left = '-9999px';
      document.body.append(textarea);
      textarea.select();
      const ok = document.execCommand('copy');
      textarea.remove();
      this.toast(ok ? successMessage : '复制失败', { type: ok ? 'success' : 'error' });
    } catch {
      this.toast('复制失败，请手动选择文本', { type: 'error' });
    }
  }

  downloadJson(filename, data) {
    try {
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = filename;
      document.body.append(anchor);
      anchor.click();
      anchor.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1500);
      this.toast('已导出 JSON', { type: 'success' });
    } catch {
      this.toast('导出失败', { type: 'error' });
    }
  }

  toast(message, { type = 'info', action = null, inline = false } = {}) {
    if (!this.toastHost) return;
    if (inline) {
      this.toastHost.querySelectorAll('.vqe-toast.is-inline').forEach(node => node.remove());
    }
    const toast = el('div', { className: `vqe-toast is-${type}${inline ? ' is-inline' : ''}` });
    toast.append(el('span', { className: 'vqe-toast-text', text: message }));
    if (action) {
      const button = el('button', {
        type: 'button',
        className: 'vqe-toast-action',
        text: action.label,
      });
      button.addEventListener('click', event => {
        event.stopPropagation();
        toast.remove();
        action.onClick?.();
      });
      toast.append(button);
    }

    this.toastHost.append(toast);
    while (this.toastHost.children.length > 3) this.toastHost.firstElementChild?.remove();
    requestAnimationFrame(() => toast.classList.add('is-show'));
    setTimeout(() => {
      toast.classList.remove('is-show');
      setTimeout(() => toast.remove(), 220);
    }, inline ? 2000 : 3400);
  }

  updateViewportVars() {
    this.overlay?.classList.toggle('is-mobile', this.isMobile());
    if (!this.isOpen) return;
    const viewport = window.visualViewport;
    if (!this.isMobile() || !viewport) {
      this.clearViewportVars();
      return;
    }
    this.clearViewportVars();

    const apply = () => {
      this.overlay.style.setProperty('--vqe-vvh', `${Math.round(viewport.height)}px`);
      this.overlay.style.setProperty('--vqe-vvtop', `${Math.round(viewport.offsetTop)}px`);
    };
    apply();
    viewport.addEventListener('resize', apply);
    viewport.addEventListener('scroll', apply);
    this.viewportCleanup = () => {
      viewport.removeEventListener('resize', apply);
      viewport.removeEventListener('scroll', apply);
    };
  }

  clearViewportVars() {
    this.viewportCleanup?.();
    this.viewportCleanup = null;
    if (!this.overlay) return;
    this.overlay.style.removeProperty('--vqe-vvh');
    this.overlay.style.removeProperty('--vqe-vvtop');
  }
}

function iconButtonHTML(name, label) {
  return `<button class="vqe-icon-btn" type="button" data-act="${name === 'close' ? 'close' : name}" aria-label="${label}" title="${label}">${iconHTML(name, 18)}</button>`;
}
