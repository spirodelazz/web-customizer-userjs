(function () {
  "use strict";

  var PROBE_ID = "generic";
  var PROBE_TITLE = "通用脚本注入与样式健康检查";

  var SITES = [
    {
      id: "zhihu",
      label: "知乎",
      domains: ["zhihu.com"],
      styles: ["wb-zh-wide-style", "wb-zh-wide-dyn"],
      markerAttrs: [
        "data-wb-zh-page",
        "data-wb-zh-shell",
        "data-wb-zh-main-shell",
        "data-wb-zh-rail",
        "data-wb-zh-side",
        "data-wb-zh-main"
      ]
    },
    {
      id: "douyin",
      label: "抖音",
      domains: ["douyin.com"],
      styles: ["wb-dy-wide-style"],
      markerAttrs: [
        "data-wb-dy-quick-on",
        "data-wb-dy-promo",
        "data-wb-dy-ai",
        "data-wb-dy-related",
        "data-wb-dy-mix-ui",
        "data-wb-dy-mix-hidden"
      ]
    },
    {
      id: "xueqiu",
      label: "雪球",
      domains: ["xueqiu.com"],
      styles: ["wb-xq-wide-style", "wb-xq-wide-dyn", "wb-xq-nav-style"],
      markerAttrs: [
        "data-wb-xq-scope",
        "data-wb-xq-main",
        "data-wb-xq-side",
        "data-wb-xq-done",
        "data-wb-xq-home"
      ]
    },
    {
      id: "bilibili",
      label: "哔哩哔哩",
      domains: ["bilibili.com", "bilibili.tv"],
      styles: ["wb-bili-wide-style"],
      markerAttrs: [
        "data-wb-bili-has",
        "data-wb-bili-drawer",
        "data-wb-bili-dup",
        "data-wb-bili-header",
        "data-wb-bili-ui"
      ]
    },
    {
      id: "x",
      label: "X",
      domains: ["x.com", "twitter.com"],
      styles: ["wb-x-sidebar-style"],
      markerAttrs: []
    }
  ];

  function matchesDomain(host, domain) {
    return host === domain || host.slice(-(domain.length + 1)) === "." + domain;
  }

  function findSite(host) {
    for (var i = 0; i < SITES.length; i++) {
      var site = SITES[i];
      for (var j = 0; j < site.domains.length; j++) {
        if (matchesDomain(host, site.domains[j])) return site;
      }
    }
    return null;
  }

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
      probe: { id: PROBE_ID, title: PROBE_TITLE, scope: "generic" },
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

  function countAttr(attr) {
    try {
      return document.querySelectorAll("[" + attr + "]").length;
    } catch (e) {
      return 0;
    }
  }

  function collectStyleNodes() {
    var nodes = document.querySelectorAll('style[id^="wb-"]');
    var list = [];
    for (var i = 0; i < nodes.length; i++) {
      var el = nodes[i];
      list.push({
        id: el.id,
        length: el.textContent ? el.textContent.length : 0
      });
    }
    return list;
  }

  function collectShadowHosts() {
    var nodes = document.querySelectorAll('[id^="wb-customizer-shadow-host"]');
    var list = [];
    for (var i = 0; i < nodes.length; i++) {
      var el = nodes[i];
      var shadowRoot = el.shadowRoot || null;
      var hasStyle = false;
      var adoptedCount = 0;
      if (shadowRoot) {
        try {
          hasStyle = !!shadowRoot.querySelector("#wb-customizer-shadow-style");
        } catch (e) {
          hasStyle = false;
        }
        try {
          adoptedCount =
            shadowRoot.adoptedStyleSheets &&
            shadowRoot.adoptedStyleSheets.length
              ? shadowRoot.adoptedStyleSheets.length
              : 0;
        } catch (e) {
          adoptedCount = 0;
        }
        if (adoptedCount > 0) hasStyle = true;
      }
      list.push({
        id: el.id,
        hasShadow: !!shadowRoot,
        hasShadowStyle: hasStyle,
        adoptedStyleSheets: adoptedCount
      });
    }
    return list;
  }

  var host = String(location.hostname || "").toLowerCase();
  var site = findSite(host);
  var backtotopHost = document.getElementById(
    "wb-customizer-shadow-host-backtotop"
  );
  if (!site && backtotopHost) {
    site = {
      id: "backtotop",
      label: "通用回到顶部",
      domains: [],
      styles: [],
      markerAttrs: [],
      fallback: true
    };
  }

  var checks = [];
  if (!site) {
    addCheck(
      checks,
      "generic.host-supported",
      "当前站点受通用探针支持",
      "skip",
      "支持的站点域名或通用回到顶部脚本宿主",
      host || "(empty)",
      "未识别到支持的脚本签名，跳过具体检查"
    );
    return makeResult(false, checks, { site: null });
  }

  var styleNodes = collectStyleNodes();
  var styleIds = [];
  for (var s = 0; s < styleNodes.length; s++) styleIds.push(styleNodes[s].id);

  var knownStylesPresent = [];
  for (var k = 0; k < site.styles.length; k++) {
    if (document.getElementById(site.styles[k])) knownStylesPresent.push(site.styles[k]);
  }

  var markerCounts = {};
  var markerTotal = 0;
  for (var m = 0; m < site.markerAttrs.length; m++) {
    var attr = site.markerAttrs[m];
    var count = countAttr(attr);
    if (count > 0) markerCounts[attr] = count;
    markerTotal += count;
  }

  var shadowHosts = collectShadowHosts();
  var scriptDetected =
    knownStylesPresent.length > 0 ||
    markerTotal > 0 ||
    shadowHosts.length > 0;

  addCheck(
    checks,
    "generic.script-detected",
    "检测到当前站点的脚本注入痕迹",
    scriptDetected ? "pass" : "fail",
    "至少命中一个站点样式、data-wb-* 标记或脚本宿主",
    {
      styles: knownStylesPresent,
      markers: markerTotal,
      shadowHosts: shadowHosts.length
    },
    ""
  );

  if (site.styles.length > 0) {
    var primaryStyle = site.styles[0];
    var primaryPresent = !!document.getElementById(primaryStyle);
    addCheck(
      checks,
      "generic.primary-style",
      "主样式节点存在",
      primaryPresent ? "pass" : "fail",
      "存在样式节点 #" + primaryStyle,
      { present: knownStylesPresent, expectedPrimary: primaryStyle },
      ""
    );
  } else {
    addCheck(
      checks,
      "generic.primary-style",
      "主样式节点存在",
      "skip",
      "站点专属主样式节点",
      "通用回到顶部脚本无 document 层主样式",
      "当前识别为通用脚本宿主"
    );
  }

  var emptyStyles = [];
  for (var e = 0; e < styleNodes.length; e++) {
    if (styleNodes[e].length <= 0) emptyStyles.push(styleNodes[e].id);
  }
  addCheck(
    checks,
    "generic.style-content",
    "wb-* 样式节点内容非空",
    styleNodes.length === 0 ? "skip" : emptyStyles.length === 0 ? "pass" : "fail",
    "所有 wb-* 样式节点长度大于 0",
    { count: styleNodes.length, empty: emptyStyles },
    styleNodes.length === 0 ? "document 层没有 wb-* 样式节点" : ""
  );

  var seen = {};
  var duplicates = [];
  for (var d = 0; d < styleNodes.length; d++) {
    var sid = styleNodes[d].id;
    if (seen[sid]) {
      if (duplicates.indexOf(sid) < 0) duplicates.push(sid);
    } else {
      seen[sid] = true;
    }
  }
  addCheck(
    checks,
    "generic.duplicate-style-ids",
    "wb-* 样式节点 id 不重复",
    duplicates.length === 0 ? "pass" : "fail",
    "没有重复的样式节点 id",
    duplicates,
    ""
  );

  var badShadowHosts = [];
  for (var h = 0; h < shadowHosts.length; h++) {
    if (!shadowHosts[h].hasShadow || !shadowHosts[h].hasShadowStyle) {
      badShadowHosts.push(shadowHosts[h].id);
    }
  }
  addCheck(
    checks,
    "generic.shadow-host",
    "脚本宿主为 open shadow root 且包含样式节点",
    shadowHosts.length === 0
      ? "skip"
      : badShadowHosts.length === 0
        ? "pass"
        : "fail",
    "所有 wb-customizer-shadow-host* 宿主可访问 shadowRoot 且含 adoptedStyleSheets 或 #wb-customizer-shadow-style",
    { hosts: shadowHosts, bad: badShadowHosts },
    shadowHosts.length === 0 ? "页面未发现脚本宿主节点" : ""
  );

  var root = document.documentElement;
  var layout = {
    innerWidth: window.innerWidth || 0,
    clientWidth: root ? root.clientWidth : 0,
    scrollWidth: root ? root.scrollWidth : 0
  };
  addCheck(
    checks,
    "generic.horizontal-overflow",
    "页面无横向溢出",
    layout.scrollWidth <= layout.clientWidth + 2 ? "pass" : "fail",
    "documentElement.scrollWidth <= clientWidth + 2",
    layout,
    ""
  );

  return makeResult(true, checks, {
    site: { id: site.id, label: site.label },
    styles: styleNodes,
    markers: markerCounts,
    shadowHosts: shadowHosts,
    layout: layout
  });
})()
