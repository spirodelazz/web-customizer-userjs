// 用户脚本头部加载范围门禁：平台脚本只能匹配各自站点，全站脚本保持全站匹配。
"use strict";

var test = require("node:test");
var assert = require("node:assert/strict");
var fs = require("fs");
var path = require("path");

var ROOT = path.join(__dirname, "..");

var EXPECTED_MATCHES = {
  "web-customizer-backtotop.user.js": ["*://*/*"],
  "web-customizer-bilibili.user.js": ["*://www.bilibili.com/*", "*://space.bilibili.com/*"],
  "web-customizer-douyin.user.js": ["*://*.douyin.com/*"],
  "web-customizer-markdown.user.js": ["*://*/*", "file:///*"],
  "web-customizer-ocr.user.js": ["*://*/*"],
  "web-customizer-x.user.js": ["*://*.x.com/*", "*://*.twitter.com/*"],
  "web-customizer-xueqiu.user.js": ["*://*.xueqiu.com/*"],
  "web-customizer-zhihu.user.js": ["*://*.zhihu.com/*"]
};

function readMatches(file) {
  var source = fs.readFileSync(path.join(ROOT, file), "utf8");
  var header = source.match(/^\/\/ ==UserScript==[\s\S]*?^\/\/ ==\/UserScript==/m);
  assert.ok(header, file + " 缺少用户脚本头部");
  var matches = [];
  var re = /^\/\/ @match\s+(\S+)\s*$/gm;
  var m;
  while ((m = re.exec(header[0]))) matches.push(m[1]);
  return matches;
}

test("脚本加载范围：平台脚本仅匹配目标站点，全站脚本保持全站匹配", function () {
  Object.keys(EXPECTED_MATCHES).forEach(function (file) {
    assert.deepEqual(readMatches(file), EXPECTED_MATCHES[file], file + " 的 @match 范围不符");
  });
});
