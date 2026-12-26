"use strict";
// 知乎过滤 / 净化纯函数单测
const test = require("node:test");
const assert = require("node:assert");
const zh = require("../src/modules/zhihu-filter-util.js");

test("zhNormalizeMatchText / zhMatchesKeyword：压缩空白、不区分大小写", () => {
  assert.equal(zh.zhNormalizeMatchText("  Hello\n  world \t"), "Hello world");
  assert.equal(zh.zhNormalizeMatchText("知乎用户\u200b"), "知乎用户");
  assert.equal(zh.zhNormalizeMatchText("\uFEFF Alice\u200e Smith \u200f"), "Alice Smith");
  assert.equal(zh.zhMatchesKeyword("推荐：AI 编程 工具", ["ai 编程"]), true);
  assert.equal(zh.zhMatchesKeyword("推荐：AI 编程 工具", ["AI编程"]), false);
  assert.equal(zh.zhMatchesKeyword("普通内容", ["广告", "推广", "  "]), false);
  assert.equal(zh.zhMatchesKeyword("", ["广告"]), false);
  assert.equal(zh.zhMatchesKeyword("广告内容", null), false);
});

test("zhMatchesBlockedUser：用户名精确匹配、不区分大小写", () => {
  assert.equal(zh.zhMatchesBlockedUser("Alice", [" alice ", "老王"]), true);
  assert.equal(zh.zhMatchesBlockedUser("Alice Smith", ["alice smith"]), true);
  assert.equal(zh.zhMatchesBlockedUser("知乎用户\u200b", ["知乎用户"]), true);
  assert.equal(zh.zhMatchesBlockedUser("Alice", ["Alice Smith"]), false);
  assert.equal(zh.zhMatchesBlockedUser("", ["Alice"]), false);
  assert.equal(zh.zhMatchesBlockedUser("Alice", []), false);
});

test("zhDecodeExternalHref：解码 link.zhihu.com 目标并拒绝非 http(s)", () => {
  const encoded = encodeURIComponent("https://example.com/a?b=1&c=2");
  assert.equal(
    zh.zhDecodeExternalHref("https://link.zhihu.com/?target=" + encoded + "&utm=1"),
    "https://example.com/a?b=1&c=2"
  );
  assert.equal(
    zh.zhDecodeExternalHref("https://link.zhihu.com/?target=http%3A%2F%2Fexample.com%2F"),
    "http://example.com/"
  );
  assert.equal(zh.zhDecodeExternalHref("https://example.com/"), "");
  assert.equal(zh.zhDecodeExternalHref("https://link.zhihu.com/?target=javascript%3Aalert(1)"), "");
  assert.equal(zh.zhDecodeExternalHref("https://link.zhihu.com/?target=%E0%A4%A"), "");
});

test("zhIsQuestionHref / zhCommentMatchText", () => {
  assert.equal(zh.zhIsQuestionHref("https://www.zhihu.com/question/123/answer/456"), true);
  assert.equal(zh.zhIsQuestionHref("/question/123"), true);
  assert.equal(zh.zhIsQuestionHref("https://www.zhihu.com/zvideo/123"), false);
  assert.equal(zh.zhIsQuestionHref(""), false);
  assert.equal(zh.zhCommentMatchText("文本", ["[捂脸]", " ", "[赞]"]), "文本 [捂脸] [赞]");
});

test("zhFormatDateTime：支持秒 / 毫秒时间戳与 ISO 文本", () => {
  assert.equal(zh.zhFormatDateTime(""), "");
  assert.equal(zh.zhFormatDateTime(null), "");
  assert.equal(zh.zhFormatDateTime("not-a-date"), "");

  const pad = (n) => String(n).padStart(2, "0");
  const localStamp = (ms) => {
    const date = new Date(ms);
    return (
      `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ` +
      `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
    );
  };

  assert.equal(zh.zhFormatDateTime(0), localStamp(0));
  const seconds = 1767323045;
  assert.equal(zh.zhFormatDateTime(seconds), localStamp(seconds * 1000));
  assert.equal(zh.zhFormatDateTime(seconds * 1000), localStamp(seconds * 1000));
  const iso = "2026-01-02T03:04:05.000Z";
  assert.equal(zh.zhFormatDateTime(iso), localStamp(Date.parse(iso)));
});

test("zhKindFromHref：识别问题 / 文章 / 视频 / 想法", () => {
  assert.equal(zh.zhKindFromHref("/question/123/answer/456"), "question");
  assert.equal(zh.zhKindFromHref("https://zhuanlan.zhihu.com/p/1"), "article");
  assert.equal(zh.zhKindFromHref("https://www.zhihu.com/zvideo/1"), "video");
  assert.equal(zh.zhKindFromHref("https://www.zhihu.com/pin/1"), "pin");
  assert.equal(zh.zhKindFromHref("https://www.zhihu.com/hot"), "");
});
