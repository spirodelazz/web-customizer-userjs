#!/usr/bin/env node
// 按固定顺序拼接 src/ 源文件，生成通用回到顶部与各平台独立脚本：
//   web-customizer-backtotop.user.js  通用回到顶部：backToTop（全站）
//   web-customizer-bilibili.user.js   B站专版：biliRandom、biliWide
//   web-customizer-xueqiu.user.js     雪球专版：xueqiuWide（含精简左侧导航）
//   web-customizer-x.user.js          X 专版：xSidebarHide
//   web-customizer-douyin.user.js     抖音专版：douyinWide
//   web-customizer-zhihu.user.js      知乎专版：zhihuWide
//   web-customizer-markdown.user.js   独立脚本：Markdown 渲染阅读器（不接入模块化框架，单文件主体直接装配）
//   web-customizer-ocr.user.js        独立脚本：验证码 OCR（PP-OCRv6_tiny_rec ONNX 本地推理）
// 所有源文件共享同一个 IIFE 作用域（无模块系统），构建只做文本拼接：
// 改了 src/ 之后运行 `node build.js` 重新生成全部产物，产物需一并提交。
// 拼接前后做一遍断言（元数据位置、分片自洽、顶层声明不重名、样式表 id 不重复、
// 模块 id 唯一且与目标清单一致、hosts 形态、模块声明自检、版本与 README/CHANGELOG
// 一致、诊断底座默认配置与模块 defaults 一致、文档模块表与 defineModule 一致、语法、
// 每个目标独立 no-undef 引用检查），
// 把「以前只靠人工纪律」的约束变成构建失败。
"use strict";

var fs = require("fs");
var path = require("path");
var vm = require("vm");
var Linter = require("eslint").Linter;
var globals = require("globals");
var moduleDocs = require("./scripts/module-docs.js");
var moduleSpecs = require("./scripts/module-specs.js");

var ROOT = __dirname;
var SEMVER_RE = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;
var PROGRAM_VERSION = readPackageVersion();

function readPackageVersion() {
  var pkg;
  try {
    pkg = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8"));
  } catch (e) {
    fail("package.json 解析失败：" + e.message);
  }
  if (typeof pkg.version !== "string" || !SEMVER_RE.test(pkg.version)) {
    fail("package.json 的 version 缺失或不是合法语义化版本号：" + JSON.stringify(pkg.version));
  }
  return pkg.version;
}

// 框架分片的规范顺序（顺序即作用域声明顺序）。
// 每个脚本都是完整自包含的独立模板，因此只拼接自己真正用到的可选分片：
// 首屏预注入 / 共享调度 / 路由订阅 / 几何识别不会无差别塞进每个产物。
var CORE_ORDER = [
  "src/core/util.js",
  "src/core/registry.js",
  "src/core/diagnostics.js",
  "src/core/early-boot.js",
  "src/core/timing.js",
  "src/core/scheduler.js",
  "src/core/route-watch.js",
  "src/core/layout-geometry.js",
  "src/core/styles.js",
  "src/core/ui.js"
];
// 每个目标都必须具备的基础分片
var CORE_REQUIRED = [
  "src/core/util.js",
  "src/core/registry.js",
  "src/core/diagnostics.js",
  "src/core/timing.js",
  "src/core/styles.js",
  "src/core/ui.js"
];
// 可选核心能力：由各目标的 core 字段按需声明
var CORE_OPTIONAL = {
  earlyBoot: "src/core/early-boot.js",
  scheduler: "src/core/scheduler.js",
  routes: "src/core/route-watch.js",
  geometry: "src/core/layout-geometry.js"
};
// 可选 CSS 分片：只有声明的目标携带；其它目标在头部后补一个空串常量，
// 让共享代码里的常量引用始终有定义（构建期 no-undef 与运行期都成立）。
var OPTIONAL_CSS = {
  "src/modules/back-to-top.css": "WB_CSS_BACK_TO_TOP"
};

