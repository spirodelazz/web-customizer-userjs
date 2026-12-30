  /* ==========================================================
   * 知乎页面净化与本地内容过滤
   * ----------------------------------------------------------
   * 覆盖：展开问题描述、移除未登录弹窗、净化搜索与高亮链接、站外直链、
   * 本地屏蔽用户 / 关键词 / 内容类别、评论关键词折叠。
   * 所有隐藏采用 data-wb-zh-filter 标记 + CSS，不删除站点 DOM；停用模块或
   * 清空配置后统一移除标记并恢复被改写的链接 / 占位符。
   * ========================================================== */
  var ZH_FILTER_ITEM_SEL = [
    ".TopstoryItem",
    ".List-item",
    ".AnswerCard",
    ".SearchResult-Card",
    ".HotItem",
    ".Card.CollectionDetailPageItem",
    ".ContentItem"
  ].join(",");
  var ZH_FILTER_COMMENT_SEL = ".CommentItemV2,.CommentItem";
  var ZH_FILTER_TITLE_SEL = ".ContentItem-title,.QuestionItem-title,.HotItem-title,h2";
  var ZH_FILTER_AUTHOR_SELS = [
    ".ContentItem-meta .AuthorInfo-name .UserLink-link",
    ".AuthorInfo-name .UserLink-link",
    ".ContentItem-meta .AuthorInfo-name",
    ".AuthorInfo-name",
    ".ContentItem-meta .AuthorInfo a.UserLink-link[href*='/people/']",
    ".ContentItem-meta a.UserLink-link[href*='/people/']"
  ];
  var ZH_FILTER_FALLBACK_AUTHOR_SEL = ".RichText.ztext.CopyrightRichText-richText b";
  var ZH_FILTER_COMMENT_AUTHOR_SELS = [
    ".CommentItemV2-meta .UserLink-link",
    ".CommentItemV2-meta .UserLink",
    ".CommentItem-meta .UserLink-link",
    ".CommentItem-meta .UserLink",
    ".UserLink-link",
    "img.Avatar[alt]"
  ];
  var ZH_FILTER_CONTENT_LEAF_SEL = [
    ".ContentItem-title",
    ".ContentItem-meta",
    ".HotItem-title",
    ".AuthorInfo",
    ".CommentContent",
    ".CommentItemV2",
    ".CommentItem"
  ].join(",");
  var ZH_FILTER_QUESTION_SEL = ".QuestionRichText,.QuestionRichText-more";
  var ZH_FILTER_EXTERNAL_SEL = 'a[href*="link.zhihu.com/?target="]';
  var ZH_FILTER_LOGIN_NODE_SEL = [
    ".signFlowModal",
    '[class*="signFlowModal"]',
    ".Question-mainColumnLogin",
    ".AppHeader-login"
  ].join(",");
  var ZH_FILTER_LOGIN_LEAF_SEL = [
    ".signFlowModal",
    '[class*="signFlowModal"]',
    ".Question-mainColumnLogin"
  ].join(",");
  var ZH_FILTER_SEARCH_NODE_SEL = ".SearchBar-input,input[type='search']";
  var ZH_FILTER_SEARCH_LEAF_SEL = ".SearchBar-input";
  var ZH_FILTER_CATEGORY_NODE_SEL = [
    ".KfeCollection-AnswerTopCard-Container",
    ".KfeCollection-PurchaseBtn",
    ".KfeCollection-AnswerTopCard",
    ".KfeCollection-PcCollegeCard-link",
    ".VideoAnswerPlayer",
    ".ZVideoItem-video",
    ".ZVideoItem-cover",
    ".ZVideoItem",
    ".ZvideoItem",
    ".VideoAnswerItem",
    ".ArticleItem",
    ".PinItem",
    ".RelevantQuery"
  ].join(",");
  var ZH_FILTER_TARGET_SEL = [
    ZH_FILTER_CONTENT_LEAF_SEL,
    ZH_FILTER_QUESTION_SEL,
    ZH_FILTER_LOGIN_LEAF_SEL,
    ZH_FILTER_SEARCH_LEAF_SEL,
    ".RelevantQuery"
  ].join(",");

  function zhFilterConfig() {
    return (config && config.modules && config.modules.zhihuWide) || ZH_WIDE_DEFAULTS;
  }

  function zhFilterNodeHas(node, sel) {
    if (!node || node.nodeType !== 1) return false;
    if (node.matches && node.matches(sel)) return true;
    return !!(node.querySelector && node.querySelector(sel));
  }

  function zhFilterState(m) {
    var users = Array.isArray(m.blockedUsers) ? m.blockedUsers : [];
    var keywords = Array.isArray(m.blockedKeywords) ? m.blockedKeywords : [];
    var itemCategories =
      m.blockVideo === true ||
      m.blockArticles === true ||
      m.blockPins === true ||
      m.blockYanXuan === true ||
      m.blockFollowReasons === true ||
      m.blockHotNonQuestion === true ||
      m.blockSearchPromos === true;
    return {
      users: users,
      keywords: keywords,
      itemCategories: itemCategories,
      anyFilter: users.length > 0 || keywords.length > 0 || itemCategories,
      commentKeywords:
        keywords.length > 0 && m.blockKeywordsInComments !== false,
      promo: m.blockSearchPromos === true && location.pathname === "/search",
      external: m.directExternalLinks === true,
      expand: m.expandQuestionDescription === true,
      login: m.removeLoginModal !== false,
      search: m.cleanSearch !== false
    };
  }

  var zhFilterWatchCache = null;

  function zhFilterWatchInfo() {
    if (zhFilterWatchCache) return zhFilterWatchCache;
    var state = zhFilterState(zhFilterConfig());
    var parts = [];
    if (state.anyFilter) {
      parts.push(
        ZH_FILTER_ITEM_SEL,
        ZH_FILTER_COMMENT_SEL,
        ".CommentContent",
        ZH_FILTER_CATEGORY_NODE_SEL
      );
    }
    if (state.expand) parts.push(ZH_FILTER_QUESTION_SEL);
    if (state.external) parts.push(ZH_FILTER_EXTERNAL_SEL);
    if (state.login) parts.push(ZH_FILTER_LOGIN_NODE_SEL);
    if (state.search) parts.push(ZH_FILTER_SEARCH_NODE_SEL);
    zhFilterWatchCache = {
      state: state,
      nodeSel: parts.join(","),
      hasWatch:
        state.anyFilter ||
        state.expand ||
        state.external ||
        state.login ||
        state.search
    };
    return zhFilterWatchCache;
  }

  function zhFilterCollect(roots, sel, includeClosest) {
    var out = [];
    if (!roots || !roots.length || !sel) return out;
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
    for (var i = 0; i < roots.length; i++) {
      var root = roots[i];
      if (!root) continue;
      if (includeClosest && root.closest) {
        var up = null;
        try {
          up = root.closest(sel);
        } catch (e) {
          up = null;
        }
        if (up) add(up);
      }
      if (root.matches) {
        var self = false;
        try {
          self = root.matches(sel);
        } catch (e) {
          self = false;
        }
        if (self) add(root);
      }
      if (root.querySelectorAll) {
        var list = [];
        try {
          list = root.querySelectorAll(sel);
        } catch (e) {
          list = [];
        }
        for (var j = 0; j < list.length; j++) add(list[j]);
      }
    }
    return out;
  }

  function zhFilterMutationsRelevant(records) {
    if (!hostIs("zhihu.com") || !isModuleEnabledHere("zhihuWide")) return false;
    if (!records || !records.length) return false;
    var info = zhFilterWatchInfo();
    var state = info.state;
    if (!info.hasWatch) return false;
    var nodeSel = info.nodeSel;
    for (var i = 0; i < records.length; i++) {
      var rec = records[i];
      if (!rec || (rec.type && rec.type !== "childList")) continue;
      var added = rec.addedNodes || [];
      for (var j = 0; j < added.length; j++) {
        var node = added[j];
        if (!node || node.nodeType !== 1) continue;
        if (
          !state.anyFilter &&
          !state.expand &&
          !state.external &&
          node.matches &&
          node.matches(
            ZH_FILTER_ITEM_SEL + "," + ZH_FILTER_COMMENT_SEL + ",.CommentContent"
          )
        ) {
          continue;
        }
        if (zhFilterNodeHas(node, nodeSel)) return true;
      }
      var target = rec.target;
      var tel = target && target.nodeType === 1 ? target : (target && target.parentElement);
      if (!tel || !tel.closest) continue;
      if (state.anyFilter && tel.closest(ZH_FILTER_CONTENT_LEAF_SEL)) return true;
      if (state.expand && tel.closest(ZH_FILTER_QUESTION_SEL)) return true;
      if (state.external && tel.closest(ZH_FILTER_EXTERNAL_SEL)) return true;
      if (state.login && tel.closest(ZH_FILTER_LOGIN_LEAF_SEL)) return true;
      if (state.search && tel.closest(ZH_FILTER_SEARCH_LEAF_SEL)) return true;
    }
    return false;
  }

  var zhFilterRoute = "";
  var zhFilterReady = false;
  var zhFilterPendingAdds = [];
  var zhFilterPendingTargets = [];
  var zhFilterPendingFull = false;
  var zhFilterHasContentMarks = false;
  var zhFilterHasFilteredMarks = false;
  var zhFilterHasCommentMarks = false;
  var zhFilterHasDirectLinks = false;
  var zhFilterHasPlaceholders = false;
  var zhFilterHasLoginMarks = false;
  var zhFilterHasDescSeen = false;

  function zhFilterFlush() {
    var full = zhFilterPendingFull;
    var adds = zhFilterPendingAdds;
    var targets = zhFilterPendingTargets;
    zhFilterPendingFull = false;
    zhFilterPendingAdds = [];
    zhFilterPendingTargets = [];
    wbSafeRun("zhihuWide", function () {
      zhFilterApply(full, adds, targets);
    });
  }

  var zhFilterFrame = wbRafThrottle(zhFilterFlush);

  function zhFilterSchedule(records) {
    if (!hostIs("zhihu.com")) return;
    if (records && records.length) {
      for (var i = 0; i < records.length; i++) {
        var rec = records[i];
        if (!rec) continue;
        var added = rec.addedNodes || [];
        for (var j = 0; j < added.length; j++) {
          var node = added[j];
          if (node && node.nodeType === 1) zhFilterPendingAdds.push(node);
        }
        var target = rec.target;
        var tel =
          target && target.nodeType === 1
            ? target
            : (target && target.parentElement);
        if (tel && tel.closest && tel.closest(ZH_FILTER_TARGET_SEL)) {
          zhFilterPendingTargets.push(tel);
        }
      }
    } else {
      zhFilterPendingFull = true;
    }
    zhFilterFrame();
  }

  function zhCancelFilter() {
    zhFilterFrame.cancel();
    zhFilterPendingAdds = [];
    zhFilterPendingTargets = [];
    zhFilterPendingFull = false;
  }

  function zhSyncFilterRootAttrs(m) {
    var root = document.documentElement;
    if (!root) return;
    zhSetFlag(root, "data-wb-zh-clean-search", m.cleanSearch !== false);
    zhSetFlag(root, "data-wb-zh-clean-highlight", m.cleanHighlightLink !== false);
    zhSetFlag(root, "data-wb-zh-block-video", m.blockVideo === true);
    zhSetFlag(
      root,
      "data-wb-zh-clean-keywords",
      m.blockKeywordsInComments !== false &&
        Array.isArray(m.blockedKeywords) &&
        m.blockedKeywords.length > 0
    );
  }

  function zhFilterRestoreCommentMarks() {
    if (!zhFilterHasCommentMarks) return;
    var toggles = document.querySelectorAll("[data-wb-zh-comment-toggle]");
    for (var i = 0; i < toggles.length; i++) {
      if (toggles[i].parentNode) toggles[i].parentNode.removeChild(toggles[i]);
    }
    var marked = document.querySelectorAll(
      "[data-wb-zh-comment-fold],[data-wb-zh-comment-unfolded]"
    );
    for (var j = 0; j < marked.length; j++) {
      marked[j].removeAttribute("data-wb-zh-comment-fold");
      marked[j].removeAttribute("data-wb-zh-comment-unfolded");
    }
    zhFilterHasCommentMarks = false;
  }

  function zhFilterClearUnfoldedMarks() {
    if (!zhFilterHasCommentMarks) return;
    var list = document.querySelectorAll("[data-wb-zh-comment-unfolded]");
    for (var i = 0; i < list.length; i++) list[i].removeAttribute("data-wb-zh-comment-unfolded");
  }

  function zhFilterRestoreDirectLinks() {
    if (!zhFilterHasDirectLinks) return;
    var links = document.querySelectorAll("a[data-wb-zh-direct-link]");
    for (var i = 0; i < links.length; i++) {
      var el = links[i];
      var orig = el.getAttribute("data-wb-zh-orig-href");
      if (orig !== null) el.setAttribute("href", orig);
      var rel = el.getAttribute("data-wb-zh-orig-rel");
      if (rel) el.setAttribute("rel", rel);
      else el.removeAttribute("rel");
      el.removeAttribute("data-wb-zh-direct-link");
      el.removeAttribute("data-wb-zh-orig-href");
      el.removeAttribute("data-wb-zh-orig-rel");
    }
    zhFilterHasDirectLinks = false;
  }

  function zhFilterRestoreSearchPlaceholders() {
    if (!zhFilterHasPlaceholders) return;
    var list = document.querySelectorAll("[data-wb-zh-ph-saved]");
    for (var i = 0; i < list.length; i++) {
      var el = list[i];
      if (el.getAttribute("data-wb-zh-had-ph") === "1") {
        el.setAttribute("placeholder", el.getAttribute("data-wb-zh-orig-ph") || "");
      } else {
        el.removeAttribute("placeholder");
      }
      el.removeAttribute("data-wb-zh-ph-saved");
      el.removeAttribute("data-wb-zh-had-ph");
      el.removeAttribute("data-wb-zh-orig-ph");
    }
    zhFilterHasPlaceholders = false;
  }

  function zhFilterRemoveAll() {
    zhFilterRoute = "";
    zhFilterReady = false;
    zhFilterWatchCache = null;
    zhFilterPendingAdds = [];
    zhFilterPendingTargets = [];
    zhFilterPendingFull = false;
    zhFilterFrame.cancel();
    if (zhFilterHasContentMarks) {
      var marks = document.querySelectorAll("[data-wb-zh-filter]");
      for (var i = 0; i < marks.length; i++) marks[i].removeAttribute("data-wb-zh-filter");
      zhFilterHasContentMarks = false;
    }
    if (zhFilterHasFilteredMarks) {
      var filtered = document.querySelectorAll("[data-wb-zh-filtered]");
      for (var j = 0; j < filtered.length; j++) {
        filtered[j].removeAttribute("data-wb-zh-filtered");
      }
      zhFilterHasFilteredMarks = false;
    }
    zhFilterRestoreCommentMarks();
    zhFilterRestoreDirectLinks();
    zhFilterRestoreSearchPlaceholders();
    if (zhFilterHasLoginMarks) {
      var loginMarks = document.querySelectorAll(
        "[data-wb-zh-login-modal],[data-wb-zh-login-dismissed]"
      );
      for (var j2 = 0; j2 < loginMarks.length; j2++) {
        loginMarks[j2].removeAttribute("data-wb-zh-login-modal");
        loginMarks[j2].removeAttribute("data-wb-zh-login-dismissed");
      }
      zhFilterHasLoginMarks = false;
    }
    if (zhFilterHasDescSeen) {
      var descMarks = document.querySelectorAll("[data-wb-zh-desc-seen]");
      for (var k = 0; k < descMarks.length; k++) descMarks[k].removeAttribute("data-wb-zh-desc-seen");
      zhFilterHasDescSeen = false;
    }
    var root = document.documentElement;
    if (root) {
      root.removeAttribute("data-wb-zh-clean-search");
      root.removeAttribute("data-wb-zh-clean-highlight");
      root.removeAttribute("data-wb-zh-block-video");
      root.removeAttribute("data-wb-zh-clean-keywords");
      root.removeAttribute("data-wb-zh-login");
    }
  }

  function zhFilterPassExpand(m, roots) {
    if (m.expandQuestionDescription !== true) return;
    var sel = "button.QuestionRichText-more, .QuestionRichText button";
    var list = roots
      ? zhFilterCollect(roots, sel, true)
      : document.querySelectorAll(sel);
    for (var i = 0; i < list.length; i++) {
      var btn = list[i];
      if (!btn || btn.disabled || btn.getAttribute("data-wb-zh-desc-seen") === "1") continue;
      if (btn.closest && btn.closest(ZH_DENY_SEL)) continue;
      if (!btn.classList.contains("QuestionRichText-more")) {
        var txt = zhNormalizeMatchText(btn.textContent);
        if (txt.indexOf("展开") < 0) continue;
      }
      btn.setAttribute("data-wb-zh-desc-seen", "1");
      zhFilterHasDescSeen = true;
      try {
        btn.click();
      } catch (e) {
        /* ignore */
      }
    }
  }

  function zhFilterPassExternalLinks(m, roots) {
    if (m.directExternalLinks !== true) {
      if (!roots) zhFilterRestoreDirectLinks();
      return;
    }
    var links = roots
      ? zhFilterCollect(roots, ZH_FILTER_EXTERNAL_SEL, true)
      : document.querySelectorAll(ZH_FILTER_EXTERNAL_SEL);
    for (var i = 0; i < links.length; i++) {
      var el = links[i];
      if (el.getAttribute("data-wb-zh-direct-link") === "1") continue;
      if (el.closest && el.closest(".MCNLinkCard,.ZVideoLinkCard,.ADLinkCardContainer")) continue;
      var orig = el.getAttribute("href") || "";
      var decoded = zhDecodeExternalHref(orig);
      if (!decoded) continue;
      var relOrig = el.getAttribute("rel") || "";
      var tokens = relOrig ? relOrig.split(/\s+/) : [];
      if (tokens.indexOf("noopener") < 0) tokens.push("noopener");
      if (tokens.indexOf("noreferrer") < 0) tokens.push("noreferrer");
      el.setAttribute("data-wb-zh-orig-href", orig);
      el.setAttribute("data-wb-zh-orig-rel", relOrig);
      el.setAttribute("href", decoded);
      el.setAttribute("rel", tokens.join(" ").trim());
      el.setAttribute("data-wb-zh-direct-link", "1");
      zhFilterHasDirectLinks = true;
    }
  }

  function zhFilterPassSearch(m) {
    if (m.cleanSearch === false) {
      zhFilterRestoreSearchPlaceholders();
      return;
    }
    var inputs = document.querySelectorAll(
      ".SearchBar-input > input, header.LeanAppHeaderBar input, header.AppHeader input, header input[type='search']"
    );
    if (!inputs.length) return;
    for (var i = 0; i < inputs.length; i++) {
      var el = inputs[i];
      if (!el.hasAttribute("data-wb-zh-ph-saved")) {
        var had = el.hasAttribute("placeholder");
        el.setAttribute("data-wb-zh-ph-saved", "1");
        el.setAttribute("data-wb-zh-had-ph", had ? "1" : "0");
        el.setAttribute("data-wb-zh-orig-ph", had ? el.getAttribute("placeholder") || "" : "");
        zhFilterHasPlaceholders = true;
      }
      if (el.getAttribute("placeholder") !== "") el.setAttribute("placeholder", "");
    }
  }

  function zhFilterHeaderEl() {
    return document.querySelector("header.LeanAppHeaderBar, header.AppHeader, .ColumnPageHeader");
  }

  function zhFilterFindLoginEntry(scope) {
    if (!scope || !scope.querySelectorAll) return null;
    var list = scope.querySelectorAll("button, a");
    for (var i = 0; i < list.length; i++) {
      var el = list[i];
      if (el.closest && el.closest(ZH_DENY_SEL)) continue;
      if (el.classList && el.classList.contains("AppHeader-login")) return el;
      var txt = zhNormalizeMatchText(el.textContent);
      if (txt === "登录/注册" || txt === "登录" || txt === "注册") return el;
    }
    return null;
  }

  function zhIsLoggedOut() {
    if (document.querySelector('.signFlowModal,[class*="signFlowModal"]')) return true;
    var header = zhFilterHeaderEl();
    if (!header) return false;
    if (
      header.querySelector(
        ".AppHeader-profile .AppHeader-menu, .ColumnPageHeader-profile .AppHeader-menu, " +
          ".AppHeader-profileAvatar, .AppHeaderUserInfo, [aria-label*='个人中心']"
      )
    ) {
      return false;
    }
    return !!zhFilterFindLoginEntry(header);
  }

  function zhFilterFindOverlay(el) {
    var cur = el && el.parentElement;
    for (
      var i = 0;
      cur && cur !== document.body && cur !== document.documentElement && i < 10;
      i++, cur = cur.parentElement
    ) {
      var cls = typeof cur.className === "string" ? cur.className : "";
      if (
        cur.getAttribute &&
        (cur.getAttribute("role") === "dialog" ||
          cur.getAttribute("aria-modal") === "true" ||
          /Modal|modal|Overlay|overlay|signFlowModal/.test(cls))
      ) {
        return cur;
      }
      try {
        if (getComputedStyle(cur).position === "fixed") return cur;
      } catch (e) {
        /* ignore */
      }
    }
    return null;
  }

  function zhFilterPassLogin(m) {
    var root = document.documentElement;
    if (!root) return;
    var active = m.removeLoginModal !== false && zhIsLoggedOut();
    zhSetFlag(root, "data-wb-zh-login", active);
    var hasLoginMarks = zhFilterHasLoginMarks;
    if (!active && !hasLoginMarks) return;
    if (!active) {
      var oldMarks = document.querySelectorAll(
        "[data-wb-zh-login-modal],[data-wb-zh-login-dismissed]"
      );
      for (var j = 0; j < oldMarks.length; j++) {
        oldMarks[j].removeAttribute("data-wb-zh-login-modal");
        oldMarks[j].removeAttribute("data-wb-zh-login-dismissed");
      }
      zhFilterHasLoginMarks = false;
      return;
    }
    var modals = document.querySelectorAll('.signFlowModal,[class*="signFlowModal"]');
    for (var i = 0; i < modals.length; i++) {
      var modal = modals[i];
      var wrap = zhFilterFindOverlay(modal) || modal;
      if (wrap && wrap !== document.body && wrap !== document.documentElement) {
        wrap.setAttribute("data-wb-zh-login-modal", "1");
        zhFilterHasLoginMarks = true;
      }
      if (modal.getAttribute("data-wb-zh-login-dismissed") !== "1") {
        modal.setAttribute("data-wb-zh-login-dismissed", "1");
        zhFilterHasLoginMarks = true;
        var close = (wrap || modal).querySelector(
          ".Modal-closeButton, .Button.Modal-closeButton, button[aria-label*='关闭'], button[aria-label*='Close']"
        );
        if (close && !close.disabled) {
          try {
            close.click();
          } catch (e) {
            /* ignore */
          }
        }
      }
    }
    var prompts = document.querySelectorAll(
      '.Question-mainColumnLogin button, [role="dialog"] button, [class*="Modal"] button'
    );
    for (var k = 0; k < prompts.length; k++) {
      var txt = zhNormalizeMatchText(prompts[k].textContent);
      if (txt !== "立即登录/注册" && txt !== "立即登录") continue;
      var box = zhFilterFindOverlay(prompts[k]) || prompts[k].closest("[class*='Login'],[class*='login']");
      if (box && box !== document.body && box !== document.documentElement) {
        box.setAttribute("data-wb-zh-login-modal", "1");
        zhFilterHasLoginMarks = true;
      }
    }
  }

  function zhWatchLoginEntryClick() {
    var handler = function (e) {
      if (!e || e.defaultPrevented || e.button !== 0) return;
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      if (!hostIs("zhihu.com") || !isModuleEnabledHere("zhihuWide")) return;
      var m = zhFilterConfig();
      if (m.removeLoginModal === false) return;
      var t = e.target;
      if (!t || !t.closest) return;
      var entry = t.closest("button, a");
      if (!entry) return;
      var header = entry.closest("header.LeanAppHeaderBar, header.AppHeader, .ColumnPageHeader");
      if (!header) return;
      if (!entry.classList.contains("AppHeader-login")) {
        var txt = zhNormalizeMatchText(entry.textContent);
        if (txt !== "登录/注册" && txt !== "登录" && txt !== "注册") return;
      }
      if (!zhIsLoggedOut()) return;
      try {
        e.preventDefault();
        e.stopImmediatePropagation();
      } catch (err) {
        /* ignore */
      }
      var signin = "https://www.zhihu.com/signin";
      var win = null;
      try {
        win = window.open(signin, "_blank", "noopener,noreferrer");
      } catch (err2) {
        win = null;
      }
      if (!win) {
        try {
          location.href = signin;
        } catch (err3) {
          /* ignore */
        }
      }
    };
    document.addEventListener("click", handler, true);
    return function () {
      document.removeEventListener("click", handler, true);
    };
  }

  // 知乎真实 DOM 的作者区域里常把空文本的头像链接排在用户名链接之前，
  // 逐个候选取首个非空文本，避免 querySelector 命中空链接导致屏蔽失效
  function zhFilterFirstText(root, selectors) {
    if (!root || !root.querySelectorAll) return "";
    for (var i = 0; i < selectors.length; i++) {
      var list = root.querySelectorAll(selectors[i]);
      for (var j = 0; j < list.length; j++) {
        var el = list[j];
        if (!el) continue;
        if (el.tagName === "IMG") {
          var alt = zhNormalizeMatchText(el.getAttribute("alt"));
          if (alt) return alt;
          continue;
        }
        var t = zhNormalizeMatchText(el.textContent);
        if (t) return t;
      }
    }
    return "";
  }

  function zhFilterZopAuthor(item) {
    var ci = item;
    if (!(ci.matches && ci.matches(".ContentItem")) && ci.querySelector) {
      ci = ci.querySelector(".ContentItem");
    }
    var raw = ci && ci.getAttribute ? ci.getAttribute("data-zop") : "";
    if (!raw) return "";
    try {
      var data = JSON.parse(raw);
      if (data && data.authorName) return zhNormalizeMatchText(data.authorName);
    } catch (e) {
      var m = raw.match(/"authorName"\s*:\s*"((?:\\.|[^"\\])*)"/);
      if (m) {
        try {
          return zhNormalizeMatchText(JSON.parse('"' + m[1] + '"'));
        } catch (e2) {
          return zhNormalizeMatchText(m[1]);
        }
      }
    }
    return "";
  }

  function zhFilterItemAuthor(item) {
    var author = zhFilterFirstText(item, ZH_FILTER_AUTHOR_SELS);
    if (author) return author;
    author = zhFilterFirstText(item, [ZH_FILTER_FALLBACK_AUTHOR_SEL]);
    if (author) return author;
    return zhFilterZopAuthor(item);
  }

  function zhFilterItemHref(item, titleEl) {
    var a = titleEl && titleEl.querySelector ? titleEl.querySelector("a[href]") : null;
    if (!a) a = item.querySelector(".ContentItem-title a[href], .HotItem-content a[href], .HotItem-title a[href]");
    if (!a) {
      var links = item.querySelectorAll("a[href]");
      for (var i = 0; i < links.length; i++) {
        var href = links[i].getAttribute("href") || "";
        if (
          /\/zvideo\//.test(href) ||
          /zhuanlan\.zhihu\.com/i.test(href) ||
          /\/p\//.test(href) ||
          /\/pin\//.test(href) ||
          /\/question\/\d+/.test(href)
        ) {
          a = links[i];
          break;
        }
      }
    }
    return a ? a.getAttribute("href") || "" : "";
  }

  function zhFilterItemIsVideo(item, href) {
    if (item.matches(".ZVideoItem,.ZvideoItem,.VideoAnswerItem")) return true;
    if (
      href &&
      (/\/zvideo\//.test(href) ||
        /video\.zhihu\.com/i.test(href) ||
        /\/education\/video-course\//.test(href))
    ) {
      return true;
    }
    return !!item.querySelector(".VideoAnswerPlayer,.ZVideoItem-video,.ZVideoItem-cover");
  }

  function zhFilterItemIsArticle(item, href) {
    if (item.matches(".ArticleItem") || item.querySelector(".ContentItem.ArticleItem")) return true;
    return !!href && (/zhuanlan\.zhihu\.com/i.test(href) || /\/p\//.test(href));
  }

  function zhFilterItemIsPin(item, href) {
    if (item.matches(".PinItem,.ContentItem.PinItem")) return true;
    if (item.querySelector(".ContentItem.PinItem")) return true;
    return !!href && /\/pin\//.test(href);
  }

  function zhFilterItemIsYanXuan(item) {
    return !!item.querySelector(
      ".KfeCollection-AnswerTopCard-Container,.KfeCollection-PurchaseBtn," +
        ".KfeCollection-AnswerTopCard,.KfeCollection-PcCollegeCard-link"
    );
  }

  function zhFilterItemIsFollowReason(item) {
    var path = location.pathname || "";
    var isFollow =
      path.indexOf("/follow") === 0 ||
      item.classList.contains("TopstoryItem-isFollow") ||
      !!(item.closest && item.closest(".TopstoryItem-isFollow"));
    if (!isFollow) return false;
    var byline = item.querySelector(".FeedSource-byline");
    if (byline) {
      var txt = zhNormalizeMatchText(byline.textContent);
      if (txt.indexOf("赞同了") >= 0 || txt.indexOf("关注了") >= 0) return true;
    }
    return !!(
      item.matches('.ContentItem.QuestionItem:not(.AnswerItem):not(.PinItem)') ||
      item.querySelector(
        '.ContentItem[data-za-detail-view-path-module="QuestionItem"]:not(.AnswerItem):not(.PinItem),' +
          ".ContentItem.QuestionItem:not(.AnswerItem):not(.PinItem)"
      )
    );
  }

  function zhFilterItemIsHotNonQuestion(item) {
    if (location.pathname !== "/hot") return false;
    if (!item.matches(".HotItem") && !(item.closest && item.closest(".HotList"))) return false;
    var a = item.querySelector(".HotItem-content a[href], .HotItem-title a[href], a[href]");
    if (!a) return true;
    return !zhIsQuestionHref(a.getAttribute("href") || "");
  }

  function zhFilterItemIsSearchPromo(item, href) {
    if (location.pathname !== "/search") return false;
    if (href && /\/market\//.test(href)) return true;
    return !!item.querySelector(
      "a.KfeCollection-PcCollegeCard-link,.SearchTopicHeader-Title a,.RelevantQuery"
    );
  }

  function zhFilterItemReason(item, m, state) {
    if (
      state.users.length &&
      zhMatchesBlockedUser(zhFilterItemAuthor(item), state.users)
    ) {
      return "user";
    }
    if (!state.keywords.length && !state.itemCategories) return "";
    var titleEl = item.querySelector(ZH_FILTER_TITLE_SEL);
    var titleText = titleEl ? zhNormalizeMatchText(titleEl.textContent) : "";
    if (
      state.keywords.length &&
      titleText &&
      zhMatchesKeyword(titleText, state.keywords)
    ) {
      return "keyword";
    }
    var href = zhFilterItemHref(item, titleEl);
    if (m.blockYanXuan === true && zhFilterItemIsYanXuan(item)) return "yanxuan";
    if (m.blockVideo === true && zhFilterItemIsVideo(item, href)) return "video";
    if (m.blockArticles === true && zhFilterItemIsArticle(item, href)) return "article";
    if (m.blockPins === true && zhFilterItemIsPin(item, href)) return "pin";
    if (m.blockFollowReasons === true && zhFilterItemIsFollowReason(item)) return "follow";
    if (m.blockHotNonQuestion === true && zhFilterItemIsHotNonQuestion(item)) return "hot";
    if (m.blockSearchPromos === true && zhFilterItemIsSearchPromo(item, href)) return "search";
    return "";
  }

  function zhFilterProcessItem(item, m, state) {
    if (!item || (item.closest && item.closest(ZH_DENY_SEL))) return;
    var reason = zhFilterItemReason(item, m, state);
    if (reason) {
      if (item.getAttribute("data-wb-zh-filter") !== reason) {
        item.setAttribute("data-wb-zh-filter", reason);
        zhFilterHasContentMarks = true;
      }
    } else if (item.hasAttribute("data-wb-zh-filter")) {
      item.removeAttribute("data-wb-zh-filter");
    }
    if (item.getAttribute("data-wb-zh-filtered") !== "1") {
      item.setAttribute("data-wb-zh-filtered", "1");
      zhFilterHasFilteredMarks = true;
    }
  }

  function zhFilterCommentAuthor(comment) {
    return zhFilterFirstText(comment, ZH_FILTER_COMMENT_AUTHOR_SELS);
  }

  function zhFilterCommentUnfold(content) {
    content.removeAttribute("data-wb-zh-comment-fold");
    content.setAttribute("data-wb-zh-comment-unfolded", "1");
    zhFilterHasCommentMarks = true;
    var prev = content.previousElementSibling;
    if (prev && prev.matches && prev.matches("[data-wb-zh-comment-toggle]")) {
      if (prev.parentNode) prev.parentNode.removeChild(prev);
    }
  }

  function zhFilterEnsureCommentToggle(content) {
    var prev = content.previousElementSibling;
    if (prev && prev.matches && prev.matches("[data-wb-zh-comment-toggle]")) return;
    var btn = document.createElement("button");
    btn.type = "button";
    btn.className = "wb-zh-comment-toggle";
    btn.setAttribute("data-wb-zh-comment-toggle", "1");
    btn.textContent = "该评论已屏蔽，点击显示";
    zhFilterHasCommentMarks = true;
    btn.addEventListener("click", function (e) {
      e.preventDefault();
      zhFilterCommentUnfold(content);
    });
    if (content.parentNode) content.parentNode.insertBefore(btn, content);
  }

  function zhFilterPassCommentUsers(users, roots) {
    var comments = roots
      ? zhFilterCollect(roots, ZH_FILTER_COMMENT_SEL, true)
      : document.querySelectorAll(ZH_FILTER_COMMENT_SEL);
    for (var i = 0; i < comments.length; i++) {
      var comment = comments[i];
      if (comment.closest && comment.closest(ZH_DENY_SEL)) continue;
      if (zhMatchesBlockedUser(zhFilterCommentAuthor(comment), users)) {
        if (comment.getAttribute("data-wb-zh-filter") !== "user") {
          comment.setAttribute("data-wb-zh-filter", "user");
          zhFilterHasContentMarks = true;
        }
      } else if (
        roots &&
        comment.getAttribute("data-wb-zh-filter") === "user"
      ) {
        comment.removeAttribute("data-wb-zh-filter");
      }
    }
  }

  function zhFilterPassCommentKeywords(keywords, roots) {
    var contents = roots
      ? zhFilterCollect(roots, ".CommentContent", true)
      : document.querySelectorAll(".CommentContent");
    for (var i = 0; i < contents.length; i++) {
      var content = contents[i];
      if (content.closest && content.closest(ZH_DENY_SEL)) continue;
      if (content.getAttribute("data-wb-zh-comment-unfolded") === "1") {
        content.removeAttribute("data-wb-zh-comment-fold");
        continue;
      }
      var alts = [];
      var imgs = content.querySelectorAll("img.sticker[alt]");
      for (var j = 0; j < imgs.length; j++) alts.push(imgs[j].getAttribute("alt"));
      var text = zhCommentMatchText(content.textContent, alts);
      if (zhMatchesKeyword(text, keywords)) {
        if (!content.hasAttribute("data-wb-zh-comment-fold")) {
          content.setAttribute("data-wb-zh-comment-fold", "1");
          zhFilterHasCommentMarks = true;
          zhFilterEnsureCommentToggle(content);
        }
      } else if (content.hasAttribute("data-wb-zh-comment-fold")) {
        zhFilterCommentUnfold(content);
        content.removeAttribute("data-wb-zh-comment-unfolded");
      }
    }
  }

  function zhFilterPassPromoBoxes(roots) {
    var list = roots
      ? zhFilterCollect(roots, ".RelevantQuery", true)
      : document.querySelectorAll(".RelevantQuery");
    for (var i = 0; i < list.length; i++) {
      var box =
        list[i].closest(".Card,.SearchResult-Card,section,.List-item") ||
        (list[i].parentElement && list[i].parentElement.parentElement) ||
        list[i].parentElement;
      if (box && box !== document.body && box !== document.documentElement) {
        if (box.getAttribute("data-wb-zh-filter") !== "search") {
          box.setAttribute("data-wb-zh-filter", "search");
          zhFilterHasContentMarks = true;
        }
      }
    }
  }

  function zhFilterPassContent(m) {
    if (zhFilterHasContentMarks) {
      var marks = document.querySelectorAll("[data-wb-zh-filter]");
      for (var c = 0; c < marks.length; c++) marks[c].removeAttribute("data-wb-zh-filter");
      zhFilterHasContentMarks = false;
    }
    if (zhFilterHasFilteredMarks) {
      var filtered = document.querySelectorAll("[data-wb-zh-filtered]");
      for (var d = 0; d < filtered.length; d++) {
        filtered[d].removeAttribute("data-wb-zh-filtered");
      }
      zhFilterHasFilteredMarks = false;
    }
    var state = zhFilterState(m);
    if (!state.anyFilter) {
      zhFilterRestoreCommentMarks();
      return;
    }

    var items = document.querySelectorAll(ZH_FILTER_ITEM_SEL);
    for (var i = 0; i < items.length; i++) {
      zhFilterProcessItem(items[i], m, state);
    }
    if (state.users.length) zhFilterPassCommentUsers(state.users);
    if (state.commentKeywords) {
      zhFilterPassCommentKeywords(state.keywords);
    } else {
      zhFilterRestoreCommentMarks();
    }
    if (state.promo) {
      zhFilterPassPromoBoxes();
    }
  }

  function zhFilterRootsTouch(roots, leafSel, nodeSel) {
    for (var i = 0; i < roots.length; i++) {
      var root = roots[i];
      if (!root || root.nodeType !== 1) continue;
      if (zhFilterNodeHas(root, nodeSel)) return true;
      if (root.closest) {
        var hit = null;
        try {
          hit = root.closest(leafSel);
        } catch (e) {
          hit = null;
        }
        if (hit) return true;
      }
    }
    return false;
  }

  function zhFilterPassIncremental(m, adds, targets) {
    var roots = [];
    var i;
    for (i = 0; i < adds.length; i++) {
      if (adds[i] && adds[i].nodeType === 1) roots.push(adds[i]);
    }
    for (i = 0; i < targets.length; i++) {
      if (targets[i] && targets[i].nodeType === 1) roots.push(targets[i]);
    }
    if (!roots.length) return;
    var state = zhFilterState(m);
    if (state.expand) zhFilterPassExpand(m, roots);
    if (state.external) zhFilterPassExternalLinks(m, roots);
    if (
      state.login &&
      zhFilterRootsTouch(roots, ZH_FILTER_LOGIN_LEAF_SEL, ZH_FILTER_LOGIN_NODE_SEL)
    ) {
      zhFilterPassLogin(m);
    }
    if (
      state.search &&
      zhFilterRootsTouch(roots, ZH_FILTER_SEARCH_LEAF_SEL, ZH_FILTER_SEARCH_NODE_SEL)
    ) {
      zhFilterPassSearch(m);
    }
    if (!state.anyFilter) return;
    var itemRoots = [];
    for (i = 0; i < roots.length; i++) {
      var root = roots[i];
      if (
        root &&
        root.closest &&
        root.closest(ZH_FILTER_COMMENT_SEL)
      ) {
        continue;
      }
      itemRoots.push(root);
    }
    var items = zhFilterCollect(itemRoots, ZH_FILTER_ITEM_SEL, true);
    for (i = 0; i < items.length; i++) zhFilterProcessItem(items[i], m, state);
    if (state.users.length) zhFilterPassCommentUsers(state.users, roots);
    if (state.commentKeywords) {
      zhFilterPassCommentKeywords(state.keywords, roots);
    }
    if (state.promo) zhFilterPassPromoBoxes(roots);
  }

  function zhFilterApply(forceFull, adds, targets) {
    if (!hostIs("zhihu.com") || !document.body || document.hidden) return;
    if (!isModuleEnabledHere("zhihuWide")) {
      zhFilterRemoveAll();
      return;
    }
    var m = zhFilterConfig();
    var route = location.pathname + location.search;
    var full = forceFull === true || !zhFilterReady || route !== zhFilterRoute;
    zhFilterRoute = route;
    if (full) {
      zhFilterReady = true;
      zhFilterWatchCache = null;
      zhSyncFilterRootAttrs(m);
      zhFilterPassExpand(m);
      zhFilterPassExternalLinks(m);
      zhFilterPassLogin(m);
      zhFilterPassSearch(m);
      zhFilterPassContent(m);
      return;
    }
    zhFilterPassIncremental(m, adds || [], targets || []);
  }
