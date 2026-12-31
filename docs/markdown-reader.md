# Markdown 渲染阅读器

独立的 Tampermonkey 用户脚本 `web-customizer-markdown.user.js`，用于在 Chrome / Edge 中直接阅读 Markdown：首次安装默认在所有网站关闭，在 Markdown 页面通过 Tampermonkey 菜单「✅ 在当前网站启用 Markdown 渲染」并刷新后接管页面；左侧栏提供当前文件夹的 Markdown 文件树与文档目录，内置代码高亮、浅色 / 深色主题、原文切换、提示块、表格、任务列表与脚注，单文件运行、无运行时依赖。参考 [md-reader](https://github.com/md-reader/md-reader) 的阅读体验。

该脚本独立于本仓库的模块化脚本：不注册 `defineModule` 模块、不使用统一设置面板，拥有独立的界面与偏好键；源码为 `src/header-markdown.user.js` 与 `src/standalone/markdown-reader.js`，由 `node build.js` 注入版本号并生成 `web-customizer-markdown.user.js`。

## 功能

- **自动识别**：地址路径以 `.md` / `.markdown` / `.mkd` / `.mkdn` / `.mdown` / `.mdwn` / `.mdx` / `.mdtxt` / `.mdtext` 结尾的文档，或 `Content-Type` 为 Markdown 的响应
- **侧栏双视图（文件 / 目录）**：
  - **文件**：列出当前文件夹中的 Markdown 文件与子文件夹，文件夹可逐级展开；当前文档高亮；支持按文件名筛选（不区分大小写，输入即过滤）与刷新；长文件名自动换行
  - **文件排序**：默认按文件名倒序（Z→A，归档文件以日期开头时即最新在前），可通过文件面板工具条上的排序按钮切换为「正序（A→Z）」并随时切回；文件夹始终排在文件之前，文件夹组与文件组各自按名称升序 / 降序排列（数字按数值比较，中文按拼音，不区分大小写）；切换即时生效，已展开的子文件夹一并重排，选择会记住
  - **目录**：根据标题自动生成大纲，滚动时高亮当前章节，点击平滑跳转；标题为空时显示空状态提示
  - 顶部标签显示各自数量；记住上次选择的视图；桌面端默认展开侧栏，窄屏为带遮罩的抽屉
- **文件树来源**：
  - **HTTP 目录索引**：请求当前文件所在目录的网页索引（如 nginx autoindex、Python `http.server`、Apache、Caddy 等目录列表），解析同目录下的 Markdown 文件与子文件夹；子文件夹按需懒加载
  - **本地目录索引（`file://`）**：自动读取 Chrome 为当前 Markdown 所在文件夹生成的本地目录页，列出同目录的 Markdown 文件与子文件夹，子目录逐级懒加载；无需授权或选择文件夹
  - **GitHub raw 链接**：`raw.githubusercontent.com` 上的公开仓库文件通过 GitHub Contents API 列出所在目录，子目录可逐级展开；结果在会话内缓存 5 分钟
  - **本地文件夹授权（手动备用）**：自动读取不可用时，可通过只读的文件夹选择器（File System Access API）手动授权当前文件所在文件夹；点击本地文件直接在当前页面切换渲染（无需刷新），文件夹句柄保存在 IndexedDB，下次访问可一键恢复授权
- **阅读主题**：浅色 / 深色双主题，默认跟随系统，切换后记住选择
- **排版与语法**：标题、段落、加粗 / 斜体 / 删除线、引用、提示块（`[!NOTE]` / `[!TIP]` / `[!IMPORTANT]` / `[!WARNING]` / `[!CAUTION]`）、有序 / 无序 / 嵌套列表、任务列表、GFM 表格（对齐）、分隔线、链接与图片、引用式链接、脚注、Setext 标题、围栏 / 缩进代码块
- **代码高亮**：内置约 20 种常用语言的轻量高亮（JS / TS / JSON / HTML / CSS / Python / Bash / Go / Rust / C / C++ / Java / C# / Kotlin / Swift / PHP / Ruby / SQL / YAML / Diff），每个代码块带语言标签与「复制代码」按钮
- **HTML 支持与净化**：支持常用内联 / 块级 HTML（如 `<details>` 折叠块内的 Markdown 同样会渲染、`<sub>`、`<kbd>`、带 `align` 的容器），并做白名单净化：移除脚本、样式、iframe、表单、SVG、事件属性与 `javascript:` 链接
- **阅读辅助**：顶部阅读进度条、回到顶部按钮、标题锚点跳转、图片点击放大灯箱（`Esc` 或再次点击关闭）、原始 Markdown 一键切换
- **行内细节**：裸 URL 自动识别（`https://...`、`www....`）、硬换行（行尾两空格或 `\`）、转义字符、HTML 实体、外部链接新标签页打开
- **移动端适配**：窄屏下侧栏为带遮罩的抽屉，正文和工具栏自适应宽度

## 安装

1. 在 Chrome / Edge 安装 [Tampermonkey](https://www.tampermonkey.net/)。
2. 打开 [web-customizer-markdown.user.js](https://github.com/spirodelazz/web-customizer-userjs/raw/main/web-customizer-markdown.user.js)，在 Tampermonkey 安装页点击「安装」；也可在「添加新脚本」中粘贴全文保存，或在「实用工具」页从文件导入。
3. 在 Chrome 扩展管理页打开 Tampermonkey 的「详情」，启用「允许访问文件网址」（否则脚本不会在本地文件页面运行）。
4. 打开 Tampermonkey 管理面板 →「设置」→ 底部「安全」→ 将「允许脚本访问本地文件」设为「所有本地文件」，并点击该区域的「保存」。这是本地 Markdown 自动列出所在文件夹所需的唯一设置；未开启时，侧栏会给出开启指引并回退到手动选择文件夹。
5. 首次在 `raw.githubusercontent.com` 页面访问 GitHub 目录时，Tampermonkey 可能弹出跨域请求确认（`api.github.com`），选择允许即可。

## 使用

- **站点启用（默认关闭）**：首次安装后任意网站都不会接管；打开目标 Markdown 页面后，从 Tampermonkey 图标菜单选择「✅ 在当前网站启用 Markdown 渲染」，页面刷新后生效。启用后菜单显示「⛔ 在当前网站关闭 Markdown 渲染」；启用白名单保存在 `mdreader.enabledSites`，父域规则同时匹配子域，`file://` 可单独启用。
- **在线阅读**：打开任意以 Markdown 扩展名结尾的链接，例如 `https://raw.githubusercontent.com/.../README.md`、自建文档站、静态服务器上的 `.md` 文件；也可直接打开同仓库的 `web-customizer-markdown.user.js` 作为测试文档。
- **本地阅读**：直接打开 `file:///.../README.md`，或把 `.md` 拖进浏览器。完成安装第 4 步后，侧栏「文件」自动列出当前文件所在文件夹的 Markdown 文件与子文件夹，点击文件或展开目录即可；未开启该设置时，侧栏显示开启指引并提供「选择文件夹」手动授权入口。
- **侧栏**：左上角按钮显示 / 隐藏侧栏；侧栏顶部标签在「文件」与「目录」之间切换。文件面板中可以输入关键词筛选文件名、点击刷新重新读取、点击排序按钮切换文件名正序 / 倒序、点击文件夹展开 / 收起、点击 Markdown 文件打开。
- **本地文件夹授权（手动备用）**：自动读取不可用或未开启「所有本地文件」时，点击「选择文件夹」选择当前文件所在文件夹（只读权限）；之后同一目录再次打开可直接加载，或点击「恢复访问」重新授权。点击「更换」可切换文件夹。
- **工具栏**：右侧切换主题与「查看原文 / 查看渲染」，文件名显示当前文档名。
- **菜单命令**：Tampermonkey 图标菜单中提供「切换浅色 / 深色主题」「显示 / 隐藏侧栏」「切换侧栏视图（文件 / 目录）」「切换文件名排序（正序 / 倒序）」「切换原文 / 渲染视图」。
- **偏好记忆**：启用站点、主题、侧栏开合、侧栏视图、文件名排序方向分别保存在脚本存储的 `mdreader.enabledSites`、`mdreader.theme`、`mdreader.toc`、`mdreader.panel`、`mdreader.sort`（`asc` / `desc`，默认 `desc` 倒序）。

## 识别与生效条件

- 只有当页面是浏览器直接展示的纯文本文档时才会接管：若站点对 `.md` 路径返回 `text/html`（例如 GitHub 的 `.md` 文件页、文档站路由页）或 XML，脚本不会改动页面。
- 服务器把文件作为附件下载（`Content-Disposition: attachment`）或 Chrome 选择下载而非展示时，页面本身不会打开，用户脚本无法介入；可改用直接返回 `text/plain` / `text/markdown` 的地址（如 raw 链接）或本地打开。
- 仅内容为 Markdown、但地址没有 Markdown 扩展名且返回 `text/plain` 的链接（例如部分 gist `/raw` 地址）不会被自动识别。
- 空文档会打开阅读界面并显示空白正文。

## 文件树说明与限制

- 文件面板只展示 Markdown 文件（`.md` / `.markdown` / `.mkd` / `.mkdn` / `.mdown` / `.mdwn` / `.mdx` / `.mdtxt` / `.mdtext`）与子文件夹，其他扩展名文件以及以 `.` 开头的隐藏项不会出现；子文件夹为空或没有 Markdown 文件时显示空提示。
- **HTTP**：需要所在目录提供 HTML 目录索引（页面中的同目录相对链接）。纯静态托管、对象存储、返回自定义 404 页面或不提供目录索引的站点会显示「目录不可访问 / 未提供目录索引」，此时可继续使用「目录」视图，阅读不受影响；面板提供「重试」。
- **GitHub raw**：仅支持 `raw.githubusercontent.com` 的公开仓库文件；匿名 GitHub API 限流为每小时 60 次（请求结果缓存 5 分钟，面板「刷新」可强制重新读取），私密仓库以及包含 `/` 的分支名不支持目录列举。
- **本地目录（`file://`）**：自动读取依赖 Chrome 自带的文件夹目录页（其中以 `addRow(...)` 列出条目）与 Tampermonkey 的「所有本地文件」访问设置；读取的是当前文档所在目录及展开的子目录，点击文件会跳转到对应的 `file://` 地址。若未开启该设置、目录请求被拒绝或 Chrome 目录页格式变化，自动读取会失败并回退到手动选择文件夹流程；在 `file://` 下手动选择文件夹切换文档时地址栏地址保持不变，仅更新页面内容、标题与目录。
- 侧栏文件树只列出直接层级内容，子文件夹在展开时再读取；目录变化后点击刷新即可同步。

## 其他限制

- 数学公式（KaTeX / MathJax）、Mermaid 流程图等扩展语法不做渲染，按普通文本或代码块展示。
- 内置解析器覆盖 CommonMark / GFM 的常用子集，不保证冷门嵌套边界与规范完全逐条一致。
- 原始 HTML 经过白名单净化，`style`、`class`、`id` 与自定义属性会被移除。

## 权限与隐私

- `@match` 覆盖 `*://*/*` 与 `file:///*` 的顶层页面（`@noframes`），但默认站点白名单为空；未启用站点只注册当前站点启用菜单，不做页面接管或样式注入，启用后也仅在路径 / 类型命中 Markdown 时接管。
- 权限：`GM_getValue`、`GM_setValue`、`GM_registerMenuCommand`、`GM_xmlhttpRequest`（`@connect api.github.com`）与 `unsafeWindow`（仅作为 Tampermonkey 沙箱中调用 `showDirectoryPicker` 的兼容兜底）。
- 网络请求仅出现在文件树功能中：
  - 普通 HTTP 页面请求同源目录地址以读取 HTML 目录索引；
  - `file://` 页面通过 `GM_xmlhttpRequest` 读取 Chrome 本地目录页（当前文档所在目录及展开的子目录），需要 Tampermonkey 的「所有本地文件」访问设置；
  - `raw.githubusercontent.com` 页面请求 `https://api.github.com/repos/.../contents/...` 读取公开目录结构（优先 `fetch`，受页面 CSP 限制时回退到 `GM_xmlhttpRequest`）；
  - 不加载远程代码、不采集或上传任何数据，Markdown 渲染完全在本地完成。
- 本地相关：文件夹选择器（手动备用）只申请只读权限；文件夹句柄保存在浏览器本机 IndexedDB（`md-reader-fs`），文件内容不会被存储或上传。
- 偏好存储仅包含启用站点、主题、侧栏开合、侧栏视图、文件名排序方向。

## 开发与构建

脚本源码位于 `src/header-markdown.user.js`（元数据头部）与 `src/standalone/markdown-reader.js`（主体，单个 IIFE，样式与解析器全部内联）。在仓库根目录运行 `node build.js` 会注入 `package.json` 的版本号并生成 `web-customizer-markdown.user.js`；修改后执行：

```bash
node build.js && node --check web-customizer-markdown.user.js
```

在页面 URL 中附加 `?mdreader_test=1` 可暴露 `window.__mdReader`（`render` / `highlight` / `sanitize` / `mount`），用于测试页调用解析与挂载逻辑；普通访问不会暴露。

## 许可证

[MIT](../LICENSE)。「Markdown Reader」的交互与阅读体验设计参考了 [md-reader](https://github.com/md-reader/md-reader)（MIT）。
