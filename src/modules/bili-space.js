  /* ==========================================================
   * 十一、B站投稿页随机入口（space.bilibili.com/<mid>/upload/video，
   *     modules.biliRandom 场景三）
   * ----------------------------------------------------------
   * 投稿页「播放全部」旁注入「随机播放」：随机取当前页一张卡片，带
   * #wb-shuffle 跳到 /list/ 列表页，由列表页的流程接管（见 bili-list.js）。
   * ========================================================== */
  function isBiliSpaceUploadPage() {
    return location.hostname === "space.bilibili.com" && /^\/\d+\/(upload\/video|video)/.test(location.pathname);
  }

  // 投稿页：「随机播放」插在「播放全部」后面；随机取一张卡片带去列表页
  function spaceShuffleAct() {
    var mid = listMid();
    if (!mid) return;
    var links = document.querySelectorAll(".upload-video-card a[href*='/video/BV']");
    var pool = [], seen = {};
    for (var i = 0; i < links.length; i++) {
      var m = (links[i].getAttribute("href") || "").match(/\/video\/(BV[0-9A-Za-z]+)/);
      if (!m || seen[m[1]]) continue;
      seen[m[1]] = 1;
      pool.push(m[1]);
    }
    if (!pool.length) { toast("没有找到可随机播放的视频"); return; }
    var pick = pool[Math.floor(Math.random() * pool.length)];
    location.href = "https://www.bilibili.com/list/" + mid + "?bvid=" + pick + BILI_SHUFFLE_HASH;
  }

  function ensureSpaceButton() {
    if (!isBiliSpaceUploadPage()) return;
    var bar = document.querySelector(".video-header__top");
    var old = document.getElementById("wb-list-shuffle-btn");
    if (!isModuleEnabledHere("biliRandom") || !bar) {
      if (old && old.parentNode) old.parentNode.removeChild(old);
      return;
    }
    var playAll = bar.querySelector("button.playall-btn");
    if (!playAll || !playAll.parentNode) return;
    if (old && old.parentNode === bar) return;
    if (old && old.parentNode) old.parentNode.removeChild(old);
    var btn = createShuffleButton({
      id: "wb-list-shuffle-btn",
      textClass: "wb-list-shuffle-text",
      radius: 4,
      marginLeft: 8,
      onClick: spaceShuffleAct
    });
    btn.title = "从当前页随机挑一集开始，之后按打乱顺序连播整个列表";
    bar.insertBefore(btn, playAll.nextSibling);
  }

  registerBiliPage({
    match: isBiliSpaceUploadPage,
    onRoute: ensureSpaceButton,
    onTick: ensureSpaceButton
  });

