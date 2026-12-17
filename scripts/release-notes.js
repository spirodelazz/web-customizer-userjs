#!/usr/bin/env node
// 从 CHANGELOG.md 抽取指定版本的条目并输出到 stdout，供 release workflow 生成 Release notes。
// 用法：node scripts/release-notes.js 2.24.0（省略版本号时取 package.json 的 version）
"use strict";

var fs = require("fs");
var path = require("path");

var ROOT = path.join(__dirname, "..");

function main() {
  var version = process.argv[2];
  if (!version) {
    try {
      version = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8")).version;
    } catch (e) {
      version = "";
    }
  }
  version = String(version || "")
    .trim()
    .replace(/^v/, "");
  if (!version) {
    console.error("release-notes: 未指定版本且 package.json 缺少 version");
    process.exit(1);
  }
  var lines = fs.readFileSync(path.join(ROOT, "CHANGELOG.md"), "utf8").split(/\r?\n/);
  var start = -1,
    end = lines.length;
  for (var i = 0; i < lines.length; i++) {
    if (lines[i].indexOf("## [" + version + "]") === 0) {
      start = i + 1;
      continue;
    }
    if (start >= 0 && /^## \[[^\]]+\]/.test(lines[i])) {
      end = i;
      break;
    }
  }
  if (start < 0) {
    console.error("release-notes: CHANGELOG.md 未找到版本 " + version);
    process.exit(1);
  }
  var notes = lines.slice(start, end).join("\n").trim();
  if (!notes) {
    console.error("release-notes: 版本 " + version + " 的条目为空");
    process.exit(1);
  }
  process.stdout.write(notes + "\n");
}

main();
