  /* ==========================================================
   * 一、纯函数工具（不碰 DOM / location / 存储）
   * ----------------------------------------------------------
   * 这里只放「输入 → 输出」的判定与格式转换：域名匹配、列表归一、集数标识等。
   * 放在单独文件的目的是可测——`node --test test/` 直接 require 本文件跑断言，
   * 不需要浏览器与假页面。构建时它和其它分片一起拼进 IIFE，末尾的 module
   * 导出在浏览器里恒不成立，不会产生副作用。
   * ========================================================== */

  /* ---------------- 域名匹配：example.com（含子域）/ *.example.com / * ---------------- */
  function escapeReg(s) {
    return s.replace(/[.+?^${}()|[\]\\]/g, "\\$&");
  }

  function hostMatchesPattern(host, pattern) {
    host = String(host || "").toLowerCase();
    pattern = String(pattern || "").trim().toLowerCase();
    if (!host || !pattern) return false;
    if (pattern === "*") return true;
    if (pattern.indexOf("*.") === 0) {
      var base = pattern.slice(2);
      return host === base || host.slice(-base.length - 1) === "." + base;
    }
    if (pattern.indexOf("*") !== -1) {
      var re = new RegExp("^" + pattern.split("*").map(escapeReg).join(".*") + "$");
      return re.test(host);
    }
    return host === pattern || host.slice(-pattern.length - 1) === "." + pattern;
  }

  // 本机 / 内网地址：所有功能一律禁用（本地开发页面不受脚本干扰）
  function isLocalHostname(host) {
    var h = String(host || "").toLowerCase();
    if (!h) return false;
    if (h === "localhost" || h === "127.0.0.1" || h === "::1" || h === "[::1]" ||
        h.slice(-6) === ".local" || h.slice(-4) === ".lan" || h.slice(-5) === ".home" ||
        h.slice(-5) === ".arpa") return true;
    var m = h.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
    if (m) {
      var a = +m[1], b = +m[2];
      if (a === 127 || a === 10 || a === 0 ||
          (a === 192 && b === 168) ||
          (a === 172 && b >= 16 && b <= 31) ||
          (a === 169 && b === 254)) return true;
    }
    return false;
  }

  /* ---------------- 列表 / 文本归一 ---------------- */
  // 数组 → 去空白、转小写、去重（黑名单存储用）
  function sanitizeList(v) {
    var seen = {}, out = [];
    (Array.isArray(v) ? v : []).forEach(function (x) {
      var t = String(x || "").trim().toLowerCase();
      if (t && !seen[t]) { seen[t] = true; out.push(t); }
    });
    return out;
  }

  // 多行文本 → 同上（面板里的黑名单输入框用）
  function parseLines(text) {
    var seen = {}, out = [];
    String(text || "").split(/\n+/).forEach(function (line) {
      var t = line.trim().toLowerCase();
      if (t && !seen[t]) { seen[t] = true; out.push(t); }
    });
    return out;
  }

  function clamp(v, min, max) { return Math.min(Math.max(v, min), max); }

  /* ---------------- B 站集数标识 ---------------- */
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

  /* ---------------- 雪球导航文字判定 ---------------- */
  // 文本归一：去掉空白与图标字体字形。雪球用私有区字形做图标，会混进 textContent，
  // 不洗掉的话「\ue600 行情」永远匹配不上「行情」
  function xqnavText(el) {
    return String((el && el.textContent) || "")
      .replace(/\s+/g, "")
      .replace(/[^\u4e00-\u9fa5A-Za-z0-9]/g, "");
  }

  // 这段文字是否指的就是这个入口（容忍后面挂的未读数 / 金额）
  function xqnavMatches(el, label, tail) {
    var t = xqnavText(el);
    return t.indexOf(label) === 0 && t.length <= label.length + (tail === undefined ? 12 : tail);
  }

  // 浏览器里恒为 false；Node 里 require 得到同一批函数供单测使用
  if (typeof module === "object" && module.exports) {
    module.exports = {
      escapeReg: escapeReg,
      hostMatchesPattern: hostMatchesPattern,
      isLocalHostname: isLocalHostname,
      sanitizeList: sanitizeList,
      parseLines: parseLines,
      clamp: clamp,
      normalizeP: normalizeP,
      videoKey: videoKey,
      videoIdFromPath: videoIdFromPath,
      shuffleOf: shuffleOf,
      xqnavText: xqnavText,
      xqnavMatches: xqnavMatches
    };
  }

