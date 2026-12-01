# 变量速改（Variable Quick Edit）

给 SillyTavern / 酒馆助手用的变量快捷编辑器：把「聊天变量」「楼层变量」「角色变量」「变量变化监控」放在一个对手机友好的面板里，并支持手动过滤、界面颜色与字体设置。

不替换酒馆助手的变量管理器，而是和它读写同一份数据：酒馆助手的变量管理器里改了什么，这里刷新就能看到；这里改完，酒馆助手那边也会同步。

---

## 安装

当前已安装到：

```text
G:\txt\TauriTavern\data\default-user\extensions\variable-quick-edit
```

使用步骤：

1. 启动 / 刷新 TauriTavern（或 SillyTavern 网页）。
2. 点右上角的 **魔杖图标**（扩展菜单）。
3. 点 **变量速改**。

如果菜单里没有出现：

- 确认文件夹里直接有 `manifest.json`、`index.js`、`style.css`，不要多套一层目录；
- 刷新页面（F5 / Ctrl+R）；
- 查看酒馆的扩展列表里是否出现「变量速改」。

---

## 安装到手机

先记住一点：**扩展要装在「手机连的那个酒馆服务端」上，不是装在手机浏览器里。**

### 情况 A：手机浏览器连电脑 / 云端的酒馆（最常见）

- 电脑或云端已经装好扩展，手机打开同一个酒馆地址即可，不需要在手机上重复安装。
- 手机和电脑在同一 Wi-Fi 时，用电脑局域网 IP 访问，例如 `http://192.168.1.20:8000`。
- 网页版 SillyTavern 需要在 `config.yaml` 里开启：
  ```yaml
  listen: true
  whitelist:
    - 192.168.1.0/24
  ```
  然后重启酒馆，并放行防火墙端口。
- **TauriTavern 桌面版不提供手机网页入口**；手机要连的是另一个网页版 / 云酒馆，不能直接读 `G:\txt` 里的数据。

### 情况 B：安卓手机本地酒馆（Termux / 手机酒馆 App）

1. 把 `变量速改-v0.2.0.zip` 传到手机并解压。
2. 找到手机酒馆的数据目录，例如：
   - Termux：`~/SillyTavern/data/default-user/extensions/`
   - 手机 App：它的 `data/default-user/extensions/`（用 App 自带的文件管理）
3. 把整个 `variable-quick-edit` 文件夹放进去，确认里面直接是：
   ```text
   extensions/variable-quick-edit/manifest.json
   extensions/variable-quick-edit/index.js
   ```
4. 重启酒馆 / 刷新页面 → 魔杖菜单 → 变量速改。

Termux 示例：

```bash
pkg install unzip
unzip 变量速改-v0.2.0.zip -d ~/SillyTavern/data/default-user/extensions/
```

如果手机酒馆 App 有「从 zip 安装扩展」，也可以直接选 zip；没有的话就按上面的文件夹方式放。

### 情况 B-2：TauriTavern 安卓版（`com.tauritavern.client`）

TauriTavern 安卓版的数据目录在：

```text
/storage/emulated/0/Android/data/com.tauritavern.client/data/default-user/extensions
```

它**不适合用文件管理器 / ZArchiver 手动解压进去**：Android 11+ 的 `Android/data` 有作用域存储限制，别的 App 创建的文件属主和权限可能不对，TauriTavern 读取时就会报：

```text
Failed to discover extensions ... Permission denied (os error 13)
```

TauriTavern 支持的安装方式是：

1. **扩展抽屉 → 安装扩展（Install extension）**：只接受匿名 HTTP(S) Git 地址，**不支持 zip 安装**。把插件放到一个公开的 GitHub / Gitee 仓库，仓库根目录直接是 `manifest.json`、`index.js` 等文件，然后在手机上填：
   ```text
   https://github.com/你的用户名/variable-quick-edit.git
   ```
2. **LAN Sync / TT-Sync**：电脑上的 TauriTavern 已经装好这个插件，用同一 Wi-Fi 和手机配对，选择「扩展」数据集同步过去。让 TauriTavern 自己写文件，权限就对了。只勾选扩展，不要全选，避免覆盖手机聊天。
3. **ADB（进阶）**：用 USB 调试把文件夹推到上面的目录，再视情况修正权限；没有 adb 就优先用前两种。

如果已经手动复制过并出现上面的报错：

- 先删掉 `extensions/variable-quick-edit` 这个文件夹，重启 TauriTavern，确认报错消失；
- 再用「安装扩展」或「LAN Sync」重新装；
- 不要反复把 zip 解压到 `Android/data` 里试。

### 情况 C：云酒馆（Colab / 服务器 / 面板）

用 JupyterLab、面板文件管理器或 SFTP，把 `variable-quick-edit` 文件夹上传到：

```text
SillyTavern/data/default-user/extensions/variable-quick-edit
```

然后刷新酒馆。注意是上传**解压后的文件夹**，不是只把 zip 丢在目录里（除非面板明确支持 zip 安装）。

### 情况 D：iPhone / iPad

iOS 一般不在本地跑酒馆；在电脑或云端服务端安装，手机浏览器访问同一个地址即可。扩展的手机界面已经适配，不需要额外装 App。

---

## 功能

### 聊天变量

