  /* ==========================================================
   * 三、统一调度：一个定时器 + 一个 DOM 观察器（供各模块注册）
   * ----------------------------------------------------------
   * 站点专属模块原先各自 setInterval + new MutationObserver 观察 body：
   * 三个模块就是三个定时器、两个全量观察器，各自唤醒、各自排队，页面越复杂
   * 空转越贵。这里收敛成：
   *   - 单个粗粒度 tick（500ms），任务按自己声明的周期判定是否到期
   *   - 单个 body 观察器，回调按订阅者传入的过滤函数剔除无关变更后再派发
   *   - 标签页隐藏时整体停摆，回到前台立刻补跑一轮（不等下一个周期）
   * 注册是幂等的：ensureUI 重建 UI 会重新 mount，重复注册不会叠加任务。
   * ========================================================== */
  var SCHED_TICK_MS = 500;   // 粗粒度 tick：任务周期都是 1s 以上，500ms 足够准
  var schedTasks = [];       // [{ fn, every, lastAt }]
  var schedTimer = null;
  var schedVisHooked = false;
  var bodySubs = [];         // [{ fn, filter }] body 变更订阅（各自负责防抖）
  var bodyObs = null;
  var layoutResizeSubs = []; // 版面宽度变化订阅（共享 ResizeObserver）
  var layoutResizeObs = null;
  var layoutResizeWidth = -1;

  function stopSchedTick() {
    if (schedTimer) { clearInterval(schedTimer); schedTimer = null; }
  }

  function ensureSchedVisibilityHook() {
    if (!schedVisHooked) {
      schedVisHooked = true;
      document.addEventListener("visibilitychange", function () {
        if (document.hidden) {
          stopSchedTick(); // 后台直接停表，避免空转唤醒
          return;
        }
        for (var i = 0; i < schedTasks.length; i++) schedTasks[i].lastAt = 0; // 回前台补跑
        if (schedTasks.length) startSchedTick();
      });
    }
  }

  function startSchedTick() {
    // 先挂可见性监听再判断 hidden：页面若在后台标签加载，此时不能直接返回，
    // 否则监听永远不会安装，切回前台后周期任务也无法恢复
    ensureSchedVisibilityHook();
    if (schedTimer || document.hidden) return;
    schedTimer = setInterval(function () {
      if (document.hidden) return; // 后台标签不跑任何周期任务
      var now = Date.now();
      for (var i = 0; i < schedTasks.length; i++) {
        var t = schedTasks[i];
        if (now - t.lastAt < t.every) continue;
        t.lastAt = now;
        wbSafeRun("scheduler", t.fn);
      }
    }, SCHED_TICK_MS);
  }

  // 注册周期任务：同一函数只注册一次（激活可能被 ensureUI 重复触发）；
  // 返回注销函数，模块停用时调用后若已无任务则一并停掉定时器
  function everyTask(fn, ms) {
    var off = function () {
      for (var i = schedTasks.length - 1; i >= 0; i--) {
        if (schedTasks[i].fn === fn) schedTasks.splice(i, 1);
      }
      if (!schedTasks.length) stopSchedTick();
    };
    for (var i = 0; i < schedTasks.length; i++) {
      if (schedTasks[i].fn === fn) { schedTasks[i].every = ms; startSchedTick(); return off; }
    }
    schedTasks.push({ fn: fn, every: ms, lastAt: 0 });
    startSchedTick();
    return off;
  }

  function dropBodySub(fn) {
    for (var i = bodySubs.length - 1; i >= 0; i--) {
      if (bodySubs[i].fn === fn) bodySubs.splice(i, 1);
    }
    if (!bodySubs.length && bodyObs) {
      try { bodyObs.disconnect(); } catch (e) { /* ignore */ }
      bodyObs = null;
    }
  }

  // 订阅版面宽度变化：共享一个 ResizeObserver 观察 documentElement，只在视口 / 版心
  // 宽度真正变化时派发（信息流加载只增高不触发，避免干扰 DOM 变更过滤）；模块用它
  // 在窗口缩放、侧栏折叠、响应式断点切换时即时重排，其余时间可降低周期扫描频率。
  // 返回注销函数；无订阅者时断开观察器，不支持 ResizeObserver 的环境静默降级。
  function observeLayoutResize(fn) {
    if (typeof fn !== "function") return function () {};
    var off = function () {
      for (var i = layoutResizeSubs.length - 1; i >= 0; i--) {
        if (layoutResizeSubs[i] === fn) layoutResizeSubs.splice(i, 1);
      }
      if (!layoutResizeSubs.length && layoutResizeObs) {
        try { layoutResizeObs.disconnect(); } catch (e) { /* ignore */ }
        layoutResizeObs = null;
        layoutResizeWidth = -1;
      }
    };
    if (layoutResizeSubs.indexOf(fn) >= 0) return off;
    layoutResizeSubs.push(fn);
    if (layoutResizeObs || typeof ResizeObserver !== "function" || !document.documentElement) {
      return off;
    }
    layoutResizeWidth = document.documentElement.clientWidth;
    try {
      layoutResizeObs = new ResizeObserver(function () {
        if (document.hidden) return;
        var w = document.documentElement.clientWidth;
        if (w === layoutResizeWidth) return;
        layoutResizeWidth = w;
        var subs = layoutResizeSubs.slice();
        for (var j = 0; j < subs.length; j++) {
          wbSafeRun("resize", subs[j]);
        }
      });
      layoutResizeObs.observe(document.documentElement);
    } catch (e) {
      layoutResizeObs = null;
    }
    return off;
  }

  // 单条 childList 记录里是否有「会影响布局的元素增删」：
  // 纯文本 / 注释节点、脚本样式标签、宿主自身以及 ignoreNodeSel 命中的节点都不算
  function mutationRecordHasElement(rec, ignoreNodeSel) {
    var added = rec.addedNodes || [];
    var removed = rec.removedNodes || [];
    var total = added.length + removed.length;
    for (var i = 0; i < total; i++) {
      var node = i < added.length ? added[i] : removed[i - added.length];
      if (!node || node.nodeType !== 1) continue;
      if (node.id === HOST_ID) continue;
      if (ignoreNodeSel && node.matches && node.matches(ignoreNodeSel)) continue;
      return true;
    }
    return false;
  }

  // 节点是否处于忽略区域内（命中 body / html 时不算：站点常在 body 上挂
  // modal-open 之类的状态类，不能因此把所有页内变化都过滤掉）
  function closestMutationZone(el, sel) {
    if (!el || !el.closest || !sel) return null;
    var hit = el.closest(sel);
    if (hit === document.body || hit === document.documentElement) return null;
    return hit;
  }

  // 判断一批 DOM 变更里是否有需要模块重新应用的变化，供 onBodyMutation 的
  // filter 使用。opts：
  //   ignoreTargetSel：变更发生在其内部（含自身）时忽略，如弹窗、正文、卡片内容区
  //   ignoreNodeSel：新增 / 移除节点命中该选择器时忽略，如脚本样式、卡片节点
  //   onlyInside：只关心该元素内部的变更（雪球导航已定位时只看导航列内部）
  //   force：额外优先判定，返回 true 直接视为相关（如布局容器已脱离文档）
  function mutationRelevant(records, opts) {
    if (!records || !records.length) return false;
    opts = opts || {};
    if (typeof opts.force === "function") {
      if (wbSafeRun("mutation", function () { return opts.force(records); }, false)) return true;
    }
    var ignoreTarget = opts.ignoreTargetSel || "";
    var onlyInside = opts.onlyInside || null;
    for (var i = 0; i < records.length; i++) {
      var rec = records[i];
      if (!rec || (rec.type && rec.type !== "childList")) continue;
      var t = rec.target;
      var tel = t && t.nodeType === 1 ? t : (t && t.parentElement);
      if (onlyInside && (!tel || !onlyInside.contains || !onlyInside.contains(tel))) continue;
      if (ignoreTarget && closestMutationZone(tel, ignoreTarget)) continue;
      if (mutationRecordHasElement(rec, opts.ignoreNodeSel)) return true;
    }
    return false;
  }

  // 订阅 body 子树变更：返回注销函数；无订阅者时断开观察器（隐藏时不派发）。
  // filter 可选：function (records) 返回 false 时本次批次不派发给 fn，
  // 模块用它跳过与自身无关的 DOM 更新，不必等到回调里再启动防抖定时器
  function onBodyMutation(fn, filter) {
    var off = function () { dropBodySub(fn); };
    var hasFilter = typeof filter === "function" ? filter : null;
    for (var i = 0; i < bodySubs.length; i++) {
      if (bodySubs[i].fn === fn) {
        bodySubs[i].filter = hasFilter;
        return off;
      }
    }
    bodySubs.push({ fn: fn, filter: hasFilter });
    if (bodyObs) return off;
    bodyObs = new MutationObserver(function (records) {
      if (document.hidden) return;
      var subs = bodySubs.slice();
      for (var j = 0; j < subs.length; j++) {
        var sub = subs[j];
        if (bodySubs.indexOf(sub) < 0) continue; // 本轮派发过程中已被注销
        if (sub.filter) {
          // 过滤函数异常时宁可派发也不能漏掉布局更新
          var pass = true;
          try { pass = !!sub.filter(records); } catch (e) {
            wbReportError("mutation", e);
            pass = true;
          }
          if (!pass) continue;
        }
        wbSafeRun("mutation", function () { sub.fn(records); });
      }
    });
    var obs = bodyObs;
    var attach = function () {
      if (bodyObs !== obs) return; // 挂载前订阅已全部注销，不再观察
      if (document.body) obs.observe(document.body, { childList: true, subtree: true });
    };
    if (document.body) attach();
    else document.addEventListener("DOMContentLoaded", attach);
    return off;
  }

