# 更新日志

本项目所有版本变更记录。版本号遵循语义化版本，最新条目在最前。

## [2.47.0] - 2026-12-26

重做 B 站视频页合集侧栏展示，参考成熟播放列表侧栏，解决窄栏拥挤、样式单薄与短合集大片空白的问题：

- **视频默认居中 + 合集抽屉默认隐藏**：视频始终按 78vw / 可用高度 / 1800px 独立居中，不再为侧栏让位或左移；有合集时默认收起侧栏，仅在右侧保留「选集」入口；点击后原生 `.rcmd-tab` 切换为贴视口右缘（间距 10px）的浮层抽屉展开，再次点击关闭按钮或「选集」收起，展开 / 收起都不改变视频尺寸与位置；仍支持 Esc 关闭，换集时保持用户的手动展开状态。
- **顶部区域放大**：标题 / UP 主行由 56px 放宽到 72px，标题 18px / 行高 24px、信息行 13px、UP 主卡片 64px 且头像垂直居中，按钮高度 26px，保留紧凑感同时不再局促。
- **成熟播放列表卡片**：抽屉宽度收窄到 280~320px（不再占满右侧空白），12px 圆角卡片配轻阴影与 6px 细滚动条，顶边与播放器对齐、高度随集数自适应（短合集是一张紧凑卡片，不再拉伸大片空白）；头部两行为「合集标题 + 集数胶囊 + 随机播放胶囊按钮 + 关闭按钮」与「播放量 / 简介 + 胶囊订阅按钮」；列表条目收紧序号列与内边距（两位数序号、最多两行标题省略、时长标签），减少标题与时长之间的空白；正在播放条目显示 ▶ 标识、浅蓝底与左侧强调条，悬停浅蓝底；长列表达到视口可用高度后内部滚动、标题吸顶。
- **底栏进度与接下来播放**：面板底部新增吸底信息栏，显示「第 x / n 集」与进度条，以及可点击的「接下来播放 · 下一集标题」；点击即触发下一集条目切换，最后一集显示「已播放到最后一集」；换集 / 随机打乱后自动刷新，长列表滚动时底栏始终吸底可见。
- **创作团队与多 P 视频选集兼容**：隐藏 UP 主区块内的 `.members-info-container`（创作团队折叠面板与弹窗挂载点），避免它在绝对定位容器中展开后覆盖播放器；兼容多 P「视频选集」中 `simple-base-item` 与 `video-pod__item` 为同一元素的 DOM 结构，清除 `.video-pod__body` 的负外边距并强制列表单列、隐藏原生视图切换图标，补齐序号伪元素、当前播放强调条、时长标签与底栏进度，条目不再溢出面板或只露出半截标题。
- **UP 主信息对齐**：UP 主信息始终锚定播放器右缘，不随抽屉展开 / 收起移动。
- **测试与文档**：更新 `biliWide` CSS 断言与合集侧栏冒烟（默认收起且视频居中、点击展开为贴右缘浮层、关闭 / 再次展开不改变视频几何、短合集自适应高度、底栏进度与接下来播放点击），同步 README、使用说明与架构说明。

## [2.46.0] - 2026-12-26

细化 B 站视频页顶部与右侧合集浮层：

- **顶栏空占位折叠**：部分环境隐藏了 B 站原生顶栏内容但 `#biliMainHeader` 仍以 64px 占位，视频页顶部因此多出一条空白。现在仅当顶栏导航与自定义导航栏（如 Bilibili-Evolved）均不可见时折叠该占位，标题 / UP 主行贴近页面顶部，标题与信息行在 56px 内垂直居中；仍在使用顶栏的页面保持原样，避免内容被导航遮挡。
- **合集浮层窄栏适配**：头部改为两行 flex 布局，播放量 / 简介禁止竖排折行，订阅按钮在窄栏自动换到下一行；约 150px 的窄面板下随机播放与简介自动收成图标，关闭按钮按面板滚动条宽度动态定位，不再与随机播放 / 标题重叠；面板改为主题卡片（细边框 / 轻阴影 / 6px 细滚动条），高度铺到视口底部，宽度向下取整且不与播放器重叠。
- **合集条目更紧凑**：条目行高由约 45px 压缩到 30px，标题单行省略、时长右对齐，悬停与当前播放态使用整行浅蓝圆角底色，同屏可见集数约翻倍。
- **测试与文档**：补充顶栏折叠 / 保留、浮层不压播放器与窄栏头部约束的断言；同步 README、使用说明与架构说明。

## [2.45.0] - 2026-12-25

补齐知乎信息展示与收起操作：

- **内容类型小标签**：信息流 / 搜索 / 热榜条目可显示「问题 / 文章 / 视频 / 想法」小标签，帮助区分信息流内容。
- **问题信息与完整时间**：可选注入问题作者、创建与最后编辑时间；回答 / 文章 / 想法的隐藏完整发布时间可展开显示，发布时间也可置顶到内容元信息。
- **一键收起与悬浮评论**：新增左下角常驻「收起全部回答 / 评论」按钮，统一触发页面内收起动作，并兼容收起后延迟关闭悬浮评论面板。
- **测试与文档**：新增知乎信息增强专项冒烟 3 项，纯函数测试增至 84 项；同步使用说明、架构说明、诊断索引与设置文档。

## [2.44.0] - 2026-12-25

参考「知乎增强」补齐知乎页面净化、内容过滤与全页面收起能力：

- **全页面收起覆盖**：自动收起不再局限于问题页 / 推荐页，扩展到信息流 / 搜索 / 用户主页 / 收藏 / 话题等含 `.RichContent` 的内容页；内容页两侧空白单击快捷收起当前回答与评论（专栏文章页不触发）；问题页双击收起全部回答保持不变。
- **页面净化**：新增可选展开问题描述（每个按钮只点一次，可手动收起）；未登录时移除登录弹窗与登录遮罩、隐藏问题页登录提示，点击登录入口改为新标签打开登录页（已登录页面不触发）；净化搜索框热门词与占位推荐，移除正文搜索高亮链接样式；可选站外直链解码 `link.zhihu.com/?target=` 并补 `noopener noreferrer`（默认关闭）。
- **本地内容过滤**：新增屏蔽用户与屏蔽关键词列表（信息流 / 问题回答 / 搜索 / 评论 / 用户主页），评论命中关键词折叠为「该评论已屏蔽，点击显示」可点开；新增视频 / 文章 / 想法 / 盐选 / 关注页「赞同了 / 关注了 XX」/ 热榜非问题条目 / 搜索相关搜索与推广卡片开关（默认关闭）。全部使用 `data-wb-zh-filter` 标记 + CSS 隐藏，不删除站点 DOM，模块停用后自动还原。
- **设置面板**：新增 `list` 设置类型（多行文本，保留大小写、压缩空白、大小写不敏感去重），支持 `group` 字段按「布局与宽度 / 阅读与收起 / 页面净化 / 内容过滤」分组展示；补充配置归一、模块声明校验、文档生成与单元测试覆盖。
- **真实页面兼容**：真实知乎用户名常带零宽字符（如 `知乎用户\u200b`），匹配文本与列表面板输入统一移除零宽 / 方向控制字符后再比较与去重；作者提取改为逐个候选取首个非空文本并增加 `data-zop` 回退，修复头像空链接排在用户名之前导致屏蔽用户失效。
- **测试**：新增 `test-zhihu-filter.py` 浏览器冒烟 18 项与 `zhihu-filter-util.test.js` 纯函数单测，单元测试增至 82 项；同步 README、使用说明、设置文档、架构说明与诊断索引。

## [2.43.0] - 2026-12-24

优化 B 站视频页默认展示，保持原生页面质感并补齐宽高适配与按需侧栏：

- **清爽首屏（默认）**：`biliWide.layoutMode` 默认 `clean`，不再自动滚到播放器，保留标题与 UP 主上下文；顶部标题 / UP 主区压缩到约 56px（单行标题、紧凑信息行、隐藏 UP 主简介与缩小操作按钮，头像位置不变）；隐藏播放器底部的观看人数与弹幕输入工具栏，播放器恢复纯 16:9，并按 78vw / 可用高度 / 1800px 放大；DOM 就绪后按真实播放器顶部位置动态反推宽度，CSS 公式在首帧做保守兜底。
- **影院模式**：选择 `cinema` 后自动滚到播放器顶部，使用更宽的高度感知上限（82vw / 顶部预留更少 / 1760px），不额外添加悬浮工具条。
- **原生质感**：不叠加暗色舞台、播放器圆角或阴影，保留 B 站原有页面视觉。
- **合集侧栏默认展开**：仅当视频存在合集 / 选集时显示侧栏入口并默认展开；合集面板切换为固定浮层，只覆盖播放器右侧空白区，展开 / 收起都不改变视频尺寸与位置；面板只展示合集列表，宽度随右侧空白自适应，内部单一滚动、标题吸顶、条目紧凑，同时隐藏站点重复渲染的合集面板；非合集页面不显示入口且全部右侧内容隐藏；不搬移站点 DOM，UP 主头像与信息始终留在标题行原位。
- **设置与文档**：移除旧 `autoScroll` 字段，由 `layoutMode: clean | cinema` 取代；同步 README、使用说明、设置文档、架构与开发说明。
- **测试**：新增 `biliWide` 默认配置 / CSS 纯函数断言，平台冒烟覆盖清爽不滚动、影院自动滚动、宽高联动、原生 16:9 外观、底部弹幕栏隐藏、合集侧栏开关、非合集全部隐藏与 UP 主位置不变；真实快照与视觉基线回归通过。

## [2.42.0] - 2026-12-24

按目标裁剪公共分片，消除各独立脚本里的冗余代码：

- **按需装配核心分片**：`build.js` 把 `early-boot` / `scheduler` / `route-watch` / `layout-geometry` 改为可选分片，由各目标的 `core` 字段声明；回到顶部与 X 不再携带调度器、路由订阅与几何识别，抖音不再携带路由与几何识别，B 站不再携带几何识别。
- **拆分平台专用工具**：新增 `bili-util.js`（集数标识 / 视频键 / 顺序打乱）与 `xueqiu-util.js`（导航文字归一与匹配），各自只随对应脚本装配；`util.js` 收敛为全站通用纯函数。
- **模块声明校验移出产物**：`validateModuleSpecs` 迁到 `scripts/module-specs.js`，只在构建与单测阶段运行，不再进入任何用户脚本。
- **悬浮球样式独立**：新增 `back-to-top.css`（`WB_CSS_BACK_TO_TOP`），只随通用回到顶部脚本装配；未装配该分片的目标由构建注入同名空串常量，其它脚本的 Shadow 里不再包含 `#wb-ball` 规则。
- **体积变化**：回到顶部约 -32%，X 约 -31%，抖音约 -25%，雪球约 -22%，B 站约 -20%，知乎约 -17%。
- **测试**：用例按职责拆到 `bili-util.test.js` / `xueqiu-util.test.js` / `module-specs.test.js`，单测总数仍为 68 项。

## [2.41.0] - 2026-12-24

移除聚合版，收敛为通用回到顶部与五个平台专版共六个独立脚本：

- **脚本拆分**：删除 `web-customizer.user.js` 及 `all` 构建目标；构建产物固定为 `web-customizer-backtotop.user.js`、`web-customizer-zhihu.user.js`、`web-customizer-xueqiu.user.js`、`web-customizer-bilibili.user.js`、`web-customizer-x.user.js`、`web-customizer-douyin.user.js`。
- **通用回到顶部脚本**：新增 `web-customizer-backtotop.user.js`（`@match *://*/*`，仅包含 `backToTop` 模块，不申请 `unsafeWindow`），语义为所有平台通用的独立脚本。
- **同页共存**：各脚本头部声明 `WB_TARGET_ID`；通用回到顶部使用独立 Shadow 宿主 `#wb-customizer-shadow-host-backtotop`，可与任一平台专版同时生效，平台脚本继续使用 `#wb-customizer-shadow-host` 并保留同脚本重复加载让位机制。
- **构建与测试适配**：模块文档改为汇总六个构建产物生成；诊断底座按域名自动注入对应脚本，浏览器冒烟覆盖通用回到顶部独立运行及与平台脚本共存；移除聚合版与专版的互斥测试及文档说明。
- **文档收敛**：README、使用说明、架构说明、开发指南、FAQ、安全说明与 Issue 模板统一改为“通用回到顶部 + 五个平台专版”的安装与开发模型。

## [2.40.0] - 2026-12-24

新增抖音专版与抖音优化模块（`douyinWide`）：

- **左侧入口独立开关**：在 `douyin.com`（含子域）为「精选 / AI抖音 / 直播 / 放映厅 / 短剧 / 小游戏」六个左侧入口分别提供布尔开关，默认全部隐藏；通过语义类名 `tab-discover` / `tab-aisearch` / `tab-live` / `tab-vs` / `tab-series` / `tab-microgame` 摘掉整行容器，不留下空行与行间距，并保留「推荐 / 关注 / 朋友 / 我的」。
- **视频详情页清爽模式**：隐藏整个右侧栏（作者信息 / 合集 / 推荐），将左列改为弹性占满、播放器随列宽等比展开并清理右侧留白；关闭开关时恢复原始 942px 左列与 314px 右侧栏。
- **推广入口隐藏**：隐藏左侧底部下载卡与顶部营销入口（充钻石 / 客户端 / 壁纸），保留通知 / 消息 / 投稿；下载卡与顶部入口没有稳定类名时按文字轻量标记，变更订阅过滤评论区、视频区与页脚，避免无意义扫描。
- **首屏预注入与迁移**：复用 `bootEarlyPageStyle` 在 document-start 写入纯 CSS，首帧即按最终布局渲染；兼容旧 `douyinNavHide` 模块的开关与路径排除配置。
- **平台专版**：新增 `web-customizer-douyin.user.js`（`@match *://*.douyin.com/*`，不申请 `unsafeWindow`）；聚合版同步包含 `douyinWide`。
- **测试与文档**：新增 `douyinWideCss` 单测、抖音专版初始化 / 入口独立开关 / 推广隐藏与恢复 / 视频页清爽 / 关闭还原 / 子域名生效冒烟断言，并同步 README、使用说明、架构说明、开发指南与设置文档。

## [2.39.0] - 2026-12-22

新增 B 站视频页优化（`biliWide`），并统一首屏预注入与路由订阅的公共能力：

