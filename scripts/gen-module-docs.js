#!/usr/bin/env node
// 汇总各独立构建产物里的 MODULE_DEFS，生成 docs/settings.md 的模块总览与设置表。
// 用法：npm run docs:gen（写入） / npm run docs:check（只校验，不一致时退出 1）
"use strict";

var fs = require("fs");
var path = require("path");
var vm = require("vm");
var docs = require("./module-docs.js");

var ROOT = path.join(__dirname, "..");
var ARTIFACTS = [
  "web-customizer-backtotop.user.js",
  "web-customizer-bilibili.user.js",
  "web-customizer-xueqiu.user.js",
  "web-customizer-x.user.js",
  "web-customizer-douyin.user.js",
  "web-customizer-zhihu.user.js"
];
var TARGET_DOC = path.join(ROOT, "docs", "settings.md");

function loadArtifactDefs(file) {
  var src = fs.readFileSync(path.join(ROOT, file), "utf8");
  var probe = src.replace(/\}\)\(\);\s*$/, "  globalThis.__wbDefs = MODULE_DEFS;\n})();\n");
  if (probe === src) throw new Error("构建产物结尾不是预期的 IIFE 收尾");
  var sandbox = {
    console: {
      log: function () {},
      debug: function () {},
      warn: function () {},
      error: function () {}
    },
    document: {
      readyState: "loading",
      addEventListener: function () {},
      getElementById: function () {
        return null;
      }
    },
    location: { hostname: "", protocol: "https:", href: "" },
    GM_getValue: function (k, d) {
      return d;
    },
    GM_setValue: function () {},
    GM_registerMenuCommand: function () {},
    GM_info: { script: { version: "docs" } },
    setTimeout: setTimeout,
    clearTimeout: clearTimeout,
    setInterval: setInterval,
    clearInterval: clearInterval,
    requestAnimationFrame: function () {}
  };
  sandbox.window = sandbox;
  vm.runInNewContext(probe, sandbox, { filename: file });
  if (!Array.isArray(sandbox.__wbDefs) || !sandbox.__wbDefs.length) {
    throw new Error(file + " 没有解析到任何模块定义");
  }
  return sandbox.__wbDefs;
}

function loadModuleDefs() {
  var defs = [];
  ARTIFACTS.forEach(function (file) {
    defs = defs.concat(loadArtifactDefs(file));
  });
  return defs;
}

function main() {
  var check = process.argv.indexOf("--check") >= 0;
  var defs = loadModuleDefs();
  var rendered = docs.renderModuleDocs(defs);
  var current = fs.readFileSync(TARGET_DOC, "utf8");
  var existing = docs.extractSection(current);
  if (check) {
    if (existing !== rendered) {
      console.error(
        "docs:check: docs/settings.md 的模块表与 defineModule 不一致，请运行 npm run docs:gen"
      );
      process.exit(1);
    }
    console.log("docs:check: docs/settings.md 模块表与 defineModule 一致");
    return;
  }
  var next = docs.replaceSection(current, rendered);
  if (next !== current) {
    fs.writeFileSync(TARGET_DOC, next);
    console.log("docs:gen: 已更新 docs/settings.md 模块表（" + defs.length + " 个模块）");
  } else {
    console.log("docs:gen: docs/settings.md 已是最新");
  }
}

try {
  main();
} catch (e) {
  console.error("gen-module-docs: " + e.message);
  process.exit(1);
}
