# 架构说明

六个模块化脚本是一个零运行时依赖的 Tampermonkey 用户脚本工程：`src/core` 与 `src/modules` 下的源码按构建目标拼接进同一个 IIFE，共享一个作用域；同一份源码产出通用回到顶部脚本与五个平台专版共六个独立产物，通过 `defineModule` 注册功能模块，框架统一提供配置、调度、生命周期、样式隔离与设置面板。另有独立脚本 Markdown 渲染阅读器（`src/header-markdown.user.js` + `src/standalone/markdown-reader.js`）与验证码 OCR（`src/header-ocr.user.js` + `src/standalone/ocr-captcha.js`，通过 `@require` 引入 onnxruntime-web 并在浏览器内运行 PP-OCRv6_tiny_rec ONNX 模型），由 `build.js` 单独装配为自包含 IIFE，不接入模块化框架与设置面板；Markdown 渲染阅读器详见 [Markdown 渲染阅读器](markdown-reader.md)。

## 构建管线

```mermaid
flowchart LR
  P["package.json version"] --> B["build.js"]
  H["src/header*.user.js"] --> B
  C["src/core/*.js<br/>util / registry / diagnostics / early-boot / timing / scheduler<br/>layout-geometry / styles / ui / panel / init"] --> B
  M["目标模块分片<br/>src/modules/*.js"] --> B
  B --> A1["web-customizer-backtotop.user.js<br/>通用回到顶部 · 1 模块"]
  B --> A2["platform 专版 ×5<br/>zhihu / xueqiu / bilibili / x / douyin"]
  B -. 构建断言 .-> V["元数据 / 模块清单 / hosts / 顶层重名<br/>样式 id / 模块声明 / 版本一致<br/>诊断默认配置 / 文档模块表 / 语法"]
```

- **构建目标清单**：`build.js` 的 `TARGETS` 定义每个产物的输出文件、头部元数据、模块分片、按需装配的可选核心能力（`core: ["earlyBoot", "scheduler", "routes", "geometry"]`）与应注册的模块 id。所有分片文本拼接，不做变量重命名或压缩，产物可读可 diff。
- **按目标裁剪核心分片**：`util` / `registry` / `diagnostics` / `timing` / `styles` / `ui` 是每个脚本必备的基础分片；`early-boot`、`scheduler`、`route-watch`、`layout-geometry` 由目标按实际依赖声明，未声明的脚本不会携带。平台专用纯函数同样独立成片（`bili-util.js` / `xueqiu-util.js`），只有对应脚本装配，避免每个产物都背全量工具函数。
- **版本注入**：`package.json` 的 `version` 是唯一手写版本号，构建时注入各产物头部的 `@version`；`scripts/set-version.js` 同步 `package.json`、`package-lock.json` 与 README 徽章，并前置校验 `CHANGELOG.md` 已有对应版本条目。
- **源码约定**：`src/core` 与 `src/modules` 分片允许 ES2022 语法（存量 ES5 写法保持不变，新增 / 重构分片使用 `const` / `let` 与箭头函数逐步迁移，`src/core/route-watch.js` 为首批示例；ESLint 按分片自动收集跨分片共享声明并启用 `prefer-const`）；顶层 `function` / `var` / `let` / `const` 统一两空格缩进且不得重名（构建断言拦截）。`src/` 不交给 Prettier（单独格式化会重排 IIFE 缩进与分片归属），`build.js`、`scripts/`、`test/` 走 Prettier。
- **CSS 分片与知乎模块拆分**：`src/modules/*.css` 由构建编译为 `WB_CSS_<名称>` 字符串常量，样式源文件因此可独立维护；CSS 中 `__ZH_xxx__` 占位符由样式模块替换为 `zhihu-contract.js` 的选择器 / 宽度表达式，避免选择器双份维护。悬浮球样式独立在 `back-to-top.css`（`WB_CSS_BACK_TO_TOP`），只随通用回到顶部脚本装配；未装配该分片的目标会得到同名空串常量，共享代码的引用始终有定义。知乎优化按职责拆为 `zhihu-contract` / `zhihu-style` / `zhihu-shell` / `zhihu-route` / `zhihu-apply` / `zhihu-diag` / `zhihu-wide` 多个分片；`zhClassifyRoute()` 统一判定页面类型并写入 `html[data-wb-zh-page]`，服务按页宽度、路由标记、CSS 作用域与诊断；`ZH_STRUCTURE` 按页面组集中记录站点关键 DOM 结构契约，诊断快照输出总命中、分组汇总与当前页相关性。
- **知乎回答收起**：问题 / 信息流 / 搜索 / 用户主页 / 收藏等内容页进入后通过共享 body 观察器中的独立轻量过滤 + `requestAnimationFrame` 合并扫描，默认收起回答并用 `data-wb-zh-auto-seen` 保证每个回答只自动处理一次；双击收起、自动收起与内容页两侧快捷收起都采用“先收集目标并完成布局读取、再统一点击”的两阶段流程，避免逐条 `click → getBoundingClientRect` 造成强制回流。快捷收起优先读取吸底悬浮栏与真实 `[data-zop-retract-question]` 按钮，并兼容旧版 `.ContentItem-more`。
- **知乎页面净化与本地过滤**：`zhihu-filter.js`（纯函数在 `zhihu-filter-util.js`、样式在 `zhihu-filter.css`）由共享 `onBodyMutation` 订阅按变更节点增量处理并用 `requestAnimationFrame` 合并，配置 / 路由切换时才全量重算，不删除站点 DOM：过滤项统一打 `data-wb-zh-filter` 标记 + CSS 隐藏，评论关键词命中折叠为可点击展开的占位按钮，站外直链与搜索占位符在停用时回填原值；未登录弹窗仅在判定未登录时移除，点击登录入口改为新标签打开登录页；面板设置按 `group` 字段分组展示，`list` 类型设置以多行文本编辑（保留大小写、压缩空白、大小写不敏感去重）。
- **知乎信息增强与快捷操作**：`zhihu-enhance.js` 复用过滤分片的条目选择器，提供内容类型小标签、问题作者与创建 / 编辑时间、完整发布时间、置顶发布时间、常驻一键收起入口与悬浮评论关闭兜底；所有注入通过脚本专属 `data-wb-*` 标记或节点实现，路由切换 / 配置关闭 / 模块停用时统一还原。
- **文档同步**：`docs/settings.md` 的模块总览与设置表由 `scripts/module-docs.js` 汇总六个模块化构建产物中的 `defineModule` 生成，`build.js` 校验其与代码一致（更新后运行 `npm run docs:gen`）。模块声明校验 `scripts/module-specs.js` 只在构建与单测阶段运行，不进入任何产物。

## 模块注册与生命周期

```mermaid
flowchart TD
  L["loadConfig()<br/>读取 / 归一 / 迁移配置"] --> R["defineModule 注册模块"]
  R --> M["mount(shadowRoot)<br/>只构建模块 UI"]
  L --> S["syncModuleLifecycle()"]
  S --> Q{"isModuleEnabledHere(id)?"}
  Q -- 是 --> A["activate()<br/>启动定时任务 / 观察器 / 监听并应用样式"]
  Q -- 否 --> D["deactivate()<br/>执行 activate 返回的清理函数 + 额外收尾"]
  A --> Rf["refresh()<br/>配置保存后刷新已激活模块"]
  A --> Sc["onScroll / onResize<br/>仅派发给已激活模块"]
  D --> Cl["清理函数逆序执行<br/>样式 / 标记 / 监听全部撤销"]
```

每个模块通过 `defineModule({ id, label, icon, hosts?, defaults, settings?, migrate?, mount, activate, deactivate?, refresh?, onScroll?, onResize?, actions?, renderSettings? })` 注册：

