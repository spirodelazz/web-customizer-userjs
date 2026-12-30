  /* ==========================================================
   * 十七、初始化
   * ========================================================== */
  // 站点动态切换深浅色（class / data-theme / style 变化）时同步自动主题；
  // 手动 light / dark 不受影响，rAF 合并避免页面批量改属性时重复计算。
  function wbWatchPageTheme() {
    if (typeof MutationObserver !== "function" || !document.documentElement) return;
    var scheduleTheme = wbRafThrottle(function () {
      if (config && config.theme === "auto") wbApplyUiTheme();
    });
    var observer = new MutationObserver(function () {
      if (!config || config.theme !== "auto") return;
      scheduleTheme();
    });
    var opts = {
      attributes: true,
      attributeFilter: ["class", "style", "data-theme", "data-color-scheme", "data-color-mode", "data-mode"]
    };
    try {
      observer.observe(document.documentElement, opts);
      if (document.body) observer.observe(document.body, opts);
    } catch (e) { /* ignore */ }
  }

  function init() {
    // 同一页面已有其它「网页助手」变体在运行时整体让位。检查必须放在真正初始化
    // 时而不是脚本求值时：所有变体都声明 @run-at document-start，此时宿主尚未创建，
    // 只在求值阶段检查会让先/后加载的两个变体同时通过并重复挂载模块与菜单。
    if (document.getElementById(HOST_ID)) return;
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
    if (!shadow) return;
    mountAll();
    // 菜单在确认取得宿主所有权后注册，避免互斥失败的变体仍留下菜单项
    WB_MENU_ITEMS.forEach(function (item) { GM_registerMenuCommand(item.label, item.run); });
    GM_registerMenuCommand("⚙️ 设置 / 管理黑名单", function () { openPanel(); });

    // 系统配色变化时重算自动主题（手动 light / dark 不受影响）
    try {
      if (window.matchMedia) {
        var darkMq = window.matchMedia("(prefers-color-scheme: dark)");
        if (darkMq.addEventListener) {
          darkMq.addEventListener("change", function () {
            wbResetPageDarkCache();
            wbApplyUiTheme();
          });
        } else if (darkMq.addListener) {
          darkMq.addListener(function () {
            wbResetPageDarkCache();
            wbApplyUiTheme();
          });
        }
      }
    } catch (e) { /* ignore */ }
    wbWatchPageTheme();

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
        wbSafeRun("ui", ensureUI);
      });
    }
    window.addEventListener("scroll", function () {
      scrollSeq++;
      lastScrollAt = Date.now();
      scheduleUiCheck();
      for (var i = 0; i < scrollHooks.length; i++) {
        var def = scrollHooks[i];
        if (!isModuleActive(def.id)) continue;
        wbSafeRun("scroll:" + def.id, def.onScroll);
      }
    }, { passive: true });
    window.addEventListener("resize", function () {
      for (var i = 0; i < resizeHooks.length; i++) {
        var def = resizeHooks[i];
        if (!isModuleActive(def.id)) continue;
        wbSafeRun("resize:" + def.id, def.onResize);
      }
    });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && panel && panel.classList.contains("open")) closePanel();
    });
    wbDebug("init", "初始化完成", { version: ver, host: location.hostname });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }

