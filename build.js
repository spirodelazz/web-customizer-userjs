#!/usr/bin/env node
// 按固定顺序拼接 src/ 源文件，生成 web-customizer.user.js。
// 所有源文件共享同一个 IIFE 作用域（无模块系统），构建只做文本拼接：
// 改了 src/ 之后运行 `node build.js` 重新生成产物，产物需一并提交。
// 拼接前后做一遍断言（元数据位置、分片自洽、模块 id 唯一、hosts 形态、语法），
// 把「以前只靠人工纪律」的几个约束变成构建失败。
"use strict";

var fs = require("fs");
var path = require("path");

var ROOT = __dirname;
var OUT = path.join(ROOT, "web-customizer.user.js");

// 顺序即作用域声明顺序；框架/基建在前，模块居中，面板与初始化收尾
var PARTS = [
  "src/header.user.js",
  "src/core/util.js",
  "src/core/registry.js",
  "src/core/scheduler.js",
  "src/core/ui.js",
  "src/modules/back-to-top.js",
  "src/modules/bili-core.js",
  "src/modules/bili-pod.js",
  "src/modules/bili-list.js",
  "src/modules/bili-space.js",
  "src/modules/xueqiu-wide.js",
  "src/modules/xueqiu-nav.js",
  "src/modules/x-sidebar.js",
  "src/core/panel.js",
  "src/core/init.js",
  "src/footer.user.js"
];

function fail(msg) {
  console.error("build: " + msg);
  process.exit(1);
}

var texts = PARTS.map(function (rel) {
  var abs = path.join(ROOT, rel);
  if (!fs.existsSync(abs)) fail("缺少分片：" + rel);
  // 行尾归一：编辑器在 Windows 上可能把某个源文件写成 CRLF，混进产物就是混合
  // 行尾，Windows 与 CI 构建出的字节也不同（CI 的 git diff 校验会失败）
  var src = fs.readFileSync(abs, "utf8").replace(/\r\n/g, "\n");
  if (src.indexOf("\r") !== -1) fail(rel + " 里还有孤立的 CR 字符");
  if (!/\n$/.test(src)) fail(rel + " 结尾没有换行（拼接时会和下一个分片粘成一行）");
  return src;
});

// 元数据必须严格从第一行开始，否则 Tampermonkey 不识别
if (texts[0].indexOf("// ==UserScript==") !== 0) {
  fail("第一个分片必须以 // ==UserScript== 开头");
}

var out = texts.join("");

// 模块 id 唯一：重复会互相覆盖配置命名空间
var ids = [];
var idRe = /defineModule\(\{\s*id:\s*"([A-Za-z0-9_]+)"/g;
var m;
while ((m = idRe.exec(out))) ids.push(m[1]);
if (!ids.length) fail("没有解析到任何 defineModule({ id: ... })");
ids.forEach(function (id) {
  if (ids.indexOf(id) !== ids.lastIndexOf(id)) fail("模块 id 重复：" + id);
});

// hosts 必须是域名形态：拼错比不写更糟（模块在真实站点静默永不生效）
var hostRe = /hosts:\s*\[([^\]]*)\]/g;
var hostOk = /^(\*|(\*\.)?[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+)$/i;
while ((m = hostRe.exec(out))) {
  m[1].split(",").forEach(function (raw) {
    var h = raw.trim().replace(/^["']|["']$/g, "").trim();
    if (!h) fail("hosts 里有空项");
    if (!hostOk.test(h)) fail("hosts 项不是合法域名：" + h);
  });
}

// 编译一遍：语法错误在这里就暴露，不用等 CI 的 node --check
try {
  new Function(out);
} catch (e) {
  fail("产物语法错误：" + e.message);
}

fs.writeFileSync(OUT, out);
console.log("build: wrote " + path.relative(process.cwd(), OUT) +
  " (" + out.length + " chars from " + PARTS.length + " parts, " +
  ids.length + " modules: " + ids.join(", ") + ")");
