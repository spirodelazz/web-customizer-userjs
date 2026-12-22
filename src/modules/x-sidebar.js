  /* ==========================================================
   * 十四、模块：X（推特）隐藏右侧栏（配置命名空间 modules.xSidebarHide）
   * ----------------------------------------------------------
   * X 桌面版是三栏布局：左侧导航、中间主栏、右侧栏（搜索框 / 订阅
   * Premium / 有什么新鲜事 / 推荐关注等）。旧版 DOM 主栏 / 右侧栏为
   * [data-testid="primaryColumn"] / [data-testid="sidebarColumn"]；新版
   * Tailwind 重写后的页面移除了 data-testid，主栏改为 <main>，右侧栏
   * 是主栏后面的同级 <aside>。两条规则同时覆盖新旧结构，纯 CSS 一次
   * 注入驱动，无需定时扫描与几何识别（零运行时开销）。
   * 左侧导航可隐藏 Chat / Calls / Grok 三个入口（按链接路径匹配，不依赖
   * 界面语言与哈希类名），并可复用 X 原生折叠态（--x-sidebar-open:0）把
   * 导航收成 72px 图标窄栏（保留原生悬停提示与无障碍标签）。
   * 面板可把主栏宽度改为固定像素（默认 720，0 = 保持 X 默认）：新版
   * 布局同时覆写 --x-main-column-width，把外框 max-width 收成「导航宽 +
   * 主栏宽」使窄栏与时间线整体居中，两侧不再留下大片空白。
   * 样式在 document-start 阶段即按早期配置预注入，首屏直接按最终布局渲染，
   * 不出现右侧栏闪现与侧栏收起动画；模块关闭或黑名单生效时移除样式表还原。
   * ========================================================== */
  var X_STYLE_ID = "wb-x-sidebar-style";
  var X_DEFAULTS = { mainWidth: 720, collapseSideNav: true, hideNavExtras: true };
  var X_SETTINGS = [
    { key: "mainWidth", label: "主栏宽度 (px，0=X 默认)：", min: 0, max: 1600, step: 10 },
    { key: "collapseSideNav", label: "折叠左侧导航为图标窄栏", type: "boolean" },
    { key: "hideNavExtras", label: "隐藏左侧导航 Chat / Calls / Grok", type: "boolean" }
  ];

  // x.com 与旧域名 twitter.com（含子域）
  function isXHost() {
    return hostIs("x.com") || hostIs("twitter.com");
  }

  function removeXSidebarCss() {
    var existing = document.getElementById(X_STYLE_ID);
    if (existing && existing.parentNode) existing.parentNode.removeChild(existing);
  }

  function xSidebarCss(m) {
    var rules = ['[data-testid="sidebarColumn"],main + aside{display:none!important;}'];
    if (m.hideNavExtras !== false) {
      rules.push('a[href^="/i/chat"],a[href^="/i/calls"],a[href^="/i/grok"]{display:none!important;}');
    }
    var w = parseFloat(m.mainWidth);
    if (w > 0) {
      // 旧版 X 的列布局由 flex 定宽（flex-basis），只写 width 会被 flex 基准覆盖，
      // 故同时给出 flex 简写：可伸可缩 + 基准 = w，配 max-width 兜住上限。
      rules.push('[data-testid="primaryColumn"]{width:' + w + 'px!important;' +
        "max-width:" + w + "px!important;flex:1 1 " + w + 'px!important;}');
      // 新版 X 的 <main> 宽度与网格轨道都由外框上的 --x-main-column-width 驱动；
      // 先给出完整导航兜底，找不到折叠变量时也能按配置宽度居中
      rules.push('body > div:has(main + aside){--x-main-column-width:' + w +
        'px!important;max-width:calc(256px + ' + w + 'px)!important;}');
    }
    if (m.collapseSideNav !== false) {
      // 复用 X 原生侧栏折叠变量把导航收成 72px 图标窄栏；transition:none 避免
      // 样式晚于首帧生效时出现收起动画。外框 max-width 直接引用变量，0=默认宽度
      // （600px）时也能与窄栏一起居中
      rules.push('body > div:has(main + aside):has([class*="--x-sidebar-open:1"]){' +
        'max-width:calc(72px + var(--x-main-column-width, 600px))!important;}');
      rules.push('body > div:has(main + aside):has([class*="--x-sidebar-open:1"]) ' +
        '[class*="--x-sidebar-open:1"]{--x-sidebar-open:0!important;transition:none!important;}');
    }
    return rules.join("\n");
  }

  function applyXSidebarHide() {
    if (!isXHost()) return; // 其他站点零开销
    if (!document.head) return;
    var existing = document.getElementById(X_STYLE_ID);
    var m = (config && config.modules.xSidebarHide) || X_DEFAULTS;
    var css = xSidebarCss(m);
    if (existing) {
      if (existing.textContent !== css) existing.textContent = css; // 配置改过才写，避免无意义回流
      return;
    }
    var style = document.createElement("style");
    style.id = X_STYLE_ID;
    style.textContent = css;
    document.head.appendChild(style);
  }

  defineModule({
    id: "xSidebarHide",
    label: "X（推特）隐藏右侧栏",
    icon: "🐦",
    hosts: ["x.com", "twitter.com"],
    defaults: X_DEFAULTS,
    // 旧版默认 0（X 原生 600px）一次性迁移到 720，升级后再手动设 0 保持不变
    migrate: function (m, ctx) {
      if (ctx && ctx.upgrading) {
        var w = parseFloat(m.mainWidth);
        if (!isFinite(w) || w === 0) m.mainWidth = 720;
      }
      return m;
    },
    settings: X_SETTINGS,
    // 纯 CSS 应用：激活时注入，停用时由返回的清理函数撤下样式表
    activate: function () {
      if (!isXHost()) return null;
      applyXSidebarHide();
      return removeXSidebarCss;
    },
    refresh: function () { applyXSidebarHide(); }
  });

  /* ---------------- document-start 早期预注入 ---------------- */
  // 在首帧渲染前写入静态样式（隐藏侧栏 / 导航入口 / 折叠窄栏 / 主栏宽度），
  // 避免新版 X 出现「右侧栏闪现 → 消失、侧栏 256px → 72px 收起」的首屏抖动。
  // 早期配置读取与 defineModule 共用 X_DEFAULTS / X_SETTINGS 同一份元数据。
  function xEarlyExcluded() {
    try {
      var saved = readStoredConfig(STORAGE_KEY);
      var raw = saved && saved.modules && saved.modules.xSidebarHide;
      if (!raw || !Array.isArray(raw.excludePaths)) return false;
      for (var i = 0; i < raw.excludePaths.length; i++) {
        if (pathMatchesPattern(location.pathname, raw.excludePaths[i])) return true;
      }
    } catch (e) { /* ignore */ }
    return false;
  }

  function xSetCss(css) {
    if (!document.head) return false;
    var el = document.getElementById(X_STYLE_ID);
    if (!el) {
      el = document.createElement("style");
      el.id = X_STYLE_ID;
      document.head.appendChild(el);
    }
    if (el.textContent !== css) el.textContent = css;
    return true;
  }

  function xEarlyBoot() {
    if (!isXHost()) return;
    var m = null;
    try { m = readEarlyModuleConfig("xSidebarHide", X_DEFAULTS, X_SETTINGS); } catch (e) { m = null; }
    if (!m || xEarlyExcluded()) return;
    var css = xSidebarCss(m);
    if (xSetCss(css)) return;
    var tries = 0;
    var timer = setInterval(function () {
      tries++;
      if (xSetCss(css) || tries > 300) clearInterval(timer);
    }, 10);
    document.addEventListener("DOMContentLoaded", function () {
      clearInterval(timer);
      xSetCss(css);
    }, { once: true });
  }

  xEarlyBoot();
