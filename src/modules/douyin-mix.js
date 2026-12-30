  /* ---------------- 右侧合集列表：搜索 + 回到顶部 ---------------- */
  var douyinMixApiStatus = "idle";
  var douyinMixApiFor = "";
  var douyinMixApiFailKey = "";
  var douyinMixApiFailAt = 0;
  var douyinMixApiReqSeq = 0;
  var douyinMixApiCatalog = null;
  var douyinMixApiDetailCache = {};
  var douyinMixApiCache = {};
  var douyinMixResultsKey = "";
  var douyinMixBridgeReady = false;
  var douyinMixBridgeBound = false;
  var douyinMixBridgeSeq = 0;
  var douyinMixBridgePending = {};
  var douyinMixApiBridgeMode = "";
  var douyinMixApiLastError = "";
  var douyinMixApiAttempts = 0;
  var douyinMixApiRetryTimer = 0;
  var douyinMixApiFailStreak = 0;
  var douyinMixSeenKey = "";
  var douyinMixSeenAt = 0;
  var douyinMixHeaderCacheKey = "";
  var douyinMixHeaderCacheEl = null;
  var douyinMixHeaderCacheAt = 0;
  var douyinMixHeaderMissKey = "";
  var douyinMixHeaderMissAt = 0;
  var douyinMixCatalogIndexRef = null;
  var douyinMixCatalogIndexMaps = null;
  var douyinMixPaddedEls = [];
  var douyinMixBarHeightCache = 48;
  var douyinMixBarResizeObs = null;
  var douyinMixBarResizeEl = null;
  var douyinMixBarStyleRef = null;
  var douyinMixBarStyleLast = {};
  var douyinMixScrollCacheNode = null;
  var douyinMixScrollCacheFlags = "";
  var douyinMixScrollCacheBox = null;
  var douyinMixScrollCacheAt = 0;
  var douyinMixKnownItems = typeof WeakSet === "function" ? new WeakSet() : null;
  var douyinMixKeyCache = typeof WeakMap === "function" ? new WeakMap() : null;
  var douyinMixInCache = typeof WeakMap === "function" ? new WeakMap() : null;
  var douyinMixItemTextCache = typeof WeakMap === "function" ? new WeakMap() : null;
  var douyinMixItemPlainTextCache =
    typeof WeakMap === "function" ? new WeakMap() : null;
  var douyinMixTotalCacheKey = "";
  var douyinMixTotalCacheNode = null;
  var douyinMixTotalCacheVal = 0;
  var douyinMixTotalCacheAt = 0;
  var douyinMixFilterToken = 0;
  var douyinMixRenderedRows = null;
  var douyinMixRenderedShown = 0;
  var douyinMixIdlePrefetchHandle = 0;
  var douyinMixIdlePrefetchTimer = 0;
  var douyinMixIdlePrefetchKey = "";
  var douyinMixPrefetchPaused = false;
  var douyinMixToolbarCancel = null;

  function douyinIsVisible(el) {
    if (!el || el.nodeType !== 1 || !el.getBoundingClientRect) return false;
    if (!douyinIsShown(el)) return false;
    var rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  }

  function douyinIsShown(el) {
    if (!el || el.nodeType !== 1) return false;
    if (typeof el.checkVisibility === "function") {
      try {
        return el.checkVisibility({ opacityProperty: false, visibilityProperty: true });
      } catch (e) {
        /* 不支持参数时退回逐层样式判断 */
      }
    }
    var node = el;
    while (node && node.nodeType === 1 && node !== document.documentElement) {
      var cs = getComputedStyle(node);
      if (cs.display === "none" || cs.visibility === "hidden") return false;
      node = node.parentElement;
    }
    return true;
  }

  function douyinHasMixMedia(el) {
    if (!el || el.nodeType !== 1) return false;
    var style = (el.getAttribute && el.getAttribute("style")) || "";
    if (style.indexOf("background-image") >= 0) return true;
    return !!(el.querySelector && el.querySelector('img,video,picture,canvas,[style*="background-image"]'));
  }

  function douyinMixItemScore(el) {
    if (!el || el.nodeType !== 1 || el.getAttribute(DY_MIX_UI_ATTR)) return 0;
    if (el.matches && el.matches('a[href*="/video/"]')) return 3;
    if (el.querySelector && el.querySelector('a[href*="/video/"]')) return 3;
    var text = douyinCleanText(el);
    if (!text || text.length < 4 || text.length > 1000) return 0;
    var episode = /^第\d{1,4}[集期话回]/.test(text);
    if (episode) return 2;
    if (douyinHasMixMedia(el) && text.length >= 8) return 1;
    return 0;
  }

  function douyinFindMixItems(parent) {
    var kids = (parent && parent.children) || [];
    var items = [];
    for (var i = 0; i < kids.length; i++) {
      var kid = kids[i];
      if (douyinMixKnownItems && douyinMixKnownItems.has(kid)) {
        items.push(kid);
        continue;
      }
      if (douyinMixItemScore(kid) > 0) {
        if (douyinMixKnownItems) douyinMixKnownItems.add(kid);
        items.push(kid);
      }
    }
    return items;
  }

  function douyinMixDepth(scope, el) {
    var depth = 0;
    var node = el;
    while (node && node !== scope && depth < 32) {
      depth++;
      node = node.parentElement;
    }
    return node === scope ? depth : 32;
  }

  function douyinFindMixList(scope) {
    if (!scope || !scope.querySelectorAll) return null;
    var anchors = scope.querySelectorAll('a[href*="/video/"]');
    var best = null;
    var checked = [];
    function inspectUp(startNode) {
      var node = startNode;
      while (node && node.nodeType === 1) {
        if (checked.indexOf(node) < 0) {
          checked.push(node);
          var items = douyinFindMixItems(node);
          if (items.length >= 2 && douyinIsShown(node)) {
            var depth = douyinMixDepth(scope, node);
            if (
              !best ||
              items.length > best.items.length ||
              (items.length === best.items.length && depth < best.depth)
            ) {
              best = { listEl: node, items: items, depth: depth };
            }
          }
        }
        if (node === scope || !scope.contains(node)) break;
        node = node.parentElement;
      }
    }
    var i;
    for (i = 0; i < anchors.length; i++) inspectUp(anchors[i].parentElement);
    if (!best) {
      var media = scope.querySelectorAll('img,video,picture,[style*="background-image"]');
      for (i = 0; i < media.length; i++) inspectUp(media[i].parentElement);
    }
    if (!best) {
      var rows = scope.querySelectorAll('li,[role="listitem"]');
      for (i = 0; i < rows.length; i++) inspectUp(rows[i].parentElement);
    }
    if (!best) {
      var all = scope.querySelectorAll("div,span,a,h3,h4,p");
      for (i = 0; i < all.length; i++) {
        if (all[i].children.length > 30) continue;
        var text = douyinCleanText(all[i]);
        if (text.length < 4 || text.length > 300) continue;
        if (/^第\d{1,4}[集期话回]/.test(text)) inspectUp(all[i]);
      }
    }
    return best;
  }

  function douyinFindMixIn(scope, mountFallback) {
    if (!scope || !scope.querySelectorAll) return null;
    var now = Date.now();
    var cached = douyinMixInCache ? douyinMixInCache.get(scope) : null;
    if (
      cached &&
      cached.listEl &&
      cached.listEl.isConnected &&
      now - cached.at < 6000 &&
      (scope === cached.listEl || (scope.contains && scope.contains(cached.listEl))) &&
      douyinIsShown(cached.listEl)
    ) {
      var cachedItems = douyinFindMixItems(cached.listEl);
      if (cachedItems.length >= 2) {
        var cachedMount =
          cached.mount && cached.mount.isConnected
            ? cached.mount
            : mountFallback || cached.listEl;
        return { mount: cachedMount || cached.listEl, listEl: cached.listEl, items: cachedItems };
      }
    }
    var remember = function (info) {
      if (douyinMixInCache && info && info.listEl) {
        douyinMixInCache.set(scope, {
          mount: info.mount,
          listEl: info.listEl,
          at: Date.now()
        });
      }
      return info;
    };
    var roots = scope.querySelectorAll('[data-e2e="aweme-mix"]');
    for (var i = 0; i < roots.length; i++) {
      if (!douyinIsVisible(roots[i])) continue;
      var rootList = douyinFindMixList(roots[i]);
      if (rootList) {
        return remember({ mount: roots[i], listEl: rootList.listEl, items: rootList.items });
      }
    }
    var list = douyinFindMixList(scope);
    if (!list) return null;
    return remember({
      mount: mountFallback || list.listEl,
      listEl: list.listEl,
      items: list.items
    });
  }

  function douyinFindMixContext() {
    if (!document.body) return null;
    var i;
    var activeTabs = document.querySelectorAll(
      '.semi-tabs-tab-active,.semi-tabs-tab[aria-selected="true"]'
    );
    for (i = 0; i < activeTabs.length; i++) {
      var tab = activeTabs[i];
      if (!/^(合集|短剧|选集)/.test(douyinAiTabText(tab))) continue;
      if (!tab.closest || !tab.closest(DY_PANEL_SEL)) continue;
      if (!douyinIsVisible(tab)) continue;
      var semi = tab.closest ? tab.closest(".semi-tabs") : null;
      if (!semi) continue;
      if (!douyinIsVisible(semi)) continue;
      var pane = semi.querySelector(".semi-tabs-pane-active");
      if (pane && douyinIsVisible(pane)) {
        var paneCtx = douyinFindMixIn(pane, pane);
        if (paneCtx) return paneCtx;
      }
      var content = semi.querySelector(".semi-tabs-content");
      var mount = content && douyinIsVisible(content) ? content : semi;
      var contentCtx = douyinFindMixIn(mount, mount);
      if (contentCtx) return contentCtx;
      var host = semi;
      for (var up = 0; up < 4 && host && host !== document.body; up++, host = host.parentElement) {
        var hostCtx = douyinFindMixIn(host, null);
        if (hostCtx) return hostCtx;
      }
    }
    var roots = document.querySelectorAll(DY_PANEL_SEL);
    for (i = 0; i < roots.length; i++) {
      var root = roots[i];
      if (!douyinIsVisible(root)) continue;
      var hasBar = !!root.querySelector(".semi-tabs-bar > .semi-tabs-tab");
      var active = root.querySelector(
        '.semi-tabs-bar > .semi-tabs-tab-active,.semi-tabs-bar > .semi-tabs-tab[aria-selected="true"]'
      );
      if (hasBar && active && !/^(合集|短剧|选集)/.test(douyinAiTabText(active))) continue;
      var activePane = root.querySelector(".semi-tabs-pane-active");
      var contentBox = root.querySelector(".semi-tabs-content");
      var scope =
        activePane && douyinIsVisible(activePane)
          ? activePane
          : contentBox && douyinIsVisible(contentBox)
            ? contentBox
            : root;
      var rootCtx = douyinFindMixIn(scope, scope === root ? null : scope);
      if (rootCtx) return rootCtx;
    }
    var mixRoots = document.querySelectorAll('[data-e2e="aweme-mix"]');
    for (i = 0; i < mixRoots.length; i++) {
      if (
        !mixRoots[i].closest ||
        !mixRoots[i].closest(DY_PANEL_SEL + ',[data-e2e="video-detail"]')
      ) {
        continue;
      }
      if (!douyinIsVisible(mixRoots[i])) continue;
      var info = douyinFindMixList(mixRoots[i]);
      if (info) return { mount: mixRoots[i], listEl: info.listEl, items: info.items };
    }
    return null;
  }

  function douyinRefreshMixCtx(ctx) {
    if (!ctx || !ctx.mount || !document.contains(ctx.mount)) return null;
    var info = douyinFindMixIn(ctx.mount, ctx.mount);
    if (!info) return null;
    return { mount: info.mount || ctx.mount, listEl: info.listEl, items: info.items };
  }

  function douyinMixItemsHost(ctx) {
    var items = (ctx && ctx.items) || [];
    return items.length ? items[0].parentElement : null;
  }

  function douyinMixHeaderKeyText(header) {
    if (!header) return "";
    var title = header.querySelector ? header.querySelector("h1,h2,h3,h4") : null;
    var text = douyinCleanText(title || header);
    text = text.replace(
      /(?:\d+(?:\.\d+)?万?次?播放|更新至第?\d+集|全\d+集|共\d+集|播放中)/g,
      ""
    );
    return text.slice(0, 80);
  }

  function douyinMixKey(ctx) {
    if (ctx && typeof ctx === "object" && douyinMixKeyCache) {
      var now = Date.now();
      var url = "";
      try {
        url = String(location.href || "");
      } catch (e) {
        url = "";
      }
      var cached = douyinMixKeyCache.get(ctx);
      if (cached && cached.url === url && now - cached.at < 1000) return cached.key;
      var computed = douyinComputeMixKey(ctx);
      douyinMixKeyCache.set(ctx, { key: computed, at: now, url: url });
      return computed;
    }
    return douyinComputeMixKey(ctx);
  }

  function douyinComputeMixKey(ctx) {
    var mount = ctx && ctx.mount;
    var header =
      mount && mount.querySelector
        ? mount.querySelector('[data-e2e="cover-age-title-container"]')
        : null;
    var key = douyinMixHeaderKeyText(header);
    var modalId = douyinMixModalId();
    if (!key) key = douyinMixKeyFromAncestors(ctx);
    if (!key && modalId) key = "cur:" + modalId;
    if (!key) {
      var currentId = douyinMixCurrentVideoId();
      if (currentId) key = "cur:" + currentId;
    }
    // 弹层虚拟列表会随滚动回收条目：首条文本 / 首个 vid 都会变化，
    // 若拿它们当合集键，输入搜索触发列表回到顶部时会被误判成切换合集而清空输入。
    if (!key && ctx && ctx.items && ctx.items.length) {
      key = douyinMixItemText(ctx.items[0]).slice(0, 40);
    }
    if (!key && ctx && ctx.items && ctx.items.length) {
      for (var i = 0; i < ctx.items.length; i++) {
        var itemId = douyinMixItemVideoId(ctx.items[i]);
        if (itemId) {
          key = "vid:" + itemId;
          break;
        }
      }
    }
    if (!key && !modalId && ctx && ctx.listEl && ctx.listEl.firstElementChild) {
      key = douyinCleanText(ctx.listEl.firstElementChild.textContent || "").slice(0, 40);
    }
    if (!key && !modalId && mount) key = douyinCleanText(mount.textContent || "").slice(0, 40);
    return key;
  }

  function douyinMixModalId() {
    var match = String((location && location.search) || "").match(/[?&]modal_id=([^&#]+)/);
    return match ? match[1] : "";
  }

  // 弹层 / 虚拟列表场景下 mount 可能只是无文本的 UL，标题容器位于其祖先侧栏内。
  function douyinMixKeyFromAncestors(ctx) {
    var node = ctx && (ctx.mount || ctx.listEl);
    for (var up = 0; up < 10 && node; up++, node = node.parentElement) {
      if (node === document.body || node === document.documentElement) break;
      var header = node.querySelector
        ? node.querySelector('[data-e2e="cover-age-title-container"]')
        : null;
      if (header) {
        var text = douyinMixHeaderKeyText(header);
        if (text) return text;
      }
    }
    return "";
  }

  function douyinMixHeaderEl(ctx) {
    var mount = ctx && ctx.mount;
    if (!mount || !mount.querySelector) return null;
    return mount.querySelector('[data-e2e="cover-age-title-container"]');
  }

  function douyinMixFindHeaderTitle(scope, host, listTop) {
    if (!scope || !scope.ownerDocument || !scope.ownerDocument.createTreeWalker) return null;
    var walker;
    try {
      walker = scope.ownerDocument.createTreeWalker(scope, 4, null, false);
    } catch (e) {
      return null;
    }
    var best = null;
    var bestBottom = -1;
    var checked = [];
    var titleRe = /^(合集|短剧|选集)[·:：]/;
    var seen = 0;
    var node = walker.nextNode();
    while (node && seen < 6000) {
      seen++;
      var value = node.nodeValue || "";
      if (value.length > 200 || !/(合集|短剧|选集)/.test(value)) {
        node = walker.nextNode();
        continue;
      }
      var el = node.parentElement;
      for (var up = 0; up < 4 && el && el.nodeType === 1; up++, el = el.parentElement) {
        if (el === scope || el === host || (host && el.contains(host))) break;
        if (el === document.body || el === document.documentElement) break;
        if (checked.indexOf(el) >= 0) continue;
        checked.push(el);
        if (el.children && el.children.length > 4) continue;
        if (el.closest && el.closest("[" + DY_MIX_UI_ATTR + "]")) continue;
        var text = douyinCleanText(el);
        if (!text || text.length > 24 || !titleRe.test(text)) continue;
        if (!douyinIsShown(el)) continue;
        var rect = el.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) continue;
        if (rect.bottom > listTop + 8) continue;
        if (rect.bottom > bestBottom) {
          bestBottom = rect.bottom;
          best = el;
        }
      }
      node = walker.nextNode();
    }
    return best;
  }

  // 查找合集标题区域：直连页在 aweme-mix 内；弹层 / 虚拟列表的 mount 只是 UL，
  // 标题块位于列表上方的侧栏祖先或前置兄弟节点中。
  function douyinFindMixHeaderBlock(ctx) {
    var cacheKey = douyinMixKey(ctx);
    var now = Date.now();
    if (
      cacheKey &&
      cacheKey === douyinMixHeaderCacheKey &&
      douyinMixHeaderCacheEl &&
      douyinMixHeaderCacheEl.isConnected &&
      now - douyinMixHeaderCacheAt < 400
    ) {
      return douyinMixHeaderCacheEl;
    }
    if (
      cacheKey &&
      cacheKey === douyinMixHeaderMissKey &&
      now - douyinMixHeaderMissAt < 800
    ) {
      return null;
    }
    var found = douyinFindMixHeaderBlockUncached(ctx);
    if (found) {
      douyinMixHeaderCacheKey = cacheKey;
      douyinMixHeaderCacheEl = found;
      douyinMixHeaderCacheAt = now;
      douyinMixHeaderMissKey = "";
      douyinMixHeaderMissAt = 0;
    } else if (cacheKey) {
      douyinMixHeaderMissKey = cacheKey;
      douyinMixHeaderMissAt = now;
      douyinMixHeaderCacheEl = null;
      douyinMixHeaderCacheAt = 0;
    }
    return found;
  }

  function douyinFindMixHeaderBlockUncached(ctx) {
    if (!ctx) return null;
    var direct = douyinMixHeaderEl(ctx);
    if (direct && douyinIsShown(direct)) return direct;
    var host = douyinMixItemsHost(ctx) || ctx.listEl;
    var listRect =
      ctx.listEl && ctx.listEl.getBoundingClientRect
        ? ctx.listEl.getBoundingClientRect()
        : null;
    var listTop =
      listRect && listRect.height > 0
        ? listRect.top
        : host && host.getBoundingClientRect
          ? host.getBoundingClientRect().top
          : window.innerHeight || 0;
    var node = host;
    for (var up = 0; up < 10 && node; up++, node = node.parentElement) {
      if (node === document.body || node === document.documentElement) break;
      if (!node.querySelector) continue;
      var header = node.querySelector('[data-e2e="cover-age-title-container"]');
      if (header && douyinIsShown(header)) {
        var hr = header.getBoundingClientRect();
        if (hr.height > 0 && hr.bottom <= listTop + 8) return header;
      }
    }
    var scope = host;
    for (var up2 = 0; up2 < 6 && scope; up2++, scope = scope.parentElement) {
      if (scope === document.body || scope === document.documentElement) break;
      var title = douyinMixFindHeaderTitle(scope, host, listTop);
      if (!title) continue;
      var block = title;
      var parent = title.parentElement;
      while (parent && parent !== scope && !(host && parent.contains(host))) {
        var pr = parent.getBoundingClientRect();
        if (pr.height <= 0 || pr.height > 220 || pr.bottom > listTop + 10) break;
        if (douyinCleanText(parent).length > 160) break;
        block = parent;
        parent = parent.parentElement;
      }
      return block;
    }
    return null;
  }

  function douyinMixBarHeight() {
    var bar = document.getElementById(DY_MIX_TOOLBAR_ID);
    if (!bar) return 48;
    if (bar.style.display !== "none") {
      var height = bar.offsetHeight || 0;
      if (height > 0) {
        douyinMixBarHeightCache = height;
        return height;
      }
    }
    return douyinMixBarHeightCache || 48;
  }

  function douyinSetMixBarStyle(bar, prop, value) {
    if (!bar) return;
    if (douyinMixBarStyleRef !== bar) {
      douyinMixBarStyleRef = bar;
      douyinMixBarStyleLast = {};
    }
    if (douyinMixBarStyleLast[prop] === value) return;
    douyinMixBarStyleLast[prop] = value;
    bar.style[prop] = value;
  }

  // 用 ResizeObserver 异步记录工具条高度：滚动帧里只读缓存，避免写完宽度又读
  // offsetHeight 触发同步布局。首次观察前按 CSS 固定高度 48px 兜底。
  function douyinTrackMixBarHeight(bar) {
    if (!bar) return douyinMixBarHeightCache || 48;
    if (typeof ResizeObserver === "function") {
      if (douyinMixBarResizeEl !== bar || !douyinMixBarResizeObs) {
        if (douyinMixBarResizeObs) {
          try {
            douyinMixBarResizeObs.disconnect();
          } catch (e) {
            /* 忽略观察器异常 */
          }
        }
        douyinMixBarResizeEl = bar;
        douyinMixBarHeightCache = 48;
        try {
          douyinMixBarResizeObs = new ResizeObserver(function (entries) {
            var entry = entries && entries[0];
            var h = 0;
            if (entry) {
              var size = entry.borderBoxSize;
              if (size) {
                if (typeof size.length === "number" && !size.blockSize) size = size[0];
                if (size && size.blockSize) h = size.blockSize;
              }
            }
            if (!h) {
              try {
                h = bar.offsetHeight || 0;
              } catch (e) {
                h = 0;
              }
            }
            if (!h && entry && entry.contentRect) h = entry.contentRect.height;
            if (h > 0) douyinMixBarHeightCache = Math.max(1, Math.round(h));
          });
          douyinMixBarResizeObs.observe(bar);
        } catch (e) {
          douyinMixBarResizeObs = null;
        }
      }
      return douyinMixBarHeightCache || 48;
    }
    return douyinMixBarHeightCache || 48;
  }

  function douyinFullscreenElement() {
    return document.fullscreenElement || document.webkitFullscreenElement || null;
  }

  function douyinMixBarMountPoint() {
    var fs = douyinFullscreenElement();
    if (fs && /^(VIDEO|CANVAS|IFRAME)$/i.test(fs.tagName || "")) return null;
    return fs || document.body;
  }

  // 工具条不进入站点 DOM：站点重渲染会把节点挪到条目之间（曾出现在第 1 集
  // 与第 2 集之间）。这里改为 body 上的固定悬浮条，按条目容器的实时几何贴在
  // 列表上方，并给条目容器补出等高的顶部留白，既不遮条目也不参与站点重排。
  // 弹层虚拟列表：挂载点就是列表 UL 本身且无 aweme-mix / 标题文本，站点自行管理分批加载。
  function douyinMixIsVirtualModal(ctx) {
    if (!ctx) return false;
    var host = douyinMixItemsHost(ctx) || ctx.listEl;
    if (!host || host.tagName !== "UL") return false;
    if (douyinMixHeaderEl(ctx)) return false;
    if (ctx.mount && ctx.mount !== host && ctx.mount.tagName !== "UL") return false;
    return true;
  }

  function douyinSyncMixToolbarPosition(ctx, bar) {
    if (!bar) return;
    var mount = douyinMixBarMountPoint();
    if (!mount) {
      douyinReleaseMixPads(null);
      douyinSetMixBarStyle(bar, "display", "none");
      return;
    }
    if (bar.parentNode !== mount) mount.appendChild(bar);
    var host = douyinMixItemsHost(ctx) || (ctx && ctx.listEl);
    if (!host || !host.getBoundingClientRect) {
      douyinReleaseMixPads(null);
      douyinSetMixBarStyle(bar, "display", "none");
      return;
    }
    douyinReleaseMixPads(host);
    // ---- 读取阶段：几何 / 文本读取全部完成后才写样式，避免读写交错触发同步布局 ----
    var hostPadMode =
      host.getAttribute(DY_MIX_PAD_PROP_ATTR) === "margin" ? "margin" : "padding";
    var currentOffset =
      hostPadMode === "margin" ? parseFloat(host.style.marginTop) || 0 : 0;
    var rect = host.getBoundingClientRect();
    var baseRectTop = rect.top - currentOffset;
    var vw = window.innerWidth || 0;
    var vh = window.innerHeight || 0;
    var box = douyinMixScrollTarget(ctx, true, false);
    var boxRect = box ? box.getBoundingClientRect() : null;
    var clipTop = 0;
    var clipBottom = vh;
    if (boxRect) {
      clipBottom = Math.min(vh || boxRect.bottom, boxRect.bottom);
      // 宿主自身就是滚动容器（虚拟弹层列表）时，其 top 会随 margin 留白移动，
      // 不能拿来当可视区上沿，否则会形成留白递增的正反馈。
      if (box !== host) clipTop = Math.max(0, boxRect.top);
    }
    var now = Date.now();
    var ctxKey = douyinMixKey(ctx);
    if (!douyinMixSeenKey || ctxKey !== douyinMixSeenKey) {
      douyinMixSeenKey = ctxKey;
      douyinMixSeenAt = now;
    }
    var headerBlock = douyinFindMixHeaderBlock(ctx);
    var headerRect = headerBlock ? headerBlock.getBoundingClientRect() : null;
    var headerBottom =
      headerRect && headerRect.height > 0 ? headerRect.bottom : 0;
    if (headerBottom > 0 && baseRectTop <= clipTop + 1) {
      if (headerBottom > clipTop) clipTop = Math.max(clipTop, headerBottom);
    }
    var left = Math.max(0, rect.left);
    var width = Math.max(0, Math.min(rect.width, vw > 0 ? vw - left : rect.width));
    if (rect.width <= 0 || width <= 0) {
      douyinSetMixBarStyle(bar, "display", "none");
      return;
    }
    if (!headerBlock && now - douyinMixSeenAt < 1200) {
      douyinReleaseMixPads(null);
      douyinSetMixBarStyle(bar, "display", "none");
      return;
    }
    var height = douyinTrackMixBarHeight(bar);
    var top = Math.max(baseRectTop, clipTop);
    if (headerBottom > 0) {
      if (headerBottom > top + 1) {
        // 初始挂载时列表容器可能还在标题上方 / 标题晚渲染：直接落到标题下方
        top = headerBottom + 4;
      } else if (
        top - headerBottom > 8 &&
        top - headerBottom < 160 &&
        baseRectTop >= headerBottom - 1
      ) {
        // 标题块与列表顶部之间有空行：把工具条上提到标题下方
        top = headerBottom + 6;
      }
    }
    top = Math.max(top, clipTop);
    if (rect.bottom <= clipTop + 2 || top + height > clipBottom - 2) {
      douyinSetMixBarStyle(bar, "display", "none");
      return;
    }
    var items = (ctx && ctx.items) || [];
    var firstChild = host.firstElementChild;
    var canPad = !firstChild || firstChild === items[0] || items.indexOf(firstChild) >= 0;
    var desiredMode = canPad && douyinMixIsVirtualModal(ctx) ? "margin" : "padding";
    var styleProp = desiredMode === "margin" ? "marginTop" : "paddingTop";
    var padBaseTop = baseRectTop;
    if (canPad && box && box !== host && desiredMode === "margin") {
      // 弹层列表在独立滚动容器内：宿主 top 会随 scrollTop 变化，
      // 若把 scrollTop 算进留白，会每滚一下就把 margin 叠高，最终破坏站点懒加载。
      padBaseTop = baseRectTop + Math.max(0, box.scrollTop || 0);
    }
    var pad = "";
    if (canPad) {
      var padPx = Math.max(8, Math.round(top + height + 8 - padBaseTop));
      pad = padPx + "px";
    }
    // ---- 写入阶段 ----
    douyinSetMixBarStyle(bar, "display", "flex");
    douyinSetMixBarStyle(bar, "left", Math.round(left) + "px");
    douyinSetMixBarStyle(bar, "width", Math.round(width) + "px");
    if (width < 300) {
      if (bar.getAttribute(DY_MIX_COMPACT_ATTR) !== "1") {
        bar.setAttribute(DY_MIX_COMPACT_ATTR, "1");
      }
    } else if (bar.getAttribute(DY_MIX_COMPACT_ATTR) === "1") {
      bar.removeAttribute(DY_MIX_COMPACT_ATTR);
    }
    douyinSetMixBarStyle(bar, "top", Math.round(top) + "px");
    if (!canPad) {
      douyinRestoreMixPad(host);
      return;
    }
    if (host.getAttribute(DY_MIX_PAD_ATTR) !== null && hostPadMode !== desiredMode) {
      var oldProp = hostPadMode === "margin" ? "marginTop" : "paddingTop";
      host.style[oldProp] = host.getAttribute(DY_MIX_PAD_ATTR) || "";
      host.removeAttribute(DY_MIX_PAD_ATTR);
      host.removeAttribute(DY_MIX_PAD_PROP_ATTR);
    }
    if (host.getAttribute(DY_MIX_PAD_ATTR) === null) {
      host.setAttribute(DY_MIX_PAD_ATTR, host.style[styleProp] || "");
      host.setAttribute(DY_MIX_PAD_PROP_ATTR, desiredMode);
    }
    if (host.style[styleProp] !== pad) host.style[styleProp] = pad;
    if (douyinMixPaddedEls.indexOf(host) < 0) douyinMixPaddedEls.push(host);
  }

  // 进入弹层 / 列表重渲染时 host 可能从外层容器切换为内层列表，
  // 之前容器上的工具条留白必须还原，否则标题上方会出现永久空白块。
  function douyinForgetMixPad(el) {
    for (var i = douyinMixPaddedEls.length - 1; i >= 0; i--) {
      if (douyinMixPaddedEls[i] === el) douyinMixPaddedEls.splice(i, 1);
    }
  }

  function douyinRestoreMixPad(el) {
    if (!el) return;
    douyinForgetMixPad(el);
    if (el.getAttribute(DY_MIX_PAD_ATTR) === null) return;
    var prop =
      el.getAttribute(DY_MIX_PAD_PROP_ATTR) === "margin" ? "marginTop" : "paddingTop";
    el.style[prop] = el.getAttribute(DY_MIX_PAD_ATTR) || "";
    el.removeAttribute(DY_MIX_PAD_ATTR);
    el.removeAttribute(DY_MIX_PAD_PROP_ATTR);
  }

  function douyinReleaseMixPads(currentHost) {
    for (var i = douyinMixPaddedEls.length - 1; i >= 0; i--) {
      var el = douyinMixPaddedEls[i];
      if (el === currentHost) continue;
      douyinRestoreMixPad(el);
    }
  }

  function douyinMixItemText(item) {
    if (!item) return "";
    var now = Date.now();
    var anchor = item.querySelector ? item.querySelector('a[href*="/video/"]') : null;
    var sig = anchor ? anchor.getAttribute("href") || "" : "";
    if (douyinMixItemTextCache) {
      var cached = douyinMixItemTextCache.get(item);
      if (cached && cached.sig === sig && now - cached.at < 4000) return cached.text;
    }
    var parts = [];
    var seen = typeof Object.create === "function" ? Object.create(null) : {};
    if (item && item.querySelectorAll) {
      var nodes = item.querySelectorAll("*");
      for (var i = 0; i < nodes.length; i++) {
        var el = nodes[i];
        if (el.children && el.children.length > 0) continue;
        var raw = String(el.textContent || "")
          .replace(/\s+/g, " ")
          .trim();
        if (!raw || raw.length < 2 || douyinMixMetaText(raw)) continue;
        if (!seen[raw]) {
          seen[raw] = 1;
          parts.push(raw);
        }
      }
    }
    var text = parts.join(" ");
    if (!text) text = String((item && item.textContent) || "");
    var alts = item && item.querySelectorAll ? item.querySelectorAll("img[alt]") : [];
    for (var j = 0; j < alts.length; j++) {
      var alt = alts[j].getAttribute("alt");
      if (alt) text += " " + alt;
    }
    text = douyinNormalizeTextWidth(text).toLowerCase();
    if (douyinMixItemTextCache) {
      douyinMixItemTextCache.set(item, { text: text, at: now, sig: sig });
    }
    return text;
  }

  function douyinMixMatches(item, query) {
    var text = douyinMixItemText(item);
    var tokens = query.split(" ");
    for (var i = 0; i < tokens.length; i++) {
      if (!douyinMixTokenMatches(text, tokens[i])) return false;
    }
    return true;
  }

  function douyinMixScrollTarget(ctx, allowWide, needOverflow) {
    var node = (ctx && (ctx.listEl || ctx.mount)) || null;
    var startNode = node;
    var flags = (allowWide ? "1" : "0") + (needOverflow ? "1" : "0");
    var nowMs = Date.now();
    if (
      startNode &&
      douyinMixScrollCacheNode === startNode &&
      douyinMixScrollCacheFlags === flags &&
      nowMs - douyinMixScrollCacheAt < 500 &&
      (douyinMixScrollCacheBox ? douyinMixScrollCacheBox.isConnected : true)
    ) {
      return douyinMixScrollCacheBox;
    }
    var docEl = document.documentElement;
    var vw = window.innerWidth || (docEl && docEl.clientWidth) || 0;
    var wide = null;
    for (var up = 0; up < 16 && node && node.nodeType === 1; up++) {
      if (node === document.body || node === document.documentElement) break;
      var cs = getComputedStyle(node);
      if (/(auto|scroll|overlay)/.test(cs.overflowY || "")) {
        var overflowing = node.scrollHeight > node.clientHeight + 4;
        if (!needOverflow || overflowing) {
          var rect = node.getBoundingClientRect();
          if (vw <= 0 || rect.width < vw * 0.75) {
            if (startNode) {
              douyinMixScrollCacheNode = startNode;
              douyinMixScrollCacheFlags = flags;
              douyinMixScrollCacheBox = node;
              douyinMixScrollCacheAt = nowMs;
            }
            return node;
          }
          if (!wide) wide = node;
        }
      }
      node = node.parentElement;
    }
    if (!wide && allowWide) {
      var doc = document.scrollingElement || document.documentElement;
      if (doc && doc.scrollHeight > doc.clientHeight + 4) wide = doc;
    }
    var result = allowWide ? wide : null;
    if (startNode) {
      douyinMixScrollCacheNode = startNode;
      douyinMixScrollCacheFlags = flags;
      douyinMixScrollCacheBox = result;
      douyinMixScrollCacheAt = nowMs;
    }
    return result;
  }

  function douyinInvalidateMixScrollCache() {
    douyinMixScrollCacheNode = null;
    douyinMixScrollCacheFlags = "";
    douyinMixScrollCacheBox = null;
    douyinMixScrollCacheAt = 0;
  }

  function douyinScrollMixTop(ctx) {
    var host = douyinMixItemsHost(ctx) || (ctx && ctx.listEl);
    if (!host) return false;
    var box = douyinMixScrollTarget(ctx, true, false);
    if (!box) return false;
    if (box === host || !box.contains(host)) {
      box.scrollTop = 0;
      return true;
    }
    var mount = ctx && ctx.mount;
    var ref = mount && box.contains(mount) ? mount : host;
    var delta = ref.getBoundingClientRect().top - box.getBoundingClientRect().top;
    box.scrollTop = Math.max(0, box.scrollTop + delta);
    return true;
  }

  function douyinMixTotalFromText(raw) {
    var text = String(raw || "").replace(/\s+/g, " ").trim();
    if (!text || text.length > 80) return 0;
    var match = text.match(/(?:更新至|更新到|共|全)\s*第?\s*(\d+)\s*集/);
    if (!match) return 0;
    var total = parseInt(match[1], 10);
    return total > 0 ? total : 0;
  }

  function douyinMixTotalInScope(scope) {
    if (!scope || !scope.ownerDocument || !scope.ownerDocument.createTreeWalker) return 0;
    var walker;
    try {
      walker = scope.ownerDocument.createTreeWalker(scope, 4, null, false);
    } catch (e) {
      return 0;
    }
    var seen = 0;
    var node = walker.nextNode();
    while (node && seen < 3000) {
      seen++;
      var value = node.nodeValue || "";
      if (value.length <= 80 && value.indexOf("集") >= 0) {
        var parent = node.parentElement;
        var tag = parent && parent.tagName;
        var skip =
          tag === "SCRIPT" ||
          tag === "STYLE" ||
          tag === "NOSCRIPT" ||
          (parent && parent.closest && parent.closest("[" + DY_MIX_UI_ATTR + "]"));
        if (!skip) {
          var total = douyinMixTotalFromText(value);
          if (total > 0) return total;
        }
      }
      node = walker.nextNode();
    }
    return 0;
  }

  function douyinMixTotalHint(ctx) {
    var key = "";
    try {
      key = douyinMixKey(ctx);
    } catch (e) {
      key = "";
    }
    var mount = (ctx && (ctx.mount || ctx.listEl)) || null;
    var now = Date.now();
    if (
      douyinMixTotalCacheAt > 0 &&
      ((key && key === douyinMixTotalCacheKey) ||
        (!key && mount && mount === douyinMixTotalCacheNode)) &&
      now - douyinMixTotalCacheAt < (douyinMixTotalCacheVal > 0 ? 5000 : 2000)
    ) {
      return douyinMixTotalCacheVal;
    }
    var node = (ctx && (ctx.mount || ctx.listEl)) || null;
    var total = 0;
    for (var up = 0; up < 8 && node; up++, node = node.parentElement) {
      if (node === document.body || node === document.documentElement) break;
      total = douyinMixTotalInScope(node);
      if (total > 0) {
        douyinMixTotalCacheKey = key;
        douyinMixTotalCacheNode = mount;
        douyinMixTotalCacheVal = total;
        douyinMixTotalCacheAt = now;
        return total;
      }
    }
    douyinMixTotalCacheKey = key;
    douyinMixTotalCacheNode = mount;
    douyinMixTotalCacheVal = total;
    douyinMixTotalCacheAt = now;
    return total;
  }

  function douyinFindMixLoadMoreButton(ctx) {
    var containerList = [];
    var mount = ctx && ctx.mount;
    var list = ctx && ctx.listEl;
    function pushContainer(el) {
      if (el && containerList.indexOf(el) < 0) containerList.push(el);
    }
    pushContainer(mount);
    if (list) {
      pushContainer(list);
      var parent = list.parentElement;
      for (var up = 0; up < 2 && parent; up++, parent = parent.parentElement) {
        pushContainer(parent);
      }
    }
    var pane = list && list.closest ? list.closest(".semi-tabs-pane") : null;
    var exact = /^(点击)?加载更多[.…]*$/;
    var loose = /加载更多|查看更多|展开更多/;
    var fallback = null;
    for (var c = 0; c < containerList.length; c++) {
      var container = containerList[c];
      if (!container || !container.querySelectorAll) continue;
      var nodes = container.querySelectorAll('button,[role="button"]');
      for (var i = 0; i < nodes.length; i++) {
        var el = nodes[i];
        if (el.closest && el.closest("[" + DY_MIX_UI_ATTR + "]")) continue;
        if (pane && el.closest) {
          var elPane = el.closest(".semi-tabs-pane");
          if (elPane && elPane !== pane) continue;
        }
        if (el.disabled || el.getAttribute("aria-disabled") === "true") continue;
        if (!douyinIsShown(el)) continue;
        var text = douyinCleanText(el);
        if (!text || text.length > 16) continue;
        if (exact.test(text)) return el;
        if (!fallback && loose.test(text)) fallback = el;
      }
    }
    return fallback;
  }

  function douyinMixCurrentVideoId() {
    var search = String((location && location.search) || "");
    var modal = search.match(/[?&](?:modal_id|aweme_id)=(\d{3,})/);
    if (modal) return modal[1];
    return douyinVideoIdFromUrl(location.pathname, search);
  }

  function douyinMixItemHasId(item, id) {
    if (!item || !id || !item.querySelectorAll) return false;
    var links = item.querySelectorAll('a[href*="/video/"]');
    for (var i = 0; i < links.length; i++) {
      var href = links[i].getAttribute("href") || "";
      if (href.indexOf("/video/" + id) >= 0) return true;
    }
    var nodes = item.querySelectorAll(
      "[data-video-id],[data-aweme-id],[data-item-id],[data-id]"
    );
    for (var j = 0; j < nodes.length; j++) {
      var el = nodes[j];
      var val =
        el.getAttribute("data-video-id") ||
        el.getAttribute("data-aweme-id") ||
        el.getAttribute("data-item-id") ||
        el.getAttribute("data-id") ||
        "";
      if (String(val).indexOf(id) >= 0) return true;
    }
    return false;
  }

  /* ---------------- 合集接口目录：脱离 DOM 懒加载的全量搜索 ---------------- */
  function douyinMixItemVideoId(item) {
    if (!item || !item.querySelector) return "";
    var link = item.querySelector('a[href*="/video/"]');
    var href = link ? link.getAttribute("href") || "" : "";
    var match = href.match(/\/video\/(\d{3,})/);
    return match ? match[1] : "";
  }

  function douyinMixApiCurrentAwemeId(ctx) {
    var id = douyinMixCurrentVideoId();
    if (id) return id;
    var playing = douyinFindCurrentMixItem(ctx);
    if (playing) {
      id = douyinMixItemVideoId(playing);
      if (id) return id;
    }
    var items = (ctx && ctx.items) || [];
    for (var i = 0; i < items.length; i++) {
      id = douyinMixItemVideoId(items[i]);
      if (id) return id;
    }
    return "";
  }

  function douyinMixApiPath(path) {
    try {
      return new URL(path, location.href).href;
    } catch (e) {
      return path;
    }
  }

  function douyinMixBridgeSource() {
    return (
      "(function(){" +
      "if(window.__wbDyMixBridgeInstalled)return;" +
      "window.__wbDyMixBridgeInstalled=true;" +
      "function reply(m){try{window.postMessage(m,'*');}catch(e){}}" +
      "window.addEventListener('message',function(ev){" +
      "var d=ev&&ev.data;" +
      "if(!d||d.__wbDyMixApi!==1||d.dir!=='req')return;" +
      "var id=d.id,url=d.url,timeout=d.timeout||8000,done=false;" +
      "var timer=setTimeout(function(){if(done)return;done=true;" +
      "reply({__wbDyMixApi:1,dir:'res',id:id,ok:false,status:0,error:'timeout'});},timeout);" +
      "function finish(r){if(done)return;done=true;clearTimeout(timer);reply(r);}" +
      "try{" +
      "var f=window.fetch;" +
      "if(typeof f!=='function'){finish({__wbDyMixApi:1,dir:'res',id:id,ok:false,status:0," +
      "error:'no-fetch'});return;}" +
      "f.call(window,url,{credentials:'include'," +
      "headers:{Accept:'application/json, text/plain, */*'}}).then(function(r){" +
      "r.text().then(function(t){finish({__wbDyMixApi:1,dir:'res',id:id,ok:!!(r&&r.ok)," +
      "status:r?r.status:0,text:t});},function(e){finish({__wbDyMixApi:1,dir:'res',id:id," +
      "ok:false,status:r?r.status:0,error:String(e)});});" +
      "},function(e){finish({__wbDyMixApi:1,dir:'res',id:id,ok:false,status:0," +
      "error:String(e)});});" +
      "}catch(e){finish({__wbDyMixApi:1,dir:'res',id:id,ok:false,status:0,error:String(e)});}" +
      "});" +
      "})();"
    );
  }

  function douyinOnMixBridgeMessage(ev) {
    var d = ev && ev.data;
    if (!d || d.__wbDyMixApi !== 1 || d.dir !== "res") return;
    var pending = douyinMixBridgePending[d.id];
    if (!pending) return;
    delete douyinMixBridgePending[d.id];
    if (pending.timer) clearTimeout(pending.timer);
    if (!d.ok) {
      var detail = d.text ? String(d.text).slice(0, 160) : d.error || "fail";
      pending.done(new Error("http " + (d.status || 0) + " " + detail));
      return;
    }
    var data = null;
    try {
      data = JSON.parse(d.text);
    } catch (e) {
      pending.done(new Error("invalid json"));
      return;
    }
    pending.done(null, data);
  }

  function douyinEnsureMixBridge() {
    if (!douyinMixBridgeBound && typeof window.addEventListener === "function") {
      douyinMixBridgeBound = true;
      window.addEventListener("message", douyinOnMixBridgeMessage);
    }
    if (douyinMixBridgeReady) return;
    var root = document.documentElement || document.head || document.body;
    if (!root) return;
    if (!document.getElementById("wb-dy-mix-bridge")) {
      try {
        var script = document.createElement("script");
        script.id = "wb-dy-mix-bridge";
        script.textContent = douyinMixBridgeSource();
        root.appendChild(script);
      } catch (e) {
        return;
      }
    }
    douyinMixBridgeReady = true;
  }

  function douyinMixFetchJsonDirect(path, timeoutMs, done) {
    var finished = false;
    var timer = setTimeout(function () {
      if (finished) return;
      finished = true;
      douyinMixApiLastError = "timeout";
      done(new Error("timeout"));
    }, timeoutMs || 8000);
    var finish = function (err, data) {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      if (err) douyinMixApiLastError = String((err && err.message) || err);
      done(err, data);
    };
    try {
      if (typeof fetch !== "function") {
        finish(new Error("fetch unavailable"));
        return;
      }
      fetch(douyinMixApiPath(path), {
        credentials: "include",
        headers: { Accept: "application/json, text/plain, */*" }
      })
        .then(function (res) {
          if (!res || !res.ok) throw new Error("http " + (res ? res.status : 0));
          return res.json();
        })
        .then(
          function (data) {
            finish(null, data);
          },
          function (err) {
            finish(err);
          }
        );
    } catch (e) {
      finish(e);
    }
  }

  function douyinMixFetchJson(path, timeoutMs, done) {
    douyinEnsureMixBridge();
    if (!douyinMixBridgeReady) {
      douyinMixApiBridgeMode = "native";
      douyinMixFetchJsonDirect(path, timeoutMs, done);
      return;
    }
    var totalTimeout = timeoutMs || 8000;
    var bridgeTimeout = Math.min(totalTimeout, 4500);
    var id = "wb" + ++douyinMixBridgeSeq + "_" + Date.now();
    var finished = false;
    var finish = function (err, data) {
      if (finished) return;
      finished = true;
      if (err) douyinMixApiLastError = String((err && err.message) || err);
      done(err, data);
    };
    var fallbackTimer = setTimeout(function () {
      if (!douyinMixBridgePending[id]) return;
      delete douyinMixBridgePending[id];
      douyinMixApiBridgeMode = "native";
      douyinMixFetchJsonDirect(path, totalTimeout, finish);
    }, bridgeTimeout + 400);
    douyinMixBridgePending[id] = { done: finish, timer: fallbackTimer };
    douyinMixApiBridgeMode = "page";
    try {
      window.postMessage(
        {
          __wbDyMixApi: 1,
          dir: "req",
          id: id,
          url: douyinMixApiPath(path),
          timeout: bridgeTimeout
        },
        "*"
      );
    } catch (e) {
      delete douyinMixBridgePending[id];
      clearTimeout(fallbackTimer);
      douyinMixApiBridgeMode = "native";
      douyinMixFetchJsonDirect(path, totalTimeout, finish);
    }
  }

  function douyinMixFetchJsonRetry(path, timeoutMs, done) {
    var retried = false;
    var run = function () {
      douyinMixFetchJson(path, timeoutMs, function (err, data) {
        if (err && !retried && !/timeout/i.test(String((err && err.message) || err))) {
          retried = true;
          setTimeout(run, 200);
          return;
        }
        done(err, data);
      });
    };
    run();
  }

  function douyinMixClearApiRetry() {
    if (!douyinMixApiRetryTimer) return;
    clearTimeout(douyinMixApiRetryTimer);
    douyinMixApiRetryTimer = 0;
  }

  function douyinMixScheduleApiRetry(key) {
    if (!key || douyinMixApiFailStreak > 3) return;
    douyinMixClearApiRetry();
    douyinMixApiRetryTimer = setTimeout(function () {
      douyinMixApiRetryTimer = 0;
      if (!douyinMixWanted()) return;
      if (douyinMixApiStatus !== "failed" || douyinMixApiFor !== key) return;
      var ctx = douyinFindMixContext();
      if (!ctx || douyinMixKey(ctx) !== key) return;
      douyinMixMaybePrepareApi(ctx, true);
    }, 4000);
  }

  function douyinMixApiPagePath(kind, mixId, cursor, count) {
    return (
      "/aweme/v1/web/" +
      (kind === "mix" ? "mix" : "series") +
      "/aweme/?device_platform=webapp&aid=6383&channel=channel_pc_web&" +
      (kind === "mix" ? "mix_id=" : "series_id=") +
      encodeURIComponent(String(mixId)) +
      (kind === "mix" ? "" : "&pull_type=2") +
      "&cursor=" +
      encodeURIComponent(String(cursor)) +
      "&count=" +
      encodeURIComponent(String(count))
    );
  }

  function douyinMixApiNextCursor(data, cursor, listLength) {
    if (data && data.max_cursor != null) return Number(data.max_cursor);
    if (data && data.cursor != null) return Number(data.cursor);
    return cursor + listLength;
  }

  function douyinMixCacheSet(cache, key, value, limit) {
    if (!cache || key == null) return;
    cache[String(key)] = value;
    var keys = Object.keys(cache);
    if (keys.length <= limit) return;
    keys.sort(function (a, b) {
      return ((cache[a] && cache[a].at) || 0) - ((cache[b] && cache[b].at) || 0);
    });
    for (var i = 0; i < keys.length - limit; i++) delete cache[keys[i]];
  }

  function douyinMixFormatDuration(sec) {
    var total = Math.max(0, Math.round(Number(sec) || 0));
    var minutes = Math.floor(total / 60);
    var rest = total % 60;
    return (minutes < 10 ? "0" + minutes : String(minutes)) + ":" + (rest < 10 ? "0" + rest : String(rest));
  }

  function douyinMixApiNormalizeItem(item, index, fallbackName) {
    if (!item) return null;
    var id = String(item.aweme_id || "");
    if (!id) return null;
    var play = item.series_play_info || {};
    var prefixObj = play.item_title_prefix || {};
    var prefix = String(prefixObj.text || "").trim();
    var episode = parseInt(play.series_aweme_index, 10);
    if (!episode || episode < 1) episode = index + 1;
    if (!prefix) prefix = "第" + episode + "集";
    var title = String(item.item_title || item.preview_title || item.desc || "")
      .replace(/\s+/g, " ")
      .trim();
    var desc = String(item.desc || "").replace(/\s+/g, " ");
    var author = (item.author && item.author.nickname) || "";
    var video = item.video || {};
    var coverObj = video.cover || video.origin_cover || item.cover || null;
    var cover = "";
    if (coverObj && coverObj.url_list && coverObj.url_list.length) {
      cover = String(coverObj.url_list[0] || "");
    }
    var ms = Number(item.duration || video.duration || 0);
    var sec = ms > 1000 ? Math.round(ms / 1000) : Math.round(ms);
    var rawText =
      prefix + " " + title + " " + desc + " " + author + " " + (fallbackName || "");
    return {
      id: id,
      index: episode,
      prefix: prefix,
      title: title || desc || prefix,
      author: author,
      cover: cover,
      sec: sec,
      text: douyinNormalizeTextWidth(rawText).toLowerCase()
    };
  }

  function douyinMixApiCatalogFor(ctx) {
    if (!ctx || douyinMixApiStatus !== "ready" || !douyinMixApiCatalog) return null;
    if (!douyinMixApiFor) return null;
    if (Date.now() - douyinMixApiCatalog.at > 5 * 60 * 1000) return null;
    var key = douyinMixKey(ctx);
    if (key && douyinMixApiFor === key) return douyinMixApiCatalog;
    var name = douyinCleanText(douyinMixApiCatalog.name || "");
    if (
      key &&
      name.length >= 2 &&
      (key.indexOf(name) >= 0 || (key.length >= 4 && name.indexOf(key) >= 0))
    ) {
      douyinMixApiFor = key;
      return douyinMixApiCatalog;
    }
    var currentId = douyinMixApiCurrentAwemeId(ctx);
    var detail = currentId ? douyinMixApiDetailCache[currentId] : null;
    if (detail && String(detail.mixId) === String(douyinMixApiCatalog.id)) {
      return douyinMixApiCatalog;
    }
    return null;
  }

  function douyinMixApiSearchLoading(ctx) {
    if (!ctx) return false;
    return douyinMixApiStatus === "loading" && douyinMixApiFor === douyinMixKey(ctx);
  }

  function douyinMixApiMatches(catalog, normalizedQuery) {
    var tokens = normalizedQuery.split(" ");
    var matched = [];
    var items = (catalog && catalog.items) || [];
    for (var i = 0; i < items.length; i++) {
      var row = items[i];
      var hit = true;
      for (var t = 0; t < tokens.length; t++) {
        if (!douyinMixTokenMatches(row.text, tokens[t])) {
          hit = false;
          break;
        }
      }
      if (hit) matched.push(row);
    }
    return matched;
  }

  function douyinMixApiAfterChange(key) {
    if (!douyinMixWanted()) return;
    var ctx = douyinFindMixContext();
    if (!ctx) return;
    if (douyinMixKey(ctx) !== key && douyinMixApiCatalogFor(ctx) !== douyinMixApiCatalog) {
      return;
    }
    var input = document.getElementById(DY_MIX_SEARCH_ID);
    var query = input ? douyinNormalizeMixQuery(input.value) : "";
    if (query) {
      if (douyinMixApiStatus === "ready") {
        if (douyinMixLoader && douyinMixLoader.mode === "search") douyinStopMixLoadAll();
        douyinSetMixLoadingUi(false);
      } else if (douyinMixApiStatus === "failed") {
        douyinStartMixLoadAll();
      }
    } else if (douyinMixApiStatus === "ready") {
      if (douyinMixLoader && douyinMixLoader.mode === "prefetch") douyinStopMixLoadAll();
    } else if (douyinMixApiStatus === "failed" && douyinPrefetchWanted()) {
      douyinMaybePrefetchMix(ctx);
    }
    douyinApplyMixFilter(ctx, input ? input.value : "", false);
  }

  function douyinMixApiFinish(seq, key, info, rawList, kind) {
    if (seq !== douyinMixApiReqSeq) return;
    var rows = [];
    var seen = {};
    for (var i = 0; i < rawList.length; i++) {
      var row = douyinMixApiNormalizeItem(rawList[i], i, info.name);
      if (!row || seen[row.id]) continue;
      seen[row.id] = 1;
      rows.push(row);
    }
    if (!rows.length) {
      if (kind === "series") douyinMixApiLoadPages(seq, key, info, "mix");
      else douyinMixApiFail(seq, key);
      return;
    }
    rows.sort(function (a, b) {
      return a.index - b.index;
    });
    var catalog = {
      id: info.mixId,
      name: info.name,
      total: rows.length,
      items: rows,
      at: Date.now()
    };
    douyinMixCacheSet(douyinMixApiCache, info.mixId, catalog, 24);
    douyinMixApiCatalog = catalog;
    douyinMixApiStatus = "ready";
    douyinMixApiFor = key;
    douyinMixApiFailKey = "";
    douyinMixApiLastError = "";
    douyinMixApiFailStreak = 0;
    douyinMixClearApiRetry();
    douyinMixApiAfterChange(key);
  }

  function douyinMixApiHandleFailure(seq, key, info, kind) {
    if (seq !== douyinMixApiReqSeq) return;
    if (kind === "series") {
      douyinMixApiLoadPages(seq, key, info, "mix");
      return;
    }
    douyinMixApiFail(seq, key);
  }

  function douyinMixApiFail(seq, key) {
    if (seq !== douyinMixApiReqSeq) return;
    douyinMixApiStatus = "failed";
    douyinMixApiFor = key;
    douyinMixApiFailKey = key;
    douyinMixApiFailAt = Date.now();
    try {
      if (typeof wbDebug === "function") {
        wbDebug("douyinWide", "合集接口目录失败", {
          key: key,
          bridge: douyinMixApiBridgeMode,
          attempts: douyinMixApiAttempts,
          error: douyinMixApiLastError
        });
      }
    } catch (e) {
      /* 忽略调试输出异常 */
    }
    douyinMixApiAfterChange(key);
    douyinMixApiFailStreak++;
    douyinMixScheduleApiRetry(key);
  }

  function douyinMixApiFetchRemaining(seq, key, info, cursor, collected, kind) {
    if (seq !== douyinMixApiReqSeq) return;
    if (collected.length >= 500) {
      douyinMixApiFinish(seq, key, info, collected, kind);
      return;
    }
    douyinMixFetchJsonRetry(
      douyinMixApiPagePath(kind, info.mixId, cursor, 20),
      8000,
      function (err, data) {
        if (seq !== douyinMixApiReqSeq) return;
        if (err || !data || !Array.isArray(data.aweme_list)) {
          douyinMixApiHandleFailure(seq, key, info, kind);
          return;
        }
        var list = data.aweme_list || [];
        var next = douyinMixApiNextCursor(data, cursor, list.length);
        var merged = collected.concat(list);
        if (data.has_more && list.length > 0 && next > cursor) {
          douyinMixApiFetchRemaining(seq, key, info, next, merged, kind);
        } else {
          douyinMixApiFinish(seq, key, info, merged, kind);
        }
      }
    );
  }

  function douyinMixApiLoadPages(seq, key, info, kind) {
    var cached = douyinMixApiCache[info.mixId];
    if (cached && cached.items.length && Date.now() - cached.at < 5 * 60 * 1000) {
      douyinMixApiCatalog = cached;
      douyinMixApiStatus = "ready";
      douyinMixApiFor = key;
      douyinMixApiFailKey = "";
      douyinMixApiLastError = "";
      douyinMixApiFailStreak = 0;
      douyinMixClearApiRetry();
      douyinMixApiAfterChange(key);
      return;
    }
    var total = info.total > 0 ? Math.min(info.total, 500) : 0;
    if (!total) {
      douyinMixApiFetchRemaining(seq, key, info, 0, [], kind);
      return;
    }
    var pageSize = 20;
    var cursors = [];
    for (var c = 0; c < total; c += pageSize) cursors.push(c);
    var pages = new Array(cursors.length);
    var doneCount = 0;
    var nextIndex = 0;
    var activeCount = 0;
    var aborted = false;
    var maxConcurrent = 3;
    var finishAll = function () {
      var merged = [];
      for (var p = 0; p < pages.length; p++) {
        merged = merged.concat(pages[p].aweme_list || []);
      }
      var lastPage = pages[pages.length - 1];
      var lastCursor = cursors[cursors.length - 1];
      var nextCursor = douyinMixApiNextCursor(
        lastPage,
        lastCursor,
        ((lastPage && lastPage.aweme_list) || []).length
      );
      if (lastPage && lastPage.has_more && nextCursor > lastCursor) {
        douyinMixApiFetchRemaining(seq, key, info, nextCursor, merged, kind);
      } else {
        douyinMixApiFinish(seq, key, info, merged, kind);
      }
    };
    var launch = function () {
      if (aborted || seq !== douyinMixApiReqSeq) return;
      while (activeCount < maxConcurrent && nextIndex < cursors.length) {
        var idx = nextIndex++;
        activeCount++;
        douyinMixFetchJsonRetry(
          douyinMixApiPagePath(kind, info.mixId, cursors[idx], pageSize),
          8000,
          onPage(idx)
        );
      }
    };
    var onPage = function (idx) {
      return function (err, data) {
        if (seq !== douyinMixApiReqSeq || aborted) return;
        activeCount--;
        if (err || !data || !Array.isArray(data.aweme_list)) {
          aborted = true;
          douyinMixApiHandleFailure(seq, key, info, kind);
          return;
        }
        pages[idx] = data;
        doneCount++;
        if (doneCount >= cursors.length) {
          finishAll();
          return;
        }
        launch();
      };
    };
    launch();
  }

  function douyinMixMaybePrepareApi(ctx, force) {
    if (!ctx || !douyinMixWanted()) return;
    if (douyinMixLoader && douyinMixLoader.mode === "search") return;
    var key = douyinMixKey(ctx);
    if (!key) return;
    if (douyinMixApiFor === key && douyinMixApiStatus === "ready") {
      if (douyinMixApiCatalog && Date.now() - douyinMixApiCatalog.at < 5 * 60 * 1000) return;
    }
    if (douyinMixApiStatus === "loading" && douyinMixApiFor === key) return;
    var now = Date.now();
    if (!force && douyinMixApiFailKey === key && now - douyinMixApiFailAt < 4000) return;
    if (!force && douyinMixApiFailKey === key && douyinMixApiFailStreak > 3) return;
    if (douyinMixApiFailKey !== key) douyinMixApiFailStreak = 0;
    douyinMixClearApiRetry();
    douyinMixApiReqSeq++;
    var seq = douyinMixApiReqSeq;
    douyinMixApiStatus = "loading";
    douyinMixApiFor = key;
    douyinMixApiAttempts++;
    douyinMixApiLastError = "";
    if (douyinMixLoader && douyinMixLoader.mode === "prefetch") douyinStopMixLoadAll();
    var awemeId = douyinMixApiCurrentAwemeId(ctx);
    if (!awemeId) {
      douyinMixApiFail(seq, key);
      return;
    }
    var detailPath =
      "/aweme/v1/web/aweme/detail/?device_platform=webapp&aid=6383&channel=channel_pc_web" +
      "&aweme_id=" +
      encodeURIComponent(awemeId) +
      "&request_source=600&origin_type=video_page";
    douyinMixFetchJsonRetry(detailPath, 7000, function (err, data) {
      if (seq !== douyinMixApiReqSeq) return;
      var detail = data && data.aweme_detail;
      var mix = detail && detail.mix_info;
      if (err || !mix || !mix.mix_id) {
        if (!err) douyinMixApiLastError = "no mix_info";
        douyinMixApiFail(seq, key);
        return;
      }
      var info = {
        mixId: String(mix.mix_id),
        name: String(mix.mix_name || ""),
        total: Number((mix.statis && mix.statis.updated_to_episode) || 0) || 0,
        at: Date.now()
      };
      douyinMixCacheSet(douyinMixApiDetailCache, awemeId, info, 24);
      douyinMixApiLoadPages(seq, key, info, "series");
    });
  }

  function douyinMixEnsureResultsPanel() {
    var panel = document.getElementById(DY_MIX_RESULTS_ID);
    if (panel) return panel;
    panel = document.createElement("div");
    panel.id = DY_MIX_RESULTS_ID;
    panel.setAttribute(DY_MIX_UI_ATTR, "results");
    panel.setAttribute("role", "list");
    var stop = function (e) {
      if (e && e.stopPropagation) e.stopPropagation();
    };
    var events = [
      "mousedown",
      "mouseup",
      "pointerdown",
      "pointerup",
      "touchstart",
      "touchend",
      "dblclick",
      "wheel"
    ];
    for (var i = 0; i < events.length; i++) panel.addEventListener(events[i], stop);
    panel.addEventListener("scroll", function () {
      if (!douyinMixRenderedRows || douyinMixRenderedShown >= douyinMixRenderedRows.length) {
        return;
      }
      if (panel.scrollTop + panel.clientHeight >= panel.scrollHeight - 120) {
        douyinMixAppendResultRows(panel);
      }
    });
    panel.addEventListener("click", function (e) {
      var target = e && e.target;
      var row = target && target.closest ? target.closest(".wb-dy-mix-result") : null;
      if (!row) return;
      if (e.preventDefault) e.preventDefault();
      if (e.stopPropagation) e.stopPropagation();
      var videoId = row.getAttribute("data-wb-dy-mix-video") || "";
      if (videoId) douyinOpenMixEpisode(videoId);
    });
    return panel;
  }

  function douyinMixHrefHasVideo(href, videoId) {
    var needle = "/video/" + videoId;
    var index = String(href || "").indexOf(needle);
    while (index >= 0) {
      var next = href.charAt(index + needle.length);
      if (!next || !/\d/.test(next)) return true;
      index = href.indexOf(needle, index + 1);
    }
    return false;
  }

  function douyinMixFindEpisodeLink(ctx, videoId) {
    var scopes = [];
    function addScope(el) {
      if (el && el.querySelectorAll && scopes.indexOf(el) < 0) scopes.push(el);
    }
    if (ctx) {
      addScope(ctx.listEl);
      addScope(douyinMixItemsHost(ctx));
    } else {
      var roots = document.querySelectorAll('[data-e2e="aweme-mix"]');
      for (var r = 0; r < roots.length; r++) addScope(roots[r]);
    }
    var fallback = null;
    for (var s = 0; s < scopes.length; s++) {
      var links = scopes[s].querySelectorAll('a[href*="/video/"]');
      for (var i = 0; i < links.length; i++) {
        var link = links[i];
        var href = link.getAttribute("href") || "";
        if (!douyinMixHrefHasVideo(href, videoId)) continue;
        if (douyinIsVisible(link)) return link;
        if (!fallback) fallback = link;
      }
    }
    return fallback;
  }

  function douyinMixCatalogForClick(ctx) {
    return (
      douyinMixApiCatalogFor(ctx) ||
      (douyinMixApiStatus === "ready" ? douyinMixApiCatalog : null)
    );
  }

  function douyinMixCatalogPosition(catalog, videoId) {
    var maps = douyinMixCatalogMaps(catalog);
    if (!maps) return -1;
    var pos = maps.byId[String(videoId)];
    return typeof pos === "number" ? pos : -1;
  }

  function douyinMixCatalogMaps(catalog) {
    if (!catalog || !catalog.items) return null;
    if (douyinMixCatalogIndexRef === catalog) return douyinMixCatalogIndexMaps;
    var byId = {};
    var byPrefix = {};
    var byIndex = {};
    for (var i = 0; i < catalog.items.length; i++) {
      var row = catalog.items[i];
      var id = String(row.id);
      if (byId[id] === undefined) byId[id] = i;
      var prefix = row.prefix || "第" + row.index + "集";
      if (byPrefix[prefix] === undefined) byPrefix[prefix] = i;
      if (row.index && byIndex[row.index] === undefined) byIndex[row.index] = i;
    }
    douyinMixCatalogIndexRef = catalog;
    douyinMixCatalogIndexMaps = {
      byId: byId,
      byPrefix: byPrefix,
      byIndex: byIndex
    };
    return douyinMixCatalogIndexMaps;
  }

  function douyinMixItemEpisodeNumber(item) {
    if (!item) return 0;
    var text = douyinMixItemPlainText(item);
    var match = text.match(/第\s*(\d{1,4})\s*[集期话回]/);
    return match ? parseInt(match[1], 10) : 0;
  }

  function douyinMixFindEpisodeItem(ctx, videoId) {
    var items = (ctx && ctx.items) || [];
    var i;
    for (i = 0; i < items.length; i++) {
      if (douyinMixItemHasId(items[i], videoId)) return items[i];
    }
    var catalog = douyinMixCatalogForClick(ctx);
    var pos = douyinMixCatalogPosition(catalog, videoId);
    if (pos < 0) return null;
    var row = catalog.items[pos];
    var prefix = row.prefix || "第" + row.index + "集";
    for (i = 0; i < items.length; i++) {
      if (douyinMixItemHasEpisode(items[i], prefix)) return items[i];
    }
    var rowIndex = parseInt(row.index, 10) || 0;
    if (rowIndex > 0) {
      for (i = 0; i < items.length; i++) {
        if (douyinMixItemEpisodeNumber(items[i]) === rowIndex) return items[i];
      }
    }
    var title = douyinCleanText(row.title || "").slice(0, 12);
    if (title.length >= 4) {
      for (i = 0; i < items.length; i++) {
        if (douyinCleanText(items[i].textContent || "").indexOf(title) >= 0) {
          return items[i];
        }
      }
    }
    return null;
  }

  function douyinMixItemClickTarget(item, exclude) {
    if (!item) return null;
    if (item.querySelector) {
      var videoLink = item.querySelector('a[href*="/video/"]');
      if (videoLink && videoLink !== exclude) return videoLink;
      var direct = item.querySelector('a[href],button,[role="button"]');
      if (direct && direct !== exclude) return direct;
      var media = item.querySelector("img");
      if (media && media !== exclude) return media;
    }
    return item === exclude ? null : item;
  }

  function douyinMixClickElement(target) {
    if (!target || typeof target.click !== "function") return false;
    // 站点未接管时阻止 <a> 默认整页跳转；站点 SPA 路由处理器（在 document
    // 之前触发）仍会正常收到事件并完成原地切换。
    var guard = function (e) {
      if (!e) return;
      var t = e.target;
      if (t === target || (target.contains && target.contains(t))) {
        if (e.preventDefault) e.preventDefault();
      }
    };
    document.addEventListener("click", guard, false);
    try {
      target.click();
    } catch (e) {
      document.removeEventListener("click", guard, false);
      return false;
    }
    document.removeEventListener("click", guard, false);
    return true;
  }

  function douyinMixVisibleRowSpan(ctx, catalog) {
    var host = (ctx && (ctx.listEl || ctx.mount)) || null;
    if (!host || !host.querySelectorAll) return null;
    var items = douyinFindMixItems(host);
    if (!items || !items.length) items = (ctx && ctx.items) || [];
    var min = -1;
    var max = -1;
    var catalogItems = (catalog && catalog.items) || [];
    var maps = catalogItems.length ? douyinMixCatalogMaps(catalog) : null;
    for (var i = 0; i < items.length; i++) {
      var item = items[i];
      var pos = -1;
      var links = item.querySelectorAll ? item.querySelectorAll('a[href*="/video/"]') : [];
      for (var l = 0; l < links.length && pos < 0; l++) {
        var href = links[l].getAttribute("href") || "";
        var match = href.match(/\/video\/(\d+)/);
        if (match) pos = douyinMixCatalogPosition(catalog, match[1]);
      }
      if (pos < 0 && catalogItems.length) {
        var episodeText = douyinEpisodeFromText(douyinMixItemPlainText(item));
        if (episodeText && maps) {
          var byPrefix = maps.byPrefix[episodeText];
          if (typeof byPrefix === "number") pos = byPrefix;
          else {
            var epNum = parseInt(episodeText.replace(/\D/g, ""), 10);
            var byIndex = epNum ? maps.byIndex[epNum] : undefined;
            if (typeof byIndex === "number") pos = byIndex;
          }
        }
        for (var c = 0; c < catalogItems.length && pos < 0; c++) {
          var prefix =
            catalogItems[c].prefix || "第" + catalogItems[c].index + "集";
          if (douyinMixItemHasEpisode(item, prefix)) pos = c;
        }
      }
      if (pos < 0) continue;
      if (min < 0 || pos < min) min = pos;
      if (pos > max) max = pos;
    }
    return min >= 0 ? { min: min, max: max } : null;
  }

  function douyinRevealMixEpisodeLink(ctx, videoId, done) {
    var direct = douyinMixFindEpisodeLink(ctx, videoId);
    if (direct) {
      done(direct);
      return;
    }
    var directItem = douyinMixFindEpisodeItem(ctx, videoId);
    if (directItem) {
      done(douyinMixItemClickTarget(directItem));
      return;
    }
    var catalog = douyinMixCatalogForClick(ctx);
    var total = (catalog && catalog.items && catalog.items.length) || 0;
    var pos = douyinMixCatalogPosition(catalog, videoId);
    var box = douyinMixScrollTarget(ctx, true, false);
    if (pos < 0 || !box) {
      done(null);
      return;
    }
    var prev = box.scrollTop;
    var jumped = false;
    var maxTries = douyinMixModalId() ? 90 : 60;
    var lastMin = -1;
    var lastMax = -1;
    var lastSpanKey = "";
    var lastTriggerAt = 0;
    var lastCount = ((ctx.items && ctx.items.length) || 0);
    var lastGrowAt = Date.now();
    var lastButtonAt = 0;
    var clickedButton = false;
    var timer = 0;
    var finish = function (target) {
      if (timer) {
        clearTimeout(timer);
        timer = 0;
      }
      if (!target) {
        try {
          box.scrollTop = prev;
        } catch (e) {
          /* 忽略恢复异常 */
        }
      }
      done(target);
    };
    var triggerScroll = function (top) {
      try {
        box.scrollTop = top;
        box.dispatchEvent(new Event("scroll", { bubbles: true }));
        window.dispatchEvent(new Event("scroll"));
      } catch (e) {
        /* 忽略滚动触发异常 */
      }
    };
    var triggerWheel = function (deltaY) {
      try {
        box.dispatchEvent(
          new WheelEvent("wheel", {
            deltaY: deltaY,
            bubbles: true,
            cancelable: true
          })
        );
      } catch (e) {
        /* 忽略滚轮触发异常 */
      }
    };
    var tries = 0;
    var startedAt = Date.now();
    var deadlineMs = maxTries * 105;
    var interval = 80;
    var step = function () {
      timer = 0;
      tries++;
      var now = Date.now();
      var fresh = douyinRefreshMixCtx(ctx) || douyinFindMixContext() || ctx;
      var link = douyinMixFindEpisodeLink(fresh, videoId);
      if (link) {
        finish(link);
        return;
      }
      var item = douyinMixFindEpisodeItem(fresh, videoId);
      if (item) {
        finish(douyinMixItemClickTarget(item));
        return;
      }
      var count = (fresh.items && fresh.items.length) || 0;
      var grew = false;
      if (count !== lastCount) {
        lastCount = count;
        lastGrowAt = now;
        grew = true;
      }
      var button = douyinFindMixLoadMoreButton(fresh);
      if (button && now - lastButtonAt > 450) {
        lastButtonAt = now;
        clickedButton = true;
        try {
          button.click();
        } catch (e) {
          /* 忽略加载更多点击异常 */
        }
      }
      if (clickedButton && now - lastGrowAt > 3800) {
        finish(null);
        return;
      }
      var span = douyinMixVisibleRowSpan(fresh, catalog);
      if (span) {
        var spanKey = span.min + ":" + span.max;
        if (spanKey !== lastSpanKey) {
          lastSpanKey = spanKey;
          grew = true;
        }
      }
      if (span) {
        if (pos < span.min) {
          var stepUp = Math.max(160, Math.round(box.clientHeight * 0.8));
          if (box.scrollTop > 4) {
            box.scrollTop = Math.max(0, box.scrollTop - stepUp);
            triggerWheel(-stepUp);
          } else if (span.min !== lastMin || now - lastTriggerAt > 600) {
            lastMin = span.min;
            lastTriggerAt = now;
            triggerScroll(0);
            triggerWheel(-stepUp);
          }
        } else if (pos > span.max) {
          var limit = Math.max(0, box.scrollHeight - box.clientHeight);
          var stepDown = Math.max(160, Math.round(box.clientHeight * 0.8));
          if (box.scrollTop < limit - 4) {
            box.scrollTop = Math.min(limit, box.scrollTop + stepDown);
            triggerWheel(stepDown);
          } else if (span.max !== lastMax || now - lastTriggerAt > 900) {
            lastMax = span.max;
            lastTriggerAt = now;
            triggerScroll(limit);
            triggerWheel(stepDown);
          }
        } else if (!jumped) {
          jumped = true;
          var max = Math.max(0, box.scrollHeight - box.clientHeight);
          box.scrollTop = Math.round(max * (total > 1 ? pos / (total - 1) : 0));
        }
      } else if (!jumped) {
        jumped = true;
        var maxAll = Math.max(0, box.scrollHeight - box.clientHeight);
        box.scrollTop = Math.round(maxAll * (total > 1 ? pos / (total - 1) : 0));
        triggerScroll(box.scrollTop);
      }
      if (tries >= maxTries || now - startedAt >= deadlineMs) {
        finish(null);
        return;
      }
      // 无进展时逐步退避，列表增长时立即恢复快速轮询，避免空转重扫。
      interval = grew ? 70 : Math.min(240, Math.round(interval * 1.25));
      timer = setTimeout(step, interval);
    };
    timer = setTimeout(step, 100);
  }

  function douyinMixCaptureState() {
    var video = document.querySelector("video");
    return {
      route: location.pathname + location.search,
      title: document.title || "",
      src: video ? video.currentSrc || video.src || "" : ""
    };
  }

  function douyinMixDidSwitch(ctx, videoId, prev) {
    if (String(douyinMixCurrentVideoId()) === String(videoId)) return true;
    if (prev.route !== location.pathname + location.search) return true;
    if (prev.title && document.title && document.title !== prev.title) return true;
    var video = document.querySelector("video");
    var src = video ? video.currentSrc || video.src || "" : "";
    if (prev.src && src && src !== prev.src) return true;
    var fresh = douyinRefreshMixCtx(ctx) || douyinFindMixContext() || ctx;
    var playing = douyinFindCurrentMixItem(fresh);
    if (!playing) return false;
    if (douyinMixItemHasId(playing, videoId)) return true;
    var catalog = douyinMixCatalogForClick(ctx);
    var pos = douyinMixCatalogPosition(catalog, videoId);
    if (pos < 0) return false;
    var row = catalog.items[pos];
    var prefix = row.prefix || "第" + row.index + "集";
    return douyinMixItemHasEpisode(playing, prefix);
  }

  function douyinMixAwaitSwitch(ctx, videoId, prev, done) {
    var started = Date.now();
    var check = function () {
      if (douyinMixDidSwitch(ctx, videoId, prev)) {
        done(true);
        return;
      }
      if (Date.now() - started >= 3500) {
        done(false);
        return;
      }
      setTimeout(check, 100);
    };
    check();
  }

  function douyinMixSwitchUrlInPlace(videoId) {
    var modalId = douyinMixModalId();
    var targetPath = "/video/" + encodeURIComponent(videoId);
    var next = targetPath;
    if (modalId) {
      try {
        var url = new URL(location.href);
        url.searchParams.set("modal_id", videoId);
        next = url.pathname + url.search + url.hash;
      } catch (e) {
        next =
          (location.pathname || "/") +
          "?modal_id=" +
          encodeURIComponent(videoId);
      }
    }
    if (location.pathname + location.search + location.hash === next) return;
    var state = history.state;
    try {
      history.pushState(state, "", next);
    } catch (e2) {
      location.href = next;
      return;
    }
    try {
      window.dispatchEvent(new PopStateEvent("popstate", { state: state }));
    } catch (e3) {
      try {
        window.dispatchEvent(new Event("popstate"));
      } catch (e4) {
        /* 忽略事件派发异常 */
      }
    }
  }

  function douyinOpenMixEpisode(videoId) {
    if (!videoId) return;
    var ctx = douyinFindMixContext();
    var fallback = function () {
      douyinResetMixSearchAfterSwitch();
      douyinMixSwitchUrlInPlace(videoId);
    };
    if (!ctx) {
      fallback();
      return;
    }
    var prev = douyinMixCaptureState();
    var triedEl = null;
    var clickAndWait = function (target, onFail) {
      if (!target) {
        onFail();
        return;
      }
      triedEl = target;
      if (!douyinMixClickElement(target)) {
        onFail();
        return;
      }
      douyinMixAwaitSwitch(ctx, videoId, prev, function (ok) {
        if (ok) douyinResetMixSearchAfterSwitch();
        else onFail();
      });
    };
    var tryReveal = function () {
      douyinRevealMixEpisodeLink(ctx, videoId, function (found) {
        var fresh = douyinRefreshMixCtx(ctx) || douyinFindMixContext() || ctx;
        var link = douyinMixFindEpisodeLink(fresh, videoId);
        var target =
          (found && found !== triedEl ? found : null) ||
          (link && link !== triedEl ? link : null) ||
          douyinMixItemClickTarget(douyinMixFindEpisodeItem(fresh, videoId), triedEl);
        clickAndWait(target, fallback);
      });
    };
    var tryItem = function () {
      var fresh = douyinRefreshMixCtx(ctx) || ctx;
      var target = douyinMixItemClickTarget(
        douyinMixFindEpisodeItem(fresh, videoId),
        triedEl
      );
      if (!target) {
        tryReveal();
        return;
      }
      clickAndWait(target, tryReveal);
    };
    var link = douyinMixFindEpisodeLink(ctx, videoId);
    if (link) {
      clickAndWait(link, tryItem);
      return;
    }
    tryItem();
  }

  // 点击搜索结果切集成功后恢复抖音原生合集：清空关键词、隐藏结果面板、
  // 移除条目隐藏标记并回到默认（非搜索）状态。
  function douyinResetMixSearchAfterSwitch() {
    var input = document.getElementById(DY_MIX_SEARCH_ID);
    if (input && document.activeElement === input && input.blur) {
      try {
        input.blur();
      } catch (e) {
        /* 忽略失焦异常 */
      }
    }
    if (typeof douyinMixToolbarReset === "function") {
      douyinMixToolbarReset();
    } else {
      if (input) input.value = "";
      douyinStopMixLoadAll();
      douyinClearMixLoadFailed();
      douyinHideMixResults();
      var ctx = douyinFindMixContext();
      if (ctx) douyinApplyMixFilter(ctx, "", false);
    }
    var fresh = douyinFindMixContext();
    if (fresh) {
      douyinMaybePositionMix(fresh);
      douyinScheduleMixBarSync();
    }
  }

  function douyinBuildMixResultRow(row) {
    var btn = document.createElement("button");
    btn.type = "button";
    btn.className = "wb-dy-mix-result";
    btn.setAttribute("data-wb-dy-mix-video", row.id);
    btn.setAttribute("role", "listitem");
    btn.title = row.prefix + " | " + row.title;
    var thumb = document.createElement("span");
    thumb.className = "wb-dy-mix-result-thumb";
    if (row.cover) {
      var img = document.createElement("img");
      img.loading = "lazy";
      img.decoding = "async";
      img.referrerPolicy = "no-referrer";
      img.alt = "";
      img.src = row.cover;
      img.addEventListener("error", function () {
        img.style.display = "none";
      });
      thumb.appendChild(img);
    }
    var body = document.createElement("span");
    body.className = "wb-dy-mix-result-body";
    var title = document.createElement("span");
    title.className = "wb-dy-mix-result-title";
    var ep = document.createElement("span");
    ep.className = "wb-dy-mix-result-ep";
    ep.textContent = row.prefix;
    title.appendChild(ep);
    title.appendChild(document.createTextNode("｜" + row.title));
    body.appendChild(title);
    var metaText = "";
    if (row.sec > 0) metaText = douyinMixFormatDuration(row.sec);
    if (row.author) metaText += (metaText ? " · " : "") + row.author;
    if (metaText) {
      var meta = document.createElement("span");
      meta.className = "wb-dy-mix-result-meta";
      meta.textContent = metaText;
      body.appendChild(meta);
    }
    btn.appendChild(thumb);
    btn.appendChild(body);
    return btn;
  }

  function douyinSyncMixResultsPosition(ctx, panel, visible) {
    if (!panel) panel = document.getElementById(DY_MIX_RESULTS_ID);
    if (!panel) return;
    if (!visible || !ctx) {
      if (panel.style.display !== "none") panel.style.display = "none";
      return;
    }
    var mount = douyinMixBarMountPoint() || document.body;
    if (!mount) {
      if (panel.style.display !== "none") panel.style.display = "none";
      return;
    }
    if (panel.parentNode !== mount) mount.appendChild(panel);
    var host = douyinMixItemsHost(ctx) || ctx.listEl;
    if (!host || !host.getBoundingClientRect) {
      if (panel.style.display !== "none") panel.style.display = "none";
      return;
    }
    var hostRect = host.getBoundingClientRect();
    var bar = document.getElementById(DY_MIX_TOOLBAR_ID);
    var barRect = bar ? bar.getBoundingClientRect() : null;
    var box = douyinMixScrollTarget(ctx, true, false);
    var boxRect = box ? box.getBoundingClientRect() : null;
    var vw = window.innerWidth || 0;
    var vh = window.innerHeight || 0;
    var clipTop = 0;
    var clipBottom = vh;
    if (boxRect) {
      clipBottom = Math.min(vh || boxRect.bottom, boxRect.bottom);
      if (box !== host) clipTop = Math.max(0, boxRect.top);
    }
    var left = barRect && barRect.width > 0 ? barRect.left : Math.max(0, hostRect.left);
    var width =
      barRect && barRect.width > 0
        ? barRect.width
        : Math.max(
            0,
            Math.min(hostRect.width, vw > 0 ? vw - left : hostRect.width)
          );
    var top =
      barRect && barRect.height > 0
        ? barRect.bottom - 2
        : Math.max(hostRect.top, clipTop);
    var height = clipBottom - top;
    if (hostRect.width <= 0 || width <= 0 || height < 80 || top < clipTop - 1) {
      if (panel.style.display !== "none") panel.style.display = "none";
      return;
    }
    if (panel.style.display !== "flex") panel.style.display = "flex";
    panel.style.left = Math.round(left) + "px";
    panel.style.top = Math.round(top) + "px";
    panel.style.width = Math.round(width) + "px";
    panel.style.height = Math.round(height) + "px";
  }

  function douyinHideMixResults() {
    var panel = document.getElementById(DY_MIX_RESULTS_ID);
    if (panel && panel.style.display !== "none") panel.style.display = "none";
    douyinMixResultsKey = "";
  }

  function douyinMixAppendResultRows(panel) {
    if (!panel || !douyinMixRenderedRows) return;
    var rows = douyinMixRenderedRows;
    if (douyinMixRenderedShown >= rows.length) return;
    var end = Math.min(rows.length, douyinMixRenderedShown + 100);
    var frag = document.createDocumentFragment();
    for (var i = douyinMixRenderedShown; i < end; i++) {
      frag.appendChild(douyinBuildMixResultRow(rows[i]));
    }
    douyinMixRenderedShown = end;
    var more = panel.querySelector(".wb-dy-mix-results-more");
    if (more && more.parentNode) more.parentNode.removeChild(more);
    panel.appendChild(frag);
    if (end < rows.length) {
      var tip = document.createElement("div");
      tip.className = "wb-dy-mix-results-empty wb-dy-mix-results-more";
      tip.style.padding = "10px 12px";
      tip.textContent = "继续下滑加载剩余 " + (rows.length - end) + " 条";
      panel.appendChild(tip);
    }
  }

  function douyinRenderMixApiResults(ctx, catalog, rows, normalized) {
    var panel = douyinMixEnsureResultsPanel();
    var sig =
      douyinMixApiFor +
      "\n" +
      normalized +
      "\n" +
      catalog.total +
      "\n" +
      rows.length +
      "\n" +
      catalog.at;
    if (douyinMixResultsKey !== sig) {
      douyinMixResultsKey = sig;
      while (panel.firstChild) panel.removeChild(panel.firstChild);
      douyinMixRenderedRows = rows;
      douyinMixRenderedShown = 0;
      if (!rows.length) {
        var empty = document.createElement("div");
        empty.className = "wb-dy-mix-results-empty";
        empty.textContent = "没有匹配的剧集";
        panel.appendChild(empty);
      } else {
        douyinMixAppendResultRows(panel);
      }
      panel.scrollTop = 0;
    }
    douyinSyncMixResultsPosition(ctx, panel, true);
  }

  function douyinRenderMixMissNotice(ctx, normalized, loadedCount) {
    var panel = douyinMixEnsureResultsPanel();
    var reason = "未读取到合集接口目录";
    if (douyinMixApiStatus === "failed") {
      reason =
        "合集接口不可用" +
        (douyinMixApiLastError ? "：" + douyinMixApiLastError : "");
    } else if (douyinMixApiStatus === "loading") {
      reason = "正在读取合集目录…";
    }
    var totalHint = douyinMixTotalHint(ctx);
    var sig =
      "notice\n" + normalized + "\n" + reason + "\n" + loadedCount + "\n" + totalHint;
    if (douyinMixResultsKey !== sig) {
      douyinMixResultsKey = sig;
      douyinMixRenderedRows = null;
      douyinMixRenderedShown = 0;
      while (panel.firstChild) panel.removeChild(panel.firstChild);
      var box = document.createElement("div");
      box.className = "wb-dy-mix-results-empty";
      var line1 = document.createElement("div");
      line1.textContent = "没有匹配的剧集";
      line1.style.cssText =
        "margin-bottom:6px;color:var(--semi-color-text-2,rgba(255,255,255,.62));";
      var line2 = document.createElement("div");
      line2.style.cssText =
        "font-size:11px;line-height:16px;word-break:break-all;" +
        "color:var(--semi-color-text-3,rgba(255,255,255,.42));";
      var detail =
        reason + "；当前仅搜索页面已加载的 " + loadedCount + " 集";
      if (totalHint > 0) detail += "（页面显示共 " + totalHint + " 集）";
      line2.textContent = detail;
      box.appendChild(line1);
      box.appendChild(line2);
      panel.appendChild(box);
      panel.scrollTop = 0;
    }
    douyinSyncMixResultsPosition(ctx, panel, true);
  }

  function douyinMixItemPlaying(item) {
    if (!item || !item.querySelectorAll) return false;
    var nodes = item.querySelectorAll("div,span,p,em,i");
    for (var i = 0; i < nodes.length; i++) {
      var el = nodes[i];
      if (el.children && el.children.length > 0) continue;
      var text = String(el.textContent || "").replace(/\s+/g, "");
      if (text !== "播放中") continue;
      var rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) continue;
      var cs = getComputedStyle(el);
      if (cs.display === "none" || cs.visibility === "hidden") continue;
      if (parseFloat(cs.opacity) === 0) continue;
      return true;
    }
    return false;
  }

  function douyinMixCurrentEpisode() {
    var text = "";
    var title = document.querySelector("title");
    if (title) text += " " + String(title.textContent || "");
    var info = document.querySelector(
      '[data-e2e="detail-video-info"],[data-e2e="video-info"],' +
        '[data-e2e="detail-video-desc"],[data-e2e="feed-video-desc"]'
    );
    if (info) text += " " + String(info.textContent || "");
    return douyinEpisodeFromText(text);
  }

  function douyinMixItemPlainText(item) {
    if (!item) return "";
    var now = Date.now();
    var anchor = item.querySelector ? item.querySelector('a[href*="/video/"]') : null;
    var sig = anchor ? anchor.getAttribute("href") || "" : "";
    if (douyinMixItemPlainTextCache) {
      var cached = douyinMixItemPlainTextCache.get(item);
      if (cached && cached.sig === sig && now - cached.at < 4000) return cached.text;
    }
    var text = String(item.textContent || "")
      .replace(/\s+/g, " ")
      .trim();
    if (douyinMixItemPlainTextCache) {
      douyinMixItemPlainTextCache.set(item, { text: text, at: now, sig: sig });
    }
    return text;
  }

  function douyinMixItemHasEpisode(item, episode) {
    if (!episode) return false;
    var text = douyinMixItemPlainText(item);
    var index = text.indexOf(episode);
    while (index >= 0) {
      var next = text.charAt(index + episode.length);
      if (!/\d/.test(next)) return true;
      index = text.indexOf(episode, index + 1);
    }
    return false;
  }

  function douyinFindCurrentMixItem(ctx) {
    var items = (ctx && ctx.items) || [];
    var id = douyinMixCurrentVideoId();
    var i;
    if (id) {
      for (i = 0; i < items.length; i++) {
        if (douyinMixItemHasId(items[i], id)) return items[i];
      }
    }
    for (i = 0; i < items.length; i++) {
      if (douyinMixItemPlaying(items[i])) return items[i];
    }
    var episode = douyinMixCurrentEpisode();
    if (episode) {
      for (i = 0; i < items.length; i++) {
        if (douyinMixItemHasEpisode(items[i], episode)) return items[i];
      }
    }
    return null;
  }

  function douyinScrollMixItemIntoView(ctx, item, force) {
    if (!item || !item.getBoundingClientRect) return false;
    var box = douyinMixScrollTarget(ctx, true, false);
    if (!box) return false;
    var boxRect = box.getBoundingClientRect();
    var itemRect = item.getBoundingClientRect();
    var insetTop = douyinMixBarHeight() + 10;
    var insetBottom = 8;
    if (
      !force &&
      itemRect.top >= boxRect.top + insetTop &&
      itemRect.bottom <= boxRect.bottom - insetBottom
    ) {
      return false;
    }
    var minTop = boxRect.top + insetTop;
    var maxTop = boxRect.bottom - insetBottom - itemRect.height;
    var desired =
      boxRect.top + boxRect.height / 2 - itemRect.height / 2;
    if (maxTop >= minTop) desired = Math.max(minTop, Math.min(maxTop, desired));
    else desired = minTop;
    box.scrollTop = Math.max(0, box.scrollTop + (itemRect.top - desired));
    return true;
  }

  function douyinMaybePositionMix(ctx) {
    if (!ctx) return;
    var key = douyinMixKey(ctx);
    if (!key || douyinMixPositionedKey === key) return;
    if (douyinMixIsSearchLoading()) return;
    var input = document.getElementById(DY_MIX_SEARCH_ID);
    if (input && douyinNormalizeMixQuery(input.value)) return;
    var item = douyinFindCurrentMixItem(ctx);
    if (!item) return;
    douyinMixPositionedKey = key;
    douyinScrollMixItemIntoView(ctx, item);
    douyinScheduleMixBarSync();
  }

  // 仅用于没有「加载更多」按钮、只靠列表滚动触发懒加载的旧版面板。
  // 真实合集面板要滚动的是整页容器，会造成用户可见的页面跳动，因此这里
  // 只接受窄的内部滚动容器；不再覆写 DOM 的 scrollTop 属性，而是同任务内
  // 滚到底、派发 scroll 后立即还原，浏览器绘制前已回到原位置。
  function douyinNudgeMixScroll(box) {
    if (!box || !box.dispatchEvent) return false;
    var max = Math.max(0, box.scrollHeight - box.clientHeight);
    if (max <= 0) return false;
    var prev = box.scrollTop;
    if (prev >= max - 4) return false;
    try {
      box.scrollTop = max;
      box.dispatchEvent(new Event("scroll", { bubbles: true }));
      window.dispatchEvent(new Event("scroll"));
    } catch (e) {
      /* 忽略滚动触发异常 */
    }
    try {
      box.scrollTop = prev;
    } catch (e2) {
      /* 忽略恢复异常 */
    }
    return true;
  }

  function douyinOnMixVisibilityChange() {
    if (document.hidden) return;
    douyinMixPrefetchPaused = false;
    document.removeEventListener("visibilitychange", douyinOnMixVisibilityChange);
    if (douyinMixLoader && douyinMixLoader.mode === "prefetch" && !douyinMixLoadTimer) {
      douyinMixLoadTimer = setTimeout(douyinMixLoaderStep, 120);
    }
  }

  function douyinPausePrefetchForHidden() {
    if (douyinMixPrefetchPaused) return;
    douyinMixPrefetchPaused = true;
    document.addEventListener("visibilitychange", douyinOnMixVisibilityChange);
  }

  function douyinCancelPrefetchPause() {
    if (!douyinMixPrefetchPaused) return;
    douyinMixPrefetchPaused = false;
    document.removeEventListener("visibilitychange", douyinOnMixVisibilityChange);
  }

  function douyinStopMixLoadAll() {
    if (douyinMixLoadTimer) {
      clearTimeout(douyinMixLoadTimer);
      douyinMixLoadTimer = null;
    }
    douyinCancelPrefetchPause();
    douyinMixLoader = null;
    var bar = document.getElementById(DY_MIX_TOOLBAR_ID);
    if (bar && bar.getAttribute(DY_MIX_LOADING_ATTR) === "1") {
      bar.removeAttribute(DY_MIX_LOADING_ATTR);
    }
  }

  function douyinMixIsSearchLoading() {
    return !!(douyinMixLoader && douyinMixLoader.mode === "search");
  }

  function douyinSyncMixBarPosition() {
    if (!douyinMixBarCtx) return;
    var ctx = douyinMixBarCtx;
    douyinSyncMixToolbarPosition(ctx, document.getElementById(DY_MIX_TOOLBAR_ID));
    var results = document.getElementById(DY_MIX_RESULTS_ID);
    if (results && results.style.display !== "none") {
      douyinSyncMixResultsPosition(ctx, results, true);
    }
  }

  function douyinScheduleMixBarSync() {
    if (douyinMixBarRaf) return;
    var invoke = function () {
      douyinMixBarRaf = 0;
      try {
        douyinSyncMixBarPosition();
      } catch (e) {
        /* 忽略定位异常 */
      }
    };
    if (typeof requestAnimationFrame === "function") {
      douyinMixBarRaf = requestAnimationFrame(invoke);
    } else {
      douyinMixBarRaf = setTimeout(invoke, 60);
    }
  }

  function douyinFinishMixLoad(ctx) {
    var state = douyinMixLoader;
    var current = douyinFindMixContext() || ctx;
    var key = current ? douyinMixKey(current) : "";
    if (key && (!state || !state.key || state.key === key)) {
      douyinMixPrefetchKey = key;
      douyinMixPrefetchDoneKey = key;
      douyinMixPrefetchDoneCount = current ? current.items.length : -1;
    }
    douyinStopMixLoadAll();
    if (!current) return;
    var input = document.getElementById(DY_MIX_SEARCH_ID);
    douyinApplyMixFilter(current, input ? input.value : "", false);
    if (input && douyinNormalizeMixQuery(input.value)) douyinScrollMixTop(current);
    douyinMaybePositionMix(current);
    douyinSyncMixToolbarPosition(current, document.getElementById(DY_MIX_TOOLBAR_ID));
  }

  function douyinMarkMixLoadFailed(state, ctx) {
    if (!state || state.mode !== "search") return;
    var input = document.getElementById(DY_MIX_SEARCH_ID);
    douyinMixLoadFailKey = state.key || "";
    douyinMixLoadFailCount = ctx ? ctx.items.length : -1;
    douyinMixLoadFailQuery = input ? douyinNormalizeMixQuery(input.value) : "";
    if (douyinMixApiStatus === "failed") douyinMixScheduleApiRetry(douyinMixLoadFailKey);
  }

  function douyinClearMixLoadFailed() {
    if (!douyinMixLoadFailKey) return;
    douyinMixLoadFailKey = "";
    douyinMixLoadFailCount = -1;
    douyinMixLoadFailQuery = "";
    douyinMixPrefetchDoneKey = "";
    douyinMixPrefetchDoneCount = -1;
  }

  function douyinMixCreateLoader(mode, key, ctx, total) {
    var now = Date.now();
    return {
      mode: mode,
      key: key,
      ctx: ctx,
      total: total || 0,
      lastCount: ctx.items.length,
      lastGrow: now,
      start: now,
      pendingSince: 0,
      pendingMs: mode === "search" ? 2200 : 2000,
      stalls: 0,
      maxStalls: 3,
      clicks: 0,
      maxClicks: 80,
      maxMs: 45000,
      lastKick: 0,
      kickCount: 0,
      sawButton: false,
      idleMs: 2400,
      graceMs: mode === "search" ? 0 : 1200
    };
  }

  function douyinMixLoaderStep() {
    douyinMixLoadTimer = null;
    var state = douyinMixLoader;
    if (!state) return;
    if (!douyinMixWanted()) {
      douyinStopMixLoadAll();
      return;
    }
    if (state.mode === "prefetch" && document.hidden) {
      douyinPausePrefetchForHidden();
      return;
    }
    var ctx = douyinRefreshMixCtx(state.ctx) || douyinFindMixContext();
    var input = document.getElementById(DY_MIX_SEARCH_ID);
    if (!ctx) {
      state.ctxMiss = (state.ctxMiss || 0) + 1;
      if (state.ctxMiss <= 12) {
        douyinMixLoadTimer = setTimeout(douyinMixLoaderStep, 180);
        return;
      }
      douyinStopMixLoadAll();
      return;
    }
    state.ctxMiss = 0;
    state.ctx = ctx;
    var key = douyinMixKey(ctx);
    if (key && state.key && key !== state.key) {
      var wasSearch = state.mode === "search";
      douyinStopMixLoadAll();
      douyinApplyMixFilter(ctx, input ? input.value : "", false);
      if (wasSearch && input && douyinNormalizeMixQuery(input.value)) {
        douyinStartMixLoadAll();
      } else {
        douyinEnsureIdlePrefetch(ctx);
      }
      return;
    }
    var query = input ? douyinNormalizeMixQuery(input.value) : "";
    if (state.mode === "search" && !query) {
      douyinStopMixLoadAll();
      douyinApplyMixFilter(ctx, input ? input.value : "", false);
      return;
    }
    var now = Date.now();
    var count = ctx.items.length;
    if (count !== state.lastCount) {
      state.lastCount = count;
      state.lastGrow = now;
      state.pendingSince = 0;
      state.stalls = 0;
      if (!state.total) state.total = douyinMixTotalHint(ctx);
      if (state.mode === "search") {
        douyinApplyMixFilter(ctx, input ? input.value : "", false);
      }
      douyinMaybePositionMix(ctx);
    }
    var total = state.total || 0;
    if (total > 0 && count >= total) {
      douyinFinishMixLoad(ctx);
      return;
    }
    if (state.pendingSince) {
      if (now - state.pendingSince < state.pendingMs) {
        douyinMixLoadTimer = setTimeout(douyinMixLoaderStep, 110);
        return;
      }
      state.pendingSince = 0;
      state.stalls = (state.stalls || 0) + 1;
      if (state.stalls >= state.maxStalls) {
        douyinMarkMixLoadFailed(state, ctx);
        douyinFinishMixLoad(ctx);
        return;
      }
    }
    if (now - state.start > state.maxMs || (state.clicks || 0) >= state.maxClicks) {
      douyinMarkMixLoadFailed(state, ctx);
      douyinFinishMixLoad(ctx);
      return;
    }
    var button = douyinFindMixLoadMoreButton(ctx);
    if (button) {
      state.sawButton = true;
      state.pendingSince = now;
      state.clicks = (state.clicks || 0) + 1;
      try {
        button.click();
      } catch (e) {
        /* 忽略按钮点击异常，继续轮询 */
      }
      douyinMixLoadTimer = setTimeout(douyinMixLoaderStep, 110);
      return;
    }
    if (state.sawButton) {
      if (now - state.lastGrow < state.idleMs) {
        douyinMixLoadTimer = setTimeout(douyinMixLoaderStep, 130);
        return;
      }
      douyinFinishMixLoad(ctx);
      return;
    }
    var box = douyinMixScrollTarget(ctx, false, true);
    if (box) {
      if (
        !douyinMixIsVirtualModal(ctx) &&
        state.kickCount < 2 &&
        (!state.lastKick || now - state.lastKick > 600)
      ) {
        state.lastKick = now;
        state.kickCount = (state.kickCount || 0) + 1;
        douyinNudgeMixScroll(box);
      }
      if (now - state.lastGrow < state.idleMs) {
        douyinMixLoadTimer = setTimeout(douyinMixLoaderStep, 180);
        return;
      }
    } else if (now - state.start < state.graceMs) {
      douyinMixLoadTimer = setTimeout(douyinMixLoaderStep, 200);
      return;
    }
    if (now - state.lastGrow < state.idleMs) {
      douyinMixLoadTimer = setTimeout(douyinMixLoaderStep, 200);
      return;
    }
    douyinFinishMixLoad(ctx);
  }

  function douyinMaybePrefetchMix(ctx) {
    if (!ctx) return;
    var key = douyinMixKey(ctx);
    if (!key) return;
    if (douyinMixIsVirtualModal(ctx)) {
      if (douyinMixLoader && douyinMixLoader.mode === "prefetch") douyinStopMixLoadAll();
      return;
    }
    if (key !== douyinMixPrefetchKey) {
      douyinMixPrefetchKey = key;
      douyinMixPrefetchDoneKey = "";
      douyinMixPrefetchDoneCount = -1;
      douyinMixPositionedKey = "";
      if (douyinMixLoadFailKey !== key) {
        douyinMixLoadFailKey = "";
        douyinMixLoadFailCount = -1;
        douyinMixLoadFailQuery = "";
      }
      if (douyinMixLoader && douyinMixLoader.mode !== "search") douyinStopMixLoadAll();
    }
    if (!douyinPrefetchWanted()) {
      if (douyinMixLoader && douyinMixLoader.mode === "prefetch") douyinStopMixLoadAll();
      return;
    }
    // 接口目录可用 / 正在加载同一合集时不做 DOM 预加载，避免网络请求与
    // 「加载更多」点击同时进行造成重复劳动。
    if (douyinMixApiCatalogFor(ctx)) {
      if (douyinMixLoader && douyinMixLoader.mode === "prefetch") douyinStopMixLoadAll();
      return;
    }
    if (douyinMixApiStatus === "loading" && douyinMixApiFor === key) {
      if (douyinMixLoader && douyinMixLoader.mode === "prefetch") douyinStopMixLoadAll();
      return;
    }
    if (
      douyinMixPrefetchDoneKey === key &&
      douyinMixPrefetchDoneCount >= 0 &&
      ctx.items.length !== douyinMixPrefetchDoneCount
    ) {
      douyinMixPrefetchDoneKey = "";
      douyinMixPrefetchDoneCount = -1;
    }
    if (douyinMixPrefetchDoneKey === key) return;
    if (douyinMixLoader) return;
    var total = douyinMixTotalHint(ctx);
    if (total > 0 && ctx.items.length >= total) {
      douyinMixPrefetchDoneKey = key;
      douyinMixPrefetchDoneCount = ctx.items.length;
      return;
    }
    douyinMixLoader = douyinMixCreateLoader("prefetch", key, ctx, total);
    douyinMixLoadTimer = setTimeout(douyinMixLoaderStep, 30);
  }

  function douyinCancelIdlePrefetch() {
    if (douyinMixIdlePrefetchHandle && typeof cancelIdleCallback === "function") {
      cancelIdleCallback(douyinMixIdlePrefetchHandle);
    }
    douyinMixIdlePrefetchHandle = 0;
    if (douyinMixIdlePrefetchTimer) {
      clearTimeout(douyinMixIdlePrefetchTimer);
      douyinMixIdlePrefetchTimer = 0;
    }
    douyinMixIdlePrefetchKey = "";
  }

  function douyinRunIdlePrefetch() {
    douyinMixIdlePrefetchHandle = 0;
    douyinMixIdlePrefetchTimer = 0;
    douyinMixIdlePrefetchKey = "";
    if (!douyinMixWanted() || !douyinPrefetchWanted() || document.hidden) return;
    var ctx = douyinFindMixContext();
    if (!ctx) return;
    var key = douyinMixKey(ctx);
    if (!key) return;
    var input = document.getElementById(DY_MIX_SEARCH_ID);
    if (input && douyinNormalizeMixQuery(input.value)) return;
    if (douyinMixApiStatus === "loading" && douyinMixApiFor === key) return;
    if (douyinMixApiCatalogFor(ctx)) return;
    if (douyinMixApiFailKey === key && Date.now() - douyinMixApiFailAt < 4000) {
      douyinMaybePrefetchMix(ctx);
      return;
    }
    douyinMixMaybePrepareApi(ctx, false);
  }

  // 空闲时才预热合集：优先走轻量的接口目录，失败后才回退 DOM 预加载。
  function douyinEnsureIdlePrefetch(ctx) {
    if (!ctx || !douyinPrefetchWanted()) {
      douyinCancelIdlePrefetch();
      return;
    }
    var key = douyinMixKey(ctx);
    if (!key) return;
    if (douyinMixApiCatalogFor(ctx)) return;
    if (douyinMixApiStatus === "loading" && douyinMixApiFor === key) return;
    if (douyinMixLoader && douyinMixLoader.mode === "prefetch") return;
    if (
      douyinMixIdlePrefetchKey === key &&
      (douyinMixIdlePrefetchHandle || douyinMixIdlePrefetchTimer)
    ) {
      return;
    }
    douyinCancelIdlePrefetch();
    douyinMixIdlePrefetchKey = key;
    if (typeof requestIdleCallback === "function") {
      douyinMixIdlePrefetchHandle = requestIdleCallback(douyinRunIdlePrefetch, {
        timeout: 1500
      });
    } else {
      douyinMixIdlePrefetchTimer = setTimeout(douyinRunIdlePrefetch, 700);
    }
  }

  function douyinSetMixLoadingUi(on) {
    var bar = document.getElementById(DY_MIX_TOOLBAR_ID);
    if (bar) {
      if (on) bar.setAttribute(DY_MIX_LOADING_ATTR, "1");
      else if (bar.getAttribute(DY_MIX_LOADING_ATTR) === "1") {
        bar.removeAttribute(DY_MIX_LOADING_ATTR);
      }
    }
  }

  function douyinStartMixLoadAll() {
    var ctx = douyinFindMixContext();
    var input = document.getElementById(DY_MIX_SEARCH_ID);
    if (!ctx || !input || !douyinNormalizeMixQuery(input.value)) return;
    douyinCancelIdlePrefetch();
    var key = douyinMixKey(ctx);
    var normQuery = douyinNormalizeMixQuery(input.value);
    if (douyinMixApiCatalogFor(ctx)) {
      if (douyinMixLoader && douyinMixLoader.mode === "search") douyinStopMixLoadAll();
      return;
    }
    if (
      douyinMixLoadFailKey === key &&
      douyinMixLoadFailCount === ctx.items.length &&
      douyinMixLoadFailQuery === normQuery
    ) {
      return;
    }
    douyinMixMaybePrepareApi(ctx, false);
    if (douyinMixApiCatalogFor(ctx)) {
      if (douyinMixLoader && douyinMixLoader.mode === "search") douyinStopMixLoadAll();
      return;
    }
    if (douyinMixApiSearchLoading(ctx)) {
      if (douyinMixLoader && douyinMixLoader.mode === "search") douyinStopMixLoadAll();
      douyinSetMixLoadingUi(true);
      return;
    }
    var total = douyinMixTotalHint(ctx);
    if (total > 0 && ctx.items.length >= total) {
      douyinMixPrefetchKey = key;
      douyinMixPrefetchDoneKey = key;
      douyinMixPrefetchDoneCount = ctx.items.length;
      return;
    }
    if (douyinMixLoader) {
      if (douyinMixLoader.mode === "search") return;
      var active = douyinMixLoader;
      active.mode = "search";
      if (key) active.key = key;
      active.total = total || active.total || 0;
      active.stalls = 0;
      active.clicks = 0;
      active.start = Date.now();
      active.pendingMs = 2200;
      active.maxStalls = 3;
      active.maxMs = 45000;
      active.maxClicks = 80;
      active.idleMs = 2400;
      douyinSetMixLoadingUi(true);
      return;
    }
    if (douyinMixPrefetchDoneKey && douyinMixPrefetchDoneKey === key) {
      if (!douyinFindMixLoadMoreButton(ctx)) return;
    }
    douyinMixLoader = douyinMixCreateLoader("search", key, ctx, total);
    douyinSetMixLoadingUi(true);
    douyinMixLoadTimer = setTimeout(douyinMixLoaderStep, 30);
  }

  function douyinSetMixToolbarStatus(raw, normalized, countText) {
    var toolbar = document.getElementById(DY_MIX_TOOLBAR_ID);
    if (!toolbar) return;
    var count = document.getElementById(DY_MIX_COUNT_ID);
    if (count) {
      if (count.textContent !== countText) count.textContent = countText;
      var hideCount = !normalized;
      if (count.hidden !== hideCount) count.hidden = hideCount;
    }
    var clear = document.getElementById(DY_MIX_CLEAR_ID);
    if (clear) {
      var hideClear = !raw;
      if (clear.hidden !== hideClear) clear.hidden = hideClear;
    }
  }

  function douyinApplyMixFilter(ctx, query, scroll) {
    var raw = String(query || "");
    var normalized = douyinNormalizeMixQuery(raw);
    var items = (ctx && ctx.items) || [];
    var i;
    var filterToken = ++douyinMixFilterToken;
    if (!normalized) {
      var hidden = document.querySelectorAll("[" + DY_MIX_HIDDEN_ATTR + "]");
      for (i = 0; i < items.length; i++) {
        if (items[i].getAttribute(DY_MIX_HIDDEN_ATTR) === "1") {
          items[i].removeAttribute(DY_MIX_HIDDEN_ATTR);
        }
      }
      for (i = 0; i < hidden.length; i++) {
        if (items.indexOf(hidden[i]) < 0) hidden[i].removeAttribute(DY_MIX_HIDDEN_ATTR);
      }
      douyinSetMixToolbarStatus(raw, normalized, "");
      var emptyCountEl = document.getElementById(DY_MIX_COUNT_ID);
      if (emptyCountEl && emptyCountEl.title !== "") emptyCountEl.title = "";
      douyinHideMixResults();
      return;
    }
    var catalog = normalized ? douyinMixApiCatalogFor(ctx) : null;
    if (catalog) {
      var apiMatched = douyinMixApiMatches(catalog, normalized);
      douyinRenderMixApiResults(ctx, catalog, apiMatched, normalized);
      for (i = 0; i < items.length; i++) {
        if (items[i].getAttribute(DY_MIX_HIDDEN_ATTR) === "1") {
          items[i].removeAttribute(DY_MIX_HIDDEN_ATTR);
        }
      }
      var apiCount = apiMatched.length
        ? apiMatched.length + "/" + catalog.total
        : "无匹配";
      douyinSetMixToolbarStatus(raw, normalized, apiCount);
      var apiCountEl = document.getElementById(DY_MIX_COUNT_ID);
      if (apiCountEl) {
        apiCountEl.title = "来源：抖音合集接口（共 " + catalog.total + " 集）";
      }
      if (scroll) {
        var panel = document.getElementById(DY_MIX_RESULTS_ID);
        if (panel) panel.scrollTop = 0;
      }
      return;
    }
    var apiLoading = normalized && douyinMixApiSearchLoading(ctx);
    var loading = douyinMixIsSearchLoading();
    var finish = function (matched) {
      if (filterToken !== douyinMixFilterToken) return;
      var stale = document.querySelectorAll("[" + DY_MIX_HIDDEN_ATTR + "]");
      for (var h = 0; h < stale.length; h++) {
        if (items.indexOf(stale[h]) < 0) stale[h].removeAttribute(DY_MIX_HIDDEN_ATTR);
      }
      var countText = "";
      if (apiLoading) {
        countText = "加载中…";
      } else if (loading) {
        countText = items.length ? matched + "/" + items.length + "+" : "加载中…";
      } else {
        countText = matched ? matched + "/" + items.length : "无匹配";
      }
      douyinSetMixToolbarStatus(raw, normalized, countText);
      var domCountEl = document.getElementById(DY_MIX_COUNT_ID);
      if (domCountEl) {
        var countTitle = "";
        if (apiLoading) {
          countTitle = "正在读取合集目录…";
        } else if (douyinMixApiStatus === "failed") {
          countTitle =
            "接口不可用" +
            (douyinMixApiLastError ? "：" + douyinMixApiLastError : "") +
            "，已回退页面列表加载";
        }
        if (domCountEl.title !== countTitle) domCountEl.title = countTitle;
      }
      if (!loading && !apiLoading && matched === 0) {
        douyinRenderMixMissNotice(ctx, normalized, items.length);
      } else {
        douyinHideMixResults();
      }
      if (scroll && !loading && !apiLoading) douyinScrollMixTop(ctx);
    };
    var matched = 0;
    var index = 0;
    var applyRange = function (end) {
      for (; index < end; index++) {
        var item = items[index];
        var hit = douyinMixMatches(item, normalized);
        if (hit) matched++;
        if (hit) {
          if (item.getAttribute(DY_MIX_HIDDEN_ATTR) === "1") {
            item.removeAttribute(DY_MIX_HIDDEN_ATTR);
          }
        } else if (item.getAttribute(DY_MIX_HIDDEN_ATTR) !== "1") {
          item.setAttribute(DY_MIX_HIDDEN_ATTR, "1");
        }
      }
    };
    if (items.length <= 60) {
      applyRange(items.length);
      finish(matched);
      return;
    }
    // 长列表分片过滤：输入 / 加载更多期间避免一次性扫描全部条目卡住主线程。
    var step = function () {
      if (filterToken !== douyinMixFilterToken) return;
      var end = Math.min(items.length, index + 60);
      applyRange(end);
      if (index < items.length) {
        setTimeout(step, 0);
        return;
      }
      finish(matched);
    };
    step();
  }

  var DY_MIX_SEARCH_SVG =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" ' +
    'aria-hidden="true"><circle cx="11" cy="11" r="7"></circle>' +
    '<path d="M20 20l-4-4"></path></svg>';

  function douyinBuildMixToolbar() {
    var bar = document.createElement("div");
    bar.id = DY_MIX_TOOLBAR_ID;
    bar.setAttribute(DY_MIX_UI_ATTR, "toolbar");
    bar.setAttribute("role", "search");
    var searchWrap = document.createElement("div");
    searchWrap.className = "wb-dy-mix-search";
    var icon = document.createElement("span");
    icon.className = "wb-dy-mix-icon";
    icon.setAttribute("aria-hidden", "true");
    icon.innerHTML = DY_MIX_SEARCH_SVG;
    var input = document.createElement("input");
    input.id = DY_MIX_SEARCH_ID;
    input.type = "text";
    input.placeholder = "搜索合集...";
    input.setAttribute("aria-label", "搜索合集");
    input.setAttribute("autocomplete", "off");
    input.setAttribute("spellcheck", "false");
    var clear = document.createElement("button");
    clear.id = DY_MIX_CLEAR_ID;
    clear.type = "button";
    clear.title = "清空搜索";
    clear.setAttribute("aria-label", "清空搜索");
    clear.textContent = "×";
    clear.hidden = true;
    searchWrap.appendChild(icon);
    searchWrap.appendChild(input);
    searchWrap.appendChild(clear);
    var count = document.createElement("span");
    count.id = DY_MIX_COUNT_ID;
    count.setAttribute("aria-live", "polite");
    count.hidden = true;
    var currentBtn = document.createElement("button");
    currentBtn.id = DY_MIX_CURRENT_ID;
    currentBtn.type = "button";
    currentBtn.innerHTML =
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" ' +
      'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      '<circle cx="12" cy="12" r="3"></circle>' +
      '<path d="M12 2v3M12 19v3M2 12h3M19 12h3"></path></svg><span>当前</span>';
    currentBtn.title = "定位到当前播放剧集";
    currentBtn.setAttribute("aria-label", "定位到当前播放剧集");
    var topBtn = document.createElement("button");
    topBtn.id = DY_MIX_TOP_ID;
    topBtn.type = "button";
    topBtn.innerHTML =
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" ' +
      'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      '<path d="M12 19V5"></path><path d="M5 12l7-7 7 7"></path></svg><span>顶部</span>';
    topBtn.title = "回到合集顶部";
    topBtn.setAttribute("aria-label", "回到合集顶部");
    bar.appendChild(searchWrap);
    bar.appendChild(count);
    bar.appendChild(currentBtn);
    bar.appendChild(topBtn);

    var filterRetry = 0;
    var filterTimer = 0;
    var composing = false;
    var matchIndex = -1;
    var hitTimer = 0;
    var cancelPendingFilter = function () {
      if (filterTimer) {
        clearTimeout(filterTimer);
        filterTimer = 0;
      }
      if (filterRetry) {
        clearTimeout(filterRetry);
        filterRetry = 0;
      }
    };
    douyinMixToolbarCancel = cancelPendingFilter;
    var runFilter = function (scroll) {
      var ctx = douyinFindMixContext();
      if (!ctx) {
        if (!filterRetry) {
          filterRetry = setTimeout(function () {
            filterRetry = 0;
            var again = douyinFindMixContext();
            if (!again) return;
            if (douyinNormalizeMixQuery(input.value)) douyinStartMixLoadAll();
            douyinApplyMixFilter(again, input.value, scroll);
            douyinSyncMixToolbarPosition(again, document.getElementById(DY_MIX_TOOLBAR_ID));
          }, 140);
        }
        return;
      }
      if (filterRetry) {
        clearTimeout(filterRetry);
        filterRetry = 0;
      }
      douyinApplyMixFilter(ctx, input.value, scroll);
    };
    var focusInput = function () {
      try {
        input.focus({ preventScroll: true });
      } catch (e) {
        try {
          input.focus();
        } catch (e2) {
          /* 忽略焦点异常 */
        }
      }
    };
    var refocusInput = function () {
      if (document.activeElement !== input) focusInput();
      setTimeout(function () {
        if (document.activeElement !== input) focusInput();
      }, 0);
    };
    var resetSearch = function () {
      cancelPendingFilter();
      input.value = "";
      composing = false;
      matchIndex = -1;
      douyinStopMixLoadAll();
      douyinClearMixLoadFailed();
      var ctx = douyinFindMixContext();
      if (ctx) douyinEnsureIdlePrefetch(ctx);
      runFilter(false);
    };
    douyinMixToolbarReset = resetSearch;
    var applyInput = function () {
      filterTimer = 0;
      if (!input.isConnected) return;
      if (douyinNormalizeMixQuery(input.value)) {
        douyinClearMixLoadFailed();
        douyinStartMixLoadAll();
      } else {
        douyinStopMixLoadAll();
        douyinClearMixLoadFailed();
        var ctx = douyinFindMixContext();
        if (ctx) douyinEnsureIdlePrefetch(ctx);
      }
      runFilter(false);
    };
    var handleInput = function () {
      if (filterTimer) {
        clearTimeout(filterTimer);
        filterTimer = 0;
      }
      // 小列表（<=60 项）保持同步过滤的即时响应；长列表再防抖，避免输入卡顿。
      var ctxNow = douyinMixBarCtx;
      var itemCount = ctxNow && ctxNow.items ? ctxNow.items.length : 0;
      if (itemCount <= 60) {
        applyInput();
        return;
      }
      filterTimer = setTimeout(applyInput, 90);
    };
    input.addEventListener("compositionstart", function () {
      composing = true;
    });
    input.addEventListener("compositionend", function () {
      composing = false;
      matchIndex = -1;
      handleInput();
    });
    input.addEventListener("focus", function () {
      var ctx = douyinFindMixContext();
      if (!ctx || !douyinPrefetchWanted()) return;
      douyinCancelIdlePrefetch();
      douyinMixMaybePrepareApi(ctx, false);
    });
    input.addEventListener("input", function (e) {
      if (composing || (e && e.isComposing)) return;
      matchIndex = -1;
      handleInput();
    });
    input.addEventListener("pointerdown", refocusInput);
    input.addEventListener("mousedown", refocusInput);
    input.addEventListener("click", refocusInput);
    input.addEventListener("touchstart", refocusInput);
    input.addEventListener("keydown", function (e) {
      if (e.key === "Escape" || e.keyCode === 27) {
        if (!input.value) return;
        e.preventDefault();
        e.stopPropagation();
        resetSearch();
        return;
      }
      if (e.key === "Enter" && !composing) {
        if (filterTimer) {
          clearTimeout(filterTimer);
          filterTimer = 0;
          applyInput();
        }
        var query = douyinNormalizeMixQuery(input.value);
        if (!query) return;
        var ctx = douyinFindMixContext();
        if (!ctx) return;
        var apiPanel = document.getElementById(DY_MIX_RESULTS_ID);
        var apiRows =
          apiPanel && apiPanel.style.display !== "none"
            ? apiPanel.querySelectorAll(".wb-dy-mix-result")
            : null;
        if (apiRows && apiRows.length) {
          e.preventDefault();
          e.stopPropagation();
          matchIndex = e.shiftKey
            ? matchIndex <= 0
              ? apiRows.length - 1
              : matchIndex - 1
            : (matchIndex + 1) % apiRows.length;
          for (var ri = 0; ri < apiRows.length; ri++) {
            if (ri === matchIndex) {
              apiRows[ri].setAttribute("data-wb-dy-mix-active", "1");
            } else {
              apiRows[ri].removeAttribute("data-wb-dy-mix-active");
            }
          }
          if (apiRows[matchIndex].scrollIntoView) {
            apiRows[matchIndex].scrollIntoView({ block: "nearest" });
          }
          return;
        }
        var matches = [];
        for (var mi = 0; mi < ctx.items.length; mi++) {
          if (douyinMixMatches(ctx.items[mi], query)) matches.push(ctx.items[mi]);
        }
        if (!matches.length) return;
        e.preventDefault();
        e.stopPropagation();
        matchIndex = e.shiftKey
          ? (matchIndex <= 0 ? matches.length - 1 : matchIndex - 1)
          : (matchIndex + 1) % matches.length;
        var targetItem = matches[matchIndex];
        douyinScrollMixItemIntoView(ctx, targetItem, true);
        douyinScheduleMixBarSync();
        if (targetItem.setAttribute) {
          targetItem.setAttribute("data-wb-dy-mix-hit", "1");
          if (hitTimer) clearTimeout(hitTimer);
          hitTimer = setTimeout(function () {
            hitTimer = 0;
            if (targetItem.removeAttribute) targetItem.removeAttribute("data-wb-dy-mix-hit");
          }, 1100);
        }
      }
    });
    clear.addEventListener("click", function () {
      resetSearch();
      focusInput();
    });
    topBtn.addEventListener("click", function () {
      var ctx = douyinFindMixContext();
      if (ctx) {
        if (input.value) resetSearch();
        matchIndex = -1;
        douyinScrollMixTop(ctx);
        douyinScheduleMixBarSync();
      }
    });
    currentBtn.addEventListener("click", function () {
      var ctx = douyinFindMixContext();
      if (!ctx) return;
      if (input.value) resetSearch();
      var item = douyinFindCurrentMixItem(ctx);
      if (!item) return;
      var key = douyinMixKey(ctx);
      if (key) douyinMixPositionedKey = key;
      if (douyinScrollMixItemIntoView(ctx, item, true)) douyinScheduleMixBarSync();
    });
    searchWrap.addEventListener("click", function (e) {
      if (e.target === searchWrap || e.target === icon) refocusInput();
    });
    var stopBarEvent = function (e) {
      if (e && e.stopPropagation) e.stopPropagation();
    };
    var barEvents = [
      "click",
      "dblclick",
      "mousedown",
      "mouseup",
      "pointerdown",
      "pointerup",
      "touchstart",
      "touchend",
      "keydown",
      "keypress",
      "keyup",
      "beforeinput",
      "input",
      "compositionstart",
      "compositionupdate",
      "compositionend",
      "change",
      "paste",
      "copy",
      "cut",
      "focusin"
    ];
    for (var be = 0; be < barEvents.length; be++) {
      bar.addEventListener(barEvents[be], stopBarEvent);
    }
    return bar;
  }

  function douyinRemoveMixTools() {
    if (douyinMixHideTimer) {
      clearTimeout(douyinMixHideTimer);
      douyinMixHideTimer = null;
    }
    douyinCancelIdlePrefetch();
    douyinStopMixLoadAll();
    douyinInvalidateMixScrollCache();
    if (douyinMixBarResizeObs) {
      try {
        douyinMixBarResizeObs.disconnect();
      } catch (e) {
        /* 忽略观察器异常 */
      }
      douyinMixBarResizeObs = null;
    }
    douyinMixBarResizeEl = null;
    douyinMixBarHeightCache = 48;
    douyinMixBarStyleRef = null;
    douyinMixBarStyleLast = {};
    douyinMixBarCtx = null;
    if (douyinMixBarRaf) {
      if (typeof cancelAnimationFrame === "function") cancelAnimationFrame(douyinMixBarRaf);
      else clearTimeout(douyinMixBarRaf);
      douyinMixBarRaf = 0;
    }
    var ui = document.querySelectorAll("[" + DY_MIX_UI_ATTR + "]");
    for (var i = 0; i < ui.length; i++) {
      if (ui[i].parentNode) ui[i].parentNode.removeChild(ui[i]);
    }
    douyinReleaseMixPads(null);
    if (typeof douyinMixToolbarCancel === "function") douyinMixToolbarCancel();
    douyinMixToolbarCancel = null;
    douyinMixToolbarReset = null;
    var hidden = document.querySelectorAll("[" + DY_MIX_HIDDEN_ATTR + "]");
    for (var k = 0; k < hidden.length; k++) hidden[k].removeAttribute(DY_MIX_HIDDEN_ATTR);
    douyinMixResultsKey = "";
    douyinMixSeenKey = "";
    douyinMixSeenAt = 0;
    douyinMixHeaderCacheKey = "";
    douyinMixHeaderCacheEl = null;
    douyinMixHeaderCacheAt = 0;
    douyinMixHeaderMissKey = "";
    douyinMixHeaderMissAt = 0;
    douyinMixTotalCacheKey = "";
    douyinMixTotalCacheNode = null;
    douyinMixTotalCacheVal = 0;
    douyinMixTotalCacheAt = 0;
    douyinMixFilterToken++;
    douyinMixRenderedRows = null;
    douyinMixRenderedShown = 0;
    if (typeof WeakMap === "function") {
      douyinMixKeyCache = new WeakMap();
      douyinMixInCache = new WeakMap();
      douyinMixItemTextCache = new WeakMap();
      douyinMixItemPlainTextCache = new WeakMap();
    }
    douyinMixPositionedKey = "";
    douyinMixApiReqSeq++;
    douyinMixClearApiRetry();
    if (douyinMixApiStatus === "loading") {
      douyinMixApiStatus = "idle";
      douyinMixApiFor = "";
    }
  }

  function douyinSyncMixTools() {
    if (!document.body) return;
    if (!douyinMixWanted()) {
      douyinRemoveMixTools();
      return;
    }
    var ctx = douyinFindMixContext();
    if (!ctx) {
      if (douyinMixHideTimer) return;
      douyinMixHideTimer = setTimeout(function () {
        douyinMixHideTimer = null;
        if (!douyinMixWanted()) {
          douyinRemoveMixTools();
          return;
        }
        if (douyinFindMixContext()) {
          douyinSyncMixTools();
          return;
        }
        douyinRemoveMixTools();
      }, 600);
      return;
    }
    if (douyinMixHideTimer) {
      clearTimeout(douyinMixHideTimer);
      douyinMixHideTimer = null;
    }
    douyinMixBarCtx = ctx;
    var key = douyinMixKey(ctx);
    var input = document.getElementById(DY_MIX_SEARCH_ID);
    if (key && key !== douyinMixPrefetchKey) {
      if (douyinMixPrefetchKey) {
        var unstableKey =
          /^(vid|cur):/.test(key) || /^(vid|cur):/.test(douyinMixPrefetchKey);
        if (!unstableKey && input && input.value) input.value = "";
        if (douyinMixLoader) douyinStopMixLoadAll();
        douyinCancelIdlePrefetch();
      }
      douyinMixPrefetchKey = key;
      douyinMixPrefetchDoneKey = "";
      douyinMixPrefetchDoneCount = -1;
      douyinMixPositionedKey = "";
      if (douyinMixLoadFailKey && douyinMixLoadFailKey !== key) {
        douyinMixLoadFailKey = "";
        douyinMixLoadFailCount = -1;
        douyinMixLoadFailQuery = "";
      }
    }
    var bars = document.querySelectorAll("[" + DY_MIX_UI_ATTR + '="toolbar"]');
    var bar = null;
    for (var i = 0; i < bars.length; i++) {
      if (!bar) bar = bars[i];
      else if (bars[i].parentNode) bars[i].parentNode.removeChild(bars[i]);
    }
    if (!bar) {
      bar = douyinBuildMixToolbar();
    }
    var mount = douyinMixBarMountPoint();
    var barParent = mount || document.body;
    if (bar.parentNode !== barParent) barParent.appendChild(bar);
    if (!mount) {
      douyinSetMixBarStyle(bar, "display", "none");
      return;
    }
    douyinSyncMixToolbarPosition(ctx, bar);
    douyinApplyMixFilter(ctx, input ? input.value : "", false);
    var hasQuery = !!(input && douyinNormalizeMixQuery(input.value));
    if (hasQuery) {
      if (!douyinMixLoader || douyinMixLoader.mode !== "search") {
        douyinStartMixLoadAll();
        douyinApplyMixFilter(ctx, input.value, false);
      }
    } else {
      douyinEnsureIdlePrefetch(ctx);
    }
    douyinMaybePositionMix(ctx);
  }

