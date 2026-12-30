  /* ==========================================================
   * 十九、模块：抖音优化（配置命名空间 modules.douyinWide）
   * ----------------------------------------------------------
   * 左侧导航默认整列隐藏：摘掉 #douyin-navigation（含内部
   * [data-e2e="douyin-navigation"]），释放固定顶栏 #douyin-header 的左侧偏移
   * 并让 #douyin-right-container 铺满。关闭整列隐藏后，仍可按语义类名
   * tab-discover / tab-aisearch / tab-live / tab-vs / tab-series /
   * tab-microgame（不是 CSS Module 哈希）独立摘掉行容器；外层行容器统一包着
   * 结构 `<行容器><div><div class="tab-xxx">…`，只藏链接会留下空行和外边距。
   * 视频详情页使用稳定的 data-e2e 契约：隐藏右侧合集 / 推荐列并让左列
   * 填满版心，播放器随列宽等比展开；关闭清爽模式时原样恢复。
   * 新版详情页右侧面板（#videoSideCard）使用 Semi Tabs 呈现 AI / TA的作品 /
   * 评论 / 合集 / 相关推荐：默认隐藏 AI 标签，CSS 优先命中 AI 图标（35×22 viewBox）
   * 与首个图标标签，文案变体由轻量标记函数在右侧面板内按精确文案打标隐藏；
   * 合集视频中（同一标签栏存在「合集 / 短剧 / 选集」）进一步隐藏「相关推荐」标签。
   * 右侧合集列表注入吸顶工具条：关键词搜索按条目文本过滤并在无匹配时给出计数，
   * 「回到顶部」一键把合集列表滚动容器归零；不依赖站点哈希类名，从条目链接的
   * 重复父级反推列表容器与滚动祖先，旧版 / 新版详情页结构均可识别。
   * 下载 / APP 推广入口与顶部营销入口没有稳定类名，由带过滤的轻量标记
   * 函数按文字识别；共用 body 观察器并只扫描顶部与左侧导航，不扫信息流。
   * 左侧整栏隐藏后，顶栏左侧空出的位置补一组「推荐 / 关注 / 我的」快捷
   * 入口（链接地址取自左侧导航里的原生链接，取不到时回退固定路径），
   * 跟随当前路径高亮；恢复整栏时整体移除。
   * 样式在 document-start 预注入，首帧即按最终布局渲染。
   * ========================================================== */
  var DY_WIDE_STYLE_ID = "wb-dy-wide-style";
  var DY_PROMO_ATTR = "data-wb-dy-promo";
  var DY_AI_ATTR = "data-wb-dy-ai";
  var DY_RELATED_ATTR = "data-wb-dy-related";
  var DY_MIX_UI_ATTR = "data-wb-dy-mix-ui";
  var DY_MIX_HIDDEN_ATTR = "data-wb-dy-mix-hidden";
  var DY_MIX_TOOLBAR_ID = "wb-dy-mix-toolbar";
  var DY_MIX_SEARCH_ID = "wb-dy-mix-search";
  var DY_MIX_CLEAR_ID = "wb-dy-mix-clear";
  var DY_MIX_CURRENT_ID = "wb-dy-mix-current";
  var DY_MIX_TOP_ID = "wb-dy-mix-top";
  var DY_MIX_COUNT_ID = "wb-dy-mix-count";
  var DY_MIX_RESULTS_ID = "wb-dy-mix-results";
  var DY_MIX_LOADING_ATTR = "data-wb-dy-mix-loading";
  var DY_MIX_PAD_ATTR = "data-wb-dy-mix-pad";
  var DY_MIX_PAD_PROP_ATTR = "data-wb-dy-mix-pad-prop";
  var DY_MIX_COMPACT_ATTR = "data-wb-dy-mix-compact";
  var douyinMixLoadTimer = null;
  var douyinMixLoader = null;
  var douyinMixToolbarReset = null;
  var douyinMixPrefetchKey = "";
  var douyinMixPrefetchDoneKey = "";
  var douyinMixPrefetchDoneCount = -1;
  var douyinMixLoadFailKey = "";
  var douyinMixLoadFailCount = -1;
  var douyinMixLoadFailQuery = "";
  var douyinMixPositionedKey = "";
  var douyinMixBarCtx = null;
  var douyinMixBarRaf = 0;
  var douyinMixHideTimer = null;
  var douyinTopBarCacheEl = null;
  var douyinTopBarCacheAt = 0;
  var douyinQuickNavSyncedPath = "";
  var douyinQuickNavSyncedStable = false;
  var douyinRuntimeReady = false;
  var douyinReadyTimer = null;
  var douyinReadyOnLoad = null;
  var douyinReadyAfterDcl = null;
  var DY_QUICK_NAV_ID = "wb-dy-quick-nav";
  var DY_QUICK_ON_ATTR = "data-wb-dy-quick-on";
  var DY_QUICK_KEY_ATTR = "data-wb-dy-quick-key";
  var DY_QUICK_LINKS = [
    { key: "recommend", label: "推荐", path: "/", tab: "tab-recommend" },
    { key: "follow", label: "关注", path: "/follow", tab: "tab-follow" },
    { key: "user_self", label: "我的", path: "/user/self", tab: "tab-user_self" }
  ];
  var DY_AI_PANEL_SEL =
    "#videoSideCard,#relatedVideoCard,#chapterVideoSideCard,#chapterVideoCard,#layoutSideCard," +
    "[data-fullscreen-layout-side-card-content]";
  var DY_PANEL_SEL = DY_AI_PANEL_SEL + ',[data-e2e="related-video"]';
  var DY_MIX_WATCH_SEL = DY_AI_PANEL_SEL + ",.semi-tabs,[data-e2e=\"aweme-mix\"]";
  var DY_RIGHT_MIX_NODE_SEL =
    DY_MIX_WATCH_SEL + ",[data-e2e=\"related-video\"],.semi-tabs-bar,.semi-tabs-tab";
  var DY_AI_KNOWN_TABS = [
    "TA的作品",
    "我的作品",
    "TA的喜欢",
    "TA的收藏",
    "收藏夹",
    "编辑精选",
    "摘要",
    "观看历史",
    "评论",
    "合集",
    "短剧",
    "相关推荐",
    "热点"
  ];
  var DY_NAV_TABS = [
    { key: "hideDiscover", name: "tab-discover" },
    { key: "hideAiSearch", name: "tab-aisearch" },
    { key: "hideLive", name: "tab-live" },
    { key: "hideTheater", name: "tab-vs" },
    { key: "hideSeries", name: "tab-series" },
    { key: "hideGames", name: "tab-microgame" }
  ];
  var DY_DEFAULTS = {
    hideSideNav: true,
    hideDiscover: true,
    hideAiSearch: true,
    hideLive: true,
    hideTheater: true,
    hideSeries: true,
    hideGames: true,
    videoClean: true,
    hideRightAi: true,
    hideRightRelated: true,
    mixTools: true,
    prefetchMix: true,
    hidePromo: true
  };
  var DY_SETTINGS = [
    { key: "hideSideNav", label: "隐藏整个左侧导航栏", type: "boolean" },
    { key: "hideDiscover", label: "隐藏左侧「精选」", type: "boolean" },
    { key: "hideAiSearch", label: "隐藏左侧「AI抖音」", type: "boolean" },
    { key: "hideLive", label: "隐藏左侧「直播」", type: "boolean" },
    { key: "hideTheater", label: "隐藏左侧「放映厅」", type: "boolean" },
    { key: "hideSeries", label: "隐藏左侧「短剧」", type: "boolean" },
    { key: "hideGames", label: "隐藏左侧「小游戏」", type: "boolean" },
    {
      key: "videoClean",
      label: "视频页清爽模式（隐藏右侧栏并加宽播放器）",
      type: "boolean"
    },
    {
      key: "hideRightAi",
      label: "隐藏右侧面板「AI」标签（保留 TA的作品 / 评论 / 合集）",
      type: "boolean"
    },
    {
      key: "hideRightRelated",
      label: "合集视频中隐藏右侧面板「相关推荐」标签",
      type: "boolean"
    },
    {
      key: "mixTools",
      label: "右侧合集列表支持全量搜索与回到顶部",
      type: "boolean"
    },
    {
      key: "prefetchMix",
      label: "进入合集后后台静默预加载完整剧集",
      type: "boolean"
    },
    {
      key: "hidePromo",
      label: "隐藏下载 / APP 推广与顶部营销入口（充钻石 / 客户端 / 壁纸）",
      type: "boolean"
    }
  ];
  var DY_TOP_PROMO_TEXTS = ["充钻石", "客户端", "壁纸"];
  var DY_NAV_PROMO_TEXTS = ["下载抖音精选", "手机随时看更方便", "下载APP"];

  function isDouyinHost() {
    return hostIs("douyin.com");
  }

  function douyinCleanText(el) {
    return String((el && el.textContent) || "").replace(/\s+/g, "");
  }

  function douyinTextMatches(el, labels, tail) {
    var text = douyinCleanText(el);
    if (!text) return false;
    for (var i = 0; i < labels.length; i++) {
      if (text.indexOf(labels[i]) === 0 && text.length <= labels[i].length + tail) return true;
    }
    return false;
  }

  function douyinWideCss(m) {
    m = m || DY_DEFAULTS;
    var rules = [];
    if (m.hideSideNav !== false) {
      rules.push('#douyin-navigation,[data-e2e="douyin-navigation"]{display:none!important;}');
      rules.push(
        "#douyin-right-container{flex:1 1 auto!important;width:auto!important;min-width:0!important;}"
      );
      rules.push("#douyin-header{left:0!important;width:100%!important;}");
    }
    if (m.hideSideNav !== false) {
      rules.push(
        "#" + DY_QUICK_NAV_ID +
          "{position:absolute;left:0;top:0;height:100%;display:flex;align-items:center;" +
          "gap:2px;padding:0 16px;box-sizing:border-box;z-index:20;font-size:15px;" +
          "font-weight:500;line-height:1;color:rgba(255,255,255,.75);}"
      );
      rules.push(
        "#" + DY_QUICK_NAV_ID + ">a{display:flex;align-items:center;height:32px;" +
          "padding:0 12px;border-radius:8px;color:inherit;text-decoration:none;" +
          "transition:background-color .15s,color .15s;}"
      );
      rules.push(
        "#" + DY_QUICK_NAV_ID + ">a:hover{background:rgba(255,255,255,.12);color:#fff;}"
      );
      rules.push(
        "#" + DY_QUICK_NAV_ID + ">a[" + DY_QUICK_ON_ATTR + '="1"]{' +
          "background:rgba(255,255,255,.16);color:#fff;}"
      );
    }
    if (m.hideSideNav === false) {
      var rowSelectors = [];
      DY_NAV_TABS.forEach(function (item) {
        if (m[item.key] !== false) {
          rowSelectors.push(
            '[data-e2e="douyin-navigation"] div:has(> div > .' + item.name + ")"
          );
        }
      });
      if (rowSelectors.length) {
        rules.push(rowSelectors.join(",") + "{display:none!important;}");
      }
    }
    if (m.videoClean !== false) {
      var keepMixCol =
        m.mixTools !== false ? ':not(:has([data-e2e="aweme-mix"]))' : "";
      rules.push(
        '[data-e2e="video-detail"] > div:has(> [data-e2e="related-video"])' +
          keepMixCol +
          "{display:none!important;}"
      );
      rules.push(
        '[data-e2e="video-detail"] > div:first-child{flex:1 1 auto!important;width:auto!important;' +
          "min-width:0!important;padding-right:0!important;}"
      );
      rules.push('[data-e2e="video-detail"]{padding-right:0!important;}');
    }
    if (m.hideRightAi !== false) {
      var aiRoots =
        "#videoSideCard,#relatedVideoCard,#chapterVideoCard,#layoutSideCard," +
        '[data-fullscreen-layout-side-card-content],[data-e2e="related-video"]';
      var logoRules = [];
      var firstIconRules = [];
      aiRoots.split(",").forEach(function (root) {
        logoRules.push(root + ' .semi-tabs-bar > .semi-tabs-tab:has(svg[viewBox="0 0 35 22"])');
        firstIconRules.push(root + " .semi-tabs-bar > .semi-tabs-tab:first-child:has(svg)");
      });
      rules.push(
        logoRules.join(",") + ',[data-wb-dy-ai="1"]{display:none!important;}'
      );
      rules.push(firstIconRules.join(",") + "{display:none!important;}");
    }
    if (m.hideRightRelated !== false) {
      rules.push('[data-wb-dy-related="1"]{display:none!important;}');
    }
    if (m.mixTools !== false) {
      rules.push('[data-wb-dy-mix-hidden="1"]{display:none!important;}');
      rules.push(
        '[data-wb-dy-mix-hit="1"]{outline:1px solid var(--semi-color-primary,#fe2c55);' +
          "outline-offset:-1px;border-radius:6px;}"
      );
      rules.push(
        "#" +
          DY_MIX_TOOLBAR_ID +
          "{position:fixed;z-index:2147483000;display:flex;align-items:center;gap:8px;" +
          "padding:8px 10px;box-sizing:border-box;" +
          "pointer-events:auto!important;user-select:none;border-radius:8px;" +
          "background:var(--semi-color-bg-2,#1f2129);" +
          "box-shadow:0 4px 12px rgba(0,0,0,.22),0 0 0 1px var(--semi-color-border,rgba(255,255,255,.06));" +
          "}"
      );
      rules.push(
        "#" +
          DY_MIX_TOOLBAR_ID +
          "[" +
          DY_MIX_COMPACT_ATTR +
          '="1"] #' +
          DY_MIX_COUNT_ID +
          "{display:none!important;}"
      );
      rules.push(
        "#" +
          DY_MIX_TOOLBAR_ID +
          "[" +
          DY_MIX_COMPACT_ATTR +
          '="1"] #' +
          DY_MIX_CURRENT_ID +
          " span,#" +
          DY_MIX_TOOLBAR_ID +
          "[" +
          DY_MIX_COMPACT_ATTR +
          '="1"] #' +
          DY_MIX_TOP_ID +
          " span{display:none!important;}"
      );
      rules.push(
        "#" +
          DY_MIX_TOOLBAR_ID +
          "[" +
          DY_MIX_COMPACT_ATTR +
          '="1"] #' +
          DY_MIX_CURRENT_ID +
          ",#" +
          DY_MIX_TOOLBAR_ID +
          "[" +
          DY_MIX_COMPACT_ATTR +
          '="1"] #' +
          DY_MIX_TOP_ID +
          "{padding:0 8px;}"
      );
      rules.push(
        "#" +
          DY_MIX_TOOLBAR_ID +
          ",#" +
          DY_MIX_TOOLBAR_ID +
          " *{pointer-events:auto!important;box-sizing:border-box;}"
      );
      rules.push(
        "@keyframes wb-dy-mix-pulse{0%,100%{opacity:.4}50%{opacity:1}}"
      );
      rules.push(
        "#" +
          DY_MIX_TOOLBAR_ID +
          " .wb-dy-mix-search{position:relative;flex:1 1 auto;min-width:0;" +
          "display:flex;align-items:center;}"
      );
      rules.push(
        "#" +
          DY_MIX_SEARCH_ID +
          "{width:100%;height:32px;padding:0 28px 0 32px;box-sizing:border-box;" +
          "border:1px solid transparent;border-radius:8px;" +
          "background:var(--semi-color-fill-0,rgba(255,255,255,.08));" +
          "color:var(--semi-color-text-0,rgba(255,255,255,.92));" +
          "font-size:13px;line-height:30px;outline:none;cursor:text;" +
          "transition:background-color .15s,border-color .15s,box-shadow .15s;" +
          "pointer-events:auto!important;user-select:text!important;" +
          "-webkit-user-select:text!important;}"
      );
      rules.push(
        "#" +
          DY_MIX_SEARCH_ID +
          "::placeholder{color:var(--semi-color-text-3,rgba(255,255,255,.4));}"
      );
      rules.push(
        "#" +
          DY_MIX_SEARCH_ID +
          ":focus{border-color:rgba(254,44,85,.65);background:var(--semi-color-fill-1,rgba(255,255,255,.1));" +
          "box-shadow:0 0 0 2px rgba(254,44,85,.12);}"
      );
      rules.push(
        "#" +
          DY_MIX_TOOLBAR_ID +
          " .wb-dy-mix-icon{position:absolute;left:10px;top:50%;width:14px;height:14px;" +
          "margin-top:-7px;color:var(--semi-color-text-3,rgba(255,255,255,.45));" +
          "pointer-events:none;display:flex;transition:color .15s;}"
      );
      rules.push(
        "#" + DY_MIX_TOOLBAR_ID + " .wb-dy-mix-icon svg{width:14px;height:14px;display:block;}"
      );
      rules.push(
        "#" +
          DY_MIX_TOOLBAR_ID +
          " .wb-dy-mix-search:focus-within .wb-dy-mix-icon{" +
          "color:var(--semi-color-text-1,rgba(255,255,255,.72));}"
      );
      rules.push(
        "#" +
          DY_MIX_TOOLBAR_ID +
          '[data-wb-dy-mix-loading="1"] .wb-dy-mix-icon{' +
          "color:var(--semi-color-primary,#fe2c55);animation:wb-dy-mix-pulse .9s ease-in-out infinite;}"
      );
      rules.push(
        "#" +
          DY_MIX_CLEAR_ID +
          "{position:absolute;right:5px;top:50%;width:22px;height:22px;margin-top:-11px;" +
          "padding:0;border:0;border-radius:50%;background:transparent;" +
          "color:var(--semi-color-text-2,rgba(255,255,255,.5));font-size:16px;" +
          "line-height:1;display:flex;align-items:center;justify-content:center;" +
          "cursor:pointer;transition:background-color .15s,color .15s;}"
      );
      rules.push(
        "#" +
          DY_MIX_CLEAR_ID +
          ":hover{background:var(--semi-color-fill-1,rgba(255,255,255,.14));" +
          "color:var(--semi-color-text-0,#fff);}"
      );
      rules.push(
        "#" +
          DY_MIX_TOP_ID +
          ",#" +
          DY_MIX_CURRENT_ID +
          "{flex:none;display:inline-flex;align-items:center;justify-content:center;gap:3px;" +
          "height:32px;padding:0 10px;border:1px solid transparent;border-radius:8px;" +
          "background:var(--semi-color-fill-0,rgba(255,255,255,.08));" +
          "color:var(--semi-color-text-1,rgba(255,255,255,.78));font-size:13px;" +
          "font-weight:500;line-height:1;cursor:pointer;white-space:nowrap;" +
          "transition:background-color .15s,color .15s,transform .1s;}"
      );
      rules.push(
        "#" +
          DY_MIX_TOP_ID +
          ":hover,#" +
          DY_MIX_CURRENT_ID +
          ":hover{background:var(--semi-color-fill-1,rgba(255,255,255,.14));" +
          "color:var(--semi-color-text-0,#fff);}"
      );
      rules.push(
        "#" + DY_MIX_TOP_ID + ":active,#" + DY_MIX_CURRENT_ID + ":active{transform:scale(.96);}"
      );
      rules.push(
        "#" +
          DY_MIX_TOP_ID +
          " svg,#" +
          DY_MIX_CURRENT_ID +
          " svg{width:14px;height:14px;display:block;flex:none;}"
      );
      rules.push(
        "#" +
          DY_MIX_COUNT_ID +
          "{flex:none;display:inline-flex;align-items:center;justify-content:center;" +
          "height:22px;max-width:82px;padding:0 6px;border-radius:6px;" +
          "background:var(--semi-color-fill-0,rgba(255,255,255,.06));" +
          "color:var(--semi-color-text-2,rgba(255,255,255,.55));" +
          "font-size:12px;line-height:1;white-space:nowrap;overflow:hidden;" +
          "text-overflow:ellipsis;font-variant-numeric:tabular-nums;}"
      );
      rules.push("#" + DY_MIX_TOOLBAR_ID + " [hidden]{display:none!important;}");
      rules.push(
        "#" +
          DY_MIX_RESULTS_ID +
          "{position:fixed;z-index:2147482999;display:none;flex-direction:column;gap:2px;" +
          "overflow-y:auto;overscroll-behavior:contain;box-sizing:border-box;" +
          "padding:6px 6px 10px;border-radius:0;" +
          "background:var(--color-bg-side,var(--semi-color-bg-2,#1c1e29));" +
          "background-color:var(--color-bg-side,var(--semi-color-bg-2,#1c1e29));" +
          "box-shadow:none;scrollbar-width:thin;}"
      );
      rules.push(
        "#" +
          DY_MIX_RESULTS_ID +
          "::-webkit-scrollbar{width:6px;}#" +
          DY_MIX_RESULTS_ID +
          "::-webkit-scrollbar-thumb{background:rgba(255,255,255,.18);border-radius:3px;}"
      );
      rules.push(
        "#" +
          DY_MIX_RESULTS_ID +
          " .wb-dy-mix-result{display:flex;align-items:center;gap:10px;width:100%;flex:none;" +
          "padding:6px;border:0;border-radius:8px;background:transparent;color:inherit;" +
          "text-align:left;cursor:pointer;font-family:inherit;box-sizing:border-box;" +
          "transition:background-color .15s;}"
      );
      rules.push(
        "#" +
          DY_MIX_RESULTS_ID +
          " .wb-dy-mix-result:hover{background:var(--semi-color-fill-0,rgba(255,255,255,.08));}" +
          "#" +
          DY_MIX_RESULTS_ID +
          ' .wb-dy-mix-result[data-wb-dy-mix-active="1"]{background:rgba(254,44,85,.14);}' +
          "#" +
          DY_MIX_RESULTS_ID +
          " .wb-dy-mix-result-thumb{flex:none;width:84px;height:48px;border-radius:6px;overflow:hidden;" +
          "background:var(--semi-color-fill-0,rgba(255,255,255,.08));display:block;}" +
          "#" +
          DY_MIX_RESULTS_ID +
          " .wb-dy-mix-result-thumb img{width:100%;height:100%;object-fit:cover;display:block;}" +
          "#" +
          DY_MIX_RESULTS_ID +
          " .wb-dy-mix-result-body{min-width:0;flex:1 1 auto;display:flex;flex-direction:column;gap:4px;}" +
          "#" +
          DY_MIX_RESULTS_ID +
          " .wb-dy-mix-result-title{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;" +
          "overflow:hidden;font-size:13px;line-height:18px;" +
          "color:var(--semi-color-text-0,rgba(255,255,255,.92));word-break:break-word;}" +
          "#" +
          DY_MIX_RESULTS_ID +
          " .wb-dy-mix-result-ep{color:var(--semi-color-primary,#fe2c55);font-weight:600;}" +
          "#" +
          DY_MIX_RESULTS_ID +
          " .wb-dy-mix-result-meta{font-size:11px;line-height:14px;" +
          "color:var(--semi-color-text-3,rgba(255,255,255,.45));white-space:nowrap;" +
          "overflow:hidden;text-overflow:ellipsis;}" +
          "#" +
          DY_MIX_RESULTS_ID +
          " .wb-dy-mix-results-empty{padding:24px 12px;text-align:center;font-size:13px;" +
          "color:var(--semi-color-text-3,rgba(255,255,255,.45));}"
      );
    }
    if (m.hidePromo !== false) {
      rules.push('[data-wb-dy-promo="1"]{display:none!important;}');
    }
    return rules.join("\n");
  }

  function douyinPromoWanted() {
    var m = (config && config.modules && config.modules.douyinWide) || DY_DEFAULTS;
    return m.hidePromo !== false;
  }

  function douyinAiWanted() {
    var m = (config && config.modules && config.modules.douyinWide) || DY_DEFAULTS;
    return m.hideRightAi !== false;
  }

  function douyinRelatedWanted() {
    var m = (config && config.modules && config.modules.douyinWide) || DY_DEFAULTS;
    return m.hideRightRelated !== false;
  }

  function douyinMixWanted() {
    var m = (config && config.modules && config.modules.douyinWide) || DY_DEFAULTS;
    return m.mixTools !== false;
  }

  function douyinPrefetchWanted() {
    var m = (config && config.modules && config.modules.douyinWide) || DY_DEFAULTS;
    return m.prefetchMix !== false;
  }

  function douyinVideoCleanWanted() {
    var m = (config && config.modules && config.modules.douyinWide) || DY_DEFAULTS;
    return m.videoClean !== false;
  }

  function douyinRightTabsWanted() {
    return douyinAiWanted() || douyinRelatedWanted();
  }

  function douyinAiTabText(tab) {
    return String((tab && tab.textContent) || "").replace(/\s+/g, "");
  }

  function douyinAiTabHasLogo(tab) {
    return !!(tab && tab.querySelector && tab.querySelector('svg[viewBox="0 0 35 22"]'));
  }

  function douyinAiTabHasKnownSibling(tabs, self) {
    for (var i = 0; i < tabs.length; i++) {
      if (tabs[i] === self) continue;
      var text = douyinAiTabText(tabs[i]);
      for (var j = 0; j < DY_AI_KNOWN_TABS.length; j++) {
        if (text.indexOf(DY_AI_KNOWN_TABS[j]) === 0) return true;
      }
    }
    return false;
  }

  function douyinIsAiTab(tab, isFirst, tabs) {
    if (douyinAiTabHasLogo(tab)) return true;
    var text = douyinAiTabText(tab);
    if (/^AI(抖音|搜索|助手|创作|问答|总结)?$/i.test(text)) return true;
    return (
      isFirst &&
      !text &&
      !!tab.querySelector("svg,img") &&
      douyinAiTabHasKnownSibling(tabs, tab)
    );
  }

  function douyinHasCollectionSibling(tabs, self) {
    for (var i = 0; i < tabs.length; i++) {
      if (tabs[i] === self) continue;
      if (/^(合集|短剧|选集)/.test(douyinAiTabText(tabs[i]))) return true;
    }
    return false;
  }

  function douyinIsRelatedTab(tab, tabs) {
    return douyinAiTabText(tab) === "相关推荐" && douyinHasCollectionSibling(tabs, tab);
  }

  function douyinSetMarker(el, attr, on) {
    if (on) {
      if (el.getAttribute(attr) !== "1") el.setAttribute(attr, "1");
    } else if (el.getAttribute(attr) === "1") {
      el.removeAttribute(attr);
    }
  }

  function douyinMarkRightTabs() {
    if (!document.body) return;
    var wantAi = douyinAiWanted();
    var wantRelated = douyinRelatedWanted();
    var roots = document.querySelectorAll(DY_PANEL_SEL);
    for (var i = 0; i < roots.length; i++) {
      var tabs = roots[i].querySelectorAll(".semi-tabs-bar > .semi-tabs-tab");
      for (var j = 0; j < tabs.length; j++) {
        douyinSetMarker(
          tabs[j],
          DY_AI_ATTR,
          wantAi && douyinIsAiTab(tabs[j], j === 0, tabs)
        );
        douyinSetMarker(
          tabs[j],
          DY_RELATED_ATTR,
          wantRelated && douyinIsRelatedTab(tabs[j], tabs)
        );
      }
    }
  }

  function douyinRestoreRightTabs() {
    var marked = document.querySelectorAll("[data-wb-dy-ai]");
    for (var i = 0; i < marked.length; i++) marked[i].removeAttribute(DY_AI_ATTR);
    var related = document.querySelectorAll("[data-wb-dy-related]");
    for (var j = 0; j < related.length; j++) related[j].removeAttribute(DY_RELATED_ATTR);
  }

  function douyinRightMixNodeRelevant(node) {
    if (!node || node.nodeType !== 1) return false;
    if (node.getAttribute && node.getAttribute(DY_MIX_UI_ATTR)) return false;
    var tag = node.tagName;
    if (
      tag === "SCRIPT" ||
      tag === "STYLE" ||
      tag === "LINK" ||
      tag === "VIDEO" ||
      tag === "CANVAS" ||
      tag === "IMG" ||
      tag === "SVG"
    ) {
      return false;
    }
    if (node.matches && node.matches(DY_RIGHT_MIX_NODE_SEL)) return true;
    return !!(
      node.firstElementChild &&
      node.querySelector &&
      node.querySelector(DY_RIGHT_MIX_NODE_SEL)
    );
  }

  // 右侧面板标签与合集工具条共用的变更判定：单次遍历同时覆盖两类目标，
  // 新增节点只做一次合并选择器查询。
  function douyinRightMixMutationsRelevant(records) {
    if (!records || !records.length) return false;
    for (var i = 0; i < records.length; i++) {
      var rec = records[i];
      if (!rec || (rec.type && rec.type !== "childList")) continue;
      var t = rec.target;
      var tel = t && t.nodeType === 1 ? t : t && t.parentElement;
      if (tel && tel.closest && tel.closest(DY_RIGHT_MIX_NODE_SEL)) return true;
      var lists = [rec.addedNodes, rec.removedNodes];
      for (var l = 0; l < lists.length; l++) {
        var nodes = lists[l];
        for (var k = 0; nodes && k < nodes.length; k++) {
          if (douyinRightMixNodeRelevant(nodes[k])) return true;
        }
      }
    }
    return false;
  }

  function douyinFindTopBar() {
    var now = Date.now();
    if (
      douyinTopBarCacheEl &&
      douyinTopBarCacheEl.isConnected &&
      now - douyinTopBarCacheAt < 10000
    ) {
      return douyinTopBarCacheEl;
    }
    var search = document.querySelector('[data-e2e="searchbar-input"]');
    if (!search) {
      douyinTopBarCacheEl = null;
      return null;
    }
    var n = search;
    for (var i = 0; i < 8 && n; i++, n = n.parentElement) {
      if (
        !n.querySelector(
          '[data-e2e="notice-entry"],[data-e2e="im-entry"],[data-e2e="something-button"]'
        )
      ) {
        continue;
      }
      var r = n.getBoundingClientRect();
      if (r.height > 0 && r.height <= 100 && r.width >= 400) {
        douyinTopBarCacheEl = n;
        douyinTopBarCacheAt = now;
        return n;
      }
    }
    douyinTopBarCacheEl = null;
    return null;
  }

  function douyinMarkTopPromo() {
    var topbar = douyinFindTopBar();
    if (!topbar) {
      var btns = document.querySelectorAll('[data-e2e="something-button"]');
      for (var i = 0; i < btns.length; i++) {
        if (btns[i].getAttribute(DY_PROMO_ATTR) === "1") continue;
        if (douyinTextMatches(btns[i], DY_TOP_PROMO_TEXTS, 4)) {
          btns[i].setAttribute(DY_PROMO_ATTR, "1");
        }
      }
      return;
    }
    // 按文本节点定位推广文案，避免每次刷新都对顶栏所有 div/a/button 读整棵子树 textContent。
    var walker;
    try {
      walker = (topbar.ownerDocument || document).createTreeWalker(topbar, 4, null, false);
    } catch (e) {
      return;
    }
    var seenEls = [];
    var visits = 0;
    var node = walker.nextNode();
    while (node && visits < 4000) {
      visits++;
      var raw = String(node.nodeValue || "").replace(/\s+/g, "");
      if (!raw || raw.length > 12) {
        node = walker.nextNode();
        continue;
      }
      var hitLabel = false;
      for (var t = 0; t < DY_TOP_PROMO_TEXTS.length; t++) {
        if (raw.indexOf(DY_TOP_PROMO_TEXTS[t]) >= 0) {
          hitLabel = true;
          break;
        }
      }
      if (!hitLabel) {
        node = walker.nextNode();
        continue;
      }
      var el = node.parentElement;
      if (
        el &&
        el !== topbar &&
        seenEls.indexOf(el) < 0 &&
        !(el.closest && el.closest("[" + DY_PROMO_ATTR + '="1"]')) &&
        douyinTextMatches(el, DY_TOP_PROMO_TEXTS, 4)
      ) {
        seenEls.push(el);
        var target = el;
        var p = el;
        for (var d = 0; d < 5 && p && p !== topbar; d++) {
          var parent = p.parentElement;
          if (!parent || parent === topbar) break;
          var pr = parent.getBoundingClientRect();
          if (pr.width > 120 || pr.height > 64) break;
          if (!douyinTextMatches(parent, DY_TOP_PROMO_TEXTS, 4)) break;
          target = parent;
          p = parent;
        }
        target.setAttribute(DY_PROMO_ATTR, "1");
      }
      node = walker.nextNode();
    }
  }

  function douyinMarkPromo() {
    if (!document.body) return;
    douyinMarkTopPromo();
    var nav = document.querySelector('[data-e2e="douyin-navigation"]');
    if (!nav) return;
    // 按文本节点定位导航推广入口：整栏隐藏时也维持原有标记行为，但不再对所有
    // div/a/button 读整棵子树 textContent。
    var walker;
    try {
      walker = (nav.ownerDocument || document).createTreeWalker(nav, 4, null, false);
    } catch (e) {
      return;
    }
    var seenEls = [];
    var visits = 0;
    var node = walker.nextNode();
    while (node && visits < 4000) {
      visits++;
      var raw = String(node.nodeValue || "").replace(/\s+/g, "");
      if (!raw || raw.length > 16) {
        node = walker.nextNode();
        continue;
      }
      var hitLabel = false;
      for (var t = 0; t < DY_NAV_PROMO_TEXTS.length; t++) {
        if (raw.indexOf(DY_NAV_PROMO_TEXTS[t]) >= 0) {
          hitLabel = true;
          break;
        }
      }
      if (!hitLabel) {
        node = walker.nextNode();
        continue;
      }
      var el = node.parentElement;
      if (
        el &&
        el !== nav &&
        seenEls.indexOf(el) < 0 &&
        !(el.closest && el.closest("[" + DY_PROMO_ATTR + '="1"]')) &&
        douyinTextMatches(el, DY_NAV_PROMO_TEXTS, 8)
      ) {
        seenEls.push(el);
        var target = el;
        var p = el;
        for (var d = 0; d < 6 && p; d++, p = p.parentElement) {
          if (getComputedStyle(p).position === "fixed") {
            target = p;
            break;
          }
        }
        target.setAttribute(DY_PROMO_ATTR, "1");
      }
      node = walker.nextNode();
    }
  }

  function douyinRestorePromo() {
    var marked = document.querySelectorAll("[data-wb-dy-promo]");
    for (var i = 0; i < marked.length; i++) marked[i].removeAttribute(DY_PROMO_ATTR);
  }

  /* ---------------- 顶栏左侧快捷入口：推荐 / 关注 / 我的 ---------------- */
  // 左侧整栏隐藏后，顶栏左上角会空出一块。这里补一组等价入口：链接直接取
  // 左侧导航里对应的原生链接（保留站点 query 参数），取不到时回退固定路径；
  // 高亮只按当前路径判断，「推荐」是默认态（非关注 / 非我的即推荐）。
  function douyinQuickNavWanted() {
    var m = (config && config.modules && config.modules.douyinWide) || DY_DEFAULTS;
    return m.hideSideNav !== false;
  }

  function douyinQuickNavHref(item) {
    var nav = document.querySelector('[data-e2e="douyin-navigation"]');
    if (nav) {
      var anchor = nav.querySelector("." + item.tab + " a[href]");
      var href = anchor && anchor.getAttribute("href");
      if (href) return href;
    }
    return item.path;
  }

  function douyinQuickNavActive(key) {
    var path = String(location.pathname || "/");
    if (key === "follow") return path.indexOf("/follow") === 0;
    if (key === "user_self") return path.indexOf("/user/self") === 0;
    return path.indexOf("/follow") !== 0 && path.indexOf("/user/self") !== 0;
  }

  function douyinSetQuickNavActive(key) {
    var wrap = document.getElementById(DY_QUICK_NAV_ID);
    if (!wrap) return;
    var links = wrap.getElementsByTagName("a");
    for (var i = 0; i < links.length; i++) {
      if (links[i].getAttribute(DY_QUICK_KEY_ATTR) === key) {
        links[i].setAttribute(DY_QUICK_ON_ATTR, "1");
      } else {
        links[i].removeAttribute(DY_QUICK_ON_ATTR);
      }
    }
  }

  function douyinBuildQuickNav() {
    var wrap = document.createElement("div");
    wrap.id = DY_QUICK_NAV_ID;
    for (var i = 0; i < DY_QUICK_LINKS.length; i++) {
      var item = DY_QUICK_LINKS[i];
      var link = document.createElement("a");
      link.setAttribute(DY_QUICK_KEY_ATTR, item.key);
      link.setAttribute("href", douyinQuickNavHref(item));
      link.textContent = item.label;
      if (douyinQuickNavActive(item.key)) link.setAttribute(DY_QUICK_ON_ATTR, "1");
      wrap.appendChild(link);
    }
    wrap.addEventListener("click", function (e) {
      var target = e.target;
      var link = target && target.closest ? target.closest("a[" + DY_QUICK_KEY_ATTR + "]") : null;
      if (link) douyinSetQuickNavActive(link.getAttribute(DY_QUICK_KEY_ATTR));
    });
    return wrap;
  }

  function douyinRemoveQuickNav() {
    var el = document.getElementById(DY_QUICK_NAV_ID);
    if (el && el.parentNode) el.parentNode.removeChild(el);
    douyinQuickNavSyncedPath = "";
    douyinQuickNavSyncedStable = false;
  }

  function douyinSyncQuickNav() {
    if (!document.body) return;
    if (!douyinQuickNavWanted()) {
      douyinRemoveQuickNav();
      return;
    }
    var header = document.getElementById("douyin-header");
    if (!header) return;
    var wrap = document.getElementById(DY_QUICK_NAV_ID);
    var path = String(location.pathname || "/");
    var built = false;
    if (!wrap) {
      wrap = douyinBuildQuickNav();
      header.appendChild(wrap);
      built = true;
      douyinQuickNavSyncedPath = "";
    } else if (wrap.parentNode !== header) {
      header.appendChild(wrap);
      douyinQuickNavSyncedPath = "";
    } else if (douyinQuickNavSyncedPath === path && douyinQuickNavSyncedStable) {
      return;
    }
    var key = null;
    for (var i = 0; i < DY_QUICK_LINKS.length; i++) {
      if (douyinQuickNavActive(DY_QUICK_LINKS[i].key)) {
        key = DY_QUICK_LINKS[i].key;
        break;
      }
    }
    if (key) douyinSetQuickNavActive(key);
    if (!built) {
      // 链接地址来自站点左侧导航；只有导航确实存在时才记为可跳过同步，
      // 否则下次刷新继续尝试取原生链接（保留站点 query 参数）。
      var links = wrap.getElementsByTagName("a");
      for (var j = 0; j < links.length; j++) {
        for (var k = 0; k < DY_QUICK_LINKS.length; k++) {
          if (DY_QUICK_LINKS[k].key !== links[j].getAttribute(DY_QUICK_KEY_ATTR)) continue;
          var href = douyinQuickNavHref(DY_QUICK_LINKS[k]);
          if (links[j].getAttribute("href") !== href) links[j].setAttribute("href", href);
        }
      }
    }
    douyinQuickNavSyncedPath = path;
    douyinQuickNavSyncedStable = !!document.querySelector('[data-e2e="douyin-navigation"]');
  }

  function applyDouyinWide() {
    if (!isDouyinHost()) return;
    var m = (config && config.modules && config.modules.douyinWide) || DY_DEFAULTS;
    var css = douyinWideCss(m);
    if (css) setPageStyle(DY_WIDE_STYLE_ID, css);
    else removePageStyle(DY_WIDE_STYLE_ID);
    if (!douyinRuntimeReady) return;
    douyinApplyRuntimeDom();
  }

  function douyinApplyRuntimeDom() {
    var m = (config && config.modules && config.modules.douyinWide) || DY_DEFAULTS;
    if (m.hidePromo === false) douyinRestorePromo();
    else douyinMarkPromo();
    if (douyinRightTabsWanted()) douyinMarkRightTabs();
    else douyinRestoreRightTabs();
    if (douyinMixWanted()) douyinSyncMixTools();
    else douyinRemoveMixTools();
    douyinSyncQuickNav();
  }

  function douyinPromoMutationsRelevant(records) {
    return mutationRelevant(records, {
      ignoreTargetSel:
        '[data-e2e="comment-list"],[data-e2e="related-video"],[data-e2e="video-detail"],' +
        '[data-e2e="player-container"],footer',
      ignoreNodeSel: "script,style,link,video,canvas,img,svg"
    });
  }

  function douyinMutationsRelevant(records) {
    return (
      douyinPromoMutationsRelevant(records) ||
      douyinRightMixMutationsRelevant(records)
    );
  }

  function douyinIsVideoContext() {
    try {
      var path = String(location.pathname || "");
      if (path.indexOf("/video/") >= 0) return true;
      var search = String(location.search || "");
      if (/[?&](?:modal_id|aweme_id)=/.test(search)) return true;
    } catch (e) {
      /* 忽略地址读取异常 */
    }
    if (!document.body) return false;
    return !!document.querySelector(
      '[data-e2e="video-detail"],[data-e2e="aweme-mix"],#videoSideCard,[data-e2e="related-video"]'
    );
  }

  var douyinRefreshScheduled = wbThrottle(function () {
    if (!douyinRuntimeReady) return;
    wbSafeRun("douyinWide", function () {
      var videoCtx = douyinIsVideoContext();
      if (douyinPromoWanted()) douyinMarkPromo();
      if (videoCtx) {
        if (douyinRightTabsWanted()) douyinMarkRightTabs();
        if (douyinMixWanted()) douyinSyncMixTools();
      } else if (douyinMixWanted() && document.getElementById(DY_MIX_TOOLBAR_ID)) {
        // 离开视频页后清掉残留工具条（走 sync 的延迟移除逻辑）
        douyinSyncMixTools();
      }
      douyinSyncQuickNav();
    });
  }, 400);

  function douyinOnDocClick(e) {
    var target = e && e.target;
    if (!target || !target.closest) return;
    if (!target.closest(".semi-tabs-bar > .semi-tabs-tab")) return;
    if (douyinMixWanted()) douyinRefreshScheduled();
  }

  function douyinOnGlobalKey(e) {
    if (!e || e.key !== "/" || e.ctrlKey || e.metaKey || e.altKey) return;
    var target = e.target;
    if (
      target &&
      (target.tagName === "INPUT" ||
        target.tagName === "TEXTAREA" ||
        target.isContentEditable)
    ) {
      return;
    }
    var input = document.getElementById(DY_MIX_SEARCH_ID);
    if (!input) return;
    e.preventDefault();
    e.stopPropagation();
    try {
      input.focus({ preventScroll: true });
    } catch (err) {
      try {
        input.focus();
      } catch (err2) {
        /* 忽略焦点异常 */
      }
    }
    if (input.select) input.select();
  }

  function douyinActivateRuntime() {
    if (!isDouyinHost()) return;
    douyinRuntimeReady = true;
    if (douyinReadyTimer) {
      clearTimeout(douyinReadyTimer);
      douyinReadyTimer = null;
    }
    if (douyinReadyOnLoad) {
      window.removeEventListener("load", douyinReadyOnLoad);
      douyinReadyOnLoad = null;
    }
    if (douyinReadyAfterDcl) {
      document.removeEventListener("DOMContentLoaded", douyinReadyAfterDcl);
      douyinReadyAfterDcl = null;
    }
    applyDouyinWide();
  }

  function douyinOnFullscreenChange() {
    wbSafeRun("douyinWide", function () {
      if (douyinRuntimeReady && douyinMixWanted()) douyinSyncMixTools();
    });
  }

  function douyinCollectDiag() {
    var ctx = douyinFindMixContext();
    var bar = document.getElementById(DY_MIX_TOOLBAR_ID);
    var roots = document.querySelectorAll('[data-e2e="aweme-mix"]');
    var visibleRoots = 0;
    for (var i = 0; i < roots.length; i++) {
      if (douyinIsVisible(roots[i])) visibleRoots++;
    }
    var rect = bar ? bar.getBoundingClientRect() : null;
    var input = document.getElementById(DY_MIX_SEARCH_ID);
    var count = document.getElementById(DY_MIX_COUNT_ID);
    var fs = douyinFullscreenElement();
    return {
      time: new Date().toISOString(),
      url: location.href,
      viewport: {
        innerWidth: window.innerWidth || 0,
        innerHeight: window.innerHeight || 0,
        devicePixelRatio: window.devicePixelRatio || 1
      },
      runtimeReady: douyinRuntimeReady,
      fullscreen: fs ? fs.tagName : null,
      videoClean: douyinVideoCleanWanted(),
      mixTools: douyinMixWanted(),
      prefetchMix: douyinPrefetchWanted(),
      mix: ctx
        ? {
            key: douyinMixKey(ctx),
            items: ctx.items.length,
            totalHint: douyinMixTotalHint(ctx),
            mount: {
              tag: ctx.mount.tagName,
              id: ctx.mount.id || "",
              className: String(ctx.mount.className || "").slice(0, 80)
            },
            list: {
              tag: ctx.listEl ? ctx.listEl.tagName : "",
              id: ctx.listEl ? ctx.listEl.id || "" : "",
              className: ctx.listEl ? String(ctx.listEl.className || "").slice(0, 80) : ""
            },
            hasLoadMore: !!douyinFindMixLoadMoreButton(ctx),
            currentItemFound: !!douyinFindCurrentMixItem(ctx)
          }
        : null,
      roots: { total: roots.length, visible: visibleRoots },
      toolbar: bar
        ? {
            parent: bar.parentElement
              ? bar.parentElement.tagName + (bar.parentElement.id ? "#" + bar.parentElement.id : "")
              : "",
            display: getComputedStyle(bar).display,
            position: getComputedStyle(bar).position,
            compact: bar.getAttribute(DY_MIX_COMPACT_ATTR) === "1",
            loading: bar.getAttribute(DY_MIX_LOADING_ATTR) === "1",
            rect: rect
              ? {
                  x: Math.round(rect.x),
                  y: Math.round(rect.y),
                  w: Math.round(rect.width),
                  h: Math.round(rect.height)
                }
              : null
          }
        : null,
      loader: douyinMixLoader
        ? {
            mode: douyinMixLoader.mode,
            key: douyinMixLoader.key,
            lastCount: douyinMixLoader.lastCount,
            sawButton: !!douyinMixLoader.sawButton,
            ctxMiss: douyinMixLoader.ctxMiss || 0
          }
        : null,
      api: {
        status: douyinMixApiStatus,
        forKey: douyinMixApiFor,
        total: douyinMixApiCatalog ? douyinMixApiCatalog.total : 0,
        bridge: douyinMixApiBridgeMode,
        attempts: douyinMixApiAttempts,
        error: douyinMixApiLastError
      },
      prefetchKey: douyinMixPrefetchKey,
      prefetchDoneKey: douyinMixPrefetchDoneKey,
      prefetchDoneCount: douyinMixPrefetchDoneCount,
      positionedKey: douyinMixPositionedKey,
      hidePending: !!douyinMixHideTimer,
      inputValue: input ? input.value : null,
      countText: count ? count.textContent : null
    };
  }

  function douyinLogDiag() {
    var snap = {
      base: typeof wbCollectDiagnostic === "function" ? wbCollectDiagnostic() : null,
      douyin: douyinCollectDiag()
    };
    var txt = JSON.stringify(snap, null, 1);
    try {
      console.log("[网页助手][抖音合集诊断]\n" + txt);
    } catch (e) {
      /* 忽略输出异常 */
    }
    var fallback = function () {
      try {
        var ta = document.createElement("textarea");
        ta.value = txt;
        ta.setAttribute("readonly", "");
        ta.style.position = "fixed";
        ta.style.left = "-9999px";
        ta.style.top = "0";
        (document.body || document.documentElement).appendChild(ta);
        ta.select();
        try {
          document.execCommand("copy");
        } catch (e3) {
          /* 忽略兜底复制异常 */
        }
        if (ta.parentNode) ta.parentNode.removeChild(ta);
      } catch (e2) {
        /* 忽略兜底复制异常 */
      }
    };
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        var p = navigator.clipboard.writeText(txt);
        if (p && p.catch) p.catch(fallback);
      } else {
        fallback();
      }
    } catch (e2) {
      fallback();
    }
    douyinShowDiagOverlay(txt);
    return snap;
  }

  function douyinShowDiagOverlay(txt) {
    try {
      var old = document.getElementById("wb-dy-diag-overlay");
      if (old && old.parentNode) old.parentNode.removeChild(old);
      var box = document.createElement("div");
      box.id = "wb-dy-diag-overlay";
      box.style.cssText =
        "position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);z-index:2147483600;" +
        "width:min(720px,92vw);max-height:80vh;display:flex;flex-direction:column;gap:8px;" +
        "padding:12px;border-radius:12px;background:#1f2129;color:#fff;" +
        "box-shadow:0 12px 40px rgba(0,0,0,.5),0 0 0 1px rgba(255,255,255,.12);" +
        "font:12px/1.5 system-ui,sans-serif;box-sizing:border-box;";
      var head = document.createElement("div");
      head.style.cssText = "display:flex;align-items:center;gap:8px;flex:none;";
      var title = document.createElement("div");
      title.textContent = "抖音合集诊断快照（请复制后发回）";
      title.style.cssText = "flex:1 1 auto;font-weight:600;font-size:13px;";
      var copyBtn = document.createElement("button");
      copyBtn.type = "button";
      copyBtn.textContent = "全选并复制";
      copyBtn.style.cssText =
        "height:28px;padding:0 10px;border:0;border-radius:6px;background:#fe2c55;" +
        "color:#fff;font-size:12px;cursor:pointer;";
      var closeBtn = document.createElement("button");
      closeBtn.type = "button";
      closeBtn.textContent = "关闭";
      closeBtn.style.cssText =
        "height:28px;padding:0 10px;border:1px solid rgba(255,255,255,.2);" +
        "border-radius:6px;background:transparent;color:#fff;font-size:12px;cursor:pointer;";
      head.appendChild(title);
      head.appendChild(copyBtn);
      head.appendChild(closeBtn);
      var ta = document.createElement("textarea");
      ta.readOnly = true;
      ta.value = txt;
      ta.style.cssText =
        "flex:1 1 auto;min-height:220px;width:100%;box-sizing:border-box;resize:none;" +
        "padding:8px;border-radius:8px;border:1px solid rgba(255,255,255,.14);" +
        "background:#12131a;color:#e6e6ef;font:11px/1.45 Consolas,Menlo,monospace;outline:none;";
      var tip = document.createElement("div");
      tip.textContent =
        "点击「全选并复制」，或在文本框内按 Ctrl+A → Ctrl+C，然后粘贴到对话中。";
      tip.style.cssText = "flex:none;color:rgba(255,255,255,.6);font-size:11px;";
      box.appendChild(head);
      box.appendChild(ta);
      box.appendChild(tip);
      copyBtn.addEventListener("click", function () {
        try {
          ta.focus();
          ta.select();
        } catch (e) {
          /* 忽略选中异常 */
        }
        try {
          document.execCommand("copy");
        } catch (e2) {
          /* 忽略复制异常 */
        }
        copyBtn.textContent = "已复制";
        setTimeout(function () {
          copyBtn.textContent = "全选并复制";
        }, 1500);
      });
      closeBtn.addEventListener("click", function () {
        if (box.parentNode) box.parentNode.removeChild(box);
      });
      (document.body || document.documentElement).appendChild(box);
      try {
        ta.focus();
        ta.select();
      } catch (e3) {
        /* 忽略聚焦异常 */
      }
    } catch (e) {
      /* 忽略悬浮诊断层异常 */
    }
  }

  function douyinPublishDiag(on) {
    try {
      if (typeof unsafeWindow !== "undefined" && unsafeWindow) {
        if (on) {
          unsafeWindow.__wbDyDiag = function () {
            return douyinCollectDiag();
          };
        } else if (unsafeWindow.__wbDyDiag) {
          delete unsafeWindow.__wbDyDiag;
        }
      }
    } catch (e) {
      /* 忽略页面世界挂载异常 */
    }
  }

  function activateDouyinWide() {
    if (!isDouyinHost()) return null;
    applyDouyinWide();
    douyinPublishDiag(true);
    try {
      if (typeof GM_registerMenuCommand === "function") {
        GM_registerMenuCommand("📋 输出抖音合集诊断快照（复制到剪贴板）", function () {
          douyinLogDiag();
        });
      }
    } catch (e) {
      /* 忽略菜单注册异常 */
    }
    var offMutation = onBodyMutation(function () {
      if (douyinPromoWanted() || douyinRightTabsWanted() || douyinMixWanted()) {
        douyinRefreshScheduled();
      }
    }, douyinMutationsRelevant);
    document.addEventListener("click", douyinOnDocClick, true);
    document.addEventListener("scroll", douyinScheduleMixBarSync, true);
    document.addEventListener("wheel", douyinScheduleMixBarSync, true);
    document.addEventListener("keydown", douyinOnGlobalKey, true);
    document.addEventListener("fullscreenchange", douyinOnFullscreenChange);
    document.addEventListener("webkitfullscreenchange", douyinOnFullscreenChange);
    window.addEventListener("resize", douyinScheduleMixBarSync);
    var armReady = function () {
      if (douyinRuntimeReady) return;
      if (document.readyState === "complete") {
        douyinReadyTimer = setTimeout(function () {
          wbSafeRun("douyinWide", douyinActivateRuntime);
        }, 0);
        return;
      }
      douyinReadyOnLoad = function () {
        douyinReadyOnLoad = null;
        if (douyinReadyTimer) clearTimeout(douyinReadyTimer);
        douyinReadyTimer = setTimeout(function () {
          wbSafeRun("douyinWide", douyinActivateRuntime);
        }, 120);
      };
      window.addEventListener("load", douyinReadyOnLoad);
      douyinReadyTimer = setTimeout(function () {
        wbSafeRun("douyinWide", douyinActivateRuntime);
      }, 1800);
    };
    if (document.readyState === "loading") {
      douyinReadyAfterDcl = function () {
        douyinReadyAfterDcl = null;
        armReady();
      };
      document.addEventListener("DOMContentLoaded", douyinReadyAfterDcl, { once: true });
    } else {
      armReady();
    }
    return function () {
      offMutation();
      document.removeEventListener("click", douyinOnDocClick, true);
      document.removeEventListener("scroll", douyinScheduleMixBarSync, true);
      document.removeEventListener("wheel", douyinScheduleMixBarSync, true);
      document.removeEventListener("keydown", douyinOnGlobalKey, true);
      document.removeEventListener("fullscreenchange", douyinOnFullscreenChange);
      document.removeEventListener("webkitfullscreenchange", douyinOnFullscreenChange);
      window.removeEventListener("resize", douyinScheduleMixBarSync);
      douyinRefreshScheduled.cancel();
      if (douyinReadyTimer) {
        clearTimeout(douyinReadyTimer);
        douyinReadyTimer = null;
      }
      if (douyinReadyOnLoad) {
        window.removeEventListener("load", douyinReadyOnLoad);
        douyinReadyOnLoad = null;
      }
      if (douyinReadyAfterDcl) {
        document.removeEventListener("DOMContentLoaded", douyinReadyAfterDcl);
        douyinReadyAfterDcl = null;
      }
      douyinRuntimeReady = false;
      douyinPublishDiag(false);
      wbSafeRun("douyinWide", douyinRestorePromo);
      wbSafeRun("douyinWide", douyinRestoreRightTabs);
      wbSafeRun("douyinWide", douyinRemoveMixTools);
      douyinRemoveQuickNav();
      douyinTopBarCacheEl = null;
      douyinTopBarCacheAt = 0;
      removePageStyle(DY_WIDE_STYLE_ID);
    };
  }

  defineModule({
    id: "douyinWide",
    label: "抖音优化（精简左侧入口 / 视频页清爽）",
    icon: "🎵",
    hosts: ["douyin.com"],
    defaults: DY_DEFAULTS,
    settings: DY_SETTINGS,
    actions: [
      {
        id: "diag",
        label: "输出抖音合集诊断快照（Console + 剪贴板）",
        run: function () {
          douyinLogDiag();
        }
      }
    ],
    migrate: function (m, ctx) {
      var legacy = ctx.legacyModules && ctx.legacyModules.douyinNavHide;
      if (!legacy || typeof legacy !== "object") return m;
      if (m.enabled === undefined) {
        var on = parseBoolCompat(legacy.enabled);
        if (on === false) m.enabled = false;
      }
      if (m.excludePaths === undefined && Array.isArray(legacy.excludePaths)) {
        m.excludePaths = legacy.excludePaths.slice();
      }
      return m;
    },
    activate: activateDouyinWide,
    refresh: function () {
      applyDouyinWide();
    }
  });

  /* ---------------- document-start 早期预注入 ---------------- */
  // 早期配置读取与 defineModule 共用同一份默认值 / 设置元数据。
  bootEarlyPageStyle("douyinWide", {
    styleId: DY_WIDE_STYLE_ID,
    defaults: DY_DEFAULTS,
    settings: DY_SETTINGS,
    css: douyinWideCss,
    hostOk: isDouyinHost
  });