- **作用域与判定**：`isModuleEnabledHere(id)` = 模块开关开启 && 非本机地址 &&（未声明 `hosts` 或当前域名命中 `hosts`）&& 不在本模块黑名单 && 当前路径未被站点模块 `excludePaths` 排除。判定结果按 host + pathname 缓存，`saveConfig()` 或路径切换时失效。
- **生命周期**：`mount` 只建 UI；`activate` 在模块于当前站点生效时启动任务 / 监听 / 样式并返回清理函数（或声明 `deactivate`）；关闭开关、拉黑、不在作用域或 UI 重建时框架调用 `deactivateAllModules()` 并逆序执行清理，页面还原原状；UI 重建后重新 `activate`，不泄漏资源。
- **共享调度器**：`everyTask(fn, ms)` 注册周期任务，同函数只注册一次（重复调用更新周期）；`onBodyMutation(fn, filter?)` 订阅 body 子树变化，同函数只保留一条订阅；`observeLayoutResize(fn)` 通过共享 `ResizeObserver` 观察版面宽度变化（仅宽度变化派发、隐藏页跳过），供知乎 / 雪球在视口缩放与断点切换时即时重排并降低轮询频率。三者都返回注销函数，无任务时停掉共享定时器、无订阅时断开对应观察器；标签页切后台时直接清除共享定时器停表、回到前台重置所有任务周期并重启补跑。
- **DOM 变更过滤**：`mutationRelevant(records, opts)` 支持 `ignoreTargetSel`（变更发生在其内部时忽略）、`ignoreNodeSel`（增删命中节点时忽略）、`onlyInside`（只看某元素内部）与 `force`（优先强制判定相关）；模块把它作为 `onBodyMutation` 的 `filter`，跳过正文 / 评论 / 卡片内容 / 弹窗等无关更新，减少防抖调度。
- **共享路由能力**：`route-watch.js` 提供 `wbRouteKey()`、`wbWatchRoutes(onChange)` 与 `wbWatchLinks(matcher, onMatch)`——同时挂钩页面世界与本世界 `history.pushState` / `replaceState` 并监听 `popstate`，以及在捕获阶段预判站内链接点击（隔离沙箱拦不到主世界 history 时仍可提前预置目标路由状态）。`wbWatchRoutes` 是共享订阅：首个订阅者挂钩、最后一个注销时还原，多个模块（如知乎与 B 站视频页）同时启用只存在一层 history 补丁，避免各自的 wrapper 互相嵌套、先注销的一方拿不回原方法。
- **页面级样式表**：`setPageStyle(styleId, css)` / `removePageStyle(styleId)` 统一按 id 写入、更新与移除页面 `<style>`（内容未变不重写，避免无意义回流），首屏预注入与运行期应用共用同一入口。
- **异常与诊断**：关键路径通过 `wbSafeRun(tag, fn)` / `wbReportError(tag, e)` 记录最近 30 条异常（包含错误名、消息与截断 stack；debug 开启时同时输出 Console）；`wbCollectDiagnostic()`（页面世界 `__wbDiag()`）汇总版本、站点、模块启用 / 激活状态、样式表 id 与异常缓冲，面板「配置管理 → 导出诊断信息」调用 `wbLogDiagnostic()` 输出到 Console 并尝试写入剪贴板；知乎另有结构契约专属诊断 `__wbZhDiag()`。

