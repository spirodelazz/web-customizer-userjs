#!/usr/bin/env node
// 为浏览器冒烟脚本挑选装有 playwright 的 Python 解释器，依次运行 diagnostic/smoke/test-*.py。
// Windows 上常同时装有多个 Python（py / python 指向不同版本），直接写死某个命令容易跑到没装依赖的那个。
"use strict";

var cp = require("child_process");
var fs = require("fs");
var path = require("path");

// 只跑基于本地夹具的冒烟回归（diagnostic/smoke/）；diagnostic/live/ 的线上巡检与
// diagnostic/archive/ 的历史排查脚本不自动运行。新增冒烟脚本时加入本列表。
var tests = [
  "smoke/test-layout-geometry.py",
  "smoke/test-module-lifecycle.py",
  "smoke/test-mutation-filter.py",
  "smoke/test-ui-preferences.py",
  "smoke/test-platform-scripts.py",
  "smoke/test-zhihu-filter.py",
  "smoke/test-xueqiu-offset.py",
  "smoke/test-xueqiu.py",
  "smoke/test-dom-snapshots.py",
  "smoke/test-visual-baselines.py",
  "smoke/test-ocr-captcha.py",
  "smoke/test-standalone-site-gates.py"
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
