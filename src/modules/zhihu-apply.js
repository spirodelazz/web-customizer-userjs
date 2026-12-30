  /* ---------------- DOM 变更过滤 / 样式应用调度 / 停用清理 ---------------- */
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
    "header.LeanAppHeaderBar",
    "header.AppHeader",
    ".SearchBar",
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
        return (wbRouteKey()) !== zhLastRoute;
      }
    });
  }

  var zhApplyFrame = wbRafThrottle(function () {
    wbSafeRun("zhihuWide", zhApply);
  });
  var zhApplyDebounced = wbDebounce(function () {
    zhApplyFrame();
  }, 500);

  function zhRemoveAll() {
    zhCancelFilter();
    zhFilterRemoveAll();
    zhEnhanceRemoveAll();
    zhGeo.clearAll();
    zhGeoUsed = false;
    zhClearShellMarks();
    zhClearRailMarks();
    zhClearCreateMarks();
    zhClearQuestionMeasureVars();
    zhCancelAutoCollapse();
    zhClearAutoSeenMarks();
    zhResetWidthCache();
    var ids = [ZH_EARLY_ID, ZH_STYLE_ID, ZH_DYN_ID];
    for (var j = 0; j < ids.length; j++) {
      var s = document.getElementById(ids[j]);
      if (s && s.parentNode) s.parentNode.removeChild(s);
    }
    zhNavAttr("");
    var root = document.documentElement;
    if (root) {
      root.removeAttribute("data-wb-zh-card");
      root.removeAttribute("data-wb-zh-card-feed");
      root.removeAttribute("data-wb-zh-card-answer");
      root.removeAttribute("data-wb-zh-reader-font");
      root.removeAttribute("data-wb-zh-reader-line");
      root.removeAttribute("data-wb-zh-page");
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
      root.style.removeProperty("--wb-zh-reader-font-size");
      root.style.removeProperty("--wb-zh-reader-line-height");
    }
    zhNewUi = false;
    zhCheckAt = 0;
    zhScanAt = 0;
    zhScanHit = false;
    zhRouteGraceUntil = 0;
    zhDisplayDirty = true;
    zhMeasureDirty = true;
    zhMeasuredRow = null;
    zhMeasuredHead = null;
    zhMeasuredMain = null;
    zhUiModeEl = null;
    zhUiModeIsNew = false;
    zhUiModeDetected = false;
    zhDiagEvents = [];
    zhDiagLastKey = "";
  }

  function zhApply() {
    if (!hostIs("zhihu.com") || !document.body || document.hidden) return;
    if (!isModuleEnabledHere("zhihuWide")) {
      zhRemoveAll();
      return;
    }
    var routeFirst = wbRouteKey() !== zhLastRoute;
    var route = wbRouteKey();
    if (route !== zhLastRoute) {
      zhLastRoute = route;
      zhResetQuestionMetaCache();
      zhDisplayDirty = true;
      zhMeasureDirty = true;
      zhCheckAt = 0;
      zhScanAt = 0;
      zhFilterSchedule();
      zhAutoCollapseSoon();
    }
    zhSyncUiMode();
    zhEnsureBaseCss();
    zhUpdateWidthCss();
    zhSyncNavMode();
    zhSyncCardMode();
    zhSyncReaderMode();
    zhSyncQuestionFlag();
    wbSafeRun("zhihuWide", function () {
      zhEnhanceApply(zhFilterConfig());
    });
    if (zhCurrentPageType() === "question" || zhAnticipateTimer) {
      zhSyncQuestionHeadOffset(false);
    } else {
      zhClearQuestionMeasureVars();
    }
    zhRecordDiagEvent("apply");
    if (routeFirst) {
      zhRouteGraceUntil = Date.now() + 1200;
      zhApplyDebounced.cancel();
    }
    // 用户滚动 / 触底加载期间不改写布局，停手 0.5s 后再补做；路由切换（displayDirty）
    // 时不等滚动停止，立即收口外壳，避免新页面首帧闪现原生布局
    if (Date.now() - lastScrollAt < 500 && !zhDisplayDirty) return;
    if (zhNewUi) {
      // 新版 UI 由 CSS 变量 + 外壳收口接管，不再跑几何兜底（避免误标外壳内的列）
      if (zhGeoUsed) {
        zhGeo.clearAll();
        zhGeoUsed = false;
      }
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
    if (zhScanHit) zhGeoUsed = true;
  }

  function zhCancelSchedule() {
    zhApplyDebounced.cancel();
    zhApplyFrame.cancel();
  }

  // 周期兜底看门狗：稳定页面不再重复执行完整 zhApply（多次 querySelectorAll +
  // getBoundingClientRect）；仅在路由变化、样式表丢失或新版外壳标记缺失时补做
  function zhWatchdog() {
    if (!document.getElementById(HOST_ID)) return;
    if (wbRouteKey() !== zhLastRoute) {
      zhOnRouteChange();
      return;
    }
    if (!document.getElementById(ZH_STYLE_ID) || !document.getElementById(ZH_DYN_ID)) {
      zhApply();
      return;
    }
    if (
      zhNewUi &&
      zhHideSideNavWanted() &&
      (!zhShellEl || !zhShellEl.isConnected || !zhShellEl.hasAttribute("data-wb-zh-shell"))
    ) {
      zhApply();
    }
  }

  function zhSchedule() {
    var path = wbRouteKey();
    if (path !== zhLastRoute) {
      // 路由刚切换：跳过防抖立即应用，新页面首帧即套用宽度 / 外壳收口
      zhCancelSchedule();
      zhOnRouteChange();
      zhRouteGraceUntil = Date.now() + 1200;
      return;
    }
    if (Date.now() < zhRouteGraceUntil) {
      zhApplyDebounced.cancel();
      zhApplyFrame();
      return;
    }
    zhApplyDebounced();
  }

  function zhOnRouteChange(source) {
    var path = wbRouteKey();
    if (path === zhLastRoute) return;
    var prevRoute = zhLastRoute;
    zhLastRoute = path;
    // 同页 Tab 切换（关注 ↔ 推荐 ↔ 热榜、用户主页 / 搜索分类 Tab 等）站点不会
    // 重置滚动位置，切过去后主动回到顶部；前进 / 后退（popstate）保留原行为
    if (source !== "popstate" && zhIsTabSwitchRoute(prevRoute, path)) {
      wbSafeRun("zhihuWide", zhScrollToTop);
    }
    zhDisplayDirty = true;
    zhMeasureDirty = true;
    zhResetQuestionMetaCache();
    zhClearAutoSeenMarks();
    zhEnhanceRemoveAll();
    zhEnhanceInvalidate();
    zhFilterClearUnfoldedMarks();
    zhCheckAt = 0;
    zhScanAt = 0;
    zhFilterSchedule();
    zhAutoCollapseSoon();
    zhRecordDiagEvent("route");
    wbSafeRun("zhihuWide", zhApply);
  }
