  /* ==========================================================
   * 雪球优化分片共享工具（xueqiu-wide.js / xueqiu-nav.js 共用）
   * ----------------------------------------------------------
   * 导航文字判定只服务雪球脚本，因此不放进全站通用的 util.js：
   * 独立成片后只有雪球产物携带，其它脚本不再为它付体积。
   * ========================================================== */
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

  if (typeof module === "object" && module.exports) {
    module.exports = {
      xqnavText: xqnavText,
      xqnavMatches: xqnavMatches
    };
  }