- **首帧预注入与路由即时应用**：脚本以 `@run-at document-start` 运行；X 隐藏右侧栏、B 站视频页优化与抖音优化复用公共 `bootEarlyPageStyle(moduleId, { styleId, defaults, settings, css, hostOk })`——按模块 `defaults` / `settings` 读取早期配置、尊重 `excludePaths`，在首帧前写入最终样式，head 未就绪时 10ms 轮询补写并在 `DOMContentLoaded` 兜底；样式写入统一走 `setPageStyle` / `removePageStyle`。抖音优化在 document-start 只预注入样式，DOM 打标 / 快捷入口 / 合集工具条延后到页面 `load` 后 120ms（或 `DOMContentLoaded` 后 1.8s 兜底）再执行以避免 React 水合冲突；对没有稳定类名的下载卡与顶部营销入口按文字打标；新版详情页右侧面板的 `AI` 标签同时提供 CSS（含 `[data-e2e="related-video"]` 范围，35×22 AI 图标 / 首个图标标签）与 `data-wb-dy-ai` 文案标记兜底，合集视频（同一标签栏存在「合集 / 短剧 / 选集」）中的「相关推荐」标签通过 `data-wb-dy-related` 标记隐藏；`videoClean` 隐藏右侧栏时对含 `[data-e2e="aweme-mix"]` 的列加 `:not(:has(...))` 例外以保留合集面板；抖音合集逻辑拆分为 `douyin-util.js`（文字 / 中文数字归一、视频 ID 与集数解析等纯函数，可独立单测）与 `douyin-mix.js`（列表识别 / 悬浮工具条 / 全量搜索 / 静默预加载 / 当前集定位），由 `douyin-wide.js` 统一声明模块并装配。`mixTools` 增强用多级兜底反推右侧合集列表容器：优先从视频链接的重复父级识别，其次按背景缩略图 / 图片、`li / role=listitem`、`第N集` 文本节点反推重复父级（兼容带 `aweme-mix` 标记与无标记、条目为链接或可点击 `div` 的新版 Semi Tabs 面板）。工具条挂在 `body`（或容器全屏时的全屏元素，原生视频全屏时隐藏）上以 `position: fixed` 悬浮（不进入站点列表 DOM，避免 React 重渲染把节点挪到条目之间），按条目容器实时 `getBoundingClientRect` 贴在合集标题下方并补出等高顶部留白，滚动时吸附到滚动容器顶部、标题吸顶时让位到标题下方，窄侧栏切换紧凑模式；搜索框 / 命中计数 / 清空 / 「当前」/「↑ 顶部」支持多关键词（空格分词、中文数字与全角归一并跳过 IME 组合态）过滤并打 `data-wb-dy-mix-hidden` 标记隐藏，搜索加载期间渐进展示已加载命中项，回到顶部对齐合集根节点顶部。进入合集后按 `/video/<id>` 或 `modal_id` 等参数、可见「播放中」标识与「第 N 集」标题匹配当前条目并定位一次；`prefetchMix` 开启时后台预加载自动分批点击「点击加载更多」按钮直到新增条目不再出现，等待期间不滚动页面、不抢焦点、不显示加载状态，后台标签页暂停轮询，轮询复用缓存的合集上下文减少全量扫描；无按钮旧版面板只接受窄内部滚动容器，在同任务内滚到底、派发 `scroll` 后立即还原（不覆写 DOM `scrollTop` 属性，每轮最多尝试 2 次）；搜索在前台预加载未完成时升级为加载状态，并给节点瞬时消失 600ms 宽限避免重渲染抖动；切换合集自动清空旧关键词。全量搜索优先请求合集详情与分页接口（`series` 为空时回退 `mix`），单次非超时异常自动重试一次、连续失败后在后台定时重试（最多 3 次，成功后停止），接口不可用时回退页面列表加载；合集键只取标题容器内的标题文字并剔除播放量 / 更新集数等副标题，弹层用 `modal_id`，避免标题副文案或虚拟列表回收导致误判切换合集；列表加载轮询把单次点击等待放宽到 2.2s、连续无增长 3 次后失败、加载中按钮隐藏后的静默等待为 2.4s，用户再次输入会清除同关键词的失败缓存。点击搜索结果时，目标未渲染则在上下滚动 / 滚轮之外自动点击「加载更多」分批加载，条目匹配依次按视频 ID、集数前缀、集数序号与标题前 12 字兜底；点击通过 `element.click()` 并只在站点未接管时阻止 `<a>` 默认整页跳转，等待 URL / 标题 / 播放源 / 「播放中」变化最长 3.5s；仍失败时原地 `history.pushState` 更新路由并派发 `popstate`（弹层保留 pathname 与其它查询参数仅改 `modal_id`），不再整页跳转。上述状态由带忽略区域的 `onBodyMutation` + 400ms 节流分别过滤推广、右侧标签与合集列表变更，信息流 / 评论区变更不触发扫描；标签页点击通过捕获监听补一次同步；另提供 `__wbDyDiag()` 与面板「输出抖音合集诊断快照」动作。知乎优化在该阶段通过 `readEarlyModuleConfig(moduleId, defaults, settings)` 按模块的 `defaults` / `settings` 元数据直接读取原始存储（不触发配置归一写回，避免丢失未注册模块命名空间；类型与范围校验复用 `normalizeSettingValue`，与 `defineModule` 共用同一份声明），按当前页面类型写入最终宽度 CSS 变量、左导航首帧兜底隐藏、问题页 / 热榜铺满、卡片分项与阅读排版规则，并预置 `data-wb-zh-page` / `data-wb-zh-nav="boot"` / `data-wb-zh-card*` / `data-wb-zh-reader-*` 标记；运行期左导航稳定态只隐藏脚本标记的 `data-wb-zh-rail="1"`。激活后用共享 `wbWatchRoutes` 监听页面世界与本世界 `history` 及 `popstate`、用 `wbWatchLinks` 在捕获阶段识别指向 `/question/` 的站内链接并预置 `data-wb-zh-q` 与问题宽度（未实际跳转时按真实路径纠正），覆盖站点先提交 DOM 再更新 URL 的时序；变更过滤在地址已切换时强制派发，路由变化与宽限期内的 DOM 变更跳过 500ms 防抖立即应用，消除热榜 → 问题页跳转时的原生布局闪烁。
- **B 站视频页仅视频模式、双布局与合集抽屉**：`biliWide` 默认开启 `videoOnly`，在 document-start 样式与运行期样式中隐藏 `#viewbox_report` 和 `.up-panel-container`，同时取消常规模式的 78vw 与最大宽度限制，按视口可用高度放大播放器（首帧以 64px 顶部预留兜底，DOM 就绪后由 `applyBiliWideLayout` 以播放器文档顶部位置为预留，使视频底部贴齐视口底边）；播放器下方的工具栏 `#arc_toolbar_report`、简介 `#v_desc`、标签 / 广告 / 评论等节点保留在页面中，只是被放大后的播放器推到首屏之外，滚动即可查看；关闭该开关后恢复标题与 UP 主区域，并由 `layoutMode: clean | cinema` 区分清爽首屏与影院模式。CSS 首帧预注入视口宽度 / 16:9 可用高度 / 最大宽度三者取最小值的宽度公式，DOM 就绪后再按真实播放器顶部位置写回根 `--wb-bili-w`。路由 / 加载 / 刷新时检测 `#biliMainHeader` 内导航入口与 `body > .custom-navbar` 是否可见：都不可见时在根节点标记 `data-wb-bili-header="empty"` 并折叠 64px 空占位，仍在使用顶栏时保持原样；恢复标题时 `#viewbox_report` 为 72px 并用纵向 flex 居中 18px 单行标题与 13px 信息行，UP 主卡片为 64px 并隐藏简介，播放器保持原生外观并隐藏 `.bpx-player-sending-area` 观看 / 弹幕工具栏，恢复纯 16:9。视频始终按 `--wb-bili-w` 独立居中，`.video-container-v1` 与 `.left-container` 宽度不再为侧栏让位，`.right-container`（UP 主信息）固定 `right: 0` 对齐视频右缘；`.up-panel-container > :not(.up-info-container)` 全部隐藏，连同「创作团队」折叠面板（`.members-info-container`）一起排除，避免它在绝对定位容器内展开覆盖播放器。合集抽屉默认收起（`data-wb-bili-drawer` 不存在），仅显示右侧「选集」入口；用户点击后原生 `.rcmd-tab` 切换为 `position: fixed` 的浮层抽屉，`right: var(--wb-bili-panel-right)` 贴视口右缘（桌面 10px / ≤760px 为 8px），宽度 `--wb-bili-panel-w` 取 280~320px（`biliWideDrawerWidth`，窄视口收缩到视口内），顶边与播放器顶对齐（`--wb-bili-panel-top`，顶栏折叠时下限 8px），高度 `auto` 并以 `--wb-bili-panel-max-h`（视口可用高度）封顶；展开 / 收起只切换属性与 `--wb-bili-close-left`（避开滚动条与内容区），不触碰 `--wb-bili-w`，因此视频尺寸与位置保持不变。短合集是紧凑的 12px 圆角卡片，长列表在面板内部单一滚动并保持标题吸顶；面板声明 `container-type: inline-size`，极窄浮层（≤165px / ≤135px）下随机播放与简介收成图标并缩小字号与条目内边距；头部两行使用 flex 保证播放量与简介不竖排；`.header-top` 内的原生 `.view-mode`（列表 / 网格切换）隐藏，仅保留注入的随机播放按钮；多 P「视频选集」没有 `.header-bottom`，用 `:not(:has(.header-bottom))` 给标题行补底部分隔线；列表用 CSS 计数器输出两位数序号，当前条目以 ▶ 伪元素、浅蓝底与左侧内阴影强调，时长显示为轻量标签。条目样式同时覆盖两种站点结构：合集为 `.video-pod__item > .simple-base-item`，多 P「视频选集」为 `.video-pod__item.simple-base-item` 同一元素；并清除 `.video-pod__body` 在多 P 布局下的负外边距、强制 `.video-pod__list.multip` 单列排布，避免条目溢出面板。`syncBiliWidePodUi` 在首合集 `.video-pod` 末尾维护自建底栏 `.wb-bili-pod-foot`（`position: sticky; bottom: 0`）：根据 DOM 中当前激活条目计算「第 x / n 集」、进度条与下一集标题，点击「接下来播放」触发下一集条目的原生 click；事件委托在合集容器捕获点击后延迟刷新，换集 / 随机打乱后底栏自动同步。仅当 `.rcmd-tab` 等容器中存在 `.video-pod` / `.video-sections` / `.video-episode-info` 合集节点时显示「选集」入口；面板内隐藏推荐列表并去重；非合集不显示入口；关闭仅视频模式后，`.up-panel-container` 内的 `.up-info-container`（UP 主头像与信息）保留在标题行原位，站点 DOM 不被搬移；页面级 `#wb-bili-ui` 只承载轻量「选集」入口与关闭按钮，目标容器变化时自动同步，模块停用时统一移除样式、底栏与 UI。

