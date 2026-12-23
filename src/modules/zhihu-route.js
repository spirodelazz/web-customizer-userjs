  /* ---------------- 问题路由标记 / 头部对齐测量 / 页面世界 history 钩子 ---------------- */
  // 问题页首屏（SSR）阶段语义类名（.Question-mainColumn / .QuestionPage）可能尚未出现，
  // 布局变量覆写规则挂在路由标记 html[data-wb-zh-q="1"] 上（document-start 置位，并由
  // 问题链接点击预置与页面世界 history 钩子维持）。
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
  function zhMeasureLayout(force) {
    var root = document.documentElement;
    if (!root || !root.style) return;
    var row = null, head = null, main = null;
    try { row = document.querySelector("header.LeanAppHeaderBar > div"); } catch (e) { row = null; }
    try { head = document.querySelector("header.LeanAppHeaderBar .PageHeader"); } catch (e) { head = null; }
    try { main = document.querySelector(".Question-mainColumn"); } catch (e) { main = null; }
    if (!force && !zhMeasureDirty &&
        row === zhMeasuredRow && head === zhMeasuredHead && main === zhMeasuredMain) return;
    zhMeasuredRow = row;
    zhMeasuredHead = head;
    zhMeasuredMain = main;
    zhMeasureDirty = false;
    if (row) {
      var r = row.getBoundingClientRect();
      var cw = root.clientWidth || 0;
      var sbw = r.width - cw;
      if (!(sbw > 0) || sbw > 80) sbw = 0;
      var val = sbw.toFixed(1) + "px";
      if (root.style.getPropertyValue("--wb-zh-sbw") !== val) {
        root.style.setProperty("--wb-zh-sbw", val);
      }
    } else if (root.style.getPropertyValue("--wb-zh-sbw")) {
      root.style.removeProperty("--wb-zh-sbw");
    }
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

  function zhSyncSbwVar(force) {
    zhMeasureLayout(!!force);
  }

  function zhSyncQuestionHeadOffset(force) {
    zhMeasureLayout(!!force);
  }

  // 站内链接是否指向问题页（供共享 wbWatchLinks 判定）
  function zhIsQuestionUrl(url) {
    return /^\/question(?:\/|$)/.test((url && url.pathname) || "");
  }

  // 点击问题链接时：站点路由可能先渲染新页面再更新 URL，隔离沙箱里也拦不到
  // 页面世界的 history；在捕获阶段按链接目标预置问题路由标记，新页面首帧即命中 CSS。
  // 若实际没有发生跳转，再由校验定时器按真实路径纠正标记
  function zhOnQuestionLinkClick(url) {
    if (url.pathname + url.search === wbRouteKey()) return;
    var root = document.documentElement;
    if (root && root.getAttribute("data-wb-zh-q") !== "1") root.setAttribute("data-wb-zh-q", "1");
    // 预置滚动条补偿变量，新页面首帧的头部 CSS 公式即可对准回答列
    wbSafeRun("xueqiuWide", function () { zhSyncSbwVar(true); });
    if (zhAnticipateTimer) clearTimeout(zhAnticipateTimer);
    zhAnticipateTimer = setTimeout(function () {
      zhAnticipateTimer = null;
      try { zhSyncQuestionFlag(); } catch (err) { /* ignore */ }
    }, 400);
  }

  /* ---------------- 同页 Tab 切换自动回到顶部 ---------------- */
  // 首页顶栏 关注 / 推荐 / 热榜 等同一页面下的 Tab 切换走 SPA 更新，站点不会
  // 重置窗口滚动位置：新 Tab 会停在上一个 Tab 的滚动高度。这里同时覆盖点击
  // （含不改 URL 的页内 Tab 切换）与路由变化（history / replaceState），把页面
  // 带回顶部；浏览器前进 / 后退（popstate）不干预，保留原有滚动还原行为。
  var ZH_HOME_TAB_PATHS = { "/": 1, "/follow": 1, "/hot": 1 };
  var ZH_TAB_ROOTS = { people: 1, org: 1, topic: 1, collection: 1 };
  var ZH_HEADER_TAB_TEXT = { "关注": 1, "推荐": 1, "热榜": 1 };

  function zhMapHas(map, key) {
    return !!map && Object.prototype.hasOwnProperty.call(map, key);
  }

  function zhNormalizePath(path) {
    var p = String(path || "/");
    if (p.charAt(0) !== "/") p = "/" + p;
    p = p.replace(/\/+$/, "");
    return p || "/";
  }

  function zhPathSegments(path) {
    var p = zhNormalizePath(path);
    return p === "/" ? [] : p.slice(1).split("/");
  }

  function zhSplitRoute(key) {
    var s = String(key || "");
    var qi = s.indexOf("?");
    return qi < 0
      ? { path: zhNormalizePath(s), search: "" }
      : { path: zhNormalizePath(s.slice(0, qi)), search: s.slice(qi + 1) };
  }

  // 是否属于同页 Tab 切换：同一路径仅查询参数变化（搜索分类 / 排序筛选），
  // 或首页 关注 / 推荐 / 热榜 之间、同一资源根路径下的单个 Tab 段之间切换
  // （用户主页 / 机构主页 / 话题 / 收藏等：/people/<id> ↔ /people/<id>/answers）
  function zhIsTabSwitchRoute(prevKey, nextKey) {
    if (!prevKey || !nextKey || prevKey === nextKey) return false;
    var a = zhSplitRoute(prevKey);
    var b = zhSplitRoute(nextKey);
    if (a.path === b.path) return a.search !== b.search;
    if (zhMapHas(ZH_HOME_TAB_PATHS, a.path) && zhMapHas(ZH_HOME_TAB_PATHS, b.path)) return true;
    var sa = zhPathSegments(a.path);
    var sb = zhPathSegments(b.path);
    if (sa.length < 2 || sb.length < 2) return false;
    if (!zhMapHas(ZH_TAB_ROOTS, sa[0]) || sa[0] !== sb[0] || sa[1] !== sb[1]) return false;
    return Math.max(sa.length, sb.length) <= 3;
  }

  function zhIsTabPath(path) {
    var p = zhNormalizePath(path);
    if (zhMapHas(ZH_HOME_TAB_PATHS, p)) return true;
    var seg = zhPathSegments(p);
    return seg.length >= 2 && seg.length <= 3 && zhMapHas(ZH_TAB_ROOTS, seg[0]);
  }

  function zhScrollToTop() {
    var y = window.pageYOffset || document.documentElement.scrollTop ||
      (document.body && document.body.scrollTop) || 0;
    if (y < 2) return;
    try {
      window.scrollTo({ top: 0, left: 0, behavior: "instant" });
    } catch (e) {
      try { window.scrollTo(0, 0); } catch (e2) {
        document.documentElement.scrollTop = 0;
        if (document.body) document.body.scrollTop = 0;
      }
    }
  }

  // 顶栏 关注 / 推荐 / 热榜 即使不是 <a>（纯点击切换状态、不改 URL）也按
  // 点击目标回溯到顶栏内文本精确命中的元素判断
  function zhIsHeaderTabText(target) {
    if (!target || !target.closest) return false;
    var hdr = target.closest("header.LeanAppHeaderBar, header.AppHeader");
    if (!hdr) return false;
    var cur = target;
    while (cur && cur !== hdr.parentElement) {
      var txt = String(cur.textContent || "").replace(/\s+/g, "");
      if (zhMapHas(ZH_HEADER_TAB_TEXT, txt)) return true;
      cur = cur.parentElement;
    }
    return false;
  }

  // 捕获阶段监听 Tab 点击：在站点切换内容 / 更新 history 之前就回到顶部，
  // 覆盖不修改 URL 的页内 Tab 切换；返回注销函数
  function zhWatchTabClicks() {
    var handler = function (e) {
      if (!e || e.defaultPrevented || e.button !== 0 ||
          e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      var t = e.target;
      if (!t || !t.closest) return;
      if (zhIsHeaderTabText(t)) {
        zhScrollToTop();
        return;
      }
      var el = t.closest('a[href],[role="tab"]');
      if (!el) return;
      if (el.target === "_blank" || el.hasAttribute("download")) return;
      if (el.closest(ZH_DENY_SEL)) return;
      var url = null;
      if (el.tagName === "A") {
        try { url = new URL(el.href, location.href); } catch (err) { return; }
        if (url.origin !== location.origin) return;
      }
      var inHeader = !!el.closest("header.LeanAppHeaderBar, header.AppHeader");
      var isRoleTab = el.getAttribute("role") === "tab";
      var tabRoute = false;
      if (url) {
        var from = wbRouteKey();
        var to = url.pathname + url.search;
        tabRoute = to === from ? zhIsTabPath(url.pathname) : zhIsTabSwitchRoute(from, to);
      }
      if (!inHeader && !isRoleTab && !tabRoute) return;
      zhScrollToTop();
    };
    document.addEventListener("click", handler, true);
    return function () {
      document.removeEventListener("click", handler, true);
    };
  }

  /* ---------------- document-start 早期预注入 ---------------- */
  function zhTryEarlyCss(w) {
    if (!document.head) return false;
    zhEnsureBaseCss();
    zhUpdateWidthCss(w);
    return !!(document.getElementById(ZH_STYLE_ID) && document.getElementById(ZH_DYN_ID));
  }

  function zhApplyEarly(m) {
    var root = document.documentElement;
    if (!root) return false;
    if (m.hideSideNav) zhNavAttr("hide");
    if (m.cardStyle && !root.hasAttribute("data-wb-zh-card")) {
      root.setAttribute("data-wb-zh-card", "1");
    }
    zhSyncQuestionFlag(); // 首屏 SSR 阶段语义类名未出现，宽度 / 头部规则挂在路由标记上
    wbSafeRun("xueqiuWide", function () { zhSyncSbwVar(); });
    zhLastRoute = wbRouteKey();
    return zhTryEarlyCss(m.contentWidth);
  }

  // @run-at document-start：首帧前就写入关键样式（宽度变量 / 左导航隐藏 /
  // 问题页与热榜铺满 / 卡片规则），并预置 html 标记，避免从热榜等页面进入
  // 问题页时先闪现一帧原生布局。路径排除 / 根节点尚未创建时的重试统一交给
  // 核心早期启动器，避免各模块重复维护一套时序逻辑
  function zhEarlyBoot() {
    bootEarlyModule("zhihuWide", {
      defaults: ZH_WIDE_DEFAULTS,
      settings: ZH_WIDE_SETTINGS,
      hostOk: function () { return hostIs("zhihu.com"); },
      apply: zhApplyEarly
    });
  }

  zhEarlyBoot();
