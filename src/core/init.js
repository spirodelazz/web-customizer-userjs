  /* ==========================================================
   * 十七、初始化
   * ========================================================== */
  // 同一页面已有其它「网页助手」变体（聚合版 / 平台专版）在运行时整体让位：
  // 各变体共用宿主 id 与页面标记，重复初始化会互相覆盖样式、面板与监听
  var WB_BOOT_TAKEN = !!document.getElementById(HOST_ID);

  function init() {
    if (WB_BOOT_TAKEN) return;
    var ver = "?";
    try {
      ver = (typeof GM_info === "object" && GM_info && GM_info.script) ? GM_info.script.version : "?";
      console.log("[网页助手] v" + ver + " 已加载");
    } catch (e) { /* 无 GM_info 时忽略 */ }
    config = loadConfig();
    try {
      if (typeof unsafeWindow !== "undefined" && unsafeWindow) {
        unsafeWindow.__wbDiag = function () { return wbCollectDiagnostic(); };
      }
    } catch (e) { /* ignore */ }
    ensureShadowRoot();
    mountAll();

    // 系统配色变化时重算自动主题（手动 light / dark 不受影响）
    try {
      if (window.matchMedia) {
        var darkMq = window.matchMedia("(prefers-color-scheme: dark)");
        if (darkMq.addEventListener) {
          darkMq.addEventListener("change", function () { wbApplyUiTheme(); });
        } else if (darkMq.addListener) {
          darkMq.addListener(function () { wbApplyUiTheme(); });
        }
      }
    } catch (e) { /* ignore */ }

    // 只保留声明了对应钩子的模块，且只在模块处于激活状态时派发
    var scrollHooks = MODULE_DEFS.filter(function (def) { return typeof def.onScroll === "function"; });
    var resizeHooks = MODULE_DEFS.filter(function (def) { return typeof def.onResize === "function"; });
    // UI 自愈（宿主被页面脚本破坏后重建）放在滚动帧回调里，每帧最多检查一次，
    // 不依赖回到顶部模块是否启用
    var uiCheckRaf = 0;
    function scheduleUiCheck() {
      if (uiCheckRaf) return;
      uiCheckRaf = requestAnimationFrame(function () {
        uiCheckRaf = 0;
        try { ensureUI(); } catch (e) { /* ignore */ }
      });
    }
    window.addEventListener("scroll", function () {
      scrollSeq++;
      lastScrollAt = Date.now();
      scheduleUiCheck();
      for (var i = 0; i < scrollHooks.length; i++) {
        var def = scrollHooks[i];
        if (!isModuleActive(def.id)) continue;
        try { def.onScroll(); } catch (e) { /* ignore */ }
      }
    }, { passive: true });
    window.addEventListener("resize", function () {
      for (var i = 0; i < resizeHooks.length; i++) {
        var def = resizeHooks[i];
        if (!isModuleActive(def.id)) continue;
        try { def.onResize(); } catch (e) { /* ignore */ }
      }
    });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && panel && panel.classList.contains("open")) closePanel();
    });
    wbDebug("init", "初始化完成", { version: ver, host: location.hostname });
  }

  if (!WB_BOOT_TAKEN) {
    // 平台专版不包含回到顶部模块，不注册对应菜单项
    if (typeof scrollToTop === "function") {
      GM_registerMenuCommand("↑️ 回到顶部", function () { scrollToTop(); });
    }
    GM_registerMenuCommand("⚙️ 设置 / 管理黑名单", function () { openPanel(); });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }

