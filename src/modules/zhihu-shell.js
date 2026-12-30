  /* ---------------- 新版 UI 外壳识别 / 左导航与创作按钮 / 卡片模式 ---------------- */
  function zhSetFlag(el, attr, on) {
    if (!el) return;
    if (on) {
      if (el.getAttribute(attr) !== "1") el.setAttribute(attr, "1");
    } else if (el.hasAttribute(attr)) {
      el.removeAttribute(attr);
    }
  }

  function zhClearShellMarks() {
    var clear = function (el) {
      if (!el) return;
      el.removeAttribute("data-wb-zh-shell");
      el.removeAttribute("data-wb-zh-main-shell");
      el.removeAttribute("data-wb-zh-rail-slot");
      el.removeAttribute("data-wb-zh-shell-extra");
    };
    clear(zhShellEl);
    clear(zhMainShellEl);
    clear(zhRailSlotEl);
    for (var i = 0; i < zhShellExtras.length; i++) {
      clear(zhShellExtras[i]);
    }
    zhShellEl = null;
    zhMainShellEl = null;
    zhRailSlotEl = null;
    zhShellExtras = [];
    zhShellChildCount = -1;
  }

  function zhClearRailMarks() {
    if (zhRailMarked) zhRailMarked.removeAttribute("data-wb-zh-rail");
    zhRailMarked = null;
    zhRailEl = null;
  }

  function zhMarkRail(rail) {
    if (zhRailMarked && zhRailMarked !== rail) {
      zhRailMarked.removeAttribute("data-wb-zh-rail");
      zhRailMarked = null;
    }
    if (rail) {
      zhSetFlag(rail, "data-wb-zh-rail", true);
      zhRailMarked = rail;
    }
    zhRailEl = rail || null;
  }

  // 新版顶栏 header.LeanAppHeaderBar；旧版顶栏 header.AppHeader；两者都缺失时
  // 用「aside 左导航 + React #root / main.App-main」兜底（脚本自己也注入
  // --container-width 等变量，不能再拿变量是否存在做判据）
  function zhDetectNewUi() {
    if (zhUiModeDetected && zhUiModeEl && zhUiModeEl.isConnected) {
      if (zhUiModeEl.tagName === "HEADER") {
        if (zhUiModeEl.classList && zhUiModeEl.classList.contains("LeanAppHeaderBar")) {
          return true;
        }
        if (zhUiModeEl.classList && zhUiModeEl.classList.contains("AppHeader")) {
          return false;
        }
      }
      return zhUiModeIsNew;
    }
    var header = document.querySelector("header.LeanAppHeaderBar");
    if (header) {
      zhUiModeEl = header;
      zhUiModeIsNew = true;
      zhUiModeDetected = true;
      return true;
    }
    header = document.querySelector("header.AppHeader");
    if (header) {
      zhUiModeEl = header;
      zhUiModeIsNew = false;
      zhUiModeDetected = true;
      return false;
    }
    if (!document.querySelector("aside nav")) {
      zhUiModeDetected = false;
      zhUiModeEl = null;
      return false;
    }
    var rootEl = document.querySelector("#root, main.App-main");
    zhUiModeEl = rootEl;
    zhUiModeIsNew = !!rootEl;
    zhUiModeDetected = !!rootEl;
    return zhUiModeIsNew;
  }

  function zhSyncUiMode() {
    var root = document.documentElement;
    if (!root) return false;
    var isNew = zhDetectNewUi();
    zhNewUi = isNew;
    if (isNew) {
      if (root.getAttribute("data-wb-zh-new") !== "1") root.setAttribute("data-wb-zh-new", "1");
    } else if (root.hasAttribute("data-wb-zh-new")) {
      root.removeAttribute("data-wb-zh-new");
    }
    return isNew;
  }

  function zhFindMainRef() {
    var sels = ZH_MAIN_SELS;
    for (var i = 0; i < sels.length; i++) {
      var list;
      try {
        list = document.querySelectorAll(sels[i]);
      } catch (e) {
        continue;
      }
      for (var j = 0; j < list.length; j++) {
        var el = list[j];
        if (el.closest && el.closest(ZH_DENY_SEL)) continue;
        var r = el.getBoundingClientRect();
        if (r.width >= 120 && r.height >= 60) return el;
      }
    }
    return null;
  }

  function zhFindLeftRail() {
    if (zhRailEl && zhRailEl.isConnected &&
        zhRailEl.getAttribute("data-wb-zh-rail") === "1") {
      return zhRailEl;
    }
    var list = document.querySelectorAll("aside");
    for (var i = 0; i < list.length; i++) {
      var el = list[i];
      if (el.getAttribute("data-za-detail-view-path-module")) continue;
      if (!el.querySelector("nav")) continue;
      if (el.closest && el.closest(ZH_DENY_SEL)) continue;
      zhRailEl = el;
      return el;
    }
    return null;
  }

  function zhDirectChildUnder(ancestor, node) {
    if (!ancestor || !node || !ancestor.contains(node)) return null;
    var cur = node;
    while (cur.parentElement && cur.parentElement !== ancestor) cur = cur.parentElement;
    return cur.parentElement === ancestor ? cur : null;
  }

  // 从左侧导航与主栏向上找共同的外壳（flex / grid，且左栏与主栏分属不同子分支），
  // 返回 { shell, leftBranch, mainBranch }
  function zhFindShell(rail, mainRef) {
    if (!rail || !mainRef) return null;
    var vw = window.innerWidth || document.documentElement.clientWidth || 0;
    var ancestor = rail.parentElement;
    for (var depth = 0; ancestor && depth < 16; depth++, ancestor = ancestor.parentElement) {
      if (ancestor === document.body || ancestor === document.documentElement) break;
      if (!ancestor.contains(mainRef)) continue;
      var leftBranch = zhDirectChildUnder(ancestor, rail);
      var mainBranch = zhDirectChildUnder(ancestor, mainRef);
      if (!leftBranch || !mainBranch || leftBranch === mainBranch) continue;
      var r = ancestor.getBoundingClientRect();
      if (!r || r.width < Math.max(320, vw * 0.5)) continue;
      var disp = "";
      try {
        disp = getComputedStyle(ancestor).display;
      } catch (e) {
        disp = "";
      }
      if (!/flex|grid/.test(disp)) continue;
      return { shell: ancestor, leftBranch: leftBranch, mainBranch: mainBranch };
    }
    return null;
  }

  // 给外壳及其直接子项打标：左栏槽位零宽（保留其中原生创作按钮 fixed 可见）、
  // 主内容区占据整行、其余占位项 / 右栏隐藏
  function zhMarkNewShell() {
    if (
      zhShellEl &&
      zhShellEl.isConnected &&
      zhMainShellEl &&
      zhMainShellEl.isConnected &&
      zhRailSlotEl &&
      zhRailSlotEl.isConnected &&
      zhShellEl.children.length === zhShellChildCount &&
      (!zhRailEl || zhRailSlotEl.contains(zhRailEl))
    ) {
      var cachedExtras = true;
      for (var cached = 0; cached < zhShellExtras.length; cached++) {
        if (!zhShellExtras[cached].isConnected) {
          cachedExtras = false;
          break;
        }
      }
      if (cachedExtras) return;
    }
    zhClearShellMarks();
    var rail = zhFindLeftRail();
    if (rail && zhHideSideNavWanted()) zhMarkRail(rail);
    var mainRef = zhFindMainRef();
    var info = zhFindShell(rail, mainRef);
    var shell = info ? info.shell : null;
    var mainBranch = info ? info.mainBranch : null;
    var railBranch = info ? info.leftBranch : null;
    var extras = [];
    if (shell) {
      for (var i = 0; i < shell.children.length; i++) {
        var kid = shell.children[i];
        if (kid !== mainBranch && kid !== railBranch) extras.push(kid);
      }
    }
    if (shell) {
      zhShellEl = shell;
      zhMainShellEl = mainBranch;
      zhRailSlotEl = railBranch;
      zhShellExtras = extras;
      zhShellChildCount = shell.children.length;
      zhSetFlag(shell, "data-wb-zh-shell", true);
      zhSetFlag(mainBranch, "data-wb-zh-main-shell", true);
      zhSetFlag(railBranch, "data-wb-zh-rail-slot", true);
      for (var k = 0; k < extras.length; k++) {
        zhSetFlag(extras[k], "data-wb-zh-shell-extra", true);
      }
    }
  }

  /* ---------------- 左侧导航永久隐藏 + 原生创作按钮移到右下角 ---------------- */
  function zhHideSideNavWanted() {
    var m = (config && config.modules && config.modules.zhihuWide) || {};
    return m.hideSideNav !== false;
  }

  function zhNavAttr(mode) {
    var root = document.documentElement;
    if (!root) return;
    if (mode) {
      if (root.getAttribute("data-wb-zh-nav") !== mode) root.setAttribute("data-wb-zh-nav", mode);
    } else if (root.getAttribute("data-wb-zh-nav")) {
      root.removeAttribute("data-wb-zh-nav");
    }
  }

  function zhNavText(el) {
    return String((el && el.textContent) || "").replace(/\s+/g, "").replace(/[^\u4e00-\u9fa5]/g, "");
  }

  // 在隐藏的左侧导航里找原生「创作」按钮（蓝色 + 创作）：优先文字精确匹配，
  // 其次 href 指向 /creator / aria-label 含创作；直接子级优先
  function zhFindCreateButton(rail) {
    rail = rail || zhFindLeftRail();
    if (!rail) return null;
    if (zhCreateEl && zhCreateEl.isConnected && rail.contains(zhCreateEl) &&
        zhCreateEl.getAttribute("data-wb-zh-create") === "1") return zhCreateEl;
    var nav = rail.querySelector("nav");
    if (!nav) return null;
    var list = nav.querySelectorAll("a,button");
    var best = null, bestScore = 0;
    for (var i = 0; i < list.length; i++) {
      var el = list[i];
      var text = zhNavText(el);
      var href = el.getAttribute("href") || "";
      var aria = el.getAttribute("aria-label") || "";
      var score = 0;
      if (text === "创作") score = 14;
      else if (text === "创作中心") score = 5;
      else if (text.indexOf("创作") >= 0 && text.length <= 6) score = 4;
      if (/\/creator(?:$|[/?#])/.test(href)) score += 3;
      if (aria === "创作") score += 4;
      else if (aria.indexOf("创作") >= 0) score += 2;
      if (!score) continue;
      if (el.parentElement === nav) score += 1;
      if (score > bestScore) { best = el; bestScore = score; }
    }
    if (best) {
      if (zhCreateEl && zhCreateEl !== best) {
        zhCreateEl.removeAttribute("data-wb-zh-create");
      }
      if (best.getAttribute("data-wb-zh-create") !== "1") {
        best.setAttribute("data-wb-zh-create", "1");
      }
      zhCreateEl = best;
    }
    return best;
  }

  function zhClearCreateMarks() {
    if (zhCreateEl) zhCreateEl.removeAttribute("data-wb-zh-create");
    zhCreateEl = null;
  }

  function zhSyncNavMode() {
    if (!config || !isModuleEnabledHere("zhihuWide") || !zhHideSideNavWanted()) {
      zhNavAttr("");
      zhClearRailMarks();
      zhClearCreateMarks();
      return;
    }
    var rail = zhFindLeftRail();
    zhNavAttr("hide");
    if (rail) {
      zhMarkRail(rail);
      zhFindCreateButton(rail);
    } else {
      zhClearRailMarks();
      zhClearCreateMarks();
    }
  }

  function zhCardModuleConfig() {
    return (config && config.modules && config.modules.zhihuWide) || {};
  }

  function zhSyncCardAttrs(m) {
    var root = document.documentElement;
    if (!root) return;
    m = m || {};
    var master = m.cardStyle !== false;
    var feed = master && m.feedCardStyle !== false;
    var answer = master && m.answerCardStyle !== false;
    zhSetFlag(root, "data-wb-zh-card", master);
    zhSetFlag(root, "data-wb-zh-card-feed", feed);
    zhSetFlag(root, "data-wb-zh-card-answer", answer);
  }

  function zhSyncCardMode() {
    if (!config || !isModuleEnabledHere("zhihuWide")) {
      zhSyncCardAttrs({ cardStyle: false });
      return;
    }
    zhSyncCardAttrs(zhCardModuleConfig());
  }

  function zhSyncReaderAttrs(m) {
    var root = document.documentElement;
    if (!root) return;
    m = m || {};
    var font = parseFiniteNumber(m.readerFontSize);
    var line = parseFiniteNumber(m.readerLineHeight);
    if (font !== null && font > 0) {
      var fontVal = font + "px";
      if (root.style.getPropertyValue("--wb-zh-reader-font-size") !== fontVal) {
        root.style.setProperty("--wb-zh-reader-font-size", fontVal);
      }
      zhSetFlag(root, "data-wb-zh-reader-font", true);
    } else {
      root.style.removeProperty("--wb-zh-reader-font-size");
      zhSetFlag(root, "data-wb-zh-reader-font", false);
    }
    if (line !== null && line > 0) {
      var lineVal = String(line);
      if (root.style.getPropertyValue("--wb-zh-reader-line-height") !== lineVal) {
        root.style.setProperty("--wb-zh-reader-line-height", lineVal);
      }
      zhSetFlag(root, "data-wb-zh-reader-line", true);
    } else {
      root.style.removeProperty("--wb-zh-reader-line-height");
      zhSetFlag(root, "data-wb-zh-reader-line", false);
    }
  }

  function zhSyncReaderMode() {
    if (!config || !isModuleEnabledHere("zhihuWide")) {
      zhSyncReaderAttrs({});
      return;
    }
    zhSyncReaderAttrs(zhCardModuleConfig());
  }
