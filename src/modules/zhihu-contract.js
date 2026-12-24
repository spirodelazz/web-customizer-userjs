  /* ==========================================================
 * 十五、模块：知乎优化（配置命名空间 modules.zhihuWide）
 * 隐藏右侧栏 + 自定义中间内容宽度（支持按页面类型覆盖）
   * ----------------------------------------------------------
   * 代码按职责拆分为同目录下多个分片（构建时按序拼接到同一 IIFE）：
   *   zhihu-contract.js  选择器 / 站点结构契约表 / 共享状态 / 几何兜底实例
   *   zhihu-base.css     基础样式（隐藏侧栏、左导航、外壳、问题头部、卡片…）
   *   zhihu-width.css    动态宽度样式（CSS 变量、主栏 / 头部 / 个人主页版心）
   *   zhihu-style.js     CSS 模板展开与样式表注入
   *   zhihu-shell.js     新版 UI 识别、外壳收口、左导航 / 创作按钮 / 卡片模式
   *   zhihu-route.js     问题路由标记、头部居中测量、history 钩子、早期预注入
   *   zhihu-apply.js     DOM 变更过滤、样式应用调度、路由切换、停用清理
   *   zhihu-diag.js      结构契约自检与诊断快照（__wbZhDiag / 面板导出）
   *   zhihu-wide.js      模块声明与激活 / 清理入口
   * ----------------------------------------------------------
   * 两层布局策略：
   * 1) 精确选择器：按页面枚举主栏 / 侧栏类名，纯 CSS 隐藏并调整宽度；
   *    另见 ZH_STRUCTURE 结构契约表（诊断快照逐项输出命中数与矩形）。
   * 2) 几何兜底：站点改版换掉类名时，只在页面级布局层（body 往下 5 层、
   *    宽 ≥900px、高 ≥200px、子元素 ≤40）扫描「左宽右窄且垂直并排」的两列，
   *    给侧栏 / 主栏打上 data-wb-zh-side / data-wb-zh-main 标记。弹窗、抽屉
   *    内部一律跳过；标记复检 / 扫描降频（仅旧版 UI 启用）。
 * 左侧导航（新版 LeanAppHeaderBar 外壳左栏 aside > nav）默认永久隐藏：
 * 运行期只作用于脚本识别并打上 data-wb-zh-rail="1" 的左导航（document-start
 * 首帧尚无标记时由 data-wb-zh-nav="boot" 临时兜底）；新版收口左栏槽位与外壳
 * 占位，旧版用 visibility 保留原生占位；隐藏导航里的原生「创作」按钮保持可见
 * 并固定到右下角（替代看山悬浮按钮）。
   * 宽度设置写入动态样式：
   *   新版 UI 栏宽由 html CSS 变量驱动，直接覆写变量并同步主列 / 头部 / 主页；
   *   旧版 UI：0 = 自适应，>0（默认 850）= 固定宽度居中。
   * 问题页在 DOM 中存在两份头部：
   *   首屏可见的是 .QuestionPage 直接子级、直接包含 <h1> 的整块（约束到版心）；
   *   顶栏 header.LeanAppHeaderBar 内的 .PageHeader 是滚动吸顶副本（绝对定位
   *   容器原生从 Logo 右侧开始且宽度偏窄，按 --wb-zh-qhead-left 对齐回答主列）。
   *   路由标记 html[data-wb-zh-q="1"] 由路径、点击预置与页面世界 history 钩子维持。
 * 卡片式分隔：首页动态 / 问题页回答 / 个人主页动态 / 搜索卡片 / 热榜条目成为
 * 独立简约卡片（12px 圆角 + 1px 细边框 + 12px 间距，无阴影与悬停动效），
 * 信息流与问题回答可分别开关；另提供可选的字号 / 行高阅读排版。
 * 问题页支持双击左键收起全部展开态回答（可在面板关闭），优先触发原生
 * [data-zop-retract-question]「收起」按钮并兼容 .ContentItem-more，
 * 跳过弹窗、输入区与交互控件。
 * 问题页 / 推荐页支持进入后默认收起回答；推荐页另支持左键单击两侧空白处，
 * 快捷收起当前可视回答及其已展开评论。
 * 页面类型由 zhClassifyRoute() 统一判定并写入 html[data-wb-zh-page]，宽度覆盖、
 * 路由联动、诊断与 CSS 作用域共用同一份页面状态。
   * 变更订阅按区域过滤：正文、卡片内部、评论区与弹窗刷新不触发防抖调度。
   * 模块关闭 / 非知乎域名时撤下样式表、标记与导航状态，页面还原原状。
   * ========================================================== */
  var ZH_STYLE_ID = "wb-zh-wide-style";
  var ZH_DYN_ID = "wb-zh-wide-dyn";
  var ZH_EARLY_ID = "wb-zh-wide-early";

  // 模块默认值与设置声明：defineModule 与 document-start 早期注入共用同一份元数据，
  // 避免早期配置解析各自维护默认值 / 类型 / 范围（如 contentWidth 0..2000）
  var ZH_WIDE_DEFAULTS = {
    contentWidth: 850,
    questionWidth: 0,
    feedWidth: 0,
    profileWidth: 0,
    articleWidth: 0,
    hideSideNav: true,
    doubleClickCollapse: true,
    autoCollapseAnswers: true,
    sideClickCollapse: true,
    cardStyle: true,
    feedCardStyle: true,
    answerCardStyle: true,
    readerFontSize: 0,
    readerLineHeight: 0
  };
  var ZH_WIDE_SETTINGS = [
    { key: "contentWidth", label: "全局默认内容宽度 (px，0=自适应铺满)：", min: 0, max: 2000, step: 10 },
    { key: "questionWidth", label: "问题页覆盖宽度 (px，0=跟随全局)：", min: 0, max: 2000, step: 10 },
    { key: "feedWidth", label: "首页 / 搜索 / 热榜 / 专栏列表覆盖宽度 (px，0=跟随全局)：", min: 0, max: 2000, step: 10 },
    { key: "profileWidth", label: "用户 / 机构主页覆盖宽度 (px，0=跟随全局)：", min: 0, max: 2000, step: 10 },
    { key: "articleWidth", label: "专栏文章页覆盖宽度 (px，0=跟随全局)：", min: 0, max: 2000, step: 10 },
    { key: "hideSideNav", label: "隐藏左侧导航（创作按钮移到右下角）", type: "boolean" },
    { key: "doubleClickCollapse", label: "双击左键收起所有回答（问题页）", type: "boolean" },
    { key: "autoCollapseAnswers", label: "默认收起回答（问题页 / 推荐页）", type: "boolean" },
    { key: "sideClickCollapse", label: "推荐页单击两侧空白处收起当前回答 / 评论", type: "boolean" },
    { key: "cardStyle", label: "总开关：卡片式分隔", type: "boolean" },
    { key: "feedCardStyle", label: "信息流 / 搜索 / 热榜卡片样式", type: "boolean" },
    { key: "answerCardStyle", label: "问题回答卡片样式", type: "boolean" },
    { key: "readerFontSize", label: "回答 / 文章正文字号 (px，0=默认)：", min: 0, max: 24, step: 1 },
    { key: "readerLineHeight", label: "回答 / 文章行高倍率 (0=默认，如 1.8)：", min: 0, max: 3, step: 0.1 }
  ];

  // 各页面右侧栏（含旧版 / 新版类名，只隐藏不删除 DOM）
  var ZH_SIDE_SEL = [
    ".GlobalSideBar",
    '[class*="CreatorEntrance"]',
    ".Topstory-sideColumn",
    ".Topstory-sidebar",
    ".Question-sideColumn",
    ".QuestionHeader-side",
    ".Question-sidebar",
    ".Profile-sideColumn",
    ".Profile-sidebar",
    ".Search-sideColumn",
    ".SearchMain + div",
    ".SearchSideBar",
    ".SearchSideBar-fallback",
    ".Post-Side",
    ".Post-SideColumn",
    ".Post-SideActions",
    ".Post-Sub",
    ".Post-Row-Content-right",
    ".CollectionsDetailPage-side",
    ".CollectionsDetailPage-sideColumn",
    ".CollectionsDetailPage-sidebar",
    '[data-za-detail-view-path-module="RightSideBar"]'
  ].join(",");

  // 各页面中间内容区
  var ZH_MAIN_SEL = [
    ".Topstory-mainColumn",
    ".Question-mainColumn",
    ".Profile-mainColumn",
    ".SearchMain",
    ".Post-Main",
    ".Post-RichTextContainer",
    ".CollectionsDetailPage-mainColumn",
    ".HotList"
  ].join(",");
  var ZH_MAIN_SELS = ZH_MAIN_SEL.split(",");

  // 外层布局容器：固定宽度时需要放开原有上限才能居中
  var ZH_CONTAINER_SEL = [
    ".Topstory-container",
    ".Question-main",
    ".QuestionPage > div:has(.Question-mainColumn)",
    ".Profile-main",
    ".Search-container",
    ".CollectionsDetailPage"
  ].join(",");

  // 问题页内部仍按旧版心（约 694px）约束的子区块：问题头部子块、回答区、卡片与
  // 「查看全部回答」分隔线（.ViewAll）统一铺满所在容器宽度（头部整行、回答区按配置宽度）。
  var ZH_QUESTION_FILL_SEL = [
    ".QuestionPage .QuestionHeader-content",
    ".QuestionPage .QuestionHeader-main",
    ".QuestionPage .QuestionHeader-footer",
    ".QuestionPage .QuestionHeader-footer-inner",
    ".QuestionPage .QuestionHeader-footer-main",
    ".QuestionPage .QuestionAnswer-content",
    ".QuestionPage .MoreAnswers",
    ".QuestionPage .List",
    ".QuestionPage .List-item",
    ".QuestionPage .Card",
    ".QuestionPage .ContentItem",
    ".QuestionPage .RichContent",
    ".QuestionPage .RichContent-inner",
    ".QuestionPage .ListShortcut",
    ".QuestionPage .ViewAll"
  ].join(",");

  // 问题页回答「收起」按钮作用域：真实知乎展开态使用
  // [data-zop-retract-question]（底部固定栏 / 吸底悬浮栏），旧版或兼容路径
  // 仍可能是 .RichContent 内的 .ContentItem-more「收起」按钮。
  var ZH_ANSWER_COLLAPSE_SEL = [
    "[data-zop-retract-question]",
    ".QuestionPage .RichContent .ContentItem-more",
    ".Question-mainColumn .RichContent .ContentItem-more",
    "[data-wb-zh-main] .RichContent .ContentItem-more"
  ].join(",");

  // 双击收起手势的忽略区域：交互控件、编辑区、顶栏与弹窗不触发
  var ZH_DBLCLICK_IGNORE_SEL = [
    "a",
    "button",
    "input",
    "textarea",
    "select",
    "option",
    "label",
    "summary",
    "[contenteditable]",
    '[role="button"]',
    '[role="tab"]',
    '[role="menuitem"]',
    "header.LeanAppHeaderBar",
    "header.AppHeader",
    "#AnswerFormPortalContainer"
  ].join(",");

  // 自动收起观察器只关心回答内容 / 卡片节点新增，避免无关 DOM 变更触发扫描
  var ZH_COLLAPSE_WATCH_SEL = [
    ".RichContent",
    ".RichContent-inner",
    ".ContentItem",
    ".AnswerItem",
    ".AnswerCard",
    ".TopstoryItem",
    ".List-item",
    "[data-zop-retract-question]",
    ".ContentItem-more",
    ".Comments-container"
  ].join(",");

  var ZH_DENY_SEL = '[role="dialog"],[aria-modal="true"],[class*="Modal"],' +
    '[class*="modal"],[class*="Drawer"],[class*="drawer"],[class*="Popup"],' +
    '[class*="popup"]';

  // 右下角看山悬浮按钮（真实类名 .CornerButtons--kanshan / .CornerAnimayedFlex--kanshan）
  var ZH_KANSHAN_SEL = [
    ".CornerButtons--kanshan",
    ".CornerAnimayedFlex--kanshan",
    '[class*="CornerButtons"][class*="kanshan"]',
    '[class*="CornerButtons"][class*="Kanshan"]',
    '[class*="CornerButtons"] [class*="kanshan"]',
    '[class*="CornerButtons"] [class*="Kanshan"]',
    '.CornerButtonsGroup button[aria-label*="看山"]',
    '.CornerButtonsGroup button[data-tooltip*="看山"]'
  ].join(",");

  // 站点结构契约表：记录脚本依赖的关键 DOM 结构与对应选择器，诊断快照逐项输出
  // 命中数量、所属页面组与首个元素矩形，站点改版时一眼看出哪类页面断在哪一项
  var ZH_STRUCTURE = [
    {
      group: "common",
      key: "topbar",
      label: "新版顶栏",
      sel: "header.LeanAppHeaderBar",
      note: "新版 UI 应用栏（旧版为 header.AppHeader）"
    },
    {
      group: "common",
      key: "topbarOld",
      label: "旧版顶栏",
      sel: "header.AppHeader",
      note: "旧版 UI 应用栏"
    },
    {
      group: "question",
      key: "topbarRow",
      label: "顶栏内容行",
      sel: "header.LeanAppHeaderBar > div",
      note: "自带滚动条补偿负外边距，宽度通常比 clientWidth 大（记入 --wb-zh-sbw）"
    },
    {
      group: "question",
      key: "pageHeaderCopy",
      label: "顶栏 .PageHeader（吸顶头部副本）",
      sel: "header.LeanAppHeaderBar .PageHeader",
      note: "滚动吸顶用副本，首屏常被顶栏 overflow 裁剪，不是首屏可见头部"
    },
    {
      group: "question",
      key: "pageHeaderWrap",
      label: "顶栏 PageHeader 定位容器",
      sel: "header.LeanAppHeaderBar > div > div:has(.PageHeader)",
      note: "原生从 Logo 右侧开始；脚本按回答主列左边界对齐并约束宽度"
    },
    {
      group: "question",
      key: "visibleQuestionHeader",
      label: "首屏可见问题头部",
      sel: ".QuestionPage > div:has(> h1)",
      note: "QuestionPage 直接子级、直接包含 h1 的整块（标题 / 描述 / 操作栏）"
    },
    {
      group: "question",
      key: "mainColumn",
      label: "回答主列",
      sel: ".Question-mainColumn",
      note: "按配置宽度 --wb-zh-w 居中"
    },
    {
      group: "common",
      key: "leftRail",
      label: "左侧导航",
      sel: "aside:has(nav)",
      note: "默认隐藏；脚本识别后会打上 data-wb-zh-rail='1'，仅该标记参与稳定态隐藏"
    },
    {
      group: "common",
      key: "railMark",
      label: "左侧导航标记",
      sel: "[data-wb-zh-rail='1']",
      note: "稳定态左导航隐藏 / 创作按钮定位的唯一作用域"
    },
    {
      group: "feed",
      key: "hotList",
      label: "热榜主列",
      sel: ".HotList",
      note: "按配置宽度居中并套用卡片样式"
    },
    {
      group: "common",
      key: "shell",
      label: "新版外壳标记",
      sel: "[data-wb-zh-shell='1']",
      note: "从左侧导航与主列共同祖先识别，左栏槽位零宽、主区占满"
    },
    {
      group: "common",
      key: "createButton",
      label: "原生创作按钮",
      sel: "[data-wb-zh-create='1']",
      note: "隐藏左导航中保持可见并固定右下角"
    },
    {
      group: "question",
      key: "questionPage",
      label: "问题页外框",
      sel: ".QuestionPage",
      note: "按配置宽度 + 两侧原生 padding 收进版心并居中"
    },
    {
      group: "question",
      key: "questionSide",
      label: "问题页右侧栏",
      sel: ".Question-sideColumn,.Question-sidebar,.QuestionHeader-side",
      note: "精确选择器与几何兜底共同隐藏"
    },
    {
      group: "question",
      key: "questionEditor",
      label: "写回答编辑器门户",
      sel: "#AnswerFormPortalContainer",
      note: "按版心宽度与两侧留白对齐问题头部 / 回答列"
    },
    {
      group: "feed",
      key: "topstoryMain",
      label: "首页主列",
      sel: ".Topstory-mainColumn",
      note: "首页关注 / 推荐信息流主列"
    },
    {
      group: "feed",
      key: "topstoryContainer",
      label: "首页外壳",
      sel: ".Topstory-container",
      note: "隐藏右侧栏后放开原宽度上限"
    },
    {
      group: "feed",
      key: "hotItem",
      label: "热榜条目",
      sel: ".HotItem",
      note: "铺满主列并套用卡片样式"
    },
    {
      group: "profile",
      key: "profileMain",
      label: "用户主页主列",
      sel: ".Profile-mainColumn",
      note: "动态列表所在主列"
    },
    {
      group: "profile",
      key: "profileContainer",
      label: "用户主页外壳",
      sel: ".Profile-main",
      note: "主列 + 头部同宽居中"
    },
    {
      group: "profile",
      key: "profileHeader",
      label: "用户主页头部",
      sel: "#ProfileHeader",
      note: "头部外框与吸顶头部插槽对齐"
    },
    {
      group: "search",
      key: "searchMain",
      label: "搜索主列",
      sel: ".SearchMain",
      note: "搜索结果主列"
    },
    {
      group: "search",
      key: "searchContainer",
      label: "搜索外壳",
      sel: ".Search-container",
      note: "搜索主列 + 右侧栏容器"
    },
    {
      group: "article",
      key: "postMain",
      label: "专栏文章主列",
      sel: ".Post-Main",
      note: "专栏文章正文列"
    },
    {
      group: "article",
      key: "postContent",
      label: "专栏文章正文",
      sel: ".Post-RichTextContainer",
      note: "正文宽度与阅读排版作用域"
    },
    {
      group: "other",
      key: "collectionsMain",
      label: "收藏页主列",
      sel: ".CollectionsDetailPage-mainColumn",
      note: "收藏详情主列"
    }
  ];

  // 几何兜底：布局层几何扫描 / 标记复检 / 清理统一交给共享模块
  var zhGeo = wbLayoutGeometry({
    sideAttr: "data-wb-zh-side",
    mainAttr: "data-wb-zh-main",
    doneAttr: "data-wb-zh-done",
    denySel: ZH_DENY_SEL,
    scanDepth: 5,
    maxChildren: 40,
    tag: "zhihuWide"
  });

  var zhCheckAt = 0;        // 上次标记复检时间
  var zhScanAt = 0;         // 上次几何扫描时间
  var zhScanHit = false;    // 上次扫描是否命中（未命中降频）
  var zhDisplayDirty = true; // 窗口缩放 / 路由切换后需重新判定主栏 display
  var zhCreateEl = null;    // 隐藏左导航里的原生「创作」按钮（固定到右下角）
  var zhRailEl = null;      // 已识别的左侧导航（稳定态 CSS 只作用于该元素标记）
  var zhNewUi = false;      // 当前页面是否为新版 LeanAppHeaderBar + CSS 变量布局
  var zhLastRoute = null;   // 最近一次应用样式时的路由（pathname + search）
  var zhAnticipateTimer = null; // 点击问题链接预置路由标记后的校验定时器
  var zhRouteGraceUntil = 0; // 路由切换后的宽限期：期间 DOM 变更立即应用，不等防抖
  var zhMeasureDirty = true; // 尺寸 / 路由变化后需要重新测量头部与主列
  var zhMeasuredRow = null;
  var zhMeasuredHead = null;
  var zhMeasuredMain = null;
  var zhDiagEvents = [];    // 诊断事件环形缓冲（路由 / 应用状态变化各记一条）
  var zhDiagLastKey = "";   // 上一条诊断事件的去重 key
