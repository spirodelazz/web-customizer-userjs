<div align="center">

# web-customizer-userjs

**模块化的网页定制工具箱 · Tampermonkey 用户脚本**

[![Version](https://img.shields.io/badge/version-2.25.0-0078D4.svg)](web-customizer.user.js)
[![License](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Tampermonkey](https://img.shields.io/badge/requires-Tampermonkey-00485B.svg)](https://www.tampermonkey.net/)
[![CI](https://github.com/spirodelazz/web-customizer-userjs/actions/workflows/ci.yml/badge.svg)](https://github.com/spirodelazz/web-customizer-userjs/actions/workflows/ci.yml)

</div>

一组运行在 Tampermonkey 中的用户脚本，定位为网页定制化工具箱。仓库同时提供**聚合版**与按平台拆分的**平台专版**：聚合版 `web-customizer.user.js` 包含全部模块；平台专版只包含对应平台模块与框架，`@match` 仅限该平台域名。采用模块化架构：每个功能模块拥有独立的配置命名空间、启用开关与专属设置，互不干扰；全站模块另有模块级黑名单，站点专属模块通过 `hosts` 声明作用域名，仅在对应网站生效；设置面板的模块区块自动生成，新增模块无需改动框架。源码按 `core`（框架）与 `modules`（功能模块）拆分在 `src/` 目录，由 `build.js` 按构建目标拼接为单文件产物。

内置六个模块：回到顶部悬浮球、B 站合集随机播放、雪球优化（隐藏右侧栏 + 防跳顶）、雪球精简左侧导航、X（推特）隐藏右侧栏、知乎优化（隐藏左右侧栏 + 自定义中间内容宽度）。

## 功能特性

| 模块 | ID | 作用域 | 说明 |
| --- | --- | --- | --- |
| 回到顶部 | `backToTop` | 全站 | 可拖拽悬浮球 + 滚动进度环，下滑超过 200px 才显示 |
| 雪球优化 | `xueqiuWide` | 雪球 | 隐藏右侧栏并拉宽正文，覆盖首页 / 帖子页 / 用户主页 / 个股与指数页（逐页类名规则 + 几何识别兜底，拉宽后受「正文最大宽度」版心约束并居中）；站点重渲染把 `scrollTop` 夹回 0 时自动还原滚动位置（防页面自动跳顶，默认阈值 1200px / 静默 800ms，面板可关闭或调整；点击 / 按键 / 路由跳转不干预） |
| 随机播放 | `biliRandom` | B 站 | 合集标题旁注入「随机播放」，当前视频置顶、其余随机；SPA 免刷新连播，顺序跨刷新续播。视频列表页（`/list/…`）面板头部注入同名按钮，打乱全量列表后按随机顺序连播；UP 主投稿页「播放全部」旁同理 |
| 雪球精简左侧导航 | `xueqiuNav` | 雪球 | 摘掉左侧导航里的「行情 / 基金 / 私募 / 我的资产 / 创作者中心」入口，只留首页、自选与我的消息分组；按导航文字定位（不绑 CSS Module hash 类名），顶部标签栏的同名项不受影响，SPA 换页重渲染后自动补做 |
| X 隐藏右侧栏 | `xSidebarHide` | x.com / twitter.com | 纯 CSS 隐藏 `[data-testid="sidebarColumn"]`，无定时器、无 DOM 扫描 |
| 知乎优化 | `zhihuWide` | zhihu.com（含 zhuanlan 子域） | 隐藏首页 / 问题页 / 用户主页 / 搜索页 / 专栏页的右侧栏，中间内容宽度默认 900px 居中（0=自适应铺满原页面容器，窄视口按 100% 收缩）；问题页（含新版 `QuestionPage` 布局）的回答区、回答卡片与「查看全部回答」分隔线一并铺满配置宽度，不再固定在约 694px；左侧导航默认永久隐藏（原生占位保留，顶栏与正文不错位），隐藏导航里的原生「创作」按钮单独保留并固定到右下角、替代看山悬浮按钮（保留原生点击与创作菜单）；默认开启简约卡片式分隔（每条动态 / 回答 / 搜索结果成为独立卡片：12px 圆角 + 1px 细边框 + 12px 间距，无阴影与悬停动效，含新版问题页的 `.Card` 回答卡片）；面板开关可关闭卡片分隔或恢复左侧导航常显；按页面类名隐藏并带几何兜底识别 |

框架级能力：

- **模块黑名单（仅回到顶部）**：`backToTop` 区块支持模块级黑名单，只禁用该模块；规则支持 `example.com`（含子域名）、`*.example.com`、`*`。
- **站点专属模块自动限定作用域**：通过 `defineModule` 的 `hosts` 字段声明作用域名（复用同一套匹配规则），当前域名不在作用域内时模块休眠，面板显示「仅适用于：…」而非黑名单框。
- **本机地址一律禁用**：`localhost`、`127.0.0.1`、`::1`、内网 IP（10.x / 172.16-31.x / 192.168.x / 169.254.x / 0.x）、`*.local` / `*.lan` / `*.home` / `*.arpa`、`file:` 页面上所有功能自动禁用（设置面板仍可打开）。
- **当前网站快捷操作**：回到顶部区块内有「加入 / 移出黑名单」按钮，保存后生效。
- **配置隔离**：按 `config.modules.<id>` 存储，模块未声明的字段自动丢弃；旧版扁平配置首次读取时自动迁移。
- **统一调度**：站点专属模块共用同一个定时器与同一个 `body` 观察器（任务按各自周期到期才执行），标签页切后台时整体停摆、回到前台补跑；模块改用 `everyTask` / `onBodyMutation` 注册，注册按函数去重。`onBodyMutation(fn, filter)` 的 `filter` 可传入 `mutationRelevant(records, opts)` 先按忽略区域 / 节点过滤 childList 变更：纯文本、脚本样式、信息流内容、卡片操作栏、评论区与弹窗内的更新不再触发模块的防抖调度，只有布局容器、导航入口等真正相关的变化才派发。
- **模块生命周期**：`mount` 只构建模块 UI；`activate` 在模块于当前站点生效时启动定时任务 / 观察器 / 事件监听并应用样式，返回清理函数（或声明 `deactivate`）；关闭开关、拉黑或 UI 重建时框架执行全部清理，定时任务与监听真正撤销、页面还原为原状；共享调度器无任务时停掉定时器、无观察订阅时断开 body 观察器；`onScroll` / `onResize` 仅派发给已激活模块。
- **设置项声明式渲染与校验**：`settings` 支持 `number`（默认，带 `min / max / step`）、`boolean`（面板开关，存 `true / false`，兼容旧版 0/1 存储）、`select`（下拉选项）；加载与保存统一按声明校验，构建时检查设置 key 必在 `defaults` 中且控件类型匹配。
- **设置面板懒构建**：页面加载只创建悬浮球与 Toast，首次打开设置面板时才生成全部区块；UI 被页面脚本破坏后重建时，已构建的面板随之重建并保留原打开状态。
- **样式隔离与主题**：界面基于 Shadow DOM，不与页面样式互相污染；面板提供「界面主题」选择（自动 / 浅色 / 深色）。自动模式优先按页面实际背景亮度判断（知乎、X 等站点自带深色主题时面板跟随），页面无实色背景时回退系统 `prefers-color-scheme`；系统配色或配置保存后即时生效，按钮 / 输入框 / 下拉 / 开关支持 `:focus-visible` 键盘焦点轮廓。
- **调试日志**：面板底部可开启「调试日志（Console 输出）」（存于配置 `debug`，默认关闭）；开启后以 `[网页定制助手][模块/类别]` 前缀输出模块激活 / 停用、共享几何配对与复检撤销、B 站播放器接管与路由监听、雪球防跳顶与导航定位、设置保存等关键事件；关闭时完全静默。

## 安装

**方式一：从 GitHub 安装（推荐）**

1. Chrome / Edge 安装 [Tampermonkey](https://www.tampermonkey.net/)。
2. 打开安装链接：[web-customizer.user.js](https://github.com/spirodelazz/web-customizer-userjs/raw/main/web-customizer.user.js)。
3. Tampermonkey 弹出安装页后点「安装」，之后自动从仓库获取更新。

**方式二：手动粘贴**

在 Tampermonkey 中「添加新脚本」，清空默认内容后粘贴 `web-customizer.user.js` 全文，`Ctrl + S` 保存。也可在「实用工具」页选择「从文件导入」。

**方式三：只安装某个平台的专版**

平台专版只包含该平台的功能模块与框架，不包含全站「回到顶部悬浮球」；设置面板从 Tampermonkey 菜单「⚙️ 设置 / 管理黑名单」打开。配置保存在各脚本自己的存储空间里，与聚合版互不影响。

| 专版 | 文件 | 适用站点 | 包含模块 |
| --- | --- | --- | --- |
| 知乎 | [web-customizer-zhihu.user.js](https://github.com/spirodelazz/web-customizer-userjs/raw/main/web-customizer-zhihu.user.js) | `*.zhihu.com` | 知乎优化 |
| 雪球 | [web-customizer-xueqiu.user.js](https://github.com/spirodelazz/web-customizer-userjs/raw/main/web-customizer-xueqiu.user.js) | `*.xueqiu.com` | 雪球优化、雪球精简左侧导航 |
| B站 | [web-customizer-bilibili.user.js](https://github.com/spirodelazz/web-customizer-userjs/raw/main/web-customizer-bilibili.user.js) | `www.bilibili.com`、`space.bilibili.com` | B站随机播放 |
| X（推特） | [web-customizer-x.user.js](https://github.com/spirodelazz/web-customizer-userjs/raw/main/web-customizer-x.user.js) | `*.x.com`、`*.twitter.com` | X 隐藏右侧栏 |

> 同一个页面只会有一个「网页定制助手」脚本生效：聚合版与对应平台专版同时安装时，先加载者照常初始化，后加载者检测到页面已有宿主后整体让位（不创建面板与样式、不注册菜单、不重复绑定监听）；建议只安装其中一种。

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
| 访问 zhihu.com | 自动隐藏右侧栏；中间内容宽度默认 900px（面板可调，0=自适应铺满）；左侧导航永久隐藏，创作按钮固定显示在右下角（原看山悬浮按钮位置）；回答 / 动态默认简约卡片式分隔 |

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
  schema: 2,             // 配置结构修订号：一次性迁移（如知乎默认宽度 800→900）的依据
  debug: false,          // 调试日志（Console 输出），true 时输出关键事件
  theme: "auto",         // 界面主题：auto（跟随页面 / 系统）/ light / dark
  modules: {
    backToTop:    { enabled: true, blacklist: [], showThreshold: 200, btnPos: null },
    biliRandom:   { enabled: true },
    xueqiuWide:   { enabled: true, middleWidth: 0, maxWidth: 1000,
                    jumpGuard: true, minJump: 1200, quietMs: 800 },
    xueqiuNav:    { enabled: true },
    xSidebarHide: { enabled: true, mainWidth: 0 },
    zhihuWide:    { enabled: true, contentWidth: 900, hideSideNav: true, cardStyle: true }
  }
}
```

早期扁平配置（`wb_web_customizer_config_v1` / `wb_backtop_config_v1`）或 v2 键下的无 `modules` 结构读取时迁移为当前结构并写回 `wb_web_customizer_config_v2`（旧键保留）；多个旧键并存时合并，主配置覆盖较早的独立键、独立键独有的字段保留。读取同时回收旧版字段：独立 `scrollGuard` 模块的开关、阈值与黑名单并入雪球优化的防跳顶设置；旧全局黑名单并入回到顶部模块黑名单，与站点专属模块作用域有交集的旧模块 / 全局黑名单条目转为关闭对应模块（无法按子域名单独禁用）；无 `schema` 的配置中知乎 `contentWidth: 800` 按新默认升级为 `900`。读取兼容旧版 `0 / 1` 模块开关与布尔设置、字符串数字、JSON 字符串化的配置值，缺失或非数字的 `btnPos` 回退默认位置。每个脚本变体在 Tampermonkey 中有独立的存储空间（键名相同也不共享），平台专版只读写其包含模块的配置，其它平台模块的旧字段随该脚本不存在而忽略。更换电脑需在「实用工具」中备份 / 恢复脚本数据。

## 扩展新模块

调用一次 `defineModule` 即可，面板区块与配置存储自动生成：

```javascript
defineModule({
  id: "yourFeature",             // 模块唯一 ID（配置命名空间）
  label: "功能名称",
  icon: "🔧",
  defaults: { yourSetting: 1 },  // 模块专属默认配置
  hosts: ["example.com"],        // 可选：作用域名白名单（含子域名），声明后无模块黑名单
  mount: function (shadowRoot) { /* 只构建模块 UI，不启后台任务 */ },
  activate: function () {        // 模块在站点生效时调用：启动任务/监听并应用状态
    var offTask = everyTask(function () { /* 周期任务 */ }, 2000);
    var offMutation = onBodyMutation(function () { /* DOM 变化 */ }, function (records) {
      return mutationRelevant(records, {            // 过滤与模块无关的 DOM 变更
        ignoreTargetSel: ".noise-area",             // 变更发生在其内部时忽略
        ignoreNodeSel: "script,style,.card"         // 增删这些节点时忽略
      });
    });
    return function () { offTask(); offMutation(); /* 撤销样式 / 标记 */ }; // 停用清理
  },
  deactivate: function () {},    // 可选：清理函数执行后的额外收尾
  refresh: function () { /* 配置变化后刷新已激活模块 */ },
  onScroll: function () {},      // 可选：仅激活时派发
  onResize: function () {},      // 可选：仅激活时派发
  settings: [                    // 可选：设置项（数字 / 布尔 / 下拉），面板自动渲染 + 校验
    { key: "yourSetting", label: "数值项：", min: 0, max: 100, step: 1 },
    { key: "yourFlag", label: "开关项", type: "boolean" },
    { key: "yourMode", label: "下拉项：", type: "select",
      options: [{ value: "a", label: "选项 A" }, { value: "b", label: "选项 B" }] }
  ],
  actions: [                     // 可选：面板底部按钮，执行模块自己的逻辑
    { id: "reset", label: "重置位置", run: function () {} }
  ],
  renderSettings: function (box) { /* 面板里的自定义控件 */ }
});
```

模块内用 `isModuleEnabledHere("yourFeature")` 判定是否生效，黑名单、本机地址与作用域管控对新模块自动生效；激活 / 停用由框架按该判定自动对齐，模块无需在定时回调里反复自查开关。`everyTask` / `onBodyMutation` 返回注销函数，无任务 / 无订阅时共享定时器与观察器自动停止。`mutationRelevant(records, opts)` 支持 `ignoreTargetSel`、`ignoreNodeSel`、`onlyInside`（只看某元素内部）与 `force`（优先强制判定相关），可按站点内容区域组合。

## 项目结构

```
web-customizer-userjs/
├── src/
│   ├── header.user.js               聚合版 UserScript 元数据 + IIFE 开头
│   ├── header-zhihu.user.js         知乎专版头部元数据（@name / @match / 更新地址）
│   ├── header-xueqiu.user.js        雪球专版头部
│   ├── header-bilibili.user.js      B站专版头部
│   ├── header-x.user.js             X 专版头部
│   ├── footer.user.js               扩展点说明 + IIFE 结尾
│   ├── core/
│   │   ├── util.js                  纯函数工具（域名匹配 / 设置校验 / 模块声明检查 / 集数标识等，可被单测直接 require）
│   │   ├── registry.js              模块注册表、配置存储与迁移、黑名单与站点判定
│   │   ├── scheduler.js             统一调度：单定时器 + 单 body 观察器 + 可见性暂停
│   │   ├── layout-geometry.js       共享几何识别：主栏 + 侧栏扫描 / 配对 / 复检 / 清理
│   │   ├── styles.js                Shadow DOM 全部样式、CSS 变量主题与焦点样式
│   │   ├── ui.js                    Shadow DOM 宿主、通用拖拽、Toast
│   │   ├── panel.js                 设置面板（首次打开时懒构建）
│   │   └── init.js                  初始化与油猴菜单
│   └── modules/
│       ├── back-to-top.js           回到顶部悬浮球
│       ├── bili-core.js             B站随机播放共享底座：按钮 / 播放器接管 / 页面注册
│       ├── bili-pod.js              合集 / 分P 随机播放（/video/ 页）
│       ├── bili-list.js             视频列表页随机播放（/list/<mid>）
│       ├── bili-space.js            投稿页随机入口（space.bilibili.com）
│       ├── xueqiu-wide.js           雪球优化：隐藏右侧栏并拉宽正文 + 防页面自动跳顶
│       ├── xueqiu-nav.js            雪球精简左侧导航
│       ├── x-sidebar.js             X（推特）隐藏右侧栏
│       └── zhihu-wide.js            知乎隐藏左右侧栏 + 卡片式排版 + 自定义内容宽度
├── test/                            纯函数、构建产物与版本一致性单元测试（node --test）
├── build.js                         构建脚本：按目标清单拼接 src/ → 聚合版 + 四个平台专版（含断言）
├── eslint.config.js                 ESLint 扁平配置（源码分片 ES5、构建 / 脚本 / 测试 ES2022）
├── .prettierrc.json / .prettierignore Prettier 配置（格式化 build.js / scripts / test 等独立文件）
├── .editorconfig                    编辑器基础格式约定（UTF-8 / LF / 2 空格缩进）
├── .gitattributes                   行尾统一为 LF（产物由源文件逐字拼接，行尾必须一致）
├── web-customizer.user.js           聚合版产物（安装与分发用）
├── web-customizer-zhihu.user.js     知乎专版产物
├── web-customizer-xueqiu.user.js    雪球专版产物
├── web-customizer-bilibili.user.js  B站专版产物
├── web-customizer-x.user.js         X 专版产物
├── diagnostic/_harness.py               诊断公共底座（GM 打桩 / 浏览器启动 / 产物注入）
├── diagnostic/test-layout-geometry.py   共享几何识别浏览器冒烟（npm run test:browser）
├── diagnostic/test-module-lifecycle.py  模块启停生命周期浏览器冒烟（同上）
├── diagnostic/test-mutation-filter.py   DOM 变更过滤浏览器冒烟（同上）
├── diagnostic/test-ui-preferences.py   主题 / 键盘焦点 / 调试日志浏览器冒烟（同上）
├── diagnostic/test-platform-scripts.py 平台专版独立运行与同页互斥浏览器冒烟（同上）
├── diagnostic/run-browser-test.js       挑选装有 playwright 的 Python 并依次运行冒烟脚本
├── diagnostic/xq-console-diagnostic.js  雪球 DOM 诊断脚本（Console 手动执行）
├── diagnostic/verify-xq-fixes.py        雪球模块场景验证（无头 Chromium）
├── diagnostic/perf-compare-xq.py        雪球模块布局读取次数对比
├── diagnostic/live-check-xq.py          线上真实页面巡检（右栏隐藏 / 误标记 / 异常）
├── diagnostic/watch-user-page-scroll.py 用户主页滚动采样（需人工过一次滑屏验证）
├── diagnostic/test-bili-list-shuffle.py B站列表页随机播放验证（注入产物 → 点按钮 → 断言连播接管）
├── diagnostic/test-bili-space-shuffle.py B站投稿页随机播放按钮位置与跳转验证
├── scripts/release-notes.js          从 CHANGELOG 抽取当前版本说明（Release workflow 用）
├── scripts/set-version.js            版本号唯一来源入口：同步 package.json / lock / README 徽章并校验 CHANGELOG
├── package.json                      脚本入口、devDependencies 与唯一手写版本号 version
├── package-lock.json                 开发依赖锁定（npm ci）
├── CONTRIBUTING.md                   贡献指南（开发流程 / 源码约定 / 版本发布）
├── SECURITY.md                       安全策略与私密漏洞反馈方式
├── CODE_OF_CONDUCT.md                贡献者行为准则
├── CHANGELOG.md
└── .github/
    ├── workflows/ci.yml              CI：构建一致性 + lint / 格式检查 + 单测 + 浏览器冒烟回归
    ├── workflows/release.yml         标签发布：校验 → 提取 CHANGELOG → GitHub Release
    ├── ISSUE_TEMPLATE/               问题反馈 / 功能建议表单
    └── PULL_REQUEST_TEMPLATE.md
```

## 兼容性与已知限制

- 面向 Chrome / Edge + Tampermonkey，其他脚本管理器未验证。
- 站点改版可能导致选择器失效：雪球有几何识别兜底，B 站与 X 依赖当前 DOM 契约，需要时请提 Issue。
- 随机播放依赖 B 站播放器的 `player.next/prev` 与 `reload`，属非公开行为，接口变动会导致模块失效。

## 隐私与权限

- **零网络请求**：脚本不发起网络请求、不加载远程代码、不采集或上传任何数据，所有逻辑都在页面本地运行。
- **本地存储**：设置保存在 Tampermonkey 的脚本存储（`GM_getValue` / `GM_setValue`）；B 站随机播放顺序与列表缓存使用浏览器 `sessionStorage` / `localStorage`（仅本机，关闭标签页或清理浏览器数据即清除）。
- **权限最小化**：基础权限为 `GM_getValue`、`GM_setValue`、`GM_registerMenuCommand`；`unsafeWindow` 仅在聚合版与 B站专版申请（用于接管 B 站 `window.player` 与读取 `__INITIAL_STATE__`），知乎 / 雪球 / X 专版不申请。
- **本机地址禁用**：`localhost`、内网 IP、`*.local` 等地址上所有功能自动禁用。
- 发现安全或权限相关问题请按 [SECURITY.md](SECURITY.md) 私密反馈，不要公开提交 Issue。

## 开发

环境要求 Node.js 22（与 CI 一致）。源码在 `src/` 下，所有文件共享同一个 IIFE 作用域（无模块系统、无运行时依赖），构建只做文本拼接。修改 `src/` 后运行 `node build.js` 重新生成全部产物（聚合版 + 平台专版），产物与源码需一并提交：

```bash
npm ci
node build.js && node --check web-customizer.user.js
npm run lint && npm run format:check && npm test
```

CI 会重新构建并校验产物与仓库中的一致（`git diff --exit-code`），并执行 lint、格式检查、单测与浏览器冒烟回归；未重新构建或检查未通过会直接失败。

**新增平台专版**：在 `src/` 加一个 `header-<平台>.user.js`（`@name`、`@namespace`、`@match`、`@downloadURL` / `@updateURL` 指向自己的产物文件），在 `build.js` 的 `TARGETS` 清单追加目标（产物名、头部、模块分片与应注册的模块 id），并在 README 的专版表与 `test/modules.test.js` 的平台清单里登记即可，无需改动框架。

仓库用 `.gitattributes` 固定 LF 行尾（`* text=auto eol=lf`），`build.js` 拼接时也会逐文件把 CRLF 归一为 LF——产物只取决于内容，Windows 与 CI 构建出的字节完全相同。

代码检查：`src/core` 与 `src/modules` 分片由 ESLint 按 ES5 语法与推荐规则约束（跨分片共享声明自动识别，重名由构建断言拦截）；`build.js`、`scripts/`、`test/` 同时走 Prettier 格式化。`src/` 分片不交给 Prettier（单独格式化会重排 IIFE 内缩进与分片归属），沿用仓库现有格式并由 ESLint 约束。

```bash
npm run lint           # ESLint
npm run format         # Prettier 写入
npm run format:check   # Prettier 只校验（CI 使用）
```

纯函数、构建产物（模块声明）与版本一致性有单元测试，CI 同步执行：

```bash
npm test
```

共享几何识别、模块生命周期、DOM 变更过滤、界面偏好（主题 / 键盘焦点 / 调试日志）与平台专版（独立运行 / 同页互斥）有本地夹具浏览器冒烟回归（不依赖线上页面；CI 的 `Browser smoke tests` job 安装 Python Playwright Chromium 后运行，本地需要 Python 3 + `pip install playwright`，本机装有 Chrome / Edge 时优先复用）：

```bash
npm run test:browser
```

`build.js` 自带断言（分片存在、行尾归一、结尾换行、元数据在首行、`@downloadURL` / `@updateURL` 指向自身产物、脚本名全局唯一、顶层 `function` / `var` 声明不重名、样式表 id 不重复、各目标模块 id 清单与注册结果一致、hosts 形态、模块声明自检：settings 与 defaults 对应及控件类型、产物 `@version` 由 `package.json` 的 `version` 注入且与 README 徽章 / CHANGELOG 首条一致、`diagnostic/_harness.py` 的 `DEFAULT_CONFIG` 与模块 defaults 一致、产物可编译），违反约束会直接构建失败。诊断脚本共用 `diagnostic/_harness.py` 的 GM 打桩与产物注入，不要再各写一份。

**版本与发布**：`package.json` 的 `version` 是唯一手写版本号，各产物头部的 `@version` 由 `build.js` 在构建时注入。升级版本时先在 [CHANGELOG.md](CHANGELOG.md) 顶部写好新版本条目，再运行：

```bash
npm run version:set -- 2.25.0   # 同步 package.json、package-lock.json 与 README 徽章，并校验 CHANGELOG 条目
node build.js
```

推送形如 `vX.Y.Z` 的 Git 标签后，`release.yml` 会重新构建校验、运行 lint / 格式检查 / 单测、用 `node scripts/release-notes.js X.Y.Z` 从 CHANGELOG 抽取当前版本说明并创建附带全部 `.user.js` 产物的 GitHub Release。完整流程见 [CONTRIBUTING.md](CONTRIBUTING.md)。

## 贡献

欢迎 Issue 与 PR：问题反馈与功能建议请使用仓库的 Issue 表单，并尽量附上浏览器与脚本版本、出问题的 URL、页面结构特征与 Console / 调试日志。开发流程、源码约定与版本发布见 [CONTRIBUTING.md](CONTRIBUTING.md)；参与即表示遵守 [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md)；安全漏洞请勿公开提交，按 [SECURITY.md](SECURITY.md) 反馈。

## 许可证

[MIT](LICENSE)。「合集随机播放」的交互设计参考了 Chrome 扩展《哔哩哔哩合集视频倒序随机播放》（BilibiliPlaylistController），感谢原作者。
