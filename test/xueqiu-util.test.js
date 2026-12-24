"use strict";
// 雪球专用纯函数单测：导航文字判定（分片自带 module 导出，可直接 require）
const test = require("node:test");
const assert = require("node:assert");
const xq = require("../src/modules/xueqiu-util.js");

test("xqnavText 洗掉图标字形与空白", () => {
  assert.equal(xq.xqnavText({ textContent: "\ue600 行情" }), "行情");
  assert.equal(xq.xqnavText({ textContent: " 我的 消息 3 " }), "我的消息3");
  assert.equal(xq.xqnavText(null), "");
});

test("xqnavMatches：前缀匹配 + 尾巴长度上限", () => {
  const m = (t, label, tail) => xq.xqnavMatches({ textContent: t }, label, tail);
  assert.equal(m("行情", "行情", 12), true);
  assert.equal(m("行情3", "行情", 12), true);
  assert.equal(m("行情123456789012", "行情", 12), true); // 正好 12 字尾巴
  assert.equal(m("行情1234567890123", "行情", 12), false); // 超长说明不是这个入口
  assert.equal(m("自选行情", "行情", 12), false); // 不是前缀
  assert.equal(m("我的消息", "我的资产", 12), false);
});

test("xqPageKind：按路径区分首页 / 帖子 / 用户主页 / 个股指数", () => {
  assert.equal(xq.xqPageKind("/"), "home");
  assert.equal(xq.xqPageKind("/today"), "home");
  assert.equal(xq.xqPageKind("/5124430882/414827075"), "post");
  assert.equal(xq.xqPageKind("/statuses/123456"), "post");
  assert.equal(xq.xqPageKind("/u/9089343523"), "profile");
  assert.equal(xq.xqPageKind("/S/SH600519"), "stock");
  assert.equal(xq.xqPageKind("/S/sz000001"), "stock");
  assert.equal(xq.xqPageKind(""), "home");
  assert.equal(xq.xqPageKind(null), "home");
});

test("xqJumpShouldRestore：归零与部分回退的高度塌陷门槛", () => {
  // 归零：下坠 >= 阈值，高度塌陷 >= max(600, 下坠一半)
  assert.equal(xq.xqJumpShouldRestore(1500, 0, 4000, 200, 1200), true);
  assert.equal(xq.xqJumpShouldRestore(1500, 0, 4000, 3400, 1200), false); // 高度没塌
  assert.equal(xq.xqJumpShouldRestore(1000, 0, 4000, 500, 1200), false); // 下坠不足
  // 非零落点：需要更强的塌陷证据（80% 且至少 1200）
  assert.equal(xq.xqJumpShouldRestore(5000, 2100, 6000, 3000, 1200), true);
  assert.equal(xq.xqJumpShouldRestore(5000, 2100, 6000, 4500, 1200), false);
  assert.equal(xq.xqJumpShouldRestore(500, 100, 3000, 2000, 400), false); // 下坠 400 但塌陷 1000 < 1200
  assert.equal(xq.xqJumpShouldRestore(500, 100, 3000, 1800, 400), true);
});