- 树形浏览：对象 / 数组可展开，普通值点一下就能编辑。
- 搜索：变量名、值、点路径都能搜，例如 `生命值`、`stat_data.主角.金钱`。
- 数字编辑：直接输入，或用 `− / +`、`±1 / ±10` 快速调整。
- 文本、布尔、空值分别有对应的编辑控件。
- 新建 / 重命名 / 删除 / 复制路径 / 复制值。
- 自动保存 + 顶部撤销 / 重做（最多 25 步）。
- JSON 总览：整体查看、导入、导出、格式化、应用。

### 楼层变量

- 选择任意消息楼层，支持多 swipe。
- 当前 swipe 走酒馆助手的 `replaceVariables`；其他 swipe 走 `setChatMessages`，不会强行切换正文。
- 楼层没有变量时，可以新建空变量，或复制上一楼的变量。
- 编辑历史楼层会提示「不会同步到最新楼」。

### 角色变量

- 第三个标签页，读写角色卡自己的变量（酒馆助手的角色变量）。
- 和聊天/楼层变量一样支持树形浏览、搜索、编辑、JSON 和撤销。
- 保存角色变量需要酒馆助手；没有安装时该页只读/提示。

### 界面设置

- 右上角齿轮打开。
- 可改主题色、文字色、背景色，留空即跟随酒馆主题。
- 可改界面字体和字号（只影响这个面板，不污染酒馆全局）。
- 设置保存在本机，点「恢复默认」一键还原。

### 变量过滤

- 变量行右侧 `⋯` → 「隐藏变量」，把不重要的变量收起来。
- 底部「过滤」可查看/恢复当前范围的隐藏项，也可以全部恢复。
- 隐藏只影响显示，不改数据、不影响监控。
- 聊天 / 楼层 / 角色三个范围各自独立。

### 变量监控

- 后台约每 2 秒检查当前聊天的「聊天变量」「最新楼层变量」和「角色变量」。
- 自动记录变化：路径、旧值 → 新值、数字增量、时间、来源（你 / 外部）。
- 点「定位」直接跳到对应变量并打开编辑。
- 点「恢复」把变量改回变化前的值；恢复本身也会留下一条记录。
- 暂停 / 继续 / 清空；筛选路径或值；「技术项」开关控制 `schema`、`initialized_lorebooks`、`_post_process_*` 等噪音。
- 关闭面板后监控仍在后台记录，下次打开「变量监控」即可查看本次会话的变化。

---

## 手机兼容

- 手机上全屏显示，桌面端居中弹窗。
- 编辑用底部抽屉，按钮和输入框按触控尺寸设计。
- 适配 `visualViewport`：软键盘弹出时面板高度会跟着可视区域收缩。
- 使用 `safe-area-inset-*` 处理刘海 / 底部手势条。
- 输入框在手机端保持 16px，避免 iOS 聚焦时自动放大。
- 支持 320px 宽的小屏。

---

## 数据与安全

- 读写优先走 `window.TavernHelper` 的变量接口；没有酒馆助手时退回酒馆原生对象。
- 自动保存是防抖保存（约 350ms），不是每次按键都写盘。
- 聊天切换时如果还有未保存修改，会丢弃而不是写到新聊天，避免串档。
- 修改前建议先用「JSON 总览 → 导出」备份，尤其是大规模替换。
- 变量监控只保留当前页面会话内的最近 300 条变化，不写 localStorage，不额外上传。
- 界面颜色/字体和手动过滤设置保存在本机 localStorage；换设备或清缓存后会恢复默认。

---

## 兼容性

- SillyTavern 1.13+（manifest `minimum_client_version` 1.13.0）。
- 酒馆助手（JS-Slash-Runner）4.x 完整功能；没有酒馆助手时聊天/楼层变量走原生回退，角色变量只能读、不能保存。
- 无第三方依赖，不需要构建步骤。
- 使用 ES Module，酒馆以 `<script type="module">` 加载扩展即可。

---

## 文件结构

```text
variable-quick-edit/
├─ manifest.json   扩展声明
├─ index.js        入口 / 扩展菜单
├─ core.js         数据读写、树工具、差异对比、自动保存 / 撤销
├─ monitor.js      变量监控（轮询 + diff）
├─ ui.js           面板、树、搜索、编辑抽屉、监控页
├─ style.css       主题 / 手机 / 桌面样式
└─ README.md
```

---

## 已知限制

- 变量监控只覆盖当前聊天，不跨聊天保存历史；角色变量按当前角色卡监控。
- 历史楼层只有在面板打开并选中该楼层时才会被监控；后台只盯最新楼层。
- 手动过滤按「聊天 / 楼层 / 角色」三个范围全局保存，不按单条聊天区分；路径不存在时不会显示。
- 数组中间插入 / 删除后，按索引记录的变化可能发生位移；「恢复」按路径尽力还原，不保证数组顺序完全一致。
- 酒馆助手的变量管理器如果正开着消息楼层页，它自己的刷新依赖酒馆消息事件；本插件写入后可在它那边点刷新按钮查看。
- 极长的文本（几万字）在手机浏览器里编辑仍会受输入法性能限制，建议用 JSON 模式或电脑端处理。

---

## 版本

- 0.2.0：新增界面设置（颜色 / 字体 / 字号）、手动变量过滤、角色变量编辑与监控；变量监控现在同时记录聊天、最新楼层和角色变量。
- 0.1.0：首个版本。聊天 / 楼层变量编辑、搜索、自动保存、撤销、JSON 模式、变量监控（记录 / 定位 / 恢复）。
