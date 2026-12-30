  /* ==========================================================
   * 十五、模块入口：知乎优化（配置命名空间 modules.zhihuWide）
   * 具体实现按职责拆分在同目录多个分片中（见 zhihu-contract.js 头部说明）：
   *   契约 / 样式 / 外壳 / 路由与预注入 / 应用调度 / 诊断 / 入口（本文件）
   * ========================================================== */
  // 激活：注册周期任务与变更订阅并应用；返回清理函数，停用时真正撤销
  function activateZhihuWide() {
    if (!hostIs("zhihu.com")) return null;
    zhCheckAt = 0;
    zhScanAt = 0;
    zhScanHit = false;
    zhDisplayDirty = true;
    zhMeasureDirty = true;
    zhRouteGraceUntil = 0;
    zhLastRoute = location.pathname + location.search;
    var zhOffRoutes = wbWatchRoutes(function (source) { zhOnRouteChange(source); });
    var zhOffLinks = wbWatchLinks(zhIsQuestionUrl, zhOnQuestionLinkClick);
    var zhOffTabs = zhWatchTabClicks();
    var zhOffDoubleClick = zhWatchDoubleClickCollapse();
    var zhOffSideClick = zhWatchSideClickCollapse();
    var zhOffFilterMut = onBodyMutation(function (records) {
      zhFilterSchedule(records);
    }, zhFilterMutationsRelevant);
    var zhOffLoginClick = zhWatchLoginEntryClick();
    var zhOffFloatClose = zhWatchFloatingCommentsClose();
    zhPublishDiag(true);
    var offResize = observeLayoutResize(function () {
      zhDisplayDirty = true;
      zhMeasureDirty = true;
      zhSchedule();
    });
    var offTask = everyTask(function () {
      wbSafeRun("zhihuWide", zhWatchdog);
    }, 4000);
    var offMutation = onBodyMutation(function () { zhSchedule(); }, zhMutationsRelevant);
    var offAutoCollapse = onBodyMutation(function (records) {
      zhAutoCollapseSoon(records);
    }, zhCollapseMutationsRelevant);
    wbSafeRun("zhihuWide", zhApply);
    wbSafeRun("zhihuWide", zhFilterApply);
    zhAutoCollapseSoon();
    wbSafeRun("zhihuWide", function () {
      zhEnhanceApply(zhFilterConfig());
    });
    return function () {
      offResize();
      offTask();
      offMutation();
      offAutoCollapse();
      zhOffFilterMut();
      zhOffLoginClick();
      zhOffFloatClose();
      zhCancelFilter();
      zhCancelSchedule();
      zhCancelAutoCollapse();
      if (zhAnticipateTimer) {
        clearTimeout(zhAnticipateTimer);
        zhAnticipateTimer = null;
      }
      zhOffTabs();
      zhOffDoubleClick();
      zhOffSideClick();
      zhOffLinks();
      zhOffRoutes();
      zhPublishDiag(false);
      wbSafeRun("zhihuWide", zhRemoveAll);
    };
  }

  defineModule({
    id: "zhihuWide",
    label: "知乎优化（隐藏左右侧栏 / 自定义内容宽度）",
    icon: "📘",
    hosts: ["zhihu.com"],
    // 默认值与设置声明来自 zhihu-contract.js 的 ZH_WIDE_*，与早期注入共用单一来源
    defaults: ZH_WIDE_DEFAULTS,
    // 旧版默认宽度 800 一次性迁移到新默认 850（升级后再手动设 800 保持不变）
    migrate: function (m, ctx) {
      var w = parseFiniteNumber(m.contentWidth);
      if (ctx.upgrading && w === 800) m.contentWidth = 850;
      return m;
    },
    settings: ZH_WIDE_SETTINGS,
    actions: [
      { id: "diag", label: "输出知乎布局诊断快照（Console + 剪贴板）", run: function () { zhLogDiag(); } }
    ],
    activate: activateZhihuWide,
    refresh: function () {
      zhDisplayDirty = true;
      zhMeasureDirty = true;
      zhCheckAt = 0;
      zhScanAt = 0;
      zhEnhanceInvalidate();
      zhApply();
      zhFilterApply(true);
      zhAutoCollapseSoon();
    },
    onResize: function () {
      zhDisplayDirty = true;
      zhMeasureDirty = true;
      zhSchedule();
    }
  });