- **隐藏右侧栏**：隐藏 `/video/` 页 UP 主信息面板之后的右侧栏内容（弹幕列表 / 视频选集 / 推荐），保留 UP 主信息；UP 主信息叠到首行右侧，使顶部「标题 + UP 主」行与下方视频区同宽；视频主列默认按视口 77% 居中铺开（窄屏回落到 560px），播放器按原 668×422 比例等比放大。
- **设置项**：`biliWide.videoWidth` 默认 0（自适应），可设固定像素宽度；`biliWide.autoScroll` 默认开，进入视频页（含站内换集）时把视频区滚到视口顶部，用户已向下滚过视频区时不再拽回。
- **首屏预注入**：新增公共 `bootEarlyPageStyle(moduleId, spec)`，按模块 `defaults` / `settings` 元数据读取早期配置（尊重 `excludePaths`），在首帧前写入最终样式；X 与 B 站视频页共用该入口，样式写入统一走 `setPageStyle` / `removePageStyle`。
- **共享路由订阅**：`wbWatchRoutes` 改为共享订阅——首个订阅者挂钩 `history` / `popstate`、最后一个注销时还原，知乎与 B 站视频页同时启用只保留一层 history 补丁，避免各自的 wrapper 互相嵌套；B 站视频页据此在换集后重新应用样式并滚动。
- **DOM 变更驱动**：`biliRandom` 的补挂从 1s 轮询改为路由变化 + body 变更驱动（共享观察器，最短间隔与轮询持平、页面静止时零唤醒）。
- **测试**：单元测试 55 项（新增 `biliWide` CSS 纯函数断言）；`test-platform-scripts.py` 21 项；`test-module-lifecycle.py` 24 项（B 站段改为校验共享路由订阅的持有与还原）。

## [2.38.6] - 2026-12-22

按优先级落地体验优化、可观测性与工程质量改进：

- **X 首屏预注入**：`xSidebarHide` 新增 `document-start` 早期样式注入（与 `defineModule` 共用同一份默认值 / 设置元数据，并尊重 `excludePaths`），首帧直接按最终布局渲染，消除右侧栏闪现、侧栏 256px → 72px 收起动画；折叠规则添加 `transition:none` 避免晚生效时的动画抖动。
- **X 行为可配置**：新增 `collapseSideNav`（折叠左侧导航为图标窄栏）与 `hideNavExtras`（隐藏左侧导航 Chat / Calls / Grok）两个布尔设置，默认开启；主栏默认宽度仍为 720px，折叠关闭时保留 256px 完整导航与兜底居中。
- **新版 X 真实快照回归**：新增 `diagnostic/snapshots/snapshot-x-timeline.json`（真实新版 X 页面脱敏快照），`test-dom-snapshots.py` 校验侧栏隐藏与默认 720px 主栏，`test-visual-baselines.py` 纳入其几何基线（快照 7 份）。
- **异常可观测性与通用诊断**：关键路径 catch 改为 `wbReportError` 记录最近 30 条异常（debug 开启时输出 Console）；新增 `wbCollectDiagnostic()` / `wbLogDiagnostic()`，页面世界暴露 `__wbDiag()`，面板「配置管理」新增「导出诊断信息」按钮（输出到 Console 并尝试复制到剪贴板）。
- **结构拆分**：设置面板配置管理（导出 / 导入 / 恢复默认 / 配置替换）拆到 `src/core/panel-config.js`；面板本身已在首次打开时懒加载。
- **测试与文档**：单元测试改为从产物读取当前 `CONFIG_SCHEMA` 常量（新增迁移用例不再硬编码 schema 数字）；修正架构文档的模块数（6 → 5）与启用缓存口径（host + pathname）等过时描述。平台专版冒烟增至 16 项，真实快照回归 21 项，视觉基线 7 项；单元测试 54 项。

## [2.38.5] - 2026-12-22

优化新版 X（推特）左侧导航展示：

- **图标窄栏**：复用 X 原生侧栏折叠变量 `--x-sidebar-open:0`，把左侧导航由 256px 完整列表收成 72px 图标窄栏，保留 Home / Explore / 通知 / 发帖 / 个人入口及其原生悬停提示与无障碍标签；找不到折叠变量时保留 256px 完整导航兜底。
- **整体居中**：新版外框 `max-width` 由「256px + 主栏」调整为「72px + 主栏」（默认 792px）并保持 `mx-auto` 居中，窄栏与时间线整体居中，两侧留白对称。
- **测试**：D4 冒烟更新为校验导航 72px 与 792px 外框整体居中，浏览器冒烟全部通过（平台专版 14/14）。

## [2.38.4] - 2026-12-22

优化新版 X（推特）隐藏侧栏后的展示体验：

- **默认主栏加宽**：`xSidebarHide.mainWidth` 默认值由 `0`（X 原生 600px）调整为 `720`；配置 `schema` 提升到 `3`，旧配置中的默认值 `0` 一次性迁移为 `720`，升级后再手动设回 `0` 保持 X 原生宽度。
- **新版布局居中**：覆写 `--x-main-column-width` 的同时把新版外框 `max-width` 收成「左侧导航 256px + 主栏宽度」并沿用 `mx-auto` 居中，隐藏右侧栏后导航与时间线整体居中，不再在右侧留下大片空白。
- **隐藏左侧导航入口**：通过链接路径隐藏 Chat（`/i/chat`）、Calls（`/i/calls`）、Grok（`/i/grok`）三个入口，不依赖界面语言与哈希类名，旧版 X 同样生效。
- **测试**：冒烟新增 D3–D5（新版布局隐藏侧栏 / 导航入口、默认宽度 720 与整体居中、自定义宽度无溢出），`test-platform-scripts.py` 增至 14 项；单元测试新增 X 主栏 `0 → 720` 迁移断言，共 54 项。

## [2.38.3] - 2026-12-22

修复新版 X（推特）页面隐藏右侧栏失效：

- **根因**：X 网页版改用 Tailwind 重写后移除了 `data-testid` 标记，旧选择器 `[data-testid="sidebarColumn"]` 与 `[data-testid="primaryColumn"]` 不再命中，右侧栏保持显示。
- **修复**：补充新版 DOM 选择器——主栏后的同级右侧栏 `<aside>` 与旧版标记一起隐藏；自定义主栏宽度同时覆写新版 `--x-main-column-width` 变量与 `<main>` 宽度，并仅作用于带同级 `<aside>` 的新版布局，不影响旧版与非主栏浮层。
- **测试**：新增 D3–D4 浏览器冒烟断言（新版 X 移除 `data-testid` 后隐藏侧栏且不误伤浮层、自定义宽度生效且无横向溢出），`test-platform-scripts.py` 增至 13 项。

## [2.38.2] - 2026-12-22

修复知乎问题页点击「写回答」后编辑器布局错乱：

- **根因**：问题页外框 `.QuestionPage` 被脚本设为 `width: 100%` 铺满视口，且 `main.App-main` 后代被强制写入 `--container-main-column-padding-x: 0px`；编辑器通过 `#AnswerFormPortalContainer` 挂在 `.QuestionPage` 内并依赖该变量做两侧留白，点击「写回答」后随外框通栏展开，左侧内容与右侧「创作助手」贴到视口边缘、与问题头部 / 回答列错位。
- **修复**：在 `:root` 记录原生两侧内边距 `--wb-zh-pad-x` 与版心外框宽 `--wb-zh-container-w`（配置宽度 + 两侧内边距），把 `.QuestionPage` 收进该宽度并居中；`#AnswerFormPortalContainer` 按 `--wb-zh-pad-x` 左右留白后取配置宽度，与问题头部、回答主列同宽同左边界，右侧面板留在版心内且页面无横向溢出。
- **测试**：新增 T1–T3 浏览器冒烟断言（问题页外框收进居中、编辑器门户与头部 / 回答列对齐、右侧面板不溢出），`test-layout-geometry.py` 增至 56 项。

## [2.38.1] - 2026-12-22

雪球页面右偏修复与配置面板展示优化：

- **雪球登录版首页右偏（可横向滚动）**：站点 `.user__container` 宽 1150px 且带 `margin-right:-150px`，外层按「占用 1000px」居中导致整体右移 75px、右侧溢出可横向滑动。现按结构直接给登录版外壳打 `data-wb-xq-home` 标记并强制左右 `margin:auto`；作用域查找优先挂到 `user__container`，补挂内部包装层场景，并用 `:has` 规则兜底。
- **几何兜底整页外壳保护**：候选「主栏」自身是多列并排的布局容器，或包含站点左侧导航（`user__col--left` / `user__col--lf`）时拒绝配对；复检同样校验并撤销错误标记，避免整页被版心规则收窄居中。
- **配置面板展示优化**：修复 `.wb-btn` 基础样式定义顺序晚于 `.wb-mod-toggle` / `.wb-seg-btn` / `.wb-link-btn` 导致折叠箭头被渲染成带边框小方块的问题；折叠箭头改为无边框 SVG 图标并带展开旋转动画，分段按钮与链接按钮恢复各自样式。
- **测试**：新增雪球首页 `test-xueqiu-offset.py` 包装层作用域场景（C1），新增面板折叠箭头 / 按钮变体样式冒烟断言（F8）。

## [2.38.0] - 2026-12-21

P1 性能与面板体验批次：

- **调度器隐藏页停表**：统一调度器在 `visibilitychange` 进入后台时直接 `clearInterval` 停表，回到前台重置所有任务周期并恢复定时器（不再靠后台空转 tick 自检 `document.hidden`）；新增单测覆盖停表 / 恢复 / 补跑。
- **面板可访问性与导入校验**：`Esc` 可关闭设置面板（沿用未保存确认与焦点还原）；配置文件导入新增 1 MB 大小上限、`modules` / `schema` 结构校验与明确失败提示，失败不覆盖当前配置；修正选择配置文件触发 `input/change` 时误把面板标记为「未保存」的问题。浏览器冒烟新增 E4–E6。
- **站点路径级细粒度排除**：站点专属模块新增 `excludePaths`（面板「排除页面路径」多行输入，每行一个路径前缀或通配，如 `/S/*`、`/question/*`，保留大小写、按路径段前缀匹配）；命中时仅当前路径停用该模块，其他路径不受影响，模块状态显示「已排除当前路径」，切换路径后缓存自动失效。新增 S1–S2 冒烟与工具函数 / 配置归一单测。
- **ResizeObserver 共享监听**：新增 `observeLayoutResize` 共享 `ResizeObserver`（仅版面宽度变化派发、隐藏页跳过、无订阅自动断开），知乎 / 雪球优化 / 雪球导航在视口缩放与响应式断点切换时即时重排，并将周期兜底扫描从 2–3s 放宽到 3–6s。
- **构建期契约与源码覆盖校验**：`validateModuleSpecs` 扩展校验 `label` / `hosts` / `defaults` / 生命周期钩子 / `actions` 类型；构建新增未接入任何 `TARGETS` 的 `src/modules` 分片断言，避免孤儿源码遗漏；同步补充单测。
- **视觉几何基线**：新增 `diagnostic/smoke/test-visual-baselines.py` 与 `diagnostic/snapshots/visual-baseline.json`，对 6 份真实快照采样关键元素矩形 / 可见性并按容差比对，跨内核防布局回归。
- **测试**：单元测试 53 项；浏览器冒烟固定夹具 135 项 + 真实快照 18 项 + 视觉几何基线 6 项（Chromium / Firefox / WebKit）。

## [2.37.0] - 2026-12-21

P0 稳定性与兼容性批次：

- **雪球旧配置迁移补齐**：`xueqiuWide` 新增 `hideSideNav` 布尔设置（默认开启，面板可单独关闭「精简左侧导航」而保留右侧栏优化 / 防跳顶）；旧配置里的 `xueqiuNav.enabled=false` 或命中 `xueqiu.com` 的旧黑名单自动迁移为 `hideSideNav=false`，已有新键优先，不再直接丢弃用户偏好。
- **跨浏览器冒烟与 CI**：`diagnostic/_harness.py` 支持 `WB_SMOKE_BROWSER=chromium|firefox|webkit` 切换内核；CI 的 `Browser smoke tests` job 在 Chromium / Firefox / WebKit 三内核下完整执行 7 个冒烟脚本（130 项固定夹具断言 + 18 项真实快照断言），并修复 Firefox 下键盘焦点用例误把面板容器当按钮的测试脆弱点。
- **真实页面 DOM 快照夹具**：新增 `diagnostic/live/capture-dom-snapshot.js`（登录态页面 F12 Console 执行，脱敏采集 DOM + 内联 CSS 并下载 JSON）与 `diagnostic/smoke/test-dom-snapshots.py`（离线加载 `diagnostic/snapshots/*.json`，注入平台专版脚本后校验真实结构下的个人主页头部 / 吸顶按钮、关注页导航避让 Logo、问题主列宽度、雪球侧栏与导航精简、B 站随机按钮、X 侧栏隐藏）；已内置 6 份脱敏快照（知乎个人主页 / 关注页 / 问题页、雪球首页 / 个股页、B 站分P页），Chromium / Firefox / WebKit 18/18 通过；无快照时自动跳过，采集后直接生效。
- **测试与文档**：新增 `hideSideNav` 子开关生命周期 C7/C8 与旧配置迁移单测；同步使用说明、架构说明、设置文档、开发指南与诊断脚本索引。

## [2.36.0] - 2026-12-21

按网站统一模块划分：每个网站对应一个功能模块与一个专版脚本，聚合版汇总全部模块：

- **合并雪球模块**：`xueqiuNav`（雪球精简左侧导航）并入 `xueqiuWide`（雪球优化），面板只保留一个「雪球优化（隐藏右侧栏 / 精简左侧导航 / 防跳顶）」开关；左侧导航精简随 `xueqiuWide` 的激活 / 停用统一应用与还原，不再单独注册模块、单独提供面板区块与独立快捷键图标。旧配置中的 `xueqiuNav` 命名空间按未注册模块自动忽略（`xueqiuWide` 保持原配置默认启用）。
- **构建目标**：雪球专版 `web-customizer-xueqiu.user.js` 只包含 `xueqiuWide` 一个模块；聚合版模块数由 6 个调整为 5 个（全站 `backToTop` + 知乎 / 雪球 / B 站 / X 各一个站点模块），四个网站专版与聚合版结构保持一致。
- **测试与文档**：更新模块配置矩阵、平台专版与生命周期冒烟断言（雪球单模块统一激活 / 还原，浏览器冒烟 128 项通过），同步 README、使用说明、设置文档、架构与开发指南。

## [2.35.1] - 2026-12-21

修复窄视口下新版知乎顶栏导航与左侧 Logo 重合：

