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

  // 要摘掉的入口
  var XQNAV_HIDE = ["行情", "基金", "私募", "我的资产", "创作者中心"];
  // 只在个人导航里出现的标签，仅用于定位导航列本身（不做隐藏）
  var XQNAV_ANCHOR = ["我的消息", "我的资产", "创作者中心"];

  var XQNAV_ROW_H = 64;       // 单个入口行的高度上限，超过就是整块容器而不是行
  var XQNAV_TAIL = 12;        // 行文字允许比标签多出的字数（未读数、金额等）
  var XQNAV_COL_MAX_W = 360;  // 导航列宽度上限
  var XQNAV_COL_MIN_W = 60;
  var XQNAV_COL_MIN_H = 120;  // 竖向列表才够高，太矮的多半是弹层里的零散链接
  var XQNAV_UP = 6;           // 命中文本后向上收集祖先的层数上限
  var XQNAV_TEXT_MAX = 32;    // 超过这个长度不可能是导航入口文字，直接跳过
  var XQNAV_MAX_TEXT_NODES = 20000; // 单次扫描的文本节点上限，防异常长页面拖死

  var xqnavBox = null;      // 最近一次确认的导航列（站点重渲染会换节点，用 isConnected 判活）
  var xqnavTimer = null;    // DOM 变更合并定时的句柄（停用时取消）
  var xqnavFindMiss = 0;    // 连续没找到导航列的次数（用于退避）
  var xqnavNextFindAt = 0;  // 下一次允许整页查找的时间点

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

  function xqnavLeaves(root, label) {
    // 只保留最内层：外层包装的文字和子孙相同，隐藏它等于隐藏整个导航列
    var all = xqnavScanText(root, [label])[label];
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

  // 找导航列：锚点标签的最近公共祖先 + 几何校验
  function xqnavFindBox() {
    var hits = xqnavScanText(document.body, XQNAV_ANCHOR);
    var leaves = [];
    for (var k = 0; k < XQNAV_ANCHOR.length; k++) {
      var label = XQNAV_ANCHOR[k];
      var list = hits[label];
      // 同一段文字会命中外层包装，取最内层那个（不包含其他同标签命中项）
      var pick = null;
      for (var a = 0; a < list.length; a++) {
        var hasInner = false;
        for (var b = 0; b < list.length; b++) {
          if (list[b] !== list[a] && list[a].contains(list[b])) { hasInner = true; break; }
        }
        if (!hasInner && xqnavInnermost(list[a])) { pick = list[a]; break; }
      }
      if (pick) leaves.push(pick);
    }
    // 至少两个不同锚点才认：单个锚点无从判断「公共祖先」是不是导航列
    if (leaves.length < 2) return null;
    var box = leaves[0];
    for (var c = 1; c < leaves.length; c++) {
      box = xqnavCommonAncestor(box, leaves[c]);
      if (!box) return null;
    }
    if (box === document.body || box === document.documentElement) return null;
    var r = box.getBoundingClientRect();
    if (r.width < XQNAV_COL_MIN_W || r.width > XQNAV_COL_MAX_W || r.height < XQNAV_COL_MIN_H) return null;
    return box;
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
  // 模块关闭、黑名单生效或面板关闭「精简左侧导航」时都不打标
  function xqnavWanted() {
    if (!isModuleEnabledHere("xueqiuWide")) return false;
    var m = (config && config.modules && config.modules.xueqiuWide) || {};
    return m.hideSideNav !== false;
  }

  function xqnavApply(urgent) {
    if (!hostIs("xueqiu.com") || !document.body || document.hidden) return;
    if (!xqnavWanted()) {
      xqnavRestore();
      return;
    }
    xqnavEnsureCss();
    if (!xqnavBox || !xqnavBox.isConnected) {
      var now = Date.now();
      if (now < xqnavNextFindAt) return; // 退避窗口内不整页扫
      xqnavBox = xqnavFindBox();
      if (!xqnavBox) {
        xqnavFindMiss = Math.min(xqnavFindMiss + 1, 4);
        xqnavNextFindAt = now + (urgent
          ? 1000                                                // 有信号：最多 1s 后再试
          : Math.min(15000, 3000 * Math.pow(2, xqnavFindMiss - 1)));
        wbDebug("xueqiuWide", "未找到导航列", { miss: xqnavFindMiss, retryInMs: xqnavNextFindAt - now });
        return;
      }
      wbDebug("xueqiuWide", "定位到导航列");
      xqnavFindMiss = 0;
      xqnavNextFindAt = 0;
    }
    for (var i = 0; i < XQNAV_HIDE.length; i++) {
      var label = XQNAV_HIDE[i];
      var leaves = xqnavLeaves(xqnavBox, label);
      for (var j = 0; j < leaves.length; j++) {
        var row = xqnavRow(leaves[j], xqnavBox, label);
        if (row && row.getAttribute("data-wb-xqnav") !== "1") {
          row.setAttribute("data-wb-xqnav", "1");
        }
      }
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
  }

  function xqnavCancelSchedule() {
    if (xqnavTimer) { clearTimeout(xqnavTimer); xqnavTimer = null; }
  }

  function xqnavSchedule() {
    if (xqnavTimer) return;
    xqnavTimer = setTimeout(function () {
      xqnavTimer = null;
      if (typeof requestAnimationFrame === "function") {
        requestAnimationFrame(function () { try { xqnavApply(true); } catch (e) { /* ignore */ } });
      } else {
        try { xqnavApply(true); } catch (e) { /* ignore */ }
      }
    }, 400);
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
    // 换页后导航常在路由切换的几百毫秒后才渲染出来，周期任务兜住这种「没有
    // 明显 DOM 变动信号」的补渲染
    var offTask = everyTask(function () {
      if (!document.getElementById(HOST_ID)) return;
      try { xqnavApply(); } catch (e) { /* ignore */ }
    }, 6000);
    var offResize = observeLayoutResize(function () { xqnavSchedule(); });
    var offMutation = onBodyMutation(function () { xqnavSchedule(); }, xqnavMutationsRelevant);
    try { xqnavApply(true); } catch (e) { /* ignore */ }
    return function () {
      offResize();
      offTask();
      offMutation();
      xqnavCancelSchedule();
      try { xqnavRestore(); } catch (e) { /* ignore */ }
    };
  }

  // 配置变化 / 刷新入口：由 xueqiuWide.refresh 统一调用
  function refreshXqNav() {
    xqnavFindMiss = 0;
    xqnavNextFindAt = 0;
    xqnavApply(true);
  }
