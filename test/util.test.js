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
  assert.equal(m("a.b", "a.b"), true); // 点必须按字面匹配
  assert.equal(m("axb", "a.b"), false); // 不能被当成正则通配
  assert.equal(m("a+b.com", "a+b.com"), true); // + 不能被当成量词
});

test("pathMatchesPattern / sanitizePaths：前缀、通配、大小写与去重", () => {
  const p = util.pathMatchesPattern;
  assert.equal(p("/S/SH600519", "/S/*"), true);
  assert.equal(p("/S/SH600519", "/S"), true);
  assert.equal(p("/Search", "/S"), false); // 前缀必须按路径段边界匹配
  assert.equal(p("/question/123", "/question"), true);
  assert.equal(p("/Question/123", "/question"), false); // 路径区分大小写
  assert.equal(p("/a/b/c", "*"), true);
  assert.equal(p("/x", "/a/*"), false);
  assert.equal(p("/", "/"), true);
  assert.deepEqual(util.sanitizePaths(["S/", "/Question/*", "/s", "/S", "", "*", "/S"]), [
    "/S",
    "/Question/*",
    "/s",
    "/*"
  ]);
});

test("isLocalHostname 覆盖本机与内网段", () => {
  const f = util.isLocalHostname;
  for (const h of [
    "localhost",
    "localhost.",
    "dev.localhost",
    "dev.localhost.",
    "127.0.0.1",
    "::1",
    "[::1]",
    "::",
    "fc00::1",
    "fd12:3456:789a::1",
    "fe80::1",
    "[fe80::1]",
    "fe80::1%eth0",
    "::ffff:127.0.0.1",
    "::ffff:192.168.1.10",
    "::ffff:c0a8:010a",
    "10.1.2.3",
    "192.168.1.1",
    "172.16.0.1",
    "172.31.255.255",
    "169.254.1.1",
    "0.0.0.0",
    "mac.local",
    "nas.lan",
    "box.home",
    "1.2.3.4.arpa"
  ]) {
    assert.equal(f(h), true, h + " 应判为本机/内网");
  }
});

test("isLocalHostname 不误伤公网段", () => {
  const f = util.isLocalHostname;
  for (const h of [
    "example.com",
    "172.32.0.1",
    "172.15.0.1",
    "193.168.1.1",
    "192.169.1.1",
    "11.0.0.1",
    "localhost.evil.com",
    "notlocalhost",
    "2001:4860:4860::8888",
    "fec0::1",
    "8.8.8.8",
    ""
  ]) {
    assert.equal(f(h), false, h + " 不应判为本机");
  }
});

test("sanitizeList / parseLines 归一去重", () => {
  assert.deepEqual(util.sanitizeList([" A.com", "a.com", "", null, "b.com "]), ["a.com", "b.com"]);
  assert.deepEqual(util.sanitizeList("not-an-array"), []);
  assert.deepEqual(util.parseLines("A.com\n\na.com\n b.com\r\n"), ["a.com", "b.com"]);
  assert.deepEqual(util.parseLines(""), []);
});

test("sanitizeTextList / parseTextLines：保留大小写、压缩空白、大小写不敏感去重", () => {
  assert.deepEqual(
    util.sanitizeTextList(["  老王  ", "老王", "Alice  Smith", "alice smith", "", null]),
    ["老王", "Alice Smith"]
  );
  assert.deepEqual(util.sanitizeTextList("关键词A\n关键词A\nbad  word"), ["关键词A", "bad word"]);
  assert.deepEqual(util.sanitizeTextList(["知乎用户\u200b", "知乎用户"]), ["知乎用户"]);
  assert.deepEqual(util.parseTextLines("\u200bAlice\u200e Smith\u200f"), ["Alice Smith"]);
  assert.deepEqual(util.sanitizeTextList(123), []);
  assert.deepEqual(util.parseTextLines(" Foo \n\nfoo\nBar\tBaz\r\n"), ["Foo", "Bar Baz"]);
  assert.deepEqual(util.parseTextLines(""), []);
});

test("clamp 夹取", () => {
  assert.equal(util.clamp(5, 0, 10), 5);
  assert.equal(util.clamp(-1, 0, 10), 0);
  assert.equal(util.clamp(99, 0, 10), 10);
});

test("parseFiniteNumber：严格解析，不接受数字前缀", () => {
  assert.equal(util.parseFiniteNumber(42), 42);
  assert.equal(util.parseFiniteNumber(" 1200 "), 1200);
  assert.equal(util.parseFiniteNumber("1e3"), 1000);
  assert.equal(util.parseFiniteNumber("100abc"), null);
  assert.equal(util.parseFiniteNumber(""), null);
  assert.equal(util.parseFiniteNumber(null), null);
  assert.equal(util.parseFiniteNumber(true), null);
  assert.equal(util.parseFiniteNumber(Infinity), null);
});

