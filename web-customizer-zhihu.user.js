// ==UserScript==
// @name         网页助手 · 知乎
// @namespace    https://github.com/spirodelazz/web-customizer-userjs#zhihu
// @version      2.60.0
// @description  网页助手知乎专版：隐藏左右侧栏、自定义中间内容宽度（默认 850px 居中，支持按页面覆盖）、左侧导航永久隐藏并保留右下角创作按钮、全页面默认收起回答、双击或左键两侧快捷收起、简约卡片式分隔与可选阅读排版；可选展开问题描述、移除未登录弹窗、净化搜索与高亮链接、站外直链，以及本地屏蔽用户 / 关键词 / 视频 / 文章 / 想法 / 盐选等内容。
// @author       spirodelazz
// @homepageURL  https://github.com/spirodelazz/web-customizer-userjs
// @supportURL   https://github.com/spirodelazz/web-customizer-userjs/issues
// @source       https://github.com/spirodelazz/web-customizer-userjs/
// @downloadURL  https://raw.githubusercontent.com/spirodelazz/web-customizer-userjs/main/web-customizer-zhihu.user.js
// @updateURL    https://raw.githubusercontent.com/spirodelazz/web-customizer-userjs/main/web-customizer-zhihu.user.js
// @match        *://*.zhihu.com/*
// @run-at       document-start
// @noframes
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_registerMenuCommand
// @grant        unsafeWindow
// @license      MIT
// ==/UserScript==

(function () {
  "use strict";
  var WB_TARGET_ID = "zhihu";
  var WB_CSS_BACK_TO_TOP = "";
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

  // 路径排除规则：每行一个前缀或通配（/S/*、/question/*），不区分主机名
  function sanitizePaths(v) {
    var seen = {}, out = [];
    (Array.isArray(v) ? v : []).forEach(function (x) {
      var t = String(x || "").trim();
      if (!t) return;
      if (t.charAt(0) !== "/") t = "/" + t;
      if (t.length > 1 && t.charAt(t.length - 1) === "/") t = t.slice(0, -1);
      if (!t || seen[t]) return;
      seen[t] = true;
      out.push(t);
    });
    return out;
  }

  function pathMatchesPattern(pathname, pattern) {
    var p = String(pathname || "");
    var pat = String(pattern || "").trim();
    if (!p || !pat) return false;
    if (pat === "*") return true;
    if (pat.charAt(0) !== "/") pat = "/" + pat;
    if (pat.length > 1 && pat.charAt(pat.length - 1) === "/") pat = pat.slice(0, -1);
    if (pat.indexOf("*") !== -1) {
      var re = new RegExp("^" + pat.split("*").map(escapeReg).join(".*") + "$");
      return re.test(p);
    }
    return p === pat || p.indexOf(pat + "/") === 0;
  }

  function isLocalIpv4(h) {
    var m = h.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
    if (!m) return false;
    var parts = [+m[1], +m[2], +m[3], +m[4]];
    for (var i = 0; i < parts.length; i++) {
      if (!isFinite(parts[i]) || parts[i] < 0 || parts[i] > 255) return false;
    }
    var a = parts[0], b = parts[1];
    return a === 127 || a === 10 || a === 0 ||
      (a === 192 && b === 168) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 169 && b === 254);
  }

  function isLocalIpv6(raw) {
    var s = raw.replace(/^\[|\]$/g, "").toLowerCase();
    var zone = s.indexOf("%");
    if (zone >= 0) s = s.slice(0, zone);
    if (!s || s.indexOf(":") < 0) return false;
    var mapped4 = s.match(/^::(?:ffff:)?(\d{1,3}(?:\.\d{1,3}){3})$/);
    if (mapped4) return isLocalIpv4(mapped4[1]);
    var halves = s.split("::");
    if (halves.length > 2) return false;
    var left = halves[0] ? halves[0].split(":") : [];
    var right = halves.length === 2 && halves[1] ? halves[1].split(":") : [];
    if (halves.length === 1 && left.length !== 8) return false;
    if (left.length + right.length > 8) return false;
    var groups = left.concat(new Array(8 - left.length - right.length).fill("0"), right);
    var nums = [];
    for (var i = 0; i < groups.length; i++) {
      if (!/^[0-9a-f]{1,4}$/.test(groups[i])) return false;
      nums.push(parseInt(groups[i], 16));
    }
    var allZero = true, loopback = true;
    for (var j = 0; j < 8; j++) {
      if (nums[j] !== 0) allZero = false;
      if (nums[j] !== (j === 7 ? 1 : 0)) loopback = false;
    }
    if (allZero || loopback) return true;
    // IPv4-mapped ::ffff:a.b.c.d 的十六进制形式
    if (nums[0] === 0 && nums[1] === 0 && nums[2] === 0 && nums[3] === 0 &&
        nums[4] === 0 && nums[5] === 0xffff) {
      var ipv4 = [(nums[6] >> 8) & 255, nums[6] & 255, (nums[7] >> 8) & 255, nums[7] & 255].join(".");
      return isLocalIpv4(ipv4);
    }
    return (nums[0] & 0xfe00) === 0xfc00 || (nums[0] & 0xffc0) === 0xfe80;
  }

  // 本机 / 内网地址：所有功能一律禁用（本地开发页面不受脚本干扰）
  function isLocalHostname(host) {
    var h = String(host || "").trim().toLowerCase();
    h = h.replace(/\.+$/, "");
    if (!h) return false;
    if (h === "localhost" || h.slice(-10) === ".localhost") return true;
    if (h.slice(-6) === ".local" || h.slice(-4) === ".lan" || h.slice(-5) === ".home" ||
        h.slice(-5) === ".arpa") return true;
    if (isLocalIpv4(h)) return true;
    return isLocalIpv6(h);
  }

  function parseFiniteNumber(raw) {
    if (typeof raw === "number") return isFinite(raw) ? raw : null;
    if (typeof raw === "string" && raw.trim() !== "") {
      var n = Number(raw);
      return isFinite(n) ? n : null;
    }
    return null;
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

  // 文本列表（屏蔽用户 / 屏蔽关键词等）：保留大小写，压缩空白，按不区分大小写去重
  function sanitizeTextList(v) {
    var seen = Object.create(null), out = [];
    var list = Array.isArray(v) ? v : (typeof v === "string" ? v.split(/\n+/) : []);
    list.forEach(function (x) {
      var t = String(x || "")
        .replace(/[\u200B-\u200F\u202A-\u202E\u2060\u2066-\u2069\uFEFF]/g, "")
        .replace(/\s+/g, " ")
        .trim();
      var key = t.toLowerCase();
      if (t && !seen[key]) { seen[key] = true; out.push(t); }
    });
    return out;
  }

  function parseTextLines(text) {
    return sanitizeTextList(String(text || "").split(/\n+/));
  }

  function clamp(v, min, max) { return Math.min(Math.max(v, min), max); }

  // 旧版黑名单迁移用：hosts 作用域与黑名单任一条目有交集即视为命中。
  // 双向匹配（作用域在条目内，或条目是作用域的子域名），例如 hosts ["zhihu.com"]
  // 命中黑名单 "www.zhihu.com"；站点专属模块没有可编辑黑名单，旧配置里对该站点的
  // 拉黑按「关闭该模块」回收。
  function hostListHitsPatterns(hosts, patterns) {
    var list = sanitizeList(patterns);
    if (!Array.isArray(hosts) || !hosts.length || !list.length) return false;
    for (var i = 0; i < hosts.length; i++) {
      for (var j = 0; j < list.length; j++) {
        if (hostMatchesPattern(hosts[i], list[j]) || hostMatchesPattern(list[j], hosts[i])) {
          return true;
        }
      }
    }
    return false;
  }

  /* ---------------- 模块设置配置校验 ---------------- */
  function findSettingSpec(def, key) {
    var list = (def && def.settings) || [];
    for (var i = 0; i < list.length; i++) {
      if (list[i].key === key) return list[i];
    }
    return null;
  }

  // 布尔值兼容解析：布尔 / 0 / 1 / "true" / "false" 等；无法识别返回 null。
  // 旧版开关与布尔设置可能存成 0/1 或字符串，加载时统一经这里转换。
  function parseBoolCompat(raw) {
    if (typeof raw === "boolean") return raw;
    if (raw === 1 || raw === 0) return raw === 1;
    if (typeof raw === "string") {
      var s = raw.trim().toLowerCase();
      if (s === "1" || s === "true") return true;
      if (s === "0" || s === "false") return false;
    }
    return null;
  }

  // 悬浮球位置归一：仅接受 { left, top } 且两个坐标能转成有限数字（容忍旧版字符串数字）。
  // 旧配置里缺失、结构不符或损坏的位置返回 null，由调用方回退默认位置，避免 NaNpx 让球定位失效。
  function sanitizeBallPos(raw) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
    function num(v) {
      if (typeof v === "number") return isFinite(v) ? v : null;
      if (typeof v === "string" && v.trim() !== "") {
        var n = Number(v);
        return isFinite(n) ? n : null;
      }
      return null;
    }
    var left = num(raw.left), top = num(raw.top);
    if (left === null || top === null) return null;
    return { left: left, top: top };
  }

  // 按设置声明校验单个值：非法输入回退 fallback；数字越界夹取到 [min, max]。
  // spec.type：number（默认）/ boolean（存 true/false，兼容旧版 0/1 存储）/
  // select（限定 options）/ list（多行文本字符串数组）。
  // 返回 { value, fixed }：fixed 表示该值不是原样生效（面板据此提示已修正项数）。
  function normalizeSettingValue(spec, raw, fallback) {
    if (raw === undefined || raw === null) return { value: fallback, fixed: false };
    var type = (spec && spec.type) || "number";
    if (type === "list") {
      if (Array.isArray(raw) || typeof raw === "string") {
        return { value: sanitizeTextList(raw), fixed: false };
      }
      return { value: sanitizeTextList(fallback), fixed: true };
    }
    if (typeof raw === "string" && raw.trim() === "") return { value: fallback, fixed: true };
    if (type === "boolean") {
      var b = parseBoolCompat(raw);
      if (b === null) return { value: !!fallback, fixed: true };
      return { value: b, fixed: false };
    }
    if (type === "select") {
      var opts = (spec && spec.options) || [];
      for (var i = 0; i < opts.length; i++) {
        if (String(opts[i].value) === String(raw)) return { value: opts[i].value, fixed: false };
      }
      return { value: fallback, fixed: true };
    }
    var v = parseFiniteNumber(raw);
    if (v === null) return { value: fallback, fixed: true };
    var fixed = false;
    if (spec) {
      if (typeof spec.min === "number" && v < spec.min) { v = spec.min; fixed = true; }
      if (typeof spec.max === "number" && v > spec.max) { v = spec.max; fixed = true; }
    }
    return { value: v, fixed: fixed };
  }

  // 浏览器里恒为 false；Node 里 require 得到同一批函数供单测使用
  if (typeof module === "object" && module.exports) {
    module.exports = {
      escapeReg: escapeReg,
      hostMatchesPattern: hostMatchesPattern,
      sanitizePaths: sanitizePaths,
      pathMatchesPattern: pathMatchesPattern,
      isLocalHostname: isLocalHostname,
      sanitizeList: sanitizeList,
      parseLines: parseLines,
      sanitizeTextList: sanitizeTextList,
      parseTextLines: parseTextLines,
      clamp: clamp,
      parseFiniteNumber: parseFiniteNumber,
      hostListHitsPatterns: hostListHitsPatterns,
      parseBoolCompat: parseBoolCompat,
      sanitizeBallPos: sanitizeBallPos,
      findSettingSpec: findSettingSpec,
      normalizeSettingValue: normalizeSettingValue
    };
  }

  /* ==========================================================
   * 二、模块框架：注册表 + 命名空间配置 + 站点判定
   * ----------------------------------------------------------
   * 每个功能模块通过 defineModule 注册，拥有：
   *   - 独立的配置命名空间 config.modules[id]（开关/黑名单/专属设置）
   *   - 独立的站点判定（本模块黑名单 + 声明式作用域 hosts 两层）
   *   - 独立的面板区块（自动生成，无需改面板代码）
   * 声明 hosts 的模块为站点专属：仅命中作用域名时生效，且不设本模块黑名单——
   * 对这类模块，唯一可填的黑名单条目就是作用域自身，等价于模块开关
   * 模块之间不互相引用状态，仅共享框架提供的基础设施。
   * ========================================================== */
  var MODULE_DEFS = [];
  var WB_MENU_ITEMS = []; // 模块可声明的油猴菜单项，避免平台专版引用未打入的符号

  /**
   * @typedef {Object} ModuleDef
   * @property {string} id 配置命名空间 / 模块唯一标识（[A-Za-z0-9_]+）
   * @property {string} label 面板显示名
   * @property {string} [icon] 面板图标 key
   * @property {string[]} [hosts] 站点专属作用域；缺省为全站模块
   * @property {Object<string, *>} [defaults] 默认配置字段
   * @property {Array<Object>} [settings] 面板设置声明（key/label/type/min/max/step/options）
   * @property {Function} [migrate] (m, ctx) 旧配置迁移钩子
   * @property {Function} [activate] 激活并返回清理函数
   * @property {Function} [deactivate] 额外停用收尾
   * @property {Function} [refresh] 配置 / 路由变化后的即时刷新
   * @property {Function} [onScroll] 页面滚动钩子（仅激活时派发）
   * @property {Function} [onResize] 视口尺寸变化钩子（仅激活时派发）
   * @property {Array<Object>} [actions] 面板动作按钮（id/label/run）
   */
  function defineModule(def) {
    MODULE_DEFS.push(def);
    return def;
  }

  var STORAGE_KEY = "wb_web_customizer_config_v2";                   // 当前使用的存储键（v2 模块化结构）
  var LEGACY_KEYS = ["wb_web_customizer_config_v1", "wb_backtop_config_v1"]; // 历史存储键，首次读取时自动迁移
  var CONFIG_SCHEMA = 3; // 配置结构修订号：低于它的旧配置做一次性迁移（如知乎默认宽度 800→850、X 主栏 0→720）
  var BALL_SIZE = 44;
  var RING_RADIUS = 20;
  var RING_LEN = 2 * Math.PI * RING_RADIUS;
  // 通用回到顶部脚本与平台专版可能同页安装：前者使用独立宿主共存，后者按互斥的
  // @match 域名运行并继续共用原宿主 id（同一变体重复加载时仍由 init 让位）
  var HOST_ID = WB_TARGET_ID === "backtotop"
    ? "wb-customizer-shadow-host-backtotop"
    : "wb-customizer-shadow-host";

  var shadow = null, ball = null, ringBar = null, panel = null, toastEl = null;
  var toastTimer = null;
  var config = null; // init 时加载
  var scrollSeq = 0; // 页面滚动序号：拖拽层用它判定「这次按下与抬起之间是否夹着滚动」
  var lastScrollAt = 0; // 最近一次滚动时间戳：布局改写类模块用它避开用户滚动中的页面
  var guardSelfAt = 0; // 最近一次由我们自己发起的回顶（防跳顶模块据此放行）

  // 旧版兼容：站点专属模块没有模块黑名单，旧配置里对作用域站点的拉黑按「关闭该模块」回收
  function legacyHostsDisabled(def, patterns) {
    return !!(def && def.hosts && hostListHitsPatterns(def.hosts, patterns));
  }

  // 归一化：确保每个已注册模块的命名空间存在且字段齐全，未知名单一律丢弃。
  // 同时回收早期版本的遗留字段：全局黑名单、站点专属模块的旧黑名单；
  // 模块专属的旧配置迁移由 defineModule({ migrate(m, ctx) }) 钩子自行处理，
  // 框架只负责调用钩子与通用的默认值 / 开关 / 黑名单归一。
  function normalizeConfig(saved) {
    saved = saved && typeof saved === "object" ? saved : {};
    var legacyGlobal = sanitizeList(saved.globalBlacklist);
    var upgrading = saved.schema !== CONFIG_SCHEMA;
    var out = {
      schema: CONFIG_SCHEMA,
      debug: saved.debug === true,
      theme: (saved.theme === "light" || saved.theme === "dark" || saved.theme === "auto")
        ? saved.theme : "auto",
      modules: {}
    };
    MODULE_DEFS.forEach(function (def) {
      var s = (saved.modules && saved.modules[def.id] && typeof saved.modules[def.id] === "object")
        ? saved.modules[def.id] : {};
      // 浅拷贝一层：迁移钩子可安全改写 / 删除原始模块字段，不影响传入配置对象
      var raw = {};
      for (var rk in s) {
        if (Object.prototype.hasOwnProperty.call(s, rk)) raw[rk] = s[rk];
      }
      if (typeof def.migrate === "function") {
        try {
          var migrated = def.migrate(raw, {
            schema: saved.schema,
            upgrading: upgrading,
            legacy: saved,
            legacyModules: (saved.modules && typeof saved.modules === "object")
              ? saved.modules : {},
            legacyGlobalBlacklist: legacyGlobal,
            hostsHit: function (patterns) { return legacyHostsDisabled(def, patterns); }
          });
          if (migrated && typeof migrated === "object") raw = migrated;
        } catch (e) { /* 单个模块迁移异常不影响其它模块 */ }
      }
      s = raw;
      // 只保留模块声明过的设置键（历史遗留字段如 dicePos 迁移后自动丢弃）；
      // 开关兼容旧版 0/1 / 字符串布尔值，无法识别或缺失时默认启用
      var enabled = parseBoolCompat(s.enabled);
      var m = { enabled: enabled === null ? true : enabled };
      if (def.hosts) {
        // 旧版全局 / 模块黑名单命中作用域站点：等价关闭本模块
        if (legacyHostsDisabled(def, legacyGlobal) || legacyHostsDisabled(def, s.blacklist)) {
          m.enabled = false;
        }
        // 站点模块可按页面路径细粒度排除（保留大小写，如 /S/*、/question/*）
        m.excludePaths = sanitizePaths(s.excludePaths);
      } else {
        // 全站模块：旧版全局黑名单并入本模块黑名单
        m.blacklist = sanitizeList((Array.isArray(s.blacklist) ? s.blacklist : []).concat(legacyGlobal));
      }
      var d = def.defaults || {};
      for (var mk in d) {
        if (!Object.prototype.hasOwnProperty.call(d, mk)) continue;
        var spec = findSettingSpec(def, mk);
        // 声明了 settings spec 的数值项在读入时就按 min/max 夹取；其余字段保持原值
        if (spec) {
          m[mk] = normalizeSettingValue(spec, s[mk], d[mk]).value;
        } else if (typeof d[mk] === "number") {
          // 未在面板声明的数字字段（如 showThreshold）：同样归一到有限数字，
          // 旧版存的字符串数字、null 或非法值不会在运行时退化
          var nv = parseFiniteNumber(s[mk]);
          m[mk] = nv === null ? d[mk] : nv;
        } else {
          m[mk] = (s[mk] !== undefined) ? s[mk] : d[mk];
        }
      }
      out.modules[def.id] = m;
    });
    return out;
  }

  // 旧版（v1 扁平结构）→ v2 模块化结构
  function migrateLegacy(o) {
    o = o && typeof o === "object" ? o : {};
    var f = o.features || {};
    // 阈值 0 是合法配置（始终显示悬浮球），不能用 `|| 200` 会把它改回 200
    var thRaw = o.showThreshold;
    var th = 200;
    if (thRaw !== undefined && thRaw !== null && thRaw !== "") {
      var n = parseFiniteNumber(thRaw);
      if (n !== null) th = n;
    }
    // v1 开关兼容 0/1 / 字符串布尔；缺失或其他值默认启用
    function feat(v) {
      var b = parseBoolCompat(v);
      return b === null ? true : b;
    }
    return normalizeConfig({
      theme: o.theme,
      debug: o.debug,
      // v1 的全局黑名单与模块黑名单一并回收（由 normalizeConfig 按模块分流）
      globalBlacklist: o.blacklist || [],
      modules: {
        backToTop: {
          enabled: feat(f.backToTop),
          showThreshold: th,
          btnPos: o.btnPos || null
        },
        biliRandom: {
          enabled: feat(f.biliRandom)
        }
      }
    });
  }

  // 多个旧版键并存时合并：较新的主配置覆盖较早的独立键，对象字段按一层合并
  // （避免丢失较早键独有的阈值 / 悬浮球位置）
  function mergeLegacyConfigs(older, newer) {
    if (!older) return newer;
    if (!newer) return older;
    var out = {}, k, j;
    for (k in older) if (Object.prototype.hasOwnProperty.call(older, k)) out[k] = older[k];
    for (k in newer) {
      if (!Object.prototype.hasOwnProperty.call(newer, k)) continue;
      var ov = out[k], nv = newer[k];
      if (ov && nv && typeof ov === "object" && typeof nv === "object" &&
          !Array.isArray(ov) && !Array.isArray(nv)) {
        var mixed = {};
        for (j in ov) if (Object.prototype.hasOwnProperty.call(ov, j)) mixed[j] = ov[j];
        for (j in nv) if (Object.prototype.hasOwnProperty.call(nv, j)) mixed[j] = nv[j];
        out[k] = mixed;
      } else {
        out[k] = nv;
      }
    }
    return out;
  }

  // 是否带有待回收的旧版字段（全局黑名单 / 旧模块黑名单 / 已移除模块的命名空间）
  function hasLegacyConfigFields(o) {
    if (!o || typeof o !== "object") return false;
    if (sanitizeList(o.globalBlacklist).length) return true;
    var mods = (o.modules && typeof o.modules === "object") ? o.modules : {};
    for (var id in mods) {
      if (!Object.prototype.hasOwnProperty.call(mods, id)) continue;
      var def = moduleDef(id);
      // 已移除模块（如独立 scrollGuard）的命名空间在写回时清理
      if (!def) return true;
      if (def.hosts && mods[id] && sanitizeList(mods[id].blacklist).length) return true;
    }
    return false;
  }

  // 存储值可能是对象，也可能被备份 / 导入工具写成 JSON 字符串；无法解析视为无配置
  function readStoredConfig(key) {
    var v = GM_getValue(key, null);
    if (typeof v === "string") {
      try { v = JSON.parse(v); } catch (e) { return null; }
    }
    return (v && typeof v === "object" && !Array.isArray(v)) ? v : null;
  }

  function loadConfig() {
    try {
      var saved = readStoredConfig(STORAGE_KEY);
      var configIn = null, migrated = false;
      if (saved) {
        if (saved.modules && typeof saved.modules === "object") {
          configIn = saved;
        } else {
          // 无 modules 的 v1 结构（v2 键下的旧数据兜底）：按 v1 迁移
          configIn = migrateLegacy(saved);
          migrated = true;
        }
      } else if (LEGACY_KEYS.length) {
        // 多个旧版键并存时合并（较早的 wb_backtop_config_v1 作底，主配置覆盖）
        var merged = null;
        for (var i = LEGACY_KEYS.length - 1; i >= 0; i--) {
          var legacy = readStoredConfig(LEGACY_KEYS[i]);
          if (legacy) merged = mergeLegacyConfigs(merged, legacy);
        }
        if (merged) {
          configIn = migrateLegacy(merged);
          migrated = true;
        }
      }
      if (configIn) {
        var out = normalizeConfig(configIn);
        // 迁移 / 旧字段回收 / 结构修订后写回 v2 键（保留旧键），后续加载直接命中 v2
        if (migrated || configIn.schema !== CONFIG_SCHEMA || hasLegacyConfigFields(configIn)) {
          try { GM_setValue(STORAGE_KEY, out); } catch (e) { wbReportError("config", e); }
        }
        return out;
      }
    } catch (e) { /* 读取异常时回退默认 */ }
    return normalizeConfig({});
  }

  function saveConfig() {
    invalidateEnabledCache(); // 配置变了，生效判定的缓存立刻作废
    try {
      GM_setValue(STORAGE_KEY, config);
      return true;
    } catch (e) {
      wbReportError("config", e);
      return false;
    }
  }

  /* ---------------- 站点判定 ---------------- */
  // 域名后缀判断（含子域）。模块里不要再手写 host.slice(-N) === ".x.com"：
  // 那种写法把域名长度硬编码成数字，改一次域名就要重新数一遍
  function hostIs(domain) {
    return hostMatchesPattern(location.hostname, domain);
  }

  function isBlacklistedHere(list) {
    var host = location.hostname;
    return (list || []).some(function (p) { return hostMatchesPattern(host, p); });
  }

  // 本机/内网地址：所有功能一律禁用（本地开发页面不受脚本干扰）
  function isLocalAddress() {
    if (location.protocol === "file:") return true;
    return isLocalHostname(location.hostname || "");
  }

  function moduleDef(id) {
    for (var i = 0; i < MODULE_DEFS.length; i++) {
      if (MODULE_DEFS[i].id === id) return MODULE_DEFS[i];
    }
    return null;
  }

  // 模块在本站点是否生效：模块开关 && 非本机地址 && 命中模块作用域（hosts）
  // && 不在本模块黑名单（仅回到顶部等全站模块有）&& 当前路径未被站点模块排除
  // 判定结果只取决于配置、hostname 与 pathname，而它会被滚动事件与秒级 tick 反复调用
  // （每模块每次一次），故按 host+pathname 缓存；saveConfig / 路径切换时整体作废。
  var enabledCache = Object.create(null);
  var enabledCacheHost = null;

  function invalidateEnabledCache() {
    enabledCache = Object.create(null);
    enabledCacheHost = null;
  }

  function pathExcluded(m) {
    var list = m && m.excludePaths;
    if (!list || !list.length) return false;
    for (var i = 0; i < list.length; i++) {
      if (pathMatchesPattern(location.pathname, list[i])) return true;
    }
    return false;
  }

  function computeModuleEnabled(id) {
    if (isLocalAddress()) return false;
    var m = config && config.modules[id];
    if (!m || !m.enabled) return false;
    var def = moduleDef(id);
    if (def && def.hosts && !isBlacklistedHere(def.hosts)) return false;
    if (isBlacklistedHere(m.blacklist)) return false;
    if (def && def.hosts && pathExcluded(m)) return false;
    return true;
  }

  function isModuleEnabledHere(id) {
    if (!config) return false; // 配置加载前不缓存，避免把「还没读到」记成 false
    var host = location.hostname + "\n" + location.pathname;
    if (enabledCacheHost !== host) {
      enabledCache = Object.create(null);
      enabledCacheHost = host;
    }
    if (Object.prototype.hasOwnProperty.call(enabledCache, id)) return enabledCache[id];
    var on = computeModuleEnabled(id);
    enabledCache[id] = on;
    return on;
  }

  /* ---------------- 模块生命周期：按当前站点与配置启停 ---------------- */
  // 每个模块运行时状态：{ active, cleanup: [] }
  // mount 只构建 UI；activate 在模块于当前站点生效时启动定时任务 / 观察器 /
  // 事件监听并应用当前样式，可返回清理函数；deactivate 负责额外收尾。
  // 关闭开关、拉黑站点或 UI 重建时框架调用 deactivate 并执行全部清理函数，
  // 监听与定时任务真正撤销，不再靠回调里各自判断开关。
  var moduleStates = Object.create(null);

  function moduleState(id) {
    return moduleStates[id] || (moduleStates[id] = { active: false, cleanup: [] });
  }

  function isModuleActive(id) {
    var st = moduleStates[id];
    return !!(st && st.active);
  }

  function disposeModule(def, st) {
    var list = st.cleanup;
    st.cleanup = [];
    for (var i = list.length - 1; i >= 0; i--) {
      try { list[i](); } catch (e) { wbReportError("lifecycle", e); }
    }
    if (typeof def.deactivate === "function") {
      try { def.deactivate(); } catch (e) { wbReportError("lifecycle", e); }
    }
  }

  function activateModule(def) {
    var st = moduleState(def.id);
    if (st.active) return;
    st.active = true;
    try {
      var cleanup = typeof def.activate === "function" ? def.activate() : null;
      if (typeof cleanup === "function") st.cleanup.push(cleanup);
      wbDebug("lifecycle", "激活模块 " + def.id);
    } catch (e) {
      wbReportError("lifecycle", e);
      wbDebug("lifecycle", "激活失败 " + def.id, e && e.message);
      st.active = false; // 启动失败不留下半套监听
      disposeModule(def, st);
    }
  }

  function deactivateModule(def) {
    var st = moduleStates[def.id];
    if (!st || !st.active) return;
    st.active = false;
    disposeModule(def, st);
    wbDebug("lifecycle", "停用模块 " + def.id);
  }

  // 把各模块激活状态对齐到当前配置：启用 → activate（一次），
  // 关闭 / 黑名单 / 不在作用域 → deactivate（撤销任务、观察器、监听与样式）
  function syncModuleLifecycle() {
    if (!config) return;
    for (var i = 0; i < MODULE_DEFS.length; i++) {
      var def = MODULE_DEFS[i];
      var st = moduleStates[def.id];
      if (isModuleEnabledHere(def.id)) {
        if (!st || !st.active) activateModule(def);
      } else if (st && st.active) {
        deactivateModule(def);
      }
    }
  }

  function deactivateAllModules() {
    for (var i = 0; i < MODULE_DEFS.length; i++) {
      var def = MODULE_DEFS[i];
      var st = moduleStates[def.id];
      if (st && st.active) deactivateModule(def);
    }
  }

  function moduleStatusHere(id) {
    var m = config && config.modules[id];
    if (!m || !m.enabled) return { on: false, text: "已关闭", tone: "off" };
    if (isLocalAddress()) return { on: false, text: "本机地址已禁用", tone: "muted" };
    var def = moduleDef(id);
    if (def && def.hosts && !isBlacklistedHere(def.hosts)) {
      return { on: false, text: "非适用站点", tone: "muted" };
    }
    if (def && def.hosts && pathExcluded(m)) {
      return { on: false, text: "已排除当前路径", tone: "warn" };
    }
    if (isBlacklistedHere(m.blacklist)) return { on: false, text: "本模块黑名单", tone: "warn" };
    return { on: true, text: "已启用", tone: "on" };
  }
  /* ==========================================================
   * 二（续）、调试日志、异常缓冲与通用诊断
   * ----------------------------------------------------------
   * 与模块注册 / 生命周期分离，统一供调度器、路由、面板和站点模块使用。
   * ========================================================== */

  // 调试日志：仅在配置 debug=true 时输出到 Console，默认完全静默。
  // tag 用模块 id 或 "lifecycle" / "ui"，便于在 Console 里按前缀过滤。
  function wbDebug(tag, msg, data) {
    if (!config || !config.debug) return;
    try {
      if (data === undefined) console.debug("[网页助手][" + tag + "] " + msg);
      else console.debug("[网页助手][" + tag + "] " + msg, data);
    } catch (e) { /* 无 console 时忽略 */ }
  }

  // 异常缓冲：关键路径的 catch 不再静默吞掉，记录最近 30 条供通用诊断导出；
  // 仍只在 debug=true 时输出 Console，不影响普通用户。
  var wbErrorLog = [];
  function wbReportError(tag, e) {
    var msg = (e && e.message) ? e.message : String(e);
    var name = (e && e.name) ? String(e.name) : "Error";
    var stack = "";
    try { stack = (e && e.stack) ? String(e.stack).slice(0, 600) : ""; } catch (e2) { stack = ""; }
    var t = 0;
    try { t = Math.round((typeof performance !== "undefined" && performance.now) ? performance.now() : Date.now()); } catch (e2) { t = Date.now(); }
    wbErrorLog.push({ t: t, tag: String(tag || ""), name: name, message: msg, stack: stack });
    if (wbErrorLog.length > 30) wbErrorLog.shift();
    wbDebug(tag, "执行异常：" + msg);
  }

  function wbSafeRun(tag, fn, fallback) {
    try {
      return fn();
    } catch (e) {
      wbReportError(tag, e);
      return fallback;
    }
  }

  function wbVersion() {
    try {
      return (typeof GM_info === "object" && GM_info && GM_info.script && GM_info.script.version) || "?";
    } catch (e) { return "?"; }
  }

  // 通用诊断快照：站点、版本、模块启用 / 激活状态、样式表 id、最近异常。
  // 面板「导出诊断信息」与页面世界 __wbDiag() 共用；各站点模块可按需扩展专属诊断。
  function wbCollectDiagnostic() {
    var root = document.documentElement;
    var styleIds = [];
    var styleNodes = document.querySelectorAll('style[id^="wb-"]');
    for (var i = 0; i < styleNodes.length; i++) styleIds.push(styleNodes[i].id);
    var modules = MODULE_DEFS.map(function (def) {
      var m = (config && config.modules && config.modules[def.id]) || {};
      var st = moduleStates[def.id];
      var settings = {};
      for (var k in m) {
        if (Object.prototype.hasOwnProperty.call(m, k)) settings[k] = m[k];
      }
      return {
        id: def.id,
        enabled: !!m.enabled,
        active: !!(st && st.active),
        enabledHere: isModuleEnabledHere(def.id),
        status: moduleStatusHere(def.id),
        settings: settings
      };
    });
    return {
      time: new Date().toISOString(),
      url: location.href,
      version: wbVersion(),
      viewport: {
        innerWidth: window.innerWidth || 0,
        clientWidth: root ? root.clientWidth : 0,
        devicePixelRatio: window.devicePixelRatio || 1
      },
      debug: !!(config && config.debug),
      theme: (config && config.theme) || "auto",
      modules: modules,
      styles: styleIds,
      errors: wbErrorLog.slice(-15)
    };
  }

  function wbLogDiagnostic() {
    var snap = wbCollectDiagnostic();
    var txt = JSON.stringify(snap, null, 1);
    try { console.log("[网页助手][诊断]\n" + txt); } catch (e) { /* ignore */ }
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        var p = navigator.clipboard.writeText(txt);
        if (p && p.catch) p.catch(function () { /* ignore */ });
      }
    } catch (e) { /* ignore */ }
    return snap;
  }
  /* ==========================================================
   * 二（续）、首屏早期预注入与页面级样式表
   * ----------------------------------------------------------
   * document-start 阶段 MODULE_DEFS 尚未注册，只能按原始存储和模块声明读取配置。
   * ========================================================== */

  // document-start 阶段 MODULE_DEFS 尚未注册，不能走 loadConfig()（其归一化会把
  // 未注册模块的命名空间丢弃并写回存储）；这里按模块的 defaults / settings 元数据
  // 直接从原始存储解析该模块配置，类型 / 范围校验与后续 normalizeConfig 共用同一套
  // normalizeSettingValue，避免两端各自硬编码默认值与边界
  function readEarlyModuleConfig(moduleId, defaults, settings) {
    var saved = null;
    try { saved = readStoredConfig(STORAGE_KEY); } catch (e) { saved = null; }
    var raw = (saved && saved.modules && saved.modules[moduleId] &&
      typeof saved.modules[moduleId] === "object") ? saved.modules[moduleId] : {};
    var enabled = parseBoolCompat(raw.enabled);
    if (enabled === false) return null;
    var def = { settings: settings || [] };
    var out = {};
    var keys = Object.keys(defaults || {});
    for (var i = 0; i < keys.length; i++) {
      var key = keys[i];
      var spec = findSettingSpec(def, key);
      var fallback = defaults[key];
      out[key] = spec ? normalizeSettingValue(spec, raw[key], fallback).value : fallback;
    }
    return out;
  }

  /* ---------------- 页面级样式表（首屏预注入与运行期共用） ---------------- */
  // 写入 / 更新指定 id 的 <style>；head 尚未创建时返回 false，由调用方稍后重试
  function setPageStyle(styleId, css) {
    if (!document.head) return false;
    var el = document.getElementById(styleId);
    if (!el) {
      el = document.createElement("style");
      el.id = styleId;
      document.head.appendChild(el);
    }
    if (el.textContent !== css) el.textContent = css;
    return true;
  }

  function removePageStyle(styleId) {
    var el = document.getElementById(styleId);
    if (el && el.parentNode) el.parentNode.removeChild(el);
  }

  // document-start 阶段 MODULE_DEFS 还没注册，isModuleEnabledHere 不可用；
  // 早期预注入只能按原始存储里的 excludePaths 判断当前路径是否被排除
  function earlyModuleExcluded(moduleId) {
    try {
      var saved = readStoredConfig(STORAGE_KEY);
      var raw = saved && saved.modules && saved.modules[moduleId];
      if (!raw || !Array.isArray(raw.excludePaths)) return false;
      for (var i = 0; i < raw.excludePaths.length; i++) {
        if (pathMatchesPattern(location.pathname, raw.excludePaths[i])) return true;
      }
    } catch (e) { /* ignore */ }
    return false;
  }

  // 站点模块的 document-start 早期预注入通用流程：作用域 / 路径排除校验、按模块
  // 声明读取并校验配置；head 未就绪时观察 documentElement 子节点变化（head 插入）
  // 并等待 DOMContentLoaded / readystatechange，另外保留 3 秒兜底超时。
  // spec = { defaults, settings, hostOk(), apply(m) }
  function bootEarlyModule(moduleId, spec) {
    if (typeof spec.hostOk === "function" && !spec.hostOk()) return;
    if (earlyModuleExcluded(moduleId)) return;
    var m = null;
    try {
      m = readEarlyModuleConfig(moduleId, spec.defaults, spec.settings);
    } catch (e) {
      m = null;
    }
    if (!m) return;
    var apply = function () {
      try { return spec.apply(m) !== false; } catch (e) { return false; }
    };
    if (apply()) return;
    var done = false;
    var observer = null;
    var observedRoot = null;
    var timer = 0;
    var cleanup, finish, retry;
    finish = function () {
      if (done) return;
      done = true;
      cleanup();
    };
    cleanup = function () {
      if (observer) {
        try {
          observer.disconnect();
        } catch (e) {
          /* 忽略观察器异常 */
        }
        observer = null;
      }
      observedRoot = null;
      if (timer) {
        clearTimeout(timer);
        timer = 0;
      }
      document.removeEventListener("DOMContentLoaded", retry);
      document.removeEventListener("readystatechange", retry);
    };
    retry = function () {
      if (done) return;
      if (apply()) finish();
    };
    var attachObserver = function () {
      if (typeof MutationObserver !== "function") return;
      var root = document.documentElement || document;
      if (!root || root === observedRoot) return;
      try {
        if (observer) observer.disconnect();
        observer = new MutationObserver(function () {
          if (document.documentElement && observedRoot !== document.documentElement) {
            observedRoot = null;
            attachObserver();
          }
          retry();
        });
        observer.observe(root, { childList: true });
        observedRoot = root;
      } catch (e) {
        observer = null;
        observedRoot = null;
      }
    };
    attachObserver();
    if (!document.documentElement) {
      // documentElement 尚未创建时监听 document 的 childList，从根节点变化恢复观察
      var attachOnRoot = function () {
        if (document.documentElement) {
          document.removeEventListener("readystatechange", attachOnRoot);
          attachObserver();
        }
      };
      document.addEventListener("readystatechange", attachOnRoot);
    }
    document.addEventListener("DOMContentLoaded", retry, { once: true });
    document.addEventListener("readystatechange", retry);
    timer = setTimeout(function () {
      timer = 0;
      retry();
      finish();
    }, 3000);
  }

  // 站点模块的 document-start 早期样式预注入：首帧前写入最终样式，避免从其它页面
  // 进入时先闪一帧原生布局。spec = { styleId, defaults, settings, css(m), hostOk() }
  function bootEarlyPageStyle(moduleId, spec) {
    bootEarlyModule(moduleId, {
      defaults: spec.defaults,
      settings: spec.settings,
      hostOk: spec.hostOk,
      apply: function (m) { return setPageStyle(spec.styleId, spec.css(m)); }
    });
  }
  /* ==========================================================
   * 二（续）、统一延时调度句柄
   * ----------------------------------------------------------
   * 返回可调用的 schedule 函数，并带 cancel()；由模块生命周期统一取消。
   * 纯定时器逻辑，可直接 require 做单测。
   * ========================================================== */
  function wbDebounce(fn, ms) {
    var timer = null, lastArgs = null;
    function run() {
      timer = null;
      var args = lastArgs;
      lastArgs = null;
      fn.apply(null, args || []);
    }
    function schedule() {
      lastArgs = arguments;
      if (timer) clearTimeout(timer);
      timer = setTimeout(run, ms);
    }
    schedule.cancel = function () {
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
      lastArgs = null;
    };
    return schedule;
  }

  function wbThrottle(fn, ms) {
    var timer = null, lastArgs = null, lastAt = 0;
    function run() {
      timer = null;
      lastAt = Date.now();
      var args = lastArgs;
      lastArgs = null;
      fn.apply(null, args || []);
    }
    function schedule() {
      lastArgs = arguments;
      if (timer) return;
      var wait = ms - (Date.now() - lastAt);
      if (wait <= 0) run();
      else timer = setTimeout(run, wait);
    }
    schedule.cancel = function () {
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
      lastArgs = null;
    };
    return schedule;
  }

  function wbRafThrottle(fn) {
    var pending = false, id = 0, isRaf = false, lastArgs = null;
    function run() {
      pending = false;
      id = 0;
      var args = lastArgs;
      lastArgs = null;
      fn.apply(null, args || []);
    }
    function schedule() {
      lastArgs = arguments;
      if (pending) return;
      pending = true;
      if (typeof requestAnimationFrame === "function") {
        isRaf = true;
        id = requestAnimationFrame(run);
      } else {
        isRaf = false;
        id = setTimeout(run, 0);
      }
    }
    schedule.cancel = function () {
      if (!pending) return;
      if (isRaf && typeof cancelAnimationFrame === "function") cancelAnimationFrame(id);
      else clearTimeout(id);
      pending = false;
      id = 0;
      lastArgs = null;
    };
    return schedule;
  }

  if (typeof module === "object" && module.exports) {
    module.exports = {
      wbDebounce: wbDebounce,
      wbThrottle: wbThrottle,
      wbRafThrottle: wbRafThrottle
    };
  }
  /* ==========================================================
   * 三、统一调度：一个定时器 + 一个 DOM 观察器（供各模块注册）
   * ----------------------------------------------------------
   * 站点专属模块原先各自 setInterval + new MutationObserver 观察 body：
   * 三个模块就是三个定时器、两个全量观察器，各自唤醒、各自排队，页面越复杂
   * 空转越贵。这里收敛成：
   *   - 单个粗粒度 tick（500ms），任务按自己声明的周期判定是否到期
   *   - 单个 body 观察器，回调按订阅者传入的过滤函数剔除无关变更后再派发
   *   - 标签页隐藏时整体停摆，回到前台立刻补跑一轮（不等下一个周期）
   * 注册是幂等的：ensureUI 重建 UI 会重新 mount，重复注册不会叠加任务。
   * ========================================================== */
  var SCHED_TICK_MS = 500;   // 粗粒度 tick：任务周期都是 1s 以上，500ms 足够准
  var schedTasks = [];       // [{ fn, every, lastAt }]
  var schedTimer = null;
  var schedVisHooked = false;
  var bodySubs = [];         // [{ fn, filter }] body 变更订阅（各自负责防抖）
  var bodyObs = null;
  var layoutResizeSubs = []; // 版面宽度变化订阅（共享 ResizeObserver）
  var layoutResizeObs = null;
  var layoutResizeWidth = -1;

  function stopSchedTick() {
    if (schedTimer) { clearInterval(schedTimer); schedTimer = null; }
  }

  function ensureSchedVisibilityHook() {
    if (!schedVisHooked) {
      schedVisHooked = true;
      document.addEventListener("visibilitychange", function () {
        if (document.hidden) {
          stopSchedTick(); // 后台直接停表，避免空转唤醒
          return;
        }
        for (var i = 0; i < schedTasks.length; i++) schedTasks[i].lastAt = 0; // 回前台补跑
        if (schedTasks.length) startSchedTick();
      });
    }
  }

  function startSchedTick() {
    // 先挂可见性监听再判断 hidden：页面若在后台标签加载，此时不能直接返回，
    // 否则监听永远不会安装，切回前台后周期任务也无法恢复
    ensureSchedVisibilityHook();
    if (schedTimer || document.hidden) return;
    schedTimer = setInterval(function () {
      if (document.hidden) return; // 后台标签不跑任何周期任务
      var now = Date.now();
      for (var i = 0; i < schedTasks.length; i++) {
        var t = schedTasks[i];
        if (now - t.lastAt < t.every) continue;
        t.lastAt = now;
        wbSafeRun("scheduler", t.fn);
      }
    }, SCHED_TICK_MS);
  }

  // 注册周期任务：同一函数只注册一次（激活可能被 ensureUI 重复触发）；
  // 返回注销函数，模块停用时调用后若已无任务则一并停掉定时器
  function everyTask(fn, ms) {
    var off = function () {
      for (var i = schedTasks.length - 1; i >= 0; i--) {
        if (schedTasks[i].fn === fn) schedTasks.splice(i, 1);
      }
      if (!schedTasks.length) stopSchedTick();
    };
    for (var i = 0; i < schedTasks.length; i++) {
      if (schedTasks[i].fn === fn) { schedTasks[i].every = ms; startSchedTick(); return off; }
    }
    schedTasks.push({ fn: fn, every: ms, lastAt: 0 });
    startSchedTick();
    return off;
  }

  function dropBodySub(fn) {
    for (var i = bodySubs.length - 1; i >= 0; i--) {
      if (bodySubs[i].fn === fn) bodySubs.splice(i, 1);
    }
    if (!bodySubs.length && bodyObs) {
      try { bodyObs.disconnect(); } catch (e) { /* ignore */ }
      bodyObs = null;
    }
  }

  // 订阅版面宽度变化：共享一个 ResizeObserver 观察 documentElement，只在视口 / 版心
  // 宽度真正变化时派发（信息流加载只增高不触发，避免干扰 DOM 变更过滤）；模块用它
  // 在窗口缩放、侧栏折叠、响应式断点切换时即时重排，其余时间可降低周期扫描频率。
  // 返回注销函数；无订阅者时断开观察器，不支持 ResizeObserver 的环境静默降级。
  function observeLayoutResize(fn) {
    if (typeof fn !== "function") return function () {};
    var off = function () {
      for (var i = layoutResizeSubs.length - 1; i >= 0; i--) {
        if (layoutResizeSubs[i] === fn) layoutResizeSubs.splice(i, 1);
      }
      if (!layoutResizeSubs.length && layoutResizeObs) {
        try { layoutResizeObs.disconnect(); } catch (e) { /* ignore */ }
        layoutResizeObs = null;
        layoutResizeWidth = -1;
      }
    };
    if (layoutResizeSubs.indexOf(fn) >= 0) return off;
    layoutResizeSubs.push(fn);
    if (layoutResizeObs || typeof ResizeObserver !== "function" || !document.documentElement) {
      return off;
    }
    layoutResizeWidth = document.documentElement.clientWidth;
    try {
      layoutResizeObs = new ResizeObserver(function () {
        if (document.hidden) return;
        var w = document.documentElement.clientWidth;
        if (w === layoutResizeWidth) return;
        layoutResizeWidth = w;
        var subs = layoutResizeSubs.slice();
        for (var j = 0; j < subs.length; j++) {
          wbSafeRun("resize", subs[j]);
        }
      });
      layoutResizeObs.observe(document.documentElement);
    } catch (e) {
      layoutResizeObs = null;
    }
    return off;
  }

  // 单条 childList 记录里是否有「会影响布局的元素增删」：
  // 纯文本 / 注释节点、脚本样式标签、宿主自身以及 ignoreNodeSel 命中的节点都不算
  function mutationRecordHasElement(rec, ignoreNodeSel) {
    var added = rec.addedNodes || [];
    var removed = rec.removedNodes || [];
    var total = added.length + removed.length;
    for (var i = 0; i < total; i++) {
      var node = i < added.length ? added[i] : removed[i - added.length];
      if (!node || node.nodeType !== 1) continue;
      if (node.id === HOST_ID) continue;
      if (ignoreNodeSel && node.matches && node.matches(ignoreNodeSel)) continue;
      return true;
    }
    return false;
  }

  // 节点是否处于忽略区域内（命中 body / html 时不算：站点常在 body 上挂
  // modal-open 之类的状态类，不能因此把所有页内变化都过滤掉）
  function closestMutationZone(el, sel) {
    if (!el || !el.closest || !sel) return null;
    var hit = el.closest(sel);
    if (hit === document.body || hit === document.documentElement) return null;
    return hit;
  }

  // 判断一批 DOM 变更里是否有需要模块重新应用的变化，供 onBodyMutation 的
  // filter 使用。opts：
  //   ignoreTargetSel：变更发生在其内部（含自身）时忽略，如弹窗、正文、卡片内容区
  //   ignoreNodeSel：新增 / 移除节点命中该选择器时忽略，如脚本样式、卡片节点
  //   onlyInside：只关心该元素内部的变更（雪球导航已定位时只看导航列内部）
  //   force：额外优先判定，返回 true 直接视为相关（如布局容器已脱离文档）
  function mutationRelevant(records, opts) {
    if (!records || !records.length) return false;
    opts = opts || {};
    if (typeof opts.force === "function") {
      if (wbSafeRun("mutation", function () { return opts.force(records); }, false)) return true;
    }
    var ignoreTarget = opts.ignoreTargetSel || "";
    var onlyInside = opts.onlyInside || null;
    for (var i = 0; i < records.length; i++) {
      var rec = records[i];
      if (!rec || (rec.type && rec.type !== "childList")) continue;
      var t = rec.target;
      var tel = t && t.nodeType === 1 ? t : (t && t.parentElement);
      if (onlyInside && (!tel || !onlyInside.contains || !onlyInside.contains(tel))) continue;
      if (ignoreTarget && closestMutationZone(tel, ignoreTarget)) continue;
      if (mutationRecordHasElement(rec, opts.ignoreNodeSel)) return true;
    }
    return false;
  }

  // 订阅 body 子树变更：返回注销函数；无订阅者时断开观察器（隐藏时不派发）。
  // filter 可选：function (records) 返回 false 时本次批次不派发给 fn，
  // 模块用它跳过与自身无关的 DOM 更新，不必等到回调里再启动防抖定时器
  function onBodyMutation(fn, filter) {
    var off = function () { dropBodySub(fn); };
    var hasFilter = typeof filter === "function" ? filter : null;
    for (var i = 0; i < bodySubs.length; i++) {
      if (bodySubs[i].fn === fn) {
        bodySubs[i].filter = hasFilter;
        return off;
      }
    }
    bodySubs.push({ fn: fn, filter: hasFilter });
    if (bodyObs) return off;
    bodyObs = new MutationObserver(function (records) {
      if (document.hidden) return;
      var subs = bodySubs.slice();
      for (var j = 0; j < subs.length; j++) {
        var sub = subs[j];
        if (bodySubs.indexOf(sub) < 0) continue; // 本轮派发过程中已被注销
        if (sub.filter) {
          // 过滤函数异常时宁可派发也不能漏掉布局更新
          var pass = true;
          try { pass = !!sub.filter(records); } catch (e) {
            wbReportError("mutation", e);
            pass = true;
          }
          if (!pass) continue;
        }
        wbSafeRun("mutation", function () { sub.fn(records); });
      }
    });
    var obs = bodyObs;
    var attach = function () {
      if (bodyObs !== obs) return; // 挂载前订阅已全部注销，不再观察
      if (document.body) obs.observe(document.body, { childList: true, subtree: true });
    };
    if (document.body) attach();
    else document.addEventListener("DOMContentLoaded", attach);
    return off;
  }

  /* ==========================================================
   * 三（补）、路由监听共享能力（供单页路由模块复用）
   * 站点路由在页面主世界调用 history.pushState / replaceState；带 @grant 的
   * 用户脚本运行在隔离沙箱里，直接改本世界的 history 拦不到页面调用，必须同时
   * 改写页面世界的 history（unsafeWindow.history）并在停用时还原。
   * 站点也可能先提交新页面 DOM 再更新 URL，因此提供捕获阶段的站内链接监听：
   * matcher(url) 命中的链接点击时提前回调，用于预置目标路由状态。
   * 本分片是风格迁移的首批模块：使用 const/let 与箭头函数。
   * ========================================================== */
  const wbRouteKey = () => (location.pathname || "") + (location.search || "");

  const wbHookHistory = (onChange) => {
    const cleanups = [];
    const targets = [];
    try {
      if (typeof unsafeWindow !== "undefined" && unsafeWindow && unsafeWindow.history) {
        targets.push(unsafeWindow.history);
      }
    } catch (e) { /* 无 unsafeWindow 时退回本世界 history */ }
    if (targets.indexOf(history) < 0) targets.push(history);
    const names = ["pushState", "replaceState"];
    targets.forEach((target) => {
      names.forEach((name) => {
        let orig;
        try { orig = target[name]; } catch (e) { return; }
        if (typeof orig !== "function") return;
        // 保留 function 以便透传 this / arguments 给页面原本的 history 方法
        const patched = function () {
          const ret = orig.apply(this, arguments);
          wbSafeRun("route", onChange);
          return ret;
        };
        try {
          target[name] = patched;
        } catch (e) {
          return;
        }
        cleanups.push(() => {
          // 只还原仍是我们挂上的版本；页面自己改写过的则不动
          try {
            if (target[name] === patched) target[name] = orig;
          } catch (e) { /* ignore */ }
        });
      });
    });
    return () => {
      cleanups.forEach((fn) => fn());
    };
  };

  // 路由监听是共享的：所有订阅者共用一个 history 修补与一个 popstate 监听。
  // 每个订阅者各自修补一次会让 wrapper 互相嵌套——先注销的一方拿不回原方法，
  // 后挂的 wrapper 还会继续调用已注销模块的回调。这里改为首个订阅时挂钩、
  // 最后一个订阅注销时还原，回调参数为来源（"history" / "popstate"）。
  const wbRouteListeners = [];
  let wbRouteCleanup = null;

  const wbEmitRoute = (source) => {
    const subs = wbRouteListeners.slice();
    for (let i = 0; i < subs.length; i++) {
      wbSafeRun("route", () => subs[i](source));
    }
  };

  const wbWatchRoutes = (onChange) => {
    if (wbRouteListeners.indexOf(onChange) < 0) wbRouteListeners.push(onChange);
    if (!wbRouteCleanup) {
      const offHistory = wbHookHistory(() => wbEmitRoute("history"));
      const onPop = () => wbEmitRoute("popstate");
      window.addEventListener("popstate", onPop);
      wbRouteCleanup = () => {
        offHistory();
        window.removeEventListener("popstate", onPop);
      };
    }
    return () => {
      const i = wbRouteListeners.indexOf(onChange);
      if (i >= 0) wbRouteListeners.splice(i, 1);
      if (!wbRouteListeners.length && wbRouteCleanup) {
        const off = wbRouteCleanup;
        wbRouteCleanup = null; // 先清空：还原过程中若重新订阅会重新挂钩
        off();
      }
    };
  };

  // 捕获阶段监听站内链接点击：过滤修饰键 / 新标签 / 下载 / 跨域后，用
  // matcher(url) 判定是否命中，命中时调用 onMatch(url, anchor, event)
  const wbWatchLinks = (matcher, onMatch) => {
    const handler = (e) => {
      if (!e || e.defaultPrevented || e.button !== 0 ||
          e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const t = e.target;
      const a = t && t.closest ? t.closest("a[href]") : null;
      if (!a || a.target === "_blank" || a.hasAttribute("download")) return;
      let url = null;
      try { url = new URL(a.href, location.href); } catch (err) { return; }
      if (url.origin !== location.origin) return;
      let hit = false;
      hit = !!wbSafeRun("link", () => matcher(url), false);
      if (!hit) return;
      wbSafeRun("link", () => onMatch(url, a, e));
    };
    document.addEventListener("click", handler, true);
    return () => {
      document.removeEventListener("click", handler, true);
    };
  };
  /* ==========================================================
   * 四、共享几何识别：主栏 + 侧栏（雪球 / 知乎等布局改写模块复用）
   * ----------------------------------------------------------
   * 站点改版换掉布局类名时，按「左宽右窄、垂直并排」的几何特征识别页面级
   * 主栏与侧栏，并打上模块专属标记；类名规则失效时作为兜底，复检不通过时
   * 自动撤标。两个站点模块共用同一套扫描/配对/复检/清理逻辑，避免各自维护
   * 一份后行为漂移。
   *
   * 用法：
   *   var geo = wbLayoutGeometry({
   *     sideAttr: "data-wb-xq-side", mainAttr: "data-wb-xq-main", doneAttr: "data-wb-xq-done",
   *     denySel: XQ_DENY_SEL,          // 弹窗 / 抽屉 / 正文内部不参与（可选）
   *     scanDepth: 5, maxChildren: 40, // 布局层扫描深度与子元素上限
   *     skipPair: function (el) { ... }, // 命中特定类名的容器不做配对（可选）
   *     tag: "xueqiuWide"              // 调试日志的模块标签（可选）
   *   });
   *   geo.scan() -> boolean             // 扫描并打标，返回本轮是否命中
   *   geo.revalidate(displayDirty)      // 复检已标记容器，按需重判主栏 display
   *   geo.clearAll()                    // 撤掉全部 side / main / done 标记
   * ========================================================== */
  function wbLayoutGeometry(opts) {
    opts = opts || {};
    var sideAttr = opts.sideAttr || "data-wb-geo-side";
    var mainAttr = opts.mainAttr || "data-wb-geo-main";
    var doneAttr = opts.doneAttr || "data-wb-geo-done";
    var denySel = opts.denySel || "";
    var scanDepth = opts.scanDepth || 5;
    var maxChildren = opts.maxChildren || 40;
    var skipPair = typeof opts.skipPair === "function" ? opts.skipPair : null;
    var mainRejectSel = opts.mainRejectSel || ""; // 候选主栏自身或其后代命中即拒绝（页面级外壳识别）
    var logTag = opts.tag || "geometry";

    function clearMarks(c, side, main) {
      if (c) c.removeAttribute(doneAttr);
      if (side) side.removeAttribute(sideAttr);
      if (main) main.removeAttribute(mainAttr);
    }

    // 候选主栏本身是不是「多列布局容器」：直接子元素里存在两列竖向并排的大块。
    // 真正的正文主栏内部是纵向堆叠的卡片 / 段落；若候选元素自己就并排装着
    // 左导航 + 正文（整页容器，如雪球的 article__page），把它当主栏去套
    // max-width + margin:auto 会把整个页面收窄居中，整页向右偏移。
    function looksLikeLayoutRow(el) {
      var cols = [];
      for (var i = 0; i < el.children.length; i++) {
        var c = el.children[i];
        if (c.nodeType !== 1) continue;
        var r = c.getBoundingClientRect();
        if (r.width >= 100 && r.height >= 150) cols.push(r);
      }
      if (cols.length < 2) return false;
      for (var a = 0; a < cols.length; a++) {
        for (var b = a + 1; b < cols.length; b++) {
          var ra = cols[a], rb = cols[b];
          var vOverlap = Math.min(ra.bottom, rb.bottom) - Math.max(ra.top, rb.top);
          if (vOverlap < Math.min(ra.height, rb.height) * 0.5) continue;
          // 同一列的纵向堆叠子元素 left 基本一致；水平错开 ≥60px 才算并排
          if (Math.abs(ra.left - rb.left) >= 60 ||
              Math.max(ra.left, rb.left) - Math.min(ra.right, rb.right) >= 0) return true;
        }
      }
      return false;
    }

    // 候选主栏包含站点级导航（或命中指定外壳选择器）时说明它是整页容器而非正文列
    function isPageShell(el) {
      if (!mainRejectSel) return false;
      try {
        if (el.matches && el.matches(mainRejectSel)) return true;
        return !!el.querySelector(mainRejectSel);
      } catch (e) { return false; }
    }

    // 在容器内识别「主栏 + 右侧栏」组合（纯几何特征，不限布局类型）
    function detectPair(container, cr) {
      var kids = [];
      for (var i = 0; i < container.children.length; i++) {
        var k = container.children[i];
        if (k.nodeType !== 1) continue;
        var kr = k.getBoundingClientRect();
        if (kr.width >= 100 && kr.height >= 150) kids.push({ el: k, r: kr });
      }
      if (kids.length < 2) return null;
      // 侧栏：宽 200~520px、不足容器 40%、取最靠右的窄列
      var side = null;
      for (var j = 0; j < kids.length; j++) {
        var w = kids[j].r.width;
        if (w >= 200 && w <= 520 && w < cr.width * 0.4) {
          if (!side || kids[j].r.left > side.r.left) side = kids[j];
        }
      }
      if (!side) return null;
      // 固定浮层不是栏位，隐藏它只会让页面少按钮又帮不上忙
      if (getComputedStyle(side.el).position === "fixed") return null;
      if (denySel && side.el.closest && side.el.closest(denySel)) return null;
      // 主栏：侧栏左侧最宽、且与侧栏垂直并排的兄弟元素
      var main = null;
      for (var m = 0; m < kids.length; m++) {
        var kid = kids[m];
        if (kid.el === side.el || kid.r.left >= side.r.left) continue;
        if (denySel && kid.el.closest && kid.el.closest(denySel)) continue;
        if (kid.r.bottom < side.r.top + 50 || kid.r.top > side.r.bottom - 50) continue;
        if (!main || kid.r.width > main.r.width) main = kid;
      }
      if (!main || main.r.width < cr.width * 0.45) return null;
      // 候选主栏自身就是整页多列容器时不做配对（否则整页会被版心规则收窄居中）
      if (looksLikeLayoutRow(main.el) || isPageShell(main.el)) return null;
      return { main: main.el, side: side.el };
    }

    // 标记命中容器；display=block 的主栏改为 flow-root 重建 BFC
    // （防止 float:none 后内部 clearfix 误清外层浮动造成正文下沉）
    function markPair(container, pair) {
      pair.side.setAttribute(sideAttr, "1");
      pair.main.setAttribute(mainAttr,
        getComputedStyle(pair.main).display === "block" ? "block" : "1");
      container.setAttribute(doneAttr, "1");
      wbDebug(logTag, "几何配对命中", {
        main: String(pair.main.className || "").slice(0, 80),
        side: String(pair.side.className || "").slice(0, 80)
      });
    }

    // 复检已标记容器：SPA 换页 / 响应式断点切换可能复用节点，原侧栏可能变成
    // 正文或已不再并排；不符合几何特征就撤标，下一轮扫描重新判定
    function revalidate(displayDirty) {
      var containers = document.querySelectorAll("[" + doneAttr + "]");
      for (var i = 0; i < containers.length; i++) {
        var c = containers[i];
        var side = null, main = null;
        for (var j = 0; j < c.children.length; j++) {
          var k = c.children[j];
          if (k.getAttribute(sideAttr) === "1") side = k;
          else if (k.hasAttribute(mainAttr)) main = k;
        }
        if (!side || !main) {
          clearMarks(c, side, main);
          wbDebug(logTag, "复检撤销布局标记（容器缺少成对列）");
          continue;
        }
        if (displayDirty) {
          main.removeAttribute(mainAttr);
          var real = getComputedStyle(main).display;
          main.setAttribute(mainAttr,
            (real === "block" || real === "flow-root") ? "block" : "1");
        }
        var cr = c.getBoundingClientRect();
        var mr = main.getBoundingClientRect();
        // 侧栏被自身规则隐藏后直接测量恒为 0，临时用行内 !important 恢复显示再测
        // （同步执行，同一任务内不发生绘制，无闪烁）
        var prevDisp = side.style.getPropertyValue("display");
        var prevPrio = side.style.getPropertyPriority("display");
        side.style.setProperty("display", "block", "important");
        var sr = side.getBoundingClientRect();
        if (prevDisp) side.style.setProperty("display", prevDisp, prevPrio);
        else side.style.removeProperty("display");
        var ok = cr.width >= 900 &&
          sr.width >= 200 && sr.width <= 520 && sr.width < cr.width * 0.4 &&
          mr.width >= cr.width * 0.45 && mr.width > sr.width &&
          mr.left < sr.left &&
          !(sr.bottom < mr.top + 50 || sr.top > mr.bottom - 50) &&
          !looksLikeLayoutRow(main) && !isPageShell(main);
        if (!ok) {
          clearMarks(c, side, main);
          wbDebug(logTag, "复检撤销布局标记（几何不再并排）");
        }
      }
    }

    // 深度受限的布局层扫描：只检查足够大、子元素不多的节点；
    // 已标记子树直接跳过，未命中节点按深度继续向下。返回本轮是否命中。
    function scan() {
      if (!document.body) return false;
      var vw = window.innerWidth || 0;
      var hit = false;
      var queue = [{ el: document.body, depth: 0 }];
      while (queue.length) {
        var cur = queue.shift();
        if (cur.el.children.length > maxChildren) continue;
        var kids = cur.el.children;
        for (var i = 0; i < kids.length; i++) {
          var k = kids[i];
          if (k.nodeType !== 1) continue;
          if (k.hasAttribute(doneAttr)) continue;            // 已标记：整棵子树跳过
          if (denySel && k.closest && k.closest(denySel)) continue; // 正文 / 弹窗内部不动
          var r = k.getBoundingClientRect();
          if (r.height < 200 || r.width < 900) continue;
          if (vw && r.width > vw * 1.1) continue;
          // 只有一个子元素的包装层不可能是「主栏 + 侧栏」，但需继续向下走
          if (k.children.length >= 2 && k.children.length <= maxChildren &&
              !(skipPair && skipPair(k))) {
            var pair = detectPair(k, r);
            if (pair) {
              markPair(k, pair);
              hit = true;
              continue; // 命中即不再深入该子树
            }
          }
          if (cur.depth + 1 < scanDepth) queue.push({ el: k, depth: cur.depth + 1 });
        }
      }
      return hit;
    }

    function clearAll() {
      var marked = document.querySelectorAll(
        "[" + sideAttr + "],[" + mainAttr + "],[" + doneAttr + "]");
      for (var i = 0; i < marked.length; i++) {
        marked[i].removeAttribute(sideAttr);
        marked[i].removeAttribute(mainAttr);
        marked[i].removeAttribute(doneAttr);
      }
    }

    return {
      scan: scan,
      revalidate: revalidate,
      clearAll: clearAll,
      clearMarks: clearMarks,
      detectPair: detectPair,
      markPair: markPair
    };
  }
  /* ==========================================================
   * 五、界面样式与主题（Shadow DOM 内的全部 CSS + 明暗主题判定）
   * ----------------------------------------------------------
   * 颜色统一走 :host 上的 CSS 变量：默认浅色，:host([data-wb-theme="dark"])
   * 覆盖为深色。ui.js 只负责把样式表挂进 Shadow Root，不再内联 CSS。
   * 主题解析：
   *   - 配置 theme=light / dark：强制指定
   *   - 配置 theme=auto（默认）：优先按页面背景亮度自适应（站点自带深色
   *     主题时面板跟随，不受系统浅色影响），页面无实色背景时回退系统
   *     prefers-color-scheme
   * 键盘焦点：按钮 / 输入框 / 下拉 / 文本框统一 :focus-visible 轮廓，
   * 开关的隐藏 checkbox 通过滑块外圈阴影体现焦点。
   * ========================================================== */
  var WB_SHADOW_STYLE_ID = "wb-customizer-shadow-style";

  function wbParseRgb(color) {
    var m = String(color || "").match(
      /rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,\s/]+([\d.]+))?\s*\)/i);
    if (!m) return null;
    return { r: +m[1], g: +m[2], b: +m[3], a: m[4] === undefined ? 1 : +m[4] };
  }

  // 页面实际背景是否偏暗：沿 body → html 找第一层不透明背景色算相对亮度；
  // 都是透明/渐变时无法判断，回退系统深色偏好
  var wbPageDarkCacheKey = "";
  var wbPageDarkCacheVal = false;
  var wbPageDarkCacheValid = false;

  function wbResetPageDarkCache() {
    wbPageDarkCacheKey = "";
    wbPageDarkCacheVal = false;
    wbPageDarkCacheValid = false;
  }

  // 主题相关属性快照：属性未变时复用上次背景亮度判定，避免重复 getComputedStyle。
  function wbPageDarkSnapshot() {
    var attrs = [
      "class",
      "style",
      "data-theme",
      "data-color-scheme",
      "data-color-mode",
      "data-mode"
    ];
    var body = document.body;
    var root = document.documentElement;
    var key = "";
    for (var i = 0; i < attrs.length; i++) {
      key += (body && body.getAttribute(attrs[i])) || "";
      key += "\u0001";
      key += (root && root.getAttribute(attrs[i])) || "";
      key += "\n";
    }
    return key;
  }

  function wbPageIsDark() {
    try {
      var key = wbPageDarkSnapshot();
      if (wbPageDarkCacheValid && key === wbPageDarkCacheKey) return wbPageDarkCacheVal;
      var dark = false;
      var decided = false;
      var nodes = [document.body, document.documentElement];
      for (var i = 0; i < nodes.length; i++) {
        if (!nodes[i]) continue;
        var c = wbParseRgb(getComputedStyle(nodes[i]).backgroundColor);
        if (!c || c.a < 0.2) continue;
        var lum = (0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b) / 255;
        dark = lum < 0.5;
        decided = true;
        break;
      }
      if (!decided && window.matchMedia) {
        dark = window.matchMedia("(prefers-color-scheme: dark)").matches;
      }
      wbPageDarkCacheKey = key;
      wbPageDarkCacheVal = dark;
      wbPageDarkCacheValid = true;
      return dark;
    } catch (e) { /* ignore */ }
    return false;
  }

  function wbUiTheme() {
    var pref = (config && config.theme) || "auto";
    if (pref === "light" || pref === "dark") return pref;
    return wbPageIsDark() ? "dark" : "light";
  }

  // 把解析出的明暗主题写到宿主上，Shadow 内 CSS 变量随之切换
  function wbApplyUiTheme(hostEl) {
    try {
      var host = hostEl || document.getElementById(HOST_ID);
      if (!host) return "";
      var theme = wbUiTheme();
      if (host.getAttribute("data-wb-theme") !== theme) {
        host.setAttribute("data-wb-theme", theme);
      }
      if (host.style.colorScheme !== theme) host.style.colorScheme = theme;
      return theme;
    } catch (e) { return ""; }
  }

  function wbShadowCss() {
    return [
      ":host{--wb-accent:#2563eb;--wb-ball-bg:#ffffff;--wb-ball-shadow:0 4px 14px rgba(0,0,0,.25);",
      "--wb-ring-track:rgba(37,99,235,.18);--wb-panel-bg:#ffffff;--wb-panel-fg:#1f2937;",
      "--wb-border:rgba(128,128,128,.18);--wb-border-strong:rgba(128,128,128,.32);",
      "--wb-surface:rgba(128,128,128,.04);--wb-muted-bg:rgba(128,128,128,.12);",
      "--wb-hover-bg:rgba(128,128,128,.15);--wb-switch-off:rgba(128,128,128,.35);",
      "--wb-switch-on:#2563eb;--wb-input-bg:rgba(128,128,128,.08);--wb-focus:#2563eb;",
      "--wb-chip-on-bg:#dcfce7;--wb-chip-on-fg:#15803d;--wb-chip-off-bg:rgba(128,128,128,.16);--wb-chip-off-fg:#4b5563;",
      "--wb-chip-warn-bg:rgba(245,158,11,.16);--wb-chip-warn-fg:#b45309;",
      "--wb-option-bg:#ffffff;--wb-option-fg:#1f2937;--wb-dirty:#b45309;",
      "--wb-primary-bg:#2563eb;--wb-primary-hover:#1d4ed8;",
      "--wb-toast-bg:rgba(17,24,39,.92);--wb-toast-fg:#f9fafb;}",

      ':host([data-wb-theme="dark"]){--wb-accent:#60a5fa;--wb-ball-bg:#1f2937;',
      "--wb-ball-shadow:0 4px 14px rgba(0,0,0,.5);--wb-ring-track:rgba(96,165,250,.25);",
      "--wb-panel-bg:#111827;--wb-panel-fg:#e5e7eb;--wb-border:rgba(128,128,128,.22);",
      "--wb-border-strong:rgba(128,128,128,.38);--wb-surface:rgba(128,128,128,.06);",
      "--wb-muted-bg:rgba(128,128,128,.16);--wb-hover-bg:rgba(128,128,128,.2);",
      "--wb-switch-off:rgba(128,128,128,.4);--wb-switch-on:#3b82f6;--wb-input-bg:rgba(128,128,128,.1);",
      "--wb-focus:#3b82f6;--wb-chip-on-bg:rgba(34,197,94,.2);--wb-chip-on-fg:#4ade80;",
      "--wb-chip-off-bg:rgba(128,128,128,.22);--wb-chip-off-fg:#9ca3af;",
      "--wb-chip-warn-bg:rgba(245,158,11,.22);--wb-chip-warn-fg:#fbbf24;",
      "--wb-option-bg:#111827;--wb-option-fg:#e5e7eb;--wb-dirty:#fbbf24;}",

      // 悬浮球规则在 src/modules/back-to-top.css：只有回到顶部脚本装配它，
      // 其它脚本的 Shadow 里没有该节点，不必携带这些样式。

      ".wb-overlay{position:fixed;inset:0;background:rgba(15,23,42,.5);backdrop-filter:blur(2px);",
      "display:none;align-items:center;justify-content:center;pointer-events:auto;z-index:1;}",
      ".wb-overlay.open{display:flex;}",
      ".wb-panel{width:min(620px,94vw);max-height:88vh;display:flex;flex-direction:column;overflow:hidden;",
      "background:var(--wb-panel-bg);color:var(--wb-panel-fg);border-radius:16px;",
      "box-shadow:0 24px 64px rgba(0,0,0,.4);font-size:14px;",
      "font-family:-apple-system,BlinkMacSystemFont,'Segoe UI','PingFang SC','Microsoft YaHei',sans-serif;}",
      ".wb-panel [hidden]{display:none!important;}",
      ".wb-header{display:flex;align-items:center;gap:10px;padding:14px 18px;flex:none;",
      "border-bottom:1px solid var(--wb-border);}",
      ".wb-title{display:flex;align-items:center;gap:7px;font-size:15px;font-weight:700;white-space:nowrap;}",
      ".wb-icon{display:inline-flex;align-items:center;justify-content:center;flex:none;line-height:0;}",
      ".wb-host-pill{margin-left:auto;font-family:Consolas,Monaco,monospace;font-size:12px;",
      "background:var(--wb-muted-bg);padding:3px 10px;border-radius:999px;max-width:200px;",
      "overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}",
      ".wb-summary{font-size:11.5px;opacity:.65;white-space:nowrap;}",
      ".wb-close{border:0;background:transparent;color:inherit;font-size:14px;cursor:pointer;",
      "padding:4px 8px;border-radius:6px;transition:background .15s;}",
      ".wb-close:hover{background:var(--wb-hover-bg);}",
      ".wb-btn{border:1px solid var(--wb-border-strong);background:transparent;color:inherit;",
      "padding:6px 14px;border-radius:8px;font-size:13px;cursor:pointer;",
      "transition:background .15s,border-color .15s;}",
      ".wb-btn:hover{background:var(--wb-hover-bg);}",
      ".wb-toolbar{display:flex;align-items:center;gap:10px;padding:10px 18px;flex:none;",
      "border-bottom:1px solid var(--wb-border);flex-wrap:wrap;}",
      ".wb-seg{display:inline-flex;background:var(--wb-muted-bg);border-radius:8px;padding:2px;gap:2px;}",
      ".wb-seg-btn{border:0;background:transparent;color:inherit;font-size:12px;padding:4px 10px;",
      "border-radius:6px;cursor:pointer;opacity:.72;transition:background .15s,opacity .15s;}",
      ".wb-seg-btn:hover{opacity:1;}",
      ".wb-seg-btn.is-active{background:var(--wb-panel-bg);opacity:1;font-weight:600;box-shadow:0 1px 2px rgba(0,0,0,.15);}",
      ".wb-search{flex:1;min-width:140px;font:12px/1.4 inherit;color:inherit;background:var(--wb-input-bg);",
      "border:1px solid var(--wb-border-strong);border-radius:8px;padding:6px 10px;outline:none;",
      "transition:border-color .15s;}",
      ".wb-search:focus{border-color:var(--wb-focus);}",
      ".wb-body{padding:10px 16px 12px;overflow:auto;flex:1;min-height:0;}",
      ".wb-body section{margin:10px 0;padding:12px 14px;border:1px solid var(--wb-border);",
      "border-radius:12px;background:var(--wb-surface);transition:opacity .15s,border-color .15s;}",
      ".wb-body section.is-disabled{opacity:.72;}",
      ".wb-mod-head{display:flex;align-items:center;gap:8px;}",
      ".wb-mod-toggle{display:inline-flex;align-items:center;justify-content:center;flex:none;",
      "width:26px;height:26px;border:0;border-radius:8px;background:transparent;color:inherit;",
      "cursor:pointer;font-size:11px;padding:0;line-height:1;opacity:.62;",
      "transition:background .15s,opacity .15s;}",
      ".wb-mod-toggle:hover{background:var(--wb-hover-bg);opacity:1;}",
      ".wb-mod-toggle svg{display:block;width:14px;height:14px;transition:transform .18s ease;}",
      '.wb-mod-toggle[aria-expanded="true"] svg{transform:rotate(90deg);}',
      ".wb-mod-icon{flex:none;width:26px;height:26px;border-radius:8px;",
      "background:var(--wb-muted-bg);display:flex;align-items:center;justify-content:center;font-size:14px;}",
      ".wb-mod-icon svg{display:block;}",
      ".wb-mod-title{display:flex;align-items:center;gap:8px;flex:1;min-width:0;flex-wrap:wrap;}",
      ".wb-mod-name{font-size:13px;font-weight:700;}",
      ".wb-mod-body{padding-top:10px;margin-top:10px;border-top:1px dashed var(--wb-border);}",
      ".wb-switch{position:relative;width:38px;height:21px;flex:none;cursor:pointer;}",
      ".wb-switch input{position:absolute;inset:0;opacity:0;margin:0;cursor:pointer;}",
      ".wb-switch i{display:block;width:38px;height:21px;border-radius:999px;",
      "background:var(--wb-switch-off);transition:background .2s;}",
      ".wb-switch i::after{content:\"\";position:absolute;left:2px;top:2px;width:17px;height:17px;",
      "border-radius:50%;background:#fff;box-shadow:0 1px 3px rgba(0,0,0,.35);transition:transform .2s;}",
      ".wb-switch input:checked + i{background:var(--wb-switch-on);}",
      ".wb-switch input:checked + i::after{transform:translateX(17px);}",
      ".wb-scope{margin:0 0 8px;font-size:12px;opacity:.65;}",
      ".wb-scope code{font-family:Consolas,Monaco,monospace;}",
      ".wb-chip{font-size:11px;padding:2px 8px;border-radius:999px;font-weight:600;white-space:nowrap;}",
      ".wb-chip.on{background:var(--wb-chip-on-bg);color:var(--wb-chip-on-fg);}",
      ".wb-chip.off{background:var(--wb-chip-off-bg);color:var(--wb-chip-off-fg);}",
      ".wb-chip.warn{background:var(--wb-chip-warn-bg);color:var(--wb-chip-warn-fg);}",
      ".wb-chip.muted{background:var(--wb-muted-bg);color:inherit;opacity:.65;font-weight:500;}",
      ".wb-btnrow{display:flex;gap:8px;flex-wrap:wrap;margin-top:8px;align-items:center;}",
      ".wb-panel textarea{width:100%;min-height:72px;font:12px/1.6 Consolas,Monaco,monospace;",
      "color:inherit;background:var(--wb-input-bg);border:1px solid var(--wb-border-strong);",
      "border-radius:8px;padding:8px 10px;resize:vertical;outline:none;box-sizing:border-box;",
      "transition:border-color .15s;}",
      ".wb-panel textarea.small{min-height:40px;margin-top:6px;}",
      ".wb-panel textarea:focus{border-color:var(--wb-focus);}",
      ".wb-panel input[type=number]{font:12px/1.4 Consolas,Monaco,monospace;color:inherit;",
      "background:var(--wb-input-bg);border:1px solid var(--wb-border-strong);border-radius:6px;",
      "padding:4px 6px;outline:none;transition:border-color .15s;}",
      ".wb-panel input[type=number]:focus{border-color:var(--wb-focus);}",
      ".wb-panel select{font:12px/1.4 Consolas,Monaco,monospace;color:inherit;",
      "background:var(--wb-input-bg);border:1px solid var(--wb-border-strong);border-radius:6px;",
      "padding:4px 6px;outline:none;max-width:200px;transition:border-color .15s;}",
      ".wb-panel select:focus{border-color:var(--wb-focus);}",
      ".wb-panel select option{color:var(--wb-option-fg);background:var(--wb-option-bg);}",
      ".wb-settings{display:flex;flex-direction:column;gap:10px;margin-top:10px;}",
      ".wb-settings-group{font-size:11px;font-weight:700;letter-spacing:.04em;opacity:.5;",
      "margin-top:4px;padding-top:8px;border-top:1px dashed var(--wb-border);}",
      ".wb-settings-group:first-child{margin-top:0;padding-top:0;border-top:0;}",
      ".wb-field{display:flex;align-items:center;justify-content:space-between;gap:12px;}",
      ".wb-field.wb-field-wide{flex-direction:column;align-items:stretch;gap:6px;}",
      ".wb-field.wb-field-wide .wb-field-control{display:block;}",
      ".wb-field.wb-field-wide textarea{margin-top:0;}",
      ".wb-field-label{display:flex;flex-direction:column;gap:2px;min-width:0;}",
      ".wb-field-title{font-size:12.5px;font-weight:600;opacity:.9;}",
      ".wb-field-hint{font-size:11px;opacity:.55;}",
      ".wb-field-error{display:none;font-size:11px;color:var(--wb-dirty);font-weight:600;}",
      ".wb-field.has-error .wb-field-error{display:block;}",
      ".wb-field.has-error input[type=number]{border-color:var(--wb-dirty);}",
      ".wb-field-control{flex:none;display:flex;align-items:center;gap:6px;}",
      ".wb-setting{display:flex;align-items:center;gap:8px;font-size:12px;opacity:.85;}",
      ".wb-tags{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px;min-height:22px;}",
      ".wb-tag{display:inline-flex;align-items:center;gap:4px;font-size:11px;",
      "font-family:Consolas,Monaco,monospace;background:var(--wb-muted-bg);border-radius:999px;padding:2px 4px 2px 8px;}",
      ".wb-tag-x{border:0;background:transparent;color:inherit;cursor:pointer;font-size:12px;",
      "line-height:1;padding:0 3px;border-radius:999px;opacity:.65;}",
      ".wb-tag-x:hover{background:var(--wb-hover-bg);opacity:1;}",
      ".wb-tags-empty{font-size:11px;opacity:.45;}",
      ".wb-tag-input{width:100%;font:12px/1.4 Consolas,Monaco,monospace;color:inherit;",
      "background:var(--wb-input-bg);border:1px solid var(--wb-border-strong);border-radius:8px;",
      "padding:6px 9px;outline:none;margin-top:6px;box-sizing:border-box;transition:border-color .15s;}",
      ".wb-tag-input:focus{border-color:var(--wb-focus);}",
      ".wb-mod-actions{margin-top:10px;padding-top:8px;border-top:1px dashed var(--wb-border);}",
      ".wb-link-btn{border-color:transparent;padding:6px 8px;font-size:12px;opacity:.68;}",
      ".wb-link-btn:hover{opacity:1;}",
      ".wb-empty{padding:24px 12px;text-align:center;font-size:12px;opacity:.6;}",
      ".wb-hint{font-size:11.5px;opacity:.58;line-height:1.7;margin:10px 2px 4px;}",
      ".wb-hint code,.wb-body code{font-family:Consolas,Monaco,monospace;}",
      ".wb-prefs,.wb-manage{margin:12px 0;padding:10px 12px;border:1px solid var(--wb-border);",
      "border-radius:12px;background:var(--wb-surface);}",
      ".wb-section-title{font-size:12px;font-weight:700;opacity:.75;margin-bottom:8px;}",
      ".wb-prefs-row{display:flex;flex-wrap:wrap;gap:12px 18px;align-items:center;}",
      ".wb-footer{display:flex;align-items:center;gap:8px;padding:12px 18px;flex:none;",
      "border-top:1px solid var(--wb-border);}",
      ".wb-foot-hint{font-size:12px;opacity:.6;transition:color .2s,opacity .2s;}",
      ".wb-foot-hint.dirty{opacity:1;color:var(--wb-dirty);font-weight:600;}",
      ".wb-spacer{flex:1;}",
      ".wb-primary{background:var(--wb-primary-bg);border-color:var(--wb-primary-bg);color:#fff;font-weight:600;}",
      ".wb-primary:hover{background:var(--wb-primary-hover);}",
      ".wb-toast{position:fixed;left:50%;bottom:42px;transform:translateX(-50%) translateY(16px);",
      "background:var(--wb-toast-bg);color:var(--wb-toast-fg);font-size:13px;padding:8px 16px;border-radius:999px;",
      "opacity:0;pointer-events:none;transition:opacity .25s ease,transform .25s ease;z-index:2;max-width:80vw;",
      "font-family:-apple-system,BlinkMacSystemFont,'Segoe UI','PingFang SC','Microsoft YaHei',sans-serif;}",
      ".wb-toast.show{opacity:1;transform:translateX(-50%) translateY(0);}",

      // 键盘焦点：按钮 / 输入框 / 下拉 / 文本框统一轮廓；开关用滑块外圈阴影
      ".wb-panel button:focus-visible,.wb-panel textarea:focus-visible,",
      ".wb-panel input:focus-visible,.wb-panel select:focus-visible{",
      "outline:2px solid var(--wb-focus);outline-offset:2px;}",
      ".wb-panel .wb-switch input:focus-visible{outline:none;}",
      ".wb-panel .wb-switch input:focus-visible + i{",
      "box-shadow:0 0 0 2px var(--wb-panel-bg),0 0 0 4px var(--wb-accent);}",
      "@media (max-width:600px){.wb-panel{width:calc(100vw - 16px);max-height:92vh;border-radius:12px;}",
      ".wb-header{padding:12px 14px;}.wb-toolbar{padding:8px 14px;}.wb-body{padding:8px 10px;}",
      ".wb-footer{padding:10px 14px;}}",
      "@media (prefers-reduced-motion:reduce){.wb-switch i,.wb-switch i::after,.wb-btn,.wb-toast{transition:none;}}"
    ].join("\n");
  }
  /* ==========================================================
   * 六、共享基础设施（Shadow DOM / Toast / 拖拽），供各模块复用
   * ========================================================== */
  function el(tag, cls) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    return n;
  }

  function ensureShadowRoot() {
    if (shadow && shadow.host && shadow.host.isConnected) return shadow;
    if (shadow) { // 宿主已脱离文档：旧引用全部作废，按新建流程重建
      shadow = null; ball = null; ringBar = null; panel = null; toastEl = null;
    }
    var hostEl = document.getElementById(HOST_ID);
    if (!hostEl) {
      hostEl = document.createElement("div");
      hostEl.id = HOST_ID;
      hostEl.style.cssText =
        "display:block;position:fixed;left:0;top:0;width:100%;height:100%;" +
        "margin:0;padding:0;border:0;background:transparent;" +
        "pointer-events:none;overflow-anchor:none;z-index:2147483647;";
      (document.documentElement || document.body).appendChild(hostEl);
      shadow = hostEl.attachShadow({ mode: "open" });
      buildStyles(shadow);
      buildToast(shadow); // 设置面板在首次打开时才构建（ensurePanel）
    } else if (hostEl.shadowRoot) {
      shadow = hostEl.shadowRoot;
    }
    wbApplyUiTheme(hostEl);
    return shadow;
  }

  // 页面脚本若破坏了宿主/内部节点，滚动时自动重建。
  // 重建一律发生在宿主内部：绝不把宿主从文档里摘下再插回——信息流类长页面
  // 在底部常有站点自己的滚动监听/滚动锚定，宿主摘挂会附带一次文档级增删，
  // 滚动位置容易被连带拖动。
  function ensureUI() {
    var hostEl = document.getElementById(HOST_ID);
    // 面板是懒构建的：从未打开过时 panel 为 null 属正常状态，不触发重建
    // 回到顶部悬浮球也是可选的：平台专版不包含该模块，不能把它当成固定 UI 节点
    var needsBall = !!moduleDef("backToTop");
    var intact = !!(hostEl && hostEl.shadowRoot && shadow &&
      (!needsBall || (ball && ball.isConnected)) &&
      (!panel || panel.isConnected));
    if (intact) return;
    if (!hostEl) {
      deactivateAllModules(); // 旧 DOM 已不在文档中，先撤销各模块任务与监听
      shadow = null; ball = null; ringBar = null; panel = null; toastEl = null;
      ensureShadowRoot(); // 内部完成样式 / Toast 构建
      mountAll();
      return;
    }
    var root = hostEl.shadowRoot;
    if (!root) {
      try { root = hostEl.attachShadow({ mode: "open" }); } catch (e) { return; }
    }
    // 已构建过的面板随宿主一起重建；保持重建前的打开状态
    var hadPanel = !!(panel && panel.isConnected);
    var wasOpen = !!(hadPanel && panel.classList.contains("open"));
    deactivateAllModules(); // 模块 UI 即将重建：先停任务并撤销页面效果，重建后再激活
    while (root.firstChild) root.removeChild(root.firstChild);
    shadow = root;
    ball = null; ringBar = null; panel = null; toastEl = null;
    wbApplyUiTheme(hostEl);
    buildStyles(root);
    buildToast(root);
    if (hadPanel) buildPanel(root);
    mountAll();
    if (wasOpen) openPanel();
  }

  // 重建/首次挂载：先只构建各模块的 UI，再按当前站点与配置激活模块
  function mountAll() {
    MODULE_DEFS.forEach(function (def) {
      try { if (def.mount) def.mount(shadow); } catch (e) { wbReportError("ui", e); }
    });
    syncModuleLifecycle();
  }

  // 已装配到 Shadow Root 的构造样式表（重建时按引用移除旧表，避免重复叠加）
  var shadowStyleSheet = null;

  function buildStyles(root) {
    // 悬浮球样式只随「回到顶部」目标装配：其它脚本拿到空串，不必携带这些规则
    var css = wbShadowCss() + (WB_CSS_BACK_TO_TOP || "");
    // 优先用 Constructable Stylesheet：站点 CSP 为 style-src 'self'（不允许内联样式）时，
    // 注入的 <style> 会被拦截，悬浮球 / 面板会退化成无样式内容（悬浮球的 SVG 圆环
    // 会变成铺满页面的黑色大圆）。adoptedStyleSheets 不受 style-src 限制；
    // 浏览器不支持或构造失败时再回退到 <style>。
    try {
      var win = (root.ownerDocument && root.ownerDocument.defaultView) || window;
      var Sheet = win && win.CSSStyleSheet;
      if (typeof Sheet === "function" && "adoptedStyleSheets" in root) {
        var sheet = new Sheet();
        sheet.replaceSync(css);
        var next = [];
        var prev = root.adoptedStyleSheets || [];
        for (var i = 0; i < prev.length; i++) {
          if (prev[i] !== shadowStyleSheet) next.push(prev[i]);
        }
        next.push(sheet);
        root.adoptedStyleSheets = next;
        shadowStyleSheet = sheet;
        return;
      }
    } catch (e) { /* 回退到 <style> */ }
    var style = document.createElement("style");
    style.id = WB_SHADOW_STYLE_ID;
    style.textContent = css;
    root.appendChild(style);
  }

  // 通用拖拽：拖动结束回调 onDrop(left, top)，未拖动（视为点击）则执行 onClick。
  // 判定「点击」必须同时满足：主键按下 → 同一个 pointerId 抬起 → 位移未超阈值 →
  // 按住时间够短 → 按下与抬起之间页面没滚动过。任一条不满足都不触发 onClick，
  // 避免滑动页面 / 指针捕获残留把「一次普通抬起」误判成「点悬浮球 → 回到顶部」。
  var DRAG_THRESHOLD = 5;  // px，超过即视为拖动
  var CLICK_MAX_MS = 600;  // 按下到抬起的最长间隔，超时视为长按不算点击

  // 全局 blur 只挂一次：UI 被页面脚本破坏后 ensureUI 会重建悬浮球，若每次重建都往
  // window 上加一个监听，长会话里监听会无上限累积，且每个都闭包持有已废弃的节点
  var dragRelease = null;      // 当前可拖拽元素的复位函数（重建时被覆盖）
  var dragBlurHooked = false;

  function makeDraggable(elem, onClick, onDrop) {
    var dragging = false, moved = false;
    var pointerId = null, pressAt = 0, pressScrollSeq = 0;
    var sx = 0, sy = 0, startLeft = 0, startTop = 0;

    function release() {
      if (!dragging && pointerId === null) return; // 幂等：可被全局 blur 无条件调用
      var id = pointerId;
      dragging = false; moved = false; pointerId = null;
      elem.classList.remove("dragging");
      if (id !== null && elem.hasPointerCapture && elem.hasPointerCapture(id)) {
        try { elem.releasePointerCapture(id); } catch (e) { /* ignore */ }
      }
    }

    dragRelease = release;

    elem.addEventListener("pointerdown", function (e) {
      if (e.button !== 0 || e.isPrimary === false) return; // 只认主指针的左键
      dragging = true; moved = false;
      pointerId = e.pointerId;
      pressAt = Date.now(); pressScrollSeq = scrollSeq;
      sx = e.clientX; sy = e.clientY;
      var rect = elem.getBoundingClientRect();
      startLeft = rect.left; startTop = rect.top;
      // 悬浮球的按下/抬起不再冒泡给页面：站点常在整个 document 上挂手势与
      // 「点击空白处」逻辑，阴影树事件冒泡出去会被当成一次页面交互
      e.preventDefault();
      e.stopPropagation();
      try { elem.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    });

    elem.addEventListener("pointermove", function (e) {
      if (!dragging || e.pointerId !== pointerId) return;
      var dx = e.clientX - sx, dy = e.clientY - sy;
      if (!moved && Math.abs(dx) < DRAG_THRESHOLD && Math.abs(dy) < DRAG_THRESHOLD) return;
      moved = true;
      e.stopPropagation();
      elem.classList.add("dragging");
      var w = elem.offsetWidth || BALL_SIZE;
      var h = elem.offsetHeight || BALL_SIZE;
      var left = clamp(startLeft + dx, 4, Math.max(4, window.innerWidth - w - 4));
      var top = clamp(startTop + dy, 4, Math.max(4, window.innerHeight - h - 4));
      elem.style.left = left + "px";
      elem.style.top = top + "px";
    });

    elem.addEventListener("pointerup", function (e) {
      if (!dragging || e.pointerId !== pointerId) return; // 只接受同一次按下的抬起
      var wasMoved = moved;
      var heldMs = Date.now() - pressAt;
      var scrolled = scrollSeq !== pressScrollSeq;
      var rect = elem.getBoundingClientRect();
      release();
      e.stopPropagation();
      if (wasMoved) {
        if (onDrop) onDrop(Math.round(rect.left), Math.round(rect.top));
        return;
      }
      if (scrolled || heldMs > CLICK_MAX_MS) return; // 滑动/长按不算点击
      if (onClick) onClick();
    });

    elem.addEventListener("pointercancel", function () {
      if (dragging) release();
    });
    // 捕获丢失 / 窗口失焦时指针抬起事件可能永远收不到，
    // 必须复位，否则 dragging 会一直挂着，后续任意一次抬起都会被当成点击
    elem.addEventListener("lostpointercapture", function () {
      if (dragging) release();
    });
    if (!dragBlurHooked) {
      dragBlurHooked = true;
      window.addEventListener("blur", function () {
        if (dragRelease) dragRelease();
      });
    }

    elem.addEventListener("contextmenu", function (e) {
      e.preventDefault();
      e.stopPropagation();
      openPanel();
    });
  }

  /* ---------------- Toast ---------------- */
  function buildToast(root) {
    toastEl = el("div", "wb-toast");
    toastEl.setAttribute("role", "status");
    toastEl.setAttribute("aria-live", "polite");
    toastEl.setAttribute("aria-atomic", "true");
    root.appendChild(toastEl);
  }

  function toast(msg) {
    if (!toastEl) return;
    toastEl.textContent = msg;
    toastEl.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.classList.remove("show"); }, 2000);
  }

  /* ==========================================================
 * 十五、模块：知乎优化（配置命名空间 modules.zhihuWide）
 * 隐藏右侧栏 + 自定义中间内容宽度（支持按页面类型覆盖）
   * ----------------------------------------------------------
   * 代码按职责拆分为同目录下多个分片（构建时按序拼接到同一 IIFE）：
   *   zhihu-contract.js  选择器 / 站点结构契约表 / 共享状态 / 几何兜底实例
   *   zhihu-base.css     基础样式（隐藏侧栏、左导航、外壳、问题头部、卡片…）
   *   zhihu-width.css    动态宽度样式（CSS 变量、主栏 / 头部 / 个人主页版心）
   *   zhihu-style.js     CSS 模板展开与样式表注入
   *   zhihu-shell.js     新版 UI 识别、外壳收口、左导航 / 创作按钮 / 卡片模式
   *   zhihu-route.js     问题路由标记、头部居中测量、history 钩子、早期预注入
   *   zhihu-apply.js     DOM 变更过滤、样式应用调度、路由切换、停用清理
   *   zhihu-diag.js      结构契约自检与诊断快照（__wbZhDiag / 面板导出）
   *   zhihu-wide.js      模块声明与激活 / 清理入口
   * ----------------------------------------------------------
   * 两层布局策略：
   * 1) 精确选择器：按页面枚举主栏 / 侧栏类名，纯 CSS 隐藏并调整宽度；
   *    另见 ZH_STRUCTURE 结构契约表（诊断快照逐项输出命中数与矩形）。
   * 2) 几何兜底：站点改版换掉类名时，只在页面级布局层（body 往下 5 层、
   *    宽 ≥900px、高 ≥200px、子元素 ≤40）扫描「左宽右窄且垂直并排」的两列，
   *    给侧栏 / 主栏打上 data-wb-zh-side / data-wb-zh-main 标记。弹窗、抽屉
   *    内部一律跳过；标记复检 / 扫描降频（仅旧版 UI 启用）。
 * 左侧导航（新版 LeanAppHeaderBar 外壳左栏 aside > nav）默认永久隐藏：
 * 运行期只作用于脚本识别并打上 data-wb-zh-rail="1" 的左导航（document-start
 * 首帧尚无标记时由 data-wb-zh-nav="boot" 临时兜底）；新版收口左栏槽位与外壳
 * 占位，旧版用 visibility 保留原生占位；隐藏导航里的原生「创作」按钮保持可见
 * 并固定到右下角（替代看山悬浮按钮）。
   * 宽度设置写入动态样式：
   *   新版 UI 栏宽由 html CSS 变量驱动，直接覆写变量并同步主列 / 头部 / 主页；
   *   旧版 UI：0 = 自适应，>0（默认 850）= 固定宽度居中。
   * 问题页在 DOM 中存在两份头部：
   *   首屏可见的是 .QuestionPage 直接子级、直接包含 <h1> 的整块（约束到版心）；
   *   顶栏 header.LeanAppHeaderBar 内的 .PageHeader 是滚动吸顶副本（绝对定位
   *   容器原生从 Logo 右侧开始且宽度偏窄，按 --wb-zh-qhead-left 对齐回答主列）。
   *   路由标记 html[data-wb-zh-q="1"] 由路径、点击预置与页面世界 history 钩子维持。
 * 卡片式分隔：首页动态 / 问题页回答 / 个人主页动态 / 搜索卡片 / 热榜条目成为
 * 独立简约卡片（12px 圆角 + 1px 细边框 + 12px 间距，无阴影与悬停动效），
 * 信息流与问题回答可分别开关；另提供可选的字号 / 行高阅读排版。
 * 全页面回答收起：自动收起覆盖问题页 / 信息流 / 搜索 / 用户主页 / 收藏等
 * 含 `.RichContent` 的内容页；单击两侧空白处收起当前回答与评论。
 * 问题页支持双击左键收起全部展开态回答（可在面板关闭），优先触发原生
 * [data-zop-retract-question]「收起」按钮并兼容 .ContentItem-more，
 * 跳过弹窗、输入区与交互控件。
 * 页面净化与内容过滤由 zhihu-filter.js 统一处理：展开问题描述（可选）、
 * 移除未登录弹窗、净化搜索、移除高亮链接样式、站外直链（可选）、本地屏蔽
 * 用户 / 关键词 / 视频 / 文章 / 想法 / 盐选 / 关注动态 / 热榜杂项 / 搜索推广。
 * 页面类型由 zhClassifyRoute() 统一判定并写入 html[data-wb-zh-page]，宽度覆盖、
 * 路由联动、诊断与 CSS 作用域共用同一份页面状态。
   * 变更订阅按区域过滤：正文、卡片内部、评论区与弹窗刷新不触发防抖调度。
   * 模块关闭 / 非知乎域名时撤下样式表、标记与导航状态，页面还原原状。
   * ========================================================== */
  var ZH_STYLE_ID = "wb-zh-wide-style";
  var ZH_DYN_ID = "wb-zh-wide-dyn";
  var ZH_EARLY_ID = "wb-zh-wide-early";

  // 模块默认值与设置声明：defineModule 与 document-start 早期注入共用同一份元数据，
  // 避免早期配置解析各自维护默认值 / 类型 / 范围（如 contentWidth 0..2000）
  var ZH_WIDE_DEFAULTS = {
    contentWidth: 850,
    questionWidth: 0,
    feedWidth: 0,
    profileWidth: 0,
    articleWidth: 0,
    hideSideNav: true,
    doubleClickCollapse: true,
    autoCollapseAnswers: true,
    sideClickCollapse: true,
    cardStyle: true,
    feedCardStyle: true,
    answerCardStyle: true,
    readerFontSize: 0,
    readerLineHeight: 0,
    showTypeTips: false,
    showQuestionAuthor: false,
    showQuestionTime: false,
    showFullTime: false,
    pinPublishTime: false,
    collapseAllButton: false,
    expandQuestionDescription: false,
    removeLoginModal: true,
    cleanSearch: true,
    cleanHighlightLink: true,
    directExternalLinks: false,
    blockedUsers: [],
    blockedKeywords: [],
    blockKeywordsInComments: true,
    blockVideo: false,
    blockArticles: false,
    blockPins: false,
    blockYanXuan: false,
    blockFollowReasons: false,
    blockHotNonQuestion: false,
    blockSearchPromos: false
  };
  var ZH_WIDE_SETTINGS = [
    { key: "contentWidth", group: "布局与宽度", label: "全局默认内容宽度 (px，0=自适应铺满)：", min: 0, max: 2000, step: 10 },
    { key: "questionWidth", group: "布局与宽度", label: "问题页覆盖宽度 (px，0=跟随全局)：", min: 0, max: 2000, step: 10 },
    { key: "feedWidth", group: "布局与宽度", label: "首页 / 搜索 / 热榜 / 专栏列表覆盖宽度 (px，0=跟随全局)：", min: 0, max: 2000, step: 10 },
    { key: "profileWidth", group: "布局与宽度", label: "用户 / 机构主页覆盖宽度 (px，0=跟随全局)：", min: 0, max: 2000, step: 10 },
    { key: "articleWidth", group: "布局与宽度", label: "专栏文章页覆盖宽度 (px，0=跟随全局)：", min: 0, max: 2000, step: 10 },
    { key: "hideSideNav", group: "布局与宽度", label: "隐藏左侧导航（创作按钮移到右下角）", type: "boolean" },
    { key: "autoCollapseAnswers", group: "阅读与收起", label: "自动收起页面内的回答（问题 / 信息流 / 搜索 / 主页 / 收藏等）", type: "boolean" },
    { key: "sideClickCollapse", group: "阅读与收起", label: "单击两侧空白处收起当前回答 / 评论（内容页）", type: "boolean" },
    { key: "doubleClickCollapse", group: "阅读与收起", label: "双击左键收起所有回答（问题页）", type: "boolean" },
    { key: "collapseAllButton", group: "阅读与收起", label: "常驻「收起全部回答 / 评论」按钮", type: "boolean", hint: "固定在左下角；点击后兼容延迟关闭悬浮评论" },
    { key: "showTypeTips", group: "阅读与收起", label: "信息流显示内容类型小标签", type: "boolean" },
    { key: "showQuestionAuthor", group: "阅读与收起", label: "问题页显示问题作者", type: "boolean" },
    { key: "showQuestionTime", group: "阅读与收起", label: "问题页显示创建 / 最后编辑时间", type: "boolean" },
    { key: "showFullTime", group: "阅读与收起", label: "展开回答 / 文章 / 想法的完整发布时间", type: "boolean" },
    { key: "pinPublishTime", group: "阅读与收起", label: "把发布时间置顶到内容元信息", type: "boolean" },
    { key: "expandQuestionDescription", group: "阅读与收起", label: "默认展开问题描述（可在页面上手动收起）", type: "boolean" },
    { key: "cardStyle", group: "阅读与收起", label: "总开关：卡片式分隔", type: "boolean" },
    { key: "feedCardStyle", group: "阅读与收起", label: "信息流 / 搜索 / 热榜卡片样式", type: "boolean" },
    { key: "answerCardStyle", group: "阅读与收起", label: "问题回答卡片样式", type: "boolean" },
    { key: "readerFontSize", group: "阅读与收起", label: "回答 / 文章正文字号 (px，0=默认)：", min: 0, max: 24, step: 1 },
    { key: "readerLineHeight", group: "阅读与收起", label: "回答 / 文章行高倍率 (0=默认，如 1.8)：", min: 0, max: 3, step: 0.1 },
    { key: "removeLoginModal", group: "页面净化", label: "未登录时移除登录弹窗与登录遮罩", type: "boolean" },
    { key: "cleanSearch", group: "页面净化", label: "净化搜索框（隐藏热门搜索与占位推荐）", type: "boolean" },
    { key: "cleanHighlightLink", group: "页面净化", label: "移除正文中的搜索高亮链接（还原为普通文本）", type: "boolean" },
    { key: "directExternalLinks", group: "页面净化", label: "站外链接直跳（解码 link.zhihu.com 跳转）", type: "boolean", hint: "默认关闭；开启后绕过知乎跳转确认页" },
    { key: "blockedUsers", group: "内容过滤", label: "屏蔽用户（每行一个用户名）", type: "list", hint: "不区分大小写；信息流、问题回答、搜索、评论与用户主页中隐藏" },
    { key: "blockedKeywords", group: "内容过滤", label: "屏蔽关键词（每行一个关键词）", type: "list", hint: "不区分大小写；标题命中隐藏条目，评论区可按下一项折叠" },
    { key: "blockKeywordsInComments", group: "内容过滤", label: "评论命中屏蔽词时折叠为可点击显示", type: "boolean" },
    { key: "blockVideo", group: "内容过滤", label: "屏蔽视频内容（信息流 / 搜索 / 问题页）", type: "boolean" },
    { key: "blockArticles", group: "内容过滤", label: "屏蔽文章内容（信息流 / 搜索等）", type: "boolean" },
    { key: "blockPins", group: "内容过滤", label: "屏蔽想法内容", type: "boolean" },
    { key: "blockYanXuan", group: "内容过滤", label: "屏蔽盐选 / 付费推广内容", type: "boolean" },
    { key: "blockFollowReasons", group: "内容过滤", label: "屏蔽关注页动态（赞同了 / 关注了 XX）", type: "boolean" },
    { key: "blockHotNonQuestion", group: "内容过滤", label: "热榜仅保留问题条目（隐藏文章 / 直播 / 广告等）", type: "boolean" },
    { key: "blockSearchPromos", group: "内容过滤", label: "净化搜索结果（隐藏相关搜索 / 杂志 / 推广卡片）", type: "boolean" }
  ];

  // 各页面右侧栏（含旧版 / 新版类名，只隐藏不删除 DOM）
  var ZH_SIDE_SEL = [
    ".GlobalSideBar",
    '[class*="CreatorEntrance"]',
    ".Topstory-sideColumn",
    ".Topstory-sidebar",
    ".Question-sideColumn",
    ".QuestionHeader-side",
    ".Question-sidebar",
    ".Profile-sideColumn",
    ".Profile-sidebar",
    ".Search-sideColumn",
    ".SearchMain + div",
    ".SearchSideBar",
    ".SearchSideBar-fallback",
    ".Post-Side",
    ".Post-SideColumn",
    ".Post-SideActions",
    ".Post-Sub",
    ".Post-Row-Content-right",
    ".CollectionsDetailPage-side",
    ".CollectionsDetailPage-sideColumn",
    ".CollectionsDetailPage-sidebar",
    '[data-za-detail-view-path-module="RightSideBar"]'
  ].join(",");

  // 各页面中间内容区
  var ZH_MAIN_SEL = [
    ".Topstory-mainColumn",
    ".Question-mainColumn",
    ".Profile-mainColumn",
    ".SearchMain",
    ".Post-Main",
    ".Post-RichTextContainer",
    ".CollectionsDetailPage-mainColumn",
    ".HotList"
  ].join(",");
  var ZH_MAIN_SELS = ZH_MAIN_SEL.split(",");

  // 外层布局容器：固定宽度时需要放开原有上限才能居中
  var ZH_CONTAINER_SEL = [
    ".Topstory-container",
    ".Question-main",
    ".QuestionPage > div:has(.Question-mainColumn)",
    ".Profile-main",
    ".Search-container",
    ".CollectionsDetailPage"
  ].join(",");

  // 问题页内部仍按旧版心（约 694px）约束的子区块：问题头部子块、回答区、卡片与
  // 「查看全部回答」分隔线（.ViewAll）统一铺满所在容器宽度（头部整行、回答区按配置宽度）。
  var ZH_QUESTION_FILL_SEL = [
    ".QuestionPage .QuestionHeader-content",
    ".QuestionPage .QuestionHeader-main",
    ".QuestionPage .QuestionHeader-footer",
    ".QuestionPage .QuestionHeader-footer-inner",
    ".QuestionPage .QuestionHeader-footer-main",
    ".QuestionPage .QuestionAnswer-content",
    ".QuestionPage .MoreAnswers",
    ".QuestionPage .List",
    ".QuestionPage .List-item",
    ".QuestionPage .Card",
    ".QuestionPage .ContentItem",
    ".QuestionPage .RichContent",
    ".QuestionPage .RichContent-inner",
    ".QuestionPage .ListShortcut",
    ".QuestionPage .ViewAll"
  ].join(",");

  // 问题页回答「收起」按钮作用域：真实知乎展开态使用
  // [data-zop-retract-question]（底部固定栏 / 吸底悬浮栏），旧版或兼容路径
  // 仍可能是 .RichContent 内的 .ContentItem-more「收起」按钮。
  var ZH_ANSWER_COLLAPSE_SEL = [
    "[data-zop-retract-question]",
    ".QuestionPage .RichContent .ContentItem-more",
    ".Question-mainColumn .RichContent .ContentItem-more",
    "[data-wb-zh-main] .RichContent .ContentItem-more"
  ].join(",");

  // 双击收起手势的忽略区域：交互控件、编辑区、顶栏与弹窗不触发
  var ZH_DBLCLICK_IGNORE_SEL = [
    "a",
    "button",
    "input",
    "textarea",
    "select",
    "option",
    "label",
    "summary",
    "[contenteditable]",
    '[role="button"]',
    '[role="tab"]',
    '[role="menuitem"]',
    "header.LeanAppHeaderBar",
    "header.AppHeader",
    "#AnswerFormPortalContainer"
  ].join(",");

  // 自动收起观察器只关心回答内容 / 卡片节点新增，避免无关 DOM 变更触发扫描
  var ZH_COLLAPSE_WATCH_SEL = [
    ".RichContent",
    ".RichContent-inner",
    ".ContentItem",
    ".AnswerItem",
    ".AnswerCard",
    ".TopstoryItem",
    ".List-item",
    "[data-zop-retract-question]",
    ".ContentItem-more",
    ".Comments-container"
  ].join(",");

  var ZH_DENY_SEL = '[role="dialog"],[aria-modal="true"],[class*="Modal"],' +
    '[class*="modal"],[class*="Drawer"],[class*="drawer"],[class*="Popup"],' +
    '[class*="popup"]';

  // 右下角看山悬浮按钮（真实类名 .CornerButtons--kanshan / .CornerAnimayedFlex--kanshan）
  var ZH_KANSHAN_SEL = [
    ".CornerButtons--kanshan",
    ".CornerAnimayedFlex--kanshan",
    '[class*="CornerButtons"][class*="kanshan"]',
    '[class*="CornerButtons"][class*="Kanshan"]',
    '[class*="CornerButtons"] [class*="kanshan"]',
    '[class*="CornerButtons"] [class*="Kanshan"]',
    '.CornerButtonsGroup button[aria-label*="看山"]',
    '.CornerButtonsGroup button[data-tooltip*="看山"]'
  ].join(",");

  // 站点结构契约表：记录脚本依赖的关键 DOM 结构与对应选择器，诊断快照逐项输出
  // 命中数量、所属页面组与首个元素矩形，站点改版时一眼看出哪类页面断在哪一项
  var ZH_STRUCTURE = [
    {
      group: "common",
      key: "topbar",
      label: "新版顶栏",
      sel: "header.LeanAppHeaderBar",
      note: "新版 UI 应用栏（旧版为 header.AppHeader）"
    },
    {
      group: "common",
      key: "topbarOld",
      label: "旧版顶栏",
      sel: "header.AppHeader",
      note: "旧版 UI 应用栏"
    },
    {
      group: "question",
      key: "topbarRow",
      label: "顶栏内容行",
      sel: "header.LeanAppHeaderBar > div",
      note: "自带滚动条补偿负外边距，宽度通常比 clientWidth 大（记入 --wb-zh-sbw）"
    },
    {
      group: "question",
      key: "pageHeaderCopy",
      label: "顶栏 .PageHeader（吸顶头部副本）",
      sel: "header.LeanAppHeaderBar .PageHeader",
      note: "滚动吸顶用副本，首屏常被顶栏 overflow 裁剪，不是首屏可见头部"
    },
    {
      group: "question",
      key: "pageHeaderWrap",
      label: "顶栏 PageHeader 定位容器",
      sel: "header.LeanAppHeaderBar > div > div:has(.PageHeader)",
      note: "原生从 Logo 右侧开始；脚本按回答主列左边界对齐并约束宽度"
    },
    {
      group: "question",
      key: "visibleQuestionHeader",
      label: "首屏可见问题头部",
      sel: ".QuestionPage > div:has(> h1)",
      note: "QuestionPage 直接子级、直接包含 h1 的整块（标题 / 描述 / 操作栏）"
    },
    {
      group: "question",
      key: "mainColumn",
      label: "回答主列",
      sel: ".Question-mainColumn",
      note: "按配置宽度 --wb-zh-w 居中"
    },
    {
      group: "common",
      key: "leftRail",
      label: "左侧导航",
      sel: "aside:has(nav)",
      note: "默认隐藏；脚本识别后会打上 data-wb-zh-rail='1'，仅该标记参与稳定态隐藏"
    },
    {
      group: "common",
      key: "railMark",
      label: "左侧导航标记",
      sel: "[data-wb-zh-rail='1']",
      note: "稳定态左导航隐藏 / 创作按钮定位的唯一作用域"
    },
    {
      group: "feed",
      key: "hotList",
      label: "热榜主列",
      sel: ".HotList",
      note: "按配置宽度居中并套用卡片样式"
    },
    {
      group: "common",
      key: "shell",
      label: "新版外壳标记",
      sel: "[data-wb-zh-shell='1']",
      note: "从左侧导航与主列共同祖先识别，左栏槽位零宽、主区占满"
    },
    {
      group: "common",
      key: "createButton",
      label: "原生创作按钮",
      sel: "[data-wb-zh-create='1']",
      note: "隐藏左导航中保持可见并固定右下角"
    },
    {
      group: "question",
      key: "questionPage",
      label: "问题页外框",
      sel: ".QuestionPage",
      note: "按配置宽度 + 两侧原生 padding 收进版心并居中"
    },
    {
      group: "question",
      key: "questionSide",
      label: "问题页右侧栏",
      sel: ".Question-sideColumn,.Question-sidebar,.QuestionHeader-side",
      note: "精确选择器与几何兜底共同隐藏"
    },
    {
      group: "question",
      key: "questionEditor",
      label: "写回答编辑器门户",
      sel: "#AnswerFormPortalContainer",
      note: "按版心宽度与两侧留白对齐问题头部 / 回答列"
    },
    {
      group: "feed",
      key: "topstoryMain",
      label: "首页主列",
      sel: ".Topstory-mainColumn",
      note: "首页关注 / 推荐信息流主列"
    },
    {
      group: "feed",
      key: "topstoryContainer",
      label: "首页外壳",
      sel: ".Topstory-container",
      note: "隐藏右侧栏后放开原宽度上限"
    },
    {
      group: "feed",
      key: "hotItem",
      label: "热榜条目",
      sel: ".HotItem",
      note: "铺满主列并套用卡片样式"
    },
    {
      group: "profile",
      key: "profileMain",
      label: "用户主页主列",
      sel: ".Profile-mainColumn",
      note: "动态列表所在主列"
    },
    {
      group: "profile",
      key: "profileContainer",
      label: "用户主页外壳",
      sel: ".Profile-main",
      note: "主列 + 头部同宽居中"
    },
    {
      group: "profile",
      key: "profileHeader",
      label: "用户主页头部",
      sel: "#ProfileHeader",
      note: "头部外框与吸顶头部插槽对齐"
    },
    {
      group: "search",
      key: "searchMain",
      label: "搜索主列",
      sel: ".SearchMain",
      note: "搜索结果主列"
    },
    {
      group: "search",
      key: "searchContainer",
      label: "搜索外壳",
      sel: ".Search-container",
      note: "搜索主列 + 右侧栏容器"
    },
    {
      group: "article",
      key: "postMain",
      label: "专栏文章主列",
      sel: ".Post-Main",
      note: "专栏文章正文列"
    },
    {
      group: "article",
      key: "postContent",
      label: "专栏文章正文",
      sel: ".Post-RichTextContainer",
      note: "正文宽度与阅读排版作用域"
    },
    {
      group: "other",
      key: "collectionsMain",
      label: "收藏页主列",
      sel: ".CollectionsDetailPage-mainColumn",
      note: "收藏详情主列"
    }
  ];

  // 几何兜底：布局层几何扫描 / 标记复检 / 清理统一交给共享模块
  var zhGeo = wbLayoutGeometry({
    sideAttr: "data-wb-zh-side",
    mainAttr: "data-wb-zh-main",
    doneAttr: "data-wb-zh-done",
    denySel: ZH_DENY_SEL,
    scanDepth: 5,
    maxChildren: 40,
    tag: "zhihuWide"
  });

  var zhCheckAt = 0;        // 上次标记复检时间
  var zhScanAt = 0;         // 上次几何扫描时间
  var zhScanHit = false;    // 上次扫描是否命中（未命中降频）
  var zhGeoUsed = false;    // 旧版几何兜底是否可能留下过标记
  var zhDisplayDirty = true; // 窗口缩放 / 路由切换后需重新判定主栏 display
  var zhCreateEl = null;    // 隐藏左导航里的原生「创作」按钮（固定到右下角）
  var zhRailEl = null;      // 已识别的左侧导航（稳定态 CSS 只作用于该元素标记）
  var zhRailMarked = null;  // 当前唯一打了 data-wb-zh-rail 的导航节点
  var zhUiModeEl = null;    // 上次判定的顶栏 / 根节点缓存（断开后自动重判）
  var zhUiModeIsNew = false;
  var zhUiModeDetected = false;
  var zhShellEl = null;     // 新版外壳及分支缓存，稳定态跳过几何读取
  var zhMainShellEl = null;
  var zhRailSlotEl = null;
  var zhShellExtras = [];
  var zhShellChildCount = -1;
  var zhNewUi = false;      // 当前页面是否为新版 LeanAppHeaderBar + CSS 变量布局
  var zhLastRoute = null;   // 最近一次应用样式时的路由（pathname + search）
  var zhAnticipateTimer = null; // 点击问题链接预置路由标记后的校验定时器
  var zhRouteGraceUntil = 0; // 路由切换后的宽限期：期间 DOM 变更立即应用，不等防抖
  var zhMeasureDirty = true; // 尺寸 / 路由变化后需要重新测量头部与主列
  var zhMeasuredRow = null;
  var zhMeasuredHead = null;
  var zhMeasuredMain = null;
  var zhDiagEvents = [];    // 诊断事件环形缓冲（路由 / 应用状态变化各记一条）
  var zhDiagLastKey = "";   // 上一条诊断事件的去重 key
  var WB_CSS_ZHIHU_BASE = "/* ==========================================================\n * 知乎模块基础样式（构建时编译为 WB_CSS_ZHIHU_BASE）\n * 占位符 __ZH_xxx__ 由 zhihu-style.js 的 zhBaseCssText() 按结构契约表替换\n * ========================================================== */\n\n/* 新版问题页顶栏内的 .PageHeader（滚动吸顶副本）：绝对定位容器原生从 Logo\n * 右侧（x=83）开始、父级顶栏内容行比可视版心多出滚动条宽（负外边距补偿）；\n * 宽度设为 --wb-zh-w，左边界优先用实测 --wb-zh-qhead-left 对齐回答主列，\n * 尚未测量时按「(父宽 - 滚动条补偿 - 配置宽) / 2」兜底。\n * 注意 .PageHeader 也是用户主页等页面吸顶头部的通用容器类名：这里的宽度 /\n * 居中规则仅适用于问题页，否则会把个人主页顶栏插槽压窄成内容宽导致操作按钮换行 */\nhtml[data-wb-zh-q=\"1\"] header.LeanAppHeaderBar > div > div:has(.PageHeader){left:var(--wb-zh-qhead-left,calc((100% - var(--wb-zh-sbw,0px) - var(--wb-zh-w)) / 2))!important;right:auto!important;width:var(--wb-zh-w)!important;max-width:100%!important;min-width:0!important;box-sizing:border-box!important;transform:none!important;}\nhtml[data-wb-zh-q=\"1\"] header.LeanAppHeaderBar .PageHeader{left:0!important;right:0!important;width:auto!important;max-width:none!important;min-width:0!important;box-sizing:border-box!important;}\n/* 个人主页吸顶头部展开时（隐藏左导航后内容列会贴近左侧 Logo），与站点旧顶栏\n * 一致：隐藏站点 Logo，避免头像 / 头部背景与 Logo 重叠裁切 */\nheader.LeanAppHeaderBar > div:has(.PageHeader.is-shown .ProfileMain-header) > a[aria-label=\"知乎\"]{display:none!important;}\n/* 吸顶头部操作按钮不参与收缩，窄视口时让标签栏内部横向滚动，避免两个按钮被压成两行 */\nheader.LeanAppHeaderBar .PageHeader .ProfileMain-header .ProfileMain-contents{min-width:0!important;}\nheader.LeanAppHeaderBar .PageHeader .ProfileMain-header .ProfileMain-tabsWrapper{flex:0 1 656px!important;min-width:0!important;}\nheader.LeanAppHeaderBar .PageHeader .ProfileMain-header .ProfileMain-tabs{width:100%!important;max-width:656px!important;}\nheader.LeanAppHeaderBar .PageHeader .ProfileMain-header .ProfileMain-buttons{flex:0 0 auto!important;}\n/* 隐藏左侧导航后 --sidenav-width 归零，窄视口 / 内容接近视口宽时顶栏导航的 spacer 收成 0，\n * 「关注 / 热榜」等导航会顶到左侧 Logo 上；给顶栏内容行补足 Logo 右侧 8px 最小空隙，\n * 宽屏时此值为 0，不影响导航与正文列对齐 */\nhtml[data-wb-zh-new=\"1\"] header.LeanAppHeaderBar > div > div:first-of-type:not(:has(.PageHeader)){padding-left:max(0px,calc(72px - var(--sidenav-width) - var(--container-main-column-padding-x, 0px) - (100vw - 80px - var(--sidenav-width) - var(--container-width)) / 2))!important;}\n\n/* 精确类名隐藏右侧栏；几何兜底标记 [data-wb-zh-side] 同步隐藏 */\n__ZH_SIDE_SEL__{display:none!important;}\n[data-wb-zh-side]{display:none!important;}\n/* 兜底标记为原 display:block 的主栏改为 flow-root 重建 BFC */\n[data-wb-zh-main=\"block\"]{display:flow-root!important;}\n\n/* 左侧导航永久隐藏：稳定态只作用于脚本识别并标记的左导航；document-start\n * 首帧尚无标记时用 data-wb-zh-nav=\"boot\" 临时兜底，运行期会切到 hide + rail 标记。\n * 旧版用 visibility 保留原生占位（--sidenav-width 参与版心计算），放开裁剪 /\n * 层叠上下文便于内部创作按钮 fixed 到右下角 */\nhtml[data-wb-zh-nav=\"hide\"] [data-wb-zh-rail=\"1\"],\nhtml[data-wb-zh-nav=\"boot\"] aside:has(nav):not([data-za-detail-view-path-module]){visibility:hidden!important;pointer-events:none!important;overflow:visible!important;transform:none!important;filter:none!important;perspective:none!important;contain:none!important;will-change:auto!important;z-index:2147482000!important;}\nhtml[data-wb-zh-nav=\"hide\"] [data-wb-zh-rail=\"1\"] > div,\nhtml[data-wb-zh-nav=\"hide\"] [data-wb-zh-rail=\"1\"] nav,\nhtml[data-wb-zh-nav=\"boot\"] aside:has(nav):not([data-za-detail-view-path-module]) > div,\nhtml[data-wb-zh-nav=\"boot\"] aside:has(nav):not([data-za-detail-view-path-module]) nav{overflow:visible!important;transform:none!important;filter:none!important;perspective:none!important;contain:none!important;will-change:auto!important;}\n/* 新版 UI 左栏宽度由 --sidenav-width 参与布局，归零并收掉自身宽度（不依赖 data-wb-zh-new，预注入阶段即生效） */\nhtml[data-wb-zh-nav=\"hide\"],\nhtml[data-wb-zh-nav=\"boot\"]{--sidenav-width:0px!important;}\nhtml[data-wb-zh-nav=\"hide\"] [data-wb-zh-rail=\"1\"],\nhtml[data-wb-zh-nav=\"boot\"] aside:has(nav):not([data-za-detail-view-path-module]){width:0!important;min-width:0!important;max-width:0!important;flex:0 0 0!important;padding-left:0!important;padding-right:0!important;margin-left:0!important;margin-right:0!important;border-left:0!important;border-right:0!important;box-sizing:border-box!important;}\n\n/* 新版 UI 外壳（左侧导航 + 间隔 + 内容容器 + 右栏）：主内容区占满整行，左栏槽位零宽，其余占位项隐藏 */\nhtml[data-wb-zh-new=\"1\"] [data-wb-zh-shell=\"1\"]{display:flex!important;flex-direction:row!important;flex-wrap:nowrap!important;gap:0!important;column-gap:0!important;width:100%!important;min-width:0!important;max-width:100%!important;box-sizing:border-box!important;overflow-x:clip!important;}\nhtml[data-wb-zh-new=\"1\"] [data-wb-zh-shell=\"1\"] > [data-wb-zh-main-shell=\"1\"]{flex:1 1 100%!important;width:100%!important;min-width:0!important;max-width:100%!important;margin-left:0!important;margin-right:0!important;}\nhtml[data-wb-zh-new=\"1\"] [data-wb-zh-rail-slot=\"1\"]{flex:0 0 0!important;width:0!important;min-width:0!important;max-width:0!important;height:0!important;min-height:0!important;margin:0!important;padding:0!important;border:0!important;overflow:hidden!important;pointer-events:none!important;}\nhtml[data-wb-zh-new=\"1\"] [data-wb-zh-shell-extra=\"1\"]{display:none!important;}\n\n/* 左导航里的原生创作按钮：在 hidden 父级里重新可见，固定到右下角（原看山按钮位置） */\nhtml[data-wb-zh-nav=\"hide\"] [data-wb-zh-rail=\"1\"] [data-wb-zh-create=\"1\"]{visibility:visible!important;pointer-events:auto!important;position:fixed!important;right:24px!important;bottom:24px!important;left:auto!important;top:auto!important;margin:0!important;width:auto!important;min-width:0!important;max-width:none!important;height:auto!important;min-height:0!important;padding:10px 20px!important;border-radius:999px!important;box-sizing:border-box!important;z-index:2147483000!important;transform:none!important;opacity:1!important;box-shadow:0 6px 18px rgba(5,109,232,.32)!important;}\n/* 看山悬浮按钮隐藏，位置让给创作按钮（仅当已找到并标记原生创作按钮时才隐藏） */\nhtml[data-wb-zh-nav=\"hide\"]:has([data-wb-zh-create=\"1\"]) :is(__ZH_KANSHAN_SEL__){display:none!important;}\n\n/* 问题页内部仍按旧版心（约 694px）约束的子区块铺满所在容器 */\n__ZH_QUESTION_FILL_SEL__{width:100%!important;max-width:100%!important;min-width:0!important;box-sizing:border-box!important;float:none!important;margin-left:0!important;margin-right:0!important;}\n/* 热榜列表 / 条目铺满内容宽度（原 .HotList-list / .HotItem 为定宽） */\n.HotList-list,.HotList .HotItem{width:100%!important;max-width:100%!important;min-width:0!important;box-sizing:border-box!important;margin-left:0!important;margin-right:0!important;}\n\n/* 卡片式分隔：信息流与问题回答可独立开关，统一简约样式 */\nhtml[data-wb-zh-card-answer=\"1\"] :is(.Question-mainColumn .List-item,.Question-mainColumn .AnswerCard,.QuestionPage .Card:has(.AnswerItem),[data-wb-zh-main] .List-item,[data-wb-zh-main] .AnswerCard,[data-wb-zh-main] .Card:has(.AnswerItem)){border:1px solid rgba(128,128,128,.16)!important;border-radius:12px!important;margin-bottom:12px!important;padding:16px 18px!important;box-sizing:border-box!important;box-shadow:none!important;background-clip:padding-box!important;}\nhtml[data-wb-zh-card-feed=\"1\"] :is(.Topstory-mainColumn .TopstoryItem,.Profile-mainColumn .List-item,.ProfileMain .List-item,.SearchMain .SearchResult-Card,.HotList .HotItem,.HotList-list > section){border:1px solid rgba(128,128,128,.16)!important;border-radius:12px!important;margin-bottom:12px!important;padding:16px 18px!important;box-sizing:border-box!important;box-shadow:none!important;background-clip:padding-box!important;}\nhtml[data-wb-zh-card-feed=\"1\"] .Topstory-mainColumn > .WriteArea{margin-bottom:12px!important;}\n\n/* 可选阅读排版：只作用于回答 / 文章正文，避开评论区与元信息 */\nhtml[data-wb-zh-reader-font=\"1\"] :is(.RichContent .RichText.ztext,.Post-RichText,.Post-RichText p){font-size:var(--wb-zh-reader-font-size)!important;}\nhtml[data-wb-zh-reader-line=\"1\"] :is(.RichContent .RichText.ztext,.Post-RichText,.Post-RichText p){line-height:var(--wb-zh-reader-line-height)!important;}\n";
  var WB_CSS_ZHIHU_WIDTH = "/* ==========================================================\n * 知乎模块动态宽度样式（构建时编译为 WB_CSS_ZHIHU_WIDTH）\n * 占位符：__ZH_W__ 宽度表达式、__ZH_MAIN_SEL__ 主栏选择器、\n * __ZH_CONTAINER_SEL__ 外层容器选择器，由 zhihu-style.js 替换\n * 宽度规则不区分新旧版 UI、也不依赖 data-wb-zh-new 标记：旧版 UI 不使用这些\n * CSS 变量，覆写无副作用；document-start 预注入与后续动态样式完全一致，\n * 避免热榜 → 问题页跳转时闪现原生布局\n * ========================================================== */\n\n/* 页面组件栏宽由 html 上的 CSS 变量驱动，直接覆写变量；\n * --container-main-column-padding-x 不在 :root 清零：顶栏内的问题头部用它\n * 作为原生左右内边距，清零会让头部内容贴到页面最左侧；回答区所在\n * main.App-main 后代在下方按路由标记单独清零，避免宽度多出 80px。\n * --container-width 是页面的整宽（主列 + 两侧内边距 + 右栏），新版 UI 的\n * 外壳与顶栏插槽 spacer 都按它计算；若只写成主列宽，会少掉两侧 padding，\n * 顶栏内容区（如个人主页吸顶头部）被挤窄导致操作按钮换行偏移 */\n:root{--wb-zh-w:__ZH_W__!important;--wb-zh-pad-x:var(--container-main-column-padding-x, 0px);--wb-zh-container-w:calc(var(--wb-zh-w) + 2 * var(--wb-zh-pad-x));--container-width:var(--wb-zh-container-w)!important;--container-main-column-width:var(--wb-zh-w)!important;--right-sidebar-width:0px!important;--container-gap:0px!important;}\n/* 新版 UI 外壳左右各留 SafePadding(40px)，主区外层再含两侧 padding-x；\n * 窄视口 / 自适应模式要把这部分从主列可用宽度里扣除，避免外壳横向溢出 */\nhtml[data-wb-zh-new=\"1\"]{--wb-zh-w:max(320px,min(__ZH_W__,calc(100vw - 80px - 2 * var(--container-main-column-padding-x, 0px))))!important;}\n\n/* 外层容器 / 页面网格统一成单列，避免右侧栏隐藏后网格轨道仍占一半宽度 */\n:is(__ZH_CONTAINER_SEL__,.QuestionPage > div:has(.Question-mainColumn),.Profile-main,.Search-container,.CollectionsDetailPage,.CollectionsDetailPage > div:has(.CollectionsDetailPage-mainColumn),div:has(> .HotList)){width:100%!important;max-width:none!important;min-width:0!important;box-sizing:border-box!important;grid-template-columns:minmax(0,1fr)!important;column-gap:0!important;justify-content:center!important;padding-left:0!important;padding-right:0!important;margin-left:auto!important;margin-right:auto!important;}\n\n/* 问题页外框固定为「配置宽度 + 两侧原生内边距」并居中，而不是铺满视口；\n * 否则「写回答」展开的编辑器门户会按视口通栏铺开、左侧贴边 */\nhtml[data-wb-zh-page=\"question\"] .QuestionPage{width:var(--wb-zh-container-w)!important;max-width:100%!important;min-width:0!important;box-sizing:border-box!important;grid-template-columns:minmax(0,1fr)!important;column-gap:0!important;justify-content:center!important;padding-left:0!important;padding-right:0!important;margin-left:auto!important;margin-right:auto!important;}\n\n/* 主栏按配置宽度居中；容器不够宽时允许收缩 */\n:is(__ZH_MAIN_SEL__,[data-wb-zh-main]){width:var(--wb-zh-w)!important;max-width:100%!important;min-width:0!important;box-sizing:border-box!important;flex:0 1 var(--wb-zh-w)!important;float:none!important;padding-left:0!important;padding-right:0!important;margin-left:auto!important;margin-right:auto!important;}\n\n/* 列表 / 卡片容器原先写死的 694px 等定宽铺满主列 */\n:is(.Profile-mainColumn,.ProfileMain,.Topstory-mainColumn,.SearchMain) :is(.List,.List-item,.Card,.TopstoryItem,.SearchResult-Card){width:100%!important;max-width:100%!important;min-width:0!important;box-sizing:border-box!important;margin-left:0!important;margin-right:0!important;}\n\n/* 问题页正文顶部可见的问题头部：位于 .QuestionPage 下、直接包含 h1 标题的整块\n * （顶栏内的 .PageHeader 是滚动吸顶副本，首屏被顶栏裁剪不可见）；约束到与\n * 回答主列相同的版心宽度并居中，使其左边界与回答列对齐 */\nhtml[data-wb-zh-page=\"question\"] .QuestionPage > div:has(> h1){width:var(--wb-zh-w)!important;max-width:100%!important;min-width:0!important;box-sizing:border-box!important;margin-left:auto!important;margin-right:auto!important;}\n\n/* 「写回答」编辑器门户位于问题页内的固定容器中；按配置宽度收进版心并扣掉两侧原生内边距，\n * 使编辑器与问题头部 / 回答列同宽同左边界 */\nhtml[data-wb-zh-page=\"question\"] .QuestionPage #AnswerFormPortalContainer{width:auto!important;max-width:100%!important;min-width:0!important;box-sizing:border-box!important;margin-left:var(--wb-zh-pad-x)!important;margin-right:var(--wb-zh-pad-x)!important;}\n\n/* 用户主页头部与主体同宽居中；头部外框原生包含左右 padding，\n * 宽度按「主列宽 + 2 × padding」计算，内部由站点自身的 margin 对齐主列 */\nhtml[data-wb-zh-page=\"profile\"] .Profile-main,\nhtml[data-wb-zh-page=\"profile\"] #ProfileHeader{width:calc(var(--wb-zh-w) + 2 * var(--container-main-column-padding-x, 0px))!important;max-width:100%!important;min-width:0!important;box-sizing:border-box!important;padding-left:0!important;padding-right:0!important;margin-left:auto!important;margin-right:auto!important;}\n\n/* 问题页首屏（SSR）：语义类名尚未出现，但布局仍由布局变量驱动，且局部元素会\n * 重定义这些变量（如 --container-main-column-width:694px）遮蔽 :root 覆写；\n * 对 App-main 全部后代强制生效，首帧即按配置宽度渲染 */\nhtml[data-wb-zh-q=\"1\"] :is(main.App-main,main.App-main *,.QuestionPage,.QuestionPage *){--container-width:var(--wb-zh-w)!important;--container-main-column-width:var(--wb-zh-w)!important;--container-main-column-padding-x:0px!important;--right-sidebar-width:0px!important;--container-gap:0px!important;}\n";
  var WB_CSS_ZHIHU_FILTER = "/* ==========================================================\n * 知乎页面净化与内容过滤样式（构建时编译为 WB_CSS_ZHIHU_FILTER）\n * 过滤隐藏统一使用 data-wb-zh-filter 标记，模块关闭时移除标记即可还原。\n * ========================================================== */\n\n[data-wb-zh-filter]{display:none!important;}\n\n/* 净化搜索：隐藏热门搜索标签 / 推荐搜索浮层，视觉上隐藏占位文案 */\nhtml[data-wb-zh-clean-search=\"1\"] .AutoComplete-group > .SearchBar-label:not(.SearchBar-label--history),\nhtml[data-wb-zh-clean-search=\"1\"] .AutoComplete-group > [id^=\"AutoComplete2-topSearch-\"],\nhtml[data-wb-zh-clean-search=\"1\"] .AutoComplete-group > [id^=\"AutoComplete3-topSearch-\"]{display:none!important;}\nhtml[data-wb-zh-clean-search=\"1\"] .SearchBar-input input::placeholder,\nhtml[data-wb-zh-clean-search=\"1\"] header input::placeholder{color:transparent!important;opacity:0!important;}\n\n/* 移除正文搜索高亮链接的链接样式，保留原文字 */\nhtml[data-wb-zh-clean-highlight=\"1\"] a[href^=\"https://zhida.zhihu.com/search?\"]{color:inherit!important;text-decoration:none!important;pointer-events:none!important;cursor:text!important;}\n\n/* 未登录时隐藏登录提示与登录弹窗 */\nhtml[data-wb-zh-login=\"1\"] .Question-mainColumnLogin,\nhtml[data-wb-zh-login=\"1\"] .signFlowModal,\nhtml[data-wb-zh-login=\"1\"] [class*=\"signFlowModal\"],\nhtml[data-wb-zh-login=\"1\"] [data-wb-zh-login-modal]{display:none!important;}\n\n/* 屏蔽视频时隐藏首页视频 Tab */\nhtml[data-wb-zh-block-video=\"1\"] .TopstoryTabs a[aria-controls=\"Topstory-zvideo\"]{display:none!important;}\n\n/* 评论关键词命中后折叠为可点击显示，不破坏评论 DOM */\n[data-wb-zh-comment-fold]{display:none!important;}\n.wb-zh-comment-toggle{display:inline-block;margin:2px 0;padding:2px 8px;border:1px dashed rgba(128,128,128,.45);border-radius:6px;background:transparent;color:inherit;font:inherit;font-size:12px;opacity:.72;cursor:pointer;}\n.wb-zh-comment-toggle:hover{opacity:1;}\n\n/* 信息内容增强：类型标签、问题作者 / 时间、完整发布时间与一键收起入口 */\nhtml[data-wb-zh-type-tips=\"1\"] [data-wb-zh-kind=\"question\"] .ContentItem-title::before,\nhtml[data-wb-zh-type-tips=\"1\"] [data-wb-zh-kind=\"article\"] .ContentItem-title::before,\nhtml[data-wb-zh-type-tips=\"1\"] [data-wb-zh-kind=\"video\"] .ContentItem-title::before,\nhtml[data-wb-zh-type-tips=\"1\"] [data-wb-zh-kind=\"pin\"] .ContentItem-title::before,\nhtml[data-wb-zh-type-tips=\"1\"] .HotItem[data-wb-zh-kind=\"question\"] .HotItem-title::before,\nhtml[data-wb-zh-type-tips=\"1\"] .HotItem[data-wb-zh-kind=\"article\"] .HotItem-title::before,\nhtml[data-wb-zh-type-tips=\"1\"] .HotItem[data-wb-zh-kind=\"video\"] .HotItem-title::before,\nhtml[data-wb-zh-type-tips=\"1\"] .HotItem[data-wb-zh-kind=\"pin\"] .HotItem-title::before{display:inline-block;margin-right:6px;padding:1px 6px;border:1px solid currentColor;border-radius:4px;font-size:11px;line-height:18px;vertical-align:2px;content:\"内容\";}\nhtml[data-wb-zh-type-tips=\"1\"] [data-wb-zh-kind=\"question\"] .ContentItem-title::before,\nhtml[data-wb-zh-type-tips=\"1\"] .HotItem[data-wb-zh-kind=\"question\"] .HotItem-title::before{content:\"问题\";color:#0066ff;}\nhtml[data-wb-zh-type-tips=\"1\"] [data-wb-zh-kind=\"article\"] .ContentItem-title::before,\nhtml[data-wb-zh-type-tips=\"1\"] .HotItem[data-wb-zh-kind=\"article\"] .HotItem-title::before{content:\"文章\";color:#ff9500;}\nhtml[data-wb-zh-type-tips=\"1\"] [data-wb-zh-kind=\"video\"] .ContentItem-title::before,\nhtml[data-wb-zh-type-tips=\"1\"] .HotItem[data-wb-zh-kind=\"video\"] .HotItem-title::before{content:\"视频\";color:#ff3b30;}\nhtml[data-wb-zh-type-tips=\"1\"] [data-wb-zh-kind=\"pin\"] .ContentItem-title::before,\nhtml[data-wb-zh-type-tips=\"1\"] .HotItem[data-wb-zh-kind=\"pin\"] .HotItem-title::before{content:\"想法\";color:#34c759;}\n.wb-zh-question-author,.wb-zh-question-time{margin:6px 0 0;color:#646a73;font-size:13px;}\n.wb-zh-question-author{display:flex;align-items:center;gap:6px;}\n.wb-zh-question-author-label{color:#8590a6;}\n.wb-zh-question-author-avatar{width:18px;height:18px;border-radius:50%;object-fit:cover;}\n.wb-zh-question-author a{color:#175199;text-decoration:none;}\n.wb-zh-question-author a:hover{text-decoration:underline;}\n.wb-zh-collapse-all{position:fixed;left:16px;bottom:86px;z-index:9998;padding:7px 11px;border:1px solid rgba(70,80,100,.24);border-radius:999px;background:rgba(255,255,255,.94);color:#444;font-size:12px;line-height:1;box-shadow:0 2px 8px rgba(0,0,0,.08);cursor:pointer;}\n.wb-zh-collapse-all:hover{color:#0066ff;border-color:rgba(0,102,255,.42);}\n@media (max-width:768px){.wb-zh-collapse-all{left:10px;bottom:72px;}}\n[data-wb-zh-time-hide]{display:none!important;}\n";
  /* ---------------- 样式表注入（CSS 源文件在 zhihu-base.css / zhihu-width.css） ---------------- */
  // CSS 分片中的 __ZH_xxx__ 占位符按结构契约表替换为 JS 选择器 / 宽度表达式，
  // 避免在 CSS 与 JS 各维护一份选择器
  function zhCssExpand(tpl, map) {
    return String(tpl || "").replace(/__ZH_([A-Z0-9_]+)__/g, function (m, key) {
      return map && Object.prototype.hasOwnProperty.call(map, key) ? map[key] : m;
    });
  }

  function zhBaseCssText() {
    return zhCssExpand(WB_CSS_ZHIHU_BASE + "\n" + WB_CSS_ZHIHU_FILTER, {
      SIDE_SEL: ZH_SIDE_SEL,
      KANSHAN_SEL: ZH_KANSHAN_SEL,
      QUESTION_FILL_SEL: ZH_QUESTION_FILL_SEL
    });
  }

  function zhEnsureBaseCss() {
    if (!document.head) return;
    if (document.getElementById(ZH_STYLE_ID)) return;
    var style = document.createElement("style");
    style.id = ZH_STYLE_ID;
    style.textContent = zhBaseCssText();
    document.head.appendChild(style);
  }

  function zhWidthCssText(wExpr) {
    return zhCssExpand(WB_CSS_ZHIHU_WIDTH, {
      W: wExpr,
      MAIN_SEL: ZH_MAIN_SEL,
      CONTAINER_SEL: ZH_CONTAINER_SEL
    });
  }

  // 页面类型对应的宽度覆盖键；搜索 / 热榜 / 专栏列表与首页共用 feedWidth
  function zhPageWidthKey(page) {
    if (page === "question") return "questionWidth";
    if (page === "feed" || page === "search") return "feedWidth";
    if (page === "profile") return "profileWidth";
    if (page === "article") return "articleWidth";
    return "";
  }

  function zhResolveWidthForPage(m, page) {
    m = m || {};
    var w = parseFiniteNumber(m.contentWidth);
    if (w === null) w = ZH_WIDE_DEFAULTS.contentWidth;
    var key = zhPageWidthKey(page);
    if (key) {
      var ov = parseFiniteNumber(m[key]);
      if (ov !== null && ov > 0) w = ov;
    }
    return w > 0 ? w : 0;
  }

  function zhResolveWidthForConfig(m) {
    return zhResolveWidthForPage(m, zhClassifyRoute(location.pathname));
  }

  var zhLastWidth = null;
  var zhLastWidthCss = "";

  function zhResetWidthCache() {
    zhLastWidth = null;
    zhLastWidthCss = "";
  }

  function zhUpdateWidthCss(forcedW) {
    if (!document.head) return;
    var w;
    if (typeof forcedW === "number" && isFinite(forcedW)) {
      w = forcedW;
    } else {
      var m = (config && config.modules.zhihuWide) || {};
      w = zhResolveWidthForConfig(m);
    }
    if (w < 0) w = 0;
    var el = document.getElementById(ZH_DYN_ID);
    if (el && zhLastWidth === w && zhLastWidthCss && el.textContent === zhLastWidthCss) return;
    var wExpr = w > 0
      ? "max(320px,min(" + w + "px,calc(100vw - 48px)))"
      : "max(320px,calc(100vw - 48px))";
    var css = zhLastWidth === w && zhLastWidthCss ? zhLastWidthCss : zhWidthCssText(wExpr);
    if (!el) {
      el = document.createElement("style");
      el.id = ZH_DYN_ID;
      document.head.appendChild(el);
    }
    if (el.textContent !== css) el.textContent = css;
    zhLastWidth = w;
    zhLastWidthCss = css;
  }
  /* ---------------- 新版 UI 外壳识别 / 左导航与创作按钮 / 卡片模式 ---------------- */
  function zhSetFlag(el, attr, on) {
    if (!el) return;
    if (on) {
      if (el.getAttribute(attr) !== "1") el.setAttribute(attr, "1");
    } else if (el.hasAttribute(attr)) {
      el.removeAttribute(attr);
    }
  }

  function zhClearShellMarks() {
    var clear = function (el) {
      if (!el) return;
      el.removeAttribute("data-wb-zh-shell");
      el.removeAttribute("data-wb-zh-main-shell");
      el.removeAttribute("data-wb-zh-rail-slot");
      el.removeAttribute("data-wb-zh-shell-extra");
    };
    clear(zhShellEl);
    clear(zhMainShellEl);
    clear(zhRailSlotEl);
    for (var i = 0; i < zhShellExtras.length; i++) {
      clear(zhShellExtras[i]);
    }
    zhShellEl = null;
    zhMainShellEl = null;
    zhRailSlotEl = null;
    zhShellExtras = [];
    zhShellChildCount = -1;
  }

  function zhClearRailMarks() {
    if (zhRailMarked) zhRailMarked.removeAttribute("data-wb-zh-rail");
    zhRailMarked = null;
    zhRailEl = null;
  }

  function zhMarkRail(rail) {
    if (zhRailMarked && zhRailMarked !== rail) {
      zhRailMarked.removeAttribute("data-wb-zh-rail");
      zhRailMarked = null;
    }
    if (rail) {
      zhSetFlag(rail, "data-wb-zh-rail", true);
      zhRailMarked = rail;
    }
    zhRailEl = rail || null;
  }

  // 新版顶栏 header.LeanAppHeaderBar；旧版顶栏 header.AppHeader；两者都缺失时
  // 用「aside 左导航 + React #root / main.App-main」兜底（脚本自己也注入
  // --container-width 等变量，不能再拿变量是否存在做判据）
  function zhDetectNewUi() {
    if (zhUiModeDetected && zhUiModeEl && zhUiModeEl.isConnected) {
      if (zhUiModeEl.tagName === "HEADER") {
        if (zhUiModeEl.classList && zhUiModeEl.classList.contains("LeanAppHeaderBar")) {
          return true;
        }
        if (zhUiModeEl.classList && zhUiModeEl.classList.contains("AppHeader")) {
          return false;
        }
      }
      return zhUiModeIsNew;
    }
    var header = document.querySelector("header.LeanAppHeaderBar");
    if (header) {
      zhUiModeEl = header;
      zhUiModeIsNew = true;
      zhUiModeDetected = true;
      return true;
    }
    header = document.querySelector("header.AppHeader");
    if (header) {
      zhUiModeEl = header;
      zhUiModeIsNew = false;
      zhUiModeDetected = true;
      return false;
    }
    if (!document.querySelector("aside nav")) {
      zhUiModeDetected = false;
      zhUiModeEl = null;
      return false;
    }
    var rootEl = document.querySelector("#root, main.App-main");
    zhUiModeEl = rootEl;
    zhUiModeIsNew = !!rootEl;
    zhUiModeDetected = !!rootEl;
    return zhUiModeIsNew;
  }

  function zhSyncUiMode() {
    var root = document.documentElement;
    if (!root) return false;
    var isNew = zhDetectNewUi();
    zhNewUi = isNew;
    if (isNew) {
      if (root.getAttribute("data-wb-zh-new") !== "1") root.setAttribute("data-wb-zh-new", "1");
    } else if (root.hasAttribute("data-wb-zh-new")) {
      root.removeAttribute("data-wb-zh-new");
    }
    return isNew;
  }

  function zhFindMainRef() {
    var sels = ZH_MAIN_SELS;
    for (var i = 0; i < sels.length; i++) {
      var list;
      try {
        list = document.querySelectorAll(sels[i]);
      } catch (e) {
        continue;
      }
      for (var j = 0; j < list.length; j++) {
        var el = list[j];
        if (el.closest && el.closest(ZH_DENY_SEL)) continue;
        var r = el.getBoundingClientRect();
        if (r.width >= 120 && r.height >= 60) return el;
      }
    }
    return null;
  }

  function zhFindLeftRail() {
    if (zhRailEl && zhRailEl.isConnected &&
        zhRailEl.getAttribute("data-wb-zh-rail") === "1") {
      return zhRailEl;
    }
    var list = document.querySelectorAll("aside");
    for (var i = 0; i < list.length; i++) {
      var el = list[i];
      if (el.getAttribute("data-za-detail-view-path-module")) continue;
      if (!el.querySelector("nav")) continue;
      if (el.closest && el.closest(ZH_DENY_SEL)) continue;
      zhRailEl = el;
      return el;
    }
    return null;
  }

  function zhDirectChildUnder(ancestor, node) {
    if (!ancestor || !node || !ancestor.contains(node)) return null;
    var cur = node;
    while (cur.parentElement && cur.parentElement !== ancestor) cur = cur.parentElement;
    return cur.parentElement === ancestor ? cur : null;
  }

  // 从左侧导航与主栏向上找共同的外壳（flex / grid，且左栏与主栏分属不同子分支），
  // 返回 { shell, leftBranch, mainBranch }
  function zhFindShell(rail, mainRef) {
    if (!rail || !mainRef) return null;
    var vw = window.innerWidth || document.documentElement.clientWidth || 0;
    var ancestor = rail.parentElement;
    for (var depth = 0; ancestor && depth < 16; depth++, ancestor = ancestor.parentElement) {
      if (ancestor === document.body || ancestor === document.documentElement) break;
      if (!ancestor.contains(mainRef)) continue;
      var leftBranch = zhDirectChildUnder(ancestor, rail);
      var mainBranch = zhDirectChildUnder(ancestor, mainRef);
      if (!leftBranch || !mainBranch || leftBranch === mainBranch) continue;
      var r = ancestor.getBoundingClientRect();
      if (!r || r.width < Math.max(320, vw * 0.5)) continue;
      var disp = "";
      try {
        disp = getComputedStyle(ancestor).display;
      } catch (e) {
        disp = "";
      }
      if (!/flex|grid/.test(disp)) continue;
      return { shell: ancestor, leftBranch: leftBranch, mainBranch: mainBranch };
    }
    return null;
  }

  // 给外壳及其直接子项打标：左栏槽位零宽（保留其中原生创作按钮 fixed 可见）、
  // 主内容区占据整行、其余占位项 / 右栏隐藏
  function zhMarkNewShell() {
    if (
      zhShellEl &&
      zhShellEl.isConnected &&
      zhMainShellEl &&
      zhMainShellEl.isConnected &&
      zhRailSlotEl &&
      zhRailSlotEl.isConnected &&
      zhShellEl.children.length === zhShellChildCount &&
      (!zhRailEl || zhRailSlotEl.contains(zhRailEl))
    ) {
      var cachedExtras = true;
      for (var cached = 0; cached < zhShellExtras.length; cached++) {
        if (!zhShellExtras[cached].isConnected) {
          cachedExtras = false;
          break;
        }
      }
      if (cachedExtras) return;
    }
    zhClearShellMarks();
    var rail = zhFindLeftRail();
    if (rail && zhHideSideNavWanted()) zhMarkRail(rail);
    var mainRef = zhFindMainRef();
    var info = zhFindShell(rail, mainRef);
    var shell = info ? info.shell : null;
    var mainBranch = info ? info.mainBranch : null;
    var railBranch = info ? info.leftBranch : null;
    var extras = [];
    if (shell) {
      for (var i = 0; i < shell.children.length; i++) {
        var kid = shell.children[i];
        if (kid !== mainBranch && kid !== railBranch) extras.push(kid);
      }
    }
    if (shell) {
      zhShellEl = shell;
      zhMainShellEl = mainBranch;
      zhRailSlotEl = railBranch;
      zhShellExtras = extras;
      zhShellChildCount = shell.children.length;
      zhSetFlag(shell, "data-wb-zh-shell", true);
      zhSetFlag(mainBranch, "data-wb-zh-main-shell", true);
      zhSetFlag(railBranch, "data-wb-zh-rail-slot", true);
      for (var k = 0; k < extras.length; k++) {
        zhSetFlag(extras[k], "data-wb-zh-shell-extra", true);
      }
    }
  }

  /* ---------------- 左侧导航永久隐藏 + 原生创作按钮移到右下角 ---------------- */
  function zhHideSideNavWanted() {
    var m = (config && config.modules && config.modules.zhihuWide) || {};
    return m.hideSideNav !== false;
  }

  function zhNavAttr(mode) {
    var root = document.documentElement;
    if (!root) return;
    if (mode) {
      if (root.getAttribute("data-wb-zh-nav") !== mode) root.setAttribute("data-wb-zh-nav", mode);
    } else if (root.getAttribute("data-wb-zh-nav")) {
      root.removeAttribute("data-wb-zh-nav");
    }
  }

  function zhNavText(el) {
    return String((el && el.textContent) || "").replace(/\s+/g, "").replace(/[^\u4e00-\u9fa5]/g, "");
  }

  // 在隐藏的左侧导航里找原生「创作」按钮（蓝色 + 创作）：优先文字精确匹配，
  // 其次 href 指向 /creator / aria-label 含创作；直接子级优先
  function zhFindCreateButton(rail) {
    rail = rail || zhFindLeftRail();
    if (!rail) return null;
    if (zhCreateEl && zhCreateEl.isConnected && rail.contains(zhCreateEl) &&
        zhCreateEl.getAttribute("data-wb-zh-create") === "1") return zhCreateEl;
    var nav = rail.querySelector("nav");
    if (!nav) return null;
    var list = nav.querySelectorAll("a,button");
    var best = null, bestScore = 0;
    for (var i = 0; i < list.length; i++) {
      var el = list[i];
      var text = zhNavText(el);
      var href = el.getAttribute("href") || "";
      var aria = el.getAttribute("aria-label") || "";
      var score = 0;
      if (text === "创作") score = 14;
      else if (text === "创作中心") score = 5;
      else if (text.indexOf("创作") >= 0 && text.length <= 6) score = 4;
      if (/\/creator(?:$|[/?#])/.test(href)) score += 3;
      if (aria === "创作") score += 4;
      else if (aria.indexOf("创作") >= 0) score += 2;
      if (!score) continue;
      if (el.parentElement === nav) score += 1;
      if (score > bestScore) { best = el; bestScore = score; }
    }
    if (best) {
      if (zhCreateEl && zhCreateEl !== best) {
        zhCreateEl.removeAttribute("data-wb-zh-create");
      }
      if (best.getAttribute("data-wb-zh-create") !== "1") {
        best.setAttribute("data-wb-zh-create", "1");
      }
      zhCreateEl = best;
    }
    return best;
  }

  function zhClearCreateMarks() {
    if (zhCreateEl) zhCreateEl.removeAttribute("data-wb-zh-create");
    zhCreateEl = null;
  }

  function zhSyncNavMode() {
    if (!config || !isModuleEnabledHere("zhihuWide") || !zhHideSideNavWanted()) {
      zhNavAttr("");
      zhClearRailMarks();
      zhClearCreateMarks();
      return;
    }
    var rail = zhFindLeftRail();
    zhNavAttr("hide");
    if (rail) {
      zhMarkRail(rail);
      zhFindCreateButton(rail);
    } else {
      zhClearRailMarks();
      zhClearCreateMarks();
    }
  }

  function zhCardModuleConfig() {
    return (config && config.modules && config.modules.zhihuWide) || {};
  }

  function zhSyncCardAttrs(m) {
    var root = document.documentElement;
    if (!root) return;
    m = m || {};
    var master = m.cardStyle !== false;
    var feed = master && m.feedCardStyle !== false;
    var answer = master && m.answerCardStyle !== false;
    zhSetFlag(root, "data-wb-zh-card", master);
    zhSetFlag(root, "data-wb-zh-card-feed", feed);
    zhSetFlag(root, "data-wb-zh-card-answer", answer);
  }

  function zhSyncCardMode() {
    if (!config || !isModuleEnabledHere("zhihuWide")) {
      zhSyncCardAttrs({ cardStyle: false });
      return;
    }
    zhSyncCardAttrs(zhCardModuleConfig());
  }

  function zhSyncReaderAttrs(m) {
    var root = document.documentElement;
    if (!root) return;
    m = m || {};
    var font = parseFiniteNumber(m.readerFontSize);
    var line = parseFiniteNumber(m.readerLineHeight);
    if (font !== null && font > 0) {
      var fontVal = font + "px";
      if (root.style.getPropertyValue("--wb-zh-reader-font-size") !== fontVal) {
        root.style.setProperty("--wb-zh-reader-font-size", fontVal);
      }
      zhSetFlag(root, "data-wb-zh-reader-font", true);
    } else {
      root.style.removeProperty("--wb-zh-reader-font-size");
      zhSetFlag(root, "data-wb-zh-reader-font", false);
    }
    if (line !== null && line > 0) {
      var lineVal = String(line);
      if (root.style.getPropertyValue("--wb-zh-reader-line-height") !== lineVal) {
        root.style.setProperty("--wb-zh-reader-line-height", lineVal);
      }
      zhSetFlag(root, "data-wb-zh-reader-line", true);
    } else {
      root.style.removeProperty("--wb-zh-reader-line-height");
      zhSetFlag(root, "data-wb-zh-reader-line", false);
    }
  }

  function zhSyncReaderMode() {
    if (!config || !isModuleEnabledHere("zhihuWide")) {
      zhSyncReaderAttrs({});
      return;
    }
    zhSyncReaderAttrs(zhCardModuleConfig());
  }
  /* ---------------- 问题路由标记 / 头部对齐测量 / 页面世界 history 钩子 ---------------- */
  // 统一页面分类：宽度覆盖、路由标记、诊断与 CSS 作用域共用同一份判断。
  function zhClassifyRoute(path) {
    var raw = String(path || "/");
    var cut = raw.search(/[?#]/);
    if (cut >= 0) raw = raw.slice(0, cut);
    var p = zhNormalizePath(raw);
    if (/^\/question(?:\/|$)/.test(p)) return "question";
    if (/^\/(?:people|org)(?:\/|$)/.test(p)) return "profile";
    if (/^\/search(?:\/|$)/.test(p)) return "search";
    if (/^\/p(?:\/|$)/.test(p)) return "article";
    if (p === "/" || p === "/follow" || p === "/hot" || /^\/column(?:\/|$)/.test(p)) {
      return "feed";
    }
    return "other";
  }

  function zhCurrentPageType() {
    return zhClassifyRoute(location.pathname || "");
  }

  // 问题页首屏（SSR）阶段语义类名（.Question-mainColumn / .QuestionPage）可能尚未出现，
  // 布局变量覆写规则挂在路由标记 html[data-wb-zh-q="1"] 上（document-start 置位，并由
  // 问题链接点击预置与页面世界 history 钩子维持）。
  function zhIsQuestionPath() {
    return zhCurrentPageType() === "question";
  }

  function zhSyncPageFlag() {
    var root = document.documentElement;
    if (!root) return;
    var page = zhAnticipateTimer ? "question" : zhCurrentPageType();
    if (root.getAttribute("data-wb-zh-page") !== page) {
      root.setAttribute("data-wb-zh-page", page);
    }
  }

  function zhSyncQuestionFlag() {
    var root = document.documentElement;
    if (!root) return;
    if (zhIsQuestionPath()) {
      if (root.getAttribute("data-wb-zh-q") !== "1") root.setAttribute("data-wb-zh-q", "1");
    } else if (zhAnticipateTimer) {
      // 点击问题链接后的等待窗口内（URL 尚未更新），保留预置标记
    } else if (root.hasAttribute("data-wb-zh-q")) {
      root.removeAttribute("data-wb-zh-q");
    }
    zhSyncPageFlag();
  }

  var zhMeasureObs = null;
  var zhMeasureObsEls = [];

  function zhResetMeasureObserver() {
    if (zhMeasureObs) {
      try { zhMeasureObs.disconnect(); } catch (e) { /* ignore */ }
    }
    zhMeasureObs = null;
    zhMeasureObsEls = [];
  }

  function zhObserveMeasureEls(els) {
    if (typeof ResizeObserver !== "function") return;
    var valid = [];
    for (var i = 0; i < els.length; i++) {
      if (els[i] && valid.indexOf(els[i]) < 0) valid.push(els[i]);
    }
    if (valid.length === zhMeasureObsEls.length) {
      var same = true;
      for (var j = 0; j < valid.length; j++) {
        if (valid[j] !== zhMeasureObsEls[j]) { same = false; break; }
      }
      if (same) return;
    }
    zhResetMeasureObserver();
    if (!valid.length) return;
    try {
      zhMeasureObs = new ResizeObserver(function () {
        if (document.hidden) return;
        zhMeasureDirty = true;
        zhSchedule();
      });
      for (var k = 0; k < valid.length; k++) zhMeasureObs.observe(valid[k]);
      zhMeasureObsEls = valid;
    } catch (e) {
      zhResetMeasureObserver();
    }
  }

  function zhClearQuestionMeasureVars() {
    var root = document.documentElement;
    if (root && root.style) {
      root.style.removeProperty("--wb-zh-qhead-left");
      root.style.removeProperty("--wb-zh-sbw");
    }
    zhResetMeasureObserver();
  }

  // 顶栏 PageHeader 定位容器的居中补偿：父级顶栏内容行比可视版心多出滚动条宽
  // （负外边距补偿），仅靠 50% 居中会偏右半个滚动条宽；写入 --wb-zh-sbw 供 CSS
  // 公式兜底（首帧 / SSR 阶段即可精确居中），并用 --wb-zh-qhead-left 实测对齐回答
  // 主列左边界（语义类名未出现时回退到 CSS 公式）
  function zhMeasureLayout(force) {
    var root = document.documentElement;
    if (!root || !root.style) return;
    if (!force && !zhMeasureDirty &&
        zhMeasuredRow && zhMeasuredRow.isConnected &&
        zhMeasuredHead && zhMeasuredHead.isConnected &&
        zhMeasuredMain && zhMeasuredMain.isConnected) return;
    var row = null, head = null, main = null;
    try { row = document.querySelector("header.LeanAppHeaderBar > div"); } catch (e) { row = null; }
    try { head = document.querySelector("header.LeanAppHeaderBar .PageHeader"); } catch (e) { head = null; }
    try { main = document.querySelector(".Question-mainColumn"); } catch (e) { main = null; }
    if (!force && !zhMeasureDirty &&
        row === zhMeasuredRow && head === zhMeasuredHead && main === zhMeasuredMain) return;
    zhMeasuredRow = row;
    zhMeasuredHead = head;
    zhMeasuredMain = main;
    zhMeasureDirty = false;
    zhObserveMeasureEls([row, head, main]);
    if (row) {
      var r = row.getBoundingClientRect();
      var cw = root.clientWidth || 0;
      var sbw = r.width - cw;
      if (!(sbw > 0) || sbw > 80) sbw = 0;
      var val = sbw.toFixed(1) + "px";
      if (root.style.getPropertyValue("--wb-zh-sbw") !== val) {
        root.style.setProperty("--wb-zh-sbw", val);
      }
    } else if (root.style.getPropertyValue("--wb-zh-sbw")) {
      root.style.removeProperty("--wb-zh-sbw");
    }
    var wrap = head && head.parentElement && head.parentElement.parentElement;
    var parent = wrap && wrap.parentElement;
    if (!parent) {
      if (root.style.getPropertyValue("--wb-zh-qhead-left")) {
        root.style.removeProperty("--wb-zh-qhead-left");
      }
      return;
    }
    var pr = parent.getBoundingClientRect();
    var leftVal = "";
    if (main) {
      var mr = main.getBoundingClientRect();
      if (mr.width > 0 && pr.width > 0) {
        var dx = Math.round((mr.left - pr.left) * 10) / 10;
        if (Math.abs(dx) < 400) leftVal = dx + "px";
      }
    }
    if (leftVal) {
      if (root.style.getPropertyValue("--wb-zh-qhead-left") !== leftVal) {
        root.style.setProperty("--wb-zh-qhead-left", leftVal);
      }
    } else if (root.style.getPropertyValue("--wb-zh-qhead-left")) {
      root.style.removeProperty("--wb-zh-qhead-left");
    }
  }

  function zhSyncSbwVar(force) {
    zhMeasureLayout(!!force);
  }

  function zhSyncQuestionHeadOffset(force) {
    zhMeasureLayout(!!force);
  }

  // 站内链接是否指向问题页（供共享 wbWatchLinks 判定）
  function zhIsQuestionUrl(url) {
    return zhClassifyRoute((url && url.pathname) || "") === "question";
  }

  // 点击问题链接时：站点路由可能先渲染新页面再更新 URL，隔离沙箱里也拦不到
  // 页面世界的 history；在捕获阶段按链接目标预置问题路由标记，新页面首帧即命中 CSS。
  // 若实际没有发生跳转，再由校验定时器按真实路径纠正标记
  function zhOnQuestionLinkClick(url) {
    if (url.pathname + url.search === wbRouteKey()) return;
    var root = document.documentElement;
    if (root && root.getAttribute("data-wb-zh-q") !== "1") root.setAttribute("data-wb-zh-q", "1");
    if (root) root.setAttribute("data-wb-zh-page", "question");
    var m = (config && config.modules && config.modules.zhihuWide) || ZH_WIDE_DEFAULTS;
    wbSafeRun("zhihuWide", function () {
      zhUpdateWidthCss(zhResolveWidthForPage(m, "question"));
    });
    // 预置滚动条补偿变量，新页面首帧的头部 CSS 公式即可对准回答列
    wbSafeRun("zhihuWide", function () { zhSyncSbwVar(true); });
    if (zhAnticipateTimer) clearTimeout(zhAnticipateTimer);
    zhAnticipateTimer = setTimeout(function () {
      zhAnticipateTimer = null;
      try {
        zhSyncQuestionFlag();
        zhUpdateWidthCss();
      } catch (err) { /* ignore */ }
    }, 400);
  }

  /* ---------------- 同页 Tab 切换自动回到顶部 ---------------- */
  // 首页顶栏 关注 / 推荐 / 热榜 等同一页面下的 Tab 切换走 SPA 更新，站点不会
  // 重置窗口滚动位置：新 Tab 会停在上一个 Tab 的滚动高度。这里同时覆盖点击
  // （含不改 URL 的页内 Tab 切换）与路由变化（history / replaceState），把页面
  // 带回顶部；浏览器前进 / 后退（popstate）不干预，保留原有滚动还原行为。
  var ZH_HOME_TAB_PATHS = { "/": 1, "/follow": 1, "/hot": 1 };
  var ZH_TAB_ROOTS = { people: 1, org: 1, topic: 1, collection: 1 };
  var ZH_HEADER_TAB_TEXT = { "关注": 1, "推荐": 1, "热榜": 1 };

  function zhMapHas(map, key) {
    return !!map && Object.prototype.hasOwnProperty.call(map, key);
  }

  function zhNormalizePath(path) {
    var p = String(path || "/");
    if (p.charAt(0) !== "/") p = "/" + p;
    p = p.replace(/\/+$/, "");
    return p || "/";
  }

  function zhPathSegments(path) {
    var p = zhNormalizePath(path);
    return p === "/" ? [] : p.slice(1).split("/");
  }

  function zhSplitRoute(key) {
    var s = String(key || "");
    var qi = s.indexOf("?");
    return qi < 0
      ? { path: zhNormalizePath(s), search: "" }
      : { path: zhNormalizePath(s.slice(0, qi)), search: s.slice(qi + 1) };
  }

  // 是否属于同页 Tab 切换：同一路径仅查询参数变化（搜索分类 / 排序筛选），
  // 或首页 关注 / 推荐 / 热榜 之间、同一资源根路径下的单个 Tab 段之间切换
  // （用户主页 / 机构主页 / 话题 / 收藏等：/people/<id> ↔ /people/<id>/answers）
  function zhIsTabSwitchRoute(prevKey, nextKey) {
    if (!prevKey || !nextKey || prevKey === nextKey) return false;
    var a = zhSplitRoute(prevKey);
    var b = zhSplitRoute(nextKey);
    if (a.path === b.path) return a.search !== b.search;
    if (zhMapHas(ZH_HOME_TAB_PATHS, a.path) && zhMapHas(ZH_HOME_TAB_PATHS, b.path)) return true;
    var sa = zhPathSegments(a.path);
    var sb = zhPathSegments(b.path);
    if (sa.length < 2 || sb.length < 2) return false;
    if (!zhMapHas(ZH_TAB_ROOTS, sa[0]) || sa[0] !== sb[0] || sa[1] !== sb[1]) return false;
    return Math.max(sa.length, sb.length) <= 3;
  }

  function zhIsTabPath(path) {
    var p = zhNormalizePath(path);
    if (zhMapHas(ZH_HOME_TAB_PATHS, p)) return true;
    var seg = zhPathSegments(p);
    return seg.length >= 2 && seg.length <= 3 && zhMapHas(ZH_TAB_ROOTS, seg[0]);
  }

  function zhScrollToTop() {
    var y = window.pageYOffset || document.documentElement.scrollTop ||
      (document.body && document.body.scrollTop) || 0;
    if (y < 2) return;
    try {
      window.scrollTo({ top: 0, left: 0, behavior: "instant" });
    } catch (e) {
      try { window.scrollTo(0, 0); } catch (e2) {
        document.documentElement.scrollTop = 0;
        if (document.body) document.body.scrollTop = 0;
      }
    }
  }

  // 顶栏 关注 / 推荐 / 热榜 即使不是 <a>（纯点击切换状态、不改 URL）也按
  // 点击目标回溯到顶栏内文本精确命中的元素判断
  function zhIsHeaderTabText(target) {
    if (!target || !target.closest) return false;
    var hdr = target.closest("header.LeanAppHeaderBar, header.AppHeader");
    if (!hdr) return false;
    var cur = target;
    while (cur && cur !== hdr.parentElement) {
      var txt = String(cur.textContent || "").replace(/\s+/g, "");
      if (zhMapHas(ZH_HEADER_TAB_TEXT, txt)) return true;
      cur = cur.parentElement;
    }
    return false;
  }

  // 捕获阶段监听 Tab 点击：在站点切换内容 / 更新 history 之前就回到顶部，
  // 覆盖不修改 URL 的页内 Tab 切换；返回注销函数
  function zhWatchTabClicks() {
    var handler = function (e) {
      if (!e || e.defaultPrevented || e.button !== 0 ||
          e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      var t = e.target;
      if (!t || !t.closest) return;
      if (zhIsHeaderTabText(t)) {
        zhScrollToTop();
        return;
      }
      var el = t.closest('a[href],[role="tab"]');
      if (!el) return;
      if (el.target === "_blank" || el.hasAttribute("download")) return;
      if (el.closest(ZH_DENY_SEL)) return;
      var inHeader = !!el.closest("header.LeanAppHeaderBar, header.AppHeader");
      var isRoleTab = el.getAttribute("role") === "tab";
      var tabRoute = false;
      if (el.tagName === "A") {
        if (el.origin && el.origin !== location.origin) return;
        var from = wbRouteKey();
        var targetPath = el.pathname || "";
        var to = targetPath + (el.search || "");
        tabRoute =
          to === from
            ? zhIsTabPath(targetPath)
            : zhIsTabSwitchRoute(from, to);
      }
      if (!inHeader && !isRoleTab && !tabRoute) return;
      zhScrollToTop();
    };
    document.addEventListener("click", handler, true);
    return function () {
      document.removeEventListener("click", handler, true);
    };
  }

  /* ---------------- 回答收起：默认 / 双击 / 内容页两侧快捷 ---------------- */
  function zhDoubleClickCollapseWanted() {
    var m = (config && config.modules && config.modules.zhihuWide) || {};
    return m.doubleClickCollapse !== false;
  }

  function zhAutoCollapseWanted() {
    var m = (config && config.modules && config.modules.zhihuWide) || {};
    return m.autoCollapseAnswers !== false;
  }

  function zhSideClickCollapseWanted() {
    var m = (config && config.modules && config.modules.zhihuWide) || {};
    return m.sideClickCollapse !== false;
  }

  function zhAutoCollapseActive() {
    return hostIs("zhihu.com") && isModuleEnabledHere("zhihuWide") &&
      zhAutoCollapseWanted();
  }

  function zhIsCollapseButton(btn) {
    if (!btn) return false;
    if (btn.hasAttribute("data-zop-retract-question")) return true;
    var txt = String(btn.textContent || "").replace(/\s+/g, "");
    if (txt.indexOf("收起") >= 0) return true;
    try {
      return !!btn.querySelector(".ContentItem-arrowIcon.is-active");
    } catch (e) {
      return false;
    }
  }

  function zhAnswerRootOf(btn) {
    if (!btn) return null;
    if (btn.closest) {
      var root = btn.closest(".RichContent");
      if (root) return root;
      root = btn.closest(".AnswerItem,.AnswerCard,.List-item,.TopstoryItem,.Card");
      if (root) return root;
    }
    return btn;
  }

  function zhRootCollapsed(root) {
    return !!(root && root.classList && root.classList.contains("is-collapsed"));
  }

  function zhHasLayoutBox(el) {
    if (!el || !el.getBoundingClientRect) return false;
    var r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  }

  function zhInViewport(el) {
    if (!el || !el.getBoundingClientRect) return false;
    var r = el.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) return false;
    var vw = window.innerWidth || document.documentElement.clientWidth || 0;
    var vh = window.innerHeight || document.documentElement.clientHeight || 0;
    return r.right > 0 && r.left < vw && r.bottom > 0 && r.top < vh;
  }

  function zhRootCollapseButton(root, preferVisible) {
    if (!root || !root.querySelectorAll) return null;
    if (zhRootCollapsed(root)) return null;
    var list = root.querySelectorAll("[data-zop-retract-question],.ContentItem-more");
    var first = null;
    for (var i = 0; i < list.length; i++) {
      var btn = list[i];
      if (!btn || !btn.isConnected || btn.disabled) continue;
      if (btn.closest && btn.closest(ZH_DENY_SEL)) continue;
      if (!zhIsCollapseButton(btn)) continue;
      if (preferVisible && zhInViewport(btn)) return btn;
      if (!first) first = btn;
    }
    return first;
  }

  // 两阶段处理：先收集目标并完成布局读取，再统一点击，避免 click 后逐条
  // 读取 rect 触发强制回流（回答较多时会造成明显延迟）。
  function zhCollectCollapseTargets() {
    var list = document.querySelectorAll(ZH_ANSWER_COLLAPSE_SEL);
    if (!list.length) {
      list = document.querySelectorAll(
        "main.App-main [data-zop-retract-question],main.App-main .RichContent .ContentItem-more," +
          ".QuestionPage [data-zop-retract-question],.QuestionPage .RichContent .ContentItem-more"
      );
    }
    var seen = [];
    var targets = [];
    for (var i = 0; i < list.length; i++) {
      var btn = list[i];
      if (!btn || !btn.isConnected || btn.disabled) continue;
      if (btn.closest && btn.closest(ZH_DENY_SEL)) continue;
      var root = zhAnswerRootOf(btn);
      if (seen.indexOf(root) >= 0) continue;
      if (zhRootCollapsed(root)) {
        seen.push(root);
        continue;
      }
      if (!zhIsCollapseButton(btn)) continue;
      if (!zhHasLayoutBox(btn)) continue;
      seen.push(root);
      targets.push(btn);
    }
    return targets;
  }

  // 只点击回答正文内、当前处于展开态的「收起」按钮；已收起回答直接跳过，
  // 避免把「展开阅读全文」按钮反向点开。
  function zhCollapseAllAnswers() {
    var targets = zhCollectCollapseTargets();
    for (var i = 0; i < targets.length; i++) {
      if (targets[i].isConnected) targets[i].click();
    }
    return targets.length;
  }

  function zhAnswerRootsForPage() {
    var list = document.querySelectorAll(
      ".TopstoryItem .RichContent,.AnswerCard .RichContent,.List-item .RichContent," +
        ".SearchResult-Card .RichContent,.Question-mainColumn .RichContent," +
        ".Profile-main .RichContent,.CollectionsDetailPage .RichContent," +
        ".TopicFeedItem .RichContent,[data-wb-zh-main] .RichContent"
    );
    if (!list.length) list = document.querySelectorAll("main.App-main .RichContent");
    return list;
  }

  function zhAutoCollapseRootsFromNodes(nodes) {
    var out = [];
    var seen = typeof WeakSet === "function" ? new WeakSet() : null;
    var add = function (el) {
      if (!el || el.nodeType !== 1) return;
      if (seen) {
        if (seen.has(el)) return;
        seen.add(el);
      } else if (out.indexOf(el) >= 0) {
        return;
      }
      out.push(el);
    };
    for (var i = 0; i < nodes.length; i++) {
      var node = nodes[i];
      if (!node || node.nodeType !== 1) continue;
      if (node.closest) {
        var up = node.closest(".RichContent");
        if (up) add(up);
      }
      if (node.matches && node.matches(".RichContent")) add(node);
      if (node.querySelectorAll) {
        var list = node.querySelectorAll(".RichContent");
        for (var j = 0; j < list.length; j++) add(list[j]);
      }
    }
    return out;
  }

  function zhAutoCollapsePass(nodes) {
    if (!zhAutoCollapseActive()) return;
    var roots = nodes && nodes.length
      ? zhAutoCollapseRootsFromNodes(nodes)
      : zhAnswerRootsForPage();
    var targets = [];
    for (var i = 0; i < roots.length; i++) {
      var root = roots[i];
      if (!root || !root.isConnected) continue;
      if (root.closest && root.closest(ZH_DENY_SEL)) continue;
      if (root.getAttribute("data-wb-zh-auto-seen") === "1") continue;
      if (!zhHasLayoutBox(root)) continue;
      root.setAttribute("data-wb-zh-auto-seen", "1");
      if (zhRootCollapsed(root)) continue;
      var btn = zhRootCollapseButton(root, false);
      if (!btn || !zhHasLayoutBox(btn)) continue;
      targets.push(btn);
    }
    for (var j = 0; j < targets.length; j++) {
      if (targets[j].isConnected) targets[j].click();
    }
  }

  var zhAutoCollapsePending = [];
  var zhAutoCollapseFull = false;
  var zhAutoCollapseFrame = wbRafThrottle(function () {
    var full = zhAutoCollapseFull;
    var pending = zhAutoCollapsePending;
    zhAutoCollapseFull = false;
    zhAutoCollapsePending = [];
    wbSafeRun("zhihuWide", function () {
      zhAutoCollapsePass(full ? null : pending);
    });
  });

  function zhAutoCollapseSoon(records) {
    if (!zhAutoCollapseActive()) return;
    if (records && records.length) {
      for (var i = 0; i < records.length; i++) {
        var rec = records[i];
        if (!rec) continue;
        var added = rec.addedNodes || [];
        for (var j = 0; j < added.length; j++) {
          if (added[j] && added[j].nodeType === 1) {
            zhAutoCollapsePending.push(added[j]);
          }
        }
      }
    } else {
      zhAutoCollapseFull = true;
    }
    zhAutoCollapseFrame();
  }

  function zhCancelAutoCollapse() {
    zhAutoCollapseFrame.cancel();
    zhAutoCollapsePending = [];
    zhAutoCollapseFull = false;
  }

  function zhClearAutoSeenMarks() {
    var list = document.querySelectorAll("[data-wb-zh-auto-seen]");
    for (var i = 0; i < list.length; i++) list[i].removeAttribute("data-wb-zh-auto-seen");
  }

  function zhCollapseMutationsRelevant(records) {
    if (!zhAutoCollapseActive()) return false;
    for (var i = 0; i < records.length; i++) {
      var rec = records[i];
      if (!rec || rec.type !== "childList") continue;
      var nodes = rec.addedNodes || [];
      for (var j = 0; j < nodes.length; j++) {
        var node = nodes[j];
        if (!node || node.nodeType !== 1) continue;
        if (node.matches && node.matches(ZH_COLLAPSE_WATCH_SEL)) return true;
        if (node.querySelector && node.querySelector(ZH_COLLAPSE_WATCH_SEL)) return true;
      }
    }
    return false;
  }

  function zhCommentCollapseButton(root) {
    if (!root || !root.querySelectorAll) return null;
    var list = root.querySelectorAll(
      ".Comments-container button,.ContentItem-actions button,.ContentItem-action button,button.ContentItem-action"
    );
    var first = null;
    for (var i = 0; i < list.length; i++) {
      var btn = list[i];
      if (!btn || !btn.isConnected || btn.disabled) continue;
      if (btn.closest && btn.closest(ZH_DENY_SEL)) continue;
      var txt = String(btn.textContent || "").replace(/\s+/g, "");
      if (txt.indexOf("收起评论") < 0) continue;
      if (zhInViewport(btn)) return btn;
      if (!first) first = btn;
    }
    return first;
  }

  function zhFindCurrentFeedAnswerRoot() {
    var sticky = document.querySelector(
      ".ContentItem-actions.Sticky.RichContent-actions.is-fixed.is-bottom"
    );
    if (sticky && zhInViewport(sticky)) {
      return sticky.closest(".RichContent") ||
        sticky.closest(".TopstoryItem,.AnswerCard,.List-item,.Card") || sticky;
    }
    var list = document.querySelectorAll(".TopstoryItem,.AnswerCard,.List-item,.SearchResult-Card");
    var vh = window.innerHeight || document.documentElement.clientHeight || 0;
    var mid = vh / 2;
    var best = null, bestDist = Infinity;
    for (var i = 0; i < list.length; i++) {
      var root = list[i];
      if (!root || (root.closest && root.closest(ZH_DENY_SEL))) continue;
      var r = root.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0 || r.bottom <= 0 || r.top >= vh) continue;
      var answerBtn = zhRootCollapseButton(root, true);
      var commentBtn = zhCommentCollapseButton(root);
      if (!answerBtn && !commentBtn) continue;
      var center = (Math.max(r.top, 0) + Math.min(r.bottom, vh)) / 2;
      var dist = Math.abs(center - mid);
      if (dist < bestDist) {
        best = root;
        bestDist = dist;
      }
    }
    return best;
  }

  function zhCollapseCurrentVisible() {
    var root = zhFindCurrentFeedAnswerRoot();
    if (!root) return false;
    var did = false;
    var commentBtn = zhCommentCollapseButton(root);
    var answerBtn = zhRootCollapseButton(root, true);
    if (commentBtn) {
      commentBtn.click();
      did = true;
    }
    if (answerBtn && answerBtn.isConnected) {
      answerBtn.click();
      did = true;
    }
    return did;
  }

  function zhWatchDoubleClickCollapse() {
    var handler = function (e) {
      if (!e || e.button !== 0 || e.defaultPrevented) return;
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      if (!hostIs("zhihu.com") || !isModuleEnabledHere("zhihuWide")) return;
      if (!zhDoubleClickCollapseWanted() || zhCurrentPageType() !== "question") return;
      var t = e.target;
      if (!t || !t.closest) return;
      if (t.closest(ZH_DBLCLICK_IGNORE_SEL) || t.closest(ZH_DENY_SEL)) return;
      var collapsed = zhCollapseAllAnswers();
      if (!collapsed) return;
      try { e.preventDefault(); } catch (err) { /* ignore */ }
      try {
        var sel = window.getSelection && window.getSelection();
        if (sel && sel.removeAllRanges) sel.removeAllRanges();
      } catch (err) { /* ignore */ }
      if (typeof toast === "function") toast("已收起 " + collapsed + " 条回答");
    };
    document.addEventListener("dblclick", handler, true);
    return function () {
      document.removeEventListener("dblclick", handler, true);
    };
  }

  function zhWatchSideClickCollapse() {
    var handler = function (e) {
      if (!e || e.button !== 0 || e.detail !== 1 || e.defaultPrevented) return;
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      if (!hostIs("zhihu.com") || !isModuleEnabledHere("zhihuWide")) return;
      if (!zhSideClickCollapseWanted()) return;
      if (zhCurrentPageType() === "article") return;
      var t = e.target;
      if (!t || !t.closest) return;
      if (t.closest(ZH_DBLCLICK_IGNORE_SEL) || t.closest(ZH_DENY_SEL)) return;
      if (t.closest(".RichContent,.ContentItem,.TopstoryItem,.AnswerCard,.List-item,.Comments-container,.Card,.Topstory-mainColumn")) {
        return;
      }
      if (!t.closest("main.App-main,.Topstory-container,.Topstory,#root,body")) return;
      if (!zhCollapseCurrentVisible()) return;
      try { e.preventDefault(); } catch (err) { /* ignore */ }
    };
    document.addEventListener("click", handler, true);
    return function () {
      document.removeEventListener("click", handler, true);
    };
  }

  /* ---------------- document-start 早期预注入 ---------------- */
  function zhTryEarlyCss(w) {
    if (!document.head) return false;
    zhEnsureBaseCss();
    zhUpdateWidthCss(w);
    return !!(document.getElementById(ZH_STYLE_ID) && document.getElementById(ZH_DYN_ID));
  }

  function zhApplyEarly(m) {
    var root = document.documentElement;
    if (!root) return false;
    if (m.hideSideNav) zhNavAttr("boot");
    zhSyncCardAttrs(m);
    zhSyncReaderAttrs(m);
    zhSyncFilterRootAttrs(m);
    zhSyncQuestionFlag(); // 首屏 SSR 阶段语义类名未出现，宽度 / 头部规则挂在路由标记上
    if (zhCurrentPageType() === "question") {
      wbSafeRun("zhihuWide", function () { zhSyncSbwVar(); });
    }
    zhLastRoute = wbRouteKey();
    return zhTryEarlyCss(zhResolveWidthForPage(m, zhCurrentPageType()));
  }

  // @run-at document-start：首帧前就写入关键样式（宽度变量 / 左导航隐藏 /
  // 问题页与热榜铺满 / 卡片规则），并预置 html 标记，避免从热榜等页面进入
  // 问题页时先闪现一帧原生布局。路径排除 / 根节点尚未创建时的重试统一交给
  // 核心早期启动器，避免各模块重复维护一套时序逻辑
  function zhEarlyBoot() {
    bootEarlyModule("zhihuWide", {
      defaults: ZH_WIDE_DEFAULTS,
      settings: ZH_WIDE_SETTINGS,
      hostOk: function () { return hostIs("zhihu.com"); },
      apply: zhApplyEarly
    });
  }

  zhEarlyBoot();
  /* ---------------- DOM 变更过滤 / 样式应用调度 / 停用清理 ---------------- */
  // DOM 变更过滤：这些区域内部只会发生内容刷新（点赞/评论数、展开评论、富文本内嵌
  // 组件、弹窗等），卡片与页面布局本身不变，无需重新应用样式或触发几何扫描。
  // 目标元素落在其中（含自身）的 childList 变更视为无关。
  var ZH_MUTATION_IGNORE_SEL = [
    ".RichContent",
    ".Post-RichText",
    ".Comments-container",
    ".CommentContent",
    ".ContentItem-actions",
    ".ContentItem-meta",
    ".ContentItem-time",
    ".ContentItem-status",
    ".AuthorInfo",
    ".List-item",
    ".TopstoryItem",
    ".AnswerCard",
    ".AnswerItem",
    ".SearchResult-Card",
    ".ContentItem",
    ".HotList-list",
    ".HotItem",
    "header.LeanAppHeaderBar",
    "header.AppHeader",
    ".SearchBar",
    ZH_DENY_SEL
  ].join(",");
  // 整块增删时直接忽略的节点：单条卡片、答案内容区以及脚本样式标签
  var ZH_MUTATION_IGNORE_NODE_SEL = [
    ".List-item",
    ".TopstoryItem",
    ".AnswerCard",
    ".AnswerItem",
    ".SearchResult-Card",
    ".ContentItem",
    ".HotItem",
    ".RichContent",
    ".Comments-container",
    "script",
    "style",
    "link",
    "template"
  ].join(",");

  function zhMutationsRelevant(records) {
    return mutationRelevant(records, {
      ignoreTargetSel: ZH_MUTATION_IGNORE_SEL,
      ignoreNodeSel: ZH_MUTATION_IGNORE_NODE_SEL,
      // 地址已切换时即使变更批次落在忽略区域也要立刻派发，保证问题路由标记
      // 在路由切换后的首批 DOM 变更（哪怕被过滤）中也能及时置位
      force: function () {
        return (wbRouteKey()) !== zhLastRoute;
      }
    });
  }

  var zhApplyFrame = wbRafThrottle(function () {
    wbSafeRun("zhihuWide", zhApply);
  });
  var zhApplyDebounced = wbDebounce(function () {
    zhApplyFrame();
  }, 500);

  function zhRemoveAll() {
    zhCancelFilter();
    zhFilterRemoveAll();
    zhEnhanceRemoveAll();
    zhGeo.clearAll();
    zhGeoUsed = false;
    zhClearShellMarks();
    zhClearRailMarks();
    zhClearCreateMarks();
    zhClearQuestionMeasureVars();
    zhCancelAutoCollapse();
    zhClearAutoSeenMarks();
    zhResetWidthCache();
    var ids = [ZH_EARLY_ID, ZH_STYLE_ID, ZH_DYN_ID];
    for (var j = 0; j < ids.length; j++) {
      var s = document.getElementById(ids[j]);
      if (s && s.parentNode) s.parentNode.removeChild(s);
    }
    zhNavAttr("");
    var root = document.documentElement;
    if (root) {
      root.removeAttribute("data-wb-zh-card");
      root.removeAttribute("data-wb-zh-card-feed");
      root.removeAttribute("data-wb-zh-card-answer");
      root.removeAttribute("data-wb-zh-reader-font");
      root.removeAttribute("data-wb-zh-reader-line");
      root.removeAttribute("data-wb-zh-page");
    }
    if (root && root.hasAttribute("data-wb-zh-new")) {
      root.removeAttribute("data-wb-zh-new");
    }
    if (root && root.hasAttribute("data-wb-zh-q")) {
      root.removeAttribute("data-wb-zh-q");
    }
    if (root && root.style) {
      root.style.removeProperty("--wb-zh-qhead-left");
      root.style.removeProperty("--wb-zh-sbw");
      root.style.removeProperty("--wb-zh-reader-font-size");
      root.style.removeProperty("--wb-zh-reader-line-height");
    }
    zhNewUi = false;
    zhCheckAt = 0;
    zhScanAt = 0;
    zhScanHit = false;
    zhRouteGraceUntil = 0;
    zhDisplayDirty = true;
    zhMeasureDirty = true;
    zhMeasuredRow = null;
    zhMeasuredHead = null;
    zhMeasuredMain = null;
    zhUiModeEl = null;
    zhUiModeIsNew = false;
    zhUiModeDetected = false;
    zhDiagEvents = [];
    zhDiagLastKey = "";
  }

  function zhApply() {
    if (!hostIs("zhihu.com") || !document.body || document.hidden) return;
    if (!isModuleEnabledHere("zhihuWide")) {
      zhRemoveAll();
      return;
    }
    var routeFirst = wbRouteKey() !== zhLastRoute;
    var route = wbRouteKey();
    if (route !== zhLastRoute) {
      zhLastRoute = route;
      zhResetQuestionMetaCache();
      zhDisplayDirty = true;
      zhMeasureDirty = true;
      zhCheckAt = 0;
      zhScanAt = 0;
      zhFilterSchedule();
      zhAutoCollapseSoon();
    }
    zhSyncUiMode();
    zhEnsureBaseCss();
    zhUpdateWidthCss();
    zhSyncNavMode();
    zhSyncCardMode();
    zhSyncReaderMode();
    zhSyncQuestionFlag();
    wbSafeRun("zhihuWide", function () {
      zhEnhanceApply(zhFilterConfig());
    });
    if (zhCurrentPageType() === "question" || zhAnticipateTimer) {
      zhSyncQuestionHeadOffset(false);
    } else {
      zhClearQuestionMeasureVars();
    }
    zhRecordDiagEvent("apply");
    if (routeFirst) {
      zhRouteGraceUntil = Date.now() + 1200;
      zhApplyDebounced.cancel();
    }
    // 用户滚动 / 触底加载期间不改写布局，停手 0.5s 后再补做；路由切换（displayDirty）
    // 时不等滚动停止，立即收口外壳，避免新页面首帧闪现原生布局
    if (Date.now() - lastScrollAt < 500 && !zhDisplayDirty) return;
    if (zhNewUi) {
      // 新版 UI 由 CSS 变量 + 外壳收口接管，不再跑几何兜底（避免误标外壳内的列）
      if (zhGeoUsed) {
        zhGeo.clearAll();
        zhGeoUsed = false;
      }
      if (zhHideSideNavWanted()) zhMarkNewShell();
      else zhClearShellMarks();
      zhScanHit = false;
      zhScanAt = Date.now();
      zhCheckAt = Date.now();
      zhDisplayDirty = false;
      return;
    }
    zhClearShellMarks();
    var now = Date.now();
    if (now - zhCheckAt >= 1000) {
      zhCheckAt = now;
      zhGeo.revalidate(zhDisplayDirty);
      zhDisplayDirty = false;
    }
    if (now - zhScanAt < (zhScanHit ? 2000 : 4000)) return;
    zhScanAt = now;
    zhScanHit = zhGeo.scan();
    if (zhScanHit) zhGeoUsed = true;
  }

  function zhCancelSchedule() {
    zhApplyDebounced.cancel();
    zhApplyFrame.cancel();
  }

  // 周期兜底看门狗：稳定页面不再重复执行完整 zhApply（多次 querySelectorAll +
  // getBoundingClientRect）；仅在路由变化、样式表丢失或新版外壳标记缺失时补做
  function zhWatchdog() {
    if (!document.getElementById(HOST_ID)) return;
    if (wbRouteKey() !== zhLastRoute) {
      zhOnRouteChange();
      return;
    }
    if (!document.getElementById(ZH_STYLE_ID) || !document.getElementById(ZH_DYN_ID)) {
      zhApply();
      return;
    }
    if (
      zhNewUi &&
      zhHideSideNavWanted() &&
      (!zhShellEl || !zhShellEl.isConnected || !zhShellEl.hasAttribute("data-wb-zh-shell"))
    ) {
      zhApply();
    }
  }

  function zhSchedule() {
    var path = wbRouteKey();
    if (path !== zhLastRoute) {
      // 路由刚切换：跳过防抖立即应用，新页面首帧即套用宽度 / 外壳收口
      zhCancelSchedule();
      zhOnRouteChange();
      zhRouteGraceUntil = Date.now() + 1200;
      return;
    }
    if (Date.now() < zhRouteGraceUntil) {
      zhApplyDebounced.cancel();
      zhApplyFrame();
      return;
    }
    zhApplyDebounced();
  }

  function zhOnRouteChange(source) {
    var path = wbRouteKey();
    if (path === zhLastRoute) return;
    var prevRoute = zhLastRoute;
    zhLastRoute = path;
    // 同页 Tab 切换（关注 ↔ 推荐 ↔ 热榜、用户主页 / 搜索分类 Tab 等）站点不会
    // 重置滚动位置，切过去后主动回到顶部；前进 / 后退（popstate）保留原行为
    if (source !== "popstate" && zhIsTabSwitchRoute(prevRoute, path)) {
      wbSafeRun("zhihuWide", zhScrollToTop);
    }
    zhDisplayDirty = true;
    zhMeasureDirty = true;
    zhResetQuestionMetaCache();
    zhClearAutoSeenMarks();
    zhEnhanceRemoveAll();
    zhEnhanceInvalidate();
    zhFilterClearUnfoldedMarks();
    zhCheckAt = 0;
    zhScanAt = 0;
    zhFilterSchedule();
    zhAutoCollapseSoon();
    zhRecordDiagEvent("route");
    wbSafeRun("zhihuWide", zhApply);
  }
  /* ==========================================================
   * 知乎过滤 / 净化纯函数（不碰 DOM，可被 Node 单测直接 require）
   * ========================================================== */
  function zhNormalizeMatchText(text) {
    return String(text || "")
      .replace(/[\u200B-\u200F\u202A-\u202E\u2060\u2066-\u2069\uFEFF]/g, "")
      .replace(/\s+/g, " ")
      .trim();
  }

  function zhMatchesKeyword(text, keywords) {
    var hay = zhNormalizeMatchText(text).toLowerCase();
    if (!hay || !Array.isArray(keywords)) return false;
    for (var i = 0; i < keywords.length; i++) {
      var needle = zhNormalizeMatchText(keywords[i]).toLowerCase();
      if (needle && hay.indexOf(needle) >= 0) return true;
    }
    return false;
  }

  function zhMatchesBlockedUser(name, users) {
    var target = zhNormalizeMatchText(name).toLowerCase();
    if (!target || !Array.isArray(users)) return false;
    for (var i = 0; i < users.length; i++) {
      if (target === zhNormalizeMatchText(users[i]).toLowerCase()) return true;
    }
    return false;
  }

  // 仅解码站外跳转链接，并拒绝 javascript: / data: 等非 http(s) 目标
  function zhDecodeExternalHref(href) {
    var s = String(href || "");
    var marker = "link.zhihu.com/?target=";
    var idx = s.indexOf(marker);
    if (idx < 0) return "";
    var raw = s.slice(idx + marker.length);
    var amp = raw.indexOf("&");
    if (amp >= 0) raw = raw.slice(0, amp);
    var decoded = "";
    try {
      decoded = decodeURIComponent(raw);
    } catch (e) {
      return "";
    }
    if (!/^https?:\/\//i.test(decoded)) return "";
    return decoded;
  }

  function zhIsQuestionHref(href) {
    return /\/question\/\d+(?:[/?#]|$)/.test(String(href || ""));
  }

  function zhCommentMatchText(text, stickerAlts) {
    var out = zhNormalizeMatchText(text);
    if (Array.isArray(stickerAlts)) {
      for (var i = 0; i < stickerAlts.length; i++) {
        var alt = zhNormalizeMatchText(stickerAlts[i]);
        if (alt) out += (out ? " " : "") + alt;
      }
    }
    return out;
  }

  function zhFormatDateTime(input) {
    if (input === null || input === undefined || input === "") return "";
    var date;
    if (typeof input === "number" && isFinite(input)) {
      date = new Date(input < 1e12 ? input * 1000 : input);
    } else {
      date = new Date(String(input));
    }
    if (!date || isNaN(date.getTime())) return "";
    function pad(n) {
      return n < 10 ? "0" + n : String(n);
    }
    return (
      date.getFullYear() +
      "-" +
      pad(date.getMonth() + 1) +
      "-" +
      pad(date.getDate()) +
      " " +
      pad(date.getHours()) +
      ":" +
      pad(date.getMinutes()) +
      ":" +
      pad(date.getSeconds())
    );
  }

  function zhKindFromHref(href) {
    var s = String(href || "");
    if (
      /\/zvideo\//.test(s) ||
      /video\.zhihu\.com/i.test(s) ||
      /\/education\/video-course\//.test(s)
    ) {
      return "video";
    }
    if (/zhuanlan\.zhihu\.com/i.test(s) || /\/p\//.test(s)) return "article";
    if (/\/pin\//.test(s)) return "pin";
    if (/\/question\/\d+/.test(s)) return "question";
    return "";
  }

  if (typeof module === "object" && module.exports) {
    module.exports = {
      zhNormalizeMatchText: zhNormalizeMatchText,
      zhMatchesKeyword: zhMatchesKeyword,
      zhMatchesBlockedUser: zhMatchesBlockedUser,
      zhDecodeExternalHref: zhDecodeExternalHref,
      zhIsQuestionHref: zhIsQuestionHref,
      zhCommentMatchText: zhCommentMatchText,
      zhFormatDateTime: zhFormatDateTime,
      zhKindFromHref: zhKindFromHref
    };
  }
  /* ==========================================================
   * 知乎页面净化与本地内容过滤
   * ----------------------------------------------------------
   * 覆盖：展开问题描述、移除未登录弹窗、净化搜索与高亮链接、站外直链、
   * 本地屏蔽用户 / 关键词 / 内容类别、评论关键词折叠。
   * 所有隐藏采用 data-wb-zh-filter 标记 + CSS，不删除站点 DOM；停用模块或
   * 清空配置后统一移除标记并恢复被改写的链接 / 占位符。
   * ========================================================== */
  var ZH_FILTER_ITEM_SEL = [
    ".TopstoryItem",
    ".List-item",
    ".AnswerCard",
    ".SearchResult-Card",
    ".HotItem",
    ".Card.CollectionDetailPageItem",
    ".ContentItem"
  ].join(",");
  var ZH_FILTER_COMMENT_SEL = ".CommentItemV2,.CommentItem";
  var ZH_FILTER_TITLE_SEL = ".ContentItem-title,.QuestionItem-title,.HotItem-title,h2";
  var ZH_FILTER_AUTHOR_SELS = [
    ".ContentItem-meta .AuthorInfo-name .UserLink-link",
    ".AuthorInfo-name .UserLink-link",
    ".ContentItem-meta .AuthorInfo-name",
    ".AuthorInfo-name",
    ".ContentItem-meta .AuthorInfo a.UserLink-link[href*='/people/']",
    ".ContentItem-meta a.UserLink-link[href*='/people/']"
  ];
  var ZH_FILTER_FALLBACK_AUTHOR_SEL = ".RichText.ztext.CopyrightRichText-richText b";
  var ZH_FILTER_COMMENT_AUTHOR_SELS = [
    ".CommentItemV2-meta .UserLink-link",
    ".CommentItemV2-meta .UserLink",
    ".CommentItem-meta .UserLink-link",
    ".CommentItem-meta .UserLink",
    ".UserLink-link",
    "img.Avatar[alt]"
  ];
  var ZH_FILTER_CONTENT_LEAF_SEL = [
    ".ContentItem-title",
    ".ContentItem-meta",
    ".HotItem-title",
    ".AuthorInfo",
    ".CommentContent",
    ".CommentItemV2",
    ".CommentItem"
  ].join(",");
  var ZH_FILTER_QUESTION_SEL = ".QuestionRichText,.QuestionRichText-more";
  var ZH_FILTER_EXTERNAL_SEL = 'a[href*="link.zhihu.com/?target="]';
  var ZH_FILTER_LOGIN_NODE_SEL = [
    ".signFlowModal",
    '[class*="signFlowModal"]',
    ".Question-mainColumnLogin",
    ".AppHeader-login"
  ].join(",");
  var ZH_FILTER_LOGIN_LEAF_SEL = [
    ".signFlowModal",
    '[class*="signFlowModal"]',
    ".Question-mainColumnLogin"
  ].join(",");
  var ZH_FILTER_SEARCH_NODE_SEL = ".SearchBar-input,input[type='search']";
  var ZH_FILTER_SEARCH_LEAF_SEL = ".SearchBar-input";
  var ZH_FILTER_CATEGORY_NODE_SEL = [
    ".KfeCollection-AnswerTopCard-Container",
    ".KfeCollection-PurchaseBtn",
    ".KfeCollection-AnswerTopCard",
    ".KfeCollection-PcCollegeCard-link",
    ".VideoAnswerPlayer",
    ".ZVideoItem-video",
    ".ZVideoItem-cover",
    ".ZVideoItem",
    ".ZvideoItem",
    ".VideoAnswerItem",
    ".ArticleItem",
    ".PinItem",
    ".RelevantQuery"
  ].join(",");
  var ZH_FILTER_TARGET_SEL = [
    ZH_FILTER_CONTENT_LEAF_SEL,
    ZH_FILTER_QUESTION_SEL,
    ZH_FILTER_LOGIN_LEAF_SEL,
    ZH_FILTER_SEARCH_LEAF_SEL,
    ".RelevantQuery"
  ].join(",");

  function zhFilterConfig() {
    return (config && config.modules && config.modules.zhihuWide) || ZH_WIDE_DEFAULTS;
  }

  function zhFilterNodeHas(node, sel) {
    if (!node || node.nodeType !== 1) return false;
    if (node.matches && node.matches(sel)) return true;
    return !!(node.querySelector && node.querySelector(sel));
  }

  function zhFilterState(m) {
    var users = Array.isArray(m.blockedUsers) ? m.blockedUsers : [];
    var keywords = Array.isArray(m.blockedKeywords) ? m.blockedKeywords : [];
    var itemCategories =
      m.blockVideo === true ||
      m.blockArticles === true ||
      m.blockPins === true ||
      m.blockYanXuan === true ||
      m.blockFollowReasons === true ||
      m.blockHotNonQuestion === true ||
      m.blockSearchPromos === true;
    return {
      users: users,
      keywords: keywords,
      itemCategories: itemCategories,
      anyFilter: users.length > 0 || keywords.length > 0 || itemCategories,
      commentKeywords:
        keywords.length > 0 && m.blockKeywordsInComments !== false,
      promo: m.blockSearchPromos === true && location.pathname === "/search",
      external: m.directExternalLinks === true,
      expand: m.expandQuestionDescription === true,
      login: m.removeLoginModal !== false,
      search: m.cleanSearch !== false
    };
  }

  var zhFilterWatchCache = null;

  function zhFilterWatchInfo() {
    if (zhFilterWatchCache) return zhFilterWatchCache;
    var state = zhFilterState(zhFilterConfig());
    var parts = [];
    if (state.anyFilter) {
      parts.push(
        ZH_FILTER_ITEM_SEL,
        ZH_FILTER_COMMENT_SEL,
        ".CommentContent",
        ZH_FILTER_CATEGORY_NODE_SEL
      );
    }
    if (state.expand) parts.push(ZH_FILTER_QUESTION_SEL);
    if (state.external) parts.push(ZH_FILTER_EXTERNAL_SEL);
    if (state.login) parts.push(ZH_FILTER_LOGIN_NODE_SEL);
    if (state.search) parts.push(ZH_FILTER_SEARCH_NODE_SEL);
    zhFilterWatchCache = {
      state: state,
      nodeSel: parts.join(","),
      hasWatch:
        state.anyFilter ||
        state.expand ||
        state.external ||
        state.login ||
        state.search
    };
    return zhFilterWatchCache;
  }

  function zhFilterCollect(roots, sel, includeClosest) {
    var out = [];
    if (!roots || !roots.length || !sel) return out;
    var seen = typeof WeakSet === "function" ? new WeakSet() : null;
    var add = function (el) {
      if (!el || el.nodeType !== 1) return;
      if (seen) {
        if (seen.has(el)) return;
        seen.add(el);
      } else if (out.indexOf(el) >= 0) {
        return;
      }
      out.push(el);
    };
    for (var i = 0; i < roots.length; i++) {
      var root = roots[i];
      if (!root) continue;
      if (includeClosest && root.closest) {
        var up = null;
        try {
          up = root.closest(sel);
        } catch (e) {
          up = null;
        }
        if (up) add(up);
      }
      if (root.matches) {
        var self = false;
        try {
          self = root.matches(sel);
        } catch (e) {
          self = false;
        }
        if (self) add(root);
      }
      if (root.querySelectorAll) {
        var list = [];
        try {
          list = root.querySelectorAll(sel);
        } catch (e) {
          list = [];
        }
        for (var j = 0; j < list.length; j++) add(list[j]);
      }
    }
    return out;
  }

  function zhFilterMutationsRelevant(records) {
    if (!hostIs("zhihu.com") || !isModuleEnabledHere("zhihuWide")) return false;
    if (!records || !records.length) return false;
    var info = zhFilterWatchInfo();
    var state = info.state;
    if (!info.hasWatch) return false;
    var nodeSel = info.nodeSel;
    for (var i = 0; i < records.length; i++) {
      var rec = records[i];
      if (!rec || (rec.type && rec.type !== "childList")) continue;
      var added = rec.addedNodes || [];
      for (var j = 0; j < added.length; j++) {
        var node = added[j];
        if (!node || node.nodeType !== 1) continue;
        if (
          !state.anyFilter &&
          !state.expand &&
          !state.external &&
          node.matches &&
          node.matches(
            ZH_FILTER_ITEM_SEL + "," + ZH_FILTER_COMMENT_SEL + ",.CommentContent"
          )
        ) {
          continue;
        }
        if (zhFilterNodeHas(node, nodeSel)) return true;
      }
      var target = rec.target;
      var tel = target && target.nodeType === 1 ? target : (target && target.parentElement);
      if (!tel || !tel.closest) continue;
      if (state.anyFilter && tel.closest(ZH_FILTER_CONTENT_LEAF_SEL)) return true;
      if (state.expand && tel.closest(ZH_FILTER_QUESTION_SEL)) return true;
      if (state.external && tel.closest(ZH_FILTER_EXTERNAL_SEL)) return true;
      if (state.login && tel.closest(ZH_FILTER_LOGIN_LEAF_SEL)) return true;
      if (state.search && tel.closest(ZH_FILTER_SEARCH_LEAF_SEL)) return true;
    }
    return false;
  }

  var zhFilterRoute = "";
  var zhFilterReady = false;
  var zhFilterPendingAdds = [];
  var zhFilterPendingTargets = [];
  var zhFilterPendingFull = false;
  var zhFilterHasContentMarks = false;
  var zhFilterHasFilteredMarks = false;
  var zhFilterHasCommentMarks = false;
  var zhFilterHasDirectLinks = false;
  var zhFilterHasPlaceholders = false;
  var zhFilterHasLoginMarks = false;
  var zhFilterHasDescSeen = false;

  function zhFilterFlush() {
    var full = zhFilterPendingFull;
    var adds = zhFilterPendingAdds;
    var targets = zhFilterPendingTargets;
    zhFilterPendingFull = false;
    zhFilterPendingAdds = [];
    zhFilterPendingTargets = [];
    wbSafeRun("zhihuWide", function () {
      zhFilterApply(full, adds, targets);
    });
  }

  var zhFilterFrame = wbRafThrottle(zhFilterFlush);

  function zhFilterSchedule(records) {
    if (!hostIs("zhihu.com")) return;
    if (records && records.length) {
      for (var i = 0; i < records.length; i++) {
        var rec = records[i];
        if (!rec) continue;
        var added = rec.addedNodes || [];
        for (var j = 0; j < added.length; j++) {
          var node = added[j];
          if (node && node.nodeType === 1) zhFilterPendingAdds.push(node);
        }
        var target = rec.target;
        var tel =
          target && target.nodeType === 1
            ? target
            : (target && target.parentElement);
        if (tel && tel.closest && tel.closest(ZH_FILTER_TARGET_SEL)) {
          zhFilterPendingTargets.push(tel);
        }
      }
    } else {
      zhFilterPendingFull = true;
    }
    zhFilterFrame();
  }

  function zhCancelFilter() {
    zhFilterFrame.cancel();
    zhFilterPendingAdds = [];
    zhFilterPendingTargets = [];
    zhFilterPendingFull = false;
  }

  function zhSyncFilterRootAttrs(m) {
    var root = document.documentElement;
    if (!root) return;
    zhSetFlag(root, "data-wb-zh-clean-search", m.cleanSearch !== false);
    zhSetFlag(root, "data-wb-zh-clean-highlight", m.cleanHighlightLink !== false);
    zhSetFlag(root, "data-wb-zh-block-video", m.blockVideo === true);
    zhSetFlag(
      root,
      "data-wb-zh-clean-keywords",
      m.blockKeywordsInComments !== false &&
        Array.isArray(m.blockedKeywords) &&
        m.blockedKeywords.length > 0
    );
  }

  function zhFilterRestoreCommentMarks() {
    if (!zhFilterHasCommentMarks) return;
    var toggles = document.querySelectorAll("[data-wb-zh-comment-toggle]");
    for (var i = 0; i < toggles.length; i++) {
      if (toggles[i].parentNode) toggles[i].parentNode.removeChild(toggles[i]);
    }
    var marked = document.querySelectorAll(
      "[data-wb-zh-comment-fold],[data-wb-zh-comment-unfolded]"
    );
    for (var j = 0; j < marked.length; j++) {
      marked[j].removeAttribute("data-wb-zh-comment-fold");
      marked[j].removeAttribute("data-wb-zh-comment-unfolded");
    }
    zhFilterHasCommentMarks = false;
  }

  function zhFilterClearUnfoldedMarks() {
    if (!zhFilterHasCommentMarks) return;
    var list = document.querySelectorAll("[data-wb-zh-comment-unfolded]");
    for (var i = 0; i < list.length; i++) list[i].removeAttribute("data-wb-zh-comment-unfolded");
  }

  function zhFilterRestoreDirectLinks() {
    if (!zhFilterHasDirectLinks) return;
    var links = document.querySelectorAll("a[data-wb-zh-direct-link]");
    for (var i = 0; i < links.length; i++) {
      var el = links[i];
      var orig = el.getAttribute("data-wb-zh-orig-href");
      if (orig !== null) el.setAttribute("href", orig);
      var rel = el.getAttribute("data-wb-zh-orig-rel");
      if (rel) el.setAttribute("rel", rel);
      else el.removeAttribute("rel");
      el.removeAttribute("data-wb-zh-direct-link");
      el.removeAttribute("data-wb-zh-orig-href");
      el.removeAttribute("data-wb-zh-orig-rel");
    }
    zhFilterHasDirectLinks = false;
  }

  function zhFilterRestoreSearchPlaceholders() {
    if (!zhFilterHasPlaceholders) return;
    var list = document.querySelectorAll("[data-wb-zh-ph-saved]");
    for (var i = 0; i < list.length; i++) {
      var el = list[i];
      if (el.getAttribute("data-wb-zh-had-ph") === "1") {
        el.setAttribute("placeholder", el.getAttribute("data-wb-zh-orig-ph") || "");
      } else {
        el.removeAttribute("placeholder");
      }
      el.removeAttribute("data-wb-zh-ph-saved");
      el.removeAttribute("data-wb-zh-had-ph");
      el.removeAttribute("data-wb-zh-orig-ph");
    }
    zhFilterHasPlaceholders = false;
  }

  function zhFilterRemoveAll() {
    zhFilterRoute = "";
    zhFilterReady = false;
    zhFilterWatchCache = null;
    zhFilterPendingAdds = [];
    zhFilterPendingTargets = [];
    zhFilterPendingFull = false;
    zhFilterFrame.cancel();
    if (zhFilterHasContentMarks) {
      var marks = document.querySelectorAll("[data-wb-zh-filter]");
      for (var i = 0; i < marks.length; i++) marks[i].removeAttribute("data-wb-zh-filter");
      zhFilterHasContentMarks = false;
    }
    if (zhFilterHasFilteredMarks) {
      var filtered = document.querySelectorAll("[data-wb-zh-filtered]");
      for (var j = 0; j < filtered.length; j++) {
        filtered[j].removeAttribute("data-wb-zh-filtered");
      }
      zhFilterHasFilteredMarks = false;
    }
    zhFilterRestoreCommentMarks();
    zhFilterRestoreDirectLinks();
    zhFilterRestoreSearchPlaceholders();
    if (zhFilterHasLoginMarks) {
      var loginMarks = document.querySelectorAll(
        "[data-wb-zh-login-modal],[data-wb-zh-login-dismissed]"
      );
      for (var j2 = 0; j2 < loginMarks.length; j2++) {
        loginMarks[j2].removeAttribute("data-wb-zh-login-modal");
        loginMarks[j2].removeAttribute("data-wb-zh-login-dismissed");
      }
      zhFilterHasLoginMarks = false;
    }
    if (zhFilterHasDescSeen) {
      var descMarks = document.querySelectorAll("[data-wb-zh-desc-seen]");
      for (var k = 0; k < descMarks.length; k++) descMarks[k].removeAttribute("data-wb-zh-desc-seen");
      zhFilterHasDescSeen = false;
    }
    var root = document.documentElement;
    if (root) {
      root.removeAttribute("data-wb-zh-clean-search");
      root.removeAttribute("data-wb-zh-clean-highlight");
      root.removeAttribute("data-wb-zh-block-video");
      root.removeAttribute("data-wb-zh-clean-keywords");
      root.removeAttribute("data-wb-zh-login");
    }
  }

  function zhFilterPassExpand(m, roots) {
    if (m.expandQuestionDescription !== true) return;
    var sel = "button.QuestionRichText-more, .QuestionRichText button";
    var list = roots
      ? zhFilterCollect(roots, sel, true)
      : document.querySelectorAll(sel);
    for (var i = 0; i < list.length; i++) {
      var btn = list[i];
      if (!btn || btn.disabled || btn.getAttribute("data-wb-zh-desc-seen") === "1") continue;
      if (btn.closest && btn.closest(ZH_DENY_SEL)) continue;
      if (!btn.classList.contains("QuestionRichText-more")) {
        var txt = zhNormalizeMatchText(btn.textContent);
        if (txt.indexOf("展开") < 0) continue;
      }
      btn.setAttribute("data-wb-zh-desc-seen", "1");
      zhFilterHasDescSeen = true;
      try {
        btn.click();
      } catch (e) {
        /* ignore */
      }
    }
  }

  function zhFilterPassExternalLinks(m, roots) {
    if (m.directExternalLinks !== true) {
      if (!roots) zhFilterRestoreDirectLinks();
      return;
    }
    var links = roots
      ? zhFilterCollect(roots, ZH_FILTER_EXTERNAL_SEL, true)
      : document.querySelectorAll(ZH_FILTER_EXTERNAL_SEL);
    for (var i = 0; i < links.length; i++) {
      var el = links[i];
      if (el.getAttribute("data-wb-zh-direct-link") === "1") continue;
      if (el.closest && el.closest(".MCNLinkCard,.ZVideoLinkCard,.ADLinkCardContainer")) continue;
      var orig = el.getAttribute("href") || "";
      var decoded = zhDecodeExternalHref(orig);
      if (!decoded) continue;
      var relOrig = el.getAttribute("rel") || "";
      var tokens = relOrig ? relOrig.split(/\s+/) : [];
      if (tokens.indexOf("noopener") < 0) tokens.push("noopener");
      if (tokens.indexOf("noreferrer") < 0) tokens.push("noreferrer");
      el.setAttribute("data-wb-zh-orig-href", orig);
      el.setAttribute("data-wb-zh-orig-rel", relOrig);
      el.setAttribute("href", decoded);
      el.setAttribute("rel", tokens.join(" ").trim());
      el.setAttribute("data-wb-zh-direct-link", "1");
      zhFilterHasDirectLinks = true;
    }
  }

  function zhFilterPassSearch(m) {
    if (m.cleanSearch === false) {
      zhFilterRestoreSearchPlaceholders();
      return;
    }
    var inputs = document.querySelectorAll(
      ".SearchBar-input > input, header.LeanAppHeaderBar input, header.AppHeader input, header input[type='search']"
    );
    if (!inputs.length) return;
    for (var i = 0; i < inputs.length; i++) {
      var el = inputs[i];
      if (!el.hasAttribute("data-wb-zh-ph-saved")) {
        var had = el.hasAttribute("placeholder");
        el.setAttribute("data-wb-zh-ph-saved", "1");
        el.setAttribute("data-wb-zh-had-ph", had ? "1" : "0");
        el.setAttribute("data-wb-zh-orig-ph", had ? el.getAttribute("placeholder") || "" : "");
        zhFilterHasPlaceholders = true;
      }
      if (el.getAttribute("placeholder") !== "") el.setAttribute("placeholder", "");
    }
  }

  function zhFilterHeaderEl() {
    return document.querySelector("header.LeanAppHeaderBar, header.AppHeader, .ColumnPageHeader");
  }

  function zhFilterFindLoginEntry(scope) {
    if (!scope || !scope.querySelectorAll) return null;
    var list = scope.querySelectorAll("button, a");
    for (var i = 0; i < list.length; i++) {
      var el = list[i];
      if (el.closest && el.closest(ZH_DENY_SEL)) continue;
      if (el.classList && el.classList.contains("AppHeader-login")) return el;
      var txt = zhNormalizeMatchText(el.textContent);
      if (txt === "登录/注册" || txt === "登录" || txt === "注册") return el;
    }
    return null;
  }

  function zhIsLoggedOut() {
    if (document.querySelector('.signFlowModal,[class*="signFlowModal"]')) return true;
    var header = zhFilterHeaderEl();
    if (!header) return false;
    if (
      header.querySelector(
        ".AppHeader-profile .AppHeader-menu, .ColumnPageHeader-profile .AppHeader-menu, " +
          ".AppHeader-profileAvatar, .AppHeaderUserInfo, [aria-label*='个人中心']"
      )
    ) {
      return false;
    }
    return !!zhFilterFindLoginEntry(header);
  }

  function zhFilterFindOverlay(el) {
    var cur = el && el.parentElement;
    for (
      var i = 0;
      cur && cur !== document.body && cur !== document.documentElement && i < 10;
      i++, cur = cur.parentElement
    ) {
      var cls = typeof cur.className === "string" ? cur.className : "";
      if (
        cur.getAttribute &&
        (cur.getAttribute("role") === "dialog" ||
          cur.getAttribute("aria-modal") === "true" ||
          /Modal|modal|Overlay|overlay|signFlowModal/.test(cls))
      ) {
        return cur;
      }
      try {
        if (getComputedStyle(cur).position === "fixed") return cur;
      } catch (e) {
        /* ignore */
      }
    }
    return null;
  }

  function zhFilterPassLogin(m) {
    var root = document.documentElement;
    if (!root) return;
    var active = m.removeLoginModal !== false && zhIsLoggedOut();
    zhSetFlag(root, "data-wb-zh-login", active);
    var hasLoginMarks = zhFilterHasLoginMarks;
    if (!active && !hasLoginMarks) return;
    if (!active) {
      var oldMarks = document.querySelectorAll(
        "[data-wb-zh-login-modal],[data-wb-zh-login-dismissed]"
      );
      for (var j = 0; j < oldMarks.length; j++) {
        oldMarks[j].removeAttribute("data-wb-zh-login-modal");
        oldMarks[j].removeAttribute("data-wb-zh-login-dismissed");
      }
      zhFilterHasLoginMarks = false;
      return;
    }
    var modals = document.querySelectorAll('.signFlowModal,[class*="signFlowModal"]');
    for (var i = 0; i < modals.length; i++) {
      var modal = modals[i];
      var wrap = zhFilterFindOverlay(modal) || modal;
      if (wrap && wrap !== document.body && wrap !== document.documentElement) {
        wrap.setAttribute("data-wb-zh-login-modal", "1");
        zhFilterHasLoginMarks = true;
      }
      if (modal.getAttribute("data-wb-zh-login-dismissed") !== "1") {
        modal.setAttribute("data-wb-zh-login-dismissed", "1");
        zhFilterHasLoginMarks = true;
        var close = (wrap || modal).querySelector(
          ".Modal-closeButton, .Button.Modal-closeButton, button[aria-label*='关闭'], button[aria-label*='Close']"
        );
        if (close && !close.disabled) {
          try {
            close.click();
          } catch (e) {
            /* ignore */
          }
        }
      }
    }
    var prompts = document.querySelectorAll(
      '.Question-mainColumnLogin button, [role="dialog"] button, [class*="Modal"] button'
    );
    for (var k = 0; k < prompts.length; k++) {
      var txt = zhNormalizeMatchText(prompts[k].textContent);
      if (txt !== "立即登录/注册" && txt !== "立即登录") continue;
      var box = zhFilterFindOverlay(prompts[k]) || prompts[k].closest("[class*='Login'],[class*='login']");
      if (box && box !== document.body && box !== document.documentElement) {
        box.setAttribute("data-wb-zh-login-modal", "1");
        zhFilterHasLoginMarks = true;
      }
    }
  }

  function zhWatchLoginEntryClick() {
    var handler = function (e) {
      if (!e || e.defaultPrevented || e.button !== 0) return;
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      if (!hostIs("zhihu.com") || !isModuleEnabledHere("zhihuWide")) return;
      var m = zhFilterConfig();
      if (m.removeLoginModal === false) return;
      var t = e.target;
      if (!t || !t.closest) return;
      var entry = t.closest("button, a");
      if (!entry) return;
      var header = entry.closest("header.LeanAppHeaderBar, header.AppHeader, .ColumnPageHeader");
      if (!header) return;
      if (!entry.classList.contains("AppHeader-login")) {
        var txt = zhNormalizeMatchText(entry.textContent);
        if (txt !== "登录/注册" && txt !== "登录" && txt !== "注册") return;
      }
      if (!zhIsLoggedOut()) return;
      try {
        e.preventDefault();
        e.stopImmediatePropagation();
      } catch (err) {
        /* ignore */
      }
      var signin = "https://www.zhihu.com/signin";
      var win = null;
      try {
        win = window.open(signin, "_blank", "noopener,noreferrer");
      } catch (err2) {
        win = null;
      }
      if (!win) {
        try {
          location.href = signin;
        } catch (err3) {
          /* ignore */
        }
      }
    };
    document.addEventListener("click", handler, true);
    return function () {
      document.removeEventListener("click", handler, true);
    };
  }

  // 知乎真实 DOM 的作者区域里常把空文本的头像链接排在用户名链接之前，
  // 逐个候选取首个非空文本，避免 querySelector 命中空链接导致屏蔽失效
  function zhFilterFirstText(root, selectors) {
    if (!root || !root.querySelectorAll) return "";
    for (var i = 0; i < selectors.length; i++) {
      var list = root.querySelectorAll(selectors[i]);
      for (var j = 0; j < list.length; j++) {
        var el = list[j];
        if (!el) continue;
        if (el.tagName === "IMG") {
          var alt = zhNormalizeMatchText(el.getAttribute("alt"));
          if (alt) return alt;
          continue;
        }
        var t = zhNormalizeMatchText(el.textContent);
        if (t) return t;
      }
    }
    return "";
  }

  function zhFilterZopAuthor(item) {
    var ci = item;
    if (!(ci.matches && ci.matches(".ContentItem")) && ci.querySelector) {
      ci = ci.querySelector(".ContentItem");
    }
    var raw = ci && ci.getAttribute ? ci.getAttribute("data-zop") : "";
    if (!raw) return "";
    try {
      var data = JSON.parse(raw);
      if (data && data.authorName) return zhNormalizeMatchText(data.authorName);
    } catch (e) {
      var m = raw.match(/"authorName"\s*:\s*"((?:\\.|[^"\\])*)"/);
      if (m) {
        try {
          return zhNormalizeMatchText(JSON.parse('"' + m[1] + '"'));
        } catch (e2) {
          return zhNormalizeMatchText(m[1]);
        }
      }
    }
    return "";
  }

  function zhFilterItemAuthor(item) {
    var author = zhFilterFirstText(item, ZH_FILTER_AUTHOR_SELS);
    if (author) return author;
    author = zhFilterFirstText(item, [ZH_FILTER_FALLBACK_AUTHOR_SEL]);
    if (author) return author;
    return zhFilterZopAuthor(item);
  }

  function zhFilterItemHref(item, titleEl) {
    var a = titleEl && titleEl.querySelector ? titleEl.querySelector("a[href]") : null;
    if (!a) a = item.querySelector(".ContentItem-title a[href], .HotItem-content a[href], .HotItem-title a[href]");
    if (!a) {
      var links = item.querySelectorAll("a[href]");
      for (var i = 0; i < links.length; i++) {
        var href = links[i].getAttribute("href") || "";
        if (
          /\/zvideo\//.test(href) ||
          /zhuanlan\.zhihu\.com/i.test(href) ||
          /\/p\//.test(href) ||
          /\/pin\//.test(href) ||
          /\/question\/\d+/.test(href)
        ) {
          a = links[i];
          break;
        }
      }
    }
    return a ? a.getAttribute("href") || "" : "";
  }

  function zhFilterItemIsVideo(item, href) {
    if (item.matches(".ZVideoItem,.ZvideoItem,.VideoAnswerItem")) return true;
    if (
      href &&
      (/\/zvideo\//.test(href) ||
        /video\.zhihu\.com/i.test(href) ||
        /\/education\/video-course\//.test(href))
    ) {
      return true;
    }
    return !!item.querySelector(".VideoAnswerPlayer,.ZVideoItem-video,.ZVideoItem-cover");
  }

  function zhFilterItemIsArticle(item, href) {
    if (item.matches(".ArticleItem") || item.querySelector(".ContentItem.ArticleItem")) return true;
    return !!href && (/zhuanlan\.zhihu\.com/i.test(href) || /\/p\//.test(href));
  }

  function zhFilterItemIsPin(item, href) {
    if (item.matches(".PinItem,.ContentItem.PinItem")) return true;
    if (item.querySelector(".ContentItem.PinItem")) return true;
    return !!href && /\/pin\//.test(href);
  }

  function zhFilterItemIsYanXuan(item) {
    return !!item.querySelector(
      ".KfeCollection-AnswerTopCard-Container,.KfeCollection-PurchaseBtn," +
        ".KfeCollection-AnswerTopCard,.KfeCollection-PcCollegeCard-link"
    );
  }

  function zhFilterItemIsFollowReason(item) {
    var path = location.pathname || "";
    var isFollow =
      path.indexOf("/follow") === 0 ||
      item.classList.contains("TopstoryItem-isFollow") ||
      !!(item.closest && item.closest(".TopstoryItem-isFollow"));
    if (!isFollow) return false;
    var byline = item.querySelector(".FeedSource-byline");
    if (byline) {
      var txt = zhNormalizeMatchText(byline.textContent);
      if (txt.indexOf("赞同了") >= 0 || txt.indexOf("关注了") >= 0) return true;
    }
    return !!(
      item.matches('.ContentItem.QuestionItem:not(.AnswerItem):not(.PinItem)') ||
      item.querySelector(
        '.ContentItem[data-za-detail-view-path-module="QuestionItem"]:not(.AnswerItem):not(.PinItem),' +
          ".ContentItem.QuestionItem:not(.AnswerItem):not(.PinItem)"
      )
    );
  }

  function zhFilterItemIsHotNonQuestion(item) {
    if (location.pathname !== "/hot") return false;
    if (!item.matches(".HotItem") && !(item.closest && item.closest(".HotList"))) return false;
    var a = item.querySelector(".HotItem-content a[href], .HotItem-title a[href], a[href]");
    if (!a) return true;
    return !zhIsQuestionHref(a.getAttribute("href") || "");
  }

  function zhFilterItemIsSearchPromo(item, href) {
    if (location.pathname !== "/search") return false;
    if (href && /\/market\//.test(href)) return true;
    return !!item.querySelector(
      "a.KfeCollection-PcCollegeCard-link,.SearchTopicHeader-Title a,.RelevantQuery"
    );
  }

  function zhFilterItemReason(item, m, state) {
    if (
      state.users.length &&
      zhMatchesBlockedUser(zhFilterItemAuthor(item), state.users)
    ) {
      return "user";
    }
    if (!state.keywords.length && !state.itemCategories) return "";
    var titleEl = item.querySelector(ZH_FILTER_TITLE_SEL);
    var titleText = titleEl ? zhNormalizeMatchText(titleEl.textContent) : "";
    if (
      state.keywords.length &&
      titleText &&
      zhMatchesKeyword(titleText, state.keywords)
    ) {
      return "keyword";
    }
    var href = zhFilterItemHref(item, titleEl);
    if (m.blockYanXuan === true && zhFilterItemIsYanXuan(item)) return "yanxuan";
    if (m.blockVideo === true && zhFilterItemIsVideo(item, href)) return "video";
    if (m.blockArticles === true && zhFilterItemIsArticle(item, href)) return "article";
    if (m.blockPins === true && zhFilterItemIsPin(item, href)) return "pin";
    if (m.blockFollowReasons === true && zhFilterItemIsFollowReason(item)) return "follow";
    if (m.blockHotNonQuestion === true && zhFilterItemIsHotNonQuestion(item)) return "hot";
    if (m.blockSearchPromos === true && zhFilterItemIsSearchPromo(item, href)) return "search";
    return "";
  }

  function zhFilterProcessItem(item, m, state) {
    if (!item || (item.closest && item.closest(ZH_DENY_SEL))) return;
    var reason = zhFilterItemReason(item, m, state);
    if (reason) {
      if (item.getAttribute("data-wb-zh-filter") !== reason) {
        item.setAttribute("data-wb-zh-filter", reason);
        zhFilterHasContentMarks = true;
      }
    } else if (item.hasAttribute("data-wb-zh-filter")) {
      item.removeAttribute("data-wb-zh-filter");
    }
    if (item.getAttribute("data-wb-zh-filtered") !== "1") {
      item.setAttribute("data-wb-zh-filtered", "1");
      zhFilterHasFilteredMarks = true;
    }
  }

  function zhFilterCommentAuthor(comment) {
    return zhFilterFirstText(comment, ZH_FILTER_COMMENT_AUTHOR_SELS);
  }

  function zhFilterCommentUnfold(content) {
    content.removeAttribute("data-wb-zh-comment-fold");
    content.setAttribute("data-wb-zh-comment-unfolded", "1");
    zhFilterHasCommentMarks = true;
    var prev = content.previousElementSibling;
    if (prev && prev.matches && prev.matches("[data-wb-zh-comment-toggle]")) {
      if (prev.parentNode) prev.parentNode.removeChild(prev);
    }
  }

  function zhFilterEnsureCommentToggle(content) {
    var prev = content.previousElementSibling;
    if (prev && prev.matches && prev.matches("[data-wb-zh-comment-toggle]")) return;
    var btn = document.createElement("button");
    btn.type = "button";
    btn.className = "wb-zh-comment-toggle";
    btn.setAttribute("data-wb-zh-comment-toggle", "1");
    btn.textContent = "该评论已屏蔽，点击显示";
    zhFilterHasCommentMarks = true;
    btn.addEventListener("click", function (e) {
      e.preventDefault();
      zhFilterCommentUnfold(content);
    });
    if (content.parentNode) content.parentNode.insertBefore(btn, content);
  }

  function zhFilterPassCommentUsers(users, roots) {
    var comments = roots
      ? zhFilterCollect(roots, ZH_FILTER_COMMENT_SEL, true)
      : document.querySelectorAll(ZH_FILTER_COMMENT_SEL);
    for (var i = 0; i < comments.length; i++) {
      var comment = comments[i];
      if (comment.closest && comment.closest(ZH_DENY_SEL)) continue;
      if (zhMatchesBlockedUser(zhFilterCommentAuthor(comment), users)) {
        if (comment.getAttribute("data-wb-zh-filter") !== "user") {
          comment.setAttribute("data-wb-zh-filter", "user");
          zhFilterHasContentMarks = true;
        }
      } else if (
        roots &&
        comment.getAttribute("data-wb-zh-filter") === "user"
      ) {
        comment.removeAttribute("data-wb-zh-filter");
      }
    }
  }

  function zhFilterPassCommentKeywords(keywords, roots) {
    var contents = roots
      ? zhFilterCollect(roots, ".CommentContent", true)
      : document.querySelectorAll(".CommentContent");
    for (var i = 0; i < contents.length; i++) {
      var content = contents[i];
      if (content.closest && content.closest(ZH_DENY_SEL)) continue;
      if (content.getAttribute("data-wb-zh-comment-unfolded") === "1") {
        content.removeAttribute("data-wb-zh-comment-fold");
        continue;
      }
      var alts = [];
      var imgs = content.querySelectorAll("img.sticker[alt]");
      for (var j = 0; j < imgs.length; j++) alts.push(imgs[j].getAttribute("alt"));
      var text = zhCommentMatchText(content.textContent, alts);
      if (zhMatchesKeyword(text, keywords)) {
        if (!content.hasAttribute("data-wb-zh-comment-fold")) {
          content.setAttribute("data-wb-zh-comment-fold", "1");
          zhFilterHasCommentMarks = true;
          zhFilterEnsureCommentToggle(content);
        }
      } else if (content.hasAttribute("data-wb-zh-comment-fold")) {
        zhFilterCommentUnfold(content);
        content.removeAttribute("data-wb-zh-comment-unfolded");
      }
    }
  }

  function zhFilterPassPromoBoxes(roots) {
    var list = roots
      ? zhFilterCollect(roots, ".RelevantQuery", true)
      : document.querySelectorAll(".RelevantQuery");
    for (var i = 0; i < list.length; i++) {
      var box =
        list[i].closest(".Card,.SearchResult-Card,section,.List-item") ||
        (list[i].parentElement && list[i].parentElement.parentElement) ||
        list[i].parentElement;
      if (box && box !== document.body && box !== document.documentElement) {
        if (box.getAttribute("data-wb-zh-filter") !== "search") {
          box.setAttribute("data-wb-zh-filter", "search");
          zhFilterHasContentMarks = true;
        }
      }
    }
  }

  function zhFilterPassContent(m) {
    if (zhFilterHasContentMarks) {
      var marks = document.querySelectorAll("[data-wb-zh-filter]");
      for (var c = 0; c < marks.length; c++) marks[c].removeAttribute("data-wb-zh-filter");
      zhFilterHasContentMarks = false;
    }
    if (zhFilterHasFilteredMarks) {
      var filtered = document.querySelectorAll("[data-wb-zh-filtered]");
      for (var d = 0; d < filtered.length; d++) {
        filtered[d].removeAttribute("data-wb-zh-filtered");
      }
      zhFilterHasFilteredMarks = false;
    }
    var state = zhFilterState(m);
    if (!state.anyFilter) {
      zhFilterRestoreCommentMarks();
      return;
    }

    var items = document.querySelectorAll(ZH_FILTER_ITEM_SEL);
    for (var i = 0; i < items.length; i++) {
      zhFilterProcessItem(items[i], m, state);
    }
    if (state.users.length) zhFilterPassCommentUsers(state.users);
    if (state.commentKeywords) {
      zhFilterPassCommentKeywords(state.keywords);
    } else {
      zhFilterRestoreCommentMarks();
    }
    if (state.promo) {
      zhFilterPassPromoBoxes();
    }
  }

  function zhFilterRootsTouch(roots, leafSel, nodeSel) {
    for (var i = 0; i < roots.length; i++) {
      var root = roots[i];
      if (!root || root.nodeType !== 1) continue;
      if (zhFilterNodeHas(root, nodeSel)) return true;
      if (root.closest) {
        var hit = null;
        try {
          hit = root.closest(leafSel);
        } catch (e) {
          hit = null;
        }
        if (hit) return true;
      }
    }
    return false;
  }

  function zhFilterPassIncremental(m, adds, targets) {
    var roots = [];
    var i;
    for (i = 0; i < adds.length; i++) {
      if (adds[i] && adds[i].nodeType === 1) roots.push(adds[i]);
    }
    for (i = 0; i < targets.length; i++) {
      if (targets[i] && targets[i].nodeType === 1) roots.push(targets[i]);
    }
    if (!roots.length) return;
    var state = zhFilterState(m);
    if (state.expand) zhFilterPassExpand(m, roots);
    if (state.external) zhFilterPassExternalLinks(m, roots);
    if (
      state.login &&
      zhFilterRootsTouch(roots, ZH_FILTER_LOGIN_LEAF_SEL, ZH_FILTER_LOGIN_NODE_SEL)
    ) {
      zhFilterPassLogin(m);
    }
    if (
      state.search &&
      zhFilterRootsTouch(roots, ZH_FILTER_SEARCH_LEAF_SEL, ZH_FILTER_SEARCH_NODE_SEL)
    ) {
      zhFilterPassSearch(m);
    }
    if (!state.anyFilter) return;
    var itemRoots = [];
    for (i = 0; i < roots.length; i++) {
      var root = roots[i];
      if (
        root &&
        root.closest &&
        root.closest(ZH_FILTER_COMMENT_SEL)
      ) {
        continue;
      }
      itemRoots.push(root);
    }
    var items = zhFilterCollect(itemRoots, ZH_FILTER_ITEM_SEL, true);
    for (i = 0; i < items.length; i++) zhFilterProcessItem(items[i], m, state);
    if (state.users.length) zhFilterPassCommentUsers(state.users, roots);
    if (state.commentKeywords) {
      zhFilterPassCommentKeywords(state.keywords, roots);
    }
    if (state.promo) zhFilterPassPromoBoxes(roots);
  }

  function zhFilterApply(forceFull, adds, targets) {
    if (!hostIs("zhihu.com") || !document.body || document.hidden) return;
    if (!isModuleEnabledHere("zhihuWide")) {
      zhFilterRemoveAll();
      return;
    }
    var m = zhFilterConfig();
    var route = location.pathname + location.search;
    var full = forceFull === true || !zhFilterReady || route !== zhFilterRoute;
    zhFilterRoute = route;
    if (full) {
      zhFilterReady = true;
      zhFilterWatchCache = null;
      zhSyncFilterRootAttrs(m);
      zhFilterPassExpand(m);
      zhFilterPassExternalLinks(m);
      zhFilterPassLogin(m);
      zhFilterPassSearch(m);
      zhFilterPassContent(m);
      return;
    }
    zhFilterPassIncremental(m, adds || [], targets || []);
  }
  /* ==========================================================
   * 知乎信息增强与快捷操作
   * ----------------------------------------------------------
   * 内容类型小标签、问题作者与创建 / 编辑时间、完整发布时间、
   * 置顶发布时间、一键收起全部回答 / 评论、快捷关闭悬浮评论。
   * 所有注入均可逆：通过根标记、data 属性或脚本创建的节点生效，
   * 模块停用或配置关闭时统一清理。
   * ========================================================== */
  var zhQuestionMetaCacheId = "";
  var zhQuestionMetaCache = null;
  var zhRunCollapseAllCommentsAfterAnswer = false;
  var zhEnhanceDirty = {
    tips: true,
    question: true,
    fullTime: true,
    pinTime: true,
    button: true
  };
  var zhEnhanceHasArtifacts = false;

  function zhEnhanceInvalidate() {
    zhEnhanceDirty.tips = true;
    zhEnhanceDirty.question = true;
    zhEnhanceDirty.fullTime = true;
    zhEnhanceDirty.pinTime = true;
    zhEnhanceDirty.button = true;
  }

  function zhResetQuestionMetaCache() {
    zhQuestionMetaCacheId = "";
    zhQuestionMetaCache = null;
  }

  function zhParseJsonText(text) {
    if (!text) return null;
    try {
      return JSON.parse(String(text));
    } catch (e) {
      return null;
    }
  }

  function zhQuestionIdFromPath(path) {
    var m = String(path || "").match(/\/question\/(\d+)/);
    return m ? m[1] : "";
  }

  function zhFindLdQuestionNode(node, depth) {
    if (!node || typeof node !== "object" || depth > 4) return null;
    if (Array.isArray(node)) {
      for (var i = 0; i < node.length; i++) {
        var found = zhFindLdQuestionNode(node[i], depth + 1);
        if (found) return found;
      }
      return null;
    }
    var type = node["@type"];
    if (type === "Question" || (Array.isArray(type) && type.indexOf("Question") >= 0)) {
      return node;
    }
    if (node.mainEntity) {
      var main = zhFindLdQuestionNode(node.mainEntity, depth + 1);
      if (main) return main;
    }
    if (node["@graph"]) return zhFindLdQuestionNode(node["@graph"], depth + 1);
    return null;
  }

  function zhReadQuestionInfo() {
    var qid = zhQuestionIdFromPath(location.pathname);
    if (!qid) return null;
    if (zhQuestionMetaCache && zhQuestionMetaCacheId === qid) return zhQuestionMetaCache;
    var info = {
      authorName: "",
      authorUrl: "",
      authorAvatar: "",
      created: "",
      updated: ""
    };
    var dataEl = document.getElementById("js-initialData");
    var data = dataEl ? zhParseJsonText(dataEl.textContent) : null;
    var entities = data && data.initialState && data.initialState.entities;
    var question = entities && entities.questions && entities.questions[qid];
    if (question) {
      var author = question.author || {};
      if (author.name) info.authorName = zhNormalizeMatchText(author.name);
      if (author.url) info.authorUrl = author.url;
      else if (author.urlToken) info.authorUrl = "/people/" + encodeURIComponent(author.urlToken);
      if (author.avatarUrl) info.authorAvatar = author.avatarUrl;
      info.created = zhFormatDateTime(question.createdTime || question.created);
      info.updated = zhFormatDateTime(question.updatedTime || question.updated);
    }
    if (!info.created || !info.updated) {
      var metaCreated = document.querySelector(
        '.QuestionPage > meta[itemprop="dateCreated"],meta[itemprop="dateCreated"]'
      );
      var metaUpdated = document.querySelector(
        '.QuestionPage > meta[itemprop="dateModified"],meta[itemprop="dateModified"]'
      );
      if (!info.created && metaCreated) {
        info.created = zhFormatDateTime(metaCreated.getAttribute("content"));
      }
      if (!info.updated && metaUpdated) {
        info.updated = zhFormatDateTime(metaUpdated.getAttribute("content"));
      }
    }
    if (!info.authorName || !info.created || !info.updated) {
      var scripts = document.querySelectorAll('script[type="application/ld+json"]');
      for (var i = 0; i < scripts.length; i++) {
        var ld = zhParseJsonText(scripts[i].textContent);
        var node = zhFindLdQuestionNode(ld, 0);
        if (!node) continue;
        var ldAuthors = Array.isArray(node.author) ? node.author : [node.author];
        for (var j = 0; j < ldAuthors.length; j++) {
          var ldAuthor = ldAuthors[j];
          if (!ldAuthor) continue;
          if (!info.authorName && ldAuthor.name) {
            info.authorName = zhNormalizeMatchText(ldAuthor.name);
          }
          if (!info.authorUrl && ldAuthor.url) info.authorUrl = ldAuthor.url;
          if (info.authorName) break;
        }
        if (!info.created && node.dateCreated) {
          info.created = zhFormatDateTime(node.dateCreated);
        }
        if (!info.updated && node.dateModified) {
          info.updated = zhFormatDateTime(node.dateModified);
        }
      }
    }
    zhQuestionMetaCacheId = qid;
    zhQuestionMetaCache = info;
    return info;
  }

  function zhEnhanceItemKind(item, href) {
    if (zhFilterItemIsVideo(item, href)) return "video";
    if (zhFilterItemIsArticle(item, href)) return "article";
    if (zhFilterItemIsPin(item, href)) return "pin";
    var kind = zhKindFromHref(href);
    if (kind) return kind;
    if (
      item.querySelector &&
      item.querySelector(".ContentItem.AnswerItem,.AnswerItem,.ContentItem.QuestionItem")
    ) {
      return "question";
    }
    return "";
  }

  function zhEnhanceClearTypeTips() {
    var old = document.querySelectorAll("[data-wb-zh-kind]");
    for (var k = 0; k < old.length; k++) old[k].removeAttribute("data-wb-zh-kind");
  }

  function zhEnhancePassTypeTips(m) {
    var root = document.documentElement;
    var on = m.showTypeTips === true;
    zhSetFlag(root, "data-wb-zh-type-tips", on);
    if (!on) {
      if (zhEnhanceDirty.tips) {
        zhEnhanceClearTypeTips();
        zhEnhanceDirty.tips = false;
      }
      return;
    }
    if (!zhEnhanceDirty.tips) return;
    zhEnhanceDirty.tips = false;
    var items = document.querySelectorAll(ZH_FILTER_ITEM_SEL);
    for (var i = 0; i < items.length; i++) {
      var item = items[i];
      if (!item || (item.closest && item.closest(ZH_DENY_SEL))) continue;
      var titleEl = item.querySelector(ZH_FILTER_TITLE_SEL);
      if (!titleEl) {
        item.removeAttribute("data-wb-zh-kind");
        continue;
      }
      var href = zhFilterItemHref(item, titleEl);
      var kind = zhEnhanceItemKind(item, href);
      if (kind) item.setAttribute("data-wb-zh-kind", kind);
      else item.removeAttribute("data-wb-zh-kind");
    }
  }

  function zhRemoveQuestionMeta(attrSel) {
    var list = document.querySelectorAll(attrSel);
    for (var i = 0; i < list.length; i++) {
      if (list[i].parentNode) list[i].parentNode.removeChild(list[i]);
    }
  }

  function zhEnhancePassQuestionMeta(m) {
    var wantAuthor = m.showQuestionAuthor === true;
    var wantTime = m.showQuestionTime === true;
    if (!wantAuthor && zhEnhanceDirty.question) {
      zhRemoveQuestionMeta("[data-wb-zh-question-author]");
    }
    if (!wantTime && zhEnhanceDirty.question) {
      zhRemoveQuestionMeta("[data-wb-zh-question-time]");
    }
    if (!wantAuthor && !wantTime) {
      zhEnhanceDirty.question = false;
      return;
    }
    if (!zhEnhanceDirty.question) return;
    if (document.querySelector("[data-wb-zh-question-author],[data-wb-zh-question-time]")) {
      zhEnhanceDirty.question = false;
    }
    if (!wantAuthor && !wantTime) return;
    if (zhCurrentPageType() !== "question") {
      zhRemoveQuestionMeta("[data-wb-zh-question-author]");
      zhRemoveQuestionMeta("[data-wb-zh-question-time]");
      return;
    }
    var info = zhReadQuestionInfo();
    if (!info) return;
    var anchor = document.querySelector(
      ".QuestionPage .QuestionHeader-topics,.QuestionHeader-topics," +
        ".QuestionPage .QuestionHeader-main,.QuestionHeader-main," +
        ".QuestionPage .QuestionHeader,.QuestionHeader"
    );
    if (!anchor || (anchor.closest && anchor.closest(ZH_DENY_SEL))) return;
    var host = anchor;
    var before = null;
    if (anchor.classList && anchor.classList.contains("QuestionHeader-topics")) {
      host = anchor.parentNode;
      before = anchor;
    }
    if (!host) return;
    if (
      wantAuthor &&
      info.authorName &&
      !document.querySelector("[data-wb-zh-question-author]") &&
      !document.querySelector(".BrandQuestionSymbol,.QuestionAuthor,.SpecialQuestionAuthor")
    ) {
      var authorWrap = document.createElement("div");
      authorWrap.className = "wb-zh-question-author";
      authorWrap.setAttribute("data-wb-zh-question-author", "1");
      var label = document.createElement("span");
      label.className = "wb-zh-question-author-label";
      label.textContent = "问题作者：";
      authorWrap.appendChild(label);
      if (info.authorAvatar) {
        var avatar = document.createElement("img");
        avatar.className = "wb-zh-question-author-avatar";
        avatar.src = info.authorAvatar;
        avatar.alt = "";
        authorWrap.appendChild(avatar);
      }
      if (info.authorUrl) {
        var link = document.createElement("a");
        link.href = info.authorUrl;
        link.textContent = info.authorName;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        authorWrap.appendChild(link);
      } else {
        var name = document.createElement("span");
        name.textContent = info.authorName;
        authorWrap.appendChild(name);
      }
      if (before) host.insertBefore(authorWrap, before);
      else host.appendChild(authorWrap);
    }
    if (
      wantTime &&
      (info.created || info.updated) &&
      !document.querySelector("[data-wb-zh-question-time]")
    ) {
      var timeWrap = document.createElement("div");
      timeWrap.className = "wb-zh-question-time";
      timeWrap.setAttribute("data-wb-zh-question-time", "1");
      var pieces = [];
      if (info.created) pieces.push("创建时间：" + info.created);
      if (info.updated) pieces.push("最后编辑：" + info.updated);
      timeWrap.textContent = pieces.join("  ·  ");
      if (before) host.insertBefore(timeWrap, before);
      else host.appendChild(timeWrap);
    }
  }

  function zhEnhanceRestoreFullTime() {
    var list = document.querySelectorAll("a[data-wb-zh-full-time]");
    for (var i = 0; i < list.length; i++) {
      var el = list[i];
      var orig = el.getAttribute("data-wb-zh-time-orig");
      if (orig !== null) el.textContent = orig;
      el.removeAttribute("data-wb-zh-full-time");
      el.removeAttribute("data-wb-zh-time-orig");
    }
  }

  function zhEnhancePassFullTime(m) {
    if (m.showFullTime !== true) {
      if (zhEnhanceDirty.fullTime) {
        zhEnhanceRestoreFullTime();
        zhEnhanceDirty.fullTime = false;
      }
      return;
    }
    if (!zhEnhanceDirty.fullTime) return;
    zhEnhanceDirty.fullTime = false;
    var times = document.querySelectorAll(".ContentItem-time");
    for (var i = 0; i < times.length; i++) {
      var timeEl = times[i];
      if (timeEl.hasAttribute("data-wb-zh-time-copy")) continue;
      var a = timeEl.querySelector("a");
      if (!a || a.getAttribute("data-wb-zh-full-time") === "1") continue;
      var tip = zhNormalizeMatchText(
        a.getAttribute("data-tooltip") || a.getAttribute("title") || ""
      );
      if (!tip) continue;
      var fullText = zhNormalizeMatchText(timeEl.textContent);
      var newText = "";
      if (fullText.indexOf("发布于") >= 0 && fullText.indexOf("编辑于") < 0) {
        newText = tip;
      } else if (fullText.indexOf("编辑于") >= 0 && fullText.indexOf("发布于") < 0) {
        newText = tip + " ，" + zhNormalizeMatchText(a.textContent);
      } else if (!fullText) {
        newText = tip;
      }
      if (!newText) continue;
      a.setAttribute("data-wb-zh-time-orig", a.textContent || "");
      a.setAttribute("data-wb-zh-full-time", "1");
      a.textContent = newText;
    }
  }

  function zhEnhanceClearPinTime() {
    var copies = document.querySelectorAll("[data-wb-zh-time-copy]");
    for (var i = 0; i < copies.length; i++) {
      if (copies[i].parentNode) copies[i].parentNode.removeChild(copies[i]);
    }
    var hidden = document.querySelectorAll("[data-wb-zh-time-hide]");
    for (var j = 0; j < hidden.length; j++) hidden[j].removeAttribute("data-wb-zh-time-hide");
  }

  function zhEnhanceCloneTimeForItem(item, target) {
    if (!target || !target.querySelector) return;
    if (target.querySelector("[data-wb-zh-time-copy]")) return;
    var timeEl = item.querySelector(".ContentItem-time");
    if (!timeEl) return;
    if (timeEl.closest && timeEl.closest("[data-wb-zh-time-copy]")) return;
    var copy = timeEl.cloneNode(true);
    copy.querySelectorAll("a[data-wb-zh-full-time]").forEach(function (link) {
      var orig = link.getAttribute("data-wb-zh-time-orig");
      if (orig !== null) link.textContent = orig;
      link.removeAttribute("data-wb-zh-full-time");
      link.removeAttribute("data-wb-zh-time-orig");
    });
    copy.setAttribute("data-wb-zh-time-copy", "1");
    copy.removeAttribute("data-wb-zh-time-hide");
    copy.style.padding = "0";
    copy.style.marginTop = "0";
    target.appendChild(copy);
    if (item.matches && item.matches(".ContentItem.AnswerItem") && item.offsetHeight < 600) {
      timeEl.setAttribute("data-wb-zh-time-hide", "1");
    }
  }

  function zhEnhancePassPinTime(m) {
    if (m.pinPublishTime !== true) {
      if (zhEnhanceDirty.pinTime) {
        zhEnhanceClearPinTime();
        zhEnhanceDirty.pinTime = false;
      }
      return;
    }
    if (!zhEnhanceDirty.pinTime) return;
    zhEnhanceDirty.pinTime = false;
    var items = document.querySelectorAll(
      ".ContentItem.AnswerItem,.ContentItem.ArticleItem,.ContentItem.PinItem,.TopstoryItem"
    );
    for (var i = 0; i < items.length; i++) {
      var item = items[i];
      if (item.closest && item.closest(ZH_DENY_SEL)) continue;
      if (item.closest && item.closest("[data-wb-zh-time-copy]")) continue;
      if (!item.querySelector(".ContentItem-time")) continue;
      var target = item.querySelector(".ContentItem-meta,.SearchItem-meta");
      if (!target) continue;
      zhEnhanceCloneTimeForItem(item, target);
    }
    if (zhCurrentPageType() === "article") {
      var header = document.querySelector(".Post-Header");
      var timeEl = document.querySelector(".Post-Header .ContentItem-time,.ContentItem-time");
      if (
        header &&
        timeEl &&
        !header.querySelector("[data-wb-zh-time-copy]") &&
        !(timeEl.closest && timeEl.closest("[data-wb-zh-time-copy]"))
      ) {
        var copy = timeEl.cloneNode(true);
        copy.setAttribute("data-wb-zh-time-copy", "1");
        copy.style.padding = "0";
        header.appendChild(copy);
      }
    }
  }

  function zhCollapseAllCommentsInPage() {
    var list = document.querySelectorAll(
      ".Comments-container button,.ContentItem-actions button,.ContentItem-action button," +
        ".CommentItemV2 button,.CommentItem button"
    );
    var targets = [];
    for (var i = 0; i < list.length; i++) {
      var btn = list[i];
      if (!btn || !btn.isConnected || btn.disabled) continue;
      if (
        btn.closest &&
        (btn.closest(ZH_DENY_SEL) || btn.closest("[data-wb-zh-collapse-all]"))
      ) {
        continue;
      }
      var txt = String(btn.textContent || "").replace(/\s+/g, "");
      if (txt.indexOf("收起评论") < 0) continue;
      if (targets.indexOf(btn) >= 0) continue;
      if (!zhHasLayoutBox(btn)) continue;
      targets.push(btn);
    }
    for (var j = 0; j < targets.length; j++) {
      if (targets[j].isConnected) targets[j].click();
    }
    return targets.length;
  }

  function zhRunCollapseAll() {
    var answers = zhCollapseAllAnswers();
    var comments = zhCollapseAllCommentsInPage();
    zhRunCollapseAllCommentsAfterAnswer = answers > 0 && comments === 0;
    var total = answers + comments;
    if (typeof toast === "function") {
      toast(total > 0 ? "已收起 " + total + " 项回答 / 评论" : "没有可收起的回答或评论");
    }
    return total;
  }

  function zhOnCollapseAllClick(e) {
    if (e) {
      try {
        e.preventDefault();
        e.stopPropagation();
      } catch (err) {
        /* ignore */
      }
    }
    wbSafeRun("zhihuWide", zhRunCollapseAll);
    zhEnhanceDirty.fullTime = true;
    zhEnhanceDirty.pinTime = true;
    zhEnhanceDirty.button = true;
    setTimeout(function () {
      wbSafeRun("zhihuWide", function () { zhCloseFloatingComments(document); });
    }, 300);
  }

  function zhEnhanceRemoveButton() {
    var btn = document.getElementById("wb-zh-collapse-all");
    if (btn && btn.parentNode) btn.parentNode.removeChild(btn);
  }

  function zhEnhancePassCollapseButton(m) {
    if (m.collapseAllButton !== true) {
      if (zhEnhanceDirty.button) {
        zhEnhanceRemoveButton();
        zhEnhanceDirty.button = false;
      }
      return;
    }
    if (!zhEnhanceDirty.button) return;
    zhEnhanceDirty.button = false;
    if (!document.body || document.getElementById("wb-zh-collapse-all")) return;
    var btn = document.createElement("button");
    btn.type = "button";
    btn.id = "wb-zh-collapse-all";
    btn.className = "wb-zh-collapse-all";
    btn.setAttribute("data-wb-zh-collapse-all", "1");
    btn.setAttribute("aria-label", "收起全部回答和评论");
    btn.title = "收起全部回答和评论";
    btn.textContent = "收起全部";
    btn.addEventListener("click", zhOnCollapseAllClick);
    zhEnhanceDirty.button = true;
    document.body.appendChild(btn);
  }

  function zhFindFloatingCommentBox(btn) {
    var cur = btn;
    for (
      var i = 0;
      cur && cur !== document.body && cur !== document.documentElement && i < 12;
      i++, cur = cur.parentElement
    ) {
      if (!cur.querySelector) continue;
      var hasComment = cur.querySelector(
        ".Comments-container,.CommentItemV2,.CommentItem,.CommentContent"
      );
      var hasClose = cur.querySelector(
        'button[aria-label="关闭"],button[aria-label*="关闭"],' +
          'button[aria-label*="Close"],button.Modal-closeButton,button'
      );
      if (hasComment && hasClose) return cur;
    }
    return null;
  }

  function zhEnhanceHasFloatingAncestor(el) {
    var cur = el;
    for (
      var i = 0;
      cur && cur !== document.body && cur !== document.documentElement && i < 6;
      i++, cur = cur.parentElement
    ) {
      var cls = typeof cur.className === "string" ? cur.className : "";
      if (/Modal|Drawer|Popover|Float|float|Layer|layer/.test(cls)) return true;
      try {
        var cs = getComputedStyle(cur);
        if (cs && (cs.position === "fixed" || cs.position === "absolute")) return true;
      } catch (e) {
        /* ignore */
      }
    }
    return false;
  }

  function zhCloseFloatingComments(scope) {
    var root = scope && scope.querySelectorAll ? scope : document;
    var buttons = root.querySelectorAll(
      'button[aria-label="关闭"],button[aria-label*="关闭"],' +
        'button[aria-label*="Close"],button.Modal-closeButton,button'
    );
    for (var i = 0; i < buttons.length; i++) {
      var btn = buttons[i];
      if (!btn || !btn.isConnected || btn.disabled) continue;
      if (btn.closest && btn.closest("[data-wb-zh-login-modal]")) continue;
      var box = zhFindFloatingCommentBox(btn);
      if (!box || !zhEnhanceHasFloatingAncestor(box)) continue;
      if (!zhHasLayoutBox(btn)) continue;
      try {
        btn.click();
        return true;
      } catch (e) {
        /* ignore */
      }
    }
    return false;
  }

  function zhWatchFloatingCommentsClose() {
    var handler = function (e) {
      if (!e || !e.target || !e.target.closest) return;
      if (e.target.closest("[data-wb-zh-collapse-all]")) {
        setTimeout(function () {
          wbSafeRun("zhihuWide", function () { zhCloseFloatingComments(document); });
        }, 300);
      }
    };
    document.addEventListener("click", handler, true);
    return function () {
      document.removeEventListener("click", handler, true);
    };
  }

  function zhEnhanceApply(m) {
    var anyOn =
      m.showTypeTips === true ||
      m.showQuestionAuthor === true ||
      m.showQuestionTime === true ||
      m.showFullTime === true ||
      m.pinPublishTime === true ||
      m.collapseAllButton === true;
    if (!anyOn) {
      var anyDirty =
        zhEnhanceDirty.tips || zhEnhanceDirty.question || zhEnhanceDirty.fullTime ||
        zhEnhanceDirty.pinTime || zhEnhanceDirty.button;
      if (anyDirty) zhEnhanceRemoveAll();
      return;
    }
    zhEnhanceHasArtifacts = true;
    zhEnhancePassTypeTips(m);
    zhEnhancePassQuestionMeta(m);
    zhEnhancePassFullTime(m);
    zhEnhancePassPinTime(m);
    zhEnhancePassCollapseButton(m);
    if (zhRunCollapseAllCommentsAfterAnswer === true) {
      zhRunCollapseAllCommentsAfterAnswer = false;
      zhCloseFloatingComments(document);
    }
  }

  function zhEnhanceRemoveAll() {
    zhEnhanceDirty.tips = false;
    zhEnhanceDirty.question = false;
    zhEnhanceDirty.fullTime = false;
    zhEnhanceDirty.pinTime = false;
    zhEnhanceDirty.button = false;
    if (!zhEnhanceHasArtifacts) return;
    zhRemoveQuestionMeta("[data-wb-zh-question-author]");
    zhRemoveQuestionMeta("[data-wb-zh-question-time]");
    zhResetQuestionMetaCache();
    zhEnhanceClearTypeTips();
    zhEnhanceRestoreFullTime();
    zhEnhanceClearPinTime();
    zhEnhanceRemoveButton();
    var root = document.documentElement;
    if (root) root.removeAttribute("data-wb-zh-type-tips");
    zhEnhanceHasArtifacts = false;
  }
  /* ---------------- 结构契约自检与诊断快照 ---------------- */
  function zhRectBrief(el) {
    if (!el) return null;
    var r = el.getBoundingClientRect();
    return { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) };
  }

  // 按 ZH_STRUCTURE 逐项统计命中数与首个元素矩形；站点改版时用于快速判断断在哪一层
  function zhContractReport() {
    var out = {};
    for (var i = 0; i < ZH_STRUCTURE.length; i++) {
      var item = ZH_STRUCTURE[i];
      var list = [];
      try { list = document.querySelectorAll(item.sel); } catch (e) { list = []; }
      var first = list.length ? list[0] : null;
      var cs = null;
      try { cs = first ? getComputedStyle(first) : null; } catch (e) { cs = null; }
      out[item.key] = {
        label: item.label,
        group: item.group || "common",
        selector: item.sel,
        count: list.length,
        rect: zhRectBrief(first),
        display: cs ? cs.display : null,
        note: item.note
      };
    }
    return out;
  }

  function zhContractSummary(report, page) {
    var groups = {};
    var relevant = {};
    for (var key in report) {
      if (!Object.prototype.hasOwnProperty.call(report, key)) continue;
      var item = report[key];
      var group = item.group || "common";
      if (!groups[group]) groups[group] = { items: 0, hits: 0 };
      groups[group].items++;
      if (item.count > 0) groups[group].hits++;
      if (group === "common" || group === page) relevant[key] = item.count > 0;
    }
    return { page: page, groups: groups, relevant: relevant };
  }

  // 记录路由 / 应用状态变化（去重后压入环形缓冲，供诊断快照回溯时序）
  function zhRecordDiagEvent(stage) {
    var root = document.documentElement;
    if (!root) return;
    var key = [
      location.pathname,
      location.search,
      zhLastRoute || "",
      root.getAttribute("data-wb-zh-q") || "",
      root.getAttribute("data-wb-zh-page") || "",
      root.getAttribute("data-wb-zh-new") || "",
      zhNewUi ? "1" : "0"
    ].join("|");
    if (key === zhDiagLastKey) return;
    zhDiagLastKey = key;
    var t = 0;
    try {
      t = Math.round((typeof performance !== "undefined" && performance.now) ? performance.now() : Date.now());
    } catch (e) { t = Date.now(); }
    zhDiagEvents.push({
      t: t,
      stage: stage || "apply",
      path: location.pathname + location.search,
      lastRoute: zhLastRoute,
      newUi: zhNewUi,
      flags: {
        q: root.getAttribute("data-wb-zh-q"),
        page: root.getAttribute("data-wb-zh-page"),
        nav: root.getAttribute("data-wb-zh-nav"),
        card: root.getAttribute("data-wb-zh-card"),
        cardFeed: root.getAttribute("data-wb-zh-card-feed"),
        cardAnswer: root.getAttribute("data-wb-zh-card-answer"),
        readerFont: root.getAttribute("data-wb-zh-reader-font"),
        readerLine: root.getAttribute("data-wb-zh-reader-line"),
        new: root.getAttribute("data-wb-zh-new")
      }
    });
    if (zhDiagEvents.length > 40) zhDiagEvents.shift();
  }

  function zhCollectDiag() {
    var root = document.documentElement;
    var style = getComputedStyle(root);
    var m = (config && config.modules && config.modules.zhihuWide) || {};
    var pageType = zhCurrentPageType();
    var structure = zhContractReport();
    var version = "?";
    try {
      version = (typeof GM_info === "object" && GM_info && GM_info.script && GM_info.script.version) || "?";
    } catch (e) { version = "?"; }
    return {
      time: new Date().toISOString(),
      url: location.href,
      version: version,
      viewport: {
        innerWidth: window.innerWidth,
        clientWidth: root.clientWidth,
        devicePixelRatio: window.devicePixelRatio
      },
      module: {
        enabled: isModuleEnabledHere("zhihuWide"),
        contentWidth: m.contentWidth,
        questionWidth: m.questionWidth,
        feedWidth: m.feedWidth,
        profileWidth: m.profileWidth,
        articleWidth: m.articleWidth,
        hideSideNav: m.hideSideNav,
        cardStyle: m.cardStyle,
        feedCardStyle: m.feedCardStyle,
        answerCardStyle: m.answerCardStyle,
        readerFontSize: m.readerFontSize,
        readerLineHeight: m.readerLineHeight
      },
      route: {
        pathname: location.pathname,
        search: location.search,
        pageType: pageType,
        lastRoute: zhLastRoute,
        anticipatePending: !!zhAnticipateTimer
      },
      flags: {
        q: root.getAttribute("data-wb-zh-q"),
        page: root.getAttribute("data-wb-zh-page"),
        nav: root.getAttribute("data-wb-zh-nav"),
        card: root.getAttribute("data-wb-zh-card"),
        cardFeed: root.getAttribute("data-wb-zh-card-feed"),
        cardAnswer: root.getAttribute("data-wb-zh-card-answer"),
        readerFont: root.getAttribute("data-wb-zh-reader-font"),
        readerLine: root.getAttribute("data-wb-zh-reader-line"),
        newUi: root.getAttribute("data-wb-zh-new")
      },
      vars: {
        wbW: style.getPropertyValue("--wb-zh-w").trim(),
        containerWidth: style.getPropertyValue("--container-width").trim(),
        mainColumnWidth: style.getPropertyValue("--container-main-column-width").trim(),
        mainColumnPaddingX: style.getPropertyValue("--container-main-column-padding-x").trim(),
        qheadLeft: root.style.getPropertyValue("--wb-zh-qhead-left"),
        sbw: root.style.getPropertyValue("--wb-zh-sbw"),
        readerFontSize: root.style.getPropertyValue("--wb-zh-reader-font-size"),
        readerLineHeight: root.style.getPropertyValue("--wb-zh-reader-line-height")
      },
      styles: {
        base: !!document.getElementById(ZH_STYLE_ID),
        dyn: !!document.getElementById(ZH_DYN_ID),
        early: !!document.getElementById(ZH_EARLY_ID)
      },
      markers: {
        shell: document.querySelectorAll("[data-wb-zh-shell]").length,
        mainShell: document.querySelectorAll("[data-wb-zh-main-shell]").length,
        railSlot: document.querySelectorAll("[data-wb-zh-rail-slot]").length,
        rail: document.querySelectorAll("[data-wb-zh-rail='1']").length,
        shellExtra: document.querySelectorAll("[data-wb-zh-shell-extra]").length,
        create: document.querySelectorAll("[data-wb-zh-create]").length,
        geoSide: document.querySelectorAll("[data-wb-zh-side]").length,
        geoMain: document.querySelectorAll("[data-wb-zh-main]").length
      },
      contractSummary: zhContractSummary(structure, pageType),
      structure: structure,
      events: zhDiagEvents.slice(-20)
    };
  }

  // 面板动作 / 需要时调用：输出 JSON 到 Console 并尝试写入剪贴板
  function zhLogDiag() {
    var snap = zhCollectDiag();
    var txt = JSON.stringify(snap, null, 1);
    try { console.log("[网页助手][知乎诊断]\n" + txt); } catch (e) { /* ignore */ }
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        var p = navigator.clipboard.writeText(txt);
        if (p && p.catch) p.catch(function () { /* ignore */ });
      }
    } catch (e) { /* ignore */ }
    return snap;
  }

  // 暴露到页面世界，F12 可直接运行 __wbZhDiag()（返回对象）取快照
  function zhPublishDiag(on) {
    try {
      if (typeof unsafeWindow !== "undefined" && unsafeWindow) {
        if (on) {
          unsafeWindow.__wbZhDiag = function () { return zhCollectDiag(); };
        } else if (unsafeWindow.__wbZhDiag) {
          delete unsafeWindow.__wbZhDiag;
        }
      }
    } catch (e) { /* ignore */ }
  }
  /* ==========================================================
   * 十五、模块入口：知乎优化（配置命名空间 modules.zhihuWide）
   * 具体实现按职责拆分在同目录多个分片中（见 zhihu-contract.js 头部说明）：
   *   契约 / 样式 / 外壳 / 路由与预注入 / 应用调度 / 诊断 / 入口（本文件）
   * ========================================================== */
  // 激活：注册周期任务与变更订阅并应用；返回清理函数，停用时真正撤销
  function activateZhihuWide() {
    if (!hostIs("zhihu.com")) return null;
    zhCheckAt = 0;
    zhScanAt = 0;
    zhScanHit = false;
    zhDisplayDirty = true;
    zhMeasureDirty = true;
    zhRouteGraceUntil = 0;
    zhLastRoute = location.pathname + location.search;
    var zhOffRoutes = wbWatchRoutes(function (source) { zhOnRouteChange(source); });
    var zhOffLinks = wbWatchLinks(zhIsQuestionUrl, zhOnQuestionLinkClick);
    var zhOffTabs = zhWatchTabClicks();
    var zhOffDoubleClick = zhWatchDoubleClickCollapse();
    var zhOffSideClick = zhWatchSideClickCollapse();
    var zhOffFilterMut = onBodyMutation(function (records) {
      zhFilterSchedule(records);
    }, zhFilterMutationsRelevant);
    var zhOffLoginClick = zhWatchLoginEntryClick();
    var zhOffFloatClose = zhWatchFloatingCommentsClose();
    zhPublishDiag(true);
    var offResize = observeLayoutResize(function () {
      zhDisplayDirty = true;
      zhMeasureDirty = true;
      zhSchedule();
    });
    var offTask = everyTask(function () {
      wbSafeRun("zhihuWide", zhWatchdog);
    }, 4000);
    var offMutation = onBodyMutation(function () { zhSchedule(); }, zhMutationsRelevant);
    var offAutoCollapse = onBodyMutation(function (records) {
      zhAutoCollapseSoon(records);
    }, zhCollapseMutationsRelevant);
    wbSafeRun("zhihuWide", zhApply);
    wbSafeRun("zhihuWide", zhFilterApply);
    zhAutoCollapseSoon();
    wbSafeRun("zhihuWide", function () {
      zhEnhanceApply(zhFilterConfig());
    });
    return function () {
      offResize();
      offTask();
      offMutation();
      offAutoCollapse();
      zhOffFilterMut();
      zhOffLoginClick();
      zhOffFloatClose();
      zhCancelFilter();
      zhCancelSchedule();
      zhCancelAutoCollapse();
      if (zhAnticipateTimer) {
        clearTimeout(zhAnticipateTimer);
        zhAnticipateTimer = null;
      }
      zhOffTabs();
      zhOffDoubleClick();
      zhOffSideClick();
      zhOffLinks();
      zhOffRoutes();
      zhPublishDiag(false);
      wbSafeRun("zhihuWide", zhRemoveAll);
    };
  }

  defineModule({
    id: "zhihuWide",
    label: "知乎优化（隐藏左右侧栏 / 自定义内容宽度）",
    icon: "📘",
    hosts: ["zhihu.com"],
    // 默认值与设置声明来自 zhihu-contract.js 的 ZH_WIDE_*，与早期注入共用单一来源
    defaults: ZH_WIDE_DEFAULTS,
    // 旧版默认宽度 800 一次性迁移到新默认 850（升级后再手动设 800 保持不变）
    migrate: function (m, ctx) {
      var w = parseFiniteNumber(m.contentWidth);
      if (ctx.upgrading && w === 800) m.contentWidth = 850;
      return m;
    },
    settings: ZH_WIDE_SETTINGS,
    actions: [
      { id: "diag", label: "输出知乎布局诊断快照（Console + 剪贴板）", run: function () { zhLogDiag(); } }
    ],
    activate: activateZhihuWide,
    refresh: function () {
      zhDisplayDirty = true;
      zhMeasureDirty = true;
      zhCheckAt = 0;
      zhScanAt = 0;
      zhEnhanceInvalidate();
      zhApply();
      zhFilterApply(true);
      zhAutoCollapseSoon();
    },
    onResize: function () {
      zhDisplayDirty = true;
      zhMeasureDirty = true;
      zhSchedule();
    }
  });
  /* ==========================================================
   * 十六、设置面板（按已注册模块自动生成区块）
   * 结构：头部（标题 / 当前站点 / 生效摘要）→ 工具栏（站点过滤 / 搜索）
   *      → 可滚动模块列表（折叠卡片、表单行、标签化黑名单）→ 全局偏好
   *      → 配置管理（导出 / 导入 / 恢复默认）→ 底部保存栏
   * 交互：默认只看本站适用模块，不适用模块折叠进「全部模块」；模块可折叠；
   *      搜索跨全部模块匹配；有未保存改动时关闭需确认；Ctrl/Cmd+S 保存。
   * ========================================================== */
  var panelDirty = false;
  var panelFilter = "site"; // "site" | "all"
  var panelQuery = "";
  var panelExpand = Object.create(null);
  var panelLastFocus = null;

  // 统一单色线性 SVG 图标（16x16 viewBox，currentColor，随主题 / 禁用状态自动着色）
  var WB_ICON_SVG_ATTRS =
    'viewBox="0 0 16 16" width="15" height="15" fill="none" stroke="currentColor" ' +
    'stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"';
  var WB_ICON_PATHS = {
    settings: '<circle cx="8" cy="8" r="2.1"/><path d="M8 1.8v1.6M8 12.6v1.6M1.8 8h1.6M12.6 8h1.6M3.6 3.6l1.1 1.1M11.3 11.3l1.1 1.1M12.4 3.6l-1.1 1.1M4.7 11.3l-1.1 1.1"/>',
    backToTop: '<path d="M8 13V3M4 7l4-4 4 4"/>',
    biliRandom: '<path d="M2.5 4.2l3.4 3.8-3.4 3.8zM8.1 4.2l3.4 3.8-3.4 3.8z"/>',
    biliWide: '<rect x="1.5" y="3" width="13" height="9" rx="1.5"/><path d="M4.5 14h7"/>',
    xueqiuWide: '<path d="M2 12l3.5-4 2.6 2.2L12 5M10.5 5H13v2.5"/>',
    xSidebarHide: '<rect x="2" y="3" width="12" height="10" rx="2"/><path d="M9.5 3v10"/>',
    zhihuWide: '<rect x="2" y="3" width="12" height="10" rx="2"/><path d="M5 6.5h6M5 9.5h4"/>'
  };
  var WB_ICON_FALLBACK = '<circle cx="8" cy="8" r="5"/>';
  var WB_CHEVRON_SVG =
    '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" ' +
    'stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<path d="M6 3.5L10.5 8 6 12.5"/></svg>';

  function wbIconSvg(key) {
    var span = el("span", "wb-icon");
    span.innerHTML = "<svg " + WB_ICON_SVG_ATTRS + ">" +
      (WB_ICON_PATHS[key] || WB_ICON_FALLBACK) + "</svg>";
    return span;
  }

  function panelActionButton(act, text, extraClass) {
    var b = el("button", "wb-btn" + (extraClass ? " " + extraClass : ""));
    b.setAttribute("data-act", act);
    b.textContent = text;
    return b;
  }

  function panelModuleApplicable(def) {
    if (!def || !def.hosts || !def.hosts.length) return true;
    var host = location.hostname || "";
    for (var i = 0; i < def.hosts.length; i++) {
      if (hostMatchesPattern(host, def.hosts[i])) return true;
    }
    return false;
  }

  function panelModuleMatchesQuery(def, q) {
    if (!q) return true;
    var parts = [def.id, def.label || "", (def.hosts || []).join(" ")];
    (def.actions || []).forEach(function (a) { parts.push(a.label || ""); });
    (def.settings || []).forEach(function (s) {
      parts.push(s.label || "", s.key || "", s.group || "");
    });
    var m = (config && config.modules && config.modules[def.id]) || {};
    if (m.blacklist && m.blacklist.length) parts.push(m.blacklist.join(" "));
    return parts.join(" ").toLowerCase().indexOf(q) >= 0;
  }

  // spec = { key, label, type?: "number"|"boolean"|"select"|"list", min?, max?, step?, options?, group? }
  function settingControl(id, def, spec) {
    var type = spec.type || "number";
    var field = el("div", "wb-field" + (type === "list" ? " wb-field-wide" : ""));
    var labelWrap = el("div", "wb-field-label");
    var text = el("span", "wb-field-title");
    text.textContent = spec.label;
    labelWrap.appendChild(text);
    var hintText = "";
    if (type === "number") {
      hintText = "默认 " + def.defaults[spec.key];
      if (spec.min !== undefined && spec.max !== undefined) {
        hintText += " · 范围 " + spec.min + "~" + spec.max;
      }
    }
    // 模块可用 spec.hint 补充取值语义（如 0 = 自适应），与数值范围显示在同一行
    if (spec.hint) hintText += (hintText ? " · " : "") + spec.hint;
    if (hintText) {
      var hint = el("span", "wb-field-hint");
      hint.textContent = hintText;
      labelWrap.appendChild(hint);
    }
    var err = el("span", "wb-field-error");
    err.setAttribute("data-field-error", "");
    labelWrap.appendChild(err);
    field.appendChild(labelWrap);

    var ctrl = el("div", "wb-field-control");
    if (type === "boolean") {
      var sw = el("label", "wb-switch");
      var cb = document.createElement("input");
      cb.type = "checkbox";
      cb.setAttribute("data-mod-setting", id);
      cb.setAttribute("data-setting-key", spec.key);
      cb.setAttribute("aria-label", spec.label);
      sw.appendChild(cb);
      sw.appendChild(el("i"));
      ctrl.appendChild(sw);
    } else if (type === "select") {
      var sel = document.createElement("select");
      sel.setAttribute("data-mod-setting", id);
      sel.setAttribute("data-setting-key", spec.key);
      sel.setAttribute("aria-label", spec.label);
      var opts = spec.options || [];
      for (var i = 0; i < opts.length; i++) {
        var o = document.createElement("option");
        o.value = String(opts[i].value);
        o.textContent = opts[i].label;
        sel.appendChild(o);
      }
      ctrl.appendChild(sel);
    } else if (type === "list") {
      var textarea = document.createElement("textarea");
      textarea.className = "small";
      textarea.setAttribute("data-mod-setting", id);
      textarea.setAttribute("data-setting-key", spec.key);
      textarea.setAttribute("aria-label", spec.label);
      textarea.spellcheck = false;
      textarea.placeholder = spec.placeholder || "每行一条";
      ctrl.appendChild(textarea);
    } else {
      var inp = document.createElement("input");
      inp.type = "number";
      inp.setAttribute("data-mod-setting", id);
      inp.setAttribute("data-setting-key", spec.key);
      inp.setAttribute("aria-label", spec.label);
      if (spec.min !== undefined) inp.min = String(spec.min);
      if (spec.max !== undefined) inp.max = String(spec.max);
      if (spec.step !== undefined) inp.step = String(spec.step);
      inp.style.cssText = "width:96px;";
      ctrl.appendChild(inp);
    }
    field.appendChild(ctrl);
    return field;
  }

  function settingControlEl(id, key) {
    return panel.querySelector(
      '[data-mod-setting="' + id + '"][data-setting-key="' + key + '"]');
  }

  // 按设置类型把值写入控件（boolean → checkbox.checked，其余 → value）
  function applyControlValue(inp, spec, val) {
    var type = (spec && spec.type) || "number";
    if (type === "boolean") inp.checked = !!val;
    else if (type === "list") inp.value = Array.isArray(val) ? val.join("\n") : String(val || "");
    else inp.value = String(val);
  }

  // 字段级校验提示：在对应 .wb-field 下方显示错误文案并标记 aria-invalid
  function setFieldError(inp, msg) {
    if (!inp || !inp.closest) return;
    var field = inp.closest(".wb-field");
    if (!field) return;
    var err = field.querySelector("[data-field-error]");
    var has = !!msg;
    field.classList.toggle("has-error", has);
    if (err) err.textContent = msg || "";
    if (has) inp.setAttribute("aria-invalid", "true");
    else inp.removeAttribute("aria-invalid");
  }

  function validateSettingInput(inp, spec) {
    var type = (spec && spec.type) || "number";
    if (type !== "number") {
      setFieldError(inp, "");
      return true;
    }
    var raw = String(inp.value === undefined || inp.value === null ? "" : inp.value).trim();
    if (raw === "") {
      setFieldError(inp, "请输入数字");
      return false;
    }
    var v = Number(raw);
    if (!isFinite(v)) {
      setFieldError(inp, "请输入有效数字");
      return false;
    }
    if (typeof spec.min === "number" && v < spec.min) {
      setFieldError(inp, "最小 " + spec.min + (typeof spec.max === "number" ? "，最大 " + spec.max : ""));
      return false;
    }
    if (typeof spec.max === "number" && v > spec.max) {
      setFieldError(inp, "最大 " + spec.max + (typeof spec.min === "number" ? "，最小 " + spec.min : ""));
      return false;
    }
    setFieldError(inp, "");
    return true;
  }

  // 设置面板懒构建：首次打开时才生成面板 DOM，页面加载阶段不构建全部模块区块
  function ensurePanel() {
    if (panel && panel.isConnected) return panel;
    var root = ensureShadowRoot();
    if (!root) return null;
    if (panel && panel.parentNode) panel.parentNode.removeChild(panel);
    panel = null;
    buildPanel(root);
    return panel;
  }

  function buildPanel(root) {
    panel = el("div", "wb-overlay");
    var card = el("div", "wb-panel");
    card.setAttribute("role", "dialog");
    card.setAttribute("aria-modal", "true");
    card.setAttribute("aria-labelledby", "wb-panel-title");

    /* 头部：标题 + 当前网站 + 生效摘要 + 关闭 */
    var head = el("div", "wb-header");
    var title = el("span", "wb-title");
    title.id = "wb-panel-title";
    title.appendChild(wbIconSvg("settings"));
    var titleText = el("span");
    titleText.textContent = "网页助手";
    title.appendChild(titleText);
    var hostPill = el("code", "wb-host-pill");
    hostPill.textContent = location.hostname || "(未知)";
    hostPill.title = "当前网站";
    var summary = el("span", "wb-summary");
    summary.setAttribute("data-role", "panel-summary");
    var closeBtn = el("button", "wb-close");
    closeBtn.type = "button";
    closeBtn.textContent = "✕";
    closeBtn.title = "关闭 (Esc)";
    closeBtn.setAttribute("aria-label", "关闭设置面板");
    closeBtn.setAttribute("data-act", "close");
    head.appendChild(title);
    head.appendChild(hostPill);
    head.appendChild(summary);
    head.appendChild(closeBtn);
    card.appendChild(head);

    /* 工具栏：站点过滤 + 搜索 */
    var toolbar = el("div", "wb-toolbar");
    var seg = el("div", "wb-seg");
    seg.setAttribute("role", "tablist");
    seg.setAttribute("aria-label", "模块范围");
    var segSite = panelActionButton("filter-site", "本站适用", "wb-seg-btn is-active");
    segSite.setAttribute("role", "tab");
    segSite.setAttribute("aria-selected", "true");
    var segAll = panelActionButton("filter-all", "全部模块", "wb-seg-btn");
    segAll.setAttribute("role", "tab");
    segAll.setAttribute("aria-selected", "false");
    seg.appendChild(segSite);
    seg.appendChild(segAll);
    var search = document.createElement("input");
    search.type = "search";
    search.className = "wb-search";
    search.setAttribute("data-role", "panel-search");
    search.setAttribute("aria-label", "搜索模块或设置");
    search.placeholder = "搜索模块、设置或域名…";
    search.autocomplete = "off";
    search.spellcheck = false;
    toolbar.appendChild(seg);
    toolbar.appendChild(search);
    card.appendChild(toolbar);

    /* 内容区（滚动） */
    var body = el("div", "wb-body");
    var modList = el("div", "wb-mod-list");

    MODULE_DEFS.forEach(function (def) {
      var sec = el("section");
      sec.setAttribute("data-module", def.id);

      /* 模块头：折叠按钮 + 图标 + 名称 + 状态标签 + 开关 */
      var modHead = el("div", "wb-mod-head");
      var toggle = panelActionButton("toggle:" + def.id, "", "wb-mod-toggle");
      toggle.innerHTML = WB_CHEVRON_SVG;
      toggle.setAttribute("aria-expanded", "false");
      toggle.setAttribute("aria-controls", "wb-mod-body-" + def.id);
      toggle.setAttribute("aria-label", "展开或收起 " + def.label);
      var badge = wbIconSvg(def.id);
      badge.classList.add("wb-mod-icon");
      var titleWrap = el("div", "wb-mod-title");
      var modName = el("span", "wb-mod-name");
      modName.textContent = def.label;
      titleWrap.appendChild(modName);
      var chip = el("span", "wb-chip");
      chip.setAttribute("data-mod-chip", def.id);
      titleWrap.appendChild(chip);
      var lab = el("label", "wb-switch");
      var cb = document.createElement("input");
      cb.type = "checkbox";
      cb.setAttribute("data-mod-enable", def.id);
      cb.setAttribute("aria-label", "启用 " + def.label);
      lab.appendChild(cb);
      lab.appendChild(el("i"));
      modHead.appendChild(toggle);
      modHead.appendChild(badge);
      modHead.appendChild(titleWrap);
      modHead.appendChild(lab);
      sec.appendChild(modHead);

      var modBody = el("div", "wb-mod-body");
      modBody.id = "wb-mod-body-" + def.id;
      modBody.setAttribute("data-role", "mod-body");

      if (def.hosts) {
        // 站点专属模块不设黑名单：能填的域名只有作用域自身，等价于模块开关
        var scope = el("div", "wb-scope");
        scope.appendChild(document.createTextNode("作用域："));
        def.hosts.forEach(function (h, idx) {
          if (idx) scope.appendChild(document.createTextNode("、"));
          var code = document.createElement("code");
          code.textContent = h;
          scope.appendChild(code);
        });
        modBody.appendChild(scope);

        var pathLabel = el("div", "wb-field-label");
        var pathTitle = el("span", "wb-field-title");
        pathTitle.textContent = "排除页面路径（仅禁用本模块）";
        var pathHint = el("span", "wb-field-hint");
        pathHint.textContent = "每行一个路径前缀或通配，如 /S/*、/question/*";
        pathLabel.appendChild(pathTitle);
        pathLabel.appendChild(pathHint);
        modBody.appendChild(pathLabel);
        var pta = document.createElement("textarea");
        pta.className = "small";
        pta.setAttribute("data-mod-paths", def.id);
        pta.spellcheck = false;
        pta.setAttribute("aria-label", def.label + " 排除页面路径");
        pta.placeholder = "每行一条，如 /S/*";
        modBody.appendChild(pta);
      } else {
        var blLabel = el("div", "wb-field-label");
        var blTitle = el("span", "wb-field-title");
        blTitle.textContent = "本模块黑名单（仅禁用本功能）";
        var blHint = el("span", "wb-field-hint");
        blHint.textContent = "输入域名后回车添加，或直接编辑下方多行文本";
        blLabel.appendChild(blTitle);
        blLabel.appendChild(blHint);
        modBody.appendChild(blLabel);

        var tags = el("div", "wb-tags");
        tags.setAttribute("data-role", "blacklist-tags");
        tags.setAttribute("data-for", def.id);
        modBody.appendChild(tags);

        var tagInput = document.createElement("input");
        tagInput.type = "text";
        tagInput.className = "wb-tag-input";
        tagInput.setAttribute("data-role", "blacklist-input");
        tagInput.setAttribute("data-for", def.id);
        tagInput.setAttribute("aria-label", def.label + " 黑名单添加域名");
        tagInput.placeholder = "添加域名（支持 example.com / *.example.com / *）";
        modBody.appendChild(tagInput);

        var ta = document.createElement("textarea");
        ta.className = "small";
        ta.setAttribute("data-mod-blacklist", def.id);
        ta.spellcheck = false;
        ta.setAttribute("aria-label", def.label + " 黑名单文本");
        ta.placeholder = "每行一条";
        modBody.appendChild(ta);

        var row = el("div", "wb-btnrow");
        row.appendChild(panelActionButton("add:" + def.id, "＋ 加入当前网站"));
        row.appendChild(panelActionButton("remove:" + def.id, "移除当前网站"));
        modBody.appendChild(row);
      }

      // 声明式设置：模块给出 spec，面板按表单行统一渲染（校验与夹取在保存时做）
      if (def.settings && def.settings.length) {
        var box = el("div", "wb-settings");
        var lastGroup = "";
        for (var si = 0; si < def.settings.length; si++) {
          var specItem = def.settings[si];
          if (specItem.group && specItem.group !== lastGroup) {
            var groupTitle = el("div", "wb-settings-group");
            groupTitle.textContent = specItem.group;
            box.appendChild(groupTitle);
            lastGroup = specItem.group;
          }
          box.appendChild(settingControl(def.id, def, specItem));
        }
        modBody.appendChild(box);
      }
      // 自定义控件的逃生口：非声明式设置仍可用 renderSettings
      if (def.renderSettings) {
        var custom = el("div", "wb-btnrow");
        try { def.renderSettings(custom); } catch (e) { /* ignore */ }
        if (custom.childNodes.length) modBody.appendChild(custom);
      }

      // 模块动作 + 本模块恢复默认
      var actRow = el("div", "wb-btnrow wb-mod-actions");
      if (def.actions && def.actions.length) {
        for (var ai = 0; ai < def.actions.length; ai++) {
          actRow.appendChild(panelActionButton(
            "mod:" + def.id + ":" + def.actions[ai].id, def.actions[ai].label));
        }
      }
      actRow.appendChild(panelActionButton("reset-module:" + def.id, "恢复本模块默认", "wb-link-btn"));
      modBody.appendChild(actRow);

      sec.appendChild(modBody);
      modList.appendChild(sec);
    });
    body.appendChild(modList);
    var empty = el("div", "wb-empty");
    empty.setAttribute("data-role", "panel-empty");
    empty.hidden = true;
    empty.textContent = "没有匹配的模块或设置";
    body.appendChild(empty);

    /* 提示 */
    var hint = el("p", "wb-hint");
    hint.innerHTML =
      "黑名单规则支持：<code>example.com</code>（同时匹配所有子域名）、<code>*.example.com</code>、<code>*</code>（全部网站）。" +
      "<b>模块黑名单</b>只禁用对应模块，互不影响；站点专属模块自动限定作用域名，仅在声明的网站内生效。配置保存在 Tampermonkey 存储中。";
    body.appendChild(hint);

    /* 界面偏好（全局，不分模块）：主题 + 调试日志，随「保存」一起写入配置 */
    var prefs = el("div", "wb-prefs");
    var prefsTitle = el("div", "wb-section-title");
    prefsTitle.textContent = "界面与调试";
    prefs.appendChild(prefsTitle);
    var prefsRow = el("div", "wb-prefs-row");
    var themeLab = el("label", "wb-setting");
    var themeText = el("span");
    themeText.textContent = "界面主题";
    var themeSel = document.createElement("select");
    themeSel.setAttribute("data-role", "theme-select");
    themeSel.setAttribute("aria-label", "界面主题");
    var themeOpts = [
      { value: "auto", label: "自动（跟随页面 / 系统）" },
      { value: "light", label: "浅色" },
      { value: "dark", label: "深色" }
    ];
    for (var ti = 0; ti < themeOpts.length; ti++) {
      var opt = document.createElement("option");
      opt.value = themeOpts[ti].value;
      opt.textContent = themeOpts[ti].label;
      themeSel.appendChild(opt);
    }
    themeLab.appendChild(themeText);
    themeLab.appendChild(themeSel);
    prefsRow.appendChild(themeLab);

    var dbgWrap = el("div", "wb-setting wb-setting-bool");
    var dbgText = el("span");
    dbgText.textContent = "调试日志（Console 输出）";
    var dbgSw = el("label", "wb-switch");
    var dbgCb = document.createElement("input");
    dbgCb.type = "checkbox";
    dbgCb.setAttribute("data-role", "debug-toggle");
    dbgCb.setAttribute("aria-label", "调试日志");
    dbgSw.appendChild(dbgCb);
    dbgSw.appendChild(el("i"));
    dbgWrap.appendChild(dbgText);
    dbgWrap.appendChild(dbgSw);
    prefsRow.appendChild(dbgWrap);
    prefs.appendChild(prefsRow);
    body.appendChild(prefs);

    /* 配置管理：导出 / 导入 / 恢复默认 / 导出诊断 */
    var manage = el("div", "wb-manage");
    var manageTitle = el("div", "wb-section-title");
    manageTitle.textContent = "配置管理";
    manage.appendChild(manageTitle);
    var backupRow = el("div", "wb-btnrow");
    backupRow.appendChild(panelActionButton("config-export", "导出配置"));
    backupRow.appendChild(panelActionButton("config-import", "导入配置"));
    backupRow.appendChild(panelActionButton("config-reset", "恢复默认"));
    backupRow.appendChild(panelActionButton("config-diag", "导出诊断信息"));
    manage.appendChild(backupRow);
    var importInput = document.createElement("input");
    importInput.type = "file";
    importInput.accept = ".json,application/json";
    importInput.style.display = "none";
    importInput.setAttribute("data-role", "config-import");
    importInput.addEventListener("change", function () { importConfigFile(importInput); });
    manage.appendChild(importInput);
    body.appendChild(manage);

    card.appendChild(body);

    /* 底部（固定） */
    var foot = el("div", "wb-footer");
    var footHint = el("span", "wb-foot-hint");
    footHint.setAttribute("data-role", "foot-hint");
    footHint.textContent = "更改后点击「保存」生效";
    foot.appendChild(footHint);
    foot.appendChild(el("span", "wb-spacer"));
    foot.appendChild(panelActionButton("close", "取消"));
    var saveBtn = document.createElement("button");
    saveBtn.type = "button";
    saveBtn.className = "wb-btn wb-primary";
    saveBtn.setAttribute("data-act", "save");
    saveBtn.textContent = "保存";
    foot.appendChild(saveBtn);
    card.appendChild(foot);

    panel.appendChild(card);
    root.appendChild(panel);

    /* 事件 */
    panel.addEventListener("mousedown", function (e) {
      if (e.target === panel) closePanel(); // 点击遮罩关闭
    });
    panel.addEventListener("input", function (e) {
      var t = e.target;
      if (t && t.getAttribute && t.getAttribute("data-role") === "config-import") return;
      if (t && t.getAttribute && t.getAttribute("data-role") === "panel-search") {
        panelQuery = String(t.value || "").trim().toLowerCase();
        applyPanelFilter();
        return;
      }
      if (t && t.tagName === "TEXTAREA" && t.getAttribute("data-mod-blacklist")) {
        renderBlacklistTags(t.getAttribute("data-mod-blacklist"));
      }
      if (t && t.getAttribute && t.getAttribute("data-mod-setting")) {
        var modId = t.getAttribute("data-mod-setting");
        validateSettingInput(
          t, findSettingSpec(moduleDef(modId), t.getAttribute("data-setting-key")));
      }
      setDirtyHint(true);
    });
    panel.addEventListener("change", function (e) {
      var t = e.target;
      if (t && t.getAttribute && t.getAttribute("data-role") === "config-import") return;
      if (t && t.tagName === "TEXTAREA" && t.getAttribute("data-mod-blacklist")) {
        renderBlacklistTags(t.getAttribute("data-mod-blacklist"));
      }
      if (t && t.getAttribute && t.getAttribute("data-mod-setting")) {
        var modId = t.getAttribute("data-mod-setting");
        validateSettingInput(
          t, findSettingSpec(moduleDef(modId), t.getAttribute("data-setting-key")));
      }
      setDirtyHint(true);
    });
    panel.addEventListener("keydown", function (e) {
      var t = e.target;
      if (e.key === "Escape") {
        e.preventDefault();
        closePanel();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && (e.key === "s" || e.key === "S")) {
        e.preventDefault();
        saveFromPanel();
        return;
      }
      if (e.key === "Enter" && t && t.getAttribute &&
          t.getAttribute("data-role") === "blacklist-input") {
        e.preventDefault();
        addTagToBlacklist(t.getAttribute("data-for"), t.value);
        t.value = "";
        return;
      }
      if (e.key === "Tab") trapPanelFocus(e);
    });
    panel.addEventListener("click", function (e) {
      var btn = e.target.closest ? e.target.closest("button[data-act]") : null;
      if (!btn) return;
      var act = btn.getAttribute("data-act");
      if (act === "save") saveFromPanel();
      else if (act === "close") closePanel();
      else if (act === "filter-site" || act === "filter-all") setPanelFilter(act === "filter-site" ? "site" : "all");
      else if (act.indexOf("toggle:") === 0) toggleModuleSection(act.slice(7));
      else if (act.indexOf("reset-module:") === 0) resetModuleControls(act.slice(13));
      else if (act === "config-export") exportConfigFile();
      else if (act === "config-import") {
        var inp = panel.querySelector('[data-role="config-import"]');
        if (inp) { inp.value = ""; inp.click(); }
      } else if (act === "config-reset") resetConfigDefaults();
      else if (act === "config-diag") {
        wbLogDiagnostic();
        toast("诊断信息已输出到 Console 并尝试复制到剪贴板");
      } else if (act.indexOf("rmtag:") === 0) {
        var parts = act.split(":");
        removeBlacklistTag(parts[1], parseInt(parts[2], 10));
      } else if (act.indexOf("add:") === 0) addHostToTextarea(moduleTa(act.slice(4)));
      else if (act.indexOf("remove:") === 0) removeHostFromTextarea(moduleTa(act.slice(4)));
      else if (act.indexOf("mod:") === 0) runModuleAction(act.slice(4));
    });
  }

  /* ---------------- 模块过滤 / 折叠 / 黑名单标签 ---------------- */
  function setPanelFilter(mode) {
    panelFilter = mode === "all" ? "all" : "site";
    var siteBtn = panel.querySelector('[data-act="filter-site"]');
    var allBtn = panel.querySelector('[data-act="filter-all"]');
    if (siteBtn) {
      siteBtn.classList.toggle("is-active", panelFilter === "site");
      siteBtn.setAttribute("aria-selected", panelFilter === "site" ? "true" : "false");
    }
    if (allBtn) {
      allBtn.classList.toggle("is-active", panelFilter === "all");
      allBtn.setAttribute("aria-selected", panelFilter === "all" ? "true" : "false");
    }
    applyPanelFilter();
  }

  function applyPanelFilter() {
    if (!panel) return;
    var list = panel.querySelector(".wb-mod-list");
    if (!list) return;
    var shown = 0;
    MODULE_DEFS.forEach(function (def) {
      var sec = list.querySelector('section[data-module="' + def.id + '"]');
      if (!sec) return;
      var matched = panelModuleMatchesQuery(def, panelQuery);
      var visible = panelQuery ? matched : (panelFilter === "all" || panelModuleApplicable(def));
      sec.hidden = !visible;
      if (visible) {
        shown++;
        applyModuleExpanded(def.id, panelExpand[def.id] || !!panelQuery);
      }
    });
    var empty = panel.querySelector('[data-role="panel-empty"]');
    if (empty) empty.hidden = shown > 0;
  }

  function applyModuleExpanded(id, expanded) {
    if (!panel) return;
    var sec = panel.querySelector('.wb-mod-list section[data-module="' + id + '"]');
    if (!sec) return;
    var body = sec.querySelector('[data-role="mod-body"]');
    var toggle = sec.querySelector(".wb-mod-toggle");
    if (body) body.hidden = !expanded;
    if (toggle) {
      toggle.setAttribute("aria-expanded", expanded ? "true" : "false");
    }
  }

  function toggleModuleSection(id) {
    panelExpand[id] = !panelExpand[id];
    applyModuleExpanded(id, panelExpand[id]);
  }

  function renderBlacklistTags(id) {
    if (!panel) return;
    var tags = panel.querySelector('[data-role="blacklist-tags"][data-for="' + id + '"]');
    var ta = moduleTa(id);
    if (!tags || !ta) return;
    tags.innerHTML = "";
    var lines = parseLines(ta.value);
    if (!lines.length) {
      var none = el("span", "wb-tags-empty");
      none.textContent = "暂无黑名单";
      tags.appendChild(none);
      return;
    }
    lines.forEach(function (p, idx) {
      var chip = el("span", "wb-tag");
      var txt = el("span");
      txt.textContent = p;
      var x = document.createElement("button");
      x.type = "button";
      x.className = "wb-tag-x";
      x.textContent = "×";
      x.setAttribute("data-act", "rmtag:" + id + ":" + idx);
      x.setAttribute("aria-label", "移除 " + p);
      chip.appendChild(txt);
      chip.appendChild(x);
      tags.appendChild(chip);
    });
  }

  function addTagToBlacklist(id, raw) {
    var value = String(raw || "").trim();
    if (!value) return;
    var ta = moduleTa(id);
    if (!ta) return;
    var lines = parseLines(ta.value);
    parseLines(value).forEach(function (item) {
      if (lines.indexOf(item) < 0) lines.push(item);
    });
    ta.value = lines.join("\n");
    renderBlacklistTags(id);
    setDirtyHint(true);
  }

  function removeBlacklistTag(id, idx) {
    var ta = moduleTa(id);
    if (!ta || isNaN(idx)) return;
    var lines = parseLines(ta.value);
    if (idx < 0 || idx >= lines.length) return;
    lines.splice(idx, 1);
    ta.value = lines.join("\n");
    renderBlacklistTags(id);
    setDirtyHint(true);
  }

  // 单模块恢复默认：只改面板控件，点「保存」后生效
  function resetModuleControls(id) {
    var def = moduleDef(id);
    if (!def || !panel) return;
    var cb = panel.querySelector('input[data-mod-enable="' + id + '"]');
    if (cb) cb.checked = true;
    var ta = moduleTa(id);
    if (ta) {
      ta.value = "";
      renderBlacklistTags(id);
    }
    var pta = modulePathsTa(id);
    if (pta) pta.value = "";
    var d = def.defaults || {};
    for (var k in d) {
      if (!Object.prototype.hasOwnProperty.call(d, k)) continue;
      var inp = settingControlEl(id, k);
      if (!inp) continue;
      applyControlValue(inp, findSettingSpec(def, k), d[k]);
      setFieldError(inp, "");
    }
    setDirtyHint(true);
    toast("已恢复本模块默认，点击「保存」生效");
  }

  function trapPanelFocus(e) {
    if (!panel) return;
    var nodes = panel.querySelectorAll(
      'button[data-act],input,select,textarea,[tabindex]:not([tabindex="-1"])');
    var list = [];
    for (var i = 0; i < nodes.length; i++) {
      var n = nodes[i];
      if (n.disabled || n.hidden) continue;
      var r = n.getBoundingClientRect();
      if (r.width < 1 || r.height < 1) continue;
      // 折叠/隐藏区域内的控件不可聚焦
      if (n.closest && n.closest('[hidden]')) continue;
      list.push(n);
    }
    if (!list.length) return;
    var root = panel.parentNode;
    var active = root && root.activeElement;
    var first = list[0], last = list[list.length - 1];
    if (e.shiftKey && (active === first || !active || list.indexOf(active) < 0)) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && (active === last || !active || list.indexOf(active) < 0)) {
      e.preventDefault();
      first.focus();
    }
  }

  // 「mod:<模块 id>:<动作 id>」→ 交给模块自己执行
  function runModuleAction(spec) {
    var sep = spec.indexOf(":");
    if (sep < 0) return;
    var id = spec.slice(0, sep), actionId = spec.slice(sep + 1);
    var def = moduleDef(id);
    if (!def || !def.actions) return;
    for (var i = 0; i < def.actions.length; i++) {
      if (def.actions[i].id !== actionId) continue;
      try { def.actions[i].run(); } catch (e) {
        wbReportError("panel", e);
        toast("操作失败，请刷新页面后重试");
      }
      return;
    }
  }

  function moduleTa(id) {
    return panel.querySelector('textarea[data-mod-blacklist="' + id + '"]');
  }

  function modulePathsTa(id) {
    return panel.querySelector('textarea[data-mod-paths="' + id + '"]');
  }

  // 快捷操作只写入对应文本框，点「保存」后统一生效
  function addHostToTextarea(ta) {
    var host = location.hostname;
    if (!ta || !host) return;
    var lines = parseLines(ta.value);
    var exists = lines.some(function (p) { return hostMatchesPattern(host, p); });
    if (!exists) lines.push(host);
    ta.value = lines.join("\n");
    var id = ta.getAttribute("data-mod-blacklist");
    if (id) renderBlacklistTags(id);
    setDirtyHint(true);
    toast("已写入，点击「保存」生效");
  }

  function removeHostFromTextarea(ta) {
    if (!ta) return;
    var host = location.hostname;
    ta.value = parseLines(ta.value).filter(function (p) {
      return !hostMatchesPattern(host, p);
    }).join("\n");
    var id = ta.getAttribute("data-mod-blacklist");
    if (id) renderBlacklistTags(id);
    setDirtyHint(true);
    toast("已移除，点击「保存」生效");
  }

  // 底部状态提示：任何控件改动即标记「未保存」，保存 / 重开后复位
  function setDirtyHint(dirty) {
    panelDirty = !!dirty;
    var h = panel && panel.querySelector('[data-role="foot-hint"]');
    if (!h) return;
    h.textContent = dirty ? "● 有未保存的更改（Ctrl/Cmd+S 保存）" : "更改后点击「保存」生效";
    h.classList.toggle("dirty", dirty);
  }

  function openPanel() {
    if (!config) return;
    if (!ensurePanel()) return;
    if (!panel.classList.contains("open")) {
      panelLastFocus = document.activeElement;
    }
    wbApplyUiTheme(); // 自动主题按当前页面背景重新判定
    var themeSel = panel.querySelector('[data-role="theme-select"]');
    if (themeSel) themeSel.value = config.theme || "auto";
    var dbgCb = panel.querySelector('[data-role="debug-toggle"]');
    if (dbgCb) dbgCb.checked = config.debug === true;
    MODULE_DEFS.forEach(function (def) {
      var m = config.modules[def.id] || {};
      if (!Object.prototype.hasOwnProperty.call(panelExpand, def.id)) {
        panelExpand[def.id] = panelModuleApplicable(def) && m.enabled !== false;
      }
      var cb = panel.querySelector('input[data-mod-enable="' + def.id + '"]');
      if (cb) cb.checked = m.enabled !== false;
      var ta = moduleTa(def.id);
      if (ta) {
        ta.value = (m.blacklist || []).join("\n");
        renderBlacklistTags(def.id);
      }
      var pta = modulePathsTa(def.id);
      if (pta) pta.value = (m.excludePaths || []).join("\n");
      var d = def.defaults || {};
      for (var k in d) {
        if (!Object.prototype.hasOwnProperty.call(d, k)) continue;
        var inp = settingControlEl(def.id, k);
        if (!inp) continue;
        var spec = findSettingSpec(def, k);
        var val = (m[k] !== undefined) ? m[k] : d[k];
        applyControlValue(inp, spec, val);
        setFieldError(inp, "");
      }
    });
    var search = panel.querySelector('[data-role="panel-search"]');
    if (search) search.value = panelQuery;
    setPanelFilter(panelFilter);
    setDirtyHint(false);
    refreshSiteStatus();
    panel.classList.add("open");
    if (search) {
      try { search.focus(); } catch (e) { /* ignore */ }
    }
  }

  function closePanel() {
    if (!panel || !panel.classList.contains("open")) return;
    if (panelDirty) {
      var ok = true;
      try {
        ok = window.confirm("有未保存的更改，确定放弃并关闭？");
      } catch (e) { ok = true; }
      if (!ok) return;
    }
    panel.classList.remove("open");
    setDirtyHint(false);
    var prev = panelLastFocus;
    panelLastFocus = null;
    if (prev && prev.focus) {
      try { prev.focus(); } catch (e) { /* ignore */ }
    }
  }

  function refreshSiteStatus() {
    if (!panel) return;
    var active = 0;
    MODULE_DEFS.forEach(function (def) {
      var st = moduleStatusHere(def.id);
      if (st.on) active++;
      var chip = panel.querySelector('[data-mod-chip="' + def.id + '"]');
      if (chip) {
        chip.textContent = st.text;
        chip.className = "wb-chip " + (st.tone || (st.on ? "on" : "off"));
      }
      var sec = panel.querySelector('.wb-mod-list section[data-module="' + def.id + '"]');
      if (sec) sec.classList.toggle("is-disabled", !st.on);
    });
    var summary = panel.querySelector('[data-role="panel-summary"]');
    if (summary) summary.textContent = "本站生效 " + active + " / " + MODULE_DEFS.length;
  }

  function saveFromPanel() {
    if (!config) return;
    var fixed = 0; // 被修正的项数（越界夹取 / 非法输入回退）
    var themeSel = panel.querySelector('[data-role="theme-select"]');
    var themeVal = themeSel ? themeSel.value : "auto";
    config.theme = (themeVal === "light" || themeVal === "dark" || themeVal === "auto")
      ? themeVal : "auto";
    var dbgCb = panel.querySelector('[data-role="debug-toggle"]');
    config.debug = !!(dbgCb && dbgCb.checked);
    MODULE_DEFS.forEach(function (def) {
      var m = config.modules[def.id] || (config.modules[def.id] = {});
      var cb = panel.querySelector('input[data-mod-enable="' + def.id + '"]');
      m.enabled = !cb || cb.checked;
      if (!def.hosts) {
        var ta = moduleTa(def.id);
        m.blacklist = ta ? parseLines(ta.value) : (m.blacklist || []);
        renderBlacklistTags(def.id);
      } else {
        var pta = modulePathsTa(def.id);
        m.excludePaths = sanitizePaths(pta
          ? String(pta.value || "").split(/\n+/)
          : (m.excludePaths || []));
      }
      var d = def.defaults || {};
      for (var k in d) {
        if (!Object.prototype.hasOwnProperty.call(d, k)) continue;
        var inp = settingControlEl(def.id, k);
        if (!inp) continue;
        var spec = findSettingSpec(def, k);
        var type = (spec && spec.type) || "number";
        var fallback = (m[k] !== undefined) ? m[k] : d[k];
        var raw;
        if (type === "boolean") raw = !!inp.checked;
        else if (type === "list") raw = parseTextLines(inp.value);
        else raw = inp.value;
        var norm = normalizeSettingValue(spec, raw, fallback);
        m[k] = norm.value;
        applyControlValue(inp, spec, norm.value); // 非法/越界回填真实生效值
        if (norm.fixed) {
          fixed++;
          var rawText = String(raw === undefined || raw === null ? "" : raw).trim();
          var badNumber = type === "number" && (rawText === "" || !isFinite(Number(rawText)));
          setFieldError(inp, badNumber
            ? "输入无效，已回退为 " + norm.value
            : "已按允许范围修正为 " + norm.value);
        } else {
          setFieldError(inp, "");
        }
      }
    });
    var persisted = saveConfig();
    setDirtyHint(!persisted);
    wbApplyUiTheme(); // 主题可能刚改：立即应用到已打开的界面
    syncModuleLifecycle(); // 新启用的模块开始激活，已关闭的模块撤销任务 / 监听 / 样式
    MODULE_DEFS.forEach(function (def) {
      if (!isModuleActive(def.id)) return;
      if (def.refresh) wbSafeRun("panel", def.refresh);
    });
    refreshSiteStatus();
    wbDebug("ui", persisted ? "设置已保存" : "设置写入失败", {
      fixed: fixed, theme: config.theme, debug: config.debug
    });
    if (!persisted) toast("设置已应用，但写入存储失败，刷新后可能丢失");
    else toast(fixed ? "已按允许范围修正 " + fixed + " 项设置" : "设置已保存");
  }
  /* ==========================================================
   * 十六（续）、设置面板 · 配置管理
   * 导出 / 导入 / 恢复默认与完整配置替换逻辑，和面板渲染拆分维护
   * ========================================================== */
  // 应用一份新的完整配置（导入 / 恢复默认共用）：归一化 → 写回存储 → 主题 / 模块生命周期刷新
  function applyReplacedConfig(next, okMsg) {
    config = normalizeConfig(next);
    var persisted = saveConfig();
    wbApplyUiTheme();
    syncModuleLifecycle();
    MODULE_DEFS.forEach(function (def) {
      if (!isModuleActive(def.id)) return;
      if (def.refresh) wbSafeRun("panel", def.refresh);
    });
    panelExpand = Object.create(null);
    openPanel();
    if (!persisted) setDirtyHint(true);
    toast(persisted ? okMsg : "配置已应用，但写入存储失败，刷新后可能丢失");
  }

  function exportConfigFile() {
    if (!config) return;
    try {
      var text = JSON.stringify(config, null, 2);
      var blob = new Blob([text], { type: "application/json" });
      var url = URL.createObjectURL(blob);
      var a = document.createElement("a");
      a.href = url;
      a.download = "web-customizer-config.json";
      a.style.display = "none";
      document.body.appendChild(a);
      a.click();
      setTimeout(function () {
        if (a.parentNode) a.parentNode.removeChild(a);
        URL.revokeObjectURL(url);
      }, 0);
      toast("配置已导出");
    } catch (e) {
      wbReportError("panel", e);
      toast("导出失败，请检查浏览器下载权限");
    }
  }

  var WB_IMPORT_MAX_BYTES = 1024 * 1024; // 配置文件上限 1 MB，避免误选大文件卡死面板

  function validateImportedConfig(parsed) {
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return "不是有效的配置 JSON";
    }
    if (parsed.modules !== undefined && (
      !parsed.modules || typeof parsed.modules !== "object" || Array.isArray(parsed.modules))) {
      return "modules 字段应为对象";
    }
    if (parsed.schema !== undefined && (
      typeof parsed.schema !== "number" || !isFinite(parsed.schema) || parsed.schema < 0)) {
      return "schema 字段应为非负数字";
    }
    return "";
  }

  function importConfigFile(input) {
    var file = input && input.files && input.files[0];
    if (!file) return;
    if (file.size > WB_IMPORT_MAX_BYTES) {
      input.value = "";
      toast("导入失败：配置文件超过 1 MB 上限");
      return;
    }
    var doImport = true;
    try {
      doImport = window.confirm("导入配置会覆盖当前全部设置，确定继续？");
    } catch (e) { doImport = true; }
    if (!doImport) { input.value = ""; return; }
    var reader = new FileReader();
    reader.onload = function () {
      var parsed = null;
      try { parsed = JSON.parse(String(reader.result || "")); } catch (e) { parsed = null; }
      var err = validateImportedConfig(parsed);
      if (err) {
        input.value = "";
        toast("导入失败：" + err);
        return;
      }
      input.value = "";
      applyReplacedConfig(parsed, "配置已导入并生效");
    };
    reader.onerror = function () { input.value = ""; toast("导入失败：文件读取错误"); };
    reader.readAsText(file);
  }

  function resetConfigDefaults() {
    var ok = true;
    try {
      ok = window.confirm("确定恢复默认设置？将清空所有模块黑名单与自定义设置。");
    } catch (e) { ok = true; }
    if (!ok) return;
    applyReplacedConfig({}, "已恢复默认设置");
  }
  /* ==========================================================
   * 十七、初始化
   * ========================================================== */
  // 站点动态切换深浅色（class / data-theme / style 变化）时同步自动主题；
  // 手动 light / dark 不受影响，rAF 合并避免页面批量改属性时重复计算。
  function wbWatchPageTheme() {
    if (typeof MutationObserver !== "function" || !document.documentElement) return;
    var scheduleTheme = wbRafThrottle(function () {
      if (config && config.theme === "auto") wbApplyUiTheme();
    });
    var observer = new MutationObserver(function () {
      if (!config || config.theme !== "auto") return;
      scheduleTheme();
    });
    var opts = {
      attributes: true,
      attributeFilter: ["class", "style", "data-theme", "data-color-scheme", "data-color-mode", "data-mode"]
    };
    try {
      observer.observe(document.documentElement, opts);
      if (document.body) observer.observe(document.body, opts);
    } catch (e) { /* ignore */ }
  }

  function init() {
    // 同一页面已有其它「网页助手」变体在运行时整体让位。检查必须放在真正初始化
    // 时而不是脚本求值时：所有变体都声明 @run-at document-start，此时宿主尚未创建，
    // 只在求值阶段检查会让先/后加载的两个变体同时通过并重复挂载模块与菜单。
    if (document.getElementById(HOST_ID)) return;
    var ver = "?";
    try {
      ver = (typeof GM_info === "object" && GM_info && GM_info.script) ? GM_info.script.version : "?";
      console.log("[网页助手] v" + ver + " 已加载");
    } catch (e) { /* 无 GM_info 时忽略 */ }
    config = loadConfig();
    try {
      if (typeof unsafeWindow !== "undefined" && unsafeWindow) {
        unsafeWindow.__wbDiag = function () { return wbCollectDiagnostic(); };
      }
    } catch (e) { /* ignore */ }
    ensureShadowRoot();
    if (!shadow) return;
    mountAll();
    // 菜单在确认取得宿主所有权后注册，避免互斥失败的变体仍留下菜单项
    WB_MENU_ITEMS.forEach(function (item) { GM_registerMenuCommand(item.label, item.run); });
    GM_registerMenuCommand("⚙️ 设置 / 管理黑名单", function () { openPanel(); });

    // 系统配色变化时重算自动主题（手动 light / dark 不受影响）
    try {
      if (window.matchMedia) {
        var darkMq = window.matchMedia("(prefers-color-scheme: dark)");
        if (darkMq.addEventListener) {
          darkMq.addEventListener("change", function () {
            wbResetPageDarkCache();
            wbApplyUiTheme();
          });
        } else if (darkMq.addListener) {
          darkMq.addListener(function () {
            wbResetPageDarkCache();
            wbApplyUiTheme();
          });
        }
      }
    } catch (e) { /* ignore */ }
    wbWatchPageTheme();

    // 只保留声明了对应钩子的模块，且只在模块处于激活状态时派发
    var scrollHooks = MODULE_DEFS.filter(function (def) { return typeof def.onScroll === "function"; });
    var resizeHooks = MODULE_DEFS.filter(function (def) { return typeof def.onResize === "function"; });
    // UI 自愈（宿主被页面脚本破坏后重建）放在滚动帧回调里，每帧最多检查一次，
    // 不依赖回到顶部模块是否启用
    var uiCheckRaf = 0;
    function scheduleUiCheck() {
      if (uiCheckRaf) return;
      uiCheckRaf = requestAnimationFrame(function () {
        uiCheckRaf = 0;
        wbSafeRun("ui", ensureUI);
      });
    }
    window.addEventListener("scroll", function () {
      scrollSeq++;
      lastScrollAt = Date.now();
      scheduleUiCheck();
      for (var i = 0; i < scrollHooks.length; i++) {
        var def = scrollHooks[i];
        if (!isModuleActive(def.id)) continue;
        wbSafeRun("scroll:" + def.id, def.onScroll);
      }
    }, { passive: true });
    window.addEventListener("resize", function () {
      for (var i = 0; i < resizeHooks.length; i++) {
        var def = resizeHooks[i];
        if (!isModuleActive(def.id)) continue;
        wbSafeRun("resize:" + def.id, def.onResize);
      }
    });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && panel && panel.classList.contains("open")) closePanel();
    });
    wbDebug("init", "初始化完成", { version: ver, host: location.hostname });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }

  /* ==========================================================
   * 扩展点：如何添加新的功能模块（模块间互不干扰）
   * ----------------------------------------------------------
   * defineModule({
   *   id: "yourFeature",             // 模块唯一 ID（配置命名空间）
   *   label: "功能名称",              // 面板显示名
   *   icon: "🔧",                    // 面板显示图标
   *   defaults: { yourSetting: 1 },  // 模块专属默认配置（自动隔离存储与迁移）
   *   hosts: ["example.com"],        // 可选：作用域名白名单（含子域名）。声明后模块
   *                                  // 仅在命中域名的站点生效，面板不再生成模块黑名单
   *   migrate: function (m, ctx) {   // 可选：模块专属旧配置迁移，在默认值归一前调用；
   *     if (ctx.upgrading && m.foo === 800) m.foo = 900; // 返回迁移后的模块配置即可。
   *     return m;                    // ctx: { schema, upgrading, legacy, legacyModules,
   *   },                             //        legacyGlobalBlacklist, hostsHit(patterns) }
   *   mount: function (shadowRoot) { /* 只构建模块 UI（不启后台任务） *\/ },
   *   activate: function () {        // 模块在当前站点生效时调用：启动任务/监听并应用状态
   *     var offTask = everyTask(fn, 2000);
   *     var offMutation = onBodyMutation(fn, function (records) {
   *       return mutationRelevant(records, {           // 可选：跳过无关 DOM 更新
   *         ignoreTargetSel: ".noise-area",             // 变更发生在其内部时忽略
   *         ignoreNodeSel: "script,style,.card"         // 增删这些节点时忽略
   *       });
   *     });
   *     return function () { offTask(); offMutation(); /* 撤销样式与标记 *\/ };
   *   },
   *   deactivate: function () {},    // 可选：停用时的额外收尾（清理函数之后调用）
   *   refresh: function () { /* 配置变化后刷新已激活模块 *\/ },
   *   onScroll: function () {},      // 可选：仅模块激活时派发
   *   onResize: function () {},      // 可选：仅模块激活时派发
   *   settings: [                    // 可选：设置项，面板统一渲染 + 校验
   *     { key: "yourSetting", label: "数值项：", min: 0, max: 100, step: 1 }, // number（默认）
   *     { key: "yourFlag", label: "开关项", type: "boolean" },                // true / false
   *     { key: "yourMode", label: "下拉项：", type: "select",                 // 枚举选项
   *       options: [{ value: "a", label: "选项 A" }, { value: "b", label: "选项 B" }] }
   *   ],
   *   actions: [                     // 可选：面板底部按钮，点一下执行模块自己的逻辑
   *     { id: "reset", label: "重置位置", run: function () {} }
   *   ],
   *   renderSettings: function (box) { /* 面板里追加自定义控件 *\/ }
   * });
   *
   * 模块内判定是否生效：isModuleEnabledHere("yourFeature")
   *   = 模块开关开启 && 非本机地址 && （未声明 hosts 或命中 hosts）&& 不在本模块黑名单
   * 面板的「启用开关 + 模块黑名单（仅全站模块） + 设置项 + 模块动作按钮」区块会
   * 自动生成，无需修改面板代码。生命周期由框架按 isModuleEnabledHere 自动对齐：
   * 模块生效 → activate，关闭/拉黑/UI 重建 → 执行其返回的清理函数与 deactivate。
   * 周期任务用 everyTask(fn, ms) 注册（共享一个定时器，返回注销函数；无任务时停表），
   * 感知 DOM 变化用 onBodyMutation(fn, filter)（共享一个观察器，返回注销函数；无订阅
   * 时断开）。filter 可选，传入 mutationRelevant(records, opts) 的返回值即可跳过无关
   * 变更（纯文本 / 脚本样式 / 忽略区域内），避免它们触发模块的防抖调度。
   * 调试输出统一用 wbDebug(tag, msg, data)：仅在面板开启「调试日志」（config.debug）时
   * 输出到 console.debug，默认静默。
   * ========================================================== */
})();