- **根因**：隐藏左侧导航后 `--sidenav-width` 归零，新版顶栏内容行的 `spacer` 在窄视口（内容接近视口宽）时收缩为 0，`关注 / 热榜` 导航退到顶栏内边距位置，与固定在左侧的知乎 Logo 重叠。
- **修复**：为顶栏内容行补充 Logo 右侧最小空隙补偿（宽屏时为 0，不影响导航与正文列对齐；窄屏时自动补足到 Logo 右侧 8px），并新增 R1–R2 冒烟断言覆盖 964px / 1400px 两种视口。
- 冒烟 `test-layout-geometry.py` 增至 51 项，全部浏览器冒烟 130 项通过。

## [2.35.0] - 2026-12-21

知乎同页 Tab 切换回到顶部，修复新版用户主页吸顶头部操作按钮换行偏移：

- **同页 Tab 自动回到顶部**：`zhihu-route.js` 新增同页 Tab 切换判定（首页 关注 / 推荐 / 热榜、同路径仅查询参数变化的搜索/排序筛选、用户主页 / 机构主页 / 话题 / 收藏等子 Tab）与捕获阶段点击监听，`zhihu-apply.js` 在路由变化属于同页 Tab 切换时立即滚回顶部，`zhihu-wide.js` 负责监听注册与停用清理；浏览器前进 / 后退（`popstate`）保留原有滚动还原，标点 / 链接打开新标签不干预。浏览器冒烟新增 P1–P3。
- **个人主页吸顶头部按钮换行偏移修复**：
  - 根因一：问题页顶栏 `.PageHeader` 的宽度 / 居中规则无差别命中通用 `.PageHeader` 容器，用户主页吸顶头部插槽被从原生宽度收窄到主列宽，头像 + 标签栏 + 按钮组的 min-content 超宽后，`.MemberButtonGroup` 内两个 `inline-block` 按钮换行，第二个按钮因 `.Button + .Button{margin-left:16px}` 下移并右偏。现规则限定到问题路由 `html[data-wb-zh-q="1"]`，用户主页恢复原生顶栏插槽布局。
  - 根因二：`--container-width` 与 `#ProfileHeader` 宽度原先只取主列宽，漏掉知乎原生公式中的两侧 `--container-main-column-padding-x`，导致主列右移、头部内容区被额外收窄 80px。现统一按 `calc(var(--wb-zh-w) + 2 * padding)` 计算。
  - 根因三：吸顶头部未做窄屏收缩处理。现将操作按钮组设为不可收缩、标签栏在窄视口内收缩并横向滚动，避免任何宽度下按钮被挤成两行；吸顶头部展开时隐藏站点 Logo，避免隐藏左导航后内容列贴近左侧与 Logo 重叠裁切。新版 UI 的 `--wb-zh-w` 同步扣除 `SafePadding` 与两侧 padding，修复窄视口 / 自适应模式下 T 型外壳横向溢出。
  - 测试：用户主页夹具改为模拟真实 T 型头部结构（I1–I2 更新），新增吸顶头部 Q1–Q5 覆盖容器宽度、插槽对齐、按钮同行、Logo 隐藏、920px 窄视口收缩滚动；冒烟 `test-layout-geometry.py` 共 49 项、全部浏览器冒烟 128 项通过。
- **文档**：同步更新使用说明、架构说明与诊断脚本清单 / 断言数。

## [2.34.1] - 2026-12-20

雪球登录版首页整体右移修复：

- **容器居中**：`user__container` 保留站点 `margin-right:-150px`，1150px 的布局容器按 1000px 占用宽度居中，实际整体右偏 75px；`xueqiuWide` 命中作用域后改为左右 `margin:auto` 真正居中，隐藏右栏后页面左右留白对称。
- **测试**：新增浏览器冒烟夹具覆盖 `user__container` 负右外边距场景，验证模块启用后容器居中且右栏隐藏。

## [2.34.0] - 2026-12-18

面板图标统一与字段级校验提示：

- **统一 SVG 图标**：标题与模块徽章由 emoji 改为内联单色线性 SVG（`currentColor`，随主题与禁用状态自动着色；未知模块使用通用图标），保持零网络请求与零额外资源。
- **字段级校验提示**：数字设置在输入时即时检查空值 / 非数字 / 越界并在字段下方显示提示；保存时越界夹取或非法回退也在对应字段显示修正说明（`aria-invalid`），改回合法值后自动清除，不再只依赖底部 Toast。
- **测试**：冒烟新增 A10（保存越界字段提示）、F6（即时校验与清除）、F7（模块徽章均为内联 SVG），UI 偏好套件共 26 项通过。
- **知乎默认宽度调整**：`contentWidth` 默认值由 900 调整为 850（旧配置默认 800 仍一次性迁移到新默认 850；用户主动保存的 900 等设置保持不变），面板范围仍为 0~2000；文档与默认配置同步更新。

## [2.33.0] - 2026-12-18

设置面板交互与视觉升级：

- **模块列表**：新增「本站适用 / 全部模块」筛选（默认仅展示本站适用模块）与搜索框（按模块名 / 设置项 / 黑名单域名跨全部模块匹配并自动展开结果）；模块卡片可折叠并记住展开状态；头部显示当前站点与「本站生效 N / M」摘要。
- **表单与状态**：模块设置改为统一表单行（标题 + 默认值 / 范围提示 + 右侧控件）；状态标签区分已启用 / 已关闭（中性灰）/ 非适用站点（弱化）/ 本模块黑名单（橙色）；禁用模块卡片降低透明度。
- **黑名单与模块操作**：全站模块黑名单改为标签化交互（输入回车添加、标签 × 移除，保留多行文本批量编辑）；每个模块新增「恢复本模块默认」。
- **保存与关闭**：底部保存栏固定；有改动时提示未保存并支持 Ctrl/Cmd+S 保存；有未保存改动关闭时二次确认；打开面板聚焦搜索框，Tab 焦点限制在面板内，关闭后恢复原焦点；面板具备 `role="dialog"` / `aria-modal` 与响应式窄屏样式。
- **导入确认**：导入配置前增加覆盖确认弹窗。
- **测试**：冒烟新增 F1–F5（过滤 / 折叠 / 搜索 / 黑名单标签 / 模块重置），UI 偏好套件共 23 项通过。

## [2.32.0] - 2026-12-18

发布门禁、风格迁移起步、性能与面板体验：

- **发布与权限门禁**：构建新增元数据检查（`@run-at document-start`、`@noframes`、`@license MIT` 必填，`@grant` 仅允许 `GM_getValue` / `GM_setValue` / `GM_registerMenuCommand` / `unsafeWindow` 且必需项齐全、不重复）；Release workflow 增加 tag 与 `package.json` 版本一致性校验与覆盖率门禁。
- **风格迁移起步**：ESLint 语法等级提升到 ES2022 并启用 `prefer-const`，顶层声明检查支持 `let` / `const`；`src/core/route-watch.js` 改写为 `const` / 箭头函数作为新风格示例，存量 ES5 分片保持不变、后续按模块分批迁移。
- **性能**：知乎模块的 2s 周期任务改为轻量看门狗 `zhWatchdog`（仅在路由变化、样式表丢失或新版外壳标记缺失时执行完整应用），稳定页面不再周期性做多次 `querySelectorAll` / `getBoundingClientRect`。
- **面板体验**：新增「导出配置 / 导入配置 / 恢复默认」，导出 `web-customizer-config.json`，导入经 `normalizeConfig` 归一化后立即写回并同步主题 / 模块生命周期 / 控件；恢复默认带确认弹窗。冒烟新增 E1–E3 断言。

## [2.31.0] - 2026-12-18

路由共享、早期配置单一来源与测试门禁：

- **路由监听共享**：新增 `src/core/route-watch.js`，提供 `wbRouteKey()`、`wbWatchRoutes()`（同时挂钩页面世界与本世界 `history.pushState` / `replaceState` 及 `popstate`）与 `wbWatchLinks()`（捕获阶段的站内链接点击预判）；知乎模块改用它，移除模块内重复实现。
- **早期配置单一来源**：新增核心 `readEarlyModuleConfig(moduleId, defaults, settings)`，按模块 `defaults` / `settings` 元数据直接解析原始存储并复用 `normalizeSettingValue` 校验；知乎默认值与设置声明收敛为 `ZH_WIDE_DEFAULTS` / `ZH_WIDE_SETTINGS`，`defineModule` 与 document-start 早期注入共用，删除手写的默认值 / 范围夹取逻辑。
- **测试夹具收敛与门禁**：冒烟脚本的断言收集 / 汇总 / `wait_for` 统一收进 `diagnostic/_harness.py`；新增 `pyproject.toml`（ruff，历史 `diagnostic/archive` 排除）、`npm run lint:py`、`npm run test:coverage`（行覆盖率阈值 80%）；CI 增加 ruff、`compileall` 与覆盖率检查步骤。

## [2.30.0] - 2026-12-18

知乎模块结构重构与诊断能力：

- **拆分 `zhihu-wide.js`**：按职责拆分为 `zhihu-contract.js`（选择器 / 站点结构契约表 `ZH_STRUCTURE` / 共享状态 / 几何实例）、`zhihu-style.js`、`zhihu-shell.js`、`zhihu-route.js`、`zhihu-apply.js`、`zhihu-diag.js` 与薄入口 `zhihu-wide.js`。
- **CSS 独立成源文件**：基础样式与动态宽度样式分别迁到 `src/modules/zhihu-base.css` / `zhihu-width.css`，构建脚本支持把 CSS 分片编译为 `WB_CSS_<名称>` 常量（参与顶层重名 / 语法检查，ESLint 自动登记为跨分片全局）；CSS 内用 `__ZH_xxx__` 占位符引用选择器与宽度表达式，选择器保持单一来源。
- **内置诊断快照**：设置面板新增「输出知乎布局诊断快照（Console + 剪贴板）」动作；页面世界暴露 `__wbZhDiag()`。快照包含版本、视口、路由与标记、CSS 变量、样式表状态、结构契约表逐项命中数与矩形、以及路由 / 应用事件记录（`zhihu-diag.js`）。
- **测试**：新增 L4 冒烟断言诊断快照的结构契约命中、样式表状态与事件记录；布局冒烟 39 项。

## [2.29.0] - 2026-12-18

脚本更名为「网页助手」：

- 聚合版与四个平台专版的 `@name` / `@description`、设置面板标题、Console 日志前缀（`[网页助手]`）统一从「网页定制助手」改为「网页助手」。
- README、使用说明、架构说明、FAQ、贡献指南与 Issue 模板同步更名；内部存储键、宿主 id 与 `@namespace` 等标识保持不变，已保存配置与原有安装可直接沿用。

## [2.28.13] - 2026-12-18

修复问题头部在顶部仍贴页面最左侧的问题（定位到真正的可见头部）：

- 根因：新版问题页在 DOM 中存在两份问题头部——顶栏 `header.LeanAppHeaderBar` 内的 `.PageHeader` 是滚动吸顶副本（首屏被顶栏裁剪，之前的对齐规则都作用在它上面），而首屏可见的标题 / 描述 / 操作栏是 `.QuestionPage` 直接子级、内含 `h1` 的整块容器，它一直按整行宽度渲染，所以视觉上始终未对齐。
- 修复：把 `.QuestionPage > div:has(> h1)` 约束为 `width: var(--wb-zh-w)` 居中，与回答主列同宽同左边界；顶栏 `.PageHeader` 的居中规则保留用于吸顶态。
- 测试：L 夹具补充 QuestionPage 内的可见头部与 `h1`，新增 L3 断言其与回答主列同宽（900）同左边界。

## [2.28.12] - 2026-12-18

修正问题头部与回答列仍差半个滚动条宽（约 7px）的问题：

- 根因：顶栏内容行因滚动条补偿负外边距比可视版心宽出滚动条宽度（973px 视口下为 987px），`left:50%; translateX(-50%)` 在更宽的父级里居中，结果比回答列偏右约 7px。
- 修复：测量顶栏内容行比可视版心多出的宽度（`--wb-zh-sbw`，点击问题链接时即预置，首帧公式即可精确居中）并写入实测的回答主列左边界（`--wb-zh-qhead-left`）供头部容器使用；语义类名未出现的 SSR 阶段回退到 `(100% - --wb-zh-sbw - --wb-zh-w) / 2` 公式，模块停用时清理这两个变量。
- 测试：L / M / N / O 继续断言头部与回答区 `x` 完全一致、宽度同为 900（夹具父级宽 1413.8 / 视口 1400 模拟滚动条补偿）。

## [2.28.11] - 2026-12-18

问题头部改为与回答主列同宽居中（与原生页一致的版心对齐）：

- 归零顶栏内容行的滚动条补偿负外边距（`header.LeanAppHeaderBar > div:has(.PageHeader)`），使其居中基准与回答主列一致。
- 把顶栏内 `.PageHeader` 的绝对定位容器改为 `left:50%; transform:translateX(-50%); width:var(--wb-zh-w)`，内部 `.PageHeader` 撑满容器：问题头部左边界对齐回答主列（900px 居中版心），不再贴顶栏 Logo 或铺满整行。
- 测试更新 L / M / N / O：断言头部与回答区同宽（900）同左边界，保留真实顶栏绝对定位结构。

## [2.28.10] - 2026-12-18

问题头部与顶栏内容盒对齐，真正铺满整行：

- 根因：新版顶栏内 `.PageHeader` 的绝对定位容器（Logo 右侧分支）原生从 `x=83px` 开始、宽度比顶栏内容盒窄；回答列按配置宽度居中后，头部整体比回答列右移约 47px 且更窄。
- 修复：把顶栏内 `.PageHeader` 的定位容器改为 `left:40px; right:40px; width:auto`，内部 `.PageHeader` 同步 `left/right:0` 撑满，使头部左边界与顶栏 Logo 对齐（距页面左侧 40px）、右边界对称留 40px，与顶栏内容盒同宽。
- 测试：L / M / N / O 夹具改为真实顶栏结构（内层容器绝对定位 `left:83px; right:40px`），断言头部最终 `x=40`、宽度等于顶栏内容盒宽度。

## [2.28.9] - 2026-12-18

修复问题头部铺满整行后仍贴页面最左侧的问题：

- 根因：`:root` 上将 `--container-main-column-padding-x` 强制清零，而新版顶栏内的问题头部（位于 `main.App-main` 之外）用该变量作为原生左右内边距，导致 `padding-left/right` 变为 0、内容贴住视口左边缘。
- 修复：`:root` 不再清零 `--container-main-column-padding-x`，仅在问题路由标记生效时对 `main.App-main` 后代清零（回答容器宽度仍按配置宽度计算），问题头部恢复原生 40px 内边距。
- 测试：L / M / N / O 夹具改为用 `var(--container-main-column-padding-x,40px)` 驱动顶栏内边距，断言头部左边界保持 40px。

## [2.28.8] - 2026-12-18

修复问题头部铺满整行后内容贴页面最左侧、内边距丢失：

- 移除对 `.QuestionPage .QuestionHeader` 与 `[data-za-detail-view-path-module="QuestionDescription"]` 的宽度 / 内边距覆写（原规则把 `padding-left/right` 清零）；问题头部 / 问题描述恢复站点原生整行布局与原生内边距，不再由脚本改宽度或内边距。
- 浏览器冒烟同步收紧 L / M / N / O 断言：顶栏内 `.PageHeader` 铺满整行且保留顶栏两侧 40px 留白（左边界 40px）。

## [2.28.7] - 2026-12-18

问题头部不再按配置宽度收窄，保持铺满整行：

- 移除新版问题页顶栏内 `.PageHeader` 的 900px 宽度约束、顶栏负外边距归零规则，以及配套的运行期标记 `data-wb-zh-qhead` / `--wb-zh-qhead-dx` 与实测对齐逻辑；旧版 UI 的 `.QuestionHeader` / `QuestionDescription` 显式设为铺满整行。
- 回答区、回答卡片、「查看全部回答」、用户主页与热榜条目仍按配置宽度居中；`data-wb-zh-q` 路由标记继续用于首屏 SSR 阶段强制布局变量，保证回答区首帧宽度正确。
- 浏览器冒烟同步更新（G / H / J / L / M / N / O）：断言问题头部铺满整行，回答区保持 900 居中。

## [2.28.6] - 2026-12-18

消除从热榜点进问题页时首帧问题头部仍按原生整行宽度渲染、约 0.5 秒后才收进内容宽度的闪烁：

- **页面世界路由钩子**：站点路由在页面主世界调用 `history.pushState` / `replaceState`，带 `@grant` 的用户脚本运行在隔离沙箱里，改写本世界 `history` 拦不到页面调用；同时改写页面世界的 `history`（`unsafeWindow.history`，知乎专版补充 `@grant unsafeWindow`），停用时成对还原。
- **问题链接点击预置标记**：`document` 捕获阶段识别指向 `/question/` 的站内链接并立即置位 `data-wb-zh-q`，即使站点先提交新页面 DOM 再更新 URL（或拦不到页面 `history`），新页面首帧即命中头部 / 回答区规则；未实际跳转时 400ms 后按真实路径纠正。
- **路由状态与变更过滤联动**：变更过滤的 `force` 判据加入路由比对（地址已切换时即使变更落在忽略区域也立即派发），样式应用入口同步路由状态，避免被过滤的批次把应用拖到 500ms 防抖之后。
- **测试**：浏览器冒烟新增 O1–O3（页面先渲染、URL 延迟更新，以及问题链接被站点拦截未跳转两种时序）。

## [2.28.5] - 2026-12-18

消除「热榜点进问题页」SPA 路由切换后的首帧头部偏移（约 7px，约 0.5s 后才被实测补偿拉回）：

- 顶栏内容行自带 `margin-right` 负值（站点用于补偿滚动条宽度），使其居中基准比按 `clientWidth` 居中的回答主栏偏右半个滚动条宽；原方案依赖 `zhAlignQuestionHead` 实测左边界差值回写 `--wb-zh-qhead-dx`，但该测量要等 DOM 变更后的防抖 apply（约 500ms）才执行，首帧存在偏移窗口。
- 新增纯 CSS 规则 `html[data-wb-zh-q="1"] header.LeanAppHeaderBar :has(.PageHeader){margin-right:0!important}`，归零补偿后顶栏与主栏的居中基准一致，首帧即精确对齐，不再依赖 JS 测量；实测补偿保留作为其他不对称场景的兜底。
- 新增冒烟用例 N1–N3（热榜 → 点击条目 → `history.pushState` 切换为 SSR 形态问题页 → 水合补语义类名的完整流程）：断言热榜页路由标记不误置位、点击后首帧（语义类名未出现时）头部与回答区即同宽同左边界、水合后布局保持正确。

## [2.28.4] - 2026-12-18

修复从热榜点进问题页时首帧仍闪现原生布局（v2.28.1 未根治的场景）：

- **路由级首帧标记**：新增 `html[data-wb-zh-q="1"]`，`document-start` 阶段即按 `location.pathname` 置位（路由切换时同步更新）。首屏 SSR 渲染时语义类名（`.Question-mainColumn` / `.QuestionPage`）可能尚未出现在 DOM 中，原 `body:has(.Question-mainColumn)` 门控的规则会整批落空；顶栏内 `.PageHeader` 的宽度约束现同时挂在路由标记上，首帧即生效。
- **后代强制布局变量**：首屏 SSR 布局仍由布局变量驱动，但局部元素会重定义这些变量（如 `--container-main-column-width:694px`）遮蔽 `:root` 的覆写；问题页内对 `main.App-main` 全部后代强制 `--container-width` / `--container-main-column-width` / `--container-main-column-padding-x` / `--right-sidebar-width` / `--container-gap`，回答容器首帧即按配置宽度渲染。

## [2.28.3] - 2026-12-18

修复 v2.28.2 引入的滚动吸顶紧凑标题栏重叠：

- **补偿方式改用 `translate`**：问题头部的左边界像素级对齐原用 `position:relative + left` 实现，但头部滚动进入吸顶紧凑态时站点自身的定位方案被 `position!important` 覆盖，紧凑标题栏与顶栏重叠、标题被裁切。改为独立的 `translate` 属性承载偏移，完全不触碰 `position`，吸顶定位恢复原生行为。

## [2.28.2] - 2026-12-18

修复新版知乎问题页头部与回答列错位：

- **问题头部定位修正**：新版 UI 把问题标题 / 描述 / 操作按钮放在顶部应用栏 `header.LeanAppHeaderBar` 内部的 `div.PageHeader`（外层为 `css-xxxx` 哈希类名，宽度由顶栏自身内边距决定，不受 `--container-*` 变量控制），并不在 `.QuestionPage` 内；原 `.QuestionPage .QuestionHeader` / `QuestionDescription` 规则无法命中，导致头部保持原生整行宽度、回答列却是居中定宽。
- **头部与主列对齐**：按运行期标记 `data-wb-zh-qhead` 与 `body:has(.Question-mainColumn) header.LeanAppHeaderBar .PageHeader` 双路径（后者让首帧即生效）把头部约束到同一内容宽度；顶栏内容盒与主栏的居中基准不同，纯 `margin:auto` 仍差数像素，故实测两者左边界差值写入 `--wb-zh-qhead-dx` 由 `left` 补偿。模块关闭时清除标记与变量。

## [2.28.1] - 2026-12-18

修复从热榜点进问题页时首帧闪现原生布局：

- **document-start 预注入**：全部脚本 `@run-at` 改为 `document-start`；知乎优化在该阶段读取原始存储里的知乎字段（不调用 `loadConfig()`，其归一化会丢弃未注册模块命名空间并写回存储），预先注入宽度 CSS 变量、左导航隐藏、问题页 / 热榜铺满与卡片规则，并预置 `data-wb-zh-nav` / `data-wb-zh-card` 标记，首帧即套用定制布局。
- **宽度规则与标记解耦**：动态宽度规则不再依赖 `data-wb-zh-new`（旧版 UI 不使用这些变量，覆写无副作用），预注入样式与后续动态样式完全一致；左导航 `--sidenav-width:0` 与宽度归零规则同样不再要求新版标记。
- **新版识别兜底修正**：无顶栏时改用「aside 左导航 + `#root` / `main.App-main`」判断，不再以 CSS 变量存在性为准（脚本自身也会注入这些变量，会造成旧版布局误判为新版）。
- **路由即时应用**：激活时接管 `history.pushState` / `replaceState` / `popstate`，路由变化与切换后 1.2s 宽限期内的 DOM 变更跳过 500ms 防抖立即应用；滚动防抖不再拦住路由切换后的首帧收口。停用时还原原生 history 方法。
- 全部单元测试 48 项、浏览器冒烟 90 项通过；新增 document-start 注入本地探针验证（首帧样式、关闭不注入、自适应宽度）；同步 FAQ 与架构说明。

## [2.28.0] - 2026-12-18

知乎热榜页卡片式排版：

- **热榜主列与条目铺满内容宽度**：`.HotList` 纳入知乎主列选择器，热榜页在配置宽度（默认 900px，窄视口按 `100vw - 48px` 收缩）下居中；`.HotList-list` 与 `.HotItem` 统一铺满主列宽度，新版 UI 下 `div:has(> .HotList)` 外层容器同步放开为单列全宽。
- **热榜卡片式分隔**：卡片式分隔选择器补充 `.HotList .HotItem` 与 `.HotList-list > section`（含顶部活动横幅条目），热榜条目套用统一的 12px 圆角、1px 细边框、16px 18px 内边距与 12px 间距；关闭「卡片式分隔」开关时热榜恢复原生外观。
- **变更过滤**：`.HotItem` / `.HotList-list` 加入 DOM 变更忽略区域，热榜滚动加载条目时不触发整轮布局重算。
- **测试与文档**：浏览器冒烟新增新版 UI 热榜页夹具（K1–K2，共 27 项通过）；同步更新 README、使用说明、架构说明与 FAQ。

## [2.27.0] - 2026-12-18

知乎新版 UI（`LeanAppHeaderBar` + CSS 变量 / flex 外壳）布局适配：

- **新版 UI 识别与主题隔离**：新增 `zhDetectNewUi` / `zhSyncUiMode`（顶栏 `header.LeanAppHeaderBar`、旧版 `header.AppHeader` 兜底，再回退检测 html 上的 `--container-width` / `--sidenav-width` 变量），在 `<html>` 标记 `data-wb-zh-new="1"`，新版 / 旧版样式互不串用；该模式下不再运行几何兜底扫描，避免误标外壳内的列。
- **覆写布局 CSS 变量与外壳收口**：新版 UI 栏宽由 `html` 变量驱动，模块直接覆写 `--container-width`、`--container-main-column-width`、`--container-main-column-padding-x`、`--right-sidebar-width`、`--container-gap`，并按 `max(320px, min(配置宽度, 100vw - 48px))` 收缩兜底；`--sidenav-width` 归零、左侧导航自身宽度收为 0，同时从左侧导航与主栏的共同祖先识别页面外壳，标记 `data-wb-zh-shell` / `data-wb-zh-main-shell` / `data-wb-zh-rail-slot` / `data-wb-zh-shell-extra`，把左栏槽位收成零宽（保留其中原生创作按钮 fixed 可见）、主内容区占满整行、其余占位项与外壳右栏隐藏，消除 `min-width:1242px` 引起的横向溢出与内容偏移。
- **问题页 / 用户主页统一宽度**：问题头部（`QuestionHeader`）与问题描述（`QuestionDescription`）、回答主列（`Question-mainColumn`）及内部定宽子区块（`QuestionAnswer-content` / `Card` / `RichContent` / `ListShortcut` / `ViewAll` 等）统一按配置宽度居中并同左边界；用户主页 `Profile-main` / `ProfileHeader` / `Profile-mainColumn` 与动态卡片同宽居中，列表 / 卡片写死的 694px 定宽铺满主列；外层容器与页面网格统一单列、清零水平内边距与列间距。
- **测试**：浏览器冒烟新增知乎新版 UI 问题页（H1–H5）、用户主页（I1–I2）、自适应宽度与模块关闭还原（J1–J2）夹具，共 25 项全部通过；全部单元测试 48 项、浏览器冒烟 88 项通过；同步更新使用说明、架构说明、FAQ 与 README。

## [2.26.0] - 2026-12-17

工程收尾：配置迁移下沉、测试收敛、诊断归档、文档拆分与 CI 升级：

- **模块迁移钩子下沉**：`defineModule` 新增可选 `migrate(m, ctx)`，`ctx` 提供 `{ schema, upgrading, legacy, legacyModules, legacyGlobalBlacklist, hostsHit(patterns) }`；`registry.js` 移除对 `scrollGuard` / `backToTop` / `zhihuWide` 的硬编码特例，各模块自行处理专属旧配置迁移（`xueqiuWide` 并入旧 `scrollGuard`、`zhihuWide` 旧默认宽度 800→900、`backToTop` 校验 `btnPos`）；`hasLegacyConfigFields` 改为通用识别已移除模块命名空间；`validateModuleSpecs` 校验 `migrate` 必须为函数。
- **雪球共享常量抽离**：新增 `src/modules/xueqiu-common.js` 承载 `XQ_DENY_SEL` / `XQ_MUTATION_IGNORE_SEL` / `XQ_MUTATION_IGNORE_NODE_SEL`，聚合版与雪球专版构建清单都在两个雪球模块之前拼接，不再依赖模块文件声明顺序。
- **测试补强**：新增 `test/scheduler.test.js`（`everyTask` 注册去重与停表、`onBodyMutation` 单观察器 / filter 过滤 / 异常兜底 / 注销断开）；`test/modules.test.js` 增加配置迁移矩阵（v1 扁平 / v2 无 schema / 当前 schema / 幂等）、迁移钩子归属与非法 `migrate` 校验；浏览器冒烟 `test-ui-preferences.py` 增加面板保存越界数值夹取与提示断言（单测 48 项、浏览器冒烟 79 项）。
- **诊断目录归档**：`diagnostic/` 拆分为 `smoke/`（5 个自动化浏览器冒烟）、`live/`（真实站点 / 登录态 / webpool / 控制台手动诊断）、`archive/`（历史一次性排查脚本），新增 `diagnostic/README.md` 索引；更新 `run-browser-test.js`、移动后脚本的相对导入路径与使用说明，移除过时的「不进入 CI」描述。
- **文档拆分与自动生成**：README 精简为项目入口与安装/隐私/快速开发；新增 `docs/usage.md`、`docs/settings.md`、`docs/architecture.md`（mermaid 构建管线 / 生命周期 / 几何识别图）、`docs/development.md`、`docs/faq.md`；`CONTRIBUTING.md` 精简并指向开发指南。新增 `scripts/module-docs.js` 与 `scripts/gen-module-docs.js`，`docs/settings.md` 的模块总览与设置表由 `defineModule` 生成，`build.js` 断言文档与代码同步；新增 `npm run docs:gen` / `npm run docs:check`。
- **CI 与依赖维护**：GitHub Actions `checkout` / `setup-node` / `setup-python` 升级到 `v7`；CI 与 Release 增加 `docs:check` 步骤；新增 `.github/dependabot.yml`（npm 与 GitHub Actions 每周检查）。

