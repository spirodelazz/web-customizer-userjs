/* =====================================================================
 * 真实页面 DOM 快照采集器（登录态下在浏览器 F12 Console 粘贴执行）
 * ---------------------------------------------------------------------
 * 用途：在已登录知乎 / 雪球 / B 站 / X 的真实页面上采集脱敏后的 DOM + CSS 快照，
 *       生成 JSON 文件放入 diagnostic/snapshots/，供 test-dom-snapshots.py 回归。
 *
 * 用法：
 *   1. 先临时停用本用户脚本（Tampermonkey 关闭本脚本，或使用已登录的无痕窗口），
 *      避免快照混入脚本自身注入的样式与改动；
 *   2. 打开目标页面（登录态，等页面渲染稳定；需要吸顶头部时先滚动到对应位置）；
 *   3. F12 → Console，粘贴本文件全文回车；
 *   4. 浏览器会下载 snapshot-<kind>.json，移动到 diagnostic/snapshots/ 目录；
 *   5. 运行 npm run test:browser 或 python diagnostic/smoke/test-dom-snapshots.py。
 *
 * 脱敏规则：
 *   - 移除 script / iframe / link / 图片真实地址 / 事件属性 / data-*（仅保留 data-testid /
 *     data-key / data-bvid / data-e2e）；
 *   - href 只保留同源站内路径（去掉域名与查询参数 / hash），供 B 站选集等按链接 / data-key 读取；
 *   - 文本保留已知 UI 标签（行情 / 基金 / 关注 / 热榜 / 动态等），其余字符替换为「字」并保持长度；
 *   - 图片替换为透明占位图，SVG 仅保留外框与尺寸；
 *   - 采集到的样式会去掉 @font-face 与外链 url()，页面可完全离线打开。
 * ===================================================================== */
