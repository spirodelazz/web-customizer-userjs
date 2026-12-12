  /* ==========================================================
   * 六、B站随机播放：共享底座（配置命名空间 modules.biliRandom）
   * ----------------------------------------------------------
   * 合集/分P 页、/list/ 列表页、投稿页三个场景共用：
   *   - 随机播放按钮的创建（createShuffleButton）
   *   - 播放器 next/prev 的接管（patchPlayerNav）
   *   - video ended 的接管（hookVideoEnded）
   *   - 页面注册与调度（registerBiliPage + hookBiliRoute）
   * 各场景文件只提供「匹配条件 + 路由刷新 + 秒级 tick」三个入口。
   * ========================================================== */
  var ICON_SHUFFLE = '<path fill="currentColor" d="M10.59 9.17L5.41 4 4 5.41l5.17 5.17 1.42-1.41zM14.5 4l2.04 2.04L4 18.59 5.41 20 17.96 7.46 20 9.5V4h-5.5zm.33 9.41l-1.41 1.41 3.13 3.13L14.5 20H20v-5.5l-2.04 2.04-3.13-3.13z"/>';
  var BILI_SHUFFLE_HASH = "#wb-shuffle";

  function isBiliHost() {
    return location.hostname === "www.bilibili.com" || location.hostname === "space.bilibili.com";
  }

  // 从地址取 UP 主 mid：/list/<mid>（列表播放页）或 /<mid>/（投稿页）
  function listMid() {
    var m = location.pathname.match(/^\/list\/(\d+)/);
    if (m) return m[1];
    m = location.pathname.match(/^\/(\d+)\//);
    return m ? m[1] : null;
  }

  /* ---------------- 随机播放按钮 ---------------- */
  // 合集页与列表页外观一致：textClass 供状态更新（「随机中」）定位，
  // isActive 决定 hover 时是否还变色（激活态保持高亮）
  function createShuffleButton(opts) {
    var btn = document.createElement("div");
    btn.id = opts.id;
    if (opts.className) btn.className = opts.className;
    if (opts.title) btn.title = opts.title;
    btn.innerHTML =
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" style="width:' +
      (opts.iconSize || 14) + "px;height:" + (opts.iconSize || 14) + 'px;">' + ICON_SHUFFLE + "</svg>" +
      '<span class="' + opts.textClass + '" style="margin-left:3px;">随机播放</span>';
    btn.style.cssText =
      "display:inline-flex;align-items:center;cursor:pointer;color:#61666d;font-size:12px;" +
      "padding:0 6px;height:24px;line-height:24px;user-select:none;-webkit-user-select:none;" +
      // nowrap + 不可收缩：B站合集头部 .left 是可收缩 flex 项，标题一长会把按钮
      // 压成竖排换行；这两条保证按钮永远完整显示，挤压由标题的省略号承担
      "white-space:nowrap;flex-shrink:0;" +
      "border-radius:" + (opts.radius || 0) + "px;margin-left:" + (opts.marginLeft || 0) + "px;";
    btn.addEventListener("mouseenter", function () {
      if (!(opts.isActive && opts.isActive())) btn.style.color = "#00a1d6";
    });
    btn.addEventListener("mouseleave", function () {
      btn.style.color = (opts.isActive && opts.isActive()) ? "#00a1d6" : "#61666d";
    });
    btn.addEventListener("click", function (e) {
      e.preventDefault();
      e.stopPropagation();
      opts.onClick();
    });
    return btn;
  }

  /* ---------------- 播放器接管 ---------------- */
  // 覆写 window.player.next/prev：三处页面共用同一套「打标记 + 被页面重置后补挂」
  // 机制，只有接管逻辑不同。nextFn(orig, self, args) 的返回值就是 player.next() 的
  // 返回值：接管方自行决定何时回退原生实现（调用 orig.apply(self, args)）。
  // tag 区分挂点（Pod / List / Space），避免互相覆盖对方的标记。
  function patchPlayerNav(tag, nextFn, prevFn) {
    var p = null;
    try { p = unsafeWindow.player; } catch (e) { return; }
    if (!p || typeof p.next !== "function") return;
    var kHooked = "__wb" + tag + "Hooked",
        kNext = "__wb" + tag + "Next",
        kPrev = "__wb" + tag + "Prev",
        kOrigNext = "__wb" + tag + "OrigNext",
        kOrigPrev = "__wb" + tag + "OrigPrev";
    if (p[kHooked]) {
      if (p.next !== p[kNext]) p.next = p[kNext]; // 被页面重置过则补挂
      if (p.prev !== p[kPrev]) p.prev = p[kPrev];
      return;
    }
    p[kOrigNext] = typeof p.next === "function" ? p.next : null;
    p[kOrigPrev] = typeof p.prev === "function" ? p.prev : null;
    p[kNext] = function () { return nextFn(p[kOrigNext], p, arguments); };
    p[kPrev] = function () { return prevFn(p[kOrigPrev], p, arguments); };
    p.next = p[kNext];
    p.prev = p[kPrev];
    p[kHooked] = true;
  }

  // 自动连播兜底：给当前 video 挂 ended 监听。flag 用 dataset 打标（video 元素
  // 被站点替换后新元素会重新挂），capture 由列表页使用（要先于页面自身逻辑）
  function hookVideoEnded(flag, handler, capture) {
    var v = document.querySelector("video");
    if (!v || v.dataset[flag]) return;
    v.dataset[flag] = "1";
    v.addEventListener("ended", handler, !!capture);
  }

  /* ---------------- 页面注册与调度 ---------------- */
  var BILI_PAGES = []; // [{ match, onRoute, onTick }]，由各场景文件在加载时注册

  function registerBiliPage(page) {
    BILI_PAGES.push(page);
  }

  // 页面类型互斥（/video/ 与 /list/ 不同路径、投稿页不同域名），命中一个即止
  function biliDispatch(kind) {
    for (var i = 0; i < BILI_PAGES.length; i++) {
      var pg = BILI_PAGES[i];
      if (!pg.match()) continue;
      if (kind === "route" && pg.onRoute) pg.onRoute();
      if (kind === "tick" && pg.onTick) pg.onTick();
      return;
    }
  }

  function onRouteRefresh() { biliDispatch("route"); }

  // B站是 SPA：路由变化时刷新 UI（仅 B 站页面挂钩），定时器兜底重挂
  function hookBiliRoute() {
    if (hookBiliRoute.done) return; // mount 可能被 ensureUI 再次触发，防重复挂钩
    hookBiliRoute.done = true;
    if (!isBiliHost()) return;
    if (location.hostname === "www.bilibili.com") try {
      ["pushState", "replaceState"].forEach(function (name) {
        var orig = history[name];
        if (typeof orig !== "function") return;
        history[name] = function () {
          var ret = orig.apply(this, arguments);
          try { onRouteRefresh(); } catch (e) { /* ignore */ }
          return ret;
        };
      });
      window.addEventListener("popstate", onRouteRefresh);
    } catch (e) { /* 页面限制改写 history 时忽略 */ }

    // 每秒只做廉价检查（按钮重挂/播放器钩子/ended 钩子），走共享调度器；
    // 各场景的昂贵扫描在各自的 onTick 里自行降频，且后台标签完全跳过
    everyTask(function () {
      if (!document.getElementById(HOST_ID)) return;
      biliDispatch("tick");
    }, 1000);
    onRouteRefresh();
  }

  defineModule({
    id: "biliRandom",
    label: "B站合集 / 列表随机播放",
    icon: "🎲",
    hosts: ["www.bilibili.com", "space.bilibili.com"],
    defaults: {},
    mount: function () { hookBiliRoute(); },
    refresh: function () { onRouteRefresh(); }
  });

