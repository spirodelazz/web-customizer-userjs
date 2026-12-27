# 诊断与回归脚本

本目录存放开发期验证、真实页面巡检与历史排查脚本，按维护状态分成三组：

| 目录 | 用途 | 是否纳入 `npm run test:browser` / CI |
| --- | --- | --- |
| [`smoke/`](smoke/) | 基于本地夹具与真实 DOM 快照的无头浏览器冒烟回归，改代码后必须跑；默认 Chromium，可用 `WB_SMOKE_BROWSER=firefox` / `webkit` 切换内核 | 是（CI 的 `Browser smoke tests` job 依次在 Chromium / Firefox / WebKit 下执行全部 10 个脚本） |
| [`live/`](live/) | 需要真实站点 / 登录态 / webpool 容器 / 人工操作的手动诊断 | 否 |
| [`archive/`](archive/) | 已结束问题的一次性排查脚本，仅作留档 | 否 |

公共底座：

- `_harness.py`：统一 GM_* 打桩（`GM_STUBS`，配置存放在 `window.__store`）、浏览器启动（`launch`，依次尝试本机 Chrome / Edge / Playwright 自带 Chromium）、按域名选择脚本（`script_path_for_host` / `inject_userscript`）与首次安装默认配置（`DEFAULT_CONFIG`，由 `build.js` 校验与模块 `defaults` 一致）。
- `run-browser-test.js`：挑选装有 playwright 的 Python 解释器（Windows 优先 `py -3.12`），依次运行 `smoke/` 下固定清单。

## smoke/