## 配置与迁移

- **配置结构**：配置按 `modules.<id>` 分命名空间存储；`normalizeConfig(saved)` 为每个已注册模块补齐字段、按 `settings` 声明校验类型与范围（数字夹取到 `[min, max]`，布尔兼容 `0 / 1` / 字符串，下拉限定选项）、丢弃未声明字段与未注册模块命名空间，并回收旧版全局黑名单与站点专属模块的旧黑名单；站点专属模块另保留 `excludePaths`（路径前缀或通配，按当前 pathname 命中时仅该路径停用模块，模块启用缓存按 host+pathname 失效）。
- **模块迁移钩子**：模块专属的旧配置兼容写在 `defineModule({ migrate(m, ctx) })` 中，在默认值归一之前调用；`ctx` 提供 `{ schema, upgrading, legacy, legacyModules, legacyGlobalBlacklist, hostsHit(patterns) }`。框架只负责调用钩子与通用归一，不在 `registry.js` 硬编码模块 id：
  - `xueqiuWide.migrate`：旧独立 `scrollGuard` 的开关、黑名单、阈值并入 `jumpGuard / minJump / quietMs`（已有新键优先）；原独立 `xueqiuNav`（雪球精简左侧导航）已并入同一 `xueqiuWide` 模块，旧配置里的 `xueqiuNav.enabled` / 站点黑名单迁移到 `xueqiuWide.hideSideNav`（已有新键优先）；
  - `zhihuWide.migrate`：无 `schema` 的旧配置中 `contentWidth === 800` 一次性升级为 `850`；
  - `xSidebarHide.migrate`：旧 `schema` 配置中默认值 `mainWidth === 0` 一次性升级为 `720`；
  - `backToTop.migrate`：校验 `btnPos` 坐标，损坏 / 缺失回退默认位置。
