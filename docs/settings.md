# 设置与配置

所有设置保存在当前脚本变体自己的 Tampermonkey 存储中，键名 `wb_web_customizer_config_v2`：

```javascript
{
  schema: 3,             // 配置结构修订号（一次性迁移依据）
  debug: false,          // 调试日志：true 时向 Console 输出关键事件
  theme: "auto",         // 界面主题：auto（跟随页面 / 系统）/ light / dark
  modules: {
    backToTop:    { enabled: true, blacklist: [], showThreshold: 200, btnPos: null },
    biliRandom:   { enabled: true },
    biliWide:     { enabled: true, layoutMode: "clean", videoOnly: true, videoWidth: 0 },
    xueqiuWide:   { enabled: true, middleWidth: 0, maxWidth: 1000,
                    jumpGuard: true, minJump: 1200, quietMs: 800, hideSideNav: true },
    xSidebarHide: { enabled: true, mainWidth: 720, collapseSideNav: true, hideNavExtras: true },
    douyinWide:   { enabled: true, hideSideNav: true, hideDiscover: true,
                    hideAiSearch: true, hideLive: true, hideTheater: true,
                    hideSeries: true, hideGames: true, videoClean: true,
                    hideRightAi: true, hideRightRelated: true, mixTools: true,
                    prefetchMix: true,
                    hidePromo: true },
    zhihuWide:    { enabled: true, contentWidth: 850, questionWidth: 0, feedWidth: 0,
                    profileWidth: 0, articleWidth: 0, hideSideNav: true,
                    doubleClickCollapse: true, autoCollapseAnswers: true,
                    sideClickCollapse: true, cardStyle: true,
                    feedCardStyle: true, answerCardStyle: true,
                    readerFontSize: 0, readerLineHeight: 0,
                    expandQuestionDescription: false, removeLoginModal: true,
                    cleanSearch: true, cleanHighlightLink: true,
                    directExternalLinks: false,
                    blockedUsers: [], blockedKeywords: [],
                    blockKeywordsInComments: true,
                    blockVideo: false, blockArticles: false, blockPins: false,
                    blockYanXuan: false, blockFollowReasons: false,
                    blockHotNonQuestion: false, blockSearchPromos: false }
  }
}
```

每个独立模块化脚本只保留自身注册模块的命名空间，读写时只规范化已注册模块，其它字段自动忽略；下例展示六个模块化脚本合并后的完整模块集合。独立的 Markdown 渲染阅读器不使用这套模块配置（偏好键为 `mdreader.*`，启用站点白名单默认空数组 `mdreader.enabledSites`），见 [Markdown 渲染阅读器](markdown-reader.md)；验证码 OCR 同样使用独立键 `wbocr.*`，启用站点白名单默认空数组 `wbocr.enabledSites`。

## 模块与设置项

以下两节由 `npm run docs:gen` 从 `defineModule` 的 `label` / `hosts` / `defaults` / `settings` / `actions` 自动生成，构建时会校验与代码一致（不要手改表格内容）。

<!-- BEGIN:MODULE_DOCS -->
### 模块总览

| 模块 | ID | 作用域 | 动作按钮 |
| --- | --- | --- | --- |
| ⬆️ 回到顶部悬浮球 | `backToTop` | 全站 | 重置悬浮球位置 |
| 🎲 B站合集 / 列表随机播放 | `biliRandom` | `www.bilibili.com`、`space.bilibili.com` | — |
| 📺 B站视频页优化（清爽 / 影院双模式） | `biliWide` | `www.bilibili.com` | — |
| 📈 雪球优化（隐藏右侧栏 / 精简左侧导航 / 防跳顶） | `xueqiuWide` | `xueqiu.com` | 输出雪球布局诊断（Console + 剪贴板） |
| 🐦 X（推特）隐藏右侧栏 | `xSidebarHide` | `x.com`、`twitter.com` | — |
| 🎵 抖音优化（精简左侧入口 / 视频页清爽） | `douyinWide` | `douyin.com` | 输出抖音合集诊断快照（Console + 剪贴板） |
| 📘 知乎优化（隐藏左右侧栏 / 自定义内容宽度） | `zhihuWide` | `zhihu.com` | 输出知乎布局诊断快照（Console + 剪贴板） |

### 设置项与默认值

