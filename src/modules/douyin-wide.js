  /* ==========================================================
   * 十九、模块：抖音优化（配置命名空间 modules.douyinWide）
   * ----------------------------------------------------------
   * 左侧导航默认整列隐藏：摘掉 #douyin-navigation（含内部
   * [data-e2e="douyin-navigation"]），释放固定顶栏 #douyin-header 的左侧偏移
   * 并让 #douyin-right-container 铺满。关闭整列隐藏后，仍可按语义类名
   * tab-discover / tab-aisearch / tab-live / tab-vs / tab-series /
   * tab-microgame（不是 CSS Module 哈希）独立摘掉行容器；外层行容器统一包着
   * 结构 `<行容器><div><div class="tab-xxx">…`，只藏链接会留下空行和外边距。
   * 视频详情页使用稳定的 data-e2e 契约：隐藏右侧合集 / 推荐列并让左列
   * 填满版心，播放器随列宽等比展开；关闭清爽模式时原样恢复。
   * 新版详情页右侧面板（#videoSideCard）使用 Semi Tabs 呈现 AI / TA的作品 /
   * 评论 / 合集：默认隐藏 AI 标签，CSS 优先命中 AI 图标（35×22 viewBox）与
   * 首个图标标签，文案变体由轻量标记函数在右侧面板内按精确文案打标隐藏，
   * 其余标签保持可用。
   * 下载 / APP 推广入口与顶部营销入口没有稳定类名，由带过滤的轻量标记
   * 函数按文字识别；共用 body 观察器并只扫描顶部与左侧导航，不扫信息流。
   * 左侧整栏隐藏后，顶栏左侧空出的位置补一组「推荐 / 关注 / 我的」快捷
   * 入口（链接地址取自左侧导航里的原生链接，取不到时回退固定路径），
   * 跟随当前路径高亮；恢复整栏时整体移除。
   * 样式在 document-start 预注入，首帧即按最终布局渲染。
   * ========================================================== */
  var DY_WIDE_STYLE_ID = "wb-dy-wide-style";
  var DY_PROMO_ATTR = "data-wb-dy-promo";
  var DY_AI_ATTR = "data-wb-dy-ai";
  var DY_QUICK_NAV_ID = "wb-dy-quick-nav";
  var DY_QUICK_ON_ATTR = "data-wb-dy-quick-on";
  var DY_QUICK_KEY_ATTR = "data-wb-dy-quick-key";
  var DY_QUICK_LINKS = [
    { key: "recommend", label: "推荐", path: "/", tab: "tab-recommend" },
    { key: "follow", label: "关注", path: "/follow", tab: "tab-follow" },
    { key: "user_self", label: "我的", path: "/user/self", tab: "tab-user_self" }
  ];
  var DY_AI_PANEL_SEL =
    "#videoSideCard,#relatedVideoCard,#chapterVideoSideCard,#chapterVideoCard,#layoutSideCard";
  var DY_AI_KNOWN_TABS = [
    "TA的作品",
    "我的作品",
    "TA的喜欢",
    "TA的收藏",
    "收藏夹",
    "编辑精选",
    "摘要",
    "观看历史",
    "评论",
    "合集",
    "短剧",
    "相关推荐",
    "热点"
  ];
  var DY_NAV_TABS = [
    { key: "hideDiscover", name: "tab-discover" },
    { key: "hideAiSearch", name: "tab-aisearch" },
    { key: "hideLive", name: "tab-live" },
    { key: "hideTheater", name: "tab-vs" },
    { key: "hideSeries", name: "tab-series" },
    { key: "hideGames", name: "tab-microgame" }
  ];
  var DY_DEFAULTS = {
    hideSideNav: true,
    hideDiscover: true,
    hideAiSearch: true,
    hideLive: true,
    hideTheater: true,
    hideSeries: true,
    hideGames: true,
    videoClean: true,
    hideRightAi: true,
    hidePromo: true
  };
  var DY_SETTINGS = [
    { key: "hideSideNav", label: "隐藏整个左侧导航栏", type: "boolean" },
    { key: "hideDiscover", label: "隐藏左侧「精选」", type: "boolean" },
    { key: "hideAiSearch", label: "隐藏左侧「AI抖音」", type: "boolean" },
    { key: "hideLive", label: "隐藏左侧「直播」", type: "boolean" },
    { key: "hideTheater", label: "隐藏左侧「放映厅」", type: "boolean" },
    { key: "hideSeries", label: "隐藏左侧「短剧」", type: "boolean" },
    { key: "hideGames", label: "隐藏左侧「小游戏」", type: "boolean" },
    {
      key: "videoClean",
      label: "视频页清爽模式（隐藏右侧栏并加宽播放器）",
      type: "boolean"
    },
    {
      key: "hideRightAi",
      label: "隐藏右侧面板「AI」标签（保留 TA的作品 / 评论 / 合集）",
      type: "boolean"
    },
    {
      key: "hidePromo",
      label: "隐藏下载 / APP 推广与顶部营销入口（充钻石 / 客户端 / 壁纸）",
      type: "boolean"
    }
  ];
  var DY_TOP_PROMO_TEXTS = ["充钻石", "客户端", "壁纸"];
  var DY_NAV_PROMO_TEXTS = ["下载抖音精选", "手机随时看更方便", "下载APP"];

  function isDouyinHost() {
    return hostIs("douyin.com");
  }

  function douyinCleanText(el) {
    return String((el && el.textContent) || "").replace(/\s+/g, "");
  }

  function douyinTextMatches(el, labels, tail) {
    var text = douyinCleanText(el);
    if (!text) return false;
    for (var i = 0; i < labels.length; i++) {
      if (text.indexOf(labels[i]) === 0 && text.length <= labels[i].length + tail) return true;
    }
    return false;
  }

  function douyinWideCss(m) {
    m = m || DY_DEFAULTS;
    var rules = [];
    if (m.hideSideNav !== false) {
      rules.push('#douyin-navigation,[data-e2e="douyin-navigation"]{display:none!important;}');
      rules.push(
        "#douyin-right-container{flex:1 1 auto!important;width:auto!important;min-width:0!important;}"
      );
      rules.push("#douyin-header{left:0!important;width:100%!important;}");
    }
    if (m.hideSideNav !== false) {
      rules.push(
        "#" + DY_QUICK_NAV_ID +
          "{position:absolute;left:0;top:0;height:100%;display:flex;align-items:center;" +
          "gap:2px;padding:0 16px;box-sizing:border-box;z-index:20;font-size:15px;" +
          "font-weight:500;line-height:1;color:rgba(255,255,255,.75);}"
      );
      rules.push(
        "#" + DY_QUICK_NAV_ID + ">a{display:flex;align-items:center;height:32px;" +
          "padding:0 12px;border-radius:8px;color:inherit;text-decoration:none;" +
          "transition:background-color .15s,color .15s;}"
      );
      rules.push(
        "#" + DY_QUICK_NAV_ID + ">a:hover{background:rgba(255,255,255,.12);color:#fff;}"
      );
      rules.push(
        "#" + DY_QUICK_NAV_ID + ">a[" + DY_QUICK_ON_ATTR + '="1"]{' +
          "background:rgba(255,255,255,.16);color:#fff;}"
      );
    }
    var rowSelectors = [];
    DY_NAV_TABS.forEach(function (item) {
      if (m[item.key] !== false) rowSelectors.push("div:has(> div > ." + item.name + ")");
    });
    if (rowSelectors.length) {
      rules.push(rowSelectors.join(",") + "{display:none!important;}");
    }
    if (m.videoClean !== false) {
      rules.push(
        '[data-e2e="video-detail"] > div:has(> [data-e2e="related-video"]){display:none!important;}'
      );
      rules.push(
        '[data-e2e="video-detail"] > div:first-child{flex:1 1 auto!important;width:auto!important;' +
          "min-width:0!important;padding-right:0!important;}"
      );
      rules.push('[data-e2e="video-detail"]{padding-right:0!important;}');
    }
    if (m.hideRightAi !== false) {
      var aiRoots =
        "#videoSideCard,#relatedVideoCard,#chapterVideoCard,#layoutSideCard," +
        "[data-fullscreen-layout-side-card-content]";
      var logoRules = [];
      var firstIconRules = [];
      aiRoots.split(",").forEach(function (root) {
        logoRules.push(root + ' .semi-tabs-bar > .semi-tabs-tab:has(svg[viewBox="0 0 35 22"])');
        firstIconRules.push(root + " .semi-tabs-bar > .semi-tabs-tab:first-child:has(svg)");
      });
      rules.push(
        logoRules.join(",") + ',[data-wb-dy-ai="1"]{display:none!important;}'
      );
      rules.push(firstIconRules.join(",") + "{display:none!important;}");
    }
    if (m.hidePromo !== false) {
      rules.push('[data-wb-dy-promo="1"]{display:none!important;}');
    }
    return rules.join("\n");
  }

  function douyinPromoWanted() {
    var m = (config && config.modules && config.modules.douyinWide) || DY_DEFAULTS;
    return m.hidePromo !== false;
  }

  function douyinAiWanted() {
    var m = (config && config.modules && config.modules.douyinWide) || DY_DEFAULTS;
    return m.hideRightAi !== false;
  }

  function douyinAiTabText(tab) {
    return String((tab && tab.textContent) || "").replace(/\s+/g, "");
  }

  function douyinAiTabHasLogo(tab) {
    return !!(tab && tab.querySelector && tab.querySelector('svg[viewBox="0 0 35 22"]'));
  }

  function douyinAiTabHasKnownSibling(tabs, self) {
    for (var i = 0; i < tabs.length; i++) {
      if (tabs[i] === self) continue;
      var text = douyinAiTabText(tabs[i]);
      for (var j = 0; j < DY_AI_KNOWN_TABS.length; j++) {
        if (text.indexOf(DY_AI_KNOWN_TABS[j]) === 0) return true;
      }
    }
    return false;
  }

  function douyinIsAiTab(tab, isFirst, tabs) {
    if (douyinAiTabHasLogo(tab)) return true;
    var text = douyinAiTabText(tab);
    if (/^AI(抖音|搜索|助手|创作|问答|总结)?$/i.test(text)) return true;
    return (
      isFirst &&
      !text &&
      !!tab.querySelector("svg,img") &&
      douyinAiTabHasKnownSibling(tabs, tab)
    );
  }

  function douyinMarkRightAi() {
    if (!document.body) return;
    var roots = document.querySelectorAll(DY_AI_PANEL_SEL);
    for (var i = 0; i < roots.length; i++) {
      var tabs = roots[i].querySelectorAll(".semi-tabs-bar > .semi-tabs-tab");
      for (var j = 0; j < tabs.length; j++) {
        if (douyinIsAiTab(tabs[j], j === 0, tabs)) tabs[j].setAttribute(DY_AI_ATTR, "1");
        else if (tabs[j].getAttribute(DY_AI_ATTR) === "1") tabs[j].removeAttribute(DY_AI_ATTR);
      }
    }
  }

  function douyinRestoreRightAi() {
    var marked = document.querySelectorAll("[data-wb-dy-ai]");
    for (var i = 0; i < marked.length; i++) marked[i].removeAttribute(DY_AI_ATTR);
  }

  function douyinAiNodeRelevant(node) {
    if (!node || node.nodeType !== 1) return false;
    if (
      node.matches &&
      node.matches(DY_AI_PANEL_SEL + ",.semi-tabs,.semi-tabs-bar,.semi-tabs-tab")
    ) {
      return true;
    }
    return !!(
      node.querySelector &&
      node.querySelector(DY_AI_PANEL_SEL + ",.semi-tabs-bar,.semi-tabs-tab")
    );
  }

  function douyinAiMutationsRelevant(records) {
    if (!records || !records.length) return false;
    for (var i = 0; i < records.length; i++) {
      var rec = records[i];
      if (!rec || (rec.type && rec.type !== "childList")) continue;
      var t = rec.target;
      var tel = t && t.nodeType === 1 ? t : t && t.parentElement;
      if (
        tel &&
        tel.matches &&
        tel.matches(".semi-tabs,.semi-tabs-bar,.semi-tabs-tab")
      ) {
        return true;
      }
      var lists = [rec.addedNodes, rec.removedNodes];
      for (var l = 0; l < lists.length; l++) {
        var nodes = lists[l];
        for (var k = 0; nodes && k < nodes.length; k++) {
          if (douyinAiNodeRelevant(nodes[k])) return true;
        }
      }
    }
    return false;
  }

  function douyinFindTopBar() {
    var search = document.querySelector('[data-e2e="searchbar-input"]');
    if (!search) return null;
    var n = search;
    for (var i = 0; i < 8 && n; i++, n = n.parentElement) {
      if (
        !n.querySelector(
          '[data-e2e="notice-entry"],[data-e2e="im-entry"],[data-e2e="something-button"]'
        )
      ) {
        continue;
      }
      var r = n.getBoundingClientRect();
      if (r.height > 0 && r.height <= 100 && r.width >= 400) return n;
    }
    return null;
  }

  function douyinMarkTopPromo() {
    var topbar = douyinFindTopBar();
    if (!topbar) {
      var btns = document.querySelectorAll('[data-e2e="something-button"]');
      for (var i = 0; i < btns.length; i++) {
        if (douyinTextMatches(btns[i], DY_TOP_PROMO_TEXTS, 4)) {
          btns[i].setAttribute(DY_PROMO_ATTR, "1");
        }
      }
      return;
    }
    var nodes = topbar.querySelectorAll("div,a,button");
    for (var j = 0; j < nodes.length; j++) {
      var el = nodes[j];
      if (el.getAttribute(DY_PROMO_ATTR) === "1") continue;
      if (!douyinTextMatches(el, DY_TOP_PROMO_TEXTS, 4)) continue;
      var target = el;
      var p = el;
      for (var d = 0; d < 5 && p && p !== topbar; d++) {
        var parent = p.parentElement;
        if (!parent || parent === topbar) break;
        var pr = parent.getBoundingClientRect();
        if (pr.width > 120 || pr.height > 64) break;
        if (!douyinTextMatches(parent, DY_TOP_PROMO_TEXTS, 4)) break;
        target = parent;
        p = parent;
      }
      target.setAttribute(DY_PROMO_ATTR, "1");
    }
  }

  function douyinMarkPromo() {
    if (!document.body) return;
    var i;
    douyinMarkTopPromo();
    var nav = document.querySelector('[data-e2e="douyin-navigation"]');
    if (!nav) return;
    var nodes = nav.querySelectorAll("div,a,button");
    for (i = 0; i < nodes.length; i++) {
      var el = nodes[i];
      if (el.getAttribute(DY_PROMO_ATTR) === "1") continue;
      if (!douyinTextMatches(el, DY_NAV_PROMO_TEXTS, 8)) continue;
      var target = el;
      var p = el;
      for (var d = 0; d < 6 && p; d++, p = p.parentElement) {
        if (getComputedStyle(p).position === "fixed") {
          target = p;
          break;
        }
      }
      target.setAttribute(DY_PROMO_ATTR, "1");
    }
  }

  function douyinRestorePromo() {
    var marked = document.querySelectorAll("[data-wb-dy-promo]");
    for (var i = 0; i < marked.length; i++) marked[i].removeAttribute(DY_PROMO_ATTR);
  }

  /* ---------------- 顶栏左侧快捷入口：推荐 / 关注 / 我的 ---------------- */
  // 左侧整栏隐藏后，顶栏左上角会空出一块。这里补一组等价入口：链接直接取
  // 左侧导航里对应的原生链接（保留站点 query 参数），取不到时回退固定路径；
  // 高亮只按当前路径判断，「推荐」是默认态（非关注 / 非我的即推荐）。
  function douyinQuickNavWanted() {
    var m = (config && config.modules && config.modules.douyinWide) || DY_DEFAULTS;
    return m.hideSideNav !== false;
  }

  function douyinQuickNavHref(item) {
    var nav = document.querySelector('[data-e2e="douyin-navigation"]');
    if (nav) {
      var anchor = nav.querySelector("." + item.tab + " a[href]");
      var href = anchor && anchor.getAttribute("href");
      if (href) return href;
    }
    return item.path;
  }

  function douyinQuickNavActive(key) {
    var path = String(location.pathname || "/");
    if (key === "follow") return path.indexOf("/follow") === 0;
    if (key === "user_self") return path.indexOf("/user/self") === 0;
    return path.indexOf("/follow") !== 0 && path.indexOf("/user/self") !== 0;
  }

  function douyinSetQuickNavActive(key) {
    var wrap = document.getElementById(DY_QUICK_NAV_ID);
    if (!wrap) return;
    var links = wrap.getElementsByTagName("a");
    for (var i = 0; i < links.length; i++) {
      if (links[i].getAttribute(DY_QUICK_KEY_ATTR) === key) {
        links[i].setAttribute(DY_QUICK_ON_ATTR, "1");
      } else {
        links[i].removeAttribute(DY_QUICK_ON_ATTR);
      }
    }
  }

  function douyinBuildQuickNav() {
    var wrap = document.createElement("div");
    wrap.id = DY_QUICK_NAV_ID;
    for (var i = 0; i < DY_QUICK_LINKS.length; i++) {
      var item = DY_QUICK_LINKS[i];
      var link = document.createElement("a");
      link.setAttribute(DY_QUICK_KEY_ATTR, item.key);
      link.setAttribute("href", douyinQuickNavHref(item));
      link.textContent = item.label;
      if (douyinQuickNavActive(item.key)) link.setAttribute(DY_QUICK_ON_ATTR, "1");
      wrap.appendChild(link);
    }
    wrap.addEventListener("click", function (e) {
      var target = e.target;
      var link = target && target.closest ? target.closest("a[" + DY_QUICK_KEY_ATTR + "]") : null;
      if (link) douyinSetQuickNavActive(link.getAttribute(DY_QUICK_KEY_ATTR));
    });
    return wrap;
  }

  function douyinRemoveQuickNav() {
    var el = document.getElementById(DY_QUICK_NAV_ID);
    if (el && el.parentNode) el.parentNode.removeChild(el);
  }

  function douyinSyncQuickNav() {
    if (!document.body) return;
    if (!douyinQuickNavWanted()) {
      douyinRemoveQuickNav();
      return;
    }
    var header = document.getElementById("douyin-header");
    if (!header) return;
    var wrap = document.getElementById(DY_QUICK_NAV_ID);
    if (!wrap) {
      wrap = douyinBuildQuickNav();
      header.appendChild(wrap);
    } else if (wrap.parentNode !== header) {
      header.appendChild(wrap);
    }
    var key = null;
    for (var i = 0; i < DY_QUICK_LINKS.length; i++) {
      if (douyinQuickNavActive(DY_QUICK_LINKS[i].key)) {
        key = DY_QUICK_LINKS[i].key;
        break;
      }
    }
    if (key) douyinSetQuickNavActive(key);
    var links = wrap.getElementsByTagName("a");
    for (var j = 0; j < links.length; j++) {
      for (var k = 0; k < DY_QUICK_LINKS.length; k++) {
        if (DY_QUICK_LINKS[k].key !== links[j].getAttribute(DY_QUICK_KEY_ATTR)) continue;
        var href = douyinQuickNavHref(DY_QUICK_LINKS[k]);
        if (links[j].getAttribute("href") !== href) links[j].setAttribute("href", href);
      }
    }
  }

  function applyDouyinWide() {
    if (!isDouyinHost()) return;
    var m = (config && config.modules && config.modules.douyinWide) || DY_DEFAULTS;
    var css = douyinWideCss(m);
    if (css) setPageStyle(DY_WIDE_STYLE_ID, css);
    else removePageStyle(DY_WIDE_STYLE_ID);
    if (m.hidePromo === false) douyinRestorePromo();
    else douyinMarkPromo();
    if (m.hideRightAi === false) douyinRestoreRightAi();
    else douyinMarkRightAi();
    douyinSyncQuickNav();
  }

  function douyinPromoMutationsRelevant(records) {
    return mutationRelevant(records, {
      ignoreTargetSel:
        '[data-e2e="comment-list"],[data-e2e="related-video"],[data-e2e="video-detail"],' +
        '[data-e2e="player-container"],footer',
      ignoreNodeSel: "script,style,link,video,canvas,img,svg"
    });
  }

  var douyinRefreshScheduled = wbThrottle(function () {
    wbSafeRun("douyinWide", function () {
      if (douyinPromoWanted()) douyinMarkPromo();
      if (douyinAiWanted()) douyinMarkRightAi();
      douyinSyncQuickNav();
    });
  }, 400);

  function activateDouyinWide() {
    if (!isDouyinHost()) return null;
    applyDouyinWide();
    var offMutation = onBodyMutation(function () {
      if (douyinPromoWanted()) douyinRefreshScheduled();
    }, douyinPromoMutationsRelevant);
    var offAiMutation = onBodyMutation(function () {
      if (douyinAiWanted()) douyinRefreshScheduled();
    }, douyinAiMutationsRelevant);
    var onReady = function () {
      if (douyinPromoWanted()) wbSafeRun("douyinWide", douyinMarkPromo);
      else wbSafeRun("douyinWide", douyinRestorePromo);
      if (douyinAiWanted()) wbSafeRun("douyinWide", douyinMarkRightAi);
      else wbSafeRun("douyinWide", douyinRestoreRightAi);
      wbSafeRun("douyinWide", douyinSyncQuickNav);
    };
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", onReady, { once: true });
    } else {
      onReady();
    }
    return function () {
      offMutation();
      offAiMutation();
      douyinRefreshScheduled.cancel();
      document.removeEventListener("DOMContentLoaded", onReady);
      wbSafeRun("douyinWide", douyinRestorePromo);
      wbSafeRun("douyinWide", douyinRestoreRightAi);
      douyinRemoveQuickNav();
      removePageStyle(DY_WIDE_STYLE_ID);
    };
  }

  defineModule({
    id: "douyinWide",
    label: "抖音优化（精简左侧入口 / 视频页清爽）",
    icon: "🎵",
    hosts: ["douyin.com"],
    defaults: DY_DEFAULTS,
    settings: DY_SETTINGS,
    migrate: function (m, ctx) {
      var legacy = ctx.legacyModules && ctx.legacyModules.douyinNavHide;
      if (!legacy || typeof legacy !== "object") return m;
      if (m.enabled === undefined) {
        var on = parseBoolCompat(legacy.enabled);
        if (on === false) m.enabled = false;
      }
      if (m.excludePaths === undefined && Array.isArray(legacy.excludePaths)) {
        m.excludePaths = legacy.excludePaths.slice();
      }
      return m;
    },
    activate: activateDouyinWide,
    refresh: function () {
      applyDouyinWide();
    }
  });

  /* ---------------- document-start 早期预注入 ---------------- */
  // 早期配置读取与 defineModule 共用同一份默认值 / 设置元数据。
  bootEarlyPageStyle("douyinWide", {
    styleId: DY_WIDE_STYLE_ID,
    defaults: DY_DEFAULTS,
    settings: DY_SETTINGS,
    css: douyinWideCss,
    hostOk: isDouyinHost
  });