- **写回触发**：读取旧键（`wb_web_customizer_config_v1` / `wb_backtop_config_v1`）、无 `modules` 的旧结构、`schema` 低于当前修订，或检测到旧字段（全局黑名单 / 已移除模块命名空间 / 站点专属模块旧黑名单）时，归一结果写回 `wb_web_customizer_config_v2`（旧键保留）。
- **结构修订**：`CONFIG_SCHEMA` 为当前配置修订号；需要一次性迁移时提升该值并在对应模块的 `migrate` 里依据 `ctx.upgrading` 处理。

## 共享几何识别

知乎 / 雪球页面改版可能替换类名或布局容器，`src/core/layout-geometry.js` 提供 `wbLayoutGeometry({ sideAttr, mainAttr, doneAttr, denySel, scanDepth, maxChildren, skipPair, tag })`：

```mermaid
flowchart LR
  S["scan()<br/>body 往下 ≤5 层<br/>宽 ≥900 / 高 ≥200"] --> P["配对：左宽右窄且垂直并排"]
  P --> M["打标 main / side / done<br/>样式隐藏侧栏并拉宽主栏"]
  M --> C["revalidate(dirty)<br/>每 1s 复检布局或窗口变化"]
  C -- 不再成立 --> U["撤销本容器标记与样式"]
  C -- 仍成立 --> M
  D["denySel / skipPair<br/>弹窗 · 正文 · 已命中类名容器"] -. 跳过 .-> S
```

