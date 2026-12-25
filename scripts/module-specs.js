"use strict";
// 模块声明自检：校验 defineModule 声明里 settings / defaults 的对应关系与控件类型。
// 只在构建与单测（Node）阶段运行，不进入任何用户脚本产物，避免每个脚本都携带这份校验。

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
    if (def.icon !== undefined && typeof def.icon !== "string") {
      errs.push(id + ".icon 必须是字符串");
    }
    if (def.hosts !== undefined) {
      if (!Array.isArray(def.hosts) || !def.hosts.length) {
        errs.push(id + ".hosts 必须是非空数组");
      } else {
        def.hosts.forEach(function (h) {
          if (typeof h !== "string" || !h) errs.push(id + ".hosts 含非法项");
        });
      }
    }
    if (
      def.defaults !== undefined &&
      (!def.defaults || typeof def.defaults !== "object" || Array.isArray(def.defaults))
    ) {
      errs.push(id + ".defaults 必须是对象");
    }
    ["activate", "deactivate", "refresh", "onScroll", "onResize", "renderSettings"].forEach(
      function (hook) {
        if (def[hook] !== undefined && typeof def[hook] !== "function") {
          errs.push(id + "." + hook + " 必须是函数");
        }
      }
    );
    if (def.migrate !== undefined && typeof def.migrate !== "function") {
      errs.push(id + ".migrate 必须是函数");
    }
    if (def.actions !== undefined) {
      if (!Array.isArray(def.actions)) {
        errs.push(id + ".actions 必须是数组");
      } else {
        def.actions.forEach(function (act) {
          if (
            !act ||
            typeof act.id !== "string" ||
            !act.id ||
            typeof act.label !== "string" ||
            !act.label ||
            typeof act.run !== "function"
          ) {
            errs.push(id + ".actions 项必须包含 id / label / run");
          }
        });
      }
    }
    var defaults = def.defaults && typeof def.defaults === "object" ? def.defaults : {};
    var settings = def.settings === undefined ? [] : def.settings;
    if (!Array.isArray(settings)) {
      errs.push(id + ".settings 必须是数组");
      return;
    }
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
      if (spec.group !== undefined && typeof spec.group !== "string") {
        errs.push(tag + " group 必须是字符串");
      }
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
              errs.push(tag + " option 缺少 label");
              ok = false;
              return;
            }
            if (o.value === undefined || o.value === null) {
              errs.push(tag + " option 缺少 value");
              ok = false;
              return;
            }
            var k = String(o.value);
            if (vals[k]) {
              errs.push(tag + " option 值重复：" + k);
              ok = false;
            }
            vals[k] = true;
          });
          if (ok && has.call(defaults, spec.key) && !vals[String(defaults[spec.key])]) {
            errs.push(tag + " 默认值不在 options 中");
          }
        }
      } else if (type === "list") {
        if (has.call(defaults, spec.key)) {
          if (!Array.isArray(defaults[spec.key])) {
            errs.push(tag + " 默认值应为字符串数组");
          } else if (
            defaults[spec.key].some(function (item) {
              return typeof item !== "string";
            })
          ) {
            errs.push(tag + " 默认值数组项应为字符串");
          }
        }
      } else {
        errs.push(tag + " 未知设置类型：" + type);
      }
    });
  });
  return errs;
}

module.exports = { validateModuleSpecs: validateModuleSpecs };
