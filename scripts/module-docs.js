// 从 defineModule 声明生成文档中的模块总览 / 设置表，供 build.js 校验与 docs:gen 写入。
"use strict";

var MARKER_START = "<!-- BEGIN:MODULE_DOCS -->";
var MARKER_END = "<!-- END:MODULE_DOCS -->";

function escapeCell(text) {
  return String(text === undefined || text === null ? "" : text)
    .replace(/\|/g, "\\|")
    .replace(/\r?\n/g, " ");
}

function formatValue(value) {
  if (typeof value === "string") return "`" + value.replace(/`/g, "\\`") + "`";
  if (value === null || value === undefined) return "`" + String(value) + "`";
  if (typeof value === "object") return "`" + JSON.stringify(value) + "`";
  return "`" + String(value) + "`";
}

function findSpec(def, key) {
  var settings = Array.isArray(def.settings) ? def.settings : [];
  for (var i = 0; i < settings.length; i++) {
    if (settings[i] && settings[i].key === key) return settings[i];
  }
  return null;
}

function constraintText(spec) {
  var type = (spec && spec.type) || "number";
  if (type === "number") {
    var text = "min " + spec.min + " ~ max " + spec.max;
    if (spec.step !== undefined) text += "，步进 " + spec.step;
    return text;
  }
  if (type === "boolean") return "true / false";
  if (type === "select") {
    var opts = Array.isArray(spec.options) ? spec.options : [];
    return opts
      .map(function (o) {
        return String(o.value) + " = " + o.label;
      })
      .join("、");
  }
  if (type === "list") return "多行文本（每行一条）";
  return type;
}

function renderModuleDocs(defs) {
  var lines = [];
  lines.push("### 模块总览");
  lines.push("");
  lines.push("| 模块 | ID | 作用域 | 动作按钮 |");
  lines.push("| --- | --- | --- | --- |");
  (defs || []).forEach(function (def) {
    var name = (def.icon ? def.icon + " " : "") + (def.label || def.id);
    var scope =
      def.hosts && def.hosts.length
        ? def.hosts
            .map(function (h) {
              return "`" + h + "`";
            })
            .join("、")
        : "全站";
    var actions =
      Array.isArray(def.actions) && def.actions.length
        ? def.actions
            .map(function (a) {
              return escapeCell(a.label || a.id);
            })
            .join("、")
        : "—";
    lines.push("| " + escapeCell(name) + " | `" + def.id + "` | " + scope + " | " + actions + " |");
  });

  lines.push("");
  lines.push("### 设置项与默认值");
  lines.push("");
  lines.push("| 模块 | 字段 / 设置 key | 面板标签 | 类型 | 默认值 | 约束 / 选项 |");
  lines.push("| --- | --- | --- | --- | --- | --- |");
  (defs || []).forEach(function (def) {
    var defaults = def.defaults && typeof def.defaults === "object" ? def.defaults : {};
    Object.keys(defaults).forEach(function (key) {
      var spec = findSpec(def, key);
      var label = spec && spec.label ? escapeCell(spec.label) : "—（无面板控件）";
      var type = spec ? spec.type || "number" : "—";
      var constraint = spec ? constraintText(spec) : "内部字段（不在面板展示）";
      lines.push(
        "| " +
          escapeCell(def.id) +
          " | `" +
          key +
          "` | " +
          label +
          " | " +
          type +
          " | " +
          formatValue(defaults[key]) +
          " | " +
          escapeCell(constraint) +
          " |"
      );
    });
  });
  return lines.join("\n");
}

function extractSection(text) {
  var start = text.indexOf(MARKER_START);
  var end = text.indexOf(MARKER_END);
  if (start < 0 || end < 0 || end < start) return null;
  return text.slice(start + MARKER_START.length, end).trim();
}

function replaceSection(text, rendered) {
  var start = text.indexOf(MARKER_START);
  var end = text.indexOf(MARKER_END);
  if (start < 0 || end < 0 || end < start) {
    throw new Error("文档缺少模块表标记 " + MARKER_START + " / " + MARKER_END);
  }
  return (
    text.slice(0, start + MARKER_START.length) + "\n" + rendered.trim() + "\n" + text.slice(end)
  );
}

module.exports = {
  MARKER_START: MARKER_START,
  MARKER_END: MARKER_END,
  renderModuleDocs: renderModuleDocs,
  extractSection: extractSection,
  replaceSection: replaceSection
};
