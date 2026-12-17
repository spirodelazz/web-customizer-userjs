#!/usr/bin/env node
// 为浏览器冒烟脚本挑选装有 playwright 的 Python 解释器，依次运行 diagnostic/test-*.py。
// Windows 上常同时装有多个 Python（py / python 指向不同版本），直接写死某个命令容易跑到没装依赖的那个。
"use strict";

var cp = require("child_process");
var fs = require("fs");
var path = require("path");

// 只跑基于本地夹具的冒烟回归；diagnostic/ 下其它脚本（线上巡检 / 手动诊断 / 多依赖）
// 不自动运行。新增冒烟脚本时加入本列表。
var tests = [
  "test-layout-geometry.py",
  "test-module-lifecycle.py",
  "test-mutation-filter.py",
  "test-ui-preferences.py",
  "test-platform-scripts.py"
];
tests.forEach(function (f) {
  if (!fs.existsSync(path.join(__dirname, f))) {
    console.error("test:browser: 缺少冒烟脚本 diagnostic/" + f);
    process.exit(1);
  }
});

var candidates = process.platform === "win32"
  ? [["py", ["-3.12"]], ["py", ["-3"]], ["python", []], ["python3", []]]
  : [["python3", []], ["python", []], ["py", ["-3"]], ["py", ["-3.12"]]];

function hasPlaywright(cmd, pre) {
  var r = cp.spawnSync(cmd, pre.concat(["-c", "import playwright"]), { stdio: "ignore" });
  return !r.error && r.status === 0;
}

for (var i = 0; i < candidates.length; i++) {
  var cmd = candidates[i][0];
  var pre = candidates[i][1];
  if (!hasPlaywright(cmd, pre)) continue;
  for (var j = 0; j < tests.length; j++) {
    console.log("\n=== " + tests[j] + " ===");
    var run = cp.spawnSync(cmd, pre.concat([path.join(__dirname, tests[j])]), { stdio: "inherit" });
    if (run.error) {
      console.error("test:browser: 无法启动 " + cmd + "：" + run.error.message);
      process.exit(1);
    }
    if (run.status !== 0) process.exit(run.status === null ? 1 : run.status);
  }
  process.exit(0);
}

console.error("test:browser: 未找到装有 playwright 的 Python（pip install playwright 后重试）");
process.exit(1);