## [2.25.0] - 2026-12-17

知乎新版问题页（`QuestionPage` 布局）适配：

- **回答区铺满内容宽度**：新版问题页将问题头部与回答区拆到多个仍沿用旧版心（约 694px）的定宽子区块，只拉宽 `.Question-mainColumn` 时会出现「问题头部变宽、回答区缩在左侧」。现将 `.QuestionPage > div:has(.Question-mainColumn)` 纳入外层容器，并让主栏内的 `QuestionHeader-*`、`QuestionAnswer-content`、`List`、`List-item`、`Card`、`ContentItem`、`RichContent`、`RichContent-inner` 与 `ListShortcut` 统一铺满主栏，回答内容与「查看全部回答」分隔线随配置宽度（默认 900px）一起居中。
- **新版问题页回答卡片**：卡片式分隔补充 `.Question-mainColumn .Card:has(.AnswerItem)`（含几何兜底主栏下的同类 `.Card`），每条回答同样成为独立的圆角细边框卡片。
- 侧栏隐藏补充 `.QuestionHeader-side`；新增新版问题页本地夹具浏览器冒烟（`G1–G3`，浏览器冒烟合计 78 项全部通过）。

## [2.24.1] - 2026-12-17

开发与发布质量门禁：

- **版本号单一来源**：`package.json` 的 `version` 成为唯一手写版本号，`build.js` 构建时把 `@version` 注入各产物头部，`src/header*.user.js` 不再手写版本；新增 `scripts/set-version.js`（`npm run version:set -- X.Y.Z`）同步 `package.json`、`package-lock.json` 与 README 徽章，写盘前校验 `CHANGELOG.md` 已有对应条目。
- **静态检查与格式化**：新增 ESLint 扁平配置（`eslint.config.js`，源码分片按 ES5 约束并自动收集跨分片共享声明，构建 / 脚本 / 测试按 Node 22 约束）、Prettier 配置（`.prettierrc.json` / `.prettierignore`）与 `.editorconfig`；新增 `npm run lint`、`npm run format`、`npm run format:check`。
- **CI 质量门禁**：`ci.yml` 与 `release.yml` 增加 lint 与格式检查，`ci.yml` 新增浏览器冒烟 job（Python + Playwright Chromium 运行全部本地夹具回归）；`package.json` 增加 `engines.node >= 22` 并提交 `package-lock.json`。

## [2.24.0] - 2026-12-17

按平台拆分为单平台专版（同时保留聚合版）：

- **构建目标拆分**：`build.js` 改为多目标清单（`TARGETS`），一次构建产出聚合版 `web-customizer.user.js` 与四个平台专版：`web-customizer-zhihu.user.js`（`zhihuWide`）、`web-customizer-xueqiu.user.js`（`xueqiuWide` + `xueqiuNav`）、`web-customizer-bilibili.user.js`（`biliRandom`）、`web-customizer-x.user.js`（`xSidebarHide`）。
- **独立元数据头部**：新增 `src/header-<平台>.user.js`，各专版有独立 `@name`（网页定制助手 · 平台）、`@namespace`（带平台后缀）、`@match`（仅平台域名）、`@description` 与指向自身产物的 `@downloadURL` / `@updateURL`；聚合版 `@name` 与更新地址不变，老用户继续自动更新。
- **专版范围与入口**：平台专版只打包框架核心与对应平台模块，不含全站回到顶部悬浮球；设置面板仍由 Tampermonkey 菜单「⚙️ 设置 / 管理黑名单」打开（专版不注册「回到顶部」菜单项）。
- **同页互斥**：所有变体共用宿主 id；`init` 在脚本加载时检测页面是否已存在宿主，若已有其它「网页定制助手」脚本（聚合版或平台专版）运行则整体让位（不初始化、不注册菜单），避免重复注入样式、面板与监听。
- **构建断言扩到全部产物**：每个目标分别校验元数据指向自身产物、模块清单与注册模块 id 一致、hosts 形态、语法、顶层声明重名、样式表 id 与模块声明自检；所有产物 `@version` 彼此一致并与 README 徽章 / CHANGELOG 首条一致；脚本名全局唯一。
- 单测新增平台专版产物验证（模块清单 / 声明合法性 / 独立配置读写）；README 增加专版安装表、适用范围与新增平台指引。
- **仓库治理与发布**：新增 `CONTRIBUTING.md`、`SECURITY.md`、`CODE_OF_CONDUCT.md`、Issue 表单（问题反馈 / 功能建议）与 PR 模板；新增 `release.yml`（推送 `v*` 标签后校验构建与单测、从 `CHANGELOG.md` 抽取当前版本说明并创建附带全部 `.user.js` 产物的 GitHub Release）与 `scripts/release-notes.js`；`package.json` 增加 `version` 并纳入构建版本一致性校验。
- **权限收敛**：知乎 / 雪球 / X 专版移除未使用的 `@grant unsafeWindow`（仅聚合版与 B站专版保留，用于接管 B 站播放器与读取 `__INITIAL_STATE__`）；README 新增「隐私与权限」说明。

## [2.23.2] - 2026-12-17

旧版遗留配置兼容补齐（旧功能仍存在的字段全部回收，不再丢弃）：

- **独立 `scrollGuard` 配置并入雪球优化**：`xueqiuWide` 新增防跳顶设置 `jumpGuard`（默认开启）、`minJump`（默认 1200px）、`quietMs`（默认 800ms）并在面板暴露；旧 `modules.scrollGuard` 的开关、黑名单、`minJump`、`quietMs` 加载时并入，已有新键优先；单独的 `scrollGuard` 配置在写回后移除。
- **旧黑名单回收**：旧版全局黑名单（v2 `globalBlacklist`、v1 顶层 `blacklist`）并入回到顶部模块黑名单；对站点专属模块，旧模块黑名单或全局黑名单与作用域域名有交集时关闭该模块（无按子域单独禁用的表达位）。
- **知乎默认宽度升级**：配置新增顶层 `schema`（当前 `2`）；无 `schema` 的旧配置中 `zhihuWide.contentWidth === 800` 按新默认升级为 `900`，升级后用户再设 800 保持不变。
- **旧键合并**：`wb_web_customizer_config_v1` 与 `wb_backtop_config_v1` 并存时按「独立键作底、主配置覆盖」合并，保留独立键独有的悬浮球位置等字段。
- **旧字段清理写回**：迁移 / 回收旧字段后写回 v2 键（带 `schema`，保留旧键），后续加载直接命中 v2；`btnPos` 非法坐标在归一化阶段即清理为 `null`。
- 单元测试增至 37 项（新增 `hostListHitsPatterns` 与上述迁移、schema 升级断言）。

## [2.23.1] - 2026-12-17

旧版配置读取兼容加固：

- **模块开关兼容 0/1**：`normalizeConfig` 与 `migrateLegacy` 的 `enabled`（含 v1 `features.*`）统一经 `parseBoolCompat` 解析，`0 / "0" / "false"` 视为关闭，`1 / "1" / "true"` 视为开启，缺失或其他值默认开启。
- **未声明设置控件的数字字段归一**：`defaults` 中为数字但无 `settings` 声明的字段（`showThreshold`）加载时同样解析为有限数字：旧版字符串数字保留，`null` 或非法值回退默认值。
- **`btnPos` 坐标校验**：新增 `sanitizeBallPos`，仅接受 `{ left, top }` 且可转为有限数字的坐标（兼容字符串数字）；旧配置缺字段或 `10px` 这类无法解析的坐标回退默认位置，避免 `NaNpx` 导致悬浮球定位失效。
- **JSON 字符串化配置**：`loadConfig` 读取当前键与旧版键时先尝试 `JSON.parse` 字符串值；损坏字符串按无配置回退默认，不再整份配置丢失。
- **迁移结果写回 v2**：旧版扁平配置（旧键，或 v2 键下的无 `modules` 结构）迁移后写回 `wb_web_customizer_config_v2`（旧键保留），后续加载直接命中 v2；v1 携带的 `theme` / `debug` 一并保留。
- 单元测试增至 31 项（新增 `parseBoolCompat`、`sanitizeBallPos`、开关 / 阈值归一、JSON 字符串配置与迁移写回断言）。

## [2.23.0] - 2026-12-17

配置迁移修正、构建期一致性校验、调试开关、样式拆分、主题与键盘焦点：

- **旧版迁移修正**：`migrateLegacy` 不再用 `o.showThreshold || 200`，阈值 `0`（始终显示悬浮球）与数字字符串 `"0"` 会保留为 `0`；缺省 / 空串 / 非法值才回退 `200`。
- **构建期一致性校验**（`build.js`）：顶层 `function` / `var` 声明跨分片查重；注入样式表 id 查重并与宿主 id 冲突检查；`@version` 与 README 版本徽章、CHANGELOG 首条版本三处一致；`diagnostic/_harness.py` 的 `DEFAULT_CONFIG` 解析后与各模块 `defaults` 逐字段一致（无漏字段 / 多字段 / 未注册模块）。任一漂移直接构建失败。
- **调试日志开关**：配置新增顶层 `debug`（默认 `false`）与面板底部「调试日志（Console 输出）」开关，随「保存」立即生效；`wbDebug(tag, msg, data)` 统一输出 `[网页定制助手][tag] ...` 到 `console.debug`，覆盖模块激活 / 停用、共享几何配对 / 复检撤销、B 站播放器 `next/prev` 接管与恢复、B 站路由监听、雪球防跳顶与导航定位、设置保存；关闭时完全静默。
- **样式拆分**：新增 `src/core/styles.js` 承载 Shadow DOM 全部 CSS 与主题判定，`ui.js` 的 `buildStyles` 只负责创建 `<style id="wb-customizer-shadow-style">` 注入，CSS 统一改用 `:host` CSS 变量。
- **界面主题**：配置新增顶层 `theme`（`auto` 默认 / `light` / `dark`）与面板「界面主题」下拉；`auto` 优先按页面 `body` / `html` 实际背景亮度判定（站点自带深色主题时面板跟随），无实色背景时回退系统 `prefers-color-scheme`；打开面板、保存配置或系统配色变化时即时刷新，手动 `light` / `dark` 可覆盖页面主题。
- **键盘焦点**：面板按钮、数字 / 下拉 / 文本框增加 `:focus-visible` 焦点轮廓；隐藏 checkbox 的开关通过滑块外圈高亮体现焦点。
- **元数据精简**：`@description` 收敛为一句概述，细节保留在 README。
- 单元测试增至 26 项（新增旧版迁移 `showThreshold=0`、`debug` / `theme` 归一用例）；新增 `diagnostic/test-ui-preferences.py` 浏览器冒烟（14 项断言：浅 / 深页面自动主题、手动主题覆盖、`:focus-visible` 轮廓、调试开关保存与生命周期 / 几何日志、关闭后静默），并接入 `npm run test:browser`。
- README / CHANGELOG / 扩展点文档与诊断底座默认配置同步。

## [2.22.0] - 2026-12-17

DOM 变更按相关性过滤，避免无关更新触发整轮样式与几何复算：

- **调度层过滤接口**：`onBodyMutation(fn, filter)` 支持传入过滤函数，只有返回 `true` 才派发给订阅者，不再先启动模块防抖定时器；`scheduler.js` 新增 `mutationRelevant(records, opts)` 与 `mutationRecordHasElement`，统一判定变更批次是否包含有效元素增删（自动忽略纯文本 / 注释节点、脚本样式标签、宿主自身，以及 `ignoreTargetSel` / `ignoreNodeSel` 命中区域；支持 `onlyInside` 只关注某元素内部、`force` 优先判定；忽略区域命中 body / html 时不生效，避免 `modal-open` 这类状态类误伤全页）。过滤函数异常时按「相关」派发，确保不漏布局更新。
- **知乎优化**：正文、操作栏、评论、弹窗、卡片及其内部的动态刷新（点赞 / 评论 / 评论展开 / 内嵌组件等）和新增回答卡片不再触发 500ms 防抖调度；左导航重建创作按钮、页面级布局容器变化仍正常派发并重新应用。
- **雪球优化**：主栏（已标记主栏与 `home__col--lf` / `stock__main` / `user__col--middle` / 用户主页主列）内部的信息流更新与正文 / 弹窗内容刷新不再触发调度；作用域容器脱离文档、页面级布局容器新增或替换仍正常派发。
- **雪球精简导航**：导航列已定位时只关心列内部的元素增删，信息流与页面其它区域更新全部跳过；导航列在列内新增入口、整体被替换（脱离文档）时仍会重新扫描并标记隐藏新入口。
- 新增 `diagnostic/test-mutation-filter.py` 浏览器冒烟（13 项断言：知乎正文 / 操作栏 / 评论 / 弹窗 / 文本 / 卡片增删被过滤、创作按钮重建与雪球导航入口/布局变化正常派发），并接入 `npm run test:browser`。
- README / 扩展点文档补充 `onBodyMutation` 过滤函数与 `mutationRelevant` 用法。

## [2.21.0] - 2026-12-17

模块启停生命周期（`activate` / `deactivate` / disposer）：

- **框架统一启停**：`defineModule` 新增 `activate` / `deactivate` 约定。`mount` 只构建 UI；`activate` 在模块于当前站点生效时启动定时任务、观察器与事件监听并应用状态，可返回清理函数；关闭开关、黑名单生效或 UI 重建时框架执行清理函数与 `deactivate`，随后才重新激活。`refresh` 仅对已激活模块调用，`onScroll` / `onResize` 也只派发给已激活模块。
- **共享调度器可注销**：`everyTask` / `onBodyMutation` 返回注销函数；任务清空时停掉共享定时器，订阅清空时断开 body 观察器；延迟调度（雪球 / 知乎 / 雪球导航的合并定时器）在停用时一并取消。
- **六个模块接入**：知乎优化、雪球优化（含防跳顶交互监听）、雪球精简导航、X 隐藏右侧栏、回到顶部悬浮球改为真正的启停与还原；B 站随机播放停用时恢复 `history.pushState` / `replaceState` 原方法与 `player.next` / `prev` 接管，移除注入按钮，播放器导航与连播兜底在未启用时回退原生逻辑。
- **UI 自愈调整**：宿主重建前先停用全部模块、重建后再统一激活；滚动时的 UI 自愈检查改到每帧最多一次并由框架负责，不再依赖回到顶部模块是否启用。
- 新增 `diagnostic/test-module-lifecycle.py` 浏览器冒烟（24 项断言：开关切换下定时器 / 观察器 / 样式 / 历史路由 / 播放器接管的撤销与恢复、共享资源不重复、UI 重建无泄漏）；`npm run test:browser` 顺序运行几何与生命周期两份冒烟。
- README / 扩展点文档同步生命周期约定。

