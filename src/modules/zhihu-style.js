  /* ---------------- 样式表注入（CSS 源文件在 zhihu-base.css / zhihu-width.css） ---------------- */
  // CSS 分片中的 __ZH_xxx__ 占位符按结构契约表替换为 JS 选择器 / 宽度表达式，
  // 避免在 CSS 与 JS 各维护一份选择器
  function zhCssExpand(tpl, map) {
    return String(tpl || "").replace(/__ZH_([A-Z0-9_]+)__/g, function (m, key) {
      return map && Object.prototype.hasOwnProperty.call(map, key) ? map[key] : m;
    });
  }

  function zhBaseCssText() {
    return zhCssExpand(WB_CSS_ZHIHU_BASE + "\n" + WB_CSS_ZHIHU_FILTER, {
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

  // 页面类型对应的宽度覆盖键；搜索 / 热榜 / 专栏列表与首页共用 feedWidth
  function zhPageWidthKey(page) {
    if (page === "question") return "questionWidth";
    if (page === "feed" || page === "search") return "feedWidth";
    if (page === "profile") return "profileWidth";
    if (page === "article") return "articleWidth";
    return "";
  }

  function zhResolveWidthForPage(m, page) {
    m = m || {};
    var w = parseFiniteNumber(m.contentWidth);
    if (w === null) w = ZH_WIDE_DEFAULTS.contentWidth;
    var key = zhPageWidthKey(page);
    if (key) {
      var ov = parseFiniteNumber(m[key]);
      if (ov !== null && ov > 0) w = ov;
    }
    return w > 0 ? w : 0;
  }

  function zhResolveWidthForConfig(m) {
    return zhResolveWidthForPage(m, zhClassifyRoute(location.pathname));
  }

  var zhLastWidth = null;
  var zhLastWidthCss = "";

  function zhResetWidthCache() {
    zhLastWidth = null;
    zhLastWidthCss = "";
  }

  function zhUpdateWidthCss(forcedW) {
    if (!document.head) return;
    var w;
    if (typeof forcedW === "number" && isFinite(forcedW)) {
      w = forcedW;
    } else {
      var m = (config && config.modules.zhihuWide) || {};
      w = zhResolveWidthForConfig(m);
    }
    if (w < 0) w = 0;
    var el = document.getElementById(ZH_DYN_ID);
    if (el && zhLastWidth === w && zhLastWidthCss && el.textContent === zhLastWidthCss) return;
    var wExpr = w > 0
      ? "max(320px,min(" + w + "px,calc(100vw - 48px)))"
      : "max(320px,calc(100vw - 48px))";
    var css = zhLastWidth === w && zhLastWidthCss ? zhLastWidthCss : zhWidthCssText(wExpr);
    if (!el) {
      el = document.createElement("style");
      el.id = ZH_DYN_ID;
      document.head.appendChild(el);
    }
    if (el.textContent !== css) el.textContent = css;
    zhLastWidth = w;
    zhLastWidthCss = css;
  }
