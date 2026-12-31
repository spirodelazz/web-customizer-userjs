# 开发指南

## 环境与命令

环境要求 **Node.js 22**（与 CI 一致）与 npm；拉取后先安装开发依赖：

```bash
npm ci
node build.js && for f in web-customizer*.user.js; do node --check "$f"; done
npm run lint && npm run format:check && npm test
npm run test:browser   # 浏览器冒烟回归，见下文
```

| 命令 | 作用 |
| --- | --- |
| `node build.js` / `npm run build` | 按 `TARGETS` 拼接 `src/` 生成通用回到顶部与五个平台专版共六个模块化脚本，并将独立脚本（`STANDALONE_TARGETS`）装配为 `web-customizer-markdown.user.js` 与 `web-customizer-ocr.user.js`，共八个产物并执行全部构建断言 |
| `npm test` | `node --test` 运行 `test/**/*.test.js` 单元测试（纯函数、迁移矩阵、产物声明、版本一致性、调度器） |
| `npm run test:browser` | 运行 `diagnostic/smoke/` 下 8 个浏览器冒烟脚本（本地夹具 + 真实 DOM 快照 + 视觉几何基线，详见 [diagnostic/README.md](../diagnostic/README.md)） |
| `npm run lint` | ESLint（源码分片按 ES5、Node 文件按 ES2022 约束） |
| `npm run format` / `format:check` | Prettier 格式化 / 校验（只覆盖 `build.js`、`scripts/`、`test/`、`diagnostic/run-browser-test.js`、`package.json`） |
| `npm run version:set -- X.Y.Z` | 同步 `package.json`、`package-lock.json` 与 README 徽章（先校验 CHANGELOG 已有条目） |
| `npm run docs:gen` / `docs:check` | 重新生成 / 校验 `docs/settings.md` 的模块与设置表 |
| `npm run dev:loaders` | 根据当前构建产物生成 `dev-loaders/` 下的 8 个本地开发加载器与安装页 |
| `npm run dev:serve` | 生成开发加载器并在 `127.0.0.1:8799` 启动仅服务 `dev-loaders/` 的安装页，首次安装后即可停止 |

CI 会重新构建并校验产物与仓库中的一致（`git diff --exit-code`），随后执行 lint、格式检查、文档模块表检查、单测，以及 Ubuntu + Playwright 下的浏览器冒烟回归（Chromium / Firefox / WebKit 三种内核各跑一遍；本地可用 `WB_SMOKE_BROWSER=firefox` 或 `webkit` 指定内核，默认 Chromium 并优先复用本机 Chrome / Edge）。

## 本地开发加载器

需要反复验证本地用户脚本并复用真实站点登录态时，使用开发加载器，避免每次构建后重新走 Tampermonkey 安装确认流程。

首次安装：先执行 `node build.js` 生成全部构建产物，再执行 `npm run dev:serve` 生成 `dev-loaders/` 并启动本地安装页（默认 `http://127.0.0.1:8799/dev-loaders/`，仅服务 `dev-loaders/` 目录）。在 Chrome 扩展详情中允许 Tampermonkey 访问文件网址，然后逐个点击安装页中的脚本链接，在 Tampermonkey 确认页完成安装或“重新安装”。首次安装完成后按 `Ctrl+C` 停止本地服务；日常源码改动只需执行 `node build.js` 并刷新目标网站页面，关闭浏览器或重启后仍然有效。

实现与限制：

