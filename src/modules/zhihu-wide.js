  /* ==========================================================
   * 十五、模块：知乎优化（配置命名空间 modules.zhihuWide）
   * 隐藏右侧栏 + 自定义中间内容宽度（内嵌能力，无独立开关）
   * ----------------------------------------------------------
   * 两层策略：
   * 1) 精确选择器：按页面枚举主栏 / 侧栏类名，纯 CSS 隐藏并调整宽度：
   *    首页/关注  Topstory-container > Topstory-mainColumn + Topstory-sideColumn / GlobalSideBar
   *    问题页     QuestionPage > div > Question-mainColumn + Question-sideColumn /
   *               QuestionHeader-side（问题头部在 QuestionDescription 内，回答区内部
   *               QuestionAnswer-content / Card 等原为约 694px 定宽，需一并放开铺满）
   *    用户主页   Profile-main / #ProfileHeader > Profile-mainColumn + Profile-sideColumn
   *    搜索页     SearchMain + Search-sideColumn / SearchSideBar
   *    专栏页     Post-Main / Post-RichTextContainer + Post-Side / Post-SideColumn
   *    收藏页     CollectionsDetailPage > CollectionsDetailPage-mainColumn
   *    另含通用右侧栏标记 [data-za-detail-view-path-module="RightSideBar"]。
   * 2) 几何兜底：站点改版换掉类名时，只在页面级布局层（body 往下 5 层、
   *    宽 ≥900px、高 ≥200px、子元素 ≤40）扫描「左宽右窄且垂直并排」的两列，
   *    给侧栏 / 主栏打上 data-wb-zh-side / data-wb-zh-main 标记。弹窗、抽屉
   *    内部一律跳过；标记每 1s 复检，布局不符合时自动撤销（仅旧版 UI 启用）。
   * 左侧导航（新版 LeanAppHeaderBar 布局的外壳左栏 aside > nav）默认永久隐藏：
   * 定位到外壳后把左栏槽位收成零宽、其余占位项隐藏，主内容区铺满视口；旧版用
   * visibility 保留原生占位。隐藏导航里的原生「创作」按钮单独保持可见并固定到
   * 右下角（原位由看山悬浮按钮让出，看山按钮隐藏），保留原生点击与创作菜单。
   * 宽度设置写入动态样式表：
   *   新版 UI 栏宽全部由 html 上的 CSS 变量驱动（--container-width /
   *   --container-main-column-width / --container-main-column-padding-x /
   *   --right-sidebar-width / --container-gap / --sidenav-width），直接覆写变量
   *   并同步主列 / 问题头部 / 个人主页宽度，避免只改元素宽被外壳变量与网格轨道
   *   再次压缩；内容宽度按 100vw - 48px 收缩兜底，防止 overflow-x:clip 裁切。
   *   旧版 UI：0 = 自适应（隐藏侧栏后主栏铺满原页面容器），>0（默认 900）=
   *   固定像素宽度并居中（容器放开原上限，窄视口按 100% 收缩）。
   * 新版 UI 的问题头部（标题 / 描述 / 操作按钮）位于顶栏 header.LeanAppHeaderBar 内的
   * .PageHeader，其绝对定位容器原生从 Logo 右侧（x=83）开始、宽度偏窄；脚本把该容器
   * 宽度设为 --wb-zh-w，并按实测回答主列左边界（--wb-zh-qhead-left）对齐，使问题头部
   * 与回答主列同宽同左边界（CSS 公式按滚动条补偿 --wb-zh-sbw 兜底 SSR 阶段）。路由
   * 标记 html[data-wb-zh-q="1"] 由路径、链接点击预置与页面世界 history 钩子共同维持，
   * 用于首屏 SSR 阶段强制布局变量。
   * 卡片式分隔：首页动态 / 问题页回答 / 个人主页动态 / 搜索结果卡片各自成为
   * 独立简约卡片（12px 圆角 + 1px 细边框 + 12px 间距，无阴影与悬停动效）。
   * 变更订阅按区域过滤：正文、卡片内部、评论区与弹窗的刷新不触发防抖调度。
   * 模块关闭 / 不在知乎域名时撤下样式表、标记与导航显隐状态，页面还原原状。
   * ========================================================== */
  var ZH_STYLE_ID = "wb-zh-wide-style";
  var ZH_DYN_ID = "wb-zh-wide-dyn";
  var ZH_EARLY_ID = "wb-zh-wide-early";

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

  var ZH_DENY_SEL = '[role="dialog"],[aria-modal="true"],[class*="Modal"],' +
    '[class*="modal"],[class*="Drawer"],[class*="drawer"],[class*="Popup"],' +
    '[class*="popup"]';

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

  var zhScheduleTimer = null; // DOM 变更合并定时的句柄（停用时取消）
  var zhCheckAt = 0;        // 上次标记复检时间
  var zhScanAt = 0;         // 上次几何扫描时间
  var zhScanHit = false;    // 上次扫描是否命中（未命中降频）
  var zhDisplayDirty = true; // 窗口缩放 / 路由切换后需重新判定主栏 display
  var zhCreateEl = null;    // 隐藏左导航里的原生「创作」按钮（固定到右下角）
  var zhNewUi = false;      // 当前页面是否为新版 LeanAppHeaderBar + CSS 变量布局
  var zhLastRoute = null;   // 最近一次应用样式时的路由（pathname + search）
  var zhAnticipateTimer = null; // 点击问题链接预置路由标记后的校验定时器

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

  // DOM 变更过滤：这些区域内部只会发生内容刷新（点赞/评论数、展开评论、富文本内嵌
  // 组件、弹窗等），卡片与页面布局本身不变，无需重新应用样式或触发几何扫描。
  // 目标元素落在其中（含自身）的 childList 变更视为无关。
  var ZH_MUTATION_IGNORE_SEL = [
    ".RichContent",
    ".Post-RichText",
    ".Comments-container",
    ".CommentContent",
    ".ContentItem-actions",
    ".ContentItem-meta",
    ".ContentItem-time",
    ".ContentItem-status",
    ".AuthorInfo",
    ".List-item",
    ".TopstoryItem",
    ".AnswerCard",
    ".AnswerItem",
    ".SearchResult-Card",
    ".ContentItem",
    ".HotList-list",
    ".HotItem",
    ZH_DENY_SEL
  ].join(",");
  // 整块增删时直接忽略的节点：单条卡片、答案内容区以及脚本样式标签
  var ZH_MUTATION_IGNORE_NODE_SEL = [
    ".List-item",
    ".TopstoryItem",
    ".AnswerCard",
    ".AnswerItem",
    ".SearchResult-Card",
    ".ContentItem",
    ".HotItem",
    ".RichContent",
    ".Comments-container",
    "script",
    "style",
    "link",
    "template"
  ].join(",");

  function zhMutationsRelevant(records) {
    return mutationRelevant(records, {
      ignoreTargetSel: ZH_MUTATION_IGNORE_SEL,
      ignoreNodeSel: ZH_MUTATION_IGNORE_NODE_SEL,
      // 地址已切换时即使变更批次落在忽略区域也要立刻派发，保证问题路由标记
      // 在路由切换后的首批 DOM 变更（哪怕被过滤）中也能及时置位
      force: function () {
        return (location.pathname + location.search) !== zhLastRoute;
      }
    });
  }

  /* ---------------- 新版 UI（LeanAppHeaderBar）布局识别与外壳收口 ---------------- */
  function zhHasAttrMap() {
    return document.querySelectorAll(
      "[data-wb-zh-shell],[data-wb-zh-main-shell],[data-wb-zh-rail-slot],[data-wb-zh-shell-extra]");
  }

  function zhSetFlag(el, attr, on) {
    if (!el) return;
    if (on) {
      if (el.getAttribute(attr) !== "1") el.setAttribute(attr, "1");
    } else if (el.hasAttribute(attr)) {
      el.removeAttribute(attr);
    }
  }

  function zhClearShellMarks() {
    var list = zhHasAttrMap();
    for (var i = 0; i < list.length; i++) {
      list[i].removeAttribute("data-wb-zh-shell");
      list[i].removeAttribute("data-wb-zh-main-shell");
      list[i].removeAttribute("data-wb-zh-rail-slot");
      list[i].removeAttribute("data-wb-zh-shell-extra");
    }
  }

  // 新版顶栏 header.LeanAppHeaderBar；旧版顶栏 header.AppHeader；两者都缺失时
  // 用「aside 左导航 + React #root / main.App-main」兜底（脚本自己也注入
  // --container-width 等变量，不能再拿变量是否存在做判据）
  function zhDetectNewUi() {
    if (document.querySelector("header.LeanAppHeaderBar")) return true;
    if (document.querySelector("header.AppHeader")) return false;
    if (!document.querySelector("aside nav")) return false;
    return !!document.querySelector("#root, main.App-main");
  }

  function zhSyncUiMode() {
    var root = document.documentElement;
    if (!root) return false;
    var isNew = zhDetectNewUi();
    zhNewUi = isNew;
    if (isNew) {
      if (root.getAttribute("data-wb-zh-new") !== "1") root.setAttribute("data-wb-zh-new", "1");
    } else if (root.hasAttribute("data-wb-zh-new")) {
      root.removeAttribute("data-wb-zh-new");
    }
    return isNew;
  }

  function zhFindMainRef() {
    var sels = ZH_MAIN_SEL.split(",");
    for (var i = 0; i < sels.length; i++) {
      var list;
      try {
        list = document.querySelectorAll(sels[i]);
      } catch (e) {
        continue;
      }
      for (var j = 0; j < list.length; j++) {
        var el = list[j];
        if (el.closest && el.closest(ZH_DENY_SEL)) continue;
        var r = el.getBoundingClientRect();
        if (r.width >= 120 && r.height >= 60) return el;
      }
    }
    return null;
  }

  function zhFindLeftRail() {
    var list = document.querySelectorAll("aside");
    for (var i = 0; i < list.length; i++) {
      var el = list[i];
      if (el.getAttribute("data-za-detail-view-path-module")) continue;
      if (!el.querySelector("nav")) continue;
      if (el.closest && el.closest(ZH_DENY_SEL)) continue;
      return el;
    }
    return null;
  }

  function zhDirectChildUnder(ancestor, node) {
    if (!ancestor || !node || !ancestor.contains(node)) return null;
    var cur = node;
    while (cur.parentElement && cur.parentElement !== ancestor) cur = cur.parentElement;
    return cur.parentElement === ancestor ? cur : null;
  }

  // 从左侧导航与主栏向上找共同的外壳（flex / grid，且左栏与主栏分属不同子分支），
  // 返回 { shell, leftBranch, mainBranch }
  function zhFindShell(rail, mainRef) {
    if (!rail || !mainRef) return null;
    var vw = window.innerWidth || document.documentElement.clientWidth || 0;
    var ancestor = rail.parentElement;
    for (var depth = 0; ancestor && depth < 16; depth++, ancestor = ancestor.parentElement) {
      if (ancestor === document.body || ancestor === document.documentElement) break;
      if (!ancestor.contains(mainRef)) continue;
      var leftBranch = zhDirectChildUnder(ancestor, rail);
      var mainBranch = zhDirectChildUnder(ancestor, mainRef);
      if (!leftBranch || !mainBranch || leftBranch === mainBranch) continue;
      var r = ancestor.getBoundingClientRect();
      if (!r || r.width < Math.max(320, vw * 0.5)) continue;
      var disp = "";
      try {
        disp = getComputedStyle(ancestor).display;
      } catch (e) {
        disp = "";
      }
      if (!/flex|grid/.test(disp)) continue;
      return { shell: ancestor, leftBranch: leftBranch, mainBranch: mainBranch };
    }
    return null;
  }

  // 给外壳及其直接子项打标：左栏槽位零宽（保留其中原生创作按钮 fixed 可见）、
  // 主内容区占据整行、其余占位项 / 右栏隐藏
  function zhMarkNewShell() {
    var rail = zhFindLeftRail();
    var mainRef = zhFindMainRef();
    var info = zhFindShell(rail, mainRef);
    var shell = info ? info.shell : null;
    var mainBranch = info ? info.mainBranch : null;
    var railBranch = info ? info.leftBranch : null;
    var extras = [];
    if (shell) {
      for (var i = 0; i < shell.children.length; i++) {
        var kid = shell.children[i];
        if (kid !== mainBranch && kid !== railBranch) extras.push(kid);
      }
    }
    var marked = zhHasAttrMap();
    for (var j = 0; j < marked.length; j++) {
      var el = marked[j];
      zhSetFlag(el, "data-wb-zh-shell", el === shell);
      zhSetFlag(el, "data-wb-zh-main-shell", el === mainBranch);
      zhSetFlag(el, "data-wb-zh-rail-slot", el === railBranch);
      zhSetFlag(el, "data-wb-zh-shell-extra", extras.indexOf(el) >= 0);
    }
    if (shell) {
      zhSetFlag(shell, "data-wb-zh-shell", true);
      zhSetFlag(mainBranch, "data-wb-zh-main-shell", true);
      zhSetFlag(railBranch, "data-wb-zh-rail-slot", true);
      for (var k = 0; k < extras.length; k++) zhSetFlag(extras[k], "data-wb-zh-shell-extra", true);
    }
  }

  /* ---------------- 问题路由标记 ---------------- */
  // 问题页首屏（SSR）阶段语义类名（.Question-mainColumn / .QuestionPage）可能尚未出现，
  // 布局变量覆写规则挂在路由标记 html[data-wb-zh-q="1"] 上（document-start 置位，并由
  // 问题链接点击预置与页面世界 history 钩子维持）。问题头部保持站点原生整行宽度，
  // 不做 900px 约束。
  function zhIsQuestionPath() {
    return /^\/question(?:\/|$)/.test(location.pathname || "");
  }

  function zhSyncQuestionFlag() {
    var root = document.documentElement;
    if (!root) return;
    if (zhIsQuestionPath()) {
      if (root.getAttribute("data-wb-zh-q") !== "1") root.setAttribute("data-wb-zh-q", "1");
    } else if (zhAnticipateTimer) {
      // 点击问题链接后的等待窗口内（URL 尚未更新），保留预置标记
    } else if (root.hasAttribute("data-wb-zh-q")) {
      root.removeAttribute("data-wb-zh-q");
    }
  }

  // 顶栏 PageHeader 定位容器的居中补偿：父级顶栏内容行比可视版心多出滚动条宽
  // （负外边距补偿），仅靠 50% 居中会偏右半个滚动条宽；写入 --wb-zh-sbw 供 CSS
  // 公式兜底（首帧 / SSR 阶段即可精确居中），并用 --wb-zh-qhead-left 实测对齐回答
  // 主列左边界（语义类名未出现时回退到 CSS 公式）
  function zhSyncSbwVar() {
    var root = document.documentElement;
    if (!root || !root.style) return;
    var row = null;
    try { row = document.querySelector("header.LeanAppHeaderBar > div"); } catch (e) { row = null; }
    if (!row) return;
    var r = row.getBoundingClientRect();
    var cw = root.clientWidth || 0;
    var sbw = r.width - cw;
    if (!(sbw > 0) || sbw > 80) sbw = 0;
    var val = sbw.toFixed(1) + "px";
    if (root.style.getPropertyValue("--wb-zh-sbw") !== val) {
      root.style.setProperty("--wb-zh-sbw", val);
    }
  }

  function zhSyncQuestionHeadOffset() {
    var root = document.documentElement;
    if (!root || !root.style) return;
    zhSyncSbwVar();
    var head = null;
    try { head = document.querySelector("header.LeanAppHeaderBar .PageHeader"); } catch (e) { head = null; }
    var wrap = head && head.parentElement && head.parentElement.parentElement;
    var parent = wrap && wrap.parentElement;
    if (!parent) {
      if (root.style.getPropertyValue("--wb-zh-qhead-left")) {
        root.style.removeProperty("--wb-zh-qhead-left");
      }
      return;
    }
    var pr = parent.getBoundingClientRect();
    var leftVal = "";
    var main = document.querySelector(".Question-mainColumn");
    if (main) {
      var mr = main.getBoundingClientRect();
      if (mr.width > 0 && pr.width > 0) {
        var dx = Math.round((mr.left - pr.left) * 10) / 10;
        if (Math.abs(dx) < 400) leftVal = dx + "px";
      }
    }
    if (leftVal) {
      if (root.style.getPropertyValue("--wb-zh-qhead-left") !== leftVal) {
        root.style.setProperty("--wb-zh-qhead-left", leftVal);
      }
    } else if (root.style.getPropertyValue("--wb-zh-qhead-left")) {
      root.style.removeProperty("--wb-zh-qhead-left");
    }
  }

  function zhEnsureBaseCss() {
    if (!document.head) return;
    if (document.getElementById(ZH_STYLE_ID)) return;
    var style = document.createElement("style");
    style.id = ZH_STYLE_ID;
    style.textContent = [
      // 新版问题页头部：与回答主列同宽同左边界。PageHeader 的绝对定位容器原生从
      // Logo 右侧（x=83）开始、父级顶栏内容行还比可视版心多出滚动条宽（负外边距
      // 补偿），这里把容器宽度设为 --wb-zh-w 并按 --wb-zh-qhead-left 精确对齐回答
      // 主列左边界；JS 尚未测量到主列时用「(父宽 - 滚动条补偿 - 配置宽) / 2」兜底
      'header.LeanAppHeaderBar > div > div:has(.PageHeader){' +
        'left:var(--wb-zh-qhead-left,calc((100% - var(--wb-zh-sbw,0px) - var(--wb-zh-w)) / 2))!important;' +
        'right:auto!important;width:var(--wb-zh-w)!important;' +
        'max-width:100%!important;min-width:0!important;box-sizing:border-box!important;' +
        'transform:none!important;}',
      'header.LeanAppHeaderBar .PageHeader{' +
        'left:0!important;right:0!important;width:auto!important;' +
        'max-width:none!important;min-width:0!important;box-sizing:border-box!important;}',
      ZH_SIDE_SEL + "{display:none!important;}",
      "[data-wb-zh-side]{display:none!important;}",
      // 兜底标记为原 display:block 的主栏改为 flow-root 重建 BFC
      '[data-wb-zh-main="block"]{display:flow-root!important;}',
      // 左侧导航：永久隐藏但用 visibility 保留原生占位（--sidenav-width 参与版心计算，
      // 移出文档流会让顶栏错位）。放开裁剪/层叠上下文，便于内部创作按钮 fixed 到右下角
      'html[data-wb-zh-nav="hide"] aside:has(nav){visibility:hidden!important;' +
        'pointer-events:none!important;overflow:visible!important;' +
        'transform:none!important;filter:none!important;perspective:none!important;' +
        'contain:none!important;will-change:auto!important;z-index:2147482000!important;}',
      'html[data-wb-zh-nav="hide"] aside:has(nav) > div,' +
        'html[data-wb-zh-nav="hide"] aside:has(nav) nav{overflow:visible!important;' +
        'transform:none!important;filter:none!important;perspective:none!important;' +
        'contain:none!important;will-change:auto!important;}',
      // 新版 UI：左栏宽度由 --sidenav-width 参与布局，归零并收掉自身宽度，避免
      // 隐藏后仍占位把内容挤偏（不依赖 data-wb-zh-new，预注入阶段即生效）
      'html[data-wb-zh-nav="hide"]{--sidenav-width:0px!important;}',
      'html[data-wb-zh-nav="hide"] aside:has(nav){' +
        'width:0!important;min-width:0!important;max-width:0!important;flex:0 0 0!important;' +
        'padding-left:0!important;padding-right:0!important;margin-left:0!important;' +
        'margin-right:0!important;border-left:0!important;border-right:0!important;' +
        'box-sizing:border-box!important;}',
      // 新版 UI 外壳（左侧导航 + 间隔 + 内容容器 + 右栏）：主内容区占满整行，
      // 左栏槽位收成零宽，其余占位项隐藏
      'html[data-wb-zh-new="1"] [data-wb-zh-shell="1"]{display:flex!important;' +
        'flex-direction:row!important;flex-wrap:nowrap!important;gap:0!important;' +
        'column-gap:0!important;width:100%!important;min-width:0!important;' +
        'max-width:100%!important;box-sizing:border-box!important;overflow-x:clip!important;}',
      'html[data-wb-zh-new="1"] [data-wb-zh-shell="1"] > [data-wb-zh-main-shell="1"]{' +
        'flex:1 1 100%!important;width:100%!important;min-width:0!important;' +
        'max-width:100%!important;margin-left:0!important;margin-right:0!important;}',
      'html[data-wb-zh-new="1"] [data-wb-zh-rail-slot="1"]{flex:0 0 0!important;' +
        'width:0!important;min-width:0!important;max-width:0!important;height:0!important;' +
        'min-height:0!important;margin:0!important;padding:0!important;border:0!important;' +
        'overflow:hidden!important;pointer-events:none!important;}',
      'html[data-wb-zh-new="1"] [data-wb-zh-shell-extra="1"]{display:none!important;}',
      // 左导航里的原生创作按钮：在 hidden 父级里重新可见，固定到右下角（原看山按钮位置）
      'html[data-wb-zh-nav="hide"] aside:has(nav) [data-wb-zh-create="1"]{' +
        'visibility:visible!important;pointer-events:auto!important;' +
        'position:fixed!important;right:24px!important;bottom:24px!important;' +
        'left:auto!important;top:auto!important;margin:0!important;' +
        'width:auto!important;min-width:0!important;max-width:none!important;' +
        'height:auto!important;min-height:0!important;' +
        'padding:10px 20px!important;border-radius:999px!important;' +
        'box-sizing:border-box!important;z-index:2147483000!important;' +
        'transform:none!important;opacity:1!important;' +
        'box-shadow:0 6px 18px rgba(5,109,232,.32)!important;}',
      // 看山悬浮按钮隐藏，位置让给创作按钮（仅当已找到并标记原生创作按钮时才隐藏）
      'html[data-wb-zh-nav="hide"]:has([data-wb-zh-create="1"]) :is(' +
        ZH_KANSHAN_SEL + "){display:none!important;}",
      // 问题页回答区内部定宽子区块铺满主栏（否则回答区被固定在约 694px）
      ZH_QUESTION_FILL_SEL + "{width:100%!important;max-width:100%!important;" +
        "min-width:0!important;box-sizing:border-box!important;float:none!important;" +
        "margin-left:0!important;margin-right:0!important;}",
      // 热榜列表 / 条目铺满内容宽度（原 .HotList-list / .HotItem 为定宽）
      '.HotList-list,.HotList .HotItem{width:100%!important;max-width:100%!important;' +
        'min-width:0!important;box-sizing:border-box!important;' +
        'margin-left:0!important;margin-right:0!important;}',
      // 卡片式分隔：简约样式，每个回答 / 动态 / 热榜条目 / 搜索结果仅用圆角细边框与间距区分
      'html[data-wb-zh-card="1"] :is(.Topstory-mainColumn .TopstoryItem,' +
        '.Question-mainColumn .List-item,' +
        '.Question-mainColumn .AnswerCard,' +
        '.QuestionPage .Card:has(.AnswerItem),' +
        '[data-wb-zh-main] .List-item,' +
        '[data-wb-zh-main] .AnswerCard,' +
        '[data-wb-zh-main] .Card:has(.AnswerItem),' +
        '.Profile-mainColumn .List-item,' +
        '.ProfileMain .List-item,.SearchMain .SearchResult-Card,' +
        '.HotList .HotItem,.HotList-list > section){' +
        'border:1px solid rgba(128,128,128,.16)!important;' +
        'border-radius:12px!important;margin-bottom:12px!important;' +
        'padding:16px 18px!important;box-sizing:border-box!important;' +
        'box-shadow:none!important;background-clip:padding-box!important;}',
      'html[data-wb-zh-card="1"] .Topstory-mainColumn > .WriteArea{' +
        'margin-bottom:12px!important;}',
    ].join("\n");
    document.head.appendChild(style);
  }

  function zhUpdateWidthCss(forcedW) {
    if (!document.head) return;
    var w;
    if (typeof forcedW === "number" && isFinite(forcedW)) {
      w = forcedW;
    } else {
      var m = (config && config.modules.zhihuWide) || {};
      w = parseFloat(m.contentWidth);
      if (isNaN(w) || w < 0) w = 0;
    }
    var wExpr = w > 0
      ? "max(320px,min(" + w + "px,calc(100vw - 48px)))"
      : "max(320px,calc(100vw - 48px))";
    var mainSel = ZH_MAIN_SEL + ",[data-wb-zh-main]";
    // 宽度规则不区分新旧版 UI、也不依赖 data-wb-zh-new 标记：旧版 UI 不使用这些
    // CSS 变量，覆写无副作用；这样 document-start 预注入的首帧样式与后续动态
    // 样式完全一致，热榜 → 问题页跳转时不会闪现原生布局
    var css = [
      // 页面组件栏宽全由 html 上的 CSS 变量决定，直接覆写变量；
      // --container-main-column-padding-x 不在 :root 清零：顶栏内的问题头部（位于
      // main.App-main 之外）用它作为原生左右内边距，清零会让头部内容贴到页面最左侧；
      // 回答区所在 main.App-main 后代在下方按路由标记单独清零，避免宽度多出 80px
      ":root{--wb-zh-w:" + wExpr + "!important;" +
        "--container-width:var(--wb-zh-w)!important;" +
        "--container-main-column-width:var(--wb-zh-w)!important;" +
        "--right-sidebar-width:0px!important;" +
        "--container-gap:0px!important;}",
      // 外层容器 / 页面网格统一成单列，避免右侧栏隐藏后网格轨道仍占一半宽度
      ":is(" + ZH_CONTAINER_SEL + ",.QuestionPage," +
        ".QuestionPage > div:has(.Question-mainColumn),.Profile-main,.Search-container," +
        ".CollectionsDetailPage,.CollectionsDetailPage > div:has(.CollectionsDetailPage-mainColumn)," +
        "div:has(> .HotList)){" +
        "width:100%!important;max-width:none!important;min-width:0!important;" +
        "box-sizing:border-box!important;grid-template-columns:minmax(0,1fr)!important;" +
        "column-gap:0!important;justify-content:center!important;" +
        "padding-left:0!important;padding-right:0!important;" +
        "margin-left:auto!important;margin-right:auto!important;}",
      // 主栏按配置宽度居中；容器不够宽时允许收缩
      ":is(" + mainSel + "){width:var(--wb-zh-w)!important;max-width:100%!important;" +
        "min-width:0!important;box-sizing:border-box!important;" +
        "flex:0 1 var(--wb-zh-w)!important;float:none!important;" +
        "padding-left:0!important;padding-right:0!important;" +
        "margin-left:auto!important;margin-right:auto!important;}",
      // 列表 / 卡片容器原先写死的 694px 等定宽铺满主列
      ":is(.Profile-mainColumn,.ProfileMain,.Topstory-mainColumn,.SearchMain) :is(.List,.List-item,.Card,.TopstoryItem,.SearchResult-Card){" +
        "width:100%!important;max-width:100%!important;min-width:0!important;" +
        "box-sizing:border-box!important;margin-left:0!important;margin-right:0!important;}",
      // 问题页正文顶部可见的问题头部：位于 .QuestionPage 下、直接包含 h1 标题的整块
      // （顶栏内的 .PageHeader 是滚动吸顶用的副本，首屏被顶栏裁剪不可见）；约束到与
      // 回答主列相同的版心宽度并居中，使其左边界与回答列对齐
      ".QuestionPage > div:has(> h1){" +
        "width:var(--wb-zh-w)!important;max-width:100%!important;min-width:0!important;" +
        "box-sizing:border-box!important;margin-left:auto!important;margin-right:auto!important;}",
      // 用户主页头部与主体同宽居中
      ".Profile-main,#ProfileHeader{" +
        "width:var(--wb-zh-w)!important;max-width:100%!important;min-width:0!important;" +
        "box-sizing:border-box!important;padding-left:0!important;padding-right:0!important;" +
        "margin-left:auto!important;margin-right:auto!important;}",
      // 问题页首屏（SSR）：语义类名尚未出现，但布局仍由布局变量驱动，且局部
      // 元素会重定义这些变量（如 --container-main-column-width:694px）遮蔽 :root
      // 的覆写；对 App-main 全部后代强制生效，首帧即按配置宽度渲染
      'html[data-wb-zh-q="1"] :is(main.App-main,main.App-main *,.QuestionPage,.QuestionPage *){' +
        "--container-width:var(--wb-zh-w)!important;" +
        "--container-main-column-width:var(--wb-zh-w)!important;" +
        "--container-main-column-padding-x:0px!important;" +
        "--right-sidebar-width:0px!important;" +
        "--container-gap:0px!important;}"
    ];
    css = css.join("\n");
    var el = document.getElementById(ZH_DYN_ID);
    if (!el) {
      el = document.createElement("style");
      el.id = ZH_DYN_ID;
      document.head.appendChild(el);
    }
    if (el.textContent !== css) el.textContent = css;
  }

  /* ---------------- 左侧导航永久隐藏 + 原生创作按钮移到右下角 ---------------- */
  function zhHideSideNavWanted() {
    var m = (config && config.modules && config.modules.zhihuWide) || {};
    return m.hideSideNav !== false;
  }

  function zhNavAttr(mode) {
    var root = document.documentElement;
    if (!root) return;
    if (mode) {
      if (root.getAttribute("data-wb-zh-nav") !== mode) root.setAttribute("data-wb-zh-nav", mode);
    } else if (root.getAttribute("data-wb-zh-nav")) {
      root.removeAttribute("data-wb-zh-nav");
    }
  }

  function zhNavText(el) {
    return String((el && el.textContent) || "").replace(/\s+/g, "").replace(/[^\u4e00-\u9fa5]/g, "");
  }

  // 在隐藏的左侧导航里找原生「创作」按钮（蓝色 + 创作）：优先文字精确匹配，
  // 其次 href 指向 /creator / aria-label 含创作；直接子级优先
  function zhFindCreateButton() {
    if (zhCreateEl && zhCreateEl.isConnected &&
        zhCreateEl.getAttribute("data-wb-zh-create") === "1") return zhCreateEl;
    var nav = null;
    try { nav = document.querySelector("aside:has(nav) nav"); } catch (e) { nav = null; }
    if (!nav) nav = document.querySelector("aside nav");
    if (!nav) return null;
    var list = nav.querySelectorAll("a,button");
    var best = null, bestScore = 0;
    for (var i = 0; i < list.length; i++) {
      var el = list[i];
      var text = zhNavText(el);
      var href = el.getAttribute("href") || "";
      var aria = el.getAttribute("aria-label") || "";
      var score = 0;
      if (text === "创作") score = 14;
      else if (text === "创作中心") score = 5;
      else if (text.indexOf("创作") >= 0 && text.length <= 6) score = 4;
      if (/\/creator(?:$|[/?#])/.test(href)) score += 3;
      if (aria === "创作") score += 4;
      else if (aria.indexOf("创作") >= 0) score += 2;
      if (!score) continue;
      if (el.parentElement === nav) score += 1;
      if (score > bestScore) { best = el; bestScore = score; }
    }
    if (best) {
      best.setAttribute("data-wb-zh-create", "1");
      zhCreateEl = best;
    }
    return best;
  }

  function zhClearCreateMarks() {
    var list = document.querySelectorAll("[data-wb-zh-create]");
    for (var i = 0; i < list.length; i++) list[i].removeAttribute("data-wb-zh-create");
    zhCreateEl = null;
  }

  function zhCardStyleWanted() {
    var m = (config && config.modules && config.modules.zhihuWide) || {};
    return m.cardStyle !== false;
  }

  function zhSyncCardMode() {
    var root = document.documentElement;
    if (!root) return;
    if (!config || !isModuleEnabledHere("zhihuWide") || !zhCardStyleWanted()) {
      if (root.getAttribute("data-wb-zh-card")) root.removeAttribute("data-wb-zh-card");
      return;
    }
    if (root.getAttribute("data-wb-zh-card") !== "1") root.setAttribute("data-wb-zh-card", "1");
  }

  function zhSyncNavMode() {
    if (!config || !isModuleEnabledHere("zhihuWide") || !zhHideSideNavWanted()) {
      zhNavAttr("");
      zhClearCreateMarks();
      return;
    }
    zhNavAttr("hide");
    zhFindCreateButton();
  }

  function zhRemoveAll() {
    zhGeo.clearAll();
    zhClearShellMarks();
    zhClearCreateMarks();
    var ids = [ZH_EARLY_ID, ZH_STYLE_ID, ZH_DYN_ID];
    for (var j = 0; j < ids.length; j++) {
      var s = document.getElementById(ids[j]);
      if (s && s.parentNode) s.parentNode.removeChild(s);
    }
    zhNavAttr("");
    var root = document.documentElement;
    if (root && root.getAttribute("data-wb-zh-card")) {
      root.removeAttribute("data-wb-zh-card");
    }
    if (root && root.hasAttribute("data-wb-zh-new")) {
      root.removeAttribute("data-wb-zh-new");
    }
    if (root && root.hasAttribute("data-wb-zh-q")) {
      root.removeAttribute("data-wb-zh-q");
    }
    if (root && root.style) {
      root.style.removeProperty("--wb-zh-qhead-left");
      root.style.removeProperty("--wb-zh-sbw");
    }
    zhNewUi = false;
    zhCheckAt = 0;
    zhScanAt = 0;
    zhScanHit = false;
    zhDisplayDirty = true;
  }

  function zhApply() {
    if (!hostIs("zhihu.com") || !document.body || document.hidden) return;
    if (!isModuleEnabledHere("zhihuWide")) {
      zhRemoveAll();
      return;
    }
    var route = location.pathname + location.search;
    if (route !== zhLastRoute) {
      zhLastRoute = route;
      zhDisplayDirty = true;
      zhCheckAt = 0;
      zhScanAt = 0;
    }
    zhSyncUiMode();
    zhEnsureBaseCss();
    zhUpdateWidthCss();
    zhSyncNavMode();
    zhSyncCardMode();
    zhSyncQuestionFlag();
    zhSyncQuestionHeadOffset();
    // 用户滚动 / 触底加载期间不改写布局，停手 0.5s 后再补做；路由切换（displayDirty）
    // 时不等滚动停止，立即收口外壳，避免新页面首帧闪现原生布局
    if (Date.now() - lastScrollAt < 500 && !zhDisplayDirty) return;
    if (zhNewUi) {
      // 新版 UI 由 CSS 变量 + 外壳收口接管，不再跑几何兜底（避免误标外壳内的列）
      zhGeo.clearAll();
      if (zhHideSideNavWanted()) zhMarkNewShell();
      else zhClearShellMarks();
      zhScanHit = false;
      zhScanAt = Date.now();
      zhCheckAt = Date.now();
      zhDisplayDirty = false;
      return;
    }
    zhClearShellMarks();
    var now = Date.now();
    if (now - zhCheckAt >= 1000) {
      zhCheckAt = now;
      zhGeo.revalidate(zhDisplayDirty);
      zhDisplayDirty = false;
    }
    if (now - zhScanAt < (zhScanHit ? 2000 : 4000)) return;
    zhScanAt = now;
    zhScanHit = zhGeo.scan();
  }

  function zhCancelSchedule() {
    if (zhScheduleTimer) { clearTimeout(zhScheduleTimer); zhScheduleTimer = null; }
  }

  var zhRouteGraceUntil = 0; // 路由切换后的宽限期：期间 DOM 变更立即应用，不等防抖

  function zhSchedule() {
    var path = location.pathname + location.search;
    if (path !== zhLastRoute) {
      // 路由刚切换：跳过防抖立即应用，新页面首帧即套用宽度 / 外壳收口
      zhOnRouteChange();
      zhRouteGraceUntil = Date.now() + 1200;
      return;
    }
    if (Date.now() < zhRouteGraceUntil) {
      zhCancelSchedule();
      try { zhApply(); } catch (e) { /* ignore */ }
      return;
    }
    if (zhScheduleTimer) return;
    zhScheduleTimer = setTimeout(function () {
      zhScheduleTimer = null;
      var run = function () { try { zhApply(); } catch (e) { /* ignore */ } };
      if (typeof requestAnimationFrame === "function") requestAnimationFrame(run);
      else run();
    }, 500);
  }

  /* ---------------- 路由切换即时应用 + document-start 预注入 ---------------- */
  function zhOnRouteChange() {
    var path = location.pathname + location.search;
    if (path === zhLastRoute) return;
    zhLastRoute = path;
    zhDisplayDirty = true;
    zhCheckAt = 0;
    zhScanAt = 0;
    try { zhApply(); } catch (e) { /* ignore */ }
  }

  // 站点路由在页面主世界调用 history.pushState / replaceState；带 @grant 的用户脚本
  // 运行在隔离沙箱里，直接改本世界的 history 拦不到页面调用，必须同时改写页面世界的
  // history（unsafeWindow.history）。两处都要在停用时还原
  function zhHookHistory(onChange) {
    var cleanups = [];
    var targets = [];
    try {
      if (typeof unsafeWindow !== "undefined" && unsafeWindow && unsafeWindow.history) {
        targets.push(unsafeWindow.history);
      }
    } catch (e) { /* 无 unsafeWindow 时退回本世界 history */ }
    if (targets.indexOf(history) < 0) targets.push(history);
    var names = ["pushState", "replaceState"];
    for (var i = 0; i < targets.length; i++) {
      for (var j = 0; j < names.length; j++) {
        (function (target, name) {
          var orig;
          try { orig = target[name]; } catch (e) { return; }
          if (typeof orig !== "function") return;
          var patched = function () {
            var ret = orig.apply(this, arguments);
            try { onChange(); } catch (e) { /* ignore */ }
            return ret;
          };
          try {
            target[name] = patched;
          } catch (e) {
            return;
          }
          cleanups.push(function () {
            // 只还原仍是我们挂上的版本；页面自己改写过的则不动
            try {
              if (target[name] === patched) target[name] = orig;
            } catch (e) { /* ignore */ }
          });
        })(targets[i], names[j]);
      }
    }
    return function () {
      for (var k = 0; k < cleanups.length; k++) cleanups[k]();
    };
  }

  // 点击站内问题链接时：站点路由可能先渲染新页面再更新 URL，隔离沙箱里也拦不到
  // 页面世界的 history；在捕获阶段按链接目标预置问题路由标记，新页面首帧即命中 CSS。
  // 若实际没有发生跳转，再由校验定时器按真实路径纠正标记
  function zhOnDocClick(e) {
    if (!e || e.defaultPrevented || e.button !== 0 ||
        e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    var t = e.target;
    var a = t && t.closest ? t.closest("a[href]") : null;
    if (!a || a.target === "_blank" || a.hasAttribute("download")) return;
    var url = null;
    try { url = new URL(a.href, location.href); } catch (err) { return; }
    if (url.origin !== location.origin) return;
    if (!/^\/question(?:\/|$)/.test(url.pathname)) return;
    if (url.pathname + url.search === location.pathname + location.search) return;
    var root = document.documentElement;
    if (root && root.getAttribute("data-wb-zh-q") !== "1") root.setAttribute("data-wb-zh-q", "1");
    // 预置滚动条补偿变量，新页面首帧的头部 CSS 公式即可对准回答列
    try { zhSyncSbwVar(); } catch (err) { /* ignore */ }
    if (zhAnticipateTimer) clearTimeout(zhAnticipateTimer);
    zhAnticipateTimer = setTimeout(function () {
      zhAnticipateTimer = null;
      try { zhSyncQuestionFlag(); } catch (err) { /* ignore */ }
    }, 400);
  }

  // document-start 阶段 MODULE_DEFS 还不含本模块，不能走 loadConfig()（其归一化
  // 会把未注册模块的命名空间丢弃并写回存储）；这里只读取原始配置里的知乎字段
  function zhEarlyModuleConfig() {
    var saved = null;
    try { saved = readStoredConfig(STORAGE_KEY); } catch (e) { saved = null; }
    var m = (saved && saved.modules && saved.modules.zhihuWide &&
      typeof saved.modules.zhihuWide === "object") ? saved.modules.zhihuWide : {};
    var enabled = parseBoolCompat(m.enabled);
    if (enabled === false) return null;
    var w = (typeof m.contentWidth === "number") ? m.contentWidth : parseFloat(m.contentWidth);
    if (!isFinite(w) || w < 0) w = 900;
    if (w > 2000) w = 2000;
    var hideNav = parseBoolCompat(m.hideSideNav);
    var card = parseBoolCompat(m.cardStyle);
    return {
      contentWidth: w,
      hideSideNav: hideNav === null ? true : hideNav,
      cardStyle: card === null ? true : card
    };
  }

  function zhTryEarlyCss(w) {
    if (!document.head) return false;
    zhEnsureBaseCss();
    zhUpdateWidthCss(w);
    return !!(document.getElementById(ZH_STYLE_ID) && document.getElementById(ZH_DYN_ID));
  }

  // @run-at document-start：首帧前就写入关键样式（宽度变量 / 左导航隐藏 /
  // 问题页与热榜铺满 / 卡片规则），并预置 html 标记，避免从热榜等页面进入
  // 问题页时先闪现一帧原生布局
  function zhEarlyBoot() {
    if (!hostIs("zhihu.com")) return;
    var m = zhEarlyModuleConfig();
    if (!m) return;
    var root = document.documentElement;
    if (!root) return;
    if (m.hideSideNav) zhNavAttr("hide");
    if (m.cardStyle && !root.hasAttribute("data-wb-zh-card")) {
      root.setAttribute("data-wb-zh-card", "1");
    }
    zhSyncQuestionFlag(); // 首屏 SSR 阶段语义类名未出现，宽度 / 头部规则挂在路由标记上
    try { zhSyncSbwVar(); } catch (e) { /* ignore */ }
    zhLastRoute = location.pathname + location.search;
    if (zhTryEarlyCss(m.contentWidth)) return;
    var tries = 0;
    var timer = setInterval(function () {
      tries++;
      if (zhTryEarlyCss(m.contentWidth) || tries > 300) clearInterval(timer);
    }, 10);
    document.addEventListener("DOMContentLoaded", function () {
      clearInterval(timer);
      zhTryEarlyCss(m.contentWidth);
    }, { once: true });
  }

  zhEarlyBoot();

  // 激活：注册周期任务与变更订阅并应用；返回清理函数，停用时真正撤销
  function activateZhihuWide() {
    if (!hostIs("zhihu.com")) return null;
    zhCheckAt = 0;
    zhScanAt = 0;
    zhScanHit = false;
    zhDisplayDirty = true;
    zhLastRoute = location.pathname + location.search;
    var zhOffHistory = zhHookHistory(function () { zhOnRouteChange(); });
    var zhOnPop = function () { try { zhOnRouteChange(); } catch (e) { /* ignore */ } };
    window.addEventListener("popstate", zhOnPop);
    document.addEventListener("click", zhOnDocClick, true);
    var offTask = everyTask(function () {
      if (!document.getElementById(HOST_ID)) return;
      try { zhApply(); } catch (e) { /* ignore */ }
    }, 2000);
    var offMutation = onBodyMutation(function () { zhSchedule(); }, zhMutationsRelevant);
    try { zhApply(); } catch (e) { /* ignore */ }
    return function () {
      offTask();
      offMutation();
      zhCancelSchedule();
      if (zhAnticipateTimer) {
        clearTimeout(zhAnticipateTimer);
        zhAnticipateTimer = null;
      }
      document.removeEventListener("click", zhOnDocClick, true);
      zhOffHistory();
      window.removeEventListener("popstate", zhOnPop);
      try { zhRemoveAll(); } catch (e) { /* ignore */ }
    };
  }

  defineModule({
    id: "zhihuWide",
    label: "知乎优化（隐藏左右侧栏 / 自定义内容宽度）",
    icon: "📘",
    hosts: ["zhihu.com"],
    // contentWidth：中间内容宽度 px；0 = 自适应铺满原页面容器，默认 900
    // hideSideNav：左侧导航常显（false）；默认 true = 永久隐藏（创作按钮移到右下角）
    // cardStyle：卡片式分隔，默认 true 开启
    defaults: { contentWidth: 900, hideSideNav: true, cardStyle: true },
    // 旧版默认宽度 800 一次性迁移到新默认 900（升级后再手动设 800 保持不变）
    migrate: function (m, ctx) {
      var w = (typeof m.contentWidth === "number") ? m.contentWidth : parseFloat(m.contentWidth);
      if (ctx.upgrading && w === 800) m.contentWidth = 900;
      return m;
    },
    settings: [
      { key: "contentWidth", label: "中间内容宽度 (px，0=自适应铺满)：", min: 0, max: 2000, step: 10 },
      { key: "hideSideNav", label: "隐藏左侧导航（创作按钮移到右下角）", type: "boolean" },
      { key: "cardStyle", label: "卡片式分隔回答 / 动态", type: "boolean" }
    ],
    activate: activateZhihuWide,
    refresh: function () {
      zhDisplayDirty = true;
      zhCheckAt = 0;
      zhScanAt = 0;
      zhApply();
    },
    onResize: function () {
      zhDisplayDirty = true;
      zhSchedule();
    }
  });