| 文件 | 覆盖内容 | 断言数 |
| --- | --- | --- |
| `test-layout-geometry.py` | 共享几何识别（知乎 / 雪球随机类名兜底）、弹窗不误伤（含左导航仅标记驱动）、skipPair 豁免、布局翻转复检、模块关闭还原、新版知乎问题页回答区铺满与卡片样式、写回答编辑器门户收进版心并与问题头部 / 回答列对齐、用户主页吸顶头部按钮不换行 / 窄视口自适应、同页 Tab 切换回到顶部、窄视口顶栏导航与 Logo 不重合、按页宽度覆盖 / 卡片分项开关 / 阅读排版、问题页默认收起与双击收起、推荐页默认收起与两侧空白快捷收起、站点路径级排除 | 71 |
| `test-module-lifecycle.py` | 模块 activate / deactivate / disposer：开关切换时定时器、body 观察器、history 路由、播放器接管与样式真正撤销或恢复（含雪球单模块统一激活 / 还原、精简导航子开关、通用回到顶部独立生命周期） | 27 |
| `test-mutation-filter.py` | `mutationRelevant` 相关性与忽略区域过滤：无关区域变更不触发调度，布局 / 导航 / 创作按钮变更仍派发 | 13 |
| `test-ui-preferences.py` | 主题 auto / light / dark、`:focus-visible` 焦点轮廓、调试日志开关、面板保存越界数值修正与提示、单脚本面板筛选 / 折叠 / 搜索、通用回到顶部黑名单、配置导入大小 / 结构校验与 Esc 关闭 | 33 |
| `test-platform-scripts.py` | 通用回到顶部与五个平台脚本独立初始化、只注册设置菜单、面板只含对应模块、平台效果生效（含抖音默认隐藏整个左侧导航并释放顶栏偏移、右侧面板隐藏 AI 标签（图标 / 文案 / 延迟渲染）、合集视频隐藏「相关推荐」标签而普通面板保留、关闭整栏隐藏后左侧入口独立开关、推广入口隐藏与延迟渲染重扫、视频页清爽模式隐藏纯推荐右侧栏并保留含合集面板的列、右侧合集工具条 body 固定悬浮层贴在标题下方并留白 / 默认定位当前播放条目 / 「当前」按钮定位 / 关键词搜索过滤与命中计数 / 无匹配提示 / 清空恢复 / 回到合集顶部、无 `aweme-mix` 标记面板兜底、无视频链接条目按背景缩略图与「第N集」文本识别、站点拦截鼠标与键盘事件时输入框仍可聚焦输入过滤、搜索自动分批加载完整合集后匹配未在首屏展示的剧集、滚动到底触发懒加载且忽略时长 / 点赞数避免误匹配、进入合集后台静默预加载完整列表且不改变滚动位置与焦点、多批慢加载按钮隐藏时仍全量加载并命中末集、慢速多批（650ms / 批）与跨容器「更新至第 N 集」总数识别、加载按钮无响应时有限次重试后退出且不被无关 DOM 变动重启、接口目录全量搜索（DOM 仅 3 集且按钮无效时检索 60 集 / 结果面板对齐 / Enter 高亮 / 顶部与清空恢复 / 点击未渲染剧集走 SPA 原地切换 `/video/<id>`（`pushState` + `popstate`，不刷新页面）/ 自动点击「加载更多」分批加载未渲染剧集后走原生链接原地切换且不刷新页面 / 弹层无法定位时原地更新 `modal_id` 并派发 `popstate`、不跳转独立 `/video` 页面 / 接口瞬态失败自动重试后恢复搜索 / 无 `aweme-mix` 弹层合集点击走原生剧集链接并保持弹层 / 弹层虚拟合集滚动渲染目标条目后点击原生链接 / 弹层虚拟合集首条变化时搜索输入不被误清空 / 弹层无链接 `<li>` 合集向上滚动分批加载并点击条目且保持弹层 / 切集成功后清空搜索框并隐藏结果面板恢复原生列表 / 弹层合集独立滚动容器内工具条留白不随 `scrollTop` 叠加 / `series` 为空回退 `mix` 接口）、关闭预加载后仅搜索按需加载、输入法组合输入不误触发、中文数字 / 全角数字归一、条目标题使用 h3 时工具条仍浮在列表顶部且不进入列表 DOM、容器全屏 / 视频全屏 / 退出全屏工具条挂载切换、关闭合集工具与相关推荐隐藏后还原、子域名生效、模块关闭还原；B 站视频页隐藏右侧栏、标题 / UP 主行与视频区同宽并扩宽视频、默认宽度按视口 77% 居中、进入页面自动滚动到视频区顶部；新版 X 无 `data-testid` 布局隐藏侧栏与导航入口、72px 图标窄栏与 720 主栏整体居中、自定义主栏宽度、折叠 / 隐藏入口开关）、通用回到顶部与平台脚本独立宿主同页共存、通用诊断快照 `__wbDiag`、无异常 | 79 |
| `test-zhihu-filter.py` | 知乎页面净化与内容过滤：展开问题描述只点击一次、未登录弹窗移除与已登录不误伤、搜索净化与占位隐藏、高亮链接还原、站外直链解码与 `rel` 补齐、屏蔽用户 / 关键词 / 视频 / 文章 / 想法 / 盐选、关注页动态与热榜非问题条目、搜索推广卡片、评论关键词折叠与点击显示、列表面板设置保存 / 清空、停用模块还原原始属性、搜索页自动收起与两侧快捷收起、信息类型标签 / 问题作者与时间 / 完整发布时间 / 一键收起与悬浮评论关闭、关闭增强开关还原、无异常 | 21 |
| `test-xueqiu-offset.py` | 雪球登录版内容容器负边距导致整体右偏的修复验证 | 6 |
| `test-xueqiu.py` | 雪球专项：各页面类型版心宽度与按页覆盖、左侧导航分项开关与锚点改名兜底、阅读字号 / 行高、防跳顶（普通点击不抑制 / 回顶控件静默 / 非零落点部分回退 / 滚轮取消还原） | 14 |
| `test-dom-snapshots.py` | 真实页面脱敏快照回归（`diagnostic/snapshots/*.json`）：注入平台专版脚本后校验个人主页头部 / 吸顶按钮、关注页导航不压 Logo、问题主列宽度、雪球侧栏隐藏与导航精简、B 站随机按钮、X 右侧栏隐藏与新版主栏宽度、抖音合集工具条固定层贴合标题 / 清爽模式保留合集栏 / 当前播放集定位；无快照时自动跳过 | 按快照动态（每个快照 3–5 项） |
| `test-visual-baselines.py` | 视觉几何基线：对 8 份真实快照采样关键元素矩形 / 可见性，与 `diagnostic/snapshots/visual-baseline.json` 按容差比对；`WB_UPDATE_VISUAL=1` 可更新基线 | 8（每个快照 1 项） |

运行方式（需要 Python 3 + `pip install playwright`，本机有 Chrome / Edge 时优先复用，否则用 Playwright 自带 Chromium）：

```bash
npm run test:browser
WB_SMOKE_BROWSER=firefox npm run test:browser   # 指定 Firefox
WB_SMOKE_BROWSER=webkit npm run test:browser    # 指定 WebKit
```

### 真实 DOM 快照夹具

