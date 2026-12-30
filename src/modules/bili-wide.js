  /* ==========================================================
   * 十八、B站视频页优化（配置命名空间 modules.biliWide）
   * ----------------------------------------------------------
   * B 站视频页（/video/）的右侧栏依次是 UP 主信息（up-panel-container）、
   * 弹幕列表（video-pod-above-modules）与视频选集 / 推荐（rcmd-tab）。
   *
   * 布局约定：
   *   - 默认仅显示视频，隐藏顶部标题 / UP 主行，并把播放器放大到铺满
   *     首屏可用高度（下方工具栏 / 简介 / 评论等保留在页面中，滚动可见）；
   *     关闭 videoOnly 后恢复「标题 + UP 主」72px 顶部区，UP 主卡片 64px
   *     并隐藏简介；
   *   - 播放器纯 16:9，隐藏底部观看人数 / 弹幕输入工具栏；
   *   - UP 主信息绝对定位在标题行右侧，节点本身不移动；
   *   - 视频始终独立居中；存在合集时默认不展开侧栏，只在右侧提供轻量「选集」入口；
   *   - 手动点击「选集」后，原生 .rcmd-tab 切换为贴视口右缘的浮层抽屉
   *     （280~320px，与右缘间距 10px），不参与布局，不影响视频尺寸与位置；
   *   - 抽屉顶边与播放器对齐、高度随内容自适应；长列表内部滚动；
   *   - 抽屉底栏吸底显示播放进度与「接下来播放」，短合集由底栏收束卡片；
   *   - 没有合集时不显示面板与「选集」入口，右侧内容全部隐藏。
   *
   * 合集面板不搬动站点节点（避免 SPA 重渲染出第二份合集）：只对重复的
   * 直接子合集打标隐藏；面板内部只用一层滚动条、标题吸顶、条目紧凑，
   * 展开时把当前集滚到可视区域中间。
   * ========================================================== */
  var BILI_WIDE_STYLE_ID = "wb-bili-wide-style";
  var BILI_WIDE_UI_ID = "wb-bili-ui";
  var BILI_WIDE_TOGGLE_ID = "wb-bili-drawer-toggle";
  var BILI_WIDE_CLOSE_ID = "wb-bili-drawer-close";
  var BILI_WIDE_HAS_ATTR = "data-wb-bili-has";
  var BILI_WIDE_OPEN_ATTR = "data-wb-bili-drawer";
  var BILI_WIDE_DUP_ATTR = "data-wb-bili-dup";
  var BILI_WIDE_HEADER_ATTR = "data-wb-bili-header";
  // 右侧栏 UP 主面板宽度与贴边间距：标题行按两者之和留白，才能与视频区同宽
  var BILI_WIDE_UP_WIDTH = 350;
  var BILI_WIDE_UP_GAP = 10;
  var BILI_WIDE_TITLE_PAD = BILI_WIDE_UP_WIDTH + 2 * BILI_WIDE_UP_GAP;
  var BILI_WIDE_ASPECT = "16/9";
  var BILI_WIDE_ASPECT_FACTOR = 16 / 9;
  var BILI_WIDE_VH_COEF = (100 * BILI_WIDE_ASPECT_FACTOR).toFixed(2);
  var BILI_WIDE_CLEAN_RESERVE = 190;
  var BILI_WIDE_CINEMA_RESERVE = 70;
  var BILI_WIDE_CLEAN_MAX = 1800;
  var BILI_WIDE_CINEMA_MAX = 1920;
  var BILI_WIDE_CLEAN_VW = 78;
  var BILI_WIDE_CINEMA_VW = 88;
  // 仅视频模式首帧兜底：标题 / UP 主隐藏后顶部只剩导航栏（约 64px），
  // 播放器按视口可用高度铺满首屏，DOM 就绪后由 applyBiliWideLayout 按实测位置修正
  var BILI_WIDE_ONLY_RESERVE = 64;
  // 合集抽屉贴视口右缘：宽度 280~320px，默认收起，不参与视频布局，
  // 视频始终独立居中；手动点击「选集」时才以浮层展开
  var BILI_WIDE_DRAWER_MIN_W = 280;
  var BILI_WIDE_DRAWER_MAX_W = 320;
  var BILI_WIDE_DRAWER_RIGHT = 10;
  var BILI_WIDE_COLLECTION_SEL =
    ".video-pod,.video-sections,.video-episode-info";
  var BILI_WIDE_PANEL_SEL =
    ":is(.rcmd-tab,.video-pod,.video-sections,.video-episode-info)";
  var BILI_WIDE_LAYOUT_VARS = [
    "--wb-bili-w",
    "--wb-bili-panel-top",
    "--wb-bili-panel-max-h",
    "--wb-bili-panel-w",
    "--wb-bili-panel-right",
    "--wb-bili-toggle-top",
    "--wb-bili-close-left"
  ];
  var BILI_WIDE_DEFAULTS = { layoutMode: "clean", videoOnly: true, videoWidth: 0 };
  var BILI_WIDE_SETTINGS = [
    {
      key: "layoutMode",
      label: "视频页布局模式：",
      type: "select",
      options: [
        { value: "clean", label: "清爽首屏（不自动滚动）" },
        { value: "cinema", label: "影院模式（自动滚动到播放器）" }
      ],
      hint: "清爽模式不自动滚动；影院模式自动滚到播放器"
    },
    {
      key: "videoOnly",
      label: "仅显示视频（默认隐藏标题与 UP 主，放大播放器铺满首屏）",
      type: "boolean",
      hint: "关闭后按当前布局模式恢复标题与 UP 主区域；下方工具栏 / 简介 / 评论始终保留，滚动即可查看"
    },
    {
      key: "videoWidth",
      label: "视频宽度 (px，0=自适应)：",
      min: 0,
      max: 2000,
      step: 10,
      hint: "0 = 按视口宽高自适应（仅视频模式铺满首屏可用空间）"
    }
  ];
  var biliWideDrawerOpen = false;
  var biliWidePanelDirty = true;
  var biliWidePanelScrollbarW = 0;
  var biliWidePanelEl = null;
  var biliWidePlayerWrapEl = null;
  var biliWideAppliedVars = Object.create(null);
  var biliWideCssCacheKey = null;
  var biliWideCssCache = "";

  function isBiliWideHost() {
    return location.hostname === "www.bilibili.com";
  }

  function isBiliWidePath() {
    return location.pathname.indexOf("/video/") === 0;
  }

  function biliWideMode(m) {
    return m && m.layoutMode === "cinema" ? "cinema" : "clean";
  }

  function biliWideVideoOnly(m) {
    return !m || m.videoOnly !== false;
  }

  function biliWideCurrentConfig() {
    return (config && config.modules && config.modules.biliWide) || BILI_WIDE_DEFAULTS;
  }

  function biliWideAdaptiveExpr(mode, unit, videoOnly) {
    var vw, reserve, maxW;
    if (videoOnly) {
      // 仅视频模式：不再受 78vw / 最大宽度限制，按视口可用高度铺满首屏
      vw = 100;
      reserve = mode === "cinema" ? 0 : BILI_WIDE_ONLY_RESERVE;
      maxW = 0;
    } else {
      vw = mode === "cinema" ? BILI_WIDE_CINEMA_VW : BILI_WIDE_CLEAN_VW;
      reserve = mode === "cinema" ? BILI_WIDE_CINEMA_RESERVE : BILI_WIDE_CLEAN_RESERVE;
      maxW = mode === "cinema" ? BILI_WIDE_CINEMA_MAX : BILI_WIDE_CLEAN_MAX;
    }
    var height = reserve > 0 ?
      "calc(" + BILI_WIDE_VH_COEF + unit + " - " +
        (reserve * BILI_WIDE_ASPECT_FACTOR).toFixed(1) + "px)" :
      "calc(" + BILI_WIDE_VH_COEF + unit + ")";
    return "max(560px,min(" + vw + "vw," + height +
      (maxW > 0 ? "," + maxW + "px" : "") + "))";
  }

  function biliWideCss(m) {
    var mode = biliWideMode(m);
    var videoOnly = biliWideVideoOnly(m);
    var w = parseFloat(m && m.videoWidth);
    var open = "html[" + BILI_WIDE_OPEN_ATTR + "=\"1\"]";
    var inner = ".video-container-v1 .right-container .right-container-inner";
    var panel = open + " " + inner + " > " + BILI_WIDE_PANEL_SEL;
    var rules = [
      // 顶栏内容被其它样式隐藏时，原生顶栏容器仍以 64px 占位；折叠空占位，
      // 标题 / UP 主行直接贴近页面顶部，让出的纵向空间全部留给播放器
      "html[" + BILI_WIDE_HEADER_ATTR + "=\"empty\"] #biliMainHeader{display:none!important;}",
      // 右侧栏其余内容不参与布局：UP 主信息保留在标题行原位
      inner + " > :not(.up-panel-container){display:none!important;}",
      // UP 主区块内部同样只保留 up-info-container：隐藏「创作团队」折叠面板
      // 与弹窗挂载点，避免它们在绝对定位容器里展开后盖住播放器
      inner + " > .up-panel-container > :not(.up-info-container){display:none!important;}",
      ".video-container-v1 .members-info-container,.video-container-v1 .members-info-v1{" +
        "display:none!important;}",
      inner + "{padding-bottom:0!important;position:static!important;overflow:visible!important;}",
      ".video-container-v1{position:relative!important;}",
      ".video-container-v1 .right-container{position:absolute!important;top:0!important;right:0!important;" +
        "width:" + BILI_WIDE_UP_WIDTH + "px!important;margin-left:0!important;z-index:3!important;}",
      ".video-container-v1 #viewbox_report{padding-right:" + BILI_WIDE_TITLE_PAD + "px!important;}",
      // 标题 / UP 主区：比原生紧凑，但保留 72px 的呼吸感
      ".video-container-v1 #viewbox_report{height:72px!important;min-height:72px!important;" +
        "padding-top:0!important;padding-bottom:0!important;box-sizing:border-box!important;" +
        "display:flex!important;flex-direction:column!important;justify-content:center!important;}",
      ".video-container-v1 #viewbox_report .video-info-title{height:24px!important;min-height:24px!important;}",
      ".video-container-v1 #viewbox_report .video-info-title-inner .video-title{" +
        "font-size:18px!important;line-height:24px!important;font-weight:600!important;}",
      ".video-container-v1 #viewbox_report .show-more-btn{width:20px!important;height:20px!important;}",
      ".video-container-v1 #viewbox_report .video-info-meta{margin-top:2px!important;height:20px!important;overflow:hidden!important;}",
      ".video-container-v1 #viewbox_report .video-info-detail-list{height:20px!important;font-size:13px!important;line-height:20px!important;}",
      ".video-container-v1 #viewbox_report .video-info-detail-list .item{margin-right:10px!important;}",
      ".video-container-v1 .right-container .up-panel-container{padding-top:4px!important;box-sizing:border-box!important;}",
      ".video-container-v1 .right-container .up-info-container{height:64px!important;min-height:64px!important;" +
        "padding:2px 0!important;box-sizing:border-box!important;}",
      ".video-container-v1 .right-container .up-info-container .up-description{display:none!important;}",
      ".video-container-v1 .right-container .up-info-container .up-info--right{" +
        "margin-left:10px!important;overflow:hidden!important;}",
      ".video-container-v1 .right-container .up-info-container .up-info__detail{margin-bottom:2px!important;}",
      ".video-container-v1 .right-container .up-info-container .up-detail-top{" +
        "height:20px!important;line-height:20px!important;}",
      ".video-container-v1 .right-container .up-info-container .up-name{" +
        "font-size:14px!important;line-height:20px!important;}",
      ".video-container-v1 .right-container .up-info-container .upinfo-btn-panel{margin-top:2px!important;}",
      ".video-container-v1 .right-container .up-info-container .upinfo-btn-panel .default-btn{" +
        "height:26px!important;line-height:26px!important;font-size:12px!important;}",
      // 播放器保持原生外观，纯 16:9，隐藏底部观看 / 弹幕工具栏
      ".video-container-v1 #playerWrap{height:auto!important;}",
      ".video-container-v1 #bilibili-player{width:100%!important;height:auto!important;aspect-ratio:" +
        BILI_WIDE_ASPECT + "!important;}",
      ".video-container-v1 #bilibili-player .bpx-player-sending-area{display:none!important;}",
      // 站点重复渲染的合集节点直接隐藏
      "[" + BILI_WIDE_DUP_ATTR + "]{display:none!important;}",
      // 入口与关闭按钮贴在播放器右侧空白区
      "#wb-bili-ui{position:fixed!important;inset:0!important;pointer-events:none!important;" +
        "z-index:2147483000!important;}",
      "#wb-bili-ui button{font:inherit!important;box-sizing:border-box!important;pointer-events:auto!important;}",
      ".wb-bili-toggle{position:fixed!important;right:10px!important;" +
        "top:var(--wb-bili-toggle-top,96px)!important;height:28px!important;padding:0 10px!important;" +
        "border:1px solid var(--line_regular,rgba(0,0,0,.12))!important;border-radius:6px!important;" +
        "background:var(--bg1,#fff)!important;color:var(--text2,#61666d)!important;" +
        "box-shadow:0 2px 8px rgba(0,0,0,.06)!important;" +
        "font-size:12px!important;line-height:26px!important;white-space:nowrap!important;" +
        "cursor:pointer!important;z-index:2147483002!important;}",
      ".wb-bili-toggle:hover{color:var(--Lb5,#00aeec)!important;border-color:var(--Lb5,#00aeec)!important;}",
      ".wb-bili-toggle[hidden]{display:none!important;}",
      "html:not([" + BILI_WIDE_HAS_ATTR + "=\"1\"]) .wb-bili-toggle{display:none!important;}",
      "html[" + BILI_WIDE_HAS_ATTR + "=\"1\"] .wb-bili-toggle{display:block!important;}",
      open + " .wb-bili-toggle{display:none!important;}",
      ".wb-bili-close{position:fixed!important;left:var(--wb-bili-close-left,auto)!important;right:auto!important;" +
        "top:calc(var(--wb-bili-panel-top,96px) + 11px)!important;width:24px!important;height:24px!important;" +
        "padding:0!important;display:none!important;align-items:center!important;justify-content:center!important;" +
        "border:0!important;border-radius:6px!important;background:transparent!important;" +
        "color:var(--text3,#9499a0)!important;font-size:17px!important;line-height:1!important;" +
        "cursor:pointer!important;transition:background .15s,color .15s!important;z-index:2147483003!important;}",
      ".wb-bili-close:hover{color:var(--text1,#18191c)!important;" +
        "background:var(--graph_bg_thin,rgba(0,0,0,.06))!important;}",
      open + " .wb-bili-close{display:flex!important;}",
      // 合集抽屉：手动展开时把原生 .rcmd-tab 切换为贴视口右缘的浮层播放列表卡片
      panel + "{display:block!important;position:fixed!important;" +
        "right:var(--wb-bili-panel-right,10px)!important;left:auto!important;" +
        "top:var(--wb-bili-panel-top,96px)!important;" +
        "width:var(--wb-bili-panel-w,300px)!important;" +
        "height:auto!important;max-height:var(--wb-bili-panel-max-h,520px)!important;" +
        "box-sizing:border-box!important;margin:0!important;padding:0!important;" +
        "overflow-y:auto!important;overflow-x:hidden!important;overscroll-behavior:contain!important;" +
        "scrollbar-width:thin!important;scrollbar-color:rgba(0,0,0,.18) transparent!important;" +
        "border:1px solid var(--line_regular,rgba(0,0,0,.08))!important;border-radius:12px!important;" +
        "color:var(--text1,#18191c)!important;" +
        "background:var(--bg1,#fff)!important;" +
        "box-shadow:0 12px 32px rgba(0,0,0,.16)!important;" +
        "container-type:inline-size!important;container-name:wb-bili-pod!important;" +
        "z-index:10050!important;}",
      panel + "::-webkit-scrollbar{width:6px!important;height:6px!important;}",
      panel + "::-webkit-scrollbar-track{background:transparent!important;}",
      panel + "::-webkit-scrollbar-thumb{background:rgba(0,0,0,.18)!important;border-radius:3px!important;}",
      panel + "::-webkit-scrollbar-thumb:hover{background:rgba(0,0,0,.3)!important;}",
      // 面板内只保留第一个合集；重复容器 / 内嵌合集强制覆盖
      open + " " + inner + " > .video-pod ~ .video-pod{display:none!important;}",
      open + " " + inner + " > .rcmd-tab ~ .rcmd-tab{display:none!important;}",
      open + " " + inner + " > .video-sections ~ .video-sections{display:none!important;}",
      open + " " + inner + " > .video-episode-info ~ .video-episode-info{display:none!important;}",
      panel + " .video-pod ~ .video-pod{display:none!important;}",
      // 面板内只保留合集：推荐列表 / 广告 / 弹幕列表都不显示
      panel + " > :not(.video-pod){display:none!important;}",
      // 合集内部：单一滚动条，标题吸顶，条目紧凑
      panel + " .video-pod{display:block!important;margin:0!important;padding:0!important;" +
        "background:transparent!important;border-radius:0!important;overflow:visible!important;}",
      panel + " .video-pod__header{position:sticky!important;top:0!important;z-index:2!important;" +
        "margin:0!important;padding:12px 36px 0 14px!important;border:0!important;line-height:1.4!important;" +
        "border-radius:12px 12px 0 0!important;background:var(--bg1,#fff)!important;}",
      panel + " .video-pod__header .pod-expand-btn{display:none!important;}",
      // 原生视图切换图标（列表 / 网格）隐藏，仅保留随机播放按钮
      panel + " .video-pod__header .view-mode:not(.wb-shuffle-btn){display:none!important;}",
      // 多 P「视频选集」没有 header-bottom，头部第一行自己收底与分隔线
      panel + " .video-pod__header:not(:has(.header-bottom)){padding-bottom:0!important;}",
      panel + " .video-pod__header:not(:has(.header-bottom)) .header-top{padding-bottom:10px!important;" +
        "border-bottom:1px solid var(--line_regular,rgba(0,0,0,.08))!important;}",
      // 头部第一行：合集标题 + 集数胶囊 + 随机播放胶囊按钮
      panel + " .video-pod__header .header-top{display:flex!important;align-items:center!important;" +
        "justify-content:space-between!important;gap:6px!important;min-height:24px!important;}",
      panel + " .video-pod__header .header-top .left{display:flex!important;align-items:center!important;" +
        "gap:6px!important;flex:1 1 auto!important;min-width:0!important;margin-right:0!important;overflow:hidden!important;}",
      panel + " .video-pod__header .header-top .left .title{display:block!important;flex:0 1 auto!important;" +
        "min-width:0!important;font-size:14px!important;font-weight:600!important;line-height:22px!important;" +
        "color:var(--text1,#18191c)!important;white-space:nowrap!important;overflow:hidden!important;text-overflow:ellipsis!important;" +
        "-webkit-line-clamp:1!important;}",
      panel + " .video-pod__header .header-top .left .amt{flex-shrink:0!important;font-size:11px!important;" +
        "line-height:18px!important;padding:0 7px!important;border-radius:999px!important;" +
        "background:var(--graph_bg_thin,#f1f2f3)!important;color:var(--text3,#9499a0)!important;" +
        "white-space:nowrap!important;font-variant-numeric:tabular-nums!important;}",
      panel + " .video-pod__header .header-top .right{flex-shrink:0!important;display:flex!important;align-items:center!important;}",
      panel + " .video-pod__header .wb-shuffle-btn{height:24px!important;line-height:24px!important;" +
        "padding:0 9px!important;font-size:11px!important;border-radius:999px!important;margin-left:0!important;" +
        "background:var(--graph_bg_thin,#f6f7f8)!important;color:var(--text2,#61666d)!important;" +
        "transition:background .15s,color .15s!important;}",
      panel + " .video-pod__header .wb-shuffle-btn:hover{background:rgba(0,174,236,.1)!important;" +
        "color:var(--Lb5,#00aeec)!important;}",
      panel + " .video-pod__header .wb-shuffle-btn svg{width:13px!important;height:13px!important;flex-shrink:0!important;}",
      panel + " .video-pod__header .wb-shuffle-btn .wb-shuffle-text{margin-left:3px!important;}",
      // 头部第二行：播放量 / 简介 + 胶囊订阅按钮
      panel + " .video-pod__header .header-bottom{display:flex!important;flex-wrap:wrap!important;" +
        "align-items:center!important;justify-content:space-between!important;row-gap:6px!important;" +
        "column-gap:8px!important;margin-top:8px!important;padding:0 0 12px!important;" +
        "border-bottom:1px solid var(--line_regular,rgba(0,0,0,.08))!important;}",
      panel + " .video-pod__header .header-bottom .left{display:flex!important;align-items:center!important;" +
        "flex-wrap:nowrap!important;min-width:0!important;white-space:nowrap!important;gap:8px!important;}",
      panel + " .video-pod__header .header-bottom .left .total-view{font-size:12px!important;" +
        "line-height:18px!important;color:var(--text3,#9499a0)!important;margin-right:0!important;" +
        "white-space:nowrap!important;flex-shrink:0!important;font-variant-numeric:tabular-nums!important;}",
      panel + " .video-pod__header .header-bottom .left .pod-description-reference{display:inline-flex!important;" +
        "align-items:center!important;flex-shrink:0!important;white-space:nowrap!important;}",
      panel + " .video-pod__header .header-bottom .left .description{display:inline-flex!important;" +
        "align-items:center!important;font-size:12px!important;line-height:18px!important;" +
        "color:var(--text3,#9499a0)!important;white-space:nowrap!important;cursor:pointer!important;" +
        "transition:color .15s!important;}",
      panel + " .video-pod__header .header-bottom .left .description:hover{color:var(--Lb5,#00aeec)!important;}",
      panel + " .video-pod__header .header-bottom .left .description .icon{width:14px!important;" +
        "height:14px!important;margin-right:2px!important;flex-shrink:0!important;}",
      panel + " .video-pod__header .header-bottom .right{flex-shrink:0!important;margin-left:auto!important;" +
        "display:flex!important;align-items:center!important;}",
      panel + " .video-pod__header .header-bottom .right .subscribe-btn{width:auto!important;min-width:0!important;" +
        "height:26px!important;padding:0 12px!important;font-size:12px!important;line-height:24px!important;" +
        "border-radius:999px!important;white-space:nowrap!important;box-sizing:border-box!important;" +
        "flex-shrink:0!important;transition:background .15s!important;}",
      panel + " .video-pod__header .header-bottom .right .subscribe-btn:not(.subscribed):hover{" +
        "background:rgba(0,174,236,.08)!important;}",
      // 窄面板（约 150~165px）：随机播放只留图标、简介只留图标，避免与关闭按钮 / 标题互相挤压
      "@container wb-bili-pod (max-width:165px){",
      panel + " .video-pod__header .wb-shuffle-btn .wb-shuffle-text{display:none!important;}",
      panel + " .video-pod__header .header-bottom .left .description{font-size:0!important;}",
      panel + " .video-pod__header .header-bottom .left .description .icon{margin-right:0!important;}",
      "}",
      "@container wb-bili-pod (max-width:135px){",
      panel + " .video-pod__header .header-bottom .left{gap:4px!important;}",
      panel + " .video-pod__header .header-bottom .left .total-view{font-size:11px!important;}",
      panel + " .video-pod__item .simple-base-item{padding:5px 5px!important;}",
      panel + " .video-pod__item .title .title-txt{font-size:12px!important;}",
      "}",
      panel + " .video-pod__body{max-height:none!important;height:auto!important;" +
        "overflow:visible!important;padding:0!important;margin:0!important;}",
      panel + " .video-pod__list{max-height:none!important;height:auto!important;" +
        "overflow:visible!important;width:100%!important;margin:0!important;padding:8px 8px 10px!important;" +
        "display:block!important;box-sizing:border-box!important;background:transparent!important;" +
        "counter-reset:wb-ep!important;}",
      panel + " .video-pod__list.multip{display:block!important;padding:8px 8px 10px!important;}",
      panel + " .video-pod__list.multip .video-pod__item{width:auto!important;float:none!important;}",
      panel + " .video-pod__item{position:relative!important;padding:0!important;margin:0 0 2px!important;" +
        "border-radius:8px!important;cursor:pointer!important;transition:background .15s!important;" +
        "counter-increment:wb-ep!important;}",
      panel + " .video-pod__item .simple-base-item{display:flex!important;align-items:center!important;" +
        "justify-content:flex-start!important;gap:6px!important;min-height:36px!important;padding:7px 6px!important;" +
        "border-radius:8px!important;box-sizing:border-box!important;background:transparent!important;}",
      // 序号列：普通 / 章节条目显示两位数序号，正在播放的条目改成 ▶ 标识
      panel + " .video-pod__item .simple-base-item::before{content:\"\"!important;flex:0 0 20px!important;" +
        "width:20px!important;text-align:center!important;font-size:11px!important;font-weight:500!important;" +
        "line-height:18px!important;color:var(--text3,#9499a0)!important;font-variant-numeric:tabular-nums!important;}",
      panel + " .video-pod__item .simple-base-item.normal::before," +
        panel + " .video-pod__item .simple-base-item.head::before{content:counter(wb-ep,decimal-leading-zero)!important;}",
      panel + " .video-pod__item .simple-base-item.sub{padding-left:32px!important;}",
      panel + " .video-pod__item .simple-base-item.sub::before{content:none!important;}",
      panel + " .video-pod__item .simple-base-item.active::before{content:\"▶\"!important;" +
        "font-size:9px!important;color:var(--Lb5,#00aeec)!important;}",
      panel + " .video-pod__item .title{flex:1 1 auto!important;min-width:0!important;height:auto!important;" +
        "display:flex!important;align-items:center!important;font-size:13px!important;line-height:19px!important;" +
        "color:var(--text1,#18191c)!important;}",
      panel + " .video-pod__item .title .title-txt{display:-webkit-box!important;-webkit-box-orient:vertical!important;" +
        "-webkit-line-clamp:2!important;overflow:hidden!important;text-overflow:ellipsis!important;" +
        "font-size:13px!important;line-height:19px!important;word-break:break-word!important;" +
        "line-break:anywhere!important;white-space:normal!important;color:inherit!important;}",
      panel + " .video-pod__item .stats{flex-shrink:0!important;margin-left:0!important;font-size:11px!important;" +
        "line-height:18px!important;color:var(--text3,#9499a0)!important;white-space:nowrap!important;" +
        "font-variant-numeric:tabular-nums!important;}",
      panel + " .video-pod__item .stats .stat-item{display:inline-flex!important;align-items:center!important;" +
        "margin-left:0!important;line-height:16px!important;padding:1px 5px!important;border-radius:4px!important;" +
        "background:var(--graph_bg_thin,#f1f2f3)!important;transition:background .15s,color .15s!important;}",
      panel + " .video-pod__item .playing-gif{display:none!important;}",
      panel + " .video-pod__item:hover{background:rgba(0,174,236,.06)!important;}",
      panel + " .video-pod__item:hover .title{color:var(--Lb5,#00aeec)!important;}",
      panel + " .video-pod__item .simple-base-item.active{background:rgba(0,174,236,.10)!important;" +
        "box-shadow:inset 3px 0 0 var(--Lb5,#00aeec)!important;}",
      panel + " .video-pod__item .simple-base-item.active .title{color:var(--Lb5,#00aeec)!important;font-weight:500!important;}",
      panel + " .video-pod__item .simple-base-item.active .stats{color:var(--Lb5,#00aeec)!important;}",
      panel + " .video-pod__item .simple-base-item.active .stats .stat-item{" +
        "background:rgba(0,174,236,.14)!important;color:var(--Lb5,#00aeec)!important;}",
      // 多 P「视频选集」：simple-base-item 与 video-pod__item 是同一个元素，
      // 上面的「外层 item + 内层 simple-base-item」选择器不会命中，这里补齐同款布局
      panel + " .video-pod__item.simple-base-item{display:flex!important;align-items:center!important;" +
        "justify-content:flex-start!important;gap:6px!important;min-height:36px!important;padding:7px 6px!important;" +
        "border-radius:8px!important;box-sizing:border-box!important;background:transparent!important;}",
      panel + " .video-pod__item.simple-base-item::before{content:\"\"!important;flex:0 0 20px!important;" +
        "width:20px!important;text-align:center!important;font-size:11px!important;font-weight:500!important;" +
        "line-height:18px!important;color:var(--text3,#9499a0)!important;font-variant-numeric:tabular-nums!important;}",
      panel + " .video-pod__item.simple-base-item.normal::before," +
        panel + " .video-pod__item.simple-base-item.head::before{" +
        "content:counter(wb-ep,decimal-leading-zero)!important;}",
      panel + " .video-pod__item.simple-base-item.sub{padding-left:32px!important;}",
      panel + " .video-pod__item.simple-base-item.sub::before{content:none!important;}",
      panel + " .video-pod__item.simple-base-item.active::before{content:\"▶\"!important;" +
        "font-size:9px!important;color:var(--Lb5,#00aeec)!important;}",
      panel + " .video-pod__item.simple-base-item.active{background:rgba(0,174,236,.10)!important;" +
        "box-shadow:inset 3px 0 0 var(--Lb5,#00aeec)!important;}",
      panel + " .video-pod__item.simple-base-item.active .title{color:var(--Lb5,#00aeec)!important;" +
        "font-weight:500!important;}",
      panel + " .video-pod__item.simple-base-item.active .stats{color:var(--Lb5,#00aeec)!important;}",
      panel + " .video-pod__item.simple-base-item.active .stats .stat-item{" +
        "background:rgba(0,174,236,.14)!important;color:var(--Lb5,#00aeec)!important;}",
      // 面板底栏：播放进度 +「接下来播放」，短合集时收束卡片，长列表滚动时吸底
      panel + " .wb-bili-pod-foot{position:sticky!important;bottom:0!important;z-index:2!important;" +
        "margin:0!important;padding:10px 14px 12px!important;box-sizing:border-box!important;" +
        "background:var(--graph_bg_thin,#f7f8fa)!important;" +
        "border-top:1px solid var(--line_regular,rgba(0,0,0,.08))!important;" +
        "border-radius:0 0 12px 12px!important;}",
      panel + " .wb-bili-pod-progress{display:flex!important;align-items:center!important;gap:10px!important;" +
        "font-size:11px!important;line-height:16px!important;color:var(--text3,#9499a0)!important;" +
        "white-space:nowrap!important;font-variant-numeric:tabular-nums!important;}",
      panel + " .wb-bili-pod-bar{flex:1!important;height:4px!important;border-radius:999px!important;" +
        "background:rgba(0,0,0,.08)!important;overflow:hidden!important;}",
      panel + " .wb-bili-pod-bar i{display:block!important;height:100%!important;border-radius:999px!important;" +
        "background:var(--Lb5,#00aeec)!important;transition:width .2s ease!important;}",
      panel + " .wb-bili-pod-next{display:flex!important;align-items:center!important;gap:6px!important;" +
        "width:100%!important;margin:8px 0 0!important;padding:0!important;border:0!important;" +
        "background:transparent!important;font:inherit!important;text-align:left!important;cursor:pointer!important;" +
        "color:var(--text2,#61666d)!important;}",
      panel + " .wb-bili-pod-next-label{flex:none!important;font-size:11px!important;line-height:18px!important;" +
        "color:var(--text3,#9499a0)!important;}",
      panel + " .wb-bili-pod-next-title{flex:1 1 auto!important;min-width:0!important;font-size:12px!important;" +
        "line-height:18px!important;color:var(--text1,#18191c)!important;white-space:nowrap!important;" +
        "overflow:hidden!important;text-overflow:ellipsis!important;transition:color .15s!important;}",
      panel + " .wb-bili-pod-next-arrow{flex:none!important;font-size:16px!important;line-height:16px!important;" +
        "color:var(--text3,#9499a0)!important;}",
      panel + " .wb-bili-pod-next:hover .wb-bili-pod-next-title," +
        panel + " .wb-bili-pod-next:hover .wb-bili-pod-next-arrow{color:var(--Lb5,#00aeec)!important;}",
      panel + " .wb-bili-pod-foot.is-end .wb-bili-pod-next{display:none!important;}",
      panel + " .wb-bili-pod-foot:not(.is-end) .wb-bili-pod-end{display:none!important;}",
      panel + " .wb-bili-pod-end{display:block!important;margin-top:8px!important;font-size:11px!important;" +
        "line-height:18px!important;color:var(--text3,#9499a0)!important;}",
      "@media (max-width:760px){",
      ".wb-bili-toggle{right:8px!important;}",
      "}"
    ];
    if (videoOnly) {
      // 仅隐藏标题 / UP 主；播放器下方的工具栏 / 简介 / 评论保留，
      // 靠放大播放器占用首屏空间，让这些内容落到首屏之外
      rules.push(".video-container-v1 #viewbox_report{display:none!important;}");
      rules.push(inner + " > .up-panel-container{display:none!important;}");
    }
    // 自适应宽度同时约束「宽度 / 高度 / 最大宽度」；固定宽度由用户显式覆盖
    if (w > 0) {
      rules.push(":root{--wb-bili-w:min(" + w + "px,calc(100vw - 20px));}");
    } else {
      rules.push(":root{--wb-bili-w:" + biliWideAdaptiveExpr(mode, "vh", videoOnly) + ";}");
      rules.push("@supports (height:100dvh){:root{--wb-bili-w:" +
        biliWideAdaptiveExpr(mode, "dvh", videoOnly) + ";}}");
    }
    rules.push(".video-container-v1{width:var(--wb-bili-w)!important;" +
      "max-width:calc(100vw - 20px)!important;box-sizing:border-box!important;" +
      "padding-left:0!important;padding-right:0!important;" +
      "margin-left:auto!important;margin-right:auto!important;}");
    rules.push(".video-container-v1 .left-container{width:100%!important;flex:none!important;min-width:0!important;}");
    return rules.join("\n");
  }

  function biliWideCssFor(m) {
    var mode = biliWideMode(m);
    var videoOnly = biliWideVideoOnly(m);
    var w = parseFloat(m && m.videoWidth);
    var key = mode + "|" + videoOnly + "|" + (w > 0 ? w : 0);
    if (key === biliWideCssCacheKey) return biliWideCssCache;
    biliWideCssCacheKey = key;
    biliWideCssCache = biliWideCss(m);
    return biliWideCssCache;
  }

  function removeBiliWideCss() {
    clearBiliWideLayoutVars();
    removePageStyle(BILI_WIDE_STYLE_ID);
  }

  function clearBiliWideLayoutVars() {
    try {
      var style = document.documentElement.style;
      for (var i = 0; i < BILI_WIDE_LAYOUT_VARS.length; i++) {
        style.removeProperty(BILI_WIDE_LAYOUT_VARS[i]);
      }
      biliWideAppliedVars = Object.create(null);
      biliWidePanelDirty = true;
      document.documentElement.removeAttribute(BILI_WIDE_HAS_ATTR);
      document.documentElement.removeAttribute(BILI_WIDE_OPEN_ATTR);
      document.documentElement.removeAttribute(BILI_WIDE_HEADER_ATTR);
    } catch (e) { /* ignore */ }
  }

  function setBiliWideLayoutVar(name, value) {
    if (biliWideAppliedVars[name] === value) return false;
    try {
      document.documentElement.style.setProperty(name, value);
    } catch (e) {
      return false;
    }
    biliWideAppliedVars[name] = value;
    return true;
  }

  function clearBiliWidePanelInline() {
    if (!biliWidePanelEl) return;
    try {
      biliWidePanelEl.style.removeProperty("top");
      biliWidePanelEl.style.removeProperty("max-height");
    } catch (e) { /* ignore */ }
  }

  function biliWideRightInner() {
    return document.querySelector(
      ".video-container-v1 .right-container .right-container-inner");
  }

  function biliWideCollectionNodes() {
    var inner = biliWideRightInner();
    if (!inner || !inner.children) return [];
    var out = [];
    for (var i = 0; i < inner.children.length; i++) {
      var node = inner.children[i];
      if (node.nodeType !== 1) continue;
      var collection = null;
      if (node.matches && node.matches(BILI_WIDE_COLLECTION_SEL)) collection = node;
      else if (node.classList && node.classList.contains("rcmd-tab") &&
               node.querySelector(BILI_WIDE_COLLECTION_SEL)) collection = node;
      if (collection) out.push(node);
    }
    return out;
  }

  function biliWideClearDuplicates() {
    var marked = document.querySelectorAll("[" + BILI_WIDE_DUP_ATTR + "]");
    for (var i = 0; i < marked.length; i++) {
      marked[i].removeAttribute(BILI_WIDE_DUP_ATTR);
    }
  }

  // 只保留第一份直接子合集，其余打标隐藏；不搬移任何站点节点
  function syncBiliWideCollections() {
    var list = biliWideCollectionNodes();
    // 展开态由面板 CSS 限定只展示第一个 .video-pod；这里的重复标记用于关闭态兜底
    for (var i = 1; i < list.length; i++) {
      list[i].setAttribute(BILI_WIDE_DUP_ATTR, "1");
    }
    if (list.length) {
      list[0].removeAttribute(BILI_WIDE_DUP_ATTR);
    }
    return list.length ? list[0] : null;
  }

  function biliWideVisible(el) {
    if (!el) return false;
    try {
      var cs = window.getComputedStyle(el);
      var rect = el.getBoundingClientRect();
      return !!cs && cs.display !== "none" && cs.visibility !== "hidden" &&
        cs.opacity !== "0" && rect.width > 1 && rect.height > 1;
    } catch (e) {
      return false;
    }
  }

  // 站点顶栏是否可见：导航栏内容被其它样式隐藏时，原生 #biliMainHeader 仍以
  // 64px 占位，视频页顶部会留出一条空白。只有顶栏与自定义导航栏都不可见时才
  // 认为占位是空的；仍在使用顶栏的页面保持原样，避免内容被固定导航遮挡。
  function biliWideHeaderVisible() {
    var header = document.querySelector("#biliMainHeader");
    if (!header) return true;
    var bars = header.querySelectorAll(".bili-header__bar, .bili-header__menu");
    for (var i = 0; i < bars.length; i++) {
      if (biliWideVisible(bars[i])) return true;
    }
    // 兼容旧版 / 其它顶栏结构：只要顶栏里还有可见的导航入口就视为在用
    var entries = header.querySelectorAll("a[href], button, input");
    for (var j = 0; j < entries.length; j++) {
      if (biliWideVisible(entries[j])) return true;
    }
    if (biliWideVisible(document.querySelector("body > .custom-navbar"))) return true;
    return false;
  }

  function syncBiliWideHeader() {
    var root = document.documentElement;
    var empty = isBiliWideHost() && isBiliWidePath() &&
      !!document.querySelector("#biliMainHeader") && !biliWideHeaderVisible();
    try {
      if (empty) root.setAttribute(BILI_WIDE_HEADER_ATTR, "empty");
      else root.removeAttribute(BILI_WIDE_HEADER_ATTR);
    } catch (e) { /* ignore */ }
    return empty;
  }

  // 合集抽屉宽度：随视口在 280~320px 之间取值，窄视口收缩到视口内
  function biliWideDrawerWidth(vw) {
    return Math.min(Math.max(160, vw - 16),
      Math.round(clamp(vw * 0.21, BILI_WIDE_DRAWER_MIN_W, BILI_WIDE_DRAWER_MAX_W)));
  }

  function biliWidePlayerWrap() {
    if (!biliWidePlayerWrapEl || biliWidePlayerWrapEl.isConnected === false) {
      biliWidePlayerWrapEl = document.querySelector(".video-container-v1 #playerWrap");
    }
    return biliWidePlayerWrapEl;
  }

  // 视频始终独立居中（常规模式 78vw / 88vw、可用高度、最大宽度三者取最小；
  // 仅视频模式铺满视口可用高度）；合集抽屉是贴视口右缘的浮层，
  // 展开 / 收起都不改变视频尺寸与位置。
  function applyBiliWideLayout() {
    if (!isBiliWideHost() || !isBiliWidePath()) {
      clearBiliWideLayoutVars();
      return;
    }
    var wrap = biliWidePlayerWrap();
    if (!wrap) return;
    var m = biliWideCurrentConfig();
    var mode = biliWideMode(m);
    var videoOnly = biliWideVideoOnly(m);
    var fixed = parseFloat(m.videoWidth);
    var root = document.documentElement;
    var vw = root.clientWidth || window.innerWidth;
    var vh = window.innerHeight;
    var availW = Math.max(0, vw - 20);
    var rect = wrap.getBoundingClientRect();
    var w = 0;
    try {
      var topInDoc = rect.top + (window.pageYOffset || 0);
      var vwLimit = vw * (mode === "cinema" ? BILI_WIDE_CINEMA_VW : BILI_WIDE_CLEAN_VW) / 100;
      var maxW = mode === "cinema" ? BILI_WIDE_CINEMA_MAX : BILI_WIDE_CLEAN_MAX;
      // 影院模式会把播放器滚到视口顶部；清爽模式要扣掉页面顶部导航与标题区
      var reserve = mode === "cinema" ? BILI_WIDE_CINEMA_RESERVE : topInDoc + 20;
      if (videoOnly) {
        // 仅视频模式：不再受 78vw / 最大宽度限制，按视口可用高度放大播放器，
        // 首屏只看到视频，下方工具栏 / 简介 / 评论随滚动可见
        vwLimit = availW;
        maxW = Infinity;
        reserve = mode === "cinema" ? 0 : topInDoc;
      }
      var heightLimit = (vh - reserve) * BILI_WIDE_ASPECT_FACTOR;
      if (fixed > 0) w = Math.min(fixed, availW);
      else w = Math.min(vwLimit, heightLimit, maxW, availW);
      if (!isFinite(w) || w <= 0) w = Math.min(560, availW);
      w = Math.max(Math.min(560, availW), w);
      w = Math.min(w, availW);
    } catch (e) {
      w = Math.min(560, availW);
    }
    var leftW = Math.round(w);
    var panelW = biliWideDrawerWidth(vw);
    var panelRight = vw <= 760 ? 8 : BILI_WIDE_DRAWER_RIGHT;
    var widthChanged = setBiliWideLayoutVar("--wb-bili-w", leftW + "px");
    setBiliWideLayoutVar("--wb-bili-panel-w", panelW + "px");
    setBiliWideLayoutVar("--wb-bili-panel-right", panelRight + "px");
    // 只有视频宽度真的变化时才需要重排后再量一次；纯滚动路径复用首测几何
    if (widthChanged) rect = wrap.getBoundingClientRect();
    var panelMin = root.getAttribute(BILI_WIDE_HEADER_ATTR) === "empty" ? 8 : 72;
    var panelTop = clamp(Math.round(rect.top), panelMin,
      Math.max(panelMin, vh - 80));
    // 滚动时只有这两个固定元素的位置在变：直接写元素级 inline 样式，
    // 避免每帧改 root 自定义属性触发整页样式失效
    var toggle = document.getElementById(BILI_WIDE_TOGGLE_ID);
    var toggleTop = panelTop + "px";
    if (toggle && toggle.style.top !== toggleTop) {
      try { toggle.style.setProperty("top", toggleTop, "important"); } catch (e) { /* ignore */ }
    }
    if (!biliWideDrawerOpen) return;
    var panelMaxH = Math.max(160, vh - panelTop - 12);
    var panelLeft = vw - panelRight - panelW;
    // 关闭按钮贴在面板右上角：只在面板内容 / 宽度变化时重新测量滚动条，
    // 避免滚动时每帧都强制读取 offsetWidth / clientWidth
    if (biliWidePanelDirty || widthChanged || !biliWidePanelEl ||
        biliWidePanelEl.isConnected === false) {
      var nextPanel = document.querySelector(
        ".video-container-v1 .right-container .right-container-inner > " + BILI_WIDE_PANEL_SEL);
      if (biliWidePanelEl !== nextPanel) clearBiliWidePanelInline();
      biliWidePanelEl = nextPanel;
      biliWidePanelScrollbarW = nextPanel ?
        Math.max(0, nextPanel.offsetWidth - nextPanel.clientWidth - 2) : 0;
      biliWidePanelDirty = false;
    }
    if (biliWidePanelEl) {
      var panelTopValue = panelTop + "px";
      var panelMaxValue = panelMaxH + "px";
      try {
        if (biliWidePanelEl.style.top !== panelTopValue) {
          biliWidePanelEl.style.setProperty("top", panelTopValue, "important");
        }
        if (biliWidePanelEl.style.maxHeight !== panelMaxValue) {
          biliWidePanelEl.style.setProperty("max-height", panelMaxValue, "important");
        }
      } catch (e) { /* ignore */ }
    }
    var closeBtn = document.getElementById(BILI_WIDE_CLOSE_ID);
    if (closeBtn) {
      var closeTop = (panelTop + 11) + "px";
      var closeLeft = Math.round(panelLeft + panelW - 33 - biliWidePanelScrollbarW) + "px";
      try {
        if (closeBtn.style.top !== closeTop) closeBtn.style.setProperty("top", closeTop, "important");
        if (closeBtn.style.left !== closeLeft) closeBtn.style.setProperty("left", closeLeft, "important");
      } catch (e) { /* ignore */ }
    }
  }

  /* ---------------- 合集面板 UI ---------------- */
  var biliWideCollectionObserver = null;
  var biliWideCollectionObserved = null;
  var biliWideLayoutRaf = 0;
  var biliWideUiRefresh = wbRafThrottle(function () {
    if (isBiliWideHost() && isBiliWidePath()) updateBiliWideUi();
  });
  var biliWidePodRefresh = wbDebounce(function () {
    biliWideUiRefresh();
  }, 90);

  function stopBiliWideCollectionObserver() {
    if (biliWideCollectionObserver) {
      try { biliWideCollectionObserver.disconnect(); } catch (e) { /* ignore */ }
      biliWideCollectionObserver = null;
    }
    biliWideCollectionObserved = null;
  }

  function ensureBiliWideCollectionObserver() {
    var inner = biliWideRightInner();
    if (!inner) {
      stopBiliWideCollectionObserver();
      return;
    }
    if (biliWideCollectionObserver && biliWideCollectionObserved === inner) return;
    stopBiliWideCollectionObserver();
    if (typeof MutationObserver !== "function") return;
    var obs = new MutationObserver(function () {
      biliWideUiRefresh();
    });
    try {
      obs.observe(inner, { childList: true });
      biliWideCollectionObserver = obs;
      biliWideCollectionObserved = inner;
    } catch (e) { /* ignore */ }
  }

  function scheduleBiliWideLayout() {
    if (!isBiliWideHost() || !isBiliWidePath()) return;
    if (biliWideLayoutRaf) return;
    if (typeof requestAnimationFrame !== "function") {
      applyBiliWideLayout();
      return;
    }
    biliWideLayoutRaf = requestAnimationFrame(function () {
      biliWideLayoutRaf = 0;
      applyBiliWideLayout();
    });
  }

  function createBiliWideUi() {
    if (!document.body) return null;
    removeBiliWideUi();
    var toggle = document.createElement("button");
    toggle.type = "button";
    toggle.id = BILI_WIDE_TOGGLE_ID;
    toggle.className = "wb-bili-toggle";
    toggle.setAttribute("aria-label", "展开合集");
    toggle.title = "展开合集";
    toggle.textContent = "选集";
    toggle.hidden = true;
    toggle.addEventListener("click", function (e) {
      e.preventDefault();
      e.stopPropagation();
      setBiliWideDrawer(!biliWideDrawerOpen);
    });
    document.body.appendChild(toggle);

    var close = document.createElement("button");
    close.type = "button";
    close.id = BILI_WIDE_CLOSE_ID;
    close.className = "wb-bili-close";
    close.setAttribute("aria-label", "收起合集");
    close.title = "收起合集";
    close.textContent = "×";
    close.addEventListener("click", function (e) {
      e.preventDefault();
      e.stopPropagation();
      setBiliWideDrawer(false);
    });
    document.body.appendChild(close);

    var ui = document.createElement("div");
    ui.id = BILI_WIDE_UI_ID;
    ui.setAttribute("data-wb-bili-ui", "1");
    ui.style.display = "none";
    document.body.appendChild(ui);
    return ui;
  }

  function ensureBiliWideUi() {
    if (!isBiliWideHost() || !isBiliWidePath()) return null;
    if (!document.querySelector(".video-container-v1")) return null;
    return document.getElementById(BILI_WIDE_UI_ID) || createBiliWideUi();
  }

  // 展开时把当前集滚到面板中间（只滚面板，不动页面）
  function biliWideFocusActive() {
    var panel = document.querySelector(
      ".video-container-v1 .right-container .right-container-inner > " +
      BILI_WIDE_PANEL_SEL);
    if (!panel) return;
    var act = panel.querySelector(
      ".video-pod__item .active,.video-pod__item.active,.simple-base-item.active");
    var item = act && act.closest ? act.closest(".video-pod__item") : null;
    if (!item) return;
    var panelRect = panel.getBoundingClientRect();
    var itemRect = item.getBoundingClientRect();
    var target = itemRect.top - panelRect.top + panel.scrollTop -
      Math.max(0, (panelRect.height - itemRect.height) / 2) + 40;
    panel.scrollTop = Math.max(0, target);
  }

  // 只切换面板内容可见性，不触碰视频布局变量
  function setBiliWideDrawer(open, skipLayout) {
    var root = document.documentElement;
    var toggle = document.getElementById(BILI_WIDE_TOGGLE_ID);
    var hasCollection = root.getAttribute(BILI_WIDE_HAS_ATTR) === "1";
    var canOpen = !!open && hasCollection;
    if (canOpen && !biliWideDrawerOpen) biliWidePanelDirty = true;
    biliWideDrawerOpen = canOpen;
    try {
      if (canOpen) root.setAttribute(BILI_WIDE_OPEN_ATTR, "1");
      else root.removeAttribute(BILI_WIDE_OPEN_ATTR);
    } catch (e) { /* ignore */ }
    if (toggle) {
      toggle.hidden = !hasCollection || canOpen;
      toggle.setAttribute("aria-expanded", canOpen ? "true" : "false");
    }
    // 展开后量面板滚动条宽度，刷新关闭按钮与最大高度；批量更新时由调用方
    // 在最后统一执行一次布局，避免同一次同步里重复测量
    if (!canOpen) clearBiliWidePanelInline();
    if (!skipLayout) applyBiliWideLayout();
    if (canOpen) {
      if (typeof requestAnimationFrame === "function") {
        requestAnimationFrame(biliWideFocusActive);
      } else {
        setTimeout(biliWideFocusActive, 0);
      }
    }
  }

  /* ---------------- 合集底栏：进度 + 接下来播放 ---------------- */
  function biliWidePodState(pod) {
    var items = pod.querySelectorAll(".video-pod__item");
    var active = pod.querySelector(
      ".video-pod__item .simple-base-item.active," +
      ".video-pod__item.active," +
      ".video-pod__item.simple-base-item.active");
    var activeItem = active && active.closest ? active.closest(".video-pod__item") : null;
    var activeIdx = activeItem ? Array.prototype.indexOf.call(items, activeItem) : -1;
    return { items: items, total: items.length, activeIdx: activeIdx };
  }

  function biliWideNextItemOf(state) {
    if (!state.total) return null;
    if (state.activeIdx < 0) return state.items[0];
    return state.activeIdx + 1 < state.total ? state.items[state.activeIdx + 1] : null;
  }

  function biliWidePlayNext(footer) {
    var pod = footer && footer.closest ? footer.closest(".video-pod") : null;
    if (!pod) return;
    var nextItem = biliWideNextItemOf(biliWidePodState(pod));
    if (!nextItem) return;
    // 触发站点条目自身的点击逻辑（普通条目挂在 simple-base-item / video-pod__item 上）
    var target = nextItem.querySelector(".simple-base-item") || nextItem;
    if (target && typeof target.click === "function") target.click();
  }

  function biliWideUpdatePodFooter(footer, pod) {
    var state = biliWidePodState(pod);
    var current = state.activeIdx >= 0 ? state.activeIdx + 1 : 0;
    var textEl = footer.querySelector(".wb-bili-pod-progress-text");
    var barEl = footer.querySelector(".wb-bili-pod-bar i");
    if (textEl) {
      var text = !state.total ? "" :
        (current ? "第 " + current + " / " + state.total + " 集" : "共 " + state.total + " 集");
      if (textEl.textContent !== text) textEl.textContent = text;
    }
    if (barEl) {
      var width = (state.total && current ?
        Math.round(current / state.total * 100) : 0) + "%";
      if (barEl.style.width !== width) barEl.style.width = width;
    }
    var nextItem = biliWideNextItemOf(state);
    footer.classList.toggle("is-end", !nextItem);
    if (!nextItem) return;
    var label = footer.querySelector(".wb-bili-pod-next-label");
    var title = footer.querySelector(".wb-bili-pod-next-title");
    var titleEl = nextItem.querySelector(".title-txt") || nextItem.querySelector(".title") || nextItem;
    var labelText = state.activeIdx >= 0 ? "接下来播放" : "开始播放";
    if (label && label.textContent !== labelText) label.textContent = labelText;
    if (title) {
      var titleText = String(titleEl.textContent || "").replace(/\s+/g, " ").trim();
      if (title.textContent !== titleText) title.textContent = titleText;
    }
  }

  function biliWideEnsurePodFooter(pod) {
    var footer = pod.querySelector(".wb-bili-pod-foot");
    if (footer) return footer;
    footer = document.createElement("div");
    footer.className = "wb-bili-pod-foot";

    var progress = document.createElement("div");
    progress.className = "wb-bili-pod-progress";
    var progressText = document.createElement("span");
    progressText.className = "wb-bili-pod-progress-text";
    var bar = document.createElement("div");
    bar.className = "wb-bili-pod-bar";
    bar.appendChild(document.createElement("i"));
    progress.appendChild(progressText);
    progress.appendChild(bar);

    var next = document.createElement("button");
    next.type = "button";
    next.className = "wb-bili-pod-next";
    next.title = "播放下一集";
    var nextLabel = document.createElement("span");
    nextLabel.className = "wb-bili-pod-next-label";
    var nextTitle = document.createElement("span");
    nextTitle.className = "wb-bili-pod-next-title";
    var nextArrow = document.createElement("span");
    nextArrow.className = "wb-bili-pod-next-arrow";
    nextArrow.textContent = "›";
    next.appendChild(nextLabel);
    next.appendChild(nextTitle);
    next.appendChild(nextArrow);
    next.addEventListener("click", function (e) {
      e.preventDefault();
      e.stopPropagation();
      biliWidePlayNext(footer);
    });

    var end = document.createElement("div");
    end.className = "wb-bili-pod-end";
    end.textContent = "已播放到最后一集";
    footer.appendChild(progress);
    footer.appendChild(next);
    footer.appendChild(end);
    pod.appendChild(footer);
    return footer;
  }

  function biliWideBindPodRefresh(pod) {
    if (!pod || pod.__wbBiliPodRefresh) return;
    var handler = function () {
      // 列表点击（换集 / 随机打乱）后下一拍刷新进度与「接下来播放」；
      // 多次连点合并成一次，避免重复全量扫描
      biliWidePodRefresh();
    };
    pod.addEventListener("click", handler, true);
    pod.__wbBiliPodRefresh = handler;
  }

  function syncBiliWidePodUi(keep) {
    var pod = null;
    if (keep) {
      pod = keep.classList && keep.classList.contains("video-pod") ?
        keep : keep.querySelector(".video-pod");
    }
    var footers = document.querySelectorAll(".wb-bili-pod-foot");
    for (var i = 0; i < footers.length; i++) {
      if (!pod || !pod.contains(footers[i])) {
        if (footers[i].parentNode) footers[i].parentNode.removeChild(footers[i]);
      }
    }
    if (!pod) return;
    var footer = biliWideEnsurePodFooter(pod);
    biliWideUpdatePodFooter(footer, pod);
    biliWideBindPodRefresh(pod);
  }

  function removeBiliWideUi() {
    stopBiliWideCollectionObserver();
    biliWideUiRefresh.cancel();
    biliWidePodRefresh.cancel();
    biliWideClearDuplicates();
    var footers = document.querySelectorAll(".wb-bili-pod-foot");
    for (var f = 0; f < footers.length; f++) {
      if (footers[f].parentNode) footers[f].parentNode.removeChild(footers[f]);
    }
    var pods = document.querySelectorAll(".video-pod");
    for (var p = 0; p < pods.length; p++) {
      var handler = pods[p].__wbBiliPodRefresh;
      if (handler) {
        pods[p].removeEventListener("click", handler, true);
        pods[p].__wbBiliPodRefresh = null;
      }
    }
    biliWideDrawerOpen = false;
    biliWidePanelDirty = true;
    clearBiliWidePanelInline();
    biliWidePanelEl = null;
    biliWidePlayerWrapEl = null;
    if (biliWideLayoutRaf && typeof cancelAnimationFrame === "function") {
      cancelAnimationFrame(biliWideLayoutRaf);
      biliWideLayoutRaf = 0;
    }
    var toggle = document.getElementById(BILI_WIDE_TOGGLE_ID);
    if (toggle && toggle.parentNode) toggle.parentNode.removeChild(toggle);
    var close = document.getElementById(BILI_WIDE_CLOSE_ID);
    if (close && close.parentNode) close.parentNode.removeChild(close);
    var ui = document.getElementById(BILI_WIDE_UI_ID);
    if (ui && ui.parentNode) ui.parentNode.removeChild(ui);
  }

  function updateBiliWideUi() {
    if (!isBiliWideHost() || !isBiliWidePath()) {
      removeBiliWideUi();
      return;
    }
    biliWidePanelDirty = true;
    syncBiliWideHeader();
    ensureBiliWideUi();
    var keep = syncBiliWideCollections();
    try {
      if (keep) document.documentElement.setAttribute(BILI_WIDE_HAS_ATTR, "1");
      else document.documentElement.removeAttribute(BILI_WIDE_HAS_ATTR);
    } catch (e) { /* ignore */ }
    ensureBiliWideCollectionObserver();
    syncBiliWidePodUi(keep);
    // 默认收起：只保留右侧「选集」入口，用户手动点击后才展开浮层抽屉
    setBiliWideDrawer(keep && biliWideDrawerOpen, true);
    applyBiliWideLayout();
  }

  function applyBiliWide() {
    // 只在视频页注入：首页 / 搜索等页面没有 .video-container-v1，注入没有意义
    if (!isBiliWideHost() || !isBiliWidePath()) {
      removeBiliWideCss();
      removeBiliWideUi();
      return;
    }
    syncBiliWideHeader();
    setPageStyle(BILI_WIDE_STYLE_ID, biliWideCssFor(biliWideCurrentConfig()));
    applyBiliWideLayout();
  }

  /* ---------------- 影院模式自动滚动 ---------------- */
  function biliWideAutoScrollOn() {
    return biliWideMode(biliWideCurrentConfig()) === "cinema";
  }

  // 影院模式进页 / 换集时把播放器顶部对齐视口顶部；清爽模式保持页面原位
  function biliWideScrollToPlayer() {
    if (!isBiliWidePath()) return true;
    if (!biliWideAutoScrollOn()) return true;
    var wrap = biliWidePlayerWrap();
    if (!wrap) return false;
    var y = window.pageYOffset || 0;
    var top = wrap.getBoundingClientRect().top + y;
    // 用户已经向下滚过视频区（在看评论等）时尊重其位置，不再拽回顶部
    if (top > 4 && y < top) {
      try { window.scrollTo(0, top); } catch (e) { /* ignore */ }
    }
    return true;
  }

  var BILI_WIDE_SCROLL_RETRIES = 20;  // 播放器未渲染时的补试次数（200ms 一次，最多 4 秒）
  var biliWideScrollTries = 0;        // 剩余补试次数
  var biliWideScrollKey = "";         // 已处理过的路由（pathname + search），换集后重新滚动
  var biliWideRetryTimer = null;      // 补试定时器（自管，不占用共享调度器）

  function biliWideScrollStep() {
    var key = location.pathname + location.search;
    if (key === biliWideScrollKey) return true;
    if (!biliWideScrollToPlayer()) return false;
    biliWideScrollKey = key;
    return true;
  }

  function biliWideScheduleRetry() {
    if (biliWideRetryTimer !== null) return;
    biliWideRetryTimer = setTimeout(function () {
      biliWideRetryTimer = null;
      biliWideScrollTries--;
      if (biliWideScrollStep()) {
        biliWideScrollTries = 0;
        return;
      }
      if (biliWideScrollTries > 0) biliWideScheduleRetry();
    }, 200);
  }

  // 每次进入 /video/（首屏或站内换集）按模式决定是否滚动；播放器未渲染时补试
  function kickBiliWideScroll() {
    if (biliWideRetryTimer !== null) return;
    if (!biliWideAutoScrollOn() || !isBiliWidePath()) return;
    if (biliWideScrollStep()) return;
    if (!document.querySelector(".video-container-v1")) return;
    biliWideScrollTries = BILI_WIDE_SCROLL_RETRIES;
    biliWideScheduleRetry();
  }

  function stopBiliWideScroll() {
    biliWideScrollTries = 0;
    biliWideScrollKey = "";
    if (biliWideRetryTimer !== null) {
      clearTimeout(biliWideRetryTimer);
      biliWideRetryTimer = null;
    }
  }

  var BILI_WIDE_UI_RETRIES = 20;
  var biliWideUiTries = 0;
  var biliWideUiTimer = null;

  function biliWideUiRetryStep() {
    biliWideUiTimer = null;
    if (!isBiliWideHost() || !isBiliWidePath()) {
      biliWideUiTries = 0;
      return;
    }
    if (biliWidePlayerWrap()) {
      updateBiliWideUi();
      biliWideUiTries = 0;
      return;
    }
    biliWideUiTries--;
    if (biliWideUiTries > 0) {
      biliWideUiTimer = setTimeout(biliWideUiRetryStep, 200);
    }
  }

  function kickBiliWideUiSync() {
    updateBiliWideUi();
    if (!isBiliWidePath()) return;
    if (biliWidePlayerWrap()) return;
    if (biliWideUiTimer !== null) return;
    biliWideUiTries = BILI_WIDE_UI_RETRIES;
    if (biliWideUiTries > 0) biliWideUiTimer = setTimeout(biliWideUiRetryStep, 200);
  }

  function stopBiliWideUiRetry() {
    biliWideUiTries = 0;
    if (biliWideUiTimer !== null) {
      clearTimeout(biliWideUiTimer);
      biliWideUiTimer = null;
    }
  }

  var biliWideSettleTimer = null;
  var biliWideSettlePass = 0;

  // 站内换集 / 字体加载会让播放器高度变化：分两拍同步合集与面板几何
  function scheduleBiliWideSettle() {
    if (biliWideSettleTimer !== null) clearTimeout(biliWideSettleTimer);
    biliWideSettlePass = 0;
    var run = function () {
      biliWideSettleTimer = null;
      updateBiliWideUi();
      biliWideSettlePass++;
      if (biliWideSettlePass < 2) {
        biliWideSettleTimer = setTimeout(run, 700);
      }
    };
    biliWideSettleTimer = setTimeout(run, 350);
  }

  function activateBiliWide() {
    if (!isBiliWideHost()) return null;
    applyBiliWide();
    kickBiliWideUiSync();
    scheduleBiliWideSettle();
    var onRoute = function () {
      stopBiliWideScroll();
      stopBiliWideUiRetry();
      applyBiliWide();
      kickBiliWideUiSync();
      kickBiliWideScroll();
      scheduleBiliWideSettle();
    };
    // 站内换集不刷新页面：路由变化后重新判定路径、同步合集并滚动到播放器
    var offRoutes = wbWatchRoutes(onRoute);
    var onKey = function (e) {
      if (e.key === "Escape" && biliWideDrawerOpen) {
        e.preventDefault();
        setBiliWideDrawer(false);
      }
    };
    document.addEventListener("keydown", onKey);
    var onLoad = function () {
      updateBiliWideUi();
    };
    if (document.readyState !== "complete") {
      window.addEventListener("load", onLoad, { once: true });
    }
    kickBiliWideScroll();
    return function () {
      offRoutes();
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("load", onLoad);
      if (biliWideSettleTimer !== null) {
        clearTimeout(biliWideSettleTimer);
        biliWideSettleTimer = null;
      }
      stopBiliWideScroll();
      stopBiliWideUiRetry();
      removeBiliWideUi();
      removeBiliWideCss();
    };
  }

  defineModule({
    id: "biliWide",
    label: "B站视频页优化（清爽 / 影院双模式）",
    icon: "📺",
    hosts: ["www.bilibili.com"],
    defaults: BILI_WIDE_DEFAULTS,
    settings: BILI_WIDE_SETTINGS,
    activate: activateBiliWide,
    refresh: function () {
      applyBiliWide();
      kickBiliWideUiSync();
      if (biliWideAutoScrollOn()) kickBiliWideScroll();
      else stopBiliWideScroll();
      scheduleBiliWideSettle();
    },
    onScroll: function () {
      if (!isBiliWidePath()) return;
      scheduleBiliWideLayout();
    },
    onResize: function () {
      if (!isBiliWidePath()) return;
      scheduleBiliWideLayout();
      scheduleBiliWideSettle();
    }
  });

  /* ---------------- document-start 早期预注入 ---------------- */
  // 首帧前写入样式，避免从其他页面进入视频页时先闪现一帧原生布局；
  // 早期配置读取与 defineModule 共用 BILI_WIDE_DEFAULTS / BILI_WIDE_SETTINGS。
  bootEarlyPageStyle("biliWide", {
    styleId: BILI_WIDE_STYLE_ID,
    defaults: BILI_WIDE_DEFAULTS,
    settings: BILI_WIDE_SETTINGS,
    css: biliWideCss,
    hostOk: function () { return isBiliWideHost() && isBiliWidePath(); }
  });
