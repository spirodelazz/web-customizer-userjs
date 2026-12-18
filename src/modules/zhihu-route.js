  /* ---------------- 问题路由标记 / 头部对齐测量 / 页面世界 history 钩子 ---------------- */
  // 问题页首屏（SSR）阶段语义类名（.Question-mainColumn / .QuestionPage）可能尚未出现，
  // 布局变量覆写规则挂在路由标记 html[data-wb-zh-q="1"] 上（document-start 置位，并由
  // 问题链接点击预置与页面世界 history 钩子维持）。
  function zhIsQuestionPath() {
    return /^\/question(?:\/|$)/.test(location.pathname || "");
  }

  function zhSyncQuestionFlag() {
    var root = document.documentElement;
    if (!root) return;
    if (zhIsQuestionPath()) {
      if (root.getAttribute("data-wb-zh-q") !== "1") root.setAttribute("data-wb-zh-q", "1");
    } else if (zhAnticipateTimer) {
      // 点击问题链接后的等待窗口内（URL 尚未更新），保留预置标记
    } else if (root.hasAttribute("data-wb-zh-q")) {
      root.removeAttribute("data-wb-zh-q");
    }
  }

  // 顶栏 PageHeader 定位容器的居中补偿：父级顶栏内容行比可视版心多出滚动条宽
  // （负外边距补偿），仅靠 50% 居中会偏右半个滚动条宽；写入 --wb-zh-sbw 供 CSS
  // 公式兜底（首帧 / SSR 阶段即可精确居中），并用 --wb-zh-qhead-left 实测对齐回答
  // 主列左边界（语义类名未出现时回退到 CSS 公式）
  function zhSyncSbwVar() {
    var root = document.documentElement;
    if (!root || !root.style) return;
    var row = null;
    try { row = document.querySelector("header.LeanAppHeaderBar > div"); } catch (e) { row = null; }
    if (!row) return;
    var r = row.getBoundingClientRect();
    var cw = root.clientWidth || 0;
    var sbw = r.width - cw;
    if (!(sbw > 0) || sbw > 80) sbw = 0;
    var val = sbw.toFixed(1) + "px";
    if (root.style.getPropertyValue("--wb-zh-sbw") !== val) {
      root.style.setProperty("--wb-zh-sbw", val);
    }
  }

  function zhSyncQuestionHeadOffset() {
    var root = document.documentElement;
    if (!root || !root.style) return;
    zhSyncSbwVar();
    var head = null;
    try { head = document.querySelector("header.LeanAppHeaderBar .PageHeader"); } catch (e) { head = null; }
    var wrap = head && head.parentElement && head.parentElement.parentElement;
    var parent = wrap && wrap.parentElement;
    if (!parent) {
      if (root.style.getPropertyValue("--wb-zh-qhead-left")) {
        root.style.removeProperty("--wb-zh-qhead-left");
      }
      return;
    }
    var pr = parent.getBoundingClientRect();
    var leftVal = "";
    var main = document.querySelector(".Question-mainColumn");
    if (main) {
      var mr = main.getBoundingClientRect();
      if (mr.width > 0 && pr.width > 0) {
        var dx = Math.round((mr.left - pr.left) * 10) / 10;
        if (Math.abs(dx) < 400) leftVal = dx + "px";
      }
    }
    if (leftVal) {
      if (root.style.getPropertyValue("--wb-zh-qhead-left") !== leftVal) {
        root.style.setProperty("--wb-zh-qhead-left", leftVal);
      }
    } else if (root.style.getPropertyValue("--wb-zh-qhead-left")) {
      root.style.removeProperty("--wb-zh-qhead-left");
    }
  }

  // 站内链接是否指向问题页（供共享 wbWatchLinks 判定）
  function zhIsQuestionUrl(url) {
    return /^\/question(?:\/|$)/.test((url && url.pathname) || "");
  }

  // 点击问题链接时：站点路由可能先渲染新页面再更新 URL，隔离沙箱里也拦不到
  // 页面世界的 history；在捕获阶段按链接目标预置问题路由标记，新页面首帧即命中 CSS。
  // 若实际没有发生跳转，再由校验定时器按真实路径纠正标记
  function zhOnQuestionLinkClick(url) {
    if (url.pathname + url.search === wbRouteKey()) return;
    var root = document.documentElement;
    if (root && root.getAttribute("data-wb-zh-q") !== "1") root.setAttribute("data-wb-zh-q", "1");
    // 预置滚动条补偿变量，新页面首帧的头部 CSS 公式即可对准回答列
    try { zhSyncSbwVar(); } catch (err) { /* ignore */ }
    if (zhAnticipateTimer) clearTimeout(zhAnticipateTimer);
    zhAnticipateTimer = setTimeout(function () {
      zhAnticipateTimer = null;
      try { zhSyncQuestionFlag(); } catch (err) { /* ignore */ }
    }, 400);
  }

  /* ---------------- document-start 早期预注入 ---------------- */
  // 早期配置解析与 defineModule 的 defaults / settings 共用同一份元数据（ZH_WIDE_*），
  // 由核心 readEarlyModuleConfig 完成读取与校验，不再另写一份字段解析 / 范围夹取
  function zhEarlyModuleConfig() {
    return readEarlyModuleConfig("zhihuWide", ZH_WIDE_DEFAULTS, ZH_WIDE_SETTINGS);
  }

  function zhTryEarlyCss(w) {
    if (!document.head) return false;
    zhEnsureBaseCss();
    zhUpdateWidthCss(w);
    return !!(document.getElementById(ZH_STYLE_ID) && document.getElementById(ZH_DYN_ID));
  }

  // @run-at document-start：首帧前就写入关键样式（宽度变量 / 左导航隐藏 /
  // 问题页与热榜铺满 / 卡片规则），并预置 html 标记，避免从热榜等页面进入
  // 问题页时先闪现一帧原生布局
  function zhEarlyBoot() {
    if (!hostIs("zhihu.com")) return;
    var m = zhEarlyModuleConfig();
    if (!m) return;
    var root = document.documentElement;
    if (!root) return;
    if (m.hideSideNav) zhNavAttr("hide");
    if (m.cardStyle && !root.hasAttribute("data-wb-zh-card")) {
      root.setAttribute("data-wb-zh-card", "1");
    }
    zhSyncQuestionFlag(); // 首屏 SSR 阶段语义类名未出现，宽度 / 头部规则挂在路由标记上
    try { zhSyncSbwVar(); } catch (e) { /* ignore */ }
    zhLastRoute = wbRouteKey();
    if (zhTryEarlyCss(m.contentWidth)) return;
    var tries = 0;
    var timer = setInterval(function () {
      tries++;
      if (zhTryEarlyCss(m.contentWidth) || tries > 300) clearInterval(timer);
    }, 10);
    document.addEventListener("DOMContentLoaded", function () {
      clearInterval(timer);
      zhTryEarlyCss(m.contentWidth);
    }, { once: true });
  }

  zhEarlyBoot();
