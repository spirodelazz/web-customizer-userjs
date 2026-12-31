// ==UserScript==
// @name         网页助手 · B站
// @namespace    https://github.com/spirodelazz/web-customizer-userjs#bilibili
// @version      2.60.0
// @description  网页助手 B站专版：合集 / 分P 与视频列表随机播放（当前视频置顶、SPA 免刷新连播、顺序跨刷新续播、列表打乱），视频页默认仅显示视频、清爽 / 影院双模式、宽高自适应、纯 16:9 播放器与仅合集可见的侧栏。
// @author       spirodelazz
// @homepageURL  https://github.com/spirodelazz/web-customizer-userjs
// @supportURL   https://github.com/spirodelazz/web-customizer-userjs/issues
// @source       https://github.com/spirodelazz/web-customizer-userjs/
// @downloadURL  https://raw.githubusercontent.com/spirodelazz/web-customizer-userjs/main/web-customizer-bilibili.user.js
// @updateURL    https://raw.githubusercontent.com/spirodelazz/web-customizer-userjs/main/web-customizer-bilibili.user.js
// @match        *://www.bilibili.com/*
// @match        *://space.bilibili.com/*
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
  var WB_TARGET_ID = "bilibili";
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
  /* ==========================================================
   * 八、B站随机播放：共享底座（配置命名空间 modules.biliRandom）
   * ----------------------------------------------------------
   * 合集/分P 页、/list/ 列表页、投稿页三个场景共用：
   *   - 随机播放按钮的创建（createShuffleButton）
   *   - 播放器 next/prev 的接管（patchPlayerNav）
   *   - video ended 的接管（hookVideoEnded）
   *   - 页面注册与调度（registerBiliPage + activateBiliRoute）
   * 各场景文件只提供「匹配条件 + 路由刷新 + 秒级 tick」三个入口。
   * ========================================================== */
  var ICON_SHUFFLE = '<path fill="currentColor" d="M10.59 9.17L5.41 4 4 5.41l5.17 5.17 1.42-1.41zM14.5 4l2.04 2.04L4 18.59 5.41 20 17.96 7.46 20 9.5V4h-5.5zm.33 9.41l-1.41 1.41 3.13 3.13L14.5 20H20v-5.5l-2.04 2.04-3.13-3.13z"/>';
  var BILI_SHUFFLE_HASH = "#wb-shuffle";

  function isBiliHost() {
    return location.hostname === "www.bilibili.com" || location.hostname === "space.bilibili.com";
  }

  // 从地址取 UP 主 mid：/list/<mid>（列表播放页）或 /<mid>/（投稿页）
  function listMid() {
    var m = location.pathname.match(/^\/list\/(\d+)/);
    if (m) return m[1];
    m = location.pathname.match(/^\/(\d+)\//);
    return m ? m[1] : null;
  }

  /* ---------------- 随机播放按钮 ---------------- */
  // 合集页与列表页外观一致：textClass 供状态更新（「随机中」）定位，
  // isActive 决定 hover 时是否还变色（激活态保持高亮）
  function createShuffleButton(opts) {
    var btn = document.createElement("div");
    btn.id = opts.id;
    if (opts.className) btn.className = opts.className;
    if (opts.title) btn.title = opts.title;
    btn.innerHTML =
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" style="width:' +
      (opts.iconSize || 14) + "px;height:" + (opts.iconSize || 14) + 'px;">' + ICON_SHUFFLE + "</svg>" +
      '<span class="' + opts.textClass + '" style="margin-left:3px;">随机播放</span>';
    btn.style.cssText =
      "display:inline-flex;align-items:center;cursor:pointer;color:#61666d;font-size:12px;" +
      "padding:0 6px;height:24px;line-height:24px;user-select:none;-webkit-user-select:none;" +
      // nowrap + 不可收缩：B站合集头部 .left 是可收缩 flex 项，标题一长会把按钮
      // 压成竖排换行；这两条保证按钮永远完整显示，挤压由标题的省略号承担
      "white-space:nowrap;flex-shrink:0;" +
      "border-radius:" + (opts.radius || 0) + "px;margin-left:" + (opts.marginLeft || 0) + "px;";
    btn.addEventListener("mouseenter", function () {
      if (!(opts.isActive && opts.isActive())) btn.style.color = "#00a1d6";
    });
    btn.addEventListener("mouseleave", function () {
      btn.style.color = (opts.isActive && opts.isActive()) ? "#00a1d6" : "#61666d";
    });
    btn.addEventListener("click", function (e) {
      e.preventDefault();
      e.stopPropagation();
      opts.onClick();
    });
    return btn;
  }

  /* ---------------- 播放器接管 ---------------- */
  // 覆写 window.player.next/prev：三处页面共用同一套「打标记 + 被页面重置后补挂」
  // 机制，只有接管逻辑不同。nextFn(orig, self, args) 的返回值就是 player.next() 的
  // 返回值：接管方自行决定何时回退原生实现（调用 orig.apply(self, args)）。
  // tag 区分挂点（Pod / List / Space），避免互相覆盖对方的标记。
  function patchPlayerNav(tag, nextFn, prevFn) {
    var p = null;
    try { p = unsafeWindow.player; } catch (e) { return; }
    if (!p || typeof p.next !== "function") return;
    var kHooked = "__wb" + tag + "Hooked",
        kNext = "__wb" + tag + "Next",
        kPrev = "__wb" + tag + "Prev",
        kOrigNext = "__wb" + tag + "OrigNext",
        kOrigPrev = "__wb" + tag + "OrigPrev";
    if (p[kHooked]) {
      if (p.next !== p[kNext]) p.next = p[kNext]; // 被页面重置过则补挂
      if (p.prev !== p[kPrev]) p.prev = p[kPrev];
      return;
    }
    p[kOrigNext] = typeof p.next === "function" ? p.next : null;
    p[kOrigPrev] = typeof p.prev === "function" ? p.prev : null;
    p[kNext] = function () { return nextFn(p[kOrigNext], p, arguments); };
    p[kPrev] = function () { return prevFn(p[kOrigPrev], p, arguments); };
    p.next = p[kNext];
    p.prev = p[kPrev];
    p[kHooked] = true;
    wbDebug("biliRandom", "接管 player.next / prev", { tag: tag });
  }

  // 停用时撤回 player.next/prev 接管：只恢复仍是本模块挂上的方法，
  // 不覆盖页面后来自己替换过的实现
  function unpatchPlayerNav(tag) {
    var p = null;
    try { p = unsafeWindow.player; } catch (e) { return; }
    if (!p) return;
    var kHooked = "__wb" + tag + "Hooked",
        kNext = "__wb" + tag + "Next",
        kPrev = "__wb" + tag + "Prev",
        kOrigNext = "__wb" + tag + "OrigNext",
        kOrigPrev = "__wb" + tag + "OrigPrev";
    if (!p[kHooked]) return;
    if (p.next === p[kNext] && typeof p[kOrigNext] === "function") p.next = p[kOrigNext];
    if (p.prev === p[kPrev] && typeof p[kOrigPrev] === "function") p.prev = p[kOrigPrev];
    p[kHooked] = false;
    wbDebug("biliRandom", "恢复 player.next / prev", { tag: tag });
  }

  function unpatchAllPlayerNav() {
    unpatchPlayerNav("Pod");
    unpatchPlayerNav("List");
  }

  // 自动连播兜底：给当前 video 挂 ended 监听。flag 用 dataset 打标（video 元素
  // 被站点替换后新元素会重新挂），capture 由列表页使用（要先于页面自身逻辑）
  var lastBiliVideoEl = null;

  function hookVideoEnded(flag, handler, capture) {
    var v = lastBiliVideoEl;
    if (!v || v.isConnected === false) {
      v = document.querySelector("video");
      lastBiliVideoEl = v;
    }
    if (!v || v.dataset[flag]) return;
    v.dataset[flag] = "1";
    v.addEventListener("ended", handler, !!capture);
  }

  /* ---------------- 页面注册与调度 ---------------- */
  var BILI_PAGES = []; // [{ match, onRoute, onTick }]，由各场景文件在加载时注册

  function registerBiliPage(page) {
    BILI_PAGES.push(page);
  }

  // 页面类型互斥（/video/ 与 /list/ 不同路径、投稿页不同域名），命中一个即止
  function biliDispatch(kind) {
    for (var i = 0; i < BILI_PAGES.length; i++) {
      var pg = BILI_PAGES[i];
      if (!pg.match()) continue;
      if (kind === "route" && pg.onRoute) pg.onRoute();
      if (kind === "tick" && pg.onTick) pg.onTick();
      return;
    }
  }

  function onRouteRefresh() { biliDispatch("route"); }

  function biliPageMatched() {
    for (var i = 0; i < BILI_PAGES.length; i++) {
      if (BILI_PAGES[i].match()) return true;
    }
    return false;
  }

  // 移除本模块注入的所有随机播放按钮（停用时立即撤回，不等页面重渲染）
  function removeBiliButtons() {
    var ids = ["wb-shuffle-btn", "wb-list-shuffle-btn", "wb-playlist-controls"];
    for (var i = 0; i < ids.length; i++) {
      var el = document.getElementById(ids[i]);
      if (el && el.parentNode) el.parentNode.removeChild(el);
    }
    var extra = document.querySelectorAll(".wb-shuffle-btn");
    for (var j = 0; j < extra.length; j++) {
      if (extra[j].parentNode) extra[j].parentNode.removeChild(extra[j]);
    }
  }

  // 页面重渲染后补挂按钮 / 播放器接管：由路由变化与 body DOM 变更驱动（共享
  // 观察器），页面静止时零唤醒。视频页的弹幕 / 评论会让 body 持续变更，因此
  // 补挂最短间隔与原先的 1s 轮询持平：成批变更合并成一次，成本不会高于轮询。
  var BILI_TICK_GAP_MS = 1000;
  var biliTickThrottled = wbThrottle(function () {
    if (!document.getElementById(HOST_ID)) return;
    if (!biliPageMatched()) return;
    biliDispatch("tick");
  }, BILI_TICK_GAP_MS);

  function scheduleBiliTick() {
    biliTickThrottled();
  }

  // 只看会改变布局的元素增删：脚本 / 样式标签与纯文本改动不触发补挂
  function biliMutationRelevant(records) {
    // 首页 / 搜索页等无 B 站模块场景直接过滤，避免空转补挂
    if (!biliPageMatched()) return false;
    return mutationRelevant(records, { ignoreNodeSel: "script,style,link,meta" });
  }

  // 激活：挂路由监听 + body 变更订阅并立即渲染；返回清理函数，停用时恢复
  // history 原方法、撤掉 popstate 监听与补挂任务、移除注入按钮
  function activateBiliRoute() {
    if (!isBiliHost()) return null;
    var cleanups = [];
    cleanups.push(wbWatchRoutes(onRouteRefresh));
    cleanups.push(onBodyMutation(scheduleBiliTick, biliMutationRelevant));
    onRouteRefresh();
    wbDebug("biliRandom", "激活 B 站路由监听与 DOM 变更补挂", { host: location.hostname });

    return function () {
      for (var i = cleanups.length - 1; i >= 0; i--) {
        wbSafeRun("biliRandom", cleanups[i]);
      }
      biliTickThrottled.cancel();
      lastBiliVideoEl = null;
      if (typeof cancelBiliListFetch === "function") {
        wbSafeRun("biliRandom", cancelBiliListFetch);
      }
      wbSafeRun("biliRandom", function () {
        unpatchAllPlayerNav();
        removeBiliButtons();
      });
    };
  }

  defineModule({
    id: "biliRandom",
    label: "B站合集 / 列表随机播放",
    icon: "🎲",
    hosts: ["www.bilibili.com", "space.bilibili.com"],
    defaults: {},
    activate: activateBiliRoute,
    refresh: function () { onRouteRefresh(); }
  });

  /* ==========================================================
   * 九、B站合集 / 分P 随机播放（/video/ 页，modules.biliRandom 场景一）
   * ----------------------------------------------------------
   * 参考 Chrome 扩展 BilibiliPlaylistController 的合作式交互模型：
   *   - 数据层：维护合集「当前播放顺序」数组，一键随机打乱（当前视频置顶）
   *   - UI 层：合集头部注入「随机播放」按钮，打乱后同步重排侧栏
   *   - 播放层：覆写 window.player.next/prev + 监听 video ended（自动连播），
   *     按打乱后的顺序取下一集，通过官方 player.reload({bvid}) 原地加载，
   *     SPA 免整页刷新；未启用时全部回退 B 站原生逻辑
   * 数据源：侧栏 DOM 优先（.video-pod__item[data-key] + 链接元素双策略），
   *         不足时回退页面数据 __INITIAL_STATE__
   * ========================================================== */
  function isBiliVideoPage() {
    return location.hostname === "www.bilibili.com" && location.pathname.indexOf("/video/") === 0;
  }

  function findBiliPod() {
    return document.querySelector(".video-pod") ||
           document.querySelector(".video-episode-info") ||
           document.querySelector(".video-sections");
  }

  function currentVideoKey() {
    var p = null;
    try { p = normalizeP(new URLSearchParams(location.search).get("p")); } catch (e) { /* ignore */ }
    return videoKey(location.pathname, p);
  }

  function biliNormTitle(text) {
    return String(text || "").replace(/\s+/g, " ").trim();
  }

  function biliTitleKey(text) {
    return biliNormTitle(text).replace(/\s+/g, "");
  }

  function biliPodItemTitle(elm) {
    var titleEl = elm && elm.querySelector ? elm.querySelector(".title-txt") : null;
    return biliNormTitle(titleEl ? titleEl.textContent : (elm && elm.textContent) || "");
  }

  function addEpisode(out, id, p, title) {
    var key = videoKey("/video/" + id, p);
    if (out[key]) return;
    out[key] = {
      key: key,
      id: id,
      p: p,
      href: "/video/" + id + (p ? "?p=" + p : ""),
      title: (title || "").replace(/\s+/g, " ").trim().slice(0, 50)
    };
  }

  var biliStateCache = null;

  // 从页面状态建立合集 / 分 P 标识索引。新版多 P DOM 的 data-key 常是 cid，
  // 个别条目还会被站点改写成哈希，无法直接与地址栏的 BV + p 对应。这里以
  // cid / aid / bvid / 标题反查真实 bvid 与 p，DOM 仅用于确定展示顺序与点击目标。
  function biliStateInfo() {
    var st = null;
    try {
      if (typeof unsafeWindow === "undefined" || !unsafeWindow) {
        return { episodes: [], index: null };
      }
      st = unsafeWindow.__INITIAL_STATE__;
    } catch (e) {
      return { episodes: [], index: null };
    }
    var vd = st && st.videoData;
    if (!vd) return { episodes: [], index: null };
    var pages = Array.isArray(vd.pages) ? vd.pages : [];
    var season = vd.ugc_season;
    var seasonSig = "";
    if (season && Array.isArray(season.sections)) {
      seasonSig = String(season.id || "") + ":";
      for (var s = 0; s < season.sections.length; s++) {
        var secEps = (season.sections[s] && season.sections[s].episodes) || [];
        seasonSig += secEps.length + ",";
      }
    }
    var sig = String(vd.bvid || "") + "|" + String(vd.cid || "") + "|" +
      String(vd.aid || "") + "|" + pages.length + "|" + seasonSig;
    if (biliStateCache && biliStateCache.sig === sig) return biliStateCache;

    var episodes = [];
    var byKey = Object.create(null);
    var index = {
      byCid: Object.create(null),
      byAid: Object.create(null),
      byBvid: Object.create(null),
      byTitle: Object.create(null)
    };

    function addStateEpisode(id, p, title, altTitle, cid, aid, mapBvid, mapAid) {
      if (!id) return null;
      p = normalizeP(p);
      var key = videoKey("/video/" + id, p);
      var rec = byKey[key];
      if (!rec) {
        rec = {
          id: id,
          p: p,
          key: key,
          href: "/video/" + id + (p ? "?p=" + p : ""),
          title: biliNormTitle(title || altTitle || "")
        };
        byKey[key] = rec;
        episodes.push(rec);
      }
      if (cid && !index.byCid[String(cid)]) index.byCid[String(cid)] = rec;
      if (aid && mapAid && !index.byAid[String(aid)]) index.byAid[String(aid)] = rec;
      if (mapBvid && !index.byBvid[String(id)]) index.byBvid[String(id)] = rec;
      var titles = [title, altTitle];
      for (var t = 0; t < titles.length; t++) {
        var tk = biliTitleKey(titles[t]);
        if (tk && !index.byTitle[tk]) index.byTitle[tk] = rec;
      }
      return rec;
    }

    // UGC 合集：每集是独立 BV，data-key 通常已是 bvid，但保留 cid / aid / 标题索引兜底
    if (season && Array.isArray(season.sections)) {
      for (var sc = 0; sc < season.sections.length; sc++) {
        var eps = (season.sections[sc] && season.sections[sc].episodes) || [];
        for (var ei = 0; ei < eps.length; ei++) {
          var ep = eps[ei];
          if (!ep || !ep.bvid) continue;
          addStateEpisode(ep.bvid, null, ep.title || ep.long_title, ep.long_title,
            ep.cid, ep.aid, true, true);
        }
      }
    }

    // 多 P 视频：每页共享同一个 bvid，必须用 pg.cid 与 p 区分；多 P 下不写 byBvid /
    // byAid（否则最后一页会覆盖先前页），改由 cid + 标题定位。
    var multiPage = pages.length > 1;
    for (var pi = 0; pi < pages.length; pi++) {
      var pg = pages[pi];
      if (!pg || !vd.bvid) continue;
      addStateEpisode(vd.bvid, pg.page > 1 ? String(pg.page) : null,
        pg.part || ("P" + pg.page), null, pg.cid, vd.aid, !multiPage, !multiPage);
    }
    biliStateCache = { sig: sig, episodes: episodes, index: index };
    return biliStateCache;
  }

  function resolvePodItemIdentity(elm, stateIndex) {
    if (!elm) return { id: null, p: null, title: "" };
    var title = biliPodItemTitle(elm);
    var id = elm.getAttribute ? (elm.getAttribute("data-key") || elm.getAttribute("data-bvid")) : null;
    var p = null;
    var anchor = null;
    var fromAnchor = false;
    if (elm.matches && elm.matches('a[href*="/video/"]')) anchor = elm;
    else if (elm.querySelector) anchor = elm.querySelector('a[href*="/video/"]');
    if (anchor) {
      var href = anchor.getAttribute("href") || "";
      try {
        var u = new URL(href, location.origin);
        var hrefId = videoIdFromPath(u.pathname);
        if (hrefId) {
          id = hrefId;
          p = normalizeP(u.searchParams.get("p"));
          fromAnchor = true;
        }
      } catch (e) { /* ignore */ }
    }
    if (!id) return { id: null, p: p, title: title };
    var raw = String(id).split("?")[0];
    var stateEp = null;
    if (stateIndex && !fromAnchor) {
      stateEp = stateIndex.byCid[raw] || stateIndex.byAid[raw] ||
        stateIndex.byBvid[raw] || stateIndex.byTitle[biliTitleKey(title)];
    }
    if (stateEp) {
      return { id: stateEp.id, p: stateEp.p, title: title || stateEp.title };
    }
    return { id: videoIdFromPath("/video/" + raw) || raw, p: p, title: title };
  }

  // 从侧栏「视频选集」DOM 读取
  // 策略一：B站选集条目元素（.video-pod__item / .video-section-list-item）
  // 策略二：合集容器内的链接元素（兼容旧版 DOM）
  function scanDomEpisodes(out) {
    var pod = findBiliPod();
    if (!pod) return;
    var stateIndex = biliStateInfo().index;
    var items = pod.querySelectorAll(".video-pod__item, .video-section-list-item");
    var seen = 0;
    for (var i = 0; i < items.length; i++) {
      var elm = items[i];
      var ident = resolvePodItemIdentity(elm, stateIndex);
      if (!ident.id) continue;
      var key = videoKey("/video/" + ident.id, ident.p);
      seen++;
      if (out[key]) continue; // 已收集过：跳过昂贵的 textContent 子树读取
      addEpisode(out, ident.id, ident.p, ident.title);
    }
    if (seen > 0) return; // 策略一已命中：跳过锚点兜底的全量二次扫描（性能热点）
    var anchors = pod.querySelectorAll('a[href*="/video/"]');
    for (var j = 0; j < anchors.length; j++) {
      var raw = anchors[j].getAttribute("href") || "";
      if (!raw || raw.indexOf("javascript:") === 0) continue;
      var u = null;
      try { u = new URL(raw, location.origin); } catch (e) { continue; }
      if (u.hostname !== location.hostname) continue;
      var aid = videoIdFromPath(u.pathname);
      if (!aid) continue;
      var ap = null;
      try { ap = normalizeP(u.searchParams.get("p")); } catch (e) { /* ignore */ }
      var atitle = biliPodItemTitle(anchors[j]);
      addEpisode(out, aid, ap, atitle);
    }
  }

  // 从页面数据读取合集/分P（DOM 失效时的兜底数据源）
  function scanInitialStateEpisodes(out) {
    var episodes = biliStateInfo().episodes;
    for (var i = 0; i < episodes.length; i++) {
      addEpisode(out, episodes[i].id, episodes[i].p, episodes[i].title);
    }
  }

  // 汇总选集：DOM 优先（跟随 SPA 实时变化），不足两条时用页面数据兜底
  function collectEpisodes() {
    var out = {};
    scanDomEpisodes(out);
    var count = Object.keys(out).length;
    if (count < 2) {
      var domSnapshot = {};
      for (var k in out) { if (Object.prototype.hasOwnProperty.call(out, k)) domSnapshot[k] = out[k]; }
      scanInitialStateEpisodes(out);
      if (Object.keys(out).length < Object.keys(domSnapshot).length) {
        out = domSnapshot; // 兜底数据反而更少时，保留 DOM 结果
      }
    }
    var list = [];
    for (var key in out) { if (Object.prototype.hasOwnProperty.call(out, key)) list.push(out[key]); }
    return list;
  }

  /* ---------------- 播放顺序数据层 ---------------- */
  var biliOrder = null;          // 当前播放顺序
  var biliOrderSig = null;       // 合集指纹（选集 key 排序串），用于识别合集切换
  var orderMode = "original";    // "original" | "custom"（用户点过随机后为 custom）
  var BILI_SESSION_KEY = "wb_bili_shuffle_session_v1"; // 随机顺序会话存储（sessionStorage，标签页隔离）
  var BILI_RELOAD_EVERY = 10;    // 每连播 N 集整页换血一次，回收 B 站播放器原地 reload 累积的内存
  var biliAutoSwitchCount = 0;   // 本次随机会话已自动连播的集数（跨整页刷新累计）

  function loadBiliSession() {
    try { return JSON.parse(sessionStorage.getItem(BILI_SESSION_KEY) || "null"); }
    catch (e) { return null; }
  }

  function saveBiliSession() {
    try {
      if (!biliOrder || !biliOrderSig) return;
      sessionStorage.setItem(BILI_SESSION_KEY, JSON.stringify({
        sig: biliOrderSig,
        mode: orderMode,
        count: biliAutoSwitchCount,
        order: biliOrder.map(function (e) { return e.key; })
      }));
    } catch (e) { /* ignore */ }
  }

  function clearBiliSession() {
    try { sessionStorage.removeItem(BILI_SESSION_KEY); } catch (e) { /* ignore */ }
  }

  function isSubsetOf(eps, order) {
    var keys = {};
    order.forEach(function (e) { keys[e.key] = 1; });
    return eps.every(function (e) { return keys[e.key]; });
  }

  // 刷新合集顺序数据：同一合集保留自定义顺序；切到新合集则重建，
  // 并尝试从 sessionStorage 恢复上一次页面会话的随机顺序（整页换血后续播）
  function refreshBiliOrder() {
    if (!isBiliVideoPage()) return;
    var eps = collectEpisodes();
    if (eps.length < 2) return; // 没有可控制的合集/分P 列表
    if (biliOrder && isSubsetOf(eps, biliOrder)) return; // 列表尚未渲染完整（子集），保持现状
    var sig = eps.map(function (e) { return e.key; }).sort().join("|");
    if (biliOrderSig === sig) return;
    biliOrderSig = sig;
    biliOrder = eps.slice();
    orderMode = "original";
    var saved = loadBiliSession();
    if (saved && saved.sig === sig && saved.mode === "custom" && Array.isArray(saved.order)) {
      var byKey = {};
      eps.forEach(function (e) { byKey[e.key] = e; });
      var restored = [];
      saved.order.forEach(function (k) { if (byKey[k]) restored.push(byKey[k]); });
      // 顺序必须完整覆盖当前合集（且与保存时条数一致）才恢复，防合集更新后错序
      if (restored.length === eps.length && restored.length === saved.order.length) {
        biliOrder = restored;
        orderMode = "custom";
        biliAutoSwitchCount = typeof saved.count === "number" ? saved.count : 0;
        reorderPodDOM(biliOrder); // 侧栏同步为恢复的顺序（列表未渲染完时静默失败，不影响播放顺序）
      } else {
        clearBiliSession();
      }
    }
  }

  function ensureOrderReady() {
    refreshBiliOrder();
    if (!biliOrder || biliOrder.length < 2) {
      toast("未找到可控制的合集/分P 列表");
      return false;
    }
    return true;
  }

  function biliShuffleAct() {
    if (!ensureOrderReady()) return;
    biliOrder = shuffleOf(biliOrder);
    // 当前正在播放的视频置顶，其余打乱后排在它后面（播完自动接随机连播）
    var idx = currentOrderIndex();
    if (idx > 0) {
      var cur = biliOrder.splice(idx, 1)[0];
      biliOrder.unshift(cur);
    }
    orderMode = "custom";
    biliAutoSwitchCount = 0; // 新的随机会话从零计数
    saveBiliSession();
    var domOk = reorderPodDOM(biliOrder);
    if (domOk) scrollPodToTop(); // 置顶后把列表滚动位置带回顶部，让新顺序立即可见
    toast(domOk
      ? "已随机打乱合集顺序，当前视频置顶，播完后按新顺序连播"
      : "顺序已打乱（当前视频置顶，侧栏列表暂无法重排），播完后按新顺序连播");
  }

  // 把合集列表滚动位置复位到顶部（当前视频条目已置顶在首位）。
  // 旧实现只从 .video-pod 向上找，但 B 站真实滚动容器常是 pod 的内部子元素
  // （如 .video-pod__list，pod 自身是 overflow:hidden 外壳）而漏找。
  // 改为从置顶后的第一条目向上遍历祖先链——真实滚动容器一定在该条目的
  // 祖先链上（pod 内或外层都可能），把链上所有可滚动容器全部归零。
  function scrollPodToTop() {
    var items = getPodItems();
    if (!items.length) return;
    var node = items[0].el;
    var hops = 0;
    while (node && node.nodeType === 1 && node !== document.body && hops < 15) {
      var st = null;
      try { st = window.getComputedStyle(node); } catch (e) { st = null; }
      if (st && (st.overflowY === "auto" || st.overflowY === "scroll" || st.overflowY === "overlay") &&
          node.scrollHeight > node.clientHeight + 2) {
        node.scrollTop = 0;
      }
      node = node.parentNode;
      hops++;
    }
  }

  // 在合集头部注入「随机播放」按钮（B站改版重渲染后由定时任务自动重建）
  function ensurePodButtons() {
    if (!isBiliVideoPage()) return;
    var pod = findBiliPod();
    var staleBar = document.getElementById("wb-playlist-controls"); // 更早版本的三按钮容器，顺手清理
    var old = document.getElementById("wb-shuffle-btn");
    if (!isModuleEnabledHere("biliRandom") || !pod || !biliOrder || biliOrder.length < 2) {
      if (old && old.parentNode) old.parentNode.removeChild(old);
      if (staleBar && staleBar.parentNode) staleBar.parentNode.removeChild(staleBar);
      return;
    }
    // 注入位置优先级：header-top 右侧控件区（展开/收起按钮左边，不与标题抢宽度，
    // 标题再长也只是自身省略）→ 左侧标题区 → 整个 pod 顶部兜底
    var top = pod.querySelector(".video-pod__header .header-top");
    var right = top ? top.querySelector(".right") : null;
    var left = top ? top.querySelector(".left") : null;
    var header = right || left || pod.querySelector(".video-pod__header") || pod;

    var existing = pod.querySelector(".wb-shuffle-btn");
    if (existing && existing.parentNode === header) return; // 已注入在目标位置
    if (existing && existing.parentNode) existing.parentNode.removeChild(existing);
    if (old && old.parentNode) old.parentNode.removeChild(old); // 清理游离的旧按钮
    if (staleBar && staleBar.parentNode) staleBar.parentNode.removeChild(staleBar);

    var btn = createShuffleButton({
      id: "wb-shuffle-btn",
      className: "view-mode wb-shuffle-btn",
      title: "随机打乱合集播放顺序（当前视频置顶，播完后按新顺序连播）",
      iconSize: 16,
      textClass: "wb-shuffle-text",
      marginLeft: right ? 4 : 10,
      onClick: biliShuffleAct
    });
    if (header === pod) {
      // 找不到头部容器时，插入到选集列表顶部
      var wrap = document.createElement("div");
      wrap.style.cssText = "padding:4px 8px;";
      wrap.appendChild(btn);
      pod.insertBefore(wrap, pod.firstChild);
    } else if (header === right) {
      var expand = header.querySelector(".pod-expand-btn");
      if (expand && expand.parentNode === header) header.insertBefore(btn, expand);
      else header.appendChild(btn);
    } else {
      header.appendChild(btn);
    }
  }

  // 获取侧栏选集条目元素：新版多 P 的 data-key 可能是 cid / 哈希，统一解析为
  // 真实的 BV + p，保证与播放顺序、地址栏及点击目标一致
  function getPodItems() {
    var pod = findBiliPod();
    if (!pod) return [];
    var stateIndex = biliStateInfo().index;
    var els = pod.querySelectorAll(".video-pod__item, .video-section-list-item");
    var out = [];
    for (var i = 0; i < els.length; i++) {
      var elm = els[i];
      if (elm.id === "wb-shuffle-btn") continue;
      var ident = resolvePodItemIdentity(elm, stateIndex);
      if (!ident.id) continue;
      out.push({
        el: elm,
        id: ident.id,
        p: ident.p,
        key: videoKey("/video/" + ident.id, ident.p)
      });
    }
    return out;
  }

  // 把侧栏 DOM 顺序同步为指定顺序。
  // 用 DocumentFragment 一次性插入：逐条 appendChild 会让列表在整个重排过程中
  // 反复经历「少一条 → 多一条」的树变更，几百集的合集上会明显拖慢且让站点的
  // MutationObserver 反复触发；先攒进片段再整体挂上去，只有一次可见变更。
  function reorderPodDOM(order) {
    var items = getPodItems();
    if (items.length < 2) return false;
    var list = null;
    try { list = items[0].el.parentNode; } catch (e) { list = null; }
    if (!list) return false;
    var byKey = {}, byId = {};
    items.forEach(function (it) {
      byKey[it.key] = it.el;
      if (!byId[it.id]) byId[it.id] = it.el;
    });
    var frag = document.createDocumentFragment();
    var moved = 0;
    order.forEach(function (ep) {
      var node = byKey[ep.key] || byId[ep.id];
      if (!node) return;
      frag.appendChild(node); // 从原位置摘下来，暂存到片段里
      moved++;
    });
    if (moved) list.appendChild(frag); // 一次挂载，顺序即 order
    return moved >= 2;
  }

  /* ---------------- 播放导航层（合作式接管） ---------------- */
  var lastNavKey = null, lastNavTime = 0;

  // 跳转到指定集：优先官方 player.reload({bvid})（SPA 免刷新），
  // 带 p 参数或 reload 不可用时模拟点击侧栏条目，最后才整页跳转
  function navigateToEpisode(ep) {
    var now = Date.now();
    if (ep.key === lastNavKey && now - lastNavTime < 2000) return; // 去重（ended 与 next 可能同时触发）
    lastNavKey = ep.key;
    lastNavTime = now;

    // 内存防崩：player.reload 原地加载会让 B 站播放器内存持续累积（弹幕/缓冲/DOM），
    // 长挂机会把整机拖入内存交换。每连播 N 集强制整页跳转一次「换血」，
    // 页面重载后按 sessionStorage 持久化的随机顺序无缝续播。
    biliAutoSwitchCount++;
    var fullReload = biliAutoSwitchCount >= BILI_RELOAD_EVERY;
    if (fullReload) biliAutoSwitchCount = 0;
    saveBiliSession();

    // 只有拿到真实 BV 号且无分 P 参数时才直接调用 player.reload；多 P 页的
    // data-key 是 cid，直接作为 bvid 传入会静默失败，交给侧栏点击走站点 SPA。
    var canReload = !fullReload && !ep.p && /^BV[0-9A-Za-z]+$/.test(String(ep.id || ""));
    if (canReload) {
      var p = null;
      try { p = unsafeWindow.player; } catch (e) { /* ignore */ }
      if (p && typeof p.reload === "function") {
        try { p.reload({ bvid: ep.id }); return; } catch (e) { /* 走兜底 */ }
      }
    }
    if (!fullReload && spaNavigateTo(ep)) return;
    location.href = location.origin + ep.href; // SPA 兜底或整页换血：新页面按持久化顺序续播
  }

  // 模拟点击侧栏目标条目，交给 B 站自身 SPA 逻辑切换视频
  function spaNavigateTo(ep) {
    try {
      var items = getPodItems();
      var target = null;
      for (var i = 0; i < items.length; i++) {
        if (items[i].key === ep.key) { target = items[i].el; break; }
      }
      if (!target) {
        for (var j = 0; j < items.length; j++) {
          if (items[j].id === ep.id &&
              (items[j].p || null) === (ep.p || null)) { target = items[j].el; break; }
        }
      }
      if (!target) {
        for (var k = 0; k < items.length; k++) {
          if (items[k].id === ep.id) { target = items[k].el; break; }
        }
      }
      if (!target) return false;
      var a = target.matches && target.matches('a[href]') ? target : target.querySelector('a[href]');
      (a || target).click();
      return true;
    } catch (e) { return false; }
  }

  function currentOrderIndex() {
    if (!biliOrder) return -1;
    var curKey = currentVideoKey();
    for (var i = 0; i < biliOrder.length; i++) {
      if (biliOrder[i].key === curKey) return i;
    }
    var curId = videoIdFromPath(curKey.split("?")[0]);
    if (curId) {
      for (var j = 0; j < biliOrder.length; j++) {
        if (biliOrder[j].id === curId) return j;
      }
    }
    // 页面状态缺失时用当前激活条目兜底：先按 cid / aid / 标题还原身份，
    // 再退回 DOM 原始 data-key，避免多 P 或哈希键导致永远匹配不到当前集
    var active = document.querySelector(
      ".video-pod__item.active, .video-pod .simple-base-item.active");
    var activeEl = active && active.closest ? active.closest(".video-pod__item") : null;
    if (activeEl) {
      var ident = resolvePodItemIdentity(activeEl, biliStateInfo().index);
      if (ident.id) {
        var activeKey = videoKey("/video/" + ident.id, ident.p);
        for (var a = 0; a < biliOrder.length; a++) {
          if (biliOrder[a].key === activeKey) return a;
        }
        for (var b = 0; b < biliOrder.length; b++) {
          if (biliOrder[b].id === ident.id &&
              (biliOrder[b].p || null) === (ident.p || null)) return b;
        }
      }
      var raw = activeEl.getAttribute("data-key") || activeEl.getAttribute("data-bvid");
      if (raw) {
        for (var c = 0; c < biliOrder.length; c++) {
          if (biliOrder[c].id === raw) return c;
        }
      }
    }
    return -1;
  }

  // player.next/prev 的替换实现：自定义顺序启用时按 biliOrder 导航，
  // 否则回退 B 站原生方法（行为与默认完全一致）
  function biliNavigate(direction, origFn, self, args) {
    if (isModuleEnabledHere("biliRandom") && orderMode === "custom" &&
        biliOrder && biliOrder.length > 1) {
      var idx = currentOrderIndex();
      if (idx !== -1) {
        var n = direction === "next" ? idx + 1 : idx - 1;
        if (n >= 0 && n < biliOrder.length) navigateToEpisode(biliOrder[n]);
        return false; // 已到合集边界，停在当前视频
      }
    }
    if (typeof origFn === "function") {
      try { return origFn.apply(self || null, args || []); } catch (e) { /* ignore */ }
    }
    return false;
  }

  // 覆写 window.player.next/prev（播放器实例重建后由定时任务自动重挂）
  function overrideBiliPlayerNav() {
    patchPlayerNav("Pod",
      function (orig, self, args) { return biliNavigate("next", orig, self, args); },
      function (orig, self, args) { return biliNavigate("prev", orig, self, args); });
  }

  // 自动连播兜底：视频播放结束时按自定义顺序继续（仅 custom 模式生效）
  function hookBiliVideoEnded() {
    hookVideoEnded("wbEndedHooked", function () {
      if (isModuleEnabledHere("biliRandom") && orderMode === "custom") {
        biliNavigate("next", null, null, null);
      }
    });
  }

  /* ---------------- 注册到 B 站调度 ---------------- */
  var biliLastFullScan = 0;      // 上次全量选集扫描时间（扫描降频，避免长挂机时 GC/CPU 压力累积）
  var BILI_FULL_SCAN_MS = 5000;  // 全量扫描最小间隔；换集/路由变化时由路由刷新立即补扫

  registerBiliPage({
    match: isBiliVideoPage,
    onRoute: function () {
      refreshBiliOrder();
      biliLastFullScan = Date.now();
      ensurePodButtons();
      overrideBiliPlayerNav();
    },
    onTick: function () {
      ensurePodButtons();
      overrideBiliPlayerNav();
      hookBiliVideoEnded();
      if (!document.hidden && Date.now() - biliLastFullScan >= BILI_FULL_SCAN_MS) {
        biliLastFullScan = Date.now();
        refreshBiliOrder();
      }
    }
  });

  /* ==========================================================
   * 十、B站视频列表播放页随机播放（/list/<mid>，modules.biliRandom 场景二）
   * ----------------------------------------------------------
   * 列表播放页右侧「UP主的全部视频」面板，B 站只提供 顺序/倒序 两种顺序，
   * 没有随机。这里在面板头部（顺序播放图标右侧）注入「随机播放」：
   *   - 数据层：medialist/resource/list 接口按 cursor 翻页拉全量（40/页），
   *     打乱后写入 sessionStorage；结果另存 localStorage 缓存，二次点击秒开
   *   - 播放层：当前集置顶并作为起点，接管 video.ended 与 player.next/prev，
   *     按打乱后的顺序整页跳转续播（列表页切换视频只有 URL 一条可靠通路）
   * ========================================================== */
  var BILI_LIST_STATE_KEY = "wb_bili_list_shuffle_v1";  // 播放顺序会话状态（sessionStorage）
  var BILI_LIST_CACHE_PREFIX = "wb_bili_list_cache_v1_"; // 全量列表缓存（localStorage，按 mid 分键）
  var BILI_LIST_CACHE_TTL = 12 * 3600 * 1000;            // 缓存有效期 12 小时
  var BILI_LIST_CACHE_MAX = 10;                          // 同时保留的份数上限，超出按时间淘汰
  var BILI_LIST_PS = 40;          // 接口单页上限（>40 报 -400）
  var BILI_LIST_MAX_PAGES = 120;  // 最多 4800 条，防异常接口把循环拖死
  var BILI_LIST_GAP_MS = 40;      // 翻页间隔，避免高频请求触发风控
  var BILI_LIST_FETCH_TIMEOUT_MS = 15000;
  var listStateLoaded = false;
  var listStateCached = null;

  function isBiliListPage() {
    return location.hostname === "www.bilibili.com" && /^\/list\/\d+/.test(location.pathname);
  }

  // 当前正在播放的集：面板条目的 active 标记最准（B 站就地切集时不改 URL），
  // 面板未渲染时退回 URL 的 bvid 参数
  function listActiveBvid() {
    var act = document.querySelector(".siglep-active");
    var item = act && act.closest ? act.closest(".action-list-item-wrap") : null;
    var key = item && item.getAttribute("data-key");
    if (key) return key;
    try { return new URLSearchParams(location.search).get("bvid"); } catch (e) { return null; }
  }

  function listTotalCount() {
    var el = document.querySelector(".list-count");
    var m = el && (el.textContent || "").match(/\/\s*(\d+)\s*$/);
    return m ? parseInt(m[1], 10) : 0;
  }

  function loadListState(mid) {
    if (!listStateLoaded) {
      listStateLoaded = true;
      try {
        listStateCached = JSON.parse(sessionStorage.getItem(BILI_LIST_STATE_KEY) || "null");
      } catch (e) {
        listStateCached = null;
      }
    }
    var st = listStateCached;
    if (!(st && st.active && Array.isArray(st.order) && st.order.length)) return null;
    if (mid && st.mid !== mid) return null;
    return st;
  }

  function saveListState(st) {
    listStateLoaded = true;
    listStateCached = st;
    try { sessionStorage.setItem(BILI_LIST_STATE_KEY, JSON.stringify(st)); } catch (e) { /* 配额/隐私模式 */ }
  }

  function clearListState() {
    listStateLoaded = true;
    listStateCached = null;
    try { sessionStorage.removeItem(BILI_LIST_STATE_KEY); } catch (e) { /* ignore */ }
  }

  // 缓存是「每个 UP 主一个键」，单份最大约 50KB（4800 个 bvid）。TTL 只表示
  // 「不再使用」，不清掉的话每换一个 UP 主就永久多占一份，攒够几十个会把 5MB
  // 配额吃满，之后连 sessionStorage 的随机顺序都可能写不进去。所以写入前按
  // 「过期 + 份数上限」主动淘汰；配额真满时再退一步只保留当前这份。
  function pruneListCache(keepMid, keepCount) {
    var limit = (typeof keepCount === "number") ? keepCount : BILI_LIST_CACHE_MAX - 1;
    try {
      var entries = [];
      for (var i = 0; i < localStorage.length; i++) {
        var key = localStorage.key(i);
        if (!key || key.indexOf(BILI_LIST_CACHE_PREFIX) !== 0) continue;
        if (key === BILI_LIST_CACHE_PREFIX + keepMid) continue; // 本次要写的那份不动
        var at = 0;
        try { at = (JSON.parse(localStorage.getItem(key)) || {}).at || 0; } catch (e) { at = 0; }
        entries.push({ key: key, at: at });
      }
      entries.sort(function (a, b) { return a.at - b.at; }); // 旧 → 新
      var kept = 0;
      for (var j = entries.length - 1; j >= 0; j--) {
        if (kept >= limit || Date.now() - entries[j].at > BILI_LIST_CACHE_TTL) {
          localStorage.removeItem(entries[j].key);
        } else {
          kept++;
        }
      }
    } catch (e) { /* 隐私模式 / 存储被禁用时忽略 */ }
  }

  function loadListCache(mid) {
    var key = BILI_LIST_CACHE_PREFIX + mid;
    try {
      var c = JSON.parse(localStorage.getItem(key) || "null");
      if (!c || !Array.isArray(c.items) || c.items.length < 2) return null;
      if (Date.now() - (c.at || 0) > BILI_LIST_CACHE_TTL) {
        try { localStorage.removeItem(key); } catch (e2) { /* ignore */ } // 顺手清掉过期项
        return null;
      }
      return c.items;
    } catch (e) { return null; }
  }

  function saveListCache(mid, items) {
    var key = BILI_LIST_CACHE_PREFIX + mid;
    var payload = JSON.stringify({ at: Date.now(), items: items });
    pruneListCache(mid);
    try { localStorage.setItem(key, payload); return; } catch (e) { /* 配额不足：清到只剩当前再试一次 */ }
    try {
      pruneListCache(mid, 0);
      localStorage.setItem(key, payload);
    } catch (e2) { /* 仍然失败只影响下次读取速度，不影响播放 */ }
  }

  function listAbortError() {
    var e = new Error("aborted");
    e.name = "AbortError";
    return e;
  }

  function listDelay(ms, signal) {
    return new Promise(function (resolve) {
      if (signal && signal.aborted) { resolve(false); return; }
      var settled = false, timer = null;
      function finish(ok) {
        if (settled) return;
        settled = true;
        if (timer) clearTimeout(timer);
        if (signal) signal.removeEventListener("abort", onAbort);
        resolve(ok);
      }
      function onAbort() { finish(false); }
      if (signal) signal.addEventListener("abort", onAbort, { once: true });
      timer = setTimeout(function () { finish(true); }, ms);
    });
  }

  // 拉一页列表：带超时与外层取消信号，返回接口 JSON
  function fetchListChunk(mid, offset, signal) {
    var url = "https://api.bilibili.com/x/v1/medialist/resource/list?type=1&biz_id=" + mid +
      "&otype=2&ps=" + BILI_LIST_PS + "&direction=false&desc=true&sort_field=1&tid=0&with_current=true" +
      (offset === null || offset === undefined ? "" : "&offset=" + offset);
    return new Promise(function (resolve, reject) {
      var settled = false, controller = null, timer = null;
      function cleanup() {
        if (timer) { clearTimeout(timer); timer = null; }
        if (signal) signal.removeEventListener("abort", onAbort);
      }
      function settle(fn, value) {
        if (settled) return;
        settled = true;
        cleanup();
        fn(value);
      }
      function onAbort() {
        if (controller) {
          try { controller.abort(); } catch (e) { /* ignore */ }
        }
        settle(reject, listAbortError());
      }
      if (signal && signal.aborted) {
        settle(reject, listAbortError());
        return;
      }
      if (typeof AbortController === "function") controller = new AbortController();
      if (signal) signal.addEventListener("abort", onAbort, { once: true });
      timer = setTimeout(function () {
        if (controller) {
          try { controller.abort(); } catch (e) { /* ignore */ }
        }
        settle(reject, new Error("list fetch timeout"));
      }, BILI_LIST_FETCH_TIMEOUT_MS);
      var opts = { credentials: "include" };
      if (controller) opts.signal = controller.signal;
      fetch(url, opts).then(function (r) {
        if (!r || !r.ok) throw new Error("HTTP " + (r && r.status));
        return r.json();
      }).then(function (j) {
        settle(resolve, j);
      }, function (e) {
        settle(reject, e);
      });
    });
  }

  // 按 cursor 逐页拉全量（接口只认 nextOffset，无法按页码并发）。
  // 返回 { complete, reason, items }：只有完整读完才允许打乱，避免拿半截列表覆盖用户顺序。
  function fetchListAll(mid, onProgress, signal) {
    var items = [], seen = Object.create(null), offset = null, pages = 0, retry = 0;
    return new Promise(function (resolve) {
      function finish(complete, reason) {
        resolve({ complete: !!complete, reason: reason || "", items: items.slice() });
      }
      function aborted() {
        return !!(signal && signal.aborted);
      }
      function step() {
        if (aborted()) { finish(false, "aborted"); return; }
        fetchListChunk(mid, offset, signal).then(function (j) {
          if (aborted()) { finish(false, "aborted"); return; }
          if (!j || j.code !== 0) {
            if (retry++ < 2) {
              listDelay(600, signal).then(function (go) {
                if (go) step();
                else finish(false, "aborted");
              });
              return;
            }
            finish(false, "api");
            return;
          }
          retry = 0;
          pages++;
          var d = j.data || {}, ml = d.mediaList || [];
          for (var i = 0; i < ml.length; i++) {
            var bv = ml[i] && ml[i].bv_id;
            if (!bv || seen[bv]) continue;
            seen[bv] = 1;
            items.push(bv);
          }
          if (onProgress) wbSafeRun("biliRandom", function () { onProgress(items.length); });
          if (!ml.length || !d.hasMore) { finish(true); return; }
          if (pages >= BILI_LIST_MAX_PAGES) { finish(false, "limit"); return; }
          offset = d.nextOffset;
          listDelay(BILI_LIST_GAP_MS, signal).then(function (go) {
            if (go) step();
            else finish(false, "aborted");
          });
        }, function (e) {
          if (aborted() || (e && e.name === "AbortError")) {
            finish(false, "aborted");
            return;
          }
          if (retry++ < 2) {
            listDelay(800, signal).then(function (go) {
              if (go) step();
              else finish(false, "aborted");
            });
            return;
          }
          finish(false, "network");
        });
      }
      step();
    });
  }

  // 打乱顺序：当前集置顶（不打断正在看的视频），其余用洗牌结果
  function startListShuffle(items, mid, currentBvid) {
    var targetMid = mid || listMid();
    if (!targetMid) return false;
    var cur = currentBvid === undefined ? listActiveBvid() : currentBvid;
    var pool = items.slice();
    var head = null;
    for (var i = 0; i < pool.length; i++) {
      if (pool[i] === cur) { head = pool.splice(i, 1)[0]; break; }
    }
    pool = shuffleOf(pool);
    var order = (head ? [head] : []).concat(pool);
    saveListState({ mid: targetMid, active: true, at: Date.now(), order: order });
    updateListButton();
    toast("已随机打乱 " + order.length + " 集，本集播完按随机顺序继续");
    return true;
  }

  var listFetching = false; // 读取中标记：避免连点触发多轮全量抓取
  var listFetchToken = 0;
  var listFetchController = null;

  function cancelBiliListFetch() {
    listFetchToken++;
    if (listFetchController) {
      try { listFetchController.abort(); } catch (e) { /* ignore */ }
      listFetchController = null;
    }
    listFetching = false;
  }

  function listShuffleAct() {
    if (!isBiliListPage() || listFetching) return;
    var mid = listMid();
    if (!mid) return;
    if (loadListState(mid)) {        // 已在随机中 → 再点一次关闭，恢复原生顺序
      clearListState();
      updateListButton();
      toast("已关闭随机播放，恢复 B 站顺序连播");
      return;
    }
    if (loadListState()) clearListState(); // 清除其它列表遗留的会话状态
    var cached = loadListCache(mid);
    if (cached) { startListShuffle(cached, mid, listActiveBvid()); return; }

    var total = listTotalCount();
    var lastAt = 0;
    var token = ++listFetchToken;
    var controller = typeof AbortController === "function" ? new AbortController() : null;
    listFetchController = controller;
    listFetching = true;
    toast(total > 1 ? "正在读取列表 0/" + total + "…" : "正在读取视频列表…");
    var signal = controller ? controller.signal : null;
    fetchListAll(mid, function (n) {
      if (!isBiliListPage() || listMid() !== mid) {
        cancelBiliListFetch();
        return;
      }
      var now = Date.now();
      if (now - lastAt < 500) return; // 节流：一次请求改一次文案就够
      lastAt = now;
      toast("正在读取列表 " + n + (total > n ? "/" + total : "") + "…");
    }, signal).then(function (result) {
      if (token !== listFetchToken) return; // 已取消或被新请求取代
      listFetching = false;
      if (listFetchController === controller) listFetchController = null;
      if (result.reason === "aborted") return;
      if (!isBiliListPage() || listMid() !== mid) return;
      if (!result.complete) {
        toast(result.reason === "limit"
          ? "视频列表超过读取上限，未启用随机播放"
          : "视频列表读取未完成，请稍后重试");
        return;
      }
      if (!result.items || result.items.length < 2) {
        toast("没有读到可播放的列表，请稍后重试");
        return;
      }
      saveListCache(mid, result.items);
      startListShuffle(result.items, mid, listActiveBvid());
    });
  }

  // 打乱顺序里的下一集；未启用 / 当前集不在顺序里 / 已到边界都返回 null
  function listNeighbor(step) {
    if (!isModuleEnabledHere("biliRandom")) return null;
    var st = loadListState(listMid());
    if (!st) return null;
    var i = st.order.indexOf(listActiveBvid());
    if (i === -1) return null;
    var n = i + step;
    return (n >= 0 && n < st.order.length) ? st.order[n] : null;
  }

  function listUrlForBvid(bvid) {
    var qs = null;
    try { qs = new URLSearchParams(location.search); } catch (e) { qs = null; }
    if (!qs) return "/list/" + listMid() + "?bvid=" + bvid;
    qs.set("bvid", bvid);
    qs["delete"]("oid"); // oid 交给页面按 bvid 自己解析，避免带上旧值
    var s = qs.toString();
    return location.pathname + (s ? "?" + s : "");
  }

  function listNavigate(bvid) {
    if (!bvid) return false;
    location.href = listUrlForBvid(bvid);
    return true;
  }

  // 播放器「下一集 / 上一集」按键：随机启用时改走打乱顺序
  function hookListPlayerNav() {
    patchPlayerNav("List",
      function (orig, self, args) {
        if (listNavigate(listNeighbor(1))) return undefined;
        return orig ? orig.apply(self, args) : undefined;
      },
      function (orig, self, args) {
        if (listNavigate(listNeighbor(-1))) return undefined;
        return orig ? orig.apply(self, args) : undefined;
      });
  }

  // 自动连播：播完时接管（捕获阶段先于页面自身的「顺序播下一集」）
  function hookListVideoEnded() {
    hookVideoEnded("wbListEnded", function () {
      listNavigate(listNeighbor(1));
    }, true);
  }

  function listButtonActive() {
    if (!isBiliListPage()) return false;
    return !!loadListState(listMid());
  }

  function updateListButton() {
    var btn = document.getElementById("wb-list-shuffle-btn");
    if (!btn) return;
    var on = listButtonActive();
    if (btn.__wbListShuffleOn === on) return;
    btn.__wbListShuffleOn = on;
    btn.style.color = on ? "#00a1d6" : "#61666d";
    btn.style.background = on ? "rgba(0,161,214,.1)" : "transparent";
    btn.title = on
      ? "随机播放中：本集播完按打乱顺序继续 · 再点一次关闭"
      : "随机打乱「UP主的全部视频」顺序，播完按新顺序连播";
    var txt = btn.querySelector(".wb-list-shuffle-text");
    if (txt) txt.textContent = on ? "随机中" : "随机播放";
  }

  // 列表播放页：按钮插在面板头部「顺序播放」图标之后（该行右侧留白处）
  function ensureListButton() {
    if (!isBiliListPage()) return;
    var hdr = document.querySelector(".action-list-header .header-left");
    var old = document.getElementById("wb-list-shuffle-btn");
    if (!isModuleEnabledHere("biliRandom") || !hdr) {
      if (old && old.parentNode) old.parentNode.removeChild(old);
      return;
    }
    if (old && old.parentNode === hdr) { updateListButton(); return; }
    if (old && old.parentNode) old.parentNode.removeChild(old);
    var btn = createShuffleButton({
      id: "wb-list-shuffle-btn",
      textClass: "wb-list-shuffle-text",
      radius: 4,
      marginLeft: 4,
      isActive: listButtonActive,
      onClick: listShuffleAct
    });
    var playOrder = hdr.querySelector(".list-playorder-btn");
    if (playOrder && playOrder.parentNode === hdr) hdr.insertBefore(btn, playOrder.nextSibling);
    else hdr.appendChild(btn);
    updateListButton();
  }

  // 从投稿页带 #wb-shuffle 过来时自动进入随机（当前集就是随机起点）
  var listHashHandled = false;
  function handleShuffleHash() {
    if (listHashHandled || !isBiliListPage()) return;
    if (location.hash.indexOf("wb-shuffle") === -1) return;
    listHashHandled = true;
    try { history.replaceState(null, "", location.pathname + location.search); } catch (e) { /* ignore */ }
    if (loadListState(listMid())) { updateListButton(); return; }
    listShuffleAct();
  }

  function listTick() {
    if (!isBiliListPage()) return;
    ensureListButton();
    hookListPlayerNav();
    hookListVideoEnded();
    handleShuffleHash();
    var st = loadListState();
    if (st && st.mid !== listMid()) { clearListState(); updateListButton(); }
  }

  registerBiliPage({
    match: isBiliListPage,
    onRoute: listTick,
    onTick: listTick
  });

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

  /* ==========================================================
   * 十八、B站视频页优化（配置命名空间 modules.biliWide）
   * ----------------------------------------------------------
   * B 站视频页（/video/）的右侧栏依次是 UP 主信息（up-panel-container）、
   * 弹幕列表（video-pod-above-modules）与视频选集 / 推荐（rcmd-tab）。
   *
   * 布局约定：
   *   - 默认仅显示视频，隐藏顶部标题 / UP 主行，并把播放器放大到铺满
   *     首屏可用高度（下方工具栏 / 简介 / 评论等保留在页面中，滚动可见）；
   *     关闭 videoOnly 后恢复「标题 + UP 主」72px 顶部区，UP 主卡片 64px
   *     并隐藏简介；
   *   - 播放器纯 16:9，隐藏底部观看人数 / 弹幕输入工具栏；
   *   - UP 主信息绝对定位在标题行右侧，节点本身不移动；
   *   - 视频始终独立居中；存在合集时默认不展开侧栏，只在右侧提供轻量「选集」入口；
   *   - 手动点击「选集」后，原生 .rcmd-tab 切换为贴视口右缘的浮层抽屉
   *     （280~320px，与右缘间距 10px），不参与布局，不影响视频尺寸与位置；
   *   - 抽屉顶边与播放器对齐、高度随内容自适应；长列表内部滚动；
   *   - 抽屉底栏吸底显示播放进度与「接下来播放」，短合集由底栏收束卡片；
   *   - 没有合集时不显示面板与「选集」入口，右侧内容全部隐藏。
   *
   * 合集面板不搬动站点节点（避免 SPA 重渲染出第二份合集）：只对重复的
   * 直接子合集打标隐藏；面板内部只用一层滚动条、标题吸顶、条目紧凑，
   * 展开时把当前集滚到可视区域中间。
   * ========================================================== */
  var BILI_WIDE_STYLE_ID = "wb-bili-wide-style";
  var BILI_WIDE_UI_ID = "wb-bili-ui";
  var BILI_WIDE_TOGGLE_ID = "wb-bili-drawer-toggle";
  var BILI_WIDE_CLOSE_ID = "wb-bili-drawer-close";
  var BILI_WIDE_HAS_ATTR = "data-wb-bili-has";
  var BILI_WIDE_OPEN_ATTR = "data-wb-bili-drawer";
  var BILI_WIDE_DUP_ATTR = "data-wb-bili-dup";
  var BILI_WIDE_HEADER_ATTR = "data-wb-bili-header";
  // 右侧栏 UP 主面板宽度与贴边间距：标题行按两者之和留白，才能与视频区同宽
  var BILI_WIDE_UP_WIDTH = 350;
  var BILI_WIDE_UP_GAP = 10;
  var BILI_WIDE_TITLE_PAD = BILI_WIDE_UP_WIDTH + 2 * BILI_WIDE_UP_GAP;
  var BILI_WIDE_ASPECT = "16/9";
  var BILI_WIDE_ASPECT_FACTOR = 16 / 9;
  var BILI_WIDE_VH_COEF = (100 * BILI_WIDE_ASPECT_FACTOR).toFixed(2);
  var BILI_WIDE_CLEAN_RESERVE = 190;
  var BILI_WIDE_CINEMA_RESERVE = 70;
  var BILI_WIDE_CLEAN_MAX = 1800;
  var BILI_WIDE_CINEMA_MAX = 1920;
  var BILI_WIDE_CLEAN_VW = 78;
  var BILI_WIDE_CINEMA_VW = 88;
  // 仅视频模式首帧兜底：标题 / UP 主隐藏后顶部只剩导航栏（约 64px），
  // 播放器按视口可用高度铺满首屏，DOM 就绪后由 applyBiliWideLayout 按实测位置修正
  var BILI_WIDE_ONLY_RESERVE = 64;
  // 合集抽屉贴视口右缘：宽度 280~320px，默认收起，不参与视频布局，
  // 视频始终独立居中；手动点击「选集」时才以浮层展开
  var BILI_WIDE_DRAWER_MIN_W = 280;
  var BILI_WIDE_DRAWER_MAX_W = 320;
  var BILI_WIDE_DRAWER_RIGHT = 10;
  var BILI_WIDE_COLLECTION_SEL =
    ".video-pod,.video-sections,.video-episode-info";
  var BILI_WIDE_PANEL_SEL =
    ":is(.rcmd-tab,.video-pod,.video-sections,.video-episode-info)";
  var BILI_WIDE_LAYOUT_VARS = [
    "--wb-bili-w",
    "--wb-bili-panel-top",
    "--wb-bili-panel-max-h",
    "--wb-bili-panel-w",
    "--wb-bili-panel-right",
    "--wb-bili-toggle-top",
    "--wb-bili-close-left"
  ];
  var BILI_WIDE_DEFAULTS = { layoutMode: "clean", videoOnly: true, videoWidth: 0 };
  var BILI_WIDE_SETTINGS = [
    {
      key: "layoutMode",
      label: "视频页布局模式：",
      type: "select",
      options: [
        { value: "clean", label: "清爽首屏（不自动滚动）" },
        { value: "cinema", label: "影院模式（自动滚动到播放器）" }
      ],
      hint: "清爽模式不自动滚动；影院模式自动滚到播放器"
    },
    {
      key: "videoOnly",
      label: "仅显示视频（默认隐藏标题与 UP 主，放大播放器铺满首屏）",
      type: "boolean",
      hint: "关闭后按当前布局模式恢复标题与 UP 主区域；下方工具栏 / 简介 / 评论始终保留，滚动即可查看"
    },
    {
      key: "videoWidth",
      label: "视频宽度 (px，0=自适应)：",
      min: 0,
      max: 2000,
      step: 10,
      hint: "0 = 按视口宽高自适应（仅视频模式铺满首屏可用空间）"
    }
  ];
  var biliWideDrawerOpen = false;
  var biliWidePanelDirty = true;
  var biliWidePanelScrollbarW = 0;
  var biliWidePanelEl = null;
  var biliWidePlayerWrapEl = null;
  var biliWideAppliedVars = Object.create(null);
  var biliWideCssCacheKey = null;
  var biliWideCssCache = "";

  function isBiliWideHost() {
    return location.hostname === "www.bilibili.com";
  }

  function isBiliWidePath() {
    return location.pathname.indexOf("/video/") === 0;
  }

  function biliWideMode(m) {
    return m && m.layoutMode === "cinema" ? "cinema" : "clean";
  }

  function biliWideVideoOnly(m) {
    return !m || m.videoOnly !== false;
  }

  function biliWideCurrentConfig() {
    return (config && config.modules && config.modules.biliWide) || BILI_WIDE_DEFAULTS;
  }

  function biliWideAdaptiveExpr(mode, unit, videoOnly) {
    var vw, reserve, maxW;
    if (videoOnly) {
      // 仅视频模式：不再受 78vw / 最大宽度限制，按视口可用高度铺满首屏
      vw = 100;
      reserve = mode === "cinema" ? 0 : BILI_WIDE_ONLY_RESERVE;
      maxW = 0;
    } else {
      vw = mode === "cinema" ? BILI_WIDE_CINEMA_VW : BILI_WIDE_CLEAN_VW;
      reserve = mode === "cinema" ? BILI_WIDE_CINEMA_RESERVE : BILI_WIDE_CLEAN_RESERVE;
      maxW = mode === "cinema" ? BILI_WIDE_CINEMA_MAX : BILI_WIDE_CLEAN_MAX;
    }
    var height = reserve > 0 ?
      "calc(" + BILI_WIDE_VH_COEF + unit + " - " +
        (reserve * BILI_WIDE_ASPECT_FACTOR).toFixed(1) + "px)" :
      "calc(" + BILI_WIDE_VH_COEF + unit + ")";
    return "max(560px,min(" + vw + "vw," + height +
      (maxW > 0 ? "," + maxW + "px" : "") + "))";
  }

  function biliWideCss(m) {
    var mode = biliWideMode(m);
    var videoOnly = biliWideVideoOnly(m);
    var w = parseFloat(m && m.videoWidth);
    var open = "html[" + BILI_WIDE_OPEN_ATTR + "=\"1\"]";
    var inner = ".video-container-v1 .right-container .right-container-inner";
    var panel = open + " " + inner + " > " + BILI_WIDE_PANEL_SEL;
    var rules = [
      // 顶栏内容被其它样式隐藏时，原生顶栏容器仍以 64px 占位；折叠空占位，
      // 标题 / UP 主行直接贴近页面顶部，让出的纵向空间全部留给播放器
      "html[" + BILI_WIDE_HEADER_ATTR + "=\"empty\"] #biliMainHeader{display:none!important;}",
      // 右侧栏其余内容不参与布局：UP 主信息保留在标题行原位
      inner + " > :not(.up-panel-container){display:none!important;}",
      // UP 主区块内部同样只保留 up-info-container：隐藏「创作团队」折叠面板
      // 与弹窗挂载点，避免它们在绝对定位容器里展开后盖住播放器
      inner + " > .up-panel-container > :not(.up-info-container){display:none!important;}",
      ".video-container-v1 .members-info-container,.video-container-v1 .members-info-v1{" +
        "display:none!important;}",
      inner + "{padding-bottom:0!important;position:static!important;overflow:visible!important;}",
      ".video-container-v1{position:relative!important;}",
      ".video-container-v1 .right-container{position:absolute!important;top:0!important;right:0!important;" +
        "width:" + BILI_WIDE_UP_WIDTH + "px!important;margin-left:0!important;z-index:3!important;}",
      ".video-container-v1 #viewbox_report{padding-right:" + BILI_WIDE_TITLE_PAD + "px!important;}",
      // 标题 / UP 主区：比原生紧凑，但保留 72px 的呼吸感
      ".video-container-v1 #viewbox_report{height:72px!important;min-height:72px!important;" +
        "padding-top:0!important;padding-bottom:0!important;box-sizing:border-box!important;" +
        "display:flex!important;flex-direction:column!important;justify-content:center!important;}",
      ".video-container-v1 #viewbox_report .video-info-title{height:24px!important;min-height:24px!important;}",
      ".video-container-v1 #viewbox_report .video-info-title-inner .video-title{" +
        "font-size:18px!important;line-height:24px!important;font-weight:600!important;}",
      ".video-container-v1 #viewbox_report .show-more-btn{width:20px!important;height:20px!important;}",
      ".video-container-v1 #viewbox_report .video-info-meta{margin-top:2px!important;height:20px!important;overflow:hidden!important;}",
      ".video-container-v1 #viewbox_report .video-info-detail-list{height:20px!important;font-size:13px!important;line-height:20px!important;}",
      ".video-container-v1 #viewbox_report .video-info-detail-list .item{margin-right:10px!important;}",
      ".video-container-v1 .right-container .up-panel-container{padding-top:4px!important;box-sizing:border-box!important;}",
      ".video-container-v1 .right-container .up-info-container{height:64px!important;min-height:64px!important;" +
        "padding:2px 0!important;box-sizing:border-box!important;}",
      ".video-container-v1 .right-container .up-info-container .up-description{display:none!important;}",
      ".video-container-v1 .right-container .up-info-container .up-info--right{" +
        "margin-left:10px!important;overflow:hidden!important;}",
      ".video-container-v1 .right-container .up-info-container .up-info__detail{margin-bottom:2px!important;}",
      ".video-container-v1 .right-container .up-info-container .up-detail-top{" +
        "height:20px!important;line-height:20px!important;}",
      ".video-container-v1 .right-container .up-info-container .up-name{" +
        "font-size:14px!important;line-height:20px!important;}",
      ".video-container-v1 .right-container .up-info-container .upinfo-btn-panel{margin-top:2px!important;}",
      ".video-container-v1 .right-container .up-info-container .upinfo-btn-panel .default-btn{" +
        "height:26px!important;line-height:26px!important;font-size:12px!important;}",
      // 播放器保持原生外观，纯 16:9，隐藏底部观看 / 弹幕工具栏
      ".video-container-v1 #playerWrap{height:auto!important;}",
      ".video-container-v1 #bilibili-player{width:100%!important;height:auto!important;aspect-ratio:" +
        BILI_WIDE_ASPECT + "!important;}",
      ".video-container-v1 #bilibili-player .bpx-player-sending-area{display:none!important;}",
      // 站点重复渲染的合集节点直接隐藏
      "[" + BILI_WIDE_DUP_ATTR + "]{display:none!important;}",
      // 入口与关闭按钮贴在播放器右侧空白区
      "#wb-bili-ui{position:fixed!important;inset:0!important;pointer-events:none!important;" +
        "z-index:2147483000!important;}",
      "#wb-bili-ui button{font:inherit!important;box-sizing:border-box!important;pointer-events:auto!important;}",
      ".wb-bili-toggle{position:fixed!important;right:10px!important;" +
        "top:var(--wb-bili-toggle-top,96px)!important;height:28px!important;padding:0 10px!important;" +
        "border:1px solid var(--line_regular,rgba(0,0,0,.12))!important;border-radius:6px!important;" +
        "background:var(--bg1,#fff)!important;color:var(--text2,#61666d)!important;" +
        "box-shadow:0 2px 8px rgba(0,0,0,.06)!important;" +
        "font-size:12px!important;line-height:26px!important;white-space:nowrap!important;" +
        "cursor:pointer!important;z-index:2147483002!important;}",
      ".wb-bili-toggle:hover{color:var(--Lb5,#00aeec)!important;border-color:var(--Lb5,#00aeec)!important;}",
      ".wb-bili-toggle[hidden]{display:none!important;}",
      "html:not([" + BILI_WIDE_HAS_ATTR + "=\"1\"]) .wb-bili-toggle{display:none!important;}",
      "html[" + BILI_WIDE_HAS_ATTR + "=\"1\"] .wb-bili-toggle{display:block!important;}",
      open + " .wb-bili-toggle{display:none!important;}",
      ".wb-bili-close{position:fixed!important;left:var(--wb-bili-close-left,auto)!important;right:auto!important;" +
        "top:calc(var(--wb-bili-panel-top,96px) + 11px)!important;width:24px!important;height:24px!important;" +
        "padding:0!important;display:none!important;align-items:center!important;justify-content:center!important;" +
        "border:0!important;border-radius:6px!important;background:transparent!important;" +
        "color:var(--text3,#9499a0)!important;font-size:17px!important;line-height:1!important;" +
        "cursor:pointer!important;transition:background .15s,color .15s!important;z-index:2147483003!important;}",
      ".wb-bili-close:hover{color:var(--text1,#18191c)!important;" +
        "background:var(--graph_bg_thin,rgba(0,0,0,.06))!important;}",
      open + " .wb-bili-close{display:flex!important;}",
      // 合集抽屉：手动展开时把原生 .rcmd-tab 切换为贴视口右缘的浮层播放列表卡片
      panel + "{display:block!important;position:fixed!important;" +
        "right:var(--wb-bili-panel-right,10px)!important;left:auto!important;" +
        "top:var(--wb-bili-panel-top,96px)!important;" +
        "width:var(--wb-bili-panel-w,300px)!important;" +
        "height:auto!important;max-height:var(--wb-bili-panel-max-h,520px)!important;" +
        "box-sizing:border-box!important;margin:0!important;padding:0!important;" +
        "overflow-y:auto!important;overflow-x:hidden!important;overscroll-behavior:contain!important;" +
        "scrollbar-width:thin!important;scrollbar-color:rgba(0,0,0,.18) transparent!important;" +
        "border:1px solid var(--line_regular,rgba(0,0,0,.08))!important;border-radius:12px!important;" +
        "color:var(--text1,#18191c)!important;" +
        "background:var(--bg1,#fff)!important;" +
        "box-shadow:0 12px 32px rgba(0,0,0,.16)!important;" +
        "container-type:inline-size!important;container-name:wb-bili-pod!important;" +
        "z-index:10050!important;}",
      panel + "::-webkit-scrollbar{width:6px!important;height:6px!important;}",
      panel + "::-webkit-scrollbar-track{background:transparent!important;}",
      panel + "::-webkit-scrollbar-thumb{background:rgba(0,0,0,.18)!important;border-radius:3px!important;}",
      panel + "::-webkit-scrollbar-thumb:hover{background:rgba(0,0,0,.3)!important;}",
      // 面板内只保留第一个合集；重复容器 / 内嵌合集强制覆盖
      open + " " + inner + " > .video-pod ~ .video-pod{display:none!important;}",
      open + " " + inner + " > .rcmd-tab ~ .rcmd-tab{display:none!important;}",
      open + " " + inner + " > .video-sections ~ .video-sections{display:none!important;}",
      open + " " + inner + " > .video-episode-info ~ .video-episode-info{display:none!important;}",
      panel + " .video-pod ~ .video-pod{display:none!important;}",
      // 面板内只保留合集：推荐列表 / 广告 / 弹幕列表都不显示
      panel + " > :not(.video-pod){display:none!important;}",
      // 合集内部：单一滚动条，标题吸顶，条目紧凑
      panel + " .video-pod{display:block!important;margin:0!important;padding:0!important;" +
        "background:transparent!important;border-radius:0!important;overflow:visible!important;}",
      panel + " .video-pod__header{position:sticky!important;top:0!important;z-index:2!important;" +
        "margin:0!important;padding:12px 36px 0 14px!important;border:0!important;line-height:1.4!important;" +
        "border-radius:12px 12px 0 0!important;background:var(--bg1,#fff)!important;}",
      panel + " .video-pod__header .pod-expand-btn{display:none!important;}",
      // 原生视图切换图标（列表 / 网格）隐藏，仅保留随机播放按钮
      panel + " .video-pod__header .view-mode:not(.wb-shuffle-btn){display:none!important;}",
      // 多 P「视频选集」没有 header-bottom，头部第一行自己收底与分隔线
      panel + " .video-pod__header:not(:has(.header-bottom)){padding-bottom:0!important;}",
      panel + " .video-pod__header:not(:has(.header-bottom)) .header-top{padding-bottom:10px!important;" +
        "border-bottom:1px solid var(--line_regular,rgba(0,0,0,.08))!important;}",
      // 头部第一行：合集标题 + 集数胶囊 + 随机播放胶囊按钮
      panel + " .video-pod__header .header-top{display:flex!important;align-items:center!important;" +
        "justify-content:space-between!important;gap:6px!important;min-height:24px!important;}",
      panel + " .video-pod__header .header-top .left{display:flex!important;align-items:center!important;" +
        "gap:6px!important;flex:1 1 auto!important;min-width:0!important;margin-right:0!important;overflow:hidden!important;}",
      panel + " .video-pod__header .header-top .left .title{display:block!important;flex:0 1 auto!important;" +
        "min-width:0!important;font-size:14px!important;font-weight:600!important;line-height:22px!important;" +
        "color:var(--text1,#18191c)!important;white-space:nowrap!important;overflow:hidden!important;text-overflow:ellipsis!important;" +
        "-webkit-line-clamp:1!important;}",
      panel + " .video-pod__header .header-top .left .amt{flex-shrink:0!important;font-size:11px!important;" +
        "line-height:18px!important;padding:0 7px!important;border-radius:999px!important;" +
        "background:var(--graph_bg_thin,#f1f2f3)!important;color:var(--text3,#9499a0)!important;" +
        "white-space:nowrap!important;font-variant-numeric:tabular-nums!important;}",
      panel + " .video-pod__header .header-top .right{flex-shrink:0!important;display:flex!important;align-items:center!important;}",
      panel + " .video-pod__header .wb-shuffle-btn{height:24px!important;line-height:24px!important;" +
        "padding:0 9px!important;font-size:11px!important;border-radius:999px!important;margin-left:0!important;" +
        "background:var(--graph_bg_thin,#f6f7f8)!important;color:var(--text2,#61666d)!important;" +
        "transition:background .15s,color .15s!important;}",
      panel + " .video-pod__header .wb-shuffle-btn:hover{background:rgba(0,174,236,.1)!important;" +
        "color:var(--Lb5,#00aeec)!important;}",
      panel + " .video-pod__header .wb-shuffle-btn svg{width:13px!important;height:13px!important;flex-shrink:0!important;}",
      panel + " .video-pod__header .wb-shuffle-btn .wb-shuffle-text{margin-left:3px!important;}",
      // 头部第二行：播放量 / 简介 + 胶囊订阅按钮
      panel + " .video-pod__header .header-bottom{display:flex!important;flex-wrap:wrap!important;" +
        "align-items:center!important;justify-content:space-between!important;row-gap:6px!important;" +
        "column-gap:8px!important;margin-top:8px!important;padding:0 0 12px!important;" +
        "border-bottom:1px solid var(--line_regular,rgba(0,0,0,.08))!important;}",
      panel + " .video-pod__header .header-bottom .left{display:flex!important;align-items:center!important;" +
        "flex-wrap:nowrap!important;min-width:0!important;white-space:nowrap!important;gap:8px!important;}",
      panel + " .video-pod__header .header-bottom .left .total-view{font-size:12px!important;" +
        "line-height:18px!important;color:var(--text3,#9499a0)!important;margin-right:0!important;" +
        "white-space:nowrap!important;flex-shrink:0!important;font-variant-numeric:tabular-nums!important;}",
      panel + " .video-pod__header .header-bottom .left .pod-description-reference{display:inline-flex!important;" +
        "align-items:center!important;flex-shrink:0!important;white-space:nowrap!important;}",
      panel + " .video-pod__header .header-bottom .left .description{display:inline-flex!important;" +
        "align-items:center!important;font-size:12px!important;line-height:18px!important;" +
        "color:var(--text3,#9499a0)!important;white-space:nowrap!important;cursor:pointer!important;" +
        "transition:color .15s!important;}",
      panel + " .video-pod__header .header-bottom .left .description:hover{color:var(--Lb5,#00aeec)!important;}",
      panel + " .video-pod__header .header-bottom .left .description .icon{width:14px!important;" +
        "height:14px!important;margin-right:2px!important;flex-shrink:0!important;}",
      panel + " .video-pod__header .header-bottom .right{flex-shrink:0!important;margin-left:auto!important;" +
        "display:flex!important;align-items:center!important;}",
      panel + " .video-pod__header .header-bottom .right .subscribe-btn{width:auto!important;min-width:0!important;" +
        "height:26px!important;padding:0 12px!important;font-size:12px!important;line-height:24px!important;" +
        "border-radius:999px!important;white-space:nowrap!important;box-sizing:border-box!important;" +
        "flex-shrink:0!important;transition:background .15s!important;}",
      panel + " .video-pod__header .header-bottom .right .subscribe-btn:not(.subscribed):hover{" +
        "background:rgba(0,174,236,.08)!important;}",
      // 窄面板（约 150~165px）：随机播放只留图标、简介只留图标，避免与关闭按钮 / 标题互相挤压
      "@container wb-bili-pod (max-width:165px){",
      panel + " .video-pod__header .wb-shuffle-btn .wb-shuffle-text{display:none!important;}",
      panel + " .video-pod__header .header-bottom .left .description{font-size:0!important;}",
      panel + " .video-pod__header .header-bottom .left .description .icon{margin-right:0!important;}",
      "}",
      "@container wb-bili-pod (max-width:135px){",
      panel + " .video-pod__header .header-bottom .left{gap:4px!important;}",
      panel + " .video-pod__header .header-bottom .left .total-view{font-size:11px!important;}",
      panel + " .video-pod__item .simple-base-item{padding:5px 5px!important;}",
      panel + " .video-pod__item .title .title-txt{font-size:12px!important;}",
      "}",
      panel + " .video-pod__body{max-height:none!important;height:auto!important;" +
        "overflow:visible!important;padding:0!important;margin:0!important;}",
      panel + " .video-pod__list{max-height:none!important;height:auto!important;" +
        "overflow:visible!important;width:100%!important;margin:0!important;padding:8px 8px 10px!important;" +
        "display:block!important;box-sizing:border-box!important;background:transparent!important;" +
        "counter-reset:wb-ep!important;}",
      panel + " .video-pod__list.multip{display:block!important;padding:8px 8px 10px!important;}",
      panel + " .video-pod__list.multip .video-pod__item{width:auto!important;float:none!important;}",
      panel + " .video-pod__item{position:relative!important;padding:0!important;margin:0 0 2px!important;" +
        "border-radius:8px!important;cursor:pointer!important;transition:background .15s!important;" +
        "counter-increment:wb-ep!important;}",
      panel + " .video-pod__item .simple-base-item{display:flex!important;align-items:center!important;" +
        "justify-content:flex-start!important;gap:6px!important;min-height:36px!important;padding:7px 6px!important;" +
        "border-radius:8px!important;box-sizing:border-box!important;background:transparent!important;}",
      // 序号列：普通 / 章节条目显示两位数序号，正在播放的条目改成 ▶ 标识
      panel + " .video-pod__item .simple-base-item::before{content:\"\"!important;flex:0 0 20px!important;" +
        "width:20px!important;text-align:center!important;font-size:11px!important;font-weight:500!important;" +
        "line-height:18px!important;color:var(--text3,#9499a0)!important;font-variant-numeric:tabular-nums!important;}",
      panel + " .video-pod__item .simple-base-item.normal::before," +
        panel + " .video-pod__item .simple-base-item.head::before{content:counter(wb-ep,decimal-leading-zero)!important;}",
      panel + " .video-pod__item .simple-base-item.sub{padding-left:32px!important;}",
      panel + " .video-pod__item .simple-base-item.sub::before{content:none!important;}",
      panel + " .video-pod__item .simple-base-item.active::before{content:\"▶\"!important;" +
        "font-size:9px!important;color:var(--Lb5,#00aeec)!important;}",
      panel + " .video-pod__item .title{flex:1 1 auto!important;min-width:0!important;height:auto!important;" +
        "display:flex!important;align-items:center!important;font-size:13px!important;line-height:19px!important;" +
        "color:var(--text1,#18191c)!important;}",
      panel + " .video-pod__item .title .title-txt{display:-webkit-box!important;-webkit-box-orient:vertical!important;" +
        "-webkit-line-clamp:2!important;overflow:hidden!important;text-overflow:ellipsis!important;" +
        "font-size:13px!important;line-height:19px!important;word-break:break-word!important;" +
        "line-break:anywhere!important;white-space:normal!important;color:inherit!important;}",
      panel + " .video-pod__item .stats{flex-shrink:0!important;margin-left:0!important;font-size:11px!important;" +
        "line-height:18px!important;color:var(--text3,#9499a0)!important;white-space:nowrap!important;" +
        "font-variant-numeric:tabular-nums!important;}",
      panel + " .video-pod__item .stats .stat-item{display:inline-flex!important;align-items:center!important;" +
        "margin-left:0!important;line-height:16px!important;padding:1px 5px!important;border-radius:4px!important;" +
        "background:var(--graph_bg_thin,#f1f2f3)!important;transition:background .15s,color .15s!important;}",
      panel + " .video-pod__item .playing-gif{display:none!important;}",
      panel + " .video-pod__item:hover{background:rgba(0,174,236,.06)!important;}",
      panel + " .video-pod__item:hover .title{color:var(--Lb5,#00aeec)!important;}",
      panel + " .video-pod__item .simple-base-item.active{background:rgba(0,174,236,.10)!important;" +
        "box-shadow:inset 3px 0 0 var(--Lb5,#00aeec)!important;}",
      panel + " .video-pod__item .simple-base-item.active .title{color:var(--Lb5,#00aeec)!important;font-weight:500!important;}",
      panel + " .video-pod__item .simple-base-item.active .stats{color:var(--Lb5,#00aeec)!important;}",
      panel + " .video-pod__item .simple-base-item.active .stats .stat-item{" +
        "background:rgba(0,174,236,.14)!important;color:var(--Lb5,#00aeec)!important;}",
      // 多 P「视频选集」：simple-base-item 与 video-pod__item 是同一个元素，
      // 上面的「外层 item + 内层 simple-base-item」选择器不会命中，这里补齐同款布局
      panel + " .video-pod__item.simple-base-item{display:flex!important;align-items:center!important;" +
        "justify-content:flex-start!important;gap:6px!important;min-height:36px!important;padding:7px 6px!important;" +
        "border-radius:8px!important;box-sizing:border-box!important;background:transparent!important;}",
      panel + " .video-pod__item.simple-base-item::before{content:\"\"!important;flex:0 0 20px!important;" +
        "width:20px!important;text-align:center!important;font-size:11px!important;font-weight:500!important;" +
        "line-height:18px!important;color:var(--text3,#9499a0)!important;font-variant-numeric:tabular-nums!important;}",
      panel + " .video-pod__item.simple-base-item.normal::before," +
        panel + " .video-pod__item.simple-base-item.head::before{" +
        "content:counter(wb-ep,decimal-leading-zero)!important;}",
      panel + " .video-pod__item.simple-base-item.sub{padding-left:32px!important;}",
      panel + " .video-pod__item.simple-base-item.sub::before{content:none!important;}",
      panel + " .video-pod__item.simple-base-item.active::before{content:\"▶\"!important;" +
        "font-size:9px!important;color:var(--Lb5,#00aeec)!important;}",
      panel + " .video-pod__item.simple-base-item.active{background:rgba(0,174,236,.10)!important;" +
        "box-shadow:inset 3px 0 0 var(--Lb5,#00aeec)!important;}",
      panel + " .video-pod__item.simple-base-item.active .title{color:var(--Lb5,#00aeec)!important;" +
        "font-weight:500!important;}",
      panel + " .video-pod__item.simple-base-item.active .stats{color:var(--Lb5,#00aeec)!important;}",
      panel + " .video-pod__item.simple-base-item.active .stats .stat-item{" +
        "background:rgba(0,174,236,.14)!important;color:var(--Lb5,#00aeec)!important;}",
      // 面板底栏：播放进度 +「接下来播放」，短合集时收束卡片，长列表滚动时吸底
      panel + " .wb-bili-pod-foot{position:sticky!important;bottom:0!important;z-index:2!important;" +
        "margin:0!important;padding:10px 14px 12px!important;box-sizing:border-box!important;" +
        "background:var(--graph_bg_thin,#f7f8fa)!important;" +
        "border-top:1px solid var(--line_regular,rgba(0,0,0,.08))!important;" +
        "border-radius:0 0 12px 12px!important;}",
      panel + " .wb-bili-pod-progress{display:flex!important;align-items:center!important;gap:10px!important;" +
        "font-size:11px!important;line-height:16px!important;color:var(--text3,#9499a0)!important;" +
        "white-space:nowrap!important;font-variant-numeric:tabular-nums!important;}",
      panel + " .wb-bili-pod-bar{flex:1!important;height:4px!important;border-radius:999px!important;" +
        "background:rgba(0,0,0,.08)!important;overflow:hidden!important;}",
      panel + " .wb-bili-pod-bar i{display:block!important;height:100%!important;border-radius:999px!important;" +
        "background:var(--Lb5,#00aeec)!important;transition:width .2s ease!important;}",
      panel + " .wb-bili-pod-next{display:flex!important;align-items:center!important;gap:6px!important;" +
        "width:100%!important;margin:8px 0 0!important;padding:0!important;border:0!important;" +
        "background:transparent!important;font:inherit!important;text-align:left!important;cursor:pointer!important;" +
        "color:var(--text2,#61666d)!important;}",
      panel + " .wb-bili-pod-next-label{flex:none!important;font-size:11px!important;line-height:18px!important;" +
        "color:var(--text3,#9499a0)!important;}",
      panel + " .wb-bili-pod-next-title{flex:1 1 auto!important;min-width:0!important;font-size:12px!important;" +
        "line-height:18px!important;color:var(--text1,#18191c)!important;white-space:nowrap!important;" +
        "overflow:hidden!important;text-overflow:ellipsis!important;transition:color .15s!important;}",
      panel + " .wb-bili-pod-next-arrow{flex:none!important;font-size:16px!important;line-height:16px!important;" +
        "color:var(--text3,#9499a0)!important;}",
      panel + " .wb-bili-pod-next:hover .wb-bili-pod-next-title," +
        panel + " .wb-bili-pod-next:hover .wb-bili-pod-next-arrow{color:var(--Lb5,#00aeec)!important;}",
      panel + " .wb-bili-pod-foot.is-end .wb-bili-pod-next{display:none!important;}",
      panel + " .wb-bili-pod-foot:not(.is-end) .wb-bili-pod-end{display:none!important;}",
      panel + " .wb-bili-pod-end{display:block!important;margin-top:8px!important;font-size:11px!important;" +
        "line-height:18px!important;color:var(--text3,#9499a0)!important;}",
      "@media (max-width:760px){",
      ".wb-bili-toggle{right:8px!important;}",
      "}"
    ];
    if (videoOnly) {
      // 仅隐藏标题 / UP 主；播放器下方的工具栏 / 简介 / 评论保留，
      // 靠放大播放器占用首屏空间，让这些内容落到首屏之外
      rules.push(".video-container-v1 #viewbox_report{display:none!important;}");
      rules.push(inner + " > .up-panel-container{display:none!important;}");
    }
    // 自适应宽度同时约束「宽度 / 高度 / 最大宽度」；固定宽度由用户显式覆盖
    if (w > 0) {
      rules.push(":root{--wb-bili-w:min(" + w + "px,calc(100vw - 20px));}");
    } else {
      rules.push(":root{--wb-bili-w:" + biliWideAdaptiveExpr(mode, "vh", videoOnly) + ";}");
      rules.push("@supports (height:100dvh){:root{--wb-bili-w:" +
        biliWideAdaptiveExpr(mode, "dvh", videoOnly) + ";}}");
    }
    rules.push(".video-container-v1{width:var(--wb-bili-w)!important;" +
      "max-width:calc(100vw - 20px)!important;box-sizing:border-box!important;" +
      "padding-left:0!important;padding-right:0!important;" +
      "margin-left:auto!important;margin-right:auto!important;}");
    rules.push(".video-container-v1 .left-container{width:100%!important;flex:none!important;min-width:0!important;}");
    return rules.join("\n");
  }

  function biliWideCssFor(m) {
    var mode = biliWideMode(m);
    var videoOnly = biliWideVideoOnly(m);
    var w = parseFloat(m && m.videoWidth);
    var key = mode + "|" + videoOnly + "|" + (w > 0 ? w : 0);
    if (key === biliWideCssCacheKey) return biliWideCssCache;
    biliWideCssCacheKey = key;
    biliWideCssCache = biliWideCss(m);
    return biliWideCssCache;
  }

  function removeBiliWideCss() {
    clearBiliWideLayoutVars();
    removePageStyle(BILI_WIDE_STYLE_ID);
  }

  function clearBiliWideLayoutVars() {
    try {
      var style = document.documentElement.style;
      for (var i = 0; i < BILI_WIDE_LAYOUT_VARS.length; i++) {
        style.removeProperty(BILI_WIDE_LAYOUT_VARS[i]);
      }
      biliWideAppliedVars = Object.create(null);
      biliWidePanelDirty = true;
      document.documentElement.removeAttribute(BILI_WIDE_HAS_ATTR);
      document.documentElement.removeAttribute(BILI_WIDE_OPEN_ATTR);
      document.documentElement.removeAttribute(BILI_WIDE_HEADER_ATTR);
    } catch (e) { /* ignore */ }
  }

  function setBiliWideLayoutVar(name, value) {
    if (biliWideAppliedVars[name] === value) return false;
    try {
      document.documentElement.style.setProperty(name, value);
    } catch (e) {
      return false;
    }
    biliWideAppliedVars[name] = value;
    return true;
  }

  function clearBiliWidePanelInline() {
    if (!biliWidePanelEl) return;
    try {
      biliWidePanelEl.style.removeProperty("top");
      biliWidePanelEl.style.removeProperty("max-height");
    } catch (e) { /* ignore */ }
  }

  function biliWideRightInner() {
    return document.querySelector(
      ".video-container-v1 .right-container .right-container-inner");
  }

  function biliWideCollectionNodes() {
    var inner = biliWideRightInner();
    if (!inner || !inner.children) return [];
    var out = [];
    for (var i = 0; i < inner.children.length; i++) {
      var node = inner.children[i];
      if (node.nodeType !== 1) continue;
      var collection = null;
      if (node.matches && node.matches(BILI_WIDE_COLLECTION_SEL)) collection = node;
      else if (node.classList && node.classList.contains("rcmd-tab") &&
               node.querySelector(BILI_WIDE_COLLECTION_SEL)) collection = node;
      if (collection) out.push(node);
    }
    return out;
  }

  function biliWideClearDuplicates() {
    var marked = document.querySelectorAll("[" + BILI_WIDE_DUP_ATTR + "]");
    for (var i = 0; i < marked.length; i++) {
      marked[i].removeAttribute(BILI_WIDE_DUP_ATTR);
    }
  }

  // 只保留第一份直接子合集，其余打标隐藏；不搬移任何站点节点
  function syncBiliWideCollections() {
    var list = biliWideCollectionNodes();
    // 展开态由面板 CSS 限定只展示第一个 .video-pod；这里的重复标记用于关闭态兜底
    for (var i = 1; i < list.length; i++) {
      list[i].setAttribute(BILI_WIDE_DUP_ATTR, "1");
    }
    if (list.length) {
      list[0].removeAttribute(BILI_WIDE_DUP_ATTR);
    }
    return list.length ? list[0] : null;
  }

  function biliWideVisible(el) {
    if (!el) return false;
    try {
      var cs = window.getComputedStyle(el);
      var rect = el.getBoundingClientRect();
      return !!cs && cs.display !== "none" && cs.visibility !== "hidden" &&
        cs.opacity !== "0" && rect.width > 1 && rect.height > 1;
    } catch (e) {
      return false;
    }
  }

  // 站点顶栏是否可见：导航栏内容被其它样式隐藏时，原生 #biliMainHeader 仍以
  // 64px 占位，视频页顶部会留出一条空白。只有顶栏与自定义导航栏都不可见时才
  // 认为占位是空的；仍在使用顶栏的页面保持原样，避免内容被固定导航遮挡。
  function biliWideHeaderVisible() {
    var header = document.querySelector("#biliMainHeader");
    if (!header) return true;
    var bars = header.querySelectorAll(".bili-header__bar, .bili-header__menu");
    for (var i = 0; i < bars.length; i++) {
      if (biliWideVisible(bars[i])) return true;
    }
    // 兼容旧版 / 其它顶栏结构：只要顶栏里还有可见的导航入口就视为在用
    var entries = header.querySelectorAll("a[href], button, input");
    for (var j = 0; j < entries.length; j++) {
      if (biliWideVisible(entries[j])) return true;
    }
    if (biliWideVisible(document.querySelector("body > .custom-navbar"))) return true;
    return false;
  }

  function syncBiliWideHeader() {
    var root = document.documentElement;
    var empty = isBiliWideHost() && isBiliWidePath() &&
      !!document.querySelector("#biliMainHeader") && !biliWideHeaderVisible();
    try {
      if (empty) root.setAttribute(BILI_WIDE_HEADER_ATTR, "empty");
      else root.removeAttribute(BILI_WIDE_HEADER_ATTR);
    } catch (e) { /* ignore */ }
    return empty;
  }

  // 合集抽屉宽度：随视口在 280~320px 之间取值，窄视口收缩到视口内
  function biliWideDrawerWidth(vw) {
    return Math.min(Math.max(160, vw - 16),
      Math.round(clamp(vw * 0.21, BILI_WIDE_DRAWER_MIN_W, BILI_WIDE_DRAWER_MAX_W)));
  }

  function biliWidePlayerWrap() {
    if (!biliWidePlayerWrapEl || biliWidePlayerWrapEl.isConnected === false) {
      biliWidePlayerWrapEl = document.querySelector(".video-container-v1 #playerWrap");
    }
    return biliWidePlayerWrapEl;
  }

  // 视频始终独立居中（常规模式 78vw / 88vw、可用高度、最大宽度三者取最小；
  // 仅视频模式铺满视口可用高度）；合集抽屉是贴视口右缘的浮层，
  // 展开 / 收起都不改变视频尺寸与位置。
  function applyBiliWideLayout() {
    if (!isBiliWideHost() || !isBiliWidePath()) {
      clearBiliWideLayoutVars();
      return;
    }
    var wrap = biliWidePlayerWrap();
    if (!wrap) return;
    var m = biliWideCurrentConfig();
    var mode = biliWideMode(m);
    var videoOnly = biliWideVideoOnly(m);
    var fixed = parseFloat(m.videoWidth);
    var root = document.documentElement;
    var vw = root.clientWidth || window.innerWidth;
    var vh = window.innerHeight;
    var availW = Math.max(0, vw - 20);
    var rect = wrap.getBoundingClientRect();
    var w = 0;
    try {
      var topInDoc = rect.top + (window.pageYOffset || 0);
      var vwLimit = vw * (mode === "cinema" ? BILI_WIDE_CINEMA_VW : BILI_WIDE_CLEAN_VW) / 100;
      var maxW = mode === "cinema" ? BILI_WIDE_CINEMA_MAX : BILI_WIDE_CLEAN_MAX;
      // 影院模式会把播放器滚到视口顶部；清爽模式要扣掉页面顶部导航与标题区
      var reserve = mode === "cinema" ? BILI_WIDE_CINEMA_RESERVE : topInDoc + 20;
      if (videoOnly) {
        // 仅视频模式：不再受 78vw / 最大宽度限制，按视口可用高度放大播放器，
        // 首屏只看到视频，下方工具栏 / 简介 / 评论随滚动可见
        vwLimit = availW;
        maxW = Infinity;
        reserve = mode === "cinema" ? 0 : topInDoc;
      }
      var heightLimit = (vh - reserve) * BILI_WIDE_ASPECT_FACTOR;
      if (fixed > 0) w = Math.min(fixed, availW);
      else w = Math.min(vwLimit, heightLimit, maxW, availW);
      if (!isFinite(w) || w <= 0) w = Math.min(560, availW);
      w = Math.max(Math.min(560, availW), w);
      w = Math.min(w, availW);
    } catch (e) {
      w = Math.min(560, availW);
    }
    var leftW = Math.round(w);
    var panelW = biliWideDrawerWidth(vw);
    var panelRight = vw <= 760 ? 8 : BILI_WIDE_DRAWER_RIGHT;
    var widthChanged = setBiliWideLayoutVar("--wb-bili-w", leftW + "px");
    setBiliWideLayoutVar("--wb-bili-panel-w", panelW + "px");
    setBiliWideLayoutVar("--wb-bili-panel-right", panelRight + "px");
    // 只有视频宽度真的变化时才需要重排后再量一次；纯滚动路径复用首测几何
    if (widthChanged) rect = wrap.getBoundingClientRect();
    var panelMin = root.getAttribute(BILI_WIDE_HEADER_ATTR) === "empty" ? 8 : 72;
    var panelTop = clamp(Math.round(rect.top), panelMin,
      Math.max(panelMin, vh - 80));
    // 滚动时只有这两个固定元素的位置在变：直接写元素级 inline 样式，
    // 避免每帧改 root 自定义属性触发整页样式失效
    var toggle = document.getElementById(BILI_WIDE_TOGGLE_ID);
    var toggleTop = panelTop + "px";
    if (toggle && toggle.style.top !== toggleTop) {
      try { toggle.style.setProperty("top", toggleTop, "important"); } catch (e) { /* ignore */ }
    }
    if (!biliWideDrawerOpen) return;
    var panelMaxH = Math.max(160, vh - panelTop - 12);
    var panelLeft = vw - panelRight - panelW;
    // 关闭按钮贴在面板右上角：只在面板内容 / 宽度变化时重新测量滚动条，
    // 避免滚动时每帧都强制读取 offsetWidth / clientWidth
    if (biliWidePanelDirty || widthChanged || !biliWidePanelEl ||
        biliWidePanelEl.isConnected === false) {
      var nextPanel = document.querySelector(
        ".video-container-v1 .right-container .right-container-inner > " + BILI_WIDE_PANEL_SEL);
      if (biliWidePanelEl !== nextPanel) clearBiliWidePanelInline();
      biliWidePanelEl = nextPanel;
      biliWidePanelScrollbarW = nextPanel ?
        Math.max(0, nextPanel.offsetWidth - nextPanel.clientWidth - 2) : 0;
      biliWidePanelDirty = false;
    }
    if (biliWidePanelEl) {
      var panelTopValue = panelTop + "px";
      var panelMaxValue = panelMaxH + "px";
      try {
        if (biliWidePanelEl.style.top !== panelTopValue) {
          biliWidePanelEl.style.setProperty("top", panelTopValue, "important");
        }
        if (biliWidePanelEl.style.maxHeight !== panelMaxValue) {
          biliWidePanelEl.style.setProperty("max-height", panelMaxValue, "important");
        }
      } catch (e) { /* ignore */ }
    }
    var closeBtn = document.getElementById(BILI_WIDE_CLOSE_ID);
    if (closeBtn) {
      var closeTop = (panelTop + 11) + "px";
      var closeLeft = Math.round(panelLeft + panelW - 33 - biliWidePanelScrollbarW) + "px";
      try {
        if (closeBtn.style.top !== closeTop) closeBtn.style.setProperty("top", closeTop, "important");
        if (closeBtn.style.left !== closeLeft) closeBtn.style.setProperty("left", closeLeft, "important");
      } catch (e) { /* ignore */ }
    }
  }

  /* ---------------- 合集面板 UI ---------------- */
  var biliWideCollectionObserver = null;
  var biliWideCollectionObserved = null;
  var biliWideLayoutRaf = 0;
  var biliWideUiRefresh = wbRafThrottle(function () {
    if (isBiliWideHost() && isBiliWidePath()) updateBiliWideUi();
  });
  var biliWidePodRefresh = wbDebounce(function () {
    biliWideUiRefresh();
  }, 90);

  function stopBiliWideCollectionObserver() {
    if (biliWideCollectionObserver) {
      try { biliWideCollectionObserver.disconnect(); } catch (e) { /* ignore */ }
      biliWideCollectionObserver = null;
    }
    biliWideCollectionObserved = null;
  }

  function ensureBiliWideCollectionObserver() {
    var inner = biliWideRightInner();
    if (!inner) {
      stopBiliWideCollectionObserver();
      return;
    }
    if (biliWideCollectionObserver && biliWideCollectionObserved === inner) return;
    stopBiliWideCollectionObserver();
    if (typeof MutationObserver !== "function") return;
    var obs = new MutationObserver(function () {
      biliWideUiRefresh();
    });
    try {
      obs.observe(inner, { childList: true });
      biliWideCollectionObserver = obs;
      biliWideCollectionObserved = inner;
    } catch (e) { /* ignore */ }
  }

  function scheduleBiliWideLayout() {
    if (!isBiliWideHost() || !isBiliWidePath()) return;
    if (biliWideLayoutRaf) return;
    if (typeof requestAnimationFrame !== "function") {
      applyBiliWideLayout();
      return;
    }
    biliWideLayoutRaf = requestAnimationFrame(function () {
      biliWideLayoutRaf = 0;
      applyBiliWideLayout();
    });
  }

  function createBiliWideUi() {
    if (!document.body) return null;
    removeBiliWideUi();
    var toggle = document.createElement("button");
    toggle.type = "button";
    toggle.id = BILI_WIDE_TOGGLE_ID;
    toggle.className = "wb-bili-toggle";
    toggle.setAttribute("aria-label", "展开合集");
    toggle.title = "展开合集";
    toggle.textContent = "选集";
    toggle.hidden = true;
    toggle.addEventListener("click", function (e) {
      e.preventDefault();
      e.stopPropagation();
      setBiliWideDrawer(!biliWideDrawerOpen);
    });
    document.body.appendChild(toggle);

    var close = document.createElement("button");
    close.type = "button";
    close.id = BILI_WIDE_CLOSE_ID;
    close.className = "wb-bili-close";
    close.setAttribute("aria-label", "收起合集");
    close.title = "收起合集";
    close.textContent = "×";
    close.addEventListener("click", function (e) {
      e.preventDefault();
      e.stopPropagation();
      setBiliWideDrawer(false);
    });
    document.body.appendChild(close);

    var ui = document.createElement("div");
    ui.id = BILI_WIDE_UI_ID;
    ui.setAttribute("data-wb-bili-ui", "1");
    ui.style.display = "none";
    document.body.appendChild(ui);
    return ui;
  }

  function ensureBiliWideUi() {
    if (!isBiliWideHost() || !isBiliWidePath()) return null;
    if (!document.querySelector(".video-container-v1")) return null;
    return document.getElementById(BILI_WIDE_UI_ID) || createBiliWideUi();
  }

  // 展开时把当前集滚到面板中间（只滚面板，不动页面）
  function biliWideFocusActive() {
    var panel = document.querySelector(
      ".video-container-v1 .right-container .right-container-inner > " +
      BILI_WIDE_PANEL_SEL);
    if (!panel) return;
    var act = panel.querySelector(
      ".video-pod__item .active,.video-pod__item.active,.simple-base-item.active");
    var item = act && act.closest ? act.closest(".video-pod__item") : null;
    if (!item) return;
    var panelRect = panel.getBoundingClientRect();
    var itemRect = item.getBoundingClientRect();
    var target = itemRect.top - panelRect.top + panel.scrollTop -
      Math.max(0, (panelRect.height - itemRect.height) / 2) + 40;
    panel.scrollTop = Math.max(0, target);
  }

  // 只切换面板内容可见性，不触碰视频布局变量
  function setBiliWideDrawer(open, skipLayout) {
    var root = document.documentElement;
    var toggle = document.getElementById(BILI_WIDE_TOGGLE_ID);
    var hasCollection = root.getAttribute(BILI_WIDE_HAS_ATTR) === "1";
    var canOpen = !!open && hasCollection;
    if (canOpen && !biliWideDrawerOpen) biliWidePanelDirty = true;
    biliWideDrawerOpen = canOpen;
    try {
      if (canOpen) root.setAttribute(BILI_WIDE_OPEN_ATTR, "1");
      else root.removeAttribute(BILI_WIDE_OPEN_ATTR);
    } catch (e) { /* ignore */ }
    if (toggle) {
      toggle.hidden = !hasCollection || canOpen;
      toggle.setAttribute("aria-expanded", canOpen ? "true" : "false");
    }
    // 展开后量面板滚动条宽度，刷新关闭按钮与最大高度；批量更新时由调用方
    // 在最后统一执行一次布局，避免同一次同步里重复测量
    if (!canOpen) clearBiliWidePanelInline();
    if (!skipLayout) applyBiliWideLayout();
    if (canOpen) {
      if (typeof requestAnimationFrame === "function") {
        requestAnimationFrame(biliWideFocusActive);
      } else {
        setTimeout(biliWideFocusActive, 0);
      }
    }
  }

  /* ---------------- 合集底栏：进度 + 接下来播放 ---------------- */
  function biliWidePodState(pod) {
    var items = pod.querySelectorAll(".video-pod__item");
    var active = pod.querySelector(
      ".video-pod__item .simple-base-item.active," +
      ".video-pod__item.active," +
      ".video-pod__item.simple-base-item.active");
    var activeItem = active && active.closest ? active.closest(".video-pod__item") : null;
    var activeIdx = activeItem ? Array.prototype.indexOf.call(items, activeItem) : -1;
    return { items: items, total: items.length, activeIdx: activeIdx };
  }

  function biliWideNextItemOf(state) {
    if (!state.total) return null;
    if (state.activeIdx < 0) return state.items[0];
    return state.activeIdx + 1 < state.total ? state.items[state.activeIdx + 1] : null;
  }

  function biliWidePlayNext(footer) {
    var pod = footer && footer.closest ? footer.closest(".video-pod") : null;
    if (!pod) return;
    var nextItem = biliWideNextItemOf(biliWidePodState(pod));
    if (!nextItem) return;
    // 触发站点条目自身的点击逻辑（普通条目挂在 simple-base-item / video-pod__item 上）
    var target = nextItem.querySelector(".simple-base-item") || nextItem;
    if (target && typeof target.click === "function") target.click();
  }

  function biliWideUpdatePodFooter(footer, pod) {
    var state = biliWidePodState(pod);
    var current = state.activeIdx >= 0 ? state.activeIdx + 1 : 0;
    var textEl = footer.querySelector(".wb-bili-pod-progress-text");
    var barEl = footer.querySelector(".wb-bili-pod-bar i");
    if (textEl) {
      var text = !state.total ? "" :
        (current ? "第 " + current + " / " + state.total + " 集" : "共 " + state.total + " 集");
      if (textEl.textContent !== text) textEl.textContent = text;
    }
    if (barEl) {
      var width = (state.total && current ?
        Math.round(current / state.total * 100) : 0) + "%";
      if (barEl.style.width !== width) barEl.style.width = width;
    }
    var nextItem = biliWideNextItemOf(state);
    footer.classList.toggle("is-end", !nextItem);
    if (!nextItem) return;
    var label = footer.querySelector(".wb-bili-pod-next-label");
    var title = footer.querySelector(".wb-bili-pod-next-title");
    var titleEl = nextItem.querySelector(".title-txt") || nextItem.querySelector(".title") || nextItem;
    var labelText = state.activeIdx >= 0 ? "接下来播放" : "开始播放";
    if (label && label.textContent !== labelText) label.textContent = labelText;
    if (title) {
      var titleText = String(titleEl.textContent || "").replace(/\s+/g, " ").trim();
      if (title.textContent !== titleText) title.textContent = titleText;
    }
  }

  function biliWideEnsurePodFooter(pod) {
    var footer = pod.querySelector(".wb-bili-pod-foot");
    if (footer) return footer;
    footer = document.createElement("div");
    footer.className = "wb-bili-pod-foot";

    var progress = document.createElement("div");
    progress.className = "wb-bili-pod-progress";
    var progressText = document.createElement("span");
    progressText.className = "wb-bili-pod-progress-text";
    var bar = document.createElement("div");
    bar.className = "wb-bili-pod-bar";
    bar.appendChild(document.createElement("i"));
    progress.appendChild(progressText);
    progress.appendChild(bar);

    var next = document.createElement("button");
    next.type = "button";
    next.className = "wb-bili-pod-next";
    next.title = "播放下一集";
    var nextLabel = document.createElement("span");
    nextLabel.className = "wb-bili-pod-next-label";
    var nextTitle = document.createElement("span");
    nextTitle.className = "wb-bili-pod-next-title";
    var nextArrow = document.createElement("span");
    nextArrow.className = "wb-bili-pod-next-arrow";
    nextArrow.textContent = "›";
    next.appendChild(nextLabel);
    next.appendChild(nextTitle);
    next.appendChild(nextArrow);
    next.addEventListener("click", function (e) {
      e.preventDefault();
      e.stopPropagation();
      biliWidePlayNext(footer);
    });

    var end = document.createElement("div");
    end.className = "wb-bili-pod-end";
    end.textContent = "已播放到最后一集";
    footer.appendChild(progress);
    footer.appendChild(next);
    footer.appendChild(end);
    pod.appendChild(footer);
    return footer;
  }

  function biliWideBindPodRefresh(pod) {
    if (!pod || pod.__wbBiliPodRefresh) return;
    var handler = function () {
      // 列表点击（换集 / 随机打乱）后下一拍刷新进度与「接下来播放」；
      // 多次连点合并成一次，避免重复全量扫描
      biliWidePodRefresh();
    };
    pod.addEventListener("click", handler, true);
    pod.__wbBiliPodRefresh = handler;
  }

  function syncBiliWidePodUi(keep) {
    var pod = null;
    if (keep) {
      pod = keep.classList && keep.classList.contains("video-pod") ?
        keep : keep.querySelector(".video-pod");
    }
    var footers = document.querySelectorAll(".wb-bili-pod-foot");
    for (var i = 0; i < footers.length; i++) {
      if (!pod || !pod.contains(footers[i])) {
        if (footers[i].parentNode) footers[i].parentNode.removeChild(footers[i]);
      }
    }
    if (!pod) return;
    var footer = biliWideEnsurePodFooter(pod);
    biliWideUpdatePodFooter(footer, pod);
    biliWideBindPodRefresh(pod);
  }

  function removeBiliWideUi() {
    stopBiliWideCollectionObserver();
    biliWideUiRefresh.cancel();
    biliWidePodRefresh.cancel();
    biliWideClearDuplicates();
    var footers = document.querySelectorAll(".wb-bili-pod-foot");
    for (var f = 0; f < footers.length; f++) {
      if (footers[f].parentNode) footers[f].parentNode.removeChild(footers[f]);
    }
    var pods = document.querySelectorAll(".video-pod");
    for (var p = 0; p < pods.length; p++) {
      var handler = pods[p].__wbBiliPodRefresh;
      if (handler) {
        pods[p].removeEventListener("click", handler, true);
        pods[p].__wbBiliPodRefresh = null;
      }
    }
    biliWideDrawerOpen = false;
    biliWidePanelDirty = true;
    clearBiliWidePanelInline();
    biliWidePanelEl = null;
    biliWidePlayerWrapEl = null;
    if (biliWideLayoutRaf && typeof cancelAnimationFrame === "function") {
      cancelAnimationFrame(biliWideLayoutRaf);
      biliWideLayoutRaf = 0;
    }
    var toggle = document.getElementById(BILI_WIDE_TOGGLE_ID);
    if (toggle && toggle.parentNode) toggle.parentNode.removeChild(toggle);
    var close = document.getElementById(BILI_WIDE_CLOSE_ID);
    if (close && close.parentNode) close.parentNode.removeChild(close);
    var ui = document.getElementById(BILI_WIDE_UI_ID);
    if (ui && ui.parentNode) ui.parentNode.removeChild(ui);
  }

  function updateBiliWideUi() {
    if (!isBiliWideHost() || !isBiliWidePath()) {
      removeBiliWideUi();
      return;
    }
    biliWidePanelDirty = true;
    syncBiliWideHeader();
    ensureBiliWideUi();
    var keep = syncBiliWideCollections();
    try {
      if (keep) document.documentElement.setAttribute(BILI_WIDE_HAS_ATTR, "1");
      else document.documentElement.removeAttribute(BILI_WIDE_HAS_ATTR);
    } catch (e) { /* ignore */ }
    ensureBiliWideCollectionObserver();
    syncBiliWidePodUi(keep);
    // 默认收起：只保留右侧「选集」入口，用户手动点击后才展开浮层抽屉
    setBiliWideDrawer(keep && biliWideDrawerOpen, true);
    applyBiliWideLayout();
  }

  function applyBiliWide() {
    // 只在视频页注入：首页 / 搜索等页面没有 .video-container-v1，注入没有意义
    if (!isBiliWideHost() || !isBiliWidePath()) {
      removeBiliWideCss();
      removeBiliWideUi();
      return;
    }
    syncBiliWideHeader();
    setPageStyle(BILI_WIDE_STYLE_ID, biliWideCssFor(biliWideCurrentConfig()));
    applyBiliWideLayout();
  }

  /* ---------------- 影院模式自动滚动 ---------------- */
  function biliWideAutoScrollOn() {
    return biliWideMode(biliWideCurrentConfig()) === "cinema";
  }

  // 影院模式进页 / 换集时把播放器顶部对齐视口顶部；清爽模式保持页面原位
  function biliWideScrollToPlayer() {
    if (!isBiliWidePath()) return true;
    if (!biliWideAutoScrollOn()) return true;
    var wrap = biliWidePlayerWrap();
    if (!wrap) return false;
    var y = window.pageYOffset || 0;
    var top = wrap.getBoundingClientRect().top + y;
    // 用户已经向下滚过视频区（在看评论等）时尊重其位置，不再拽回顶部
    if (top > 4 && y < top) {
      try { window.scrollTo(0, top); } catch (e) { /* ignore */ }
    }
    return true;
  }

  var BILI_WIDE_SCROLL_RETRIES = 20;  // 播放器未渲染时的补试次数（200ms 一次，最多 4 秒）
  var biliWideScrollTries = 0;        // 剩余补试次数
  var biliWideScrollKey = "";         // 已处理过的路由（pathname + search），换集后重新滚动
  var biliWideRetryTimer = null;      // 补试定时器（自管，不占用共享调度器）

  function biliWideScrollStep() {
    var key = location.pathname + location.search;
    if (key === biliWideScrollKey) return true;
    if (!biliWideScrollToPlayer()) return false;
    biliWideScrollKey = key;
    return true;
  }

  function biliWideScheduleRetry() {
    if (biliWideRetryTimer !== null) return;
    biliWideRetryTimer = setTimeout(function () {
      biliWideRetryTimer = null;
      biliWideScrollTries--;
      if (biliWideScrollStep()) {
        biliWideScrollTries = 0;
        return;
      }
      if (biliWideScrollTries > 0) biliWideScheduleRetry();
    }, 200);
  }

  // 每次进入 /video/（首屏或站内换集）按模式决定是否滚动；播放器未渲染时补试
  function kickBiliWideScroll() {
    if (biliWideRetryTimer !== null) return;
    if (!biliWideAutoScrollOn() || !isBiliWidePath()) return;
    if (biliWideScrollStep()) return;
    if (!document.querySelector(".video-container-v1")) return;
    biliWideScrollTries = BILI_WIDE_SCROLL_RETRIES;
    biliWideScheduleRetry();
  }

  function stopBiliWideScroll() {
    biliWideScrollTries = 0;
    biliWideScrollKey = "";
    if (biliWideRetryTimer !== null) {
      clearTimeout(biliWideRetryTimer);
      biliWideRetryTimer = null;
    }
  }

  var BILI_WIDE_UI_RETRIES = 20;
  var biliWideUiTries = 0;
  var biliWideUiTimer = null;

  function biliWideUiRetryStep() {
    biliWideUiTimer = null;
    if (!isBiliWideHost() || !isBiliWidePath()) {
      biliWideUiTries = 0;
      return;
    }
    if (biliWidePlayerWrap()) {
      updateBiliWideUi();
      biliWideUiTries = 0;
      return;
    }
    biliWideUiTries--;
    if (biliWideUiTries > 0) {
      biliWideUiTimer = setTimeout(biliWideUiRetryStep, 200);
    }
  }

  function kickBiliWideUiSync() {
    updateBiliWideUi();
    if (!isBiliWidePath()) return;
    if (biliWidePlayerWrap()) return;
    if (biliWideUiTimer !== null) return;
    biliWideUiTries = BILI_WIDE_UI_RETRIES;
    if (biliWideUiTries > 0) biliWideUiTimer = setTimeout(biliWideUiRetryStep, 200);
  }

  function stopBiliWideUiRetry() {
    biliWideUiTries = 0;
    if (biliWideUiTimer !== null) {
      clearTimeout(biliWideUiTimer);
      biliWideUiTimer = null;
    }
  }

  var biliWideSettleTimer = null;
  var biliWideSettlePass = 0;

  // 站内换集 / 字体加载会让播放器高度变化：分两拍同步合集与面板几何
  function scheduleBiliWideSettle() {
    if (biliWideSettleTimer !== null) clearTimeout(biliWideSettleTimer);
    biliWideSettlePass = 0;
    var run = function () {
      biliWideSettleTimer = null;
      updateBiliWideUi();
      biliWideSettlePass++;
      if (biliWideSettlePass < 2) {
        biliWideSettleTimer = setTimeout(run, 700);
      }
    };
    biliWideSettleTimer = setTimeout(run, 350);
  }

  function activateBiliWide() {
    if (!isBiliWideHost()) return null;
    applyBiliWide();
    kickBiliWideUiSync();
    scheduleBiliWideSettle();
    var onRoute = function () {
      stopBiliWideScroll();
      stopBiliWideUiRetry();
      applyBiliWide();
      kickBiliWideUiSync();
      kickBiliWideScroll();
      scheduleBiliWideSettle();
    };
    // 站内换集不刷新页面：路由变化后重新判定路径、同步合集并滚动到播放器
    var offRoutes = wbWatchRoutes(onRoute);
    var onKey = function (e) {
      if (e.key === "Escape" && biliWideDrawerOpen) {
        e.preventDefault();
        setBiliWideDrawer(false);
      }
    };
    document.addEventListener("keydown", onKey);
    var onLoad = function () {
      updateBiliWideUi();
    };
    if (document.readyState !== "complete") {
      window.addEventListener("load", onLoad, { once: true });
    }
    kickBiliWideScroll();
    return function () {
      offRoutes();
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("load", onLoad);
      if (biliWideSettleTimer !== null) {
        clearTimeout(biliWideSettleTimer);
        biliWideSettleTimer = null;
      }
      stopBiliWideScroll();
      stopBiliWideUiRetry();
      removeBiliWideUi();
      removeBiliWideCss();
    };
  }

  defineModule({
    id: "biliWide",
    label: "B站视频页优化（清爽 / 影院双模式）",
    icon: "📺",
    hosts: ["www.bilibili.com"],
    defaults: BILI_WIDE_DEFAULTS,
    settings: BILI_WIDE_SETTINGS,
    activate: activateBiliWide,
    refresh: function () {
      applyBiliWide();
      kickBiliWideUiSync();
      if (biliWideAutoScrollOn()) kickBiliWideScroll();
      else stopBiliWideScroll();
      scheduleBiliWideSettle();
    },
    onScroll: function () {
      if (!isBiliWidePath()) return;
      scheduleBiliWideLayout();
    },
    onResize: function () {
      if (!isBiliWidePath()) return;
      scheduleBiliWideLayout();
      scheduleBiliWideSettle();
    }
  });

  /* ---------------- document-start 早期预注入 ---------------- */
  // 首帧前写入样式，避免从其他页面进入视频页时先闪现一帧原生布局；
  // 早期配置读取与 defineModule 共用 BILI_WIDE_DEFAULTS / BILI_WIDE_SETTINGS。
  bootEarlyPageStyle("biliWide", {
    styleId: BILI_WIDE_STYLE_ID,
    defaults: BILI_WIDE_DEFAULTS,
    settings: BILI_WIDE_SETTINGS,
    css: biliWideCss,
    hostOk: function () { return isBiliWideHost() && isBiliWidePath(); }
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
