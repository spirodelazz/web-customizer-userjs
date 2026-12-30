  /* ==========================================================
   * 十二、模块：雪球优化（配置命名空间 modules.xueqiuWide）
   * 隐藏右侧栏并拉宽正文 + 精简左侧导航 + 防页面自动跳顶
   * （三者是同一套雪球站点优化能力，统一随 xueqiuWide 开关激活 / 还原）
   * ----------------------------------------------------------
   * 两层策略：
   * 1) 精确选择器：首页/时间线页两栏为 AnonymousHome_container_2te 容器，
   *    左主栏 home__col--lf_XXX + 右侧栏 home__col--rt_XXX（hash 后缀随构建
   *    变化，故用 [class*=] 包含匹配）；隐藏右栏并把主栏拉宽。
   *    类名规则只在 data-wb-xq-scope 容器内生效——容器须先通过 xqScopeOk
   *    校验（页面级布局层、足够宽、不在正文/弹窗内部），避免同一组件类被
   *    复用到弹窗、卡片里时被整块隐藏。
   * 2) 通用兜底：其余页面（个股页等）运行时按几何特征识别「主栏 + 右侧窄列」，
   *    只在 body 往下 5 层内的布局层扫描，跳过 article / 弹窗内部与 fixed 浮层。
   * 定时器 + MutationObserver 双驱动：雪球是 SPA，路由切换/动态渲染后自动
   * 重新识别；变更订阅按内容区域过滤，信息流 / 正文 / 弹窗内的刷新不触发调度。
   * 模块关闭时标记与样式表一并撤下，页面还原为原状。
   * ========================================================== */
  var XQ_STYLE_ID = "wb-xq-wide-style";
  var XQ_DYN_ID = "wb-xq-wide-dyn";

  var xqWideCssDone = false;
  var xqWideFrame = wbRafThrottle(function () {
    wbSafeRun("xueqiuWide", applyXqWide);
  });
  var xqWideDebounced = wbDebounce(function () {
    xqWideFrame();
  }, 500);
  var xqCheckAt = 0;         // 上次复检时间（便宜，独立节流）
  var xqScanAt = 0;          // 上次全量扫描时间（贵，按是否命中降频）
  var xqScanHit = false;     // 上次扫描是否命中（未命中则降频，避免持续整页读布局）
  var xqDisplayDirty = true; // 需要重新判定主栏 display（窗口缩放 / 路由切换后）
  var xqDynStyle = null;
  var xqHomeEl = null;       // 登录版首页外壳缓存（稳定页看门狗直接判活）
  var xqGeoUsed = false;     // 当前页是否启用过几何兜底（未启用时无需周期复检）
  var xqWatchdogRoute = "";  // 上次看门狗观察到的路径，用于发现无变更信号的 SPA 换页
  // 最近一次确认的作用域容器。站点重渲染会把布局容器整个换掉，标记随之消失、
  // 类名规则瞬间失效（右栏闪一下）。用 isConnected 是 O(1) 判断，比重新查询便宜
  var xqScopeEl = null;

  // 雪球优化与雪球精简导航共用的忽略区域 / 变更过滤选择器在 xueqiu-common.js。

  // 几何兜底：布局层扫描 / 配对 / 标记复检 / 清理统一交给共享模块。
  // 雪球精确类名页（home__col-- / stock__）布局容器命中精确规则，不再做配对扫描
  var xqGeo = wbLayoutGeometry({
    sideAttr: "data-wb-xq-side",
    mainAttr: "data-wb-xq-main",
    doneAttr: "data-wb-xq-done",
    denySel: XQ_DENY_SEL,
    // 候选主栏里包含站点左侧导航（user__col--left / user__col--lf）时是整页外壳，
    // 不能当正文主栏套 max-width + margin:auto（否则整页收窄居中向右偏移）
    mainRejectSel: '[class*="user__col--left"],[class*="user__col--lf"]',
    scanDepth: 5,
    maxChildren: 40,
    tag: "xueqiuWide",
    skipPair: function (el) {
      var cls = String(el.className || "");
      return cls.indexOf("home__col--") >= 0 || cls.indexOf("stock__") >= 0;
    }
  });

  function ensureXqWideCss() {
    if (!document.head) return;
    // 样式表被站点/我们自己移除过就要重建，不能只看一次性标志
    if (xqWideCssDone && document.getElementById(XQ_STYLE_ID)) return;
    xqWideCssDone = true;
    var old = document.getElementById(XQ_STYLE_ID);
    if (old && old.parentNode) old.parentNode.removeChild(old);
    var style = document.createElement("style");
    style.id = XQ_STYLE_ID;
    style.textContent = [
      /* 匿名首页/时间线页：右栏 home__col--rt 隐藏，主栏 home__col--lf 拉宽；
         登录版首页是另一套 CSS Module——user__col--left（左下导航）+ user__col--middle
         （信息流）+ user__col--right（热门话题/热股榜），右栏要单独隐藏。
         规则一律挂在 data-wb-xq-scope 容器下：只有被 xqFindScope 确认是页面级
         布局层的容器才会得到该标记，同一套类名出现在弹窗/卡片里时不再被命中 */
      '[data-wb-xq-scope] [class*="home__col--rt"]{display:none!important;}',
      '[data-wb-xq-scope] [class*="user__col--right"]{display:none!important;}',
      '[data-wb-xq-scope] [class*="user__col--rt"]{display:none!important;}',
      /* 用户主页是第三套命名（profiles__*）：容器 .profiles__main__container（960 宽）
         里放主内容列 + .profiles__side（280 固定宽）。这页一个 col-- 类名都没有，
         上面的规则全落空，此前只靠几何兜底撑着，一旦兜底标记被撤销右栏就会闪出来 */
      '[data-wb-xq-scope] [class*="profiles__side"]{display:none!important;}',
      /* 个股 / 指数页（/S/*）是第四套命名：.container-lg.clearfix 里依次是
         左侧导航（约 190px，浮动）+ .stock__main（640，浮动）+ .stock__side（280，浮动）。
         这一页没有任何 col-- 类名，只能靠几何兜底，而兜底要求「从 body 往下每层
         ≥900px」——窗口窄于 900 时第一个节点就被刷掉，整页识别不到 */
      '[data-wb-xq-scope] [class*="stock__side"]{display:none!important;}',
      /* 主栏左侧压着浮动的导航，直接 float:none + width:auto 会让正文滑到导航底下。
         用 flow-root 建立 BFC：BFC 盒子不与浮动重叠，自动收窄成「导航右侧的剩余宽度」，
         同时不必写死导航宽度 */
      '[data-wb-xq-scope] [class*="stock__main"]' +
      '{width:auto!important;float:none!important;display:flow-root!important;}',
      '[data-wb-xq-scope] [class*="home__col--lf"]{width:auto!important;max-width:none!important;' +
      'flex:1 1 auto!important;float:none!important;}',
      /* 用户主页主内容列：侧栏被 CSS 隐藏后几何兜底测不到它（display:none 的列宽为 0），
         拉宽只能由 CSS 负责。只作用于容器的直接子元素，排除侧栏自身。
         max-width 与居中不在这里写死，由 wb-xq-wide-dyn 按「正文最大宽度」设置生成 */
      '[data-wb-xq-scope][class*="profiles__main__container"] > div:not([class*="profiles__side"])' +
      '{width:auto!important;flex:1 1 auto!important;float:none!important;}',
      /* 登录版首页：中间内容栏宽度可调（动态样式见 wb-xq-wide-dyn），默认拉满。
         外层容器 user__container 带 margin-right:-150px（外层按「占用 1000px」居中），
         1150px 的实际内容因此在容器中右偏 75px；隐藏右栏后不再需要这段负边距补偿，
         左右 auto 让容器真正居中。作用域偶尔会落在容器内部的包装层上（最近的大祖先
         不是 user__container），故同时匹配「包含作用域元素」的 user__container */
      '[data-wb-xq-scope][class*="user__container"],[data-wb-xq-home]' +
      '{margin-left:auto!important;margin-right:auto!important;}',
      /* 拆成独立一条：不支持 :has 的浏览器只会丢弃这条，不影响上一条 */
      '[class*="user__container"]:has([data-wb-xq-scope])' +
      '{margin-left:auto!important;margin-right:auto!important;}',
      '[data-wb-xq-scope] [class*="user__col--middle"] > div{max-width:none!important;}',
      '.seekball-container{display:none!important;}',
      /* 兜底标记：flex:1 拉宽 flex 主栏；grid-column 让 grid 主栏跨全行；
         float:none + width:auto 兼容 float/block 布局；互不冲突 */
      "[data-wb-xq-side]{display:none!important;}",
      "[data-wb-xq-main]{flex:1 1 auto!important;grid-column:1/-1!important;" +
      "width:auto!important;float:none!important;}",
      /* 原主栏是浮动列时，float:none 会丢失 BFC，内部 clearfix 的 clear:both
         会连外层更高的浮动（如个股页左侧 1380px 导航）一起清除，
         把行情区/图表整块推到导航下方（正文上方出现大片空白）→ 用 flow-root 重建 BFC 隔离 */
      '[data-wb-xq-main="block"]{display:flow-root!important;}'
    ].join("\n");
    document.head.appendChild(style);
  }

  // 撤掉本模块注入的两张样式表（模块关闭 / 黑名单生效时调用）
  function xqRemoveWideCss() {
    var ids = [XQ_STYLE_ID, XQ_DYN_ID];
    for (var i = 0; i < ids.length; i++) {
      var s = document.getElementById(ids[i]);
      if (s && s.parentNode) s.parentNode.removeChild(s);
    }
    xqDynStyle = null;
    xqWideCssDone = false; // 允许重新启用时再次注入
  }

  /* ---------------- 精确选择器的容器限定 ---------------- */
  var XQ_SCOPE_SEL = '[class*="home__col--rt"],[class*="user__col--middle"],' +
    '[class*="user__col--right"],[class*="user__col--rt"],[class*="profiles__side"],' +
    '[class*="stock__side"]';
  var XQ_SCOPE_UP = 4;   // 从列往上最多找 4 层容器

  // 找出这个列所属的「页面级布局层」：向上找最近一个宽度/高度都够大的祖先。
  // 不能只看 parentElement——右栏外面常还套一层（container > aside > col，
  // aside 只有 300px 宽），只看直接父级会判定失败、规则永不生效。
  // 命中后规则只在该容器子树内生效，弹窗/卡片里复用的同类名不受影响。
  function xqFindScope(col) {
    if (!col || !col.parentElement) return null;
    if (col.closest && col.closest(XQ_DENY_SEL)) return null;
    var cr = col.getBoundingClientRect();
    if (cr.width < 1 && cr.height < 1) return null; // 列本身不可见，没必要改
    var n = col.parentElement;
    var fallback = null;
    for (var i = 0; i < XQ_SCOPE_UP; i++) {
      if (!n || n === document.body || n === document.documentElement) return fallback;
      if (n.closest && n.closest(XQ_DENY_SEL)) return null;
      var r = n.getBoundingClientRect();
      if (r.width >= 900 && r.height >= 200) {
        // 登录版外壳 user__container 是带负右外边距的页面级容器：列与它之间若还
        // 夹着包装层，优先把作用域挂到 user__container，类名规则才能命中它
        var cls = String(n.className || "");
        if (cls.indexOf("user__container") >= 0) return n;
        if (!fallback) fallback = n;
      }
      n = n.parentElement;
    }
    return fallback;
  }

  // 已缓存的作用域是否仍可用：节点在线、标记还在、内部仍有可识别的列。
  // 稳定页面下这几个判断都不做整页查询，供看门狗替代周期完整 apply。
  function xqScopeValid() {
    var el = xqScopeEl;
    if (!el || !el.isConnected || el.getAttribute("data-wb-xq-scope") !== "1") return false;
    try {
      return !!(el.matches(XQ_SCOPE_SEL) || el.querySelector(XQ_SCOPE_SEL));
    } catch (e) {
      return false;
    }
  }

  function xqEnsureScope() {
    if (xqScopeValid()) return;
    var cols = document.querySelectorAll(XQ_SCOPE_SEL);
    for (var i = 0; i < cols.length; i++) {
      var holder = cols[i].closest ? cols[i].closest("[data-wb-xq-scope]") : null;
      if (holder) {
        xqScopeEl = holder;
        // 旧作用域可能挂在内部包装层上：补挂到外层 user__container，避免负外边距漏修
        var shell = holder.parentElement;
        for (var up = 0; shell && up < XQ_SCOPE_UP; up++, shell = shell.parentElement) {
          if (shell === document.body || shell === document.documentElement) break;
          if (String(shell.className || "").indexOf("user__container") >= 0) {
            if (!shell.hasAttribute("data-wb-xq-scope")) {
              shell.setAttribute("data-wb-xq-scope", "1");
            }
            xqScopeEl = shell;
            break;
          }
        }
        continue;
      }
      var scope = xqFindScope(cols[i]);
      if (scope) {
        scope.setAttribute("data-wb-xq-scope", "1");
        xqScopeEl = scope;
      }
    }
  }

  // 登录版首页外壳：站点给 user__container 设了 margin-right:-150px（1150px 容器
  // 按「占用 1000px」居中，实际整体右偏 75px 且可横向滑动）。作用域/几何标记都
  // 可能偶尔挂不到它身上，这里直接按结构识别并打标，保证负外边距始终被抵消
  function xqEnsureHomeShell() {
    if (xqHomeEl && xqHomeEl.isConnected &&
        xqHomeEl.getAttribute("data-wb-xq-home") === "1") return;
    if (xqHomeEl && !xqHomeEl.isConnected) xqHomeEl = null;
    var shells = document.querySelectorAll('[class*="user__container"]');
    for (var i = 0; i < shells.length; i++) {
      var el = shells[i];
      if (el.hasAttribute("data-wb-xq-home")) {
        xqHomeEl = el;
        continue;
      }
      if (el.querySelector('[class*="user__col--middle"],[class*="user__col--lf"],' +
          '[class*="home__col--rt"],[class*="user__col--right"]')) {
        el.setAttribute("data-wb-xq-home", "1");
        xqHomeEl = el;
      }
    }
  }

  // 清除全部标记（模块关闭/黑名单生效时还原原状）
  function xqMarkCleanup() {
    xqGeo.clearAll();
    var scopes = document.querySelectorAll("[data-wb-xq-scope]");
    for (var i = 0; i < scopes.length; i++) scopes[i].removeAttribute("data-wb-xq-scope");
    var homes = document.querySelectorAll("[data-wb-xq-home]");
    for (var j = 0; j < homes.length; j++) homes[j].removeAttribute("data-wb-xq-home");
    xqScopeEl = null;
    xqHomeEl = null;
    xqGeoUsed = false;
  }

  // 中间栏宽度 + 正文最大宽度：都在这里生成，改一次样式表会触发整页重算，
  // 所以内容没变就不重写 textContent（信息流页在滚动/触底加载时会被无谓重排）。
  //
  // 为什么需要「最大宽度」：隐藏右栏后主栏若跟着容器无上限撑开，容器本身是流式
  // 宽度（占满视口）时正文会一直顶到屏幕两侧——行长过长、阅读难受。这里给主栏
  // 一个版心宽度并水平居中，多出来的空间留白，而不是把字排满整屏。
  var XQ_MAX_WIDTH_DEFAULT = 1000;   // ≈ 雪球自身版心宽度，隐藏侧栏后比原 680 宽但不变形
  var XQ_MIDDLE_MIN = 300;           // 中间栏宽度低于此值等同「拉满」（面板标签已写明）
  var XQ_CAP_MIN = 400;              // 正文最大宽度低于此值等同「不限」
  // 被我们拉宽的主栏：几何兜底标记的、用户主页 / 个股页按类名放开的，
  // 以及精确类名页（匿名首页 / 帖子详情 / 登录版首页）的主内容列。
  var XQ_MAIN_SEL = '[data-wb-xq-main],' +
    '[data-wb-xq-scope][class*="profiles__main__container"] > div:not([class*="profiles__side"]),' +
    '[data-wb-xq-scope] [class*="stock__main"],' +
    '[data-wb-xq-scope] [class*="home__col--lf"],' +
    '[data-wb-xq-scope] [class*="article__main"]';
  // 帖子正文与信息流正文：仅在用户主动设置字号 / 行高时输出规则
  var XQ_READER_SEL = '[data-wb-xq-scope] [class*="timeline__item__content"],' +
    '[data-wb-xq-scope] [class*="timeline__item__forward__content"],' +
    '[data-wb-xq-scope] .content--detail,' +
    '[data-wb-xq-scope] [class*="article__main"] [class*="article__bd"],' +
    '[data-wb-xq-scope] [class*="article__main"] [class*="article__content"]';

  // 当前页生效的版心宽度：按页面类型优先取覆盖值，未设置（0 / <400）则跟随全局
  function xqResolveCap(m) {
    var cap = parseFloat(m.maxWidth);
    if (isNaN(cap)) cap = XQ_MAX_WIDTH_DEFAULT;
    var kind = xqPageKind(location.pathname);
    var key = kind === "post" ? "postWidth"
      : kind === "profile" ? "profileWidth"
      : kind === "stock" ? "stockWidth" : "";
    if (key) {
      var ov = parseFloat(m[key]);
      if (!isNaN(ov) && ov > XQ_CAP_MIN) return ov;
    }
    return cap;
  }

  function updateXqDynCss() {
    if (!document.head) return;
    var m = (config && config.modules.xueqiuWide) || {};
    var w = parseFloat(m.middleWidth);
    var cap = xqResolveCap(m);
    var sel = '[data-wb-xq-scope] [class*="user__col--middle"]';
    var mid = (w > XQ_MIDDLE_MIN)
      ? sel + '{width:' + w + 'px!important;max-width:none!important;flex:0 0 auto!important;float:none!important;}'
      : sel + '{width:auto!important;max-width:none!important;flex:1 1 auto!important;float:none!important;}';
    // cap <= 0 视为不限制（拉满），保留原行为
    var capCss = (cap > XQ_CAP_MIN)
      ? XQ_MAIN_SEL + '{max-width:' + cap + 'px!important;' +
        'margin-left:auto!important;margin-right:auto!important;}'
      : XQ_MAIN_SEL + '{max-width:none!important;}';
    // 登录版首页中间栏单独限宽：站点用 margin-left:180px 避让左侧固定导航，
    // 不能和普通主栏一样加 auto 外边距（否则正文会滑到导航底下）
    var midCap = (cap > XQ_CAP_MIN)
      ? sel + '{max-width:' + cap + 'px!important;}' : '';
    var extra = [];
    var readerFont = parseFloat(m.readerFontSize);
    var readerLine = parseFloat(m.readerLineHeight);
    if (readerFont > 0) {
      extra.push(XQ_READER_SEL + '{font-size:' + readerFont + 'px!important;}');
    }
    if (readerLine > 0) {
      extra.push(XQ_READER_SEL + '{line-height:' + readerLine + '!important;}');
    }
    var css = [mid, midCap, capCss].concat(extra).join("\n");
    if (xqDynStyle && xqDynStyle.__wbCss === css && document.head.contains(xqDynStyle)) {
      // 基样式若被站点移除后重建会排到动态样式后面，同优先级下会盖掉版心规则；
      // 发现顺序反了就搬回基样式之后
      var baseStyle = document.getElementById(XQ_STYLE_ID);
      if (baseStyle && (baseStyle.compareDocumentPosition(xqDynStyle) & 2)) {
        document.head.appendChild(xqDynStyle);
      }
      return;
    }
    if (!xqDynStyle || !document.head.contains(xqDynStyle)) {
      xqDynStyle = document.createElement("style");
      xqDynStyle.id = XQ_DYN_ID;
      document.head.appendChild(xqDynStyle);
    }
    xqDynStyle.textContent = css;
    xqDynStyle.__wbCss = css;
  }

  function applyXqWide() {
    if (!hostIs("xueqiu.com") || !document.body || document.hidden) return;
    if (!isModuleEnabledHere("xueqiuWide")) {
      // 关闭必须真还原：标记连同样式表一起撤下，否则右栏会一直隐藏到刷新页面
      xqMarkCleanup();
      xqRemoveWideCss();
      return;
    }
    ensureXqWideCss();
    xqEnsureScope();
    xqEnsureHomeShell();
    updateXqDynCss();
    // 用户正在滚动时（尤其是触底加载的瞬间）不做布局改写：
    // 此刻页面的滚动位置与虚拟列表正由站点自己的逻辑管理，我们改兄弟列的
    // display / 宽度会引起重排，容易把滚动位置带偏。停手 0.5s 后再补做。
    if (Date.now() - lastScrollAt < 500) return;
    var now = Date.now();
    // 复检很便宜（只有已标记的几个容器），单独 1s 节流：布局被站点翻转后
    // 能尽快撤销标记，不用等全量扫描的 2~4s 窗口
    if (now - xqCheckAt >= 1000 && (xqGeoUsed || xqDisplayDirty)) {
      xqCheckAt = now;
      // 复检放在这里而不是「精确选择器命中就提前 return」之后：
      // 否则 SPA 从启发式页面切到带精确类名的页面时，旧标记永远不会被复检
      xqGeo.revalidate(xqDisplayDirty);
      xqDisplayDirty = false;
    }
    // 精确选择器已经确认了页面级作用域时，不重复整页扫描。类名失效会让
    // xqScopeValid 变 false（看门狗随后补做），SPA 重渲染则由 MutationObserver
    // 触发；把兜底扫描留给真正没有精确规则命中的页面。
    if (xqScopeValid()) return;
    // 需要启发式扫描的页面按上一轮是否命中降到 2s / 4s
    if (now - xqScanAt < (xqScanHit ? 2000 : 4000)) return;
    xqScanAt = now;
    xqScanHit = xqGeo.scan();
    if (xqScanHit) xqGeoUsed = true;
  }

  // 周期看门狗：稳定页面只做 O(1) 判活与一次轻量作用域检查，不再每 3 秒执行
  // 完整 apply（多次 querySelectorAll + getBoundingClientRect）。仅在路由切换、
  // 样式表丢失、作用域失效或几何兜底需要复检时补做完整应用。
  function xqWideWatchdog() {
    if (!document.getElementById(HOST_ID)) return;
    var route = location.pathname + location.search;
    if (route !== xqWatchdogRoute) {
      xqWatchdogRoute = route;
      xqDisplayDirty = true;
      xqCheckAt = 0;
      xqScanAt = 0;
      xqScanHit = false;
      xqGeoUsed = false;
      xqScopeEl = null;
      xqHomeEl = null;
      wbSafeRun("xueqiuWide", applyXqWide);
      return;
    }
    if (!document.getElementById(XQ_STYLE_ID) || !document.getElementById(XQ_DYN_ID)) {
      wbSafeRun("xueqiuWide", applyXqWide);
      return;
    }
    if (!xqScopeValid() || xqGeoUsed) {
      wbSafeRun("xueqiuWide", applyXqWide);
    }
  }

  function cancelXqWideSchedule() {
    xqWideDebounced.cancel();
    xqWideFrame.cancel();
  }

  function scheduleXqWide() {
    xqWideDebounced();
  }

  // 变更相关性：信息流 / 正文 / 弹窗内部的更新不触发重排；作用域容器被换掉时
  // 即使变更落在忽略区域也要放行，交给回调里立刻补标
  function xqWideMutationsRelevant(records) {
    return mutationRelevant(records, {
      ignoreTargetSel: XQ_MUTATION_IGNORE_SEL,
      ignoreNodeSel: XQ_MUTATION_IGNORE_NODE_SEL,
      force: function () { return !!(xqScopeEl && !xqScopeEl.isConnected); }
    });
  }

  // 激活：注册周期任务 / 变更订阅 / 用户交互监听并应用；返回清理函数，
  // 停用时撤销任务监听并撤下全部样式与标记，页面还原
  function activateXqWide() {
    if (!hostIs("xueqiu.com")) return null;
    xqCheckAt = 0;
    xqScanAt = 0;
    xqScanHit = false;
    xqDisplayDirty = true;
    xqScopeEl = null;
    xqHomeEl = null;
    xqGeoUsed = false;
    xqWatchdogRoute = location.pathname + location.search;
    guardLastHref = location.href;
    guardLastY = window.pageYOffset || document.documentElement.scrollTop || 0;
    guardLastH = document.documentElement.scrollHeight || 0;
    guardLastHAt = Date.now();
    cancelGuardRestore();
    document.addEventListener("click", guardMarkUserAct, true);
    document.addEventListener("keydown", guardOnKeydown, true);
    document.addEventListener("wheel", guardOnUserScrollIntent, { passive: true });
    document.addEventListener("touchstart", guardOnUserScrollIntent, { passive: true });
    // 左侧导航精简属于同一模块能力，随模块一起注册周期任务 / 变更订阅
    var offNav = activateXqNav();
    var offResize = observeLayoutResize(function () {
      xqDisplayDirty = true;
      scheduleXqWide();
    });
    var offTask = everyTask(function () {
      if (!document.getElementById(HOST_ID)) return;
      wbSafeRun("xueqiuWide", xqWideWatchdog);
    }, 3000);
    var offMutation = onBodyMutation(function () {
      // 重渲染把布局容器换掉时 data-wb-xq-scope 会跟着消失，类名规则随即失效，
      // 右栏会露出来直到下一轮防抖（500ms）才补回来——这正是「偶尔闪一下」的来源。
      // isConnected 是 O(1)，发现旧容器已脱离文档就当场补标记，不等防抖。
      if (xqScopeEl && !xqScopeEl.isConnected) {
        wbSafeRun("xueqiuWide", function () {
          ensureXqWideCss();
          xqEnsureScope();
        });
      }
      scheduleXqWide();
    }, xqWideMutationsRelevant);
    wbSafeRun("xueqiuWide", applyXqWide);
    return function () {
      if (typeof offNav === "function") offNav();
      offResize();
      offTask();
      offMutation();
      document.removeEventListener("click", guardMarkUserAct, true);
      document.removeEventListener("keydown", guardOnKeydown, true);
      document.removeEventListener("wheel", guardOnUserScrollIntent, { passive: true });
      document.removeEventListener("touchstart", guardOnUserScrollIntent, { passive: true });
      cancelXqWideSchedule();
      cancelGuardRestore();
      wbSafeRun("xueqiuWide", function () {
        xqMarkCleanup();
        xqRemoveWideCss();
      });
    };
  }

  /* ---------------- 防页面自动跳顶（内嵌于雪球模块，随模块开关生效） ----------------
   * 雪球用户主页滚到列表底部会整块重渲染，文档高度瞬间塌陷，浏览器把
   * scrollTop 夹回 0 —— 页面「自己跳回顶部」，全过程没有任何 scrollTo /
   * scrollTop 赋值，油猴侧无法提前拦截，只能事后还原。判定条件（全部满足
   * 才动手）：
   *   1) 一次滚动里位置下坠超过跳顶阈值（默认 1200px）；落到顶部 60px 内，
   *      或长信息流虚拟化导致的非零落点（部分回退）；
   *   2) 文档高度同时塌陷：回到顶部要求「下坠距离的一半」以上，非零落点要求
   *      「下坠距离的 80% 且至少 1200px」——这是区分「站点重渲染」与「用户把
   *      滚动条拖回顶部 / 惯性回弹」的唯一可靠信号：后者位置同样一次归零，
   *      但文档高度不变，不该被抢回来；
   *   3) 不是我们自己（悬浮球/菜单）发起的回顶（guardSelfAt）；
   *   4) 最近静默时间（默认 800ms）内用户没按过 Home / 点过明确的回顶控件；
   *      普通点赞 / 展开等点击不再抑制还原；
   *   5) 地址没变（排除跳转与 SPA 路由切换）；
   *   6) 页面可见。
   * 还原最多重试约 1.2s：站点重渲染期间文档高度可能暂时为 0，一次性
   * scrollTo 会被夹住，必须等内容恢复后再补位；重试期间用户滚轮 / 触摸 / 按键
   * 操作会立刻取消还原，避免和用户抢滚动条。
   * ========================================================== */
  var guardLastY = 0;       // 上一次已知滚动位置
  var guardLastH = 0;       // 上一次已知文档高度（判定是否真的塌陷）
  var guardLastActAt = 0;   // 最近一次用户主动交互（点击 / 按键）时间
  var guardLastHref = "";   // 最近一次已知地址
  var guardBusy = false;    // 正在还原，期间不处理自身产生的滚动
  var guardTripped = 0;     // 命中次数（仅用于首次提示）
  var guardRestoreTimer = null;
  var guardLastHAt = 0;     // 上次采样文档高度的时刻（滚动中限频读取）

  function guardScheduleRestore(fn, ms) {
    if (guardRestoreTimer) clearTimeout(guardRestoreTimer);
    guardRestoreTimer = setTimeout(function () {
      guardRestoreTimer = null;
      fn();
    }, ms);
  }

  function cancelGuardRestore() {
    if (guardRestoreTimer) {
      clearTimeout(guardRestoreTimer);
      guardRestoreTimer = null;
    }
    guardBusy = false;
  }

  function guardRestore(targetY) {
    guardBusy = true;
    var tries = 0;
    var href = location.href;
    (function restore() {
      if (!isModuleEnabledHere("xueqiuWide") || location.href !== href) {
        guardBusy = false;
        return;
      }
      tries++;
      window.scrollTo(0, targetY);
      var y = window.pageYOffset || document.documentElement.scrollTop || 0;
      if (Math.abs(y - targetY) > 8 && tries < 12) { guardScheduleRestore(restore, 100); return; }
      guardScheduleRestore(function () {
        guardBusy = false;
        if (location.href !== href) return;
        guardLastY = window.pageYOffset || document.documentElement.scrollTop || 0;
        guardLastH = document.documentElement.scrollHeight || 0;
        guardLastHAt = Date.now();
      }, 200);
    })();
  }

  // 用户在自己的滚动行为里（滚轮 / 触摸 / 方向键）立刻放弃还原，
  // 否则站点内容还没恢复时，游客侧会连续 1.2s 反复 scrollTo 把用户拽回去
  function guardAbortByUser() {
    if (!guardBusy && !guardRestoreTimer) return;
    cancelGuardRestore();
    guardLastY = window.pageYOffset || document.documentElement.scrollTop || 0;
    guardLastH = document.documentElement.scrollHeight || 0;
    guardLastHAt = Date.now();
    guardLastHref = location.href;
  }

  function guardOnScroll() {
    // 生效判定必须排在读布局之前：scroll 事件在每个站点、每次滚动都会分发到这里，
    // 而 documentElement.scrollHeight 是一次强制布局计算。判定放在后面，等于让
    // 所有网站为雪球模块的一次布局读取买单——无限流页面上会和站点自身渲染抢主线程
    if (!config || document.hidden || !isModuleEnabledHere("xueqiuWide")) return;
    var gm = config.modules.xueqiuWide || {};
    if (gm.jumpGuard === false) return; // 面板开关关闭时不拦截跳顶
    var minJump = (typeof gm.minJump === "number" && isFinite(gm.minJump)) ? gm.minJump : 1200;
    var quietMs = (typeof gm.quietMs === "number" && isFinite(gm.quietMs)) ? gm.quietMs : 800;
    var y = window.pageYOffset || document.documentElement.scrollTop || 0;
    var now = Date.now();
    var prevY = guardLastY, prevH = guardLastH;
    guardLastY = y;
    if (guardBusy) {
      if (now - guardLastHAt >= 250) {
        guardLastH = document.documentElement.scrollHeight || 0;
        guardLastHAt = now;
      }
      return;
    }
    if (location.href !== guardLastHref) {
      guardLastHref = location.href;
      guardLastH = document.documentElement.scrollHeight || 0;
      guardLastHAt = now;
      return;
    }
    // 普通滚动不读 scrollHeight（会触发布局计算），每 250ms 采一次高度作为
    // 基线；只有出现足够大的下坠（疑似被站点夹回顶部）才即时读高度判定塌陷。
    if (prevY - y < minJump) {
      if (now - guardLastHAt >= 250) {
        guardLastH = document.documentElement.scrollHeight || 0;
        guardLastHAt = now;
      }
      return;
    }
    var h = document.documentElement.scrollHeight || 0;
    guardLastH = h;
    guardLastHAt = now;
    // 位置下坠 + 文档高度同步塌陷才认定是站点重渲染（阈值判定在纯函数里，可单测）
    if (!xqJumpShouldRestore(prevY, y, prevH, h, minJump)) return;
    if (Date.now() - guardSelfAt < 2000) return;            // 我们自己的回顶
    if (Date.now() - guardLastActAt < quietMs) return;      // 用户刚按过 Home / 点过回顶控件
    guardTripped++;
    wbDebug("xueqiuWide", "阻止页面自动跳顶", { fromY: prevY, heightDrop: prevH - h });
    guardRestore(prevY);
    if (guardTripped === 1) toast("已阻止页面自动跳回顶部");
  }

  // 只有「明确想回到顶部」的操作才进入静默：Home / Ctrl+Home，或点了文字 /
  // 语义类名明确的回顶控件。普通点击（点赞 / 展开 / 评论）不应让防跳顶失效
  function guardIsTopIntent(e) {
    if (!e) return false;
    if (e.type === "keydown") return e.key === "Home";
    var t = e.target;
    var el = t && t.nodeType === 1 ? t : (t && t.parentElement);
    var btn = el && el.closest ? el.closest("a,button,[role='button']") : null;
    if (!btn) return false;
    var txt = String(btn.textContent || "").replace(/\s+/g, "");
    if (txt.indexOf("顶部") >= 0 && txt.length <= 16) return true;
    var meta = [
      btn.id, btn.className, btn.getAttribute("title"), btn.getAttribute("aria-label")
    ].join(" ");
    return /(back[-_ ]?to[-_ ]?top|go[-_ ]?top|scroll[-_ ]?top|return[-_ ]?top)/i.test(meta);
  }

  function guardMarkUserAct(e) {
    if (guardIsTopIntent(e)) guardLastActAt = Date.now();
  }

  function guardOnKeydown(e) {
    if (guardBusy) guardAbortByUser();
    guardMarkUserAct(e);
  }

  function guardOnUserScrollIntent() {
    if (guardBusy) guardAbortByUser();
  }

  /* ---------------- 面板诊断动作：输出布局 / 导航 / 防跳顶状态 ---------------- */
  function xqRectBrief(el) {
    if (!el) return null;
    var r = el.getBoundingClientRect();
    return { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) };
  }

  function xqCollectDiag() {
    var m = (config && config.modules && config.modules.xueqiuWide) || {};
    var kind = xqPageKind(location.pathname);
    var mainSel = "[data-wb-xq-main]," +
      "[data-wb-xq-scope][class*=\"profiles__main__container\"] > div:not([class*=\"profiles__side\"])," +
      "[data-wb-xq-scope] [class*=\"stock__main\"]," +
      "[data-wb-xq-scope] [class*=\"home__col--lf\"]," +
      "[data-wb-xq-scope] [class*=\"article__main\"]";
    var mainEl = null;
    try { mainEl = document.querySelector(mainSel); } catch (e) { mainEl = null; }
    var mainRect = xqRectBrief(mainEl);
    var mainStyle = null;
    try {
      if (mainEl) {
        var cs = getComputedStyle(mainEl);
        mainStyle = { display: cs.display, maxWidth: cs.maxWidth };
      }
    } catch (e) { mainStyle = null; }
    var sides = document.querySelectorAll(
      "[class*=\"stock__side\"],[class*=\"profiles__side\"],[class*=\"user__col--right\"]," +
      "[class*=\"user__col--rt\"],[class*=\"home__col--rt\"],[data-wb-xq-side]");
    var visibleSides = 0;
    for (var i = 0; i < sides.length; i++) {
      var r = sides[i].getBoundingClientRect();
      if (r.width > 0 && r.height > 0 && getComputedStyle(sides[i]).display !== "none") visibleSides++;
    }
    var settings = {};
    for (var k in m) {
      if (Object.prototype.hasOwnProperty.call(m, k)) settings[k] = m[k];
    }
    return {
      time: new Date().toISOString(),
      url: location.href,
      version: wbVersion(),
      viewport: {
        innerWidth: window.innerWidth || 0,
        clientWidth: document.documentElement ? document.documentElement.clientWidth : 0,
        devicePixelRatio: window.devicePixelRatio || 1
      },
      page: { kind: kind, pathname: location.pathname, effectiveCap: xqResolveCap(m) },
      module: {
        enabledHere: isModuleEnabledHere("xueqiuWide"),
        settings: settings
      },
      layout: {
        scope: xqScopeEl ? {
          connected: xqScopeEl.isConnected,
          className: String(xqScopeEl.className || "").slice(0, 120),
          rect: xqRectBrief(xqScopeEl)
        } : null,
        main: { className: mainEl ? String(mainEl.className || "").slice(0, 120) : null,
                rect: mainRect, style: mainStyle },
        visibleSides: visibleSides,
        marks: {
          scope: document.querySelectorAll("[data-wb-xq-scope]").length,
          side: document.querySelectorAll("[data-wb-xq-side]").length,
          main: document.querySelectorAll("[data-wb-xq-main]").length,
          done: document.querySelectorAll("[data-wb-xq-done]").length,
          home: document.querySelectorAll("[data-wb-xq-home]").length
        },
        styles: {
          base: !!document.getElementById(XQ_STYLE_ID),
          dyn: !!document.getElementById(XQ_DYN_ID)
        }
      },
      nav: {
        activeLabels: typeof xqnavActiveLabels === "function" ? xqnavActiveLabels() : [],
        boxConnected: !!(xqnavBox && xqnavBox.isConnected),
        box: xqRectBrief(xqnavBox),
        marks: document.querySelectorAll("[data-wb-xqnav]").length
      },
      guard: {
        busy: guardBusy,
        tripped: guardTripped,
        lastY: guardLastY,
        lastH: guardLastH,
        lastActAt: guardLastActAt
      }
    };
  }

  function xqLogDiag() {
    var snap = xqCollectDiag();
    var txt = JSON.stringify(snap, null, 1);
    try { console.log("[网页助手][雪球诊断]\n" + txt); } catch (e) { /* ignore */ }
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        var p = navigator.clipboard.writeText(txt);
        if (p && p.catch) p.catch(function () { /* ignore */ });
      }
    } catch (e) { /* ignore */ }
    return snap;
  }

  defineModule({
    id: "xueqiuWide",
    label: "雪球优化（隐藏右侧栏 / 精简左侧导航 / 防跳顶）",
    icon: "📈",
    hosts: ["xueqiu.com"],
    // middleWidth：登录版首页中间栏宽度，0 = 自动拉满（只作用于 user__col--middle）
    // maxWidth：全局版心宽度，0 = 不限制（拉满容器）
    // postWidth / profileWidth / stockWidth：按页面类型覆盖版心，0 = 跟随全局
    // jumpGuard / minJump / quietMs：防页面自动跳顶开关与判定阈值（默认 1200px / 800ms）
    // hideSideNav：精简左侧导航总开关（原独立 xueqiuNav 模块并入后的开关）
    // hideNav*：各导航入口独立开关；readerFontSize / readerLineHeight：阅读排版（0 = 站点默认）
    defaults: {
      middleWidth: 0, maxWidth: 1000,
      postWidth: 0, profileWidth: 0, stockWidth: 0,
      jumpGuard: true, minJump: 1200, quietMs: 800,
      hideSideNav: true,
      hideNavMarket: true, hideNavFund: true, hideNavPrivate: true,
      hideNavAssets: true, hideNavCreator: true,
      readerFontSize: 0, readerLineHeight: 0
    },
    migrate: function (m, ctx) {
      // 旧版独立 xueqiuNav 模块（2.36 前）的开关 / 黑名单并入 hideSideNav，已有新键优先
      var nav = ctx.legacyModules && ctx.legacyModules.xueqiuNav;
      if (nav && typeof nav === "object" && m.hideSideNav === undefined) {
        var navOn = parseBoolCompat(nav.enabled);
        if (navOn === false || ctx.hostsHit(nav.blacklist)) m.hideSideNav = false;
      }
      // 旧版独立 scrollGuard 模块（2.7 前）的开关 / 阈值并入新设置，已有新键优先
      var guard = ctx.legacyModules && ctx.legacyModules.scrollGuard;
      if (!guard || typeof guard !== "object") return m;
      if (m.jumpGuard === undefined) {
        var sgOn = parseBoolCompat(guard.enabled);
        if (sgOn === false || ctx.hostsHit(guard.blacklist)) m.jumpGuard = false;
      }
      if (m.minJump === undefined && guard.minJump !== undefined) m.minJump = guard.minJump;
      if (m.quietMs === undefined && guard.quietMs !== undefined) m.quietMs = guard.quietMs;
      return m;
    },
    activate: activateXqWide,
    refresh: function () {
      xqDisplayDirty = true;
      xqWatchdogRoute = location.pathname + location.search;
      applyXqWide();
      refreshXqNav();
      guardLastHref = location.href;
      guardLastY = window.pageYOffset || document.documentElement.scrollTop || 0;
      guardLastH = document.documentElement.scrollHeight || 0;
      guardLastHAt = Date.now();
    },
    onScroll: function () { guardOnScroll(); },
    onResize: function () {
      // 跨过响应式断点后主栏的 display 可能换掉，复检时重新判定
      xqDisplayDirty = true;
      scheduleXqWide();
    },
    settings: [
      // 拉宽后正文的版心宽度：容器是流式宽度时不设上限会让文字顶到屏幕两侧。
      // 两个下限（300 / 400）与 updateXqDynCss 里的判定共用同一组常量
      { key: "middleWidth", label: "登录版首页中间栏宽度 (px，0=自动拉满，≥300 生效)：", min: 0, max: 1600, step: 10 },
      { key: "maxWidth", label: "正文最大宽度 / 全局版心 (px，0=不限，≥400 生效)：", min: 0, max: 2400, step: 50 },
      { key: "postWidth", label: "帖子详情页宽度覆盖 (px，0=跟随全局，≥400 生效)：", min: 0, max: 2400, step: 50 },
      { key: "profileWidth", label: "用户主页宽度覆盖 (px，0=跟随全局，≥400 生效)：", min: 0, max: 2400, step: 50 },
      { key: "stockWidth", label: "个股 / 指数页宽度覆盖 (px，0=跟随全局，≥400 生效)：", min: 0, max: 2400, step: 50 },
      { key: "jumpGuard", label: "防页面自动跳顶", type: "boolean" },
      { key: "minJump", label: "跳顶判定下坠阈值 (px)：", min: 400, max: 8000, step: 100 },
      { key: "quietMs", label: "回顶操作后静默 (ms，仅 Home / 回顶按钮)：", min: 0, max: 3000, step: 100 },
      { key: "hideSideNav", label: "精简左侧导航（总开关）", type: "boolean" },
      { key: "hideNavMarket", label: "隐藏左侧导航「行情」", type: "boolean" },
      { key: "hideNavFund", label: "隐藏左侧导航「基金」", type: "boolean" },
      { key: "hideNavPrivate", label: "隐藏左侧导航「私募」", type: "boolean" },
      { key: "hideNavAssets", label: "隐藏左侧导航「我的资产」", type: "boolean" },
      { key: "hideNavCreator", label: "隐藏左侧导航「创作者中心」", type: "boolean" },
      { key: "readerFontSize", label: "阅读正文字号 (px，0=默认，1–24 生效)：", min: 0, max: 24, step: 1 },
      { key: "readerLineHeight", label: "阅读正文行高倍率 (0=默认，如 1.8)：", min: 0, max: 3, step: 0.1 }
    ],
    actions: [
      { id: "diag", label: "输出雪球布局诊断（Console + 剪贴板）", run: function () { xqLogDiag(); } }
    ]
  });