// 目标实际需要的框架分片：基础分片 + 声明的可选分片，按规范顺序过滤
function corePartsFor(target) {
  var enabled = Object.create(null);
  CORE_REQUIRED.forEach(function (rel) {
    enabled[rel] = true;
  });
  (target.core || []).forEach(function (key) {
    var rel = CORE_OPTIONAL[key];
    if (!rel) fail(target.out + "：未知的可选核心分片 " + key);
    enabled[rel] = true;
  });
  return CORE_ORDER.filter(function (rel) {
    return enabled[rel];
  });
}
var TAIL_PARTS = [
  "src/core/panel.js",
  "src/core/panel-config.js",
  "src/core/init.js",
  "src/footer.user.js"
];

// 构建目标清单：每个目标声明产物、头部元数据分片、专属模块分片与应注册的模块 id。
// 每个脚本只包含对应模块，@match 由头部文件限定作用域。
var TARGETS = [
  {
    id: "backtotop",
    out: "web-customizer-backtotop.user.js",
    header: "src/header-backtotop.user.js",
    // 回到顶部只有 UI 与滚动逻辑：不需要调度器 / 路由 / 几何识别 / 首屏注入
    core: [],
    parts: ["src/modules/back-to-top.css", "src/modules/back-to-top.js"],
    modules: ["backToTop"],
    needsUnsafeWindow: false
  },
  {
    id: "bilibili",
    out: "web-customizer-bilibili.user.js",
    header: "src/header-bilibili.user.js",
    // 视频页首屏注入 + 随机播放的 DOM 变更订阅 + 站内换集路由
    core: ["earlyBoot", "scheduler", "routes"],
    parts: [
      "src/modules/bili-util.js",
      "src/modules/bili-core.js",
      "src/modules/bili-pod.js",
      "src/modules/bili-list.js",
      "src/modules/bili-space.js",
      "src/modules/bili-wide.js"
    ],
    modules: ["biliRandom", "biliWide"],
    needsUnsafeWindow: true
  },
  {
    id: "xueqiu",
    out: "web-customizer-xueqiu.user.js",
    header: "src/header-xueqiu.user.js",
    // 雪球是服务端渲染页面：不需要首屏预注入与路由订阅，保留调度与随机类名兜底
    core: ["scheduler", "geometry"],
    // 共享选择器（xueqiu-common.js）必须排在雪球各分片之前；导航精简分片并入
    // 同一个 xueqiuWide 模块，不再单独注册模块 / 提供独立面板开关
    parts: [
      "src/modules/xueqiu-common.js",
      "src/modules/xueqiu-util.js",
      "src/modules/xueqiu-wide.js",
      "src/modules/xueqiu-nav.js"
    ],
    modules: ["xueqiuWide"],
    needsUnsafeWindow: false
  },
  {
    id: "x",
    out: "web-customizer-x.user.js",
    header: "src/header-x.user.js",
    // 纯 CSS 方案：只需首屏预注入，无调度器 / 路由 / 几何识别
    core: ["earlyBoot"],
    parts: ["src/modules/x-sidebar.js"],
    modules: ["xSidebarHide"],
    needsUnsafeWindow: false
  },
  {
    id: "douyin",
    out: "web-customizer-douyin.user.js",
    header: "src/header-douyin.user.js",
    // 首屏预注入 + 推广入口延迟渲染的 DOM 变更订阅；无路由与几何识别
    core: ["earlyBoot", "scheduler"],
    parts: [
      "src/modules/douyin-util.js",
      "src/modules/douyin-mix.js",
      "src/modules/douyin-wide.js"
    ],
    modules: ["douyinWide"],
    needsUnsafeWindow: false
  },
  {
    id: "zhihu",
    out: "web-customizer-zhihu.user.js",
    header: "src/header-zhihu.user.js",
    // 首屏预注入 + 统一调度 + 路由订阅 + 随机类名几何兜底
    core: ["earlyBoot", "scheduler", "routes", "geometry"],
    parts: [
      "src/modules/zhihu-contract.js",
      "src/modules/zhihu-base.css",
      "src/modules/zhihu-width.css",
      "src/modules/zhihu-filter.css",
      "src/modules/zhihu-style.js",
      "src/modules/zhihu-shell.js",
      "src/modules/zhihu-route.js",
      "src/modules/zhihu-apply.js",
      "src/modules/zhihu-filter-util.js",
      "src/modules/zhihu-filter.js",
      "src/modules/zhihu-enhance.js",
      "src/modules/zhihu-diag.js",
      "src/modules/zhihu-wide.js"
    ],
    modules: ["zhihuWide"],
    needsUnsafeWindow: true
  }
];

// 独立脚本：不接入模块化框架，主体为单个完整 IIFE，只校验头部元数据、语法、未声明标识符与版本一致性
var STANDALONE_TARGETS = [
  {
    id: "markdown",
    out: "web-customizer-markdown.user.js",
    header: "src/header-markdown.user.js",
    part: "src/standalone/markdown-reader.js",
    needsUnsafeWindow: true
  },
  {
    id: "ocr",
    out: "web-customizer-ocr.user.js",
    header: "src/header-ocr.user.js",
    part: "src/standalone/ocr-captcha.js",
    needsUnsafeWindow: false
  }
];

function fail(msg) {
  console.error("build: " + msg);
  process.exit(1);
}

// 源码目录里的模块分片必须被至少一个构建目标引用，避免新增文件忘记接入或残留废弃分片
function checkSourceCoverage() {
  var dir = path.join(ROOT, "src", "modules");
  if (!fs.existsSync(dir)) return;
  var used = Object.create(null);
  TARGETS.forEach(function (target) {
    (target.parts || []).forEach(function (rel) {
      used[rel] = true;
    });
  });
  fs.readdirSync(dir).forEach(function (name) {
    if (!/\.(js|css)$/i.test(name)) return;
    var rel = "src/modules/" + name;
    if (!used[rel]) fail("源码分片未被任何构建目标引用：" + rel);
  });
}

// CSS 分片（如 zhihu-base.css）编译为同名 JS 字符串常量（WB_CSS_ZHIHU_BASE），
// 与 JS 分片共享同一 IIFE 作用域，构建期即可做语法 / 重名检查
function cssVarName(rel) {
  var base = path.basename(rel).replace(/\.css$/i, "");
  return "WB_CSS_" + base.replace(/[^A-Za-z0-9]+/g, "_").toUpperCase();
}

function readPart(rel) {
  var abs = path.join(ROOT, rel);
  if (!fs.existsSync(abs)) fail("缺少分片：" + rel);
  // 行尾归一：编辑器在 Windows 上可能把某个源文件写成 CRLF，混进产物就是混合
  // 行尾，Windows 与 CI 构建出的字节也不同（CI 的 git diff 校验会失败）
  var src = fs.readFileSync(abs, "utf8").replace(/\r\n/g, "\n");
  if (src.indexOf("\r") !== -1) fail(rel + " 里还有孤立的 CR 字符");
  if (!/\n$/.test(src)) fail(rel + " 结尾没有换行（拼接时会和下一个分片粘成一行）");
  if (/\.css$/i.test(rel)) {
    return "  var " + cssVarName(rel) + " = " + JSON.stringify(src) + ";\n";
  }
  return src;
}

// 版本号唯一来源是 package.json 的 version：头部源码不手写 @version，
// 构建时注入到 @namespace 下一行（保持各头部原有元数据顺序）。
function injectVersion(header, rel, version) {
  if (/^\/\/ @version\b/m.test(header)) {
    fail(rel + "：头部源码不应手写 @version，版本由 package.json 的 version 在构建时注入");
  }
  var nsRe = /^\/\/ @namespace\s+.*$/m;
  if (!nsRe.test(header)) fail(rel + "：缺少 @namespace");
  return header.replace(nsRe, function (line) {
    return line + "\n// @version      " + version;
  });
}

function assemble(target) {
  var rels = [target.header].concat(corePartsFor(target), target.parts, TAIL_PARTS);
  var texts = rels.map(readPart);
  if (texts[0].indexOf("// ==UserScript==") !== 0) {
    fail(target.out + "：第一个分片必须以 // ==UserScript== 开头");
  }
  texts[0] = injectVersion(texts[0], target.header, PROGRAM_VERSION);
  Object.keys(OPTIONAL_CSS).forEach(function (rel) {
    if (rels.indexOf(rel) >= 0) return;
    texts[0] += "  var " + OPTIONAL_CSS[rel] + ' = "";\n';
  });
  return { rels: rels, texts: texts, code: texts.join("") };
}

// 独立脚本装配：头部元数据注入版本号后与主体直接拼接，不带上模块化框架的公共分片
function assembleStandalone(target) {
  var rels = [target.header, target.part];
  var texts = rels.map(readPart);
  if (texts[0].indexOf("// ==UserScript==") !== 0) {
    fail(target.out + "：第一个分片必须以 // ==UserScript== 开头");
  }
  if (texts[1].indexOf("// ==UserScript==") === 0) {
    fail(target.out + "：独立脚本主体不应重复声明 UserScript 头部：" + target.part);
  }
  texts[0] = injectVersion(texts[0], target.header, PROGRAM_VERSION);
  return { rels: rels, texts: texts, code: texts.join("") };
}

// 元数据自查：脚本名非空、下载 / 更新地址指向自己的产物文件、声明了 @match、
// 权限 / 运行时机最小化门禁（只允许白名单 @grant，强制 document-start / noframes / MIT）
var REQUIRED_GRANTS = ["GM_getValue", "GM_setValue", "GM_registerMenuCommand"];
// GM_xmlhttpRequest 仅 Markdown 渲染阅读器脚本使用：读取同目录索引与 GitHub raw 公开目录（@connect api.github.com）
var ALLOWED_GRANTS = [
  "GM_getValue",
  "GM_setValue",
  "GM_registerMenuCommand",
  "GM_xmlhttpRequest",
  "unsafeWindow"
];
function checkHeader(target, header) {
  if (!/^\/\/ @name\s+\S+/m.test(header)) fail(target.out + "：缺少 @name");
  if (!/^\/\/ @match\s+\S+/m.test(header)) fail(target.out + "：缺少 @match");
  var urlRe = new RegExp(
    "^// @(?:downloadURL|updateURL)\\s+\\S+/" +
      target.out.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") +
      "\\s*$",
    "m"
  );
  if (!urlRe.test(header)) {
    fail(target.out + "：@downloadURL / @updateURL 必须指向 " + target.out);
  }
  if (!/^\/\/ @run-at\s+document-start\s*$/m.test(header)) {
    fail(target.out + "：@run-at 必须为 document-start");
  }
  if (!/^\/\/ @noframes\s*$/m.test(header)) fail(target.out + "：缺少 @noframes");
  if (!/^\/\/ @license\s+MIT\s*$/m.test(header)) fail(target.out + "：@license 必须为 MIT");
  var grants = [];
  var re = /^\/\/ @grant\s+(\S+)\s*$/gm;
  var m;
  while ((m = re.exec(header))) grants.push(m[1]);
  grants.forEach(function (g) {
    if (ALLOWED_GRANTS.indexOf(g) < 0) fail(target.out + "：不允许的 @grant：" + g);
    if (grants.indexOf(g) !== grants.lastIndexOf(g)) fail(target.out + "：重复的 @grant：" + g);
  });
  REQUIRED_GRANTS.forEach(function (g) {
    if (grants.indexOf(g) < 0) fail(target.out + "：缺少必需的 @grant：" + g);
  });
  var hasUnsafeWindow = grants.indexOf("unsafeWindow") >= 0;
  if (target.needsUnsafeWindow && !hasUnsafeWindow) {
    fail(target.out + "：该目标需要页面世界权限，必须声明 @grant unsafeWindow");
  }
  if (!target.needsUnsafeWindow && hasUnsafeWindow) {
    fail(target.out + "：该目标不需要页面世界权限，不允许声明 @grant unsafeWindow");
  }
}

// 模块 id 唯一，且与目标清单一一对应（防止独立脚本误带其它模块）
var MODULE_ID_RE = /defineModule\(\{\s*id:\s*"([A-Za-z0-9_]+)"/g;
function parseModuleIds(code) {
  var ids = [];
  var re = new RegExp(MODULE_ID_RE.source, "g");
  var m;
  while ((m = re.exec(code))) ids.push(m[1]);
  return ids;
}
function checkModuleManifest(target, code) {
  var ids = parseModuleIds(code);
  if (!ids.length) fail(target.out + "：没有解析到任何 defineModule({ id: ... })");
  ids.forEach(function (id) {
    if (ids.indexOf(id) !== ids.lastIndexOf(id)) fail(target.out + "：模块 id 重复：" + id);
  });
  var expected = target.modules.slice().sort();
  var actual = ids.slice().sort();
  if (expected.join(",") !== actual.join(",")) {
    fail(
      target.out +
        "：模块清单不一致（期望 " +
        expected.join(", ") +
        "，实际 " +
        actual.join(", ") +
        "）"
    );
  }
}

// hosts 必须是域名形态：拼错比不写更糟（模块在真实站点静默永不生效）
function checkHosts(target, code) {
  var hostRe = /hosts:\s*\[([^\]]*)\]/g;
  var hostOk = /^(\*|(\*\.)?[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+)$/i;
  var m;
  while ((m = hostRe.exec(code))) {
    m[1].split(",").forEach(function (raw) {
      var h = raw
        .trim()
        .replace(/^["']|["']$/g, "")
        .trim();
      if (!h) fail(target.out + "：hosts 里有空项");
      if (!hostOk.test(h)) fail(target.out + "：hosts 项不是合法域名：" + h);
    });
  }
}

// 编译一遍：语法错误在这里就暴露，不用等 CI 的 node --check
function checkSyntax(target, code) {
  try {
    new Function(code);
  } catch (e) {
    fail(target.out + "：产物语法错误：" + e.message);
  }
}

// 每个目标独立检查未声明标识符：所有分片共享 IIFE 作用域时，ESLint 的单文件
// 配置会把全部源码分片的声明都当成全局可用；这里针对真实产物再跑一次 no-undef，
// 可拦住「某专版引用了未打入该产物的符号」这类只在运行时暴露的问题。
var TARGET_BROWSER_GLOBALS = Object.assign({}, globals.browser, {
  GM_getValue: "readonly",
  GM_setValue: "readonly",
  GM_registerMenuCommand: "readonly",
  GM_info: "readonly",
  GM_xmlhttpRequest: "readonly",
  unsafeWindow: "readonly",
  module: "writable"
});
function checkTargetReferences(target, code) {
  var linter = new Linter();
  var messages = linter.verify(
    code,
    {
      languageOptions: {
        ecmaVersion: 2022,
        sourceType: "script",
        globals: TARGET_BROWSER_GLOBALS
      },
      rules: { "no-undef": "error" }
    },
    { filename: target.out }
  );
  var errors = messages.filter(function (m) {
    return m.ruleId === "no-undef";
  });
  if (errors.length) {
    fail(
      target.out +
        "：存在未声明标识符：" +
        errors
          .map(function (m) {
            return "第 " + m.line + " 行 " + m.message;
          })
          .join("；")
    );
  }
}

// 顶层声明不重名：所有分片共享同一个 IIFE 作用域，重复的 function / var / let / const 会静默覆盖。
// 源文件顶层声明统一两空格缩进（嵌套声明缩进更深），按此收集并查重。
function checkTopLevelDeclarations(target, rels, texts) {
  var seen = Object.create(null);
  for (var i = 0; i < texts.length; i++) {
    var re = /^ {2}(?:function|var|let|const)\s+([A-Za-z_$][\w$]*)/gm;
    var m;
    while ((m = re.exec(texts[i]))) {
      var name = m[1];
      if (seen[name])
        fail(target.out + "：顶层声明重名：" + name + "（" + seen[name] + " 与 " + rels[i] + "）");
      seen[name] = rels[i];
    }
  }
}

// 注入页面的样式表 id 不重复（重复会导致一张样式被另一模块的清理逻辑误删）
function checkStyleIds(target, code) {
  var re = /\bvar\s+([A-Za-z0-9_]*(?:STYLE|DYN)_ID)\s*=\s*"([^"]+)"/g;
  var seen = Object.create(null);
  var count = 0;
  var m;
  while ((m = re.exec(code))) {
    count++;
    if (seen[m[2]])
      fail(target.out + "：样式表 id 重复：" + m[2] + "（" + seen[m[2]] + " 与 " + m[1] + "）");
    seen[m[2]] = m[1];
  }
  if (!count) fail(target.out + "：没有解析到任何样式表 id 声明");
  var host = code.match(/\bvar HOST_ID\s*=\s*"([^"]+)"/);
  if (host && seen[host[1]]) fail(target.out + "：样式表 id 与宿主 id 冲突：" + host[1]);
}

// 模块声明自检：在隔离上下文里执行产物（不触碰真实页面 / 存储）取出真实模块声明，
// 再用构建期的 scripts/module-specs.js 校验 settings 与 defaults 的对应关系及控件类型。
// 校验逻辑不进入产物：每个脚本都是独立模板，不为一次性构建检查付运行期体积。
function checkModuleSpecs(target, code) {
  var probe = code.replace(/\}\)\(\);\s*$/, function () {
    return "  globalThis.__wbDefs = MODULE_DEFS;\n})();\n";
  });
  if (probe === code) fail(target.out + "：产物结尾不是预期的 IIFE 收尾，无法执行模块声明自检");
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
    GM_info: { script: { version: "build" } },
    setTimeout: setTimeout,
    clearTimeout: clearTimeout,
    setInterval: setInterval,
    clearInterval: clearInterval,
    requestAnimationFrame: function () {}
  };
  sandbox.window = sandbox;
  try {
    vm.runInNewContext(probe, sandbox, { filename: target.out });
  } catch (e) {
    fail(target.out + "：模块声明自检执行失败：" + e.message);
  }
  var defs = sandbox.__wbDefs;
  if (!Array.isArray(defs) || !defs.length) fail(target.out + "：模块声明自检没有拿到任何模块定义");
  var errs = moduleSpecs.validateModuleSpecs(defs);
  if (errs.length) fail(target.out + "：模块声明校验失败：\n  - " + errs.join("\n  - "));
  return defs;
}

// 版本号全书一致：各产物注入的 @version 等于 package.json 的 version，
// 且与 README 徽章、CHANGELOG 首条一致（package.json 是唯一手写来源）
function checkVersionConsistency(headers) {
  var version = PROGRAM_VERSION;
  headers.forEach(function (item) {
    var vm = item.text.match(/^\/\/ @version\s+(\S+)/m);
    if (!vm) fail(item.out + "：缺少 @version");
    if (vm[1] !== version) {
      fail("版本不一致：" + item.out + " @version=" + vm[1] + "，package.json version=" + version);
    }
  });
  var readme = fs.readFileSync(path.join(ROOT, "README.md"), "utf8");
  var badge = readme.match(/badge\/version-(.+?)-[0-9a-fA-F]{6}\.svg/);
  if (!badge) fail("README.md 缺少版本徽章（badge/version-X-xxxxxx.svg）");
  if (badge[1] !== version)
    fail("版本不一致：package.json version=" + version + "，README 徽章=" + badge[1]);
  var changelog = fs.readFileSync(path.join(ROOT, "CHANGELOG.md"), "utf8");
  var first = changelog.match(/^## \[([^\]]+)\]/m);
  if (!first) fail("CHANGELOG.md 没有版本条目");
  if (first[1] !== version)
    fail("版本不一致：package.json version=" + version + "，CHANGELOG 首条=" + first[1]);
  return version;
}

// 脚本名唯一：通用回到顶部与各平台专版需能被 Tampermonkey 区分成独立脚本
function checkUniqueNames(headers) {
  var seen = Object.create(null);
  headers.forEach(function (item) {
    var m = item.text.match(/^\/\/ @name\s+(.+?)\s*$/m);
    var name = m ? m[1] : "";
    if (seen[name]) fail("脚本名重复：" + name + "（" + seen[name] + " 与 " + item.out + "）");
    seen[name] = item.out;
  });
}

// 诊断底座 diagnostic/_harness.py 的 DEFAULT_CONFIG 与构建产物的模块默认值一致：
// 不一致时本地浏览器冒烟测到的是另一份默认配置，可能掩盖真实安装问题
function sameValue(a, b) {
  if (a === b) return true;
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) return false;
    for (var i = 0; i < a.length; i++) if (!sameValue(a[i], b[i])) return false;
    return true;
  }
  if (a && b && typeof a === "object" && typeof b === "object") {
    var ak = Object.keys(a),
      bk = Object.keys(b);
    if (ak.length !== bk.length) return false;
    for (var j = 0; j < ak.length; j++) {
      if (!Object.prototype.hasOwnProperty.call(b, ak[j])) return false;
      if (!sameValue(a[ak[j]], b[ak[j]])) return false;
    }
    return true;
  }
  return false;
}

function readHarnessDefaults() {
  var file = path.join(ROOT, "diagnostic", "_harness.py");
  if (!fs.existsSync(file)) fail("缺少 diagnostic/_harness.py");
  var src = fs.readFileSync(file, "utf8");
  var key = "DEFAULT_CONFIG = ";
  var idx = src.indexOf(key);
  if (idx < 0) fail("diagnostic/_harness.py 缺少 DEFAULT_CONFIG");
  var start = src.indexOf("{", idx + key.length);
  if (start < 0) fail("diagnostic/_harness.py DEFAULT_CONFIG 缺少对象字面量");
  var depth = 0,
    end = -1;
  for (var k = start; k < src.length; k++) {
    if (src[k] === "{") depth++;
    else if (src[k] === "}") {
      depth--;
      if (depth === 0) {
        end = k;
        break;
      }
    }
  }
  if (end < 0) fail("diagnostic/_harness.py DEFAULT_CONFIG 括号不匹配");
  var literal = src
    .slice(start, end + 1)
    .replace(/\bTrue\b/g, "true")
    .replace(/\bFalse\b/g, "false")
    .replace(/\bNone\b/g, "null");
  try {
    return JSON.parse(literal);
  } catch (e) {
    fail("diagnostic/_harness.py DEFAULT_CONFIG 解析失败：" + e.message);
  }
}

var HARNESS_DEFAULTS = null;
function checkHarnessDefaults(target, defs) {
  if (!HARNESS_DEFAULTS) HARNESS_DEFAULTS = readHarnessDefaults();
  var modules = HARNESS_DEFAULTS && HARNESS_DEFAULTS.modules;
  if (!modules || typeof modules !== "object") {
    fail("diagnostic/_harness.py DEFAULT_CONFIG 缺少 modules");
  }
  defs.forEach(function (def) {
    if (!Object.prototype.hasOwnProperty.call(modules, def.id)) {
      fail(target.out + "：diagnostic/_harness.py DEFAULT_CONFIG 缺少模块：" + def.id);
    }
    var saved = modules[def.id] || {};
    var defaults = def.defaults || {};
    Object.keys(defaults).forEach(function (key) {
      if (!Object.prototype.hasOwnProperty.call(saved, key)) {
        fail(
          target.out + "：diagnostic/_harness.py DEFAULT_CONFIG." + def.id + " 缺少默认字段：" + key
        );
      }
      if (!sameValue(saved[key], defaults[key])) {
        fail(
          target.out +
            "：diagnostic/_harness.py DEFAULT_CONFIG." +
            def.id +
            "." +
            key +
            " 与模块默认值不一致（" +
            JSON.stringify(saved[key]) +
            " vs " +
            JSON.stringify(defaults[key]) +
            "）"
        );
      }
    });
    Object.keys(saved).forEach(function (key) {
      if (key === "enabled" || key === "blacklist") return; // 运行配置字段，不属于模块 defaults
      if (!Object.prototype.hasOwnProperty.call(defaults, key)) {
        fail(
          target.out +
            "：diagnostic/_harness.py DEFAULT_CONFIG." +
            def.id +
            " 有模块未声明的字段：" +
            key
        );
      }
    });
  });
}

// 所有目标模块并集必须覆盖诊断底座 DEFAULT_CONFIG，且没有多余模块
function checkHarnessModuleCoverage(defs) {
  var modules = HARNESS_DEFAULTS && HARNESS_DEFAULTS.modules;
  if (!modules || typeof modules !== "object") return;
  var known = Object.create(null);
  defs.forEach(function (def) {
    known[def.id] = true;
  });
  Object.keys(modules).forEach(function (id) {
    if (!known[id]) {
      fail("diagnostic/_harness.py DEFAULT_CONFIG 有未注册模块：" + id);
    }
  });
}

// docs/settings.md 的模块总览 / 设置表由 defineModule 生成：文档与代码漂移时构建直接失败
function checkModuleDocs(defs) {
  var file = path.join(ROOT, "docs", "settings.md");
  if (!fs.existsSync(file)) fail("缺少 docs/settings.md");
  var text = fs.readFileSync(file, "utf8");
  var current = moduleDocs.extractSection(text);
  if (current === null) {
    fail(
      "docs/settings.md 缺少模块表标记 " + moduleDocs.MARKER_START + " / " + moduleDocs.MARKER_END
    );
  }
  var expected = moduleDocs.renderModuleDocs(defs);
  if (current !== expected) {
    fail("docs/settings.md 的模块与设置表与 defineModule 不一致，请运行 npm run docs:gen 后提交");
  }
}

// 构建全部目标
var headers = [];
var outputs = [];
var allDefs = [];
checkSourceCoverage();
TARGETS.forEach(function (target) {
  var bundle = assemble(target);
  var headerText = bundle.texts[0];
  headers.push({ out: target.out, text: headerText });
  checkHeader(target, headerText);
  checkModuleManifest(target, bundle.code);
  checkHosts(target, bundle.code);
  checkSyntax(target, bundle.code);
  checkTargetReferences(target, bundle.code);
  checkTopLevelDeclarations(target, bundle.rels, bundle.texts);
  checkStyleIds(target, bundle.code);
  var defs = checkModuleSpecs(target, bundle.code);
  checkHarnessDefaults(target, defs);
  allDefs = allDefs.concat(defs);
  outputs.push({ target: target, code: bundle.code, standalone: false });
});
STANDALONE_TARGETS.forEach(function (target) {
  var bundle = assembleStandalone(target);
  var headerText = bundle.texts[0];
  headers.push({ out: target.out, text: headerText });
  checkHeader(target, headerText);
  checkSyntax(target, bundle.code);
  checkTargetReferences(target, bundle.code);
  outputs.push({ target: target, code: bundle.code, standalone: true });
});
checkUniqueNames(headers);
checkHarnessModuleCoverage(allDefs);
checkModuleDocs(allDefs);
var version = checkVersionConsistency(headers);

outputs.forEach(function (item) {
  fs.writeFileSync(path.join(ROOT, item.target.out), item.code);
});
console.log(
  "build: v" +
    version +
    " wrote " +
    outputs.length +
    " userscripts:\n" +
    outputs
      .map(function (item) {
        var detail = item.standalone
          ? "standalone"
          : item.target.modules.length + " modules: " + item.target.modules.join(", ");
        return "  - " + item.target.out + " (" + item.code.length + " chars, " + detail + ")";
      })
      .join("\n")
);
