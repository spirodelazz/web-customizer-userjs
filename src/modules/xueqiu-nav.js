  /* ==========================================================
   * 十三、雪球优化：精简左侧导航（并入 modules.xueqiuWide，不再单独注册模块）
   * 隐藏左侧导航里的「行情 / 基金 / 私募 / 我的资产 / 创作者中心」入口
   * ----------------------------------------------------------
   * 雪球优化与左侧导航精简是同一套雪球站点优化能力，面板只保留一个
   * xueqiuWide 模块开关，生命周期随 xueqiuWide 一起激活 / 还原。
   * 为什么不写成一条按类名的 CSS：这些入口属于登录版左侧导航，类名是 CSS
   * Module 的 hash（UserNav_xxx__item_1a2b3 这种），每次发版都会变；而入口的
   * 文字是用户能看到的稳定契约。所以定位只用文字 + 几何，不碰类名。
   * 两步定位：
   * 1) 找「导航列」：用只在个人导航里出现的标签（我的消息 / 我的资产 /
   *    创作者中心）做锚点，取这几个文字的最近公共祖先，再用「够窄、够高」
   *    校验。顶部标签栏里同样有「基金 / 私募」「自选」，但它们的公共祖先不是
   *    这条窄列，校验会直接否掉，因此不会被误摘。
   * 2) 在列内按文字找行：行元素取「文字仍等于该标签」的最外层祖先——图标
   *    内联、计数徽标再多包一层时都能整行隐藏，不会留下半行空白。
   * 隐藏靠 data-wb-xqnav 标记 + 一张样式表；模块关闭时标记与样式一并撤下，
   * 入口原样恢复。雪球是 SPA，换页后导航会重渲染，由定时器 + MutationObserver
   * 重新打标；导航列已定位时只监听列内部的元素变化，列被替换时自动重新定位。
   * ========================================================== */
  var XQNAV_STYLE_ID = "wb-xq-nav-style";

  // 可独立开关的导航入口（配置键在模块 settings 中声明）
  var XQNAV_ENTRIES = [
    { key: "hideNavMarket", label: "行情" },
    { key: "hideNavFund", label: "基金" },
    { key: "hideNavPrivate", label: "私募" },
    { key: "hideNavAssets", label: "我的资产" },
    { key: "hideNavCreator", label: "创作者中心" }
  ];
  // 只在个人导航里出现的标签，仅用于定位导航列本身（不做隐藏）
  var XQNAV_ANCHOR = ["我的消息", "我的资产", "创作者中心"];
  // 锚点被站点改名时用来兜底识别导航列的已知入口文字（全部入口 + 锚点）
  var XQNAV_KNOWN = (function () {
    var base = ["我的消息"].concat(XQNAV_ANCHOR);
    for (var i = 0; i < XQNAV_ENTRIES.length; i++) base.push(XQNAV_ENTRIES[i].label);
    var out = [];
    for (var j = 0; j < base.length; j++) {
      if (out.indexOf(base[j]) < 0) out.push(base[j]);
    }
    return out;
  })();

  var XQNAV_ROW_H = 64;       // 单个入口行的高度上限，超过就是整块容器而不是行
  var XQNAV_TAIL = 12;        // 行文字允许比标签多出的字数（未读数、金额等）
  var XQNAV_COL_MAX_W = 360;  // 导航列宽度上限
  var XQNAV_COL_MIN_W = 60;
  var XQNAV_COL_MIN_H = 120;  // 竖向列表才够高，太矮的多半是弹层里的零散链接
  var XQNAV_UP = 6;           // 命中文本后向上收集祖先的层数上限
  var XQNAV_TEXT_MAX = 32;    // 超过这个长度不可能是导航入口文字，直接跳过
  var XQNAV_MAX_TEXT_NODES = 20000; // 单次扫描的文本节点上限，防异常长页面拖死
  var XQNAV_FALLBACK_MAX_HITS = 120; // 兜底扫描每个标签最多处理的命中条目（导航通常靠前）

  var xqnavBox = null;      // 最近一次确认的导航列（站点重渲染会换节点，用 isConnected 判活）
  var xqnavFrame = wbRafThrottle(function () {
    wbSafeRun("xueqiuWide", function () { xqnavApply(true); });
  });
  var xqnavDebounced = wbDebounce(function () {
    xqnavFrame();
  }, 400);
  var xqnavFindMiss = 0;    // 连续没找到导航列的次数（用于退避）
  var xqnavNextFindAt = 0;  // 下一次允许整页查找的时间点
  var xqnavLastScanAt = 0;  // 上次实际扫描导航列的时刻
  var xqnavWatchdogRoute = ""; // 上次看门狗观察到的路径

  // 文本归一与「这段文字是不是这个入口」的判定在 core/util.js（可在 Node 里单测）
  // 只保留最内层：外层包装的文字和子孙相同，隐藏它等于隐藏整个导航列
  function xqnavInnermost(el) {
    var t = xqnavText(el);
    for (var i = 0; i < el.children.length; i++) {
      if (xqnavText(el.children[i]) === t) return false;
    }
    return true;
  }

  // 一次性扫出「文本命中这些标签」的元素候选。
  // 旧实现是对整页每个 a/button/span/div/… 逐个读 textContent——读的是整棵子树，
  // 信息流页上等于几千次字符串拼接 × 3 个标签，每 3 秒一轮。改成走文本节点：
  // 只读短文本节点（导航文字都很短），命中后才往上收有限几层，代价与「这段文字
  // 出现几次」成正比，而不是与元素总数成正比。
  function xqnavScanText(root, labels) {
    var hits = {};
    for (var i = 0; i < labels.length; i++) hits[labels[i]] = [];
    var push = function (label, el) {
      if (el && hits[label].indexOf(el) < 0) hits[label].push(el);
    };
    var walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null);
    var node, seen = 0;
    while ((node = walker.nextNode())) {
      var raw = String(node.nodeValue || "");
      // 脚本 / 样式里的 JSON、CSS 往往很大，既不可能承载导航入口，也会让
      // 逐节点清洗白白付出大量正则成本，直接跳过。
      if (!raw || raw.length > XQNAV_TEXT_MAX * 4) continue;
      var parent = node.parentElement;
      if (parent && parent.closest && parent.closest(XQ_MUTATION_IGNORE_NODE_SEL)) continue;
      if (++seen > XQNAV_MAX_TEXT_NODES) break;
      var t = xqnavText(node);
      if (!t || t.length > XQNAV_TEXT_MAX) continue;
      for (var k = 0; k < labels.length; k++) {
        var label = labels[k];
        // 整段文本就是标签，或只是标签的一段（文字被拆在多个子节点里）
        if (t.indexOf(label) !== 0 && label.indexOf(t) !== 0) continue;
        var el = node.parentElement, hops = 0;
        // 往上收：图标、未读数、金额包在外层时祖先的整段文字仍匹配标签；
        // 文字被拆成多个子节点时（「我的」「消息」两个 span），只有祖先把两段拼
        // 起来才匹配，所以这里逐层判断而不是只看直接父级
        while (el && hops <= XQNAV_UP) {
          if (xqnavMatches(el, label, XQNAV_TAIL)) push(label, el);
          el = el.parentElement;
          hops++;
        }
      }
    }
    return hits;
  }

  function xqnavLeavesFrom(all) {
    // 只保留最内层：外层包装的文字和子孙相同，隐藏它等于隐藏整个导航列
    all = all || [];
    var out = [];
    for (var i = 0; i < all.length; i++) {
      var hasInner = false;
      for (var j = 0; j < all.length; j++) {
        if (all[j] !== all[i] && all[i].contains(all[j])) { hasInner = true; break; }
      }
      if (!hasInner && xqnavInnermost(all[i])) out.push(all[i]);
    }
    return out;
  }

  function xqnavCommonAncestor(a, b) {
    var n = a;
    while (n) {
      if (n.contains(b)) return n;
      n = n.parentElement;
    }
    return null;
  }

  // 候选导航列校验：尺寸够窄够高、且不位于弹窗 / 浮层内部
  function xqnavBoxValid(box) {
    if (!box || box === document.body || box === document.documentElement) return false;
    if (box.closest && box.closest(XQ_DENY_SEL)) return false;
    var r = box.getBoundingClientRect();
    return r.width >= XQNAV_COL_MIN_W && r.width <= XQNAV_COL_MAX_W &&
      r.height >= XQNAV_COL_MIN_H;
  }

  // 主定位：锚点标签的最近公共祖先 + 几何校验
  function xqnavFindBoxByAnchors() {
    var hits = xqnavScanText(document.body, XQNAV_ANCHOR);
    var leaves = [];
    for (var k = 0; k < XQNAV_ANCHOR.length; k++) {
      var label = XQNAV_ANCHOR[k];
      // 同一段文字会命中外层包装，取最内层那个（不包含其他同标签命中项）
      var pick = xqnavLeavesFrom(hits[label])[0] || null;
      if (pick) leaves.push(pick);
    }
    // 至少两个不同锚点才认：单个锚点无从判断「公共祖先」是不是导航列
    if (leaves.length < 2) return null;
    var box = leaves[0];
    for (var c = 1; c < leaves.length; c++) {
      box = xqnavCommonAncestor(box, leaves[c]);
      if (!box) return null;
    }
    return xqnavBoxValid(box) ? box : null;
  }

  // 兜底定位：站点改掉「我的消息 / 我的资产 / 创作者中心」里的部分文案时，
  // 改为收集所有已知入口文字命中的祖先容器，选包含已知入口种类最多、面积最小的窄高列。
  function xqnavFindBoxByKnown() {
    var hits = xqnavScanText(document.body, XQNAV_KNOWN);
    var leavesByLabel = {};
    var label;
    var i, k;
    for (i = 0; i < XQNAV_KNOWN.length; i++) {
      label = XQNAV_KNOWN[i];
      // 信息流里也可能出现「基金」等普通文字：只看前若干个命中，避免长页面
      // 因大量无关文本做 O(n²) 去重与布局读取（导航列通常位于 DOM 前部）
      var raw = hits[label] || [];
      if (raw.length > XQNAV_FALLBACK_MAX_HITS) raw = raw.slice(0, XQNAV_FALLBACK_MAX_HITS);
      leavesByLabel[label] = xqnavLeavesFrom(raw);
    }
    var candidates = [];
    var validCache = [];
    var isValid = function (el) {
      for (var v = 0; v < validCache.length; v++) {
        if (validCache[v].el === el) return validCache[v].ok;
      }
      var ok = xqnavBoxValid(el);
      validCache.push({ el: el, ok: ok });
      return ok;
    };
    var addCandidate = function (el) {
      if (!el || candidates.indexOf(el) >= 0) return;
      if (isValid(el)) candidates.push(el);
    };
    for (i = 0; i < XQNAV_KNOWN.length; i++) {
      var leaves = leavesByLabel[XQNAV_KNOWN[i]];
      for (k = 0; k < leaves.length && candidates.length < 120; k++) {
        var n = leaves[k];
        for (var up = 0; n && n !== document.body && up <= XQNAV_UP + 2; up++) {
          addCandidate(n);
          n = n.parentElement;
        }
      }
    }
    var best = null, bestCount = 0, bestArea = Infinity;
    for (i = 0; i < candidates.length; i++) {
      var box = candidates[i];
      var count = 0;
      for (k = 0; k < XQNAV_KNOWN.length; k++) {
        var list = leavesByLabel[XQNAV_KNOWN[k]];
        for (var j = 0; j < list.length; j++) {
          if (box.contains(list[j])) { count++; break; }
        }
      }
      if (count < 2) continue;
      var r = box.getBoundingClientRect();
      var area = r.width * r.height;
      if (count > bestCount || (count === bestCount && area < bestArea)) {
        best = box;
        bestCount = count;
        bestArea = area;
      }
    }
    return best;
  }

  // 找导航列：优先锚点，站点改文案后回退到已知入口几何聚类
  function xqnavFindBox() {
    return xqnavFindBoxByAnchors() || xqnavFindBoxByKnown();
  }

  function xqnavEnsureCss() {
    if (!document.head) return;
    if (document.getElementById(XQNAV_STYLE_ID)) return;
    var style = document.createElement("style");
    style.id = XQNAV_STYLE_ID;
    style.textContent = '[data-wb-xqnav="1"]{display:none!important;}';
    document.head.appendChild(style);
  }

  // 从命中的文字往上找行：文字仍等于该标签、且高度仍在单行范围内的最外层祖先
  function xqnavRow(leaf, box, label) {
    var row = leaf, n = leaf.parentElement;
    while (n && n !== box && xqnavMatches(n, label, XQNAV_TAIL)) {
      if (n.getBoundingClientRect().height > XQNAV_ROW_H) break;
      row = n;
      n = n.parentElement;
    }
    return row;
  }

  // urgent：本轮由 DOM 变化 / 配置变化触发（有真实信号），可以越过退避窗口；
  // 周期任务没有信号，连续找不到时按 3→6→12→15s 退避，避免在未登录的页面上
  // 每 3 秒整页扫一次
  // 当前应隐藏的入口标签：hideSideNav 是总开关，各入口布尔项默认开启
  function xqnavActiveLabels() {
    var m = (config && config.modules && config.modules.xueqiuWide) || {};
    if (m.hideSideNav === false) return [];
    var out = [];
    for (var i = 0; i < XQNAV_ENTRIES.length; i++) {
      if (m[XQNAV_ENTRIES[i].key] !== false) out.push(XQNAV_ENTRIES[i].label);
    }
    return out;
  }

  // 模块关闭、黑名单生效或面板关闭「精简左侧导航」时都不打标
  function xqnavWanted() {
    if (!isModuleEnabledHere("xueqiuWide")) return false;
    return xqnavActiveLabels().length > 0;
  }

  function xqnavApply(urgent) {
    if (!hostIs("xueqiu.com") || !document.body || document.hidden) return;
    if (!xqnavWanted()) {
      xqnavRestore();
      return;
    }
    var activeLabels = xqnavActiveLabels();
    xqnavEnsureCss();
    if (!xqnavBox || !xqnavBox.isConnected) {
      var now = Date.now();
      if (now < xqnavNextFindAt) return; // 退避窗口内不整页扫
      var hadBox = !!xqnavBox;
      xqnavBox = xqnavFindBox();
      if (!xqnavBox) {
        xqnavFindMiss = Math.min(xqnavFindMiss + 1, 4);
        var base = (urgent && (hadBox || xqnavFindMiss < 3)) ? 1500 : 4000;
        xqnavNextFindAt = now + Math.min(30000, base * Math.pow(2, xqnavFindMiss - 1));
        wbDebug("xueqiuWide", "未找到导航列", { miss: xqnavFindMiss, retryInMs: xqnavNextFindAt - now });
        return;
      }
      wbDebug("xueqiuWide", "定位到导航列");
      xqnavFindMiss = 0;
      xqnavNextFindAt = 0;
    }
    xqnavLastScanAt = Date.now();
    // 一次 TreeWalker 同时收集当前启用的隐藏标签，避免每个标签各遍历整棵导航子树
    var hits = xqnavScanText(xqnavBox, activeLabels);
    var keep = [];
    for (var i = 0; i < activeLabels.length; i++) {
      var label = activeLabels[i];
      var leaves = xqnavLeavesFrom(hits[label]);
      for (var j = 0; j < leaves.length; j++) {
        var row = xqnavRow(leaves[j], xqnavBox, label);
        if (!row) continue;
        if (keep.indexOf(row) < 0) keep.push(row);
        if (row.getAttribute("data-wb-xqnav") !== "1") {
          row.setAttribute("data-wb-xqnav", "1");
        }
      }
    }
    // 清理不再需要的旧标记（关闭某个入口，或入口文案变化后旧行匹配不到）
    var marked = xqnavBox.querySelectorAll("[data-wb-xqnav]");
    for (var m = 0; m < marked.length; m++) {
      if (keep.indexOf(marked[m]) < 0) marked[m].removeAttribute("data-wb-xqnav");
    }
  }

  // 关闭 / 黑名单生效时还原：撤标记、撤样式，入口重新出现在原位
  function xqnavRestore() {
    var marked = document.querySelectorAll("[data-wb-xqnav]");
    for (var i = 0; i < marked.length; i++) marked[i].removeAttribute("data-wb-xqnav");
    var style = document.getElementById(XQNAV_STYLE_ID);
    if (style && style.parentNode) style.parentNode.removeChild(style);
    xqnavBox = null;
    xqnavFindMiss = 0;
    xqnavNextFindAt = 0; // 重新启用时立刻可以查
    xqnavLastScanAt = 0;
  }

  function xqnavCancelSchedule() {
    xqnavDebounced.cancel();
    xqnavFrame.cancel();
  }

  function xqnavSchedule() {
    xqnavDebounced();
  }

  // 周期看门狗：导航列稳定时不做 TreeWalker，只有列失效、样式表丢失或
  // 低频文案兜底窗口到期时才重新扫描。
  function xqnavWatchdog() {
    if (!document.getElementById(HOST_ID)) return;
    var route = location.pathname + location.search;
    if (route !== xqnavWatchdogRoute) {
      xqnavWatchdogRoute = route;
      xqnavBox = null;
      xqnavFindMiss = 0;
      xqnavNextFindAt = 0;
      xqnavLastScanAt = 0;
      wbSafeRun("xueqiuWide", function () { xqnavApply(true); });
      return;
    }
    if (!xqnavWanted()) return;
    if (!document.getElementById(XQNAV_STYLE_ID) ||
        !xqnavBox || !xqnavBox.isConnected) {
      wbSafeRun("xueqiuWide", function () { xqnavApply(); });
      return;
    }
    if (Date.now() - xqnavLastScanAt >= 15000) {
      wbSafeRun("xueqiuWide", function () { xqnavApply(); });
    }
  }

  // 变更相关性：导航列已定位且仍在文档中时，只有列内部的元素增删可能改变
  // 入口（新渲染的菜单项）；页面其它区域（信息流、正文）的更新一律跳过。
  // 还没找到导航列或列刚被替换时，按通用规则排除正文 / 弹窗等忽略区域。
  function xqnavMutationsRelevant(records) {
    if (xqnavBox && xqnavBox.isConnected) {
      return mutationRelevant(records, {
        onlyInside: xqnavBox,
        ignoreNodeSel: XQ_MUTATION_IGNORE_NODE_SEL
      });
    }
    return mutationRelevant(records, {
      ignoreTargetSel: XQ_MUTATION_IGNORE_SEL,
      ignoreNodeSel: XQ_MUTATION_IGNORE_NODE_SEL
    });
  }

  // 激活：注册周期任务与变更订阅并应用；返回清理函数，停用时撤销并还原入口
  function activateXqNav() {
    if (!hostIs("xueqiu.com")) return null;
    xqnavFindMiss = 0;
    xqnavNextFindAt = 0;
    xqnavBox = null;
    xqnavLastScanAt = 0;
    xqnavWatchdogRoute = location.pathname + location.search;
    // 换页后导航常在路由切换的几百毫秒后才渲染出来，周期任务兜住这种「没有
    // 明显 DOM 变动信号」的补渲染
    var offTask = everyTask(function () {
      if (!document.getElementById(HOST_ID)) return;
      wbSafeRun("xueqiuWide", xqnavWatchdog);
    }, 6000);
    var offResize = observeLayoutResize(function () { xqnavSchedule(); });
    var offMutation = onBodyMutation(function () { xqnavSchedule(); }, xqnavMutationsRelevant);
    wbSafeRun("xueqiuWide", function () { xqnavApply(true); });
    return function () {
      offResize();
      offTask();
      offMutation();
      xqnavCancelSchedule();
      wbSafeRun("xueqiuWide", xqnavRestore);
    };
  }

  // 配置变化 / 刷新入口：由 xueqiuWide.refresh 统一调用
  function refreshXqNav() {
    xqnavFindMiss = 0;
    xqnavNextFindAt = 0;
    xqnavLastScanAt = 0;
    xqnavWatchdogRoute = location.pathname + location.search;
    xqnavApply(true);
  }
