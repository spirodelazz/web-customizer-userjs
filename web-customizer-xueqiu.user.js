// ==UserScript==
// @name         网页助手 · 雪球
// @namespace    https://github.com/spirodelazz/web-customizer-userjs#xueqiu
// @version      2.59.0
// @description  网页助手雪球专版：隐藏右侧栏并拉宽正文（首页 / 帖子 / 用户主页 / 个股与指数页，可调中间栏与正文最大宽度）、精简左侧导航（隐藏行情 / 基金 / 私募 / 我的资产 / 创作者中心）、防页面自动跳顶。
// @author       spirodelazz
// @homepageURL  https://github.com/spirodelazz/web-customizer-userjs
// @supportURL   https://github.com/spirodelazz/web-customizer-userjs/issues
// @source       https://github.com/spirodelazz/web-customizer-userjs/
// @downloadURL  https://raw.githubusercontent.com/spirodelazz/web-customizer-userjs/main/web-customizer-xueqiu.user.js
// @updateURL    https://raw.githubusercontent.com/spirodelazz/web-customizer-userjs/main/web-customizer-xueqiu.user.js
// @match        *://*.xueqiu.com/*
// @run-at       document-start
// @noframes
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_registerMenuCommand
// @license      MIT
// ==/UserScript==

(function () {
  "use strict";
  var WB_TARGET_ID = "xueqiu";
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
   * 雪球优化分片共享选择器（xueqiu-wide.js / xueqiu-nav.js 共用）
   * ----------------------------------------------------------
   * 两个模块从雪球同一份页面布局 / 内容区域取景：侧栏隐藏、几何扫描与 DOM
   * 变更过滤使用同一组忽略区域。抽到独立分片存放，雪球目标必须在两个模块
   * 之前拼接，不再依赖 xueqiu-wide.js 与 xueqiu-nav.js 的声明顺序。
   * ========================================================== */
  // 这些容器内部一律不改写：弹窗、抽屉、浮层里也可能出现「左文右图」两列，
  // 按几何特征会被误判成主栏 + 侧栏，隐藏掉的其实是真实内容。
  // 注意不能按 class 含 "article" 来拦——雪球帖子详情页的页面级布局容器
  // 本身就叫 article_out_container（article__page > article_out_container >
  // 主内容列 + home__col--rt），按类名拦会把整个详情页的规则一起废掉。
  // 正文内部的卡片靠另外两道闸挡住：容器宽度必须 ≥900px，且只扫 body 往下 5 层。
  var XQ_DENY_SEL = 'article,[role="dialog"],[aria-modal="true"],' +
    '[class*="modal"],[class*="Modal"],[class*="drawer"],[class*="Drawer"],' +
    '[class*="popup"],[class*="Popup"]';

  // DOM 变更过滤：这些区域里的 childList 变化只是内容刷新（信息流卡片、
  // 正文、弹窗等），不会改变「主栏 + 侧栏」布局结构，也不是左侧导航入口；
  // 雪球优化与雪球精简导航共用。
  var XQ_MUTATION_IGNORE_SEL = XQ_DENY_SEL + ',' +
    '[data-wb-xq-side],[data-wb-xq-main],[class*="home__col--lf"],' +
    '[class*="home__col--rt"],[class*="stock__main"],[class*="stock__side"],' +
    '[class*="user__col--middle"],[class*="user__col--right"],' +
    '[class*="user__col--rt"],[class*="profiles__side"],' +
    '[class*="profiles__main__container"] > div:not([class*="profiles__side"])';
  var XQ_MUTATION_IGNORE_NODE_SEL = "script,style,link,template";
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
  /* ==========================================================
   * 十二、模块：雪球优化（配置命名空间 modules.xueqiuWide）
   * 隐藏右侧栏并拉宽正文 + 精简左侧导航 + 防页面自动跳顶
   * （三者是同一套雪球站点优化能力，统一随 xueqiuWide 开关激活 / 还原）
   * ----------------------------------------------------------
   * 两层策略：
   * 1) 精确选择器：首页/时间线页两栏为 AnonymousHome_container_2te 容器，
   *    左主栏 home__col--lf_XXX + 右侧栏 home__col--rt_XXX（hash 后缀随构建
   *    变化，故用 [class*=] 包含匹配）；隐藏右栏并把主栏拉宽。
   *    类名规则只在 data-wb-xq-scope 容器内生效——容器须先通过 xqScopeOk
   *    校验（页面级布局层、足够宽、不在正文/弹窗内部），避免同一组件类被
   *    复用到弹窗、卡片里时被整块隐藏。
   * 2) 通用兜底：其余页面（个股页等）运行时按几何特征识别「主栏 + 右侧窄列」，
   *    只在 body 往下 5 层内的布局层扫描，跳过 article / 弹窗内部与 fixed 浮层。
   * 定时器 + MutationObserver 双驱动：雪球是 SPA，路由切换/动态渲染后自动
   * 重新识别；变更订阅按内容区域过滤，信息流 / 正文 / 弹窗内的刷新不触发调度。
   * 模块关闭时标记与样式表一并撤下，页面还原为原状。
   * ========================================================== */
  var XQ_STYLE_ID = "wb-xq-wide-style";
  var XQ_DYN_ID = "wb-xq-wide-dyn";

  var xqWideCssDone = false;
  var xqWideFrame = wbRafThrottle(function () {
    wbSafeRun("xueqiuWide", applyXqWide);
  });
  var xqWideDebounced = wbDebounce(function () {
    xqWideFrame();
  }, 500);
  var xqCheckAt = 0;         // 上次复检时间（便宜，独立节流）
  var xqScanAt = 0;          // 上次全量扫描时间（贵，按是否命中降频）
  var xqScanHit = false;     // 上次扫描是否命中（未命中则降频，避免持续整页读布局）
  var xqDisplayDirty = true; // 需要重新判定主栏 display（窗口缩放 / 路由切换后）
  var xqDynStyle = null;
  var xqHomeEl = null;       // 登录版首页外壳缓存（稳定页看门狗直接判活）
  var xqGeoUsed = false;     // 当前页是否启用过几何兜底（未启用时无需周期复检）
  var xqWatchdogRoute = "";  // 上次看门狗观察到的路径，用于发现无变更信号的 SPA 换页
  // 最近一次确认的作用域容器。站点重渲染会把布局容器整个换掉，标记随之消失、
  // 类名规则瞬间失效（右栏闪一下）。用 isConnected 是 O(1) 判断，比重新查询便宜
  var xqScopeEl = null;

  // 雪球优化与雪球精简导航共用的忽略区域 / 变更过滤选择器在 xueqiu-common.js。

  // 几何兜底：布局层扫描 / 配对 / 标记复检 / 清理统一交给共享模块。
  // 雪球精确类名页（home__col-- / stock__）布局容器命中精确规则，不再做配对扫描
  var xqGeo = wbLayoutGeometry({
    sideAttr: "data-wb-xq-side",
    mainAttr: "data-wb-xq-main",
    doneAttr: "data-wb-xq-done",
    denySel: XQ_DENY_SEL,
    // 候选主栏里包含站点左侧导航（user__col--left / user__col--lf）时是整页外壳，
    // 不能当正文主栏套 max-width + margin:auto（否则整页收窄居中向右偏移）
    mainRejectSel: '[class*="user__col--left"],[class*="user__col--lf"]',
    scanDepth: 5,
    maxChildren: 40,
    tag: "xueqiuWide",
    skipPair: function (el) {
      var cls = String(el.className || "");
      return cls.indexOf("home__col--") >= 0 || cls.indexOf("stock__") >= 0;
    }
  });

  function ensureXqWideCss() {
    if (!document.head) return;
    // 样式表被站点/我们自己移除过就要重建，不能只看一次性标志
    if (xqWideCssDone && document.getElementById(XQ_STYLE_ID)) return;
    xqWideCssDone = true;
    var old = document.getElementById(XQ_STYLE_ID);
    if (old && old.parentNode) old.parentNode.removeChild(old);
    var style = document.createElement("style");
    style.id = XQ_STYLE_ID;
    style.textContent = [
      /* 匿名首页/时间线页：右栏 home__col--rt 隐藏，主栏 home__col--lf 拉宽；
         登录版首页是另一套 CSS Module——user__col--left（左下导航）+ user__col--middle
         （信息流）+ user__col--right（热门话题/热股榜），右栏要单独隐藏。
         规则一律挂在 data-wb-xq-scope 容器下：只有被 xqFindScope 确认是页面级
         布局层的容器才会得到该标记，同一套类名出现在弹窗/卡片里时不再被命中 */
      '[data-wb-xq-scope] [class*="home__col--rt"]{display:none!important;}',
      '[data-wb-xq-scope] [class*="user__col--right"]{display:none!important;}',
      '[data-wb-xq-scope] [class*="user__col--rt"]{display:none!important;}',
      /* 用户主页是第三套命名（profiles__*）：容器 .profiles__main__container（960 宽）
         里放主内容列 + .profiles__side（280 固定宽）。这页一个 col-- 类名都没有，
         上面的规则全落空，此前只靠几何兜底撑着，一旦兜底标记被撤销右栏就会闪出来 */
      '[data-wb-xq-scope] [class*="profiles__side"]{display:none!important;}',
      /* 个股 / 指数页（/S/*）是第四套命名：.container-lg.clearfix 里依次是
         左侧导航（约 190px，浮动）+ .stock__main（640，浮动）+ .stock__side（280，浮动）。
         这一页没有任何 col-- 类名，只能靠几何兜底，而兜底要求「从 body 往下每层
         ≥900px」——窗口窄于 900 时第一个节点就被刷掉，整页识别不到 */
      '[data-wb-xq-scope] [class*="stock__side"]{display:none!important;}',
      /* 主栏左侧压着浮动的导航，直接 float:none + width:auto 会让正文滑到导航底下。
         用 flow-root 建立 BFC：BFC 盒子不与浮动重叠，自动收窄成「导航右侧的剩余宽度」，
         同时不必写死导航宽度 */
      '[data-wb-xq-scope] [class*="stock__main"]' +
      '{width:auto!important;float:none!important;display:flow-root!important;}',
      '[data-wb-xq-scope] [class*="home__col--lf"]{width:auto!important;max-width:none!important;' +
      'flex:1 1 auto!important;float:none!important;}',
      /* 用户主页主内容列：侧栏被 CSS 隐藏后几何兜底测不到它（display:none 的列宽为 0），
         拉宽只能由 CSS 负责。只作用于容器的直接子元素，排除侧栏自身。
         max-width 与居中不在这里写死，由 wb-xq-wide-dyn 按「正文最大宽度」设置生成 */
      '[data-wb-xq-scope][class*="profiles__main__container"] > div:not([class*="profiles__side"])' +
      '{width:auto!important;flex:1 1 auto!important;float:none!important;}',
      /* 登录版首页：中间内容栏宽度可调（动态样式见 wb-xq-wide-dyn），默认拉满。
         外层容器 user__container 带 margin-right:-150px（外层按「占用 1000px」居中），
         1150px 的实际内容因此在容器中右偏 75px；隐藏右栏后不再需要这段负边距补偿，
         左右 auto 让容器真正居中。作用域偶尔会落在容器内部的包装层上（最近的大祖先
         不是 user__container），故同时匹配「包含作用域元素」的 user__container */
      '[data-wb-xq-scope][class*="user__container"],[data-wb-xq-home]' +
      '{margin-left:auto!important;margin-right:auto!important;}',
      /* 拆成独立一条：不支持 :has 的浏览器只会丢弃这条，不影响上一条 */
      '[class*="user__container"]:has([data-wb-xq-scope])' +
      '{margin-left:auto!important;margin-right:auto!important;}',
      '[data-wb-xq-scope] [class*="user__col--middle"] > div{max-width:none!important;}',
      '.seekball-container{display:none!important;}',
      /* 兜底标记：flex:1 拉宽 flex 主栏；grid-column 让 grid 主栏跨全行；
         float:none + width:auto 兼容 float/block 布局；互不冲突 */
      "[data-wb-xq-side]{display:none!important;}",
      "[data-wb-xq-main]{flex:1 1 auto!important;grid-column:1/-1!important;" +
      "width:auto!important;float:none!important;}",
      /* 原主栏是浮动列时，float:none 会丢失 BFC，内部 clearfix 的 clear:both
         会连外层更高的浮动（如个股页左侧 1380px 导航）一起清除，
         把行情区/图表整块推到导航下方（正文上方出现大片空白）→ 用 flow-root 重建 BFC 隔离 */
      '[data-wb-xq-main="block"]{display:flow-root!important;}'
    ].join("\n");
    document.head.appendChild(style);
  }

  // 撤掉本模块注入的两张样式表（模块关闭 / 黑名单生效时调用）
  function xqRemoveWideCss() {
    var ids = [XQ_STYLE_ID, XQ_DYN_ID];
    for (var i = 0; i < ids.length; i++) {
      var s = document.getElementById(ids[i]);
      if (s && s.parentNode) s.parentNode.removeChild(s);
    }
    xqDynStyle = null;
    xqWideCssDone = false; // 允许重新启用时再次注入
  }

  /* ---------------- 精确选择器的容器限定 ---------------- */
  var XQ_SCOPE_SEL = '[class*="home__col--rt"],[class*="user__col--middle"],' +
    '[class*="user__col--right"],[class*="user__col--rt"],[class*="profiles__side"],' +
    '[class*="stock__side"]';
  var XQ_SCOPE_UP = 4;   // 从列往上最多找 4 层容器

  // 找出这个列所属的「页面级布局层」：向上找最近一个宽度/高度都够大的祖先。
  // 不能只看 parentElement——右栏外面常还套一层（container > aside > col，
  // aside 只有 300px 宽），只看直接父级会判定失败、规则永不生效。
  // 命中后规则只在该容器子树内生效，弹窗/卡片里复用的同类名不受影响。
  function xqFindScope(col) {
    if (!col || !col.parentElement) return null;
    if (col.closest && col.closest(XQ_DENY_SEL)) return null;
    var cr = col.getBoundingClientRect();
    if (cr.width < 1 && cr.height < 1) return null; // 列本身不可见，没必要改
    var n = col.parentElement;
    var fallback = null;
    for (var i = 0; i < XQ_SCOPE_UP; i++) {
      if (!n || n === document.body || n === document.documentElement) return fallback;
      if (n.closest && n.closest(XQ_DENY_SEL)) return null;
      var r = n.getBoundingClientRect();
      if (r.width >= 900 && r.height >= 200) {
        // 登录版外壳 user__container 是带负右外边距的页面级容器：列与它之间若还
        // 夹着包装层，优先把作用域挂到 user__container，类名规则才能命中它
        var cls = String(n.className || "");
        if (cls.indexOf("user__container") >= 0) return n;
        if (!fallback) fallback = n;
      }
      n = n.parentElement;
    }
    return fallback;
  }

  // 已缓存的作用域是否仍可用：节点在线、标记还在、内部仍有可识别的列。
  // 稳定页面下这几个判断都不做整页查询，供看门狗替代周期完整 apply。
  function xqScopeValid() {
    var el = xqScopeEl;
    if (!el || !el.isConnected || el.getAttribute("data-wb-xq-scope") !== "1") return false;
    try {
      return !!(el.matches(XQ_SCOPE_SEL) || el.querySelector(XQ_SCOPE_SEL));
    } catch (e) {
      return false;
    }
  }

  function xqEnsureScope() {
    if (xqScopeValid()) return;
    var cols = document.querySelectorAll(XQ_SCOPE_SEL);
    for (var i = 0; i < cols.length; i++) {
      var holder = cols[i].closest ? cols[i].closest("[data-wb-xq-scope]") : null;
      if (holder) {
        xqScopeEl = holder;
        // 旧作用域可能挂在内部包装层上：补挂到外层 user__container，避免负外边距漏修
        var shell = holder.parentElement;
        for (var up = 0; shell && up < XQ_SCOPE_UP; up++, shell = shell.parentElement) {
          if (shell === document.body || shell === document.documentElement) break;
          if (String(shell.className || "").indexOf("user__container") >= 0) {
            if (!shell.hasAttribute("data-wb-xq-scope")) {
              shell.setAttribute("data-wb-xq-scope", "1");
            }
            xqScopeEl = shell;
            break;
          }
        }
        continue;
      }
      var scope = xqFindScope(cols[i]);
      if (scope) {
        scope.setAttribute("data-wb-xq-scope", "1");
        xqScopeEl = scope;
      }
    }
  }

  // 登录版首页外壳：站点给 user__container 设了 margin-right:-150px（1150px 容器
  // 按「占用 1000px」居中，实际整体右偏 75px 且可横向滑动）。作用域/几何标记都
  // 可能偶尔挂不到它身上，这里直接按结构识别并打标，保证负外边距始终被抵消
  function xqEnsureHomeShell() {
    if (xqHomeEl && xqHomeEl.isConnected &&
        xqHomeEl.getAttribute("data-wb-xq-home") === "1") return;
    if (xqHomeEl && !xqHomeEl.isConnected) xqHomeEl = null;
    var shells = document.querySelectorAll('[class*="user__container"]');
    for (var i = 0; i < shells.length; i++) {
      var el = shells[i];
      if (el.hasAttribute("data-wb-xq-home")) {
        xqHomeEl = el;
        continue;
      }
      if (el.querySelector('[class*="user__col--middle"],[class*="user__col--lf"],' +
          '[class*="home__col--rt"],[class*="user__col--right"]')) {
        el.setAttribute("data-wb-xq-home", "1");
        xqHomeEl = el;
      }
    }
  }

  // 清除全部标记（模块关闭/黑名单生效时还原原状）
  function xqMarkCleanup() {
    xqGeo.clearAll();
    var scopes = document.querySelectorAll("[data-wb-xq-scope]");
    for (var i = 0; i < scopes.length; i++) scopes[i].removeAttribute("data-wb-xq-scope");
    var homes = document.querySelectorAll("[data-wb-xq-home]");
    for (var j = 0; j < homes.length; j++) homes[j].removeAttribute("data-wb-xq-home");
    xqScopeEl = null;
    xqHomeEl = null;
    xqGeoUsed = false;
  }

  // 中间栏宽度 + 正文最大宽度：都在这里生成，改一次样式表会触发整页重算，
  // 所以内容没变就不重写 textContent（信息流页在滚动/触底加载时会被无谓重排）。
  //
  // 为什么需要「最大宽度」：隐藏右栏后主栏若跟着容器无上限撑开，容器本身是流式
  // 宽度（占满视口）时正文会一直顶到屏幕两侧——行长过长、阅读难受。这里给主栏
  // 一个版心宽度并水平居中，多出来的空间留白，而不是把字排满整屏。
  var XQ_MAX_WIDTH_DEFAULT = 1000;   // ≈ 雪球自身版心宽度，隐藏侧栏后比原 680 宽但不变形
  var XQ_MIDDLE_MIN = 300;           // 中间栏宽度低于此值等同「拉满」（面板标签已写明）
  var XQ_CAP_MIN = 400;              // 正文最大宽度低于此值等同「不限」
  // 被我们拉宽的主栏：几何兜底标记的、用户主页 / 个股页按类名放开的，
  // 以及精确类名页（匿名首页 / 帖子详情 / 登录版首页）的主内容列。
  var XQ_MAIN_SEL = '[data-wb-xq-main],' +
    '[data-wb-xq-scope][class*="profiles__main__container"] > div:not([class*="profiles__side"]),' +
    '[data-wb-xq-scope] [class*="stock__main"],' +
    '[data-wb-xq-scope] [class*="home__col--lf"],' +
    '[data-wb-xq-scope] [class*="article__main"]';
  // 帖子正文与信息流正文：仅在用户主动设置字号 / 行高时输出规则
  var XQ_READER_SEL = '[data-wb-xq-scope] [class*="timeline__item__content"],' +
    '[data-wb-xq-scope] [class*="timeline__item__forward__content"],' +
    '[data-wb-xq-scope] .content--detail,' +
    '[data-wb-xq-scope] [class*="article__main"] [class*="article__bd"],' +
    '[data-wb-xq-scope] [class*="article__main"] [class*="article__content"]';

  // 当前页生效的版心宽度：按页面类型优先取覆盖值，未设置（0 / <400）则跟随全局
  function xqResolveCap(m) {
    var cap = parseFloat(m.maxWidth);
    if (isNaN(cap)) cap = XQ_MAX_WIDTH_DEFAULT;
    var kind = xqPageKind(location.pathname);
    var key = kind === "post" ? "postWidth"
      : kind === "profile" ? "profileWidth"
      : kind === "stock" ? "stockWidth" : "";
    if (key) {
      var ov = parseFloat(m[key]);
      if (!isNaN(ov) && ov > XQ_CAP_MIN) return ov;
    }
    return cap;
  }

  function updateXqDynCss() {
    if (!document.head) return;
    var m = (config && config.modules.xueqiuWide) || {};
    var w = parseFloat(m.middleWidth);
    var cap = xqResolveCap(m);
    var sel = '[data-wb-xq-scope] [class*="user__col--middle"]';
    var mid = (w > XQ_MIDDLE_MIN)
      ? sel + '{width:' + w + 'px!important;max-width:none!important;flex:0 0 auto!important;float:none!important;}'
      : sel + '{width:auto!important;max-width:none!important;flex:1 1 auto!important;float:none!important;}';
    // cap <= 0 视为不限制（拉满），保留原行为
    var capCss = (cap > XQ_CAP_MIN)
      ? XQ_MAIN_SEL + '{max-width:' + cap + 'px!important;' +
        'margin-left:auto!important;margin-right:auto!important;}'
      : XQ_MAIN_SEL + '{max-width:none!important;}';
    // 登录版首页中间栏单独限宽：站点用 margin-left:180px 避让左侧固定导航，
    // 不能和普通主栏一样加 auto 外边距（否则正文会滑到导航底下）
    var midCap = (cap > XQ_CAP_MIN)
      ? sel + '{max-width:' + cap + 'px!important;}' : '';
    var extra = [];
    var readerFont = parseFloat(m.readerFontSize);
    var readerLine = parseFloat(m.readerLineHeight);
    if (readerFont > 0) {
      extra.push(XQ_READER_SEL + '{font-size:' + readerFont + 'px!important;}');
    }
    if (readerLine > 0) {
      extra.push(XQ_READER_SEL + '{line-height:' + readerLine + '!important;}');
    }
    var css = [mid, midCap, capCss].concat(extra).join("\n");
    if (xqDynStyle && xqDynStyle.__wbCss === css && document.head.contains(xqDynStyle)) {
      // 基样式若被站点移除后重建会排到动态样式后面，同优先级下会盖掉版心规则；
      // 发现顺序反了就搬回基样式之后
      var baseStyle = document.getElementById(XQ_STYLE_ID);
      if (baseStyle && (baseStyle.compareDocumentPosition(xqDynStyle) & 2)) {
        document.head.appendChild(xqDynStyle);
      }
      return;
    }
    if (!xqDynStyle || !document.head.contains(xqDynStyle)) {
      xqDynStyle = document.createElement("style");
      xqDynStyle.id = XQ_DYN_ID;
      document.head.appendChild(xqDynStyle);
    }
    xqDynStyle.textContent = css;
    xqDynStyle.__wbCss = css;
  }

  function applyXqWide() {
    if (!hostIs("xueqiu.com") || !document.body || document.hidden) return;
    if (!isModuleEnabledHere("xueqiuWide")) {
      // 关闭必须真还原：标记连同样式表一起撤下，否则右栏会一直隐藏到刷新页面
      xqMarkCleanup();
      xqRemoveWideCss();
      return;
    }
    ensureXqWideCss();
    xqEnsureScope();
    xqEnsureHomeShell();
    updateXqDynCss();
    // 用户正在滚动时（尤其是触底加载的瞬间）不做布局改写：
    // 此刻页面的滚动位置与虚拟列表正由站点自己的逻辑管理，我们改兄弟列的
    // display / 宽度会引起重排，容易把滚动位置带偏。停手 0.5s 后再补做。
    if (Date.now() - lastScrollAt < 500) return;
    var now = Date.now();
    // 复检很便宜（只有已标记的几个容器），单独 1s 节流：布局被站点翻转后
    // 能尽快撤销标记，不用等全量扫描的 2~4s 窗口
    if (now - xqCheckAt >= 1000 && (xqGeoUsed || xqDisplayDirty)) {
      xqCheckAt = now;
      // 复检放在这里而不是「精确选择器命中就提前 return」之后：
      // 否则 SPA 从启发式页面切到带精确类名的页面时，旧标记永远不会被复检
      xqGeo.revalidate(xqDisplayDirty);
      xqDisplayDirty = false;
    }
    // 精确选择器已经确认了页面级作用域时，不重复整页扫描。类名失效会让
    // xqScopeValid 变 false（看门狗随后补做），SPA 重渲染则由 MutationObserver
    // 触发；把兜底扫描留给真正没有精确规则命中的页面。
    if (xqScopeValid()) return;
    // 需要启发式扫描的页面按上一轮是否命中降到 2s / 4s
    if (now - xqScanAt < (xqScanHit ? 2000 : 4000)) return;
    xqScanAt = now;
    xqScanHit = xqGeo.scan();
    if (xqScanHit) xqGeoUsed = true;
  }

  // 周期看门狗：稳定页面只做 O(1) 判活与一次轻量作用域检查，不再每 3 秒执行
  // 完整 apply（多次 querySelectorAll + getBoundingClientRect）。仅在路由切换、
  // 样式表丢失、作用域失效或几何兜底需要复检时补做完整应用。
  function xqWideWatchdog() {
    if (!document.getElementById(HOST_ID)) return;
    var route = location.pathname + location.search;
    if (route !== xqWatchdogRoute) {
      xqWatchdogRoute = route;
      xqDisplayDirty = true;
      xqCheckAt = 0;
      xqScanAt = 0;
      xqScanHit = false;
      xqGeoUsed = false;
      xqScopeEl = null;
      xqHomeEl = null;
      wbSafeRun("xueqiuWide", applyXqWide);
      return;
    }
    if (!document.getElementById(XQ_STYLE_ID) || !document.getElementById(XQ_DYN_ID)) {
      wbSafeRun("xueqiuWide", applyXqWide);
      return;
    }
    if (!xqScopeValid() || xqGeoUsed) {
      wbSafeRun("xueqiuWide", applyXqWide);
    }
  }

  function cancelXqWideSchedule() {
    xqWideDebounced.cancel();
    xqWideFrame.cancel();
  }

  function scheduleXqWide() {
    xqWideDebounced();
  }

  // 变更相关性：信息流 / 正文 / 弹窗内部的更新不触发重排；作用域容器被换掉时
  // 即使变更落在忽略区域也要放行，交给回调里立刻补标
  function xqWideMutationsRelevant(records) {
    return mutationRelevant(records, {
      ignoreTargetSel: XQ_MUTATION_IGNORE_SEL,
      ignoreNodeSel: XQ_MUTATION_IGNORE_NODE_SEL,
      force: function () { return !!(xqScopeEl && !xqScopeEl.isConnected); }
    });
  }

  // 激活：注册周期任务 / 变更订阅 / 用户交互监听并应用；返回清理函数，
  // 停用时撤销任务监听并撤下全部样式与标记，页面还原
  function activateXqWide() {
    if (!hostIs("xueqiu.com")) return null;
    xqCheckAt = 0;
    xqScanAt = 0;
    xqScanHit = false;
    xqDisplayDirty = true;
    xqScopeEl = null;
    xqHomeEl = null;
    xqGeoUsed = false;
    xqWatchdogRoute = location.pathname + location.search;
    guardLastHref = location.href;
    guardLastY = window.pageYOffset || document.documentElement.scrollTop || 0;
    guardLastH = document.documentElement.scrollHeight || 0;
    guardLastHAt = Date.now();
    cancelGuardRestore();
    document.addEventListener("click", guardMarkUserAct, true);
    document.addEventListener("keydown", guardOnKeydown, true);
    document.addEventListener("wheel", guardOnUserScrollIntent, { passive: true });
    document.addEventListener("touchstart", guardOnUserScrollIntent, { passive: true });
    // 左侧导航精简属于同一模块能力，随模块一起注册周期任务 / 变更订阅
    var offNav = activateXqNav();
    var offResize = observeLayoutResize(function () {
      xqDisplayDirty = true;
      scheduleXqWide();
    });
    var offTask = everyTask(function () {
      if (!document.getElementById(HOST_ID)) return;
      wbSafeRun("xueqiuWide", xqWideWatchdog);
    }, 3000);
    var offMutation = onBodyMutation(function () {
      // 重渲染把布局容器换掉时 data-wb-xq-scope 会跟着消失，类名规则随即失效，
      // 右栏会露出来直到下一轮防抖（500ms）才补回来——这正是「偶尔闪一下」的来源。
      // isConnected 是 O(1)，发现旧容器已脱离文档就当场补标记，不等防抖。
      if (xqScopeEl && !xqScopeEl.isConnected) {
        wbSafeRun("xueqiuWide", function () {
          ensureXqWideCss();
          xqEnsureScope();
        });
      }
      scheduleXqWide();
    }, xqWideMutationsRelevant);
    wbSafeRun("xueqiuWide", applyXqWide);
    return function () {
      if (typeof offNav === "function") offNav();
      offResize();
      offTask();
      offMutation();
      document.removeEventListener("click", guardMarkUserAct, true);
      document.removeEventListener("keydown", guardOnKeydown, true);
      document.removeEventListener("wheel", guardOnUserScrollIntent, { passive: true });
      document.removeEventListener("touchstart", guardOnUserScrollIntent, { passive: true });
      cancelXqWideSchedule();
      cancelGuardRestore();
      wbSafeRun("xueqiuWide", function () {
        xqMarkCleanup();
        xqRemoveWideCss();
      });
    };
  }

  /* ---------------- 防页面自动跳顶（内嵌于雪球模块，随模块开关生效） ----------------
   * 雪球用户主页滚到列表底部会整块重渲染，文档高度瞬间塌陷，浏览器把
   * scrollTop 夹回 0 —— 页面「自己跳回顶部」，全过程没有任何 scrollTo /
   * scrollTop 赋值，油猴侧无法提前拦截，只能事后还原。判定条件（全部满足
   * 才动手）：
   *   1) 一次滚动里位置下坠超过跳顶阈值（默认 1200px）；落到顶部 60px 内，
   *      或长信息流虚拟化导致的非零落点（部分回退）；
   *   2) 文档高度同时塌陷：回到顶部要求「下坠距离的一半」以上，非零落点要求
   *      「下坠距离的 80% 且至少 1200px」——这是区分「站点重渲染」与「用户把
   *      滚动条拖回顶部 / 惯性回弹」的唯一可靠信号：后者位置同样一次归零，
   *      但文档高度不变，不该被抢回来；
   *   3) 不是我们自己（悬浮球/菜单）发起的回顶（guardSelfAt）；
   *   4) 最近静默时间（默认 800ms）内用户没按过 Home / 点过明确的回顶控件；
   *      普通点赞 / 展开等点击不再抑制还原；
   *   5) 地址没变（排除跳转与 SPA 路由切换）；
   *   6) 页面可见。
   * 还原最多重试约 1.2s：站点重渲染期间文档高度可能暂时为 0，一次性
   * scrollTo 会被夹住，必须等内容恢复后再补位；重试期间用户滚轮 / 触摸 / 按键
   * 操作会立刻取消还原，避免和用户抢滚动条。
   * ========================================================== */
  var guardLastY = 0;       // 上一次已知滚动位置
  var guardLastH = 0;       // 上一次已知文档高度（判定是否真的塌陷）
  var guardLastActAt = 0;   // 最近一次用户主动交互（点击 / 按键）时间
  var guardLastHref = "";   // 最近一次已知地址
  var guardBusy = false;    // 正在还原，期间不处理自身产生的滚动
  var guardTripped = 0;     // 命中次数（仅用于首次提示）
  var guardRestoreTimer = null;
  var guardLastHAt = 0;     // 上次采样文档高度的时刻（滚动中限频读取）

  function guardScheduleRestore(fn, ms) {
    if (guardRestoreTimer) clearTimeout(guardRestoreTimer);
    guardRestoreTimer = setTimeout(function () {
      guardRestoreTimer = null;
      fn();
    }, ms);
  }

  function cancelGuardRestore() {
    if (guardRestoreTimer) {
      clearTimeout(guardRestoreTimer);
      guardRestoreTimer = null;
    }
    guardBusy = false;
  }

  function guardRestore(targetY) {
    guardBusy = true;
    var tries = 0;
    var href = location.href;
    (function restore() {
      if (!isModuleEnabledHere("xueqiuWide") || location.href !== href) {
        guardBusy = false;
        return;
      }
      tries++;
      window.scrollTo(0, targetY);
      var y = window.pageYOffset || document.documentElement.scrollTop || 0;
      if (Math.abs(y - targetY) > 8 && tries < 12) { guardScheduleRestore(restore, 100); return; }
      guardScheduleRestore(function () {
        guardBusy = false;
        if (location.href !== href) return;
        guardLastY = window.pageYOffset || document.documentElement.scrollTop || 0;
        guardLastH = document.documentElement.scrollHeight || 0;
        guardLastHAt = Date.now();
      }, 200);
    })();
  }

  // 用户在自己的滚动行为里（滚轮 / 触摸 / 方向键）立刻放弃还原，
  // 否则站点内容还没恢复时，游客侧会连续 1.2s 反复 scrollTo 把用户拽回去
  function guardAbortByUser() {
    if (!guardBusy && !guardRestoreTimer) return;
    cancelGuardRestore();
    guardLastY = window.pageYOffset || document.documentElement.scrollTop || 0;
    guardLastH = document.documentElement.scrollHeight || 0;
    guardLastHAt = Date.now();
    guardLastHref = location.href;
  }

  function guardOnScroll() {
    // 生效判定必须排在读布局之前：scroll 事件在每个站点、每次滚动都会分发到这里，
    // 而 documentElement.scrollHeight 是一次强制布局计算。判定放在后面，等于让
    // 所有网站为雪球模块的一次布局读取买单——无限流页面上会和站点自身渲染抢主线程
    if (!config || document.hidden || !isModuleEnabledHere("xueqiuWide")) return;
    var gm = config.modules.xueqiuWide || {};
    if (gm.jumpGuard === false) return; // 面板开关关闭时不拦截跳顶
    var minJump = (typeof gm.minJump === "number" && isFinite(gm.minJump)) ? gm.minJump : 1200;
    var quietMs = (typeof gm.quietMs === "number" && isFinite(gm.quietMs)) ? gm.quietMs : 800;
    var y = window.pageYOffset || document.documentElement.scrollTop || 0;
    var now = Date.now();
    var prevY = guardLastY, prevH = guardLastH;
    guardLastY = y;
    if (guardBusy) {
      if (now - guardLastHAt >= 250) {
        guardLastH = document.documentElement.scrollHeight || 0;
        guardLastHAt = now;
      }
      return;
    }
    if (location.href !== guardLastHref) {
      guardLastHref = location.href;
      guardLastH = document.documentElement.scrollHeight || 0;
      guardLastHAt = now;
      return;
    }
    // 普通滚动不读 scrollHeight（会触发布局计算），每 250ms 采一次高度作为
    // 基线；只有出现足够大的下坠（疑似被站点夹回顶部）才即时读高度判定塌陷。
    if (prevY - y < minJump) {
      if (now - guardLastHAt >= 250) {
        guardLastH = document.documentElement.scrollHeight || 0;
        guardLastHAt = now;
      }
      return;
    }
    var h = document.documentElement.scrollHeight || 0;
    guardLastH = h;
    guardLastHAt = now;
    // 位置下坠 + 文档高度同步塌陷才认定是站点重渲染（阈值判定在纯函数里，可单测）
    if (!xqJumpShouldRestore(prevY, y, prevH, h, minJump)) return;
    if (Date.now() - guardSelfAt < 2000) return;            // 我们自己的回顶
    if (Date.now() - guardLastActAt < quietMs) return;      // 用户刚按过 Home / 点过回顶控件
    guardTripped++;
    wbDebug("xueqiuWide", "阻止页面自动跳顶", { fromY: prevY, heightDrop: prevH - h });
    guardRestore(prevY);
    if (guardTripped === 1) toast("已阻止页面自动跳回顶部");
  }

  // 只有「明确想回到顶部」的操作才进入静默：Home / Ctrl+Home，或点了文字 /
  // 语义类名明确的回顶控件。普通点击（点赞 / 展开 / 评论）不应让防跳顶失效
  function guardIsTopIntent(e) {
    if (!e) return false;
    if (e.type === "keydown") return e.key === "Home";
    var t = e.target;
    var el = t && t.nodeType === 1 ? t : (t && t.parentElement);
    var btn = el && el.closest ? el.closest("a,button,[role='button']") : null;
    if (!btn) return false;
    var txt = String(btn.textContent || "").replace(/\s+/g, "");
    if (txt.indexOf("顶部") >= 0 && txt.length <= 16) return true;
    var meta = [
      btn.id, btn.className, btn.getAttribute("title"), btn.getAttribute("aria-label")
    ].join(" ");
    return /(back[-_ ]?to[-_ ]?top|go[-_ ]?top|scroll[-_ ]?top|return[-_ ]?top)/i.test(meta);
  }

  function guardMarkUserAct(e) {
    if (guardIsTopIntent(e)) guardLastActAt = Date.now();
  }

  function guardOnKeydown(e) {
    if (guardBusy) guardAbortByUser();
    guardMarkUserAct(e);
  }

  function guardOnUserScrollIntent() {
    if (guardBusy) guardAbortByUser();
  }

  /* ---------------- 面板诊断动作：输出布局 / 导航 / 防跳顶状态 ---------------- */
  function xqRectBrief(el) {
    if (!el) return null;
    var r = el.getBoundingClientRect();
    return { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) };
  }

  function xqCollectDiag() {
    var m = (config && config.modules && config.modules.xueqiuWide) || {};
    var kind = xqPageKind(location.pathname);
    var mainSel = "[data-wb-xq-main]," +
      "[data-wb-xq-scope][class*=\"profiles__main__container\"] > div:not([class*=\"profiles__side\"])," +
      "[data-wb-xq-scope] [class*=\"stock__main\"]," +
      "[data-wb-xq-scope] [class*=\"home__col--lf\"]," +
      "[data-wb-xq-scope] [class*=\"article__main\"]";
    var mainEl = null;
    try { mainEl = document.querySelector(mainSel); } catch (e) { mainEl = null; }
    var mainRect = xqRectBrief(mainEl);
    var mainStyle = null;
    try {
      if (mainEl) {
        var cs = getComputedStyle(mainEl);
        mainStyle = { display: cs.display, maxWidth: cs.maxWidth };
      }
    } catch (e) { mainStyle = null; }
    var sides = document.querySelectorAll(
      "[class*=\"stock__side\"],[class*=\"profiles__side\"],[class*=\"user__col--right\"]," +
      "[class*=\"user__col--rt\"],[class*=\"home__col--rt\"],[data-wb-xq-side]");
    var visibleSides = 0;
    for (var i = 0; i < sides.length; i++) {
      var r = sides[i].getBoundingClientRect();
      if (r.width > 0 && r.height > 0 && getComputedStyle(sides[i]).display !== "none") visibleSides++;
    }
    var settings = {};
    for (var k in m) {
      if (Object.prototype.hasOwnProperty.call(m, k)) settings[k] = m[k];
    }
    return {
      time: new Date().toISOString(),
      url: location.href,
      version: wbVersion(),
      viewport: {
        innerWidth: window.innerWidth || 0,
        clientWidth: document.documentElement ? document.documentElement.clientWidth : 0,
        devicePixelRatio: window.devicePixelRatio || 1
      },
      page: { kind: kind, pathname: location.pathname, effectiveCap: xqResolveCap(m) },
      module: {
        enabledHere: isModuleEnabledHere("xueqiuWide"),
        settings: settings
      },
      layout: {
        scope: xqScopeEl ? {
          connected: xqScopeEl.isConnected,
          className: String(xqScopeEl.className || "").slice(0, 120),
          rect: xqRectBrief(xqScopeEl)
        } : null,
        main: { className: mainEl ? String(mainEl.className || "").slice(0, 120) : null,
                rect: mainRect, style: mainStyle },
        visibleSides: visibleSides,
        marks: {
          scope: document.querySelectorAll("[data-wb-xq-scope]").length,
          side: document.querySelectorAll("[data-wb-xq-side]").length,
          main: document.querySelectorAll("[data-wb-xq-main]").length,
          done: document.querySelectorAll("[data-wb-xq-done]").length,
          home: document.querySelectorAll("[data-wb-xq-home]").length
        },
        styles: {
          base: !!document.getElementById(XQ_STYLE_ID),
          dyn: !!document.getElementById(XQ_DYN_ID)
        }
      },
      nav: {
        activeLabels: typeof xqnavActiveLabels === "function" ? xqnavActiveLabels() : [],
        boxConnected: !!(xqnavBox && xqnavBox.isConnected),
        box: xqRectBrief(xqnavBox),
        marks: document.querySelectorAll("[data-wb-xqnav]").length
      },
      guard: {
        busy: guardBusy,
        tripped: guardTripped,
        lastY: guardLastY,
        lastH: guardLastH,
        lastActAt: guardLastActAt
      }
    };
  }

  function xqLogDiag() {
    var snap = xqCollectDiag();
    var txt = JSON.stringify(snap, null, 1);
    try { console.log("[网页助手][雪球诊断]\n" + txt); } catch (e) { /* ignore */ }
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        var p = navigator.clipboard.writeText(txt);
        if (p && p.catch) p.catch(function () { /* ignore */ });
      }
    } catch (e) { /* ignore */ }
    return snap;
  }

  defineModule({
    id: "xueqiuWide",
    label: "雪球优化（隐藏右侧栏 / 精简左侧导航 / 防跳顶）",
    icon: "📈",
    hosts: ["xueqiu.com"],
    // middleWidth：登录版首页中间栏宽度，0 = 自动拉满（只作用于 user__col--middle）
    // maxWidth：全局版心宽度，0 = 不限制（拉满容器）
    // postWidth / profileWidth / stockWidth：按页面类型覆盖版心，0 = 跟随全局
    // jumpGuard / minJump / quietMs：防页面自动跳顶开关与判定阈值（默认 1200px / 800ms）
    // hideSideNav：精简左侧导航总开关（原独立 xueqiuNav 模块并入后的开关）
    // hideNav*：各导航入口独立开关；readerFontSize / readerLineHeight：阅读排版（0 = 站点默认）
    defaults: {
      middleWidth: 0, maxWidth: 1000,
      postWidth: 0, profileWidth: 0, stockWidth: 0,
      jumpGuard: true, minJump: 1200, quietMs: 800,
      hideSideNav: true,
      hideNavMarket: true, hideNavFund: true, hideNavPrivate: true,
      hideNavAssets: true, hideNavCreator: true,
      readerFontSize: 0, readerLineHeight: 0
    },
    migrate: function (m, ctx) {
      // 旧版独立 xueqiuNav 模块（2.36 前）的开关 / 黑名单并入 hideSideNav，已有新键优先
      var nav = ctx.legacyModules && ctx.legacyModules.xueqiuNav;
      if (nav && typeof nav === "object" && m.hideSideNav === undefined) {
        var navOn = parseBoolCompat(nav.enabled);
        if (navOn === false || ctx.hostsHit(nav.blacklist)) m.hideSideNav = false;
      }
      // 旧版独立 scrollGuard 模块（2.7 前）的开关 / 阈值并入新设置，已有新键优先
      var guard = ctx.legacyModules && ctx.legacyModules.scrollGuard;
      if (!guard || typeof guard !== "object") return m;
      if (m.jumpGuard === undefined) {
        var sgOn = parseBoolCompat(guard.enabled);
        if (sgOn === false || ctx.hostsHit(guard.blacklist)) m.jumpGuard = false;
      }
      if (m.minJump === undefined && guard.minJump !== undefined) m.minJump = guard.minJump;
      if (m.quietMs === undefined && guard.quietMs !== undefined) m.quietMs = guard.quietMs;
      return m;
    },
    activate: activateXqWide,
    refresh: function () {
      xqDisplayDirty = true;
      xqWatchdogRoute = location.pathname + location.search;
      applyXqWide();
      refreshXqNav();
      guardLastHref = location.href;
      guardLastY = window.pageYOffset || document.documentElement.scrollTop || 0;
      guardLastH = document.documentElement.scrollHeight || 0;
      guardLastHAt = Date.now();
    },
    onScroll: function () { guardOnScroll(); },
    onResize: function () {
      // 跨过响应式断点后主栏的 display 可能换掉，复检时重新判定
      xqDisplayDirty = true;
      scheduleXqWide();
    },
    settings: [
      // 拉宽后正文的版心宽度：容器是流式宽度时不设上限会让文字顶到屏幕两侧。
      // 两个下限（300 / 400）与 updateXqDynCss 里的判定共用同一组常量
      { key: "middleWidth", label: "登录版首页中间栏宽度 (px，0=自动拉满，≥300 生效)：", min: 0, max: 1600, step: 10 },
      { key: "maxWidth", label: "正文最大宽度 / 全局版心 (px，0=不限，≥400 生效)：", min: 0, max: 2400, step: 50 },
      { key: "postWidth", label: "帖子详情页宽度覆盖 (px，0=跟随全局，≥400 生效)：", min: 0, max: 2400, step: 50 },
      { key: "profileWidth", label: "用户主页宽度覆盖 (px，0=跟随全局，≥400 生效)：", min: 0, max: 2400, step: 50 },
      { key: "stockWidth", label: "个股 / 指数页宽度覆盖 (px，0=跟随全局，≥400 生效)：", min: 0, max: 2400, step: 50 },
      { key: "jumpGuard", label: "防页面自动跳顶", type: "boolean" },
      { key: "minJump", label: "跳顶判定下坠阈值 (px)：", min: 400, max: 8000, step: 100 },
      { key: "quietMs", label: "回顶操作后静默 (ms，仅 Home / 回顶按钮)：", min: 0, max: 3000, step: 100 },
      { key: "hideSideNav", label: "精简左侧导航（总开关）", type: "boolean" },
      { key: "hideNavMarket", label: "隐藏左侧导航「行情」", type: "boolean" },
      { key: "hideNavFund", label: "隐藏左侧导航「基金」", type: "boolean" },
      { key: "hideNavPrivate", label: "隐藏左侧导航「私募」", type: "boolean" },
      { key: "hideNavAssets", label: "隐藏左侧导航「我的资产」", type: "boolean" },
      { key: "hideNavCreator", label: "隐藏左侧导航「创作者中心」", type: "boolean" },
      { key: "readerFontSize", label: "阅读正文字号 (px，0=默认，1–24 生效)：", min: 0, max: 24, step: 1 },
      { key: "readerLineHeight", label: "阅读正文行高倍率 (0=默认，如 1.8)：", min: 0, max: 3, step: 0.1 }
    ],
    actions: [
      { id: "diag", label: "输出雪球布局诊断（Console + 剪贴板）", run: function () { xqLogDiag(); } }
    ]
  });
  /* ==========================================================
   * 十三、雪球优化：精简左侧导航（并入 modules.xueqiuWide，不再单独注册模块）
   * 隐藏左侧导航里的「行情 / 基金 / 私募 / 我的资产 / 创作者中心」入口
   * ----------------------------------------------------------
   * 雪球优化与左侧导航精简是同一套雪球站点优化能力，面板只保留一个
   * xueqiuWide 模块开关，生命周期随 xueqiuWide 一起激活 / 还原。
   * 为什么不写成一条按类名的 CSS：这些入口属于登录版左侧导航，类名是 CSS
   * Module 的 hash（UserNav_xxx__item_1a2b3 这种），每次发版都会变；而入口的
   * 文字是用户能看到的稳定契约。所以定位只用文字 + 几何，不碰类名。
   * 两步定位：
   * 1) 找「导航列」：用只在个人导航里出现的标签（我的消息 / 我的资产 /
   *    创作者中心）做锚点，取这几个文字的最近公共祖先，再用「够窄、够高」
   *    校验。顶部标签栏里同样有「基金 / 私募」「自选」，但它们的公共祖先不是
   *    这条窄列，校验会直接否掉，因此不会被误摘。
   * 2) 在列内按文字找行：行元素取「文字仍等于该标签」的最外层祖先——图标
   *    内联、计数徽标再多包一层时都能整行隐藏，不会留下半行空白。
   * 隐藏靠 data-wb-xqnav 标记 + 一张样式表；模块关闭时标记与样式一并撤下，
   * 入口原样恢复。雪球是 SPA，换页后导航会重渲染，由定时器 + MutationObserver
   * 重新打标；导航列已定位时只监听列内部的元素变化，列被替换时自动重新定位。
   * ========================================================== */
  var XQNAV_STYLE_ID = "wb-xq-nav-style";

  // 可独立开关的导航入口（配置键在模块 settings 中声明）
  var XQNAV_ENTRIES = [
    { key: "hideNavMarket", label: "行情" },
    { key: "hideNavFund", label: "基金" },
    { key: "hideNavPrivate", label: "私募" },
    { key: "hideNavAssets", label: "我的资产" },
    { key: "hideNavCreator", label: "创作者中心" }
  ];
  // 只在个人导航里出现的标签，仅用于定位导航列本身（不做隐藏）
  var XQNAV_ANCHOR = ["我的消息", "我的资产", "创作者中心"];
  // 锚点被站点改名时用来兜底识别导航列的已知入口文字（全部入口 + 锚点）
  var XQNAV_KNOWN = (function () {
    var base = ["我的消息"].concat(XQNAV_ANCHOR);
    for (var i = 0; i < XQNAV_ENTRIES.length; i++) base.push(XQNAV_ENTRIES[i].label);
    var out = [];
    for (var j = 0; j < base.length; j++) {
      if (out.indexOf(base[j]) < 0) out.push(base[j]);
    }
    return out;
  })();

  var XQNAV_ROW_H = 64;       // 单个入口行的高度上限，超过就是整块容器而不是行
  var XQNAV_TAIL = 12;        // 行文字允许比标签多出的字数（未读数、金额等）
  var XQNAV_COL_MAX_W = 360;  // 导航列宽度上限
  var XQNAV_COL_MIN_W = 60;
  var XQNAV_COL_MIN_H = 120;  // 竖向列表才够高，太矮的多半是弹层里的零散链接
  var XQNAV_UP = 6;           // 命中文本后向上收集祖先的层数上限
  var XQNAV_TEXT_MAX = 32;    // 超过这个长度不可能是导航入口文字，直接跳过
  var XQNAV_MAX_TEXT_NODES = 20000; // 单次扫描的文本节点上限，防异常长页面拖死
  var XQNAV_FALLBACK_MAX_HITS = 120; // 兜底扫描每个标签最多处理的命中条目（导航通常靠前）

  var xqnavBox = null;      // 最近一次确认的导航列（站点重渲染会换节点，用 isConnected 判活）
  var xqnavFrame = wbRafThrottle(function () {
    wbSafeRun("xueqiuWide", function () { xqnavApply(true); });
  });
  var xqnavDebounced = wbDebounce(function () {
    xqnavFrame();
  }, 400);
  var xqnavFindMiss = 0;    // 连续没找到导航列的次数（用于退避）
  var xqnavNextFindAt = 0;  // 下一次允许整页查找的时间点
  var xqnavLastScanAt = 0;  // 上次实际扫描导航列的时刻
  var xqnavWatchdogRoute = ""; // 上次看门狗观察到的路径

  // 文本归一与「这段文字是不是这个入口」的判定在 core/util.js（可在 Node 里单测）
  // 只保留最内层：外层包装的文字和子孙相同，隐藏它等于隐藏整个导航列
  function xqnavInnermost(el) {
    var t = xqnavText(el);
    for (var i = 0; i < el.children.length; i++) {
      if (xqnavText(el.children[i]) === t) return false;
    }
    return true;
  }

  // 一次性扫出「文本命中这些标签」的元素候选。
  // 旧实现是对整页每个 a/button/span/div/… 逐个读 textContent——读的是整棵子树，
  // 信息流页上等于几千次字符串拼接 × 3 个标签，每 3 秒一轮。改成走文本节点：
  // 只读短文本节点（导航文字都很短），命中后才往上收有限几层，代价与「这段文字
  // 出现几次」成正比，而不是与元素总数成正比。
  function xqnavScanText(root, labels) {
    var hits = {};
    for (var i = 0; i < labels.length; i++) hits[labels[i]] = [];
    var push = function (label, el) {
      if (el && hits[label].indexOf(el) < 0) hits[label].push(el);
    };
    var walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null);
    var node, seen = 0;
    while ((node = walker.nextNode())) {
      var raw = String(node.nodeValue || "");
      // 脚本 / 样式里的 JSON、CSS 往往很大，既不可能承载导航入口，也会让
      // 逐节点清洗白白付出大量正则成本，直接跳过。
      if (!raw || raw.length > XQNAV_TEXT_MAX * 4) continue;
      var parent = node.parentElement;
      if (parent && parent.closest && parent.closest(XQ_MUTATION_IGNORE_NODE_SEL)) continue;
      if (++seen > XQNAV_MAX_TEXT_NODES) break;
      var t = xqnavText(node);
      if (!t || t.length > XQNAV_TEXT_MAX) continue;
      for (var k = 0; k < labels.length; k++) {
        var label = labels[k];
        // 整段文本就是标签，或只是标签的一段（文字被拆在多个子节点里）
        if (t.indexOf(label) !== 0 && label.indexOf(t) !== 0) continue;
        var el = node.parentElement, hops = 0;
        // 往上收：图标、未读数、金额包在外层时祖先的整段文字仍匹配标签；
        // 文字被拆成多个子节点时（「我的」「消息」两个 span），只有祖先把两段拼
        // 起来才匹配，所以这里逐层判断而不是只看直接父级
        while (el && hops <= XQNAV_UP) {
          if (xqnavMatches(el, label, XQNAV_TAIL)) push(label, el);
          el = el.parentElement;
          hops++;
        }
      }
    }
    return hits;
  }

  function xqnavLeavesFrom(all) {
    // 只保留最内层：外层包装的文字和子孙相同，隐藏它等于隐藏整个导航列
    all = all || [];
    var out = [];
    for (var i = 0; i < all.length; i++) {
      var hasInner = false;
      for (var j = 0; j < all.length; j++) {
        if (all[j] !== all[i] && all[i].contains(all[j])) { hasInner = true; break; }
      }
      if (!hasInner && xqnavInnermost(all[i])) out.push(all[i]);
    }
    return out;
  }

  function xqnavCommonAncestor(a, b) {
    var n = a;
    while (n) {
      if (n.contains(b)) return n;
      n = n.parentElement;
    }
    return null;
  }

  // 候选导航列校验：尺寸够窄够高、且不位于弹窗 / 浮层内部
  function xqnavBoxValid(box) {
    if (!box || box === document.body || box === document.documentElement) return false;
    if (box.closest && box.closest(XQ_DENY_SEL)) return false;
    var r = box.getBoundingClientRect();
    return r.width >= XQNAV_COL_MIN_W && r.width <= XQNAV_COL_MAX_W &&
      r.height >= XQNAV_COL_MIN_H;
  }

  // 主定位：锚点标签的最近公共祖先 + 几何校验
  function xqnavFindBoxByAnchors() {
    var hits = xqnavScanText(document.body, XQNAV_ANCHOR);
    var leaves = [];
    for (var k = 0; k < XQNAV_ANCHOR.length; k++) {
      var label = XQNAV_ANCHOR[k];
      // 同一段文字会命中外层包装，取最内层那个（不包含其他同标签命中项）
      var pick = xqnavLeavesFrom(hits[label])[0] || null;
      if (pick) leaves.push(pick);
    }
    // 至少两个不同锚点才认：单个锚点无从判断「公共祖先」是不是导航列
    if (leaves.length < 2) return null;
    var box = leaves[0];
    for (var c = 1; c < leaves.length; c++) {
      box = xqnavCommonAncestor(box, leaves[c]);
      if (!box) return null;
    }
    return xqnavBoxValid(box) ? box : null;
  }

  // 兜底定位：站点改掉「我的消息 / 我的资产 / 创作者中心」里的部分文案时，
  // 改为收集所有已知入口文字命中的祖先容器，选包含已知入口种类最多、面积最小的窄高列。
  function xqnavFindBoxByKnown() {
    var hits = xqnavScanText(document.body, XQNAV_KNOWN);
    var leavesByLabel = {};
    var label;
    var i, k;
    for (i = 0; i < XQNAV_KNOWN.length; i++) {
      label = XQNAV_KNOWN[i];
      // 信息流里也可能出现「基金」等普通文字：只看前若干个命中，避免长页面
      // 因大量无关文本做 O(n²) 去重与布局读取（导航列通常位于 DOM 前部）
      var raw = hits[label] || [];
      if (raw.length > XQNAV_FALLBACK_MAX_HITS) raw = raw.slice(0, XQNAV_FALLBACK_MAX_HITS);
      leavesByLabel[label] = xqnavLeavesFrom(raw);
    }
    var candidates = [];
    var validCache = [];
    var isValid = function (el) {
      for (var v = 0; v < validCache.length; v++) {
        if (validCache[v].el === el) return validCache[v].ok;
      }
      var ok = xqnavBoxValid(el);
      validCache.push({ el: el, ok: ok });
      return ok;
    };
    var addCandidate = function (el) {
      if (!el || candidates.indexOf(el) >= 0) return;
      if (isValid(el)) candidates.push(el);
    };
    for (i = 0; i < XQNAV_KNOWN.length; i++) {
      var leaves = leavesByLabel[XQNAV_KNOWN[i]];
      for (k = 0; k < leaves.length && candidates.length < 120; k++) {
        var n = leaves[k];
        for (var up = 0; n && n !== document.body && up <= XQNAV_UP + 2; up++) {
          addCandidate(n);
          n = n.parentElement;
        }
      }
    }
    var best = null, bestCount = 0, bestArea = Infinity;
    for (i = 0; i < candidates.length; i++) {
      var box = candidates[i];
      var count = 0;
      for (k = 0; k < XQNAV_KNOWN.length; k++) {
        var list = leavesByLabel[XQNAV_KNOWN[k]];
        for (var j = 0; j < list.length; j++) {
          if (box.contains(list[j])) { count++; break; }
        }
      }
      if (count < 2) continue;
      var r = box.getBoundingClientRect();
      var area = r.width * r.height;
      if (count > bestCount || (count === bestCount && area < bestArea)) {
        best = box;
        bestCount = count;
        bestArea = area;
      }
    }
    return best;
  }

  // 找导航列：优先锚点，站点改文案后回退到已知入口几何聚类
  function xqnavFindBox() {
    return xqnavFindBoxByAnchors() || xqnavFindBoxByKnown();
  }

  function xqnavEnsureCss() {
    if (!document.head) return;
    if (document.getElementById(XQNAV_STYLE_ID)) return;
    var style = document.createElement("style");
    style.id = XQNAV_STYLE_ID;
    style.textContent = '[data-wb-xqnav="1"]{display:none!important;}';
    document.head.appendChild(style);
  }

  // 从命中的文字往上找行：文字仍等于该标签、且高度仍在单行范围内的最外层祖先
  function xqnavRow(leaf, box, label) {
    var row = leaf, n = leaf.parentElement;
    while (n && n !== box && xqnavMatches(n, label, XQNAV_TAIL)) {
      if (n.getBoundingClientRect().height > XQNAV_ROW_H) break;
      row = n;
      n = n.parentElement;
    }
    return row;
  }

  // urgent：本轮由 DOM 变化 / 配置变化触发（有真实信号），可以越过退避窗口；
  // 周期任务没有信号，连续找不到时按 3→6→12→15s 退避，避免在未登录的页面上
  // 每 3 秒整页扫一次
  // 当前应隐藏的入口标签：hideSideNav 是总开关，各入口布尔项默认开启
  function xqnavActiveLabels() {
    var m = (config && config.modules && config.modules.xueqiuWide) || {};
    if (m.hideSideNav === false) return [];
    var out = [];
    for (var i = 0; i < XQNAV_ENTRIES.length; i++) {
      if (m[XQNAV_ENTRIES[i].key] !== false) out.push(XQNAV_ENTRIES[i].label);
    }
    return out;
  }

  // 模块关闭、黑名单生效或面板关闭「精简左侧导航」时都不打标
  function xqnavWanted() {
    if (!isModuleEnabledHere("xueqiuWide")) return false;
    return xqnavActiveLabels().length > 0;
  }

  function xqnavApply(urgent) {
    if (!hostIs("xueqiu.com") || !document.body || document.hidden) return;
    if (!xqnavWanted()) {
      xqnavRestore();
      return;
    }
    var activeLabels = xqnavActiveLabels();
    xqnavEnsureCss();
    if (!xqnavBox || !xqnavBox.isConnected) {
      var now = Date.now();
      if (now < xqnavNextFindAt) return; // 退避窗口内不整页扫
      var hadBox = !!xqnavBox;
      xqnavBox = xqnavFindBox();
      if (!xqnavBox) {
        xqnavFindMiss = Math.min(xqnavFindMiss + 1, 4);
        var base = (urgent && (hadBox || xqnavFindMiss < 3)) ? 1500 : 4000;
        xqnavNextFindAt = now + Math.min(30000, base * Math.pow(2, xqnavFindMiss - 1));
        wbDebug("xueqiuWide", "未找到导航列", { miss: xqnavFindMiss, retryInMs: xqnavNextFindAt - now });
        return;
      }
      wbDebug("xueqiuWide", "定位到导航列");
      xqnavFindMiss = 0;
      xqnavNextFindAt = 0;
    }
    xqnavLastScanAt = Date.now();
    // 一次 TreeWalker 同时收集当前启用的隐藏标签，避免每个标签各遍历整棵导航子树
    var hits = xqnavScanText(xqnavBox, activeLabels);
    var keep = [];
    for (var i = 0; i < activeLabels.length; i++) {
      var label = activeLabels[i];
      var leaves = xqnavLeavesFrom(hits[label]);
      for (var j = 0; j < leaves.length; j++) {
        var row = xqnavRow(leaves[j], xqnavBox, label);
        if (!row) continue;
        if (keep.indexOf(row) < 0) keep.push(row);
        if (row.getAttribute("data-wb-xqnav") !== "1") {
          row.setAttribute("data-wb-xqnav", "1");
        }
      }
    }
    // 清理不再需要的旧标记（关闭某个入口，或入口文案变化后旧行匹配不到）
    var marked = xqnavBox.querySelectorAll("[data-wb-xqnav]");
    for (var m = 0; m < marked.length; m++) {
      if (keep.indexOf(marked[m]) < 0) marked[m].removeAttribute("data-wb-xqnav");
    }
  }

  // 关闭 / 黑名单生效时还原：撤标记、撤样式，入口重新出现在原位
  function xqnavRestore() {
    var marked = document.querySelectorAll("[data-wb-xqnav]");
    for (var i = 0; i < marked.length; i++) marked[i].removeAttribute("data-wb-xqnav");
    var style = document.getElementById(XQNAV_STYLE_ID);
    if (style && style.parentNode) style.parentNode.removeChild(style);
    xqnavBox = null;
    xqnavFindMiss = 0;
    xqnavNextFindAt = 0; // 重新启用时立刻可以查
    xqnavLastScanAt = 0;
  }

  function xqnavCancelSchedule() {
    xqnavDebounced.cancel();
    xqnavFrame.cancel();
  }

  function xqnavSchedule() {
    xqnavDebounced();
  }

  // 周期看门狗：导航列稳定时不做 TreeWalker，只有列失效、样式表丢失或
  // 低频文案兜底窗口到期时才重新扫描。
  function xqnavWatchdog() {
    if (!document.getElementById(HOST_ID)) return;
    var route = location.pathname + location.search;
    if (route !== xqnavWatchdogRoute) {
      xqnavWatchdogRoute = route;
      xqnavBox = null;
      xqnavFindMiss = 0;
      xqnavNextFindAt = 0;
      xqnavLastScanAt = 0;
      wbSafeRun("xueqiuWide", function () { xqnavApply(true); });
      return;
    }
    if (!xqnavWanted()) return;
    if (!document.getElementById(XQNAV_STYLE_ID) ||
        !xqnavBox || !xqnavBox.isConnected) {
      wbSafeRun("xueqiuWide", function () { xqnavApply(); });
      return;
    }
    if (Date.now() - xqnavLastScanAt >= 15000) {
      wbSafeRun("xueqiuWide", function () { xqnavApply(); });
    }
  }

  // 变更相关性：导航列已定位且仍在文档中时，只有列内部的元素增删可能改变
  // 入口（新渲染的菜单项）；页面其它区域（信息流、正文）的更新一律跳过。
  // 还没找到导航列或列刚被替换时，按通用规则排除正文 / 弹窗等忽略区域。
  function xqnavMutationsRelevant(records) {
    if (xqnavBox && xqnavBox.isConnected) {
      return mutationRelevant(records, {
        onlyInside: xqnavBox,
        ignoreNodeSel: XQ_MUTATION_IGNORE_NODE_SEL
      });
    }
    return mutationRelevant(records, {
      ignoreTargetSel: XQ_MUTATION_IGNORE_SEL,
      ignoreNodeSel: XQ_MUTATION_IGNORE_NODE_SEL
    });
  }

  // 激活：注册周期任务与变更订阅并应用；返回清理函数，停用时撤销并还原入口
  function activateXqNav() {
    if (!hostIs("xueqiu.com")) return null;
    xqnavFindMiss = 0;
    xqnavNextFindAt = 0;
    xqnavBox = null;
    xqnavLastScanAt = 0;
    xqnavWatchdogRoute = location.pathname + location.search;
    // 换页后导航常在路由切换的几百毫秒后才渲染出来，周期任务兜住这种「没有
    // 明显 DOM 变动信号」的补渲染
    var offTask = everyTask(function () {
      if (!document.getElementById(HOST_ID)) return;
      wbSafeRun("xueqiuWide", xqnavWatchdog);
    }, 6000);
    var offResize = observeLayoutResize(function () { xqnavSchedule(); });
    var offMutation = onBodyMutation(function () { xqnavSchedule(); }, xqnavMutationsRelevant);
    wbSafeRun("xueqiuWide", function () { xqnavApply(true); });
    return function () {
      offResize();
      offTask();
      offMutation();
      xqnavCancelSchedule();
      wbSafeRun("xueqiuWide", xqnavRestore);
    };
  }

  // 配置变化 / 刷新入口：由 xueqiuWide.refresh 统一调用
  function refreshXqNav() {
    xqnavFindMiss = 0;
    xqnavNextFindAt = 0;
    xqnavLastScanAt = 0;
    xqnavWatchdogRoute = location.pathname + location.search;
    xqnavApply(true);
  }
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
