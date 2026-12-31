// ==UserScript==
// @name         网页助手 · Markdown 渲染阅读器
// @namespace    https://github.com/spirodelazz/web-customizer-userjs#markdown
// @version      2.60.0
// @description  在 Chrome 中直接渲染 .md / .markdown / .mdx 等 Markdown 链接：GitHub 风格排版、目录与文件树侧栏（文件列表默认按文件名倒序，可切换正序）、本地文件夹自动索引、代码高亮与复制、深色主题、原文切换、脚注、提示块与图片灯箱。参考 md-reader 的阅读体验。
// @author       spirodelazz
// @homepageURL  https://github.com/spirodelazz/web-customizer-userjs
// @supportURL   https://github.com/spirodelazz/web-customizer-userjs/issues
// @source       https://github.com/spirodelazz/web-customizer-userjs/
// @downloadURL  https://raw.githubusercontent.com/spirodelazz/web-customizer-userjs/main/web-customizer-markdown.user.js
// @updateURL    https://raw.githubusercontent.com/spirodelazz/web-customizer-userjs/main/web-customizer-markdown.user.js
// @match        *://*/*
// @match        file:///*
// @run-at       document-start
// @noframes
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_registerMenuCommand
// @grant        GM_xmlhttpRequest
// @grant        unsafeWindow
// @connect      api.github.com
// @license      MIT
// ==/UserScript==
(function () {
  "use strict";

  /* ============================================================
   * 常量与轻量存储
   * ============================================================ */

  var HOST_ID = "md-reader-host";
  var KEY_THEME = "mdreader.theme";
  var KEY_TOC = "mdreader.toc";
  var KEY_PANEL = "mdreader.panel";
  var KEY_SORT = "mdreader.sort";
  var KEY_ENABLED_SITES = "mdreader.enabledSites";
  var MD_PATH_RE = /\.(md|markdown|mkd|mkdn|mdown|mdwn|mdx|mdtxt|mdtext)$/i;

  var store = {
    get: function (key, fallback) {
      try {
        if (typeof GM_getValue === "function") {
          var v = GM_getValue(key, fallback);
          return v === undefined ? fallback : v;
        }
        var raw = window.localStorage.getItem(key);
        return raw === null ? fallback : raw;
      } catch (e) {
        return fallback;
      }
    },
    set: function (key, value) {
      try {
        if (typeof GM_setValue === "function") GM_setValue(key, value);
        else window.localStorage.setItem(key, String(value));
      } catch (e) { /* 忽略存储失败 */ }
    }
  };

  /* ============================================================
   * 站点启用范围（默认全站关闭，按站点手动启用）
   * ============================================================ */

  function normalizeSiteRule(value) {
    var rule = String(value == null ? "" : value).trim().toLowerCase();
    if (!rule) return "";
    if (rule === "*" || rule === "file://") return rule;
    if (rule.slice(0, 2) === "*.") rule = rule.slice(2);
    return /^[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?$/.test(rule) ? rule : "";
  }

  function normalizeEnabledSites(value) {
    if (typeof value === "string") {
      try {
        value = JSON.parse(value);
      } catch (e) {
        return [];
      }
    }
    if (!Array.isArray(value)) return [];
    var out = [];
    for (var i = 0; i < value.length; i++) {
      var rule = normalizeSiteRule(value[i]);
      if (rule && out.indexOf(rule) === -1) out.push(rule);
    }
    return out;
  }

  function currentSiteKey() {
    try {
      if (location.protocol === "file:") return "file://";
      return String(location.hostname || "").toLowerCase();
    } catch (e) {
      return "";
    }
  }

  function siteRuleMatches(site, rule) {
    var host = String(site || "").toLowerCase();
    var normalized = normalizeSiteRule(rule);
    if (!host || !normalized) return false;
    if (normalized === "*") return true;
    if (normalized === "file://") return host === "file://";
    if (host === normalized) return true;
    var suffix = "." + normalized;
    return host.length > suffix.length && host.slice(-suffix.length) === suffix;
  }

  function loadEnabledSites() {
    return normalizeEnabledSites(store.get(KEY_ENABLED_SITES, []));
  }

  function isSiteEnabled() {
    var site = currentSiteKey();
    if (!site) return false;
    var rules = loadEnabledSites();
    for (var i = 0; i < rules.length; i++) {
      if (siteRuleMatches(site, rules[i])) return true;
    }
    return false;
  }

  function setCurrentSiteEnabled(enable) {
    var site = currentSiteKey();
    if (!site) return false;
    var rules = loadEnabledSites();
    if (enable) {
      if (!rules.some(function (rule) { return siteRuleMatches(site, rule); })) rules.push(site);
    } else {
      rules = rules.filter(function (rule) { return !siteRuleMatches(site, rule); });
    }
    store.set(KEY_ENABLED_SITES, rules);
    return !!enable;
  }

  function registerSiteToggleMenu() {
    if (typeof GM_registerMenuCommand !== "function") return;
    var enabled = isSiteEnabled();
    try {
      GM_registerMenuCommand(
        enabled ? "⛔ 在当前网站关闭 Markdown 渲染" : "✅ 在当前网站启用 Markdown 渲染",
        function () {
          setCurrentSiteEnabled(!enabled);
          try {
            location.reload();
          } catch (e) {
            /* 忽略刷新失败 */
          }
        }
      );
    } catch (e) {
      /* 忽略菜单注册失败 */
    }
  }

  /* ============================================================
   * 基础工具
   * ============================================================ */

  function escapeHtml(s) {
    return String(s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function escapeAttr(s) {
    return String(s)
      .replace(/&/g, "&amp;")
      .replace(/"/g, "&quot;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/\r/g, "&#13;")
      .replace(/\n/g, "&#10;");
  }

  function escRe(s) {
    return String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }

  var decodeArea = null;
  var ENTITY_RE = /&(?:#\d{1,7}|#[xX][0-9a-fA-F]{1,6}|[a-zA-Z][a-zA-Z0-9]{1,31});/;

  function decodeEntities(s) {
    if (s.indexOf("&") === -1 || !ENTITY_RE.test(s)) return s;
    try {
      if (!decodeArea) decodeArea = document.createElement("textarea");
      decodeArea.innerHTML = s;
      return decodeArea.value;
    } catch (e) {
      return s;
    }
  }

  // 先解码实体再转义，确保 &lt;b&gt; 显示为字面文本而不会变成标签
  function escapeText(s) {
    return escapeHtml(s.indexOf("&") === -1 ? s : decodeEntities(s));
  }

  function isBlank(line) {
    return /^[ \t]*$/.test(line);
  }

  function leadingSpaces(line) {
    var m = /^ */.exec(line);
    return m ? m[0].length : 0;
  }

  function expandTabs(line) {
    if (line.indexOf("\t") === -1) return line;
    var out = "";
    var col = 0;
    for (var i = 0; i < line.length; i++) {
      var ch = line.charAt(i);
      if (ch === "\t") {
        var n = 4 - (col % 4);
        out += new Array(n + 1).join(" ");
        col += n;
      } else {
        out += ch;
        col++;
      }
    }
    return out;
  }

  function unescapeMd(s) {
    return decodeEntities(String(s).replace(/\\([!"#$%&'()*+,\-./:;<=>?@[\\\]^_`{|}~])/g, "$1"));
  }

  function stripTags(html) {
    return decodeEntities(String(html).replace(/<[^>]*>/g, ""));
  }

  var SAFE_SCHEMES = { http: 1, https: 1, mailto: 1, tel: 1, ftp: 1, ftps: 1 };
  var SAFE_DATA_IMAGE = /^data:image\/(?:png|jpe?g|gif|webp|avif|bmp);base64,[a-z0-9+/=\s]+$/i;

  function isSafeUrl(url, forImage) {
    if (url === null || url === undefined) return false;
    var s = String(url).replace(/[\u0000-\u0020\u007F]+/g, "");
    if (!s) return false;
    if (forImage && SAFE_DATA_IMAGE.test(s)) return true;
    var m = /^([a-zA-Z][a-zA-Z0-9+.\-]*):/.exec(s);
    if (!m) return true; // 相对地址、锚点、协议相对地址
    return SAFE_SCHEMES[m[1].toLowerCase()] === 1;
  }

  function isExternalUrl(url) {
    return /^(?:https?:)?\/\//i.test(String(url).trim());
  }

  function cssEscape(s) {
    if (window.CSS && typeof window.CSS.escape === "function") return window.CSS.escape(s);
    return String(s).replace(/([^\w-])/g, "\\$1");
  }

  function slugify(text) {
    var s = String(text)
      .trim()
      .toLowerCase()
      .replace(/[\u2000-\u206f\u2e00-\u2e7f"'!$%&()*+,./:;<=>?@^`{|}~\[\]\\]/g, "")
      .replace(/\s+/g, "-");
    return s || "section";
  }

  /* ============================================================
   * 轻量代码高亮（内置规则，无外部依赖）
   * ============================================================ */

  function cLike(kw, extra) {
    var def = { block: [["/*", "*/"]], line: ["//"], str: ['"', "'"], kw: kw };
    if (extra) {
      for (var k in extra) {
        if (Object.prototype.hasOwnProperty.call(extra, k)) def[k] = extra[k];
      }
    }
    return def;
  }

  function strPattern(q) {
    var es = escRe(q);
    if (q.length === 3) return es + "[\\s\\S]*?" + es;
    if (q === "`") return "`(?:\\\\[\\s\\S]|[^\\\\`])*`?";
    return es + "(?:\\\\[\\s\\S]|[^\\\\" + q + "\\n])*" + es + "?";
  }

  var JS_KW = "async await break case catch class const continue debugger default delete do else export extends finally for from function get if import in instanceof let new of return set static super switch this throw try typeof var void while with yield true false null undefined NaN Infinity";
  var TS_KW = JS_KW + " interface type enum implements declare namespace abstract readonly keyof infer is asserts as satisfies";
  var C_KW = "auto break case char const continue default do double else enum extern float for goto if inline int long register restrict return short signed sizeof static struct switch typedef union unsigned void volatile while true false NULL nullptr";
  var CPP_KW = C_KW + " alignas alignof and and_eq asm bitand bitor bool catch class compl concept constexpr const_cast co_await co_return co_yield decltype delete dynamic_cast explicit export false friend inline mutable namespace new noexcept not not_eq operator or or_eq private protected public reinterpret_cast requires static_assert static_cast template this thread_local throw true try typeid typename using virtual wchar_t xor xor_eq";
  var JAVA_KW = "abstract assert boolean break byte case catch char class const continue default do double else enum extends final finally float for goto if implements import instanceof int interface long native new package private protected public return short static strictfp super switch synchronized this throw throws transient try void volatile while true false null var record sealed permits yield";
  var GO_KW = "break case chan const continue default defer else fallthrough for func go goto if import interface map package range return select struct switch type var true false nil iota";
  var RUST_KW = "as async await break const continue crate dyn else enum extern false fn for if impl in let loop match mod move mut pub ref return self Self static struct super trait true type unsafe use where while abstract become box do final macro override priv typeof unsized virtual yield try";
  var CS_KW = "abstract as base bool break byte case catch char checked class const continue decimal default delegate do double else enum event explicit extern false finally fixed float for foreach goto if implicit in int interface internal is lock long namespace new null object operator out override params private protected public readonly ref return sbyte sealed short sizeof stackalloc static string struct switch this throw true try typeof uint ulong unchecked unsafe ushort using virtual void volatile while var async await dynamic get set value nameof";
  var KOTLIN_KW = "abstract actual annotation as break by catch class companion const constructor continue crossinline data delegate do dynamic else enum expect external false final finally for fun get if import in infix init inline inner interface internal is lateinit noinline null object open operator out override package private protected public reified return sealed set super suspend tailrec this throw true try typealias typeof val var vararg when where while";
  var SWIFT_KW = "associatedtype class deinit enum extension fileprivate func import init inout internal let open operator private protocol public static struct subscript typealias var break case continue default defer do else fallthrough for guard if in repeat return throw switch where while as Any catch false is nil rethrows super self Self throw throws true try";
  var SQL_KW = "select from where insert into values update set delete create table alter drop index view join inner left right full outer cross on group by order having limit offset union all distinct as and or not null is in between like exists case when then else end primary key foreign references default unique check constraint begin commit rollback transaction grant revoke int integer bigint smallint varchar char text date datetime timestamp boolean decimal numeric float double asc desc count sum avg min max";
  var PHP_KW = "abstract and array as break callable case catch class clone const continue declare default die do echo else elseif empty enddeclare endfor endforeach endif endswitch endwhile eval exit extends final finally fn for foreach function global goto if implements include include_once instanceof insteadof interface isset list match namespace new or print private protected public readonly require require_once return static switch throw trait try unset use var while xor yield true false null";
  var RUBY_KW = "BEGIN END alias and begin break case class def defined do else elsif end ensure false for if in module next nil not or redo rescue retry return self super then true undef unless until when while yield require require_relative attr_accessor attr_reader attr_writer";
  var KOTLIN_EXTRA = [["hl-fn", "\\b(?:fun)\\s+[A-Za-z_$][\\w$]*"], ["hl-num", "\\b\\d[\\d_]*(?:\\.\\d[\\d_]*)?\\b"]];

  var LANG_DEFS = {
    js: cLike(JS_KW, { extra: [["hl-fn", "\\b(?:function|class)\\s+[A-Za-z_$][\\w$]*"]] }),
    ts: cLike(TS_KW, { extra: [["hl-fn", "\\b(?:function|class|interface|type|enum)\\s+[A-Za-z_$][\\w$]*"]] }),
    json: { str: ['"'], kw: "true false null", extra: [["hl-attr", '"[^"\\n]*"(?=\\s*:)']] },
    html: {
      custom: [
        ["hl-com", "<!--[\\s\\S]*?-->"],
        ["hl-com", "<!DOCTYPE[^>]*>"],
        ["hl-tag", "</?[A-Za-z][\\w:-]*"],
        ["hl-attr", "[A-Za-z_:][\\w:.-]*(?=\\s*=)"],
        ["hl-str", '"[^"]*"|\'[^\']*\'']
      ]
    },
    css: {
      custom: [
        ["hl-com", "/\\*[\\s\\S]*?\\*/"],
        ["hl-str", '"(?:\\\\.|[^"\\\\])*"|\'(?:\\\\.|[^\'\\\\])*\''],
        ["hl-kw", "@[a-zA-Z-]+"],
        ["hl-attr", "[-a-zA-Z]+(?=\\s*:)"],
        ["hl-num", "#[0-9a-fA-F]{3,8}\\b|\\b\\d+(?:\\.\\d+)?(?:px|em|rem|%|vh|vw|s|ms|deg|fr|pt)?\\b"]
      ]
    },
    python: {
      line: ["#"],
      str: ['"""', "'''", '"', "'"],
      kw: "and as assert async await break class continue def del elif else except finally for from global if import in is lambda nonlocal not or pass raise return try while with yield True False None match case",
      extra: [["hl-fn", "\\b(?:def|class)\\s+[A-Za-z_]\\w*"], ["hl-lit", "@[A-Za-z_][\\w.]*"]]
    },
    bash: {
      line: ["#"],
      str: ['"', "'"],
      kw: "if then else elif fi for while until do done case esac in function select time return exit export local readonly declare typeset unset shift source alias unalias echo printf cd pwd test true false set trap wait sleep read eval exec sudo",
      extra: [["hl-lit", "\\$\\{?[A-Za-z_][A-Za-z0-9_]*\\}?|\\$[0-9@#?*!$-]"]]
    },
    go: cLike(GO_KW, { str: ['"', "'", "`"], extra: [["hl-fn", "\\b(?:func|type)\\s+[A-Za-z_]\\w*"]] }),
    rust: cLike(RUST_KW, { str: ['"'], extra: [["hl-fn", "\\b(?:fn|struct|enum|trait|impl)\\s+[A-Za-z_]\\w*"], ["hl-lit", "#!?\\[[^\\]]*\\]"]] }),
    c: cLike(C_KW, { extra: [["hl-lit", "^\\s*#\\s*\\w+"]] }),
    cpp: cLike(CPP_KW, { extra: [["hl-lit", "^\\s*#\\s*\\w+"]] }),
    java: cLike(JAVA_KW, { extra: [["hl-lit", "@[A-Za-z_]\\w*"]] }),
    csharp: cLike(CS_KW, { extra: [["hl-lit", "^\\s*#\\s*\\w+"]] }),
    kotlin: cLike(KOTLIN_KW, { str: ['"""', '"', "'"], extra: KOTLIN_EXTRA }),
    swift: cLike(SWIFT_KW, { str: ['"""', '"'], extra: [["hl-lit", "@[A-Za-z_]\\w*"]] }),
    php: cLike(PHP_KW, { str: ['"', "'"], line: ["//", "#"], extra: [["hl-lit", "\\$[A-Za-z_]\\w*"]] }),
    ruby: cLike(RUBY_KW, { line: ["#"], str: ['"', "'"], extra: [["hl-lit", "[:@$]{1,2}[A-Za-z_]\\w*"]] }),
    sql: { block: [["/*", "*/"]], line: ["--"], str: ["'", '"'], kw: SQL_KW, flags: "i" },
    yaml: {
      custom: [
        ["hl-com", "#[^\\n]*"],
        ["hl-str", '"[^"\\n]*"|\'[^\'\\n]*\''],
        ["hl-attr", "^[ \\t-]*[A-Za-z0-9_.$\\/-]+(?=\\s*:)"],
        ["hl-kw", "\\b(?:true|false|null|yes|no|on|off)\\b"],
        ["hl-num", "\\b\\d+(?:\\.\\d+)?\\b"]
      ],
      flags: "m"
    }
  };

  var LANG_ALIAS = {
    js: "js", javascript: "js", jsx: "js", mjs: "js", cjs: "js", node: "js",
    ts: "ts", typescript: "ts", tsx: "ts",
    json: "json", jsonc: "json", json5: "json",
    html: "html", htm: "html", xml: "html", svg: "html", vue: "html", xhtml: "html",
    css: "css", scss: "css", less: "css", sass: "css",
    py: "python", python: "python", python3: "python",
    sh: "bash", shell: "bash", zsh: "bash", bash: "bash", console: "bash", dockerfile: "bash", shellscript: "bash",
    go: "go", golang: "go",
    rs: "rust", rust: "rust",
    c: "c", h: "c",
    cpp: "cpp", "c++": "cpp", cc: "cpp", cxx: "cpp", hpp: "cpp",
    java: "java",
    cs: "csharp", csharp: "csharp", "c#": "csharp",
    kt: "kotlin", kts: "kotlin", kotlin: "kotlin",
    swift: "swift",
    php: "php",
    rb: "ruby", ruby: "ruby",
    sql: "sql", mysql: "sql", postgres: "sql", postgresql: "sql", sqlite: "sql",
    yaml: "yaml", yml: "yaml",
    diff: "diff", patch: "diff"
  };

  function highlightDiff(code) {
    return code.split("\n").map(function (line) {
      if (/^\+(?!\+\+)/.test(line)) return '<span class="hl-ins">' + escapeHtml(line) + "</span>";
      if (/^-(?!--)/.test(line)) return '<span class="hl-del">' + escapeHtml(line) + "</span>";
      if (/^@@/.test(line)) return '<span class="hl-hunk">' + escapeHtml(line) + "</span>";
      return escapeHtml(line);
    }).join("\n");
  }

  function highlight(code, lang) {
    if (lang === "diff") return highlightDiff(code);
    var def = LANG_DEFS[lang];
    if (!def) return escapeHtml(code);

    var rules = [];
    if (def.custom) {
      rules = def.custom.slice();
    } else {
      if (def.block && def.block.length) {
        rules.push(["hl-com", def.block.map(function (b) { return escRe(b[0]) + "[\\s\\S]*?" + escRe(b[1]); }).join("|")]);
      }
      if (def.line && def.line.length) {
        rules.push(["hl-com", def.line.map(escRe).join("|") + "[^\\n]*"]);
      }
      if (def.str && def.str.length) {
        rules.push(["hl-str", def.str.map(strPattern).join("|")]);
      }
      rules.push(["hl-num", "\\b(?:0[xX][0-9a-fA-F_]+|0[bB][01_]+|\\d[\\d_]*(?:\\.\\d[\\d_]*)?(?:[eE][+-]?\\d+)?)\\b"]);
      if (def.extra) rules = rules.concat(def.extra);
      if (def.kw) {
        rules.push(["hl-kw", "\\b(?:" + def.kw.trim().split(/\s+/).map(escRe).join("|") + ")\\b"]);
      }
    }
    if (!rules.length) return escapeHtml(code);

    var re;
    try {
      re = new RegExp(rules.map(function (r) { return "(" + r[1] + ")"; }).join("|"), "gm" + (def.flags || ""));
    } catch (e) {
      return escapeHtml(code);
    }

    var out = "";
    var last = 0;
    var m;
    while ((m = re.exec(code))) {
      if (m.index > last) out += escapeHtml(code.slice(last, m.index));
      var hit = 0;
      for (var g = 1; g <= rules.length; g++) {
        if (m[g] !== undefined) { hit = g; break; }
      }
      var cls = hit ? rules[hit - 1][0] : "";
      out += cls ? '<span class="' + cls + '">' + escapeHtml(m[0]) + "</span>" : escapeHtml(m[0]);
      last = re.lastIndex;
      if (m[0].length === 0) re.lastIndex++;
    }
    out += escapeHtml(code.slice(last));
    return out;
  }

  /* ============================================================
   * HTML 白名单净化（处理 Markdown 中的原始 HTML）
   * ============================================================ */

  var ALLOWED_TAGS = {};
  ("a abbr b blockquote br caption center code dd del details div dl dt em figcaption figure " +
    "h1 h2 h3 h4 h5 h6 hr i img ins kbd li mark ol p pre q s samp small span strong sub summary sup " +
    "table tbody td tfoot th thead tr tt u ul var wbr").split(" ").forEach(function (t) { ALLOWED_TAGS[t] = 1; });

  var DANGEROUS_TAGS = { script: 1, style: 1, iframe: 1, frame: 1, frameset: 1, object: 1, embed: 1, applet: 1, form: 1, input: 1, button: 1, select: 1, textarea: 1, option: 1, link: 1, meta: 1, base: 1, svg: 1, math: 1, audio: 1, video: 1, source: 1, track: 1, canvas: 1, template: 1, noscript: 1, title: 1, head: 1, body: 1, html: 1 }; // 去掉这些标签及其整个子树
  var ALLOWED_ATTRS = { href: 1, src: 1, alt: 1, title: 1, align: 1, colspan: 1, rowspan: 1, start: 1, open: 1, width: 1, height: 1 };

  function sanitizeAttributes(el, tag) {
    var attrs = Array.prototype.slice.call(el.attributes);
    var i, a, name, value;
    for (i = attrs.length - 1; i >= 0; i--) {
      a = attrs[i];
      name = a.name.toLowerCase();
      value = a.value;
      if (!ALLOWED_ATTRS[name]) { el.removeAttribute(a.name); continue; }
      if (name === "href") {
        if (!isSafeUrl(value, false)) { el.removeAttribute(a.name); continue; }
        if (isExternalUrl(value)) {
          el.setAttribute("target", "_blank");
          el.setAttribute("rel", "noopener noreferrer");
        }
      } else if (name === "src") {
        if (!isSafeUrl(value, tag === "img")) { el.removeAttribute(a.name); continue; }
      } else if (name === "width" || name === "height") {
        if (!/^\d{1,4}%?$/.test(String(value).trim())) el.removeAttribute(a.name);
      }
    }
    if (tag === "a") {
      // 清掉用户自带的 target / rel 后按需重建
      var href = el.getAttribute("href");
      if (href && isExternalUrl(href)) {
        el.setAttribute("target", "_blank");
        el.setAttribute("rel", "noopener noreferrer");
      } else {
        el.removeAttribute("target");
        el.removeAttribute("rel");
      }
    }
  }

  function sanitizeTree(root) {
    var node = root.firstChild;
    while (node) {
      var next = node.nextSibling;
      if (node.nodeType === 1) {
        var tag = node.tagName.toLowerCase();
        if (!ALLOWED_TAGS[tag]) {
          if (DANGEROUS_TAGS[tag]) {
            node.remove();
          } else {
            sanitizeTree(node);
            while (node.firstChild) root.insertBefore(node.firstChild, node);
            node.remove();
          }
        } else {
          sanitizeAttributes(node, tag);
          sanitizeTree(node);
        }
      } else if (node.nodeType !== 3) {
        if (node.parentNode) node.remove();
      }
      node = next;
    }
  }

  function sanitizeHtmlFragment(html) {
    try {
      var tpl = document.createElement("template");
      tpl.innerHTML = String(html);
      sanitizeTree(tpl.content);
      return tpl.innerHTML;
    } catch (e) {
      return "";
    }
  }

  // 净化单个内联 HTML 标签（开始 / 结束 / 自闭合）
  function sanitizeInlineTag(tagStr) {
    var m = /^<\s*(\/?)\s*([A-Za-z][A-Za-z0-9-]*)([\s\S]*?)(\/?)\s*>$/.exec(tagStr);
    if (!m) return "";
    var isClose = m[1] === "/";
    var name = m[2].toLowerCase();
    if (!ALLOWED_TAGS[name]) return "";
    if (isClose) return "</" + name + ">";
    var selfClose = m[4] === "/";
    var attrs;
    try {
      var tpl = document.createElement("template");
      tpl.innerHTML = "<" + name + m[3] + "></" + name + ">";
      var el = tpl.content.firstElementChild;
      if (!el) return "";
      // 若是自闭合/空元素，浏览器会把后续属性文本当成兄弟节点，先移除兄弟
      while (el.nextSibling) el.nextSibling.remove();
      sanitizeAttributes(el, name);
      attrs = "";
      var parts = [];
      for (var i = 0; i < el.attributes.length; i++) {
        var an = el.attributes[i].name.toLowerCase();
        var av = el.attributes[i].value;
        if ((an === "open" || an === "checked" || an === "disabled") && av === "") parts.push(an);
        else parts.push(an + '="' + escapeAttr(av) + '"');
      }
      if (parts.length) attrs = " " + parts.join(" ");
    } catch (e) {
      return "";
    }
    return "<" + name + attrs + (selfClose ? " /" : "") + ">";
  }

  /* ============================================================
   * Markdown 解析（CommonMark / GFM 常用子集，内置无依赖）
   * ============================================================ */

  var S = null; // 单次渲染状态：引用定义、脚注、目录、id 占用

  var HR_RE = /^ {0,3}(?:(?:\*[ \t]*){3,}|(?:-[ \t]*){3,}|(?:_[ \t]*){3,})$/;
  var ATX_RE = /^ {0,3}(#{1,6})(?:[ \t]+(.*?))?[ \t]*$/;
  var FENCE_RE = /^ {0,3}(`{3,}|~{3,})(.*)$/;
  var SETEXT_RE = /^ {0,3}(=+|-+)[ \t]*$/;
  var PUNCT_RE = /[\p{P}\p{S}]/u;
  var TEXT_RUN_RE = /[^\\`*_~\[!<\n]+/y;
  var HTML_BLOCK_TAGS = /^(?:address|article|aside|base|basefont|blockquote|body|caption|center|col|colgroup|dd|details|dialog|dir|div|dl|dt|fieldset|figcaption|figure|footer|form|frame|frameset|h1|h2|h3|h4|h5|h6|head|header|hr|html|iframe|legend|li|link|main|menu|menuitem|nav|noframes|ol|optgroup|option|p|param|pre|script|search|section|style|summary|table|tbody|td|tfoot|th|thead|title|tr|track|ul|video|audio|svg|math)$/i;

  function normalizeLabel(s) {
    return String(s).trim().replace(/\s+/g, " ").toLowerCase();
  }

  function runLength(src, i, ch) {
    var n = 0;
    while (src.charAt(i + n) === ch) n++;
    return n;
  }

  function findCodeSpanEnd(src, from, n) {
    var i = from;
    while (i < src.length) {
      var idx = src.indexOf("`", i);
      if (idx === -1) return -1;
      var len = runLength(src, idx, "`");
      if (len === n) return idx;
      i = idx + len;
    }
    return -1;
  }

  function skipWs(s, i) {
    while (i < s.length) {
      var c = s.charAt(i);
      if (c === " " || c === "\t" || c === "\n" || c === "\r") i++;
      else break;
    }
    return i;
  }

  function parseDestination(s, i) {
    var k = skipWs(s, i);
    if (s.charAt(k) === "<") {
      var start = k + 1;
      k = start;
      while (k < s.length) {
        var c = s.charAt(k);
        if (c === "\\" && k + 1 < s.length) { k += 2; continue; }
        if (c === "\n" || c === "<") return null;
        if (c === ">") return { raw: s.slice(start, k), end: k + 1 };
        k++;
      }
      return null;
    }
    var st = k;
    var depth = 0;
    while (k < s.length) {
      var ch = s.charAt(k);
      if (ch === "\\" && k + 1 < s.length) { k += 2; continue; }
      if (ch === " " || ch === "\t" || ch === "\n" || ch === "\r") break;
      if (ch === "(") { depth++; k++; continue; }
      if (ch === ")") {
        if (depth === 0) break;
        depth--;
        k++;
        continue;
      }
      k++;
    }
    if (depth !== 0) return null;
    return { raw: s.slice(st, k), end: k };
  }

  function parseTitle(s, i) {
    var k = skipWs(s, i);
    var open = s.charAt(k);
    var close = open === '"' ? '"' : open === "'" ? "'" : open === "(" ? ")" : "";
    if (!close) return null;
    var j = k + 1;
    while (j < s.length) {
      var c = s.charAt(j);
      if (c === "\\" && j + 1 < s.length) { j += 2; continue; }
      if (c === close) return { raw: s.slice(k + 1, j), end: j + 1 };
      if (open === "(" && c === "(") return null;
      if (c === "\n" && s.charAt(j + 1) === "\n") return null;
      j++;
    }
    return null;
  }

  function parseRefDefRest(rest) {
    var i = skipWs(rest, 0);
    if (i >= rest.length) return null;
    var dest = parseDestination(rest, i);
    if (!dest || !dest.raw) return null;
    i = dest.end;
    var wsStart = i;
    i = skipWs(rest, i);
    var title = "";
    if (i < rest.length) {
      if (i === wsStart) return null;
      var tt = parseTitle(rest, i);
      if (!tt) return null;
      title = tt.raw;
      i = skipWs(rest, tt.end);
      if (i < rest.length) return null;
    }
    return { href: unescapeMd(dest.raw), title: unescapeMd(title) };
  }

  // 行内链接尾部：从 '(' 开始解析 (dest "title")
  function parseInlineTail(src, openIdx) {
    var i = skipWs(src, openIdx + 1);
    if (src.charAt(i) === ")") return { href: "", title: "", end: i + 1 };
    var dest = parseDestination(src, i);
    if (!dest) return null;
    i = dest.end;
    var wsStart = i;
    i = skipWs(src, i);
    var title = "";
    if (i < src.length && src.charAt(i) !== ")") {
      if (i === wsStart) return null;
      var tt = parseTitle(src, i);
      if (!tt) return null;
      title = tt.raw;
      i = skipWs(src, tt.end);
    }
    if (src.charAt(i) !== ")") return null;
    return { href: unescapeMd(dest.raw), title: unescapeMd(title), end: i + 1 };
  }

  function extractDefinitions(lines) {
    var cleaned = lines.slice();
    var inFence = null;
    for (var i = 0; i < lines.length; i++) {
      var line = lines[i];
      var fm = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line);
      if (fm) {
        var fch = fm[1].charAt(0);
        var flen = fm[1].length;
        if (!inFence) {
          if (!(fch === "`" && fm[2].indexOf("`") !== -1)) inFence = { ch: fch, len: flen };
        } else if (fch === inFence.ch && flen >= inFence.len && /^[ \t]*$/.test(fm[2])) {
          inFence = null;
        }
        continue;
      }
      if (inFence) continue;

      // 脚注定义：[^label]: 内容（后续缩进 4 空格的行为续行）
      var fn = /^ {0,3}\[\^([^\]\s]+)\]:[ \t]*(.*)$/.exec(line);
      if (fn) {
        var flabel = fn[1];
        var content = [fn[2]];
        cleaned[i] = "";
        var j = i + 1;
        while (j < lines.length) {
          var nl = lines[j];
          if (/^[ \t]*$/.test(nl)) {
            var k = j;
            while (k < lines.length && /^[ \t]*$/.test(lines[k])) k++;
            if (k < lines.length && /^ {4}/.test(lines[k])) {
              content.push("");
              cleaned[j] = "";
              j++;
              continue;
            }
            break;
          }
          if (/^ {4}/.test(nl)) {
            content.push(nl.slice(4));
            cleaned[j] = "";
            j++;
            continue;
          }
          break;
        }
        S.footnoteDefs[flabel] = content.join("\n").replace(/[ \t]+$/gm, "");
        i = j - 1;
        continue;
      }

      // 链接引用定义：[label]: dest "title"
      var lm = /^ {0,3}\[((?:[^\]\\]|\\.)+)\]:[ \t]*(.*)$/.exec(line);
      if (lm) {
        var rlabel = normalizeLabel(lm[1]);
        if (rlabel) {
          var parsed = parseRefDefRest(lm[2]);
          if (parsed) {
            cleaned[i] = "";
            var consumed = i;
            if (!parsed.title && i + 1 < lines.length) {
              var tm = /^ {0,3}(?:"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|\((?:[^()\\]|\\.)*\))[ \t]*$/.exec(lines[i + 1]);
              if (tm) {
                parsed.title = unescapeMd(lines[i + 1].trim().slice(1, -1));
                consumed = i + 1;
                cleaned[consumed] = "";
              }
            }
            S.refs[rlabel] = { href: parsed.href, title: parsed.title || "" };
            if (consumed !== i) i = consumed;
            continue;
          }
        }
      }
    }
    return cleaned;
  }

  /* ---------- 块级辅助 ---------- */

  function isHr(line) {
    return HR_RE.test(line);
  }

  function isTableDelimiter(line) {
    if (line.indexOf("|") === -1) return false;
    return /^ {0,3}\|?[ \t]*:?-+:?[ \t]*(?:\|[ \t]*:?-+:?[ \t]*)*\|?[ \t]*$/.test(line);
  }

  function isEscapedAt(s, idx) {
    var n = 0;
    for (var i = idx - 1; i >= 0 && s.charAt(i) === "\\"; i--) n++;
    return n % 2 === 1;
  }

  function splitTableRow(line) {
    var s = line.trim();
    if (s.charAt(0) === "|") s = s.slice(1);
    if (s.charAt(s.length - 1) === "|" && !isEscapedAt(s, s.length - 1)) s = s.slice(0, -1);
    var cells = [];
    var cur = "";
    var i = 0;
    while (i < s.length) {
      var c = s.charAt(i);
      if (c === "\\" && i + 1 < s.length) { cur += c + s.charAt(i + 1); i += 2; continue; }
      if (c === "`") {
        var r = runLength(s, i, "`");
        var ce = findCodeSpanEnd(s, i + r, r);
        if (ce !== -1) { cur += s.slice(i, ce + r); i = ce + r; continue; }
        cur += s.slice(i, i + r);
        i += r;
        continue;
      }
      if (c === "|") { cells.push(cur.trim()); cur = ""; i++; continue; }
      cur += c;
      i++;
    }
    cells.push(cur.trim());
    return cells;
  }

  function parseTableAlign(cell) {
    var c = String(cell).trim();
    var l = c.charAt(0) === ":";
    var r = c.charAt(c.length - 1) === ":";
    if (l && r) return "center";
    if (r) return "right";
    if (l) return "left";
    return "";
  }

  function matchTableAt(lines, i) {
    if (i + 1 >= lines.length) return null;
    var head = lines[i];
    if (head.indexOf("|") === -1) return null;
    if (!isTableDelimiter(lines[i + 1])) return null;
    var heads = splitTableRow(head);
    var ds = splitTableRow(lines[i + 1]);
    if (!heads.length || heads.length !== ds.length) return null;
    return { count: heads.length, aligns: ds.map(parseTableAlign) };
  }

  function renderTable(headerLine, delimLine, rowLines) {
    var heads = splitTableRow(headerLine);
    var ds = splitTableRow(delimLine);
    var cols = heads.length;
    var aligns = [];
    var c;
    for (c = 0; c < cols; c++) aligns.push(c < ds.length ? parseTableAlign(ds[c]) : "");
    var html = '<div class="table-wrap"><table><thead><tr>';
    for (c = 0; c < cols; c++) {
      html += "<th" + (aligns[c] ? ' style="text-align:' + aligns[c] + '"' : "") + ">" + parseInline(heads[c]) + "</th>";
    }
    html += "</tr></thead>";
    if (rowLines.length) {
      html += "<tbody>";
      for (var r = 0; r < rowLines.length; r++) {
        var cells = splitTableRow(rowLines[r]);
        html += "<tr>";
        for (c = 0; c < cols; c++) {
          html += "<td" + (aligns[c] ? ' style="text-align:' + aligns[c] + '"' : "") + ">" + parseInline(cells[c] !== undefined ? cells[c] : "") + "</td>";
        }
        html += "</tr>";
      }
      html += "</tbody>";
    }
    html += "</table></div>";
    return html;
  }

  function matchListMarker(line) {
    var m = /^( {0,3})(?:([-+*])|(\d{1,9})([.)]))/.exec(line);
    if (!m) return null;
    var afterIdx = m[0].length;
    var rest = line.slice(afterIdx);
    if (rest.length && rest.charAt(0) !== " " && rest.charAt(0) !== "\t") return null;
    var spaces = 0;
    while (spaces < rest.length && rest.charAt(spaces) === " ") spaces++;
    var ordered = m[3] !== undefined;
    var delim = ordered ? m[4] : m[2];
    var markerLen = m[0].length - m[1].length;
    var contentIndent;
    var firstContent;
    if (spaces === 0) {
      contentIndent = m[1].length + markerLen + 1;
      firstContent = "";
    } else if (spaces <= 4) {
      contentIndent = m[1].length + markerLen + spaces;
      firstContent = rest.slice(spaces);
    } else {
      contentIndent = m[1].length + markerLen + 1;
      firstContent = rest.slice(1);
    }
    return {
      ordered: ordered,
      start: ordered ? parseInt(m[3], 10) : 1,
      delim: delim,
      indent: m[1].length,
      contentIndent: contentIndent,
      first: firstContent
    };
  }

  function matchHtmlBlockStart(line) {
    var m = /^ {0,3}<([A-Za-z][A-Za-z0-9-]*)(?=[\s/>]|$)/.exec(line);
    if (m && HTML_BLOCK_TAGS.test(m[1])) return { tag: m[1].toLowerCase(), kind: "tag" };
    if (/^ {0,3}<!--/.test(line)) return { tag: "!--", kind: "comment" };
    if (/^ {0,3}<![A-Z]/.test(line)) return { tag: "!", kind: "decl" };
    if (/^ {0,3}<\?/.test(line)) return { tag: "?", kind: "pi" };
    return null;
  }

  function parseHtmlBlockAt(lines, i) {
    var first = matchHtmlBlockStart(lines[i]);
    if (!first) return null;
    var buf = [];
    var j = i;
    var endToken;
    if (first.kind === "comment") {
      endToken = "-->";
      while (j < lines.length) {
        buf.push(lines[j]);
        if (lines[j].indexOf(endToken) !== -1) { j++; break; }
        j++;
      }
    } else if (first.kind === "decl" || first.kind === "pi") {
      endToken = first.kind === "pi" ? "?>" : ">";
      while (j < lines.length) {
        buf.push(lines[j]);
        if (lines[j].indexOf(endToken) !== -1) { j++; break; }
        j++;
      }
    } else {
      var tagRe = new RegExp("</" + first.tag + "\\s*>", "i");
      var closeLineRe = new RegExp("^ {0,3}</" + first.tag + "\\s*>", "i");
      var selfContained = first.tag === "hr" || first.tag === "br";
      while (j < lines.length && !isBlank(lines[j])) {
        var l = lines[j];
        buf.push(l);
        if (j === i) {
          if (selfContained || tagRe.test(l) || /\/>\s*$/.test(l)) { j++; break; }
        } else if (closeLineRe.test(l) && tagRe.test(l)) {
          j++;
          break;
        }
        j++;
      }
    }
    var clean = sanitizeHtmlFragment(buf.join("\n"));
    return { html: clean, next: j };
  }

  function startsNewBlock(line) {
    if (isBlank(line)) return true;
    if (ATX_RE.test(line)) return true;
    if (FENCE_RE.test(line)) return true;
    if (HR_RE.test(line)) return true;
    if (/^ {0,3}>/.test(line)) return true;
    if (matchHtmlBlockStart(line)) return true;
    var lm = matchListMarker(line);
    if (lm && !HR_RE.test(line) && (!lm.ordered || lm.start === 1)) return true;
    return false;
  }

  function codeBlockHtml(code, info) {
    var langRaw = String(info || "").trim();
    var langToken = (langRaw.split(/[ \t]+/)[0] || "").toLowerCase();
    var canonical = "";
    if (langToken) {
      if (Object.prototype.hasOwnProperty.call(LANG_ALIAS, langToken)) canonical = LANG_ALIAS[langToken];
      else if (Object.prototype.hasOwnProperty.call(LANG_DEFS, langToken)) canonical = langToken;
    }
    var label = langToken || "text";
    var body = highlight(code, canonical);
    var codeAttr = langToken ? ' class="language-' + escapeAttr(langToken) + '"' : "";
    return '<div class="code-block"><div class="code-head"><span class="code-lang">' + escapeHtml(label) +
      '</span><button type="button" class="code-copy" data-copy="1">复制代码</button></div><pre><code' + codeAttr + ">" + body + "</code></pre></div>";
  }

  function makeHeading(level, rawInline) {
    var inner = parseInline(rawInline);
    var plain = stripTags(inner).replace(/\s+/g, " ").trim();
    var base = slugify(plain);
    var id = base;
    var n = 1;
    while (S.usedIds[id]) {
      id = base + "-" + n;
      n++;
    }
    S.usedIds[id] = true;
    S.toc.push({ level: level, id: id, text: plain || "标题 " + (S.toc.length + 1) });
    var anchor = '<a class="heading-anchor" href="#' + escapeAttr(id) + '" aria-label="本节链接" title="本节链接">#</a>';
    return "<h" + level + ' id="' + escapeAttr(id) + '">' + inner + anchor + "</h" + level + ">";
  }

  function parseListAt(lines, i) {
    var first = matchListMarker(lines[i]);
    if (!first) return null;
    var n = lines.length;
    var ordered = first.ordered;
    var delim = first.delim;
    var start = first.start;
    var items = [];
    var loose = false;
    var hasTask = false;
    var stopList = false;

    while (i < n) {
      var line = lines[i];
      if (isHr(line)) break;
      var mk = matchListMarker(line);
      if (!mk || mk.ordered !== ordered || mk.delim !== delim) break;

      var contentIndent = mk.contentIndent;
      var itemLines = [];
      var task = null;
      var firstText = mk.first;
      var tm = /^\[([ xX])\](?:[ \t]+|$)/.exec(firstText);
      if (tm) {
        task = tm[1] !== " ";
        firstText = firstText.slice(tm[0].length);
        hasTask = true;
      }
      itemLines.push(firstText);
      i++;

      while (i < n) {
        var l = lines[i];
        if (isBlank(l)) {
          var k = i;
          while (k < n && isBlank(lines[k])) k++;
          if (k >= n) { i = k; stopList = true; break; }
          var nxt = lines[k];
          if (leadingSpaces(nxt) >= contentIndent) {
            itemLines.push("");
            loose = true;
            i = k;
            continue;
          }
          var nmk = matchListMarker(nxt);
          if (nmk && nmk.ordered === ordered && nmk.delim === delim && nmk.indent <= mk.indent) {
            loose = true;
            i = k;
            break;
          }
          i = k;
          stopList = true;
          break;
        }
        var lIndent = leadingSpaces(l);
        var lmk = matchListMarker(l);
        if (lmk && lmk.indent <= mk.indent) break;
        if (lIndent >= contentIndent) {
          itemLines.push(l.slice(contentIndent));
          i++;
          continue;
        }
        if (lmk) {
          // 缩进不足的嵌套列表：宽容并入当前项
          itemLines.push(l);
          i++;
          continue;
        }
        var prevLine = itemLines[itemLines.length - 1];
        if (prevLine !== undefined && !isBlank(prevLine) && !startsNewBlock(l) && !isTableDelimiter(l)) {
          itemLines.push(l.replace(/^ {1,3}/, ""));
          i++;
          continue;
        }
        stopList = true;
        break;
      }

      while (itemLines.length && isBlank(itemLines[itemLines.length - 1])) itemLines.pop();
      items.push({ html: parseBlocks(itemLines).trim(), task: task });
      if (stopList) break;
    }

    var tag = ordered ? "ol" : "ul";
    var attrs = "";
    if (ordered && start !== 1) attrs += ' start="' + start + '"';
    if (hasTask) attrs += ' class="task-list"';
    var html = "<" + tag + attrs + ">";
    for (var q = 0; q < items.length; q++) {
      var it = items[q];
      var ih = it.html;
      if (!loose) ih = ih.replace(/^<p>([\s\S]*?)<\/p>/, "$1");
      if (it.task !== null) {
        var box = '<input class="task-checkbox" type="checkbox" disabled' + (it.task ? " checked" : "") + ">";
        if (/^<p>/.test(ih)) ih = ih.replace(/^<p>/, "<p>" + box + " ");
        else ih = box + " " + ih;
        html += '<li class="task-item">' + ih + "</li>";
      } else {
        html += "<li>" + ih + "</li>";
      }
    }
    html += "</" + tag + ">";
    return { html: html, next: i };
  }

  // <details> 常用来折叠 Markdown 片段：允许内部包含空行与 Markdown，并保留 <summary>
  function parseDetailsBlock(lines, i) {
    var openMatch = /^( {0,3}<details(?:\s[^>]*)?>)(.*)$/i.exec(lines[i]);
    if (!openMatch) return null;
    var openTag = sanitizeInlineTag(openMatch[1].trim());
    if (!openTag || /\/>$/.test(openTag)) return null;

    var inner = [];
    if (openMatch[2] && openMatch[2].trim()) inner.push(openMatch[2].trim());
    var depth = 1;
    var j = i + 1;
    while (j < lines.length && depth > 0) {
      var l = lines[j];
      // 逐标签扫描当前行的 <details> / </details> 嵌套深度
      var re = /<details(?:\s|>)|\<\/details\s*>/gi;
      var m;
      var d = depth;
      var closeIdx = -1;
      while ((m = re.exec(l))) {
        if (m[0].charAt(1) === "/") {
          d--;
          if (d === 0) { closeIdx = m.index; break; }
        } else {
          d++;
        }
      }
      if (closeIdx !== -1) {
        var before = l.slice(0, closeIdx);
        if (before.trim()) inner.push(before);
        depth = 0;
        break;
      }
      depth = d;
      inner.push(l);
      j++;
    }

    while (inner.length && isBlank(inner[0])) inner.shift();

    var summaryHtml = "";
    if (inner.length && /^ {0,3}<summary(?:\s[^>]*)?>/i.test(inner[0])) {
      var sumLines = [];
      var k = 0;
      while (k < inner.length) {
        sumLines.push(inner[k]);
        if (/<\/summary\s*>/i.test(inner[k])) { k++; break; }
        k++;
      }
      summaryHtml = sanitizeHtmlFragment(sumLines.join("\n"));
      inner = inner.slice(k);
    }

    var bodyHtml = parseBlocks(inner);
    return {
      html: openTag + summaryHtml + bodyHtml + "</details>",
      next: j < lines.length ? j + 1 : j
    };
  }

  function parseBlocks(lines) {
    var out = [];
    var i = 0;
    var n = lines.length;
    while (i < n) {
      var line = lines[i];
      if (isBlank(line)) { i++; continue; }
      var m;

      // 围栏代码块
      if ((m = FENCE_RE.exec(line))) {
        var fence = m[1];
        var fch = fence.charAt(0);
        var flen = fence.length;
        var info = m[2];
        if (!(fch === "`" && info.indexOf("`") !== -1)) {
          var indent = leadingSpaces(line);
          var codeLines = [];
          var fj = i + 1;
          var closeRe = new RegExp("^ {0,3}" + (fch === "`" ? "`" : "~") + "{" + flen + ",}[ \\t]*$");
          while (fj < n && !closeRe.test(lines[fj])) {
            var cl = lines[fj];
            codeLines.push(cl.slice(Math.min(indent, leadingSpaces(cl))));
            fj++;
          }
          if (fj < n) fj++;
          out.push(codeBlockHtml(codeLines.join("\n"), info));
          i = fj;
          continue;
        }
      }

      // ATX 标题
      if ((m = ATX_RE.exec(line))) {
        var hc = m[2] || "";
        hc = hc.replace(/[ \t]+#+[ \t]*$/, "").replace(/^[ \t]*#+[ \t]*$/, "").trim();
        out.push(makeHeading(m[1].length, hc));
        i++;
        continue;
      }

      // 分隔线
      if (HR_RE.test(line)) { out.push("<hr>"); i++; continue; }

      // 引用 / 提示块
      if (/^ {0,3}>/.test(line)) {
        var bqLines = [];
        var qj = i;
        while (qj < n) {
          var ql = lines[qj];
          if (/^ {0,3}>/.test(ql)) {
            bqLines.push(ql.replace(/^ {0,3}> ?/, ""));
            qj++;
            continue;
          }
          if (!isBlank(ql) && bqLines.length && !isBlank(bqLines[bqLines.length - 1]) && !startsNewBlock(ql)) {
            bqLines.push(ql);
            qj++;
            continue;
          }
          break;
        }
        var am = /^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\][ \t]*$/i.exec(bqLines[0] || "");
        if (am) {
          var at = am[1].toLowerCase();
          var alertNames = { note: "注意", tip: "提示", important: "重要", warning: "警告", caution: "当心" };
          out.push('<div class="md-alert md-alert-' + at + '" role="note"><div class="md-alert-title">' + alertNames[at] + "</div>" + parseBlocks(bqLines.slice(1)) + "</div>");
        } else {
          out.push("<blockquote>" + parseBlocks(bqLines) + "</blockquote>");
        }
        i = qj;
        continue;
      }

      // 折叠块 <details>（内部按 Markdown 解析）
      if (/^ {0,3}<details(?:\s|>)/i.test(line)) {
        var det = parseDetailsBlock(lines, i);
        if (det) {
          out.push(det.html);
          i = det.next;
          continue;
        }
      }

      // HTML 块
      if (matchHtmlBlockStart(line)) {
        var hb = parseHtmlBlockAt(lines, i);
        if (hb) {
          if (hb.html) out.push(hb.html);
          i = hb.next;
          continue;
        }
      }

      // GFM 表格
      if (matchTableAt(lines, i)) {
        var tRows = [];
        var tj = i + 2;
        while (tj < n && !isBlank(lines[tj]) && lines[tj].indexOf("|") !== -1 && !startsNewBlock(lines[tj])) {
          tRows.push(lines[tj]);
          tj++;
        }
        out.push(renderTable(lines[i], lines[i + 1], tRows));
        i = tj;
        continue;
      }

      // 列表
      if (!isHr(line) && matchListMarker(line)) {
        var listRes = parseListAt(lines, i);
        if (listRes) {
          out.push(listRes.html);
          i = listRes.next;
          continue;
        }
      }

      // 缩进代码块
      if (leadingSpaces(line) >= 4) {
        var icLines = [];
        var ij = i;
        while (ij < n) {
          if (isBlank(lines[ij])) { icLines.push(""); ij++; continue; }
          if (leadingSpaces(lines[ij]) >= 4) { icLines.push(lines[ij].slice(4)); ij++; continue; }
          break;
        }
        while (icLines.length && isBlank(icLines[icLines.length - 1])) icLines.pop();
        out.push(codeBlockHtml(icLines.join("\n"), ""));
        i = ij;
        continue;
      }

      // 段落 / Setext 标题
      var para = [];
      var setext = 0;
      while (i < n && !isBlank(lines[i])) {
        var pl = lines[i];
        if (para.length === 1) {
          var sm = SETEXT_RE.exec(pl);
          if (sm) {
            setext = sm[1].charAt(0) === "=" ? 1 : 2;
            i++;
            break;
          }
        }
        if (para.length > 0 && startsNewBlock(pl)) break;
        para.push(pl);
        i++;
      }
      if (!para.length) { i++; continue; }
      if (setext) out.push(makeHeading(setext, para.join("\n").trim()));
      else out.push("<p>" + parseInline(para.join("\n")) + "</p>");
    }
    return out.join("\n");
  }

  /* ---------- 行内解析 ---------- */

  function findClosingBracket(src, start) {
    var depth = 1;
    var i = start;
    while (i < src.length) {
      var c = src.charAt(i);
      if (c === "\\") { i += 2; continue; }
      if (c === "`") {
        var n = runLength(src, i, "`");
        var close = findCodeSpanEnd(src, i + n, n);
        if (close !== -1) { i = close + n; continue; }
        i += n;
        continue;
      }
      if (c === "<") {
        var tm = /^<\/?[A-Za-z][A-Za-z0-9-]*(?:\s+(?:"[^"]*"|'[^']*'|[^'"<>])*)?\/?>/.exec(src.slice(i));
        if (tm) { i += tm[0].length; continue; }
      }
      if (c === "[") { depth++; i++; continue; }
      if (c === "]") {
        depth--;
        if (depth === 0) return i;
        i++;
        continue;
      }
      i++;
    }
    return -1;
  }

  function findLabelClose(src, start) {
    var i = start;
    while (i < src.length) {
      var c = src.charAt(i);
      if (c === "\\") { i += 2; continue; }
      if (c === "[") return -1;
      if (c === "]") return i;
      i++;
    }
    return -1;
  }

  function countChar(s, ch) {
    var n = 0;
    for (var i = 0; i < s.length; i++) if (s.charAt(i) === ch) n++;
    return n;
  }

  function trimBareUrl(url) {
    var end = url.length;
    while (end > 0) {
      var ch = url.charAt(end - 1);
      if (!/[.,;:!?'"”’)\]}>。，；：！？）】》、]/.test(ch)) break;
      var head = url.slice(0, end);
      if (ch === ")" && countChar(head, "(") >= countChar(head, ")")) break;
      if (ch === "]" && countChar(head, "[") >= countChar(head, "]")) break;
      if (ch === "}" && countChar(head, "{") >= countChar(head, "}")) break;
      end--;
    }
    return url.slice(0, end);
  }

  function pushText(tokens, s) {
    if (!s) return;
    var last = tokens[tokens.length - 1];
    if (last && last.type === "text") last.text += s;
    else tokens.push({ type: "text", text: s });
  }

  function pushTextChunk(tokens, chunk, inLink, srcBefore) {
    if (inLink || !/https?:\/\/|www\./i.test(chunk)) {
      pushText(tokens, chunk);
      return;
    }
    var re = /(?:https?:\/\/|www\.)[^\s<>"'\x60]+/gi;
    var last = 0;
    var m;
    while ((m = re.exec(chunk))) {
      var start = m.index;
      var before = start > 0 ? chunk.charAt(start - 1) : srcBefore;
      if (before && /[A-Za-z0-9_/@.:-]/.test(before)) continue;
      var url = trimBareUrl(m[0]);
      if (!url || !/^(?:https?:\/\/[^\s/]+|www\.[^\s/]+)/i.test(url)) continue;
      if (start > last) pushText(tokens, chunk.slice(last, start));
      var href = /^www\./i.test(url) ? "http://" + url : url;
      href = decodeEntities(href);
      if (isSafeUrl(href, false)) {
        tokens.push({
          type: "html",
          html: '<a href="' + escapeAttr(href) + '" target="_blank" rel="noopener noreferrer">' + escapeHtml(decodeEntities(url)) + "</a>"
        });
      } else {
        pushText(tokens, url);
      }
      last = start + url.length;
      re.lastIndex = last;
    }
    if (last < chunk.length) pushText(tokens, chunk.slice(last));
  }

  function serializeTokens(tokens) {
    var out = "";
    for (var i = 0; i < tokens.length; i++) {
      var t = tokens[i];
      if (t.type === "html") {
        out += t.html;
      } else if (t.type === "text") {
        out += escapeText(t.text);
      } else if (t.type === "delim") {
        if (t.len > 0) out += escapeText(new Array(t.len + 1).join(t.ch));
      }
    }
    return out;
  }

  function processEmphasis(tokens) {
    var i = 0;
    while (i < tokens.length) {
      var closer = tokens[i];
      if (!closer || closer.type !== "delim" || !closer.canClose || closer.len <= 0) {
        i++;
        continue;
      }
      var j = i - 1;
      var opener = null;
      while (j >= 0) {
        var t = tokens[j];
        if (t && t.type === "delim" && t.ch === closer.ch && t.canOpen && t.len > 0) {
          if (closer.ch === "~") {
            if (t.len >= 2 && closer.len >= 2) { opener = t; break; }
          } else if (t.canClose || closer.canOpen) {
            var odd = ((t.origLen + closer.origLen) % 3 === 0) &&
              (t.origLen % 3 !== 0 || closer.origLen % 3 !== 0);
            if (!odd) { opener = t; break; }
          } else {
            opener = t;
            break;
          }
        }
        j--;
      }
      if (!opener) {
        i++;
        continue;
      }
      var use;
      var openTag;
      var closeTag;
      if (closer.ch === "~") {
        use = 2;
        openTag = "<del>";
        closeTag = "</del>";
      } else if (opener.len >= 2 && closer.len >= 2) {
        use = 2;
        openTag = "<strong>";
        closeTag = "</strong>";
      } else {
        use = 1;
        openTag = "<em>";
        closeTag = "</em>";
      }
      var inner = serializeTokens(tokens.slice(j + 1, i));
      var wrapped = { type: "html", html: openTag + inner + closeTag };
      tokens.splice(j + 1, i - j - 1, wrapped);
      // 现在：opener 在 j，wrapped 在 j+1，closer 在 j+2
      opener.len -= use;
      closer.len -= use;
      if (closer.len <= 0) tokens.splice(j + 2, 1);
      if (opener.len <= 0) {
        tokens.splice(j, 1);
        i = j + 1;
      } else {
        i = j + 2;
      }
    }
  }

  function parseFootnoteRef(tokens, src, i) {
    if (src.charAt(i) !== "[" || src.charAt(i + 1) !== "^") return 0;
    var m = /^\[\^([^\]\s]+)\]/.exec(src.slice(i));
    if (!m) return 0;
    var label = m[1];
    if (!Object.prototype.hasOwnProperty.call(S.footnoteDefs, label)) return 0;
    var st = S.footnotes[label];
    if (!st) {
      st = { num: S.footnoteOrder.length + 1, count: 0 };
      S.footnotes[label] = st;
      S.footnoteOrder.push(label);
    }
    st.count++;
    var refId = "fnref-" + st.num + (st.count > 1 ? "-" + st.count : "");
    tokens.push({
      type: "html",
      html: '<sup class="footnote-ref"><a href="#fn-' + st.num + '" id="' + refId + '">' + st.num + "</a></sup>"
    });
    return m[0].length;
  }

  function parseInline(src, opts) {
    opts = opts || {};
    var tokens = [];
    var i = 0;
    var len = src.length;

    while (i < len) {
      var ch = src.charAt(i);

      // 反斜杠转义
      if (ch === "\\") {
        var nxt = src.charAt(i + 1);
        if (nxt === "\n") {
          tokens.push({ type: "html", html: "<br>\n" });
          i += 2;
          continue;
        }
        if (nxt && /[!"#$%&'()*+,\-./:;<=>?@[\\\]^_`{|}~]/.test(nxt)) {
          pushText(tokens, nxt);
          i += 2;
          continue;
        }
        pushText(tokens, "\\");
        i++;
        continue;
      }

      // 行内代码
      if (ch === "`") {
        var run = runLength(src, i, "`");
        var endIdx = findCodeSpanEnd(src, i + run, run);
        if (endIdx !== -1) {
          var code = src.slice(i + run, endIdx).replace(/\n/g, " ");
          if (code.length >= 2 && code.charAt(0) === " " && code.charAt(code.length - 1) === " " && /[^ ]/.test(code)) {
            code = code.slice(1, -1);
          }
          tokens.push({ type: "html", html: "<code>" + escapeHtml(code) + "</code>" });
          i = endIdx + run;
        } else {
          pushText(tokens, src.slice(i, i + run));
          i += run;
        }
        continue;
      }

      // 换行：两空格以上为硬换行，其余为软换行
      if (ch === "\n") {
        var lastTok = tokens[tokens.length - 1];
        if (lastTok && lastTok.type === "text") {
          var sp = / +$/.exec(lastTok.text);
          if (sp && sp[0].length >= 2) {
            lastTok.text = lastTok.text.slice(0, lastTok.text.length - sp[0].length);
            tokens.push({ type: "html", html: "<br>\n" });
            i++;
            continue;
          }
        }
        pushText(tokens, "\n");
        i++;
        continue;
      }

      // 尖括号：注释 / 自动链接 / 行内原始 HTML
      if (ch === "<") {
        var rest = src.slice(i);
        var comp = /^<!--[\s\S]*?-->/.exec(rest);
        if (comp) { i += comp[0].length; continue; }

        var auto = /^<([A-Za-z][A-Za-z0-9+.\-]{1,31}:[^\s<>]*)>/.exec(rest);
        if (auto) {
          var aHref = auto[1];
          if (isSafeUrl(aHref, false)) {
            tokens.push({
              type: "html",
              html: '<a href="' + escapeAttr(aHref) + '"' + (isExternalUrl(aHref) ? ' target="_blank" rel="noopener noreferrer"' : "") + ">" + escapeHtml(aHref) + "</a>"
            });
          } else {
            pushText(tokens, auto[0]);
          }
          i += auto[0].length;
          continue;
        }

        var mail = /^<([A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)*)>/.exec(rest);
        if (mail) {
          tokens.push({ type: "html", html: '<a href="mailto:' + escapeAttr(mail[1]) + '">' + escapeHtml(mail[1]) + "</a>" });
          i += mail[0].length;
          continue;
        }

        var rawTag = /^<\/?[A-Za-z][A-Za-z0-9-]*(?:\s+(?:"[^"]*"|'[^']*'|[^'"<>])*)?\/?>/.exec(rest);
        if (rawTag) {
          var cleanedTag = sanitizeInlineTag(rawTag[0]);
          if (cleanedTag) tokens.push({ type: "html", html: cleanedTag });
          i += rawTag[0].length;
          continue;
        }

        pushText(tokens, "<");
        i++;
        continue;
      }

      // 脚注引用 [^label]
      if (ch === "[" && !opts.inLink) {
        var fnLen = parseFootnoteRef(tokens, src, i);
        if (fnLen) { i += fnLen; continue; }
      }

      // 图片 / 链接
      if (ch === "[" || (ch === "!" && src.charAt(i + 1) === "[")) {
        var isImage = ch === "!";
        var bracketStart = isImage ? i + 1 : i;
        var close = findClosingBracket(src, bracketStart + 1);
        if (close === -1) {
          pushText(tokens, isImage ? "![" : "[");
          i = isImage ? i + 2 : i + 1;
          continue;
        }
        var inner = src.slice(bracketStart + 1, close);
        var after = close + 1;
        var dest = null;
        var endPos = after;

        if (src.charAt(after) === "(") {
          dest = parseInlineTail(src, after);
          if (dest) endPos = dest.end;
        }
        if (!dest && src.charAt(after) === "[") {
          var labelClose = findLabelClose(src, after + 1);
          if (labelClose !== -1) {
            var refRaw = src.slice(after + 1, labelClose);
            var refKey = normalizeLabel(refRaw === "" ? inner : refRaw);
            if (refKey && Object.prototype.hasOwnProperty.call(S.refs, refKey)) {
              dest = { href: S.refs[refKey].href, title: S.refs[refKey].title, end: labelClose + 1 };
              endPos = labelClose + 1;
            }
          }
        }
        if (!dest && src.charAt(after) !== "(" && src.charAt(after) !== "[") {
          var refKey2 = normalizeLabel(inner);
          if (refKey2 && Object.prototype.hasOwnProperty.call(S.refs, refKey2)) {
            dest = { href: S.refs[refKey2].href, title: S.refs[refKey2].title, end: after };
            endPos = after;
          }
        }

        if (dest) {
          if (isImage) {
            if (dest.href && isSafeUrl(dest.href, true)) {
              var altText = stripTags(parseInline(inner, { inLink: true })).trim();
              var imgTitle = dest.title ? ' title="' + escapeAttr(decodeEntities(dest.title)) + '"' : "";
              tokens.push({
                type: "html",
                html: '<img src="' + escapeAttr(dest.href) + '" alt="' + escapeAttr(altText) + '"' + imgTitle + ' loading="lazy" decoding="async">'
              });
            } else {
              pushText(tokens, inner);
            }
            i = endPos;
            continue;
          }
          if (!opts.inLink) {
            if (dest.href && isSafeUrl(dest.href, false)) {
              var titleAttr = dest.title ? ' title="' + escapeAttr(decodeEntities(dest.title)) + '"' : "";
              var extAttr = isExternalUrl(dest.href) ? ' target="_blank" rel="noopener noreferrer"' : "";
              tokens.push({
                type: "html",
                html: '<a href="' + escapeAttr(dest.href) + '"' + titleAttr + extAttr + ">" + parseInline(inner, { inLink: true }) + "</a>"
              });
              i = endPos;
              continue;
            }
          }
        }

        // 未解析成链接：按字面处理起始符，后续内容继续扫描
        if (isImage) {
          pushText(tokens, "![");
          i += 2;
        } else {
          pushText(tokens, "[");
          i += 1;
        }
        continue;
      }

      // 强调 / 删除线分隔符
      if (ch === "*" || ch === "_" || ch === "~") {
        var dlen = runLength(src, i, ch);
        if (ch === "~" && dlen !== 2) {
          pushText(tokens, src.slice(i, i + dlen));
          i += dlen;
          continue;
        }
        var prevCh = i > 0 ? src.charAt(i - 1) : "\n";
        var nextCh = i + dlen < len ? src.charAt(i + dlen) : "\n";
        var prevWs = /\s/.test(prevCh);
        var nextWs = /\s/.test(nextCh);
        var prevPunct = PUNCT_RE.test(prevCh);
        var nextPunct = PUNCT_RE.test(nextCh);
        var leftFlanking = !nextWs && (!nextPunct || prevWs || prevPunct);
        var rightFlanking = !prevWs && (!prevPunct || nextWs || nextPunct);
        var canOpen;
        var canClose;
        if (ch === "_") {
          canOpen = leftFlanking && (!rightFlanking || prevPunct);
          canClose = rightFlanking && (!leftFlanking || nextPunct);
        } else {
          canOpen = leftFlanking;
          canClose = rightFlanking;
        }
        tokens.push({ type: "delim", ch: ch, len: dlen, origLen: dlen, canOpen: canOpen, canClose: canClose });
        i += dlen;
        continue;
      }

      // 普通文本段（顺带做裸 URL 自动链接）
      TEXT_RUN_RE.lastIndex = i;
      var mRun = TEXT_RUN_RE.exec(src);
      if (mRun && mRun.index === i && mRun[0].length) {
        var chunk = mRun[0];
        pushTextChunk(tokens, chunk, !!opts.inLink, i > 0 ? src.charAt(i - 1) : "\n");
        i += chunk.length;
        continue;
      }

      // 兜底：单字符（如落单的 !）
      pushText(tokens, ch);
      i++;
    }

    processEmphasis(tokens);
    return serializeTokens(tokens);
  }

  function renderDocument(src) {
    S = {
      refs: Object.create(null),
      footnoteDefs: Object.create(null),
      footnotes: Object.create(null),
      footnoteOrder: [],
      toc: [],
      usedIds: Object.create(null)
    };
    var normalized = String(src === null || src === undefined ? "" : src)
      .replace(/^\uFEFF/, "")
      .replace(/\r\n?/g, "\n");
    var lines = extractDefinitions(normalized.split("\n").map(expandTabs));
    var html = parseBlocks(lines);

    if (S.footnoteOrder.length) {
      var fns = [];
      for (var n = 0; n < S.footnoteOrder.length; n++) {
        var label = S.footnoteOrder[n];
        var num = n + 1;
        var content = parseBlocks(String(S.footnoteDefs[label] || "").split("\n"));
        var back = '<a href="#fnref-' + num + '" class="footnote-backref" aria-label="返回引用处">↩</a>';
        if (/<\/p>\s*$/.test(content)) content = content.replace(/<\/p>\s*$/, " " + back + "</p>");
        else content += back;
        fns.push('<li id="fn-' + num + '">' + content + "</li>");
      }
      html += '<section class="footnotes"><hr><ol>' + fns.join("") + "</ol></section>";
    }

    var result = { html: html, toc: S.toc.slice() };
    S = null;
    return result;
  }

  /* ============================================================
   * 样式（Shadow DOM 内隔离，浅色 / 深色双主题）
   * ============================================================ */

  var APP_CSS = `
:host { all: initial; display: block; }
*, *::before, *::after { box-sizing: border-box; }
[hidden] { display: none !important; }

.app {
  --bg: #ffffff;
  --bg-soft: #f6f8fa;
  --bg-code: #f6f8fa;
  --bg-head: #eef2f5;
  --text: #1f2328;
  --text-soft: #59636e;
  --text-faint: #818b98;
  --border: #d1d9e0;
  --border-soft: #e4e9ee;
  --accent: #0969da;
  --accent-soft: rgba(9, 105, 218, 0.09);
  --quote-bar: #c9d1d9;
  --stripe: #f6f8fa;
  --mark: #fff8c5;
  --toolbar-bg: rgba(255, 255, 255, 0.86);
  --tab-bg: #0969da;
  --toc-bg: #fbfcfd;
  --scrim: rgba(15, 23, 42, 0.42);
  --sel: rgba(9, 105, 218, 0.2);
  --shadow: 0 1px 2px rgba(31, 35, 40, 0.06), 0 6px 20px rgba(31, 35, 40, 0.08);
  --hl-kw: #cf222e;
  --hl-str: #0a3069;
  --hl-num: #0550ae;
  --hl-com: #6e7781;
  --hl-fn: #8250df;
  --hl-tag: #116329;
  --hl-attr: #0550ae;
  --hl-lit: #953800;
  position: relative;
  min-height: 100vh;
  background: var(--bg);
  color: var(--text);
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans SC", "Helvetica Neue", Arial, sans-serif;
  font-size: 16px;
  line-height: 1.75;
  -webkit-font-smoothing: antialiased;
  text-rendering: optimizeLegibility;
}

.app[data-theme="dark"] {
  --bg: #0d1117;
  --bg-soft: #161b22;
  --bg-code: #151b23;
  --bg-head: #1c232c;
  --text: #e6edf3;
  --text-soft: #9aa4af;
  --text-faint: #6e7681;
  --border: #3d444d;
  --border-soft: #262d36;
  --accent: #4493f8;
  --accent-soft: rgba(68, 147, 248, 0.14);
  --quote-bar: #3d444d;
  --stripe: #131920;
  --mark: #5a4a00;
  --toolbar-bg: rgba(13, 17, 23, 0.86);
  --tab-bg: #1f6feb;
  --toc-bg: #0f141b;
  --scrim: rgba(0, 0, 0, 0.56);
  --sel: rgba(68, 147, 248, 0.32);
  --shadow: 0 1px 2px rgba(0, 0, 0, 0.4), 0 8px 24px rgba(0, 0, 0, 0.45);
  --hl-kw: #ff7b72;
  --hl-str: #a5d6ff;
  --hl-num: #79c0ff;
  --hl-com: #8b949e;
  --hl-fn: #d2a8ff;
  --hl-tag: #7ee787;
  --hl-attr: #79c0ff;
  --hl-lit: #ffa657;
  color-scheme: dark;
}

.app ::selection { background: var(--sel); }
.app button { font-family: inherit; }
.app :focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }

/* ---------- 滚动进度 ---------- */
.progress {
  position: fixed; top: 0; left: 0; right: 0; height: 2px; z-index: 90;
  pointer-events: none;
}
.progress-bar {
  height: 100%; width: 100%; background: var(--accent);
  transform: scaleX(0); transform-origin: 0 50%;
}

/* ---------- 顶栏 ---------- */
.toolbar {
  position: fixed; top: 0; left: 0; right: 0; height: 48px; z-index: 70;
  display: flex; align-items: center; gap: 6px; padding: 0 10px;
  background: var(--toolbar-bg);
  -webkit-backdrop-filter: blur(12px) saturate(1.4);
  backdrop-filter: blur(12px) saturate(1.4);
  border-bottom: 1px solid var(--border-soft);
}
.icon-btn {
  flex: none; display: inline-flex; align-items: center; justify-content: center;
  width: 34px; height: 34px; padding: 0; border: none; border-radius: 8px;
  background: transparent; color: var(--text-soft); cursor: pointer;
  transition: background 0.15s ease, color 0.15s ease;
}
.icon-btn:hover { background: var(--bg-soft); color: var(--text); }
.icon-btn svg { display: block; }
.doc-name {
  flex: 0 1 auto; min-width: 0; padding: 0 4px;
  font-size: 13.5px; font-weight: 600; color: var(--text);
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
.spacer { flex: 1 1 auto; }
.pill-btn {
  flex: none; height: 30px; padding: 0 11px;
  border: 1px solid var(--border); border-radius: 999px;
  background: transparent; color: var(--text-soft);
  font-size: 12.5px; line-height: 1; white-space: nowrap; cursor: pointer;
  transition: background 0.15s ease, color 0.15s ease, border-color 0.15s ease;
}
.pill-btn:hover { background: var(--bg-soft); color: var(--text); }
.pill-btn[aria-pressed="true"] {
  background: var(--accent-soft); color: var(--accent); border-color: transparent;
}
.icon-btn .icon-sun { display: none; }
.app[data-theme="dark"] .icon-btn .icon-sun { display: block; }
.app[data-theme="dark"] .icon-btn .icon-moon { display: none; }

/* ---------- 目录 ---------- */
.toc {
  position: fixed; top: 48px; left: 0; bottom: 0; width: 280px; z-index: 40;
  display: flex; flex-direction: column;
  background: var(--toc-bg); border-right: 1px solid var(--border-soft);
  transform: translateX(-100%); visibility: hidden;
  transition: transform 0.24s cubic-bezier(0.2, 0.7, 0.2, 1), visibility 0s linear 0.24s;
}
.toc-open .toc {
  transform: none; visibility: visible;
  transition: transform 0.24s cubic-bezier(0.2, 0.7, 0.2, 1), visibility 0s;
}
.side-head {
  flex: none; display: flex; align-items: center; gap: 8px;
  padding: 12px 12px 8px;
}
.side-tabs {
  display: inline-flex; gap: 2px; padding: 3px;
  background: var(--bg-soft); border-radius: 10px;
}
.side-tab {
  display: inline-flex; align-items: center; gap: 5px;
  height: 29px; padding: 0 10px; border: none; border-radius: 8px;
  background: transparent; color: var(--text-soft);
  font-family: inherit; font-size: 13px; font-weight: 500; line-height: 1;
  white-space: nowrap; cursor: pointer;
  transition: background 0.15s ease, color 0.15s ease;
}
.side-tab:hover { color: var(--text); }
.side-tab[aria-selected="true"] { background: var(--tab-bg); color: #fff; font-weight: 600; }
.side-tab svg { width: 15px; height: 15px; flex: none; }
.side-count {
  display: inline-flex; align-items: center; justify-content: center;
  min-width: 17px; height: 16px; padding: 0 5px; border-radius: 999px;
  background: rgba(127, 127, 127, 0.16); color: var(--text-soft);
  font-size: 10.5px; font-weight: 600; line-height: 1;
}
.side-tab[aria-selected="true"] .side-count { background: rgba(255, 255, 255, 0.24); color: #fff; }
.side-body { flex: 1 1 auto; min-height: 0; display: flex; flex-direction: column; }
.side-panel { flex: 1 1 auto; min-height: 0; display: flex; flex-direction: column; }
.side-empty {
  flex: 1 1 auto; display: flex; align-items: center; justify-content: center;
  padding: 28px 22px; color: var(--text-faint); font-size: 12.5px; line-height: 1.7; text-align: center;
}
.toc-nav {
  flex: 1 1 auto; position: relative; overflow-y: auto;
  padding: 4px 10px 32px; overscroll-behavior: contain;
}
.toc-link {
  display: block; margin: 1px 0; padding: 5px 10px;
  border-radius: 6px; border-left: 2px solid transparent;
  color: var(--text-soft); font-size: 13.5px; line-height: 1.5;
  text-decoration: none; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
  transition: background 0.12s ease, color 0.12s ease;
}
.toc-link:hover { background: var(--bg-soft); color: var(--text); }
.toc-link.active { background: var(--accent-soft); color: var(--accent); font-weight: 600; }

/* ---------- 文件树面板 ---------- */
.file-bar { flex: none; display: flex; align-items: center; gap: 6px; padding: 2px 10px 8px; }
.file-search {
  flex: 1 1 auto; min-width: 0; height: 30px; padding: 0 10px;
  border: 1px solid var(--border-soft); border-radius: 8px;
  background: var(--bg); color: var(--text);
  font-family: inherit; font-size: 12.5px; line-height: 1; outline: none;
  -webkit-appearance: none; appearance: none;
  transition: border-color 0.15s ease, box-shadow 0.15s ease;
}
.file-search::placeholder { color: var(--text-faint); }
.file-search:focus { border-color: var(--accent); box-shadow: 0 0 0 2px var(--accent-soft); }
.file-search:disabled { opacity: 0.55; }
.side-icon-btn {
  flex: none; display: inline-flex; align-items: center; justify-content: center;
  width: 30px; height: 30px; padding: 0; border: none; border-radius: 8px;
  background: transparent; color: var(--text-soft); cursor: pointer;
  transition: background 0.15s ease, color 0.15s ease;
}
.side-icon-btn:hover { background: var(--bg-soft); color: var(--text); }
.side-icon-btn svg { width: 16px; height: 16px; display: block; }
.side-icon-btn:disabled { opacity: 0.45; cursor: default; }
.side-icon-btn:disabled:hover { background: transparent; color: var(--text-soft); }
.sort-btn .icon-sort-desc { display: none; }
.sort-btn[data-sort="desc"] .icon-sort-asc { display: none; }
.sort-btn[data-sort="desc"] .icon-sort-desc { display: block; }
.file-notice {
  flex: none; margin: 0 10px 6px; padding: 6px 9px; border-radius: 7px;
  background: rgba(207, 34, 46, 0.09); color: #cf222e;
  font-size: 12px; line-height: 1.5; overflow-wrap: anywhere;
}
.app[data-theme="dark"] .file-notice { background: rgba(248, 81, 73, 0.14); color: #f85149; }
.file-tree {
  flex: 1 1 auto; min-height: 0; overflow-y: auto;
  padding: 0 8px 28px; overscroll-behavior: contain;
}
.ft-item { display: block; }
.ft-row {
  display: flex; align-items: flex-start; gap: 6px; width: 100%;
  padding: 6px 8px; border: none; border-radius: 7px;
  background: transparent; color: var(--text-soft);
  font-family: inherit; font-size: 13px; line-height: 1.5; text-align: left; text-decoration: none;
  cursor: pointer; transition: background 0.12s ease, color 0.12s ease;
}
button.ft-row { -webkit-appearance: none; appearance: none; }
.ft-row:hover { background: var(--bg-soft); color: var(--text); }
.ft-row.current { background: var(--accent-soft); color: var(--accent); font-weight: 600; }
.ft-chevron {
  flex: none; display: inline-flex; align-items: center; justify-content: center;
  width: 12px; height: 19px; color: var(--text-faint);
  transition: transform 0.15s ease;
}
.ft-chevron svg { width: 11px; height: 11px; display: block; }
.ft-dir-row[aria-expanded="true"] .ft-chevron { transform: rotate(90deg); }
.ft-folder-ico {
  flex: none; display: inline-flex; align-items: center; justify-content: center;
  width: 16px; height: 19px; color: var(--text-faint);
}
.ft-folder-ico svg { width: 16px; height: 16px; display: block; }
.ft-row:hover .ft-folder-ico, .ft-dir-row[aria-expanded="true"] .ft-folder-ico { color: var(--accent); }
.ft-mark {
  flex: none; display: inline-flex; align-items: center; justify-content: center;
  width: 17px; height: 17px; margin: 2px 0 0 1px;
  border: 1.2px solid currentColor; border-radius: 4px;
  font-family: ui-monospace, SFMono-Regular, Consolas, "Liberation Mono", Menlo, monospace;
  font-size: 9px; font-weight: 700; line-height: 1; letter-spacing: -0.7px;
  user-select: none; opacity: 0.82;
}
.ft-file-row.current .ft-mark { opacity: 1; }
.ft-name { flex: 1 1 auto; min-width: 0; overflow-wrap: anywhere; word-break: break-word; }
.ft-children { display: block; }
.ft-note {
  padding: 5px 8px 5px 28px; font-size: 12px; line-height: 1.5;
  color: var(--text-faint); overflow-wrap: anywhere;
}
.ft-note.error { color: #cf222e; }
.app[data-theme="dark"] .ft-note.error { color: #f85149; }
.file-status {
  flex: 1 1 auto; display: flex; flex-direction: column; align-items: center; justify-content: center;
  gap: 10px; padding: 24px 20px 44px; text-align: center;
  color: var(--text-soft); font-size: 12.5px; line-height: 1.7;
}
.file-status-text { max-width: 230px; overflow-wrap: anywhere; }
.file-status-actions { display: flex; flex-wrap: wrap; justify-content: center; gap: 8px; }
.file-btn {
  height: 30px; padding: 0 12px; border: 1px solid var(--border); border-radius: 999px;
  background: var(--bg); color: var(--text);
  font-family: inherit; font-size: 12.5px; line-height: 1; cursor: pointer;
  transition: background 0.15s ease, border-color 0.15s ease, color 0.15s ease;
}
.file-btn:hover { border-color: var(--accent); color: var(--accent); }
.file-btn.primary { border-color: transparent; background: var(--tab-bg); color: #fff; }
.file-btn.primary:hover { color: #fff; filter: brightness(1.08); }
.file-foot {
  flex: none; display: flex; align-items: center; gap: 6px;
  padding: 8px 14px 12px; border-top: 1px solid var(--border-soft);
  color: var(--text-faint); font-size: 11.5px; line-height: 1.5;
}
.file-foot-label {
  flex: 1 1 auto; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
.file-foot button {
  flex: none; padding: 2px 5px; border: none; border-radius: 5px;
  background: transparent; color: var(--accent);
  font-family: inherit; font-size: 11.5px; cursor: pointer;
}
.file-foot button:hover { background: var(--accent-soft); }
.file-spinner {
  width: 16px; height: 16px; border: 2px solid var(--border);
  border-top-color: var(--accent); border-radius: 50%;
  animation: mdSpin 0.8s linear infinite;
}
@keyframes mdSpin { to { transform: rotate(360deg); } }

/* ---------- 主区域 ---------- */
.main { padding-top: 48px; transition: margin-left 0.24s cubic-bezier(0.2, 0.7, 0.2, 1); }
.content { max-width: 880px; margin: 0 auto; padding: 34px 40px 96px; }
.scrim { display: none; }

@media (min-width: 961px) {
  .toc-open .main { margin-left: 280px; }
  .toc-open .content { max-width: 860px; }
}
@media (max-width: 960px) {
  .toc { z-index: 55; box-shadow: var(--shadow); }
  .toc-open .scrim {
    display: block; position: fixed; top: 48px; left: 0; right: 0; bottom: 0;
    z-index: 50; background: var(--scrim);
  }
  .content { padding: 24px 20px 84px; }
  .app { font-size: 15.5px; }
}

/* ---------- 正文排版 ---------- */
.markdown-body { overflow-wrap: break-word; word-break: break-word; }
.markdown-body > :first-child { margin-top: 0 !important; }
.markdown-body > :last-child { margin-bottom: 0 !important; }

.markdown-body h1, .markdown-body h2, .markdown-body h3,
.markdown-body h4, .markdown-body h5, .markdown-body h6 {
  position: relative; margin: 1.9em 0 0.75em;
  font-weight: 650; line-height: 1.35; color: var(--text);
}
.markdown-body h1 { font-size: 1.9em; letter-spacing: -0.015em; padding-bottom: 0.35em; border-bottom: 1px solid var(--border-soft); }
.markdown-body h2 { font-size: 1.45em; letter-spacing: -0.01em; padding-bottom: 0.3em; border-bottom: 1px solid var(--border-soft); }
.markdown-body h3 { font-size: 1.2em; }
.markdown-body h4 { font-size: 1.05em; }
.markdown-body h5 { font-size: 0.95em; }
.markdown-body h6 { font-size: 0.9em; color: var(--text-soft); }
.heading-anchor {
  margin-left: 0.4em; font-weight: 400; font-size: 0.82em;
  color: var(--text-faint); text-decoration: none; opacity: 0;
  transition: opacity 0.12s ease, color 0.12s ease;
}
.markdown-body :is(h1, h2, h3, h4, h5, h6):hover .heading-anchor { opacity: 1; }
.heading-anchor:hover { color: var(--accent); }

.markdown-body p { margin: 0 0 1.05em; }
.markdown-body a {
  color: var(--accent); text-decoration: underline;
  text-decoration-thickness: 1px; text-underline-offset: 3px;
}
.markdown-body a:hover { text-decoration-thickness: 2px; }
.markdown-body strong { font-weight: 650; }
.markdown-body del { color: var(--text-soft); }
.markdown-body mark { background: var(--mark); color: inherit; padding: 0.05em 0.25em; border-radius: 3px; }
.markdown-body sub, .markdown-body sup { font-size: 0.75em; line-height: 0; }
.markdown-body kbd {
  font-family: ui-monospace, SFMono-Regular, "Cascadia Code", Consolas, "Liberation Mono", Menlo, monospace;
  font-size: 0.82em; padding: 0.14em 0.45em; border: 1px solid var(--border);
  border-bottom-width: 2px; border-radius: 5px; background: var(--bg-soft);
}
.markdown-body hr { height: 1px; border: none; background: var(--border-soft); margin: 2em 0; }

.markdown-body blockquote {
  margin: 0 0 1.05em; padding: 0.6em 1.1em;
  border-left: 3px solid var(--quote-bar); border-radius: 0 8px 8px 0;
  background: var(--bg-soft); color: var(--text-soft);
}
.markdown-body blockquote > :first-child { margin-top: 0; }
.markdown-body blockquote > :last-child { margin-bottom: 0; }
.markdown-body blockquote blockquote { background: transparent; }

/* 提示块 */
.md-alert {
  --ac: #0969da; --ac-bg: rgba(9, 105, 218, 0.07);
  margin: 0 0 1.05em; padding: 10px 14px 10px 16px;
  border-left: 3px solid var(--ac); border-radius: 0 8px 8px 0;
  background: var(--ac-bg);
}
.md-alert-note { --ac: #0969da; --ac-bg: rgba(9, 105, 218, 0.07); }
.md-alert-tip { --ac: #1a7f37; --ac-bg: rgba(26, 127, 55, 0.08); }
.md-alert-important { --ac: #8250df; --ac-bg: rgba(130, 80, 223, 0.08); }
.md-alert-warning { --ac: #9a6700; --ac-bg: rgba(154, 103, 0, 0.09); }
.md-alert-caution { --ac: #cf222e; --ac-bg: rgba(207, 34, 46, 0.07); }
.app[data-theme="dark"] .md-alert-note { --ac: #4493f8; --ac-bg: rgba(68, 147, 248, 0.12); }
.app[data-theme="dark"] .md-alert-tip { --ac: #3fb950; --ac-bg: rgba(63, 185, 80, 0.12); }
.app[data-theme="dark"] .md-alert-important { --ac: #ab7df8; --ac-bg: rgba(171, 125, 248, 0.12); }
.app[data-theme="dark"] .md-alert-warning { --ac: #d29922; --ac-bg: rgba(210, 153, 34, 0.12); }
.app[data-theme="dark"] .md-alert-caution { --ac: #f85149; --ac-bg: rgba(248, 81, 73, 0.12); }
.md-alert-title {
  display: flex; align-items: center; gap: 7px;
  margin-bottom: 0.25em; color: var(--ac); font-weight: 650; font-size: 0.93em;
}
.md-alert-title::before {
  content: ""; width: 7px; height: 7px; border-radius: 50%;
  background: var(--ac); flex: none;
}
.md-alert > :last-child { margin-bottom: 0; }
.md-alert p { margin-bottom: 0.6em; }

/* 列表 / 任务列表 */
.markdown-body ul, .markdown-body ol { margin: 0 0 1.05em; padding-left: 1.75em; }
.markdown-body li { margin: 0.28em 0; }
.markdown-body li > p { margin: 0 0 0.5em; }
.markdown-body li > p:last-child { margin-bottom: 0; }
.markdown-body li > ul, .markdown-body li > ol { margin: 0.28em 0 0.1em; }
.markdown-body li::marker { color: var(--text-faint); }
.markdown-body ul.task-list { padding-left: 1.75em; }
.markdown-body li.task-item { list-style: none; position: relative; }
.task-checkbox {
  position: absolute; left: -1.32em; top: 0.44em;
  width: 14px; height: 14px; margin: 0;
  accent-color: var(--accent); pointer-events: none;
}

/* 行内代码 */
.markdown-body code {
  font-family: ui-monospace, SFMono-Regular, "Cascadia Code", "JetBrains Mono", Consolas, "Liberation Mono", Menlo, monospace;
  font-size: 0.86em; padding: 0.12em 0.4em;
  background: var(--bg-soft); border: 1px solid var(--border-soft); border-radius: 5px;
}

/* 代码块 */
.code-block {
  margin: 0 0 1.3em; border: 1px solid var(--border-soft); border-radius: 10px;
  background: var(--bg-code); overflow: hidden;
}
.code-head {
  display: flex; align-items: center; justify-content: space-between; gap: 8px;
  height: 34px; padding: 0 8px 0 14px;
  background: var(--bg-head); border-bottom: 1px solid var(--border-soft);
}
.code-lang {
  font-family: ui-monospace, SFMono-Regular, Consolas, "Liberation Mono", Menlo, monospace;
  font-size: 11.5px; letter-spacing: 0.04em; color: var(--text-faint); user-select: none;
}
.code-copy {
  appearance: none; border: none; background: transparent; color: var(--text-soft);
  font-size: 12px; line-height: 1; padding: 6px 9px; border-radius: 6px; cursor: pointer;
  transition: background 0.12s ease, color 0.12s ease;
}
.code-copy:hover { background: var(--bg-soft); color: var(--text); }
.code-copy.copied { color: #1a7f37; }
.app[data-theme="dark"] .code-copy.copied { color: #3fb950; }
.code-block pre {
  margin: 0; padding: 14px 16px; overflow-x: auto;
  background: transparent; border: none; border-radius: 0;
  font-size: 13px; line-height: 1.62;
}
.markdown-body .code-block code {
  display: block; padding: 0; border: none; border-radius: 0; background: transparent;
  font-family: ui-monospace, SFMono-Regular, "Cascadia Code", "JetBrains Mono", Consolas, "Liberation Mono", Menlo, monospace;
  font-size: 13px; line-height: 1.62; color: var(--text); white-space: pre;
}
.hl-kw { color: var(--hl-kw); }
.hl-str { color: var(--hl-str); }
.hl-num { color: var(--hl-num); }
.hl-com { color: var(--hl-com); font-style: italic; }
.hl-fn { color: var(--hl-fn); }
.hl-tag { color: var(--hl-tag); }
.hl-attr { color: var(--hl-attr); }
.hl-lit { color: var(--hl-lit); }
.hl-ins { color: #1a7f37; background: rgba(26, 127, 55, 0.12); display: inline-block; min-width: 100%; }
.hl-del { color: #cf222e; background: rgba(207, 34, 46, 0.12); display: inline-block; min-width: 100%; }
.hl-hunk { color: var(--accent); display: inline-block; min-width: 100%; }
.app[data-theme="dark"] .hl-ins { color: #3fb950; background: rgba(63, 185, 80, 0.12); }
.app[data-theme="dark"] .hl-del { color: #f85149; background: rgba(248, 81, 73, 0.12); }

/* 表格 */
.table-wrap {
  margin: 0 0 1.2em; overflow-x: auto;
  border: 1px solid var(--border-soft); border-radius: 10px;
  -webkit-overflow-scrolling: touch;
}
.markdown-body table { border-collapse: collapse; width: 100%; margin: 0; font-size: 0.92em; }
.markdown-body th, .markdown-body td {
  padding: 9px 14px; text-align: left; vertical-align: top;
  border-bottom: 1px solid var(--border-soft); border-right: 1px solid var(--border-soft);
}
.markdown-body th { font-weight: 650; background: var(--bg-soft); white-space: nowrap; }
.markdown-body tr:last-child td { border-bottom: none; }
.markdown-body th:last-child, .markdown-body td:last-child { border-right: none; }
.markdown-body tbody tr:nth-child(2n) { background: var(--stripe); }

/* 图片 / 折叠块 */
.markdown-body img { max-width: 100%; height: auto; border-radius: 6px; vertical-align: middle; }
.markdown-body img[src] { cursor: zoom-in; }
.markdown-body a img { cursor: pointer; }
.markdown-body details {
  margin: 0 0 1em; padding: 0.45em 0.95em;
  border: 1px solid var(--border-soft); border-radius: 8px; background: var(--bg-soft);
}
.markdown-body summary { cursor: pointer; font-weight: 600; }
.markdown-body figure { margin: 0 0 1.1em; }
.markdown-body figcaption { margin-top: 6px; font-size: 0.86em; color: var(--text-soft); text-align: center; }

/* 脚注 */
.footnotes { margin-top: 2.4em; padding-top: 0.2em; font-size: 0.92em; color: var(--text-soft); }
.footnotes hr { margin: 0 0 1em; }
.footnotes ol { padding-left: 1.6em; }
.footnotes li { margin-bottom: 0.5em; }
.footnotes li > p { margin-bottom: 0.4em; }
.footnote-ref { font-size: 0.75em; line-height: 0; margin-left: 1px; }
.footnote-ref a { text-decoration: none; padding: 0 2px; }
.footnote-backref { text-decoration: none; margin-left: 0.25em; }

/* 原始 Markdown 视图 */
.raw-view {
  margin: 0; padding: 0; border: none; background: transparent; color: var(--text);
  font-family: ui-monospace, SFMono-Regular, "Cascadia Code", "JetBrains Mono", Consolas, "Liberation Mono", Menlo, monospace;
  font-size: 13.5px; line-height: 1.7; white-space: pre-wrap; word-break: break-word; tab-size: 4;
}

/* 回到顶部 */
.to-top {
  position: fixed; right: 22px; bottom: 24px; z-index: 60;
  width: 40px; height: 40px; border-radius: 50%;
  display: inline-flex; align-items: center; justify-content: center;
  border: 1px solid var(--border-soft); background: var(--bg); color: var(--text-soft);
  box-shadow: var(--shadow); cursor: pointer;
  opacity: 0; visibility: hidden; transform: translateY(8px);
  transition: opacity 0.18s ease, transform 0.18s ease, visibility 0.18s ease, background 0.15s ease, color 0.15s ease;
}
.to-top.show { opacity: 1; visibility: visible; transform: none; }
.to-top:hover { color: var(--accent); background: var(--bg-soft); }

/* 图片灯箱 */
.lightbox {
  position: fixed; inset: 0; z-index: 100; display: flex; align-items: center; justify-content: center;
  padding: 24px; background: rgba(0, 0, 0, 0.84); cursor: zoom-out;
  animation: mdFadeIn 0.15s ease;
}
.lightbox img {
  max-width: 94vw; max-height: 92vh; object-fit: contain; border-radius: 8px;
  background: #fff; box-shadow: 0 20px 60px rgba(0, 0, 0, 0.5); cursor: zoom-out;
}
@keyframes mdFadeIn { from { opacity: 0; } to { opacity: 1; } }

/* 滚动条 */
.code-block pre::-webkit-scrollbar, .toc-nav::-webkit-scrollbar, .file-tree::-webkit-scrollbar, .table-wrap::-webkit-scrollbar { width: 9px; height: 9px; }
.code-block pre::-webkit-scrollbar-thumb, .toc-nav::-webkit-scrollbar-thumb, .file-tree::-webkit-scrollbar-thumb, .table-wrap::-webkit-scrollbar-thumb {
  background: var(--border); border-radius: 999px; border: 2px solid transparent; background-clip: content-box;
}
.code-block pre::-webkit-scrollbar-thumb:hover, .toc-nav::-webkit-scrollbar-thumb:hover, .file-tree::-webkit-scrollbar-thumb:hover, .table-wrap::-webkit-scrollbar-thumb:hover {
  background: var(--text-faint); background-clip: content-box; border: 2px solid transparent;
}

@media (prefers-reduced-motion: reduce) {
  .toc, .main, .to-top, .progress-bar { transition: none !important; }
}
`;

  var ICON_MENU = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h11"/></svg>';
  var ICON_MOON = '<svg class="icon-moon" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" aria-hidden="true"><path d="M20.5 14.2A8.6 8.6 0 0 1 9.8 3.5a8.6 8.6 0 1 0 10.7 10.7Z"/></svg>';
  var ICON_SUN = '<svg class="icon-sun" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4.2"/><path d="M12 2.5v2.2M12 19.3v2.2M4.6 4.6l1.6 1.6M17.8 17.8l1.6 1.6M2.5 12h2.2M19.3 12h2.2M4.6 19.4l1.6-1.6M17.8 6.2l1.6-1.6"/></svg>';
  var ICON_TOP = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 19V5M5.5 11.5 12 5l6.5 6.5"/></svg>';
  var ICON_CHEVRON = '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 5.5 6.5 6.5L9 18.5"/></svg>';
  var ICON_FOLDER = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><path d="M3.2 7A1.8 1.8 0 0 1 5 5.2h4.1c.5 0 .9.2 1.2.6l1.3 1.7H19A1.8 1.8 0 0 1 20.8 9.3v8.4A1.8 1.8 0 0 1 19 19.5H5a1.8 1.8 0 0 1-1.8-1.8V7Z"/></svg>';
  var ICON_REFRESH = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 11.2A8 8 0 0 0 5.2 7.9M4.5 3.8v4.4h4.4M4 12.8A8 8 0 0 0 18.8 16M19.5 20.2v-4.4h-4.4"/></svg>';
  var ICON_SORT_ASC = '<svg class="icon-sort-asc" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 6h9M4 12h6M4 18h3"/><path d="M17 5v14M13.5 15.5 17 19l3.5-3.5"/></svg>';
  var ICON_SORT_DESC = '<svg class="icon-sort-desc" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 6h3M4 12h6M4 18h9"/><path d="M17 19V5M13.5 8.5 17 5l3.5 3.5"/></svg>';

  var APP_SKELETON =
    '<div class="app" data-theme="light">' +
      '<div class="progress" aria-hidden="true"><div class="progress-bar"></div></div>' +
      '<header class="toolbar">' +
        '<button type="button" class="icon-btn toc-btn" data-act="toc" aria-label="显示或隐藏侧栏（目录 / 文件）" aria-expanded="false" title="侧栏：目录与文件">' + ICON_MENU + "</button>" +
        '<span class="doc-name"></span>' +
        '<span class="spacer"></span>' +
        '<button type="button" class="icon-btn" data-act="theme" aria-label="切换浅色或深色主题" title="切换主题">' + ICON_SUN + ICON_MOON + "</button>" +
        '<button type="button" class="pill-btn" data-act="raw" aria-pressed="false" title="查看原始 Markdown">查看原文</button>' +
      "</header>" +
      '<aside class="toc" aria-label="目录与文件">' +
        '<div class="side-head">' +
          '<div class="side-tabs" role="tablist" aria-label="侧栏视图">' +
            '<button type="button" class="side-tab" data-panel="files" role="tab" aria-selected="false" tabindex="-1" aria-controls="md-files-panel">' + ICON_FOLDER + '<span>文件</span><span class="side-count files-num" hidden>0</span></button>' +
            '<button type="button" class="side-tab" data-panel="toc" role="tab" aria-selected="true" tabindex="0" aria-controls="md-toc-panel">' + ICON_MENU + '<span>目录</span><span class="side-count toc-num" hidden>0</span></button>' +
          "</div>" +
        "</div>" +
        '<div class="side-body">' +
          '<div class="side-panel toc-panel" id="md-toc-panel" data-panel-body="toc" role="tabpanel">' +
            '<nav class="toc-nav"></nav>' +
            '<div class="side-empty" data-toc-empty hidden>当前文档没有标题</div>' +
          "</div>" +
          '<div class="side-panel files-panel" id="md-files-panel" data-panel-body="files" role="tabpanel" hidden>' +
            '<div class="file-bar">' +
              '<input type="search" class="file-search" placeholder="筛选文件名…" aria-label="筛选文件名" autocomplete="off" spellcheck="false">' +
              '<button type="button" class="side-icon-btn sort-btn" data-file-act="sort" data-sort="desc" title="按文件名倒序（Z→A），点击切换为正序" aria-label="按文件名倒序（Z→A），点击切换为正序">' + ICON_SORT_ASC + ICON_SORT_DESC + "</button>" +
              '<button type="button" class="side-icon-btn refresh-btn" data-file-act="refresh" title="刷新文件列表" aria-label="刷新文件列表">' + ICON_REFRESH + "</button>" +
            "</div>" +
            '<div class="file-notice" hidden></div>' +
            '<div class="file-tree" role="tree" aria-label="当前文件夹文件列表"></div>' +
            '<div class="file-status" hidden><div class="file-status-text"></div><div class="file-status-actions"></div></div>' +
            '<div class="file-foot" hidden></div>' +
          "</div>" +
        "</div>" +
      "</aside>" +
      '<div class="scrim" data-act="close-toc"></div>' +
      '<div class="main"><main class="content">' +
        '<article class="markdown-body"></article>' +
        '<pre class="raw-view" hidden></pre>' +
      "</main></div>" +
      '<button type="button" class="to-top" data-act="top" aria-label="回到顶部" title="回到顶部" hidden>' + ICON_TOP + "</button>" +
      '<div class="lightbox" hidden><img alt=""></div>' +
    "</div>";

  /* ============================================================
   * 侧栏文件树（HTTP 目录索引 / GitHub 原始链接 / 本地文件夹句柄）
   * ============================================================ */

  function createFilePanel(ctx) {
    var shadow = ctx.shadow;
    var els = ctx.els;
    var state = {
      status: "idle",
      message: "",
      provider: "",
      root: null,
      rootLoader: null,
      rootName: "",
      nodeMap: {},
      seq: 0,
      notifiedReady: false,
      filter: "",
      sortDir: store.get(KEY_SORT, "") === "asc" ? "asc" : "desc",
      currentFileNodeId: null,
      fsHandle: null,
      pendingHandle: null,
      fsLabel: "",
      ghInfo: null,
      dirKey: "",
      dirUrl: "",
      currentUrlKey: "",
      autoLocal: false,
      autoFailNote: ""
    };
    var noticeTimer = null;

    function safeDecode(s) {
      try { return decodeURIComponent(s); } catch (e) { return s; }
    }

    function folderNameFromPath(path) {
      try {
        var clean = String(path).replace(/\/+$/, "");
        var seg = clean.split("/").filter(Boolean).pop();
        return seg ? safeDecode(seg) : "";
      } catch (e) { return ""; }
    }

    function sortItems(items) {
      var factor = state.sortDir === "desc" ? -1 : 1;
      items.sort(function (a, b) {
        if (a.kind !== b.kind) return a.kind === "dir" ? -1 : 1;
        var diff;
        try {
          diff = a.name.localeCompare(b.name, "zh-CN", { numeric: true, sensitivity: "base" });
        } catch (e) {
          diff = a.name < b.name ? -1 : a.name > b.name ? 1 : 0;
        }
        return diff * factor;
      });
      return items;
    }

    function sortLoadedTree(node) {
      if (!node || !node.children || !node.children.length) return;
      sortItems(node.children);
      for (var i = 0; i < node.children.length; i++) {
        if (node.children[i].kind === "dir") sortLoadedTree(node.children[i]);
      }
    }

    function updateSortUi() {
      var btn = els.sortEl;
      if (!btn) return;
      var desc = state.sortDir === "desc";
      var label = desc
        ? "按文件名倒序（Z→A），点击切换为正序"
        : "按文件名正序（A→Z），点击切换为倒序";
      btn.setAttribute("data-sort", desc ? "desc" : "asc");
      btn.title = label;
      btn.setAttribute("aria-label", label);
    }

    function toggleSort() {
      state.sortDir = state.sortDir === "desc" ? "asc" : "desc";
      store.set(KEY_SORT, state.sortDir);
      updateSortUi();
      if (state.root) {
        sortLoadedTree(state.root);
        updateFilePanel();
      }
    }

    function urlKey(u) {
      try {
        var x = new URL(u, location.href);
        return x.origin + safeDecode(x.pathname);
      } catch (e) { return String(u); }
    }

    function showNotice(msg) {
      if (!els.noticeEl) return;
      els.noticeEl.textContent = msg;
      els.noticeEl.hidden = false;
      if (noticeTimer) clearTimeout(noticeTimer);
      noticeTimer = setTimeout(function () {
        noticeTimer = null;
        els.noticeEl.hidden = true;
        els.noticeEl.textContent = "";
      }, 3500);
    }

    /* ---------- 网络与目录索引 ---------- */

    function requestText(url, headers) {
      var opts = { credentials: "same-origin", headers: headers || {} };
      return fetch(url, opts).then(function (res) {
        return res.text().then(function (text) {
          return {
            status: res.status,
            text: text,
            finalUrl: res.url || url,
            contentType: res.headers.get("content-type") || ""
          };
        });
      }).catch(function () {
        if (typeof GM_xmlhttpRequest !== "function") throw new Error("网络请求失败");
        return new Promise(function (resolve, reject) {
          GM_xmlhttpRequest({
            method: "GET",
            url: url,
            headers: headers || {},
            timeout: 20000,
            onload: function (r) {
              var ct = "";
              var hs = String(r.responseHeaders || "").split(/\r?\n/);
              for (var i = 0; i < hs.length; i++) {
                var m = /^content-type:\s*(.*)$/i.exec(hs[i]);
                if (m) { ct = m[1]; break; }
              }
              resolve({ status: r.status, text: r.responseText || "", finalUrl: r.finalUrl || url, contentType: ct });
            },
            onerror: function () { reject(new Error("网络请求失败")); },
            ontimeout: function () { reject(new Error("请求超时")); }
          });
        });
      });
    }

    function parseDirListing(text, baseUrl) {
      var base;
      try {
        base = new URL(baseUrl);
        if (!/\/$/.test(base.pathname)) base.pathname += "/";
        base.search = "";
        base.hash = "";
      } catch (e) {
        throw new Error("目录地址无效");
      }
      var dirPath = base.pathname;
      var doc = new DOMParser().parseFromString(text, "text/html");
      var links = doc.querySelectorAll("a[href]");
      var items = [];
      var seen = {};
      var childLinks = 0;

      for (var i = 0; i < links.length; i++) {
        var raw = links[i].getAttribute("href") || "";
        if (!raw || /^(?:#|\?|javascript:|data:|mailto:|tel:)/i.test(raw)) continue;
        var resolved;
        try { resolved = new URL(raw, base.href); } catch (e) { continue; }
        if (resolved.origin !== base.origin) continue;
        if (resolved.pathname.indexOf(dirPath) !== 0) continue;
        var rel = resolved.pathname.slice(dirPath.length);
        if (!rel) continue;
        var segs = rel.split("/");
        var isDir = segs.length === 2 && segs[1] === "";
        var isFile = segs.length === 1 && segs[0] !== "";
        if (!isDir && !isFile) continue;
        var name = safeDecode(segs[0]);
        if (!name || name.charAt(0) === ".") continue;
        childLinks++;
        if (isDir) {
          var dkey = "d:" + name;
          if (seen[dkey]) continue;
          seen[dkey] = true;
          var durl = resolved.origin + resolved.pathname;
          items.push({ kind: "dir", name: name, url: durl, loader: makeHttpLoader(durl) });
        } else {
          if (!MD_PATH_RE.test(name)) continue;
          var fkey = "f:" + name;
          if (seen[fkey]) continue;
          seen[fkey] = true;
          items.push({ kind: "file", name: name, url: resolved.origin + resolved.pathname, path: rel });
        }
      }
      if (!childLinks) throw new Error("该地址未提供目录索引，无法列出同文件夹文件");
      return sortItems(items);
    }

    /* ---------- Chrome 本地目录索引（file://） ---------- */

    function isChromeDirListing(text) {
      return typeof text === "string" && (text.indexOf("function addRow") !== -1 || text.indexOf("addRow(") !== -1);
    }

    function decodeJsString(raw) {
      try {
        if (raw.charAt(0) === '"' && raw.charAt(raw.length - 1) === '"') return JSON.parse(raw);
      } catch (e) { /* 继续按转义规则解码 */ }
      return raw.slice(1, -1).replace(/\\(x[0-9a-fA-F]{2}|u[0-9a-fA-F]{4}|[\s\S])/g, function (_m, esc) {
        var c = esc.charAt(0);
        if (c === "x" || c === "u") return String.fromCharCode(parseInt(esc.slice(1), 16));
        if (c === "n") return "\n";
        if (c === "r") return "\r";
        if (c === "t") return "\t";
        if (c === "b") return "\b";
        if (c === "f") return "\f";
        if (c === "v") return "\v";
        if (c === "0") return "\0";
        return esc;
      });
    }

    function parseChromeDirListing(text, baseUrl) {
      var base;
      try {
        base = new URL(baseUrl);
        if (base.pathname.charAt(base.pathname.length - 1) !== "/") base.pathname += "/";
        base.search = "";
        base.hash = "";
      } catch (e) {
        throw new Error("目录地址无效");
      }
      var items = [];
      var re = /addRow\(\s*("(?:[^"\\]|\\.)*")\s*,\s*("(?:[^"\\]|\\.)*")\s*,\s*([01])\s*,/g;
      var m;
      while ((m = re.exec(text))) {
        var name = decodeJsString(m[1]);
        var relUrl = decodeJsString(m[2]);
        var isDir = m[3] === "1";
        if (!name || name === "." || name === ".." || name.charAt(0) === ".") continue;
        var target;
        try { target = new URL(relUrl.replace(/^\.\//, ""), base.href); } catch (e) { continue; }
        if (isDir) {
          var durl = target.href;
          if (durl.charAt(durl.length - 1) !== "/") durl += "/";
          items.push({ kind: "dir", name: name, url: durl, loader: makeHttpLoader(durl) });
        } else {
          if (!MD_PATH_RE.test(name)) continue;
          items.push({ kind: "file", name: name, url: target.href, path: name });
        }
      }
      return sortItems(items);
    }

    function fetchChromeFileDir(dirUrl) {
      return new Promise(function (resolve, reject) {
        if (typeof GM_xmlhttpRequest !== "function") {
          reject(new Error("当前脚本管理器不支持读取本地目录"));
          return;
        }
        GM_xmlhttpRequest({
          method: "GET",
          url: dirUrl,
          timeout: 15000,
          responseType: "arraybuffer",
          onload: function (r) {
            var text = "";
            try {
              if (r && r.response && typeof r.response !== "string" && typeof TextDecoder === "function") {
                text = new TextDecoder("utf-8").decode(r.response);
              } else {
                text = (r && (r.responseText || (typeof r.response === "string" ? r.response : ""))) || "";
              }
            } catch (e) {
              text = (r && r.responseText) || "";
            }
            if (!isChromeDirListing(text)) {
              reject(new Error("没有获取到目录索引"));
              return;
            }
            try { resolve(parseChromeDirListing(text, dirUrl)); }
            catch (err) { reject(err); }
          },
          onerror: function (r) {
            var raw = (r && (r.error || r.responseText)) || "";
            if (/forbidden|Refused to connect|not allowed/i.test(raw)) {
              reject(new Error("未开启本地文件访问：请打开篡改猴管理面板 → 设置 → 安全 → 将「允许脚本访问本地文件」设为「所有本地文件」并保存，然后刷新页面"));
            } else {
              reject(new Error("读取本地文件夹被拒绝"));
            }
          },
          ontimeout: function () { reject(new Error("读取本地文件夹超时")); }
        });
      });
    }

    function makeHttpLoader(dirUrl) {
      return function () { return fetchHttpDir(dirUrl); };
    }

    function fetchHttpDir(dirUrl) {
      if (/^file:/i.test(dirUrl)) return fetchChromeFileDir(dirUrl);
      return requestText(dirUrl, { Accept: "text/html,application/xhtml+xml" }).then(function (res) {
        if (res.status >= 400) throw new Error("目录不可访问（HTTP " + res.status + "）");
        var ct = (res.contentType || "").toLowerCase();
        if (ct && ct.indexOf("html") === -1 && ct.indexOf("xml") === -1) throw new Error("目录未返回网页索引");
        return parseDirListing(res.text, res.finalUrl || dirUrl);
      });
    }

    /* ---------- GitHub raw 目录（Contents API） ---------- */

    function parseRawGh() {
      if (location.hostname !== "raw.githubusercontent.com") return null;
      var segs = location.pathname.split("/").filter(Boolean).map(safeDecode);
      if (segs.length < 4) return null;
      return {
        owner: segs[0],
        repo: segs[1],
        ref: segs[2],
        filePath: segs.slice(3).join("/"),
        dirPath: segs.slice(3, -1).join("/")
      };
    }

    function encodePath(p) {
      return String(p).split("/").map(encodeURIComponent).join("/");
    }

    function ghContentsUrl(gh) {
      return "https://api.github.com/repos/" + encodeURIComponent(gh.owner) + "/" + encodeURIComponent(gh.repo) +
        "/contents" + (gh.path ? "/" + encodePath(gh.path) : "") + "?ref=" + encodeURIComponent(gh.ref);
    }

    function ghFetchJson(url) {
      var cacheKey = "mdreader.gh." + url;
      try {
        var cached = sessionStorage.getItem(cacheKey);
        if (cached) {
          var obj = JSON.parse(cached);
          if (obj && obj.t && (Date.now() - obj.t) < 5 * 60 * 1000 && obj.d !== undefined) return Promise.resolve(obj.d);
        }
      } catch (e) { /* 忽略缓存异常 */ }
      return requestText(url, { Accept: "application/vnd.github+json" }).then(function (res) {
        var data = null;
        try { data = JSON.parse(res.text); } catch (e) { data = null; }
        if (res.status >= 400) {
          var msg = data && data.message ? data.message : ("HTTP " + res.status);
          if (/rate limit/i.test(msg)) throw new Error("GitHub API 匿名请求已达频率限制，请稍后重试");
          if (res.status === 404) throw new Error("GitHub 目录不存在或无权限访问");
          throw new Error("GitHub API：" + msg);
        }
        if (data === null) throw new Error("GitHub API 返回无法解析");
        try { sessionStorage.setItem(cacheKey, JSON.stringify({ t: Date.now(), d: data })); } catch (e) { /* 忽略 */ }
        return data;
      });
    }

    function makeGhLoader(gh) {
      return function () { return fetchGhDir(gh); };
    }

    function fetchGhDir(gh) {
      return ghFetchJson(ghContentsUrl(gh)).then(function (data) {
        if (!Array.isArray(data)) throw new Error("该路径不是文件夹");
        var items = [];
        for (var i = 0; i < data.length; i++) {
          var it = data[i];
          if (!it || !it.name || it.name.charAt(0) === ".") continue;
          if (it.type === "dir") {
            var childGh = { owner: gh.owner, repo: gh.repo, ref: gh.ref, path: it.path };
            items.push({ kind: "dir", name: it.name, gh: childGh, path: it.path, loader: makeGhLoader(childGh) });
          } else if (it.type === "file" && MD_PATH_RE.test(it.name)) {
            var rawUrl = (it.download_url && /^https?:\/\//i.test(it.download_url)) ? it.download_url : null;
            if (!rawUrl) {
              rawUrl = "https://raw.githubusercontent.com/" + encodeURIComponent(gh.owner) + "/" +
                encodeURIComponent(gh.repo) + "/" + encodePath(gh.ref) + "/" + encodePath(it.path);
            }
            items.push({ kind: "file", name: it.name, url: rawUrl, path: it.path });
          }
        }
        return sortItems(items);
      });
    }

    function clearGhCache() {
      try {
        var keys = [];
        for (var i = 0; i < sessionStorage.length; i++) {
          var k = sessionStorage.key(i);
          if (k && k.indexOf("mdreader.gh.") === 0) keys.push(k);
        }
        keys.forEach(function (k) { sessionStorage.removeItem(k); });
      } catch (e) { /* 忽略 */ }
    }

    /* ---------- 本地文件夹（File System Access + IndexedDB 记忆） ---------- */

    function fsDirKey() {
      try {
        var u = new URL("./", location.href);
        return "dir:" + safeDecode(u.pathname);
      } catch (e) { return "dir:"; }
    }

    function makeFsLoader(handle) {
      return function () { return fsDirItems(handle); };
    }

    function fsDirItems(dirHandle) {
      if (!dirHandle) return Promise.reject(new Error("文件夹句柄无效"));
      var iter = null;
      try {
        if (typeof dirHandle.entries === "function") iter = dirHandle.entries();
        else if (typeof dirHandle[Symbol.asyncIterator] === "function") iter = dirHandle[Symbol.asyncIterator]();
        else if (typeof dirHandle.values === "function") iter = dirHandle.values();
      } catch (e) {
        return Promise.reject(e);
      }
      if (!iter || typeof iter.next !== "function") return Promise.reject(new Error("当前浏览器不支持读取文件夹"));
      var items = [];
      function step() {
        return iter.next().then(function (r) {
          if (r.done) return sortItems(items);
          var v = r.value;
          var name = v && (v.name || v[0]);
          var handle = v && (v.handle || v[1]);
          if (!name || !handle || name.charAt(0) === ".") return step();
          if (handle.kind === "directory") {
            items.push({ kind: "dir", name: name, handle: handle, loader: makeFsLoader(handle) });
          } else if (handle.kind === "file" && MD_PATH_RE.test(name)) {
            items.push({ kind: "file", name: name, handle: handle });
          }
          return step();
        });
      }
      return step();
    }

    function openIdb() {
      return new Promise(function (resolve, reject) {
        if (!window.indexedDB) { reject(new Error("IndexedDB 不可用")); return; }
        var req;
        try { req = window.indexedDB.open("md-reader-fs", 1); } catch (e) { reject(e); return; }
        req.onupgradeneeded = function () {
          try { req.result.createObjectStore("handles"); } catch (e) { /* 忽略 */ }
        };
        req.onsuccess = function () { resolve(req.result); };
        req.onerror = function () { reject(req.error || new Error("IndexedDB 打开失败")); };
        req.onblocked = function () { reject(new Error("IndexedDB 被占用")); };
      });
    }

    function idbGetHandle(key) {
      return openIdb().then(function (db) {
        return new Promise(function (resolve, reject) {
          var tx = db.transaction("handles", "readonly");
          var req = tx.objectStore("handles").get(key);
          req.onsuccess = function () {
            var res = req.result || null;
            try { db.close(); } catch (e) { /* 忽略 */ }
            resolve(res);
          };
          req.onerror = function () { try { db.close(); } catch (e) { /* 忽略 */ } reject(req.error); };
        });
      }).then(function (v) { return v; }, function () { return null; });
    }

    function idbSetHandle(key, handle) {
      return openIdb().then(function (db) {
        return new Promise(function (resolve) {
          try {
            var tx = db.transaction("handles", "readwrite");
            tx.objectStore("handles").put(handle, key);
            tx.oncomplete = function () { try { db.close(); } catch (e) { /* 忽略 */ } resolve(true); };
            tx.onerror = function () { try { db.close(); } catch (e) { /* 忽略 */ } resolve(false); };
            tx.onabort = function () { try { db.close(); } catch (e) { /* 忽略 */ } resolve(false); };
          } catch (e) {
            try { db.close(); } catch (e2) { /* 忽略 */ }
            resolve(false);
          }
        });
      }).catch(function () { return false; });
    }

    function startFs() {
      state.provider = "fs";
      state.autoLocal = false;
      state.dirKey = fsDirKey();
      state.status = "loading";
      state.message = "正在查找上次使用的文件夹…";
      updateFilePanel();
      idbGetHandle(state.dirKey).then(function (handle) {
        if (!handle) {
          var note = state.autoFailNote || "";
          state.autoFailNote = "";
          setStatus("need-folder", note ? note + "。也可以点击下方按钮手动选择当前文件所在文件夹（只读授权）。" : "");
          return;
        }
        state.pendingHandle = handle;
        var qp = null;
        if (typeof handle.queryPermission === "function") {
          try { qp = handle.queryPermission({ mode: "read" }); } catch (e) { qp = null; }
        }
        if (!qp || typeof qp.then !== "function") {
          beginFsFolder(handle, false);
          return;
        }
        qp.then(function (perm) {
          if (perm === "granted") beginFsFolder(handle, false);
          else if (perm === "denied") setStatus("need-folder", "上次使用的文件夹访问被拒绝，请重新选择当前文件所在的文件夹。");
          else setStatus("need-permission", "");
        }, function () {
          setStatus("need-permission", "");
        });
      });
    }

    function beginFsFolder(handle, save) {
      state.provider = "fs";
      state.fsHandle = handle;
      state.pendingHandle = null;
      state.fsLabel = handle.name || "本地文件夹";
      state.rootName = state.fsLabel;
      state.rootLoader = makeFsLoader(handle);
      state.notifiedReady = false;
      state.currentFileNodeId = null;
      if (save) {
        state.dirKey = fsDirKey();
        idbSetHandle(state.dirKey, handle);
      }
      reloadRoot();
    }

    function getDirPicker() {
      try {
        if (typeof window.showDirectoryPicker === "function") return { fn: window.showDirectoryPicker, target: window };
      } catch (e) { /* 忽略 */ }
      try {
        if (typeof unsafeWindow !== "undefined" && typeof unsafeWindow.showDirectoryPicker === "function") {
          return { fn: unsafeWindow.showDirectoryPicker, target: unsafeWindow };
        }
      } catch (e) { /* 忽略 */ }
      return null;
    }

    function chooseFolder() {
      var pick = getDirPicker();
      if (!pick) {
        setStatus("error", "当前浏览器不支持选择本地文件夹（需要较新的 Chrome / Edge）");
        return;
      }
      var p;
      try {
        p = pick.fn.call(pick.target, { mode: "read" });
      } catch (e) {
        showNotice("无法打开文件夹选择器");
        return;
      }
      p.then(function (handle) {
        beginFsFolder(handle, true);
      }, function (err) {
        if (err && err.name === "AbortError") return;
        showNotice("选择文件夹失败：" + ((err && err.message) || "未知错误"));
      });
    }

    function restoreFolder() {
      var handle = state.pendingHandle || state.fsHandle;
      if (!handle) { chooseFolder(); return; }
      if (typeof handle.requestPermission !== "function") {
        beginFsFolder(handle, false);
        return;
      }
      var p;
      try { p = handle.requestPermission({ mode: "read" }); } catch (e) { showNotice("无法请求文件夹权限"); return; }
      p.then(function (perm) {
        if (perm === "granted") beginFsFolder(handle, false);
        else setStatus("need-permission", "未授予访问权限，无法读取该文件夹。");
      }, function () {
        setStatus("need-permission", "未授予访问权限，无法读取该文件夹。");
      });
    }

    function openFsFile(node) {
      if (!node || !node.handle) return;
      node.handle.getFile().then(function (file) {
        return file.text();
      }).then(function (text) {
        state.currentFileNodeId = node.id;
        if (ctx.openLocalFile) ctx.openLocalFile(text, node.name);
        updateFilePanel();
        if (ctx.closeSidebarOnMobile) ctx.closeSidebarOnMobile();
      }, function (err) {
        showNotice("读取文件失败：" + ((err && err.message) || "未知错误"));
      });
    }

    /* ---------- 节点与加载状态 ---------- */

    function makeNode(raw, depth) {
      var node = {
        id: "f" + (++state.seq),
        kind: raw.kind,
        name: raw.name,
        depth: depth,
        url: raw.url || "",
        path: raw.path || "",
        handle: raw.handle || null,
        gh: raw.gh || null,
        loader: raw.loader || null,
        expanded: false,
        loaded: false,
        loading: false,
        error: null,
        children: []
      };
      state.nodeMap[node.id] = node;
      return node;
    }

    function reloadRoot() {
      if (!state.rootLoader) return;
      var root = {
        id: "root", kind: "dir", name: state.rootName || "", depth: -1,
        expanded: true, loaded: false, loading: false, error: null,
        children: [], loader: state.rootLoader
      };
      state.root = root;
      state.nodeMap = { root: root };
      state.seq = 0;
      state.status = "loading";
      state.message = "正在读取当前文件夹…";
      updateFilePanel();
      loadDirChildren(root);
    }

    function loadDirChildren(node) {
      if (!node || node.loading || typeof node.loader !== "function") return;
      node.loading = true;
      node.error = null;
      if (node !== state.root) {
        node.expanded = true;
        updateFilePanel();
      }
      var p;
      try { p = Promise.resolve(node.loader()); } catch (e) { p = Promise.reject(e); }
      p.then(function (rawItems) {
        node.loading = false;
        node.loaded = true;
        node.children = (rawItems || []).map(function (raw) { return makeNode(raw, node.depth + 1); });
        if (node === state.root) onRootLoaded();
        else updateFilePanel();
      }, function (err) {
        node.loading = false;
        var msg = err && err.message ? err.message : "加载失败";
        if (node === state.root) {
          if (state.autoLocal) {
            state.autoLocal = false;
            state.autoFailNote = "无法自动读取所在文件夹：" + msg;
            startFs();
            return;
          }
          setStatus("error", msg);
        } else {
          node.error = msg;
          updateFilePanel();
        }
      });
    }

    function onRootLoaded() {
      if (!state.root.children.length) {
        setStatus("empty", "");
        return;
      }
      if (state.provider === "fs") {
        state.currentFileNodeId = null;
        var cur = ctx.getCurrentName ? ctx.getCurrentName() : "";
        for (var i = 0; i < state.root.children.length; i++) {
          var c = state.root.children[i];
          if (c.kind === "file" && c.name === cur) { state.currentFileNodeId = c.id; break; }
        }
      }
      setStatus("ready", "");
      if (!state.notifiedReady) {
        state.notifiedReady = true;
        if (ctx.onFirstReady) ctx.onFirstReady();
      }
    }

    function setStatus(status, message) {
      state.status = status;
      state.message = message || "";
      updateFilePanel();
    }

    function refreshAll() {
      if (state.provider === "fs") {
        if (state.fsHandle) {
          state.currentFileNodeId = null;
          reloadRoot();
        } else {
          startFs();
        }
        return;
      }
      if (state.provider === "gh") clearGhCache();
      if (state.provider === "http") state.currentUrlKey = urlKey(location.href);
      if (state.provider === "http" || state.provider === "gh") reloadRoot();
    }

    /* ---------- 渲染 ---------- */

    function isCurrentFile(node) {
      if (state.provider === "gh" && state.ghInfo) {
        return node.kind === "file" && node.path === state.ghInfo.filePath;
      }
      if (state.provider === "fs") {
        if (state.currentFileNodeId) return node.id === state.currentFileNodeId;
        return node.kind === "file" && node.depth === 0 && node.name === (ctx.getCurrentName ? ctx.getCurrentName() : "");
      }
      if (state.provider === "http") {
        return node.kind === "file" && !!node.url && urlKey(node.url) === state.currentUrlKey;
      }
      return false;
    }

    function filterActive() { return !!state.filter; }
    function nameHit(node) { return node.name.toLowerCase().indexOf(state.filter) !== -1; }
    function hasFilterMatch(node) {
      if (!state.filter) return true;
      if (nameHit(node)) return true;
      if (node.kind === "dir" && node.loaded) {
        for (var i = 0; i < node.children.length; i++) {
          if (hasFilterMatch(node.children[i])) return true;
        }
      }
      return false;
    }

    function makeTreeNote(text, isErr) {
      var d = document.createElement("div");
      d.className = "ft-note" + (isErr ? " error" : "");
      d.textContent = text;
      return d;
    }

    function renderChildNodes(container, children, depth, forceGroup) {
      var shown = 0;
      for (var i = 0; i < children.length; i++) {
        var node = children[i];
        var include;
        if (!filterActive()) include = true;
        else include = forceGroup || nameHit(node) || (node.kind === "dir" && hasFilterMatch(node));
        if (!include) continue;
        var childForce = filterActive() && (forceGroup || nameHit(node));
        container.appendChild(buildNodeEl(node, depth, childForce));
        shown++;
      }
      return shown;
    }

    function buildNodeEl(node, depth, forceGroup) {
      var wrap = document.createElement("div");
      wrap.className = "ft-item";
      wrap.setAttribute("role", "treeitem");
      var pad = 8 + depth * 14;

      if (node.kind === "dir") {
        var open = node.expanded || (filterActive() && node.loaded && hasFilterMatch(node));
        wrap.classList.add("ft-dir");
        if (open) wrap.classList.add("expanded");
        var btn = document.createElement("button");
        btn.type = "button";
        btn.className = "ft-row ft-dir-row";
        btn.style.paddingLeft = (pad + 2) + "px";
        btn.setAttribute("data-node-id", node.id);
        btn.setAttribute("aria-expanded", open ? "true" : "false");
        btn.innerHTML = '<span class="ft-chevron">' + ICON_CHEVRON + '</span><span class="ft-folder-ico">' + ICON_FOLDER + '</span><span class="ft-name"></span>';
        btn.querySelector(".ft-name").textContent = node.name;
        btn.title = node.name;
        wrap.appendChild(btn);
        if (open) {
          var group = document.createElement("div");
          group.className = "ft-children";
          group.setAttribute("role", "group");
          if (node.loading) {
            group.appendChild(makeTreeNote("加载中…", false));
          } else if (node.error) {
            group.appendChild(makeTreeNote("加载失败：" + node.error + "（再次点击文件夹重试）", true));
          } else if (!node.loaded) {
            group.appendChild(makeTreeNote("加载中…", false));
          } else if (!node.children.length) {
            group.appendChild(makeTreeNote("（没有 Markdown 文件）", false));
          } else {
            var n = renderChildNodes(group, node.children, depth + 1, forceGroup);
            if (filterActive() && !n) group.appendChild(makeTreeNote("没有匹配的文件", false));
          }
          wrap.appendChild(group);
        }
      } else {
        var cur = isCurrentFile(node);
        var row;
        if (node.url) {
          row = document.createElement("a");
          row.href = node.url;
        } else {
          row = document.createElement("button");
          row.type = "button";
        }
        row.className = "ft-row ft-file-row" + (cur ? " current" : "");
        row.style.paddingLeft = (pad + 1) + "px";
        row.setAttribute("data-node-id", node.id);
        row.innerHTML = '<span class="ft-mark" aria-hidden="true">M↓</span><span class="ft-name"></span>';
        row.querySelector(".ft-name").textContent = node.name;
        row.title = node.name;
        if (cur) row.setAttribute("aria-current", "page");
        wrap.appendChild(row);
      }
      return wrap;
    }

    function renderTree() {
      els.treeEl.textContent = "";
      state.filter = (els.searchEl && els.searchEl.value ? els.searchEl.value : "").trim().toLowerCase();
      var frag = document.createDocumentFragment();
      if (filterActive()) {
        var shown = renderChildNodes(frag, state.root.children, 0, false);
        if (!shown) frag.appendChild(makeTreeNote("没有匹配的文件", false));
      } else {
        renderChildNodes(frag, state.root.children, 0, false);
      }
      els.treeEl.appendChild(frag);
    }

    function addActionBtn(container, label, act, primary) {
      var b = document.createElement("button");
      b.type = "button";
      b.className = "file-btn" + (primary ? " primary" : "");
      b.setAttribute("data-file-act", act);
      b.textContent = label;
      container.appendChild(b);
    }

    function renderStatus() {
      var box = els.statusEl;
      box.textContent = "";
      if (state.status === "idle" || state.status === "loading") {
        var sp = document.createElement("div");
        sp.className = "file-spinner";
        box.appendChild(sp);
        var lt = document.createElement("div");
        lt.className = "file-status-text";
        lt.textContent = state.message || "正在读取当前文件夹…";
        box.appendChild(lt);
        return;
      }
      var txt = document.createElement("div");
      txt.className = "file-status-text";
      var actions = document.createElement("div");
      actions.className = "file-status-actions";
      if (state.status === "error") {
        txt.textContent = state.message || "读取目录失败";
        addActionBtn(actions, "重试", "refresh", false);
        if (state.provider === "fs") addActionBtn(actions, "选择文件夹", "choose-folder", true);
      } else if (state.status === "empty") {
        txt.textContent = state.message || "当前文件夹没有 Markdown 文件";
        addActionBtn(actions, "刷新", "refresh", false);
      } else if (state.status === "need-folder") {
        txt.textContent = state.message || "本地文件无法自动读取所在文件夹。请选择当前文件所在的文件夹，侧栏即可列出其中的 Markdown 文件。";
        addActionBtn(actions, "选择文件夹", "choose-folder", true);
      } else if (state.status === "need-permission") {
        var nm = state.pendingHandle && state.pendingHandle.name ? "「" + state.pendingHandle.name + "」" : "";
        txt.textContent = state.message || ("需要授权访问上次使用的文件夹" + nm + "。点击下方按钮恢复访问。");
        addActionBtn(actions, "恢复访问", "restore-folder", true);
        addActionBtn(actions, "选择其他文件夹", "choose-folder", false);
      } else {
        txt.textContent = state.message || "";
      }
      box.appendChild(txt);
      if (actions.children.length) box.appendChild(actions);
    }

    function renderFoot(readyTree) {
      var foot = els.footEl;
      foot.textContent = "";
      foot.removeAttribute("title");
      var show = false;
      var label = "";
      var actionLabel = "";
      var actionAct = "";
      if (state.provider === "http" && state.dirUrl && readyTree) {
        show = true;
        var p = "";
        try { p = safeDecode(new URL(state.dirUrl).pathname); } catch (e) { p = state.dirUrl; }
        label = (location.protocol === "file:" ? "本地目录：" : "目录：") + p;
        foot.title = state.dirUrl;
      } else if (state.provider === "gh" && state.ghInfo && readyTree) {
        show = true;
        var g = state.ghInfo;
        label = "GitHub · " + g.owner + "/" + g.repo + "@" + g.ref + (g.dirPath ? " / " + g.dirPath : "");
      } else if (state.provider === "fs" && state.fsHandle && (state.status === "ready" || state.status === "empty")) {
        show = true;
        label = "本地文件夹：" + (state.fsHandle.name || state.fsLabel || "");
        actionLabel = "更换";
        actionAct = "change-folder";
      }
      foot.hidden = !show;
      if (!show) return;
      var lbl = document.createElement("span");
      lbl.className = "file-foot-label";
      lbl.textContent = label;
      lbl.title = label;
      foot.appendChild(lbl);
      if (actionAct) {
        var b = document.createElement("button");
        b.type = "button";
        b.setAttribute("data-file-act", actionAct);
        b.textContent = actionLabel;
        foot.appendChild(b);
      }
    }

    function updateFilePanel() {
      var st = state;
      if (els.panelEl) els.panelEl.setAttribute("data-state", st.status);
      var readyTree = st.status === "ready" && st.root && st.root.loaded && st.root.children.length > 0;
      els.treeEl.hidden = !readyTree;
      els.statusEl.hidden = readyTree;
      if (readyTree) renderTree();
      else renderStatus();
      renderFoot(readyTree);
      if (els.searchEl) {
        els.searchEl.disabled = !readyTree;
        if (!readyTree) {
          els.searchEl.value = "";
          state.filter = "";
        }
      }
      if (els.sortEl) els.sortEl.disabled = !readyTree;
      if (ctx.setFilesCount) ctx.setFilesCount(readyTree ? st.root.children.length : 0, readyTree);
    }

    function onDocChanged() {
      updateFilePanel();
    }

    function startLocalAuto() {
      state.provider = "http";
      state.autoLocal = true;
      state.autoFailNote = "";
      state.fsHandle = null;
      try { state.dirUrl = new URL("./", location.href).href; } catch (e) { state.dirUrl = location.href; }
      state.currentUrlKey = urlKey(location.href);
      state.rootName = folderNameFromPath(state.dirUrl);
      state.rootLoader = function () { return fetchHttpDir(state.dirUrl); };
      reloadRoot();
    }

    function start() {
      if (location.protocol === "file:") {
        startLocalAuto();
        return;
      }
      if (location.protocol !== "http:" && location.protocol !== "https:") {
        setStatus("error", "当前页面地址不支持列出文件夹");
        return;
      }
      var gh = parseRawGh();
      if (gh) {
        state.provider = "gh";
        state.ghInfo = gh;
        state.rootName = gh.repo;
        state.rootLoader = function () {
          return fetchGhDir({ owner: gh.owner, repo: gh.repo, ref: gh.ref, path: gh.dirPath });
        };
        reloadRoot();
        return;
      }
      state.provider = "http";
      try { state.dirUrl = new URL("./", location.href).href; } catch (e) { state.dirUrl = location.href; }
      state.currentUrlKey = urlKey(location.href);
      state.rootName = folderNameFromPath(state.dirUrl);
      state.rootLoader = function () { return fetchHttpDir(state.dirUrl); };
      reloadRoot();
    }

    function handleClick(e) {
      var target = e.target;
      if (!target || typeof target.closest !== "function") return;

      var actBtn = target.closest("[data-file-act]");
      if (actBtn && els.panelEl && els.panelEl.contains(actBtn)) {
        var act = actBtn.getAttribute("data-file-act");
        if (act === "refresh") { e.preventDefault(); refreshAll(); }
        else if (act === "sort") { e.preventDefault(); toggleSort(); }
        else if (act === "choose-folder" || act === "change-folder") { e.preventDefault(); chooseFolder(); }
        else if (act === "restore-folder") { e.preventDefault(); restoreFolder(); }
        return;
      }

      var row = target.closest("[data-node-id]");
      if (!row || !els.treeEl.contains(row)) return;
      var node = state.nodeMap[row.getAttribute("data-node-id")];
      if (!node) return;
      if (node.kind === "dir") {
        e.preventDefault();
        if (node.expanded && !node.loaded) {
          if (!node.loading) loadDirChildren(node);
          return;
        }
        node.expanded = !node.expanded;
        if (node.expanded && !node.loaded && !node.loading) loadDirChildren(node);
        else updateFilePanel();
      } else if (!node.url) {
        e.preventDefault();
        openFsFile(node);
      }
      // HTTP / GitHub 文件链接保留原生跳转（支持 Ctrl / 中键 / 右键）
    }

    shadow.addEventListener("click", handleClick);
    if (els.searchEl) {
      els.searchEl.addEventListener("input", function () { updateFilePanel(); });
    }
    updateSortUi();

    return {
      start: start,
      onDocChanged: onDocChanged,
      refresh: refreshAll,
      toggleSort: toggleSort
    };
  }

  /* ============================================================
   * 阅读界面
   * ============================================================ */

  function buildApp(shadow, source, docName) {
    var styleEl = document.createElement("style");
    styleEl.textContent = APP_CSS;
    shadow.appendChild(styleEl);

    var wrap = document.createElement("div");
    wrap.innerHTML = APP_SKELETON;
    var app = wrap.firstElementChild;
    shadow.appendChild(app);

    function q(sel) { return app.querySelector(sel); }
    var article = q(".markdown-body");
    var rawView = q(".raw-view");
    var tocNav = q(".toc-nav");
    var tocNum = q(".toc-num");
    var filesNum = q(".files-num");
    var tocEmpty = q("[data-toc-empty]");
    var tocBtn = q(".toc-btn");
    var themeBtn = q('[data-act="theme"]');
    var rawBtn = q('[data-act="raw"]');
    var toTopBtn = q(".to-top");
    var progressBar = q(".progress-bar");
    var lightbox = q(".lightbox");
    var lightboxImg = lightbox.querySelector("img");
    var docNameEl = q(".doc-name");
    var tocPanelEl = q('[data-panel-body="toc"]');
    var filesPanelEl = q('[data-panel-body="files"]');
    var sideTabs = app.querySelectorAll(".side-tab");

    /* ---------- 主题 ---------- */
    var savedTheme = store.get(KEY_THEME, "");
    var theme = "light";

    function themeBg(t) { return t === "dark" ? "#0d1117" : "#ffffff"; }
    function applyTheme(t) {
      theme = t === "dark" ? "dark" : "light";
      app.setAttribute("data-theme", theme);
      document.documentElement.style.background = themeBg(theme);
      themeBtn.title = theme === "dark" ? "切换为浅色主题" : "切换为深色主题";
    }
    function toggleTheme() {
      applyTheme(theme === "dark" ? "light" : "dark");
      store.set(KEY_THEME, theme);
    }
    if (savedTheme === "light" || savedTheme === "dark") {
      applyTheme(savedTheme);
    } else {
      applyTheme(window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
      if (window.matchMedia) {
        try {
          var mq = window.matchMedia("(prefers-color-scheme: dark)");
          var mqHandler = function (ev) {
            var sv = store.get(KEY_THEME, "");
            if (sv !== "light" && sv !== "dark") applyTheme(ev.matches ? "dark" : "light");
          };
          if (mq.addEventListener) mq.addEventListener("change", mqHandler);
          else if (mq.addListener) mq.addListener(mqHandler);
        } catch (e) { /* 忽略 */ }
      }
    }

    /* ---------- 文档渲染状态 ---------- */
    var currentSource = "";
    var currentName = "";
    var rendered = null;
    var tocItems = [];
    var headingEls = [];
    var activeId = null;
    var rawActive = false;
    var pinnedActive = null;
    var tocOpen = false;
    var filePanel = null;
    var savedPanelPref = "";
    var activePanel = "toc";
    var panelChosenByUser = false;

    function buildToc() {
      tocNav.textContent = "";
      headingEls = tocItems.map(function (item) {
        var el = null;
        try { el = article.querySelector("#" + cssEscape(item.id)); } catch (e) { el = null; }
        return { item: item, el: el, link: null };
      });
      var minLevel = 6;
      tocItems.forEach(function (it) { if (it.level < minLevel) minLevel = it.level; });
      var frag = document.createDocumentFragment();
      headingEls.forEach(function (h) {
        var a = document.createElement("a");
        a.className = "toc-link";
        a.href = "#" + h.item.id;
        a.setAttribute("data-target", h.item.id);
        a.textContent = h.item.text;
        a.title = h.item.text;
        var depth = Math.max(0, Math.min(5, h.item.level - minLevel));
        a.style.paddingLeft = 10 + depth * 13 + "px";
        frag.appendChild(a);
        h.link = a;
      });
      tocNav.appendChild(frag);
      tocNum.textContent = String(tocItems.length);
      var hasToc = tocItems.length > 0;
      tocNum.hidden = !hasToc;
      tocNav.hidden = !hasToc;
      if (tocEmpty) tocEmpty.hidden = hasToc;
      tocNav.scrollTop = 0;
      activeId = null;
    }

    function setDocument(newSource, newName, opts) {
      opts = opts || {};
      currentSource = String(newSource === null || newSource === undefined ? "" : newSource);
      currentName = newName || "document.md";
      docNameEl.textContent = currentName;
      docNameEl.title = currentName;
      rawActive = false;
      pinnedActive = null;
      article.hidden = false;
      rawView.hidden = true;
      rawBtn.textContent = "查看原文";
      rawBtn.setAttribute("aria-pressed", "false");
      rawBtn.title = "查看原始 Markdown";
      rendered = renderDocument(currentSource);
      article.innerHTML = rendered.html;
      rawView.textContent = currentSource;
      tocItems = rendered.toc || [];
      buildToc();
      var firstH1 = null;
      for (var hi = 0; hi < tocItems.length; hi++) {
        if (tocItems[hi].level === 1) { firstH1 = tocItems[hi]; break; }
      }
      try {
        document.title = (firstH1 && firstH1.text) ? firstH1.text : currentName;
      } catch (e) { /* 忽略 */ }
      if (filePanel) filePanel.onDocChanged();
      if (opts.resetScroll) {
        try { window.scrollTo(0, 0); } catch (e) { /* 忽略 */ }
        updateScroll();
      }
    }

    /* ---------- 侧栏开合与面板切换 ---------- */
    function setTocOpen(open, persist) {
      tocOpen = !!open;
      app.classList.toggle("toc-open", tocOpen);
      tocBtn.setAttribute("aria-expanded", tocOpen ? "true" : "false");
      if (persist) store.set(KEY_TOC, tocOpen ? "1" : "0");
    }

    savedPanelPref = store.get(KEY_PANEL, "");
    if (savedPanelPref !== "toc" && savedPanelPref !== "files") savedPanelPref = "";

    function setPanel(name, persist) {
      name = name === "files" ? "files" : "toc";
      activePanel = name;
      for (var i = 0; i < sideTabs.length; i++) {
        var on = sideTabs[i].getAttribute("data-panel") === name;
        sideTabs[i].setAttribute("aria-selected", on ? "true" : "false");
        sideTabs[i].tabIndex = on ? 0 : -1;
      }
      tocPanelEl.hidden = name !== "toc";
      filesPanelEl.hidden = name !== "files";
      if (persist) {
        panelChosenByUser = true;
        savedPanelPref = name;
        store.set(KEY_PANEL, name);
      }
    }
    setPanel(savedPanelPref || "toc", false);

    setDocument(source, docName, { resetScroll: false });

    var savedToc = store.get(KEY_TOC, "");
    var initOpen = savedToc === "1" ? true : savedToc === "0" ? false : window.innerWidth >= 1080;
    setTocOpen(initOpen, false);

    /* ---------- 滚动进度 / 当前节 ---------- */
    function ensureTocVisible(link) {
      var navRect = tocNav.getBoundingClientRect();
      var r = link.getBoundingClientRect();
      if (r.top < navRect.top + 6) tocNav.scrollTop -= (navRect.top + 6 - r.top);
      else if (r.bottom > navRect.bottom - 6) tocNav.scrollTop += (r.bottom - navRect.bottom + 6);
    }

    function applyActive(id) {
      if (id === activeId) return;
      activeId = id;
      for (var k = 0; k < headingEls.length; k++) {
        var hh = headingEls[k];
        if (!hh.link) continue;
        var on = hh.item.id === id;
        hh.link.classList.toggle("active", on);
        if (on) ensureTocVisible(hh.link);
      }
    }

    function updateActive() {
      if (rawActive) return;
      if (pinnedActive !== null) {
        applyActive(pinnedActive);
        return;
      }
      var y = 90;
      var found = null;
      for (var i = 0; i < headingEls.length; i++) {
        var h = headingEls[i];
        if (!h.el) continue;
        var top = h.el.getBoundingClientRect().top;
        if (top <= y) found = h;
        else if (found) break;
      }
      applyActive(found ? found.item.id : null);
    }

    // 点击目录 / 锚点后固定高亮目标项，避免页尾位置不足以顶到阈值时高亮漂移
    function releaseActivePin() { pinnedActive = null; }
    window.addEventListener("wheel", releaseActivePin, { passive: true });
    window.addEventListener("touchstart", releaseActivePin, { passive: true });
    window.addEventListener("mousedown", releaseActivePin, { passive: true });
    window.addEventListener("keydown", releaseActivePin);

    function updateScroll() {
      var top = window.scrollY || document.documentElement.scrollTop || 0;
      var docH = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      var p = Math.min(1, Math.max(0, top / docH));
      progressBar.style.transform = "scaleX(" + p.toFixed(4) + ")";
      if (top > 480) toTopBtn.classList.add("show");
      else toTopBtn.classList.remove("show");
      if (top > 0 || !rawActive) updateActive();
    }

    var scrollTicking = false;
    function onScroll() {
      if (scrollTicking) return;
      scrollTicking = true;
      requestAnimationFrame(function () {
        scrollTicking = false;
        updateScroll();
      });
    }
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);

    /* ---------- 锚点跳转 ---------- */
    function decodeHash(h) {
      try { return decodeURIComponent(h); } catch (e) { return h; }
    }
    function findHeading(id) {
      for (var i = 0; i < headingEls.length; i++) {
        if (headingEls[i].item.id === id && headingEls[i].el) return headingEls[i].el;
      }
      return null;
    }
    function findElementById(id) {
      var el = findHeading(id);
      if (el) return el;
      try { el = article.querySelector("#" + cssEscape(id)); } catch (e) { el = null; }
      return el;
    }
    function scrollToHash(id, instant) {
      var el = findElementById(id);
      if (!el) return false;
      var isHeading = /^H[1-6]$/.test(el.tagName);
      var top = el.getBoundingClientRect().top + (window.scrollY || document.documentElement.scrollTop || 0) - (isHeading ? 64 : 76);
      top = Math.max(0, top);
      try {
        window.scrollTo({ top: top, behavior: instant ? "auto" : "smooth" });
      } catch (e) {
        window.scrollTo(0, top);
      }
      return true;
    }
    function jumpToId(id, instant) {
      if (rawActive) setRaw(false, true);
      var ok = scrollToHash(id, instant);
      if (!ok) {
        pinnedActive = null;
        return false;
      }
      var el = findElementById(id);
      if (el && /^H[1-6]$/.test(el.tagName)) {
        pinnedActive = id;
        applyActive(id);
      } else {
        pinnedActive = null;
      }
      return true;
    }
    function replaceHash(id) {
      try {
        history.replaceState(null, "", "#" + encodeURIComponent(id));
      } catch (e) { /* file:// 或受限环境忽略 */ }
    }

    /* ---------- 原文 / 渲染切换 ---------- */
    function setRaw(on, skipRatioRestore) {
      on = !!on;
      if (on === rawActive) return;
      var max0 = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      var ratio = (window.scrollY || 0) / max0;
      rawActive = on;
      pinnedActive = null;
      article.hidden = on;
      rawView.hidden = !on;
      rawBtn.textContent = on ? "查看渲染" : "查看原文";
      rawBtn.setAttribute("aria-pressed", on ? "true" : "false");
      rawBtn.title = on ? "返回渲染后的阅读视图" : "查看原始 Markdown 文本";
      if (on) rawView.textContent = currentSource;
      requestAnimationFrame(function () {
        if (!skipRatioRestore) {
          var max1 = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
          window.scrollTo(0, Math.round(ratio * max1));
        }
        updateScroll();
      });
    }

    /* ---------- 代码复制 ---------- */
    function legacyCopy(text) {
      try {
        var ta = document.createElement("textarea");
        ta.value = text;
        ta.setAttribute("readonly", "");
        ta.style.cssText = "position:fixed;left:-9999px;top:0;opacity:0;";
        (document.body || document.documentElement).appendChild(ta);
        ta.focus();
        ta.select();
        try { ta.setSelectionRange(0, ta.value.length); } catch (e) { /* 忽略 */ }
        var ok = document.execCommand("copy");
        if (ta.parentNode) ta.parentNode.removeChild(ta);
        return ok;
      } catch (e) {
        return false;
      }
    }
    function copyText(text) {
      return new Promise(function (resolve) {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(text).then(function () { resolve(true); }, function () { resolve(legacyCopy(text)); });
        } else {
          resolve(legacyCopy(text));
        }
      });
    }
    function flashCopied(btn) {
      if (btn._mdTimer) clearTimeout(btn._mdTimer);
      if (!btn.getAttribute("data-label")) btn.setAttribute("data-label", btn.textContent);
      var label = btn.getAttribute("data-label");
      btn.classList.add("copied");
      btn.textContent = "已复制";
      btn._mdTimer = setTimeout(function () {
        btn.classList.remove("copied");
        btn.textContent = label;
        btn.removeAttribute("data-label");
        btn._mdTimer = null;
      }, 1600);
    }

    /* ---------- 图片灯箱 ---------- */
    function openLightbox(img) {
      lightboxImg.src = img.currentSrc || img.src || "";
      lightboxImg.alt = img.alt || "";
      lightbox.hidden = false;
    }
    function closeLightbox() {
      lightbox.hidden = true;
      lightboxImg.removeAttribute("src");
    }

    /* ---------- 事件委托 ---------- */
    shadow.addEventListener("click", function (e) {
      var target = e.target;
      if (!target || typeof target.closest !== "function") return;

      var copyBtn = target.closest("[data-copy]");
      if (copyBtn) {
        var block = copyBtn.closest(".code-block");
        var codeEl = block ? block.querySelector("code") : null;
        if (codeEl) {
          copyText(codeEl.textContent).then(function (ok) {
            if (ok) {
              flashCopied(copyBtn);
            } else {
              copyBtn.textContent = "复制失败";
              setTimeout(function () {
                if (copyBtn.getAttribute("data-label")) return;
                copyBtn.textContent = "复制代码";
              }, 1400);
            }
          });
        }
        return;
      }

      var tabBtn = target.closest(".side-tab");
      if (tabBtn) {
        setPanel(tabBtn.getAttribute("data-panel"), true);
        return;
      }

      var actEl = target.closest("[data-act]");
      if (actEl) {
        var act = actEl.getAttribute("data-act");
        if (act === "toc") setTocOpen(!tocOpen, true);
        else if (act === "close-toc") setTocOpen(false, true);
        else if (act === "theme") toggleTheme();
        else if (act === "raw") setRaw(!rawActive);
        else if (act === "top") {
          try { window.scrollTo({ top: 0, behavior: "smooth" }); } catch (err) { window.scrollTo(0, 0); }
        }
        return;
      }

      // 目录项：Shadow DOM 内锚点不会触发浏览器原生跳转，这里手动滚动
      var tocLink = target.closest("a[data-target]");
      if (tocLink && tocNav.contains(tocLink)) {
        e.preventDefault();
        var targetId = tocLink.getAttribute("data-target");
        if (targetId) {
          if (jumpToId(targetId, false)) replaceHash(targetId);
          if (window.innerWidth <= 960) setTocOpen(false, false);
        }
        return;
      }

      if (target.closest(".lightbox")) {
        closeLightbox();
        return;
      }

      if (target.tagName === "IMG" && article.contains(target) && !target.closest("a")) {
        openLightbox(target);
        return;
      }

      // Shadow DOM 内锚点不会触发浏览器原生跳转，这里统一接管
      var a = target.closest("a[href]");
      if (a && article.contains(a)) {
        var href = a.getAttribute("href") || "";
        if (href.charAt(0) === "#") {
          e.preventDefault();
          var id = decodeHash(href.slice(1));
          if (id && jumpToId(id, false)) replaceHash(id);
        }
      }
    });

    window.addEventListener("keydown", function (e) {
      if (e.key !== "Escape") return;
      if (!lightbox.hidden) { closeLightbox(); return; }
      if (tocOpen && window.innerWidth <= 960) setTocOpen(false, false);
    });

    /* ---------- 菜单命令 ---------- */
    if (typeof GM_registerMenuCommand === "function") {
      try {
        GM_registerMenuCommand("切换浅色 / 深色主题", function () { toggleTheme(); });
        GM_registerMenuCommand("显示 / 隐藏侧栏", function () { setTocOpen(!tocOpen, true); });
        GM_registerMenuCommand("切换侧栏视图（文件 / 目录）", function () { setPanel(activePanel === "files" ? "toc" : "files", true); });
        GM_registerMenuCommand("切换文件名排序（正序 / 倒序）", function () {
          if (filePanel) filePanel.toggleSort();
        });
        GM_registerMenuCommand("切换原文 / 渲染视图", function () { setRaw(!rawActive); });
      } catch (e) { /* 忽略 */ }
    }

    /* ---------- 侧栏文件树 ---------- */
    filePanel = createFilePanel({
      shadow: shadow,
      els: {
        panelEl: filesPanelEl,
        treeEl: q(".file-tree"),
        statusEl: q(".file-status"),
        footEl: q(".file-foot"),
        searchEl: q(".file-search"),
        sortEl: q(".sort-btn"),
        noticeEl: q(".file-notice")
      },
      getCurrentName: function () { return currentName; },
      openLocalFile: function (text, name) {
        setDocument(text, name, { resetScroll: true });
        try {
          if (history.replaceState) history.replaceState(null, "", location.href.split("#")[0]);
        } catch (e) { /* 忽略 */ }
      },
      closeSidebarOnMobile: function () {
        if (window.innerWidth <= 960) setTocOpen(false, false);
      },
      onFirstReady: function () {
        if (!panelChosenByUser && !savedPanelPref) setPanel("files", false);
      },
      setFilesCount: function (count, show) {
        filesNum.textContent = String(count);
        filesNum.hidden = !show;
      }
    });

    function afterMount() {
      requestAnimationFrame(function () {
        updateScroll();
        var h = location.hash;
        if (h && h.length > 1) {
          var id = decodeHash(h.slice(1));
          if (id) jumpToId(id, true);
          updateScroll();
        }
        if (filePanel) filePanel.start();
      });
    }

    return {
      app: app,
      rendered: rendered,
      afterMount: afterMount,
      getThemeBg: function () { return themeBg(theme); }
    };
  }

  /* ============================================================
   * 页面接管流程
   * ============================================================ */

  var TEST_MODE = false;
  try {
    TEST_MODE = /[?&]mdreader_test=1(?:&|$)/.test(location.search || "");
  } catch (e) { TEST_MODE = false; }

  var earlyStyle = null;
  var booted = false;

  function isMarkdownTarget() {
    var ct = "";
    try { ct = String(document.contentType || "").toLowerCase(); } catch (e) { ct = ""; }
    var path = "";
    try { path = location.pathname || ""; } catch (e) { path = ""; }
    var byExt = MD_PATH_RE.test(path);
    var byType = ct.indexOf("markdown") !== -1;
    if (!byExt && !byType) return false;
    // 站点返回 HTML / XML 页面（例如 GitHub blob 页、文档站的同名路由）时不接管
    if (ct.indexOf("html") !== -1 || ct.indexOf("xml") !== -1) return false;
    return true;
  }

  function extractSource() {
    var body = document.body;
    if (!body) return "";
    var kids = body.children;
    if (kids.length === 1 && kids[0].tagName === "PRE") {
      return kids[0].textContent || "";
    }
    return body.textContent || "";
  }

  function getDocName() {
    try {
      var p = decodeURIComponent(location.pathname || "");
      var seg = p.split("/").filter(Boolean).pop();
      if (seg) return seg;
    } catch (e) { /* 忽略 */ }
    try { return location.hostname || "document.md"; } catch (e) { return "document.md"; }
  }

  function guessThemeBg() {
    var saved = store.get(KEY_THEME, "");
    var dark = saved === "dark" || (saved !== "light" && window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches);
    return dark ? "#0d1117" : "#ffffff";
  }

  function injectEarlyHide() {
    if (earlyStyle && earlyStyle.parentNode) return true;
    var root = document.documentElement;
    if (!root) return false;
    earlyStyle = document.createElement("style");
    earlyStyle.id = "md-reader-early-hide";
    earlyStyle.textContent = "html{background:" + guessThemeBg() + " !important;visibility:hidden !important}";
    (document.head || root).appendChild(earlyStyle);
    return true;
  }

  function removeEarlyHide() {
    if (earlyStyle && earlyStyle.parentNode) earlyStyle.parentNode.removeChild(earlyStyle);
    earlyStyle = null;
  }

  function mount(source, docName) {
    var old = document.getElementById(HOST_ID);
    if (old && old.parentNode) old.parentNode.removeChild(old);
    var host = document.createElement("div");
    host.id = HOST_ID;
    var shadow = host.attachShadow({ mode: "open" });
    var ui = buildApp(shadow, source, docName);

    var body = document.body;
    if (body) {
      while (body.firstChild) body.removeChild(body.firstChild);
      body.appendChild(host);
      body.removeAttribute("class");
      body.removeAttribute("style");
      body.style.margin = "0";
      body.style.padding = "0";
    } else {
      document.documentElement.appendChild(host);
    }
    document.documentElement.style.background = ui.getThemeBg();
    removeEarlyHide();
    ui.afterMount();
    return ui;
  }

  function boot() {
    if (booted) return;
    if (!isMarkdownTarget()) { removeEarlyHide(); return; }
    try {
      var source = extractSource();
      var ui = mount(source, getDocName());
      booted = true;
      try {
        // 供调试：在控制台可见的宿主标记
        ui.app.setAttribute("data-md-reader", "ready");
      } catch (e) { /* 忽略 */ }
    } catch (err) {
      removeEarlyHide();
      try { console.error("[Markdown Reader]", err); } catch (e) { /* 忽略 */ }
    }
  }

  function init() {
    if (TEST_MODE) return;
    registerSiteToggleMenu();
    if (!isSiteEnabled()) return;
    var target = false;
    try { target = isMarkdownTarget(); } catch (e) { target = false; }
    if (!target) return;

    // 尽量在解析前隐藏原始文本，避免闪烁
    if (!injectEarlyHide()) {
      try {
        var mo = new MutationObserver(function () {
          if (injectEarlyHide()) {
            try { mo.disconnect(); } catch (e) { /* 忽略 */ }
          }
        });
        mo.observe(document, { childList: true });
      } catch (e) { /* 忽略 */ }
    }
    // 兜底：极端情况下三秒后仍未接管则恢复显示
    setTimeout(function () {
      if (!booted && !document.getElementById(HOST_ID)) removeEarlyHide();
    }, 3000);

    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", boot, { once: true });
    } else {
      boot();
    }
  }

  if (TEST_MODE) {
    window.__mdReader = {
      render: renderDocument,
      highlight: highlight,
      sanitize: sanitizeHtmlFragment,
      isMarkdownTarget: isMarkdownTarget,
      mount: function (source, docName) { return mount(source, docName || "test.md"); }
    };
  }

  init();
})();