| 模块 | 字段 / 设置 key | 面板标签 | 类型 | 默认值 | 约束 / 选项 |
| --- | --- | --- | --- | --- | --- |
| backToTop | `showThreshold` | —（无面板控件） | — | `200` | 内部字段（不在面板展示） |
| backToTop | `btnPos` | —（无面板控件） | — | `null` | 内部字段（不在面板展示） |
| biliWide | `layoutMode` | 视频页布局模式： | select | `clean` | clean = 清爽首屏（不自动滚动）、cinema = 影院模式（自动滚动到播放器） |
| biliWide | `videoOnly` | 仅显示视频（默认隐藏标题与 UP 主，放大播放器铺满首屏） | boolean | `true` | true / false |
| biliWide | `videoWidth` | 视频宽度 (px，0=自适应)： | number | `0` | min 0 ~ max 2000，步进 10 |
| xueqiuWide | `middleWidth` | 登录版首页中间栏宽度 (px，0=自动拉满，≥300 生效)： | number | `0` | min 0 ~ max 1600，步进 10 |
| xueqiuWide | `maxWidth` | 正文最大宽度 / 全局版心 (px，0=不限，≥400 生效)： | number | `1000` | min 0 ~ max 2400，步进 50 |
| xueqiuWide | `postWidth` | 帖子详情页宽度覆盖 (px，0=跟随全局，≥400 生效)： | number | `0` | min 0 ~ max 2400，步进 50 |
| xueqiuWide | `profileWidth` | 用户主页宽度覆盖 (px，0=跟随全局，≥400 生效)： | number | `0` | min 0 ~ max 2400，步进 50 |
| xueqiuWide | `stockWidth` | 个股 / 指数页宽度覆盖 (px，0=跟随全局，≥400 生效)： | number | `0` | min 0 ~ max 2400，步进 50 |
| xueqiuWide | `jumpGuard` | 防页面自动跳顶 | boolean | `true` | true / false |
| xueqiuWide | `minJump` | 跳顶判定下坠阈值 (px)： | number | `1200` | min 400 ~ max 8000，步进 100 |
| xueqiuWide | `quietMs` | 回顶操作后静默 (ms，仅 Home / 回顶按钮)： | number | `800` | min 0 ~ max 3000，步进 100 |
| xueqiuWide | `hideSideNav` | 精简左侧导航（总开关） | boolean | `true` | true / false |
| xueqiuWide | `hideNavMarket` | 隐藏左侧导航「行情」 | boolean | `true` | true / false |
| xueqiuWide | `hideNavFund` | 隐藏左侧导航「基金」 | boolean | `true` | true / false |
| xueqiuWide | `hideNavPrivate` | 隐藏左侧导航「私募」 | boolean | `true` | true / false |
| xueqiuWide | `hideNavAssets` | 隐藏左侧导航「我的资产」 | boolean | `true` | true / false |
| xueqiuWide | `hideNavCreator` | 隐藏左侧导航「创作者中心」 | boolean | `true` | true / false |
| xueqiuWide | `readerFontSize` | 阅读正文字号 (px，0=默认，1–24 生效)： | number | `0` | min 0 ~ max 24，步进 1 |
| xueqiuWide | `readerLineHeight` | 阅读正文行高倍率 (0=默认，如 1.8)： | number | `0` | min 0 ~ max 3，步进 0.1 |
| xSidebarHide | `mainWidth` | 主栏宽度 (px，0=X 默认)： | number | `720` | min 0 ~ max 1600，步进 10 |
| xSidebarHide | `collapseSideNav` | 折叠左侧导航为图标窄栏 | boolean | `true` | true / false |
| xSidebarHide | `hideNavExtras` | 隐藏左侧导航 Chat / Calls / Grok | boolean | `true` | true / false |
| douyinWide | `hideSideNav` | 隐藏整个左侧导航栏 | boolean | `true` | true / false |
| douyinWide | `hideDiscover` | 隐藏左侧「精选」 | boolean | `true` | true / false |
| douyinWide | `hideAiSearch` | 隐藏左侧「AI抖音」 | boolean | `true` | true / false |
| douyinWide | `hideLive` | 隐藏左侧「直播」 | boolean | `true` | true / false |
| douyinWide | `hideTheater` | 隐藏左侧「放映厅」 | boolean | `true` | true / false |
| douyinWide | `hideSeries` | 隐藏左侧「短剧」 | boolean | `true` | true / false |
| douyinWide | `hideGames` | 隐藏左侧「小游戏」 | boolean | `true` | true / false |
| douyinWide | `videoClean` | 视频页清爽模式（隐藏右侧栏并加宽播放器） | boolean | `true` | true / false |
| douyinWide | `hideRightAi` | 隐藏右侧面板「AI」标签（保留 TA的作品 / 评论 / 合集） | boolean | `true` | true / false |
| douyinWide | `hideRightRelated` | 合集视频中隐藏右侧面板「相关推荐」标签 | boolean | `true` | true / false |
| douyinWide | `mixTools` | 右侧合集列表支持全量搜索与回到顶部 | boolean | `true` | true / false |
| douyinWide | `prefetchMix` | 进入合集后后台静默预加载完整剧集 | boolean | `true` | true / false |
| douyinWide | `hidePromo` | 隐藏下载 / APP 推广与顶部营销入口（充钻石 / 客户端 / 壁纸） | boolean | `true` | true / false |
| zhihuWide | `contentWidth` | 全局默认内容宽度 (px，0=自适应铺满)： | number | `850` | min 0 ~ max 2000，步进 10 |
| zhihuWide | `questionWidth` | 问题页覆盖宽度 (px，0=跟随全局)： | number | `0` | min 0 ~ max 2000，步进 10 |
| zhihuWide | `feedWidth` | 首页 / 搜索 / 热榜 / 专栏列表覆盖宽度 (px，0=跟随全局)： | number | `0` | min 0 ~ max 2000，步进 10 |
| zhihuWide | `profileWidth` | 用户 / 机构主页覆盖宽度 (px，0=跟随全局)： | number | `0` | min 0 ~ max 2000，步进 10 |
| zhihuWide | `articleWidth` | 专栏文章页覆盖宽度 (px，0=跟随全局)： | number | `0` | min 0 ~ max 2000，步进 10 |
| zhihuWide | `hideSideNav` | 隐藏左侧导航（创作按钮移到右下角） | boolean | `true` | true / false |
| zhihuWide | `doubleClickCollapse` | 双击左键收起所有回答（问题页） | boolean | `true` | true / false |
| zhihuWide | `autoCollapseAnswers` | 自动收起页面内的回答（问题 / 信息流 / 搜索 / 主页 / 收藏等） | boolean | `true` | true / false |
| zhihuWide | `sideClickCollapse` | 单击两侧空白处收起当前回答 / 评论（内容页） | boolean | `true` | true / false |
| zhihuWide | `cardStyle` | 总开关：卡片式分隔 | boolean | `true` | true / false |
| zhihuWide | `feedCardStyle` | 信息流 / 搜索 / 热榜卡片样式 | boolean | `true` | true / false |
| zhihuWide | `answerCardStyle` | 问题回答卡片样式 | boolean | `true` | true / false |
| zhihuWide | `readerFontSize` | 回答 / 文章正文字号 (px，0=默认)： | number | `0` | min 0 ~ max 24，步进 1 |
| zhihuWide | `readerLineHeight` | 回答 / 文章行高倍率 (0=默认，如 1.8)： | number | `0` | min 0 ~ max 3，步进 0.1 |
| zhihuWide | `showTypeTips` | 信息流显示内容类型小标签 | boolean | `false` | true / false |
| zhihuWide | `showQuestionAuthor` | 问题页显示问题作者 | boolean | `false` | true / false |
| zhihuWide | `showQuestionTime` | 问题页显示创建 / 最后编辑时间 | boolean | `false` | true / false |
| zhihuWide | `showFullTime` | 展开回答 / 文章 / 想法的完整发布时间 | boolean | `false` | true / false |
| zhihuWide | `pinPublishTime` | 把发布时间置顶到内容元信息 | boolean | `false` | true / false |
| zhihuWide | `collapseAllButton` | 常驻「收起全部回答 / 评论」按钮 | boolean | `false` | true / false |
| zhihuWide | `expandQuestionDescription` | 默认展开问题描述（可在页面上手动收起） | boolean | `false` | true / false |
| zhihuWide | `removeLoginModal` | 未登录时移除登录弹窗与登录遮罩 | boolean | `true` | true / false |
| zhihuWide | `cleanSearch` | 净化搜索框（隐藏热门搜索与占位推荐） | boolean | `true` | true / false |
| zhihuWide | `cleanHighlightLink` | 移除正文中的搜索高亮链接（还原为普通文本） | boolean | `true` | true / false |
| zhihuWide | `directExternalLinks` | 站外链接直跳（解码 link.zhihu.com 跳转） | boolean | `false` | true / false |
| zhihuWide | `blockedUsers` | 屏蔽用户（每行一个用户名） | list | `[]` | 多行文本（每行一条） |
| zhihuWide | `blockedKeywords` | 屏蔽关键词（每行一个关键词） | list | `[]` | 多行文本（每行一条） |
| zhihuWide | `blockKeywordsInComments` | 评论命中屏蔽词时折叠为可点击显示 | boolean | `true` | true / false |
| zhihuWide | `blockVideo` | 屏蔽视频内容（信息流 / 搜索 / 问题页） | boolean | `false` | true / false |
| zhihuWide | `blockArticles` | 屏蔽文章内容（信息流 / 搜索等） | boolean | `false` | true / false |
| zhihuWide | `blockPins` | 屏蔽想法内容 | boolean | `false` | true / false |
| zhihuWide | `blockYanXuan` | 屏蔽盐选 / 付费推广内容 | boolean | `false` | true / false |
| zhihuWide | `blockFollowReasons` | 屏蔽关注页动态（赞同了 / 关注了 XX） | boolean | `false` | true / false |
| zhihuWide | `blockHotNonQuestion` | 热榜仅保留问题条目（隐藏文章 / 直播 / 广告等） | boolean | `false` | true / false |
| zhihuWide | `blockSearchPromos` | 净化搜索结果（隐藏相关搜索 / 杂志 / 推广卡片） | boolean | `false` | true / false |
<!-- END:MODULE_DOCS -->