## [2.20.1] - 2026-12-17

测试与回归：

- **新增共享几何识别浏览器冒烟脚本** `diagnostic/test-layout-geometry.py`：本地夹具覆盖知乎随机类名布局几何兜底（侧栏隐藏、宽度 900 居中、卡片样式、左导航隐藏 + 创作按钮右下角）、弹窗内两列布局不被误标、模块关闭完整还原、雪球 `skipPair` 豁免与布局翻转后的复检撤标，共 13 项断言。
- **新增 `npm run test:browser`**：`diagnostic/run-browser-test.js` 自动挑选取装有 playwright 的 Python 解释器运行冒烟脚本；脚本基于 `diagnostic/_harness.py`，不纳入 CI。
- 无用户脚本行为变更，仅同步版本号并重新构建产物。

## [2.20.0] - 2026-12-17

设置项控件类型与设置面板懒构建：

- **设置项支持 `boolean` / `select`**：`settings` 新增 `type` 字段（缺省为 `number`）。`boolean` 在面板渲染为开关并存储 `true / false`（加载时兼容旧版 `1 / 0`）；`select` 渲染为下拉框并按 `options` 校验；`number` 仍按 `min / max / step` 夹取。知乎优化的 `hideSideNav`、`cardStyle` 改为布尔开关，存量配置自动归一。
- **模块声明自检**：`util.js` 新增 `validateModuleSpecs`，检查模块 id 形态 / 重复、`settings.key` 必须在 `defaults` 中、设置项 label 与控件配置（数字 min/max/step、布尔默认值、下拉 options 及默认值）是否自洽；`build.js` 在隔离上下文中执行产物并运行该校验，不通过直接构建失败；新增 `test/modules.test.js` 对构建产物做同类回归。
- **设置面板懒构建**：页面加载只创建 Shadow 宿主、样式、Toast 与各模块 UI，设置面板推迟到首次打开时构建；宿主或内部节点被页面脚本清空后，已构建过的面板随 `ensureUI` 一起重建，若原本处于打开状态则自动恢复。
- 补充布尔 / 下拉校验与模块声明校验单元测试（共 24 项）；README 与扩展点示例同步更新。

## [2.19.1] - 2026-12-17

内部重构：抽取共享几何识别模块，并统一配置校验：

- **新增 `src/core/layout-geometry.js`**：把「主栏 + 侧栏」的页面级几何扫描、配对打标、标记复检和清理抽成 `wbLayoutGeometry(opts)`，雪球（`xueqiu-wide.js`）和知乎（`zhihu-wide.js`）共用同一套实现；站点差异通过属性前缀、`denySel`、`skipPair`、扫描深度等参数传入。两模块分别减少约 130 / 115 行重复代码，后续几何判定只改一处。
- **配置校验统一**：`util.js` 新增 `findSettingSpec` / `normalizeSettingValue`；`registry.js` 加载配置时按各模块 `settings` 声明的 `min / max` 自动夹取数值、非法输入回退默认值；`panel.js` 保存时复用同一函数，不再各自维护一套解析逻辑。
- 补充设置校验与查找的单元测试；README 项目结构收录 `layout-geometry.js`。

## [2.19.0] - 2026-12-17

知乎优化模块 `zhihuWide` 移除收起回答相关功能，回到「隐藏侧栏 / 自定义内容宽度 / 卡片式分隔 / 左导航隐藏 + 创作按钮右下角」：

- 移除默认收起长回答（`autoCollapse`）、左键两侧快捷收起回答/评论（`quickCollapse`）、双击两侧空白折叠回答（`dblclickFold`）三项设置与全部事件监听、DOM 标记及对应样式。
- 清理 `zhihuWide` 相关的收起/展开控件查找、回答卡片几何定位、折叠条样式和额外 CSS，页面不再注入任何与回答收起/折叠相关的行为。

## [2.18.1] - 2026-12-17

修复知乎问题页「双击两侧空白折叠回答 / 左键快捷收起 / 默认收起」在页面布局类名随机化后失效的问题：

- **改为几何定位，不再依赖布局类名**：两侧空白范围改由当前回答卡片的横向区间计算，不再查询 `.Question-main` / `.Question-mainColumn` / `.Question` 布局容器；回答节点按鼠标纵坐标直接在回答卡片矩形中匹配。
- **回答包装自动回溯**：回答外层不一定是 `.List-item` / `.AnswerCard`，找不到稳定包装类时向上回溯到单条回答的外层容器（遇到多条回答的列表或主列即停），避免折叠整列或只折内层。
- **回答节点兜底**：`.AnswerItem` 不存在时回退到 `.ContentItem`，收起按钮归属判断同步兼容，防止类名改版后找不到原生「收起 / 收起评论」控件。
- **双击与单击冲突处理**：双击的第二次 `click` 立即取消第一次单击排队的快捷收起；单击空白清除已有文字选区后的首次点击也能正常触发快捷收起；`zhFindCollapseControl` 兼容非 `button` 的 `[data-zop-retract-question]` 节点。

## [2.18.0] - 2026-12-17

知乎优化模块 `zhihuWide` 新增默认收起长回答与左键两侧快捷收起：

- **默认收起长回答**（`autoCollapse`，默认开启）：问题页主列中高度 ≥400px 且有原生「收起」按钮的回答，加载后自动点击原生收起；每条回答只处理一次，用户之后手动展开不会被反复收起；SPA 路由切换后重新计算。
- **左键两侧快捷收起回答/评论**（`quickCollapse`，默认开启）：左键单击主列左右空白处（含原有容器外侧余白），按点击纵向高度投影定位当前回答；点击落在评论区则点「收起评论」，否则收起当前回答。延迟 220ms 执行，与已有的双击折叠手势互不冲突；会过滤文字选区、拖拽、修饰键、点击交互元素及脚本自身 UI。
- 诊断底座与 README / 设置面板同步新增 `autoCollapse` / `quickCollapse` 开关。

## [2.17.0] - 2026-12-17

知乎优化模块 `zhihuWide` 新增双击侧边折叠回答（`dblclickFold`，默认开启）：

- **双击两侧空白折叠 / 展开**：问题页中双击正文主列（`.Question-mainColumn`）左右两侧的空白区域，按鼠标纵向位置匹配对应的回答容器（`.List-item` / `.AnswerCard` / `.Card`，`.AnswerItem` 兜底），将其折叠为一条虚线边框提示条「▸ 已折叠回答：作者 · 双击展开」。再次双击两侧空白，或直接双击折叠条，即可展开原回答。
- **不改动知乎原生内容**：折叠仅通过 `data-wb-zh-folded` 标记与 CSS 隐藏子节点，作者名从 `.AuthorInfo-name` 等节点读取后写入提示条；滚动、切换页面后不影响原数据。
- **防误触**：主列内部正文双击不处理（折叠条本身除外）；导航栏、链接、按钮、输入框、脚本悬浮 UI 等可交互元素上的双击忽略。
- 设置项「双击两侧折叠回答 (0=关闭，1=开启)」默认 `1`；关闭或模块停用时清除全部折叠标记并恢复回答。

## [2.16.0] - 2026-12-17

知乎优化模块 `zhihuWide` 默认值与卡片风格调整：

- **中间内容宽度默认 900px**：`contentWidth` 默认值由 `800` 调整为 `900`（仍可改为 0 = 自适应铺满或任意固定像素居中）。
- **卡片样式改为简约风**：去掉 `box-shadow` 与悬停阴影/边框变色动效；卡片仅保留 12px 圆角、1px 半透明细边框、12px 间距与 16px/18px 内边距，视觉更轻更干净。`cardStyle` 仍可设 0 关闭卡片分隔。

## [2.15.0] - 2026-12-17

知乎优化模块 `zhihuWide` 新增卡片式内容分隔（`cardStyle`，默认开启）：

- **每条回答 / 动态 / 搜索结果成为独立卡片**：`html[data-wb-zh-card="1"]` 下对 `.Topstory-mainColumn .TopstoryItem`、`.Question-mainColumn .List-item`、`.Profile-mainColumn .List-item`、`.ProfileMain .List-item`、`.SearchMain .SearchResult-Card` 施加 14px 圆角、1px 细边框、轻阴影、12px 底部间距与 18px/20px 内边距，不再上下连成一片。
- **悬停反馈**：鼠标悬停时阴影加深、边框带淡蓝色，不改变尺寸避免内容抖动。
- **可关闭**：设置项「卡片式分隔 (0=关闭，1=开启)」默认 `1`；关闭时移除标记恢复知乎原生连续列表；模块关闭或不适用站点同样还原。

## [2.14.0] - 2026-12-17

知乎优化模块 `zhihuWide` 调整左侧导航与右下角悬浮入口：

- **左侧导航改为默认永久隐藏**：去掉左缘悬停浮出方案（浮出时会展开成带文字的大导航，干扰阅读），`aside:has(nav)` 保持 `visibility:hidden` 永久隐藏，保留原生 `--sidenav-width` 占位避免顶栏与正文错位。
- **看山悬浮按钮隐藏，原「创作」按钮移到右下角**：隐藏 `.CornerButtons--kanshan` / `.CornerAnimayedFlex--kanshan` 等右下角看山入口；在隐藏的左导航里找到原生蓝色「＋ 创作」按钮（按文字 / `href` 含 `/creator` / `aria-label` 含「创作」打分定位），打标 `data-wb-zh-create` 后用 CSS 将其固定到右下角（24px 边距、圆角胶囊、阴影），父级 `visibility:hidden` 下以 `visibility:visible` 单独显示，点击仍走知乎原生逻辑与创作菜单。同时放开 `aside` / `div` / `nav` 的裁剪与层叠上下文，防止 fixed 被裁切。
- 设置项 `hideSideNav` 语义简化为 `1`（默认，永久隐藏 + 创作按钮右下角） / `0`（左导航常显）；关闭或面板改 0 时清除标记并恢复看山按钮。

## [2.13.0] - 2026-12-17

知乎优化模块 `zhihuWide` 调整默认布局并新增左侧导航隐藏：

- **中间内容宽度默认 800px**：`contentWidth` 默认值由 `0` 改为 `800`（仍可在面板改为 0 = 自适应铺满，或任意固定像素居中）。
- **左侧导航默认隐藏，左缘悬停浮出**：适配 2026-11 新 T 形布局的 `aside:has(nav)`；用 `visibility` 保留 `--sidenav-width` 原生占位，避免顶栏与正文错位。鼠标移到屏幕左边缘 18px 热区（或保留在导航矩形附近）时浮出完整原生导航，包括蓝色「＋」创作按钮；移开后 350ms 收起。点击导航后保留 1.5s，菜单 `aria-expanded="true"` 时持续保持，便于操作创作菜单。收起状态在屏幕左缘显示一条 4px 提示细条。
- **新增设置项 `hideSideNav`**：`1`（默认）隐藏 + 悬停唤出，`0` 保持左侧导航常显；诊断底座默认配置同步更新。

## [2.12.0] - 2026-12-17

新增「知乎优化」模块 `zhihuWide`（作用域 `zhihu.com`，含 `zhuanlan.zhihu.com`）：隐藏右侧栏，并可设置中间内容宽度（`contentWidth`，0 = 自适应铺满原页面容器，>0 = 固定像素并居中）。

- **覆盖页面与选择器**：首页 / 关注页（`.Topstory-mainColumn` + `.Topstory-sideColumn` / `.GlobalSideBar`）、问题页（`.Question-mainColumn` + `.Question-sideColumn`）、用户主页（`.Profile-mainColumn` + `.Profile-sideColumn`）、搜索页（`.SearchMain` + `.Search-sideColumn` / `.SearchSideBar`）、专栏页（`.Post-Main` / `.Post-RichTextContainer` + `.Post-Side` / `.Post-SideColumn` 等），并隐藏通用右侧栏标记 `[data-za-detail-view-path-module="RightSideBar"]`。
- **宽度实现**：固定像素时放开外层容器（`.Topstory-container` / `.Question-main` / `.Profile-main` / `.Search-container`）的宽度上限并居中主栏；`max-width:100%` 保证窄视口不横向溢出。自适应时保持原容器宽度，隐藏侧栏后主栏直接铺满。
- **几何兜底**：类名改版时在页面级布局层（body 往下 5 层、宽 ≥900px、高 ≥200px、子元素 ≤40）识别「左宽右窄且垂直并排」的两列并打标；弹窗 / 抽屉内部跳过，标记每 1s 复检、不满足几何特征自动撤销；滚动 / 触底加载期间暂停改写布局。
- **关闭还原**：模块关闭或不在知乎域名时撤下两张样式表与全部数据标记，页面恢复原状。
- 调度复用 `everyTask`（2s）+ `onBodyMutation`（500ms 防抖），仅在知乎域名注册；诊断底座 `DEFAULT_CONFIG` 同步加入 `zhihuWide`。

## [2.11.2] - 2026-12-12

- **合集头部「随机播放」按钮不再被标题挤成竖排**：B站合集头 `.header-top .left` 是可收缩 flex 项，合集标题一长（长标题 + 分集计数）会把注入的按钮压成竖排换行。按钮本身加 `white-space:nowrap; flex-shrink:0`（挤压由标题的省略号承担），注入位置优先选 `.header-top .right` 控件区（展开/收起按钮左边，不与标题抢宽度），旧版 DOM 无 `.right` 时回落标题区。已在真实合集页实测按钮单行横排，父容器为 `.right`。

## [2.11.1] - 2026-12-12

结构整理与防回归基建，对外行为不变（一处潜伏 bug 修复见下）：

