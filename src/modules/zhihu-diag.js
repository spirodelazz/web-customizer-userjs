  /* ---------------- 结构契约自检与诊断快照 ---------------- */
  function zhRectBrief(el) {
    if (!el) return null;
    var r = el.getBoundingClientRect();
    return { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) };
  }

  // 按 ZH_STRUCTURE 逐项统计命中数与首个元素矩形；站点改版时用于快速判断断在哪一层
  function zhContractReport() {
    var out = {};
    for (var i = 0; i < ZH_STRUCTURE.length; i++) {
      var item = ZH_STRUCTURE[i];
      var list = [];
      try { list = document.querySelectorAll(item.sel); } catch (e) { list = []; }
      var first = list.length ? list[0] : null;
      var cs = null;
      try { cs = first ? getComputedStyle(first) : null; } catch (e) { cs = null; }
      out[item.key] = {
        label: item.label,
        group: item.group || "common",
        selector: item.sel,
        count: list.length,
        rect: zhRectBrief(first),
        display: cs ? cs.display : null,
        note: item.note
      };
    }
    return out;
  }

  function zhContractSummary(report, page) {
    var groups = {};
    var relevant = {};
    for (var key in report) {
      if (!Object.prototype.hasOwnProperty.call(report, key)) continue;
      var item = report[key];
      var group = item.group || "common";
      if (!groups[group]) groups[group] = { items: 0, hits: 0 };
      groups[group].items++;
      if (item.count > 0) groups[group].hits++;
      if (group === "common" || group === page) relevant[key] = item.count > 0;
    }
    return { page: page, groups: groups, relevant: relevant };
  }

  // 记录路由 / 应用状态变化（去重后压入环形缓冲，供诊断快照回溯时序）
  function zhRecordDiagEvent(stage) {
    var root = document.documentElement;
    if (!root) return;
    var key = [
      location.pathname,
      location.search,
      zhLastRoute || "",
      root.getAttribute("data-wb-zh-q") || "",
      root.getAttribute("data-wb-zh-page") || "",
      root.getAttribute("data-wb-zh-new") || "",
      zhNewUi ? "1" : "0"
    ].join("|");
    if (key === zhDiagLastKey) return;
    zhDiagLastKey = key;
    var t = 0;
    try {
      t = Math.round((typeof performance !== "undefined" && performance.now) ? performance.now() : Date.now());
    } catch (e) { t = Date.now(); }
    zhDiagEvents.push({
      t: t,
      stage: stage || "apply",
      path: location.pathname + location.search,
      lastRoute: zhLastRoute,
      newUi: zhNewUi,
      flags: {
        q: root.getAttribute("data-wb-zh-q"),
        page: root.getAttribute("data-wb-zh-page"),
        nav: root.getAttribute("data-wb-zh-nav"),
        card: root.getAttribute("data-wb-zh-card"),
        cardFeed: root.getAttribute("data-wb-zh-card-feed"),
        cardAnswer: root.getAttribute("data-wb-zh-card-answer"),
        readerFont: root.getAttribute("data-wb-zh-reader-font"),
        readerLine: root.getAttribute("data-wb-zh-reader-line"),
        new: root.getAttribute("data-wb-zh-new")
      }
    });
    if (zhDiagEvents.length > 40) zhDiagEvents.shift();
  }

  function zhCollectDiag() {
    var root = document.documentElement;
    var style = getComputedStyle(root);
    var m = (config && config.modules && config.modules.zhihuWide) || {};
    var pageType = zhCurrentPageType();
    var structure = zhContractReport();
    var version = "?";
    try {
      version = (typeof GM_info === "object" && GM_info && GM_info.script && GM_info.script.version) || "?";
    } catch (e) { version = "?"; }
    return {
      time: new Date().toISOString(),
      url: location.href,
      version: version,
      viewport: {
        innerWidth: window.innerWidth,
        clientWidth: root.clientWidth,
        devicePixelRatio: window.devicePixelRatio
      },
      module: {
        enabled: isModuleEnabledHere("zhihuWide"),
        contentWidth: m.contentWidth,
        questionWidth: m.questionWidth,
        feedWidth: m.feedWidth,
        profileWidth: m.profileWidth,
        articleWidth: m.articleWidth,
        hideSideNav: m.hideSideNav,
        cardStyle: m.cardStyle,
        feedCardStyle: m.feedCardStyle,
        answerCardStyle: m.answerCardStyle,
        readerFontSize: m.readerFontSize,
        readerLineHeight: m.readerLineHeight
      },
      route: {
        pathname: location.pathname,
        search: location.search,
        pageType: pageType,
        lastRoute: zhLastRoute,
        anticipatePending: !!zhAnticipateTimer
      },
      flags: {
        q: root.getAttribute("data-wb-zh-q"),
        page: root.getAttribute("data-wb-zh-page"),
        nav: root.getAttribute("data-wb-zh-nav"),
        card: root.getAttribute("data-wb-zh-card"),
        cardFeed: root.getAttribute("data-wb-zh-card-feed"),
        cardAnswer: root.getAttribute("data-wb-zh-card-answer"),
        readerFont: root.getAttribute("data-wb-zh-reader-font"),
        readerLine: root.getAttribute("data-wb-zh-reader-line"),
        newUi: root.getAttribute("data-wb-zh-new")
      },
      vars: {
        wbW: style.getPropertyValue("--wb-zh-w").trim(),
        containerWidth: style.getPropertyValue("--container-width").trim(),
        mainColumnWidth: style.getPropertyValue("--container-main-column-width").trim(),
        mainColumnPaddingX: style.getPropertyValue("--container-main-column-padding-x").trim(),
        qheadLeft: root.style.getPropertyValue("--wb-zh-qhead-left"),
        sbw: root.style.getPropertyValue("--wb-zh-sbw"),
        readerFontSize: root.style.getPropertyValue("--wb-zh-reader-font-size"),
        readerLineHeight: root.style.getPropertyValue("--wb-zh-reader-line-height")
      },
      styles: {
        base: !!document.getElementById(ZH_STYLE_ID),
        dyn: !!document.getElementById(ZH_DYN_ID),
        early: !!document.getElementById(ZH_EARLY_ID)
      },
      markers: {
        shell: document.querySelectorAll("[data-wb-zh-shell]").length,
        mainShell: document.querySelectorAll("[data-wb-zh-main-shell]").length,
        railSlot: document.querySelectorAll("[data-wb-zh-rail-slot]").length,
        rail: document.querySelectorAll("[data-wb-zh-rail='1']").length,
        shellExtra: document.querySelectorAll("[data-wb-zh-shell-extra]").length,
        create: document.querySelectorAll("[data-wb-zh-create]").length,
        geoSide: document.querySelectorAll("[data-wb-zh-side]").length,
        geoMain: document.querySelectorAll("[data-wb-zh-main]").length
      },
      contractSummary: zhContractSummary(structure, pageType),
      structure: structure,
      events: zhDiagEvents.slice(-20)
    };
  }

  // 面板动作 / 需要时调用：输出 JSON 到 Console 并尝试写入剪贴板
  function zhLogDiag() {
    var snap = zhCollectDiag();
    var txt = JSON.stringify(snap, null, 1);
    try { console.log("[网页助手][知乎诊断]\n" + txt); } catch (e) { /* ignore */ }
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        var p = navigator.clipboard.writeText(txt);
        if (p && p.catch) p.catch(function () { /* ignore */ });
      }
    } catch (e) { /* ignore */ }
    return snap;
  }

  // 暴露到页面世界，F12 可直接运行 __wbZhDiag()（返回对象）取快照
  function zhPublishDiag(on) {
    try {
      if (typeof unsafeWindow !== "undefined" && unsafeWindow) {
        if (on) {
          unsafeWindow.__wbZhDiag = function () { return zhCollectDiag(); };
        } else if (unsafeWindow.__wbZhDiag) {
          delete unsafeWindow.__wbZhDiag;
        }
      }
    } catch (e) { /* ignore */ }
  }
