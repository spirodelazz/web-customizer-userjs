"use strict";
// 纯函数单测：直接 require 源码文件（末尾有 module 导出，浏览器里该分支不成立）
const test = require("node:test");
const assert = require("node:assert");
const util = require("../src/core/util.js");

test("hostMatchesPattern 精确 / 子域 / 通配", () => {
  const m = util.hostMatchesPattern;
  assert.equal(m("example.com", "example.com"), true);
  assert.equal(m("a.example.com", "example.com"), true);
  assert.equal(m("a.b.example.com", "example.com"), true);
  assert.equal(m("example.com", "*.example.com"), true);
  assert.equal(m("a.example.com", "*.example.com"), true);
  assert.equal(m("a.example.com", "*"), true);
  assert.equal(m("Example.COM", "example.com"), true);
  assert.equal(m("example.com", "  EXAMPLE.com  "), true);
});

test("hostMatchesPattern 不做后缀误判", () => {
  const m = util.hostMatchesPattern;
  assert.equal(m("notexample.com", "example.com"), false);
  assert.equal(m("example.com.evil.net", "example.com"), false);
  assert.equal(m("x.com.cn", "x.com"), false);
  assert.equal(m("", "example.com"), false);
  assert.equal(m("example.com", ""), false);
  assert.equal(m("a.example.com", "b.example.com"), false);
});

test("hostMatchesPattern 中间通配与正则元字符转义", () => {
  const m = util.hostMatchesPattern;
  assert.equal(m("www.bilibili.com", "www.*.com"), true);
  assert.equal(m("space.bilibili.com", "www.*.com"), false);
  assert.equal(m("a.b", "a.b"), true);            // 点必须按字面匹配
  assert.equal(m("axb", "a.b"), false);           // 不能被当成正则通配
  assert.equal(m("a+b.com", "a+b.com"), true);    // + 不能被当成量词
});

test("isLocalHostname 覆盖本机与内网段", () => {
  const f = util.isLocalHostname;
  for (const h of ["localhost", "127.0.0.1", "::1", "[::1]", "10.1.2.3", "192.168.1.1",
    "172.16.0.1", "172.31.255.255", "169.254.1.1", "0.0.0.0",
    "mac.local", "nas.lan", "box.home", "1.2.3.4.arpa"]) {
    assert.equal(f(h), true, h + " 应判为本机/内网");
  }
});

test("isLocalHostname 不误伤公网段", () => {
  const f = util.isLocalHostname;
  for (const h of ["example.com", "172.32.0.1", "172.15.0.1", "193.168.1.1",
    "192.169.1.1", "11.0.0.1", "8.8.8.8", ""]) {
    assert.equal(f(h), false, h + " 不应判为本机");
  }
});

test("sanitizeList / parseLines 归一去重", () => {
  assert.deepEqual(util.sanitizeList([" A.com", "a.com", "", null, "b.com "]),
    ["a.com", "b.com"]);
  assert.deepEqual(util.sanitizeList("not-an-array"), []);
  assert.deepEqual(util.parseLines("A.com\n\na.com\n b.com\r\n"),
    ["a.com", "b.com"]);
  assert.deepEqual(util.parseLines(""), []);
});

test("clamp 夹取", () => {
  assert.equal(util.clamp(5, 0, 10), 5);
  assert.equal(util.clamp(-1, 0, 10), 0);
  assert.equal(util.clamp(99, 0, 10), 10);
});

test("normalizeP：无 p / p=1 视为同一集", () => {
  assert.equal(util.normalizeP(null), null);
  assert.equal(util.normalizeP(""), null);
  assert.equal(util.normalizeP("1"), null);
  assert.equal(util.normalizeP(1), null);
  assert.equal(util.normalizeP("2"), "2");
  assert.equal(util.normalizeP("abc"), null);
});

test("videoKey / videoIdFromPath", () => {
  assert.equal(util.videoKey("/video/BV1xx", null), "/video/BV1xx");
  assert.equal(util.videoKey("/video/BV1xx/", null), "/video/BV1xx");
  assert.equal(util.videoKey("/video/BV1xx", "2"), "/video/BV1xx?p=2");
  assert.equal(util.videoIdFromPath("/video/BV1xx411c7mD"), "BV1xx411c7mD");
  assert.equal(util.videoIdFromPath("/video/BV1xx411c7mD/"), "BV1xx411c7mD");
  assert.equal(util.videoIdFromPath("/video/BV1xx411c7mD?p=2"), "BV1xx411c7mD");
  assert.equal(util.videoIdFromPath("/list/123"), null);
  assert.equal(util.videoIdFromPath(""), null);
});

test("shuffleOf：同元素集合、不改原数组", () => {
  const src = [1, 2, 3, 4, 5, 6, 7, 8];
  const out = util.shuffleOf(src);
  assert.notEqual(out, src);
  assert.deepEqual(src, [1, 2, 3, 4, 5, 6, 7, 8]);
  assert.deepEqual(out.slice().sort((a, b) => a - b), src);
});

test("xqnavText 洗掉图标字形与空白", () => {
  assert.equal(util.xqnavText({ textContent: "\ue600 行情" }), "行情");
  assert.equal(util.xqnavText({ textContent: " 我的 消息 3 " }), "我的消息3");
  assert.equal(util.xqnavText(null), "");
});

test("xqnavMatches：前缀匹配 + 尾巴长度上限", () => {
  const m = (t, label, tail) => util.xqnavMatches({ textContent: t }, label, tail);
  assert.equal(m("行情", "行情", 12), true);
  assert.equal(m("行情3", "行情", 12), true);
  assert.equal(m("行情123456789012", "行情", 12), true);   // 正好 12 字尾巴
  assert.equal(m("行情1234567890123", "行情", 12), false); // 超长说明不是这个入口
  assert.equal(m("自选行情", "行情", 12), false);          // 不是前缀
  assert.equal(m("我的消息", "我的资产", 12), false);
});
