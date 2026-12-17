  /* ==========================================================
   * 十、B站视频列表播放页随机播放（/list/<mid>，modules.biliRandom 场景二）
   * ----------------------------------------------------------
   * 列表播放页右侧「UP主的全部视频」面板，B 站只提供 顺序/倒序 两种顺序，
   * 没有随机。这里在面板头部（顺序播放图标右侧）注入「随机播放」：
   *   - 数据层：medialist/resource/list 接口按 cursor 翻页拉全量（40/页），
   *     打乱后写入 sessionStorage；结果另存 localStorage 缓存，二次点击秒开
   *   - 播放层：当前集置顶并作为起点，接管 video.ended 与 player.next/prev，
   *     按打乱后的顺序整页跳转续播（列表页切换视频只有 URL 一条可靠通路）
   * ========================================================== */
  var BILI_LIST_STATE_KEY = "wb_bili_list_shuffle_v1";  // 播放顺序会话状态（sessionStorage）
  var BILI_LIST_CACHE_PREFIX = "wb_bili_list_cache_v1_"; // 全量列表缓存（localStorage，按 mid 分键）
  var BILI_LIST_CACHE_TTL = 12 * 3600 * 1000;            // 缓存有效期 12 小时
  var BILI_LIST_CACHE_MAX = 10;                          // 同时保留的份数上限，超出按时间淘汰
  var BILI_LIST_PS = 40;          // 接口单页上限（>40 报 -400）
  var BILI_LIST_MAX_PAGES = 120;  // 最多 4800 条，防异常接口把循环拖死
  var BILI_LIST_GAP_MS = 40;      // 翻页间隔，避免高频请求触发风控

  function isBiliListPage() {
    return location.hostname === "www.bilibili.com" && /^\/list\/\d+/.test(location.pathname);
  }

  // 当前正在播放的集：面板条目的 active 标记最准（B 站就地切集时不改 URL），
  // 面板未渲染时退回 URL 的 bvid 参数
  function listActiveBvid() {
    var act = document.querySelector(".siglep-active");
    var item = act && act.closest ? act.closest(".action-list-item-wrap") : null;
    var key = item && item.getAttribute("data-key");
    if (key) return key;
    try { return new URLSearchParams(location.search).get("bvid"); } catch (e) { return null; }
  }

  function listTotalCount() {
    var el = document.querySelector(".list-count");
    var m = el && (el.textContent || "").match(/\/\s*(\d+)\s*$/);
    return m ? parseInt(m[1], 10) : 0;
  }

  function loadListState() {
    try {
      var st = JSON.parse(sessionStorage.getItem(BILI_LIST_STATE_KEY) || "null");
      return (st && st.active && Array.isArray(st.order) && st.order.length) ? st : null;
    } catch (e) { return null; }
  }

  function saveListState(st) {
    try { sessionStorage.setItem(BILI_LIST_STATE_KEY, JSON.stringify(st)); } catch (e) { /* 配额/隐私模式 */ }
  }

  function clearListState() {
    try { sessionStorage.removeItem(BILI_LIST_STATE_KEY); } catch (e) { /* ignore */ }
  }

  // 缓存是「每个 UP 主一个键」，单份最大约 50KB（4800 个 bvid）。TTL 只表示
  // 「不再使用」，不清掉的话每换一个 UP 主就永久多占一份，攒够几十个会把 5MB
  // 配额吃满，之后连 sessionStorage 的随机顺序都可能写不进去。所以写入前按
  // 「过期 + 份数上限」主动淘汰；配额真满时再退一步只保留当前这份。
  function pruneListCache(keepMid, keepCount) {
    var limit = (typeof keepCount === "number") ? keepCount : BILI_LIST_CACHE_MAX - 1;
    try {
      var entries = [];
      for (var i = 0; i < localStorage.length; i++) {
        var key = localStorage.key(i);
        if (!key || key.indexOf(BILI_LIST_CACHE_PREFIX) !== 0) continue;
        if (key === BILI_LIST_CACHE_PREFIX + keepMid) continue; // 本次要写的那份不动
        var at = 0;
        try { at = (JSON.parse(localStorage.getItem(key)) || {}).at || 0; } catch (e) { at = 0; }
        entries.push({ key: key, at: at });
      }
      entries.sort(function (a, b) { return a.at - b.at; }); // 旧 → 新
      var kept = 0;
      for (var j = entries.length - 1; j >= 0; j--) {
        if (kept >= limit || Date.now() - entries[j].at > BILI_LIST_CACHE_TTL) {
          localStorage.removeItem(entries[j].key);
        } else {
          kept++;
        }
      }
    } catch (e) { /* 隐私模式 / 存储被禁用时忽略 */ }
  }

  function loadListCache(mid) {
    var key = BILI_LIST_CACHE_PREFIX + mid;
    try {
      var c = JSON.parse(localStorage.getItem(key) || "null");
      if (!c || !Array.isArray(c.items) || c.items.length < 2) return null;
      if (Date.now() - (c.at || 0) > BILI_LIST_CACHE_TTL) {
        try { localStorage.removeItem(key); } catch (e2) { /* ignore */ } // 顺手清掉过期项
        return null;
      }
      return c.items;
    } catch (e) { return null; }
  }

  function saveListCache(mid, items) {
    var key = BILI_LIST_CACHE_PREFIX + mid;
    var payload = JSON.stringify({ at: Date.now(), items: items });
    pruneListCache(mid);
    try { localStorage.setItem(key, payload); return; } catch (e) { /* 配额不足：清到只剩当前再试一次 */ }
    try {
      pruneListCache(mid, 0);
      localStorage.setItem(key, payload);
    } catch (e2) { /* 仍然失败只影响下次读取速度，不影响播放 */ }
  }

  // 拉一页列表：返回 { mediaList, hasMore, nextOffset }
  function fetchListChunk(mid, offset) {
    var url = "https://api.bilibili.com/x/v1/medialist/resource/list?type=1&biz_id=" + mid +
      "&otype=2&ps=" + BILI_LIST_PS + "&direction=false&desc=true&sort_field=1&tid=0&with_current=true" +
      (offset === null || offset === undefined ? "" : "&offset=" + offset);
    return fetch(url, { credentials: "include" }).then(function (r) { return r.json(); });
  }

  // 按 cursor 逐页拉全量（接口只认 nextOffset，无法按页码并发）；
  // 失败重试两次后带着已读到的部分返回，不阻塞用户
  function fetchListAll(mid, onProgress) {
    var items = [], seen = {}, offset = null, pages = 0, retry = 0;
    return new Promise(function (resolve) {
      function step() {
        fetchListChunk(mid, offset).then(function (j) {
          if (!j || j.code !== 0) {
            if (retry++ < 2) { setTimeout(step, 600); return; }
            resolve(items);
            return;
          }
          retry = 0;
          pages++;
          var d = j.data || {}, ml = d.mediaList || [];
          for (var i = 0; i < ml.length; i++) {
            var bv = ml[i] && ml[i].bv_id;
            if (!bv || seen[bv]) continue;
            seen[bv] = 1;
            items.push(bv);
          }
          if (onProgress) onProgress(items.length);
          if (!ml.length || !d.hasMore || pages >= BILI_LIST_MAX_PAGES) { resolve(items); return; }
          offset = d.nextOffset;
          setTimeout(step, BILI_LIST_GAP_MS);
        }).catch(function () {
          if (retry++ < 2) { setTimeout(step, 800); return; }
          resolve(items);
        });
      }
      step();
    });
  }

  // 打乱顺序：当前集置顶（不打断正在看的视频），其余用洗牌结果
  function startListShuffle(items) {
    var cur = listActiveBvid();
    var pool = items.slice();
    var head = null;
    for (var i = 0; i < pool.length; i++) {
      if (pool[i] === cur) { head = pool.splice(i, 1)[0]; break; }
    }
    pool = shuffleOf(pool);
    var order = (head ? [head] : []).concat(pool);
    saveListState({ mid: listMid(), active: true, at: Date.now(), order: order });
    updateListButton();
    toast("已随机打乱 " + order.length + " 集，本集播完按随机顺序继续");
  }

  var listFetching = false; // 读取中标记：避免连点触发多轮全量抓取

  function listShuffleAct() {
    if (!isBiliListPage() || listFetching) return;
    var mid = listMid();
    if (!mid) return;
    if (loadListState()) {           // 已在随机中 → 再点一次关闭，恢复原生顺序
      clearListState();
      updateListButton();
      toast("已关闭随机播放，恢复 B 站顺序连播");
      return;
    }
    var cached = loadListCache(mid);
    if (cached) { startListShuffle(cached); return; }

    var total = listTotalCount();
    var lastAt = 0;
    listFetching = true;
    toast(total > 1 ? "正在读取列表 0/" + total + "…" : "正在读取视频列表…");
    fetchListAll(mid, function (n) {
      var now = Date.now();
      if (now - lastAt < 500) return; // 节流：一次请求改一次文案就够
      lastAt = now;
      toast("正在读取列表 " + n + (total > n ? "/" + total : "") + "…");
    }).then(function (items) {
      listFetching = false;
      if (!items || items.length < 2) { toast("没有读到可播放的列表，请稍后重试"); return; }
      saveListCache(mid, items);
      startListShuffle(items);
    });
  }

  // 打乱顺序里的下一集；未启用 / 当前集不在顺序里 / 已到边界都返回 null
  function listNeighbor(step) {
    if (!isModuleEnabledHere("biliRandom")) return null;
    var st = loadListState();
    if (!st || st.mid !== listMid()) return null;
    var i = st.order.indexOf(listActiveBvid());
    if (i === -1) return null;
    var n = i + step;
    return (n >= 0 && n < st.order.length) ? st.order[n] : null;
  }

  function listUrlForBvid(bvid) {
    var qs = null;
    try { qs = new URLSearchParams(location.search); } catch (e) { qs = null; }
    if (!qs) return "/list/" + listMid() + "?bvid=" + bvid;
    qs.set("bvid", bvid);
    qs["delete"]("oid"); // oid 交给页面按 bvid 自己解析，避免带上旧值
    var s = qs.toString();
    return location.pathname + (s ? "?" + s : "");
  }

  function listNavigate(bvid) {
    if (!bvid) return false;
    location.href = listUrlForBvid(bvid);
    return true;
  }

  // 播放器「下一集 / 上一集」按键：随机启用时改走打乱顺序
  function hookListPlayerNav() {
    patchPlayerNav("List",
      function (orig, self, args) {
        if (listNavigate(listNeighbor(1))) return undefined;
        return orig ? orig.apply(self, args) : undefined;
      },
      function (orig, self, args) {
        if (listNavigate(listNeighbor(-1))) return undefined;
        return orig ? orig.apply(self, args) : undefined;
      });
  }

  // 自动连播：播完时接管（捕获阶段先于页面自身的「顺序播下一集」）
  function hookListVideoEnded() {
    hookVideoEnded("wbListEnded", function () {
      listNavigate(listNeighbor(1));
    }, true);
  }

  function listButtonActive() {
    if (!isBiliListPage()) return false;
    var st = loadListState();
    return !!(st && st.mid === listMid());
  }

  function updateListButton() {
    var btn = document.getElementById("wb-list-shuffle-btn");
    if (!btn) return;
    var on = listButtonActive();
    btn.style.color = on ? "#00a1d6" : "#61666d";
    btn.style.background = on ? "rgba(0,161,214,.1)" : "transparent";
    btn.title = on
      ? "随机播放中：本集播完按打乱顺序继续 · 再点一次关闭"
      : "随机打乱「UP主的全部视频」顺序，播完按新顺序连播";
    var txt = btn.querySelector(".wb-list-shuffle-text");
    if (txt) txt.textContent = on ? "随机中" : "随机播放";
  }

  // 列表播放页：按钮插在面板头部「顺序播放」图标之后（该行右侧留白处）
  function ensureListButton() {
    if (!isBiliListPage()) return;
    var hdr = document.querySelector(".action-list-header .header-left");
    var old = document.getElementById("wb-list-shuffle-btn");
    if (!isModuleEnabledHere("biliRandom") || !hdr) {
      if (old && old.parentNode) old.parentNode.removeChild(old);
      return;
    }
    if (old && old.parentNode === hdr) { updateListButton(); return; }
    if (old && old.parentNode) old.parentNode.removeChild(old);
    var btn = createShuffleButton({
      id: "wb-list-shuffle-btn",
      textClass: "wb-list-shuffle-text",
      radius: 4,
      marginLeft: 4,
      isActive: listButtonActive,
      onClick: listShuffleAct
    });
    var playOrder = hdr.querySelector(".list-playorder-btn");
    if (playOrder && playOrder.parentNode === hdr) hdr.insertBefore(btn, playOrder.nextSibling);
    else hdr.appendChild(btn);
    updateListButton();
  }

  // 从投稿页带 #wb-shuffle 过来时自动进入随机（当前集就是随机起点）
  var listHashHandled = false;
  function handleShuffleHash() {
    if (listHashHandled || !isBiliListPage()) return;
    if (location.hash.indexOf("wb-shuffle") === -1) return;
    listHashHandled = true;
    try { history.replaceState(null, "", location.pathname + location.search); } catch (e) { /* ignore */ }
    if (loadListState()) { updateListButton(); return; }
    listShuffleAct();
  }

  function listTick() {
    if (!isBiliListPage()) return;
    ensureListButton();
    hookListPlayerNav();
    hookListVideoEnded();
    handleShuffleHash();
    var st = loadListState();
    if (st && st.mid !== listMid()) { clearListState(); updateListButton(); }
  }

  registerBiliPage({
    match: isBiliListPage,
    onRoute: listTick,
    onTick: listTick
  });

