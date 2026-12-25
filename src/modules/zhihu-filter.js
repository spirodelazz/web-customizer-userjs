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
  var ZH_FILTER_LEAF_SEL = [
    ".ContentItem-title",
    ".ContentItem-meta",
    ".HotItem-title",
    ".AuthorInfo",
    ".CommentContent",
    ".CommentItemV2",
    ".CommentItem",
    ".QuestionRichText",
    ".QuestionRichText-more",
    ".Question-mainColumnLogin",
    ".SearchBar-input",
    ".signFlowModal",
    '[class*="signFlowModal"]',
    ".AppHeader-login"
  ].join(",");
  var ZH_FILTER_MUTATION_SEL = [
    ZH_FILTER_ITEM_SEL,
    ZH_FILTER_COMMENT_SEL,
    ".CommentContent",
    ".QuestionRichText",
    ".QuestionRichText-more",
    ".Question-mainColumnLogin",
    ".SearchBar-input",
    ".signFlowModal",
    '[class*="signFlowModal"]',
    "header.LeanAppHeaderBar",
    "header.AppHeader",
    ".ColumnPageHeader",
    'a[href*="link.zhihu.com"]',
    'a[href*="zhida.zhihu.com"]'
  ].join(",");

  function zhFilterConfig() {
    return (config && config.modules && config.modules.zhihuWide) || ZH_WIDE_DEFAULTS;
  }

  function zhFilterNodeHas(node, sel) {
    if (!node || node.nodeType !== 1) return false;
    if (node.matches && node.matches(sel)) return true;
    return !!(node.querySelector && node.querySelector(sel));
  }

  function zhFilterMutationsRelevant(records) {
    if (!hostIs("zhihu.com") || !isModuleEnabledHere("zhihuWide")) return false;
    for (var i = 0; i < records.length; i++) {
      var rec = records[i];
      if (!rec || (rec.type && rec.type !== "childList")) continue;
      var nodes = (rec.addedNodes || []).concat(rec.removedNodes || []);
      for (var j = 0; j < nodes.length; j++) {
        if (zhFilterNodeHas(nodes[j], ZH_FILTER_MUTATION_SEL)) return true;
      }
      var target = rec.target;
      var tel = target && target.nodeType === 1 ? target : (target && target.parentElement);
      if (tel && tel.closest && tel.closest(ZH_FILTER_LEAF_SEL)) return true;
    }
    return false;
  }

  var zhFilterSig = "";
  var zhFilterRoute = "";
  var zhFilterFrame = wbRafThrottle(function () {
    wbSafeRun("zhihuWide", zhFilterApply);
  });

  function zhFilterSchedule() {
    if (!hostIs("zhihu.com")) return;
    zhFilterFrame();
  }

  function zhCancelFilter() {
    zhFilterFrame.cancel();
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
  }

  function zhFilterClearUnfoldedMarks() {
    var list = document.querySelectorAll("[data-wb-zh-comment-unfolded]");
    for (var i = 0; i < list.length; i++) list[i].removeAttribute("data-wb-zh-comment-unfolded");
  }

  function zhFilterRestoreDirectLinks() {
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
  }

  function zhFilterRestoreSearchPlaceholders() {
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
  }

  function zhFilterRemoveAll() {
    zhFilterSig = "";
    zhFilterRoute = "";
    var marks = document.querySelectorAll("[data-wb-zh-filter]");
    for (var i = 0; i < marks.length; i++) marks[i].removeAttribute("data-wb-zh-filter");
    var filtered = document.querySelectorAll("[data-wb-zh-filtered]");
    for (var j = 0; j < filtered.length; j++) {
      filtered[j].removeAttribute("data-wb-zh-filtered");
    }
    zhFilterRestoreCommentMarks();
    zhFilterRestoreDirectLinks();
    zhFilterRestoreSearchPlaceholders();
    var loginMarks = document.querySelectorAll(
      "[data-wb-zh-login-modal],[data-wb-zh-login-dismissed]"
    );
    for (var j2 = 0; j2 < loginMarks.length; j2++) {
      loginMarks[j2].removeAttribute("data-wb-zh-login-modal");
      loginMarks[j2].removeAttribute("data-wb-zh-login-dismissed");
    }
    var descMarks = document.querySelectorAll("[data-wb-zh-desc-seen]");
    for (var k = 0; k < descMarks.length; k++) descMarks[k].removeAttribute("data-wb-zh-desc-seen");
    var root = document.documentElement;
    if (root) {
      root.removeAttribute("data-wb-zh-clean-search");
      root.removeAttribute("data-wb-zh-clean-highlight");
      root.removeAttribute("data-wb-zh-block-video");
      root.removeAttribute("data-wb-zh-clean-keywords");
      root.removeAttribute("data-wb-zh-login");
    }
  }

  function zhFilterPassExpand(m) {
    if (m.expandQuestionDescription !== true) return;
    var list = document.querySelectorAll("button.QuestionRichText-more, .QuestionRichText button");
    for (var i = 0; i < list.length; i++) {
      var btn = list[i];
      if (!btn || btn.disabled || btn.getAttribute("data-wb-zh-desc-seen") === "1") continue;
      if (btn.closest && btn.closest(ZH_DENY_SEL)) continue;
      if (!btn.classList.contains("QuestionRichText-more")) {
        var txt = zhNormalizeMatchText(btn.textContent);
        if (txt.indexOf("展开") < 0) continue;
      }
      btn.setAttribute("data-wb-zh-desc-seen", "1");
      try {
        btn.click();
      } catch (e) {
        /* ignore */
      }
    }
  }

  function zhFilterPassExternalLinks(m) {
    if (m.directExternalLinks !== true) {
      zhFilterRestoreDirectLinks();
      return;
    }
    var links = document.querySelectorAll('a[href*="link.zhihu.com/?target="]');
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
    var hasLoginMarks = !!document.querySelector(
      "[data-wb-zh-login-modal],[data-wb-zh-login-dismissed]"
    );
    if (!active && !hasLoginMarks) return;
    if (!active) {
      var oldMarks = document.querySelectorAll(
        "[data-wb-zh-login-modal],[data-wb-zh-login-dismissed]"
      );
      for (var j = 0; j < oldMarks.length; j++) {
        oldMarks[j].removeAttribute("data-wb-zh-login-modal");
        oldMarks[j].removeAttribute("data-wb-zh-login-dismissed");
      }
      return;
    }
    var modals = document.querySelectorAll('.signFlowModal,[class*="signFlowModal"]');
    for (var i = 0; i < modals.length; i++) {
      var modal = modals[i];
      var wrap = zhFilterFindOverlay(modal) || modal;
      if (wrap && wrap !== document.body && wrap !== document.documentElement) {
        wrap.setAttribute("data-wb-zh-login-modal", "1");
      }
      if (modal.getAttribute("data-wb-zh-login-dismissed") !== "1") {
        modal.setAttribute("data-wb-zh-login-dismissed", "1");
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

  function zhFilterItemReason(item, m, users, keywords) {
    if (users.length && zhMatchesBlockedUser(zhFilterItemAuthor(item), users)) return "user";
    var titleEl = item.querySelector(ZH_FILTER_TITLE_SEL);
    var titleText = titleEl ? zhNormalizeMatchText(titleEl.textContent) : "";
    if (keywords.length && titleText && zhMatchesKeyword(titleText, keywords)) return "keyword";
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

  function zhFilterCommentAuthor(comment) {
    return zhFilterFirstText(comment, ZH_FILTER_COMMENT_AUTHOR_SELS);
  }

  function zhFilterCommentUnfold(content) {
    content.removeAttribute("data-wb-zh-comment-fold");
    content.setAttribute("data-wb-zh-comment-unfolded", "1");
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
    btn.addEventListener("click", function (e) {
      e.preventDefault();
      zhFilterCommentUnfold(content);
    });
    if (content.parentNode) content.parentNode.insertBefore(btn, content);
  }

  function zhFilterPassCommentUsers(users) {
    var comments = document.querySelectorAll(ZH_FILTER_COMMENT_SEL);
    for (var i = 0; i < comments.length; i++) {
      var comment = comments[i];
      if (comment.closest && comment.closest(ZH_DENY_SEL)) continue;
      if (zhMatchesBlockedUser(zhFilterCommentAuthor(comment), users)) {
        comment.setAttribute("data-wb-zh-filter", "user");
      }
    }
  }

  function zhFilterPassCommentKeywords(keywords) {
    var contents = document.querySelectorAll(".CommentContent");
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
          zhFilterEnsureCommentToggle(content);
        }
      } else if (content.hasAttribute("data-wb-zh-comment-fold")) {
        zhFilterCommentUnfold(content);
        content.removeAttribute("data-wb-zh-comment-unfolded");
      }
    }
  }

  function zhFilterPassPromoBoxes() {
    var list = document.querySelectorAll(".RelevantQuery");
    for (var i = 0; i < list.length; i++) {
      var box =
        list[i].closest(".Card,.SearchResult-Card,section,.List-item") ||
        (list[i].parentElement && list[i].parentElement.parentElement) ||
        list[i].parentElement;
      if (box && box !== document.body && box !== document.documentElement) {
        box.setAttribute("data-wb-zh-filter", "search");
      }
    }
  }

  function zhFilterPassContent(m) {
    var marks = document.querySelectorAll("[data-wb-zh-filter]");
    for (var c = 0; c < marks.length; c++) marks[c].removeAttribute("data-wb-zh-filter");
    var filtered = document.querySelectorAll("[data-wb-zh-filtered]");
    for (var d = 0; d < filtered.length; d++) {
      filtered[d].removeAttribute("data-wb-zh-filtered");
    }
    var users = Array.isArray(m.blockedUsers) ? m.blockedUsers : [];
    var keywords = Array.isArray(m.blockedKeywords) ? m.blockedKeywords : [];
    var anyCat =
      m.blockVideo === true ||
      m.blockArticles === true ||
      m.blockPins === true ||
      m.blockYanXuan === true ||
      m.blockFollowReasons === true ||
      m.blockHotNonQuestion === true ||
      m.blockSearchPromos === true;
    var anyFilter = users.length > 0 || keywords.length > 0 || anyCat;
    if (!anyFilter) {
      zhFilterRestoreCommentMarks();
      return;
    }

    var items = document.querySelectorAll(ZH_FILTER_ITEM_SEL);
    for (var i = 0; i < items.length; i++) {
      var item = items[i];
      if (item.closest && item.closest(ZH_DENY_SEL)) continue;
      if (item.hasAttribute("data-wb-zh-filtered")) continue;
      item.setAttribute("data-wb-zh-filtered", "1");
      var reason = zhFilterItemReason(item, m, users, keywords);
      if (reason) item.setAttribute("data-wb-zh-filter", reason);
    }
    if (users.length) zhFilterPassCommentUsers(users);
    if (keywords.length && m.blockKeywordsInComments !== false) {
      zhFilterPassCommentKeywords(keywords);
    } else {
      zhFilterRestoreCommentMarks();
    }
    if (m.blockSearchPromos === true && location.pathname === "/search") {
      zhFilterPassPromoBoxes();
    }
  }

  function zhFilterApply() {
    if (!hostIs("zhihu.com") || !document.body || document.hidden) return;
    if (!isModuleEnabledHere("zhihuWide")) {
      zhFilterRemoveAll();
      return;
    }
    var m = zhFilterConfig();
    var sig = JSON.stringify({
      users: m.blockedUsers || [],
      keywords: m.blockedKeywords || [],
      blockVideo: m.blockVideo === true,
      blockArticles: m.blockArticles === true,
      blockPins: m.blockPins === true,
      blockYanXuan: m.blockYanXuan === true,
      blockFollowReasons: m.blockFollowReasons === true,
      blockHotNonQuestion: m.blockHotNonQuestion === true,
      blockSearchPromos: m.blockSearchPromos === true
    });
    var route = location.pathname + location.search;
    var routeChanged = route !== zhFilterRoute;
    var configChanged = sig !== zhFilterSig;
    zhFilterRoute = route;
    if (configChanged) {
      zhFilterSig = sig;
    } else if (!routeChanged) {
      zhFilterPassContent(m);
      return;
    }
    zhSyncFilterRootAttrs(m);
    zhFilterPassExpand(m);
    zhFilterPassExternalLinks(m);
    zhFilterPassLogin(m);
    zhFilterPassSearch(m);
    zhFilterPassContent(m);
  }