- **B站模块拆分**：`bili-random.js`（900 行）按场景拆为 `bili-core.js`（按钮工厂、播放器 next/prev 接管、video ended 接管、页面注册与调度）+ `bili-pod.js`（合集/分P）+ `bili-list.js`（/list/ 列表页）+ `bili-space.js`（投稿页）。合集与列表两套几乎逐行重复的播放器接管合并为 `patchPlayerNav`，两个按钮工厂合并为 `createShuffleButton`；顺带删掉从未被读取的 `biliOriginalOrder`。
- **纯函数抽到 `src/core/util.js`** 并可被 Node 直接 require：域名匹配、黑名单归一、B站集数标识、雪球导航文字判定等。新增 `test/util.test.js`（`node --test`，12 组断言），当场抓到一个潜伏 bug：`.arpa` 后缀判断写成 `slice(-4) === ".arpa"`（4 个字符永远不等于 5 个字符的字符串），该后缀从未生效，已修正。
- **`build.js` 加断言**：分片存在、行尾归一、结尾换行、元数据在首行、模块 id 唯一、hosts 是合法域名、产物可编译。分片间靠隐式约定耦合的问题（如上一版 registry/ui 交界处的跨文件注释）现在会直接构建失败。
- **诊断脚本统一底座**：新增 `diagnostic/_harness.py`。此前 9 份 GM 打桩各自维护、写法不一（其中两份 `getValue` 恒返回默认值，等于永远读不到已保存配置，测出的行为和真实安装不同），浏览器启动也散落各处；统一后 `verify-xq-nav.py`（23 项）与 `verify-xq-fixes.py`（40 项）夹具回归通过。
- **站点判断统一走 `hostIs()`**：删掉三份手写的域名后缀判断（`slice(-11) === ".xueqiu.com"` 这类把域名长度硬编码的写法）。
- 清理：删除误提交的 `.tmp-test/`（9 个临时文件，约 900KB）并加入 `.gitignore`；CI 增加 `node --test` 步骤。

## [2.11.0] - 2026-12-12

运行时骨架与配置面的整理，对外行为不变：

- **统一调度器**（新增 `src/core/scheduler.js`）：此前 B 站 1s、雪球布局 2s、雪球导航 3s 各一个 `setInterval`，其中两个模块还各自 `new MutationObserver` 观察同一个 `body`。收敛为一个 500ms tick（任务按各自声明的周期到期才执行）与一个 body 观察器；`visibilitychange` 切后台时整体停摆、回前台补跑一轮；注册按函数去重，`ensureUI` 重建 UI 不会叠加任务。
- **生效判定缓存**：`isModuleEnabledHere` 会被滚动事件与周期任务反复调用（每模块每次一次），而本页结果只取决于配置与 hostname，改为按 hostname 缓存、`saveConfig` 时作废；面板改开关后当场生效。
- **雪球导航不再整页读 textContent**：原实现遍历全页每个 `a/button/span/div/…` 读整棵子树文本，三个锚点标签各来一遍。改为遍历文本节点（只读 ≤32 字的短文本），命中后向上最多 6 层收纳祖先；文字被拆成多个子节点（「我的」「消息」两个 span）时仍能识别，已加夹具覆盖。
- **找不到导航时退避**：未登录页面上没有个人导航，原先每 3 秒整页扫一次；现在连续未命中按 3→6→12→15s 退避，DOM 真有变化时最多 1s 重试一次。
- **合集重排改用 DocumentFragment**：逐条 `appendChild` 会让列表在整个重排过程中反复经历「少一条 → 多一条」的树变更（几百集的合集上明显），改成先攒进片段再整体挂载。
- **声明式设置项**：模块可用 `settings: [{ key, label, min, max, step }]` 声明数字设置，面板统一渲染；`renderSettings` 保留给非数字控件。
- **数值校验与反馈**：越界值夹到 `min/max` 并回填控件，非法 / 清空输入保留当前生效值（不再静默回落默认值），有修正时提示「已按允许范围修正 N 项设置」。雪球两个隐式阈值（中间栏 ≥300、版心 ≥400）改为常量并写进设置项标签，不再有「填了不生效」的暗规则。

## [2.10.1] - 2026-12-12

修掉六处会实际影响使用、或长期占用资源的问题：

- **滚动时的全站布局读取**：防跳顶守卫 `guardOnScroll` 原先先读 `documentElement.scrollHeight` 再判断模块是否生效。它挂在所有站点的滚动分发上，等于让每个网站每次滚动都为雪球模块强制布局一次，无限流页面上会和站点自身渲染抢主线程。生效判定改为第一道门。
- **`showThreshold` 无法设为 0**：`config.modules.backToTop.showThreshold || 200` 把 0 当成空值，填 0（滚动一点就出现）实际仍在 200px 才显示。改用显式数值判断。
- **设置面板硬编码了别的模块**：面板点击处理里写死 `act === "reset-ball"` 并直接改 `config.modules.backToTop`，与「模块互不干扰、加模块不改框架」冲突。新增声明式 `actions`：模块给出 `{ id, label, run }`，面板只负责渲染按钮与转发，重置逻辑回到 `backToTop` 模块内。
- **重建 UI 累积监听**：`ensureUI` 重建悬浮球时，`makeDraggable` 每次都往 `window` 加一个 `blur` 监听，长会话里会无上限累积，且每个都闭包持有已废弃的节点。改为全局只挂一次，指向当前元素的复位函数。
- **列表缓存只过期不淘汰**：`/list/` 全量列表按 UP 主分键缓存，12 小时 TTL 只表示「不再使用」，条目永不删除（单份最大约 50KB），攒够几十个会把 5MB 配额吃满。改为写入前按「过期 + 最多 10 份」淘汰，配额真满时退到只保留当前这份；读取时顺手清掉过期项。
- **扩展点文档失真**：`footer.user.js` 仍写「不在全局黑名单」，而全局黑名单早已不存在（只剩模块黑名单）；同时补上 `actions` 的用法。
- **行尾不统一**：此前 `xueqiu-wide.js` 等 6 个文件是 CRLF、其余是 LF，构建产物因此是混合行尾，Windows 与 CI 构建出的字节不一致（`git diff` 会抖）。新增 `.gitattributes`（`* text=auto eol=lf`）并归一全部文本文件；`build.js` 拼接时也逐文件把 CRLF 归一为 LF，产物只取决于内容、不取决于编辑器的换行设置。

## [2.10.0] - 2026-11-22

新增「雪球精简左侧导航」模块 `xueqiuNav`：摘掉登录后左侧导航里的「行情 / 基金 / 私募 / 我的资产 / 创作者中心」，只留首页、自选与我的消息分组。

- **不按类名写 CSS**：这批入口属于登录版左侧导航，类名是 CSS Module 的 hash（`UserNav_xxx__item_1a2b3` 这种），每次发版都会变；改为按「导航文字 + 几何位置」定位。
- **导航列定位**：以只在个人导航里出现的「我的消息 / 我的资产 / 创作者中心」为锚点，取这几处文字的最近公共祖先，再用「宽度 ≤360px、高度 ≥120px」校验。锚点少于两个或校验不过就整轮不动——宁可少摘，也不把整页容器当导航列拆掉。
- **行定位**：从命中文字往上取「文字仍等于该标签、高度仍 ≤64px」的最外层祖先，图标内联或带未读数 / 资产金额的入口都能整行隐藏。文字比较是前缀匹配 + 长度上限（多出的字数只容忍未读数、金额这类尾巴）。
- **顶部同名标签不受影响**：主内容列顶部的「自选 / 基金 / 私募」标签不在那条窄列里，列内定位天然把它们排除。
- **图标字形要洗掉**：雪球用私有区字形做图标，字形会混进 `textContent`，文本归一先剥掉非中英文数字字符，否则「\ue600 行情」永远匹配不上「行情」。
- 雪球是 SPA，换页后导航整体重渲染，由定时器（3s）+ MutationObserver（400ms 防抖）重新打标；模块关闭时标记与样式表一并撤下，入口原位恢复。
- 新增 `diagnostic/verify-xq-nav.py`（本地夹具，23 项）：五个入口隐藏、首页 / 自选 / 我的消息保留、顶部同名标签不误伤、关闭还原、重新启用再生效、导航整列重渲染后 1.5s 内补标、窄窗口仍生效、无个人导航的匿名页不做任何改动。`diagnostic/verify-xq-fixes.py` 回归 40/40 通过。

## [2.9.1] - 2026-11-01

个股 / 指数页（`/S/*`）右侧栏仍然存在：

- **第四套命名**：这页布局是 `.container-lg.clearfix` 里放浮动左导航（约 190px）+ `.stock__main`（640，浮动）+ `.stock__side`（280，浮动），整页没有任何 `col--` 类名，此前的精确规则（`home__col--rt` / `user__col--right` / `profiles__side`）一条都不匹配。
- **几何兜底在窄窗口直接失效**：扫描要求「从 body 往下每层 ≥900px」，实测窗口 888px（body 873）时第一个节点就被刷掉，`scope / side / main` 全为 0。
- 新增 `[data-wb-xq-scope] [class*="stock__side"]{display:none}`，并把 `stock__side` 加进作用域识别列表，隐藏改由类名规则保证，不再看视口宽度。
- 主栏拉宽用 `flow-root` 而不是 `float:none + width:auto`：主栏左侧压着浮动导航，后者会让正文滑到导航底下；BFC 盒子不与浮动重叠，会自动收窄成「导航右侧的剩余宽度」，也不必写死导航宽度。
- 个股主栏同样受「正文最大宽度」版心约束。
- 验证扩到 40 项，新增个股页场景（视口 888）：侧栏隐藏、容器建立作用域、主栏左边界正好等于导航右边界、主栏拉宽到 960、左侧导航未被误隐藏。

## [2.9.0] - 2026-11-01

B 站「UP主的全部视频」列表新增随机播放（此前只有合集/分 P 能打乱）：

- **视频列表播放页（`www.bilibili.com/list/<mid>`）**：右侧播放列表面板头部只提供「顺序播放 / 倒序」两态，没有随机。现在在顺序播放图标右侧（即该行留白处）注入「随机播放」，点一下把整个列表打乱，当前集置顶，播完按新顺序连播；按钮转为「随机中」高亮态，再点一次关闭、恢复 B 站原生顺序连播。
- **数据来源是 `medialist/resource/list` 接口**：cursor（`nextOffset`）翻页，单页上限 40 条（`ps=50` 起接口直接 -400），1900 条的 UP 主约 49 次请求。读取期间 toast 显示进度（`正在读取列表 320/1930…`），结果按 mid 存 `localStorage` 缓存 12 小时，同一 UP 主二次点击立即生效。请求失败重试两次，仍失败则用已读到的部分继续，不把用户卡住。
- **连播接管**：列表页切换视频没有可用的免刷新接口（`player.reload({bvid})` 单独传 bvid 无效，页面不认；本页原生切集走的是带 `aid/cid/playlistId` 的完整参数），因此按打乱顺序整页跳转 `?bvid=<目标>`，oid 交给页面自己解析。接管点在 `video` 的 `ended` 捕获阶段（先于页面自身的「顺序播下一集」），同时包一层 `player.next/prev`，让播放器「上一集 / 下一集」按键也走随机顺序。
- **当前集识别以面板 active 标记为准**（`.siglep-active` → `data-key`），URL 的 bvid 只作兜底：B 站就地切集时不改地址栏，只看 URL 会认错当前集。
- **UP 主投稿页（`space.bilibili.com/<mid>/upload/video`）**：「播放全部」右侧同类按钮，随机取当前页一张卡片，带 `#wb-shuffle` 跳到列表页，由列表页读取 hash 自动开启随机（当前集即随机起点）后清掉 hash。模块作用域相应扩到 `space.bilibili.com`。
- 新增 `diagnostic/test-bili-list-shuffle.py`（注入产物 → 点按钮 → 断言 1930 条顺序写入 → 触发 ended 断言跳到打乱后的下一集）与 `diagnostic/test-bili-space-shuffle.py`（投稿页按钮位置与跳转），线上实测通过。

## [2.8.5] - 2026-11-01

修复隐藏右栏后正文被拉得过宽、贴到屏幕两侧：

- **原因是拉宽规则写死了 `max-width:none`**：主栏只要一被放开就无上限撑满容器，而用户主页的容器是流式宽度（占满视口），于是正文从屏幕左沿排到右沿，行长过长。
- 新增模块设置「正文最大宽度」（`maxWidth`，默认 1000px，0 表示不限制），拉宽后的主栏按该宽度约束并水平居中——多出来的空间留白，不再排满整屏。1000px 接近雪球自身的版心宽度，比隐藏侧栏前的 680px 宽，又不会把一行文字拉到难以阅读。
- `max-width` 与居中统一由 `wb-xq-wide-dyn` 生成，静态规则不再写死：改设置即可生效，无需等下一次扫描。
- 该上限同时作用于几何兜底标记的主栏（`data-wb-xq-main`）与用户主页按类名放开的主栏，两条拉宽路径行为一致。
- 验证扩到 35 项，新增流体容器场景（视口 2000、容器宽度 100%）：正文被限制在 1000px 且水平居中、侧栏仍隐藏。

## [2.8.4] - 2026-10-31

修复用户主页（`/u/xxx`）滚动时右侧栏偶尔闪出：

- **用户主页是第三套命名**：整页没有任何 `col--` 类名，布局是 `.profiles__main__container`（960 宽）里放主内容列 + `.profiles__side`（280 固定宽）。此前的精确规则（`home__col--rt` / `user__col--right`）全落空，这一页的右栏从头到尾只靠几何兜底撑着，兜底标记一被撤销就露出来。
- **几何兜底在窄视口直接失效**：扫描要求「从 body 往下每层宽度 ≥900px」，用户开着 DevTools（body 873px）时第一个节点就被刷掉，整条链路断掉——这是右栏露出来时 `scope` / `side` / `done` 全为 0 的原因。
- 新增 `[data-wb-xq-scope] [class*="profiles__side"]{display:none}`，并把 `profiles__side` 加进作用域识别列表；隐藏从此由类名规则保证，不再依赖几何判定。
- 侧栏被 CSS 隐藏后宽为 0，几何兜底测不到它、也就不会拉宽主栏，因此补一条 CSS 拉宽：`[data-wb-xq-scope][class*="profiles__main__container"] > div:not([class*="profiles__side"])`。
- **重渲染不再闪**：站点换掉整个布局容器时 `data-wb-xq-scope` 会一起消失，类名规则瞬间失效。现在记下容器引用，用 `isConnected`（O(1)）在 MutationObserver 回调里同步补标记，不再等 500ms 防抖。
- `diagnostic/verify-xq-fixes.py` 扩到 32 项，新增用户主页场景（窄视口 860 下隐藏、scope 建立、主栏拉宽、容器被替换后 250ms 内自愈）。

## [2.8.3] - 2026-10-31

修复帖子详情页右侧栏（热门话题 / 热股榜）仍显示：