(function () {
  "use strict";
  if (window.__wbSnapBusy) {
    console.log("[snapshot] 上一次采集尚未完成");
    return;
  }
  window.__wbSnapBusy = true;

  var MAX_NODES = window.__wbSnapMaxNodes || 14000;
  var KIND = (function classify(host, path) {
    if (/(^|\.)zhihu\.com$/.test(host)) {
      if (/^\/people\//.test(path)) return "zhihu-profile";
      if (path === "/follow") return "zhihu-follow";
      if (/^\/question\//.test(path)) return "zhihu-question";
      if (path === "/hot") return "zhihu-hot";
      if (path === "/" || path.indexOf("/search") === 0) return "zhihu-feed";
      return "zhihu-other";
    }
    if (/(^|\.)xueqiu\.com$/.test(host)) {
      if (path.indexOf("/S/") === 0) return "xueqiu-stock";
      if (/^\/\d+\/\d+/.test(path)) return "xueqiu-post";
      if (/^\/(u\/)?\d+/.test(path)) return "xueqiu-profile";
      if (path === "/") return "xueqiu-home";
      return "xueqiu-other";
    }
    if (/bilibili\.com$/.test(host)) {
      if (/^\/video\//.test(path)) return "bilibili-pod";
      if (/^\/list\//.test(path)) return "bilibili-list";
      if (/^\/space\//.test(path)) return "bilibili-space";
      return "bilibili-other";
    }
    if (/(^|\.)douyin\.com$/.test(host)) {
      if (/^\/video\//.test(path)) return "douyin-video";
      return "douyin-other";
    }
    if (/(^|\.)(x|twitter)\.com$/.test(host)) return "x-timeline";
    return "other";
  })(location.hostname, location.pathname);

  // 已知稳定的界面标签：保留原文，便于按文字定位的模块（雪球导航、知乎 Tab）回归
  var KEEP_WORDS = [
    "我的资产", "创作者中心", "我的消息", "官方", "已关注", "发私信", "写回答",
    "写文章", "提问题", "发视频", "创作中心", "关注", "热榜", "行情", "基金",
    "私募", "首页", "自选", "消息", "私信", "动态", "回答", "视频", "提问",
    "文章", "专栏", "想法", "收藏", "搜索", "登录", "注册", "分享", "赞同",
    "评论", "喜欢", "感谢",
    "合集", "短剧", "选集", "相关推荐", "TA的作品", "点击加载更多", "加载更多",
    "播放中", "第", "集"
  ];
  var KEEP_DIGITS = KIND === "douyin-video";

  // 属性白名单：去掉 href/src/data-* 等可能带用户信息或触发外部请求的属性
  var KEEP_ATTRS = {
    "class": 1, "id": 1, "style": 1, "role": 1, "type": 1, "dir": 1, "href": 1,
    "width": 1, "height": 1, "data-testid": 1, "data-key": 1, "data-bvid": 1,
    "data-e2e": 1,
    "aria-hidden": 1, "aria-label": 1, "aria-expanded": 1, "aria-modal": 1
  };

  var TRACKING_ANON = "字";

  function escHtml(s) {
    return String(s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function anonText(text) {
    if (!text || !/\S/.test(text)) return text;
    var out = "";
    var i = 0;
    while (i < text.length) {
      var matched = null;
      for (var k = 0; k < KEEP_WORDS.length; k++) {
        var word = KEEP_WORDS[k];
        if (text.substr(i, word.length) === word) { matched = word; break; }
      }
      if (matched) {
        out += matched;
        i += matched.length;
      } else {
        var ch = text.charAt(i);
        out += (/\s/.test(ch) || (KEEP_DIGITS && /[0-9]/.test(ch))) ? ch : TRACKING_ANON;
        i++;
      }
    }
    return out;
  }

  function safeStyle(style) {
    var s = String(style || "");
    s = s.replace(/url\(\s*(?:"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|[^)]*)\s*\)/gi, "none");
    s = s.replace(/@import[^;]*;?/gi, "");
    return s;
  }

  var stats = { nodes: 0, truncated: false };

  function attrsOf(el, isSvg) {
    var out = "";
    var attrs = el.attributes;
    for (var i = 0; i < attrs.length; i++) {
      var name = attrs[i].name.toLowerCase();
      if (!KEEP_ATTRS[name]) continue;
      var val = attrs[i].value;
      if (name === "href") {
        try {
          var u = new URL(val, location.href);
          if (u.origin !== location.origin) continue;
          val = u.pathname;
        } catch (e) {
          continue;
        }
      }
      if (name === "style") val = safeStyle(val);
      if (name === "aria-label") {
        var known = false;
        for (var k = 0; k < KEEP_WORDS.length; k++) {
          if (val.indexOf(KEEP_WORDS[k]) >= 0) { known = true; break; }
        }
        if (!known) val = "图标";
      }
      out += " " + name + '="' + escHtml(val) + '"';
    }
    if (isSvg) {
      var r = el.getBoundingClientRect();
      if (out.indexOf(" width=") < 0 && r.width > 0) out += ' width="' + Math.round(r.width) + '"';
      if (out.indexOf(" height=") < 0 && r.height > 0) out += ' height="' + Math.round(r.height) + '"';
    }
    return out;
  }

  function serialize(el, depth) {
    if (!el) return "";
    if (el.nodeType === 3) return escHtml(anonText(el.nodeValue));
    if (el.nodeType !== 1) return "";
    if (stats.nodes >= MAX_NODES) {
      stats.truncated = true;
      return "<!-- snapshot truncated -->";
    }
    var tag = el.tagName.toLowerCase();
    if (
      tag === "script" || tag === "noscript" || tag === "link" || tag === "meta" ||
      tag === "base" || tag === "iframe" || tag === "frame" || tag === "object" ||
      tag === "embed" || tag === "canvas" || tag === "video" || tag === "audio" ||
      tag === "source" || tag === "track" || tag === "template" || tag === "style" ||
      tag === "title"
    ) return "";
    stats.nodes++;
    if (tag === "svg") {
      return "<svg" + attrsOf(el, true) + "></svg>";
    }
    if (tag === "img") {
      var r = el.getBoundingClientRect();
      var imgAttrs = attrsOf(el, false);
      if (imgAttrs.indexOf(" width=") < 0 && r.width > 0) imgAttrs += ' width="' + Math.round(r.width) + '"';
      if (imgAttrs.indexOf(" height=") < 0 && r.height > 0) imgAttrs += ' height="' + Math.round(r.height) + '"';
      return '<img src="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7"' +
        imgAttrs + ' alt="">';
    }
    if (tag === "input" || tag === "textarea") {
      return "<" + tag + attrsOf(el, false) + "></" + tag + ">";
    }
    if (depth > 80) return "";
    var html = "";
    var kids = el.childNodes;
    for (var i = 0; i < kids.length; i++) html += serialize(kids[i], depth + 1);
    return "<" + tag + attrsOf(el, false) + ">" + html + "</" + tag + ">";
  }

  async function collectCss() {
    var chunks = [];
    var warnings = [];
    var sheets = Array.from(document.styleSheets);
    for (var i = 0; i < sheets.length; i++) {
      var sheet = sheets[i];
      var text = "";
      try {
        var rules = sheet.cssRules;
        if (rules && rules.length) {
          for (var j = 0; j < rules.length; j++) text += rules[j].cssText + "\n";
        }
      } catch (e) {
        if (sheet.href) {
          try {
            var res = await fetch(sheet.href, { credentials: "omit" });
            if (res.ok) text = await res.text();
            else warnings.push("CSS 读取失败 " + res.status + " " + sheet.href);
          } catch (e2) {
            warnings.push("CSS 跨域读取失败（已跳过）：" + sheet.href);
          }
        }
      }
      if (text) chunks.push(text);
    }
    var css = chunks.join("\n");
    css = css.replace(/@font-face\s*\{[^}]*\}/gi, "");
    css = css.replace(
      /url\(\s*(?:"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|[^)]*)\s*\)/gi,
      "none"
    );
    css = css.replace(/<\/style/gi, "<\\/style");
    return { css: css, warnings: warnings };
  }

  function download(name, text) {
    var blob = new Blob([text], { type: "application/json;charset=utf-8" });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 30000);
  }

  (async function () {
    try {
      var cssInfo = await collectCss();
      var bodyHtml = "";
      for (var i = 0; i < document.body.childNodes.length; i++) {
        bodyHtml += serialize(document.body.childNodes[i], 0);
      }
      if (stats.truncated) cssInfo.warnings.push("DOM 节点超过 " + MAX_NODES + "，已截断");
      var htmlAttrs = attrsOf(document.documentElement, false);
      var bodyAttrs = attrsOf(document.body, false);
      var html = "<!doctype html><html" + htmlAttrs + "><head><meta charset=\"utf-8\"><style>" +
        cssInfo.css + "</style></head><body" + bodyAttrs + ">" + bodyHtml + "</body></html>";
      var snapshot = {
        schema: 1,
        kind: KIND,
        host: location.hostname,
        path: location.pathname,
        capturedAt: new Date().toISOString(),
        viewport: { w: window.innerWidth, h: window.innerHeight },
        dpr: window.devicePixelRatio || 1,
        scrollY: Math.round(window.pageYOffset || document.documentElement.scrollTop || 0),
        stats: { nodes: stats.nodes, truncated: stats.truncated, cssChars: cssInfo.css.length, htmlChars: html.length },
        warnings: cssInfo.warnings,
        html: html
      };
      var filename = "snapshot-" + KIND + ".json";
      download(filename, JSON.stringify(snapshot));
      console.log(
        "[snapshot] 已下载 " + filename +
        "（kind=" + KIND + ", nodes=" + stats.nodes + ", css=" + cssInfo.css.length +
        " chars, scrollY=" + snapshot.scrollY + "）"
      );
      if (cssInfo.warnings.length) {
        console.warn("[snapshot] 警告：", cssInfo.warnings);
      }
      console.log("[snapshot] 请把下载文件移动到 diagnostic/snapshots/ 后运行冒烟测试");
    } catch (e) {
      console.error("[snapshot] 采集失败：", e);
    } finally {
      window.__wbSnapBusy = false;
    }
  })();
})();
