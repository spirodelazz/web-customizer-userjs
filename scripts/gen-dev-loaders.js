#!/usr/bin/env node
// 生成 8 个本地开发加载器：保留原脚本的 @name / @namespace / @match / @grant，
// 用 @require file:///... 直接读取工作区最新构建产物，实现刷新页面即更新。
"use strict";

var fs = require("fs");
var path = require("path");
var pathToFileURL = require("url").pathToFileURL;

var ROOT = path.resolve(__dirname, "..");
var OUT_DIR = path.join(ROOT, "dev-loaders");
var OUTPUTS = [
  "web-customizer-backtotop.user.js",
  "web-customizer-bilibili.user.js",
  "web-customizer-douyin.user.js",
  "web-customizer-markdown.user.js",
  "web-customizer-ocr.user.js",
  "web-customizer-x.user.js",
  "web-customizer-xueqiu.user.js",
  "web-customizer-zhihu.user.js"
];

function escapeHtml(text) {
  return String(text || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function metaValue(header, key) {
  var re = new RegExp("^// @" + key + "\\s+(.+)$", "m");
  var m = header.match(re);
  return m ? m[1].trim() : "";
}

function buildLoader(out) {
  var target = path.join(ROOT, out);
  if (!fs.existsSync(target)) {
    throw new Error("找不到构建产物：" + out + "（请先运行 node build.js）");
  }
  var source = fs.readFileSync(target, "utf8");
  var match = source.match(/^\/\/ ==UserScript==\r?\n[\s\S]*?\/\/ ==\/UserScript==\r?\n?/);
  if (!match) throw new Error(out + " 缺少 UserScript 元数据块");

  var header = match[0].replace(/\r\n/g, "\n");
  if (!/^\/\/ @version\s+\S+/m.test(header)) {
    throw new Error(out + " 缺少 @version");
  }
  header = header.replace(/^\/\/ @(?:downloadURL|updateURL)\s+.*\n/gm, "");
  var requireUrl = pathToFileURL(target).href;
  header = header.replace(
    /^\/\/ ==\/UserScript==/m,
    "// @require      " + requireUrl + "\n// ==/UserScript=="
  );

  var body = [
    "",
    "// 本地开发加载器：实际代码由 Tampermonkey 通过上方 @require 读取最新构建产物。",
    "// 修改源码并执行 node build.js 后，刷新目标页面即可生效。",
    "// 首次使用需在 Chrome 扩展详情中允许 Tampermonkey 访问文件网址。",
    ""
  ].join("\n");
  return {
    name: metaValue(header, "name") || out,
    fileName: out,
    content: header + body
  };
}

function buildIndex(loaders) {
  var items = loaders
    .map(function (item) {
      return (
        '        <li><a href="./' +
        encodeURIComponent(item.fileName) +
        '">' +
        escapeHtml(item.name) +
        "</a><code>" +
        escapeHtml(item.fileName) +
        "</code></li>"
      );
    })
    .join("\n");
  return (
    "<!doctype html>\n" +
    '<html lang="zh-CN">\n' +
    "<head>\n" +
    '  <meta charset="utf-8">\n' +
    '  <meta name="viewport" content="width=device-width, initial-scale=1">\n' +
    "  <title>网页助手 · 本地开发加载器</title>\n" +
    "  <style>\n" +
    "    body{font:14px/1.7 system-ui,sans-serif;max-width:860px;margin:40px auto;padding:0 20px;color:#18191c}\n" +
    "    code{background:#f1f2f3;padding:1px 5px;border-radius:4px;margin-left:8px;color:#61666d}\n" +
    "    li{margin:8px 0}\n" +
    "    .note{background:#f7f8fa;border:1px solid #e3e5e7;border-radius:8px;padding:12px 16px}\n" +
    "  </style>\n" +
    "</head>\n" +
    "<body>\n" +
    "  <h1>网页助手 · 本地开发加载器</h1>\n" +
    '  <p class="note">首次使用：逐个点击下方链接，在 Tampermonkey 确认页完成安装或“重新安装”。每个脚本只需一次；之后执行 <code>node build.js</code> 并刷新目标网站即可加载最新构建，关闭浏览器或重启后仍然有效。</p>\n' +
    '  <p class="note">前提：在 Chrome 扩展详情中允许 Tampermonkey 访问文件网址；Tampermonkey 的“允许脚本访问本地文件”保持默认的“仅 @require/@resource”即可。</p>\n' +
    "  <ul>\n" +
    items +
    "\n  </ul>\n" +
    "</body>\n" +
    "</html>\n"
  );
}

function generate() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  var loaders = OUTPUTS.map(buildLoader);
  loaders.forEach(function (item) {
    fs.writeFileSync(path.join(OUT_DIR, item.fileName), item.content, "utf8");
  });
  fs.writeFileSync(path.join(OUT_DIR, "index.html"), buildIndex(loaders), "utf8");
  return loaders;
}

if (require.main === module) {
  try {
    var generated = generate();
    console.log("已生成 " + generated.length + " 个开发加载器：" + OUT_DIR);
    generated.forEach(function (item) {
      console.log("  - " + item.fileName);
    });
  } catch (e) {
    console.error(e.message);
    process.exitCode = 1;
  }
}

module.exports = { generate: generate, OUTPUTS: OUTPUTS };