- **根因是被自己的「正文保护」误伤**：2.8.1 给扫描加了「跳过 class 含 article 的容器」，而雪球详情页的页面级布局容器正叫 `article_out_container`（`article__page > article_out_container > 主内容列 + home__col--rt`，线上实测）。作用域因此永远建不起来，`home__col--rt` 规则在详情页完全不生效。现只拦 `<article>` 标签与弹窗 / 抽屉 / 浮层类名；正文内的两列卡片改由「容器宽度 ≥900px + 扫描深度 ≤5 层」两道闸拦住。
- **被标记的列自身也要过拦截**：线上首页把登录弹窗 `newLogin_modal__login` 当作「右侧窄列」标记成 `data-wb-xq-side`（`display:none`），会导致登录框打不开。现在侧栏与主栏都要先过 `closest(XQ_DENY_SEL)`。
- 新增 `diagnostic/live-check-xq.py`：把构建产物注入线上页面，断言右栏隐藏、无误标记、无脚本异常。帖子详情页（`/5124430882/414827075`）与首页实测通过。

## [2.8.2] - 2026-10-31

修复登录版首页右侧栏（热门话题 / 热股榜）不隐藏：

- **登录版首页从未处理过右栏**：匿名首页是 `home__col--lf/rt` 一套 CSS Module，登录版首页是另一套 `user__col--left`（左下导航）/ `user__col--middle`（信息流）/ `user__col--right`（热门话题）。此前只对 `home__col--rt` 写了隐藏规则，而精确选择器一旦命中（`user__col--middle` 存在即命中）就跳过几何兜底，登录版右栏因此一直没被处理。现补上 `user__col--right` / `user__col--rt` 的隐藏规则。
- **精确规则命中后仍跑几何兜底**：类名换版时精确规则会静默失效，兜底是唯一保险。扫描已按布局层剪枝，一轮只有个位数次布局读取，2~4s 一次可忽略。
- **作用域容器向上查找**：原先只认列的 `parentElement` 是布局容器，而右栏外面常还套一层窄容器（`container > aside > col`，aside 仅 300px 宽），判定失败会导致规则永不生效。现在从列向上最多 4 层找宽度 ≥900px 的容器，命中后规则只在该子树内生效。
- **容器宽度判据改为绝对 900px**：雪球容器居中且有 `max-width`，1920 宽屏上 1120px 的容器只占视口 58%，按「≥60% 视口」卡会整页识别不到。
- 验证脚本补充登录版首页、右栏外套窄容器、1920 宽屏三组场景（共 27 项）。

## [2.8.1] - 2026-10-31

雪球优化的兼容性修复，按成因从「行为不符预期」到「性能抖动」逐条处理：

- **关闭模块真正还原**：原先只清 `data-*` 标记，注入的 `wb-xq-wide-style` / `wb-xq-wide-dyn` 永久留在 `head`，关掉开关后右栏仍被隐藏、正文仍被拉宽，只能刷新页面。现在关闭时两张样式表一并撤下并复位注入标志，重新启用可再次注入；模块关闭期间定时器整体跳过，不再每 2s 做一次全页标记清理。
- **类名规则加容器限定**：`[class*="home__col--rt"]`、`[class*="user__col--middle"]` 等规则不再对全文档生效，改为挂在 `data-wb-xq-scope` 容器下；容器须先通过 `xqScopeOk` 校验（宽度占视口一半以上、有正常高度、不在正文/弹窗内部），同一套组件类被复用到弹窗、卡片里时不再被整块隐藏。
- **复检不再被早退跳过**：原先匹配到精确选择器就 `return`，位置在 `xqRevalidateMarks()` 之前，SPA 从启发式页面切到带精确类名的页面后旧标记永不复检。现在复检与扫描用两套节流：复检很便宜、固定 1s 一次（布局被站点翻转后能尽快撤销标记），扫描仍是 2s / 4s 降频，精确规则覆盖时只复检不扫描。
- **启发式不再误伤正文**：扫描跳过 `article` / `[role=dialog]` / modal / drawer / popup 内部的容器（正文里「左文右图」「正文 + 侧卡」的几何特征与主栏 + 侧栏完全一致，原先会隐藏真实内容），并跳过 `position:fixed` 的浮层。
- **防跳顶增加塌陷判据**：除「一次下坠 >1200px 且落到顶部 60px 内」外，还要求文档高度同时塌陷了下坠距离的一半以上。拖动滚动条回到顶部、触屏惯性回弹的位置变化同样是一次归零，但文档高度不变，原先会被误判成站点跳顶而强行弹回原位。
- **扫描开销**：由「整页 `div,main,section` 全量遍历」改为只走布局层（body 往下 5 层、每层要求宽度接近视口、直接子元素超过 40 个即视为列表不再深入、命中后不再深入子树）。600 条信息流、无可识别侧栏的页面上，单轮 `getBoundingClientRect` 由 4204 次降到 10 次。MutationObserver 调度由 300ms 提到 500ms 并放到下一帧执行。
- **单链包装层不再中断扫描**：原先要求「子元素 ≥2 个」才继续向下，`body > #app > .wrap > .layout` 这类单子元素包装会让扫描整条断掉，个股页等非首页布局因此识别不到。
- **响应式断点下 `flow-root` 不再残留**：主栏的 `display:flow-root` 原本按打标那一刻的 `display` 决定且永不复核，窗口缩放跨过断点后站点改成 flex 时会被覆盖。现在窗口 resize / 配置刷新后重新判定标记，`block` 类主栏降级为普通标记。
- 新增 `diagnostic/verify-xq-fixes.py`（无头 Chromium 场景验证：首页隐藏/关闭还原/正文误伤/兜底识别/布局翻转自愈/断点降级/防跳顶误判与还原）与 `diagnostic/perf-compare-xq.py`（新旧版本布局读取次数对比）。

## [2.8.0] - 2026-10-19

- 设置面板界面与交互重做：模块区块改为卡片式（图标徽章 + 名称 + 状态标签 + iOS 式开关），面板头部显示当前网站徽章，底部新增未保存状态提示（任意控件改动即亮起，保存 / 重开复位），数字输入框与按钮统一样式并适配明暗主题。

## [2.7.0] - 2026-10-19

- 仓库结构调整：脚本源码按 `core`（注册表 / 配置 / UI / 面板 / 初始化）与 `modules`（五个功能模块各一文件）拆分至 `src/`，新增 `build.js` 将其按固定顺序拼接为产物 `web-customizer.user.js`；安装、自动更新与配置存储不受影响。CI 新增构建一致性校验（重新构建后 `git diff --exit-code`）。
- 新增模块作用域声明 `hosts`：`biliRandom`（www.bilibili.com）、`xSidebarHide`（x.com / twitter.com）声明后由框架统一判定，当前域名不在作用域内时休眠，状态标签显示「非适用站点」。
- 配置面精简：站点专属模块不再暴露模块黑名单（唯一有意义的条目就是作用域自身，等价于模块开关），面板区块改为「仅适用于：…」提示；「防页面自动跳顶」并入雪球模块——随 `xueqiuWide` 开关在雪球域名生效（触发阈值固定 1200px / 800ms），不再单独暴露开关、黑名单与设置；移除全局黑名单——面板总闸区块、判定链与存储字段全部删除，历史配置自动迁移丢弃。面板现为四个模块区块，仅回到顶部保留模块黑名单。

## [2.6.0] - 2026-10-17

- 新增「防页面自动跳顶」模块 `scrollGuard`：站点重渲染导致文档高度塌陷、浏览器把 `scrollTop` 夹回 0 时，自动把滚动位置还原。实测雪球用户主页（`/u/<id>`）滑到底部会 `5031 → 0` 且全程无任何滚动 API 调用，属站点自身行为，脚本侧只能事后补位。
  - 触发条件：单次滚动位置下坠超过 `minJump`（默认 1200px）且落到顶部 60px 内，且不是自己发起的回顶、最近 `quietMs`（默认 800ms）内无点击 / 按键、地址未变、页面可见。
  - 还原最多重试约 1.2s：塌陷期间文档高度可能为 0，一次性 `scrollTo` 会被夹住，需等内容恢复后补位；首次命中弹一次 toast。
  - `scrollToTop()`（悬浮球 / 菜单）会写入 `guardSelfAt`，防跳顶模块据此放行，两者不会互相打架。
- 雪球布局识别降频：上一轮全量扫描未命中时把启发式扫描从 2s 放宽到 4s，命中时 2s——用户主页、个股页这类无侧栏页面不再每 2s 做一次整页布局读取。
- 新增 `diagnostic/` 复现工具：`scroll-jump-trace.js`（浏览器控制台抓跳顶调用栈）、`xq-bottom-scroll-repro.py` / `repro-with-userscript.py` / `xq-layout-probe.py` / `test-scroll-guard.py`（在 webpool 容器内用隐形 Chromium 复现与验证）。

## [2.5.1] - 2026-10-17

- 修复信息流页面滑到底部时页面跳回顶部、无法翻页的问题。三处诱因同时堵死：
  - 悬浮球把「任意一次抬起」当成点击：`pointerup` 只校验 `dragging`，指针捕获丢失、在窗口外松开、或多指交叉时 `dragging` 会一直挂着，之后页面上任何一次抬手都可能落进「点击 → 回到顶部」。现在点击判定要求同一次按下的同一 `pointerId` 抬起、位移 < 5px、按住 < 600ms，且按下与抬起之间页面没有滚动过（`scrollSeq` 计数），并在 `lostpointercapture` / `pointercancel` / 窗口失焦时强制复位、显式释放捕获。
  - 悬浮球的按下/抬起/右键不再冒泡给页面：阴影树事件会重定向后冒到 `document`，站点挂在整个文档上的手势与「点击空白处」逻辑会把操作悬浮球当成一次页面交互，现全部 `stopPropagation`。
  - 宿主节点重建改为「原地重建内部内容」：原先滚动时若检测到节点被页面脚本破坏，会把 `#wb-customizer-shadow-host` 从文档摘下再插回，信息流底部（站点自带滚动监听/滚动锚定）会跟着抖；同时给宿主加上 `overflow-anchor:none`。
- 雪球布局改写不再干扰滚动：用户滚动中（< 500ms）跳过启发式扫描与标记复检，动态宽度样式表内容未变时不再重写——避免触底加载瞬间整页重排把滚动位置带偏。
- 新增 `diagnostic/scroll-jump-trace.js`：控制台粘贴后可捕获 `window.scrollTo` / `scrollTo` / `scrollBy` / `scrollTop` 赋值 / `scrollIntoView` / `location.hash` 的调用栈，用于定位「谁把页面滚回了顶部」。

## [2.5.0] - 2026-10-17

- 新增「X（推特）隐藏右侧栏」模块 `xSidebarHide`：在 x.com / twitter.com 上以纯 CSS 隐藏 `[data-testid="sidebarColumn"]`（搜索框、订阅 Premium 推广、有什么新鲜事、推荐关注等），只保留左侧导航与中间时间线。样式表一次注入（`wb-x-sidebar-style`），不挂定时器、不做 DOM 扫描，SPA 切换页面持续生效；模块关闭或黑名单生效时移除样式表还原。
- 面板新增该模块专属设置「主栏宽度」（`defaults.mainWidth`，0 = 保持 X 默认 600px），用于隐藏侧栏后按需拉宽正文；覆盖同时给出 `width` / `max-width` / `flex`（`1 1 Npx`），否则由 `flex-basis` 定宽的列布局会忽略 `width` 而保持原宽。

## [2.4.3] - 2026-10-17

- 修复个股页正文上方出现大片空白（行情区、图表被推到左侧导航下方）：浮动主栏 `float:none` 后丢失 BFC，内部 `clearfix` 的 `clear:both` 连外层 1380px 高的导航浮动一起清除。现对 `display:block` 的主栏追加 `display:flow-root`（`data-wb-xq-main="block"`）重建 BFC 隔离，flex/grid 主栏保持原样；本地以真实 DOM + CSS 实测，标记后标题/行情/图表纵向位置与未标记时完全一致。

## [2.4.2] - 2026-10-17

- 「雪球隐藏右侧栏」新增标记复检自愈（`xqRevalidateMarks()`）：每轮扫描对已标记容器按打标时的同一套几何特征复检，不通过即清除标记。修复 SPA 路由切换复用 DOM 节点或页面加载中间态导致原「侧栏」变成正文、却被 `data-wb-xq-side` 永久 `display:none` 隐藏（个股页整块正文消失）的问题。

## [2.4.1] - 2026-10-10

- 新增本机/内网地址判定 `isLocalAddress()`：localhost、127.x、::1、10.x、172.16-31.x、192.168.x、169.254.x、0.x、`*.local` / `*.lan` / `*.home` / `*.arpa` 与 `file:` 页面下所有模块功能一律禁用，设置面板仍可打开。
- 站点隔离：B 站定时器与路由钩子只在 bilibili 域名启动，雪球定时器与 MutationObserver 只在雪球域名启动，回顶球保持全站。
- 性能：精确选择器命中时跳过启发式全量扫描；`closest` 替代逐容器 `querySelector`；后台标签页（`document.hidden`）跳过扫描。

## [2.4.0] - 2026-10-10

- 「雪球隐藏右侧栏」新增面板设置「中间栏宽度」（`defaults.middleWidth`，0 = 自动拉满）。
- 面板的设置读写扩展为通用 `[data-mod-setting][data-setting-key]`，其他模块可直接复用；动态样式写入 `wb-xq-wide-dyn`。

## [2.3.3] - 2026-10-10

- 登录版首页中间栏（`[class*=user__col--middle]`）拉宽，其直接子级 div 解除 `max-width`。
- 隐藏右下角 AI 提问悬浮组件 `.seekball-container`。

## [2.3.2] - 2026-10-10

- 修复 `isXueqiuHost()` 的域名后缀长度判断（`.xueqiu.com` 为 11 字符）导致 www.xueqiu.com 上模块不生效。

## [2.3.1] - 2026-10-10

- 新增「雪球隐藏右侧栏并拉宽正文」模块 `xueqiuWide`：精确选择器（首页/时间线两栏容器 `AnonymousHome_container`，主栏 `home__col--lf*`、右栏 `home__col--rt*`，以 `[class*=]` 包含匹配免疫构建 hash 变化）+ 运行时几何识别兜底（主栏 + 右侧 200~520px 且不足容器 40% 的兄弟列，不限 flex/grid/float/block）；定时器 + MutationObserver 双驱动，模块关闭或黑名单生效时清除标记还原。

## [2.2.1] - 2026-10-07

- 首次发布：模块化架构（`defineModule` 注册表 + `config.modules.<id>` 命名空间 + 全局/模块两层黑名单 + 面板区块自动生成）、「回到顶部」悬浮球（可拖拽、滚动进度环）、「B站合集随机播放」（当前视频置顶、SPA 免刷新连播、顺序跨刷新续播、每 10 集整页换血）。
