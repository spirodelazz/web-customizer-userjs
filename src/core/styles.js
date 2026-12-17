  /* ==========================================================
   * 五、界面样式与主题（Shadow DOM 内的全部 CSS + 明暗主题判定）
   * ----------------------------------------------------------
   * 颜色统一走 :host 上的 CSS 变量：默认浅色，:host([data-wb-theme="dark"])
   * 覆盖为深色。ui.js 只负责把样式表挂进 Shadow Root，不再内联 CSS。
   * 主题解析：
   *   - 配置 theme=light / dark：强制指定
   *   - 配置 theme=auto（默认）：优先按页面背景亮度自适应（站点自带深色
   *     主题时面板跟随，不受系统浅色影响），页面无实色背景时回退系统
   *     prefers-color-scheme
   * 键盘焦点：按钮 / 输入框 / 下拉 / 文本框统一 :focus-visible 轮廓，
   * 开关的隐藏 checkbox 通过滑块外圈阴影体现焦点。
   * ========================================================== */
  var WB_SHADOW_STYLE_ID = "wb-customizer-shadow-style";

  function wbParseRgb(color) {
    var m = String(color || "").match(
      /rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,\s/]+([\d.]+))?\s*\)/i);
    if (!m) return null;
    return { r: +m[1], g: +m[2], b: +m[3], a: m[4] === undefined ? 1 : +m[4] };
  }

  // 页面实际背景是否偏暗：沿 body → html 找第一层不透明背景色算相对亮度；
  // 都是透明/渐变时无法判断，回退系统深色偏好
  function wbPageIsDark() {
    try {
      var nodes = [document.body, document.documentElement];
      for (var i = 0; i < nodes.length; i++) {
        if (!nodes[i]) continue;
        var c = wbParseRgb(getComputedStyle(nodes[i]).backgroundColor);
        if (!c || c.a < 0.2) continue;
        var lum = (0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b) / 255;
        return lum < 0.5;
      }
      if (window.matchMedia) return window.matchMedia("(prefers-color-scheme: dark)").matches;
    } catch (e) { /* ignore */ }
    return false;
  }

  function wbUiTheme() {
    var pref = (config && config.theme) || "auto";
    if (pref === "light" || pref === "dark") return pref;
    return wbPageIsDark() ? "dark" : "light";
  }

  // 把解析出的明暗主题写到宿主上，Shadow 内 CSS 变量随之切换
  function wbApplyUiTheme(hostEl) {
    try {
      var host = hostEl || document.getElementById(HOST_ID);
      if (!host) return "";
      var theme = wbUiTheme();
      if (host.getAttribute("data-wb-theme") !== theme) {
        host.setAttribute("data-wb-theme", theme);
      }
      if (host.style.colorScheme !== theme) host.style.colorScheme = theme;
      return theme;
    } catch (e) { return ""; }
  }

  function wbShadowCss() {
    return [
      ":host{--wb-accent:#2563eb;--wb-ball-bg:#ffffff;--wb-ball-shadow:0 4px 14px rgba(0,0,0,.25);",
      "--wb-ring-track:rgba(37,99,235,.18);--wb-panel-bg:#ffffff;--wb-panel-fg:#1f2937;",
      "--wb-border:rgba(128,128,128,.18);--wb-border-strong:rgba(128,128,128,.32);",
      "--wb-surface:rgba(128,128,128,.04);--wb-muted-bg:rgba(128,128,128,.12);",
      "--wb-hover-bg:rgba(128,128,128,.15);--wb-switch-off:rgba(128,128,128,.35);",
      "--wb-switch-on:#2563eb;--wb-input-bg:rgba(128,128,128,.08);--wb-focus:#2563eb;",
      "--wb-chip-on-bg:#dcfce7;--wb-chip-on-fg:#15803d;--wb-chip-off-bg:#fee2e2;--wb-chip-off-fg:#b91c1c;",
      "--wb-option-bg:#ffffff;--wb-option-fg:#1f2937;--wb-dirty:#b45309;",
      "--wb-primary-bg:#2563eb;--wb-primary-hover:#1d4ed8;",
      "--wb-toast-bg:rgba(17,24,39,.92);--wb-toast-fg:#f9fafb;}",

      ':host([data-wb-theme="dark"]){--wb-accent:#60a5fa;--wb-ball-bg:#1f2937;',
      "--wb-ball-shadow:0 4px 14px rgba(0,0,0,.5);--wb-ring-track:rgba(96,165,250,.25);",
      "--wb-panel-bg:#111827;--wb-panel-fg:#e5e7eb;--wb-border:rgba(128,128,128,.22);",
      "--wb-border-strong:rgba(128,128,128,.38);--wb-surface:rgba(128,128,128,.06);",
      "--wb-muted-bg:rgba(128,128,128,.16);--wb-hover-bg:rgba(128,128,128,.2);",
      "--wb-switch-off:rgba(128,128,128,.4);--wb-switch-on:#3b82f6;--wb-input-bg:rgba(128,128,128,.1);",
      "--wb-focus:#3b82f6;--wb-chip-on-bg:rgba(34,197,94,.2);--wb-chip-on-fg:#4ade80;",
      "--wb-chip-off-bg:rgba(239,68,68,.2);--wb-chip-off-fg:#f87171;",
      "--wb-option-bg:#111827;--wb-option-fg:#e5e7eb;--wb-dirty:#fbbf24;}",

      "#wb-ball{position:fixed;width:44px;height:44px;border-radius:50%;background:var(--wb-ball-bg);",
      "box-shadow:var(--wb-ball-shadow);cursor:pointer;user-select:none;-webkit-user-select:none;",
      "touch-action:none;opacity:0;transform:translateY(14px) scale(.9);pointer-events:none;",
      "transition:opacity .25s ease,transform .25s ease;}",
      "#wb-ball.visible{opacity:.88;transform:translateY(0) scale(1);pointer-events:auto;}",
      "#wb-ball.visible:hover{opacity:1;transform:scale(1.06);}",
      "#wb-ball.dragging{transition:none;opacity:1;transform:scale(1.08);cursor:grabbing;}",
      "#wb-ball svg{position:absolute;inset:0;width:100%;height:100%;}",
      "#wb-ball .ring-track{fill:none;stroke:var(--wb-ring-track);stroke-width:3;}",
      "#wb-ball .ring-bar{fill:none;stroke:var(--wb-accent);stroke-width:3;stroke-linecap:round;}",
      "#wb-ball .arrow{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;",
      "font-size:19px;font-weight:700;color:var(--wb-accent);line-height:1;padding-bottom:1px;}",
      "#wb-ball .gear{position:absolute;right:-3px;bottom:-3px;width:17px;height:17px;border-radius:50%;",
      "background:var(--wb-accent);color:#fff;font-size:10px;line-height:17px;text-align:center;",
      "opacity:0;transition:opacity .2s ease;pointer-events:auto;}",
      "#wb-ball.visible:hover .gear{opacity:1;}",

      ".wb-overlay{position:fixed;inset:0;background:rgba(15,23,42,.5);backdrop-filter:blur(2px);",
      "display:none;align-items:center;justify-content:center;pointer-events:auto;z-index:1;}",
      ".wb-overlay.open{display:flex;}",
      ".wb-panel{width:min(560px,94vw);max-height:86vh;overflow:auto;background:var(--wb-panel-bg);",
      "color:var(--wb-panel-fg);border-radius:16px;box-shadow:0 24px 64px rgba(0,0,0,.4);font-size:14px;",
      "font-family:-apple-system,BlinkMacSystemFont,'Segoe UI','PingFang SC','Microsoft YaHei',sans-serif;}",
      ".wb-header{display:flex;align-items:center;gap:10px;padding:15px 18px;",
      "border-bottom:1px solid var(--wb-border);position:sticky;top:0;background:inherit;}",
      ".wb-title{font-size:15px;font-weight:700;}",
      ".wb-host-pill{margin-left:auto;font-family:Consolas,Monaco,monospace;font-size:12px;",
      "background:var(--wb-muted-bg);padding:3px 10px;border-radius:999px;max-width:220px;",
      "overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}",
      ".wb-close{border:0;background:transparent;color:inherit;font-size:14px;cursor:pointer;",
      "padding:4px 8px;border-radius:6px;transition:background .15s;}",
      ".wb-close:hover{background:var(--wb-hover-bg);}",
      ".wb-body{padding:12px 16px 4px;}",
      ".wb-body section{margin:12px 0;padding:12px 14px;border:1px solid var(--wb-border);",
      "border-radius:12px;background:var(--wb-surface);}",
      ".wb-mod-head{display:flex;align-items:center;gap:10px;}",
      ".wb-mod-icon{flex:none;width:26px;height:26px;border-radius:8px;",
      "background:var(--wb-muted-bg);display:flex;align-items:center;justify-content:center;font-size:14px;}",
      ".wb-mod-title{display:flex;align-items:center;gap:8px;flex:1;min-width:0;flex-wrap:wrap;}",
      ".wb-mod-name{font-size:13px;font-weight:700;}",
      ".wb-switch{position:relative;width:38px;height:21px;flex:none;cursor:pointer;}",
      ".wb-switch input{position:absolute;inset:0;opacity:0;margin:0;cursor:pointer;}",
      ".wb-switch i{display:block;width:38px;height:21px;border-radius:999px;",
      "background:var(--wb-switch-off);transition:background .2s;}",
      ".wb-switch i::after{content:\"\";position:absolute;left:2px;top:2px;width:17px;height:17px;",
      "border-radius:50%;background:#fff;box-shadow:0 1px 3px rgba(0,0,0,.35);transition:transform .2s;}",
      ".wb-switch input:checked + i{background:var(--wb-switch-on);}",
      ".wb-switch input:checked + i::after{transform:translateX(17px);}",
      ".wb-scope{margin-top:8px;font-size:12px;opacity:.65;}",
      ".wb-scope code{font-family:Consolas,Monaco,monospace;}",
      ".wb-chip{font-size:11px;padding:2px 8px;border-radius:999px;font-weight:600;}",
      ".wb-chip.on{background:var(--wb-chip-on-bg);color:var(--wb-chip-on-fg);}",
      ".wb-chip.off{background:var(--wb-chip-off-bg);color:var(--wb-chip-off-fg);}",
      ".wb-btnrow{display:flex;gap:8px;flex-wrap:wrap;margin-top:8px;align-items:center;}",
      ".wb-panel textarea{width:100%;min-height:72px;font:12px/1.6 Consolas,Monaco,monospace;",
      "color:inherit;background:var(--wb-input-bg);border:1px solid var(--wb-border-strong);",
      "border-radius:8px;padding:8px 10px;resize:vertical;outline:none;box-sizing:border-box;",
      "transition:border-color .15s;}",
      ".wb-panel textarea.small{min-height:44px;margin-top:8px;}",
      ".wb-panel textarea:focus{border-color:var(--wb-focus);}",
      ".wb-panel input[type=number]{font:12px/1.4 Consolas,Monaco,monospace;color:inherit;",
      "background:var(--wb-input-bg);border:1px solid var(--wb-border-strong);border-radius:6px;",
      "padding:4px 6px;outline:none;transition:border-color .15s;}",
      ".wb-panel input[type=number]:focus{border-color:var(--wb-focus);}",
      ".wb-panel select{font:12px/1.4 Consolas,Monaco,monospace;color:inherit;",
      "background:var(--wb-input-bg);border:1px solid var(--wb-border-strong);border-radius:6px;",
      "padding:4px 6px;outline:none;max-width:200px;transition:border-color .15s;}",
      ".wb-panel select:focus{border-color:var(--wb-focus);}",
      ".wb-panel select option{color:var(--wb-option-fg);background:var(--wb-option-bg);}",
      ".wb-setting{display:flex;align-items:center;gap:6px;font-size:12px;opacity:.85;}",
      ".wb-setting-bool{gap:10px;}",
      ".wb-hint{font-size:12px;opacity:.6;line-height:1.7;margin:12px 2px 4px;}",
      ".wb-hint code,.wb-body code{font-family:Consolas,Monaco,monospace;}",
      ".wb-footer{display:flex;align-items:center;gap:8px;padding:12px 18px;",
      "border-top:1px solid var(--wb-border);position:sticky;bottom:0;background:inherit;}",
      ".wb-foot-hint{font-size:12px;opacity:.6;transition:color .2s,opacity .2s;}",
      ".wb-foot-hint.dirty{opacity:1;color:var(--wb-dirty);font-weight:600;}",
      ".wb-spacer{flex:1;}",
      ".wb-btn{border:1px solid var(--wb-border-strong);background:transparent;color:inherit;",
      "padding:6px 14px;border-radius:8px;font-size:13px;cursor:pointer;",
      "transition:background .15s,border-color .15s;}",
      ".wb-btn:hover{background:var(--wb-hover-bg);}",
      ".wb-primary{background:var(--wb-primary-bg);border-color:var(--wb-primary-bg);color:#fff;font-weight:600;}",
      ".wb-primary:hover{background:var(--wb-primary-hover);}",
      ".wb-toast{position:fixed;left:50%;bottom:42px;transform:translateX(-50%) translateY(16px);",
      "background:var(--wb-toast-bg);color:var(--wb-toast-fg);font-size:13px;padding:8px 16px;border-radius:999px;",
      "opacity:0;pointer-events:none;transition:opacity .25s ease,transform .25s ease;z-index:2;max-width:80vw;",
      "font-family:-apple-system,BlinkMacSystemFont,'Segoe UI','PingFang SC','Microsoft YaHei',sans-serif;}",
      ".wb-toast.show{opacity:1;transform:translateX(-50%) translateY(0);}",

      // 键盘焦点：按钮 / 输入框 / 下拉 / 文本框统一轮廓；开关用滑块外圈阴影
      ".wb-panel button:focus-visible,.wb-panel textarea:focus-visible,",
      ".wb-panel input[type=number]:focus-visible,.wb-panel select:focus-visible{",
      "outline:2px solid var(--wb-focus);outline-offset:2px;}",
      ".wb-panel .wb-switch input:focus-visible{outline:none;}",
      ".wb-panel .wb-switch input:focus-visible + i{",
      "box-shadow:0 0 0 2px var(--wb-panel-bg),0 0 0 4px var(--wb-accent);}"
    ].join("\n");
  }
