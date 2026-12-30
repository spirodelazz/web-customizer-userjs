// ESLint 扁平配置：源码分片允许 ES2022 语法（存量 ES5 写法保持不变，新增 / 重构分片
// 使用 const/let 与箭头函数逐步迁移），构建 / 脚本 / 测试按 Node 22 约束。
// 头部与尾部文件是 IIFE 的首尾半截，生成的 web-customizer*.user.js 由 build.js
// 统一校验，均不直接参与 lint。
"use strict";

var fs = require("fs");
var path = require("path");
var espree = require("espree");
var js = require("@eslint/js");
var globals = require("globals");

var GM_GLOBALS = {
  GM_getValue: "readonly",
  GM_setValue: "readonly",
  GM_registerMenuCommand: "readonly",
  GM_info: "readonly",
  unsafeWindow: "readonly",
  WB_TARGET_ID: "readonly"
};

function parseFragment(code) {
  return espree.parse(code, { ecmaVersion: 2022, sourceType: "script" });
}

function declaredNames(ast) {
  var names = Object.create(null);
  ast.body.forEach(function (node) {
    if (node.type === "FunctionDeclaration" && node.id) names[node.id.name] = true;
    else if (node.type === "VariableDeclaration") {
      node.declarations.forEach(function (decl) {
        if (decl.id.type === "Identifier") names[decl.id.name] = true;
      });
    }
  });
  return names;
}

function escapeRegExp(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// 所有源码分片共享同一个 IIFE 作用域：每个分片都能读写其它分片的顶层 function / var。
// 这里按文件分别构造 globals——其它分片的顶层声明为可写全局（跨文件会共享赋值），
// 自己声明的仍是局部变量；若自己声明的名字在其它分片里被引用，则视为「导出给同作用域
// 其它分片使用」，从 no-unused-vars 的未使用判断中排除（该规则只查真正的死变量）。
// 顶层声明重名本身由 build.js 的 checkTopLevelDeclarations 负责拦截。
function buildSrcConfigs() {
  var dirs = ["src/core", "src/modules"];
  var entries = [];
  var shared = Object.create(null);
  dirs.forEach(function (dir) {
    var abs = path.join(__dirname, dir);
    fs.readdirSync(abs).forEach(function (file) {
      if (/\.css$/.test(file)) {
        // build.js 会把 CSS 分片编译为同名全局常量（如 zhihu-base.css → WB_CSS_ZHIHU_BASE）
        var cssVar =
          "WB_CSS_" +
          file
            .replace(/\.css$/i, "")
            .replace(/[^A-Za-z0-9]+/g, "_")
            .toUpperCase();
        shared[cssVar] = true;
        return;
      }
      if (!/\.js$/.test(file)) return;
      var code = fs.readFileSync(path.join(abs, file), "utf8").replace(/\r\n/g, "\n");
      var own = declaredNames(parseFragment(code));
      entries.push({ rel: dir + "/" + file, code: code, own: own });
      Object.keys(own).forEach(function (name) {
        shared[name] = true;
      });
    });
  });
  return entries.map(function (entry) {
    var extra = { Promise: "readonly", module: "writable" };
    Object.keys(shared).forEach(function (name) {
      if (!entry.own[name]) extra[name] = "writable";
    });
    var exported = Object.keys(entry.own).filter(function (name) {
      var re = new RegExp("\\b" + escapeRegExp(name) + "\\b");
      return entries.some(function (other) {
        return other.rel !== entry.rel && re.test(other.code);
      });
    });
    var unusedOpts = { args: "none", caughtErrors: "none" };
    if (exported.length)
      unusedOpts.varsIgnorePattern = "^(" + exported.map(escapeRegExp).join("|") + ")$";
    return {
      files: [entry.rel],
      languageOptions: {
        ecmaVersion: 2022,
        sourceType: "script",
        globals: Object.assign({}, globals.browser, GM_GLOBALS, extra)
      },
      rules: Object.assign({}, js.configs.recommended.rules, {
        "no-unused-vars": ["error", unusedOpts],
        "no-empty": ["error", { allowEmptyCatch: true }],
        "no-useless-assignment": "off",
        "prefer-const": "error"
      })
    };
  });
}

module.exports = [
  {
    ignores: [
      "node_modules/**",
      ".venv/**",
      "web-customizer*.user.js",
      "dev-loaders/**",
      "src/header*.user.js",
      "src/footer.user.js",
      "diagnostic/live/scroll-jump-trace.js",
      "diagnostic/live/xq-console-diagnostic.js"
    ]
  }
].concat(buildSrcConfigs(), [
  {
    files: [
      "build.js",
      "eslint.config.js",
      "scripts/**/*.js",
      "test/**/*.js",
      "diagnostic/run-browser-test.js"
    ],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: "script",
      globals: globals.node
    },
    rules: Object.assign({}, js.configs.recommended.rules, {
      "no-unused-vars": ["error", { args: "none", caughtErrors: "none" }]
    })
  }
]);
