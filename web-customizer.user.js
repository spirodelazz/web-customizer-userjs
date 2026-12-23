// ==UserScript==
// @name         网页助手
// @namespace    https://github.com/spirodelazz/web-customizer-userjs
// @version      2.39.0
// @description  网页助手（聚合版）：模块化开关与专属设置，内置回到顶部悬浮球、防页面自动跳顶、B站合集/列表随机播放与视频页优化、雪球优化与精简导航、X 隐藏右侧栏、知乎隐藏左右侧栏 / 自定义宽度 / 卡片式排版。
// @author       spirodelazz
// @homepageURL  https://github.com/spirodelazz/web-customizer-userjs
// @supportURL   https://github.com/spirodelazz/web-customizer-userjs/issues
// @source       https://github.com/spirodelazz/web-customizer-userjs/
// @downloadURL  https://raw.githubusercontent.com/spirodelazz/web-customizer-userjs/main/web-customizer.user.js
// @updateURL    https://raw.githubusercontent.com/spirodelazz/web-customizer-userjs/main/web-customizer.user.js
// @match        *://*/*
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
  // spec.type：number（默认）/ boolean（存 true/false，兼容旧版 0/1 存储）/ select（限定 options）。
  // 返回 { value, fixed }：fixed 表示该值不是原样生效（面板据此提示已修正项数）。
  function normalizeSettingValue(spec, raw, fallback) {
    if (raw === undefined || raw === null) return { value: fallback, fixed: false };
    if (typeof raw === "string" && raw.trim() === "") return { value: fallback, fixed: true };
    var type = (spec && spec.type) || "number";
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

  // 模块声明自检：settings 的 key 必须落在 defaults 里，类型与控件配置自洽。
  // 构建时与单测共用（返回错误文案数组，空数组表示通过）。
  function validateModuleSpecs(defs) {
    var errs = [];
    var seenIds = {};
    var has = Object.prototype.hasOwnProperty;
    (Array.isArray(defs) ? defs : []).forEach(function (def) {
      var id = def && def.id;
      if (typeof id !== "string" || !/^[A-Za-z0-9_]+$/.test(id)) {
        errs.push("模块 id 非法：" + String(id));
        return;
      }
      if (seenIds[id]) errs.push("模块 id 重复：" + id);
      seenIds[id] = true;
      if (!def || typeof def !== "object") {
        errs.push(id + " 模块声明必须是对象");
        return;
      }
      if (typeof def.label !== "string" || !def.label) errs.push(id + " 缺少 label");
      if (def.icon !== undefined && typeof def.icon !== "string") errs.push(id + ".icon 必须是字符串");
      if (def.hosts !== undefined) {
        if (!Array.isArray(def.hosts) || !def.hosts.length) {
          errs.push(id + ".hosts 必须是非空数组");
        } else {
          def.hosts.forEach(function (h) {
            if (typeof h !== "string" || !h) errs.push(id + ".hosts 含非法项");
          });
        }
      }
      if (def.defaults !== undefined &&
          (!def.defaults || typeof def.defaults !== "object" || Array.isArray(def.defaults))) {
        errs.push(id + ".defaults 必须是对象");
      }
      ["activate", "deactivate", "refresh", "onScroll", "onResize", "renderSettings"].forEach(function (hook) {
        if (def[hook] !== undefined && typeof def[hook] !== "function") {
          errs.push(id + "." + hook + " 必须是函数");
        }
      });
      if (def.migrate !== undefined && typeof def.migrate !== "function") {
        errs.push(id + ".migrate 必须是函数");
      }
      if (def.actions !== undefined) {
        if (!Array.isArray(def.actions)) {
          errs.push(id + ".actions 必须是数组");
        } else {
          def.actions.forEach(function (act) {
            if (!act || typeof act.id !== "string" || !act.id ||
                typeof act.label !== "string" || !act.label ||
                typeof act.run !== "function") {
              errs.push(id + ".actions 项必须包含 id / label / run");
            }
          });
        }
      }
      var defaults = (def.defaults && typeof def.defaults === "object") ? def.defaults : {};
      var settings = def.settings === undefined ? [] : def.settings;
      if (!Array.isArray(settings)) { errs.push(id + ".settings 必须是数组"); return; }
      var seenKeys = {};
      settings.forEach(function (spec) {
        if (!spec || typeof spec.key !== "string" || !spec.key) {
          errs.push(id + " 有缺少 key 的设置项");
          return;
        }
        var tag = id + "." + spec.key;
        if (seenKeys[spec.key]) errs.push(tag + " 重复声明");
        seenKeys[spec.key] = true;
        if (!has.call(defaults, spec.key)) errs.push(tag + " 不在 defaults 中");
        if (typeof spec.label !== "string" || !spec.label) errs.push(tag + " 缺少 label");
        var type = spec.type || "number";
        if (type === "number") {
          if (typeof spec.min !== "number" || typeof spec.max !== "number") {
            errs.push(tag + " 数字设置必须声明 min / max");
          } else if (spec.min > spec.max) {
            errs.push(tag + " min 不能大于 max");
          }
          if (spec.step !== undefined && !(typeof spec.step === "number" && spec.step > 0)) {
            errs.push(tag + " step 必须为正数");
          }
          if (has.call(defaults, spec.key) && typeof defaults[spec.key] !== "number") {
            errs.push(tag + " 默认值应为数字");
          }
        } else if (type === "boolean") {
          if (has.call(defaults, spec.key) && typeof defaults[spec.key] !== "boolean") {
            errs.push(tag + " 默认值应为 true / false");
          }
        } else if (type === "select") {
          var opts = spec.options;
          if (!Array.isArray(opts) || !opts.length) {
            errs.push(tag + " 下拉设置必须声明 options");
          } else {
            var vals = {};
            var ok = true;
            opts.forEach(function (o) {
              if (!o || typeof o.label !== "string" || !o.label) {
                errs.push(tag + " option 缺少 label"); ok = false; return;
              }
              if (o.value === undefined || o.value === null) {
                errs.push(tag + " option 缺少 value"); ok = false; return;
              }
              var k = String(o.value);
              if (vals[k]) { errs.push(tag + " option 值重复：" + k); ok = false; }
              vals[k] = true;
            });
            if (ok && has.call(defaults, spec.key) && !vals[String(defaults[spec.key])]) {
              errs.push(tag + " 默认值不在 options 中");
            }
          }
        } else {
          errs.push(tag + " 未知设置类型：" + type);
        }
      });
    });
    return errs;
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
      clamp: clamp,
      parseFiniteNumber: parseFiniteNumber,
      hostListHitsPatterns: hostListHitsPatterns,
      parseBoolCompat: parseBoolCompat,
      sanitizeBallPos: sanitizeBallPos,
      normalizeP: normalizeP,
      videoKey: videoKey,
      videoIdFromPath: videoIdFromPath,
      shuffleOf: shuffleOf,
      xqnavText: xqnavText,
      xqnavMatches: xqnavMatches,
      findSettingSpec: findSettingSpec,
      normalizeSettingValue: normalizeSettingValue,
      validateModuleSpecs: validateModuleSpecs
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
  var HOST_ID = "wb-customizer-shadow-host";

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
  // 声明读取并校验配置，以及 documentElement / head 未就绪时的 10ms 轮询补做
  // （最多 3 秒）与 DOMContentLoaded 兜底。spec = { defaults, settings, hostOk(), apply(m) }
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
    var tries = 0;
    var timer = setInterval(function () {
      tries++;
      if (apply() || tries > 300) clearInterval(timer);
    }, 10);
    var onReady = function () {
      clearInterval(timer);
      apply();
    };
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", onReady, { once: true });
    }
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
  function wbPageIsDark() {
    try {
      var nodes = [document.body, document.documentElement];
      for (var i = 0; i < nodes.length; i++) {
        if (!nodes[i]) continue;
        var c = wbParseRgb(getComputedStyle(nodes[i]).backgroundColor);
        if (!c || c.a < 0.2) continue;
        var lum = (0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b) / 255;
        return lum < 0.5;
      }
      if (window.matchMedia) return window.matchMedia("(prefers-color-scheme: dark)").matches;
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

      "#wb-ball{position:fixed;width:44px;height:44px;border-radius:50%;background:var(--wb-ball-bg);",
      "box-shadow:var(--wb-ball-shadow);cursor:pointer;user-select:none;-webkit-user-select:none;",
      "touch-action:none;opacity:0;transform:translateY(14px) scale(.9);pointer-events:none;",
      "transition:opacity .25s ease,transform .25s ease;}",
      "#wb-ball.visible{opacity:.88;transform:translateY(0) scale(1);pointer-events:auto;}",
      "#wb-ball.visible:hover{opacity:1;transform:scale(1.06);}",
      "#wb-ball.dragging{transition:none;opacity:1;transform:scale(1.08);cursor:grabbing;}",
      "#wb-ball:focus-visible{outline:2px solid var(--wb-focus);outline-offset:2px;}",
      "#wb-ball svg{position:absolute;inset:0;width:100%;height:100%;}",
      "#wb-ball .ring-track{fill:none;stroke:var(--wb-ring-track);stroke-width:3;}",
      "#wb-ball .ring-bar{fill:none;stroke:var(--wb-accent);stroke-width:3;stroke-linecap:round;}",
      "#wb-ball .arrow{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;",
      "font-size:19px;font-weight:700;color:var(--wb-accent);line-height:1;padding-bottom:1px;}",
      "#wb-ball .gear{position:absolute;right:-3px;bottom:-3px;width:17px;height:17px;border-radius:50%;",
      "background:var(--wb-accent);color:#fff;font-size:10px;line-height:17px;text-align:center;",
      "opacity:0;transition:opacity .2s ease;pointer-events:auto;}",
      "#wb-ball.visible:hover .gear{opacity:1;}",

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
      ".wb-field{display:flex;align-items:center;justify-content:space-between;gap:12px;}",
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
      "@media (prefers-reduced-motion:reduce){#wb-ball,#wb-ball.visible,#wb-ball.visible:hover,#wb-ball.dragging,.wb-switch i,.wb-switch i::after,.wb-btn,.wb-toast{transition:none;}#wb-ball.visible,#wb-ball.visible:hover,#wb-ball.dragging{transform:none;}}"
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

  function buildStyles(root) {
    var style = document.createElement("style");
    style.id = WB_SHADOW_STYLE_ID;
    style.textContent = wbShadowCss();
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
   * 七、模块：回到顶部悬浮球（配置命名空间 modules.backToTop）
   * ========================================================== */
  function buildBall(root) {
    ball = el("div");
    ball.id = "wb-ball";
    ball.innerHTML =
      '<svg viewBox="0 0 44 44" aria-hidden="true">' +
      '<circle class="ring-track" cx="22" cy="22" r="' + RING_RADIUS + '"></circle>' +
      '<circle class="ring-bar" cx="22" cy="22" r="' + RING_RADIUS + '" transform="rotate(-90 22 22)"></circle>' +
      "</svg>" +
      '<div class="arrow">↑</div>' +
      '<div class="gear" title="设置（或右键悬浮球）">⚙</div>';
    ball.setAttribute("role", "button");
    ball.setAttribute("aria-label", "回到顶部；右键或点击齿轮打开设置");
    ball.setAttribute("aria-hidden", "true");
    ball.tabIndex = -1;
    ringBar = ball.querySelector(".ring-bar");
    ringBar.style.strokeDasharray = String(RING_LEN);
    ringBar.style.strokeDashoffset = String(RING_LEN);
    root.appendChild(ball);

    var gear = ball.querySelector(".gear");
    gear.addEventListener("pointerdown", function (e) { e.stopPropagation(); });
    gear.addEventListener("click", function (e) { e.stopPropagation(); openPanel(); });
    ball.addEventListener("keydown", function (e) {
      if (e.key !== "Enter" && e.key !== " ") return;
      e.preventDefault();
      scrollToTop();
    });
    makeDraggable(ball, scrollToTop, function (left, top) {
      config.modules.backToTop.btnPos = { left: left, top: top };
      if (!saveConfig()) toast("位置未能写入存储，刷新后可能恢复默认");
    });
  }

  function scrollToTop() {
    // 已经在顶部时不做任何事，避免误触时白跑一次平滑滚动（也会打断用户正在进行的滚动）
    if ((window.pageYOffset || document.documentElement.scrollTop || 0) < 2) return;
    guardSelfAt = Date.now(); // 告知「防页面自动跳顶」这是主动回顶，别还原
    try {
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (e) {
      window.scrollTo(0, 0);
    }
  }

  function applyBallPos() {
    if (!ball) return;
    // 旧版 / 损坏的 btnPos（缺字段、非数字）回退默认位置，避免 NaNpx 让悬浮球定位失效
    var pos = sanitizeBallPos(config.modules.backToTop.btnPos) ||
      { left: window.innerWidth - BALL_SIZE - 36, top: Math.round(window.innerHeight * 0.72) };
    ball.style.left = clamp(pos.left, 4, Math.max(4, window.innerWidth - BALL_SIZE - 4)) + "px";
    ball.style.top = clamp(pos.top, 4, Math.max(4, window.innerHeight - BALL_SIZE - 4)) + "px";
  }

  var rafPending = false;
  function ballOnScroll() {
    if (rafPending) return;
    rafPending = true;
    requestAnimationFrame(function () {
      rafPending = false;
      updateBallState();
    });
  }

  function updateBallState() {
    if (!ball || !ringBar) return;
    var doc = document.documentElement;
    var y = window.pageYOffset || doc.scrollTop || 0;
    var max = Math.max(1, doc.scrollHeight - window.innerHeight);
    var p = clamp(y / max, 0, 1);
    ringBar.style.strokeDashoffset = String(RING_LEN * (1 - p));
    var m = (config && config.modules && config.modules.backToTop) || {};
    // 用显式数值判断而不是 `|| 200`：阈值 0（始终显示）是合法配置，不能被当成空值
    var th = (typeof m.showThreshold === "number" && isFinite(m.showThreshold)) ? m.showThreshold : 200;
    var visible = isModuleEnabledHere("backToTop") && y > th;
    ball.classList.toggle("visible", visible);
    ball.tabIndex = visible ? 0 : -1;
    ball.setAttribute("aria-hidden", visible ? "false" : "true");
  }

  // 模块动作：面板只按声明渲染按钮，重置逻辑留在本模块内（面板不感知具体模块）
  function resetBallPos() {
    config.modules.backToTop.btnPos = null;
    var persisted = saveConfig();
    applyBallPos();
    updateBallState();
    toast(persisted ? "已重置悬浮球位置" : "已重置悬浮球位置，但写入存储失败");
  }

  // 激活：按当前滚动位置显示并同步进度环；停用/拉黑时隐藏悬浮球并停止派发滚动钩子
  function activateBackToTop() {
    applyBallPos();
    updateBallState();
    return function () {
      if (ball) {
        ball.classList.remove("visible");
        ball.tabIndex = -1;
        ball.setAttribute("aria-hidden", "true");
      }
    };
  }

  defineModule({
    id: "backToTop",
    label: "回到顶部悬浮球",
    icon: "⬆️",
    defaults: { showThreshold: 200, btnPos: null },
    // 悬浮球位置：只保留合法坐标，旧配置里的缺失 / 损坏值回退默认位置
    migrate: function (m) {
      if (Object.prototype.hasOwnProperty.call(m, "btnPos")) m.btnPos = sanitizeBallPos(m.btnPos);
      return m;
    },
    mount: function (root) { buildBall(root); applyBallPos(); },
    activate: activateBackToTop,
    refresh: function () { applyBallPos(); updateBallState(); },
    onScroll: function () { ballOnScroll(); },
    onResize: function () { applyBallPos(); },
    actions: [
      { id: "resetPos", label: "重置悬浮球位置", run: resetBallPos }
    ]
  });

  WB_MENU_ITEMS.push({
    label: "↑️ 回到顶部",
    run: function () { scrollToTop(); }
  });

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
  function hookVideoEnded(flag, handler, capture) {
    var v = document.querySelector("video");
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
    biliDispatch("tick");
  }, BILI_TICK_GAP_MS);

  function scheduleBiliTick() {
    biliTickThrottled();
  }

  // 只看会改变布局的元素增删：脚本 / 样式标签与纯文本改动不触发补挂
  function biliMutationRelevant(records) {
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

  // 从侧栏「视频选集」DOM 读取
  // 策略一：B站选集条目元素（.video-pod__item，data-key = bvid）
  // 策略二：合集容器内的链接元素（兼容旧版 DOM）
  function scanDomEpisodes(out) {
    var pod = findBiliPod();
    if (!pod) return;
    var items = pod.querySelectorAll(".video-pod__item, .video-section-list-item");
    var seen = 0;
    for (var i = 0; i < items.length; i++) {
      var elm = items[i];
      var id = elm.getAttribute("data-key") || elm.getAttribute("data-bvid");
      if (!id) continue;
      id = videoIdFromPath("/video/" + id) || String(id).split("?")[0];
      var p = null;
      var a = elm.querySelector ? elm.querySelector('a[href*="/video/"]') : null;
      if (a) {
        try { p = normalizeP(new URLSearchParams(a.search).get("p")); } catch (e) { /* ignore */ }
      }
      var key = videoKey("/video/" + id, p);
      seen++;
      if (out[key]) continue; // 已收集过：跳过昂贵的 textContent 子树读取
      var title = (elm.textContent || "").replace(/\s+/g, " ").trim().slice(0, 50);
      addEpisode(out, id, p, title);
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
      var atitle = (anchors[j].textContent || "").replace(/\s+/g, " ").trim().slice(0, 50);
      addEpisode(out, aid, ap, atitle);
    }
  }

  // 从页面数据读取合集/分P（DOM 失效时的兜底数据源）
  function scanInitialStateEpisodes(out) {
    var st = null;
    try { st = unsafeWindow.__INITIAL_STATE__; } catch (e) { return; }
    var vd = st && st.videoData;
    if (!vd) return;
    // UGC 合集（space.bilibili.com/.../lists/xxx?type=season 对应的结构）
    var season = vd.ugc_season;
    if (season && season.sections) {
      season.sections.forEach(function (sec) {
        (sec.episodes || []).forEach(function (ep) {
          if (!ep || !ep.bvid) return;
          addEpisode(out, ep.bvid, null, ep.title || ep.long_title || "");
        });
      });
    }
    // 分P
    (vd.pages || []).forEach(function (pg) {
      if (!pg) return;
      addEpisode(out, vd.bvid, pg.page > 1 ? String(pg.page) : null, pg.part || ("P" + pg.page));
    });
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

  // 获取侧栏选集条目元素（新版 B 站为 .video-pod__item，data-key = bvid）
  function getPodItems() {
    var pod = findBiliPod();
    if (!pod) return [];
    var els = pod.querySelectorAll(".video-pod__item, .video-section-list-item");
    var out = [];
    for (var i = 0; i < els.length; i++) {
      var elm = els[i];
      if (elm.id === "wb-shuffle-btn") continue;
      var id = elm.getAttribute("data-key") || elm.getAttribute("data-bvid") || null;
      var p = null;
      if (id) {
        id = videoIdFromPath("/video/" + id) || String(id).split("?")[0];
      } else {
        var a = elm.matches && elm.matches('a[href*="/video/"]') ? elm : elm.querySelector('a[href*="/video/"]');
        if (!a) continue;
        id = videoIdFromPath((a.getAttribute("href") || "").split("?")[0]);
        if (!id) continue;
        try { p = normalizeP(new URLSearchParams(a.search).get("p")); } catch (e) { /* ignore */ }
      }
      out.push({ el: elm, id: id, p: p, key: videoKey("/video/" + id, p) });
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

    if (!fullReload && !ep.p) {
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
        if (items[i].key === ep.key || items[i].id === ep.id) { target = items[i].el; break; }
      }
      if (!target) return false;
      var a = target.matches && target.matches('a[href]') ? target : target.querySelector('a[href]');
      (a || target).click();
      return true;
    } catch (e) { return false; }
  }

  function currentOrderIndex() {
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
    try {
      var st = JSON.parse(sessionStorage.getItem(BILI_LIST_STATE_KEY) || "null");
      if (!(st && st.active && Array.isArray(st.order) && st.order.length)) return null;
      if (mid && st.mid !== mid) return null;
      return st;
    } catch (e) { return null; }
  }

  function saveListState(st) {
    try { sessionStorage.setItem(BILI_LIST_STATE_KEY, JSON.stringify(st)); } catch (e) { /* 配额/隐私模式 */ }
  }

  function clearListState() {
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
   * 本模块只隐藏 UP 主信息之后的部分，并把 UP 主信息（right-container）
   * 绝对定位到首行右侧，使顶部「标题 + UP 主」与下方视频区同宽；
   * 视频主列（left-container）默认按视口 77% 居中铺开（窄屏回落到 560px），
   * 播放器（#playerWrap / #bilibili-player）按原 668×422 比例等比放大。
   * 纯 CSS 按 .video-container-v1 的稳定类名结构生效；样式在
   * document-start 预注入，首屏即按最终布局渲染。
   * autoScroll（默认开）在每次进入 /video/（首屏与站内换集）时把视频区滚到
   * 视口顶部，让标题行滚出视口；用户已经向下滚过视频区时不再拽回顶部。
   * ========================================================== */
  var BILI_WIDE_STYLE_ID = "wb-bili-wide-style";
  // 右侧栏 UP 主面板宽度与贴边间距：标题行按两者之和留白，才能与视频区同宽
  var BILI_WIDE_UP_WIDTH = 350;
  var BILI_WIDE_UP_GAP = 10;
  var BILI_WIDE_TITLE_PAD = BILI_WIDE_UP_WIDTH + 2 * BILI_WIDE_UP_GAP;
  // 默认主列宽度：视口 77%；窄屏不低于 560px，再由 max-width 兜住不横向溢出
  var BILI_WIDE_DEFAULT_WIDTH = "clamp(560px,77vw,100%)";
  var BILI_WIDE_ASPECT = "668/422";
  var BILI_WIDE_DEFAULTS = { videoWidth: 0, autoScroll: true };
  var BILI_WIDE_SETTINGS = [
    { key: "videoWidth", label: "视频宽度 (px，0=自适应)：", min: 0, max: 2000, step: 10,
      hint: "0 = 视口 77% 居中" },
    { key: "autoScroll", label: "进入视频页自动滚动到视频区", type: "boolean" }
  ];

  function isBiliWideHost() {
    return location.hostname === "www.bilibili.com";
  }

  function isBiliWidePath() {
    return location.pathname.indexOf("/video/") === 0;
  }

  function biliWideCss(m) {
    var rules = [
      // 隐藏 UP 主信息面板之后的右侧栏内容（弹幕列表 / 视频选集 / 推荐）
      ".video-container-v1 .right-container .right-container-inner > :not(.up-panel-container){display:none!important;}",
      ".video-container-v1 .right-container .right-container-inner{padding-bottom:0!important;position:static!important;}",
      // UP 主信息脱离右侧栏叠到首行右侧：顶部「标题 + UP 主」和下方视频区同宽
      ".video-container-v1{position:relative!important;}",
      ".video-container-v1 .right-container{position:absolute!important;top:0!important;right:" +
        BILI_WIDE_UP_GAP + "px!important;width:" + BILI_WIDE_UP_WIDTH +
        "px!important;margin-left:0!important;}",
      ".video-container-v1 #viewbox_report{padding-right:" + BILI_WIDE_TITLE_PAD + "px!important;}",
      // 播放器高度随宽度等比缩放（原 668×422 含 46px 控制栏）
      ".video-container-v1 #playerWrap{height:auto!important;}",
      ".video-container-v1 #bilibili-player{width:100%!important;height:auto!important;aspect-ratio:" +
        BILI_WIDE_ASPECT + ";}"
    ];
    var w = parseFloat(m.videoWidth);
    if (w > 0) {
      rules.push(".video-container-v1{width:" + w +
        "px!important;margin-left:auto!important;margin-right:auto!important;max-width:100%!important;}");
      rules.push(".video-container-v1 .left-container{width:100%!important;flex:none!important;min-width:0!important;}");
    } else {
      rules.push(".video-container-v1{width:" + BILI_WIDE_DEFAULT_WIDTH +
        "!important;max-width:100%!important;box-sizing:border-box!important;" +
        "margin-left:auto!important;margin-right:auto!important;}");
      rules.push(".video-container-v1 .left-container{width:auto!important;flex:1 1 0!important;min-width:0!important;}");
    }
    return rules.join("\n");
  }

  function removeBiliWideCss() {
    removePageStyle(BILI_WIDE_STYLE_ID);
  }

  function applyBiliWide() {
    // 只在视频页注入：首页 / 搜索等页面没有 .video-container-v1，注入没有意义
    if (!isBiliWideHost() || !isBiliWidePath()) {
      removeBiliWideCss();
      return;
    }
    var m = (config && config.modules.biliWide) || BILI_WIDE_DEFAULTS;
    setPageStyle(BILI_WIDE_STYLE_ID, biliWideCss(m));
  }

  function biliWideAutoScrollOn() {
    var m = config && config.modules && config.modules.biliWide;
    return !(m && m.autoScroll === false);
  }

  // 进页默认效果：滚动到视频区顶部，让标题行滚出视口，配合加宽的主列一屏看全视频
  function biliWideScrollToPlayer() {
    if (!isBiliWidePath()) return true;
    var wrap = document.querySelector(".video-container-v1 #playerWrap");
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

  // 补试用一次性的 setTimeout 链：滚动是进页后几帧内的一次性动作，
  // 放进共享调度器会长期占着一个任务（即使早已完成），用完必须能彻底停掉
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

  // 每次进入 /video/（首屏或站内换集）滚动一次；播放器还没渲染时按 200ms 补试
  function kickBiliWideScroll() {
    if (biliWideRetryTimer !== null) return; // 已有一轮补试在等，不重复排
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

  function activateBiliWide() {
    if (!isBiliWideHost()) return null;
    applyBiliWide();
    // 站内换集不刷新页面：路由变化后重新判定路径并滚动到视频区
    var offRoutes = wbWatchRoutes(function () {
      applyBiliWide();
      kickBiliWideScroll();
    });
    kickBiliWideScroll();
    return function () {
      offRoutes();
      stopBiliWideScroll();
      removeBiliWideCss();
    };
  }

  defineModule({
    id: "biliWide",
    label: "B站视频页优化（隐藏右侧栏 / 扩宽视频）",
    icon: "📺",
    hosts: ["www.bilibili.com"],
    defaults: BILI_WIDE_DEFAULTS,
    settings: BILI_WIDE_SETTINGS,
    activate: activateBiliWide,
    refresh: function () {
      applyBiliWide();
      kickBiliWideScroll();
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
   * 雪球优化分片共享选择器（xueqiu-wide.js / xueqiu-nav.js 共用）
   * ----------------------------------------------------------
   * 两个模块从雪球同一份页面布局 / 内容区域取景：侧栏隐藏、几何扫描与 DOM
   * 变更过滤使用同一组忽略区域。抽到独立分片存放，聚合版与雪球专版都必须在
   * 两个模块之前拼接，不再依赖 xueqiu-wide.js 与 xueqiu-nav.js 的声明顺序。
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

  function xqEnsureScope() {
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
    var shells = document.querySelectorAll('[class*="user__container"]');
    for (var i = 0; i < shells.length; i++) {
      var el = shells[i];
      if (el.hasAttribute("data-wb-xq-home")) continue;
      if (el.querySelector('[class*="user__col--middle"],[class*="user__col--lf"],' +
          '[class*="home__col--rt"],[class*="user__col--right"]')) {
        el.setAttribute("data-wb-xq-home", "1");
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
  // 被我们拉宽的两类主栏：几何兜底标记的、以及用户主页按类名放开的
  var XQ_MAIN_SEL = '[data-wb-xq-main],' +
    '[data-wb-xq-scope][class*="profiles__main__container"] > div:not([class*="profiles__side"]),' +
    '[data-wb-xq-scope] [class*="stock__main"]';

  function updateXqDynCss() {
    if (!document.head) return;
    var m = (config && config.modules.xueqiuWide) || {};
    var w = parseFloat(m.middleWidth);
    var cap = parseFloat(m.maxWidth);
    if (isNaN(cap)) cap = XQ_MAX_WIDTH_DEFAULT;
    var sel = '[data-wb-xq-scope] [class*="user__col--middle"]';
    var mid = (w > XQ_MIDDLE_MIN)
      ? sel + '{width:' + w + 'px!important;max-width:none!important;flex:0 0 auto!important;float:none!important;}'
      : sel + '{width:auto!important;max-width:none!important;flex:1 1 auto!important;float:none!important;}';
    // cap <= 0 视为不限制（拉满），保留原行为
    var capCss = (cap > XQ_CAP_MIN)
      ? XQ_MAIN_SEL + '{max-width:' + cap + 'px!important;' +
        'margin-left:auto!important;margin-right:auto!important;}'
      : XQ_MAIN_SEL + '{max-width:none!important;}';
    var css = mid + "\n" + capCss;
    if (xqDynStyle && xqDynStyle.__wbCss === css && document.head.contains(xqDynStyle)) return;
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
    if (now - xqCheckAt >= 1000) {
      xqCheckAt = now;
      // 复检放在这里而不是「精确选择器命中就提前 return」之后：
      // 否则 SPA 从启发式页面切到带精确类名的页面时，旧标记永远不会被复检
      xqGeo.revalidate(xqDisplayDirty);
      xqDisplayDirty = false;
    }
    // 精确选择器命中时仍然继续跑几何兜底：雪球改版换类名（匿名首页是
    // home__col--*、登录版是 user__col--*）时精确规则会静默失效，兜底是
    // 唯一的保险。扫描已按布局层剪枝，一轮只有个位数次布局读取。
    // 需要启发式扫描的页面按上一轮是否命中降到 2s / 4s
    if (now - xqScanAt < (xqScanHit ? 2000 : 4000)) return;
    xqScanAt = now;
    xqScanHit = xqGeo.scan();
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
    guardLastHref = location.href;
    guardLastY = window.pageYOffset || document.documentElement.scrollTop || 0;
    guardLastH = document.documentElement.scrollHeight || 0;
    cancelGuardRestore();
    document.addEventListener("click", guardMarkUserAct, true);
    document.addEventListener("keydown", guardMarkUserAct, true);
    // 左侧导航精简属于同一模块能力，随模块一起注册周期任务 / 变更订阅
    var offNav = activateXqNav();
    var offResize = observeLayoutResize(function () {
      xqDisplayDirty = true;
      scheduleXqWide();
    });
    var offTask = everyTask(function () {
      if (!document.getElementById(HOST_ID)) return;
      wbSafeRun("xueqiuWide", applyXqWide);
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
      document.removeEventListener("keydown", guardMarkUserAct, true);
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
   *   1) 一次滚动里位置下坠超过跳顶阈值（默认 1200px）且落到顶部 60px 内；
   *   2) 文档高度同时塌陷了「下坠距离的一半」以上——这是区分「站点重渲染」
   *      与「用户把滚动条拖到顶部 / 惯性回弹」的唯一可靠信号：后者位置同样
   *      一次归零，但文档高度不变，不该被抢回来；
   *   3) 不是我们自己（悬浮球/菜单）发起的回顶（guardSelfAt）；
   *   4) 最近静默时间（默认 800ms）内用户没点过任何东西（排除站点自带的回顶按钮）；
   *   5) 地址没变（排除跳转与 SPA 路由切换）；
   *   6) 页面可见。
   * 还原最多重试约 1.2s：站点重渲染期间文档高度可能暂时为 0，一次性
   * scrollTo 会被夹住，必须等内容恢复后再补位。
   * ========================================================== */
  var guardLastY = 0;       // 上一次已知滚动位置
  var guardLastH = 0;       // 上一次已知文档高度（判定是否真的塌陷）
  var guardLastActAt = 0;   // 最近一次用户主动交互（点击 / 按键）时间
  var guardLastHref = "";   // 最近一次已知地址
  var guardBusy = false;    // 正在还原，期间不处理自身产生的滚动
  var guardTripped = 0;     // 命中次数（仅用于首次提示）
  var guardRestoreTimer = null;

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
      }, 200);
    })();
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
    var h = document.documentElement.scrollHeight || 0;
    if (guardBusy) { guardLastY = y; guardLastH = h; return; }
    var prevY = guardLastY, prevH = guardLastH;
    guardLastY = y; guardLastH = h;
    if (location.href !== guardLastHref) { guardLastHref = location.href; return; }
    var dropY = prevY - y;
    if (dropY < minJump || y > 60) return;                  // 不是「一大截直接归零」
    // 文档高度没跟着塌陷 → 是用户把滚动条拖回顶部或惯性回弹，不能抢
    if (prevH - h < Math.max(600, dropY * 0.5)) return;
    if (Date.now() - guardSelfAt < 2000) return;            // 我们自己的回顶
    if (Date.now() - guardLastActAt < quietMs) return;      // 用户刚点过/按过键（多为站内回顶按钮、Home 键）
    guardTripped++;
    wbDebug("xueqiuWide", "阻止页面自动跳顶", { fromY: prevY, heightDrop: prevH - h });
    guardRestore(prevY);
    if (guardTripped === 1) toast("已阻止页面自动跳回顶部");
  }

  // 点击与按键视为「用户主动操作」：站内自带回顶按钮、Home / Ctrl+Home
  // 都会让位置一次性归零，这些都不该被还原（监听随模块激活挂上、停用撤下）
  function guardMarkUserAct() {
    guardLastActAt = Date.now();
  }

  defineModule({
    id: "xueqiuWide",
    label: "雪球优化（隐藏右侧栏 / 精简左侧导航 / 防跳顶）",
    icon: "📈",
    hosts: ["xueqiu.com"],
    // middleWidth：登录版首页中间栏宽度，0 = 自动拉满
    // maxWidth：拉宽后正文的版心宽度，0 = 不限制（拉满容器）
    // jumpGuard / minJump / quietMs：防页面自动跳顶开关与判定阈值（默认 1200px / 800ms）
    // hideSideNav：精简左侧导航（原独立 xueqiuNav 模块并入后的开关）
    defaults: { middleWidth: 0, maxWidth: 1000, jumpGuard: true, minJump: 1200, quietMs: 800, hideSideNav: true },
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
      applyXqWide();
      refreshXqNav();
      guardLastHref = location.href;
      guardLastY = window.pageYOffset || document.documentElement.scrollTop || 0;
      guardLastH = document.documentElement.scrollHeight || 0;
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
      { key: "middleWidth", label: "中间栏宽度 (px，0=拉满，≥300 生效)：", min: 0, max: 1600, step: 10 },
      { key: "maxWidth", label: "正文最大宽度 (px，0=不限，≥400 生效)：", min: 0, max: 2400, step: 50 },
      { key: "jumpGuard", label: "防页面自动跳顶", type: "boolean" },
      { key: "minJump", label: "跳顶判定下坠阈值 (px)：", min: 400, max: 8000, step: 100 },
      { key: "quietMs", label: "点击 / 按键后静默 (ms)：", min: 0, max: 3000, step: 100 },
      { key: "hideSideNav", label: "精简左侧导航（隐藏行情 / 基金 / 私募 / 我的资产 / 创作者中心）", type: "boolean" }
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

  // 要摘掉的入口
  var XQNAV_HIDE = ["行情", "基金", "私募", "我的资产", "创作者中心"];
  // 只在个人导航里出现的标签，仅用于定位导航列本身（不做隐藏）
  var XQNAV_ANCHOR = ["我的消息", "我的资产", "创作者中心"];

  var XQNAV_ROW_H = 64;       // 单个入口行的高度上限，超过就是整块容器而不是行
  var XQNAV_TAIL = 12;        // 行文字允许比标签多出的字数（未读数、金额等）
  var XQNAV_COL_MAX_W = 360;  // 导航列宽度上限
  var XQNAV_COL_MIN_W = 60;
  var XQNAV_COL_MIN_H = 120;  // 竖向列表才够高，太矮的多半是弹层里的零散链接
  var XQNAV_UP = 6;           // 命中文本后向上收集祖先的层数上限
  var XQNAV_TEXT_MAX = 32;    // 超过这个长度不可能是导航入口文字，直接跳过
  var XQNAV_MAX_TEXT_NODES = 20000; // 单次扫描的文本节点上限，防异常长页面拖死

  var xqnavBox = null;      // 最近一次确认的导航列（站点重渲染会换节点，用 isConnected 判活）
  var xqnavFrame = wbRafThrottle(function () {
    wbSafeRun("xueqiuWide", function () { xqnavApply(true); });
  });
  var xqnavDebounced = wbDebounce(function () {
    xqnavFrame();
  }, 400);
  var xqnavFindMiss = 0;    // 连续没找到导航列的次数（用于退避）
  var xqnavNextFindAt = 0;  // 下一次允许整页查找的时间点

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

  // 找导航列：锚点标签的最近公共祖先 + 几何校验
  function xqnavFindBox() {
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
    if (box === document.body || box === document.documentElement) return null;
    var r = box.getBoundingClientRect();
    if (r.width < XQNAV_COL_MIN_W || r.width > XQNAV_COL_MAX_W || r.height < XQNAV_COL_MIN_H) return null;
    return box;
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
  // 模块关闭、黑名单生效或面板关闭「精简左侧导航」时都不打标
  function xqnavWanted() {
    if (!isModuleEnabledHere("xueqiuWide")) return false;
    var m = (config && config.modules && config.modules.xueqiuWide) || {};
    return m.hideSideNav !== false;
  }

  function xqnavApply(urgent) {
    if (!hostIs("xueqiu.com") || !document.body || document.hidden) return;
    if (!xqnavWanted()) {
      xqnavRestore();
      return;
    }
    xqnavEnsureCss();
    if (!xqnavBox || !xqnavBox.isConnected) {
      var now = Date.now();
      if (now < xqnavNextFindAt) return; // 退避窗口内不整页扫
      xqnavBox = xqnavFindBox();
      if (!xqnavBox) {
        xqnavFindMiss = Math.min(xqnavFindMiss + 1, 4);
        xqnavNextFindAt = now + (urgent
          ? 1000                                                // 有信号：最多 1s 后再试
          : Math.min(15000, 3000 * Math.pow(2, xqnavFindMiss - 1)));
        wbDebug("xueqiuWide", "未找到导航列", { miss: xqnavFindMiss, retryInMs: xqnavNextFindAt - now });
        return;
      }
      wbDebug("xueqiuWide", "定位到导航列");
      xqnavFindMiss = 0;
      xqnavNextFindAt = 0;
    }
    // 一次 TreeWalker 同时收集全部隐藏标签，避免每个标签各遍历整棵导航子树
    var hits = xqnavScanText(xqnavBox, XQNAV_HIDE);
    for (var i = 0; i < XQNAV_HIDE.length; i++) {
      var label = XQNAV_HIDE[i];
      var leaves = xqnavLeavesFrom(hits[label]);
      for (var j = 0; j < leaves.length; j++) {
        var row = xqnavRow(leaves[j], xqnavBox, label);
        if (row && row.getAttribute("data-wb-xqnav") !== "1") {
          row.setAttribute("data-wb-xqnav", "1");
        }
      }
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
  }

  function xqnavCancelSchedule() {
    xqnavDebounced.cancel();
    xqnavFrame.cancel();
  }

  function xqnavSchedule() {
    xqnavDebounced();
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
    // 换页后导航常在路由切换的几百毫秒后才渲染出来，周期任务兜住这种「没有
    // 明显 DOM 变动信号」的补渲染
    var offTask = everyTask(function () {
      if (!document.getElementById(HOST_ID)) return;
      wbSafeRun("xueqiuWide", function () { xqnavApply(); });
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
    xqnavApply(true);
  }
  /* ==========================================================
   * 十四、模块：X（推特）隐藏右侧栏（配置命名空间 modules.xSidebarHide）
   * ----------------------------------------------------------
   * X 桌面版是三栏布局：左侧导航、中间主栏、右侧栏（搜索框 / 订阅
   * Premium / 有什么新鲜事 / 推荐关注等）。旧版 DOM 主栏 / 右侧栏为
   * [data-testid="primaryColumn"] / [data-testid="sidebarColumn"]；新版
   * Tailwind 重写后的页面移除了 data-testid，主栏改为 <main>，右侧栏
   * 是主栏后面的同级 <aside>。两条规则同时覆盖新旧结构，纯 CSS 一次
   * 注入驱动，无需定时扫描与几何识别（零运行时开销）。
   * 左侧导航可隐藏 Chat / Calls / Grok 三个入口（按链接路径匹配，不依赖
   * 界面语言与哈希类名），并可复用 X 原生折叠态（--x-sidebar-open:0）把
   * 导航收成 72px 图标窄栏（保留原生悬停提示与无障碍标签）。
   * 面板可把主栏宽度改为固定像素（默认 720，0 = 保持 X 默认）：新版
   * 布局同时覆写 --x-main-column-width，把外框 max-width 收成「导航宽 +
   * 主栏宽」使窄栏与时间线整体居中，两侧不再留下大片空白。
   * 样式在 document-start 阶段即按早期配置预注入，首屏直接按最终布局渲染，
   * 不出现右侧栏闪现与侧栏收起动画；模块关闭或黑名单生效时移除样式表还原。
   * ========================================================== */
  var X_STYLE_ID = "wb-x-sidebar-style";
  var X_DEFAULTS = { mainWidth: 720, collapseSideNav: true, hideNavExtras: true };
  var X_SETTINGS = [
    { key: "mainWidth", label: "主栏宽度 (px，0=X 默认)：", min: 0, max: 1600, step: 10 },
    { key: "collapseSideNav", label: "折叠左侧导航为图标窄栏", type: "boolean" },
    { key: "hideNavExtras", label: "隐藏左侧导航 Chat / Calls / Grok", type: "boolean" }
  ];

  // x.com 与旧域名 twitter.com（含子域）
  function isXHost() {
    return hostIs("x.com") || hostIs("twitter.com");
  }

  function removeXSidebarCss() {
    removePageStyle(X_STYLE_ID);
  }

  function xSidebarCss(m) {
    var rules = ['[data-testid="sidebarColumn"],main + aside{display:none!important;}'];
    if (m.hideNavExtras !== false) {
      rules.push('a[href^="/i/chat"],a[href^="/i/calls"],a[href^="/i/grok"]{display:none!important;}');
    }
    var w = parseFloat(m.mainWidth);
    if (w > 0) {
      // 旧版 X 的列布局由 flex 定宽（flex-basis），只写 width 会被 flex 基准覆盖，
      // 故同时给出 flex 简写：可伸可缩 + 基准 = w，配 max-width 兜住上限。
      rules.push('[data-testid="primaryColumn"]{width:' + w + 'px!important;' +
        "max-width:" + w + "px!important;flex:1 1 " + w + 'px!important;}');
      // 新版 X 的 <main> 宽度与网格轨道都由外框上的 --x-main-column-width 驱动；
      // 先给出完整导航兜底，找不到折叠变量时也能按配置宽度居中
      rules.push('body > div:has(main + aside){--x-main-column-width:' + w +
        'px!important;max-width:calc(256px + ' + w + 'px)!important;}');
    }
    if (m.collapseSideNav !== false) {
      // 复用 X 原生侧栏折叠变量把导航收成 72px 图标窄栏；transition:none 避免
      // 样式晚于首帧生效时出现收起动画。外框 max-width 直接引用变量，0=默认宽度
      // （600px）时也能与窄栏一起居中
      rules.push('body > div:has(main + aside):has([class*="--x-sidebar-open:1"]){' +
        'max-width:calc(72px + var(--x-main-column-width, 600px))!important;}');
      rules.push('body > div:has(main + aside):has([class*="--x-sidebar-open:1"]) ' +
        '[class*="--x-sidebar-open:1"]{--x-sidebar-open:0!important;transition:none!important;}');
    }
    return rules.join("\n");
  }

  function applyXSidebarHide() {
    if (!isXHost()) return; // 其他站点零开销
    var m = (config && config.modules.xSidebarHide) || X_DEFAULTS;
    // setPageStyle 只在内容变化时写入，避免无意义回流
    setPageStyle(X_STYLE_ID, xSidebarCss(m));
  }

  defineModule({
    id: "xSidebarHide",
    label: "X（推特）隐藏右侧栏",
    icon: "🐦",
    hosts: ["x.com", "twitter.com"],
    defaults: X_DEFAULTS,
    // 旧版默认 0（X 原生 600px）一次性迁移到 720，升级后再手动设 0 保持不变
    migrate: function (m, ctx) {
      if (ctx && ctx.upgrading) {
        var w = parseFiniteNumber(m.mainWidth);
        if (w === null || w === 0) m.mainWidth = 720;
      }
      return m;
    },
    settings: X_SETTINGS,
    // 纯 CSS 应用：激活时注入，停用时由返回的清理函数撤下样式表
    activate: function () {
      if (!isXHost()) return null;
      applyXSidebarHide();
      return removeXSidebarCss;
    },
    refresh: function () { applyXSidebarHide(); }
  });

  /* ---------------- document-start 早期预注入 ---------------- */
  // 在首帧渲染前写入静态样式（隐藏侧栏 / 导航入口 / 折叠窄栏 / 主栏宽度），
  // 避免新版 X 出现「右侧栏闪现 → 消失、侧栏 256px → 72px 收起」的首屏抖动。
  // 早期配置读取与 defineModule 共用 X_DEFAULTS / X_SETTINGS 同一份元数据。
  bootEarlyPageStyle("xSidebarHide", {
    styleId: X_STYLE_ID,
    defaults: X_DEFAULTS,
    settings: X_SETTINGS,
    css: xSidebarCss,
    hostOk: isXHost
  });
  /* ==========================================================
   * 十五、模块：知乎优化（配置命名空间 modules.zhihuWide）
   * 隐藏右侧栏 + 自定义中间内容宽度（内嵌能力，无独立开关）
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
   * 新版收口左栏槽位与外壳占位，旧版用 visibility 保留原生占位；隐藏导航里的
   * 原生「创作」按钮保持可见并固定到右下角（替代看山悬浮按钮）。
   * 宽度设置写入动态样式：
   *   新版 UI 栏宽由 html CSS 变量驱动，直接覆写变量并同步主列 / 头部 / 主页；
   *   旧版 UI：0 = 自适应，>0（默认 850）= 固定宽度居中。
   * 问题页在 DOM 中存在两份头部：
   *   首屏可见的是 .QuestionPage 直接子级、直接包含 <h1> 的整块（约束到版心）；
   *   顶栏 header.LeanAppHeaderBar 内的 .PageHeader 是滚动吸顶副本（绝对定位
   *   容器原生从 Logo 右侧开始且宽度偏窄，按 --wb-zh-qhead-left 对齐回答主列）。
   *   路由标记 html[data-wb-zh-q="1"] 由路径、点击预置与页面世界 history 钩子维持。
   * 卡片式分隔：首页动态 / 问题页回答 / 个人主页动态 / 搜索卡片 / 热榜条目成为
   * 独立简约卡片（12px 圆角 + 1px 细边框 + 12px 间距，无阴影与悬停动效）。
   * 变更订阅按区域过滤：正文、卡片内部、评论区与弹窗刷新不触发防抖调度。
   * 模块关闭 / 非知乎域名时撤下样式表、标记与导航状态，页面还原原状。
   * ========================================================== */
  var ZH_STYLE_ID = "wb-zh-wide-style";
  var ZH_DYN_ID = "wb-zh-wide-dyn";
  var ZH_EARLY_ID = "wb-zh-wide-early";

  // 模块默认值与设置声明：defineModule 与 document-start 早期注入共用同一份元数据，
  // 避免早期配置解析各自维护默认值 / 类型 / 范围（如 contentWidth 0..2000）
  var ZH_WIDE_DEFAULTS = { contentWidth: 850, hideSideNav: true, cardStyle: true };
  var ZH_WIDE_SETTINGS = [
    { key: "contentWidth", label: "中间内容宽度 (px，0=自适应铺满)：", min: 0, max: 2000, step: 10 },
    { key: "hideSideNav", label: "隐藏左侧导航（创作按钮移到右下角）", type: "boolean" },
    { key: "cardStyle", label: "卡片式分隔回答 / 动态", type: "boolean" }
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
  // 命中数量与首个元素矩形，站点改版时一眼看出断在哪一项
  var ZH_STRUCTURE = [
    {
      key: "topbar",
      label: "新版顶栏",
      sel: "header.LeanAppHeaderBar",
      note: "新版 UI 应用栏（旧版为 header.AppHeader）"
    },
    {
      key: "topbarRow",
      label: "顶栏内容行",
      sel: "header.LeanAppHeaderBar > div",
      note: "自带滚动条补偿负外边距，宽度通常比 clientWidth 大（记入 --wb-zh-sbw）"
    },
    {
      key: "pageHeaderCopy",
      label: "顶栏 .PageHeader（吸顶头部副本）",
      sel: "header.LeanAppHeaderBar .PageHeader",
      note: "滚动吸顶用副本，首屏常被顶栏 overflow 裁剪，不是首屏可见头部"
    },
    {
      key: "pageHeaderWrap",
      label: "顶栏 PageHeader 定位容器",
      sel: "header.LeanAppHeaderBar > div > div:has(.PageHeader)",
      note: "原生从 Logo 右侧开始；脚本按回答主列左边界对齐并约束宽度"
    },
    {
      key: "visibleQuestionHeader",
      label: "首屏可见问题头部",
      sel: ".QuestionPage > div:has(> h1)",
      note: "QuestionPage 直接子级、直接包含 h1 的整块（标题 / 描述 / 操作栏）"
    },
    {
      key: "mainColumn",
      label: "回答主列",
      sel: ".Question-mainColumn",
      note: "按配置宽度 --wb-zh-w 居中"
    },
    {
      key: "leftRail",
      label: "左侧导航",
      sel: "aside:has(nav)",
      note: "默认隐藏；内含的原生创作按钮移固定到右下角"
    },
    {
      key: "hotList",
      label: "热榜主列",
      sel: ".HotList",
      note: "按配置宽度居中并套用卡片样式"
    },
    {
      key: "shell",
      label: "新版外壳标记",
      sel: "[data-wb-zh-shell='1']",
      note: "从左侧导航与主列共同祖先识别，左栏槽位零宽、主区占满"
    },
    {
      key: "createButton",
      label: "原生创作按钮",
      sel: "[data-wb-zh-create='1']",
      note: "隐藏左导航中保持可见并固定右下角"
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
  var zhDisplayDirty = true; // 窗口缩放 / 路由切换后需重新判定主栏 display
  var zhCreateEl = null;    // 隐藏左导航里的原生「创作」按钮（固定到右下角）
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
  var WB_CSS_ZHIHU_BASE = "/* ==========================================================\n * 知乎模块基础样式（构建时编译为 WB_CSS_ZHIHU_BASE）\n * 占位符 __ZH_xxx__ 由 zhihu-style.js 的 zhBaseCssText() 按结构契约表替换\n * ========================================================== */\n\n/* 新版问题页顶栏内的 .PageHeader（滚动吸顶副本）：绝对定位容器原生从 Logo\n * 右侧（x=83）开始、父级顶栏内容行比可视版心多出滚动条宽（负外边距补偿）；\n * 宽度设为 --wb-zh-w，左边界优先用实测 --wb-zh-qhead-left 对齐回答主列，\n * 尚未测量时按「(父宽 - 滚动条补偿 - 配置宽) / 2」兜底。\n * 注意 .PageHeader 也是用户主页等页面吸顶头部的通用容器类名：这里的宽度 /\n * 居中规则仅适用于问题页，否则会把个人主页顶栏插槽压窄成内容宽导致操作按钮换行 */\nhtml[data-wb-zh-q=\"1\"] header.LeanAppHeaderBar > div > div:has(.PageHeader){left:var(--wb-zh-qhead-left,calc((100% - var(--wb-zh-sbw,0px) - var(--wb-zh-w)) / 2))!important;right:auto!important;width:var(--wb-zh-w)!important;max-width:100%!important;min-width:0!important;box-sizing:border-box!important;transform:none!important;}\nhtml[data-wb-zh-q=\"1\"] header.LeanAppHeaderBar .PageHeader{left:0!important;right:0!important;width:auto!important;max-width:none!important;min-width:0!important;box-sizing:border-box!important;}\n/* 个人主页吸顶头部展开时（隐藏左导航后内容列会贴近左侧 Logo），与站点旧顶栏\n * 一致：隐藏站点 Logo，避免头像 / 头部背景与 Logo 重叠裁切 */\nheader.LeanAppHeaderBar > div:has(.PageHeader.is-shown .ProfileMain-header) > a[aria-label=\"知乎\"]{display:none!important;}\n/* 吸顶头部操作按钮不参与收缩，窄视口时让标签栏内部横向滚动，避免两个按钮被压成两行 */\nheader.LeanAppHeaderBar .PageHeader .ProfileMain-header .ProfileMain-contents{min-width:0!important;}\nheader.LeanAppHeaderBar .PageHeader .ProfileMain-header .ProfileMain-tabsWrapper{flex:0 1 656px!important;min-width:0!important;}\nheader.LeanAppHeaderBar .PageHeader .ProfileMain-header .ProfileMain-tabs{width:100%!important;max-width:656px!important;}\nheader.LeanAppHeaderBar .PageHeader .ProfileMain-header .ProfileMain-buttons{flex:0 0 auto!important;}\n/* 隐藏左侧导航后 --sidenav-width 归零，窄视口 / 内容接近视口宽时顶栏导航的 spacer 收成 0，\n * 「关注 / 热榜」等导航会顶到左侧 Logo 上；给顶栏内容行补足 Logo 右侧 8px 最小空隙，\n * 宽屏时此值为 0，不影响导航与正文列对齐 */\nhtml[data-wb-zh-new=\"1\"] header.LeanAppHeaderBar > div > div:first-of-type:not(:has(.PageHeader)){padding-left:max(0px,calc(72px - var(--sidenav-width) - var(--container-main-column-padding-x, 0px) - (100vw - 80px - var(--sidenav-width) - var(--container-width)) / 2))!important;}\n\n/* 精确类名隐藏右侧栏；几何兜底标记 [data-wb-zh-side] 同步隐藏 */\n__ZH_SIDE_SEL__{display:none!important;}\n[data-wb-zh-side]{display:none!important;}\n/* 兜底标记为原 display:block 的主栏改为 flow-root 重建 BFC */\n[data-wb-zh-main=\"block\"]{display:flow-root!important;}\n\n/* 左侧导航永久隐藏：旧版用 visibility 保留原生占位（--sidenav-width 参与版心计算），\n * 放开裁剪/层叠上下文便于内部创作按钮 fixed 到右下角 */\nhtml[data-wb-zh-nav=\"hide\"] aside:has(nav){visibility:hidden!important;pointer-events:none!important;overflow:visible!important;transform:none!important;filter:none!important;perspective:none!important;contain:none!important;will-change:auto!important;z-index:2147482000!important;}\nhtml[data-wb-zh-nav=\"hide\"] aside:has(nav) > div,\nhtml[data-wb-zh-nav=\"hide\"] aside:has(nav) nav{overflow:visible!important;transform:none!important;filter:none!important;perspective:none!important;contain:none!important;will-change:auto!important;}\n/* 新版 UI 左栏宽度由 --sidenav-width 参与布局，归零并收掉自身宽度（不依赖 data-wb-zh-new，预注入阶段即生效） */\nhtml[data-wb-zh-nav=\"hide\"]{--sidenav-width:0px!important;}\nhtml[data-wb-zh-nav=\"hide\"] aside:has(nav){width:0!important;min-width:0!important;max-width:0!important;flex:0 0 0!important;padding-left:0!important;padding-right:0!important;margin-left:0!important;margin-right:0!important;border-left:0!important;border-right:0!important;box-sizing:border-box!important;}\n\n/* 新版 UI 外壳（左侧导航 + 间隔 + 内容容器 + 右栏）：主内容区占满整行，左栏槽位零宽，其余占位项隐藏 */\nhtml[data-wb-zh-new=\"1\"] [data-wb-zh-shell=\"1\"]{display:flex!important;flex-direction:row!important;flex-wrap:nowrap!important;gap:0!important;column-gap:0!important;width:100%!important;min-width:0!important;max-width:100%!important;box-sizing:border-box!important;overflow-x:clip!important;}\nhtml[data-wb-zh-new=\"1\"] [data-wb-zh-shell=\"1\"] > [data-wb-zh-main-shell=\"1\"]{flex:1 1 100%!important;width:100%!important;min-width:0!important;max-width:100%!important;margin-left:0!important;margin-right:0!important;}\nhtml[data-wb-zh-new=\"1\"] [data-wb-zh-rail-slot=\"1\"]{flex:0 0 0!important;width:0!important;min-width:0!important;max-width:0!important;height:0!important;min-height:0!important;margin:0!important;padding:0!important;border:0!important;overflow:hidden!important;pointer-events:none!important;}\nhtml[data-wb-zh-new=\"1\"] [data-wb-zh-shell-extra=\"1\"]{display:none!important;}\n\n/* 左导航里的原生创作按钮：在 hidden 父级里重新可见，固定到右下角（原看山按钮位置） */\nhtml[data-wb-zh-nav=\"hide\"] aside:has(nav) [data-wb-zh-create=\"1\"]{visibility:visible!important;pointer-events:auto!important;position:fixed!important;right:24px!important;bottom:24px!important;left:auto!important;top:auto!important;margin:0!important;width:auto!important;min-width:0!important;max-width:none!important;height:auto!important;min-height:0!important;padding:10px 20px!important;border-radius:999px!important;box-sizing:border-box!important;z-index:2147483000!important;transform:none!important;opacity:1!important;box-shadow:0 6px 18px rgba(5,109,232,.32)!important;}\n/* 看山悬浮按钮隐藏，位置让给创作按钮（仅当已找到并标记原生创作按钮时才隐藏） */\nhtml[data-wb-zh-nav=\"hide\"]:has([data-wb-zh-create=\"1\"]) :is(__ZH_KANSHAN_SEL__){display:none!important;}\n\n/* 问题页内部仍按旧版心（约 694px）约束的子区块铺满所在容器 */\n__ZH_QUESTION_FILL_SEL__{width:100%!important;max-width:100%!important;min-width:0!important;box-sizing:border-box!important;float:none!important;margin-left:0!important;margin-right:0!important;}\n/* 热榜列表 / 条目铺满内容宽度（原 .HotList-list / .HotItem 为定宽） */\n.HotList-list,.HotList .HotItem{width:100%!important;max-width:100%!important;min-width:0!important;box-sizing:border-box!important;margin-left:0!important;margin-right:0!important;}\n\n/* 卡片式分隔：简约样式，每个回答 / 动态 / 热榜条目 / 搜索结果仅用圆角细边框与间距区分 */\nhtml[data-wb-zh-card=\"1\"] :is(.Topstory-mainColumn .TopstoryItem,.Question-mainColumn .List-item,.Question-mainColumn .AnswerCard,.QuestionPage .Card:has(.AnswerItem),[data-wb-zh-main] .List-item,[data-wb-zh-main] .AnswerCard,[data-wb-zh-main] .Card:has(.AnswerItem),.Profile-mainColumn .List-item,.ProfileMain .List-item,.SearchMain .SearchResult-Card,.HotList .HotItem,.HotList-list > section){border:1px solid rgba(128,128,128,.16)!important;border-radius:12px!important;margin-bottom:12px!important;padding:16px 18px!important;box-sizing:border-box!important;box-shadow:none!important;background-clip:padding-box!important;}\nhtml[data-wb-zh-card=\"1\"] .Topstory-mainColumn > .WriteArea{margin-bottom:12px!important;}\n";
  var WB_CSS_ZHIHU_WIDTH = "/* ==========================================================\n * 知乎模块动态宽度样式（构建时编译为 WB_CSS_ZHIHU_WIDTH）\n * 占位符：__ZH_W__ 宽度表达式、__ZH_MAIN_SEL__ 主栏选择器、\n * __ZH_CONTAINER_SEL__ 外层容器选择器，由 zhihu-style.js 替换\n * 宽度规则不区分新旧版 UI、也不依赖 data-wb-zh-new 标记：旧版 UI 不使用这些\n * CSS 变量，覆写无副作用；document-start 预注入与后续动态样式完全一致，\n * 避免热榜 → 问题页跳转时闪现原生布局\n * ========================================================== */\n\n/* 页面组件栏宽由 html 上的 CSS 变量驱动，直接覆写变量；\n * --container-main-column-padding-x 不在 :root 清零：顶栏内的问题头部用它\n * 作为原生左右内边距，清零会让头部内容贴到页面最左侧；回答区所在\n * main.App-main 后代在下方按路由标记单独清零，避免宽度多出 80px。\n * --container-width 是页面的整宽（主列 + 两侧内边距 + 右栏），新版 UI 的\n * 外壳与顶栏插槽 spacer 都按它计算；若只写成主列宽，会少掉两侧 padding，\n * 顶栏内容区（如个人主页吸顶头部）被挤窄导致操作按钮换行偏移 */\n:root{--wb-zh-w:__ZH_W__!important;--wb-zh-pad-x:var(--container-main-column-padding-x, 0px);--wb-zh-container-w:calc(var(--wb-zh-w) + 2 * var(--wb-zh-pad-x));--container-width:var(--wb-zh-container-w)!important;--container-main-column-width:var(--wb-zh-w)!important;--right-sidebar-width:0px!important;--container-gap:0px!important;}\n/* 新版 UI 外壳左右各留 SafePadding(40px)，主区外层再含两侧 padding-x；\n * 窄视口 / 自适应模式要把这部分从主列可用宽度里扣除，避免外壳横向溢出 */\nhtml[data-wb-zh-new=\"1\"]{--wb-zh-w:max(320px,min(__ZH_W__,calc(100vw - 80px - 2 * var(--container-main-column-padding-x, 0px))))!important;}\n\n/* 外层容器 / 页面网格统一成单列，避免右侧栏隐藏后网格轨道仍占一半宽度 */\n:is(__ZH_CONTAINER_SEL__,.QuestionPage > div:has(.Question-mainColumn),.Profile-main,.Search-container,.CollectionsDetailPage,.CollectionsDetailPage > div:has(.CollectionsDetailPage-mainColumn),div:has(> .HotList)){width:100%!important;max-width:none!important;min-width:0!important;box-sizing:border-box!important;grid-template-columns:minmax(0,1fr)!important;column-gap:0!important;justify-content:center!important;padding-left:0!important;padding-right:0!important;margin-left:auto!important;margin-right:auto!important;}\n\n/* 问题页外框固定为「配置宽度 + 两侧原生内边距」并居中，而不是铺满视口；\n * 否则「写回答」展开的编辑器门户会按视口通栏铺开、左侧贴边 */\n.QuestionPage{width:var(--wb-zh-container-w)!important;max-width:100%!important;min-width:0!important;box-sizing:border-box!important;grid-template-columns:minmax(0,1fr)!important;column-gap:0!important;justify-content:center!important;padding-left:0!important;padding-right:0!important;margin-left:auto!important;margin-right:auto!important;}\n\n/* 主栏按配置宽度居中；容器不够宽时允许收缩 */\n:is(__ZH_MAIN_SEL__,[data-wb-zh-main]){width:var(--wb-zh-w)!important;max-width:100%!important;min-width:0!important;box-sizing:border-box!important;flex:0 1 var(--wb-zh-w)!important;float:none!important;padding-left:0!important;padding-right:0!important;margin-left:auto!important;margin-right:auto!important;}\n\n/* 列表 / 卡片容器原先写死的 694px 等定宽铺满主列 */\n:is(.Profile-mainColumn,.ProfileMain,.Topstory-mainColumn,.SearchMain) :is(.List,.List-item,.Card,.TopstoryItem,.SearchResult-Card){width:100%!important;max-width:100%!important;min-width:0!important;box-sizing:border-box!important;margin-left:0!important;margin-right:0!important;}\n\n/* 问题页正文顶部可见的问题头部：位于 .QuestionPage 下、直接包含 h1 标题的整块\n * （顶栏内的 .PageHeader 是滚动吸顶副本，首屏被顶栏裁剪不可见）；约束到与\n * 回答主列相同的版心宽度并居中，使其左边界与回答列对齐 */\n.QuestionPage > div:has(> h1){width:var(--wb-zh-w)!important;max-width:100%!important;min-width:0!important;box-sizing:border-box!important;margin-left:auto!important;margin-right:auto!important;}\n\n/* 「写回答」编辑器门户位于问题页内的固定容器中；按配置宽度收进版心并扣掉两侧原生内边距，\n * 使编辑器与问题头部 / 回答列同宽同左边界 */\n.QuestionPage #AnswerFormPortalContainer{width:auto!important;max-width:100%!important;min-width:0!important;box-sizing:border-box!important;margin-left:var(--wb-zh-pad-x)!important;margin-right:var(--wb-zh-pad-x)!important;}\n\n/* 用户主页头部与主体同宽居中；头部外框原生包含左右 padding，\n * 宽度按「主列宽 + 2 × padding」计算，内部由站点自身的 margin 对齐主列 */\n.Profile-main,#ProfileHeader{width:calc(var(--wb-zh-w) + 2 * var(--container-main-column-padding-x, 0px))!important;max-width:100%!important;min-width:0!important;box-sizing:border-box!important;padding-left:0!important;padding-right:0!important;margin-left:auto!important;margin-right:auto!important;}\n\n/* 问题页首屏（SSR）：语义类名尚未出现，但布局仍由布局变量驱动，且局部元素会\n * 重定义这些变量（如 --container-main-column-width:694px）遮蔽 :root 覆写；\n * 对 App-main 全部后代强制生效，首帧即按配置宽度渲染 */\nhtml[data-wb-zh-q=\"1\"] :is(main.App-main,main.App-main *,.QuestionPage,.QuestionPage *){--container-width:var(--wb-zh-w)!important;--container-main-column-width:var(--wb-zh-w)!important;--container-main-column-padding-x:0px!important;--right-sidebar-width:0px!important;--container-gap:0px!important;}\n";
  /* ---------------- 样式表注入（CSS 源文件在 zhihu-base.css / zhihu-width.css） ---------------- */
  // CSS 分片中的 __ZH_xxx__ 占位符按结构契约表替换为 JS 选择器 / 宽度表达式，
  // 避免在 CSS 与 JS 各维护一份选择器
  function zhCssExpand(tpl, map) {
    return String(tpl || "").replace(/__ZH_([A-Z0-9_]+)__/g, function (m, key) {
      return map && Object.prototype.hasOwnProperty.call(map, key) ? map[key] : m;
    });
  }

  function zhBaseCssText() {
    return zhCssExpand(WB_CSS_ZHIHU_BASE, {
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

  function zhUpdateWidthCss(forcedW) {
    if (!document.head) return;
    var w;
    if (typeof forcedW === "number" && isFinite(forcedW)) {
      w = forcedW;
    } else {
      var m = (config && config.modules.zhihuWide) || {};
      w = parseFloat(m.contentWidth);
      if (isNaN(w) || w < 0) w = 0;
    }
    var wExpr = w > 0
      ? "max(320px,min(" + w + "px,calc(100vw - 48px)))"
      : "max(320px,calc(100vw - 48px))";
    var css = zhWidthCssText(wExpr);
    var el = document.getElementById(ZH_DYN_ID);
    if (!el) {
      el = document.createElement("style");
      el.id = ZH_DYN_ID;
      document.head.appendChild(el);
    }
    if (el.textContent !== css) el.textContent = css;
  }
  /* ---------------- 新版 UI 外壳识别 / 左导航与创作按钮 / 卡片模式 ---------------- */
  function zhHasAttrMap() {
    return document.querySelectorAll(
      "[data-wb-zh-shell],[data-wb-zh-main-shell],[data-wb-zh-rail-slot],[data-wb-zh-shell-extra]");
  }

  function zhSetFlag(el, attr, on) {
    if (!el) return;
    if (on) {
      if (el.getAttribute(attr) !== "1") el.setAttribute(attr, "1");
    } else if (el.hasAttribute(attr)) {
      el.removeAttribute(attr);
    }
  }

  function zhClearShellMarks() {
    var list = zhHasAttrMap();
    for (var i = 0; i < list.length; i++) {
      list[i].removeAttribute("data-wb-zh-shell");
      list[i].removeAttribute("data-wb-zh-main-shell");
      list[i].removeAttribute("data-wb-zh-rail-slot");
      list[i].removeAttribute("data-wb-zh-shell-extra");
    }
  }

  // 新版顶栏 header.LeanAppHeaderBar；旧版顶栏 header.AppHeader；两者都缺失时
  // 用「aside 左导航 + React #root / main.App-main」兜底（脚本自己也注入
  // --container-width 等变量，不能再拿变量是否存在做判据）
  function zhDetectNewUi() {
    if (document.querySelector("header.LeanAppHeaderBar")) return true;
    if (document.querySelector("header.AppHeader")) return false;
    if (!document.querySelector("aside nav")) return false;
    return !!document.querySelector("#root, main.App-main");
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
    var sels = ZH_MAIN_SEL.split(",");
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
    var list = document.querySelectorAll("aside");
    for (var i = 0; i < list.length; i++) {
      var el = list[i];
      if (el.getAttribute("data-za-detail-view-path-module")) continue;
      if (!el.querySelector("nav")) continue;
      if (el.closest && el.closest(ZH_DENY_SEL)) continue;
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
    var rail = zhFindLeftRail();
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
    var marked = zhHasAttrMap();
    for (var j = 0; j < marked.length; j++) {
      var el = marked[j];
      zhSetFlag(el, "data-wb-zh-shell", el === shell);
      zhSetFlag(el, "data-wb-zh-main-shell", el === mainBranch);
      zhSetFlag(el, "data-wb-zh-rail-slot", el === railBranch);
      zhSetFlag(el, "data-wb-zh-shell-extra", extras.indexOf(el) >= 0);
    }
    if (shell) {
      zhSetFlag(shell, "data-wb-zh-shell", true);
      zhSetFlag(mainBranch, "data-wb-zh-main-shell", true);
      zhSetFlag(railBranch, "data-wb-zh-rail-slot", true);
      for (var k = 0; k < extras.length; k++) zhSetFlag(extras[k], "data-wb-zh-shell-extra", true);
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
  function zhFindCreateButton() {
    if (zhCreateEl && zhCreateEl.isConnected &&
        zhCreateEl.getAttribute("data-wb-zh-create") === "1") return zhCreateEl;
    var nav = null;
    try { nav = document.querySelector("aside:has(nav) nav"); } catch (e) { nav = null; }
    if (!nav) nav = document.querySelector("aside nav");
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
      best.setAttribute("data-wb-zh-create", "1");
      zhCreateEl = best;
    }
    return best;
  }

  function zhClearCreateMarks() {
    var list = document.querySelectorAll("[data-wb-zh-create]");
    for (var i = 0; i < list.length; i++) list[i].removeAttribute("data-wb-zh-create");
    zhCreateEl = null;
  }

  function zhSyncNavMode() {
    if (!config || !isModuleEnabledHere("zhihuWide") || !zhHideSideNavWanted()) {
      zhNavAttr("");
      zhClearCreateMarks();
      return;
    }
    zhNavAttr("hide");
    zhFindCreateButton();
  }

  function zhCardStyleWanted() {
    var m = (config && config.modules && config.modules.zhihuWide) || {};
    return m.cardStyle !== false;
  }

  function zhSyncCardMode() {
    var root = document.documentElement;
    if (!root) return;
    if (!config || !isModuleEnabledHere("zhihuWide") || !zhCardStyleWanted()) {
      if (root.getAttribute("data-wb-zh-card")) root.removeAttribute("data-wb-zh-card");
      return;
    }
    if (root.getAttribute("data-wb-zh-card") !== "1") root.setAttribute("data-wb-zh-card", "1");
  }
  /* ---------------- 问题路由标记 / 头部对齐测量 / 页面世界 history 钩子 ---------------- */
  // 问题页首屏（SSR）阶段语义类名（.Question-mainColumn / .QuestionPage）可能尚未出现，
  // 布局变量覆写规则挂在路由标记 html[data-wb-zh-q="1"] 上（document-start 置位，并由
  // 问题链接点击预置与页面世界 history 钩子维持）。
  function zhIsQuestionPath() {
    return /^\/question(?:\/|$)/.test(location.pathname || "");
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
  }

  // 顶栏 PageHeader 定位容器的居中补偿：父级顶栏内容行比可视版心多出滚动条宽
  // （负外边距补偿），仅靠 50% 居中会偏右半个滚动条宽；写入 --wb-zh-sbw 供 CSS
  // 公式兜底（首帧 / SSR 阶段即可精确居中），并用 --wb-zh-qhead-left 实测对齐回答
  // 主列左边界（语义类名未出现时回退到 CSS 公式）
  function zhMeasureLayout(force) {
    var root = document.documentElement;
    if (!root || !root.style) return;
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
    return /^\/question(?:\/|$)/.test((url && url.pathname) || "");
  }

  // 点击问题链接时：站点路由可能先渲染新页面再更新 URL，隔离沙箱里也拦不到
  // 页面世界的 history；在捕获阶段按链接目标预置问题路由标记，新页面首帧即命中 CSS。
  // 若实际没有发生跳转，再由校验定时器按真实路径纠正标记
  function zhOnQuestionLinkClick(url) {
    if (url.pathname + url.search === wbRouteKey()) return;
    var root = document.documentElement;
    if (root && root.getAttribute("data-wb-zh-q") !== "1") root.setAttribute("data-wb-zh-q", "1");
    // 预置滚动条补偿变量，新页面首帧的头部 CSS 公式即可对准回答列
    wbSafeRun("xueqiuWide", function () { zhSyncSbwVar(true); });
    if (zhAnticipateTimer) clearTimeout(zhAnticipateTimer);
    zhAnticipateTimer = setTimeout(function () {
      zhAnticipateTimer = null;
      try { zhSyncQuestionFlag(); } catch (err) { /* ignore */ }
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
      var url = null;
      if (el.tagName === "A") {
        try { url = new URL(el.href, location.href); } catch (err) { return; }
        if (url.origin !== location.origin) return;
      }
      var inHeader = !!el.closest("header.LeanAppHeaderBar, header.AppHeader");
      var isRoleTab = el.getAttribute("role") === "tab";
      var tabRoute = false;
      if (url) {
        var from = wbRouteKey();
        var to = url.pathname + url.search;
        tabRoute = to === from ? zhIsTabPath(url.pathname) : zhIsTabSwitchRoute(from, to);
      }
      if (!inHeader && !isRoleTab && !tabRoute) return;
      zhScrollToTop();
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
    if (m.hideSideNav) zhNavAttr("hide");
    if (m.cardStyle && !root.hasAttribute("data-wb-zh-card")) {
      root.setAttribute("data-wb-zh-card", "1");
    }
    zhSyncQuestionFlag(); // 首屏 SSR 阶段语义类名未出现，宽度 / 头部规则挂在路由标记上
    wbSafeRun("xueqiuWide", function () { zhSyncSbwVar(); });
    zhLastRoute = wbRouteKey();
    return zhTryEarlyCss(m.contentWidth);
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
    wbSafeRun("xueqiuWide", zhApply);
  });
  var zhApplyDebounced = wbDebounce(function () {
    zhApplyFrame();
  }, 500);

  function zhRemoveAll() {
    zhGeo.clearAll();
    zhClearShellMarks();
    zhClearCreateMarks();
    var ids = [ZH_EARLY_ID, ZH_STYLE_ID, ZH_DYN_ID];
    for (var j = 0; j < ids.length; j++) {
      var s = document.getElementById(ids[j]);
      if (s && s.parentNode) s.parentNode.removeChild(s);
    }
    zhNavAttr("");
    var root = document.documentElement;
    if (root && root.getAttribute("data-wb-zh-card")) {
      root.removeAttribute("data-wb-zh-card");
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
    }
    zhNewUi = false;
    zhCheckAt = 0;
    zhScanAt = 0;
    zhScanHit = false;
    zhDisplayDirty = true;
    zhMeasureDirty = true;
    zhMeasuredRow = null;
    zhMeasuredHead = null;
    zhMeasuredMain = null;
    zhDiagEvents = [];
    zhDiagLastKey = "";
  }

  function zhApply() {
    if (!hostIs("zhihu.com") || !document.body || document.hidden) return;
    if (!isModuleEnabledHere("zhihuWide")) {
      zhRemoveAll();
      return;
    }
    var route = wbRouteKey();
    if (route !== zhLastRoute) {
      zhLastRoute = route;
      zhDisplayDirty = true;
      zhMeasureDirty = true;
      zhCheckAt = 0;
      zhScanAt = 0;
    }
    zhSyncUiMode();
    zhEnsureBaseCss();
    zhUpdateWidthCss();
    zhSyncNavMode();
    zhSyncCardMode();
    zhSyncQuestionFlag();
    zhSyncQuestionHeadOffset(false);
    zhRecordDiagEvent("apply");
    // 用户滚动 / 触底加载期间不改写布局，停手 0.5s 后再补做；路由切换（displayDirty）
    // 时不等滚动停止，立即收口外壳，避免新页面首帧闪现原生布局
    if (Date.now() - lastScrollAt < 500 && !zhDisplayDirty) return;
    if (zhNewUi) {
      // 新版 UI 由 CSS 变量 + 外壳收口接管，不再跑几何兜底（避免误标外壳内的列）
      zhGeo.clearAll();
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
    if (zhNewUi && zhHideSideNavWanted() && !document.querySelector("[data-wb-zh-shell]")) {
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
      wbSafeRun("xueqiuWide", zhScrollToTop);
    }
    zhDisplayDirty = true;
    zhMeasureDirty = true;
    zhCheckAt = 0;
    zhScanAt = 0;
    zhRecordDiagEvent("route");
    wbSafeRun("xueqiuWide", zhApply);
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
        selector: item.sel,
        count: list.length,
        rect: zhRectBrief(first),
        display: cs ? cs.display : null,
        note: item.note
      };
    }
    return out;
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
        nav: root.getAttribute("data-wb-zh-nav"),
        card: root.getAttribute("data-wb-zh-card"),
        new: root.getAttribute("data-wb-zh-new")
      }
    });
    if (zhDiagEvents.length > 40) zhDiagEvents.shift();
  }

  function zhCollectDiag() {
    var root = document.documentElement;
    var style = getComputedStyle(root);
    var m = (config && config.modules && config.modules.zhihuWide) || {};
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
        hideSideNav: m.hideSideNav,
        cardStyle: m.cardStyle
      },
      route: {
        pathname: location.pathname,
        search: location.search,
        lastRoute: zhLastRoute,
        anticipatePending: !!zhAnticipateTimer
      },
      flags: {
        q: root.getAttribute("data-wb-zh-q"),
        nav: root.getAttribute("data-wb-zh-nav"),
        card: root.getAttribute("data-wb-zh-card"),
        newUi: root.getAttribute("data-wb-zh-new")
      },
      vars: {
        wbW: style.getPropertyValue("--wb-zh-w").trim(),
        containerWidth: style.getPropertyValue("--container-width").trim(),
        mainColumnWidth: style.getPropertyValue("--container-main-column-width").trim(),
        mainColumnPaddingX: style.getPropertyValue("--container-main-column-padding-x").trim(),
        qheadLeft: root.style.getPropertyValue("--wb-zh-qhead-left"),
        sbw: root.style.getPropertyValue("--wb-zh-sbw")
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
        shellExtra: document.querySelectorAll("[data-wb-zh-shell-extra]").length,
        create: document.querySelectorAll("[data-wb-zh-create]").length,
        geoSide: document.querySelectorAll("[data-wb-zh-side]").length,
        geoMain: document.querySelectorAll("[data-wb-zh-main]").length
      },
      structure: zhContractReport(),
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
    zhLastRoute = location.pathname + location.search;
    var zhOffRoutes = wbWatchRoutes(function (source) { zhOnRouteChange(source); });
    var zhOffLinks = wbWatchLinks(zhIsQuestionUrl, zhOnQuestionLinkClick);
    var zhOffTabs = zhWatchTabClicks();
    zhPublishDiag(true);
    var offResize = observeLayoutResize(function () {
      zhDisplayDirty = true;
      zhMeasureDirty = true;
      zhSchedule();
    });
    var offTask = everyTask(function () {
      wbSafeRun("xueqiuWide", zhWatchdog);
    }, 4000);
    var offMutation = onBodyMutation(function () { zhSchedule(); }, zhMutationsRelevant);
    wbSafeRun("xueqiuWide", zhApply);
    return function () {
      offResize();
      offTask();
      offMutation();
      zhCancelSchedule();
      if (zhAnticipateTimer) {
        clearTimeout(zhAnticipateTimer);
        zhAnticipateTimer = null;
      }
      zhOffTabs();
      zhOffLinks();
      zhOffRoutes();
      zhPublishDiag(false);
      wbSafeRun("xueqiuWide", zhRemoveAll);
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
      zhApply();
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
    (def.settings || []).forEach(function (s) { parts.push(s.label || "", s.key || ""); });
    var m = (config && config.modules && config.modules[def.id]) || {};
    if (m.blacklist && m.blacklist.length) parts.push(m.blacklist.join(" "));
    return parts.join(" ").toLowerCase().indexOf(q) >= 0;
  }

  // spec = { key, label, type?: "number"|"boolean"|"select", min?, max?, step?, options? }
  function settingControl(id, def, spec) {
    var type = spec.type || "number";
    var field = el("div", "wb-field");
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
        for (var si = 0; si < def.settings.length; si++) {
          box.appendChild(settingControl(def.id, def, def.settings[si]));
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
        var raw = type === "boolean" ? !!inp.checked : inp.value;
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
    var observer = new MutationObserver(function () { scheduleTheme(); });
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
          darkMq.addEventListener("change", function () { wbApplyUiTheme(); });
        } else if (darkMq.addListener) {
          darkMq.addListener(function () { wbApplyUiTheme(); });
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
