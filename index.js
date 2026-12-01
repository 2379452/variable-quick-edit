/**
 * 变量速改 · 入口
 *
 * 只在「扩展菜单」（魔杖图标）里加一项，不往聊天界面塞悬浮按钮。
 */

import { VERSION } from './core.js';
import { VariablePanel } from './ui.js';

const INIT_FLAG = '__variable_quick_edit_initialized__';

if (!window[INIT_FLAG]) {
  window[INIT_FLAG] = true;
  boot();
}

function boot() {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
}

function init() {
  const panel = new VariablePanel();
  panel.mount();
  window.__VQE__ = { panel, version: VERSION };
  injectMenu(panel);
}

function injectMenu(panel) {
  let item = null;

  const createItem = () => {
    item = document.createElement('div');
    item.id = 'vqe-menu-item';
    item.className = 'list-group-item flex-container flexGap5 interactable';
    item.tabIndex = 0;
    item.setAttribute('role', 'listitem');
    item.title = '酒馆助手变量快捷编辑';
    item.innerHTML =
      '<div class="fa-fw fa-solid fa-pen-to-square extensionsMenuExtensionButton"></div><span>变量速改</span>';

    const activate = () => panel.open();
    item.addEventListener('click', activate);
    item.addEventListener('keydown', event => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        activate();
      }
    });
    return item;
  };

  const ensure = () => {
    const menu = document.getElementById('extensionsMenu');
    if (!menu) return false;
    if (!item) createItem();
    if (!menu.contains(item)) menu.appendChild(item);
    return true;
  };

  if (!ensure()) {
    const observer = new MutationObserver(() => {
      if (ensure()) observer.disconnect();
    });
    observer.observe(document.body, { childList: true, subtree: true });
    setTimeout(() => observer.disconnect(), 30000);
  }

  // 有些版本会在切换设置时重建扩展菜单，重建后把入口补回去。
  const attachMenuWatcher = () => {
    const menu = document.getElementById('extensionsMenu');
    if (!menu) {
      setTimeout(attachMenuWatcher, 1000);
      return;
    }
    if (menu.dataset.vqeWatched === '1') return;
    menu.dataset.vqeWatched = '1';
    new MutationObserver(() => {
      if (!item) createItem();
      if (!menu.contains(item)) menu.appendChild(item);
    }).observe(menu, { childList: true });
  };
  attachMenuWatcher();

  // 极少数情况下酒馆会整个替换扩展菜单节点，低频补一次入口。
  setInterval(() => {
    if (!document.getElementById('vqe-menu-item')) ensure();
  }, 5000);
}
