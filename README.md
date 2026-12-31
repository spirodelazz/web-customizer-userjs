<div align="center">

# web-customizer-userjs

**模块化的网页定制工具箱 · Tampermonkey 用户脚本**

[![Version](https://img.shields.io/badge/version-2.60.0-0078D4.svg)](web-customizer-backtotop.user.js)
[![License](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Tampermonkey](https://img.shields.io/badge/requires-Tampermonkey-00485B.svg)](https://www.tampermonkey.net/)
[![CI](https://github.com/spirodelazz/web-customizer-userjs/actions/workflows/ci.yml/badge.svg)](https://github.com/spirodelazz/web-customizer-userjs/actions/workflows/ci.yml)

</div>

一组运行在 Tampermonkey 中的用户脚本，定位为网页定制化工具箱。仓库提供八个独立脚本：六个模块化脚本（一个全站通用的**回到顶部**脚本与五个按平台拆分的**平台专版**）、一个独立的 **Markdown 渲染阅读器**脚本（`web-customizer-markdown.user.js`，直接渲染网页与本地 `.md` 链接），以及一个独立的 **验证码 OCR** 脚本（`web-customizer-ocr.user.js`，基于 PaddlePaddle PP-OCRv6_tiny_rec ONNX 模型在浏览器本地识别图片文字）。两个独立脚本均不接入模块化配置体系，且首次安装默认在所有网站关闭，需在目标网站通过 Tampermonkey 菜单为当前站点启用。六个模块化脚本每个只包含自身模块与框架，`@match` 精确限定作用域；每个功能模块拥有独立的配置命名空间、启用开关与专属设置，设置面板的模块区块自动生成。

六个模块化脚本按网站划分内置七个模块：回到顶部悬浮球（通用全站脚本）、抖音优化（默认隐藏整个左侧导航 + 右侧面板隐藏 AI 与合集视频「相关推荐」标签 + 合集列表搜索 / 回到顶部 + 视频页清爽 + 推广隐藏）、B 站随机播放、B 站视频页优化（默认仅显示视频 + 清爽 / 影院双模式 + 宽高自适应 + 按需右侧栏）、雪球优化（隐藏右侧栏 + 精简左侧导航 + 防跳顶）、X（推特）隐藏右侧栏、知乎优化（隐藏左右侧栏 + 自定义内容宽度（支持按页面覆盖）+ 卡片拆分 + 阅读排版 + 页面净化 + 本地内容过滤）。

## 文档

| 文档 | 内容 |
| --- | --- |
| [使用说明](docs/usage.md) | 各模块功能与行为、常用操作、设置面板、脚本清单与共存、隐私与权限 |
| [Markdown 渲染阅读器](docs/markdown-reader.md) | 独立 Markdown 渲染脚本的功能、安装与本地文件权限、文件树来源、限制与隐私 |
| [设置与配置](docs/settings.md) | 配置结构、自动生成的模块 / 设置项表、黑名单规则、旧版配置迁移、备份恢复 |
| [架构说明](docs/architecture.md) | 构建管线、模块注册与生命周期、统一调度与变更过滤、共享几何识别、样式与主题 |
| [开发指南](docs/development.md) | 环境与命令、源码约定、扩展新模块 / 新平台、测试体系、项目结构、版本发布 |
| [当前 Chrome 实测验证](docs/live-chrome-verification.md) | 登录态真实站点验证流程、输出要求、Tampermonkey 更新边界与只读探针约定 |
| [常见问题](docs/faq.md) | 兼容性、已知限制、排查与调试日志、FAQ |
| [诊断脚本索引](diagnostic/README.md) | 冒烟回归 / 线上巡检 / 历史排查脚本分组与运行前提 |
| [更新日志](CHANGELOG.md) · [贡献指南](CONTRIBUTING.md) | 版本变更记录与参与开发流程 |

## 功能概览

| 模块 | ID | 作用域 | 说明 |
| --- | --- | --- | --- |
| 回到顶部 | `backToTop` | 全站 | 可拖拽悬浮球 + 滚动进度环，支持模块黑名单与位置重置 |
| 抖音优化 | `douyinWide` | douyin.com | 默认隐藏整个左侧导航栏并让顶栏与内容区铺满；关闭整栏隐藏后仍可按「精选 / AI抖音 / 直播 / 放映厅 / 短剧 / 小游戏」六个入口独立精简；视频详情页清爽模式隐藏纯推荐右侧栏并让播放器随左列加宽（包含合集面板时保留右侧栏）；右侧面板打开时隐藏 `AI` 标签，合集视频中隐藏「相关推荐」标签（保留 `TA的作品 / 评论 / 合集`）；右侧合集列表提供抖音风格固定悬浮工具条（贴在合集标题下方，不进入站点列表 DOM），进入合集后后台静默预加载完整合集（自动分批点击「加载更多」，不滚动页面、不改变滚动位置与焦点，可用 `prefetchMix` 关闭），默认定位到当前播放剧集并提供「当前」按钮，支持全量关键词搜索过滤（中文数字 / 全角归一、输入法组合输入、Enter / Shift+Enter 跳转、`/` 聚焦；合集标题只取标题文字、弹层以 `modal_id` 作为稳定合集键，列表重排或虚拟/分批回收条目时不会误清空输入；全量目录优先读取合集接口并自动重试瞬态失败，不可用时回退页面列表分批加载；点击命中剧集时自动上下滚动/滚轮触发列表分批加载早/晚剧集并自动点击「加载更多」，按视频 ID、集数文本 / 序号与标题匹配条目（无 `<a>` 链接也可），点击原生链接 / 封面 / 按钮并抑制整页跳转默认行为，弹层内保持在弹层只切换播放视频；切集成功后默认清空搜索框、隐藏结果面板并恢复抖音原生合集列表与默认定位；校验 URL / 标题 / 播放源 / 「播放中」标记确认切换成功；无法定位或切换时原地更新路由（弹层仅更新 `modal_id`）并派发 `popstate`，不做整页跳转）与一键回到合集顶部；隐藏下载 / APP 推广与顶部营销入口（充钻石 / 客户端 / 壁纸），保留通知 / 消息 / 投稿；document-start 只预注入样式，运行期 DOM 操作延后至页面加载完成避免 React 水合冲突 |
| 雪球优化 | `xueqiuWide` | 雪球 | 隐藏右侧栏并拉宽正文（逐页规则 + 几何兜底，全局版心 + 帖子 / 用户主页 / 个股指数按页覆盖）、精简左侧导航（总开关 + 行情 / 基金 / 私募 / 我的资产 / 创作者中心分项开关，锚点改名兜底）、防页面自动跳顶（含部分回退还原与滚轮取消）、可选阅读字号 / 行高 |
| 随机播放 | `biliRandom` | B 站 | 合集 / 分P 随机播放，视频列表页、UP 主投稿页注入随机播放按钮并连播打乱顺序 |
| B 站视频页优化 | `biliWide` | B 站 | 默认仅显示视频，隐藏标题与 UP 主区域（可在设置面板关闭后恢复）；清爽 / 影院双模式（设置面板切换）：关闭仅视频模式时，清爽首屏把标题 / UP 主区调整为 72px（单行 18px 标题、13px 信息行、64px UP 主卡片、隐藏简介、紧凑按钮，头像位置不变）；顶栏内容被隐藏时自动折叠 64px 空占位，标题行居中贴近顶部；隐藏 UP 主区块内的「创作团队」悬浮面板与播放器底部观看人数 / 弹幕输入工具栏，播放器恢复纯 16:9 并按 78vw / 可用高度 / 1800px 独立居中；有合集或分 P 时默认隐藏侧栏，仅在右侧保留「选集」入口，点击后以贴视口右缘（间距 10px）的 280~320px 浮层抽屉展开，关闭 / 再展开都不改变视频尺寸与位置；抽屉为 12px 圆角卡片 + 细滚动条、顶边与播放器对齐、高度随集数自适应，头部展示合集标题 / 集数胶囊 / 随机播放 / 关闭与播放量 / 简介 / 胶囊订阅按钮，条目带两位数序号、两行标题省略、紧凑时长标签与 ▶ 正在播放强调条（同时兼容普通合集与多 P「视频选集」结构），底部吸底显示「第 x / n 集」进度条与可点击的「接下来播放」，长列表内部滚动、标题吸顶；仅合集 / 分 P 显示选集入口，非合集只显示视频；影院模式自动滚到播放器并使用更宽上限；保持 B 站原生视觉，不叠加舞台、圆角或悬浮工具条，可自定义视频宽度 |
| X 隐藏右侧栏 | `xSidebarHide` | x.com / twitter.com | 纯 CSS 隐藏右侧栏（兼容旧版 `data-testid` 与新版 Tailwind 布局）及左侧 Chat / Calls / Grok 入口，左侧导航可收成 72px 图标窄栏，主栏默认 720px 与窄栏整体居中，可自定义宽度（document-start 预注入无首屏闪烁） |
| 知乎优化 | `zhihuWide` | zhihu.com | 适配新旧两套知乎布局，隐藏左右侧栏、中间内容宽度默认 850px 并居中（问题 / 首页搜索热榜 / 用户主页 / 专栏文章可分别覆盖），问题头部与回答列对齐；左导航隐藏并把原生创作按钮固定到右下角；问题 / 信息流 / 搜索 / 用户主页 / 收藏等内容页默认收起回答，问题页双击收起全部回答，内容页左键两侧快捷收起当前回答 / 评论；信息流与回答卡片可分别开关；可选正文阅读字号 / 行高；页面净化（展开问题描述 / 移除未登录弹窗 / 净化搜索 / 高亮链接还原 / 站外直链）与本地内容过滤（屏蔽用户 / 关键词 / 视频 / 文章 / 想法 / 盐选 / 关注动态 / 热榜非问题条目 / 搜索推广，评论关键词折叠为可点击显示） |

各模块的完整行为、设置项与默认值详见 [使用说明](docs/usage.md) 与 [设置与配置](docs/settings.md)；框架能力（配置校验、生命周期、统一调度、共享几何识别、主题与焦点等）见 [架构说明](docs/architecture.md)。

## 安装

**方式一：从 GitHub 安装（推荐）**

1. Chrome / Edge 安装 [Tampermonkey](https://www.tampermonkey.net/)。
2. 按需打开下方脚本对应的安装链接，Tampermonkey 弹出安装页后点「安装」，之后自动从仓库获取更新。

**方式二：手动粘贴**

在 Tampermonkey 中「添加新脚本」，清空默认内容后粘贴所需脚本全文，`Ctrl + S` 保存。也可在「实用工具」页选择「从文件导入」。

| 脚本 | 文件 | 适用站点 | 包含模块 |
| --- | --- | --- | --- |
| 通用 · 回到顶部 | [web-customizer-backtotop.user.js](https://github.com/spirodelazz/web-customizer-userjs/raw/main/web-customizer-backtotop.user.js) | 全站 `*://*/*` | 回到顶部悬浮球 |
| 抖音 | [web-customizer-douyin.user.js](https://github.com/spirodelazz/web-customizer-userjs/raw/main/web-customizer-douyin.user.js) | `*.douyin.com` | 抖音优化（左侧整栏隐藏 / 右侧 AI 与相关推荐标签隐藏 / 合集搜索与回到顶部 / 视频页清爽 / 推广隐藏） |
| 知乎 | [web-customizer-zhihu.user.js](https://github.com/spirodelazz/web-customizer-userjs/raw/main/web-customizer-zhihu.user.js) | `*.zhihu.com` | 知乎优化 |
| 雪球 | [web-customizer-xueqiu.user.js](https://github.com/spirodelazz/web-customizer-userjs/raw/main/web-customizer-xueqiu.user.js) | `*.xueqiu.com` | 雪球优化（含精简左侧导航） |
| B站 | [web-customizer-bilibili.user.js](https://github.com/spirodelazz/web-customizer-userjs/raw/main/web-customizer-bilibili.user.js) | `www.bilibili.com`、`space.bilibili.com` | B站随机播放、视频页优化 |
| X（推特） | [web-customizer-x.user.js](https://github.com/spirodelazz/web-customizer-userjs/raw/main/web-customizer-x.user.js) | `*.x.com`、`*.twitter.com` | X 隐藏右侧栏 |
| Markdown 渲染阅读器 | [web-customizer-markdown.user.js](https://github.com/spirodelazz/web-customizer-userjs/raw/main/web-customizer-markdown.user.js) | `*://*/*`、`file:///*`（默认关闭，按站点启用） | 直接渲染 `.md` 链接并自动列出当前文件夹（独立脚本，详见 [Markdown 渲染阅读器](docs/markdown-reader.md)） |
| 验证码 OCR | [web-customizer-ocr.user.js](https://github.com/spirodelazz/web-customizer-userjs/raw/main/web-customizer-ocr.user.js) | `*://*/*`（默认关闭，按站点启用） | 在浏览器本地识别验证码图片文字（PP-OCRv6_tiny_rec ONNX）：点选图片 / 画布 / 背景图、拖入或选择文件、读取剪贴板图片，结果一键复制或填入输入框 |

> 通用回到顶部脚本与任一平台专版可以同时安装：前者使用独立 Shadow 宿主，二者同页共存、互不阻塞。平台专版的作用域域名互不重叠，每个平台只需安装对应的一份；同一脚本重复加载时，后加载者检测到宿主已存在会整体让位。
>
> 浏览器基线：建议使用 Chrome / Edge 105+、Firefox 121+、Safari 15.4+（支持 `:has()` 与 `aspect-ratio`）；旧浏览器会丢弃部分增强规则，详见 [常见问题](docs/faq.md)。

### 验证码 OCR 使用

- **按站点启用（默认关闭）**：首次安装后在所有网站关闭，不注入悬浮按钮、不监听页面也不自动识别；在目标网站打开 Tampermonkey 菜单，选择「✅ 在当前网站启用验证码 OCR」并刷新后生效；启用后菜单提供「⛔ 在当前网站关闭验证码 OCR」，可随时关闭当前站点。启用白名单保存在脚本存储 `wbocr.enabledSites`，父域规则同时匹配其子域。
- **自动检测并填充（站点启用后默认开启）**：页面加载、DOM 变化及后台巡检（2 秒起步，连续无候选时逐步退避至最长 30 秒，页面出现过候选时最长 8 秒）时在本地扫描图形验证码——综合元素属性 / 图片地址、邻近「验证码」标签、邻近验证码输入框与尺寸比例评分，排除头像、Logo、图标、横幅等干扰；命中后自动调用本地 OCR，置信度 ≥ 70% 时把结果写入对应输入框并派发 `input` / `change` 事件，顶部提示识别结果。只填充、不抢焦点、不自动提交表单；不覆盖用户已手动输入的内容（只覆盖本脚本上一次自动填入的旧结果）；验证码刷新（图片地址或画布内容变化）后自动重新识别。可在结果面板右上角「自动」开关或 Tampermonkey 菜单「🤖 切换自动检测并填充验证码」随时关闭（关闭时同时停止 DOM 观察与巡检）。
- 点击页面右下角的 `OCR` 悬浮按钮（可拖动，位置自动记忆）进入手动选图模式：移动鼠标会高亮页面中的图片、画布或带背景图的元素，点击即识别，`Esc` 取消。
- 也可从 Tampermonkey 脚本菜单选择「识别剪贴板图片」「选择图片文件识别」，或直接把图片文件拖到 `OCR` 悬浮按钮上（右键悬浮按钮也可选择本地图片）。
- 结果面板显示识别文字、置信度与耗时，可一键「复制」或「填入输入框」（优先填入之前聚焦的输入框，其次同一表单 / 相邻区域的验证码输入框）。
- **本站设置（高级，按站点域名保存）**：展开结果面板底部「本站设置」可配置字符集（字母数字 / 转小写 / 纯数字等预设或自定义字符集）、期望长度、预处理方案（原图 / 对比度增强 / 灰度二值化 / 中值去噪）、算式开关（默认开启，识别出 `3+5=?` 等算式时本地求值并输出结果）以及自定义图片 / 输入框 CSS 选择器；保存后立即生效并重置该站点的自动识别状态。启用字符集或长度约束时会屏蔽非法字符并使用 CTC beam search 约束解码；首次识别置信度低于 80% 或结果为空时，会自动换一套备用预处理重跑一次并取较高分结果，结果元信息会标注「算式」或「备用预处理」。配置仅保存在本机 `wbocr.profiles`。
- 首次识别需下载约 15 MB 的模型与推理运行时（模型来自 ModelScope `PaddlePaddle/PP-OCRv6_tiny_rec_onnx`，失败自动回退 HuggingFace 同仓库；推理运行时来自 jsDelivr `onnxruntime-web@1.18.0`），随后从本机 IndexedDB 缓存加载；推理完全在本机浏览器内完成，图片不会上传。脚本菜单「清除 OCR 模型缓存」可释放缓存。
- 模型为单行文字识别模型（PP-OCRv6_tiny_rec，6904 字符字典），对强干扰线、严重扭曲或非文本类验证码的准确率有限；请在遵守目标网站条款与法律的前提下使用。

## 隐私与权限

- **模块化脚本的网络行为**：除 B 站视频列表页随机播放需要向 B 站接口 `api.bilibili.com/x/v1/medialist/resource/list` 发起带当前站点 Cookie 的分页请求以读取完整列表外，六个模块化脚本不发起其他网络请求、不加载远程代码、不采集或上传任何数据，其余逻辑均在页面本地运行。
- **Markdown 渲染阅读器的网络行为**：仅在文件树功能中请求当前同源目录的 HTML 目录索引、`file://` 本地目录页（经由 `GM_xmlhttpRequest`，需篡改猴「所有本地文件」访问设置）与 `https://api.github.com/repos/.../contents/...`（`@connect api.github.com`，读取公开仓库目录）；不加载远程代码、不采集或上传任何数据，正文渲染完全在本地完成。
- **验证码 OCR 的网络行为**：通过 `@require` 从 `cdn.jsdelivr.net` 加载 `onnxruntime-web@1.18.0/dist/ort.wasm.min.js`；首次识别时经 `GM_xmlhttpRequest` 下载 `https://cdn.jsdelivr.net/npm/onnxruntime-web@1.18.0/dist/ort-wasm-simd.wasm`（无 SIMD 时 `ort-wasm.wasm`，约 10.1 MB）与模型 `inference.onnx`（约 4.3 MB，`www.modelscope.cn` 失败时回退 `huggingface.co`）。`@connect *` 仅用于上述下载，以及点选跨域图片 / 背景图时按原 URL 读取用户所选图片本身；不采集或上传任何图片与文字，自动检测只在本机读取页面 DOM，OCR 推理也在本机完成。
- **本地存储**：设置保存在 Tampermonkey 的脚本存储（`GM_getValue` / `GM_setValue`）；B 站随机播放顺序与列表缓存使用浏览器 `sessionStorage` / `localStorage`（仅本机，关闭标签页或清理浏览器数据即清除）；Markdown 渲染阅读器将手动选择的本地文件夹句柄保存在本机 IndexedDB（`md-reader-fs`），偏好与启用站点保存在脚本存储 `mdreader.theme` / `mdreader.toc` / `mdreader.panel` / `mdreader.sort` / `mdreader.enabledSites`；验证码 OCR 将模型与推理运行时缓存在当前站点的 IndexedDB（`wb-ocr-assets`，约 15 MB，同站点后续识别不再下载），启用站点、悬浮按钮位置、显示偏好、自动检测开关与本站 profile 保存在脚本存储 `wbocr.enabledSites` / `wbocr.pos` / `wbocr.showFab` / `wbocr.auto` / `wbocr.profiles`。
- **权限最小化**：六个模块化脚本基础权限为 `GM_getValue`、`GM_setValue`、`GM_registerMenuCommand`；`unsafeWindow` 仅在 B站专版与知乎专版申请（B 站用于接管 `window.player` 与读取 `__INITIAL_STATE__`，知乎用于页面世界的路由 `history` 钩子），回到顶部 / 雪球 / X / 抖音脚本不申请。Markdown 渲染阅读器额外申请 `GM_xmlhttpRequest`（`@connect api.github.com`）与 `unsafeWindow`（仅作为调用文件夹选择器的兼容兜底，本地目录自动读取通过 `GM_xmlhttpRequest` 完成）。验证码 OCR 额外申请 `GM_xmlhttpRequest`（`@connect www.modelscope.cn` / `huggingface.co` / `cdn.jsdelivr.net` / `*`），不申请 `unsafeWindow`。
- **本机地址禁用**：六个模块化脚本在 `localhost`、内网 IP、`*.local` 等地址上自动禁用；Markdown 渲染阅读器可用于任意 `http(s)` 与 `file://` Markdown 地址，但同样需先为当前站点或 `file://` 启用。
- 发现安全或权限相关问题请按 [SECURITY.md](SECURITY.md) 私密反馈，不要公开提交 Issue。

## 快速开发

环境要求 Node.js 22（与 CI 一致）。源码在 `src/` 下：六个模块化脚本由 `src/core` 与 `src/modules` 分片按目标拼接进同一个 IIFE、共享作用域；独立 Markdown 渲染阅读器由 `src/header-markdown.user.js` 与 `src/standalone/markdown-reader.js` 装配为自包含 IIFE；独立验证码 OCR 由 `src/header-ocr.user.js` 与 `src/standalone/ocr-captcha.js` 装配（运行时通过 `@require` 引入 onnxruntime-web）。整个仓库无模块系统，构建只做文本拼接与版本注入；修改 `src/` 后重新构建并提交全部产物：

```bash
npm ci
node build.js && for f in web-customizer*.user.js; do node --check "$f"; done
npm run lint && npm run format:check && npm run docs:check && npm test
npm run test:browser   # 需要 Python 3 + playwright
```

CI 会重新构建并校验产物与仓库一致，随后执行 lint、Prettier 格式检查、文档模块表检查、单元测试与浏览器冒烟回归。新增模块 / 平台、源码约定、测试结构与发布流程详见 [开发指南](docs/development.md)；参与贡献见 [CONTRIBUTING.md](CONTRIBUTING.md)。

## 贡献

欢迎 Issue 与 PR：问题反馈与功能建议请使用仓库的 Issue 表单，并尽量附上脚本版本与变体、浏览器与脚本管理器版本、出问题的 URL、页面结构特征、期望与实际现象以及 Console / 调试日志（收集方式见 [常见问题](docs/faq.md#排查与调试日志)）。参与即表示遵守 [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md)；安全漏洞请勿公开提交，按 [SECURITY.md](SECURITY.md) 反馈。

## 许可证

[MIT](LICENSE)。「合集随机播放」的交互设计参考了 Chrome 扩展《哔哩哔哩合集视频倒序随机播放》（BilibiliPlaylistController），感谢原作者。
