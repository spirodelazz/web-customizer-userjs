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

