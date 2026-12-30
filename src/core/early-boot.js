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