test("parseBoolCompat：布尔 / 0/1 / 字符串兼容解析", () => {
  const f = util.parseBoolCompat;
  assert.equal(f(true), true);
  assert.equal(f(false), false);
  assert.equal(f(1), true);
  assert.equal(f(0), false);
  assert.equal(f("1"), true);
  assert.equal(f("0"), false);
  assert.equal(f(" true "), true);
  assert.equal(f("FALSE"), false);
  assert.equal(f(2), null);
  assert.equal(f("yes"), null);
  assert.equal(f(""), null);
  assert.equal(f(null), null);
  assert.equal(f(undefined), null);
});

test("sanitizeBallPos：合法坐标保留，缺失 / 损坏回退 null", () => {
  const f = util.sanitizeBallPos;
  assert.deepEqual(f({ left: 100, top: 200 }), { left: 100, top: 200 });
  assert.deepEqual(f({ left: "120", top: " 80 " }), { left: 120, top: 80 });
  assert.equal(f(null), null);
  assert.equal(f(undefined), null);
  assert.equal(f({}), null);
  assert.equal(f({ left: 10 }), null);
  assert.equal(f({ left: "10px", top: 5 }), null);
  assert.equal(f({ left: NaN, top: 5 }), null);
  assert.equal(f({ left: 1, top: Infinity }), null);
  assert.equal(f([10, 20]), null);
});

test("hostListHitsPatterns：作用域域名与黑名单条目有交集即命中", () => {
  const f = util.hostListHitsPatterns;
  assert.equal(f(["x.com", "twitter.com"], ["x.com"]), true);
  assert.equal(f(["www.bilibili.com", "space.bilibili.com"], ["www.bilibili.com"]), true);
  assert.equal(f(["zhihu.com"], ["*.zhihu.com", "baidu.com"]), true);
  assert.equal(f(["zhihu.com"], ["zhuanlan.zhihu.com"]), true, "条目是作用域子域名也算命中");
  assert.equal(f(["zhihu.com"], ["www.zhihu.com"]), true);
  assert.equal(f(["zhihu.com"], ["baidu.com"]), false);
  assert.equal(f(["zhihu.com"], []), false);
  assert.equal(f([], ["*"]), false);
  assert.equal(f(["x.com"], ["*"]), true);
});

test("findSettingSpec：按 key 命中 / 缺省返回 null", () => {
  const def = {
    settings: [
      { key: "contentWidth", label: "宽度", min: 0, max: 2000, step: 10 },
      { key: "hideSideNav", min: 0, max: 1, step: 1 }
    ]
  };
  assert.equal(util.findSettingSpec(def, "contentWidth").max, 2000);
  assert.equal(util.findSettingSpec(def, "hideSideNav").key, "hideSideNav");
  assert.equal(util.findSettingSpec(def, "unknown"), null);
  assert.equal(util.findSettingSpec({}, "contentWidth"), null);
  assert.equal(util.findSettingSpec(null, "contentWidth"), null);
});

test("normalizeSettingValue：缺省值 / 非法输入回退", () => {
  const spec = { key: "w", min: 0, max: 2000, step: 10 };
  const def = util.normalizeSettingValue(spec, undefined, 900);
  assert.deepEqual(def, { value: 900, fixed: false });
  assert.deepEqual(util.normalizeSettingValue(spec, null, 900), { value: 900, fixed: false });
  assert.deepEqual(util.normalizeSettingValue(spec, "", 900), { value: 900, fixed: true });
  assert.deepEqual(util.normalizeSettingValue(spec, "   ", 900), { value: 900, fixed: true });
  assert.deepEqual(util.normalizeSettingValue(spec, "abc", 900), { value: 900, fixed: true });
  assert.deepEqual(util.normalizeSettingValue(spec, "100abc", 900), { value: 900, fixed: true });
  assert.deepEqual(util.normalizeSettingValue(spec, NaN, 900), { value: 900, fixed: true });
  assert.deepEqual(util.normalizeSettingValue(spec, Infinity, 900), { value: 900, fixed: true });
  assert.deepEqual(util.normalizeSettingValue(spec, true, 900), { value: 900, fixed: true });
});

test("normalizeSettingValue：合法值 / 字符串数字原样解析", () => {
  const spec = { key: "w", min: 0, max: 2000, step: 10 };
  assert.deepEqual(util.normalizeSettingValue(spec, 900, 0), { value: 900, fixed: false });
  assert.deepEqual(util.normalizeSettingValue(spec, "900", 0), { value: 900, fixed: false });
  assert.deepEqual(util.normalizeSettingValue(spec, " 1200 ", 0), { value: 1200, fixed: false });
  assert.deepEqual(util.normalizeSettingValue(spec, "905", 0), { value: 905, fixed: false });
});

