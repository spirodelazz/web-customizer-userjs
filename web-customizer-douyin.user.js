// ==UserScript==
// @name         网页助手 · 抖音
// @namespace    https://github.com/spirodelazz/web-customizer-userjs#douyin
// @version      2.59.0
// @description  网页助手抖音专版：默认隐藏整个左侧导航栏，右侧面板隐藏 AI 标签与合集视频「相关推荐」标签，进入合集后后台静默预加载完整剧集，右侧合集列表支持全量搜索与一键回到顶部，隐藏下载 / APP 与顶部营销推广，视频详情页清爽模式（隐藏右侧栏并加宽播放器）。
// @author       spirodelazz
// @homepageURL  https://github.com/spirodelazz/web-customizer-userjs
// @supportURL   https://github.com/spirodelazz/web-customizer-userjs/issues
// @source       https://github.com/spirodelazz/web-customizer-userjs/
// @downloadURL  https://raw.githubusercontent.com/spirodelazz/web-customizer-userjs/main/web-customizer-douyin.user.js
// @updateURL    https://raw.githubusercontent.com/spirodelazz/web-customizer-userjs/main/web-customizer-douyin.user.js
// @match        *://*.douyin.com/*
// @run-at       document-start
// @noframes
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_registerMenuCommand
// @license      MIT
// ==/UserScript==