- `scripts/gen-dev-loaders.js` 保留原脚本的 `@name` / `@namespace` / `@match` / `@grant`，移除 `@downloadURL` / `@updateURL`，并通过 `@require file:///绝对路径/xxx.user.js` 直接读取工作区最新构建产物。相同的 `@name` + `@namespace` 让 Tampermonkey 按同一脚本替换安装，脚本身份与存储命名空间保持一致；移除更新地址可避免被 GitHub 正式版自动覆盖。
- 生成结果位于 `dev-loaders/`，已加入 `.gitignore` 与 ESLint 忽略列表，不要手工编辑。生成器只处理 `OUTPUTS` 中列出的 8 个构建产物；新增脚本时需同步扩展该列表并重新生成、首次安装新加载器。
- 加载器读取固定的绝对 `file:///` 路径：仓库移动 / 重命名，或脚本头部元数据（`@match` / `@grant` / `@connect` / `@name` 等）变化后，必须重新执行 `npm run dev:loaders` 并让用户重新安装对应加载器。
- 不要用页面内 `eval` / `new Function` 动态执行本地构建产物：Tampermonkey 默认用户脚本 world 的 CSP 不含 `unsafe-eval`，且还会受站点 CSP / 沙箱模式影响。`@require file:///` 无需动态执行，权限和存储行为与正式脚本一致。
- 验证加载器确实读取最新构建：向某个根目录构建产物末尾临时追加唯一 `console.log("[WB_DEV_REFRESH_PROBE] ...")`，刷新目标站点临时页，用 `tab.dev.logs({ filter: "WB_DEV_REFRESH_PROBE" })` 只检查刷新后的日志；命中后必须重新执行 `node build.js` 恢复产物，再刷新确认探针消失且脚本仍正常加载。不要把探针留在构建产物中。
- Tampermonkey `5.5.1` 实测（2026-12-30 验证，升级后重新核对）：Chrome 扩展详情需开启“允许访问文件网址”，Tampermonkey 的“允许脚本访问本地文件”保持默认“仅 @require/@resource”时 `@require file:///` 会在每次页面加载时重新读取文件；`Track from disk`（编辑器“从硬盘跟踪更改”）只是编辑器标签页会话级能力，关闭编辑器标签页或重启浏览器即停止，不是持久设置；“自动安装”默认开启，但版本检查周期默认 24 小时、UI 最短 6 小时（后台调度最小间隔 1 小时），且 `file://` 会被排除在 `@updateURL` / `@downloadURL` 更新源之外，持久自动更新必须使用 HTTP / HTTPS 地址并递增 `@version`，首次安装或更新源地址变化仍需一次确认。
- 涉及当前 Chrome 标签页操作、登录态保护、已安装脚本更新与实测输出的完整约束见 [当前 Chrome 登录态实测验证](live-chrome-verification.md)。

## 源码约定

- **单 IIFE 共享作用域**：`build.js` 按分片顺序把 `src/` 文件拼接进同一个 IIFE（无模块系统、无运行时依赖、无编译步骤）。源码分片按 **ES5** 编写，顶层 `function` / `var` 统一两空格缩进且不得重名；构建会对重名、样式表 id、hosts 形态、模块声明（含 label / hosts / defaults / 生命周期钩子 / actions 类型校验）、未接入任何构建目标的分片、产物语法与文档模块表做断言。
- **跨模块共享**：需要被多个模块复用的常量放在独立分片（如雪球模块共用的 `src/modules/xueqiu-common.js`）并加入对应构建目标的 `parts` 清单，不要依赖模块文件之间的拼接顺序。
- **CSS 分片**：`src/core` / `src/modules` 下的 `*.css` 会由 `build.js` 编译为 `var WB_CSS_<文件名>` 字符串常量（如 `zhihu-base.css` → `WB_CSS_ZHIHU_BASE`），与 JS 分片共享 IIFE 作用域并参与顶层重名 / 语法检查；ESLint 自动把这些常量登记为跨分片只读全局。CSS 内可用 `__ZH_xxx__` 占位符，由对应样式模块展开为 JS 选择器 / 宽度表达式。
- **头部元数据门禁**：`build.js` 校验每个产物的 `@name` / `@match` / 更新地址，并要求 `@run-at document-start`、`@noframes`、`@license MIT`；`@grant` 只允许 `GM_getValue` / `GM_setValue` / `GM_registerMenuCommand` / `unsafeWindow`（前三项必填、不得重复），并按目标的 `needsUnsafeWindow` 精确校验是否申请页面世界权限。构建还会针对每个产物独立运行 `no-undef` 检查，拦截专版引用未打入该目标的符号。新增平台专版时如需额外权限必须先更新白名单并说明理由。
- **样式隔离**：界面样式在 Shadow DOM 内、页面级样式使用独立 `<style>`；样式表 id 不得重复，且模块停用 / 关闭时必须移除（配合清理函数还原标记与属性）。
- **作者署名**：代码若携带 `@author` 等字段，统一为 `spirodelazz`。
- **文档规范**：文档只描述当前最终状态，不写「原先 / 改为 / 新增了」之类的变更过程；历史变更只记录在 [CHANGELOG.md](../CHANGELOG.md)。
- **行尾**：仓库用 `.gitattributes` 固定 LF（`* text=auto eol=lf`），`build.js` 拼接时也会逐文件把 CRLF 归一为 LF；产物只取决于内容，Windows 与 CI 构建出的字节完全相同。

