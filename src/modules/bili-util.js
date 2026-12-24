  /* ==========================================================
   * B 站分片共享工具（bili-core.js / bili-pod.js / bili-list.js 共用）
   * ----------------------------------------------------------
   * 集数标识与顺序打乱只服务 B 站脚本，因此不放进全站通用的 util.js：
   * 独立成片后只有 B 站产物携带这几个函数，其它脚本不再为它们付体积。
   * ========================================================== */
  // p 参数归一化：无 p / p=1 视为同一集（B站默认从 P1 播放）
  function normalizeP(p) {
    var n = parseInt(p, 10);
    return (!n || n <= 1) ? null : String(n);
  }

  // 统一的视频标识：去掉尾斜杠，避免 /video/BVxx/ 与 /video/BVxx 不一致
  function videoKey(pathname, p) {
    return String(pathname || "").replace(/\/+$/, "") + (p ? "?p=" + p : "");
  }

  function videoIdFromPath(pathname) {
    var m = String(pathname || "").match(/^\/video\/([^/?]+)/);
    return m ? m[1] : null;
  }

  function shuffleOf(arr) {
    var a = arr.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  if (typeof module === "object" && module.exports) {
    module.exports = {
      normalizeP: normalizeP,
      videoKey: videoKey,
      videoIdFromPath: videoIdFromPath,
      shuffleOf: shuffleOf
    };
  }
