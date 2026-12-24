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

  // 雪球页面类型：用于按页宽度覆盖 / 诊断输出。
  // 个股与指数页 /S/*、用户主页 /u/*、帖子详情 /<用户id>/<帖子id>（以及 /statuses/*），
  // 其余归为首页 / 列表页。
  function xqPageKind(pathname) {
    var p = String(pathname || "");
    if (/^\/S\//i.test(p)) return "stock";
    if (/^\/u\//i.test(p)) return "profile";
    if (/^\/\d+\/\d+/.test(p) || /^\/status(?:es)?\//i.test(p)) return "post";
    return "home";
  }

  // 防页面自动跳顶的判定：一次滚动位置下坠 + 文档高度塌陷。
  // 落点回到顶部（<=60px）时沿用原来的 50% 塌陷门槛；非零落点属于长信息流
  // 虚拟化时的「部分回退」，需要更明确的高度塌陷证据（80% 且至少 1200px）。
  function xqJumpShouldRestore(prevY, y, prevH, h, minJump) {
    var dropY = prevY - y;
    if (!(dropY >= minJump)) return false;
    var heightDrop = prevH - h;
    if (y <= 60) return heightDrop >= Math.max(600, dropY * 0.5);
    return heightDrop >= Math.max(1200, dropY * 0.8);
  }

  if (typeof module === "object" && module.exports) {
    module.exports = {
      xqnavText: xqnavText,
      xqnavMatches: xqnavMatches,
      xqPageKind: xqPageKind,
      xqJumpShouldRestore: xqJumpShouldRestore
    };
  }
