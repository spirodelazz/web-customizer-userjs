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
    var t = 0;
    try { t = Math.round((typeof performance !== "undefined" && performance.now) ? performance.now() : Date.now()); } catch (e2) { t = Date.now(); }
    wbErrorLog.push({ t: t, tag: String(tag || ""), message: msg });
    if (wbErrorLog.length > 30) wbErrorLog.shift();
    wbDebug(tag, "执行异常：" + msg);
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
          var nv = (typeof s[mk] === "number") ? s[mk] : parseFloat(s[mk]);
          m[mk] = (typeof nv === "number" && isFinite(nv)) ? nv : d[mk];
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
      var n = (typeof thRaw === "number") ? thRaw : parseFloat(thRaw);
      if (typeof n === "number" && isFinite(n)) th = n;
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

  // 站点模块的 document-start 早期样式预注入：首帧前写入最终样式，避免从其它页面
  // 进入时先闪一帧原生布局。head 未就绪时 10ms 轮询补写（最多 3 秒），
  // DOMContentLoaded 再兜底一次。spec = { styleId, defaults, settings, css(m), hostOk() }
  function bootEarlyPageStyle(moduleId, spec) {
    if (typeof spec.hostOk === "function" && !spec.hostOk()) return;
    var m = null;
    try {
      m = readEarlyModuleConfig(moduleId, spec.defaults, spec.settings);
    } catch (e) {
      m = null;
    }
    if (!m || earlyModuleExcluded(moduleId)) return;
    var css = spec.css(m);
    var write = function () { return setPageStyle(spec.styleId, css); };
    if (write()) return;
    var tries = 0;
    var timer = setInterval(function () {
      tries++;
      if (write() || tries > 300) clearInterval(timer);
    }, 10);
    document.addEventListener("DOMContentLoaded", function () {
      clearInterval(timer);
      write();
    }, { once: true });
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
          try { GM_setValue(STORAGE_KEY, out); } catch (e) { /* 写回失败不影响本次加载 */ }
        }
        return out;
      }
    } catch (e) { /* 读取异常时回退默认 */ }
    return normalizeConfig({});
  }

  function saveConfig() {
    invalidateEnabledCache(); // 配置变了，生效判定的缓存立刻作废
    try { GM_setValue(STORAGE_KEY, config); } catch (e) { /* 写入异常忽略 */ }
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