test("normalizeSettingValue：按 min / max 夹取并标记 fixed", () => {
  const spec = { key: "w", min: 0, max: 2000, step: 10 };
  assert.deepEqual(util.normalizeSettingValue(spec, -5, 900), { value: 0, fixed: true });
  assert.deepEqual(util.normalizeSettingValue(spec, "9999", 900), { value: 2000, fixed: true });
  assert.deepEqual(util.normalizeSettingValue(spec, 2001, 900), { value: 2000, fixed: true });
  assert.deepEqual(util.normalizeSettingValue(spec, -0.5, 900), { value: 0, fixed: true });
  assert.deepEqual(util.normalizeSettingValue({ min: 0, max: 1 }, 1, 0), {
    value: 1,
    fixed: false
  });
  assert.deepEqual(util.normalizeSettingValue({ min: 0, max: 1 }, 2, 0), { value: 1, fixed: true });
});

test("normalizeSettingValue：无 spec 时只做数字解析，不夹取", () => {
  assert.deepEqual(util.normalizeSettingValue(null, 42, 10), { value: 42, fixed: false });
  assert.deepEqual(util.normalizeSettingValue(null, "42", 10), { value: 42, fixed: false });
  assert.deepEqual(util.normalizeSettingValue(null, "x", 10), { value: 10, fixed: true });
});

test("normalizeSettingValue：boolean 类型兼容旧版 0/1 与非法输入回退", () => {
  const spec = { key: "flag", type: "boolean" };
  assert.deepEqual(util.normalizeSettingValue(spec, true, false), { value: true, fixed: false });
  assert.deepEqual(util.normalizeSettingValue(spec, false, true), { value: false, fixed: false });
  assert.deepEqual(util.normalizeSettingValue(spec, 1, false), { value: true, fixed: false });
  assert.deepEqual(util.normalizeSettingValue(spec, 0, true), { value: false, fixed: false });
  assert.deepEqual(util.normalizeSettingValue(spec, "1", false), { value: true, fixed: false });
  assert.deepEqual(util.normalizeSettingValue(spec, "0", true), { value: false, fixed: false });
  assert.deepEqual(util.normalizeSettingValue(spec, "true", false), { value: true, fixed: false });
  assert.deepEqual(util.normalizeSettingValue(spec, undefined, true), {
    value: true,
    fixed: false
  });
  assert.deepEqual(util.normalizeSettingValue(spec, null, true), { value: true, fixed: false });
  assert.deepEqual(util.normalizeSettingValue(spec, "", true), { value: true, fixed: true });
  assert.deepEqual(util.normalizeSettingValue(spec, 2, true), { value: true, fixed: true });
  assert.deepEqual(util.normalizeSettingValue(spec, "yes", false), { value: false, fixed: true });
});

test("normalizeSettingValue：select 类型按 options 校验", () => {
  const spec = {
    key: "mode",
    type: "select",
    options: [
      { value: 0, label: "关" },
      { value: 1, label: "开" },
      { value: "auto", label: "自动" }
    ]
  };
  assert.deepEqual(util.normalizeSettingValue(spec, 1, 0), { value: 1, fixed: false });
  assert.deepEqual(util.normalizeSettingValue(spec, "auto", 0), { value: "auto", fixed: false });
  assert.deepEqual(util.normalizeSettingValue(spec, "1", 0), { value: 1, fixed: false });
  assert.deepEqual(util.normalizeSettingValue(spec, 9, 0), { value: 0, fixed: true });
  assert.deepEqual(util.normalizeSettingValue(spec, "bad", "auto"), { value: "auto", fixed: true });
});

test("normalizeSettingValue：list 类型支持数组 / 多行文本并保持大小写", () => {
  const spec = { key: "blockedUsers", type: "list" };
  assert.deepEqual(util.normalizeSettingValue(spec, [" Alice ", "alice", "老王"], []), {
    value: ["Alice", "老王"],
    fixed: false
  });
  assert.deepEqual(util.normalizeSettingValue(spec, "Alice\n alice \n老王", []), {
    value: ["Alice", "老王"],
    fixed: false
  });
  assert.deepEqual(util.normalizeSettingValue(spec, "", ["fallback"]), {
    value: [],
    fixed: false
  });
  assert.deepEqual(util.normalizeSettingValue(spec, 123, ["fallback"]), {
    value: ["fallback"],
    fixed: true
  });
  assert.deepEqual(util.normalizeSettingValue(spec, undefined, ["fallback"]), {
    value: ["fallback"],
    fixed: false
  });
});