(function () {
  "use strict";
  var WB_TARGET_ID = "douyin";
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

  /* ---------------- 抖音合集纯函数工具（可单测） ---------------- */
  function douyinNormalizeTextWidth(text) {
    var raw = String(text || "");
    var out = "";
    for (var i = 0; i < raw.length; i++) {
      var code = raw.charCodeAt(i);
      if (code === 0x3000) out += " ";
      else if (code >= 0xff01 && code <= 0xff5e) out += String.fromCharCode(code - 0xfee0);
      else out += raw.charAt(i);
    }
    return out;
  }

  function douyinNormalizeMixQuery(query) {
    return douyinNormalizeTextWidth(query)
      .replace(/\s+/g, " ")
      .trim()
      .toLowerCase();
  }

  var DY_CN_DIGITS = {
    零: 0,
    〇: 0,
    一: 1,
    二: 2,
    两: 2,
    三: 3,
    四: 4,
    五: 5,
    六: 6,
    七: 7,
    八: 8,
    九: 9
  };

  function douyinChineseNumber(text) {
    if (!/^[零〇一二两三四五六七八九十百千]+$/.test(text)) return "";
    var total = 0;
    var section = 0;
    var number = 0;
    for (var i = 0; i < text.length; i++) {
      var ch = text.charAt(i);
      if (Object.prototype.hasOwnProperty.call(DY_CN_DIGITS, ch)) {
        number = DY_CN_DIGITS[ch];
        continue;
      }
      var unit = ch === "十" ? 10 : ch === "百" ? 100 : 1000;
      if (unit === 1000) {
        section = (section + (number || 1)) * unit;
      } else {
        section += (number || 1) * unit;
      }
      number = 0;
    }
    total = section + number;
    return total > 0 ? String(total) : "";
  }

  function douyinMixTokenMatches(text, token) {
    if (!token) return true;
    if (text.indexOf(token) >= 0) return true;
    var match = token.match(/^第?([零〇一二两三四五六七八九十百千]+)集?$/);
    if (!match) return false;
    var num = douyinChineseNumber(match[1]);
    if (!num) return false;
    if (token.charAt(0) === "第" || token.charAt(token.length - 1) === "集") {
      return text.indexOf("第" + num + "集") >= 0 || text.indexOf(num + "集") >= 0;
    }
    return text.indexOf(num) >= 0;
  }

  function douyinMixMetaText(text) {
    if (!text) return true;
    if (/^\d{1,2}:\d{2}(?::\d{2})?$/.test(text)) return true;
    if (/^\d+(?:\.\d+)?[万亿wWkK]?$/.test(text)) return true;
    return /^(播放中|播放|点赞|评论|分享|收藏)$/.test(text);
  }

  function douyinVideoIdFromUrl(pathname, search) {
    var id = "";
    try {
      var match = String(pathname || "").match(/\/video\/(\d{3,})/);
      if (match) id = match[1];
      if (!id) {
        var parts = String(search || "")
          .replace(/^\?/, "")
          .split("&");
        for (var i = 0; i < parts.length; i++) {
          var kv = parts[i].split("=");
          var key = decodeURIComponent(kv[0] || "");
          if (!/^(modal_id|aweme_id|vid|item_id)$/.test(key)) continue;
          var val = decodeURIComponent(kv[1] || "");
          if (/^\d{3,}$/.test(val)) {
            id = val;
            break;
          }
        }
      }
    } catch (e) {
      /* 忽略地址解析异常 */
    }
    return id;
  }

  function douyinEpisodeFromText(text) {
    var match = String(text || "").match(/第\s*(\d{1,4})\s*集/);
    return match ? "第" + match[1] + "集" : "";
  }

  if (typeof module === "object" && module.exports) {
    module.exports = {
      douyinNormalizeTextWidth: douyinNormalizeTextWidth,
      douyinNormalizeMixQuery: douyinNormalizeMixQuery,
      douyinChineseNumber: douyinChineseNumber,
      douyinMixTokenMatches: douyinMixTokenMatches,
      douyinMixMetaText: douyinMixMetaText,
      douyinVideoIdFromUrl: douyinVideoIdFromUrl,
      douyinEpisodeFromText: douyinEpisodeFromText
    };
  }

  /* ---------------- 右侧合集列表：搜索 + 回到顶部 ---------------- */
  var douyinMixApiStatus = "idle";
  var douyinMixApiFor = "";
  var douyinMixApiFailKey = "";
  var douyinMixApiFailAt = 0;
  var douyinMixApiReqSeq = 0;
  var douyinMixApiCatalog = null;
  var douyinMixApiDetailCache = {};
  var douyinMixApiCache = {};
  var douyinMixResultsKey = "";
  var douyinMixBridgeReady = false;
  var douyinMixBridgeBound = false;
  var douyinMixBridgeSeq = 0;
  var douyinMixBridgePending = {};
  var douyinMixApiBridgeMode = "";
  var douyinMixApiLastError = "";
  var douyinMixApiAttempts = 0;
  var douyinMixApiRetryTimer = 0;
  var douyinMixApiFailStreak = 0;
  var douyinMixSeenKey = "";
  var douyinMixSeenAt = 0;
  var douyinMixHeaderCacheKey = "";
  var douyinMixHeaderCacheEl = null;
  var douyinMixHeaderCacheAt = 0;
  var douyinMixHeaderMissKey = "";
  var douyinMixHeaderMissAt = 0;
  var douyinMixCatalogIndexRef = null;
  var douyinMixCatalogIndexMaps = null;
  var douyinMixPaddedEls = [];
  var douyinMixBarHeightCache = 48;
  var douyinMixBarResizeObs = null;
  var douyinMixBarResizeEl = null;
  var douyinMixBarStyleRef = null;
  var douyinMixBarStyleLast = {};
  var douyinMixScrollCacheNode = null;
  var douyinMixScrollCacheFlags = "";
  var douyinMixScrollCacheBox = null;
  var douyinMixScrollCacheAt = 0;
  var douyinMixKnownItems = typeof WeakSet === "function" ? new WeakSet() : null;
  var douyinMixKeyCache = typeof WeakMap === "function" ? new WeakMap() : null;
  var douyinMixInCache = typeof WeakMap === "function" ? new WeakMap() : null;
  var douyinMixItemTextCache = typeof WeakMap === "function" ? new WeakMap() : null;
  var douyinMixItemPlainTextCache =
    typeof WeakMap === "function" ? new WeakMap() : null;
  var douyinMixTotalCacheKey = "";
  var douyinMixTotalCacheNode = null;
  var douyinMixTotalCacheVal = 0;
  var douyinMixTotalCacheAt = 0;
  var douyinMixFilterToken = 0;
  var douyinMixRenderedRows = null;
  var douyinMixRenderedShown = 0;
  var douyinMixIdlePrefetchHandle = 0;
  var douyinMixIdlePrefetchTimer = 0;
  var douyinMixIdlePrefetchKey = "";
  var douyinMixPrefetchPaused = false;
  var douyinMixToolbarCancel = null;

  function douyinIsVisible(el) {
    if (!el || el.nodeType !== 1 || !el.getBoundingClientRect) return false;
    if (!douyinIsShown(el)) return false;
    var rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  }

  function douyinIsShown(el) {
    if (!el || el.nodeType !== 1) return false;
    if (typeof el.checkVisibility === "function") {
      try {
        return el.checkVisibility({ opacityProperty: false, visibilityProperty: true });
      } catch (e) {
        /* 不支持参数时退回逐层样式判断 */
      }
    }
    var node = el;
    while (node && node.nodeType === 1 && node !== document.documentElement) {
      var cs = getComputedStyle(node);
      if (cs.display === "none" || cs.visibility === "hidden") return false;
      node = node.parentElement;
    }
    return true;
  }

  function douyinHasMixMedia(el) {
    if (!el || el.nodeType !== 1) return false;
    var style = (el.getAttribute && el.getAttribute("style")) || "";
    if (style.indexOf("background-image") >= 0) return true;
    return !!(el.querySelector && el.querySelector('img,video,picture,canvas,[style*="background-image"]'));
  }

  function douyinMixItemScore(el) {
    if (!el || el.nodeType !== 1 || el.getAttribute(DY_MIX_UI_ATTR)) return 0;
    if (el.matches && el.matches('a[href*="/video/"]')) return 3;
    if (el.querySelector && el.querySelector('a[href*="/video/"]')) return 3;
    var text = douyinCleanText(el);
    if (!text || text.length < 4 || text.length > 1000) return 0;
    var episode = /^第\d{1,4}[集期话回]/.test(text);
    if (episode) return 2;
    if (douyinHasMixMedia(el) && text.length >= 8) return 1;
    return 0;
  }

  function douyinFindMixItems(parent) {
    var kids = (parent && parent.children) || [];
    var items = [];
    for (var i = 0; i < kids.length; i++) {
      var kid = kids[i];
      if (douyinMixKnownItems && douyinMixKnownItems.has(kid)) {
        items.push(kid);
        continue;
      }
      if (douyinMixItemScore(kid) > 0) {
        if (douyinMixKnownItems) douyinMixKnownItems.add(kid);
        items.push(kid);
      }
    }
    return items;
  }

  function douyinMixDepth(scope, el) {
    var depth = 0;
    var node = el;
    while (node && node !== scope && depth < 32) {
      depth++;
      node = node.parentElement;
    }
    return node === scope ? depth : 32;
  }

  function douyinFindMixList(scope) {
    if (!scope || !scope.querySelectorAll) return null;
    var anchors = scope.querySelectorAll('a[href*="/video/"]');
    var best = null;
    var checked = [];
    function inspectUp(startNode) {
      var node = startNode;
      while (node && node.nodeType === 1) {
        if (checked.indexOf(node) < 0) {
          checked.push(node);
          var items = douyinFindMixItems(node);
          if (items.length >= 2 && douyinIsShown(node)) {
            var depth = douyinMixDepth(scope, node);
            if (
              !best ||
              items.length > best.items.length ||
              (items.length === best.items.length && depth < best.depth)
            ) {
              best = { listEl: node, items: items, depth: depth };
            }
          }
        }
        if (node === scope || !scope.contains(node)) break;
        node = node.parentElement;
      }
    }
    var i;
    for (i = 0; i < anchors.length; i++) inspectUp(anchors[i].parentElement);
    if (!best) {
      var media = scope.querySelectorAll('img,video,picture,[style*="background-image"]');
      for (i = 0; i < media.length; i++) inspectUp(media[i].parentElement);
    }
    if (!best) {
      var rows = scope.querySelectorAll('li,[role="listitem"]');
      for (i = 0; i < rows.length; i++) inspectUp(rows[i].parentElement);
    }
    if (!best) {
      var all = scope.querySelectorAll("div,span,a,h3,h4,p");
      for (i = 0; i < all.length; i++) {
        if (all[i].children.length > 30) continue;
        var text = douyinCleanText(all[i]);
        if (text.length < 4 || text.length > 300) continue;
        if (/^第\d{1,4}[集期话回]/.test(text)) inspectUp(all[i]);
      }
    }
    return best;
  }

  function douyinFindMixIn(scope, mountFallback) {
    if (!scope || !scope.querySelectorAll) return null;
    var now = Date.now();
    var cached = douyinMixInCache ? douyinMixInCache.get(scope) : null;
    if (
      cached &&
      cached.listEl &&
      cached.listEl.isConnected &&
      now - cached.at < 6000 &&
      (scope === cached.listEl || (scope.contains && scope.contains(cached.listEl))) &&
      douyinIsShown(cached.listEl)
    ) {
      var cachedItems = douyinFindMixItems(cached.listEl);
      if (cachedItems.length >= 2) {
        var cachedMount =
          cached.mount && cached.mount.isConnected
            ? cached.mount
            : mountFallback || cached.listEl;
        return { mount: cachedMount || cached.listEl, listEl: cached.listEl, items: cachedItems };
      }
    }
    var remember = function (info) {
      if (douyinMixInCache && info && info.listEl) {
        douyinMixInCache.set(scope, {
          mount: info.mount,
          listEl: info.listEl,
          at: Date.now()
        });
      }
      return info;
    };
    var roots = scope.querySelectorAll('[data-e2e="aweme-mix"]');
    for (var i = 0; i < roots.length; i++) {
      if (!douyinIsVisible(roots[i])) continue;
      var rootList = douyinFindMixList(roots[i]);
      if (rootList) {
        return remember({ mount: roots[i], listEl: rootList.listEl, items: rootList.items });
      }
    }
    var list = douyinFindMixList(scope);
    if (!list) return null;
    return remember({
      mount: mountFallback || list.listEl,
      listEl: list.listEl,
      items: list.items
    });
  }

  function douyinFindMixContext() {
    if (!document.body) return null;
    var i;
    var activeTabs = document.querySelectorAll(
      '.semi-tabs-tab-active,.semi-tabs-tab[aria-selected="true"]'
    );
    for (i = 0; i < activeTabs.length; i++) {
      var tab = activeTabs[i];
      if (!/^(合集|短剧|选集)/.test(douyinAiTabText(tab))) continue;
      if (!tab.closest || !tab.closest(DY_PANEL_SEL)) continue;
      if (!douyinIsVisible(tab)) continue;
      var semi = tab.closest ? tab.closest(".semi-tabs") : null;
      if (!semi) continue;
      if (!douyinIsVisible(semi)) continue;
      var pane = semi.querySelector(".semi-tabs-pane-active");
      if (pane && douyinIsVisible(pane)) {
        var paneCtx = douyinFindMixIn(pane, pane);
        if (paneCtx) return paneCtx;
      }
      var content = semi.querySelector(".semi-tabs-content");
      var mount = content && douyinIsVisible(content) ? content : semi;
      var contentCtx = douyinFindMixIn(mount, mount);
      if (contentCtx) return contentCtx;
      var host = semi;
      for (var up = 0; up < 4 && host && host !== document.body; up++, host = host.parentElement) {
        var hostCtx = douyinFindMixIn(host, null);
        if (hostCtx) return hostCtx;
      }
    }
    var roots = document.querySelectorAll(DY_PANEL_SEL);
    for (i = 0; i < roots.length; i++) {
      var root = roots[i];
      if (!douyinIsVisible(root)) continue;
      var hasBar = !!root.querySelector(".semi-tabs-bar > .semi-tabs-tab");
      var active = root.querySelector(
        '.semi-tabs-bar > .semi-tabs-tab-active,.semi-tabs-bar > .semi-tabs-tab[aria-selected="true"]'
      );
      if (hasBar && active && !/^(合集|短剧|选集)/.test(douyinAiTabText(active))) continue;
      var activePane = root.querySelector(".semi-tabs-pane-active");
      var contentBox = root.querySelector(".semi-tabs-content");
      var scope =
        activePane && douyinIsVisible(activePane)
          ? activePane
          : contentBox && douyinIsVisible(contentBox)
            ? contentBox
            : root;
      var rootCtx = douyinFindMixIn(scope, scope === root ? null : scope);
      if (rootCtx) return rootCtx;
    }
    var mixRoots = document.querySelectorAll('[data-e2e="aweme-mix"]');
    for (i = 0; i < mixRoots.length; i++) {
      if (
        !mixRoots[i].closest ||
        !mixRoots[i].closest(DY_PANEL_SEL + ',[data-e2e="video-detail"]')
      ) {
        continue;
      }
      if (!douyinIsVisible(mixRoots[i])) continue;
      var info = douyinFindMixList(mixRoots[i]);
      if (info) return { mount: mixRoots[i], listEl: info.listEl, items: info.items };
    }
    return null;
  }

  function douyinRefreshMixCtx(ctx) {
    if (!ctx || !ctx.mount || !document.contains(ctx.mount)) return null;
    var info = douyinFindMixIn(ctx.mount, ctx.mount);
    if (!info) return null;
    return { mount: info.mount || ctx.mount, listEl: info.listEl, items: info.items };
  }

  function douyinMixItemsHost(ctx) {
    var items = (ctx && ctx.items) || [];
    return items.length ? items[0].parentElement : null;
  }

  function douyinMixHeaderKeyText(header) {
    if (!header) return "";
    var title = header.querySelector ? header.querySelector("h1,h2,h3,h4") : null;
    var text = douyinCleanText(title || header);
    text = text.replace(
      /(?:\d+(?:\.\d+)?万?次?播放|更新至第?\d+集|全\d+集|共\d+集|播放中)/g,
      ""
    );
    return text.slice(0, 80);
  }

  function douyinMixKey(ctx) {
    if (ctx && typeof ctx === "object" && douyinMixKeyCache) {
      var now = Date.now();
      var url = "";
      try {
        url = String(location.href || "");
      } catch (e) {
        url = "";
      }
      var cached = douyinMixKeyCache.get(ctx);
      if (cached && cached.url === url && now - cached.at < 1000) return cached.key;
      var computed = douyinComputeMixKey(ctx);
      douyinMixKeyCache.set(ctx, { key: computed, at: now, url: url });
      return computed;
    }
    return douyinComputeMixKey(ctx);
  }

  function douyinComputeMixKey(ctx) {
    var mount = ctx && ctx.mount;
    var header =
      mount && mount.querySelector
        ? mount.querySelector('[data-e2e="cover-age-title-container"]')
        : null;
    var key = douyinMixHeaderKeyText(header);
    var modalId = douyinMixModalId();
    if (!key) key = douyinMixKeyFromAncestors(ctx);
    if (!key && modalId) key = "cur:" + modalId;
    if (!key) {
      var currentId = douyinMixCurrentVideoId();
      if (currentId) key = "cur:" + currentId;
    }
    // 弹层虚拟列表会随滚动回收条目：首条文本 / 首个 vid 都会变化，
    // 若拿它们当合集键，输入搜索触发列表回到顶部时会被误判成切换合集而清空输入。
    if (!key && ctx && ctx.items && ctx.items.length) {
      key = douyinMixItemText(ctx.items[0]).slice(0, 40);
    }
    if (!key && ctx && ctx.items && ctx.items.length) {
      for (var i = 0; i < ctx.items.length; i++) {
        var itemId = douyinMixItemVideoId(ctx.items[i]);
        if (itemId) {
          key = "vid:" + itemId;
          break;
        }
      }
    }
    if (!key && !modalId && ctx && ctx.listEl && ctx.listEl.firstElementChild) {
      key = douyinCleanText(ctx.listEl.firstElementChild.textContent || "").slice(0, 40);
    }
    if (!key && !modalId && mount) key = douyinCleanText(mount.textContent || "").slice(0, 40);
    return key;
  }

  function douyinMixModalId() {
    var match = String((location && location.search) || "").match(/[?&]modal_id=([^&#]+)/);
    return match ? match[1] : "";
  }

  // 弹层 / 虚拟列表场景下 mount 可能只是无文本的 UL，标题容器位于其祖先侧栏内。
  function douyinMixKeyFromAncestors(ctx) {
    var node = ctx && (ctx.mount || ctx.listEl);
    for (var up = 0; up < 10 && node; up++, node = node.parentElement) {
      if (node === document.body || node === document.documentElement) break;
      var header = node.querySelector
        ? node.querySelector('[data-e2e="cover-age-title-container"]')
        : null;
      if (header) {
        var text = douyinMixHeaderKeyText(header);
        if (text) return text;
      }
    }
    return "";
  }

  function douyinMixHeaderEl(ctx) {
    var mount = ctx && ctx.mount;
    if (!mount || !mount.querySelector) return null;
    return mount.querySelector('[data-e2e="cover-age-title-container"]');
  }

  function douyinMixFindHeaderTitle(scope, host, listTop) {
    if (!scope || !scope.ownerDocument || !scope.ownerDocument.createTreeWalker) return null;
    var walker;
    try {
      walker = scope.ownerDocument.createTreeWalker(scope, 4, null, false);
    } catch (e) {
      return null;
    }
    var best = null;
    var bestBottom = -1;
    var checked = [];
    var titleRe = /^(合集|短剧|选集)[·:：]/;
    var seen = 0;
    var node = walker.nextNode();
    while (node && seen < 6000) {
      seen++;
      var value = node.nodeValue || "";
      if (value.length > 200 || !/(合集|短剧|选集)/.test(value)) {
        node = walker.nextNode();
        continue;
      }
      var el = node.parentElement;
      for (var up = 0; up < 4 && el && el.nodeType === 1; up++, el = el.parentElement) {
        if (el === scope || el === host || (host && el.contains(host))) break;
        if (el === document.body || el === document.documentElement) break;
        if (checked.indexOf(el) >= 0) continue;
        checked.push(el);
        if (el.children && el.children.length > 4) continue;
        if (el.closest && el.closest("[" + DY_MIX_UI_ATTR + "]")) continue;
        var text = douyinCleanText(el);
        if (!text || text.length > 24 || !titleRe.test(text)) continue;
        if (!douyinIsShown(el)) continue;
        var rect = el.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) continue;
        if (rect.bottom > listTop + 8) continue;
        if (rect.bottom > bestBottom) {
          bestBottom = rect.bottom;
          best = el;
        }
      }
      node = walker.nextNode();
    }
    return best;
  }

  // 查找合集标题区域：直连页在 aweme-mix 内；弹层 / 虚拟列表的 mount 只是 UL，
  // 标题块位于列表上方的侧栏祖先或前置兄弟节点中。
  function douyinFindMixHeaderBlock(ctx) {
    var cacheKey = douyinMixKey(ctx);
    var now = Date.now();
    if (
      cacheKey &&
      cacheKey === douyinMixHeaderCacheKey &&
      douyinMixHeaderCacheEl &&
      douyinMixHeaderCacheEl.isConnected &&
      now - douyinMixHeaderCacheAt < 400
    ) {
      return douyinMixHeaderCacheEl;
    }
    if (
      cacheKey &&
      cacheKey === douyinMixHeaderMissKey &&
      now - douyinMixHeaderMissAt < 800
    ) {
      return null;
    }
    var found = douyinFindMixHeaderBlockUncached(ctx);
    if (found) {
      douyinMixHeaderCacheKey = cacheKey;
      douyinMixHeaderCacheEl = found;
      douyinMixHeaderCacheAt = now;
      douyinMixHeaderMissKey = "";
      douyinMixHeaderMissAt = 0;
    } else if (cacheKey) {
      douyinMixHeaderMissKey = cacheKey;
      douyinMixHeaderMissAt = now;
      douyinMixHeaderCacheEl = null;
      douyinMixHeaderCacheAt = 0;
    }
    return found;
  }

  function douyinFindMixHeaderBlockUncached(ctx) {
    if (!ctx) return null;
    var direct = douyinMixHeaderEl(ctx);
    if (direct && douyinIsShown(direct)) return direct;
    var host = douyinMixItemsHost(ctx) || ctx.listEl;
    var listRect =
      ctx.listEl && ctx.listEl.getBoundingClientRect
        ? ctx.listEl.getBoundingClientRect()
        : null;
    var listTop =
      listRect && listRect.height > 0
        ? listRect.top
        : host && host.getBoundingClientRect
          ? host.getBoundingClientRect().top
          : window.innerHeight || 0;
    var node = host;
    for (var up = 0; up < 10 && node; up++, node = node.parentElement) {
      if (node === document.body || node === document.documentElement) break;
      if (!node.querySelector) continue;
      var header = node.querySelector('[data-e2e="cover-age-title-container"]');
      if (header && douyinIsShown(header)) {
        var hr = header.getBoundingClientRect();
        if (hr.height > 0 && hr.bottom <= listTop + 8) return header;
      }
    }
    var scope = host;
    for (var up2 = 0; up2 < 6 && scope; up2++, scope = scope.parentElement) {
      if (scope === document.body || scope === document.documentElement) break;
      var title = douyinMixFindHeaderTitle(scope, host, listTop);
      if (!title) continue;
      var block = title;
      var parent = title.parentElement;
      while (parent && parent !== scope && !(host && parent.contains(host))) {
        var pr = parent.getBoundingClientRect();
        if (pr.height <= 0 || pr.height > 220 || pr.bottom > listTop + 10) break;
        if (douyinCleanText(parent).length > 160) break;
        block = parent;
        parent = parent.parentElement;
      }
      return block;
    }
    return null;
  }

  function douyinMixBarHeight() {
    var bar = document.getElementById(DY_MIX_TOOLBAR_ID);
    if (!bar) return 48;
    if (bar.style.display !== "none") {
      var height = bar.offsetHeight || 0;
      if (height > 0) {
        douyinMixBarHeightCache = height;
        return height;
      }
    }
    return douyinMixBarHeightCache || 48;
  }

  function douyinSetMixBarStyle(bar, prop, value) {
    if (!bar) return;
    if (douyinMixBarStyleRef !== bar) {
      douyinMixBarStyleRef = bar;
      douyinMixBarStyleLast = {};
    }
    if (douyinMixBarStyleLast[prop] === value) return;
    douyinMixBarStyleLast[prop] = value;
    bar.style[prop] = value;
  }

  // 用 ResizeObserver 异步记录工具条高度：滚动帧里只读缓存，避免写完宽度又读
  // offsetHeight 触发同步布局。首次观察前按 CSS 固定高度 48px 兜底。
  function douyinTrackMixBarHeight(bar) {
    if (!bar) return douyinMixBarHeightCache || 48;
    if (typeof ResizeObserver === "function") {
      if (douyinMixBarResizeEl !== bar || !douyinMixBarResizeObs) {
        if (douyinMixBarResizeObs) {
          try {
            douyinMixBarResizeObs.disconnect();
          } catch (e) {
            /* 忽略观察器异常 */
          }
        }
        douyinMixBarResizeEl = bar;
        douyinMixBarHeightCache = 48;
        try {
          douyinMixBarResizeObs = new ResizeObserver(function (entries) {
            var entry = entries && entries[0];
            var h = 0;
            if (entry) {
              var size = entry.borderBoxSize;
              if (size) {
                if (typeof size.length === "number" && !size.blockSize) size = size[0];
                if (size && size.blockSize) h = size.blockSize;
              }
            }
            if (!h) {
              try {
                h = bar.offsetHeight || 0;
              } catch (e) {
                h = 0;
              }
            }
            if (!h && entry && entry.contentRect) h = entry.contentRect.height;
            if (h > 0) douyinMixBarHeightCache = Math.max(1, Math.round(h));
          });
          douyinMixBarResizeObs.observe(bar);
        } catch (e) {
          douyinMixBarResizeObs = null;
        }
      }
      return douyinMixBarHeightCache || 48;
    }
    return douyinMixBarHeightCache || 48;
  }

  function douyinFullscreenElement() {
    return document.fullscreenElement || document.webkitFullscreenElement || null;
  }

  function douyinMixBarMountPoint() {
    var fs = douyinFullscreenElement();
    if (fs && /^(VIDEO|CANVAS|IFRAME)$/i.test(fs.tagName || "")) return null;
    return fs || document.body;
  }

  // 工具条不进入站点 DOM：站点重渲染会把节点挪到条目之间（曾出现在第 1 集
  // 与第 2 集之间）。这里改为 body 上的固定悬浮条，按条目容器的实时几何贴在
  // 列表上方，并给条目容器补出等高的顶部留白，既不遮条目也不参与站点重排。
  // 弹层虚拟列表：挂载点就是列表 UL 本身且无 aweme-mix / 标题文本，站点自行管理分批加载。
  function douyinMixIsVirtualModal(ctx) {
    if (!ctx) return false;
    var host = douyinMixItemsHost(ctx) || ctx.listEl;
    if (!host || host.tagName !== "UL") return false;
    if (douyinMixHeaderEl(ctx)) return false;
    if (ctx.mount && ctx.mount !== host && ctx.mount.tagName !== "UL") return false;
    return true;
  }

  function douyinSyncMixToolbarPosition(ctx, bar) {
    if (!bar) return;
    var mount = douyinMixBarMountPoint();
    if (!mount) {
      douyinReleaseMixPads(null);
      douyinSetMixBarStyle(bar, "display", "none");
      return;
    }
    if (bar.parentNode !== mount) mount.appendChild(bar);
    var host = douyinMixItemsHost(ctx) || (ctx && ctx.listEl);
    if (!host || !host.getBoundingClientRect) {
      douyinReleaseMixPads(null);
      douyinSetMixBarStyle(bar, "display", "none");
      return;
    }
    douyinReleaseMixPads(host);
    // ---- 读取阶段：几何 / 文本读取全部完成后才写样式，避免读写交错触发同步布局 ----
    var hostPadMode =
      host.getAttribute(DY_MIX_PAD_PROP_ATTR) === "margin" ? "margin" : "padding";
    var currentOffset =
      hostPadMode === "margin" ? parseFloat(host.style.marginTop) || 0 : 0;
    var rect = host.getBoundingClientRect();
    var baseRectTop = rect.top - currentOffset;
    var vw = window.innerWidth || 0;
    var vh = window.innerHeight || 0;
    var box = douyinMixScrollTarget(ctx, true, false);
    var boxRect = box ? box.getBoundingClientRect() : null;
    var clipTop = 0;
    var clipBottom = vh;
    if (boxRect) {
      clipBottom = Math.min(vh || boxRect.bottom, boxRect.bottom);
      // 宿主自身就是滚动容器（虚拟弹层列表）时，其 top 会随 margin 留白移动，
      // 不能拿来当可视区上沿，否则会形成留白递增的正反馈。
      if (box !== host) clipTop = Math.max(0, boxRect.top);
    }
    var now = Date.now();
    var ctxKey = douyinMixKey(ctx);
    if (!douyinMixSeenKey || ctxKey !== douyinMixSeenKey) {
      douyinMixSeenKey = ctxKey;
      douyinMixSeenAt = now;
    }
    var headerBlock = douyinFindMixHeaderBlock(ctx);
    var headerRect = headerBlock ? headerBlock.getBoundingClientRect() : null;
    var headerBottom =
      headerRect && headerRect.height > 0 ? headerRect.bottom : 0;
    if (headerBottom > 0 && baseRectTop <= clipTop + 1) {
      if (headerBottom > clipTop) clipTop = Math.max(clipTop, headerBottom);
    }
    var left = Math.max(0, rect.left);
    var width = Math.max(0, Math.min(rect.width, vw > 0 ? vw - left : rect.width));
    if (rect.width <= 0 || width <= 0) {
      douyinSetMixBarStyle(bar, "display", "none");
      return;
    }
    if (!headerBlock && now - douyinMixSeenAt < 1200) {
      douyinReleaseMixPads(null);
      douyinSetMixBarStyle(bar, "display", "none");
      return;
    }
    var height = douyinTrackMixBarHeight(bar);
    var top = Math.max(baseRectTop, clipTop);
    if (headerBottom > 0) {
      if (headerBottom > top + 1) {
        // 初始挂载时列表容器可能还在标题上方 / 标题晚渲染：直接落到标题下方
        top = headerBottom + 4;
      } else if (
        top - headerBottom > 8 &&
        top - headerBottom < 160 &&
        baseRectTop >= headerBottom - 1
      ) {
        // 标题块与列表顶部之间有空行：把工具条上提到标题下方
        top = headerBottom + 6;
      }
    }
    top = Math.max(top, clipTop);
    if (rect.bottom <= clipTop + 2 || top + height > clipBottom - 2) {
      douyinSetMixBarStyle(bar, "display", "none");
      return;
    }
    var items = (ctx && ctx.items) || [];
    var firstChild = host.firstElementChild;
    var canPad = !firstChild || firstChild === items[0] || items.indexOf(firstChild) >= 0;
    var desiredMode = canPad && douyinMixIsVirtualModal(ctx) ? "margin" : "padding";
    var styleProp = desiredMode === "margin" ? "marginTop" : "paddingTop";
    var padBaseTop = baseRectTop;
    if (canPad && box && box !== host && desiredMode === "margin") {
      // 弹层列表在独立滚动容器内：宿主 top 会随 scrollTop 变化，
      // 若把 scrollTop 算进留白，会每滚一下就把 margin 叠高，最终破坏站点懒加载。
      padBaseTop = baseRectTop + Math.max(0, box.scrollTop || 0);
    }
    var pad = "";
    if (canPad) {
      var padPx = Math.max(8, Math.round(top + height + 8 - padBaseTop));
      pad = padPx + "px";
    }
    // ---- 写入阶段 ----
    douyinSetMixBarStyle(bar, "display", "flex");
    douyinSetMixBarStyle(bar, "left", Math.round(left) + "px");
    douyinSetMixBarStyle(bar, "width", Math.round(width) + "px");
    if (width < 300) {
      if (bar.getAttribute(DY_MIX_COMPACT_ATTR) !== "1") {
        bar.setAttribute(DY_MIX_COMPACT_ATTR, "1");
      }
    } else if (bar.getAttribute(DY_MIX_COMPACT_ATTR) === "1") {
      bar.removeAttribute(DY_MIX_COMPACT_ATTR);
    }
    douyinSetMixBarStyle(bar, "top", Math.round(top) + "px");
    if (!canPad) {
      douyinRestoreMixPad(host);
      return;
    }
    if (host.getAttribute(DY_MIX_PAD_ATTR) !== null && hostPadMode !== desiredMode) {
      var oldProp = hostPadMode === "margin" ? "marginTop" : "paddingTop";
      host.style[oldProp] = host.getAttribute(DY_MIX_PAD_ATTR) || "";
      host.removeAttribute(DY_MIX_PAD_ATTR);
      host.removeAttribute(DY_MIX_PAD_PROP_ATTR);
    }
    if (host.getAttribute(DY_MIX_PAD_ATTR) === null) {
      host.setAttribute(DY_MIX_PAD_ATTR, host.style[styleProp] || "");
      host.setAttribute(DY_MIX_PAD_PROP_ATTR, desiredMode);
    }
    if (host.style[styleProp] !== pad) host.style[styleProp] = pad;
    if (douyinMixPaddedEls.indexOf(host) < 0) douyinMixPaddedEls.push(host);
  }

  // 进入弹层 / 列表重渲染时 host 可能从外层容器切换为内层列表，
  // 之前容器上的工具条留白必须还原，否则标题上方会出现永久空白块。
  function douyinForgetMixPad(el) {
    for (var i = douyinMixPaddedEls.length - 1; i >= 0; i--) {
      if (douyinMixPaddedEls[i] === el) douyinMixPaddedEls.splice(i, 1);
    }
  }

  function douyinRestoreMixPad(el) {
    if (!el) return;
    douyinForgetMixPad(el);
    if (el.getAttribute(DY_MIX_PAD_ATTR) === null) return;
    var prop =
      el.getAttribute(DY_MIX_PAD_PROP_ATTR) === "margin" ? "marginTop" : "paddingTop";
    el.style[prop] = el.getAttribute(DY_MIX_PAD_ATTR) || "";
    el.removeAttribute(DY_MIX_PAD_ATTR);
    el.removeAttribute(DY_MIX_PAD_PROP_ATTR);
  }

  function douyinReleaseMixPads(currentHost) {
    for (var i = douyinMixPaddedEls.length - 1; i >= 0; i--) {
      var el = douyinMixPaddedEls[i];
      if (el === currentHost) continue;
      douyinRestoreMixPad(el);
    }
  }

  function douyinMixItemText(item) {
    if (!item) return "";
    var now = Date.now();
    var anchor = item.querySelector ? item.querySelector('a[href*="/video/"]') : null;
    var sig = anchor ? anchor.getAttribute("href") || "" : "";
    if (douyinMixItemTextCache) {
      var cached = douyinMixItemTextCache.get(item);
      if (cached && cached.sig === sig && now - cached.at < 4000) return cached.text;
    }
    var parts = [];
    var seen = typeof Object.create === "function" ? Object.create(null) : {};
    if (item && item.querySelectorAll) {
      var nodes = item.querySelectorAll("*");
      for (var i = 0; i < nodes.length; i++) {
        var el = nodes[i];
        if (el.children && el.children.length > 0) continue;
        var raw = String(el.textContent || "")
          .replace(/\s+/g, " ")
          .trim();
        if (!raw || raw.length < 2 || douyinMixMetaText(raw)) continue;
        if (!seen[raw]) {
          seen[raw] = 1;
          parts.push(raw);
        }
      }
    }
    var text = parts.join(" ");
    if (!text) text = String((item && item.textContent) || "");
    var alts = item && item.querySelectorAll ? item.querySelectorAll("img[alt]") : [];
    for (var j = 0; j < alts.length; j++) {
      var alt = alts[j].getAttribute("alt");
      if (alt) text += " " + alt;
    }
    text = douyinNormalizeTextWidth(text).toLowerCase();
    if (douyinMixItemTextCache) {
      douyinMixItemTextCache.set(item, { text: text, at: now, sig: sig });
    }
    return text;
  }

  function douyinMixMatches(item, query) {
    var text = douyinMixItemText(item);
    var tokens = query.split(" ");
    for (var i = 0; i < tokens.length; i++) {
      if (!douyinMixTokenMatches(text, tokens[i])) return false;
    }
    return true;
  }

  function douyinMixScrollTarget(ctx, allowWide, needOverflow) {
    var node = (ctx && (ctx.listEl || ctx.mount)) || null;
    var startNode = node;
    var flags = (allowWide ? "1" : "0") + (needOverflow ? "1" : "0");
    var nowMs = Date.now();
    if (
      startNode &&
      douyinMixScrollCacheNode === startNode &&
      douyinMixScrollCacheFlags === flags &&
      nowMs - douyinMixScrollCacheAt < 500 &&
      (douyinMixScrollCacheBox ? douyinMixScrollCacheBox.isConnected : true)
    ) {
      return douyinMixScrollCacheBox;
    }
    var docEl = document.documentElement;
    var vw = window.innerWidth || (docEl && docEl.clientWidth) || 0;
    var wide = null;
    for (var up = 0; up < 16 && node && node.nodeType === 1; up++) {
      if (node === document.body || node === document.documentElement) break;
      var cs = getComputedStyle(node);
      if (/(auto|scroll|overlay)/.test(cs.overflowY || "")) {
        var overflowing = node.scrollHeight > node.clientHeight + 4;
        if (!needOverflow || overflowing) {
          var rect = node.getBoundingClientRect();
          if (vw <= 0 || rect.width < vw * 0.75) {
            if (startNode) {
              douyinMixScrollCacheNode = startNode;
              douyinMixScrollCacheFlags = flags;
              douyinMixScrollCacheBox = node;
              douyinMixScrollCacheAt = nowMs;
            }
            return node;
          }
          if (!wide) wide = node;
        }
      }
      node = node.parentElement;
    }
    if (!wide && allowWide) {
      var doc = document.scrollingElement || document.documentElement;
      if (doc && doc.scrollHeight > doc.clientHeight + 4) wide = doc;
    }
    var result = allowWide ? wide : null;
    if (startNode) {
      douyinMixScrollCacheNode = startNode;
      douyinMixScrollCacheFlags = flags;
      douyinMixScrollCacheBox = result;
      douyinMixScrollCacheAt = nowMs;
    }
    return result;
  }

  function douyinInvalidateMixScrollCache() {
    douyinMixScrollCacheNode = null;
    douyinMixScrollCacheFlags = "";
    douyinMixScrollCacheBox = null;
    douyinMixScrollCacheAt = 0;
  }

  function douyinScrollMixTop(ctx) {
    var host = douyinMixItemsHost(ctx) || (ctx && ctx.listEl);
    if (!host) return false;
    var box = douyinMixScrollTarget(ctx, true, false);
    if (!box) return false;
    if (box === host || !box.contains(host)) {
      box.scrollTop = 0;
      return true;
    }
    var mount = ctx && ctx.mount;
    var ref = mount && box.contains(mount) ? mount : host;
    var delta = ref.getBoundingClientRect().top - box.getBoundingClientRect().top;
    box.scrollTop = Math.max(0, box.scrollTop + delta);
    return true;
  }

  function douyinMixTotalFromText(raw) {
    var text = String(raw || "").replace(/\s+/g, " ").trim();
    if (!text || text.length > 80) return 0;
    var match = text.match(/(?:更新至|更新到|共|全)\s*第?\s*(\d+)\s*集/);
    if (!match) return 0;
    var total = parseInt(match[1], 10);
    return total > 0 ? total : 0;
  }

  function douyinMixTotalInScope(scope) {
    if (!scope || !scope.ownerDocument || !scope.ownerDocument.createTreeWalker) return 0;
    var walker;
    try {
      walker = scope.ownerDocument.createTreeWalker(scope, 4, null, false);
    } catch (e) {
      return 0;
    }
    var seen = 0;
    var node = walker.nextNode();
    while (node && seen < 3000) {
      seen++;
      var value = node.nodeValue || "";
      if (value.length <= 80 && value.indexOf("集") >= 0) {
        var parent = node.parentElement;
        var tag = parent && parent.tagName;
        var skip =
          tag === "SCRIPT" ||
          tag === "STYLE" ||
          tag === "NOSCRIPT" ||
          (parent && parent.closest && parent.closest("[" + DY_MIX_UI_ATTR + "]"));
        if (!skip) {
          var total = douyinMixTotalFromText(value);
          if (total > 0) return total;
        }
      }
      node = walker.nextNode();
    }
    return 0;
  }

  function douyinMixTotalHint(ctx) {
    var key = "";
    try {
      key = douyinMixKey(ctx);
    } catch (e) {
      key = "";
    }
    var mount = (ctx && (ctx.mount || ctx.listEl)) || null;
    var now = Date.now();
    if (
      douyinMixTotalCacheAt > 0 &&
      ((key && key === douyinMixTotalCacheKey) ||
        (!key && mount && mount === douyinMixTotalCacheNode)) &&
      now - douyinMixTotalCacheAt < (douyinMixTotalCacheVal > 0 ? 5000 : 2000)
    ) {
      return douyinMixTotalCacheVal;
    }
    var node = (ctx && (ctx.mount || ctx.listEl)) || null;
    var total = 0;
    for (var up = 0; up < 8 && node; up++, node = node.parentElement) {
      if (node === document.body || node === document.documentElement) break;
      total = douyinMixTotalInScope(node);
      if (total > 0) {
        douyinMixTotalCacheKey = key;
        douyinMixTotalCacheNode = mount;
        douyinMixTotalCacheVal = total;
        douyinMixTotalCacheAt = now;
        return total;
      }
    }
    douyinMixTotalCacheKey = key;
    douyinMixTotalCacheNode = mount;
    douyinMixTotalCacheVal = total;
    douyinMixTotalCacheAt = now;
    return total;
  }

  function douyinFindMixLoadMoreButton(ctx) {
    var containerList = [];
    var mount = ctx && ctx.mount;
    var list = ctx && ctx.listEl;
    function pushContainer(el) {
      if (el && containerList.indexOf(el) < 0) containerList.push(el);
    }
    pushContainer(mount);
    if (list) {
      pushContainer(list);
      var parent = list.parentElement;
      for (var up = 0; up < 2 && parent; up++, parent = parent.parentElement) {
        pushContainer(parent);
      }
    }
    var pane = list && list.closest ? list.closest(".semi-tabs-pane") : null;
    var exact = /^(点击)?加载更多[.…]*$/;
    var loose = /加载更多|查看更多|展开更多/;
    var fallback = null;
    for (var c = 0; c < containerList.length; c++) {
      var container = containerList[c];
      if (!container || !container.querySelectorAll) continue;
      var nodes = container.querySelectorAll('button,[role="button"]');
      for (var i = 0; i < nodes.length; i++) {
        var el = nodes[i];
        if (el.closest && el.closest("[" + DY_MIX_UI_ATTR + "]")) continue;
        if (pane && el.closest) {
          var elPane = el.closest(".semi-tabs-pane");
          if (elPane && elPane !== pane) continue;
        }
        if (el.disabled || el.getAttribute("aria-disabled") === "true") continue;
        if (!douyinIsShown(el)) continue;
        var text = douyinCleanText(el);
        if (!text || text.length > 16) continue;
        if (exact.test(text)) return el;
        if (!fallback && loose.test(text)) fallback = el;
      }
    }
    return fallback;
  }

  function douyinMixCurrentVideoId() {
    var search = String((location && location.search) || "");
    var modal = search.match(/[?&](?:modal_id|aweme_id)=(\d{3,})/);
    if (modal) return modal[1];
    return douyinVideoIdFromUrl(location.pathname, search);
  }

  function douyinMixItemHasId(item, id) {
    if (!item || !id || !item.querySelectorAll) return false;
    var links = item.querySelectorAll('a[href*="/video/"]');
    for (var i = 0; i < links.length; i++) {
      var href = links[i].getAttribute("href") || "";
      if (href.indexOf("/video/" + id) >= 0) return true;
    }
    var nodes = item.querySelectorAll(
      "[data-video-id],[data-aweme-id],[data-item-id],[data-id]"
    );
    for (var j = 0; j < nodes.length; j++) {
      var el = nodes[j];
      var val =
        el.getAttribute("data-video-id") ||
        el.getAttribute("data-aweme-id") ||
        el.getAttribute("data-item-id") ||
        el.getAttribute("data-id") ||
        "";
      if (String(val).indexOf(id) >= 0) return true;
    }
    return false;
  }

  /* ---------------- 合集接口目录：脱离 DOM 懒加载的全量搜索 ---------------- */
  function douyinMixItemVideoId(item) {
    if (!item || !item.querySelector) return "";
    var link = item.querySelector('a[href*="/video/"]');
    var href = link ? link.getAttribute("href") || "" : "";
    var match = href.match(/\/video\/(\d{3,})/);
    return match ? match[1] : "";
  }

  function douyinMixApiCurrentAwemeId(ctx) {
    var id = douyinMixCurrentVideoId();
    if (id) return id;
    var playing = douyinFindCurrentMixItem(ctx);
    if (playing) {
      id = douyinMixItemVideoId(playing);
      if (id) return id;
    }
    var items = (ctx && ctx.items) || [];
    for (var i = 0; i < items.length; i++) {
      id = douyinMixItemVideoId(items[i]);
      if (id) return id;
    }
    return "";
  }

  function douyinMixApiPath(path) {
    try {
      return new URL(path, location.href).href;
    } catch (e) {
      return path;
    }
  }

  function douyinMixBridgeSource() {
    return (
      "(function(){" +
      "if(window.__wbDyMixBridgeInstalled)return;" +
      "window.__wbDyMixBridgeInstalled=true;" +
      "function reply(m){try{window.postMessage(m,'*');}catch(e){}}" +
      "window.addEventListener('message',function(ev){" +
      "var d=ev&&ev.data;" +
      "if(!d||d.__wbDyMixApi!==1||d.dir!=='req')return;" +
      "var id=d.id,url=d.url,timeout=d.timeout||8000,done=false;" +
      "var timer=setTimeout(function(){if(done)return;done=true;" +
      "reply({__wbDyMixApi:1,dir:'res',id:id,ok:false,status:0,error:'timeout'});},timeout);" +
      "function finish(r){if(done)return;done=true;clearTimeout(timer);reply(r);}" +
      "try{" +
      "var f=window.fetch;" +
      "if(typeof f!=='function'){finish({__wbDyMixApi:1,dir:'res',id:id,ok:false,status:0," +
      "error:'no-fetch'});return;}" +
      "f.call(window,url,{credentials:'include'," +
      "headers:{Accept:'application/json, text/plain, */*'}}).then(function(r){" +
      "r.text().then(function(t){finish({__wbDyMixApi:1,dir:'res',id:id,ok:!!(r&&r.ok)," +
      "status:r?r.status:0,text:t});},function(e){finish({__wbDyMixApi:1,dir:'res',id:id," +
      "ok:false,status:r?r.status:0,error:String(e)});});" +
      "},function(e){finish({__wbDyMixApi:1,dir:'res',id:id,ok:false,status:0," +
      "error:String(e)});});" +
      "}catch(e){finish({__wbDyMixApi:1,dir:'res',id:id,ok:false,status:0,error:String(e)});}" +
      "});" +
      "})();"
    );
  }

  function douyinOnMixBridgeMessage(ev) {
    var d = ev && ev.data;
    if (!d || d.__wbDyMixApi !== 1 || d.dir !== "res") return;
    var pending = douyinMixBridgePending[d.id];
    if (!pending) return;
    delete douyinMixBridgePending[d.id];
    if (pending.timer) clearTimeout(pending.timer);
    if (!d.ok) {
      var detail = d.text ? String(d.text).slice(0, 160) : d.error || "fail";
      pending.done(new Error("http " + (d.status || 0) + " " + detail));
      return;
    }
    var data = null;
    try {
      data = JSON.parse(d.text);
    } catch (e) {
      pending.done(new Error("invalid json"));
      return;
    }
    pending.done(null, data);
  }

  function douyinEnsureMixBridge() {
    if (!douyinMixBridgeBound && typeof window.addEventListener === "function") {
      douyinMixBridgeBound = true;
      window.addEventListener("message", douyinOnMixBridgeMessage);
    }
    if (douyinMixBridgeReady) return;
    var root = document.documentElement || document.head || document.body;
    if (!root) return;
    if (!document.getElementById("wb-dy-mix-bridge")) {
      try {
        var script = document.createElement("script");
        script.id = "wb-dy-mix-bridge";
        script.textContent = douyinMixBridgeSource();
        root.appendChild(script);
      } catch (e) {
        return;
      }
    }
    douyinMixBridgeReady = true;
  }

  function douyinMixFetchJsonDirect(path, timeoutMs, done) {
    var finished = false;
    var timer = setTimeout(function () {
      if (finished) return;
      finished = true;
      douyinMixApiLastError = "timeout";
      done(new Error("timeout"));
    }, timeoutMs || 8000);
    var finish = function (err, data) {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      if (err) douyinMixApiLastError = String((err && err.message) || err);
      done(err, data);
    };
    try {
      if (typeof fetch !== "function") {
        finish(new Error("fetch unavailable"));
        return;
      }
      fetch(douyinMixApiPath(path), {
        credentials: "include",
        headers: { Accept: "application/json, text/plain, */*" }
      })
        .then(function (res) {
          if (!res || !res.ok) throw new Error("http " + (res ? res.status : 0));
          return res.json();
        })
        .then(
          function (data) {
            finish(null, data);
          },
          function (err) {
            finish(err);
          }
        );
    } catch (e) {
      finish(e);
    }
  }

  function douyinMixFetchJson(path, timeoutMs, done) {
    douyinEnsureMixBridge();
    if (!douyinMixBridgeReady) {
      douyinMixApiBridgeMode = "native";
      douyinMixFetchJsonDirect(path, timeoutMs, done);
      return;
    }
    var totalTimeout = timeoutMs || 8000;
    var bridgeTimeout = Math.min(totalTimeout, 4500);
    var id = "wb" + ++douyinMixBridgeSeq + "_" + Date.now();
    var finished = false;
    var finish = function (err, data) {
      if (finished) return;
      finished = true;
      if (err) douyinMixApiLastError = String((err && err.message) || err);
      done(err, data);
    };
    var fallbackTimer = setTimeout(function () {
      if (!douyinMixBridgePending[id]) return;
      delete douyinMixBridgePending[id];
      douyinMixApiBridgeMode = "native";
      douyinMixFetchJsonDirect(path, totalTimeout, finish);
    }, bridgeTimeout + 400);
    douyinMixBridgePending[id] = { done: finish, timer: fallbackTimer };
    douyinMixApiBridgeMode = "page";
    try {
      window.postMessage(
        {
          __wbDyMixApi: 1,
          dir: "req",
          id: id,
          url: douyinMixApiPath(path),
          timeout: bridgeTimeout
        },
        "*"
      );
    } catch (e) {
      delete douyinMixBridgePending[id];
      clearTimeout(fallbackTimer);
      douyinMixApiBridgeMode = "native";
      douyinMixFetchJsonDirect(path, totalTimeout, finish);
    }
  }

  function douyinMixFetchJsonRetry(path, timeoutMs, done) {
    var retried = false;
    var run = function () {
      douyinMixFetchJson(path, timeoutMs, function (err, data) {
        if (err && !retried && !/timeout/i.test(String((err && err.message) || err))) {
          retried = true;
          setTimeout(run, 200);
          return;
        }
        done(err, data);
      });
    };
    run();
  }

  function douyinMixClearApiRetry() {
    if (!douyinMixApiRetryTimer) return;
    clearTimeout(douyinMixApiRetryTimer);
    douyinMixApiRetryTimer = 0;
  }

  function douyinMixScheduleApiRetry(key) {
    if (!key || douyinMixApiFailStreak > 3) return;
    douyinMixClearApiRetry();
    douyinMixApiRetryTimer = setTimeout(function () {
      douyinMixApiRetryTimer = 0;
      if (!douyinMixWanted()) return;
      if (douyinMixApiStatus !== "failed" || douyinMixApiFor !== key) return;
      var ctx = douyinFindMixContext();
      if (!ctx || douyinMixKey(ctx) !== key) return;
      douyinMixMaybePrepareApi(ctx, true);
    }, 4000);
  }

  function douyinMixApiPagePath(kind, mixId, cursor, count) {
    return (
      "/aweme/v1/web/" +
      (kind === "mix" ? "mix" : "series") +
      "/aweme/?device_platform=webapp&aid=6383&channel=channel_pc_web&" +
      (kind === "mix" ? "mix_id=" : "series_id=") +
      encodeURIComponent(String(mixId)) +
      (kind === "mix" ? "" : "&pull_type=2") +
      "&cursor=" +
      encodeURIComponent(String(cursor)) +
      "&count=" +
      encodeURIComponent(String(count))
    );
  }

  function douyinMixApiNextCursor(data, cursor, listLength) {
    if (data && data.max_cursor != null) return Number(data.max_cursor);
    if (data && data.cursor != null) return Number(data.cursor);
    return cursor + listLength;
  }

  function douyinMixCacheSet(cache, key, value, limit) {
    if (!cache || key == null) return;
    cache[String(key)] = value;
    var keys = Object.keys(cache);
    if (keys.length <= limit) return;
    keys.sort(function (a, b) {
      return ((cache[a] && cache[a].at) || 0) - ((cache[b] && cache[b].at) || 0);
    });
    for (var i = 0; i < keys.length - limit; i++) delete cache[keys[i]];
  }

  function douyinMixFormatDuration(sec) {
    var total = Math.max(0, Math.round(Number(sec) || 0));
    var minutes = Math.floor(total / 60);
    var rest = total % 60;
    return (minutes < 10 ? "0" + minutes : String(minutes)) + ":" + (rest < 10 ? "0" + rest : String(rest));
  }

  function douyinMixApiNormalizeItem(item, index, fallbackName) {
    if (!item) return null;
    var id = String(item.aweme_id || "");
    if (!id) return null;
    var play = item.series_play_info || {};
    var prefixObj = play.item_title_prefix || {};
    var prefix = String(prefixObj.text || "").trim();
    var episode = parseInt(play.series_aweme_index, 10);
    if (!episode || episode < 1) episode = index + 1;
    if (!prefix) prefix = "第" + episode + "集";
    var title = String(item.item_title || item.preview_title || item.desc || "")
      .replace(/\s+/g, " ")
      .trim();
    var desc = String(item.desc || "").replace(/\s+/g, " ");
    var author = (item.author && item.author.nickname) || "";
    var video = item.video || {};
    var coverObj = video.cover || video.origin_cover || item.cover || null;
    var cover = "";
    if (coverObj && coverObj.url_list && coverObj.url_list.length) {
      cover = String(coverObj.url_list[0] || "");
    }
    var ms = Number(item.duration || video.duration || 0);
    var sec = ms > 1000 ? Math.round(ms / 1000) : Math.round(ms);
    var rawText =
      prefix + " " + title + " " + desc + " " + author + " " + (fallbackName || "");
    return {
      id: id,
      index: episode,
      prefix: prefix,
      title: title || desc || prefix,
      author: author,
      cover: cover,
      sec: sec,
      text: douyinNormalizeTextWidth(rawText).toLowerCase()
    };
  }

  function douyinMixApiCatalogFor(ctx) {
    if (!ctx || douyinMixApiStatus !== "ready" || !douyinMixApiCatalog) return null;
    if (!douyinMixApiFor) return null;
    if (Date.now() - douyinMixApiCatalog.at > 5 * 60 * 1000) return null;
    var key = douyinMixKey(ctx);
    if (key && douyinMixApiFor === key) return douyinMixApiCatalog;
    var name = douyinCleanText(douyinMixApiCatalog.name || "");
    if (
      key &&
      name.length >= 2 &&
      (key.indexOf(name) >= 0 || (key.length >= 4 && name.indexOf(key) >= 0))
    ) {
      douyinMixApiFor = key;
      return douyinMixApiCatalog;
    }
    var currentId = douyinMixApiCurrentAwemeId(ctx);
    var detail = currentId ? douyinMixApiDetailCache[currentId] : null;
    if (detail && String(detail.mixId) === String(douyinMixApiCatalog.id)) {
      return douyinMixApiCatalog;
    }
    return null;
  }

  function douyinMixApiSearchLoading(ctx) {
    if (!ctx) return false;
    return douyinMixApiStatus === "loading" && douyinMixApiFor === douyinMixKey(ctx);
  }

  function douyinMixApiMatches(catalog, normalizedQuery) {
    var tokens = normalizedQuery.split(" ");
    var matched = [];
    var items = (catalog && catalog.items) || [];
    for (var i = 0; i < items.length; i++) {
      var row = items[i];
      var hit = true;
      for (var t = 0; t < tokens.length; t++) {
        if (!douyinMixTokenMatches(row.text, tokens[t])) {
          hit = false;
          break;
        }
      }
      if (hit) matched.push(row);
    }
    return matched;
  }

  function douyinMixApiAfterChange(key) {
    if (!douyinMixWanted()) return;
    var ctx = douyinFindMixContext();
    if (!ctx) return;
    if (douyinMixKey(ctx) !== key && douyinMixApiCatalogFor(ctx) !== douyinMixApiCatalog) {
      return;
    }
    var input = document.getElementById(DY_MIX_SEARCH_ID);
    var query = input ? douyinNormalizeMixQuery(input.value) : "";
    if (query) {
      if (douyinMixApiStatus === "ready") {
        if (douyinMixLoader && douyinMixLoader.mode === "search") douyinStopMixLoadAll();
        douyinSetMixLoadingUi(false);
      } else if (douyinMixApiStatus === "failed") {
        douyinStartMixLoadAll();
      }
    } else if (douyinMixApiStatus === "ready") {
      if (douyinMixLoader && douyinMixLoader.mode === "prefetch") douyinStopMixLoadAll();
    } else if (douyinMixApiStatus === "failed" && douyinPrefetchWanted()) {
      douyinMaybePrefetchMix(ctx);
    }
    douyinApplyMixFilter(ctx, input ? input.value : "", false);
  }

  function douyinMixApiFinish(seq, key, info, rawList, kind) {
    if (seq !== douyinMixApiReqSeq) return;
    var rows = [];
    var seen = {};
    for (var i = 0; i < rawList.length; i++) {
      var row = douyinMixApiNormalizeItem(rawList[i], i, info.name);
      if (!row || seen[row.id]) continue;
      seen[row.id] = 1;
      rows.push(row);
    }
    if (!rows.length) {
      if (kind === "series") douyinMixApiLoadPages(seq, key, info, "mix");
      else douyinMixApiFail(seq, key);
      return;
    }
    rows.sort(function (a, b) {
      return a.index - b.index;
    });
    var catalog = {
      id: info.mixId,
      name: info.name,
      total: rows.length,
      items: rows,
      at: Date.now()
    };
    douyinMixCacheSet(douyinMixApiCache, info.mixId, catalog, 24);
    douyinMixApiCatalog = catalog;
    douyinMixApiStatus = "ready";
    douyinMixApiFor = key;
    douyinMixApiFailKey = "";
    douyinMixApiLastError = "";
    douyinMixApiFailStreak = 0;
    douyinMixClearApiRetry();
    douyinMixApiAfterChange(key);
  }

  function douyinMixApiHandleFailure(seq, key, info, kind) {
    if (seq !== douyinMixApiReqSeq) return;
    if (kind === "series") {
      douyinMixApiLoadPages(seq, key, info, "mix");
      return;
    }
    douyinMixApiFail(seq, key);
  }

  function douyinMixApiFail(seq, key) {
    if (seq !== douyinMixApiReqSeq) return;
    douyinMixApiStatus = "failed";
    douyinMixApiFor = key;
    douyinMixApiFailKey = key;
    douyinMixApiFailAt = Date.now();
    try {
      if (typeof wbDebug === "function") {
        wbDebug("douyinWide", "合集接口目录失败", {
          key: key,
          bridge: douyinMixApiBridgeMode,
          attempts: douyinMixApiAttempts,
          error: douyinMixApiLastError
        });
      }
    } catch (e) {
      /* 忽略调试输出异常 */
    }
    douyinMixApiAfterChange(key);
    douyinMixApiFailStreak++;
    douyinMixScheduleApiRetry(key);
  }

  function douyinMixApiFetchRemaining(seq, key, info, cursor, collected, kind) {
    if (seq !== douyinMixApiReqSeq) return;
    if (collected.length >= 500) {
      douyinMixApiFinish(seq, key, info, collected, kind);
      return;
    }
    douyinMixFetchJsonRetry(
      douyinMixApiPagePath(kind, info.mixId, cursor, 20),
      8000,
      function (err, data) {
        if (seq !== douyinMixApiReqSeq) return;
        if (err || !data || !Array.isArray(data.aweme_list)) {
          douyinMixApiHandleFailure(seq, key, info, kind);
          return;
        }
        var list = data.aweme_list || [];
        var next = douyinMixApiNextCursor(data, cursor, list.length);
        var merged = collected.concat(list);
        if (data.has_more && list.length > 0 && next > cursor) {
          douyinMixApiFetchRemaining(seq, key, info, next, merged, kind);
        } else {
          douyinMixApiFinish(seq, key, info, merged, kind);
        }
      }
    );
  }

  function douyinMixApiLoadPages(seq, key, info, kind) {
    var cached = douyinMixApiCache[info.mixId];
    if (cached && cached.items.length && Date.now() - cached.at < 5 * 60 * 1000) {
      douyinMixApiCatalog = cached;
      douyinMixApiStatus = "ready";
      douyinMixApiFor = key;
      douyinMixApiFailKey = "";
      douyinMixApiLastError = "";
      douyinMixApiFailStreak = 0;
      douyinMixClearApiRetry();
      douyinMixApiAfterChange(key);
      return;
    }
    var total = info.total > 0 ? Math.min(info.total, 500) : 0;
    if (!total) {
      douyinMixApiFetchRemaining(seq, key, info, 0, [], kind);
      return;
    }
    var pageSize = 20;
    var cursors = [];
    for (var c = 0; c < total; c += pageSize) cursors.push(c);
    var pages = new Array(cursors.length);
    var doneCount = 0;
    var nextIndex = 0;
    var activeCount = 0;
    var aborted = false;
    var maxConcurrent = 3;
    var finishAll = function () {
      var merged = [];
      for (var p = 0; p < pages.length; p++) {
        merged = merged.concat(pages[p].aweme_list || []);
      }
      var lastPage = pages[pages.length - 1];
      var lastCursor = cursors[cursors.length - 1];
      var nextCursor = douyinMixApiNextCursor(
        lastPage,
        lastCursor,
        ((lastPage && lastPage.aweme_list) || []).length
      );
      if (lastPage && lastPage.has_more && nextCursor > lastCursor) {
        douyinMixApiFetchRemaining(seq, key, info, nextCursor, merged, kind);
      } else {
        douyinMixApiFinish(seq, key, info, merged, kind);
      }
    };
    var launch = function () {
      if (aborted || seq !== douyinMixApiReqSeq) return;
      while (activeCount < maxConcurrent && nextIndex < cursors.length) {
        var idx = nextIndex++;
        activeCount++;
        douyinMixFetchJsonRetry(
          douyinMixApiPagePath(kind, info.mixId, cursors[idx], pageSize),
          8000,
          onPage(idx)
        );
      }
    };
    var onPage = function (idx) {
      return function (err, data) {
        if (seq !== douyinMixApiReqSeq || aborted) return;
        activeCount--;
        if (err || !data || !Array.isArray(data.aweme_list)) {
          aborted = true;
          douyinMixApiHandleFailure(seq, key, info, kind);
          return;
        }
        pages[idx] = data;
        doneCount++;
        if (doneCount >= cursors.length) {
          finishAll();
          return;
        }
        launch();
      };
    };
    launch();
  }

  function douyinMixMaybePrepareApi(ctx, force) {
    if (!ctx || !douyinMixWanted()) return;
    if (douyinMixLoader && douyinMixLoader.mode === "search") return;
    var key = douyinMixKey(ctx);
    if (!key) return;
    if (douyinMixApiFor === key && douyinMixApiStatus === "ready") {
      if (douyinMixApiCatalog && Date.now() - douyinMixApiCatalog.at < 5 * 60 * 1000) return;
    }
    if (douyinMixApiStatus === "loading" && douyinMixApiFor === key) return;
    var now = Date.now();
    if (!force && douyinMixApiFailKey === key && now - douyinMixApiFailAt < 4000) return;
    if (!force && douyinMixApiFailKey === key && douyinMixApiFailStreak > 3) return;
    if (douyinMixApiFailKey !== key) douyinMixApiFailStreak = 0;
    douyinMixClearApiRetry();
    douyinMixApiReqSeq++;
    var seq = douyinMixApiReqSeq;
    douyinMixApiStatus = "loading";
    douyinMixApiFor = key;
    douyinMixApiAttempts++;
    douyinMixApiLastError = "";
    if (douyinMixLoader && douyinMixLoader.mode === "prefetch") douyinStopMixLoadAll();
    var awemeId = douyinMixApiCurrentAwemeId(ctx);
    if (!awemeId) {
      douyinMixApiFail(seq, key);
      return;
    }
    var detailPath =
      "/aweme/v1/web/aweme/detail/?device_platform=webapp&aid=6383&channel=channel_pc_web" +
      "&aweme_id=" +
      encodeURIComponent(awemeId) +
      "&request_source=600&origin_type=video_page";
    douyinMixFetchJsonRetry(detailPath, 7000, function (err, data) {
      if (seq !== douyinMixApiReqSeq) return;
      var detail = data && data.aweme_detail;
      var mix = detail && detail.mix_info;
      if (err || !mix || !mix.mix_id) {
        if (!err) douyinMixApiLastError = "no mix_info";
        douyinMixApiFail(seq, key);
        return;
      }
      var info = {
        mixId: String(mix.mix_id),
        name: String(mix.mix_name || ""),
        total: Number((mix.statis && mix.statis.updated_to_episode) || 0) || 0,
        at: Date.now()
      };
      douyinMixCacheSet(douyinMixApiDetailCache, awemeId, info, 24);
      douyinMixApiLoadPages(seq, key, info, "series");
    });
  }

  function douyinMixEnsureResultsPanel() {
    var panel = document.getElementById(DY_MIX_RESULTS_ID);
    if (panel) return panel;
    panel = document.createElement("div");
    panel.id = DY_MIX_RESULTS_ID;
    panel.setAttribute(DY_MIX_UI_ATTR, "results");
    panel.setAttribute("role", "list");
    var stop = function (e) {
      if (e && e.stopPropagation) e.stopPropagation();
    };
    var events = [
      "mousedown",
      "mouseup",
      "pointerdown",
      "pointerup",
      "touchstart",
      "touchend",
      "dblclick",
      "wheel"
    ];
    for (var i = 0; i < events.length; i++) panel.addEventListener(events[i], stop);
    panel.addEventListener("scroll", function () {
      if (!douyinMixRenderedRows || douyinMixRenderedShown >= douyinMixRenderedRows.length) {
        return;
      }
      if (panel.scrollTop + panel.clientHeight >= panel.scrollHeight - 120) {
        douyinMixAppendResultRows(panel);
      }
    });
    panel.addEventListener("click", function (e) {
      var target = e && e.target;
      var row = target && target.closest ? target.closest(".wb-dy-mix-result") : null;
      if (!row) return;
      if (e.preventDefault) e.preventDefault();
      if (e.stopPropagation) e.stopPropagation();
      var videoId = row.getAttribute("data-wb-dy-mix-video") || "";
      if (videoId) douyinOpenMixEpisode(videoId);
    });
    return panel;
  }

  function douyinMixHrefHasVideo(href, videoId) {
    var needle = "/video/" + videoId;
    var index = String(href || "").indexOf(needle);
    while (index >= 0) {
      var next = href.charAt(index + needle.length);
      if (!next || !/\d/.test(next)) return true;
      index = href.indexOf(needle, index + 1);
    }
    return false;
  }

  function douyinMixFindEpisodeLink(ctx, videoId) {
    var scopes = [];
    function addScope(el) {
      if (el && el.querySelectorAll && scopes.indexOf(el) < 0) scopes.push(el);
    }
    if (ctx) {
      addScope(ctx.listEl);
      addScope(douyinMixItemsHost(ctx));
    } else {
      var roots = document.querySelectorAll('[data-e2e="aweme-mix"]');
      for (var r = 0; r < roots.length; r++) addScope(roots[r]);
    }
    var fallback = null;
    for (var s = 0; s < scopes.length; s++) {
      var links = scopes[s].querySelectorAll('a[href*="/video/"]');
      for (var i = 0; i < links.length; i++) {
        var link = links[i];
        var href = link.getAttribute("href") || "";
        if (!douyinMixHrefHasVideo(href, videoId)) continue;
        if (douyinIsVisible(link)) return link;
        if (!fallback) fallback = link;
      }
    }
    return fallback;
  }

  function douyinMixCatalogForClick(ctx) {
    return (
      douyinMixApiCatalogFor(ctx) ||
      (douyinMixApiStatus === "ready" ? douyinMixApiCatalog : null)
    );
  }

  function douyinMixCatalogPosition(catalog, videoId) {
    var maps = douyinMixCatalogMaps(catalog);
    if (!maps) return -1;
    var pos = maps.byId[String(videoId)];
    return typeof pos === "number" ? pos : -1;
  }

  function douyinMixCatalogMaps(catalog) {
    if (!catalog || !catalog.items) return null;
    if (douyinMixCatalogIndexRef === catalog) return douyinMixCatalogIndexMaps;
    var byId = {};
    var byPrefix = {};
    var byIndex = {};
    for (var i = 0; i < catalog.items.length; i++) {
      var row = catalog.items[i];
      var id = String(row.id);
      if (byId[id] === undefined) byId[id] = i;
      var prefix = row.prefix || "第" + row.index + "集";
      if (byPrefix[prefix] === undefined) byPrefix[prefix] = i;
      if (row.index && byIndex[row.index] === undefined) byIndex[row.index] = i;
    }
    douyinMixCatalogIndexRef = catalog;
    douyinMixCatalogIndexMaps = {
      byId: byId,
      byPrefix: byPrefix,
      byIndex: byIndex
    };
    return douyinMixCatalogIndexMaps;
  }

  function douyinMixItemEpisodeNumber(item) {
    if (!item) return 0;
    var text = douyinMixItemPlainText(item);
    var match = text.match(/第\s*(\d{1,4})\s*[集期话回]/);
    return match ? parseInt(match[1], 10) : 0;
  }

  function douyinMixFindEpisodeItem(ctx, videoId) {
    var items = (ctx && ctx.items) || [];
    var i;
    for (i = 0; i < items.length; i++) {
      if (douyinMixItemHasId(items[i], videoId)) return items[i];
    }
    var catalog = douyinMixCatalogForClick(ctx);
    var pos = douyinMixCatalogPosition(catalog, videoId);
    if (pos < 0) return null;
    var row = catalog.items[pos];
    var prefix = row.prefix || "第" + row.index + "集";
    for (i = 0; i < items.length; i++) {
      if (douyinMixItemHasEpisode(items[i], prefix)) return items[i];
    }
    var rowIndex = parseInt(row.index, 10) || 0;
    if (rowIndex > 0) {
      for (i = 0; i < items.length; i++) {
        if (douyinMixItemEpisodeNumber(items[i]) === rowIndex) return items[i];
      }
    }
    var title = douyinCleanText(row.title || "").slice(0, 12);
    if (title.length >= 4) {
      for (i = 0; i < items.length; i++) {
        if (douyinCleanText(items[i].textContent || "").indexOf(title) >= 0) {
          return items[i];
        }
      }
    }
    return null;
  }

  function douyinMixItemClickTarget(item, exclude) {
    if (!item) return null;
    if (item.querySelector) {
      var videoLink = item.querySelector('a[href*="/video/"]');
      if (videoLink && videoLink !== exclude) return videoLink;
      var direct = item.querySelector('a[href],button,[role="button"]');
      if (direct && direct !== exclude) return direct;
      var media = item.querySelector("img");
      if (media && media !== exclude) return media;
    }
    return item === exclude ? null : item;
  }

  function douyinMixClickElement(target) {
    if (!target || typeof target.click !== "function") return false;
    // 站点未接管时阻止 <a> 默认整页跳转；站点 SPA 路由处理器（在 document
    // 之前触发）仍会正常收到事件并完成原地切换。
    var guard = function (e) {
      if (!e) return;
      var t = e.target;
      if (t === target || (target.contains && target.contains(t))) {
        if (e.preventDefault) e.preventDefault();
      }
    };
    document.addEventListener("click", guard, false);
    try {
      target.click();
    } catch (e) {
      document.removeEventListener("click", guard, false);
      return false;
    }
    document.removeEventListener("click", guard, false);
    return true;
  }

  function douyinMixVisibleRowSpan(ctx, catalog) {
    var host = (ctx && (ctx.listEl || ctx.mount)) || null;
    if (!host || !host.querySelectorAll) return null;
    var items = douyinFindMixItems(host);
    if (!items || !items.length) items = (ctx && ctx.items) || [];
    var min = -1;
    var max = -1;
    var catalogItems = (catalog && catalog.items) || [];
    var maps = catalogItems.length ? douyinMixCatalogMaps(catalog) : null;
    for (var i = 0; i < items.length; i++) {
      var item = items[i];
      var pos = -1;
      var links = item.querySelectorAll ? item.querySelectorAll('a[href*="/video/"]') : [];
      for (var l = 0; l < links.length && pos < 0; l++) {
        var href = links[l].getAttribute("href") || "";
        var match = href.match(/\/video\/(\d+)/);
        if (match) pos = douyinMixCatalogPosition(catalog, match[1]);
      }
      if (pos < 0 && catalogItems.length) {
        var episodeText = douyinEpisodeFromText(douyinMixItemPlainText(item));
        if (episodeText && maps) {
          var byPrefix = maps.byPrefix[episodeText];
          if (typeof byPrefix === "number") pos = byPrefix;
          else {
            var epNum = parseInt(episodeText.replace(/\D/g, ""), 10);
            var byIndex = epNum ? maps.byIndex[epNum] : undefined;
            if (typeof byIndex === "number") pos = byIndex;
          }
        }
        for (var c = 0; c < catalogItems.length && pos < 0; c++) {
          var prefix =
            catalogItems[c].prefix || "第" + catalogItems[c].index + "集";
          if (douyinMixItemHasEpisode(item, prefix)) pos = c;
        }
      }
      if (pos < 0) continue;
      if (min < 0 || pos < min) min = pos;
      if (pos > max) max = pos;
    }
    return min >= 0 ? { min: min, max: max } : null;
  }

  function douyinRevealMixEpisodeLink(ctx, videoId, done) {
    var direct = douyinMixFindEpisodeLink(ctx, videoId);
    if (direct) {
      done(direct);
      return;
    }
    var directItem = douyinMixFindEpisodeItem(ctx, videoId);
    if (directItem) {
      done(douyinMixItemClickTarget(directItem));
      return;
    }
    var catalog = douyinMixCatalogForClick(ctx);
    var total = (catalog && catalog.items && catalog.items.length) || 0;
    var pos = douyinMixCatalogPosition(catalog, videoId);
    var box = douyinMixScrollTarget(ctx, true, false);
    if (pos < 0 || !box) {
      done(null);
      return;
    }
    var prev = box.scrollTop;
    var jumped = false;
    var maxTries = douyinMixModalId() ? 90 : 60;
    var lastMin = -1;
    var lastMax = -1;
    var lastSpanKey = "";
    var lastTriggerAt = 0;
    var lastCount = ((ctx.items && ctx.items.length) || 0);
    var lastGrowAt = Date.now();
    var lastButtonAt = 0;
    var clickedButton = false;
    var timer = 0;
    var finish = function (target) {
      if (timer) {
        clearTimeout(timer);
        timer = 0;
      }
      if (!target) {
        try {
          box.scrollTop = prev;
        } catch (e) {
          /* 忽略恢复异常 */
        }
      }
      done(target);
    };
    var triggerScroll = function (top) {
      try {
        box.scrollTop = top;
        box.dispatchEvent(new Event("scroll", { bubbles: true }));
        window.dispatchEvent(new Event("scroll"));
      } catch (e) {
        /* 忽略滚动触发异常 */
      }
    };
    var triggerWheel = function (deltaY) {
      try {
        box.dispatchEvent(
          new WheelEvent("wheel", {
            deltaY: deltaY,
            bubbles: true,
            cancelable: true
          })
        );
      } catch (e) {
        /* 忽略滚轮触发异常 */
      }
    };
    var tries = 0;
    var startedAt = Date.now();
    var deadlineMs = maxTries * 105;
    var interval = 80;
    var step = function () {
      timer = 0;
      tries++;
      var now = Date.now();
      var fresh = douyinRefreshMixCtx(ctx) || douyinFindMixContext() || ctx;
      var link = douyinMixFindEpisodeLink(fresh, videoId);
      if (link) {
        finish(link);
        return;
      }
      var item = douyinMixFindEpisodeItem(fresh, videoId);
      if (item) {
        finish(douyinMixItemClickTarget(item));
        return;
      }
      var count = (fresh.items && fresh.items.length) || 0;
      var grew = false;
      if (count !== lastCount) {
        lastCount = count;
        lastGrowAt = now;
        grew = true;
      }
      var button = douyinFindMixLoadMoreButton(fresh);
      if (button && now - lastButtonAt > 450) {
        lastButtonAt = now;
        clickedButton = true;
        try {
          button.click();
        } catch (e) {
          /* 忽略加载更多点击异常 */
        }
      }
      if (clickedButton && now - lastGrowAt > 3800) {
        finish(null);
        return;
      }
      var span = douyinMixVisibleRowSpan(fresh, catalog);
      if (span) {
        var spanKey = span.min + ":" + span.max;
        if (spanKey !== lastSpanKey) {
          lastSpanKey = spanKey;
          grew = true;
        }
      }
      if (span) {
        if (pos < span.min) {
          var stepUp = Math.max(160, Math.round(box.clientHeight * 0.8));
          if (box.scrollTop > 4) {
            box.scrollTop = Math.max(0, box.scrollTop - stepUp);
            triggerWheel(-stepUp);
          } else if (span.min !== lastMin || now - lastTriggerAt > 600) {
            lastMin = span.min;
            lastTriggerAt = now;
            triggerScroll(0);
            triggerWheel(-stepUp);
          }
        } else if (pos > span.max) {
          var limit = Math.max(0, box.scrollHeight - box.clientHeight);
          var stepDown = Math.max(160, Math.round(box.clientHeight * 0.8));
          if (box.scrollTop < limit - 4) {
            box.scrollTop = Math.min(limit, box.scrollTop + stepDown);
            triggerWheel(stepDown);
          } else if (span.max !== lastMax || now - lastTriggerAt > 900) {
            lastMax = span.max;
            lastTriggerAt = now;
            triggerScroll(limit);
            triggerWheel(stepDown);
          }
        } else if (!jumped) {
          jumped = true;
          var max = Math.max(0, box.scrollHeight - box.clientHeight);
          box.scrollTop = Math.round(max * (total > 1 ? pos / (total - 1) : 0));
        }
      } else if (!jumped) {
        jumped = true;
        var maxAll = Math.max(0, box.scrollHeight - box.clientHeight);
        box.scrollTop = Math.round(maxAll * (total > 1 ? pos / (total - 1) : 0));
        triggerScroll(box.scrollTop);
      }
      if (tries >= maxTries || now - startedAt >= deadlineMs) {
        finish(null);
        return;
      }
      // 无进展时逐步退避，列表增长时立即恢复快速轮询，避免空转重扫。
      interval = grew ? 70 : Math.min(240, Math.round(interval * 1.25));
      timer = setTimeout(step, interval);
    };
    timer = setTimeout(step, 100);
  }

  function douyinMixCaptureState() {
    var video = document.querySelector("video");
    return {
      route: location.pathname + location.search,
      title: document.title || "",
      src: video ? video.currentSrc || video.src || "" : ""
    };
  }

  function douyinMixDidSwitch(ctx, videoId, prev) {
    if (String(douyinMixCurrentVideoId()) === String(videoId)) return true;
    if (prev.route !== location.pathname + location.search) return true;
    if (prev.title && document.title && document.title !== prev.title) return true;
    var video = document.querySelector("video");
    var src = video ? video.currentSrc || video.src || "" : "";
    if (prev.src && src && src !== prev.src) return true;
    var fresh = douyinRefreshMixCtx(ctx) || douyinFindMixContext() || ctx;
    var playing = douyinFindCurrentMixItem(fresh);
    if (!playing) return false;
    if (douyinMixItemHasId(playing, videoId)) return true;
    var catalog = douyinMixCatalogForClick(ctx);
    var pos = douyinMixCatalogPosition(catalog, videoId);
    if (pos < 0) return false;
    var row = catalog.items[pos];
    var prefix = row.prefix || "第" + row.index + "集";
    return douyinMixItemHasEpisode(playing, prefix);
  }

  function douyinMixAwaitSwitch(ctx, videoId, prev, done) {
    var started = Date.now();
    var check = function () {
      if (douyinMixDidSwitch(ctx, videoId, prev)) {
        done(true);
        return;
      }
      if (Date.now() - started >= 3500) {
        done(false);
        return;
      }
      setTimeout(check, 100);
    };
    check();
  }

  function douyinMixSwitchUrlInPlace(videoId) {
    var modalId = douyinMixModalId();
    var targetPath = "/video/" + encodeURIComponent(videoId);
    var next = targetPath;
    if (modalId) {
      try {
        var url = new URL(location.href);
        url.searchParams.set("modal_id", videoId);
        next = url.pathname + url.search + url.hash;
      } catch (e) {
        next =
          (location.pathname || "/") +
          "?modal_id=" +
          encodeURIComponent(videoId);
      }
    }
    if (location.pathname + location.search + location.hash === next) return;
    var state = history.state;
    try {
      history.pushState(state, "", next);
    } catch (e2) {
      location.href = next;
      return;
    }
    try {
      window.dispatchEvent(new PopStateEvent("popstate", { state: state }));
    } catch (e3) {
      try {
        window.dispatchEvent(new Event("popstate"));
      } catch (e4) {
        /* 忽略事件派发异常 */
      }
    }
  }

  function douyinOpenMixEpisode(videoId) {
    if (!videoId) return;
    var ctx = douyinFindMixContext();
    var fallback = function () {
      douyinResetMixSearchAfterSwitch();
      douyinMixSwitchUrlInPlace(videoId);
    };
    if (!ctx) {
      fallback();
      return;
    }
    var prev = douyinMixCaptureState();
    var triedEl = null;
    var clickAndWait = function (target, onFail) {
      if (!target) {
        onFail();
        return;
      }
      triedEl = target;
      if (!douyinMixClickElement(target)) {
        onFail();
        return;
      }
      douyinMixAwaitSwitch(ctx, videoId, prev, function (ok) {
        if (ok) douyinResetMixSearchAfterSwitch();
        else onFail();
      });
    };
    var tryReveal = function () {
      douyinRevealMixEpisodeLink(ctx, videoId, function (found) {
        var fresh = douyinRefreshMixCtx(ctx) || douyinFindMixContext() || ctx;
        var link = douyinMixFindEpisodeLink(fresh, videoId);
        var target =
          (found && found !== triedEl ? found : null) ||
          (link && link !== triedEl ? link : null) ||
          douyinMixItemClickTarget(douyinMixFindEpisodeItem(fresh, videoId), triedEl);
        clickAndWait(target, fallback);
      });
    };
    var tryItem = function () {
      var fresh = douyinRefreshMixCtx(ctx) || ctx;
      var target = douyinMixItemClickTarget(
        douyinMixFindEpisodeItem(fresh, videoId),
        triedEl
      );
      if (!target) {
        tryReveal();
        return;
      }
      clickAndWait(target, tryReveal);
    };
    var link = douyinMixFindEpisodeLink(ctx, videoId);
    if (link) {
      clickAndWait(link, tryItem);
      return;
    }
    tryItem();
  }

  // 点击搜索结果切集成功后恢复抖音原生合集：清空关键词、隐藏结果面板、
  // 移除条目隐藏标记并回到默认（非搜索）状态。
  function douyinResetMixSearchAfterSwitch() {
    var input = document.getElementById(DY_MIX_SEARCH_ID);
    if (input && document.activeElement === input && input.blur) {
      try {
        input.blur();
      } catch (e) {
        /* 忽略失焦异常 */
      }
    }
    if (typeof douyinMixToolbarReset === "function") {
      douyinMixToolbarReset();
    } else {
      if (input) input.value = "";
      douyinStopMixLoadAll();
      douyinClearMixLoadFailed();
      douyinHideMixResults();
      var ctx = douyinFindMixContext();
      if (ctx) douyinApplyMixFilter(ctx, "", false);
    }
    var fresh = douyinFindMixContext();
    if (fresh) {
      douyinMaybePositionMix(fresh);
      douyinScheduleMixBarSync();
    }
  }

  function douyinBuildMixResultRow(row) {
    var btn = document.createElement("button");
    btn.type = "button";
    btn.className = "wb-dy-mix-result";
    btn.setAttribute("data-wb-dy-mix-video", row.id);
    btn.setAttribute("role", "listitem");
    btn.title = row.prefix + " | " + row.title;
    var thumb = document.createElement("span");
    thumb.className = "wb-dy-mix-result-thumb";
    if (row.cover) {
      var img = document.createElement("img");
      img.loading = "lazy";
      img.decoding = "async";
      img.referrerPolicy = "no-referrer";
      img.alt = "";
      img.src = row.cover;
      img.addEventListener("error", function () {
        img.style.display = "none";
      });
      thumb.appendChild(img);
    }
    var body = document.createElement("span");
    body.className = "wb-dy-mix-result-body";
    var title = document.createElement("span");
    title.className = "wb-dy-mix-result-title";
    var ep = document.createElement("span");
    ep.className = "wb-dy-mix-result-ep";
    ep.textContent = row.prefix;
    title.appendChild(ep);
    title.appendChild(document.createTextNode("｜" + row.title));
    body.appendChild(title);
    var metaText = "";
    if (row.sec > 0) metaText = douyinMixFormatDuration(row.sec);
    if (row.author) metaText += (metaText ? " · " : "") + row.author;
    if (metaText) {
      var meta = document.createElement("span");
      meta.className = "wb-dy-mix-result-meta";
      meta.textContent = metaText;
      body.appendChild(meta);
    }
    btn.appendChild(thumb);
    btn.appendChild(body);
    return btn;
  }

  function douyinSyncMixResultsPosition(ctx, panel, visible) {
    if (!panel) panel = document.getElementById(DY_MIX_RESULTS_ID);
    if (!panel) return;
    if (!visible || !ctx) {
      if (panel.style.display !== "none") panel.style.display = "none";
      return;
    }
    var mount = douyinMixBarMountPoint() || document.body;
    if (!mount) {
      if (panel.style.display !== "none") panel.style.display = "none";
      return;
    }
    if (panel.parentNode !== mount) mount.appendChild(panel);
    var host = douyinMixItemsHost(ctx) || ctx.listEl;
    if (!host || !host.getBoundingClientRect) {
      if (panel.style.display !== "none") panel.style.display = "none";
      return;
    }
    var hostRect = host.getBoundingClientRect();
    var bar = document.getElementById(DY_MIX_TOOLBAR_ID);
    var barRect = bar ? bar.getBoundingClientRect() : null;
    var box = douyinMixScrollTarget(ctx, true, false);
    var boxRect = box ? box.getBoundingClientRect() : null;
    var vw = window.innerWidth || 0;
    var vh = window.innerHeight || 0;
    var clipTop = 0;
    var clipBottom = vh;
    if (boxRect) {
      clipBottom = Math.min(vh || boxRect.bottom, boxRect.bottom);
      if (box !== host) clipTop = Math.max(0, boxRect.top);
    }
    var left = barRect && barRect.width > 0 ? barRect.left : Math.max(0, hostRect.left);
    var width =
      barRect && barRect.width > 0
        ? barRect.width
        : Math.max(
            0,
            Math.min(hostRect.width, vw > 0 ? vw - left : hostRect.width)
          );
    var top =
      barRect && barRect.height > 0
        ? barRect.bottom - 2
        : Math.max(hostRect.top, clipTop);
    var height = clipBottom - top;
    if (hostRect.width <= 0 || width <= 0 || height < 80 || top < clipTop - 1) {
      if (panel.style.display !== "none") panel.style.display = "none";
      return;
    }
    if (panel.style.display !== "flex") panel.style.display = "flex";
    panel.style.left = Math.round(left) + "px";
    panel.style.top = Math.round(top) + "px";
    panel.style.width = Math.round(width) + "px";
    panel.style.height = Math.round(height) + "px";
  }

  function douyinHideMixResults() {
    var panel = document.getElementById(DY_MIX_RESULTS_ID);
    if (panel && panel.style.display !== "none") panel.style.display = "none";
    douyinMixResultsKey = "";
  }

  function douyinMixAppendResultRows(panel) {
    if (!panel || !douyinMixRenderedRows) return;
    var rows = douyinMixRenderedRows;
    if (douyinMixRenderedShown >= rows.length) return;
    var end = Math.min(rows.length, douyinMixRenderedShown + 100);
    var frag = document.createDocumentFragment();
    for (var i = douyinMixRenderedShown; i < end; i++) {
      frag.appendChild(douyinBuildMixResultRow(rows[i]));
    }
    douyinMixRenderedShown = end;
    var more = panel.querySelector(".wb-dy-mix-results-more");
    if (more && more.parentNode) more.parentNode.removeChild(more);
    panel.appendChild(frag);
    if (end < rows.length) {
      var tip = document.createElement("div");
      tip.className = "wb-dy-mix-results-empty wb-dy-mix-results-more";
      tip.style.padding = "10px 12px";
      tip.textContent = "继续下滑加载剩余 " + (rows.length - end) + " 条";
      panel.appendChild(tip);
    }
  }

  function douyinRenderMixApiResults(ctx, catalog, rows, normalized) {
    var panel = douyinMixEnsureResultsPanel();
    var sig =
      douyinMixApiFor +
      "\n" +
      normalized +
      "\n" +
      catalog.total +
      "\n" +
      rows.length +
      "\n" +
      catalog.at;
    if (douyinMixResultsKey !== sig) {
      douyinMixResultsKey = sig;
      while (panel.firstChild) panel.removeChild(panel.firstChild);
      douyinMixRenderedRows = rows;
      douyinMixRenderedShown = 0;
      if (!rows.length) {
        var empty = document.createElement("div");
        empty.className = "wb-dy-mix-results-empty";
        empty.textContent = "没有匹配的剧集";
        panel.appendChild(empty);
      } else {
        douyinMixAppendResultRows(panel);
      }
      panel.scrollTop = 0;
    }
    douyinSyncMixResultsPosition(ctx, panel, true);
  }

  function douyinRenderMixMissNotice(ctx, normalized, loadedCount) {
    var panel = douyinMixEnsureResultsPanel();
    var reason = "未读取到合集接口目录";
    if (douyinMixApiStatus === "failed") {
      reason =
        "合集接口不可用" +
        (douyinMixApiLastError ? "：" + douyinMixApiLastError : "");
    } else if (douyinMixApiStatus === "loading") {
      reason = "正在读取合集目录…";
    }
    var totalHint = douyinMixTotalHint(ctx);
    var sig =
      "notice\n" + normalized + "\n" + reason + "\n" + loadedCount + "\n" + totalHint;
    if (douyinMixResultsKey !== sig) {
      douyinMixResultsKey = sig;
      douyinMixRenderedRows = null;
      douyinMixRenderedShown = 0;
      while (panel.firstChild) panel.removeChild(panel.firstChild);
      var box = document.createElement("div");
      box.className = "wb-dy-mix-results-empty";
      var line1 = document.createElement("div");
      line1.textContent = "没有匹配的剧集";
      line1.style.cssText =
        "margin-bottom:6px;color:var(--semi-color-text-2,rgba(255,255,255,.62));";
      var line2 = document.createElement("div");
      line2.style.cssText =
        "font-size:11px;line-height:16px;word-break:break-all;" +
        "color:var(--semi-color-text-3,rgba(255,255,255,.42));";
      var detail =
        reason + "；当前仅搜索页面已加载的 " + loadedCount + " 集";
      if (totalHint > 0) detail += "（页面显示共 " + totalHint + " 集）";
      line2.textContent = detail;
      box.appendChild(line1);
      box.appendChild(line2);
      panel.appendChild(box);
      panel.scrollTop = 0;
    }
    douyinSyncMixResultsPosition(ctx, panel, true);
  }

  function douyinMixItemPlaying(item) {
    if (!item || !item.querySelectorAll) return false;
    var nodes = item.querySelectorAll("div,span,p,em,i");
    for (var i = 0; i < nodes.length; i++) {
      var el = nodes[i];
      if (el.children && el.children.length > 0) continue;
      var text = String(el.textContent || "").replace(/\s+/g, "");
      if (text !== "播放中") continue;
      var rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) continue;
      var cs = getComputedStyle(el);
      if (cs.display === "none" || cs.visibility === "hidden") continue;
      if (parseFloat(cs.opacity) === 0) continue;
      return true;
    }
    return false;
  }

  function douyinMixCurrentEpisode() {
    var text = "";
    var title = document.querySelector("title");
    if (title) text += " " + String(title.textContent || "");
    var info = document.querySelector(
      '[data-e2e="detail-video-info"],[data-e2e="video-info"],' +
        '[data-e2e="detail-video-desc"],[data-e2e="feed-video-desc"]'
    );
    if (info) text += " " + String(info.textContent || "");
    return douyinEpisodeFromText(text);
  }

  function douyinMixItemPlainText(item) {
    if (!item) return "";
    var now = Date.now();
    var anchor = item.querySelector ? item.querySelector('a[href*="/video/"]') : null;
    var sig = anchor ? anchor.getAttribute("href") || "" : "";
    if (douyinMixItemPlainTextCache) {
      var cached = douyinMixItemPlainTextCache.get(item);
      if (cached && cached.sig === sig && now - cached.at < 4000) return cached.text;
    }
    var text = String(item.textContent || "")
      .replace(/\s+/g, " ")
      .trim();
    if (douyinMixItemPlainTextCache) {
      douyinMixItemPlainTextCache.set(item, { text: text, at: now, sig: sig });
    }
    return text;
  }

  function douyinMixItemHasEpisode(item, episode) {
    if (!episode) return false;
    var text = douyinMixItemPlainText(item);
    var index = text.indexOf(episode);
    while (index >= 0) {
      var next = text.charAt(index + episode.length);
      if (!/\d/.test(next)) return true;
      index = text.indexOf(episode, index + 1);
    }
    return false;
  }

  function douyinFindCurrentMixItem(ctx) {
    var items = (ctx && ctx.items) || [];
    var id = douyinMixCurrentVideoId();
    var i;
    if (id) {
      for (i = 0; i < items.length; i++) {
        if (douyinMixItemHasId(items[i], id)) return items[i];
      }
    }
    for (i = 0; i < items.length; i++) {
      if (douyinMixItemPlaying(items[i])) return items[i];
    }
    var episode = douyinMixCurrentEpisode();
    if (episode) {
      for (i = 0; i < items.length; i++) {
        if (douyinMixItemHasEpisode(items[i], episode)) return items[i];
      }
    }
    return null;
  }

  function douyinScrollMixItemIntoView(ctx, item, force) {
    if (!item || !item.getBoundingClientRect) return false;
    var box = douyinMixScrollTarget(ctx, true, false);
    if (!box) return false;
    var boxRect = box.getBoundingClientRect();
    var itemRect = item.getBoundingClientRect();
    var insetTop = douyinMixBarHeight() + 10;
    var insetBottom = 8;
    if (
      !force &&
      itemRect.top >= boxRect.top + insetTop &&
      itemRect.bottom <= boxRect.bottom - insetBottom
    ) {
      return false;
    }
    var minTop = boxRect.top + insetTop;
    var maxTop = boxRect.bottom - insetBottom - itemRect.height;
    var desired =
      boxRect.top + boxRect.height / 2 - itemRect.height / 2;
    if (maxTop >= minTop) desired = Math.max(minTop, Math.min(maxTop, desired));
    else desired = minTop;
    box.scrollTop = Math.max(0, box.scrollTop + (itemRect.top - desired));
    return true;
  }

  function douyinMaybePositionMix(ctx) {
    if (!ctx) return;
    var key = douyinMixKey(ctx);
    if (!key || douyinMixPositionedKey === key) return;
    if (douyinMixIsSearchLoading()) return;
    var input = document.getElementById(DY_MIX_SEARCH_ID);
    if (input && douyinNormalizeMixQuery(input.value)) return;
    var item = douyinFindCurrentMixItem(ctx);
    if (!item) return;
    douyinMixPositionedKey = key;
    douyinScrollMixItemIntoView(ctx, item);
    douyinScheduleMixBarSync();
  }

  // 仅用于没有「加载更多」按钮、只靠列表滚动触发懒加载的旧版面板。
  // 真实合集面板要滚动的是整页容器，会造成用户可见的页面跳动，因此这里
  // 只接受窄的内部滚动容器；不再覆写 DOM 的 scrollTop 属性，而是同任务内
  // 滚到底、派发 scroll 后立即还原，浏览器绘制前已回到原位置。
  function douyinNudgeMixScroll(box) {
    if (!box || !box.dispatchEvent) return false;
    var max = Math.max(0, box.scrollHeight - box.clientHeight);
    if (max <= 0) return false;
    var prev = box.scrollTop;
    if (prev >= max - 4) return false;
    try {
      box.scrollTop = max;
      box.dispatchEvent(new Event("scroll", { bubbles: true }));
      window.dispatchEvent(new Event("scroll"));
    } catch (e) {
      /* 忽略滚动触发异常 */
    }
    try {
      box.scrollTop = prev;
    } catch (e2) {
      /* 忽略恢复异常 */
    }
    return true;
  }

  function douyinOnMixVisibilityChange() {
    if (document.hidden) return;
    douyinMixPrefetchPaused = false;
    document.removeEventListener("visibilitychange", douyinOnMixVisibilityChange);
    if (douyinMixLoader && douyinMixLoader.mode === "prefetch" && !douyinMixLoadTimer) {
      douyinMixLoadTimer = setTimeout(douyinMixLoaderStep, 120);
    }
  }

  function douyinPausePrefetchForHidden() {
    if (douyinMixPrefetchPaused) return;
    douyinMixPrefetchPaused = true;
    document.addEventListener("visibilitychange", douyinOnMixVisibilityChange);
  }

  function douyinCancelPrefetchPause() {
    if (!douyinMixPrefetchPaused) return;
    douyinMixPrefetchPaused = false;
    document.removeEventListener("visibilitychange", douyinOnMixVisibilityChange);
  }

  function douyinStopMixLoadAll() {
    if (douyinMixLoadTimer) {
      clearTimeout(douyinMixLoadTimer);
      douyinMixLoadTimer = null;
    }
    douyinCancelPrefetchPause();
    douyinMixLoader = null;
    var bar = document.getElementById(DY_MIX_TOOLBAR_ID);
    if (bar && bar.getAttribute(DY_MIX_LOADING_ATTR) === "1") {
      bar.removeAttribute(DY_MIX_LOADING_ATTR);
    }
  }

  function douyinMixIsSearchLoading() {
    return !!(douyinMixLoader && douyinMixLoader.mode === "search");
  }

  function douyinSyncMixBarPosition() {
    if (!douyinMixBarCtx) return;
    var ctx = douyinMixBarCtx;
    douyinSyncMixToolbarPosition(ctx, document.getElementById(DY_MIX_TOOLBAR_ID));
    var results = document.getElementById(DY_MIX_RESULTS_ID);
    if (results && results.style.display !== "none") {
      douyinSyncMixResultsPosition(ctx, results, true);
    }
  }

  function douyinScheduleMixBarSync() {
    if (douyinMixBarRaf) return;
    var invoke = function () {
      douyinMixBarRaf = 0;
      try {
        douyinSyncMixBarPosition();
      } catch (e) {
        /* 忽略定位异常 */
      }
    };
    if (typeof requestAnimationFrame === "function") {
      douyinMixBarRaf = requestAnimationFrame(invoke);
    } else {
      douyinMixBarRaf = setTimeout(invoke, 60);
    }
  }

  function douyinFinishMixLoad(ctx) {
    var state = douyinMixLoader;
    var current = douyinFindMixContext() || ctx;
    var key = current ? douyinMixKey(current) : "";
    if (key && (!state || !state.key || state.key === key)) {
      douyinMixPrefetchKey = key;
      douyinMixPrefetchDoneKey = key;
      douyinMixPrefetchDoneCount = current ? current.items.length : -1;
    }
    douyinStopMixLoadAll();
    if (!current) return;
    var input = document.getElementById(DY_MIX_SEARCH_ID);
    douyinApplyMixFilter(current, input ? input.value : "", false);
    if (input && douyinNormalizeMixQuery(input.value)) douyinScrollMixTop(current);
    douyinMaybePositionMix(current);
    douyinSyncMixToolbarPosition(current, document.getElementById(DY_MIX_TOOLBAR_ID));
  }

  function douyinMarkMixLoadFailed(state, ctx) {
    if (!state || state.mode !== "search") return;
    var input = document.getElementById(DY_MIX_SEARCH_ID);
    douyinMixLoadFailKey = state.key || "";
    douyinMixLoadFailCount = ctx ? ctx.items.length : -1;
    douyinMixLoadFailQuery = input ? douyinNormalizeMixQuery(input.value) : "";
    if (douyinMixApiStatus === "failed") douyinMixScheduleApiRetry(douyinMixLoadFailKey);
  }

  function douyinClearMixLoadFailed() {
    if (!douyinMixLoadFailKey) return;
    douyinMixLoadFailKey = "";
    douyinMixLoadFailCount = -1;
    douyinMixLoadFailQuery = "";
    douyinMixPrefetchDoneKey = "";
    douyinMixPrefetchDoneCount = -1;
  }

  function douyinMixCreateLoader(mode, key, ctx, total) {
    var now = Date.now();
    return {
      mode: mode,
      key: key,
      ctx: ctx,
      total: total || 0,
      lastCount: ctx.items.length,
      lastGrow: now,
      start: now,
      pendingSince: 0,
      pendingMs: mode === "search" ? 2200 : 2000,
      stalls: 0,
      maxStalls: 3,
      clicks: 0,
      maxClicks: 80,
      maxMs: 45000,
      lastKick: 0,
      kickCount: 0,
      sawButton: false,
      idleMs: 2400,
      graceMs: mode === "search" ? 0 : 1200
    };
  }

  function douyinMixLoaderStep() {
    douyinMixLoadTimer = null;
    var state = douyinMixLoader;
    if (!state) return;
    if (!douyinMixWanted()) {
      douyinStopMixLoadAll();
      return;
    }
    if (state.mode === "prefetch" && document.hidden) {
      douyinPausePrefetchForHidden();
      return;
    }
    var ctx = douyinRefreshMixCtx(state.ctx) || douyinFindMixContext();
    var input = document.getElementById(DY_MIX_SEARCH_ID);
    if (!ctx) {
      state.ctxMiss = (state.ctxMiss || 0) + 1;
      if (state.ctxMiss <= 12) {
        douyinMixLoadTimer = setTimeout(douyinMixLoaderStep, 180);
        return;
      }
      douyinStopMixLoadAll();
      return;
    }
    state.ctxMiss = 0;
    state.ctx = ctx;
    var key = douyinMixKey(ctx);
    if (key && state.key && key !== state.key) {
      var wasSearch = state.mode === "search";
      douyinStopMixLoadAll();
      douyinApplyMixFilter(ctx, input ? input.value : "", false);
      if (wasSearch && input && douyinNormalizeMixQuery(input.value)) {
        douyinStartMixLoadAll();
      } else {
        douyinEnsureIdlePrefetch(ctx);
      }
      return;
    }
    var query = input ? douyinNormalizeMixQuery(input.value) : "";
    if (state.mode === "search" && !query) {
      douyinStopMixLoadAll();
      douyinApplyMixFilter(ctx, input ? input.value : "", false);
      return;
    }
    var now = Date.now();
    var count = ctx.items.length;
    if (count !== state.lastCount) {
      state.lastCount = count;
      state.lastGrow = now;
      state.pendingSince = 0;
      state.stalls = 0;
      if (!state.total) state.total = douyinMixTotalHint(ctx);
      if (state.mode === "search") {
        douyinApplyMixFilter(ctx, input ? input.value : "", false);
      }
      douyinMaybePositionMix(ctx);
    }
    var total = state.total || 0;
    if (total > 0 && count >= total) {
      douyinFinishMixLoad(ctx);
      return;
    }
    if (state.pendingSince) {
      if (now - state.pendingSince < state.pendingMs) {
        douyinMixLoadTimer = setTimeout(douyinMixLoaderStep, 110);
        return;
      }
      state.pendingSince = 0;
      state.stalls = (state.stalls || 0) + 1;
      if (state.stalls >= state.maxStalls) {
        douyinMarkMixLoadFailed(state, ctx);
        douyinFinishMixLoad(ctx);
        return;
      }
    }
    if (now - state.start > state.maxMs || (state.clicks || 0) >= state.maxClicks) {
      douyinMarkMixLoadFailed(state, ctx);
      douyinFinishMixLoad(ctx);
      return;
    }
    var button = douyinFindMixLoadMoreButton(ctx);
    if (button) {
      state.sawButton = true;
      state.pendingSince = now;
      state.clicks = (state.clicks || 0) + 1;
      try {
        button.click();
      } catch (e) {
        /* 忽略按钮点击异常，继续轮询 */
      }
      douyinMixLoadTimer = setTimeout(douyinMixLoaderStep, 110);
      return;
    }
    if (state.sawButton) {
      if (now - state.lastGrow < state.idleMs) {
        douyinMixLoadTimer = setTimeout(douyinMixLoaderStep, 130);
        return;
      }
      douyinFinishMixLoad(ctx);
      return;
    }
    var box = douyinMixScrollTarget(ctx, false, true);
    if (box) {
      if (
        !douyinMixIsVirtualModal(ctx) &&
        state.kickCount < 2 &&
        (!state.lastKick || now - state.lastKick > 600)
      ) {
        state.lastKick = now;
        state.kickCount = (state.kickCount || 0) + 1;
        douyinNudgeMixScroll(box);
      }
      if (now - state.lastGrow < state.idleMs) {
        douyinMixLoadTimer = setTimeout(douyinMixLoaderStep, 180);
        return;
      }
    } else if (now - state.start < state.graceMs) {
      douyinMixLoadTimer = setTimeout(douyinMixLoaderStep, 200);
      return;
    }
    if (now - state.lastGrow < state.idleMs) {
      douyinMixLoadTimer = setTimeout(douyinMixLoaderStep, 200);
      return;
    }
    douyinFinishMixLoad(ctx);
  }

  function douyinMaybePrefetchMix(ctx) {
    if (!ctx) return;
    var key = douyinMixKey(ctx);
    if (!key) return;
    if (douyinMixIsVirtualModal(ctx)) {
      if (douyinMixLoader && douyinMixLoader.mode === "prefetch") douyinStopMixLoadAll();
      return;
    }
    if (key !== douyinMixPrefetchKey) {
      douyinMixPrefetchKey = key;
      douyinMixPrefetchDoneKey = "";
      douyinMixPrefetchDoneCount = -1;
      douyinMixPositionedKey = "";
      if (douyinMixLoadFailKey !== key) {
        douyinMixLoadFailKey = "";
        douyinMixLoadFailCount = -1;
        douyinMixLoadFailQuery = "";
      }
      if (douyinMixLoader && douyinMixLoader.mode !== "search") douyinStopMixLoadAll();
    }
    if (!douyinPrefetchWanted()) {
      if (douyinMixLoader && douyinMixLoader.mode === "prefetch") douyinStopMixLoadAll();
      return;
    }
    // 接口目录可用 / 正在加载同一合集时不做 DOM 预加载，避免网络请求与
    // 「加载更多」点击同时进行造成重复劳动。
    if (douyinMixApiCatalogFor(ctx)) {
      if (douyinMixLoader && douyinMixLoader.mode === "prefetch") douyinStopMixLoadAll();
      return;
    }
    if (douyinMixApiStatus === "loading" && douyinMixApiFor === key) {
      if (douyinMixLoader && douyinMixLoader.mode === "prefetch") douyinStopMixLoadAll();
      return;
    }
    if (
      douyinMixPrefetchDoneKey === key &&
      douyinMixPrefetchDoneCount >= 0 &&
      ctx.items.length !== douyinMixPrefetchDoneCount
    ) {
      douyinMixPrefetchDoneKey = "";
      douyinMixPrefetchDoneCount = -1;
    }
    if (douyinMixPrefetchDoneKey === key) return;
    if (douyinMixLoader) return;
    var total = douyinMixTotalHint(ctx);
    if (total > 0 && ctx.items.length >= total) {
      douyinMixPrefetchDoneKey = key;
      douyinMixPrefetchDoneCount = ctx.items.length;
      return;
    }
    douyinMixLoader = douyinMixCreateLoader("prefetch", key, ctx, total);
    douyinMixLoadTimer = setTimeout(douyinMixLoaderStep, 30);
  }

  function douyinCancelIdlePrefetch() {
    if (douyinMixIdlePrefetchHandle && typeof cancelIdleCallback === "function") {
      cancelIdleCallback(douyinMixIdlePrefetchHandle);
    }
    douyinMixIdlePrefetchHandle = 0;
    if (douyinMixIdlePrefetchTimer) {
      clearTimeout(douyinMixIdlePrefetchTimer);
      douyinMixIdlePrefetchTimer = 0;
    }
    douyinMixIdlePrefetchKey = "";
  }

  function douyinRunIdlePrefetch() {
    douyinMixIdlePrefetchHandle = 0;
    douyinMixIdlePrefetchTimer = 0;
    douyinMixIdlePrefetchKey = "";
    if (!douyinMixWanted() || !douyinPrefetchWanted() || document.hidden) return;
    var ctx = douyinFindMixContext();
    if (!ctx) return;
    var key = douyinMixKey(ctx);
    if (!key) return;
    var input = document.getElementById(DY_MIX_SEARCH_ID);
    if (input && douyinNormalizeMixQuery(input.value)) return;
    if (douyinMixApiStatus === "loading" && douyinMixApiFor === key) return;
    if (douyinMixApiCatalogFor(ctx)) return;
    if (douyinMixApiFailKey === key && Date.now() - douyinMixApiFailAt < 4000) {
      douyinMaybePrefetchMix(ctx);
      return;
    }
    douyinMixMaybePrepareApi(ctx, false);
  }

  // 空闲时才预热合集：优先走轻量的接口目录，失败后才回退 DOM 预加载。
  function douyinEnsureIdlePrefetch(ctx) {
    if (!ctx || !douyinPrefetchWanted()) {
      douyinCancelIdlePrefetch();
      return;
    }
    var key = douyinMixKey(ctx);
    if (!key) return;
    if (douyinMixApiCatalogFor(ctx)) return;
    if (douyinMixApiStatus === "loading" && douyinMixApiFor === key) return;
    if (douyinMixLoader && douyinMixLoader.mode === "prefetch") return;
    if (
      douyinMixIdlePrefetchKey === key &&
      (douyinMixIdlePrefetchHandle || douyinMixIdlePrefetchTimer)
    ) {
      return;
    }
    douyinCancelIdlePrefetch();
    douyinMixIdlePrefetchKey = key;
    if (typeof requestIdleCallback === "function") {
      douyinMixIdlePrefetchHandle = requestIdleCallback(douyinRunIdlePrefetch, {
        timeout: 1500
      });
    } else {
      douyinMixIdlePrefetchTimer = setTimeout(douyinRunIdlePrefetch, 700);
    }
  }

  function douyinSetMixLoadingUi(on) {
    var bar = document.getElementById(DY_MIX_TOOLBAR_ID);
    if (bar) {
      if (on) bar.setAttribute(DY_MIX_LOADING_ATTR, "1");
      else if (bar.getAttribute(DY_MIX_LOADING_ATTR) === "1") {
        bar.removeAttribute(DY_MIX_LOADING_ATTR);
      }
    }
  }

  function douyinStartMixLoadAll() {
    var ctx = douyinFindMixContext();
    var input = document.getElementById(DY_MIX_SEARCH_ID);
    if (!ctx || !input || !douyinNormalizeMixQuery(input.value)) return;
    douyinCancelIdlePrefetch();
    var key = douyinMixKey(ctx);
    var normQuery = douyinNormalizeMixQuery(input.value);
    if (douyinMixApiCatalogFor(ctx)) {
      if (douyinMixLoader && douyinMixLoader.mode === "search") douyinStopMixLoadAll();
      return;
    }
    if (
      douyinMixLoadFailKey === key &&
      douyinMixLoadFailCount === ctx.items.length &&
      douyinMixLoadFailQuery === normQuery
    ) {
      return;
    }
    douyinMixMaybePrepareApi(ctx, false);
    if (douyinMixApiCatalogFor(ctx)) {
      if (douyinMixLoader && douyinMixLoader.mode === "search") douyinStopMixLoadAll();
      return;
    }
    if (douyinMixApiSearchLoading(ctx)) {
      if (douyinMixLoader && douyinMixLoader.mode === "search") douyinStopMixLoadAll();
      douyinSetMixLoadingUi(true);
      return;
    }
    var total = douyinMixTotalHint(ctx);
    if (total > 0 && ctx.items.length >= total) {
      douyinMixPrefetchKey = key;
      douyinMixPrefetchDoneKey = key;
      douyinMixPrefetchDoneCount = ctx.items.length;
      return;
    }
    if (douyinMixLoader) {
      if (douyinMixLoader.mode === "search") return;
      var active = douyinMixLoader;
      active.mode = "search";
      if (key) active.key = key;
      active.total = total || active.total || 0;
      active.stalls = 0;
      active.clicks = 0;
      active.start = Date.now();
      active.pendingMs = 2200;
      active.maxStalls = 3;
      active.maxMs = 45000;
      active.maxClicks = 80;
      active.idleMs = 2400;
      douyinSetMixLoadingUi(true);
      return;
    }
    if (douyinMixPrefetchDoneKey && douyinMixPrefetchDoneKey === key) {
      if (!douyinFindMixLoadMoreButton(ctx)) return;
    }
    douyinMixLoader = douyinMixCreateLoader("search", key, ctx, total);
    douyinSetMixLoadingUi(true);
    douyinMixLoadTimer = setTimeout(douyinMixLoaderStep, 30);
  }

  function douyinSetMixToolbarStatus(raw, normalized, countText) {
    var toolbar = document.getElementById(DY_MIX_TOOLBAR_ID);
    if (!toolbar) return;
    var count = document.getElementById(DY_MIX_COUNT_ID);
    if (count) {
      if (count.textContent !== countText) count.textContent = countText;
      var hideCount = !normalized;
      if (count.hidden !== hideCount) count.hidden = hideCount;
    }
    var clear = document.getElementById(DY_MIX_CLEAR_ID);
    if (clear) {
      var hideClear = !raw;
      if (clear.hidden !== hideClear) clear.hidden = hideClear;
    }
  }

  function douyinApplyMixFilter(ctx, query, scroll) {
    var raw = String(query || "");
    var normalized = douyinNormalizeMixQuery(raw);
    var items = (ctx && ctx.items) || [];
    var i;
    var filterToken = ++douyinMixFilterToken;
    if (!normalized) {
      var hidden = document.querySelectorAll("[" + DY_MIX_HIDDEN_ATTR + "]");
      for (i = 0; i < items.length; i++) {
        if (items[i].getAttribute(DY_MIX_HIDDEN_ATTR) === "1") {
          items[i].removeAttribute(DY_MIX_HIDDEN_ATTR);
        }
      }
      for (i = 0; i < hidden.length; i++) {
        if (items.indexOf(hidden[i]) < 0) hidden[i].removeAttribute(DY_MIX_HIDDEN_ATTR);
      }
      douyinSetMixToolbarStatus(raw, normalized, "");
      var emptyCountEl = document.getElementById(DY_MIX_COUNT_ID);
      if (emptyCountEl && emptyCountEl.title !== "") emptyCountEl.title = "";
      douyinHideMixResults();
      return;
    }
    var catalog = normalized ? douyinMixApiCatalogFor(ctx) : null;
    if (catalog) {
      var apiMatched = douyinMixApiMatches(catalog, normalized);
      douyinRenderMixApiResults(ctx, catalog, apiMatched, normalized);
      for (i = 0; i < items.length; i++) {
        if (items[i].getAttribute(DY_MIX_HIDDEN_ATTR) === "1") {
          items[i].removeAttribute(DY_MIX_HIDDEN_ATTR);
        }
      }
      var apiCount = apiMatched.length
        ? apiMatched.length + "/" + catalog.total
        : "无匹配";
      douyinSetMixToolbarStatus(raw, normalized, apiCount);
      var apiCountEl = document.getElementById(DY_MIX_COUNT_ID);
      if (apiCountEl) {
        apiCountEl.title = "来源：抖音合集接口（共 " + catalog.total + " 集）";
      }
      if (scroll) {
        var panel = document.getElementById(DY_MIX_RESULTS_ID);
        if (panel) panel.scrollTop = 0;
      }
      return;
    }
    var apiLoading = normalized && douyinMixApiSearchLoading(ctx);
    var loading = douyinMixIsSearchLoading();
    var finish = function (matched) {
      if (filterToken !== douyinMixFilterToken) return;
      var stale = document.querySelectorAll("[" + DY_MIX_HIDDEN_ATTR + "]");
      for (var h = 0; h < stale.length; h++) {
        if (items.indexOf(stale[h]) < 0) stale[h].removeAttribute(DY_MIX_HIDDEN_ATTR);
      }
      var countText = "";
      if (apiLoading) {
        countText = "加载中…";
      } else if (loading) {
        countText = items.length ? matched + "/" + items.length + "+" : "加载中…";
      } else {
        countText = matched ? matched + "/" + items.length : "无匹配";
      }
      douyinSetMixToolbarStatus(raw, normalized, countText);
      var domCountEl = document.getElementById(DY_MIX_COUNT_ID);
      if (domCountEl) {
        var countTitle = "";
        if (apiLoading) {
          countTitle = "正在读取合集目录…";
        } else if (douyinMixApiStatus === "failed") {
          countTitle =
            "接口不可用" +
            (douyinMixApiLastError ? "：" + douyinMixApiLastError : "") +
            "，已回退页面列表加载";
        }
        if (domCountEl.title !== countTitle) domCountEl.title = countTitle;
      }
      if (!loading && !apiLoading && matched === 0) {
        douyinRenderMixMissNotice(ctx, normalized, items.length);
      } else {
        douyinHideMixResults();
      }
      if (scroll && !loading && !apiLoading) douyinScrollMixTop(ctx);
    };
    var matched = 0;
    var index = 0;
    var applyRange = function (end) {
      for (; index < end; index++) {
        var item = items[index];
        var hit = douyinMixMatches(item, normalized);
        if (hit) matched++;
        if (hit) {
          if (item.getAttribute(DY_MIX_HIDDEN_ATTR) === "1") {
            item.removeAttribute(DY_MIX_HIDDEN_ATTR);
          }
        } else if (item.getAttribute(DY_MIX_HIDDEN_ATTR) !== "1") {
          item.setAttribute(DY_MIX_HIDDEN_ATTR, "1");
        }
      }
    };
    if (items.length <= 60) {
      applyRange(items.length);
      finish(matched);
      return;
    }
    // 长列表分片过滤：输入 / 加载更多期间避免一次性扫描全部条目卡住主线程。
    var step = function () {
      if (filterToken !== douyinMixFilterToken) return;
      var end = Math.min(items.length, index + 60);
      applyRange(end);
      if (index < items.length) {
        setTimeout(step, 0);
        return;
      }
      finish(matched);
    };
    step();
  }

  var DY_MIX_SEARCH_SVG =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" ' +
    'aria-hidden="true"><circle cx="11" cy="11" r="7"></circle>' +
    '<path d="M20 20l-4-4"></path></svg>';

  function douyinBuildMixToolbar() {
    var bar = document.createElement("div");
    bar.id = DY_MIX_TOOLBAR_ID;
    bar.setAttribute(DY_MIX_UI_ATTR, "toolbar");
    bar.setAttribute("role", "search");
    var searchWrap = document.createElement("div");
    searchWrap.className = "wb-dy-mix-search";
    var icon = document.createElement("span");
    icon.className = "wb-dy-mix-icon";
    icon.setAttribute("aria-hidden", "true");
    icon.innerHTML = DY_MIX_SEARCH_SVG;
    var input = document.createElement("input");
    input.id = DY_MIX_SEARCH_ID;
    input.type = "text";
    input.placeholder = "搜索合集...";
    input.setAttribute("aria-label", "搜索合集");
    input.setAttribute("autocomplete", "off");
    input.setAttribute("spellcheck", "false");
    var clear = document.createElement("button");
    clear.id = DY_MIX_CLEAR_ID;
    clear.type = "button";
    clear.title = "清空搜索";
    clear.setAttribute("aria-label", "清空搜索");
    clear.textContent = "×";
    clear.hidden = true;
    searchWrap.appendChild(icon);
    searchWrap.appendChild(input);
    searchWrap.appendChild(clear);
    var count = document.createElement("span");
    count.id = DY_MIX_COUNT_ID;
    count.setAttribute("aria-live", "polite");
    count.hidden = true;
    var currentBtn = document.createElement("button");
    currentBtn.id = DY_MIX_CURRENT_ID;
    currentBtn.type = "button";
    currentBtn.innerHTML =
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" ' +
      'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      '<circle cx="12" cy="12" r="3"></circle>' +
      '<path d="M12 2v3M12 19v3M2 12h3M19 12h3"></path></svg><span>当前</span>';
    currentBtn.title = "定位到当前播放剧集";
    currentBtn.setAttribute("aria-label", "定位到当前播放剧集");
    var topBtn = document.createElement("button");
    topBtn.id = DY_MIX_TOP_ID;
    topBtn.type = "button";
    topBtn.innerHTML =
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" ' +
      'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      '<path d="M12 19V5"></path><path d="M5 12l7-7 7 7"></path></svg><span>顶部</span>';
    topBtn.title = "回到合集顶部";
    topBtn.setAttribute("aria-label", "回到合集顶部");
    bar.appendChild(searchWrap);
    bar.appendChild(count);
    bar.appendChild(currentBtn);
    bar.appendChild(topBtn);

    var filterRetry = 0;
    var filterTimer = 0;
    var composing = false;
    var matchIndex = -1;
    var hitTimer = 0;
    var cancelPendingFilter = function () {
      if (filterTimer) {
        clearTimeout(filterTimer);
        filterTimer = 0;
      }
      if (filterRetry) {
        clearTimeout(filterRetry);
        filterRetry = 0;
      }
    };
    douyinMixToolbarCancel = cancelPendingFilter;
    var runFilter = function (scroll) {
      var ctx = douyinFindMixContext();
      if (!ctx) {
        if (!filterRetry) {
          filterRetry = setTimeout(function () {
            filterRetry = 0;
            var again = douyinFindMixContext();
            if (!again) return;
            if (douyinNormalizeMixQuery(input.value)) douyinStartMixLoadAll();
            douyinApplyMixFilter(again, input.value, scroll);
            douyinSyncMixToolbarPosition(again, document.getElementById(DY_MIX_TOOLBAR_ID));
          }, 140);
        }
        return;
      }
      if (filterRetry) {
        clearTimeout(filterRetry);
        filterRetry = 0;
      }
      douyinApplyMixFilter(ctx, input.value, scroll);
    };
    var focusInput = function () {
      try {
        input.focus({ preventScroll: true });
      } catch (e) {
        try {
          input.focus();
        } catch (e2) {
          /* 忽略焦点异常 */
        }
      }
    };
    var refocusInput = function () {
      if (document.activeElement !== input) focusInput();
      setTimeout(function () {
        if (document.activeElement !== input) focusInput();
      }, 0);
    };
    var resetSearch = function () {
      cancelPendingFilter();
      input.value = "";
      composing = false;
      matchIndex = -1;
      douyinStopMixLoadAll();
      douyinClearMixLoadFailed();
      var ctx = douyinFindMixContext();
      if (ctx) douyinEnsureIdlePrefetch(ctx);
      runFilter(false);
    };
    douyinMixToolbarReset = resetSearch;
    var applyInput = function () {
      filterTimer = 0;
      if (!input.isConnected) return;
      if (douyinNormalizeMixQuery(input.value)) {
        douyinClearMixLoadFailed();
        douyinStartMixLoadAll();
      } else {
        douyinStopMixLoadAll();
        douyinClearMixLoadFailed();
        var ctx = douyinFindMixContext();
        if (ctx) douyinEnsureIdlePrefetch(ctx);
      }
      runFilter(false);
    };
    var handleInput = function () {
      if (filterTimer) {
        clearTimeout(filterTimer);
        filterTimer = 0;
      }
      // 小列表（<=60 项）保持同步过滤的即时响应；长列表再防抖，避免输入卡顿。
      var ctxNow = douyinMixBarCtx;
      var itemCount = ctxNow && ctxNow.items ? ctxNow.items.length : 0;
      if (itemCount <= 60) {
        applyInput();
        return;
      }
      filterTimer = setTimeout(applyInput, 90);
    };
    input.addEventListener("compositionstart", function () {
      composing = true;
    });
    input.addEventListener("compositionend", function () {
      composing = false;
      matchIndex = -1;
      handleInput();
    });
    input.addEventListener("focus", function () {
      var ctx = douyinFindMixContext();
      if (!ctx || !douyinPrefetchWanted()) return;
      douyinCancelIdlePrefetch();
      douyinMixMaybePrepareApi(ctx, false);
    });
    input.addEventListener("input", function (e) {
      if (composing || (e && e.isComposing)) return;
      matchIndex = -1;
      handleInput();
    });
    input.addEventListener("pointerdown", refocusInput);
    input.addEventListener("mousedown", refocusInput);
    input.addEventListener("click", refocusInput);
    input.addEventListener("touchstart", refocusInput);
    input.addEventListener("keydown", function (e) {
      if (e.key === "Escape" || e.keyCode === 27) {
        if (!input.value) return;
        e.preventDefault();
        e.stopPropagation();
        resetSearch();
        return;
      }
      if (e.key === "Enter" && !composing) {
        if (filterTimer) {
          clearTimeout(filterTimer);
          filterTimer = 0;
          applyInput();
        }
        var query = douyinNormalizeMixQuery(input.value);
        if (!query) return;
        var ctx = douyinFindMixContext();
        if (!ctx) return;
        var apiPanel = document.getElementById(DY_MIX_RESULTS_ID);
        var apiRows =
          apiPanel && apiPanel.style.display !== "none"
            ? apiPanel.querySelectorAll(".wb-dy-mix-result")
            : null;
        if (apiRows && apiRows.length) {
          e.preventDefault();
          e.stopPropagation();
          matchIndex = e.shiftKey
            ? matchIndex <= 0
              ? apiRows.length - 1
              : matchIndex - 1
            : (matchIndex + 1) % apiRows.length;
          for (var ri = 0; ri < apiRows.length; ri++) {
            if (ri === matchIndex) {
              apiRows[ri].setAttribute("data-wb-dy-mix-active", "1");
            } else {
              apiRows[ri].removeAttribute("data-wb-dy-mix-active");
            }
          }
          if (apiRows[matchIndex].scrollIntoView) {
            apiRows[matchIndex].scrollIntoView({ block: "nearest" });
          }
          return;
        }
        var matches = [];
        for (var mi = 0; mi < ctx.items.length; mi++) {
          if (douyinMixMatches(ctx.items[mi], query)) matches.push(ctx.items[mi]);
        }
        if (!matches.length) return;
        e.preventDefault();
        e.stopPropagation();
        matchIndex = e.shiftKey
          ? (matchIndex <= 0 ? matches.length - 1 : matchIndex - 1)
          : (matchIndex + 1) % matches.length;
        var targetItem = matches[matchIndex];
        douyinScrollMixItemIntoView(ctx, targetItem, true);
        douyinScheduleMixBarSync();
        if (targetItem.setAttribute) {
          targetItem.setAttribute("data-wb-dy-mix-hit", "1");
          if (hitTimer) clearTimeout(hitTimer);
          hitTimer = setTimeout(function () {
            hitTimer = 0;
            if (targetItem.removeAttribute) targetItem.removeAttribute("data-wb-dy-mix-hit");
          }, 1100);
        }
      }
    });
    clear.addEventListener("click", function () {
      resetSearch();
      focusInput();
    });
    topBtn.addEventListener("click", function () {
      var ctx = douyinFindMixContext();
      if (ctx) {
        if (input.value) resetSearch();
        matchIndex = -1;
        douyinScrollMixTop(ctx);
        douyinScheduleMixBarSync();
      }
    });
    currentBtn.addEventListener("click", function () {
      var ctx = douyinFindMixContext();
      if (!ctx) return;
      if (input.value) resetSearch();
      var item = douyinFindCurrentMixItem(ctx);
      if (!item) return;
      var key = douyinMixKey(ctx);
      if (key) douyinMixPositionedKey = key;
      if (douyinScrollMixItemIntoView(ctx, item, true)) douyinScheduleMixBarSync();
    });
    searchWrap.addEventListener("click", function (e) {
      if (e.target === searchWrap || e.target === icon) refocusInput();
    });
    var stopBarEvent = function (e) {
      if (e && e.stopPropagation) e.stopPropagation();
    };
    var barEvents = [
      "click",
      "dblclick",
      "mousedown",
      "mouseup",
      "pointerdown",
      "pointerup",
      "touchstart",
      "touchend",
      "keydown",
      "keypress",
      "keyup",
      "beforeinput",
      "input",
      "compositionstart",
      "compositionupdate",
      "compositionend",
      "change",
      "paste",
      "copy",
      "cut",
      "focusin"
    ];
    for (var be = 0; be < barEvents.length; be++) {
      bar.addEventListener(barEvents[be], stopBarEvent);
    }
    return bar;
  }

  function douyinRemoveMixTools() {
    if (douyinMixHideTimer) {
      clearTimeout(douyinMixHideTimer);
      douyinMixHideTimer = null;
    }
    douyinCancelIdlePrefetch();
    douyinStopMixLoadAll();
    douyinInvalidateMixScrollCache();
    if (douyinMixBarResizeObs) {
      try {
        douyinMixBarResizeObs.disconnect();
      } catch (e) {
        /* 忽略观察器异常 */
      }
      douyinMixBarResizeObs = null;
    }
    douyinMixBarResizeEl = null;
    douyinMixBarHeightCache = 48;
    douyinMixBarStyleRef = null;
    douyinMixBarStyleLast = {};
    douyinMixBarCtx = null;
    if (douyinMixBarRaf) {
      if (typeof cancelAnimationFrame === "function") cancelAnimationFrame(douyinMixBarRaf);
      else clearTimeout(douyinMixBarRaf);
      douyinMixBarRaf = 0;
    }
    var ui = document.querySelectorAll("[" + DY_MIX_UI_ATTR + "]");
    for (var i = 0; i < ui.length; i++) {
      if (ui[i].parentNode) ui[i].parentNode.removeChild(ui[i]);
    }
    douyinReleaseMixPads(null);
    if (typeof douyinMixToolbarCancel === "function") douyinMixToolbarCancel();
    douyinMixToolbarCancel = null;
    douyinMixToolbarReset = null;
    var hidden = document.querySelectorAll("[" + DY_MIX_HIDDEN_ATTR + "]");
    for (var k = 0; k < hidden.length; k++) hidden[k].removeAttribute(DY_MIX_HIDDEN_ATTR);
    douyinMixResultsKey = "";
    douyinMixSeenKey = "";
    douyinMixSeenAt = 0;
    douyinMixHeaderCacheKey = "";
    douyinMixHeaderCacheEl = null;
    douyinMixHeaderCacheAt = 0;
    douyinMixHeaderMissKey = "";
    douyinMixHeaderMissAt = 0;
    douyinMixTotalCacheKey = "";
    douyinMixTotalCacheNode = null;
    douyinMixTotalCacheVal = 0;
    douyinMixTotalCacheAt = 0;
    douyinMixFilterToken++;
    douyinMixRenderedRows = null;
    douyinMixRenderedShown = 0;
    if (typeof WeakMap === "function") {
      douyinMixKeyCache = new WeakMap();
      douyinMixInCache = new WeakMap();
      douyinMixItemTextCache = new WeakMap();
      douyinMixItemPlainTextCache = new WeakMap();
    }
    douyinMixPositionedKey = "";
    douyinMixApiReqSeq++;
    douyinMixClearApiRetry();
    if (douyinMixApiStatus === "loading") {
      douyinMixApiStatus = "idle";
      douyinMixApiFor = "";
    }
  }

  function douyinSyncMixTools() {
    if (!document.body) return;
    if (!douyinMixWanted()) {
      douyinRemoveMixTools();
      return;
    }
    var ctx = douyinFindMixContext();
    if (!ctx) {
      if (douyinMixHideTimer) return;
      douyinMixHideTimer = setTimeout(function () {
        douyinMixHideTimer = null;
        if (!douyinMixWanted()) {
          douyinRemoveMixTools();
          return;
        }
        if (douyinFindMixContext()) {
          douyinSyncMixTools();
          return;
        }
        douyinRemoveMixTools();
      }, 600);
      return;
    }
    if (douyinMixHideTimer) {
      clearTimeout(douyinMixHideTimer);
      douyinMixHideTimer = null;
    }
    douyinMixBarCtx = ctx;
    var key = douyinMixKey(ctx);
    var input = document.getElementById(DY_MIX_SEARCH_ID);
    if (key && key !== douyinMixPrefetchKey) {
      if (douyinMixPrefetchKey) {
        var unstableKey =
          /^(vid|cur):/.test(key) || /^(vid|cur):/.test(douyinMixPrefetchKey);
        if (!unstableKey && input && input.value) input.value = "";
        if (douyinMixLoader) douyinStopMixLoadAll();
        douyinCancelIdlePrefetch();
      }
      douyinMixPrefetchKey = key;
      douyinMixPrefetchDoneKey = "";
      douyinMixPrefetchDoneCount = -1;
      douyinMixPositionedKey = "";
      if (douyinMixLoadFailKey && douyinMixLoadFailKey !== key) {
        douyinMixLoadFailKey = "";
        douyinMixLoadFailCount = -1;
        douyinMixLoadFailQuery = "";
      }
    }
    var bars = document.querySelectorAll("[" + DY_MIX_UI_ATTR + '="toolbar"]');
    var bar = null;
    for (var i = 0; i < bars.length; i++) {
      if (!bar) bar = bars[i];
      else if (bars[i].parentNode) bars[i].parentNode.removeChild(bars[i]);
    }
    if (!bar) {
      bar = douyinBuildMixToolbar();
    }
    var mount = douyinMixBarMountPoint();
    var barParent = mount || document.body;
    if (bar.parentNode !== barParent) barParent.appendChild(bar);
    if (!mount) {
      douyinSetMixBarStyle(bar, "display", "none");
      return;
    }
    douyinSyncMixToolbarPosition(ctx, bar);
    douyinApplyMixFilter(ctx, input ? input.value : "", false);
    var hasQuery = !!(input && douyinNormalizeMixQuery(input.value));
    if (hasQuery) {
      if (!douyinMixLoader || douyinMixLoader.mode !== "search") {
        douyinStartMixLoadAll();
        douyinApplyMixFilter(ctx, input.value, false);
      }
    } else {
      douyinEnsureIdlePrefetch(ctx);
    }
    douyinMaybePositionMix(ctx);
  }

  /* ==========================================================
   * 十九、模块：抖音优化（配置命名空间 modules.douyinWide）
   * ----------------------------------------------------------
   * 左侧导航默认整列隐藏：摘掉 #douyin-navigation（含内部
   * [data-e2e="douyin-navigation"]），释放固定顶栏 #douyin-header 的左侧偏移
   * 并让 #douyin-right-container 铺满。关闭整列隐藏后，仍可按语义类名
   * tab-discover / tab-aisearch / tab-live / tab-vs / tab-series /
   * tab-microgame（不是 CSS Module 哈希）独立摘掉行容器；外层行容器统一包着
   * 结构 `<行容器><div><div class="tab-xxx">…`，只藏链接会留下空行和外边距。
   * 视频详情页使用稳定的 data-e2e 契约：隐藏右侧合集 / 推荐列并让左列
   * 填满版心，播放器随列宽等比展开；关闭清爽模式时原样恢复。
   * 新版详情页右侧面板（#videoSideCard）使用 Semi Tabs 呈现 AI / TA的作品 /
   * 评论 / 合集 / 相关推荐：默认隐藏 AI 标签，CSS 优先命中 AI 图标（35×22 viewBox）
   * 与首个图标标签，文案变体由轻量标记函数在右侧面板内按精确文案打标隐藏；
   * 合集视频中（同一标签栏存在「合集 / 短剧 / 选集」）进一步隐藏「相关推荐」标签。
   * 右侧合集列表注入吸顶工具条：关键词搜索按条目文本过滤并在无匹配时给出计数，
   * 「回到顶部」一键把合集列表滚动容器归零；不依赖站点哈希类名，从条目链接的
   * 重复父级反推列表容器与滚动祖先，旧版 / 新版详情页结构均可识别。
   * 下载 / APP 推广入口与顶部营销入口没有稳定类名，由带过滤的轻量标记
   * 函数按文字识别；共用 body 观察器并只扫描顶部与左侧导航，不扫信息流。
   * 左侧整栏隐藏后，顶栏左侧空出的位置补一组「推荐 / 关注 / 我的」快捷
   * 入口（链接地址取自左侧导航里的原生链接，取不到时回退固定路径），
   * 跟随当前路径高亮；恢复整栏时整体移除。
   * 样式在 document-start 预注入，首帧即按最终布局渲染。
   * ========================================================== */
  var DY_WIDE_STYLE_ID = "wb-dy-wide-style";
  var DY_PROMO_ATTR = "data-wb-dy-promo";
  var DY_AI_ATTR = "data-wb-dy-ai";
  var DY_RELATED_ATTR = "data-wb-dy-related";
  var DY_MIX_UI_ATTR = "data-wb-dy-mix-ui";
  var DY_MIX_HIDDEN_ATTR = "data-wb-dy-mix-hidden";
  var DY_MIX_TOOLBAR_ID = "wb-dy-mix-toolbar";
  var DY_MIX_SEARCH_ID = "wb-dy-mix-search";
  var DY_MIX_CLEAR_ID = "wb-dy-mix-clear";
  var DY_MIX_CURRENT_ID = "wb-dy-mix-current";
  var DY_MIX_TOP_ID = "wb-dy-mix-top";
  var DY_MIX_COUNT_ID = "wb-dy-mix-count";
  var DY_MIX_RESULTS_ID = "wb-dy-mix-results";
  var DY_MIX_LOADING_ATTR = "data-wb-dy-mix-loading";
  var DY_MIX_PAD_ATTR = "data-wb-dy-mix-pad";
  var DY_MIX_PAD_PROP_ATTR = "data-wb-dy-mix-pad-prop";
  var DY_MIX_COMPACT_ATTR = "data-wb-dy-mix-compact";
  var douyinMixLoadTimer = null;
  var douyinMixLoader = null;
  var douyinMixToolbarReset = null;
  var douyinMixPrefetchKey = "";
  var douyinMixPrefetchDoneKey = "";
  var douyinMixPrefetchDoneCount = -1;
  var douyinMixLoadFailKey = "";
  var douyinMixLoadFailCount = -1;
  var douyinMixLoadFailQuery = "";
  var douyinMixPositionedKey = "";
  var douyinMixBarCtx = null;
  var douyinMixBarRaf = 0;
  var douyinMixHideTimer = null;
  var douyinTopBarCacheEl = null;
  var douyinTopBarCacheAt = 0;
  var douyinQuickNavSyncedPath = "";
  var douyinQuickNavSyncedStable = false;
  var douyinRuntimeReady = false;
  var douyinReadyTimer = null;
  var douyinReadyOnLoad = null;
  var douyinReadyAfterDcl = null;
  var DY_QUICK_NAV_ID = "wb-dy-quick-nav";
  var DY_QUICK_ON_ATTR = "data-wb-dy-quick-on";
  var DY_QUICK_KEY_ATTR = "data-wb-dy-quick-key";
  var DY_QUICK_LINKS = [
    { key: "recommend", label: "推荐", path: "/", tab: "tab-recommend" },
    { key: "follow", label: "关注", path: "/follow", tab: "tab-follow" },
    { key: "user_self", label: "我的", path: "/user/self", tab: "tab-user_self" }
  ];
  var DY_AI_PANEL_SEL =
    "#videoSideCard,#relatedVideoCard,#chapterVideoSideCard,#chapterVideoCard,#layoutSideCard," +
    "[data-fullscreen-layout-side-card-content]";
  var DY_PANEL_SEL = DY_AI_PANEL_SEL + ',[data-e2e="related-video"]';
  var DY_MIX_WATCH_SEL = DY_AI_PANEL_SEL + ",.semi-tabs,[data-e2e=\"aweme-mix\"]";
  var DY_RIGHT_MIX_NODE_SEL =
    DY_MIX_WATCH_SEL + ",[data-e2e=\"related-video\"],.semi-tabs-bar,.semi-tabs-tab";
  var DY_AI_KNOWN_TABS = [
    "TA的作品",
    "我的作品",
    "TA的喜欢",
    "TA的收藏",
    "收藏夹",
    "编辑精选",
    "摘要",
    "观看历史",
    "评论",
    "合集",
    "短剧",
    "相关推荐",
    "热点"
  ];
  var DY_NAV_TABS = [
    { key: "hideDiscover", name: "tab-discover" },
    { key: "hideAiSearch", name: "tab-aisearch" },
    { key: "hideLive", name: "tab-live" },
    { key: "hideTheater", name: "tab-vs" },
    { key: "hideSeries", name: "tab-series" },
    { key: "hideGames", name: "tab-microgame" }
  ];
  var DY_DEFAULTS = {
    hideSideNav: true,
    hideDiscover: true,
    hideAiSearch: true,
    hideLive: true,
    hideTheater: true,
    hideSeries: true,
    hideGames: true,
    videoClean: true,
    hideRightAi: true,
    hideRightRelated: true,
    mixTools: true,
    prefetchMix: true,
    hidePromo: true
  };
  var DY_SETTINGS = [
    { key: "hideSideNav", label: "隐藏整个左侧导航栏", type: "boolean" },
    { key: "hideDiscover", label: "隐藏左侧「精选」", type: "boolean" },
    { key: "hideAiSearch", label: "隐藏左侧「AI抖音」", type: "boolean" },
    { key: "hideLive", label: "隐藏左侧「直播」", type: "boolean" },
    { key: "hideTheater", label: "隐藏左侧「放映厅」", type: "boolean" },
    { key: "hideSeries", label: "隐藏左侧「短剧」", type: "boolean" },
    { key: "hideGames", label: "隐藏左侧「小游戏」", type: "boolean" },
    {
      key: "videoClean",
      label: "视频页清爽模式（隐藏右侧栏并加宽播放器）",
      type: "boolean"
    },
    {
      key: "hideRightAi",
      label: "隐藏右侧面板「AI」标签（保留 TA的作品 / 评论 / 合集）",
      type: "boolean"
    },
    {
      key: "hideRightRelated",
      label: "合集视频中隐藏右侧面板「相关推荐」标签",
      type: "boolean"
    },
    {
      key: "mixTools",
      label: "右侧合集列表支持全量搜索与回到顶部",
      type: "boolean"
    },
    {
      key: "prefetchMix",
      label: "进入合集后后台静默预加载完整剧集",
      type: "boolean"
    },
    {
      key: "hidePromo",
      label: "隐藏下载 / APP 推广与顶部营销入口（充钻石 / 客户端 / 壁纸）",
      type: "boolean"
    }
  ];
  var DY_TOP_PROMO_TEXTS = ["充钻石", "客户端", "壁纸"];
  var DY_NAV_PROMO_TEXTS = ["下载抖音精选", "手机随时看更方便", "下载APP"];

  function isDouyinHost() {
    return hostIs("douyin.com");
  }

  function douyinCleanText(el) {
    return String((el && el.textContent) || "").replace(/\s+/g, "");
  }

  function douyinTextMatches(el, labels, tail) {
    var text = douyinCleanText(el);
    if (!text) return false;
    for (var i = 0; i < labels.length; i++) {
      if (text.indexOf(labels[i]) === 0 && text.length <= labels[i].length + tail) return true;
    }
    return false;
  }

  function douyinWideCss(m) {
    m = m || DY_DEFAULTS;
    var rules = [];
    if (m.hideSideNav !== false) {
      rules.push('#douyin-navigation,[data-e2e="douyin-navigation"]{display:none!important;}');
      rules.push(
        "#douyin-right-container{flex:1 1 auto!important;width:auto!important;min-width:0!important;}"
      );
      rules.push("#douyin-header{left:0!important;width:100%!important;}");
    }
    if (m.hideSideNav !== false) {
      rules.push(
        "#" + DY_QUICK_NAV_ID +
          "{position:absolute;left:0;top:0;height:100%;display:flex;align-items:center;" +
          "gap:2px;padding:0 16px;box-sizing:border-box;z-index:20;font-size:15px;" +
          "font-weight:500;line-height:1;color:rgba(255,255,255,.75);}"
      );
      rules.push(
        "#" + DY_QUICK_NAV_ID + ">a{display:flex;align-items:center;height:32px;" +
          "padding:0 12px;border-radius:8px;color:inherit;text-decoration:none;" +
          "transition:background-color .15s,color .15s;}"
      );
      rules.push(
        "#" + DY_QUICK_NAV_ID + ">a:hover{background:rgba(255,255,255,.12);color:#fff;}"
      );
      rules.push(
        "#" + DY_QUICK_NAV_ID + ">a[" + DY_QUICK_ON_ATTR + '="1"]{' +
          "background:rgba(255,255,255,.16);color:#fff;}"
      );
    }
    if (m.hideSideNav === false) {
      var rowSelectors = [];
      DY_NAV_TABS.forEach(function (item) {
        if (m[item.key] !== false) {
          rowSelectors.push(
            '[data-e2e="douyin-navigation"] div:has(> div > .' + item.name + ")"
          );
        }
      });
      if (rowSelectors.length) {
        rules.push(rowSelectors.join(",") + "{display:none!important;}");
      }
    }
    if (m.videoClean !== false) {
      var keepMixCol =
        m.mixTools !== false ? ':not(:has([data-e2e="aweme-mix"]))' : "";
      rules.push(
        '[data-e2e="video-detail"] > div:has(> [data-e2e="related-video"])' +
          keepMixCol +
          "{display:none!important;}"
      );
      rules.push(
        '[data-e2e="video-detail"] > div:first-child{flex:1 1 auto!important;width:auto!important;' +
          "min-width:0!important;padding-right:0!important;}"
      );
      rules.push('[data-e2e="video-detail"]{padding-right:0!important;}');
    }
    if (m.hideRightAi !== false) {
      var aiRoots =
        "#videoSideCard,#relatedVideoCard,#chapterVideoCard,#layoutSideCard," +
        '[data-fullscreen-layout-side-card-content],[data-e2e="related-video"]';
      var logoRules = [];
      var firstIconRules = [];
      aiRoots.split(",").forEach(function (root) {
        logoRules.push(root + ' .semi-tabs-bar > .semi-tabs-tab:has(svg[viewBox="0 0 35 22"])');
        firstIconRules.push(root + " .semi-tabs-bar > .semi-tabs-tab:first-child:has(svg)");
      });
      rules.push(
        logoRules.join(",") + ',[data-wb-dy-ai="1"]{display:none!important;}'
      );
      rules.push(firstIconRules.join(",") + "{display:none!important;}");
    }
    if (m.hideRightRelated !== false) {
      rules.push('[data-wb-dy-related="1"]{display:none!important;}');
    }
    if (m.mixTools !== false) {
      rules.push('[data-wb-dy-mix-hidden="1"]{display:none!important;}');
      rules.push(
        '[data-wb-dy-mix-hit="1"]{outline:1px solid var(--semi-color-primary,#fe2c55);' +
          "outline-offset:-1px;border-radius:6px;}"
      );
      rules.push(
        "#" +
          DY_MIX_TOOLBAR_ID +
          "{position:fixed;z-index:2147483000;display:flex;align-items:center;gap:8px;" +
          "padding:8px 10px;box-sizing:border-box;" +
          "pointer-events:auto!important;user-select:none;border-radius:8px;" +
          "background:var(--semi-color-bg-2,#1f2129);" +
          "box-shadow:0 4px 12px rgba(0,0,0,.22),0 0 0 1px var(--semi-color-border,rgba(255,255,255,.06));" +
          "}"
      );
      rules.push(
        "#" +
          DY_MIX_TOOLBAR_ID +
          "[" +
          DY_MIX_COMPACT_ATTR +
          '="1"] #' +
          DY_MIX_COUNT_ID +
          "{display:none!important;}"
      );
      rules.push(
        "#" +
          DY_MIX_TOOLBAR_ID +
          "[" +
          DY_MIX_COMPACT_ATTR +
          '="1"] #' +
          DY_MIX_CURRENT_ID +
          " span,#" +
          DY_MIX_TOOLBAR_ID +
          "[" +
          DY_MIX_COMPACT_ATTR +
          '="1"] #' +
          DY_MIX_TOP_ID +
          " span{display:none!important;}"
      );
      rules.push(
        "#" +
          DY_MIX_TOOLBAR_ID +
          "[" +
          DY_MIX_COMPACT_ATTR +
          '="1"] #' +
          DY_MIX_CURRENT_ID +
          ",#" +
          DY_MIX_TOOLBAR_ID +
          "[" +
          DY_MIX_COMPACT_ATTR +
          '="1"] #' +
          DY_MIX_TOP_ID +
          "{padding:0 8px;}"
      );
      rules.push(
        "#" +
          DY_MIX_TOOLBAR_ID +
          ",#" +
          DY_MIX_TOOLBAR_ID +
          " *{pointer-events:auto!important;box-sizing:border-box;}"
      );
      rules.push(
        "@keyframes wb-dy-mix-pulse{0%,100%{opacity:.4}50%{opacity:1}}"
      );
      rules.push(
        "#" +
          DY_MIX_TOOLBAR_ID +
          " .wb-dy-mix-search{position:relative;flex:1 1 auto;min-width:0;" +
          "display:flex;align-items:center;}"
      );
      rules.push(
        "#" +
          DY_MIX_SEARCH_ID +
          "{width:100%;height:32px;padding:0 28px 0 32px;box-sizing:border-box;" +
          "border:1px solid transparent;border-radius:8px;" +
          "background:var(--semi-color-fill-0,rgba(255,255,255,.08));" +
          "color:var(--semi-color-text-0,rgba(255,255,255,.92));" +
          "font-size:13px;line-height:30px;outline:none;cursor:text;" +
          "transition:background-color .15s,border-color .15s,box-shadow .15s;" +
          "pointer-events:auto!important;user-select:text!important;" +
          "-webkit-user-select:text!important;}"
      );
      rules.push(
        "#" +
          DY_MIX_SEARCH_ID +
          "::placeholder{color:var(--semi-color-text-3,rgba(255,255,255,.4));}"
      );
      rules.push(
        "#" +
          DY_MIX_SEARCH_ID +
          ":focus{border-color:rgba(254,44,85,.65);background:var(--semi-color-fill-1,rgba(255,255,255,.1));" +
          "box-shadow:0 0 0 2px rgba(254,44,85,.12);}"
      );
      rules.push(
        "#" +
          DY_MIX_TOOLBAR_ID +
          " .wb-dy-mix-icon{position:absolute;left:10px;top:50%;width:14px;height:14px;" +
          "margin-top:-7px;color:var(--semi-color-text-3,rgba(255,255,255,.45));" +
          "pointer-events:none;display:flex;transition:color .15s;}"
      );
      rules.push(
        "#" + DY_MIX_TOOLBAR_ID + " .wb-dy-mix-icon svg{width:14px;height:14px;display:block;}"
      );
      rules.push(
        "#" +
          DY_MIX_TOOLBAR_ID +
          " .wb-dy-mix-search:focus-within .wb-dy-mix-icon{" +
          "color:var(--semi-color-text-1,rgba(255,255,255,.72));}"
      );
      rules.push(
        "#" +
          DY_MIX_TOOLBAR_ID +
          '[data-wb-dy-mix-loading="1"] .wb-dy-mix-icon{' +
          "color:var(--semi-color-primary,#fe2c55);animation:wb-dy-mix-pulse .9s ease-in-out infinite;}"
      );
      rules.push(
        "#" +
          DY_MIX_CLEAR_ID +
          "{position:absolute;right:5px;top:50%;width:22px;height:22px;margin-top:-11px;" +
          "padding:0;border:0;border-radius:50%;background:transparent;" +
          "color:var(--semi-color-text-2,rgba(255,255,255,.5));font-size:16px;" +
          "line-height:1;display:flex;align-items:center;justify-content:center;" +
          "cursor:pointer;transition:background-color .15s,color .15s;}"
      );
      rules.push(
        "#" +
          DY_MIX_CLEAR_ID +
          ":hover{background:var(--semi-color-fill-1,rgba(255,255,255,.14));" +
          "color:var(--semi-color-text-0,#fff);}"
      );
      rules.push(
        "#" +
          DY_MIX_TOP_ID +
          ",#" +
          DY_MIX_CURRENT_ID +
          "{flex:none;display:inline-flex;align-items:center;justify-content:center;gap:3px;" +
          "height:32px;padding:0 10px;border:1px solid transparent;border-radius:8px;" +
          "background:var(--semi-color-fill-0,rgba(255,255,255,.08));" +
          "color:var(--semi-color-text-1,rgba(255,255,255,.78));font-size:13px;" +
          "font-weight:500;line-height:1;cursor:pointer;white-space:nowrap;" +
          "transition:background-color .15s,color .15s,transform .1s;}"
      );
      rules.push(
        "#" +
          DY_MIX_TOP_ID +
          ":hover,#" +
          DY_MIX_CURRENT_ID +
          ":hover{background:var(--semi-color-fill-1,rgba(255,255,255,.14));" +
          "color:var(--semi-color-text-0,#fff);}"
      );
      rules.push(
        "#" + DY_MIX_TOP_ID + ":active,#" + DY_MIX_CURRENT_ID + ":active{transform:scale(.96);}"
      );
      rules.push(
        "#" +
          DY_MIX_TOP_ID +
          " svg,#" +
          DY_MIX_CURRENT_ID +
          " svg{width:14px;height:14px;display:block;flex:none;}"
      );
      rules.push(
        "#" +
          DY_MIX_COUNT_ID +
          "{flex:none;display:inline-flex;align-items:center;justify-content:center;" +
          "height:22px;max-width:82px;padding:0 6px;border-radius:6px;" +
          "background:var(--semi-color-fill-0,rgba(255,255,255,.06));" +
          "color:var(--semi-color-text-2,rgba(255,255,255,.55));" +
          "font-size:12px;line-height:1;white-space:nowrap;overflow:hidden;" +
          "text-overflow:ellipsis;font-variant-numeric:tabular-nums;}"
      );
      rules.push("#" + DY_MIX_TOOLBAR_ID + " [hidden]{display:none!important;}");
      rules.push(
        "#" +
          DY_MIX_RESULTS_ID +
          "{position:fixed;z-index:2147482999;display:none;flex-direction:column;gap:2px;" +
          "overflow-y:auto;overscroll-behavior:contain;box-sizing:border-box;" +
          "padding:6px 6px 10px;border-radius:0;" +
          "background:var(--color-bg-side,var(--semi-color-bg-2,#1c1e29));" +
          "background-color:var(--color-bg-side,var(--semi-color-bg-2,#1c1e29));" +
          "box-shadow:none;scrollbar-width:thin;}"
      );
      rules.push(
        "#" +
          DY_MIX_RESULTS_ID +
          "::-webkit-scrollbar{width:6px;}#" +
          DY_MIX_RESULTS_ID +
          "::-webkit-scrollbar-thumb{background:rgba(255,255,255,.18);border-radius:3px;}"
      );
      rules.push(
        "#" +
          DY_MIX_RESULTS_ID +
          " .wb-dy-mix-result{display:flex;align-items:center;gap:10px;width:100%;flex:none;" +
          "padding:6px;border:0;border-radius:8px;background:transparent;color:inherit;" +
          "text-align:left;cursor:pointer;font-family:inherit;box-sizing:border-box;" +
          "transition:background-color .15s;}"
      );
      rules.push(
        "#" +
          DY_MIX_RESULTS_ID +
          " .wb-dy-mix-result:hover{background:var(--semi-color-fill-0,rgba(255,255,255,.08));}" +
          "#" +
          DY_MIX_RESULTS_ID +
          ' .wb-dy-mix-result[data-wb-dy-mix-active="1"]{background:rgba(254,44,85,.14);}' +
          "#" +
          DY_MIX_RESULTS_ID +
          " .wb-dy-mix-result-thumb{flex:none;width:84px;height:48px;border-radius:6px;overflow:hidden;" +
          "background:var(--semi-color-fill-0,rgba(255,255,255,.08));display:block;}" +
          "#" +
          DY_MIX_RESULTS_ID +
          " .wb-dy-mix-result-thumb img{width:100%;height:100%;object-fit:cover;display:block;}" +
          "#" +
          DY_MIX_RESULTS_ID +
          " .wb-dy-mix-result-body{min-width:0;flex:1 1 auto;display:flex;flex-direction:column;gap:4px;}" +
          "#" +
          DY_MIX_RESULTS_ID +
          " .wb-dy-mix-result-title{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;" +
          "overflow:hidden;font-size:13px;line-height:18px;" +
          "color:var(--semi-color-text-0,rgba(255,255,255,.92));word-break:break-word;}" +
          "#" +
          DY_MIX_RESULTS_ID +
          " .wb-dy-mix-result-ep{color:var(--semi-color-primary,#fe2c55);font-weight:600;}" +
          "#" +
          DY_MIX_RESULTS_ID +
          " .wb-dy-mix-result-meta{font-size:11px;line-height:14px;" +
          "color:var(--semi-color-text-3,rgba(255,255,255,.45));white-space:nowrap;" +
          "overflow:hidden;text-overflow:ellipsis;}" +
          "#" +
          DY_MIX_RESULTS_ID +
          " .wb-dy-mix-results-empty{padding:24px 12px;text-align:center;font-size:13px;" +
          "color:var(--semi-color-text-3,rgba(255,255,255,.45));}"
      );
    }
    if (m.hidePromo !== false) {
      rules.push('[data-wb-dy-promo="1"]{display:none!important;}');
    }
    return rules.join("\n");
  }

  function douyinPromoWanted() {
    var m = (config && config.modules && config.modules.douyinWide) || DY_DEFAULTS;
    return m.hidePromo !== false;
  }

  function douyinAiWanted() {
    var m = (config && config.modules && config.modules.douyinWide) || DY_DEFAULTS;
    return m.hideRightAi !== false;
  }

  function douyinRelatedWanted() {
    var m = (config && config.modules && config.modules.douyinWide) || DY_DEFAULTS;
    return m.hideRightRelated !== false;
  }

  function douyinMixWanted() {
    var m = (config && config.modules && config.modules.douyinWide) || DY_DEFAULTS;
    return m.mixTools !== false;
  }

  function douyinPrefetchWanted() {
    var m = (config && config.modules && config.modules.douyinWide) || DY_DEFAULTS;
    return m.prefetchMix !== false;
  }

  function douyinVideoCleanWanted() {
    var m = (config && config.modules && config.modules.douyinWide) || DY_DEFAULTS;
    return m.videoClean !== false;
  }

  function douyinRightTabsWanted() {
    return douyinAiWanted() || douyinRelatedWanted();
  }

  function douyinAiTabText(tab) {
    return String((tab && tab.textContent) || "").replace(/\s+/g, "");
  }

  function douyinAiTabHasLogo(tab) {
    return !!(tab && tab.querySelector && tab.querySelector('svg[viewBox="0 0 35 22"]'));
  }

  function douyinAiTabHasKnownSibling(tabs, self) {
    for (var i = 0; i < tabs.length; i++) {
      if (tabs[i] === self) continue;
      var text = douyinAiTabText(tabs[i]);
      for (var j = 0; j < DY_AI_KNOWN_TABS.length; j++) {
        if (text.indexOf(DY_AI_KNOWN_TABS[j]) === 0) return true;
      }
    }
    return false;
  }

  function douyinIsAiTab(tab, isFirst, tabs) {
    if (douyinAiTabHasLogo(tab)) return true;
    var text = douyinAiTabText(tab);
    if (/^AI(抖音|搜索|助手|创作|问答|总结)?$/i.test(text)) return true;
    return (
      isFirst &&
      !text &&
      !!tab.querySelector("svg,img") &&
      douyinAiTabHasKnownSibling(tabs, tab)
    );
  }

  function douyinHasCollectionSibling(tabs, self) {
    for (var i = 0; i < tabs.length; i++) {
      if (tabs[i] === self) continue;
      if (/^(合集|短剧|选集)/.test(douyinAiTabText(tabs[i]))) return true;
    }
    return false;
  }

  function douyinIsRelatedTab(tab, tabs) {
    return douyinAiTabText(tab) === "相关推荐" && douyinHasCollectionSibling(tabs, tab);
  }

  function douyinSetMarker(el, attr, on) {
    if (on) {
      if (el.getAttribute(attr) !== "1") el.setAttribute(attr, "1");
    } else if (el.getAttribute(attr) === "1") {
      el.removeAttribute(attr);
    }
  }

  function douyinMarkRightTabs() {
    if (!document.body) return;
    var wantAi = douyinAiWanted();
    var wantRelated = douyinRelatedWanted();
    var roots = document.querySelectorAll(DY_PANEL_SEL);
    for (var i = 0; i < roots.length; i++) {
      var tabs = roots[i].querySelectorAll(".semi-tabs-bar > .semi-tabs-tab");
      for (var j = 0; j < tabs.length; j++) {
        douyinSetMarker(
          tabs[j],
          DY_AI_ATTR,
          wantAi && douyinIsAiTab(tabs[j], j === 0, tabs)
        );
        douyinSetMarker(
          tabs[j],
          DY_RELATED_ATTR,
          wantRelated && douyinIsRelatedTab(tabs[j], tabs)
        );
      }
    }
  }

  function douyinRestoreRightTabs() {
    var marked = document.querySelectorAll("[data-wb-dy-ai]");
    for (var i = 0; i < marked.length; i++) marked[i].removeAttribute(DY_AI_ATTR);
    var related = document.querySelectorAll("[data-wb-dy-related]");
    for (var j = 0; j < related.length; j++) related[j].removeAttribute(DY_RELATED_ATTR);
  }

  function douyinRightMixNodeRelevant(node) {
    if (!node || node.nodeType !== 1) return false;
    if (node.getAttribute && node.getAttribute(DY_MIX_UI_ATTR)) return false;
    var tag = node.tagName;
    if (
      tag === "SCRIPT" ||
      tag === "STYLE" ||
      tag === "LINK" ||
      tag === "VIDEO" ||
      tag === "CANVAS" ||
      tag === "IMG" ||
      tag === "SVG"
    ) {
      return false;
    }
    if (node.matches && node.matches(DY_RIGHT_MIX_NODE_SEL)) return true;
    return !!(
      node.firstElementChild &&
      node.querySelector &&
      node.querySelector(DY_RIGHT_MIX_NODE_SEL)
    );
  }

  // 右侧面板标签与合集工具条共用的变更判定：单次遍历同时覆盖两类目标，
  // 新增节点只做一次合并选择器查询。
  function douyinRightMixMutationsRelevant(records) {
    if (!records || !records.length) return false;
    for (var i = 0; i < records.length; i++) {
      var rec = records[i];
      if (!rec || (rec.type && rec.type !== "childList")) continue;
      var t = rec.target;
      var tel = t && t.nodeType === 1 ? t : t && t.parentElement;
      if (tel && tel.closest && tel.closest(DY_RIGHT_MIX_NODE_SEL)) return true;
      var lists = [rec.addedNodes, rec.removedNodes];
      for (var l = 0; l < lists.length; l++) {
        var nodes = lists[l];
        for (var k = 0; nodes && k < nodes.length; k++) {
          if (douyinRightMixNodeRelevant(nodes[k])) return true;
        }
      }
    }
    return false;
  }

  function douyinFindTopBar() {
    var now = Date.now();
    if (
      douyinTopBarCacheEl &&
      douyinTopBarCacheEl.isConnected &&
      now - douyinTopBarCacheAt < 10000
    ) {
      return douyinTopBarCacheEl;
    }
    var search = document.querySelector('[data-e2e="searchbar-input"]');
    if (!search) {
      douyinTopBarCacheEl = null;
      return null;
    }
    var n = search;
    for (var i = 0; i < 8 && n; i++, n = n.parentElement) {
      if (
        !n.querySelector(
          '[data-e2e="notice-entry"],[data-e2e="im-entry"],[data-e2e="something-button"]'
        )
      ) {
        continue;
      }
      var r = n.getBoundingClientRect();
      if (r.height > 0 && r.height <= 100 && r.width >= 400) {
        douyinTopBarCacheEl = n;
        douyinTopBarCacheAt = now;
        return n;
      }
    }
    douyinTopBarCacheEl = null;
    return null;
  }

  function douyinMarkTopPromo() {
    var topbar = douyinFindTopBar();
    if (!topbar) {
      var btns = document.querySelectorAll('[data-e2e="something-button"]');
      for (var i = 0; i < btns.length; i++) {
        if (btns[i].getAttribute(DY_PROMO_ATTR) === "1") continue;
        if (douyinTextMatches(btns[i], DY_TOP_PROMO_TEXTS, 4)) {
          btns[i].setAttribute(DY_PROMO_ATTR, "1");
        }
      }
      return;
    }
    // 按文本节点定位推广文案，避免每次刷新都对顶栏所有 div/a/button 读整棵子树 textContent。
    var walker;
    try {
      walker = (topbar.ownerDocument || document).createTreeWalker(topbar, 4, null, false);
    } catch (e) {
      return;
    }
    var seenEls = [];
    var visits = 0;
    var node = walker.nextNode();
    while (node && visits < 4000) {
      visits++;
      var raw = String(node.nodeValue || "").replace(/\s+/g, "");
      if (!raw || raw.length > 12) {
        node = walker.nextNode();
        continue;
      }
      var hitLabel = false;
      for (var t = 0; t < DY_TOP_PROMO_TEXTS.length; t++) {
        if (raw.indexOf(DY_TOP_PROMO_TEXTS[t]) >= 0) {
          hitLabel = true;
          break;
        }
      }
      if (!hitLabel) {
        node = walker.nextNode();
        continue;
      }
      var el = node.parentElement;
      if (
        el &&
        el !== topbar &&
        seenEls.indexOf(el) < 0 &&
        !(el.closest && el.closest("[" + DY_PROMO_ATTR + '="1"]')) &&
        douyinTextMatches(el, DY_TOP_PROMO_TEXTS, 4)
      ) {
        seenEls.push(el);
        var target = el;
        var p = el;
        for (var d = 0; d < 5 && p && p !== topbar; d++) {
          var parent = p.parentElement;
          if (!parent || parent === topbar) break;
          var pr = parent.getBoundingClientRect();
          if (pr.width > 120 || pr.height > 64) break;
          if (!douyinTextMatches(parent, DY_TOP_PROMO_TEXTS, 4)) break;
          target = parent;
          p = parent;
        }
        target.setAttribute(DY_PROMO_ATTR, "1");
      }
      node = walker.nextNode();
    }
  }

  function douyinMarkPromo() {
    if (!document.body) return;
    douyinMarkTopPromo();
    var nav = document.querySelector('[data-e2e="douyin-navigation"]');
    if (!nav) return;
    // 按文本节点定位导航推广入口：整栏隐藏时也维持原有标记行为，但不再对所有
    // div/a/button 读整棵子树 textContent。
    var walker;
    try {
      walker = (nav.ownerDocument || document).createTreeWalker(nav, 4, null, false);
    } catch (e) {
      return;
    }
    var seenEls = [];
    var visits = 0;
    var node = walker.nextNode();
    while (node && visits < 4000) {
      visits++;
      var raw = String(node.nodeValue || "").replace(/\s+/g, "");
      if (!raw || raw.length > 16) {
        node = walker.nextNode();
        continue;
      }
      var hitLabel = false;
      for (var t = 0; t < DY_NAV_PROMO_TEXTS.length; t++) {
        if (raw.indexOf(DY_NAV_PROMO_TEXTS[t]) >= 0) {
          hitLabel = true;
          break;
        }
      }
      if (!hitLabel) {
        node = walker.nextNode();
        continue;
      }
      var el = node.parentElement;
      if (
        el &&
        el !== nav &&
        seenEls.indexOf(el) < 0 &&
        !(el.closest && el.closest("[" + DY_PROMO_ATTR + '="1"]')) &&
        douyinTextMatches(el, DY_NAV_PROMO_TEXTS, 8)
      ) {
        seenEls.push(el);
        var target = el;
        var p = el;
        for (var d = 0; d < 6 && p; d++, p = p.parentElement) {
          if (getComputedStyle(p).position === "fixed") {
            target = p;
            break;
          }
        }
        target.setAttribute(DY_PROMO_ATTR, "1");
      }
      node = walker.nextNode();
    }
  }

  function douyinRestorePromo() {
    var marked = document.querySelectorAll("[data-wb-dy-promo]");
    for (var i = 0; i < marked.length; i++) marked[i].removeAttribute(DY_PROMO_ATTR);
  }

  /* ---------------- 顶栏左侧快捷入口：推荐 / 关注 / 我的 ---------------- */
  // 左侧整栏隐藏后，顶栏左上角会空出一块。这里补一组等价入口：链接直接取
  // 左侧导航里对应的原生链接（保留站点 query 参数），取不到时回退固定路径；
  // 高亮只按当前路径判断，「推荐」是默认态（非关注 / 非我的即推荐）。
  function douyinQuickNavWanted() {
    var m = (config && config.modules && config.modules.douyinWide) || DY_DEFAULTS;
    return m.hideSideNav !== false;
  }

  function douyinQuickNavHref(item) {
    var nav = document.querySelector('[data-e2e="douyin-navigation"]');
    if (nav) {
      var anchor = nav.querySelector("." + item.tab + " a[href]");
      var href = anchor && anchor.getAttribute("href");
      if (href) return href;
    }
    return item.path;
  }

  function douyinQuickNavActive(key) {
    var path = String(location.pathname || "/");
    if (key === "follow") return path.indexOf("/follow") === 0;
    if (key === "user_self") return path.indexOf("/user/self") === 0;
    return path.indexOf("/follow") !== 0 && path.indexOf("/user/self") !== 0;
  }

  function douyinSetQuickNavActive(key) {
    var wrap = document.getElementById(DY_QUICK_NAV_ID);
    if (!wrap) return;
    var links = wrap.getElementsByTagName("a");
    for (var i = 0; i < links.length; i++) {
      if (links[i].getAttribute(DY_QUICK_KEY_ATTR) === key) {
        links[i].setAttribute(DY_QUICK_ON_ATTR, "1");
      } else {
        links[i].removeAttribute(DY_QUICK_ON_ATTR);
      }
    }
  }

  function douyinBuildQuickNav() {
    var wrap = document.createElement("div");
    wrap.id = DY_QUICK_NAV_ID;
    for (var i = 0; i < DY_QUICK_LINKS.length; i++) {
      var item = DY_QUICK_LINKS[i];
      var link = document.createElement("a");
      link.setAttribute(DY_QUICK_KEY_ATTR, item.key);
      link.setAttribute("href", douyinQuickNavHref(item));
      link.textContent = item.label;
      if (douyinQuickNavActive(item.key)) link.setAttribute(DY_QUICK_ON_ATTR, "1");
      wrap.appendChild(link);
    }
    wrap.addEventListener("click", function (e) {
      var target = e.target;
      var link = target && target.closest ? target.closest("a[" + DY_QUICK_KEY_ATTR + "]") : null;
      if (link) douyinSetQuickNavActive(link.getAttribute(DY_QUICK_KEY_ATTR));
    });
    return wrap;
  }

  function douyinRemoveQuickNav() {
    var el = document.getElementById(DY_QUICK_NAV_ID);
    if (el && el.parentNode) el.parentNode.removeChild(el);
    douyinQuickNavSyncedPath = "";
    douyinQuickNavSyncedStable = false;
  }

  function douyinSyncQuickNav() {
    if (!document.body) return;
    if (!douyinQuickNavWanted()) {
      douyinRemoveQuickNav();
      return;
    }
    var header = document.getElementById("douyin-header");
    if (!header) return;
    var wrap = document.getElementById(DY_QUICK_NAV_ID);
    var path = String(location.pathname || "/");
    var built = false;
    if (!wrap) {
      wrap = douyinBuildQuickNav();
      header.appendChild(wrap);
      built = true;
      douyinQuickNavSyncedPath = "";
    } else if (wrap.parentNode !== header) {
      header.appendChild(wrap);
      douyinQuickNavSyncedPath = "";
    } else if (douyinQuickNavSyncedPath === path && douyinQuickNavSyncedStable) {
      return;
    }
    var key = null;
    for (var i = 0; i < DY_QUICK_LINKS.length; i++) {
      if (douyinQuickNavActive(DY_QUICK_LINKS[i].key)) {
        key = DY_QUICK_LINKS[i].key;
        break;
      }
    }
    if (key) douyinSetQuickNavActive(key);
    if (!built) {
      // 链接地址来自站点左侧导航；只有导航确实存在时才记为可跳过同步，
      // 否则下次刷新继续尝试取原生链接（保留站点 query 参数）。
      var links = wrap.getElementsByTagName("a");
      for (var j = 0; j < links.length; j++) {
        for (var k = 0; k < DY_QUICK_LINKS.length; k++) {
          if (DY_QUICK_LINKS[k].key !== links[j].getAttribute(DY_QUICK_KEY_ATTR)) continue;
          var href = douyinQuickNavHref(DY_QUICK_LINKS[k]);
          if (links[j].getAttribute("href") !== href) links[j].setAttribute("href", href);
        }
      }
    }
    douyinQuickNavSyncedPath = path;
    douyinQuickNavSyncedStable = !!document.querySelector('[data-e2e="douyin-navigation"]');
  }

  function applyDouyinWide() {
    if (!isDouyinHost()) return;
    var m = (config && config.modules && config.modules.douyinWide) || DY_DEFAULTS;
    var css = douyinWideCss(m);
    if (css) setPageStyle(DY_WIDE_STYLE_ID, css);
    else removePageStyle(DY_WIDE_STYLE_ID);
    if (!douyinRuntimeReady) return;
    douyinApplyRuntimeDom();
  }

  function douyinApplyRuntimeDom() {
    var m = (config && config.modules && config.modules.douyinWide) || DY_DEFAULTS;
    if (m.hidePromo === false) douyinRestorePromo();
    else douyinMarkPromo();
    if (douyinRightTabsWanted()) douyinMarkRightTabs();
    else douyinRestoreRightTabs();
    if (douyinMixWanted()) douyinSyncMixTools();
    else douyinRemoveMixTools();
    douyinSyncQuickNav();
  }

  function douyinPromoMutationsRelevant(records) {
    return mutationRelevant(records, {
      ignoreTargetSel:
        '[data-e2e="comment-list"],[data-e2e="related-video"],[data-e2e="video-detail"],' +
        '[data-e2e="player-container"],footer',
      ignoreNodeSel: "script,style,link,video,canvas,img,svg"
    });
  }

  function douyinMutationsRelevant(records) {
    return (
      douyinPromoMutationsRelevant(records) ||
      douyinRightMixMutationsRelevant(records)
    );
  }

  function douyinIsVideoContext() {
    try {
      var path = String(location.pathname || "");
      if (path.indexOf("/video/") >= 0) return true;
      var search = String(location.search || "");
      if (/[?&](?:modal_id|aweme_id)=/.test(search)) return true;
    } catch (e) {
      /* 忽略地址读取异常 */
    }
    if (!document.body) return false;
    return !!document.querySelector(
      '[data-e2e="video-detail"],[data-e2e="aweme-mix"],#videoSideCard,[data-e2e="related-video"]'
    );
  }

  var douyinRefreshScheduled = wbThrottle(function () {
    if (!douyinRuntimeReady) return;
    wbSafeRun("douyinWide", function () {
      var videoCtx = douyinIsVideoContext();
      if (douyinPromoWanted()) douyinMarkPromo();
      if (videoCtx) {
        if (douyinRightTabsWanted()) douyinMarkRightTabs();
        if (douyinMixWanted()) douyinSyncMixTools();
      } else if (douyinMixWanted() && document.getElementById(DY_MIX_TOOLBAR_ID)) {
        // 离开视频页后清掉残留工具条（走 sync 的延迟移除逻辑）
        douyinSyncMixTools();
      }
      douyinSyncQuickNav();
    });
  }, 400);

  function douyinOnDocClick(e) {
    var target = e && e.target;
    if (!target || !target.closest) return;
    if (!target.closest(".semi-tabs-bar > .semi-tabs-tab")) return;
    if (douyinMixWanted()) douyinRefreshScheduled();
  }

  function douyinOnGlobalKey(e) {
    if (!e || e.key !== "/" || e.ctrlKey || e.metaKey || e.altKey) return;
    var target = e.target;
    if (
      target &&
      (target.tagName === "INPUT" ||
        target.tagName === "TEXTAREA" ||
        target.isContentEditable)
    ) {
      return;
    }
    var input = document.getElementById(DY_MIX_SEARCH_ID);
    if (!input) return;
    e.preventDefault();
    e.stopPropagation();
    try {
      input.focus({ preventScroll: true });
    } catch (err) {
      try {
        input.focus();
      } catch (err2) {
        /* 忽略焦点异常 */
      }
    }
    if (input.select) input.select();
  }

  function douyinActivateRuntime() {
    if (!isDouyinHost()) return;
    douyinRuntimeReady = true;
    if (douyinReadyTimer) {
      clearTimeout(douyinReadyTimer);
      douyinReadyTimer = null;
    }
    if (douyinReadyOnLoad) {
      window.removeEventListener("load", douyinReadyOnLoad);
      douyinReadyOnLoad = null;
    }
    if (douyinReadyAfterDcl) {
      document.removeEventListener("DOMContentLoaded", douyinReadyAfterDcl);
      douyinReadyAfterDcl = null;
    }
    applyDouyinWide();
  }

  function douyinOnFullscreenChange() {
    wbSafeRun("douyinWide", function () {
      if (douyinRuntimeReady && douyinMixWanted()) douyinSyncMixTools();
    });
  }

  function douyinCollectDiag() {
    var ctx = douyinFindMixContext();
    var bar = document.getElementById(DY_MIX_TOOLBAR_ID);
    var roots = document.querySelectorAll('[data-e2e="aweme-mix"]');
    var visibleRoots = 0;
    for (var i = 0; i < roots.length; i++) {
      if (douyinIsVisible(roots[i])) visibleRoots++;
    }
    var rect = bar ? bar.getBoundingClientRect() : null;
    var input = document.getElementById(DY_MIX_SEARCH_ID);
    var count = document.getElementById(DY_MIX_COUNT_ID);
    var fs = douyinFullscreenElement();
    return {
      time: new Date().toISOString(),
      url: location.href,
      viewport: {
        innerWidth: window.innerWidth || 0,
        innerHeight: window.innerHeight || 0,
        devicePixelRatio: window.devicePixelRatio || 1
      },
      runtimeReady: douyinRuntimeReady,
      fullscreen: fs ? fs.tagName : null,
      videoClean: douyinVideoCleanWanted(),
      mixTools: douyinMixWanted(),
      prefetchMix: douyinPrefetchWanted(),
      mix: ctx
        ? {
            key: douyinMixKey(ctx),
            items: ctx.items.length,
            totalHint: douyinMixTotalHint(ctx),
            mount: {
              tag: ctx.mount.tagName,
              id: ctx.mount.id || "",
              className: String(ctx.mount.className || "").slice(0, 80)
            },
            list: {
              tag: ctx.listEl ? ctx.listEl.tagName : "",
              id: ctx.listEl ? ctx.listEl.id || "" : "",
              className: ctx.listEl ? String(ctx.listEl.className || "").slice(0, 80) : ""
            },
            hasLoadMore: !!douyinFindMixLoadMoreButton(ctx),
            currentItemFound: !!douyinFindCurrentMixItem(ctx)
          }
        : null,
      roots: { total: roots.length, visible: visibleRoots },
      toolbar: bar
        ? {
            parent: bar.parentElement
              ? bar.parentElement.tagName + (bar.parentElement.id ? "#" + bar.parentElement.id : "")
              : "",
            display: getComputedStyle(bar).display,
            position: getComputedStyle(bar).position,
            compact: bar.getAttribute(DY_MIX_COMPACT_ATTR) === "1",
            loading: bar.getAttribute(DY_MIX_LOADING_ATTR) === "1",
            rect: rect
              ? {
                  x: Math.round(rect.x),
                  y: Math.round(rect.y),
                  w: Math.round(rect.width),
                  h: Math.round(rect.height)
                }
              : null
          }
        : null,
      loader: douyinMixLoader
        ? {
            mode: douyinMixLoader.mode,
            key: douyinMixLoader.key,
            lastCount: douyinMixLoader.lastCount,
            sawButton: !!douyinMixLoader.sawButton,
            ctxMiss: douyinMixLoader.ctxMiss || 0
          }
        : null,
      api: {
        status: douyinMixApiStatus,
        forKey: douyinMixApiFor,
        total: douyinMixApiCatalog ? douyinMixApiCatalog.total : 0,
        bridge: douyinMixApiBridgeMode,
        attempts: douyinMixApiAttempts,
        error: douyinMixApiLastError
      },
      prefetchKey: douyinMixPrefetchKey,
      prefetchDoneKey: douyinMixPrefetchDoneKey,
      prefetchDoneCount: douyinMixPrefetchDoneCount,
      positionedKey: douyinMixPositionedKey,
      hidePending: !!douyinMixHideTimer,
      inputValue: input ? input.value : null,
      countText: count ? count.textContent : null
    };
  }

  function douyinLogDiag() {
    var snap = {
      base: typeof wbCollectDiagnostic === "function" ? wbCollectDiagnostic() : null,
      douyin: douyinCollectDiag()
    };
    var txt = JSON.stringify(snap, null, 1);
    try {
      console.log("[网页助手][抖音合集诊断]\n" + txt);
    } catch (e) {
      /* 忽略输出异常 */
    }
    var fallback = function () {
      try {
        var ta = document.createElement("textarea");
        ta.value = txt;
        ta.setAttribute("readonly", "");
        ta.style.position = "fixed";
        ta.style.left = "-9999px";
        ta.style.top = "0";
        (document.body || document.documentElement).appendChild(ta);
        ta.select();
        try {
          document.execCommand("copy");
        } catch (e3) {
          /* 忽略兜底复制异常 */
        }
        if (ta.parentNode) ta.parentNode.removeChild(ta);
      } catch (e2) {
        /* 忽略兜底复制异常 */
      }
    };
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        var p = navigator.clipboard.writeText(txt);
        if (p && p.catch) p.catch(fallback);
      } else {
        fallback();
      }
    } catch (e2) {
      fallback();
    }
    douyinShowDiagOverlay(txt);
    return snap;
  }

  function douyinShowDiagOverlay(txt) {
    try {
      var old = document.getElementById("wb-dy-diag-overlay");
      if (old && old.parentNode) old.parentNode.removeChild(old);
      var box = document.createElement("div");
      box.id = "wb-dy-diag-overlay";
      box.style.cssText =
        "position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);z-index:2147483600;" +
        "width:min(720px,92vw);max-height:80vh;display:flex;flex-direction:column;gap:8px;" +
        "padding:12px;border-radius:12px;background:#1f2129;color:#fff;" +
        "box-shadow:0 12px 40px rgba(0,0,0,.5),0 0 0 1px rgba(255,255,255,.12);" +
        "font:12px/1.5 system-ui,sans-serif;box-sizing:border-box;";
      var head = document.createElement("div");
      head.style.cssText = "display:flex;align-items:center;gap:8px;flex:none;";
      var title = document.createElement("div");
      title.textContent = "抖音合集诊断快照（请复制后发回）";
      title.style.cssText = "flex:1 1 auto;font-weight:600;font-size:13px;";
      var copyBtn = document.createElement("button");
      copyBtn.type = "button";
      copyBtn.textContent = "全选并复制";
      copyBtn.style.cssText =
        "height:28px;padding:0 10px;border:0;border-radius:6px;background:#fe2c55;" +
        "color:#fff;font-size:12px;cursor:pointer;";
      var closeBtn = document.createElement("button");
      closeBtn.type = "button";
      closeBtn.textContent = "关闭";
      closeBtn.style.cssText =
        "height:28px;padding:0 10px;border:1px solid rgba(255,255,255,.2);" +
        "border-radius:6px;background:transparent;color:#fff;font-size:12px;cursor:pointer;";
      head.appendChild(title);
      head.appendChild(copyBtn);
      head.appendChild(closeBtn);
      var ta = document.createElement("textarea");
      ta.readOnly = true;
      ta.value = txt;
      ta.style.cssText =
        "flex:1 1 auto;min-height:220px;width:100%;box-sizing:border-box;resize:none;" +
        "padding:8px;border-radius:8px;border:1px solid rgba(255,255,255,.14);" +
        "background:#12131a;color:#e6e6ef;font:11px/1.45 Consolas,Menlo,monospace;outline:none;";
      var tip = document.createElement("div");
      tip.textContent =
        "点击「全选并复制」，或在文本框内按 Ctrl+A → Ctrl+C，然后粘贴到对话中。";
      tip.style.cssText = "flex:none;color:rgba(255,255,255,.6);font-size:11px;";
      box.appendChild(head);
      box.appendChild(ta);
      box.appendChild(tip);
      copyBtn.addEventListener("click", function () {
        try {
          ta.focus();
          ta.select();
        } catch (e) {
          /* 忽略选中异常 */
        }
        try {
          document.execCommand("copy");
        } catch (e2) {
          /* 忽略复制异常 */
        }
        copyBtn.textContent = "已复制";
        setTimeout(function () {
          copyBtn.textContent = "全选并复制";
        }, 1500);
      });
      closeBtn.addEventListener("click", function () {
        if (box.parentNode) box.parentNode.removeChild(box);
      });
      (document.body || document.documentElement).appendChild(box);
      try {
        ta.focus();
        ta.select();
      } catch (e3) {
        /* 忽略聚焦异常 */
      }
    } catch (e) {
      /* 忽略悬浮诊断层异常 */
    }
  }

  function douyinPublishDiag(on) {
    try {
      if (typeof unsafeWindow !== "undefined" && unsafeWindow) {
        if (on) {
          unsafeWindow.__wbDyDiag = function () {
            return douyinCollectDiag();
          };
        } else if (unsafeWindow.__wbDyDiag) {
          delete unsafeWindow.__wbDyDiag;
        }
      }
    } catch (e) {
      /* 忽略页面世界挂载异常 */
    }
  }

  function activateDouyinWide() {
    if (!isDouyinHost()) return null;
    applyDouyinWide();
    douyinPublishDiag(true);
    try {
      if (typeof GM_registerMenuCommand === "function") {
        GM_registerMenuCommand("📋 输出抖音合集诊断快照（复制到剪贴板）", function () {
          douyinLogDiag();
        });
      }
    } catch (e) {
      /* 忽略菜单注册异常 */
    }
    var offMutation = onBodyMutation(function () {
      if (douyinPromoWanted() || douyinRightTabsWanted() || douyinMixWanted()) {
        douyinRefreshScheduled();
      }
    }, douyinMutationsRelevant);
    document.addEventListener("click", douyinOnDocClick, true);
    document.addEventListener("scroll", douyinScheduleMixBarSync, true);
    document.addEventListener("wheel", douyinScheduleMixBarSync, true);
    document.addEventListener("keydown", douyinOnGlobalKey, true);
    document.addEventListener("fullscreenchange", douyinOnFullscreenChange);
    document.addEventListener("webkitfullscreenchange", douyinOnFullscreenChange);
    window.addEventListener("resize", douyinScheduleMixBarSync);
    var armReady = function () {
      if (douyinRuntimeReady) return;
      if (document.readyState === "complete") {
        douyinReadyTimer = setTimeout(function () {
          wbSafeRun("douyinWide", douyinActivateRuntime);
        }, 0);
        return;
      }
      douyinReadyOnLoad = function () {
        douyinReadyOnLoad = null;
        if (douyinReadyTimer) clearTimeout(douyinReadyTimer);
        douyinReadyTimer = setTimeout(function () {
          wbSafeRun("douyinWide", douyinActivateRuntime);
        }, 120);
      };
      window.addEventListener("load", douyinReadyOnLoad);
      douyinReadyTimer = setTimeout(function () {
        wbSafeRun("douyinWide", douyinActivateRuntime);
      }, 1800);
    };
    if (document.readyState === "loading") {
      douyinReadyAfterDcl = function () {
        douyinReadyAfterDcl = null;
        armReady();
      };
      document.addEventListener("DOMContentLoaded", douyinReadyAfterDcl, { once: true });
    } else {
      armReady();
    }
    return function () {
      offMutation();
      document.removeEventListener("click", douyinOnDocClick, true);
      document.removeEventListener("scroll", douyinScheduleMixBarSync, true);
      document.removeEventListener("wheel", douyinScheduleMixBarSync, true);
      document.removeEventListener("keydown", douyinOnGlobalKey, true);
      document.removeEventListener("fullscreenchange", douyinOnFullscreenChange);
      document.removeEventListener("webkitfullscreenchange", douyinOnFullscreenChange);
      window.removeEventListener("resize", douyinScheduleMixBarSync);
      douyinRefreshScheduled.cancel();
      if (douyinReadyTimer) {
        clearTimeout(douyinReadyTimer);
        douyinReadyTimer = null;
      }
      if (douyinReadyOnLoad) {
        window.removeEventListener("load", douyinReadyOnLoad);
        douyinReadyOnLoad = null;
      }
      if (douyinReadyAfterDcl) {
        document.removeEventListener("DOMContentLoaded", douyinReadyAfterDcl);
        douyinReadyAfterDcl = null;
      }
      douyinRuntimeReady = false;
      douyinPublishDiag(false);
      wbSafeRun("douyinWide", douyinRestorePromo);
      wbSafeRun("douyinWide", douyinRestoreRightTabs);
      wbSafeRun("douyinWide", douyinRemoveMixTools);
      douyinRemoveQuickNav();
      douyinTopBarCacheEl = null;
      douyinTopBarCacheAt = 0;
      removePageStyle(DY_WIDE_STYLE_ID);
    };
  }

  defineModule({
    id: "douyinWide",
    label: "抖音优化（精简左侧入口 / 视频页清爽）",
    icon: "🎵",
    hosts: ["douyin.com"],
    defaults: DY_DEFAULTS,
    settings: DY_SETTINGS,
    actions: [
      {
        id: "diag",
        label: "输出抖音合集诊断快照（Console + 剪贴板）",
        run: function () {
          douyinLogDiag();
        }
      }
    ],
    migrate: function (m, ctx) {
      var legacy = ctx.legacyModules && ctx.legacyModules.douyinNavHide;
      if (!legacy || typeof legacy !== "object") return m;
      if (m.enabled === undefined) {
        var on = parseBoolCompat(legacy.enabled);
        if (on === false) m.enabled = false;
      }
      if (m.excludePaths === undefined && Array.isArray(legacy.excludePaths)) {
        m.excludePaths = legacy.excludePaths.slice();
      }
      return m;
    },
    activate: activateDouyinWide,
    refresh: function () {
      applyDouyinWide();
    }
  });

  /* ---------------- document-start 早期预注入 ---------------- */
  // 早期配置读取与 defineModule 共用同一份默认值 / 设置元数据。
  bootEarlyPageStyle("douyinWide", {
    styleId: DY_WIDE_STYLE_ID,
    defaults: DY_DEFAULTS,
    settings: DY_SETTINGS,
    css: douyinWideCss,
    hostOk: isDouyinHost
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
