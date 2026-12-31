// 版本号单一来源相关断言：set-version 脚本的纯函数与仓库一致性。
"use strict";

var test = require("node:test");
var assert = require("node:assert/strict");
var fs = require("fs");
var path = require("path");
var versionLib = require("../scripts/set-version.js");

var ROOT = path.join(__dirname, "..");

function read(rel) {
  return fs.readFileSync(path.join(ROOT, rel), "utf8");
}

test("validateVersion：接受语义化版本，拒绝缺段 / 带 v 前缀 / 非字符串", function () {
  assert.equal(versionLib.validateVersion("2.24.1"), true);
  assert.equal(versionLib.validateVersion("1.0.0-beta.1"), true);
  assert.equal(versionLib.validateVersion("2.24"), false);
  assert.equal(versionLib.validateVersion("v2.24.0"), false);
  assert.equal(versionLib.validateVersion(""), false);
  assert.equal(versionLib.validateVersion(null), false);
});

test("hasChangelogEntry：只认顶格版本标题，不匹配正文提及", function () {
  var log = "# 更新日志\n\n## [2.25.0] - 2026-12-18\n\n- 内容\n\n## [2.24.1] - 2026-12-17\n";
  assert.equal(versionLib.hasChangelogEntry(log, "2.25.0"), true);
  assert.equal(versionLib.hasChangelogEntry(log, "2.24.1"), true);
  assert.equal(versionLib.hasChangelogEntry(log, "2.24.0"), false);
  assert.equal(versionLib.hasChangelogEntry("正文提到 [2.25.0] 不算标题", "2.25.0"), false);
});

test("updatePackageJson / updateLockJson：只改版本字段并保留其余内容", function () {
  var pkg = JSON.parse(versionLib.updatePackageJson(read("package.json"), "9.9.9"));
  assert.equal(pkg.version, "9.9.9");
  assert.equal(pkg.name, "web-customizer-userjs");
  assert.ok(pkg.devDependencies && pkg.devDependencies.eslint);
  var lock = JSON.parse(versionLib.updateLockJson(read("package-lock.json"), "9.9.9"));
  assert.equal(lock.version, "9.9.9");
  assert.equal(lock.packages[""].version, "9.9.9");
  assert.equal(lock.packages[""].name, "web-customizer-userjs");
});

test("updateReadmeBadge：替换版本徽章，缺失徽章返回 null", function () {
  var md = "![Version](https://img.shields.io/badge/version-2.24.0-0078D4.svg)\n";
  assert.equal(
    versionLib.updateReadmeBadge(md, "2.25.0"),
    "![Version](https://img.shields.io/badge/version-2.25.0-0078D4.svg)\n"
  );
  assert.equal(versionLib.updateReadmeBadge("没有徽章", "2.25.0"), null);
});

test("版本单一来源：头部源码不写 @version，全部产物注入值与 package.json 一致", function () {
  var version = JSON.parse(read("package.json")).version;
  [
    "src/header-backtotop.user.js",
    "src/header-zhihu.user.js",
    "src/header-xueqiu.user.js",
    "src/header-bilibili.user.js",
    "src/header-x.user.js",
    "src/header-douyin.user.js",
    "src/header-markdown.user.js",
    "src/header-ocr.user.js"
  ].forEach(function (file) {
    assert.equal(/^\/\/ @version\b/m.test(read(file)), false, file + " 不应手写 @version");
  });
  [
    "web-customizer-backtotop.user.js",
    "web-customizer-zhihu.user.js",
    "web-customizer-xueqiu.user.js",
    "web-customizer-bilibili.user.js",
    "web-customizer-x.user.js",
    "web-customizer-douyin.user.js",
    "web-customizer-markdown.user.js",
    "web-customizer-ocr.user.js"
  ].forEach(function (file) {
    var m = read(file).match(/^\/\/ @version\s+(\S+)/m);
    assert.ok(m, file + " 缺少 @version");
    assert.equal(m[1], version, file + " 的 @version 应与 package.json 一致");
  });
  assert.equal(versionLib.hasChangelogEntry(read("CHANGELOG.md"), version), true);
  assert.ok(read("README.md").indexOf("badge/version-" + version + "-0078D4.svg") !== -1);
});
