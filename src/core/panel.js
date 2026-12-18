  /* ==========================================================
   * 十六、设置面板（按已注册模块自动生成区块）
   * ========================================================== */
  function panelActionButton(act, text) {
    var b = el("button", "wb-btn");
    b.setAttribute("data-act", act);
    b.textContent = text;
    return b;
  }

  // spec = { key, label, type?: "number"|"boolean"|"select", min?, max?, step?, options? }
  function settingControl(id, spec) {
    var type = spec.type || "number";
    if (type === "boolean") {
      var wrap = el("div", "wb-setting wb-setting-bool");
      var text = el("span");
      text.textContent = spec.label;
      var sw = el("label", "wb-switch");
      var cb = document.createElement("input");
      cb.type = "checkbox";
      cb.setAttribute("data-mod-setting", id);
      cb.setAttribute("data-setting-key", spec.key);
      cb.setAttribute("aria-label", spec.label);
      sw.appendChild(cb);
      sw.appendChild(el("i"));
      wrap.appendChild(text);
      wrap.appendChild(sw);
      return wrap;
    }
    var label = el("label", "wb-setting");
    label.textContent = spec.label;
    var inp;
    if (type === "select") {
      inp = document.createElement("select");
      var opts = spec.options || [];
      for (var i = 0; i < opts.length; i++) {
        var o = document.createElement("option");
        o.value = String(opts[i].value);
        o.textContent = opts[i].label;
        inp.appendChild(o);
      }
    } else {
      inp = document.createElement("input");
      inp.type = "number";
      if (spec.min !== undefined) inp.min = String(spec.min);
      if (spec.max !== undefined) inp.max = String(spec.max);
      if (spec.step !== undefined) inp.step = String(spec.step);
      inp.style.cssText = "width:90px;";
    }
    inp.setAttribute("data-mod-setting", id);
    inp.setAttribute("data-setting-key", spec.key);
    label.appendChild(inp);
    return label;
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

    /* 头部：标题 + 当前网站 */
    var head = el("div", "wb-header");
    var title = el("span", "wb-title");
    title.textContent = "⚙️ 网页助手";
    var hostPill = el("code", "wb-host-pill");
    hostPill.textContent = location.hostname || "(未知)";
    hostPill.title = "当前网站";
    var closeBtn = el("button", "wb-close");
    closeBtn.textContent = "✕";
    closeBtn.title = "关闭";
    closeBtn.setAttribute("data-act", "close");
    head.appendChild(title);
    head.appendChild(hostPill);
    head.appendChild(closeBtn);
    card.appendChild(head);

    /* 内容区 */
    var body = el("div", "wb-body");

    /* 各模块区块（自动生成） */
    MODULE_DEFS.forEach(function (def) {
      var sec = el("section");
      sec.setAttribute("data-module", def.id);

      /* 模块头：图标徽章 + 名称 + 状态标签 + 开关 */
      var modHead = el("div", "wb-mod-head");
      var badge = el("span", "wb-mod-icon");
      badge.textContent = def.icon;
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
      modHead.appendChild(badge);
      modHead.appendChild(titleWrap);
      modHead.appendChild(lab);
      sec.appendChild(modHead);

      if (def.hosts) {
        // 站点专属模块不设黑名单：能填的域名只有作用域自身，等价于模块开关
        var scope = el("div", "wb-scope");
        scope.textContent = "作用域：" + def.hosts.join("、");
        sec.appendChild(scope);
      } else {
        var ta = el("textarea", "small");
        ta.setAttribute("data-mod-blacklist", def.id);
        ta.spellcheck = false;
        ta.placeholder = "本模块黑名单（仅禁用本功能），每行一条";
        sec.appendChild(ta);

        var row = el("div", "wb-btnrow");
        row.appendChild(panelActionButton("add:" + def.id, "＋ 把当前网站加入本模块黑名单"));
        row.appendChild(panelActionButton("remove:" + def.id, "从本模块黑名单移除"));
        sec.appendChild(row);
      }

      // 声明式数字设置：模块给出 spec，面板统一渲染（校验与夹取在保存时做）
      var box = null;
      if (def.settings && def.settings.length) {
        box = el("div", "wb-btnrow");
        for (var si = 0; si < def.settings.length; si++) {
          box.appendChild(settingControl(def.id, def.settings[si]));
        }
      }
      // 自定义控件的逃生口：非数字类设置（下拉、多选等）仍可用 renderSettings
      if (def.renderSettings) {
        if (!box) box = el("div", "wb-btnrow");
        try { def.renderSettings(box); } catch (e) { /* ignore */ }
      }
      if (box && box.childNodes.length) sec.appendChild(box);

      // 模块动作（如「重置悬浮球位置」）：由模块声明，面板只负责渲染与转发，
      // 面板本身不认识任何具体模块，新增模块无需改动这里
      if (def.actions && def.actions.length) {
        var actRow = el("div", "wb-btnrow");
        for (var ai = 0; ai < def.actions.length; ai++) {
          actRow.appendChild(panelActionButton(
            "mod:" + def.id + ":" + def.actions[ai].id, def.actions[ai].label));
        }
        sec.appendChild(actRow);
      }
      body.appendChild(sec);
    });

    /* 提示 */
    var hint = el("p", "wb-hint");
    hint.innerHTML =
      "黑名单规则支持：<code>example.com</code>（同时匹配所有子域名）、<code>*.example.com</code>、<code>*</code>（全部网站）。" +
      "<b>模块黑名单</b>只禁用对应模块，互不影响；站点专属模块自动限定作用域名，仅在声明的网站内生效。配置保存在 Tampermonkey 存储中。";
    body.appendChild(hint);

    /* 界面偏好（全局，不分模块）：主题 + 调试日志，随「保存」一起写入配置 */
    var prefs = el("div", "wb-btnrow");
    var themeLab = el("label", "wb-setting");
    themeLab.textContent = "界面主题：";
    var themeSel = document.createElement("select");
    themeSel.setAttribute("data-role", "theme-select");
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
    themeLab.appendChild(themeSel);
    prefs.appendChild(themeLab);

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
    prefs.appendChild(dbgWrap);
    body.appendChild(prefs);

    /* 配置备份：导出 / 导入 / 恢复默认（跨设备迁移与误操作恢复） */
    var backupRow = el("div", "wb-btnrow");
    backupRow.appendChild(panelActionButton("config-export", "导出配置"));
    backupRow.appendChild(panelActionButton("config-import", "导入配置"));
    backupRow.appendChild(panelActionButton("config-reset", "恢复默认"));
    body.appendChild(backupRow);
    var importInput = document.createElement("input");
    importInput.type = "file";
    importInput.accept = ".json,application/json";
    importInput.style.display = "none";
    importInput.setAttribute("data-role", "config-import");
    importInput.addEventListener("change", function () { importConfigFile(importInput); });
    body.appendChild(importInput);

    card.appendChild(body);

    /* 底部 */
    var foot = el("div", "wb-footer");
    var footHint = el("span", "wb-foot-hint");
    footHint.setAttribute("data-role", "foot-hint");
    footHint.textContent = "更改后点击「保存」生效";
    foot.appendChild(footHint);
    foot.appendChild(el("span", "wb-spacer"));
    foot.appendChild(panelActionButton("close", "取消"));
    var saveBtn = el("button", "wb-btn wb-primary");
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
    panel.addEventListener("input", function () { setDirtyHint(true); });
    panel.addEventListener("change", function () { setDirtyHint(true); });
    panel.addEventListener("click", function (e) {
      var btn = e.target.closest ? e.target.closest("button[data-act]") : null;
      if (!btn) return;
      var act = btn.getAttribute("data-act");
      if (act === "save") saveFromPanel();
      else if (act === "close") closePanel();
      else if (act === "config-export") exportConfigFile();
      else if (act === "config-import") {
        var inp = panel.querySelector('[data-role="config-import"]');
        if (inp) { inp.value = ""; inp.click(); }
      } else if (act === "config-reset") resetConfigDefaults();
      else if (act.indexOf("add:") === 0) addHostToTextarea(moduleTa(act.slice(4)));
      else if (act.indexOf("remove:") === 0) removeHostFromTextarea(moduleTa(act.slice(4)));
      else if (act.indexOf("mod:") === 0) runModuleAction(act.slice(4));
    });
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
      try { def.actions[i].run(); } catch (e) { toast("操作失败，请刷新页面后重试"); }
      return;
    }
  }

  function moduleTa(id) {
    return panel.querySelector('textarea[data-mod-blacklist="' + id + '"]');
  }

  // 应用一份新的完整配置（导入 / 恢复默认共用）：归一化 → 写回存储 → 主题 / 模块生命周期刷新
  function applyReplacedConfig(next, okMsg) {
    config = normalizeConfig(next);
    saveConfig();
    wbApplyUiTheme();
    syncModuleLifecycle();
    MODULE_DEFS.forEach(function (def) {
      if (!isModuleActive(def.id)) return;
      try { if (def.refresh) def.refresh(); } catch (e) { /* ignore */ }
    });
    openPanel();
    toast(okMsg);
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
      toast("导出失败，请检查浏览器下载权限");
    }
  }

  function importConfigFile(input) {
    var file = input && input.files && input.files[0];
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function () {
      var parsed = null;
      try { parsed = JSON.parse(String(reader.result || "")); } catch (e) { parsed = null; }
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        toast("导入失败：不是有效的配置 JSON");
        return;
      }
      applyReplacedConfig(parsed, "配置已导入并生效");
    };
    reader.onerror = function () { toast("导入失败：文件读取错误"); };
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

  // 快捷操作只写入对应文本框，点「保存」后统一生效
  function addHostToTextarea(ta) {
    var host = location.hostname;
    if (!ta || !host) return;
    var lines = parseLines(ta.value);
    var exists = lines.some(function (p) { return hostMatchesPattern(host, p); });
    if (!exists) lines.push(host);
    ta.value = lines.join("\n");
    toast("已写入，点击「保存」生效");
  }

  function removeHostFromTextarea(ta) {
    if (!ta) return;
    var host = location.hostname;
    ta.value = parseLines(ta.value).filter(function (p) {
      return !hostMatchesPattern(host, p);
    }).join("\n");
    toast("已移除，点击「保存」生效");
  }

  // 底部状态提示：任何控件改动即标记「未保存」，保存 / 重开后复位
  function setDirtyHint(dirty) {
    var h = panel && panel.querySelector('[data-role="foot-hint"]');
    if (!h) return;
    h.textContent = dirty ? "● 有未保存的更改" : "更改后点击「保存」生效";
    h.classList.toggle("dirty", dirty);
  }

  function openPanel() {
    if (!config) return;
    if (!ensurePanel()) return;
    wbApplyUiTheme(); // 自动主题按当前页面背景重新判定
    var themeSel = panel.querySelector('[data-role="theme-select"]');
    if (themeSel) themeSel.value = config.theme || "auto";
    var dbgCb = panel.querySelector('[data-role="debug-toggle"]');
    if (dbgCb) dbgCb.checked = config.debug === true;
    MODULE_DEFS.forEach(function (def) {
      var m = config.modules[def.id] || {};
      var cb = panel.querySelector('input[data-mod-enable="' + def.id + '"]');
      if (cb) cb.checked = m.enabled !== false;
      var ta = moduleTa(def.id);
      if (ta) ta.value = (m.blacklist || []).join("\n");
      var d = def.defaults || {};
      for (var k in d) {
        if (!Object.prototype.hasOwnProperty.call(d, k)) continue;
        var inp = settingControlEl(def.id, k);
        if (!inp) continue;
        var spec = findSettingSpec(def, k);
        var val = (m[k] !== undefined) ? m[k] : d[k];
        applyControlValue(inp, spec, val);
      }
    });
    setDirtyHint(false);
    refreshSiteStatus();
    panel.classList.add("open");
  }

  function closePanel() {
    if (panel) panel.classList.remove("open");
  }

  function refreshSiteStatus() {
    if (!panel) return;
    MODULE_DEFS.forEach(function (def) {
      var chip = panel.querySelector('[data-mod-chip="' + def.id + '"]');
      if (!chip) return;
      var st = moduleStatusHere(def.id);
      chip.textContent = st.text;
      chip.className = "wb-chip " + (st.on ? "on" : "off");
    });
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
        if (norm.fixed) fixed++;
        m[k] = norm.value;
        applyControlValue(inp, spec, norm.value); // 非法/越界回填真实生效值
      }
    });
    saveConfig();
    setDirtyHint(false);
    wbApplyUiTheme(); // 主题可能刚改：立即应用到已打开的界面
    syncModuleLifecycle(); // 新启用的模块开始激活，已关闭的模块撤销任务 / 监听 / 样式
    MODULE_DEFS.forEach(function (def) {
      if (!isModuleActive(def.id)) return;
      try { if (def.refresh) def.refresh(); } catch (e) { /* ignore */ }
    });
    refreshSiteStatus();
    wbDebug("ui", "设置已保存", { fixed: fixed, theme: config.theme, debug: config.debug });
    toast(fixed ? "已按允许范围修正 " + fixed + " 项设置" : "设置已保存");
  }

