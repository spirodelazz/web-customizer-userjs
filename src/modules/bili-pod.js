  /* ==========================================================
   * 九、B站合集 / 分P 随机播放（/video/ 页，modules.biliRandom 场景一）
   * ----------------------------------------------------------
   * 参考 Chrome 扩展 BilibiliPlaylistController 的合作式交互模型：
   *   - 数据层：维护合集「当前播放顺序」数组，一键随机打乱（当前视频置顶）
   *   - UI 层：合集头部注入「随机播放」按钮，打乱后同步重排侧栏
   *   - 播放层：覆写 window.player.next/prev + 监听 video ended（自动连播），
   *     按打乱后的顺序取下一集，通过官方 player.reload({bvid}) 原地加载，
   *     SPA 免整页刷新；未启用时全部回退 B 站原生逻辑
   * 数据源：侧栏 DOM 优先（.video-pod__item[data-key] + 链接元素双策略），
   *         不足时回退页面数据 __INITIAL_STATE__
   * ========================================================== */
  function isBiliVideoPage() {
    return location.hostname === "www.bilibili.com" && location.pathname.indexOf("/video/") === 0;
  }

  function findBiliPod() {
    return document.querySelector(".video-pod") ||
           document.querySelector(".video-episode-info") ||
           document.querySelector(".video-sections");
  }

  function currentVideoKey() {
    var p = null;
    try { p = normalizeP(new URLSearchParams(location.search).get("p")); } catch (e) { /* ignore */ }
    return videoKey(location.pathname, p);
  }

  function biliNormTitle(text) {
    return String(text || "").replace(/\s+/g, " ").trim();
  }

  function biliTitleKey(text) {
    return biliNormTitle(text).replace(/\s+/g, "");
  }

  function biliPodItemTitle(elm) {
    var titleEl = elm && elm.querySelector ? elm.querySelector(".title-txt") : null;
    return biliNormTitle(titleEl ? titleEl.textContent : (elm && elm.textContent) || "");
  }

  function addEpisode(out, id, p, title) {
    var key = videoKey("/video/" + id, p);
    if (out[key]) return;
    out[key] = {
      key: key,
      id: id,
      p: p,
      href: "/video/" + id + (p ? "?p=" + p : ""),
      title: (title || "").replace(/\s+/g, " ").trim().slice(0, 50)
    };
  }

  var biliStateCache = null;

  // 从页面状态建立合集 / 分 P 标识索引。新版多 P DOM 的 data-key 常是 cid，
  // 个别条目还会被站点改写成哈希，无法直接与地址栏的 BV + p 对应。这里以
  // cid / aid / bvid / 标题反查真实 bvid 与 p，DOM 仅用于确定展示顺序与点击目标。
  function biliStateInfo() {
    var st = null;
    try {
      if (typeof unsafeWindow === "undefined" || !unsafeWindow) {
        return { episodes: [], index: null };
      }
      st = unsafeWindow.__INITIAL_STATE__;
    } catch (e) {
      return { episodes: [], index: null };
    }
    var vd = st && st.videoData;
    if (!vd) return { episodes: [], index: null };
    var pages = Array.isArray(vd.pages) ? vd.pages : [];
    var season = vd.ugc_season;
    var seasonSig = "";
    if (season && Array.isArray(season.sections)) {
      seasonSig = String(season.id || "") + ":";
      for (var s = 0; s < season.sections.length; s++) {
        var secEps = (season.sections[s] && season.sections[s].episodes) || [];
        seasonSig += secEps.length + ",";
      }
    }
    var sig = String(vd.bvid || "") + "|" + String(vd.cid || "") + "|" +
      String(vd.aid || "") + "|" + pages.length + "|" + seasonSig;
    if (biliStateCache && biliStateCache.sig === sig) return biliStateCache;

    var episodes = [];
    var byKey = Object.create(null);
    var index = {
      byCid: Object.create(null),
      byAid: Object.create(null),
      byBvid: Object.create(null),
      byTitle: Object.create(null)
    };

    function addStateEpisode(id, p, title, altTitle, cid, aid, mapBvid, mapAid) {
      if (!id) return null;
      p = normalizeP(p);
      var key = videoKey("/video/" + id, p);
      var rec = byKey[key];
      if (!rec) {
        rec = {
          id: id,
          p: p,
          key: key,
          href: "/video/" + id + (p ? "?p=" + p : ""),
          title: biliNormTitle(title || altTitle || "")
        };
        byKey[key] = rec;
        episodes.push(rec);
      }
      if (cid && !index.byCid[String(cid)]) index.byCid[String(cid)] = rec;
      if (aid && mapAid && !index.byAid[String(aid)]) index.byAid[String(aid)] = rec;
      if (mapBvid && !index.byBvid[String(id)]) index.byBvid[String(id)] = rec;
      var titles = [title, altTitle];
      for (var t = 0; t < titles.length; t++) {
        var tk = biliTitleKey(titles[t]);
        if (tk && !index.byTitle[tk]) index.byTitle[tk] = rec;
      }
      return rec;
    }

    // UGC 合集：每集是独立 BV，data-key 通常已是 bvid，但保留 cid / aid / 标题索引兜底
    if (season && Array.isArray(season.sections)) {
      for (var sc = 0; sc < season.sections.length; sc++) {
        var eps = (season.sections[sc] && season.sections[sc].episodes) || [];
        for (var ei = 0; ei < eps.length; ei++) {
          var ep = eps[ei];
          if (!ep || !ep.bvid) continue;
          addStateEpisode(ep.bvid, null, ep.title || ep.long_title, ep.long_title,
            ep.cid, ep.aid, true, true);
        }
      }
    }

    // 多 P 视频：每页共享同一个 bvid，必须用 pg.cid 与 p 区分；多 P 下不写 byBvid /
    // byAid（否则最后一页会覆盖先前页），改由 cid + 标题定位。
    var multiPage = pages.length > 1;
    for (var pi = 0; pi < pages.length; pi++) {
      var pg = pages[pi];
      if (!pg || !vd.bvid) continue;
      addStateEpisode(vd.bvid, pg.page > 1 ? String(pg.page) : null,
        pg.part || ("P" + pg.page), null, pg.cid, vd.aid, !multiPage, !multiPage);
    }
    biliStateCache = { sig: sig, episodes: episodes, index: index };
    return biliStateCache;
  }

  function resolvePodItemIdentity(elm, stateIndex) {
    if (!elm) return { id: null, p: null, title: "" };
    var title = biliPodItemTitle(elm);
    var id = elm.getAttribute ? (elm.getAttribute("data-key") || elm.getAttribute("data-bvid")) : null;
    var p = null;
    var anchor = null;
    var fromAnchor = false;
    if (elm.matches && elm.matches('a[href*="/video/"]')) anchor = elm;
    else if (elm.querySelector) anchor = elm.querySelector('a[href*="/video/"]');
    if (anchor) {
      var href = anchor.getAttribute("href") || "";
      try {
        var u = new URL(href, location.origin);
        var hrefId = videoIdFromPath(u.pathname);
        if (hrefId) {
          id = hrefId;
          p = normalizeP(u.searchParams.get("p"));
          fromAnchor = true;
        }
      } catch (e) { /* ignore */ }
    }
    if (!id) return { id: null, p: p, title: title };
    var raw = String(id).split("?")[0];
    var stateEp = null;
    if (stateIndex && !fromAnchor) {
      stateEp = stateIndex.byCid[raw] || stateIndex.byAid[raw] ||
        stateIndex.byBvid[raw] || stateIndex.byTitle[biliTitleKey(title)];
    }
    if (stateEp) {
      return { id: stateEp.id, p: stateEp.p, title: title || stateEp.title };
    }
    return { id: videoIdFromPath("/video/" + raw) || raw, p: p, title: title };
  }

  // 从侧栏「视频选集」DOM 读取
  // 策略一：B站选集条目元素（.video-pod__item / .video-section-list-item）
  // 策略二：合集容器内的链接元素（兼容旧版 DOM）
  function scanDomEpisodes(out) {
    var pod = findBiliPod();
    if (!pod) return;
    var stateIndex = biliStateInfo().index;
    var items = pod.querySelectorAll(".video-pod__item, .video-section-list-item");
    var seen = 0;
    for (var i = 0; i < items.length; i++) {
      var elm = items[i];
      var ident = resolvePodItemIdentity(elm, stateIndex);
      if (!ident.id) continue;
      var key = videoKey("/video/" + ident.id, ident.p);
      seen++;
      if (out[key]) continue; // 已收集过：跳过昂贵的 textContent 子树读取
      addEpisode(out, ident.id, ident.p, ident.title);
    }
    if (seen > 0) return; // 策略一已命中：跳过锚点兜底的全量二次扫描（性能热点）
    var anchors = pod.querySelectorAll('a[href*="/video/"]');
    for (var j = 0; j < anchors.length; j++) {
      var raw = anchors[j].getAttribute("href") || "";
      if (!raw || raw.indexOf("javascript:") === 0) continue;
      var u = null;
      try { u = new URL(raw, location.origin); } catch (e) { continue; }
      if (u.hostname !== location.hostname) continue;
      var aid = videoIdFromPath(u.pathname);
      if (!aid) continue;
      var ap = null;
      try { ap = normalizeP(u.searchParams.get("p")); } catch (e) { /* ignore */ }
      var atitle = biliPodItemTitle(anchors[j]);
      addEpisode(out, aid, ap, atitle);
    }
  }

  // 从页面数据读取合集/分P（DOM 失效时的兜底数据源）
  function scanInitialStateEpisodes(out) {
    var episodes = biliStateInfo().episodes;
    for (var i = 0; i < episodes.length; i++) {
      addEpisode(out, episodes[i].id, episodes[i].p, episodes[i].title);
    }
  }

  // 汇总选集：DOM 优先（跟随 SPA 实时变化），不足两条时用页面数据兜底
  function collectEpisodes() {
    var out = {};
    scanDomEpisodes(out);
    var count = Object.keys(out).length;
    if (count < 2) {
      var domSnapshot = {};
      for (var k in out) { if (Object.prototype.hasOwnProperty.call(out, k)) domSnapshot[k] = out[k]; }
      scanInitialStateEpisodes(out);
      if (Object.keys(out).length < Object.keys(domSnapshot).length) {
        out = domSnapshot; // 兜底数据反而更少时，保留 DOM 结果
      }
    }
    var list = [];
    for (var key in out) { if (Object.prototype.hasOwnProperty.call(out, key)) list.push(out[key]); }
    return list;
  }

  /* ---------------- 播放顺序数据层 ---------------- */
  var biliOrder = null;          // 当前播放顺序
  var biliOrderSig = null;       // 合集指纹（选集 key 排序串），用于识别合集切换
  var orderMode = "original";    // "original" | "custom"（用户点过随机后为 custom）
  var BILI_SESSION_KEY = "wb_bili_shuffle_session_v1"; // 随机顺序会话存储（sessionStorage，标签页隔离）
  var BILI_RELOAD_EVERY = 10;    // 每连播 N 集整页换血一次，回收 B 站播放器原地 reload 累积的内存
  var biliAutoSwitchCount = 0;   // 本次随机会话已自动连播的集数（跨整页刷新累计）

  function loadBiliSession() {
    try { return JSON.parse(sessionStorage.getItem(BILI_SESSION_KEY) || "null"); }
    catch (e) { return null; }
  }

  function saveBiliSession() {
    try {
      if (!biliOrder || !biliOrderSig) return;
      sessionStorage.setItem(BILI_SESSION_KEY, JSON.stringify({
        sig: biliOrderSig,
        mode: orderMode,
        count: biliAutoSwitchCount,
        order: biliOrder.map(function (e) { return e.key; })
      }));
    } catch (e) { /* ignore */ }
  }

  function clearBiliSession() {
    try { sessionStorage.removeItem(BILI_SESSION_KEY); } catch (e) { /* ignore */ }
  }

  function isSubsetOf(eps, order) {
    var keys = {};
    order.forEach(function (e) { keys[e.key] = 1; });
    return eps.every(function (e) { return keys[e.key]; });
  }

  // 刷新合集顺序数据：同一合集保留自定义顺序；切到新合集则重建，
  // 并尝试从 sessionStorage 恢复上一次页面会话的随机顺序（整页换血后续播）
  function refreshBiliOrder() {
    if (!isBiliVideoPage()) return;
    var eps = collectEpisodes();
    if (eps.length < 2) return; // 没有可控制的合集/分P 列表
    if (biliOrder && isSubsetOf(eps, biliOrder)) return; // 列表尚未渲染完整（子集），保持现状
    var sig = eps.map(function (e) { return e.key; }).sort().join("|");
    if (biliOrderSig === sig) return;
    biliOrderSig = sig;
    biliOrder = eps.slice();
    orderMode = "original";
    var saved = loadBiliSession();
    if (saved && saved.sig === sig && saved.mode === "custom" && Array.isArray(saved.order)) {
      var byKey = {};
      eps.forEach(function (e) { byKey[e.key] = e; });
      var restored = [];
      saved.order.forEach(function (k) { if (byKey[k]) restored.push(byKey[k]); });
      // 顺序必须完整覆盖当前合集（且与保存时条数一致）才恢复，防合集更新后错序
      if (restored.length === eps.length && restored.length === saved.order.length) {
        biliOrder = restored;
        orderMode = "custom";
        biliAutoSwitchCount = typeof saved.count === "number" ? saved.count : 0;
        reorderPodDOM(biliOrder); // 侧栏同步为恢复的顺序（列表未渲染完时静默失败，不影响播放顺序）
      } else {
        clearBiliSession();
      }
    }
  }

  function ensureOrderReady() {
    refreshBiliOrder();
    if (!biliOrder || biliOrder.length < 2) {
      toast("未找到可控制的合集/分P 列表");
      return false;
    }
    return true;
  }

  function biliShuffleAct() {
    if (!ensureOrderReady()) return;
    biliOrder = shuffleOf(biliOrder);
    // 当前正在播放的视频置顶，其余打乱后排在它后面（播完自动接随机连播）
    var idx = currentOrderIndex();
    if (idx > 0) {
      var cur = biliOrder.splice(idx, 1)[0];
      biliOrder.unshift(cur);
    }
    orderMode = "custom";
    biliAutoSwitchCount = 0; // 新的随机会话从零计数
    saveBiliSession();
    var domOk = reorderPodDOM(biliOrder);
    if (domOk) scrollPodToTop(); // 置顶后把列表滚动位置带回顶部，让新顺序立即可见
    toast(domOk
      ? "已随机打乱合集顺序，当前视频置顶，播完后按新顺序连播"
      : "顺序已打乱（当前视频置顶，侧栏列表暂无法重排），播完后按新顺序连播");
  }

  // 把合集列表滚动位置复位到顶部（当前视频条目已置顶在首位）。
  // 旧实现只从 .video-pod 向上找，但 B 站真实滚动容器常是 pod 的内部子元素
  // （如 .video-pod__list，pod 自身是 overflow:hidden 外壳）而漏找。
  // 改为从置顶后的第一条目向上遍历祖先链——真实滚动容器一定在该条目的
  // 祖先链上（pod 内或外层都可能），把链上所有可滚动容器全部归零。
  function scrollPodToTop() {
    var items = getPodItems();
    if (!items.length) return;
    var node = items[0].el;
    var hops = 0;
    while (node && node.nodeType === 1 && node !== document.body && hops < 15) {
      var st = null;
      try { st = window.getComputedStyle(node); } catch (e) { st = null; }
      if (st && (st.overflowY === "auto" || st.overflowY === "scroll" || st.overflowY === "overlay") &&
          node.scrollHeight > node.clientHeight + 2) {
        node.scrollTop = 0;
      }
      node = node.parentNode;
      hops++;
    }
  }

  // 在合集头部注入「随机播放」按钮（B站改版重渲染后由定时任务自动重建）
  function ensurePodButtons() {
    if (!isBiliVideoPage()) return;
    var pod = findBiliPod();
    var staleBar = document.getElementById("wb-playlist-controls"); // 更早版本的三按钮容器，顺手清理
    var old = document.getElementById("wb-shuffle-btn");
    if (!isModuleEnabledHere("biliRandom") || !pod || !biliOrder || biliOrder.length < 2) {
      if (old && old.parentNode) old.parentNode.removeChild(old);
      if (staleBar && staleBar.parentNode) staleBar.parentNode.removeChild(staleBar);
      return;
    }
    // 注入位置优先级：header-top 右侧控件区（展开/收起按钮左边，不与标题抢宽度，
    // 标题再长也只是自身省略）→ 左侧标题区 → 整个 pod 顶部兜底
    var top = pod.querySelector(".video-pod__header .header-top");
    var right = top ? top.querySelector(".right") : null;
    var left = top ? top.querySelector(".left") : null;
    var header = right || left || pod.querySelector(".video-pod__header") || pod;

    var existing = pod.querySelector(".wb-shuffle-btn");
    if (existing && existing.parentNode === header) return; // 已注入在目标位置
    if (existing && existing.parentNode) existing.parentNode.removeChild(existing);
    if (old && old.parentNode) old.parentNode.removeChild(old); // 清理游离的旧按钮
    if (staleBar && staleBar.parentNode) staleBar.parentNode.removeChild(staleBar);

    var btn = createShuffleButton({
      id: "wb-shuffle-btn",
      className: "view-mode wb-shuffle-btn",
      title: "随机打乱合集播放顺序（当前视频置顶，播完后按新顺序连播）",
      iconSize: 16,
      textClass: "wb-shuffle-text",
      marginLeft: right ? 4 : 10,
      onClick: biliShuffleAct
    });
    if (header === pod) {
      // 找不到头部容器时，插入到选集列表顶部
      var wrap = document.createElement("div");
      wrap.style.cssText = "padding:4px 8px;";
      wrap.appendChild(btn);
      pod.insertBefore(wrap, pod.firstChild);
    } else if (header === right) {
      var expand = header.querySelector(".pod-expand-btn");
      if (expand && expand.parentNode === header) header.insertBefore(btn, expand);
      else header.appendChild(btn);
    } else {
      header.appendChild(btn);
    }
  }

  // 获取侧栏选集条目元素：新版多 P 的 data-key 可能是 cid / 哈希，统一解析为
  // 真实的 BV + p，保证与播放顺序、地址栏及点击目标一致
  function getPodItems() {
    var pod = findBiliPod();
    if (!pod) return [];
    var stateIndex = biliStateInfo().index;
    var els = pod.querySelectorAll(".video-pod__item, .video-section-list-item");
    var out = [];
    for (var i = 0; i < els.length; i++) {
      var elm = els[i];
      if (elm.id === "wb-shuffle-btn") continue;
      var ident = resolvePodItemIdentity(elm, stateIndex);
      if (!ident.id) continue;
      out.push({
        el: elm,
        id: ident.id,
        p: ident.p,
        key: videoKey("/video/" + ident.id, ident.p)
      });
    }
    return out;
  }

  // 把侧栏 DOM 顺序同步为指定顺序。
  // 用 DocumentFragment 一次性插入：逐条 appendChild 会让列表在整个重排过程中
  // 反复经历「少一条 → 多一条」的树变更，几百集的合集上会明显拖慢且让站点的
  // MutationObserver 反复触发；先攒进片段再整体挂上去，只有一次可见变更。
  function reorderPodDOM(order) {
    var items = getPodItems();
    if (items.length < 2) return false;
    var list = null;
    try { list = items[0].el.parentNode; } catch (e) { list = null; }
    if (!list) return false;
    var byKey = {}, byId = {};
    items.forEach(function (it) {
      byKey[it.key] = it.el;
      if (!byId[it.id]) byId[it.id] = it.el;
    });
    var frag = document.createDocumentFragment();
    var moved = 0;
    order.forEach(function (ep) {
      var node = byKey[ep.key] || byId[ep.id];
      if (!node) return;
      frag.appendChild(node); // 从原位置摘下来，暂存到片段里
      moved++;
    });
    if (moved) list.appendChild(frag); // 一次挂载，顺序即 order
    return moved >= 2;
  }

  /* ---------------- 播放导航层（合作式接管） ---------------- */
  var lastNavKey = null, lastNavTime = 0;

  // 跳转到指定集：优先官方 player.reload({bvid})（SPA 免刷新），
  // 带 p 参数或 reload 不可用时模拟点击侧栏条目，最后才整页跳转
  function navigateToEpisode(ep) {
    var now = Date.now();
    if (ep.key === lastNavKey && now - lastNavTime < 2000) return; // 去重（ended 与 next 可能同时触发）
    lastNavKey = ep.key;
    lastNavTime = now;

    // 内存防崩：player.reload 原地加载会让 B 站播放器内存持续累积（弹幕/缓冲/DOM），
    // 长挂机会把整机拖入内存交换。每连播 N 集强制整页跳转一次「换血」，
    // 页面重载后按 sessionStorage 持久化的随机顺序无缝续播。
    biliAutoSwitchCount++;
    var fullReload = biliAutoSwitchCount >= BILI_RELOAD_EVERY;
    if (fullReload) biliAutoSwitchCount = 0;
    saveBiliSession();

    // 只有拿到真实 BV 号且无分 P 参数时才直接调用 player.reload；多 P 页的
    // data-key 是 cid，直接作为 bvid 传入会静默失败，交给侧栏点击走站点 SPA。
    var canReload = !fullReload && !ep.p && /^BV[0-9A-Za-z]+$/.test(String(ep.id || ""));
    if (canReload) {
      var p = null;
      try { p = unsafeWindow.player; } catch (e) { /* ignore */ }
      if (p && typeof p.reload === "function") {
        try { p.reload({ bvid: ep.id }); return; } catch (e) { /* 走兜底 */ }
      }
    }
    if (!fullReload && spaNavigateTo(ep)) return;
    location.href = location.origin + ep.href; // SPA 兜底或整页换血：新页面按持久化顺序续播
  }

  // 模拟点击侧栏目标条目，交给 B 站自身 SPA 逻辑切换视频
  function spaNavigateTo(ep) {
    try {
      var items = getPodItems();
      var target = null;
      for (var i = 0; i < items.length; i++) {
        if (items[i].key === ep.key) { target = items[i].el; break; }
      }
      if (!target) {
        for (var j = 0; j < items.length; j++) {
          if (items[j].id === ep.id &&
              (items[j].p || null) === (ep.p || null)) { target = items[j].el; break; }
        }
      }
      if (!target) {
        for (var k = 0; k < items.length; k++) {
          if (items[k].id === ep.id) { target = items[k].el; break; }
        }
      }
      if (!target) return false;
      var a = target.matches && target.matches('a[href]') ? target : target.querySelector('a[href]');
      (a || target).click();
      return true;
    } catch (e) { return false; }
  }

  function currentOrderIndex() {
    if (!biliOrder) return -1;
    var curKey = currentVideoKey();
    for (var i = 0; i < biliOrder.length; i++) {
      if (biliOrder[i].key === curKey) return i;
    }
    var curId = videoIdFromPath(curKey.split("?")[0]);
    if (curId) {
      for (var j = 0; j < biliOrder.length; j++) {
        if (biliOrder[j].id === curId) return j;
      }
    }
    // 页面状态缺失时用当前激活条目兜底：先按 cid / aid / 标题还原身份，
    // 再退回 DOM 原始 data-key，避免多 P 或哈希键导致永远匹配不到当前集
    var active = document.querySelector(
      ".video-pod__item.active, .video-pod .simple-base-item.active");
    var activeEl = active && active.closest ? active.closest(".video-pod__item") : null;
    if (activeEl) {
      var ident = resolvePodItemIdentity(activeEl, biliStateInfo().index);
      if (ident.id) {
        var activeKey = videoKey("/video/" + ident.id, ident.p);
        for (var a = 0; a < biliOrder.length; a++) {
          if (biliOrder[a].key === activeKey) return a;
        }
        for (var b = 0; b < biliOrder.length; b++) {
          if (biliOrder[b].id === ident.id &&
              (biliOrder[b].p || null) === (ident.p || null)) return b;
        }
      }
      var raw = activeEl.getAttribute("data-key") || activeEl.getAttribute("data-bvid");
      if (raw) {
        for (var c = 0; c < biliOrder.length; c++) {
          if (biliOrder[c].id === raw) return c;
        }
      }
    }
    return -1;
  }

  // player.next/prev 的替换实现：自定义顺序启用时按 biliOrder 导航，
  // 否则回退 B 站原生方法（行为与默认完全一致）
  function biliNavigate(direction, origFn, self, args) {
    if (isModuleEnabledHere("biliRandom") && orderMode === "custom" &&
        biliOrder && biliOrder.length > 1) {
      var idx = currentOrderIndex();
      if (idx !== -1) {
        var n = direction === "next" ? idx + 1 : idx - 1;
        if (n >= 0 && n < biliOrder.length) navigateToEpisode(biliOrder[n]);
        return false; // 已到合集边界，停在当前视频
      }
    }
    if (typeof origFn === "function") {
      try { return origFn.apply(self || null, args || []); } catch (e) { /* ignore */ }
    }
    return false;
  }

  // 覆写 window.player.next/prev（播放器实例重建后由定时任务自动重挂）
  function overrideBiliPlayerNav() {
    patchPlayerNav("Pod",
      function (orig, self, args) { return biliNavigate("next", orig, self, args); },
      function (orig, self, args) { return biliNavigate("prev", orig, self, args); });
  }

  // 自动连播兜底：视频播放结束时按自定义顺序继续（仅 custom 模式生效）
  function hookBiliVideoEnded() {
    hookVideoEnded("wbEndedHooked", function () {
      if (isModuleEnabledHere("biliRandom") && orderMode === "custom") {
        biliNavigate("next", null, null, null);
      }
    });
  }

  /* ---------------- 注册到 B 站调度 ---------------- */
  var biliLastFullScan = 0;      // 上次全量选集扫描时间（扫描降频，避免长挂机时 GC/CPU 压力累积）
  var BILI_FULL_SCAN_MS = 5000;  // 全量扫描最小间隔；换集/路由变化时由路由刷新立即补扫

  registerBiliPage({
    match: isBiliVideoPage,
    onRoute: function () {
      refreshBiliOrder();
      biliLastFullScan = Date.now();
      ensurePodButtons();
      overrideBiliPlayerNav();
    },
    onTick: function () {
      ensurePodButtons();
      overrideBiliPlayerNav();
      hookBiliVideoEnded();
      if (!document.hidden && Date.now() - biliLastFullScan >= BILI_FULL_SCAN_MS) {
        biliLastFullScan = Date.now();
        refreshBiliOrder();
      }
    }
  });

