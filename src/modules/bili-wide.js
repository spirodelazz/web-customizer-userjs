  /* ==========================================================
   * 十八、B站视频页优化（配置命名空间 modules.biliWide）
   * ----------------------------------------------------------
   * B 站视频页（/video/）的右侧栏依次是 UP 主信息（up-panel-container）、
   * 弹幕列表（video-pod-above-modules）与视频选集 / 推荐（rcmd-tab）。
   * 本模块只隐藏 UP 主信息之后的部分，并把 UP 主信息（right-container）
   * 绝对定位到首行右侧，使顶部「标题 + UP 主」与下方视频区同宽；
   * 视频主列（left-container）默认按视口 77% 居中铺开（窄屏回落到 560px），
   * 播放器（#playerWrap / #bilibili-player）按原 668×422 比例等比放大。
   * 纯 CSS 按 .video-container-v1 的稳定类名结构生效；样式在
   * document-start 预注入，首屏即按最终布局渲染。
   * autoScroll（默认开）在每次进入 /video/（首屏与站内换集）时把视频区滚到
   * 视口顶部，让标题行滚出视口；用户已经向下滚过视频区时不再拽回顶部。
   * ========================================================== */
  var BILI_WIDE_STYLE_ID = "wb-bili-wide-style";
  // 右侧栏 UP 主面板宽度与贴边间距：标题行按两者之和留白，才能与视频区同宽
  var BILI_WIDE_UP_WIDTH = 350;
  var BILI_WIDE_UP_GAP = 10;
  var BILI_WIDE_TITLE_PAD = BILI_WIDE_UP_WIDTH + 2 * BILI_WIDE_UP_GAP;
  // 默认主列宽度：视口 77%；窄屏不低于 560px，再由 max-width 兜住不横向溢出
  var BILI_WIDE_DEFAULT_WIDTH = "clamp(560px,77vw,100%)";
  var BILI_WIDE_ASPECT = "668/422";
  var BILI_WIDE_DEFAULTS = { videoWidth: 0, autoScroll: true };
  var BILI_WIDE_SETTINGS = [
    { key: "videoWidth", label: "视频宽度 (px，0=自适应)：", min: 0, max: 2000, step: 10,
      hint: "0 = 视口 77% 居中" },
    { key: "autoScroll", label: "进入视频页自动滚动到视频区", type: "boolean" }
  ];

  function isBiliWideHost() {
    return location.hostname === "www.bilibili.com";
  }

  function isBiliWidePath() {
    return location.pathname.indexOf("/video/") === 0;
  }

  function biliWideCss(m) {
    var rules = [
      // 隐藏 UP 主信息面板之后的右侧栏内容（弹幕列表 / 视频选集 / 推荐）
      ".video-container-v1 .right-container .right-container-inner > :not(.up-panel-container){display:none!important;}",
      ".video-container-v1 .right-container .right-container-inner{padding-bottom:0!important;position:static!important;}",
      // UP 主信息脱离右侧栏叠到首行右侧：顶部「标题 + UP 主」和下方视频区同宽
      ".video-container-v1{position:relative!important;}",
      ".video-container-v1 .right-container{position:absolute!important;top:0!important;right:" +
        BILI_WIDE_UP_GAP + "px!important;width:" + BILI_WIDE_UP_WIDTH +
        "px!important;margin-left:0!important;}",
      ".video-container-v1 #viewbox_report{padding-right:" + BILI_WIDE_TITLE_PAD + "px!important;}",
      // 播放器高度随宽度等比缩放（原 668×422 含 46px 控制栏）
      ".video-container-v1 #playerWrap{height:auto!important;}",
      ".video-container-v1 #bilibili-player{width:100%!important;height:auto!important;aspect-ratio:" +
        BILI_WIDE_ASPECT + ";}"
    ];
    var w = parseFloat(m.videoWidth);
    if (w > 0) {
      rules.push(".video-container-v1{width:" + w +
        "px!important;margin-left:auto!important;margin-right:auto!important;max-width:100%!important;}");
      rules.push(".video-container-v1 .left-container{width:100%!important;flex:none!important;min-width:0!important;}");
    } else {
      rules.push(".video-container-v1{width:" + BILI_WIDE_DEFAULT_WIDTH +
        "!important;max-width:100%!important;box-sizing:border-box!important;" +
        "margin-left:auto!important;margin-right:auto!important;}");
      rules.push(".video-container-v1 .left-container{width:auto!important;flex:1 1 0!important;min-width:0!important;}");
    }
    return rules.join("\n");
  }

  function removeBiliWideCss() {
    removePageStyle(BILI_WIDE_STYLE_ID);
  }

  function applyBiliWide() {
    // 只在视频页注入：首页 / 搜索等页面没有 .video-container-v1，注入没有意义
    if (!isBiliWideHost() || !isBiliWidePath()) {
      removeBiliWideCss();
      return;
    }
    var m = (config && config.modules.biliWide) || BILI_WIDE_DEFAULTS;
    setPageStyle(BILI_WIDE_STYLE_ID, biliWideCss(m));
  }

  function biliWideAutoScrollOn() {
    var m = config && config.modules && config.modules.biliWide;
    return !(m && m.autoScroll === false);
  }

  // 进页默认效果：滚动到视频区顶部，让标题行滚出视口，配合加宽的主列一屏看全视频
  function biliWideScrollToPlayer() {
    if (!isBiliWidePath()) return true;
    var wrap = document.querySelector(".video-container-v1 #playerWrap");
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

  // 补试用一次性的 setTimeout 链：滚动是进页后几帧内的一次性动作，
  // 放进共享调度器会长期占着一个任务（即使早已完成），用完必须能彻底停掉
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

  // 每次进入 /video/（首屏或站内换集）滚动一次；播放器还没渲染时按 200ms 补试
  function kickBiliWideScroll() {
    if (biliWideRetryTimer !== null) return; // 已有一轮补试在等，不重复排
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

  function activateBiliWide() {
    if (!isBiliWideHost()) return null;
    applyBiliWide();
    // 站内换集不刷新页面：路由变化后重新判定路径并滚动到视频区
    var offRoutes = wbWatchRoutes(function () {
      applyBiliWide();
      kickBiliWideScroll();
    });
    kickBiliWideScroll();
    return function () {
      offRoutes();
      stopBiliWideScroll();
      removeBiliWideCss();
    };
  }

  defineModule({
    id: "biliWide",
    label: "B站视频页优化（隐藏右侧栏 / 扩宽视频）",
    icon: "📺",
    hosts: ["www.bilibili.com"],
    defaults: BILI_WIDE_DEFAULTS,
    settings: BILI_WIDE_SETTINGS,
    activate: activateBiliWide,
    refresh: function () {
      applyBiliWide();
      kickBiliWideScroll();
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
