  /* ---------------- 问题路由标记 / 头部对齐测量 / 页面世界 history 钩子 ---------------- */
  // 统一页面分类：宽度覆盖、路由标记、诊断与 CSS 作用域共用同一份判断。
  function zhClassifyRoute(path) {
    var raw = String(path || "/");
    var cut = raw.search(/[?#]/);
    if (cut >= 0) raw = raw.slice(0, cut);
    var p = zhNormalizePath(raw);
    if (/^\/question(?:\/|$)/.test(p)) return "question";
    if (/^\/(?:people|org)(?:\/|$)/.test(p)) return "profile";
    if (/^\/search(?:\/|$)/.test(p)) return "search";
    if (/^\/p(?:\/|$)/.test(p)) return "article";
    if (p === "/" || p === "/follow" || p === "/hot" || /^\/column(?:\/|$)/.test(p)) {
      return "feed";
    }
    return "other";
  }

  function zhCurrentPageType() {
    return zhClassifyRoute(location.pathname || "");
  }

  // 问题页首屏（SSR）阶段语义类名（.Question-mainColumn / .QuestionPage）可能尚未出现，
  // 布局变量覆写规则挂在路由标记 html[data-wb-zh-q="1"] 上（document-start 置位，并由
  // 问题链接点击预置与页面世界 history 钩子维持）。
  function zhIsQuestionPath() {
    return zhCurrentPageType() === "question";
  }

  function zhSyncPageFlag() {
    var root = document.documentElement;
    if (!root) return;
    var page = zhAnticipateTimer ? "question" : zhCurrentPageType();
    if (root.getAttribute("data-wb-zh-page") !== page) {
      root.setAttribute("data-wb-zh-page", page);
    }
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
    zhSyncPageFlag();
  }

  var zhMeasureObs = null;
  var zhMeasureObsEls = [];

  function zhResetMeasureObserver() {
    if (zhMeasureObs) {
      try { zhMeasureObs.disconnect(); } catch (e) { /* ignore */ }
    }
    zhMeasureObs = null;
    zhMeasureObsEls = [];
  }

  function zhObserveMeasureEls(els) {
    if (typeof ResizeObserver !== "function") return;
    var valid = [];
    for (var i = 0; i < els.length; i++) {
      if (els[i] && valid.indexOf(els[i]) < 0) valid.push(els[i]);
    }
    if (valid.length === zhMeasureObsEls.length) {
      var same = true;
      for (var j = 0; j < valid.length; j++) {
        if (valid[j] !== zhMeasureObsEls[j]) { same = false; break; }
      }
      if (same) return;
    }
    zhResetMeasureObserver();
    if (!valid.length) return;
    try {
      zhMeasureObs = new ResizeObserver(function () {
        if (document.hidden) return;
        zhMeasureDirty = true;
        zhSchedule();
      });
      for (var k = 0; k < valid.length; k++) zhMeasureObs.observe(valid[k]);
      zhMeasureObsEls = valid;
    } catch (e) {
      zhResetMeasureObserver();
    }
  }

  function zhClearQuestionMeasureVars() {
    var root = document.documentElement;
    if (root && root.style) {
      root.style.removeProperty("--wb-zh-qhead-left");
      root.style.removeProperty("--wb-zh-sbw");
    }
    zhResetMeasureObserver();
  }

  // 顶栏 PageHeader 定位容器的居中补偿：父级顶栏内容行比可视版心多出滚动条宽
  // （负外边距补偿），仅靠 50% 居中会偏右半个滚动条宽；写入 --wb-zh-sbw 供 CSS
  // 公式兜底（首帧 / SSR 阶段即可精确居中），并用 --wb-zh-qhead-left 实测对齐回答
  // 主列左边界（语义类名未出现时回退到 CSS 公式）
  function zhMeasureLayout(force) {
    var root = document.documentElement;
    if (!root || !root.style) return;
    if (!force && !zhMeasureDirty &&
        zhMeasuredRow && zhMeasuredRow.isConnected &&
        zhMeasuredHead && zhMeasuredHead.isConnected &&
        zhMeasuredMain && zhMeasuredMain.isConnected) return;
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
    zhObserveMeasureEls([row, head, main]);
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
    return zhClassifyRoute((url && url.pathname) || "") === "question";
  }

  // 点击问题链接时：站点路由可能先渲染新页面再更新 URL，隔离沙箱里也拦不到
  // 页面世界的 history；在捕获阶段按链接目标预置问题路由标记，新页面首帧即命中 CSS。
  // 若实际没有发生跳转，再由校验定时器按真实路径纠正标记
  function zhOnQuestionLinkClick(url) {
    if (url.pathname + url.search === wbRouteKey()) return;
    var root = document.documentElement;
    if (root && root.getAttribute("data-wb-zh-q") !== "1") root.setAttribute("data-wb-zh-q", "1");
    if (root) root.setAttribute("data-wb-zh-page", "question");
    var m = (config && config.modules && config.modules.zhihuWide) || ZH_WIDE_DEFAULTS;
    wbSafeRun("zhihuWide", function () {
      zhUpdateWidthCss(zhResolveWidthForPage(m, "question"));
    });
    // 预置滚动条补偿变量，新页面首帧的头部 CSS 公式即可对准回答列
    wbSafeRun("zhihuWide", function () { zhSyncSbwVar(true); });
    if (zhAnticipateTimer) clearTimeout(zhAnticipateTimer);
    zhAnticipateTimer = setTimeout(function () {
      zhAnticipateTimer = null;
      try {
        zhSyncQuestionFlag();
        zhUpdateWidthCss();
      } catch (err) { /* ignore */ }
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
      var inHeader = !!el.closest("header.LeanAppHeaderBar, header.AppHeader");
      var isRoleTab = el.getAttribute("role") === "tab";
      var tabRoute = false;
      if (el.tagName === "A") {
        if (el.origin && el.origin !== location.origin) return;
        var from = wbRouteKey();
        var targetPath = el.pathname || "";
        var to = targetPath + (el.search || "");
        tabRoute =
          to === from
            ? zhIsTabPath(targetPath)
            : zhIsTabSwitchRoute(from, to);
      }
      if (!inHeader && !isRoleTab && !tabRoute) return;
      zhScrollToTop();
    };
    document.addEventListener("click", handler, true);
    return function () {
      document.removeEventListener("click", handler, true);
    };
  }

  /* ---------------- 回答收起：默认 / 双击 / 内容页两侧快捷 ---------------- */
  function zhDoubleClickCollapseWanted() {
    var m = (config && config.modules && config.modules.zhihuWide) || {};
    return m.doubleClickCollapse !== false;
  }

  function zhAutoCollapseWanted() {
    var m = (config && config.modules && config.modules.zhihuWide) || {};
    return m.autoCollapseAnswers !== false;
  }

  function zhSideClickCollapseWanted() {
    var m = (config && config.modules && config.modules.zhihuWide) || {};
    return m.sideClickCollapse !== false;
  }

  function zhAutoCollapseActive() {
    return hostIs("zhihu.com") && isModuleEnabledHere("zhihuWide") &&
      zhAutoCollapseWanted();
  }

  function zhIsCollapseButton(btn) {
    if (!btn) return false;
    if (btn.hasAttribute("data-zop-retract-question")) return true;
    var txt = String(btn.textContent || "").replace(/\s+/g, "");
    if (txt.indexOf("收起") >= 0) return true;
    try {
      return !!btn.querySelector(".ContentItem-arrowIcon.is-active");
    } catch (e) {
      return false;
    }
  }

  function zhAnswerRootOf(btn) {
    if (!btn) return null;
    if (btn.closest) {
      var root = btn.closest(".RichContent");
      if (root) return root;
      root = btn.closest(".AnswerItem,.AnswerCard,.List-item,.TopstoryItem,.Card");
      if (root) return root;
    }
    return btn;
  }

  function zhRootCollapsed(root) {
    return !!(root && root.classList && root.classList.contains("is-collapsed"));
  }

  function zhHasLayoutBox(el) {
    if (!el || !el.getBoundingClientRect) return false;
    var r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  }

  function zhInViewport(el) {
    if (!el || !el.getBoundingClientRect) return false;
    var r = el.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) return false;
    var vw = window.innerWidth || document.documentElement.clientWidth || 0;
    var vh = window.innerHeight || document.documentElement.clientHeight || 0;
    return r.right > 0 && r.left < vw && r.bottom > 0 && r.top < vh;
  }

  function zhRootCollapseButton(root, preferVisible) {
    if (!root || !root.querySelectorAll) return null;
    if (zhRootCollapsed(root)) return null;
    var list = root.querySelectorAll("[data-zop-retract-question],.ContentItem-more");
    var first = null;
    for (var i = 0; i < list.length; i++) {
      var btn = list[i];
      if (!btn || !btn.isConnected || btn.disabled) continue;
      if (btn.closest && btn.closest(ZH_DENY_SEL)) continue;
      if (!zhIsCollapseButton(btn)) continue;
      if (preferVisible && zhInViewport(btn)) return btn;
      if (!first) first = btn;
    }
    return first;
  }

  // 两阶段处理：先收集目标并完成布局读取，再统一点击，避免 click 后逐条
  // 读取 rect 触发强制回流（回答较多时会造成明显延迟）。
  function zhCollectCollapseTargets() {
    var list = document.querySelectorAll(ZH_ANSWER_COLLAPSE_SEL);
    if (!list.length) {
      list = document.querySelectorAll(
        "main.App-main [data-zop-retract-question],main.App-main .RichContent .ContentItem-more," +
          ".QuestionPage [data-zop-retract-question],.QuestionPage .RichContent .ContentItem-more"
      );
    }
    var seen = [];
    var targets = [];
    for (var i = 0; i < list.length; i++) {
      var btn = list[i];
      if (!btn || !btn.isConnected || btn.disabled) continue;
      if (btn.closest && btn.closest(ZH_DENY_SEL)) continue;
      var root = zhAnswerRootOf(btn);
      if (seen.indexOf(root) >= 0) continue;
      if (zhRootCollapsed(root)) {
        seen.push(root);
        continue;
      }
      if (!zhIsCollapseButton(btn)) continue;
      if (!zhHasLayoutBox(btn)) continue;
      seen.push(root);
      targets.push(btn);
    }
    return targets;
  }

  // 只点击回答正文内、当前处于展开态的「收起」按钮；已收起回答直接跳过，
  // 避免把「展开阅读全文」按钮反向点开。
  function zhCollapseAllAnswers() {
    var targets = zhCollectCollapseTargets();
    for (var i = 0; i < targets.length; i++) {
      if (targets[i].isConnected) targets[i].click();
    }
    return targets.length;
  }

  function zhAnswerRootsForPage() {
    var list = document.querySelectorAll(
      ".TopstoryItem .RichContent,.AnswerCard .RichContent,.List-item .RichContent," +
        ".SearchResult-Card .RichContent,.Question-mainColumn .RichContent," +
        ".Profile-main .RichContent,.CollectionsDetailPage .RichContent," +
        ".TopicFeedItem .RichContent,[data-wb-zh-main] .RichContent"
    );
    if (!list.length) list = document.querySelectorAll("main.App-main .RichContent");
    return list;
  }

  function zhAutoCollapseRootsFromNodes(nodes) {
    var out = [];
    var seen = typeof WeakSet === "function" ? new WeakSet() : null;
    var add = function (el) {
      if (!el || el.nodeType !== 1) return;
      if (seen) {
        if (seen.has(el)) return;
        seen.add(el);
      } else if (out.indexOf(el) >= 0) {
        return;
      }
      out.push(el);
    };
    for (var i = 0; i < nodes.length; i++) {
      var node = nodes[i];
      if (!node || node.nodeType !== 1) continue;
      if (node.closest) {
        var up = node.closest(".RichContent");
        if (up) add(up);
      }
      if (node.matches && node.matches(".RichContent")) add(node);
      if (node.querySelectorAll) {
        var list = node.querySelectorAll(".RichContent");
        for (var j = 0; j < list.length; j++) add(list[j]);
      }
    }
    return out;
  }

  function zhAutoCollapsePass(nodes) {
    if (!zhAutoCollapseActive()) return;
    var roots = nodes && nodes.length
      ? zhAutoCollapseRootsFromNodes(nodes)
      : zhAnswerRootsForPage();
    var targets = [];
    for (var i = 0; i < roots.length; i++) {
      var root = roots[i];
      if (!root || !root.isConnected) continue;
      if (root.closest && root.closest(ZH_DENY_SEL)) continue;
      if (root.getAttribute("data-wb-zh-auto-seen") === "1") continue;
      if (!zhHasLayoutBox(root)) continue;
      root.setAttribute("data-wb-zh-auto-seen", "1");
      if (zhRootCollapsed(root)) continue;
      var btn = zhRootCollapseButton(root, false);
      if (!btn || !zhHasLayoutBox(btn)) continue;
      targets.push(btn);
    }
    for (var j = 0; j < targets.length; j++) {
      if (targets[j].isConnected) targets[j].click();
    }
  }

  var zhAutoCollapsePending = [];
  var zhAutoCollapseFull = false;
  var zhAutoCollapseFrame = wbRafThrottle(function () {
    var full = zhAutoCollapseFull;
    var pending = zhAutoCollapsePending;
    zhAutoCollapseFull = false;
    zhAutoCollapsePending = [];
    wbSafeRun("zhihuWide", function () {
      zhAutoCollapsePass(full ? null : pending);
    });
  });

  function zhAutoCollapseSoon(records) {
    if (!zhAutoCollapseActive()) return;
    if (records && records.length) {
      for (var i = 0; i < records.length; i++) {
        var rec = records[i];
        if (!rec) continue;
        var added = rec.addedNodes || [];
        for (var j = 0; j < added.length; j++) {
          if (added[j] && added[j].nodeType === 1) {
            zhAutoCollapsePending.push(added[j]);
          }
        }
      }
    } else {
      zhAutoCollapseFull = true;
    }
    zhAutoCollapseFrame();
  }

  function zhCancelAutoCollapse() {
    zhAutoCollapseFrame.cancel();
    zhAutoCollapsePending = [];
    zhAutoCollapseFull = false;
  }

  function zhClearAutoSeenMarks() {
    var list = document.querySelectorAll("[data-wb-zh-auto-seen]");
    for (var i = 0; i < list.length; i++) list[i].removeAttribute("data-wb-zh-auto-seen");
  }

  function zhCollapseMutationsRelevant(records) {
    if (!zhAutoCollapseActive()) return false;
    for (var i = 0; i < records.length; i++) {
      var rec = records[i];
      if (!rec || rec.type !== "childList") continue;
      var nodes = rec.addedNodes || [];
      for (var j = 0; j < nodes.length; j++) {
        var node = nodes[j];
        if (!node || node.nodeType !== 1) continue;
        if (node.matches && node.matches(ZH_COLLAPSE_WATCH_SEL)) return true;
        if (node.querySelector && node.querySelector(ZH_COLLAPSE_WATCH_SEL)) return true;
      }
    }
    return false;
  }

  function zhCommentCollapseButton(root) {
    if (!root || !root.querySelectorAll) return null;
    var list = root.querySelectorAll(
      ".Comments-container button,.ContentItem-actions button,.ContentItem-action button,button.ContentItem-action"
    );
    var first = null;
    for (var i = 0; i < list.length; i++) {
      var btn = list[i];
      if (!btn || !btn.isConnected || btn.disabled) continue;
      if (btn.closest && btn.closest(ZH_DENY_SEL)) continue;
      var txt = String(btn.textContent || "").replace(/\s+/g, "");
      if (txt.indexOf("收起评论") < 0) continue;
      if (zhInViewport(btn)) return btn;
      if (!first) first = btn;
    }
    return first;
  }

  function zhFindCurrentFeedAnswerRoot() {
    var sticky = document.querySelector(
      ".ContentItem-actions.Sticky.RichContent-actions.is-fixed.is-bottom"
    );
    if (sticky && zhInViewport(sticky)) {
      return sticky.closest(".RichContent") ||
        sticky.closest(".TopstoryItem,.AnswerCard,.List-item,.Card") || sticky;
    }
    var list = document.querySelectorAll(".TopstoryItem,.AnswerCard,.List-item,.SearchResult-Card");
    var vh = window.innerHeight || document.documentElement.clientHeight || 0;
    var mid = vh / 2;
    var best = null, bestDist = Infinity;
    for (var i = 0; i < list.length; i++) {
      var root = list[i];
      if (!root || (root.closest && root.closest(ZH_DENY_SEL))) continue;
      var r = root.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0 || r.bottom <= 0 || r.top >= vh) continue;
      var answerBtn = zhRootCollapseButton(root, true);
      var commentBtn = zhCommentCollapseButton(root);
      if (!answerBtn && !commentBtn) continue;
      var center = (Math.max(r.top, 0) + Math.min(r.bottom, vh)) / 2;
      var dist = Math.abs(center - mid);
      if (dist < bestDist) {
        best = root;
        bestDist = dist;
      }
    }
    return best;
  }

  function zhCollapseCurrentVisible() {
    var root = zhFindCurrentFeedAnswerRoot();
    if (!root) return false;
    var did = false;
    var commentBtn = zhCommentCollapseButton(root);
    var answerBtn = zhRootCollapseButton(root, true);
    if (commentBtn) {
      commentBtn.click();
      did = true;
    }
    if (answerBtn && answerBtn.isConnected) {
      answerBtn.click();
      did = true;
    }
    return did;
  }

  function zhWatchDoubleClickCollapse() {
    var handler = function (e) {
      if (!e || e.button !== 0 || e.defaultPrevented) return;
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      if (!hostIs("zhihu.com") || !isModuleEnabledHere("zhihuWide")) return;
      if (!zhDoubleClickCollapseWanted() || zhCurrentPageType() !== "question") return;
      var t = e.target;
      if (!t || !t.closest) return;
      if (t.closest(ZH_DBLCLICK_IGNORE_SEL) || t.closest(ZH_DENY_SEL)) return;
      var collapsed = zhCollapseAllAnswers();
      if (!collapsed) return;
      try { e.preventDefault(); } catch (err) { /* ignore */ }
      try {
        var sel = window.getSelection && window.getSelection();
        if (sel && sel.removeAllRanges) sel.removeAllRanges();
      } catch (err) { /* ignore */ }
      if (typeof toast === "function") toast("已收起 " + collapsed + " 条回答");
    };
    document.addEventListener("dblclick", handler, true);
    return function () {
      document.removeEventListener("dblclick", handler, true);
    };
  }

  function zhWatchSideClickCollapse() {
    var handler = function (e) {
      if (!e || e.button !== 0 || e.detail !== 1 || e.defaultPrevented) return;
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      if (!hostIs("zhihu.com") || !isModuleEnabledHere("zhihuWide")) return;
      if (!zhSideClickCollapseWanted()) return;
      if (zhCurrentPageType() === "article") return;
      var t = e.target;
      if (!t || !t.closest) return;
      if (t.closest(ZH_DBLCLICK_IGNORE_SEL) || t.closest(ZH_DENY_SEL)) return;
      if (t.closest(".RichContent,.ContentItem,.TopstoryItem,.AnswerCard,.List-item,.Comments-container,.Card,.Topstory-mainColumn")) {
        return;
      }
      if (!t.closest("main.App-main,.Topstory-container,.Topstory,#root,body")) return;
      if (!zhCollapseCurrentVisible()) return;
      try { e.preventDefault(); } catch (err) { /* ignore */ }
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
    if (m.hideSideNav) zhNavAttr("boot");
    zhSyncCardAttrs(m);
    zhSyncReaderAttrs(m);
    zhSyncFilterRootAttrs(m);
    zhSyncQuestionFlag(); // 首屏 SSR 阶段语义类名未出现，宽度 / 头部规则挂在路由标记上
    if (zhCurrentPageType() === "question") {
      wbSafeRun("zhihuWide", function () { zhSyncSbwVar(); });
    }
    zhLastRoute = wbRouteKey();
    return zhTryEarlyCss(zhResolveWidthForPage(m, zhCurrentPageType()));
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
