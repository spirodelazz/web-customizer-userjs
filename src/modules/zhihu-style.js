  /* ---------------- 样式表注入（CSS 源文件在 zhihu-base.css / zhihu-width.css） ---------------- */
  // CSS 分片中的 __ZH_xxx__ 占位符按结构契约表替换为 JS 选择器 / 宽度表达式，
  // 避免在 CSS 与 JS 各维护一份选择器
  function zhCssExpand(tpl, map) {
    return String(tpl || "").replace(/__ZH_([A-Z0-9_]+)__/g, function (m, key) {
      return map && Object.prototype.hasOwnProperty.call(map, key) ? map[key] : m;
    });
  }

  function zhBaseCssText() {
    return zhCssExpand(WB_CSS_ZHIHU_BASE, {
      SIDE_SEL: ZH_SIDE_SEL,
      KANSHAN_SEL: ZH_KANSHAN_SEL,
      QUESTION_FILL_SEL: ZH_QUESTION_FILL_SEL
    });
  }

  function zhEnsureBaseCss() {
    if (!document.head) return;
    if (document.getElementById(ZH_STYLE_ID)) return;
    var style = document.createElement("style");
    style.id = ZH_STYLE_ID;
    style.textContent = zhBaseCssText();
    document.head.appendChild(style);
  }

  function zhWidthCssText(wExpr) {
    return zhCssExpand(WB_CSS_ZHIHU_WIDTH, {
      W: wExpr,
      MAIN_SEL: ZH_MAIN_SEL,
      CONTAINER_SEL: ZH_CONTAINER_SEL
    });
  }

  function zhUpdateWidthCss(forcedW) {
    if (!document.head) return;
    var w;
    if (typeof forcedW === "number" && isFinite(forcedW)) {
      w = forcedW;
    } else {
      var m = (config && config.modules.zhihuWide) || {};
      w = parseFloat(m.contentWidth);
      if (isNaN(w) || w < 0) w = 0;
    }
    var wExpr = w > 0
      ? "max(320px,min(" + w + "px,calc(100vw - 48px)))"
      : "max(320px,calc(100vw - 48px))";
    var css = zhWidthCssText(wExpr);
    var el = document.getElementById(ZH_DYN_ID);
    if (!el) {
      el = document.createElement("style");
      el.id = ZH_DYN_ID;
      document.head.appendChild(el);
    }
    if (el.textContent !== css) el.textContent = css;
  }