- 只扫描页面级布局层（`body` 往下 5 层、宽度 ≥900px、高 ≥200px、子元素 ≤40），弹窗 / 抽屉 / 弹层内部跳过；`skipPair` 用于豁免已由精确类名规则处理的容器。
- 知乎 / 雪球模块共用该算法，各自传入自己的属性名、忽略选择器与日志 tag；标记与样式在模块停用 / 关闭时由 `clearAll()` 撤销。
- 知乎模块同时覆盖知乎新旧两套布局：新版 UI（`header.LeanAppHeaderBar`）通过 `data-wb-zh-new` 区分，直接覆写 html 布局 CSS 变量（`--container-width` 按原生公式取主列宽 + 两侧 padding；新版 UI 的 `--wb-zh-w` 还会扣除 SafePadding 与两侧 padding，防止窄视口外壳溢出），并按 `zhClassifyRoute()` 结果选择全局或页面覆盖宽度；从左侧导航与主栏的共同祖先识别页面外壳，给已识别左导航打 `data-wb-zh-rail="1"`，并打上 `data-wb-zh-shell` / `data-wb-zh-main-shell` / `data-wb-zh-rail-slot` / `data-wb-zh-shell-extra` 后收口左栏槽位与占位项，再统一回答列 / 用户主页头部与主列的宽度并居中（此模式下不运行几何扫描）；问题页在 DOM 中有两份头部：首屏可见的头部是 `.QuestionPage` 直接子级、内含 `h1` 的整块容器，脚本把它约束为 `width: var(--wb-zh-w)` 居中，与回答主列同宽同左边界；问题页外框 `.QuestionPage` 按 `--wb-zh-container-w`（配置宽度 + 两侧原生内边距 `--wb-zh-pad-x`）收进版心并居中，点「写回答」时挂在其中的 `#AnswerFormPortalContainer` 编辑器门户按 `--wb-zh-pad-x` 留白后取配置宽度，与问题头部 / 回答列同宽同左边界、右侧创作助手不溢出视口；顶栏内的 `.PageHeader` 是滚动吸顶副本（外层为 `css-xxxx` 哈希类名、绝对定位容器原生从 Logo 右侧开始且宽度偏窄），通过仅在问题路由 `html[data-wb-zh-q="1"]` 下生效的 `header.LeanAppHeaderBar > div > div:has(.PageHeader)` 与内部 `.PageHeader` 把容器宽度设为 `--wb-zh-w`，并按实测回答主列左边界 `--wb-zh-qhead-left` 定位（顶栏内容行因滚动条补偿负外边距比可视版心宽出滚动条宽度，记入 `--wb-zh-sbw`，SSR 阶段无主列时按 `(100% - --wb-zh-sbw - --wb-zh-w) / 2` 兜底，并对实测顶栏行 / 头部 / 主列绑定局部 `ResizeObserver`），吸顶态同样与回答主列对齐；个人主页吸顶头部复用 `.PageHeader` 类，因此不受问题页规则收窄，操作按钮设为不可收缩、标签栏窄视口内横向滚动，展开时隐藏站点 Logo 避免与头像重叠；窄视口下隐藏左导航后 `spacer` 归零，顶栏导航内容行还会按 `max(0, 72px - 侧栏宽 - padding - spacer)` 补足 Logo 右侧最小 8px 空隙，避免「关注 / 热榜」压在 Logo 上；路由标记 `html[data-wb-zh-q="1"]` 由 document-start 按路径置位，并经问题链接点击预置与页面世界 history 钩子维持（覆盖语义类名尚未出现的首屏 SSR 阶段），对 `main.App-main` 全部后代强制布局变量（防止局部重定义遮蔽 `:root` 覆写），回答区首帧即按配置宽度渲染；旧版 UI 保留精确选择器与几何兜底。问题页沿用旧版心（约 694px）的定宽子区块统一铺满主列；热榜页 `.HotList` 纳入主列选择器，`.HotList-list` / `.HotItem` 铺满内容宽度并套用卡片式分隔；卡片样式按 `data-wb-zh-card-feed` / `data-wb-zh-card-answer` 分项生效，可选阅读排版通过 `data-wb-zh-reader-font` / `data-wb-zh-reader-line` 与 CSS 变量作用于回答 / 文章正文。

## 样式隔离与界面主题

- 平台专版 UI 位于 Shadow DOM 宿主 `#wb-customizer-shadow-host` 内，通用回到顶部脚本使用独立宿主 `#wb-customizer-shadow-host-backtotop`，两者可同页共存；`src/core/styles.js` 生成 Shadow DOM 的全部 CSS（`:host` 变量驱动颜色、`data-wb-theme="dark"` 覆盖深色、`:focus-visible` 键盘焦点轮廓），`ui.js` 只注入样式表。
- 页面级样式各自使用独立 `<style>`（如 `#wb-zh-wide-style` / `#wb-zh-wide-dyn` / `#wb-xq-wide-style` / `#wb-bili-wide-style` / `#wb-dy-wide-style`），构建断言检查样式 id 不重复且不与宿主 id 冲突；模块停用时由清理函数移除。
- 主题解析：`auto` 优先按页面实际背景亮度判断，回退系统 `prefers-color-scheme`；`light` / `dark` 手动覆盖。面板保存主题后立即应用，系统配色变化时同步更新。

## 独立脚本与共存

- 通用回到顶部与五个平台专版由同一份源码按目标拼接：每个脚本只包含框架核心与自身模块；元数据头部声明独立的 `@name`、`@namespace`、`@match` 与指向自身产物的更新地址。
- 平台专版的作用域域名互不重叠，共用宿主 id `#wb-customizer-shadow-host`；同一平台脚本重复加载时，`init` 检测到宿主已存在会让后加载者整体让位。通用回到顶部脚本以 `WB_TARGET_ID=backtotop` 使用 `#wb-customizer-shadow-host-backtotop`，因此与任一平台专版同页安装时互不阻塞。
- Tampermonkey 按脚本隔离存储：通用回到顶部与各平台专版、各平台专版之间的配置互不影响；每个脚本的配置只包含自身注册模块命名空间。
