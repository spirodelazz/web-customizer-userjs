  /* ==========================================================
   * 七、模块：回到顶部悬浮球（配置命名空间 modules.backToTop）
   * ========================================================== */
  function buildBall(root) {
    ball = el("div");
    ball.id = "wb-ball";
    ball.innerHTML =
      '<svg viewBox="0 0 44 44" aria-hidden="true">' +
      '<circle class="ring-track" cx="22" cy="22" r="' + RING_RADIUS + '"></circle>' +
      '<circle class="ring-bar" cx="22" cy="22" r="' + RING_RADIUS + '" transform="rotate(-90 22 22)"></circle>' +
      "</svg>" +
      '<div class="arrow">↑</div>' +
      '<div class="gear" title="设置（或右键悬浮球）">⚙</div>';
    ringBar = ball.querySelector(".ring-bar");
    ringBar.style.strokeDasharray = String(RING_LEN);
    ringBar.style.strokeDashoffset = String(RING_LEN);
    root.appendChild(ball);

    var gear = ball.querySelector(".gear");
    gear.addEventListener("pointerdown", function (e) { e.stopPropagation(); });
    gear.addEventListener("click", function (e) { e.stopPropagation(); openPanel(); });
    makeDraggable(ball, scrollToTop, function (left, top) {
      config.modules.backToTop.btnPos = { left: left, top: top };
      saveConfig();
    });
  }

  function scrollToTop() {
    // 已经在顶部时不做任何事，避免误触时白跑一次平滑滚动（也会打断用户正在进行的滚动）
    if ((window.pageYOffset || document.documentElement.scrollTop || 0) < 2) return;
    guardSelfAt = Date.now(); // 告知「防页面自动跳顶」这是主动回顶，别还原
    try {
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (e) {
      window.scrollTo(0, 0);
    }
  }

  function applyBallPos() {
    if (!ball) return;
    // 旧版 / 损坏的 btnPos（缺字段、非数字）回退默认位置，避免 NaNpx 让悬浮球定位失效
    var pos = sanitizeBallPos(config.modules.backToTop.btnPos) ||
      { left: window.innerWidth - BALL_SIZE - 36, top: Math.round(window.innerHeight * 0.72) };
    ball.style.left = clamp(pos.left, 4, Math.max(4, window.innerWidth - BALL_SIZE - 4)) + "px";
    ball.style.top = clamp(pos.top, 4, Math.max(4, window.innerHeight - BALL_SIZE - 4)) + "px";
  }

  var rafPending = false;
  function ballOnScroll() {
    if (rafPending) return;
    rafPending = true;
    requestAnimationFrame(function () {
      rafPending = false;
      updateBallState();
    });
  }

  function updateBallState() {
    if (!ball || !ringBar) return;
    var doc = document.documentElement;
    var y = window.pageYOffset || doc.scrollTop || 0;
    var max = Math.max(1, doc.scrollHeight - window.innerHeight);
    var p = clamp(y / max, 0, 1);
    ringBar.style.strokeDashoffset = String(RING_LEN * (1 - p));
    var m = (config && config.modules && config.modules.backToTop) || {};
    // 用显式数值判断而不是 `|| 200`：阈值 0（始终显示）是合法配置，不能被当成空值
    var th = (typeof m.showThreshold === "number" && isFinite(m.showThreshold)) ? m.showThreshold : 200;
    ball.classList.toggle("visible", isModuleEnabledHere("backToTop") && y > th);
  }

  // 模块动作：面板只按声明渲染按钮，重置逻辑留在本模块内（面板不感知具体模块）
  function resetBallPos() {
    config.modules.backToTop.btnPos = null;
    saveConfig();
    applyBallPos();
    updateBallState();
    toast("已重置悬浮球位置");
  }

  // 激活：按当前滚动位置显示并同步进度环；停用/拉黑时隐藏悬浮球并停止派发滚动钩子
  function activateBackToTop() {
    applyBallPos();
    updateBallState();
    return function () {
      if (ball) ball.classList.remove("visible");
    };
  }

  defineModule({
    id: "backToTop",
    label: "回到顶部悬浮球",
    icon: "⬆️",
    defaults: { showThreshold: 200, btnPos: null },
    // 悬浮球位置：只保留合法坐标，旧配置里的缺失 / 损坏值回退默认位置
    migrate: function (m) {
      if (Object.prototype.hasOwnProperty.call(m, "btnPos")) m.btnPos = sanitizeBallPos(m.btnPos);
      return m;
    },
    mount: function (root) { buildBall(root); applyBallPos(); },
    activate: activateBackToTop,
    refresh: function () { applyBallPos(); updateBallState(); },
    onScroll: function () { ballOnScroll(); },
    onResize: function () { applyBallPos(); },
    actions: [
      { id: "resetPos", label: "重置悬浮球位置", run: resetBallPos }
    ]
  });

