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
