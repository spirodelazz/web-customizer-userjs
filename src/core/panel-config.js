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
