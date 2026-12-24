// ==UserScript==
// @name         网页助手 · 抖音
// @namespace    https://github.com/spirodelazz/web-customizer-userjs#douyin
// @version      2.41.0
// @description  网页助手抖音专版：独立隐藏左侧指定入口，隐藏下载 / APP 与顶部营销推广，视频详情页清爽模式（隐藏右侧栏并加宽播放器）。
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
   * 十九、模块：抖音优化（配置命名空间 modules.douyinWide）
   * ----------------------------------------------------------
   * 左侧导航的「精选 / AI抖音 / 直播 / 放映厅 / 短剧 / 小游戏」各占
   * 一行，外层行容器统一包着结构 `<行容器><div><div class="tab-xxx">…`。
   * 只藏链接会留下 40px 空行和 2px 外边距，所以用 :has 精准摘掉行容器；
   * 对应的语义类名是 tab-discover / tab-aisearch / tab-live / tab-vs /
   * tab-series / tab-microgame（不是 CSS Module 哈希），每个入口可独立开关。
   * 视频详情页使用稳定的 data-e2e 契约：隐藏右侧合集 / 推荐列并让左列
   * 填满版心，播放器随列宽等比展开；关闭清爽模式时原样恢复。
   * 下载 / APP 推广入口与顶部营销入口没有稳定类名，由带过滤的轻量标记
   * 函数按文字识别；共用 body 观察器并只扫描顶部与左侧导航，不扫信息流。
   * 样式在 document-start 预注入，首帧即按最终布局渲染。
   * ========================================================== */
  var DY_WIDE_STYLE_ID = "wb-dy-wide-style";
  var DY_PROMO_ATTR = "data-wb-dy-promo";
  var DY_NAV_TABS = [
    { key: "hideDiscover", name: "tab-discover" },
    { key: "hideAiSearch", name: "tab-aisearch" },
    { key: "hideLive", name: "tab-live" },
    { key: "hideTheater", name: "tab-vs" },
    { key: "hideSeries", name: "tab-series" },
    { key: "hideGames", name: "tab-microgame" }
  ];
  var DY_DEFAULTS = {
    hideDiscover: true,
    hideAiSearch: true,
    hideLive: true,
    hideTheater: true,
    hideSeries: true,
    hideGames: true,
    videoClean: true,
    hidePromo: true
  };
  var DY_SETTINGS = [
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
    var rowSelectors = [];
    DY_NAV_TABS.forEach(function (item) {
      if (m[item.key] !== false) rowSelectors.push("div:has(> div > ." + item.name + ")");
    });
    if (rowSelectors.length) {
      rules.push(rowSelectors.join(",") + "{display:none!important;}");
    }
    if (m.videoClean !== false) {
      rules.push(
        '[data-e2e="video-detail"] > div:has(> [data-e2e="related-video"]){display:none!important;}'
      );
      rules.push(
        '[data-e2e="video-detail"] > div:first-child{flex:1 1 auto!important;width:auto!important;' +
          "min-width:0!important;padding-right:0!important;}"
      );
      rules.push('[data-e2e="video-detail"]{padding-right:0!important;}');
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

  function douyinFindTopBar() {
    var search = document.querySelector('[data-e2e="searchbar-input"]');
    if (!search) return null;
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
      if (r.height > 0 && r.height <= 100 && r.width >= 400) return n;
    }
    return null;
  }

  function douyinMarkTopPromo() {
    var topbar = douyinFindTopBar();
    if (!topbar) {
      var btns = document.querySelectorAll('[data-e2e="something-button"]');
      for (var i = 0; i < btns.length; i++) {
        if (douyinTextMatches(btns[i], DY_TOP_PROMO_TEXTS, 4)) {
          btns[i].setAttribute(DY_PROMO_ATTR, "1");
        }
      }
      return;
    }
    var nodes = topbar.querySelectorAll("div,a,button");
    for (var j = 0; j < nodes.length; j++) {
      var el = nodes[j];
      if (el.getAttribute(DY_PROMO_ATTR) === "1") continue;
      if (!douyinTextMatches(el, DY_TOP_PROMO_TEXTS, 4)) continue;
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
  }

  function douyinMarkPromo() {
    if (!document.body) return;
    var i;
    douyinMarkTopPromo();
    var nav = document.querySelector('[data-e2e="douyin-navigation"]');
    if (!nav) return;
    var nodes = nav.querySelectorAll("div,a,button");
    for (i = 0; i < nodes.length; i++) {
      var el = nodes[i];
      if (el.getAttribute(DY_PROMO_ATTR) === "1") continue;
      if (!douyinTextMatches(el, DY_NAV_PROMO_TEXTS, 8)) continue;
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
  }

  function douyinRestorePromo() {
    var marked = document.querySelectorAll("[data-wb-dy-promo]");
    for (var i = 0; i < marked.length; i++) marked[i].removeAttribute(DY_PROMO_ATTR);
  }

  function applyDouyinWide() {
    if (!isDouyinHost()) return;
    var m = (config && config.modules && config.modules.douyinWide) || DY_DEFAULTS;
    var css = douyinWideCss(m);
    if (css) setPageStyle(DY_WIDE_STYLE_ID, css);
    else removePageStyle(DY_WIDE_STYLE_ID);
    if (m.hidePromo === false) douyinRestorePromo();
    else douyinMarkPromo();
  }

  function douyinPromoMutationsRelevant(records) {
    return mutationRelevant(records, {
      ignoreTargetSel:
        '[data-e2e="comment-list"],[data-e2e="related-video"],[data-e2e="video-detail"],' +
        '[data-e2e="player-container"],footer',
      ignoreNodeSel: "script,style,link,video,canvas,img,svg"
    });
  }

  var douyinPromoScheduled = wbThrottle(function () {
    wbSafeRun("douyinWide", douyinMarkPromo);
  }, 400);

  function activateDouyinWide() {
    if (!isDouyinHost()) return null;
    applyDouyinWide();
    var offMutation = onBodyMutation(function () {
      if (douyinPromoWanted()) douyinPromoScheduled();
    }, douyinPromoMutationsRelevant);
    var onReady = function () {
      if (douyinPromoWanted()) wbSafeRun("douyinWide", douyinMarkPromo);
      else wbSafeRun("douyinWide", douyinRestorePromo);
    };
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", onReady, { once: true });
    } else {
      onReady();
    }
    return function () {
      offMutation();
      douyinPromoScheduled.cancel();
      document.removeEventListener("DOMContentLoaded", onReady);
      wbSafeRun("douyinWide", douyinRestorePromo);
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