1. **先临时停用本用户脚本**（Tampermonkey 关闭本脚本，或使用已登录的无痕窗口），避免快照混入脚本自身注入的样式与改动。
2. 在**已登录**浏览器打开目标页面（如知乎个人主页 `/people/...`、关注页 `/follow`、问题页 `/question/...`；雪球首页 / 个股页；B 站分P页；X 时间线；抖音视频页 `/video/...`），等待页面渲染稳定；需要吸顶状态时先滚动到目标位置。
3. F12 → Console 粘贴 `live/capture-dom-snapshot.js` 全文回车，浏览器会下载 `snapshot-<kind>.json`。
4. 把下载文件移动或重命名到 `diagnostic/snapshots/`（如 `zhihu-profile.json`、`zhihu-follow.json`），再重新启用脚本。
5. 运行 `npm run test:browser`，`test-dom-snapshots.py` 会离线加载快照并校验真实结构下的脚本行为。

快照采集时已做脱敏：移除脚本 / 外链 / 图片真实地址 / `data-*`（仅保留 `data-testid` / `data-key` / `data-bvid`），`href` 仅保留同源站内路径（去掉域名与查询参数 / hash）；文本除已知 UI 标签外替换为等长「字」，样式剔除 `@font-face` 与外链 `url()`，可离线打开。

## live/

真实站点 / 登录态 / 人工操作相关，不进入自动回归；脚本可能依赖 webpool 容器、`patchright` 或本机路径（如 `E:/00-PersonalSpace/Agent-Tools/webpool/.data/profiles`），运行前按文件头说明确认环境。

| 文件 | 用途 |
| --- | --- |
| `live-check-xq.py` | 匿名访问雪球公开页面，检查右栏是否隐藏、是否误标记（可能落到滑块验证页） |
| `live-logged-in-xq.py` | 带登录态检查雪球个股页 / 用户页的右栏隐藏与误标记（需先有 webpool 登录 profile） |
| `watch-user-page-scroll.py` | 用户主页右栏闪烁现场采样（需要人工在弹出窗口过一次滑块） |
| `test-bili-list-shuffle.py` | B 站 `/list/...` 列表页注入随机播放并验证点按钮后按打乱顺序连播 |
| `test-bili-space-shuffle.py` | B 站 UP 主投稿页随机播放按钮位置、点击跳转与 `#wb-shuffle` 标记 |
| `test-scroll-guard.py` | 雪球真实页面复现「内容塌陷 → scrollTop 归零」，验证防自动跳顶还原位置（需 `patchright` + webpool） |
| `xq-layout-probe.py` | 雪球页面布局探针：查看 `xueqiuWide` 的 CSS 命中了哪些元素、命中后高度变化（需 webpool） |
| `xq-console-diagnostic.js` | 雪球个股页诊断：浏览器 F12 Console 粘贴执行，输出布局标记与命中链并复制到剪贴板 |
| `capture-dom-snapshot.js` | 登录态下采集脱敏 DOM + CSS 快照（F12 Console 粘贴执行并下载 JSON；支持知乎 / 雪球 / B 站 / X / 抖音），供 `diagnostic/snapshots/` 与 `smoke/test-dom-snapshots.py` 使用 |
| `scroll-jump-trace.js` | 控制台追踪脚本：监控滚动位置归零来源，抓出触发自动跳顶的调用栈 |

## archive/

历史一次性排查脚本，保留当时的复现步骤与现场结论，不再维护；脚本内的站点结构、旧提交号或环境路径可能已失效。

| 文件 | 历史用途 |
| --- | --- |
| `perf-compare-xq.py` | 对比旧提交 `d8e5ea0` 与当前产物的雪球布局读取次数 |
| `repro-with-userscript.py` | 在 webpool 容器里对比「带脚本 / 不带脚本」的雪球底部跳顶行为 |
| `xq-bottom-scroll-repro.py` | 在 webpool 容器里复现雪球用户主页「滑到底部跳回顶部」并打印跳顶事件 |
| `verify-xq-fixes.py` | 雪球随机类名布局（首页 / 帖子详情页）本地夹具验证，已被 `smoke/test-layout-geometry.py` 取代 |
| `verify-xq-nav.py` | 早期雪球精简左侧导航（当时为独立 xueqiuNav 模块）本地夹具手动验证，历史归档；已并入 `xueqiuWide` 并由 `smoke/test-module-lifecycle.py` 等覆盖 |
