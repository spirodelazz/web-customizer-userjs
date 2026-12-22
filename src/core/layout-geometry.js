  /* ==========================================================
   * 四、共享几何识别：主栏 + 侧栏（雪球 / 知乎等布局改写模块复用）
   * ----------------------------------------------------------
   * 站点改版换掉布局类名时，按「左宽右窄、垂直并排」的几何特征识别页面级
   * 主栏与侧栏，并打上模块专属标记；类名规则失效时作为兜底，复检不通过时
   * 自动撤标。两个站点模块共用同一套扫描/配对/复检/清理逻辑，避免各自维护
   * 一份后行为漂移。
   *
   * 用法：
   *   var geo = wbLayoutGeometry({
   *     sideAttr: "data-wb-xq-side", mainAttr: "data-wb-xq-main", doneAttr: "data-wb-xq-done",
   *     denySel: XQ_DENY_SEL,          // 弹窗 / 抽屉 / 正文内部不参与（可选）
   *     scanDepth: 5, maxChildren: 40, // 布局层扫描深度与子元素上限
   *     skipPair: function (el) { ... }, // 命中特定类名的容器不做配对（可选）
   *     tag: "xueqiuWide"              // 调试日志的模块标签（可选）
   *   });
   *   geo.scan() -> boolean             // 扫描并打标，返回本轮是否命中
   *   geo.revalidate(displayDirty)      // 复检已标记容器，按需重判主栏 display
   *   geo.clearAll()                    // 撤掉全部 side / main / done 标记
   * ========================================================== */
  function wbLayoutGeometry(opts) {
    opts = opts || {};
    var sideAttr = opts.sideAttr || "data-wb-geo-side";
    var mainAttr = opts.mainAttr || "data-wb-geo-main";
    var doneAttr = opts.doneAttr || "data-wb-geo-done";
    var denySel = opts.denySel || "";
    var scanDepth = opts.scanDepth || 5;
    var maxChildren = opts.maxChildren || 40;
    var skipPair = typeof opts.skipPair === "function" ? opts.skipPair : null;
    var mainRejectSel = opts.mainRejectSel || ""; // 候选主栏自身或其后代命中即拒绝（页面级外壳识别）
    var logTag = opts.tag || "geometry";

    function clearMarks(c, side, main) {
      if (c) c.removeAttribute(doneAttr);
      if (side) side.removeAttribute(sideAttr);
      if (main) main.removeAttribute(mainAttr);
    }

    // 候选主栏本身是不是「多列布局容器」：直接子元素里存在两列竖向并排的大块。
    // 真正的正文主栏内部是纵向堆叠的卡片 / 段落；若候选元素自己就并排装着
    // 左导航 + 正文（整页容器，如雪球的 article__page），把它当主栏去套
    // max-width + margin:auto 会把整个页面收窄居中，整页向右偏移。
    function looksLikeLayoutRow(el) {
      var cols = [];
      for (var i = 0; i < el.children.length; i++) {
        var c = el.children[i];
        if (c.nodeType !== 1) continue;
        var r = c.getBoundingClientRect();
        if (r.width >= 100 && r.height >= 150) cols.push(r);
      }
      if (cols.length < 2) return false;
      for (var a = 0; a < cols.length; a++) {
        for (var b = a + 1; b < cols.length; b++) {
          var ra = cols[a], rb = cols[b];
          var vOverlap = Math.min(ra.bottom, rb.bottom) - Math.max(ra.top, rb.top);
          if (vOverlap < Math.min(ra.height, rb.height) * 0.5) continue;
          // 同一列的纵向堆叠子元素 left 基本一致；水平错开 ≥60px 才算并排
          if (Math.abs(ra.left - rb.left) >= 60 ||
              Math.max(ra.left, rb.left) - Math.min(ra.right, rb.right) >= 0) return true;
        }
      }
      return false;
    }

    // 候选主栏包含站点级导航（或命中指定外壳选择器）时说明它是整页容器而非正文列
    function isPageShell(el) {
      if (!mainRejectSel) return false;
      try {
        if (el.matches && el.matches(mainRejectSel)) return true;
        return !!el.querySelector(mainRejectSel);
      } catch (e) { return false; }
    }

    // 在容器内识别「主栏 + 右侧栏」组合（纯几何特征，不限布局类型）
    function detectPair(container, cr) {
      var kids = [];
      for (var i = 0; i < container.children.length; i++) {
        var k = container.children[i];
        if (k.nodeType !== 1) continue;
        var kr = k.getBoundingClientRect();
        if (kr.width >= 100 && kr.height >= 150) kids.push({ el: k, r: kr });
      }
      if (kids.length < 2) return null;
      // 侧栏：宽 200~520px、不足容器 40%、取最靠右的窄列
      var side = null;
      for (var j = 0; j < kids.length; j++) {
        var w = kids[j].r.width;
        if (w >= 200 && w <= 520 && w < cr.width * 0.4) {
          if (!side || kids[j].r.left > side.r.left) side = kids[j];
        }
      }
      if (!side) return null;
      // 固定浮层不是栏位，隐藏它只会让页面少按钮又帮不上忙
      if (getComputedStyle(side.el).position === "fixed") return null;
      if (denySel && side.el.closest && side.el.closest(denySel)) return null;
      // 主栏：侧栏左侧最宽、且与侧栏垂直并排的兄弟元素
      var main = null;
      for (var m = 0; m < kids.length; m++) {
        var kid = kids[m];
        if (kid.el === side.el || kid.r.left >= side.r.left) continue;
        if (denySel && kid.el.closest && kid.el.closest(denySel)) continue;
        if (kid.r.bottom < side.r.top + 50 || kid.r.top > side.r.bottom - 50) continue;
        if (!main || kid.r.width > main.r.width) main = kid;
      }
      if (!main || main.r.width < cr.width * 0.45) return null;
      // 候选主栏自身就是整页多列容器时不做配对（否则整页会被版心规则收窄居中）
      if (looksLikeLayoutRow(main.el) || isPageShell(main.el)) return null;
      return { main: main.el, side: side.el };
    }

    // 标记命中容器；display=block 的主栏改为 flow-root 重建 BFC
    // （防止 float:none 后内部 clearfix 误清外层浮动造成正文下沉）
    function markPair(container, pair) {
      pair.side.setAttribute(sideAttr, "1");
      pair.main.setAttribute(mainAttr,
        getComputedStyle(pair.main).display === "block" ? "block" : "1");
      container.setAttribute(doneAttr, "1");
      wbDebug(logTag, "几何配对命中", {
        main: String(pair.main.className || "").slice(0, 80),
        side: String(pair.side.className || "").slice(0, 80)
      });
    }

    // 复检已标记容器：SPA 换页 / 响应式断点切换可能复用节点，原侧栏可能变成
    // 正文或已不再并排；不符合几何特征就撤标，下一轮扫描重新判定
    function revalidate(displayDirty) {
      var containers = document.querySelectorAll("[" + doneAttr + "]");
      for (var i = 0; i < containers.length; i++) {
        var c = containers[i];
        var side = null, main = null;
        for (var j = 0; j < c.children.length; j++) {
          var k = c.children[j];
          if (k.getAttribute(sideAttr) === "1") side = k;
          else if (k.hasAttribute(mainAttr)) main = k;
        }
        if (!side || !main) {
          clearMarks(c, side, main);
          wbDebug(logTag, "复检撤销布局标记（容器缺少成对列）");
          continue;
        }
        if (displayDirty) {
          main.removeAttribute(mainAttr);
          var real = getComputedStyle(main).display;
          main.setAttribute(mainAttr,
            (real === "block" || real === "flow-root") ? "block" : "1");
        }
        var cr = c.getBoundingClientRect();
        var mr = main.getBoundingClientRect();
        // 侧栏被自身规则隐藏后直接测量恒为 0，临时用行内 !important 恢复显示再测
        // （同步执行，同一任务内不发生绘制，无闪烁）
        var prevDisp = side.style.getPropertyValue("display");
        var prevPrio = side.style.getPropertyPriority("display");
        side.style.setProperty("display", "block", "important");
        var sr = side.getBoundingClientRect();
        if (prevDisp) side.style.setProperty("display", prevDisp, prevPrio);
        else side.style.removeProperty("display");
        var ok = cr.width >= 900 &&
          sr.width >= 200 && sr.width <= 520 && sr.width < cr.width * 0.4 &&
          mr.width >= cr.width * 0.45 && mr.width > sr.width &&
          mr.left < sr.left &&
          !(sr.bottom < mr.top + 50 || sr.top > mr.bottom - 50) &&
          !looksLikeLayoutRow(main) && !isPageShell(main);
        if (!ok) {
          clearMarks(c, side, main);
          wbDebug(logTag, "复检撤销布局标记（几何不再并排）");
        }
      }
    }

    // 深度受限的布局层扫描：只检查足够大、子元素不多的节点；
    // 已标记子树直接跳过，未命中节点按深度继续向下。返回本轮是否命中。
    function scan() {
      if (!document.body) return false;
      var vw = window.innerWidth || 0;
      var hit = false;
      var queue = [{ el: document.body, depth: 0 }];
      while (queue.length) {
        var cur = queue.shift();
        if (cur.el.children.length > maxChildren) continue;
        var kids = cur.el.children;
        for (var i = 0; i < kids.length; i++) {
          var k = kids[i];
          if (k.nodeType !== 1) continue;
          if (k.hasAttribute(doneAttr)) continue;            // 已标记：整棵子树跳过
          if (denySel && k.closest && k.closest(denySel)) continue; // 正文 / 弹窗内部不动
          var r = k.getBoundingClientRect();
          if (r.height < 200 || r.width < 900) continue;
          if (vw && r.width > vw * 1.1) continue;
          // 只有一个子元素的包装层不可能是「主栏 + 侧栏」，但需继续向下走
          if (k.children.length >= 2 && k.children.length <= maxChildren &&
              !(skipPair && skipPair(k))) {
            var pair = detectPair(k, r);
            if (pair) {
              markPair(k, pair);
              hit = true;
              continue; // 命中即不再深入该子树
            }
          }
          if (cur.depth + 1 < scanDepth) queue.push({ el: k, depth: cur.depth + 1 });
        }
      }
      return hit;
    }

    function clearAll() {
      var marked = document.querySelectorAll(
        "[" + sideAttr + "],[" + mainAttr + "],[" + doneAttr + "]");
      for (var i = 0; i < marked.length; i++) {
        marked[i].removeAttribute(sideAttr);
        marked[i].removeAttribute(mainAttr);
        marked[i].removeAttribute(doneAttr);
      }
    }

    return {
      scan: scan,
      revalidate: revalidate,
      clearAll: clearAll,
      clearMarks: clearMarks,
      detectPair: detectPair,
      markPair: markPair
    };
  }
