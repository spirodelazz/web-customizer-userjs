#!/usr/bin/env node
// 版本号以 package.json 的 version 为唯一来源：
//   - 构建时由 build.js 读取并注入各产物头部的 @version
//   - 本脚本同步更新 package.json、package-lock.json 与 README 版本徽章，
//     并在写盘前确认 CHANGELOG.md 顶部已有对应版本条目（避免只改一半）。
// 用法：npm run version:set -- 2.25.0
"use strict";

var fs = require("fs");
var path = require("path");

var ROOT = path.join(__dirname, "..");
var SEMVER_RE = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;

function validateVersion(version) {
  return typeof version === "string" && SEMVER_RE.test(version);
}

function hasChangelogEntry(changelog, version) {
  var re = new RegExp("^## \\[" + version.replace(/\./g, "\\.") + "\\]", "m");
  return re.test(changelog);
}

function updatePackageJson(text, version) {
  var pkg = JSON.parse(text);
  pkg.version = version;
  return JSON.stringify(pkg, null, 2) + "\n";
}

function updateLockJson(text, version) {
  var lock = JSON.parse(text);
  lock.version = version;
  if (lock.packages && lock.packages[""]) lock.packages[""].version = version;
  return JSON.stringify(lock, null, 2) + "\n";
}

function updateReadmeBadge(text, version) {
  var re = /(badge\/version-)([^-]+)(-0078D4\.svg)/;
  if (!re.test(text)) return null;
  return text.replace(re, "$1" + version + "$3");
}

function main() {
  var version = String(process.argv[2] || "")
    .trim()
    .replace(/^v/, "");
  if (!validateVersion(version)) {
    console.error("set-version: 请提供合法的语义化版本号，例如：npm run version:set -- 2.25.0");
    process.exit(1);
  }
  var changelogFile = path.join(ROOT, "CHANGELOG.md");
  var changelog = fs.readFileSync(changelogFile, "utf8");
  if (!hasChangelogEntry(changelog, version)) {
    console.error(
      "set-version: CHANGELOG.md 缺少 ## [" + version + "] 条目，请先补充更新日志再修改版本"
    );
    process.exit(1);
  }
  var pkgFile = path.join(ROOT, "package.json");
  var lockFile = path.join(ROOT, "package-lock.json");
  var readmeFile = path.join(ROOT, "README.md");

  var pkgText = updatePackageJson(fs.readFileSync(pkgFile, "utf8"), version);
  var readmeText = updateReadmeBadge(fs.readFileSync(readmeFile, "utf8"), version);
  if (readmeText === null) {
    console.error("set-version: README.md 缺少版本徽章（badge/version-X-0078D4.svg）");
    process.exit(1);
  }
  var lockText = fs.existsSync(lockFile)
    ? updateLockJson(fs.readFileSync(lockFile, "utf8"), version)
    : null;

  fs.writeFileSync(pkgFile, pkgText);
  fs.writeFileSync(readmeFile, readmeText);
  if (lockText !== null) fs.writeFileSync(lockFile, lockText);
  console.log(
    "set-version: 版本已设为 " +
      version +
      "（package.json、README 徽章" +
      (lockText !== null ? "、package-lock.json" : "") +
      "）；运行 node build.js 重新生成产物，头部 @version 由构建注入。"
  );
}

if (require.main === module) main();

module.exports = {
  validateVersion: validateVersion,
  hasChangelogEntry: hasChangelogEntry,
  updatePackageJson: updatePackageJson,
  updateLockJson: updateLockJson,
  updateReadmeBadge: updateReadmeBadge
};