## 生效判定与黑名单

模块在当前页面生效需同时满足：

```text
模块开关开启 && 非本机 / 内网地址 && （未声明 hosts 或当前域名命中 hosts）&& 不在本模块黑名单
```

- **站点专属模块**（`hosts` 非空）：面板不显示模块黑名单，作用域由 `hosts` 限定（含子域名）。
- **全站模块**（目前仅回到顶部 `backToTop`）：面板提供本模块黑名单，规则支持：
  - `example.com`：匹配 `example.com` 及其子域名；
  - `*.example.com`：匹配子域名；
  - `*`：匹配所有站点。
- **本机地址**：`localhost`、`127.0.0.1`、`::1`、内网 IP（`10.x` / `172.16-31.x` / `192.168.x` / `169.254.x` / `0.x`）、`*.local` / `*.lan` / `*.home` / `*.arpa` 与 `file:` 页面上所有功能自动禁用（设置面板仍可打开）。

设置面板中每个模块区块带启用开关、专属设置与当前网站状态标签；回到顶部区块另有「加入 / 移出黑名单」快捷按钮。修改后点「保存」写入配置，非法输入或越界数值按设置声明的范围修正并提示修正项数；关闭开关、拉黑或作用域不命中时，对应模块的定时器、DOM 观察器、事件监听与页面样式会真正撤销。

