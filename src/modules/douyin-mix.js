  /* ---------------- 右侧合集列表：搜索 + 回到顶部 ---------------- */
  function douyinIsVisible(el) {
    if (!el || el.nodeType !== 1 || !el.getBoundingClientRect) return false;
    if (!douyinIsShown(el)) return false;
    var rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  }

  function douyinIsShown(el) {
    if (!el || el.nodeType !== 1) return false;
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
      if (douyinMixItemScore(kids[i]) > 0) items.push(kids[i]);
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
    var roots = scope.querySelectorAll('[data-e2e="aweme-mix"]');
    for (var i = 0; i < roots.length; i++) {
      if (!douyinIsVisible(roots[i])) continue;
      var rootList = douyinFindMixList(roots[i]);
      if (rootList) return { mount: roots[i], listEl: rootList.listEl, items: rootList.items };
    }
    var list = douyinFindMixList(scope);
    if (!list) return null;
    return {
      mount: mountFallback || list.listEl,
      listEl: list.listEl,
      items: list.items
    };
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

  function douyinMixKey(ctx) {
    var mount = ctx && ctx.mount;
    var header =
      mount && mount.querySelector
        ? mount.querySelector('[data-e2e="cover-age-title-container"]')
        : null;
    var key = header ? douyinCleanText(header).slice(0, 80) : "";
    if (!key && ctx && ctx.listEl && ctx.listEl.firstElementChild) {
      key = douyinCleanText(ctx.listEl.firstElementChild.textContent || "").slice(0, 40);
    }
    if (!key && mount) key = douyinCleanText(mount.textContent || "").slice(0, 40);
    return key;
  }

  function douyinMixHeaderEl(ctx) {
    var mount = ctx && ctx.mount;
    if (!mount || !mount.querySelector) return null;
    return mount.querySelector('[data-e2e="cover-age-title-container"]');
  }

  function douyinMixBarHeight() {
    var bar = document.getElementById(DY_MIX_TOOLBAR_ID);
    if (!bar) return 48;
    var height = bar.offsetHeight || 0;
    return height > 0 ? height : 48;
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
  function douyinSyncMixToolbarPosition(ctx, bar) {
    if (!bar) return;
    var mount = douyinMixBarMountPoint();
    if (!mount) {
      if (bar.style.display !== "none") bar.style.display = "none";
      return;
    }
    if (bar.parentNode !== mount) mount.appendChild(bar);
    var host = douyinMixItemsHost(ctx) || (ctx && ctx.listEl);
    if (!host || !host.getBoundingClientRect) {
      if (bar.style.display !== "none") bar.style.display = "none";
      return;
    }
    var rect = host.getBoundingClientRect();
    var vw = window.innerWidth || 0;
    var vh = window.innerHeight || 0;
    var box = douyinMixScrollTarget(ctx, true, false);
    var boxRect = box ? box.getBoundingClientRect() : null;
    var clipTop = Math.max(0, boxRect ? boxRect.top : 0);
    var clipBottom = Math.min(vh || (boxRect ? boxRect.bottom : 0), boxRect ? boxRect.bottom : vh);
    var header = douyinMixHeaderEl(ctx);
    if (header && rect.top <= clipTop + 1) {
      var hr = header.getBoundingClientRect();
      if (hr.height > 0 && hr.bottom > clipTop) {
        clipTop = Math.max(clipTop, hr.bottom);
      }
    }
    var left = Math.max(0, rect.left);
    var width = Math.max(0, Math.min(rect.width, vw > 0 ? vw - left : rect.width));
    if (rect.width <= 0 || width <= 0) {
      if (bar.style.display !== "none") bar.style.display = "none";
      return;
    }
    if (bar.style.display !== "flex") bar.style.display = "flex";
    bar.style.left = Math.round(left) + "px";
    bar.style.width = Math.round(width) + "px";
    if (width < 300) {
      if (bar.getAttribute(DY_MIX_COMPACT_ATTR) !== "1") {
        bar.setAttribute(DY_MIX_COMPACT_ATTR, "1");
      }
    } else if (bar.getAttribute(DY_MIX_COMPACT_ATTR) === "1") {
      bar.removeAttribute(DY_MIX_COMPACT_ATTR);
    }
    var height = bar.offsetHeight || 48;
    var top = Math.max(rect.top, clipTop);
    if (rect.bottom <= clipTop + 2 || top + height > clipBottom - 2) {
      if (bar.style.display !== "none") bar.style.display = "none";
      return;
    }
    bar.style.top = Math.round(top) + "px";
    if (host.getAttribute(DY_MIX_PAD_ATTR) === null) {
      host.setAttribute(DY_MIX_PAD_ATTR, host.style.paddingTop || "");
    }
    var pad = Math.round(height + 8) + "px";
    if (host.style.paddingTop !== pad) host.style.paddingTop = pad;
  }

  function douyinMixItemText(item) {
    var parts = [];
    if (item && item.querySelectorAll) {
      var nodes = item.querySelectorAll("*");
      for (var i = 0; i < nodes.length; i++) {
        var el = nodes[i];
        if (el.children && el.children.length > 0) continue;
        var raw = String(el.textContent || "")
          .replace(/\s+/g, " ")
          .trim();
        if (!raw || raw.length < 2 || douyinMixMetaText(raw)) continue;
        if (parts.indexOf(raw) < 0) parts.push(raw);
      }
    }
    var text = parts.join(" ");
    if (!text) text = String((item && item.textContent) || "");
    var alts = item && item.querySelectorAll ? item.querySelectorAll("img[alt]") : [];
    for (var j = 0; j < alts.length; j++) {
      var alt = alts[j].getAttribute("alt");
      if (alt) text += " " + alt;
    }
    return douyinNormalizeTextWidth(text).toLowerCase();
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
          if (vw <= 0 || rect.width < vw * 0.75) return node;
          if (!wide) wide = node;
        }
      }
      node = node.parentElement;
    }
    if (!wide && allowWide) {
      var doc = document.scrollingElement || document.documentElement;
      if (doc && doc.scrollHeight > doc.clientHeight + 4) wide = doc;
    }
    return allowWide ? wide : null;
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

  function douyinMixTotalHint(ctx) {
    var node = (ctx && (ctx.mount || ctx.listEl)) || null;
    for (var up = 0; up < 4 && node; up++, node = node.parentElement) {
      var text = String(node.textContent || "");
      if (text.length > 6000) continue;
      var match = text.match(/(?:更新至|共|全)\s*第?\s*(\d+)\s*集/);
      if (match) {
        var total = parseInt(match[1], 10);
        if (total > 0) return total;
      }
    }
    return 0;
  }

  function douyinFindMixLoadMoreButton(ctx) {
    var containers = [];
    var mount = ctx && ctx.mount;
    var list = ctx && ctx.listEl;
    if (mount) containers.push(mount);
    if (list) {
      containers.push(list);
      var parent = list.parentElement;
      for (var up = 0; up < 3 && parent; up++, parent = parent.parentElement) {
        containers.push(parent);
      }
    }
    for (var c = 0; c < containers.length; c++) {
      var container = containers[c];
      if (!container || !container.querySelectorAll) continue;
      var nodes = container.querySelectorAll('button,[role="button"]');
      for (var i = 0; i < nodes.length; i++) {
        var el = nodes[i];
        if (el.disabled || el.getAttribute("aria-disabled") === "true") continue;
        var text = douyinCleanText(el);
        if (!text || text.length > 16 || !/加载更多|查看更多|展开更多/.test(text)) continue;
        if (!douyinIsShown(el)) continue;
        return el;
      }
    }
    return null;
  }

  function douyinMixCurrentVideoId() {
    return douyinVideoIdFromUrl(location.pathname, location.search);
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
    var raw = typeof item.innerText === "string" ? item.innerText : item.textContent;
    return String(raw || "")
      .replace(/\s+/g, " ")
      .trim();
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

  function douyinStopMixLoadAll() {
    if (douyinMixLoadTimer) {
      clearTimeout(douyinMixLoadTimer);
      douyinMixLoadTimer = null;
    }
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
    douyinSyncMixToolbarPosition(douyinMixBarCtx, document.getElementById(DY_MIX_TOOLBAR_ID));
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

  function douyinMixLoaderStep() {
    douyinMixLoadTimer = null;
    var state = douyinMixLoader;
    if (!state) return;
    if (!douyinMixWanted()) {
      douyinStopMixLoadAll();
      return;
    }
    if (state.mode === "prefetch" && document.hidden) {
      douyinMixLoadTimer = setTimeout(douyinMixLoaderStep, 600);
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
      douyinStopMixLoadAll();
      douyinApplyMixFilter(ctx, input ? input.value : "", false);
      douyinMaybePrefetchMix(ctx);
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
      if (state.mode === "search") {
        douyinApplyMixFilter(ctx, input ? input.value : "", false);
      }
      douyinMaybePositionMix(ctx);
    }
    var total = douyinMixTotalHint(ctx);
    if (total > 0 && count >= total) {
      douyinFinishMixLoad(ctx);
      return;
    }
    var button = douyinFindMixLoadMoreButton(ctx);
    if (button) {
      state.sawButton = true;
      if (!state.clickedAt || now - state.clickedAt >= 500) {
        state.clickedAt = now;
        try {
          button.click();
        } catch (e) {
          /* 忽略按钮点击异常，继续轮询 */
        }
      }
      douyinMixLoadTimer = setTimeout(douyinMixLoaderStep, 180);
      return;
    }
    if (state.sawButton) {
      var growthAfterClick = state.clickedAt && state.lastGrow >= state.clickedAt;
      var waitLimit = state.clickedAt && !growthAfterClick ? 5000 : 700;
      if (now - state.lastGrow < waitLimit) {
        douyinMixLoadTimer = setTimeout(douyinMixLoaderStep, 180);
        return;
      }
      douyinFinishMixLoad(ctx);
      return;
    }
    var box = douyinMixScrollTarget(ctx, false, true);
    if (box) {
      if (state.kickCount < 2 && (!state.lastKick || now - state.lastKick > 600)) {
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
    if (key !== douyinMixPrefetchKey) {
      douyinMixPrefetchKey = key;
      douyinMixPrefetchDoneKey = "";
      douyinMixPrefetchDoneCount = -1;
      douyinMixPositionedKey = "";
      if (douyinMixLoader && douyinMixLoader.mode !== "search") douyinStopMixLoadAll();
    }
    if (!douyinPrefetchWanted()) {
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
    var total = douyinMixTotalHint(ctx);
    if (total > 0 && ctx.items.length >= total) {
      douyinMixPrefetchDoneKey = key;
      douyinMixPrefetchDoneCount = ctx.items.length;
      return;
    }
    if (douyinMixLoader) return;
    douyinMixLoader = {
      mode: "prefetch",
      key: key,
      ctx: ctx,
      lastCount: ctx.items.length,
      lastGrow: Date.now(),
      start: Date.now(),
      clickedAt: 0,
      lastKick: 0,
      kickCount: 0,
      sawButton: false,
      idleMs: 1000,
      graceMs: 1200
    };
    douyinMixLoadTimer = setTimeout(douyinMixLoaderStep, 30);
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
    var key = douyinMixKey(ctx);
    var total = douyinMixTotalHint(ctx);
    if (total > 0 && ctx.items.length >= total) {
      douyinMixPrefetchKey = key;
      douyinMixPrefetchDoneKey = key;
      douyinMixPrefetchDoneCount = ctx.items.length;
      return;
    }
    if (douyinMixLoader) {
      if (douyinMixLoader.mode === "search") return;
      douyinMixLoader.mode = "search";
      if (key) douyinMixLoader.key = key;
      douyinSetMixLoadingUi(true);
      return;
    }
    if (douyinMixPrefetchDoneKey && douyinMixPrefetchDoneKey === key) {
      if (!douyinFindMixLoadMoreButton(ctx)) return;
    }
    douyinMixLoader = {
      mode: "search",
      key: key,
      ctx: ctx,
      lastCount: ctx.items.length,
      lastGrow: Date.now(),
      start: Date.now(),
      clickedAt: 0,
      lastKick: 0,
      kickCount: 0,
      sawButton: false,
      idleMs: 1400,
      graceMs: 0
    };
    douyinSetMixLoadingUi(true);
    douyinMixLoadTimer = setTimeout(douyinMixLoaderStep, 30);
  }

  function douyinApplyMixFilter(ctx, query, scroll) {
    var raw = String(query || "");
    var normalized = douyinNormalizeMixQuery(raw);
    var items = (ctx && ctx.items) || [];
    var loading = douyinMixIsSearchLoading();
    var matched = 0;
    var i;
    for (i = 0; i < items.length; i++) {
      var item = items[i];
      var hit = !normalized || douyinMixMatches(item, normalized);
      if (hit) matched++;
      if (hit) {
        if (item.getAttribute(DY_MIX_HIDDEN_ATTR) === "1") item.removeAttribute(DY_MIX_HIDDEN_ATTR);
      } else if (item.getAttribute(DY_MIX_HIDDEN_ATTR) !== "1") {
        item.setAttribute(DY_MIX_HIDDEN_ATTR, "1");
      }
    }
    var hidden = document.querySelectorAll("[" + DY_MIX_HIDDEN_ATTR + "]");
    for (i = 0; i < hidden.length; i++) {
      if (items.indexOf(hidden[i]) < 0) hidden[i].removeAttribute(DY_MIX_HIDDEN_ATTR);
    }
    var toolbar = document.getElementById(DY_MIX_TOOLBAR_ID);
    if (toolbar) {
      var count = document.getElementById(DY_MIX_COUNT_ID);
      if (count) {
        var countText = "";
        if (normalized) {
          if (loading) countText = matched ? matched + "/" + items.length + "+" : "加载中…";
          else countText = matched ? matched + "/" + items.length : "无匹配";
        }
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
    if (normalized && scroll && !loading) douyinScrollMixTop(ctx);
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
    var composing = false;
    var matchIndex = -1;
    var hitTimer = 0;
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
      input.value = "";
      composing = false;
      matchIndex = -1;
      douyinStopMixLoadAll();
      var ctx = douyinFindMixContext();
      if (ctx) douyinMaybePrefetchMix(ctx);
      runFilter(false);
    };
    var handleInput = function () {
      if (douyinNormalizeMixQuery(input.value)) {
        douyinStartMixLoadAll();
      } else {
        douyinStopMixLoadAll();
        var ctx = douyinFindMixContext();
        if (ctx) douyinMaybePrefetchMix(ctx);
      }
      runFilter(false);
    };
    input.addEventListener("compositionstart", function () {
      composing = true;
    });
    input.addEventListener("compositionend", function () {
      composing = false;
      matchIndex = -1;
      handleInput();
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
        var query = douyinNormalizeMixQuery(input.value);
        if (!query) return;
        var ctx = douyinFindMixContext();
        if (!ctx) return;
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
        matchIndex = -1;
        douyinScrollMixTop(ctx);
      }
    });
    currentBtn.addEventListener("click", function () {
      var ctx = douyinFindMixContext();
      if (!ctx) return;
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
    douyinStopMixLoadAll();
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
    var padded = document.querySelectorAll("[" + DY_MIX_PAD_ATTR + "]");
    for (var j = 0; j < padded.length; j++) {
      padded[j].style.paddingTop = padded[j].getAttribute(DY_MIX_PAD_ATTR) || "";
      padded[j].removeAttribute(DY_MIX_PAD_ATTR);
    }
    var hidden = document.querySelectorAll("[" + DY_MIX_HIDDEN_ATTR + "]");
    for (var k = 0; k < hidden.length; k++) hidden[k].removeAttribute(DY_MIX_HIDDEN_ATTR);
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
    if (douyinMixPrefetchKey && key && key !== douyinMixPrefetchKey) {
      if (input && input.value) input.value = "";
      if (douyinMixLoader) douyinStopMixLoadAll();
    }
    var bars = document.querySelectorAll("[" + DY_MIX_UI_ATTR + "]");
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
      bar.style.display = "none";
      return;
    }
    douyinSyncMixToolbarPosition(ctx, bar);
    douyinApplyMixFilter(ctx, input ? input.value : "", false);
    douyinMaybePrefetchMix(ctx);
    if (
      input &&
      douyinNormalizeMixQuery(input.value) &&
      (!douyinMixLoader || douyinMixLoader.mode !== "search")
    ) {
      douyinStartMixLoadAll();
      douyinApplyMixFilter(ctx, input.value, false);
    }
    douyinMaybePositionMix(ctx);
  }

