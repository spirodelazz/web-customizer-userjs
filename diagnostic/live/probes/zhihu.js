(function () {
  "use strict";

  var PROBE_ID = "zhihu";
  var PROBE_TITLE = "知乎脚本标记与布局只读检查";

  function makeContext() {
    return {
      url: location.origin + location.pathname,
      host: location.hostname,
      path: location.pathname,
      title: document.title,
      viewport: {
        width: window.innerWidth || 0,
        height: window.innerHeight || 0,
        dpr: window.devicePixelRatio || 1
      }
    };
  }

  function makeResult(applicable, checks, observations) {
    var passed = 0;
    var failed = 0;
    var skipped = 0;
    for (var i = 0; i < checks.length; i++) {
      if (checks[i].status === "pass") passed++;
      else if (checks[i].status === "fail") failed++;
      else skipped++;
    }
    return JSON.parse(JSON.stringify({
      schemaVersion: 1,
      probe: { id: PROBE_ID, title: PROBE_TITLE, scope: "zhihu" },
      context: makeContext(),
      applicable: applicable,
      ok: applicable && failed === 0,
      summary: {
        total: checks.length,
        passed: passed,
        failed: failed,
        skipped: skipped
      },
      checks: checks,
      observations: observations
    }));
  }

  function addCheck(checks, id, title, status, expected, actual, detail) {
    checks.push({
      id: id,
      title: title,
      status: status,
      expected: expected,
      actual: actual,
      detail: detail || ""
    });
  }

  function normalizePath(path) {
    var p = String(path || "/");
    if (p.length > 1) p = p.replace(/\/+$/, "");
    return p || "/";
  }

  function classifyRoute(path) {
    var raw = String(path || "/");
    var cut = raw.search(/[?#]/);
    if (cut >= 0) raw = raw.slice(0, cut);
    var p = normalizePath(raw);
    if (/^\/question(?:\/|$)/.test(p)) return "question";
    if (/^\/(?:people|org)(?:\/|$)/.test(p)) return "profile";
    if (/^\/search(?:\/|$)/.test(p)) return "search";
    if (/^\/p(?:\/|$)/.test(p)) return "article";
    if (
      p === "/" ||
      p === "/follow" ||
      p === "/hot" ||
      /^\/column(?:\/|$)/.test(p)
    ) {
      return "feed";
    }
    return "other";
  }

  function rectBrief(el) {
    if (!el) return null;
    var r = el.getBoundingClientRect();
    var cs = getComputedStyle(el);
    return {
      x: Math.round(r.left),
      y: Math.round(r.top),
      w: Math.round(r.width),
      h: Math.round(r.height),
      display: cs.display,
      visibility: cs.visibility
    };
  }

  function isRendered(rect) {
    return (
      !!rect &&
      rect.w > 1 &&
      rect.h > 1 &&
      rect.display !== "none" &&
      rect.visibility !== "hidden" &&
      rect.visibility !== "collapse"
    );
  }

  function styleState(id) {
    var el = document.getElementById(id);
    return {
      present: !!el,
      length: el && el.textContent ? el.textContent.length : 0
    };
  }

  var host = String(location.hostname || "").toLowerCase();
  var checks = [];
  if (!/(^|\.)zhihu\.com$/.test(host)) {
    addCheck(
      checks,
      "zhihu.host",
      "当前标签页属于知乎域名",
      "skip",
      "host 匹配 *.zhihu.com",
      host || "(empty)",
      "非知乎站点，专项探针不适用"
    );
    return makeResult(false, checks, { pageType: null });
  }

  var root = document.documentElement;
  var pageType = classifyRoute(location.pathname);
  var rootPage = root ? root.getAttribute("data-wb-zh-page") : null;
  var rootNav = root ? root.getAttribute("data-wb-zh-nav") : null;
  var rootNew = root ? root.getAttribute("data-wb-zh-new") : null;
  var newUi =
    rootNew === "1" || !!document.querySelector("header.LeanAppHeaderBar");

  addCheck(
    checks,
    "zhihu.host",
    "当前标签页属于知乎域名",
    "pass",
    "host 匹配 *.zhihu.com",
    host,
    ""
  );

  addCheck(
    checks,
    "zhihu.page-flag",
    "知乎页面类型标记与路径一致",
    rootPage === pageType ? "pass" : "fail",
    "html[data-wb-zh-page] = " + pageType,
    { attr: rootPage, expected: pageType, path: location.pathname },
    ""
  );

  var baseStyle = styleState("wb-zh-wide-style");
  addCheck(
    checks,
    "zhihu.base-style",
    "知乎基础样式节点已注入",
    baseStyle.present && baseStyle.length > 0 ? "pass" : "fail",
    "#wb-zh-wide-style 存在且内容非空",
    baseStyle,
    ""
  );

  var dynStyle = styleState("wb-zh-wide-dyn");
  addCheck(
    checks,
    "zhihu.dynamic-style",
    "知乎动态宽度样式节点已注入",
    dynStyle.present && dynStyle.length > 0 ? "pass" : "fail",
    "#wb-zh-wide-dyn 存在且内容非空",
    dynStyle,
    "动态样式缺失通常表示 zhihuWide 模块未激活"
  );

  var shellCount = document.querySelectorAll("[data-wb-zh-shell]").length;
  var mainShellCount = document.querySelectorAll(
    "[data-wb-zh-main-shell]"
  ).length;
  var railSlotCount = document.querySelectorAll(
    "[data-wb-zh-rail-slot]"
  ).length;
  if (newUi) {
    addCheck(
      checks,
      "zhihu.shell-markers",
      "新版 UI 外壳标记完整",
      shellCount >= 1 && mainShellCount >= 1 ? "pass" : "fail",
      "存在 data-wb-zh-shell 与 data-wb-zh-main-shell 标记",
      { shell: shellCount, mainShell: mainShellCount, railSlot: railSlotCount },
      ""
    );
  } else {
    addCheck(
      checks,
      "zhihu.shell-markers",
      "新版 UI 外壳标记完整",
      "skip",
      "新版 LeanAppHeaderBar 外壳",
      { newUi: newUi, shell: shellCount, mainShell: mainShellCount },
      "非新版 UI，跳过外壳标记判定"
    );
  }

  var railEls = document.querySelectorAll("[data-wb-zh-rail='1']");
  var rails = [];
  var visibleRails = [];
  for (var r = 0; r < railEls.length; r++) {
    var railRect = rectBrief(railEls[r]);
    rails.push(railRect);
    if (isRendered(railRect)) visibleRails.push(railRect);
  }
  if (rootNav === "hide") {
    addCheck(
      checks,
      "zhihu.left-rail-hidden",
      "左侧导航已标记并隐藏",
      railEls.length > 0 && visibleRails.length === 0 ? "pass" : "fail",
      "存在 data-wb-zh-rail='1' 且没有可见的左侧导航",
      { marked: railEls.length, visible: visibleRails.length, rects: rails },
      ""
    );
  } else {
    addCheck(
      checks,
      "zhihu.left-rail-hidden",
      "左侧导航已标记并隐藏",
      "skip",
      "html[data-wb-zh-nav] = hide",
      { nav: rootNav, marked: railEls.length, visible: visibleRails.length },
      "当前配置未启用隐藏左侧导航"
    );
  }

  var sideEls = document.querySelectorAll(
    ".Topstory-sideColumn,.Topstory-sidebar,.GlobalSideBar,.Question-sideColumn,.QuestionHeader-side,.CreatorEntrance"
  );
  var sideRects = [];
  var visibleSides = [];
  for (var i = 0; i < sideEls.length; i++) {
    var sideRect = rectBrief(sideEls[i]);
    sideRects.push(sideRect);
    if (isRendered(sideRect)) visibleSides.push(sideRect);
  }
  addCheck(
    checks,
    "zhihu.side-columns-hidden",
    "右侧栏与创作入口均不可见",
    sideEls.length === 0
      ? "skip"
      : visibleSides.length === 0
        ? "pass"
        : "fail",
    "已知知乎右侧栏 / 创作入口选择器命中元素均不可见",
    {
      candidates: sideEls.length,
      visible: visibleSides.length,
      rects: sideRects.slice(0, 6)
    },
    sideEls.length === 0 ? "当前页未命中任何右侧栏候选元素" : ""
  );

  var mainSelectors =
    pageType === "question"
      ? [".Question-mainColumn", "[data-wb-zh-main]"]
      : pageType === "profile"
        ? [".Profile-mainColumn", "[data-wb-zh-main]"]
        : pageType === "search"
          ? [".SearchMain", "[data-wb-zh-main]"]
          : pageType === "article"
            ? [".Post-Main", ".Post-RichTextContainer", "[data-wb-zh-main]"]
            : [".Topstory-mainColumn", "[data-wb-zh-main]", "main"];
  var mainEl = null;
  var mainRect = null;
  var mainMatchedSelector = null;
  for (var ms = 0; ms < mainSelectors.length; ms++) {
    var candidate = document.querySelector(mainSelectors[ms]);
    var candidateRect = rectBrief(candidate);
    if (
      candidateRect &&
      candidateRect.w >= 100 &&
      candidateRect.h >= 60 &&
      candidateRect.display !== "none" &&
      candidateRect.visibility !== "hidden"
    ) {
      mainEl = candidate;
      mainRect = candidateRect;
      mainMatchedSelector = mainSelectors[ms];
      break;
    }
  }
  var innerWidth = window.innerWidth || 0;
  if (!mainRect) {
    addCheck(
      checks,
      "zhihu.main-column",
      "主栏可见且宽度合理",
      "fail",
      "命中可见主栏元素",
      { selectors: mainSelectors, rect: null },
      ""
    );
  } else if (innerWidth < 600) {
    addCheck(
      checks,
      "zhihu.main-column",
      "主栏可见且宽度合理",
      "skip",
      "宽视口下主栏宽度在 [480, innerWidth] 内",
      { innerWidth: innerWidth, rect: mainRect },
      "窄视口不判定最小主栏宽度"
    );
  } else {
    addCheck(
      checks,
      "zhihu.main-column",
      "主栏可见且宽度合理",
      mainRect.w >= 480 && mainRect.w <= innerWidth + 2 ? "pass" : "fail",
      "主栏宽度 w ∈ [480, innerWidth + 2]",
      {
        innerWidth: innerWidth,
        w: mainRect.w,
        matchedSelector: mainMatchedSelector
      },
      ""
    );
  }

  var layout = {
    innerWidth: innerWidth,
    clientWidth: root ? root.clientWidth : 0,
    scrollWidth: root ? root.scrollWidth : 0
  };
  addCheck(
    checks,
    "zhihu.horizontal-overflow",
    "知乎页面无横向溢出",
    layout.scrollWidth <= layout.clientWidth + 2 ? "pass" : "fail",
    "documentElement.scrollWidth <= clientWidth + 2",
    layout,
    ""
  );

  var geoMain = document.querySelectorAll("[data-wb-zh-main]").length;
  var geoSide = document.querySelectorAll("[data-wb-zh-side]").length;
  var cardCount = document.querySelectorAll("[data-wb-zh-card]").length;
  var shadowHosts = [];
  var shadowEls = document.querySelectorAll(
    '[id^="wb-customizer-shadow-host"]'
  );
  for (var sh = 0; sh < shadowEls.length; sh++) {
    shadowHosts.push({
      id: shadowEls[sh].id,
      hasShadow: !!shadowEls[sh].shadowRoot
    });
  }

  return makeResult(true, checks, {
    pageType: pageType,
    flags: {
      q: root ? root.getAttribute("data-wb-zh-q") : null,
      page: rootPage,
      nav: rootNav,
      newUi: rootNew,
      card: root ? root.getAttribute("data-wb-zh-card") : null,
      cardFeed: root ? root.getAttribute("data-wb-zh-card-feed") : null,
      cardAnswer: root ? root.getAttribute("data-wb-zh-card-answer") : null
    },
    styles: {
      base: baseStyle,
      dynamic: dynStyle
    },
    cssVars: {
      wbW: root
        ? getComputedStyle(root).getPropertyValue("--wb-zh-w").trim()
        : ""
    },
    markers: {
      shell: shellCount,
      mainShell: mainShellCount,
      railSlot: railSlotCount,
      rail: railEls.length,
      geoMain: geoMain,
      geoSide: geoSide,
      cards: cardCount
    },
    geometry: {
      viewport: makeContext().viewport,
      main: mainRect,
      sides: sideRects.slice(0, 6),
      rails: rails,
      overflow: layout
    },
    shadowHosts: shadowHosts
  });
})()
