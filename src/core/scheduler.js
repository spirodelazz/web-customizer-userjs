  /* ==========================================================
   * 三、统一调度：一个定时器 + 一个 DOM 观察器（供各模块注册）
   * ----------------------------------------------------------
   * 站点专属模块原先各自 setInterval + new MutationObserver 观察 body：
   * 三个模块就是三个定时器、两个全量观察器，各自唤醒、各自排队，页面越复杂
   * 空转越贵。这里收敛成：
   *   - 单个粗粒度 tick（500ms），任务按自己声明的周期判定是否到期
   *   - 单个 body 观察器，回调只把「有变化」转告订阅者，防抖仍由模块自己做
   *   - 标签页隐藏时整体停摆，回到前台立刻补跑一轮（不等下一个周期）
   * 注册是幂等的：ensureUI 重建 UI 会重新 mount，重复注册不会叠加任务。
   * ========================================================== */
  var SCHED_TICK_MS = 500;   // 粗粒度 tick：任务周期都是 1s 以上，500ms 足够准
  var schedTasks = [];       // [{ fn, every, lastAt }]
  var schedTimer = null;
  var schedVisHooked = false;
  var bodySubs = [];         // 订阅 body 变更的函数（各自负责防抖）
  var bodyObs = null;

  function startSchedTick() {
    if (schedTimer) return;
    schedTimer = setInterval(function () {
      if (document.hidden) return; // 后台标签不跑任何周期任务
      var now = Date.now();
      for (var i = 0; i < schedTasks.length; i++) {
        var t = schedTasks[i];
        if (now - t.lastAt < t.every) continue;
        t.lastAt = now;
        try { t.fn(); } catch (e) { /* 单个任务异常不影响其它任务 */ }
      }
    }, SCHED_TICK_MS);
    if (!schedVisHooked) {
      schedVisHooked = true;
      document.addEventListener("visibilitychange", function () {
        if (document.hidden) return;
        for (var i = 0; i < schedTasks.length; i++) schedTasks[i].lastAt = 0; // 回前台补跑
      });
    }
  }

  // 注册周期任务：同一函数只注册一次（mount 可能被 ensureUI 重复触发）
  function everyTask(fn, ms) {
    for (var i = 0; i < schedTasks.length; i++) {
      if (schedTasks[i].fn === fn) { schedTasks[i].every = ms; startSchedTick(); return; }
    }
    schedTasks.push({ fn: fn, every: ms, lastAt: 0 });
    startSchedTick();
  }

  // 订阅 body 子树变更：同一函数只订阅一次；隐藏时不派发
  function onBodyMutation(fn) {
    for (var i = 0; i < bodySubs.length; i++) if (bodySubs[i] === fn) return;
    bodySubs.push(fn);
    if (bodyObs) return;
    bodyObs = new MutationObserver(function () {
      if (document.hidden) return;
      for (var j = 0; j < bodySubs.length; j++) {
        try { bodySubs[j](); } catch (e) { /* ignore */ }
      }
    });
    var attach = function () {
      if (document.body) bodyObs.observe(document.body, { childList: true, subtree: true });
    };
    if (document.body) attach();
    else document.addEventListener("DOMContentLoaded", attach);
  }