## 旧版配置兼容

读取到旧版本存储时自动归一为当前结构并写回 `wb_web_customizer_config_v2`（旧键保留）：

- **v1 扁平配置**：`wb_web_customizer_config_v1` / `wb_backtop_config_v1` 的 `features` 开关、`showThreshold`、`btnPos`、`blacklist`、`theme`、`debug` 迁移为模块化配置；两个旧键并存时合并（主配置覆盖较早的独立键，独立键独有的字段保留）。
- **旧字段回收**：旧全局黑名单并入全站模块黑名单；与站点专属模块作用域有交集的旧模块 / 全局黑名单条目转为关闭该模块（无按子域名单独禁用的表达位）；已移除模块（如独立 `scrollGuard`）的命名空间在写回时清理。
- **模块专属迁移**：由各模块的 `migrate(m, ctx)` 钩子负责，例如旧独立 `scrollGuard` 的开关 / 阈值并入 `xueqiuWide` 防跳顶设置（已有新键优先）；旧 schema 配置中 `zhihuWide.contentWidth === 800` 一次性升级为 `850`、`xSidebarHide.mainWidth === 0` 一次性升级为 `720`（升级后再手动设回 800 / 0 保持不变）。
- **宽松解析**：模块开关与布尔设置兼容 `0 / 1` 与 `"true" / "false"`；字符串数字按数字解析；配置整体是 JSON 字符串时先解析；`btnPos` 非数字或残缺时回退默认位置。

## 备份与恢复

每个脚本变体在 Tampermonkey 中拥有独立存储空间（键名相同也不共享）；更换电脑或迁移浏览器时，在 Tampermonkey「实用工具」中导出 / 导入脚本数据，或使用「备份 / 恢复」功能。
