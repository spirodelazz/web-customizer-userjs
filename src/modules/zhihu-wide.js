  /* ==========================================================
   * 十五、模块：知乎优化（配置命名空间 modules.zhihuWide）
   * 隐藏右侧栏 + 自定义中间内容宽度（内嵌能力，无独立开关）
   * ----------------------------------------------------------
   * 两层策略：
   * 1) 精确选择器：按页面枚举主栏 / 侧栏类名，纯 CSS 隐藏并调整宽度：
   *    首页/关注  Topstory-container > Topstory-mainColumn + Topstory-sideColumn / GlobalSideBar
   *    问题页     QuestionPage > div > Question-mainColumn + Question-sideColumn /
   *               QuestionHeader-side（新版布局内部 QuestionAnswer-content / Card 等
   *               原为约 694px 定宽，需一并放开铺满主栏）
   *    用户主页   Profile-main > Profile-mainColumn + Profile-sideColumn
   *    搜索页     SearchMain + Search-sideColumn / SearchSideBar
   *    专栏页     Post-Main / Post-RichTextContainer + Post-Side / Post-SideColumn
   *    另含通用右侧栏标记 [data-za-detail-view-path-module="RightSideBar"]。
   * 2) 几何兜底：站点改版换掉类名时，只在页面级布局层（body 往下 5 层、
   *    宽 ≥900px、高 ≥200px、子元素 ≤40）扫描「左宽右窄且垂直并排」的两列，
   *    给侧栏 / 主栏打上 data-wb-zh-side / data-wb-zh-main 标记。弹窗、抽屉
   *    内部一律跳过；标记每 1s 复检，布局不符合时自动撤销。
   * 左侧导航（2026-11 T 形布局的 aside > div > nav，类名全为 hash）默认永久隐藏，
   * 用 visibility 保留原生占位以免顶栏与正文错位；隐藏导航里的原生「创作」按钮
   * 单独保持可见并固定到右下角（原位由看山悬浮按钮让出，看山按钮隐藏），
   * 保留原生点击与创作菜单，不自己造按钮。
   * 宽度设置写入动态样式表：0 = 自适应（隐藏侧栏后主栏铺满原页面容器），
   * >0（默认 900）= 固定像素宽度并居中（容器放开原上限，窄视口按 100% 收缩）。
   * 卡片式分隔：首页动态 / 问题页回答 / 个人主页动态 / 搜索结果卡片各自成为
   * 独立简约卡片（12px 圆角 + 1px 细边框 + 12px 间距，无阴影与悬停动效）。
   * 变更订阅按区域过滤：正文、卡片内部、评论区与弹窗的刷新不触发防抖调度。
   * 模块关闭 / 不在知乎域名时撤下样式表、标记与导航显隐状态，页面还原原状。
   * ========================================================== */
  var ZH_STYLE_ID = "wb-zh-wide-style";
  var ZH_DYN_ID = "wb-zh-wide-dyn";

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
    ".SearchSideBar",
    ".Post-Side",
    ".Post-SideColumn",
    ".Post-SideActions",
    ".Post-Sub",
    ".Post-Row-Content-right",
    '[data-za-detail-view-path-module="RightSideBar"]'
  ].join(",");

  // 各页面中间内容区
  var ZH_MAIN_SEL = [
    ".Topstory-mainColumn",
    ".Question-mainColumn",
    ".Profile-mainColumn",
    ".SearchMain",
    ".Post-Main",
    ".Post-RichTextContainer"
  ].join(",");

  // 外层布局容器：固定宽度时需要放开原有 1000px 上限才能居中
  var ZH_CONTAINER_SEL = [
    ".Topstory-container",
    ".Question-main",
    ".QuestionPage > div:has(.Question-mainColumn)",
    ".Profile-main",
    ".Search-container"
  ].join(",");

  // 新版问题页（QuestionPage 布局）内部仍按旧版心宽度（约 694px）约束的子区块：
  // QuestionHeader-content / QuestionAnswer-content / Card / RichContent 等保持自身
  // 定宽，只拉宽 Question-mainColumn 时会出现「问题头部变宽、回答区仍缩在左侧」。
  // 统一放开这些子区块宽度，让回答区与问题头部一起铺满配置的内容宽度。
  var ZH_QUESTION_FILL_SEL = [
    ".Question-mainColumn .QuestionHeader",
    ".Question-mainColumn .QuestionHeader-content",
    ".Question-mainColumn .QuestionHeader-main",
    ".Question-mainColumn .QuestionHeader-footer",
    ".Question-mainColumn .QuestionHeader-footer-inner",
    ".Question-mainColumn .QuestionHeader-footer-main",
    ".Question-mainColumn .QuestionAnswer-content",
    ".Question-mainColumn .MoreAnswers",
    ".Question-mainColumn .List",
    ".Question-mainColumn .List-item",
    ".Question-mainColumn .Card",
    ".Question-mainColumn .ContentItem",
    ".Question-mainColumn .RichContent",
    ".Question-mainColumn .RichContent-inner",
    ".QuestionPage .ListShortcut"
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
      ignoreNodeSel: ZH_MUTATION_IGNORE_NODE_SEL
    });
  }

  function zhEnsureBaseCss() {
    if (!document.head) return;
    if (document.getElementById(ZH_STYLE_ID)) return;
    var style = document.createElement("style");
    style.id = ZH_STYLE_ID;
    style.textContent = [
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
      // 卡片式分隔：简约样式，每个回答 / 动态 / 搜索结果仅用圆角细边框与间距区分
      'html[data-wb-zh-card="1"] :is(.Topstory-mainColumn .TopstoryItem,' +
        '.Question-mainColumn .List-item,' +
        '.Question-mainColumn .AnswerCard,' +
        '.Question-mainColumn .Card:has(.AnswerItem),' +
        '[data-wb-zh-main] .List-item,' +
        '[data-wb-zh-main] .AnswerCard,' +
        '[data-wb-zh-main] .Card:has(.AnswerItem),' +
        '.Profile-mainColumn .List-item,' +
        '.ProfileMain .List-item,.SearchMain .SearchResult-Card){' +
        'border:1px solid rgba(128,128,128,.16)!important;' +
        'border-radius:12px!important;margin-bottom:12px!important;' +
        'padding:16px 18px!important;box-sizing:border-box!important;' +
        'box-shadow:none!important;background-clip:padding-box!important;}',
      'html[data-wb-zh-card="1"] .Topstory-mainColumn > .WriteArea{' +
        'margin-bottom:12px!important;}',
    ].join("\n");
    document.head.appendChild(style);
  }

  function zhUpdateWidthCss() {
    if (!document.head) return;
    var m = (config && config.modules.zhihuWide) || {};
    var w = parseFloat(m.contentWidth);
    if (isNaN(w) || w < 0) w = 0;
    var mainSel = ZH_MAIN_SEL + ",[data-wb-zh-main]";
    var css;
    if (w > 0) {
      // 固定宽度：容器放开上限并居中，主栏按设置像素居中，窄视口下按 100% 收缩
      css = [
        ZH_CONTAINER_SEL + "{width:100%!important;max-width:none!important;" +
          "justify-content:center!important;}",
        mainSel + "{width:" + w + "px!important;max-width:100%!important;" +
          "min-width:0!important;box-sizing:border-box!important;" +
          "flex:0 0 auto!important;float:none!important;" +
          "margin-left:auto!important;margin-right:auto!important;}"
      ].join("\n");
    } else {
      // 自适应：隐藏侧栏后主栏占满页面容器（容器保持原宽度，不额外撑宽）
      css = mainSel + "{width:100%!important;max-width:100%!important;" +
        "min-width:0!important;box-sizing:border-box!important;" +
        "flex:1 1 auto!important;float:none!important;" +
        "margin-left:auto!important;margin-right:auto!important;}";
    }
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
    zhClearCreateMarks();
    var ids = [ZH_STYLE_ID, ZH_DYN_ID];
    for (var j = 0; j < ids.length; j++) {
      var s = document.getElementById(ids[j]);
      if (s && s.parentNode) s.parentNode.removeChild(s);
    }
    zhNavAttr("");
    var root = document.documentElement;
    if (root && root.getAttribute("data-wb-zh-card")) {
      root.removeAttribute("data-wb-zh-card");
    }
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
    zhEnsureBaseCss();
    zhUpdateWidthCss();
    zhSyncNavMode();
    zhSyncCardMode();
    // 用户滚动 / 触底加载期间不改写布局，停手 0.5s 后再补做
    if (Date.now() - lastScrollAt < 500) return;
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

  function zhSchedule() {
    if (zhScheduleTimer) return;
    zhScheduleTimer = setTimeout(function () {
      zhScheduleTimer = null;
      var run = function () { try { zhApply(); } catch (e) { /* ignore */ } };
      if (typeof requestAnimationFrame === "function") requestAnimationFrame(run);
      else run();
    }, 500);
  }

  // 激活：注册周期任务与变更订阅并应用；返回清理函数，停用时真正撤销
  function activateZhihuWide() {
    if (!hostIs("zhihu.com")) return null;
    zhCheckAt = 0;
    zhScanAt = 0;
    zhScanHit = false;
    zhDisplayDirty = true;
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
