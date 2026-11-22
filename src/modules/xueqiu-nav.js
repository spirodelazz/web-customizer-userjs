  /* ==========================================================
   * 六、模块：雪球精简左侧导航（配置命名空间 modules.xueqiuNav）
   * 隐藏左侧导航里的「行情 / 基金 / 私募 / 我的资产 / 创作者中心」入口
   * ----------------------------------------------------------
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
   * 重新打标。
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

  var xqnavBox = null;      // 最近一次确认的导航列（站点重渲染会换节点，用 isConnected 判活）
  var xqnavTimer = null;
  var xqnavObserver = null;
  var xqnavScheduled = false;

  function isXueqiuHostForNav() {
    var h = location.hostname || "";
    return h === "xueqiu.com" ||
      (h.length > 11 && h.slice(h.length - 11) === ".xueqiu.com");
  }

  // 文本归一：去掉空白与图标字体字形。雪球用私有区字形做图标，会混进 textContent，
  // 不洗掉的话「\ue600 行情」永远匹配不上「行情」
  function xqnavText(el) {
    return String((el && el.textContent) || "")
      .replace(/\s+/g, "")
      .replace(/[^\u4e00-\u9fa5A-Za-z0-9]/g, "");
  }

  // 这段文字是否指的就是这个入口（容忍后面挂的未读数 / 金额）
  function xqnavMatches(el, label) {
    var t = xqnavText(el);
    return t.indexOf(label) === 0 && t.length <= label.length + XQNAV_TAIL;
  }

  // 只保留最内层：外层包装的文字和子孙相同，隐藏它等于隐藏整个导航列
  function xqnavInnermost(el) {
    var t = xqnavText(el);
    for (var i = 0; i < el.children.length; i++) {
      if (xqnavText(el.children[i]) === t) return false;
    }
    return true;
  }

  function xqnavLeaves(root, label) {
    var out = [];
    var all = root.querySelectorAll("*");
    for (var i = 0; i < all.length; i++) {
      if (xqnavMatches(all[i], label) && xqnavInnermost(all[i])) out.push(all[i]);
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
    var cands = document.querySelectorAll("a,button,span,div,li,p,em,i");
    var leaves = [];
    for (var k = 0; k < XQNAV_ANCHOR.length; k++) {
      var label = XQNAV_ANCHOR[k];
      var hits = [];
      for (var i = 0; i < cands.length; i++) {
        if (xqnavMatches(cands[i], label)) hits.push(cands[i]);
      }
      // 同一段文字会命中外层包装，取最内层那个（不包含其他同标签命中项）
      var pick = null;
      for (var a = 0; a < hits.length; a++) {
        var hasInner = false;
        for (var b = 0; b < hits.length; b++) {
          if (hits[b] !== hits[a] && hits[a].contains(hits[b])) { hasInner = true; break; }
        }
        if (!hasInner && xqnavInnermost(hits[a])) { pick = hits[a]; break; }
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
    while (n && n !== box && xqnavMatches(n, label)) {
      if (n.getBoundingClientRect().height > XQNAV_ROW_H) break;
      row = n;
      n = n.parentElement;
    }
    return row;
  }

  function xqnavApply() {
    if (!isXueqiuHostForNav() || !document.body || document.hidden) return;
    if (!isModuleEnabledHere("xueqiuNav")) {
      xqnavRestore();
      return;
    }
    xqnavEnsureCss();
    if (!xqnavBox || !xqnavBox.isConnected) xqnavBox = xqnavFindBox();
    if (!xqnavBox) return;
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
  }

  function xqnavSchedule() {
    if (xqnavScheduled) return;
    xqnavScheduled = true;
    setTimeout(function () {
      xqnavScheduled = false;
      if (typeof requestAnimationFrame === "function") {
        requestAnimationFrame(function () { try { xqnavApply(); } catch (e) { /* ignore */ } });
      } else {
        try { xqnavApply(); } catch (e) { /* ignore */ }
      }
    }, 400);
  }

  function startXqNav() {
    if (!isXueqiuHostForNav()) return;
    if (xqnavTimer) return;
    // 换页后导航常在路由切换的几百毫秒后才渲染出来，定时器兜住这种「没有
    // 明显 DOM 变动信号」的补渲染
    xqnavTimer = setInterval(function () {
      if (!document.getElementById(HOST_ID)) return;
      if (!isModuleEnabledHere("xueqiuNav")) return;
      try { xqnavApply(); } catch (e) { /* ignore */ }
    }, 3000);
    if (typeof MutationObserver === "function") {
      xqnavObserver = new MutationObserver(function () {
        if (!isModuleEnabledHere("xueqiuNav")) return;
        xqnavSchedule();
      });
      var attach = function () {
        if (document.body) xqnavObserver.observe(document.body, { childList: true, subtree: true });
      };
      if (document.body) attach();
      else document.addEventListener("DOMContentLoaded", attach);
    }
  }

  defineModule({
    id: "xueqiuNav",
    label: "雪球精简左侧导航（隐藏行情 / 基金 / 私募 / 我的资产 / 创作者中心）",
    icon: "🧭",
    hosts: ["xueqiu.com"],
    defaults: {},
    mount: function () {
      startXqNav(); xqnavApply();
    },
    refresh: function () { xqnavApply(); }
  });