## 扩展新模块

调用一次 `defineModule` 即可，面板区块、配置存储与文档表格自动生成：

```javascript
defineModule({
  id: "yourFeature",             // 模块唯一 ID（配置命名空间）
  label: "功能名称",
  icon: "🔧",
  hosts: ["example.com"],        // 可选：作用域名白名单（含子域名），声明后无模块黑名单
  defaults: { yourSetting: 1 },  // 模块专属默认配置
  migrate: function (m, ctx) {   // 可选：模块专属旧配置迁移，在默认值归一前调用
    // ctx: { schema, upgrading, legacy, legacyModules, legacyGlobalBlacklist, hostsHit(patterns) }
    if (ctx.upgrading && m.yourSetting === 0) m.yourSetting = 1;
    return m;
  },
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

- 模块内用 `isModuleEnabledHere("yourFeature")` 判定是否生效；黑名单、本机地址与作用域管控对新模块自动生效，激活 / 停用由框架按该判定自动对齐，模块无需在定时回调里反复自查开关。
- `everyTask` / `onBodyMutation` 返回注销函数；无任务 / 无订阅时共享定时器与观察器自动停止。`mutationRelevant(records, opts)` 支持 `ignoreTargetSel`、`ignoreNodeSel`、`onlyInside`（只看某元素内部）与 `force`（优先强制判定相关）。
- `defaults` 的每个设置项如需在面板展示，必须在 `settings` 中声明（`number` 需 `min / max / step`，`boolean` 存 `true / false`，`select` 需 `options`）；`scripts/module-specs.js` 的 `validateModuleSpecs` 会在构建与单测中校验声明自洽，该模块只服务构建与测试，不进入任何用户脚本产物。
- 新增模块后：在 `build.js` 的对应 `TARGETS.parts` 加入分片、更新 `modules` 清单；在 `diagnostic/_harness.py` 的 `DEFAULT_CONFIG` 同步默认值（构建断言校验一致）；更新 `docs/usage.md` 功能表并运行 `npm run docs:gen` 生成设置表。

## 新增平台专版

1. 在 `src/` 新增头部 `header-<平台>.user.js`：`@name`（网页助手 · 平台）、带平台后缀的 `@namespace`、限定平台的 `@match`，以及指向自身产物文件的 `@downloadURL` / `@updateURL`；**不要手写 `@version`**（由构建注入）。在 IIFE 开头声明唯一的 `var WB_TARGET_ID = "<平台>";`（宿主 id 隔离与诊断使用）。需要 `unsafeWindow` 时显式声明 `@grant`。
2. 在 `build.js` 的 `TARGETS` 追加目标：`out`、`header`、`parts`（模块分片按依赖顺序）与 `modules`（应注册的模块 id 清单）。
3. 在 `test/modules.test.js` 的 `PLATFORMS` 登记产物名、模块清单与 `@match`。
4. 更新 README 脚本清单、`diagnostic/_harness.py` 的域名映射与 `docs/settings.md`（运行 `npm run docs:gen`），并在 `diagnostic/smoke/test-platform-scripts.py` 增加该专版的初始化 / 共存断言。

## 测试体系

- **单元测试**（`test/`）：
  - `util.test.js`：全站通用纯函数（域名匹配、本机判定、列表归一、设置校验等）；
  - `bili-util.test.js` / `xueqiu-util.test.js`：平台专用纯函数（B 站集数标识与顺序打乱、雪球导航文字判定）；
  - `module-specs.test.js`：构建期模块声明校验（不进产物）；
  - `modules.test.js`：构建产物中的模块声明、配置迁移矩阵（v1 扁平 / v2 无 schema / 当前 schema / 幂等）、迁移钩子归属、旧字段回收、平台专版清单与独立配置读写；
  - `scheduler.test.js`：`everyTask` 去重与停表、`onBodyMutation` 单观察器 / 过滤 / 异常兜底 / 注销断开；
  - `bili-list.test.js`：列表随机播放的完整分页、失败不落状态、取消中止与离开路由后不写入；
  - `timing.test.js`：`wbDebounce` / `wbThrottle` / `wbRafThrottle` 的合并语义与取消；
  - `version.test.js`：`set-version.js` 纯函数与版本单一来源一致性。
- **浏览器冒烟**（`diagnostic/smoke/`）：共享几何识别（含知乎新版 UI 问题页 / 用户主页与旧版问题页）、模块生命周期、DOM 变更过滤、界面偏好（主题 / 焦点 / 调试 / 面板保存越界修正）、通用回到顶部与平台专版共存、雪球内容偏移修复、真实 DOM 快照回归（`diagnostic/snapshots/*.json`，用 `diagnostic/live/capture-dom-snapshot.js` 在登录态页面脱敏采集）；需要 Python 3 + `pip install playwright`，本地有 Chrome / Edge 时复用，否则回退 Playwright 自带 Chromium，可用 `WB_SMOKE_BROWSER=firefox|webkit` 切换内核。断言收集 / 汇总 / `wait_for` 与按域名注入对应脚本的公共逻辑统一在 `diagnostic/_harness.py`（`make_checker` / `summary` / `wait_for` / `script_path_for_host`）。脚本清单与说明见 [diagnostic/README.md](../diagnostic/README.md)。
- **质量门禁**：`npm run lint`（ESLint，按分片自动收集跨分片声明与 CSS 常量）、`npm run lint:py`（ruff，配置见 `pyproject.toml`，历史 `diagnostic/archive/` 不纳入）、`npm run test:coverage`（Node 内置覆盖率，行覆盖率阈值 80%）；覆盖率只统计能被 Node 直接 `require` 的纯模块（`util.js` / `timing.js` / `bili-util.js` / `xueqiu-util.js` / `module-specs.js` / `set-version.js`），VM 中运行的构建产物由浏览器冒烟回归覆盖，二者不可互相替代；独立验证码 OCR 脚本（`src/standalone/ocr-captcha.js`）的纯函数由 `ocr-captcha.test.js` 覆盖，界面与 WASM 推理流程由浏览器验证，整文件因包含大量 DOM / 运行时逻辑从 Node 覆盖率中排除。CI 在浏览器冒烟 job 额外执行 `python -m compileall -q diagnostic`。
- 修改页面选择器或模块行为时，优先在对应冒烟脚本补一条本地夹具断言，避免依赖线上页面（真实站点脚本放在 `diagnostic/live/`，一次性排查脚本放在 `diagnostic/archive/`）。

## 项目结构

```
web-customizer-userjs/
├── src/
│   ├── header-backtotop.user.js     通用回到顶部脚本头部元数据（全站 @match）
│   ├── header-zhihu.user.js         知乎专版头部元数据（@name / @namespace / @match / 更新地址）
│   ├── header-xueqiu.user.js        雪球专版头部
│   ├── header-bilibili.user.js      B站专版头部
│   ├── header-x.user.js             X 专版头部
│   ├── header-douyin.user.js        抖音专版头部
│   ├── footer.user.js               扩展点说明 + IIFE 结尾
│   ├── core/
│   │   ├── util.js                  全站通用纯函数（域名匹配 / 列表归一 / 设置校验等，可被单测直接 require）
│   │   ├── registry.js              模块注册表、配置存储与迁移、黑名单与站点判定、生命周期调度
│   │   ├── diagnostics.js           调试日志、异常缓冲、wbSafeRun 与通用诊断快照
│   │   ├── early-boot.js            页面级样式表写入与 document-start 首屏预注入
│   │   ├── timing.js                可 require 的 wbDebounce / wbThrottle / wbRafThrottle
│   │   ├── scheduler.js             统一调度：单定时器 + 单 body 观察器 + 可见性暂停 + 变更相关性过滤
│   │   ├── route-watch.js           共享路由监听：单层 history 订阅（首个挂钩 / 最后一个还原）/ popstate / 站内链接点击预判
│   │   ├── layout-geometry.js       共享几何识别：主栏 + 侧栏扫描 / 配对 / 复检 / 清理
│   │   ├── styles.js                Shadow DOM 全部样式、CSS 变量主题与焦点样式
│   │   ├── ui.js                    Shadow DOM 宿主、通用拖拽、Toast
│   │   ├── panel.js                 设置面板渲染 / 表单校验 / 交互（首次打开时懒构建）
│   │   ├── panel-config.js          设置面板配置管理（导出 / 导入 / 恢复默认 / 配置替换）
│   │   └── init.js                  初始化与油猴菜单
│   └── modules/
│       ├── back-to-top.js           回到顶部悬浮球逻辑（含 migrate 钩子校验 btnPos）
│       ├── back-to-top.css          悬浮球样式（编译为 WB_CSS_BACK_TO_TOP，只随回到顶部脚本装配）
│       ├── bili-util.js             B 站专用纯函数（集数标识 / 视频键 / 顺序打乱，只随 B 站脚本装配）
│       ├── bili-core.js             B站随机播放共享底座：按钮 / 播放器接管 / 页面注册
│       ├── bili-pod.js              合集 / 分P 随机播放（/video/ 页）
│       ├── bili-list.js             视频列表页随机播放（/list/<mid>）
│       ├── bili-space.js            投稿页随机入口（space.bilibili.com）
│       ├── bili-wide.js             B站视频页优化：默认仅视频、清爽 / 影院双模式、宽高联动、纯 16:9 播放器与仅合集可见的侧栏（document-start 预注入）
│       ├── xueqiu-common.js         雪球模块共享选择器（忽略区域 / 变更过滤）
│       ├── xueqiu-util.js           雪球专用纯函数（导航文字归一与匹配，只随雪球脚本装配）
│       ├── xueqiu-wide.js           雪球优化：隐藏右侧栏并拉宽正文 + 防页面自动跳顶（含 scrollGuard 并入钩子）
│       ├── xueqiu-nav.js            雪球优化内部子能力：精简左侧导航（随 xueqiuWide 开关生效）
│       ├── x-sidebar.js             X（推特）隐藏右侧栏（document-start 预注入 + 面板开关）
│       ├── douyin-util.js           抖音合集专用纯函数（全角 / 中文数字归一、元信息过滤、视频 ID 与集数解析，只随抖音脚本装配）
│       ├── douyin-mix.js            抖音右侧合集工具：列表识别、固定悬浮工具条、全量搜索、当前集定位与静默预加载
│       ├── douyin-wide.js           抖音优化：左侧整栏默认隐藏、右侧面板隐藏 AI / 合集视频「相关推荐」标签、入口独立精简、视频页清爽、推广隐藏、诊断（含旧 douyinNavHide 迁移）
│       ├── zhihu-contract.js        知乎结构契约表 / 选择器 / 共享状态 / 几何兜底实例
│       ├── zhihu-base.css           知乎基础样式（构建时编译为 WB_CSS_ZHIHU_BASE）
│       ├── zhihu-width.css          知乎动态宽度样式模板（编译为 WB_CSS_ZHIHU_WIDTH）
│       ├── zhihu-style.js           知乎 CSS 模板展开与样式表注入
│       ├── zhihu-shell.js           新版 UI 识别、外壳收口、左导航 / 创作按钮 / 卡片模式
│       ├── zhihu-route.js           问题路由标记、头部对齐测量、history 钩子、早期预注入
│       ├── zhihu-apply.js           知乎变更过滤、调度应用与停用清理
│       ├── zhihu-diag.js            结构契约自检与诊断快照（__wbZhDiag）
│       └── zhihu-wide.js            知乎模块声明与激活 / 清理入口
├── test/                            纯函数、配置迁移矩阵、调度器、产物声明与版本一致性单元测试（node --test）
├── build.js                         构建脚本：按目标清单拼接 src/ → 通用回到顶部 + 五个平台专版（含断言）
├── scripts/
│   ├── release-notes.js             从 CHANGELOG 抽取当前版本说明（Release workflow 用）
│   ├── set-version.js               版本号唯一来源入口：同步 package.json / lock / README 徽章并校验 CHANGELOG
│   ├── gen-dev-loaders.js           生成 dev-loaders/ 下的 8 个 @require 本地开发加载器与安装页
│   ├── dev-serve.js                 仅服务 dev-loaders/ 的本地安装页静态服务器
│   ├── module-docs.js               模块总览 / 设置表生成逻辑（build.js 与 docs:gen 共用）
│   ├── module-specs.js              构建期模块声明校验（不进产物，build.js 与单测共用）
│   └── gen-module-docs.js           写入或校验 docs/settings.md 的模块与设置表
├── docs/
│   ├── usage.md                     模块功能说明、常用操作、设置面板
│   ├── settings.md                  配置结构、自动生成模块 / 设置表、黑名单与旧版迁移
│   ├── architecture.md              构建管线、模块生命周期、调度、几何识别、样式隔离（含 mermaid 图）
│   ├── development.md               本文件
│   ├── live-chrome-verification.md  当前 Chrome 登录态验证流程、输出要求与 Tampermonkey 实测经验
│   └── faq.md                       兼容性、已知限制、排查与调试日志、常见问题
├── diagnostic/
│   ├── README.md                    诊断脚本目录索引与运行前提
│   ├── _harness.py                  诊断公共底座（GM 打桩 / 浏览器启动 / 产物注入 / DEFAULT_CONFIG）
│   ├── run-browser-test.js          挑选装有 playwright 的 Python 并依次运行 smoke/ 回归
│   ├── snapshots/                   真实页面脱敏 DOM 快照（test-dom-snapshots.py 消费）
│   ├── smoke/                       8 个浏览器冒烟脚本（npm run test:browser / CI）
│   ├── live/                        真实站点 / 登录态 / 人工操作的手动诊断脚本（含 probes/ 页面内只读探针）
│   └── archive/                     历史一次性排查脚本留档
├── eslint.config.js                 ESLint 扁平配置（源码分片 ES5、构建 / 脚本 / 测试 ES2022）
├── .prettierrc.json / .prettierignore Prettier 配置（格式化 build.js / scripts / test 等独立文件）
├── .editorconfig                    编辑器基础格式约定（UTF-8 / LF / 2 空格缩进）
├── .gitattributes                   行尾统一为 LF（产物由源文件逐字拼接，行尾必须一致）
├── web-customizer-backtotop.user.js 通用回到顶部产物（安装与分发用）
├── web-customizer-zhihu.user.js     知乎专版产物
├── web-customizer-xueqiu.user.js    雪球专版产物
├── web-customizer-bilibili.user.js  B站专版产物
├── web-customizer-x.user.js         X 专版产物
├── web-customizer-douyin.user.js    抖音专版产物
├── package.json                     脚本入口、devDependencies 与唯一手写版本号 version
├── package-lock.json                开发依赖锁定（npm ci）
├── README.md / CONTRIBUTING.md / SECURITY.md / CODE_OF_CONDUCT.md / CHANGELOG.md / LICENSE
└── .github/
    ├── workflows/ci.yml             CI：构建一致性 + lint / 格式 / 文档表检查 + 单测 + 浏览器冒烟
    ├── workflows/release.yml        标签发布：浏览器回归 + 构建/lint/单测 → 提取 CHANGELOG → GitHub Release
    ├── dependabot.yml               npm 与 GitHub Actions 依赖周更
    ├── ISSUE_TEMPLATE/              问题反馈 / 功能建议表单
    └── PULL_REQUEST_TEMPLATE.md
```

## 版本与发布

1. 在 `CHANGELOG.md` 顶部新增 `## [X.Y.Z] - YYYY-MM-DD` 条目（`set-version.js` 的前置校验）。
2. 若模块 / 设置项有变化，运行 `npm run docs:gen` 更新 `docs/settings.md`；若调整 `src/` 分片或平台目标，同步更新 `build.js`、`test/modules.test.js` 与文档。
3. 运行 `npm run version:set -- X.Y.Z`：同步 `package.json`、`package-lock.json` 与 `README.md` 版本徽章；`src/header*.user.js` 不写 `@version`，由构建注入。
4. 运行 `node build.js`、`npm run lint`、`npm run format:check`、`npm test` 与 `npm run test:browser`，提交全部产物。
5. 打标签并推送：`git tag vX.Y.Z && git push origin main --tags`。`release.yml` 会重新校验构建 / lint / 格式 / 单测，从 `CHANGELOG.md` 抽取当前版本说明并创建附带全部 `.user.js` 产物的 GitHub Release。
