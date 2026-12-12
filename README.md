<div align="center">

# web-customizer-userjs

**模块化的网页定制工具箱 · Tampermonkey 用户脚本**

[![Version](https://img.shields.io/badge/version-2.11.2-0078D4.svg)](web-customizer.user.js)
[![License](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Tampermonkey](https://img.shields.io/badge/requires-Tampermonkey-00485B.svg)](https://www.tampermonkey.net/)
[![CI](https://github.com/spirodelazz/web-customizer-userjs/actions/workflows/ci.yml/badge.svg)](https://github.com/spirodelazz/web-customizer-userjs/actions/workflows/ci.yml)

</div>

一个运行在 Tampermonkey 中的用户脚本，定位为网页定制化工具箱。采用模块化架构：每个功能模块拥有独立的配置命名空间、启用开关与专属设置，互不干扰；全站模块另有模块级黑名单，站点专属模块通过 `hosts` 声明作用域名，仅在对应网站生效；设置面板的模块区块自动生成，新增模块无需改动框架。源码按 `core`（框架）与 `modules`（功能模块）拆分在 `src/` 目录，由 `build.js` 拼接为单文件产物 `web-customizer.user.js`。

内置五个模块：回到顶部悬浮球、B 站合集随机播放、雪球优化（隐藏右侧栏 + 防跳顶）、雪球精简左侧导航、X（推特）隐藏右侧栏。

## 功能特性

| 模块 | ID | 作用域 | 说明 |
| --- | --- | --- | --- |
| 回到顶部 | `backToTop` | 全站 | 可拖拽悬浮球 + 滚动进度环，下滑超过 200px 才显示 |
| 雪球优化 | `xueqiuWide` | 雪球 | 隐藏右侧栏并拉宽正文，覆盖首页 / 帖子页 / 用户主页 / 个股与指数页（逐页类名规则 + 几何识别兜底，拉宽后受「正文最大宽度」版心约束并居中）；站点重渲染把 `scrollTop` 夹回 0 时自动还原滚动位置（防页面自动跳顶，点击 / 按键 / 路由跳转不干预） |
| 随机播放 | `biliRandom` | B 站 | 合集标题旁注入「随机播放」，当前视频置顶、其余随机；SPA 免刷新连播，顺序跨刷新续播。视频列表页（`/list/…`）面板头部注入同名按钮，打乱全量列表后按随机顺序连播；UP 主投稿页「播放全部」旁同理 |
| 雪球精简左侧导航 | `xueqiuNav` | 雪球 | 摘掉左侧导航里的「行情 / 基金 / 私募 / 我的资产 / 创作者中心」入口，只留首页、自选与我的消息分组；按导航文字定位（不绑 CSS Module hash 类名），顶部标签栏的同名项不受影响，SPA 换页重渲染后自动补做 |
| X 隐藏右侧栏 | `xSidebarHide` | x.com / twitter.com | 纯 CSS 隐藏 `[data-testid="sidebarColumn"]`，无定时器、无 DOM 扫描 |

框架级能力：

- **模块黑名单（仅回到顶部）**：`backToTop` 区块支持模块级黑名单，只禁用该模块；规则支持 `example.com`（含子域名）、`*.example.com`、`*`。
- **站点专属模块自动限定作用域**：通过 `defineModule` 的 `hosts` 字段声明作用域名（复用同一套匹配规则），当前域名不在作用域内时模块休眠，面板显示「仅适用于：…」而非黑名单框。
- **本机地址一律禁用**：`localhost`、`127.0.0.1`、`::1`、内网 IP（10.x / 172.16-31.x / 192.168.x / 169.254.x / 0.x）、`*.local` / `*.lan` / `*.home` / `*.arpa`、`file:` 页面上所有功能自动禁用（设置面板仍可打开）。
- **当前网站快捷操作**：回到顶部区块内有「加入 / 移出黑名单」按钮，保存后生效。
- **配置隔离**：按 `config.modules.<id>` 存储，模块未声明的字段自动丢弃；旧版扁平配置首次读取时自动迁移。
- **统一调度**：站点专属模块共用同一个定时器与同一个 `body` 观察器（任务按各自周期到期才执行），标签页切后台时整体停摆、回到前台补跑；模块改用 `everyTask` / `onBodyMutation` 注册，注册按函数去重。
- **样式隔离**：界面基于 Shadow DOM，自动适配明暗主题，不与页面样式互相污染。

## 安装

**方式一：从 GitHub 安装（推荐）**

1. Chrome / Edge 安装 [Tampermonkey](https://www.tampermonkey.net/)。
2. 打开安装链接：[web-customizer.user.js](https://github.com/spirodelazz/web-customizer-userjs/raw/main/web-customizer.user.js)。
3. Tampermonkey 弹出安装页后点「安装」，之后自动从仓库获取更新。

**方式二：手动粘贴**

在 Tampermonkey 中「添加新脚本」，清空默认内容后粘贴 `web-customizer.user.js` 全文，`Ctrl + S` 保存。也可在「实用工具」页选择「从文件导入」。

## 使用

| 操作 | 效果 |
| --- | --- |
| 左键点击悬浮球 | 平滑回到顶部 |
| 按住拖动悬浮球 | 调整位置（自动保存） |
| 右键悬浮球 / 点击 ⚙ 角标 | 打开设置面板 |
| 雪球页面滚动中突然跳回顶部 | 自动还原到原位置（防页面自动跳顶，点击 / 按 Home / 换页不干预） |
| 点击合集标题旁「随机播放」 | 打乱播放顺序（当前视频置顶），侧栏同步重排并滚回顶部 |
| 点击播放列表面板头部「随机播放」 | 打乱「UP主的全部视频」全量顺序（当前集置顶），播完按随机顺序连播；再点一次关闭 |
| 点击投稿页「播放全部」旁「随机播放」 | 从当前页随机挑一集开始，进入列表页后按打乱顺序连播整个列表 |
| 访问 xueqiu.com | 自动隐藏右侧栏并拉宽正文；左侧导航只剩首页 / 自选 / 我的消息分组 |
| 访问 x.com / twitter.com | 自动隐藏右侧栏，只保留导航与时间线 |

> 随机顺序保存在标签页会话（`sessionStorage`）中，整页刷新后按原顺序续播，关闭标签页清除；每连播 10 集会整页刷新一次以回收播放器内存（约 1~2 秒）。记得打开播放器的「自动连播」。
>
> 视频列表页（`/list/…`）的随机播放需要先把整个列表拉完（40 条/页，1900 条的 UP 主约 10~20 秒，界面有进度提示），结果缓存在 `localStorage` 12 小时，同一 UP 主二次点击立即生效；列表页切换视频走整页跳转（B 站没有可用的免刷新接口）。

## 设置与黑名单

面板内每个模块一个区块（启用开关、专属设置、模块动作按钮、当前网站状态标签）；回到顶部区块另有本模块黑名单与「加入 / 移出」按钮，站点专属模块显示作用域名。修改后点「保存」生效。模块生效判定：

```text
模块开关 && 非本机地址 && 命中模块作用域（hosts）&& 不在本模块黑名单
```

若当前网站在黑名单内，对应功能的悬浮球 / 按钮会隐藏，但仍可通过油猴菜单打开设置查看状态。

## 数据存储

配置保存在 Tampermonkey 脚本存储中，键名 `wb_web_customizer_config_v2`：

```javascript
{
  modules: {
    backToTop:    { enabled: true, blacklist: [], showThreshold: 200, btnPos: null },
    biliRandom:   { enabled: true },
    xueqiuWide:   { enabled: true, middleWidth: 0, maxWidth: 1000 },
    xueqiuNav:    { enabled: true },
    xSidebarHide: { enabled: true, mainWidth: 0 }
  }
}
```

早期扁平配置（`wb_web_customizer_config_v1` / `wb_backtop_config_v1`）首次读取时自动迁移。更换电脑需在「实用工具」中备份 / 恢复脚本数据。

## 扩展新模块

调用一次 `defineModule` 即可，面板区块与配置存储自动生成：

```javascript
defineModule({
  id: "yourFeature",             // 模块唯一 ID（配置命名空间）
  label: "功能名称",
  icon: "🔧",
  defaults: { yourSetting: 1 },  // 模块专属默认配置
  hosts: ["example.com"],        // 可选：作用域名白名单（含子域名），声明后无模块黑名单
  mount: function (shadowRoot) { /* 构建模块 UI */ },
  refresh: function () { /* 配置变化后刷新状态 */ },
  onScroll: function () {},      // 可选
  onResize: function () {},      // 可选
  settings: [                    // 可选：数字设置项，面板自动渲染 + 校验
    { key: "yourSetting", label: "数值项：", min: 0, max: 100, step: 1 }
  ],
  actions: [                     // 可选：面板底部按钮，执行模块自己的逻辑
    { id: "reset", label: "重置位置", run: function () {} }
  ],
  renderSettings: function (box) { /* 面板里的自定义控件 */ }
});
```

模块内用 `isModuleEnabledHere("yourFeature")` 判定是否生效，黑名单、本机地址与作用域管控对新模块自动生效。

## 项目结构

```
web-customizer-userjs/
├── src/
│   ├── header.user.js               UserScript 元数据 + IIFE 开头
│   ├── footer.user.js               扩展点说明 + IIFE 结尾
│   ├── core/
│   │   ├── util.js                  纯函数工具（域名匹配 / 集数标识等，可被单测直接 require）
│   │   ├── registry.js              模块注册表、配置存储与迁移、黑名单与站点判定
│   │   ├── scheduler.js             统一调度：单定时器 + 单 body 观察器 + 可见性暂停
│   │   ├── ui.js                    Shadow DOM、样式、通用拖拽、Toast
│   │   ├── panel.js                 设置面板
│   │   └── init.js                  初始化与油猴菜单
│   └── modules/
│       ├── back-to-top.js           回到顶部悬浮球
│       ├── bili-core.js             B站随机播放共享底座：按钮 / 播放器接管 / 页面注册
│       ├── bili-pod.js              合集 / 分P 随机播放（/video/ 页）
│       ├── bili-list.js             视频列表页随机播放（/list/<mid>）
│       ├── bili-space.js            投稿页随机入口（space.bilibili.com）
│       ├── xueqiu-wide.js           雪球优化：隐藏右侧栏并拉宽正文 + 防页面自动跳顶
│       ├── xueqiu-nav.js            雪球精简左侧导航
│       └── x-sidebar.js             X（推特）隐藏右侧栏
├── test/                            纯函数单元测试（node --test）
├── build.js                         构建脚本：按固定顺序拼接 src/ → 产物（含分片断言）
├── .gitattributes                   行尾统一为 LF（产物由源文件逐字拼接，行尾必须一致）
├── web-customizer.user.js           构建产物（安装与分发用）
├── diagnostic/_harness.py               诊断公共底座（GM 打桩 / 浏览器启动 / 产物注入）
├── diagnostic/xq-console-diagnostic.js  雪球 DOM 诊断脚本（Console 手动执行）
├── diagnostic/verify-xq-fixes.py        雪球模块场景验证（无头 Chromium）
├── diagnostic/perf-compare-xq.py        雪球模块布局读取次数对比
├── diagnostic/live-check-xq.py          线上真实页面巡检（右栏隐藏 / 误标记 / 异常）
├── diagnostic/watch-user-page-scroll.py 用户主页滚动采样（需人工过一次滑屏验证）
├── diagnostic/test-bili-list-shuffle.py B站列表页随机播放验证（注入产物 → 点按钮 → 断言连播接管）
├── diagnostic/test-bili-space-shuffle.py B站投稿页随机播放按钮位置与跳转验证
├── CHANGELOG.md
└── .github/workflows/ci.yml         CI：构建一致性校验 + node --check
```

## 兼容性与已知限制

- 面向 Chrome / Edge + Tampermonkey，其他脚本管理器未验证。
- 站点改版可能导致选择器失效：雪球有几何识别兜底，B 站与 X 依赖当前 DOM 契约，需要时请提 Issue。
- 随机播放依赖 B 站播放器的 `player.next/prev` 与 `reload`，属非公开行为，接口变动会导致模块失效。

## 开发

源码在 `src/` 下，所有文件共享同一个 IIFE 作用域（无模块系统、无依赖），构建只做文本拼接。修改 `src/` 后运行 `node build.js` 重新生成产物，产物与源码需一并提交：

```bash
node build.js && node --check web-customizer.user.js
```

CI 会重新构建并校验产物与仓库中的一致（`git diff --exit-code`），提交源码改动而未重新构建会直接失败。

仓库用 `.gitattributes` 固定 LF 行尾（`* text=auto eol=lf`），`build.js` 拼接时也会逐文件把 CRLF 归一为 LF——产物只取决于内容，Windows 与 CI 构建出的字节完全相同。

纯函数有单元测试，CI 同步执行：

```bash
node --test "test/**/*.test.js"
```

`build.js` 自带断言（分片存在、行尾归一、结尾换行、元数据在首行、模块 id 唯一、hosts 形态、产物可编译），违反约束会直接构建失败。诊断脚本共用 `diagnostic/_harness.py` 的 GM 打桩与产物注入，不要再各写一份。

调整版本时同步更新头部 `@version` 与 [CHANGELOG.md](CHANGELOG.md)。

## 贡献

欢迎 Issue 与 PR。反馈站点适配问题时请附浏览器与脚本版本、出问题的 URL 与页面结构特征、Console 报错信息。

## 许可证

[MIT](LICENSE)。「合集随机播放」的交互设计参考了 Chrome 扩展《哔哩哔哩合集视频倒序随机播放》（BilibiliPlaylistController），感谢原作者。
