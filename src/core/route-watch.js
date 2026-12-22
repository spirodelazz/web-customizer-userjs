  /* ==========================================================
   * 三（补）、路由监听共享能力（供单页路由模块复用）
   * 站点路由在页面主世界调用 history.pushState / replaceState；带 @grant 的
   * 用户脚本运行在隔离沙箱里，直接改本世界的 history 拦不到页面调用，必须同时
   * 改写页面世界的 history（unsafeWindow.history）并在停用时还原。
   * 站点也可能先提交新页面 DOM 再更新 URL，因此提供捕获阶段的站内链接监听：
   * matcher(url) 命中的链接点击时提前回调，用于预置目标路由状态。
   * 本分片是风格迁移的首批模块：使用 const/let 与箭头函数。
   * ========================================================== */
  const wbRouteKey = () => (location.pathname || "") + (location.search || "");

  const wbHookHistory = (onChange) => {
    const cleanups = [];
    const targets = [];
    try {
      if (typeof unsafeWindow !== "undefined" && unsafeWindow && unsafeWindow.history) {
        targets.push(unsafeWindow.history);
      }
    } catch (e) { /* 无 unsafeWindow 时退回本世界 history */ }
    if (targets.indexOf(history) < 0) targets.push(history);
    const names = ["pushState", "replaceState"];
    targets.forEach((target) => {
      names.forEach((name) => {
        let orig;
        try { orig = target[name]; } catch (e) { return; }
        if (typeof orig !== "function") return;
        // 保留 function 以便透传 this / arguments 给页面原本的 history 方法
        const patched = function () {
          const ret = orig.apply(this, arguments);
          try { onChange(); } catch (e) { /* ignore */ }
          return ret;
        };
        try {
          target[name] = patched;
        } catch (e) {
          return;
        }
        cleanups.push(() => {
          // 只还原仍是我们挂上的版本；页面自己改写过的则不动
          try {
            if (target[name] === patched) target[name] = orig;
          } catch (e) { /* ignore */ }
        });
      });
    });
    return () => {
      cleanups.forEach((fn) => fn());
    };
  };

  // 路由监听是共享的：所有订阅者共用一个 history 修补与一个 popstate 监听。
  // 每个订阅者各自修补一次会让 wrapper 互相嵌套——先注销的一方拿不回原方法，
  // 后挂的 wrapper 还会继续调用已注销模块的回调。这里改为首个订阅时挂钩、
  // 最后一个订阅注销时还原，回调参数为来源（"history" / "popstate"）。
  const wbRouteListeners = [];
  let wbRouteCleanup = null;

  const wbEmitRoute = (source) => {
    const subs = wbRouteListeners.slice();
    for (let i = 0; i < subs.length; i++) {
      try { subs[i](source); } catch (e) { /* ignore */ }
    }
  };

  const wbWatchRoutes = (onChange) => {
    if (wbRouteListeners.indexOf(onChange) < 0) wbRouteListeners.push(onChange);
    if (!wbRouteCleanup) {
      const offHistory = wbHookHistory(() => wbEmitRoute("history"));
      const onPop = () => wbEmitRoute("popstate");
      window.addEventListener("popstate", onPop);
      wbRouteCleanup = () => {
        offHistory();
        window.removeEventListener("popstate", onPop);
      };
    }
    return () => {
      const i = wbRouteListeners.indexOf(onChange);
      if (i >= 0) wbRouteListeners.splice(i, 1);
      if (!wbRouteListeners.length && wbRouteCleanup) {
        const off = wbRouteCleanup;
        wbRouteCleanup = null; // 先清空：还原过程中若重新订阅会重新挂钩
        off();
      }
    };
  };

  // 捕获阶段监听站内链接点击：过滤修饰键 / 新标签 / 下载 / 跨域后，用
  // matcher(url) 判定是否命中，命中时调用 onMatch(url, anchor, event)
  const wbWatchLinks = (matcher, onMatch) => {
    const handler = (e) => {
      if (!e || e.defaultPrevented || e.button !== 0 ||
          e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const t = e.target;
      const a = t && t.closest ? t.closest("a[href]") : null;
      if (!a || a.target === "_blank" || a.hasAttribute("download")) return;
      let url = null;
      try { url = new URL(a.href, location.href); } catch (err) { return; }
      if (url.origin !== location.origin) return;
      let hit = false;
      try { hit = !!matcher(url); } catch (err2) { hit = false; }
      if (!hit) return;
      try { onMatch(url, a, e); } catch (err3) { /* ignore */ }
    };
    document.addEventListener("click", handler, true);
    return () => {
      document.removeEventListener("click", handler, true);
    };
  };
