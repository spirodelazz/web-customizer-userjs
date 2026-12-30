  /* ==========================================================
   * 知乎信息增强与快捷操作
   * ----------------------------------------------------------
   * 内容类型小标签、问题作者与创建 / 编辑时间、完整发布时间、
   * 置顶发布时间、一键收起全部回答 / 评论、快捷关闭悬浮评论。
   * 所有注入均可逆：通过根标记、data 属性或脚本创建的节点生效，
   * 模块停用或配置关闭时统一清理。
   * ========================================================== */
  var zhQuestionMetaCacheId = "";
  var zhQuestionMetaCache = null;
  var zhRunCollapseAllCommentsAfterAnswer = false;
  var zhEnhanceDirty = {
    tips: true,
    question: true,
    fullTime: true,
    pinTime: true,
    button: true
  };
  var zhEnhanceHasArtifacts = false;

  function zhEnhanceInvalidate() {
    zhEnhanceDirty.tips = true;
    zhEnhanceDirty.question = true;
    zhEnhanceDirty.fullTime = true;
    zhEnhanceDirty.pinTime = true;
    zhEnhanceDirty.button = true;
  }

  function zhResetQuestionMetaCache() {
    zhQuestionMetaCacheId = "";
    zhQuestionMetaCache = null;
  }

  function zhParseJsonText(text) {
    if (!text) return null;
    try {
      return JSON.parse(String(text));
    } catch (e) {
      return null;
    }
  }

  function zhQuestionIdFromPath(path) {
    var m = String(path || "").match(/\/question\/(\d+)/);
    return m ? m[1] : "";
  }

  function zhFindLdQuestionNode(node, depth) {
    if (!node || typeof node !== "object" || depth > 4) return null;
    if (Array.isArray(node)) {
      for (var i = 0; i < node.length; i++) {
        var found = zhFindLdQuestionNode(node[i], depth + 1);
        if (found) return found;
      }
      return null;
    }
    var type = node["@type"];
    if (type === "Question" || (Array.isArray(type) && type.indexOf("Question") >= 0)) {
      return node;
    }
    if (node.mainEntity) {
      var main = zhFindLdQuestionNode(node.mainEntity, depth + 1);
      if (main) return main;
    }
    if (node["@graph"]) return zhFindLdQuestionNode(node["@graph"], depth + 1);
    return null;
  }

  function zhReadQuestionInfo() {
    var qid = zhQuestionIdFromPath(location.pathname);
    if (!qid) return null;
    if (zhQuestionMetaCache && zhQuestionMetaCacheId === qid) return zhQuestionMetaCache;
    var info = {
      authorName: "",
      authorUrl: "",
      authorAvatar: "",
      created: "",
      updated: ""
    };
    var dataEl = document.getElementById("js-initialData");
    var data = dataEl ? zhParseJsonText(dataEl.textContent) : null;
    var entities = data && data.initialState && data.initialState.entities;
    var question = entities && entities.questions && entities.questions[qid];
    if (question) {
      var author = question.author || {};
      if (author.name) info.authorName = zhNormalizeMatchText(author.name);
      if (author.url) info.authorUrl = author.url;
      else if (author.urlToken) info.authorUrl = "/people/" + encodeURIComponent(author.urlToken);
      if (author.avatarUrl) info.authorAvatar = author.avatarUrl;
      info.created = zhFormatDateTime(question.createdTime || question.created);
      info.updated = zhFormatDateTime(question.updatedTime || question.updated);
    }
    if (!info.created || !info.updated) {
      var metaCreated = document.querySelector(
        '.QuestionPage > meta[itemprop="dateCreated"],meta[itemprop="dateCreated"]'
      );
      var metaUpdated = document.querySelector(
        '.QuestionPage > meta[itemprop="dateModified"],meta[itemprop="dateModified"]'
      );
      if (!info.created && metaCreated) {
        info.created = zhFormatDateTime(metaCreated.getAttribute("content"));
      }
      if (!info.updated && metaUpdated) {
        info.updated = zhFormatDateTime(metaUpdated.getAttribute("content"));
      }
    }
    if (!info.authorName || !info.created || !info.updated) {
      var scripts = document.querySelectorAll('script[type="application/ld+json"]');
      for (var i = 0; i < scripts.length; i++) {
        var ld = zhParseJsonText(scripts[i].textContent);
        var node = zhFindLdQuestionNode(ld, 0);
        if (!node) continue;
        var ldAuthors = Array.isArray(node.author) ? node.author : [node.author];
        for (var j = 0; j < ldAuthors.length; j++) {
          var ldAuthor = ldAuthors[j];
          if (!ldAuthor) continue;
          if (!info.authorName && ldAuthor.name) {
            info.authorName = zhNormalizeMatchText(ldAuthor.name);
          }
          if (!info.authorUrl && ldAuthor.url) info.authorUrl = ldAuthor.url;
          if (info.authorName) break;
        }
        if (!info.created && node.dateCreated) {
          info.created = zhFormatDateTime(node.dateCreated);
        }
        if (!info.updated && node.dateModified) {
          info.updated = zhFormatDateTime(node.dateModified);
        }
      }
    }
    zhQuestionMetaCacheId = qid;
    zhQuestionMetaCache = info;
    return info;
  }

  function zhEnhanceItemKind(item, href) {
    if (zhFilterItemIsVideo(item, href)) return "video";
    if (zhFilterItemIsArticle(item, href)) return "article";
    if (zhFilterItemIsPin(item, href)) return "pin";
    var kind = zhKindFromHref(href);
    if (kind) return kind;
    if (
      item.querySelector &&
      item.querySelector(".ContentItem.AnswerItem,.AnswerItem,.ContentItem.QuestionItem")
    ) {
      return "question";
    }
    return "";
  }

  function zhEnhanceClearTypeTips() {
    var old = document.querySelectorAll("[data-wb-zh-kind]");
    for (var k = 0; k < old.length; k++) old[k].removeAttribute("data-wb-zh-kind");
  }

  function zhEnhancePassTypeTips(m) {
    var root = document.documentElement;
    var on = m.showTypeTips === true;
    zhSetFlag(root, "data-wb-zh-type-tips", on);
    if (!on) {
      if (zhEnhanceDirty.tips) {
        zhEnhanceClearTypeTips();
        zhEnhanceDirty.tips = false;
      }
      return;
    }
    if (!zhEnhanceDirty.tips) return;
    zhEnhanceDirty.tips = false;
    var items = document.querySelectorAll(ZH_FILTER_ITEM_SEL);
    for (var i = 0; i < items.length; i++) {
      var item = items[i];
      if (!item || (item.closest && item.closest(ZH_DENY_SEL))) continue;
      var titleEl = item.querySelector(ZH_FILTER_TITLE_SEL);
      if (!titleEl) {
        item.removeAttribute("data-wb-zh-kind");
        continue;
      }
      var href = zhFilterItemHref(item, titleEl);
      var kind = zhEnhanceItemKind(item, href);
      if (kind) item.setAttribute("data-wb-zh-kind", kind);
      else item.removeAttribute("data-wb-zh-kind");
    }
  }

  function zhRemoveQuestionMeta(attrSel) {
    var list = document.querySelectorAll(attrSel);
    for (var i = 0; i < list.length; i++) {
      if (list[i].parentNode) list[i].parentNode.removeChild(list[i]);
    }
  }

  function zhEnhancePassQuestionMeta(m) {
    var wantAuthor = m.showQuestionAuthor === true;
    var wantTime = m.showQuestionTime === true;
    if (!wantAuthor && zhEnhanceDirty.question) {
      zhRemoveQuestionMeta("[data-wb-zh-question-author]");
    }
    if (!wantTime && zhEnhanceDirty.question) {
      zhRemoveQuestionMeta("[data-wb-zh-question-time]");
    }
    if (!wantAuthor && !wantTime) {
      zhEnhanceDirty.question = false;
      return;
    }
    if (!zhEnhanceDirty.question) return;
    if (document.querySelector("[data-wb-zh-question-author],[data-wb-zh-question-time]")) {
      zhEnhanceDirty.question = false;
    }
    if (!wantAuthor && !wantTime) return;
    if (zhCurrentPageType() !== "question") {
      zhRemoveQuestionMeta("[data-wb-zh-question-author]");
      zhRemoveQuestionMeta("[data-wb-zh-question-time]");
      return;
    }
    var info = zhReadQuestionInfo();
    if (!info) return;
    var anchor = document.querySelector(
      ".QuestionPage .QuestionHeader-topics,.QuestionHeader-topics," +
        ".QuestionPage .QuestionHeader-main,.QuestionHeader-main," +
        ".QuestionPage .QuestionHeader,.QuestionHeader"
    );
    if (!anchor || (anchor.closest && anchor.closest(ZH_DENY_SEL))) return;
    var host = anchor;
    var before = null;
    if (anchor.classList && anchor.classList.contains("QuestionHeader-topics")) {
      host = anchor.parentNode;
      before = anchor;
    }
    if (!host) return;
    if (
      wantAuthor &&
      info.authorName &&
      !document.querySelector("[data-wb-zh-question-author]") &&
      !document.querySelector(".BrandQuestionSymbol,.QuestionAuthor,.SpecialQuestionAuthor")
    ) {
      var authorWrap = document.createElement("div");
      authorWrap.className = "wb-zh-question-author";
      authorWrap.setAttribute("data-wb-zh-question-author", "1");
      var label = document.createElement("span");
      label.className = "wb-zh-question-author-label";
      label.textContent = "问题作者：";
      authorWrap.appendChild(label);
      if (info.authorAvatar) {
        var avatar = document.createElement("img");
        avatar.className = "wb-zh-question-author-avatar";
        avatar.src = info.authorAvatar;
        avatar.alt = "";
        authorWrap.appendChild(avatar);
      }
      if (info.authorUrl) {
        var link = document.createElement("a");
        link.href = info.authorUrl;
        link.textContent = info.authorName;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        authorWrap.appendChild(link);
      } else {
        var name = document.createElement("span");
        name.textContent = info.authorName;
        authorWrap.appendChild(name);
      }
      if (before) host.insertBefore(authorWrap, before);
      else host.appendChild(authorWrap);
    }
    if (
      wantTime &&
      (info.created || info.updated) &&
      !document.querySelector("[data-wb-zh-question-time]")
    ) {
      var timeWrap = document.createElement("div");
      timeWrap.className = "wb-zh-question-time";
      timeWrap.setAttribute("data-wb-zh-question-time", "1");
      var pieces = [];
      if (info.created) pieces.push("创建时间：" + info.created);
      if (info.updated) pieces.push("最后编辑：" + info.updated);
      timeWrap.textContent = pieces.join("  ·  ");
      if (before) host.insertBefore(timeWrap, before);
      else host.appendChild(timeWrap);
    }
  }

  function zhEnhanceRestoreFullTime() {
    var list = document.querySelectorAll("a[data-wb-zh-full-time]");
    for (var i = 0; i < list.length; i++) {
      var el = list[i];
      var orig = el.getAttribute("data-wb-zh-time-orig");
      if (orig !== null) el.textContent = orig;
      el.removeAttribute("data-wb-zh-full-time");
      el.removeAttribute("data-wb-zh-time-orig");
    }
  }

  function zhEnhancePassFullTime(m) {
    if (m.showFullTime !== true) {
      if (zhEnhanceDirty.fullTime) {
        zhEnhanceRestoreFullTime();
        zhEnhanceDirty.fullTime = false;
      }
      return;
    }
    if (!zhEnhanceDirty.fullTime) return;
    zhEnhanceDirty.fullTime = false;
    var times = document.querySelectorAll(".ContentItem-time");
    for (var i = 0; i < times.length; i++) {
      var timeEl = times[i];
      if (timeEl.hasAttribute("data-wb-zh-time-copy")) continue;
      var a = timeEl.querySelector("a");
      if (!a || a.getAttribute("data-wb-zh-full-time") === "1") continue;
      var tip = zhNormalizeMatchText(
        a.getAttribute("data-tooltip") || a.getAttribute("title") || ""
      );
      if (!tip) continue;
      var fullText = zhNormalizeMatchText(timeEl.textContent);
      var newText = "";
      if (fullText.indexOf("发布于") >= 0 && fullText.indexOf("编辑于") < 0) {
        newText = tip;
      } else if (fullText.indexOf("编辑于") >= 0 && fullText.indexOf("发布于") < 0) {
        newText = tip + " ，" + zhNormalizeMatchText(a.textContent);
      } else if (!fullText) {
        newText = tip;
      }
      if (!newText) continue;
      a.setAttribute("data-wb-zh-time-orig", a.textContent || "");
      a.setAttribute("data-wb-zh-full-time", "1");
      a.textContent = newText;
    }
  }

  function zhEnhanceClearPinTime() {
    var copies = document.querySelectorAll("[data-wb-zh-time-copy]");
    for (var i = 0; i < copies.length; i++) {
      if (copies[i].parentNode) copies[i].parentNode.removeChild(copies[i]);
    }
    var hidden = document.querySelectorAll("[data-wb-zh-time-hide]");
    for (var j = 0; j < hidden.length; j++) hidden[j].removeAttribute("data-wb-zh-time-hide");
  }

  function zhEnhanceCloneTimeForItem(item, target) {
    if (!target || !target.querySelector) return;
    if (target.querySelector("[data-wb-zh-time-copy]")) return;
    var timeEl = item.querySelector(".ContentItem-time");
    if (!timeEl) return;
    if (timeEl.closest && timeEl.closest("[data-wb-zh-time-copy]")) return;
    var copy = timeEl.cloneNode(true);
    copy.querySelectorAll("a[data-wb-zh-full-time]").forEach(function (link) {
      var orig = link.getAttribute("data-wb-zh-time-orig");
      if (orig !== null) link.textContent = orig;
      link.removeAttribute("data-wb-zh-full-time");
      link.removeAttribute("data-wb-zh-time-orig");
    });
    copy.setAttribute("data-wb-zh-time-copy", "1");
    copy.removeAttribute("data-wb-zh-time-hide");
    copy.style.padding = "0";
    copy.style.marginTop = "0";
    target.appendChild(copy);
    if (item.matches && item.matches(".ContentItem.AnswerItem") && item.offsetHeight < 600) {
      timeEl.setAttribute("data-wb-zh-time-hide", "1");
    }
  }

  function zhEnhancePassPinTime(m) {
    if (m.pinPublishTime !== true) {
      if (zhEnhanceDirty.pinTime) {
        zhEnhanceClearPinTime();
        zhEnhanceDirty.pinTime = false;
      }
      return;
    }
    if (!zhEnhanceDirty.pinTime) return;
    zhEnhanceDirty.pinTime = false;
    var items = document.querySelectorAll(
      ".ContentItem.AnswerItem,.ContentItem.ArticleItem,.ContentItem.PinItem,.TopstoryItem"
    );
    for (var i = 0; i < items.length; i++) {
      var item = items[i];
      if (item.closest && item.closest(ZH_DENY_SEL)) continue;
      if (item.closest && item.closest("[data-wb-zh-time-copy]")) continue;
      if (!item.querySelector(".ContentItem-time")) continue;
      var target = item.querySelector(".ContentItem-meta,.SearchItem-meta");
      if (!target) continue;
      zhEnhanceCloneTimeForItem(item, target);
    }
    if (zhCurrentPageType() === "article") {
      var header = document.querySelector(".Post-Header");
      var timeEl = document.querySelector(".Post-Header .ContentItem-time,.ContentItem-time");
      if (
        header &&
        timeEl &&
        !header.querySelector("[data-wb-zh-time-copy]") &&
        !(timeEl.closest && timeEl.closest("[data-wb-zh-time-copy]"))
      ) {
        var copy = timeEl.cloneNode(true);
        copy.setAttribute("data-wb-zh-time-copy", "1");
        copy.style.padding = "0";
        header.appendChild(copy);
      }
    }
  }

  function zhCollapseAllCommentsInPage() {
    var list = document.querySelectorAll(
      ".Comments-container button,.ContentItem-actions button,.ContentItem-action button," +
        ".CommentItemV2 button,.CommentItem button"
    );
    var targets = [];
    for (var i = 0; i < list.length; i++) {
      var btn = list[i];
      if (!btn || !btn.isConnected || btn.disabled) continue;
      if (
        btn.closest &&
        (btn.closest(ZH_DENY_SEL) || btn.closest("[data-wb-zh-collapse-all]"))
      ) {
        continue;
      }
      var txt = String(btn.textContent || "").replace(/\s+/g, "");
      if (txt.indexOf("收起评论") < 0) continue;
      if (targets.indexOf(btn) >= 0) continue;
      if (!zhHasLayoutBox(btn)) continue;
      targets.push(btn);
    }
    for (var j = 0; j < targets.length; j++) {
      if (targets[j].isConnected) targets[j].click();
    }
    return targets.length;
  }

  function zhRunCollapseAll() {
    var answers = zhCollapseAllAnswers();
    var comments = zhCollapseAllCommentsInPage();
    zhRunCollapseAllCommentsAfterAnswer = answers > 0 && comments === 0;
    var total = answers + comments;
    if (typeof toast === "function") {
      toast(total > 0 ? "已收起 " + total + " 项回答 / 评论" : "没有可收起的回答或评论");
    }
    return total;
  }

  function zhOnCollapseAllClick(e) {
    if (e) {
      try {
        e.preventDefault();
        e.stopPropagation();
      } catch (err) {
        /* ignore */
      }
    }
    wbSafeRun("zhihuWide", zhRunCollapseAll);
    zhEnhanceDirty.fullTime = true;
    zhEnhanceDirty.pinTime = true;
    zhEnhanceDirty.button = true;
    setTimeout(function () {
      wbSafeRun("zhihuWide", function () { zhCloseFloatingComments(document); });
    }, 300);
  }

  function zhEnhanceRemoveButton() {
    var btn = document.getElementById("wb-zh-collapse-all");
    if (btn && btn.parentNode) btn.parentNode.removeChild(btn);
  }

  function zhEnhancePassCollapseButton(m) {
    if (m.collapseAllButton !== true) {
      if (zhEnhanceDirty.button) {
        zhEnhanceRemoveButton();
        zhEnhanceDirty.button = false;
      }
      return;
    }
    if (!zhEnhanceDirty.button) return;
    zhEnhanceDirty.button = false;
    if (!document.body || document.getElementById("wb-zh-collapse-all")) return;
    var btn = document.createElement("button");
    btn.type = "button";
    btn.id = "wb-zh-collapse-all";
    btn.className = "wb-zh-collapse-all";
    btn.setAttribute("data-wb-zh-collapse-all", "1");
    btn.setAttribute("aria-label", "收起全部回答和评论");
    btn.title = "收起全部回答和评论";
    btn.textContent = "收起全部";
    btn.addEventListener("click", zhOnCollapseAllClick);
    zhEnhanceDirty.button = true;
    document.body.appendChild(btn);
  }

  function zhFindFloatingCommentBox(btn) {
    var cur = btn;
    for (
      var i = 0;
      cur && cur !== document.body && cur !== document.documentElement && i < 12;
      i++, cur = cur.parentElement
    ) {
      if (!cur.querySelector) continue;
      var hasComment = cur.querySelector(
        ".Comments-container,.CommentItemV2,.CommentItem,.CommentContent"
      );
      var hasClose = cur.querySelector(
        'button[aria-label="关闭"],button[aria-label*="关闭"],' +
          'button[aria-label*="Close"],button.Modal-closeButton,button'
      );
      if (hasComment && hasClose) return cur;
    }
    return null;
  }

  function zhEnhanceHasFloatingAncestor(el) {
    var cur = el;
    for (
      var i = 0;
      cur && cur !== document.body && cur !== document.documentElement && i < 6;
      i++, cur = cur.parentElement
    ) {
      var cls = typeof cur.className === "string" ? cur.className : "";
      if (/Modal|Drawer|Popover|Float|float|Layer|layer/.test(cls)) return true;
      try {
        var cs = getComputedStyle(cur);
        if (cs && (cs.position === "fixed" || cs.position === "absolute")) return true;
      } catch (e) {
        /* ignore */
      }
    }
    return false;
  }

  function zhCloseFloatingComments(scope) {
    var root = scope && scope.querySelectorAll ? scope : document;
    var buttons = root.querySelectorAll(
      'button[aria-label="关闭"],button[aria-label*="关闭"],' +
        'button[aria-label*="Close"],button.Modal-closeButton,button'
    );
    for (var i = 0; i < buttons.length; i++) {
      var btn = buttons[i];
      if (!btn || !btn.isConnected || btn.disabled) continue;
      if (btn.closest && btn.closest("[data-wb-zh-login-modal]")) continue;
      var box = zhFindFloatingCommentBox(btn);
      if (!box || !zhEnhanceHasFloatingAncestor(box)) continue;
      if (!zhHasLayoutBox(btn)) continue;
      try {
        btn.click();
        return true;
      } catch (e) {
        /* ignore */
      }
    }
    return false;
  }

  function zhWatchFloatingCommentsClose() {
    var handler = function (e) {
      if (!e || !e.target || !e.target.closest) return;
      if (e.target.closest("[data-wb-zh-collapse-all]")) {
        setTimeout(function () {
          wbSafeRun("zhihuWide", function () { zhCloseFloatingComments(document); });
        }, 300);
      }
    };
    document.addEventListener("click", handler, true);
    return function () {
      document.removeEventListener("click", handler, true);
    };
  }

  function zhEnhanceApply(m) {
    var anyOn =
      m.showTypeTips === true ||
      m.showQuestionAuthor === true ||
      m.showQuestionTime === true ||
      m.showFullTime === true ||
      m.pinPublishTime === true ||
      m.collapseAllButton === true;
    if (!anyOn) {
      var anyDirty =
        zhEnhanceDirty.tips || zhEnhanceDirty.question || zhEnhanceDirty.fullTime ||
        zhEnhanceDirty.pinTime || zhEnhanceDirty.button;
      if (anyDirty) zhEnhanceRemoveAll();
      return;
    }
    zhEnhanceHasArtifacts = true;
    zhEnhancePassTypeTips(m);
    zhEnhancePassQuestionMeta(m);
    zhEnhancePassFullTime(m);
    zhEnhancePassPinTime(m);
    zhEnhancePassCollapseButton(m);
    if (zhRunCollapseAllCommentsAfterAnswer === true) {
      zhRunCollapseAllCommentsAfterAnswer = false;
      zhCloseFloatingComments(document);
    }
  }

  function zhEnhanceRemoveAll() {
    zhEnhanceDirty.tips = false;
    zhEnhanceDirty.question = false;
    zhEnhanceDirty.fullTime = false;
    zhEnhanceDirty.pinTime = false;
    zhEnhanceDirty.button = false;
    if (!zhEnhanceHasArtifacts) return;
    zhRemoveQuestionMeta("[data-wb-zh-question-author]");
    zhRemoveQuestionMeta("[data-wb-zh-question-time]");
    zhResetQuestionMetaCache();
    zhEnhanceClearTypeTips();
    zhEnhanceRestoreFullTime();
    zhEnhanceClearPinTime();
    zhEnhanceRemoveButton();
    var root = document.documentElement;
    if (root) root.removeAttribute("data-wb-zh-type-tips");
    zhEnhanceHasArtifacts = false;
  }
