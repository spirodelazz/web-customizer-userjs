"use strict";
// 抖音合集纯函数单测
const test = require("node:test");
const assert = require("node:assert");
const dy = require("../src/modules/douyin-util.js");

test("douyinNormalizeTextWidth：全角转半角、全角空格归一", () => {
  assert.equal(dy.douyinNormalizeTextWidth("４４"), "44");
  assert.equal(dy.douyinNormalizeTextWidth("ＡＢＣ"), "ABC");
  assert.equal(dy.douyinNormalizeTextWidth("第４４集"), "第44集");
  assert.equal(dy.douyinNormalizeTextWidth("a\u3000b"), "a b");
  assert.equal(dy.douyinNormalizeTextWidth(""), "");
  assert.equal(dy.douyinNormalizeTextWidth(null), "");
});

test("douyinNormalizeMixQuery：压缩空白、去首尾、转小写", () => {
  assert.equal(dy.douyinNormalizeMixQuery("  Hello   World  "), "hello world");
  assert.equal(dy.douyinNormalizeMixQuery("第４４集\t测试"), "第44集 测试");
  assert.equal(dy.douyinNormalizeMixQuery(""), "");
});

test("douyinChineseNumber：中文数字转阿拉伯数字", () => {
  assert.equal(dy.douyinChineseNumber("十"), "10");
  assert.equal(dy.douyinChineseNumber("二十"), "20");
  assert.equal(dy.douyinChineseNumber("四十四"), "44");
  assert.equal(dy.douyinChineseNumber("一百零五"), "105");
  assert.equal(dy.douyinChineseNumber("一百二十三"), "123");
  assert.equal(dy.douyinChineseNumber("两千零一"), "2001");
  assert.equal(dy.douyinChineseNumber("零"), "");
  assert.equal(dy.douyinChineseNumber("abc"), "");
});

test("douyinMixTokenMatches：中文数字与集数别名匹配", () => {
  const text = "第44集 雍正王朝 大结局前篇";
  assert.equal(dy.douyinMixTokenMatches(text, "44"), true);
  assert.equal(dy.douyinMixTokenMatches(text, "第四十四集"), true);
  assert.equal(dy.douyinMixTokenMatches(text, "四十四"), true);
  assert.equal(dy.douyinMixTokenMatches(text, "第44集"), true);
  assert.equal(dy.douyinMixTokenMatches(text, "第45集"), false);
  assert.equal(dy.douyinMixTokenMatches(text, "雍正"), true);
  assert.equal(dy.douyinMixTokenMatches(text, "不存在"), false);
  assert.equal(dy.douyinMixTokenMatches(text, ""), true);
  assert.equal(dy.douyinMixTokenMatches("第5集 测试", "五集"), true);
  assert.equal(dy.douyinMixTokenMatches("第5集 测试", "第5集"), true);
});

test("douyinMixMetaText：忽略时长、点赞数与播放状态", () => {
  assert.equal(dy.douyinMixMetaText("05:50"), true);
  assert.equal(dy.douyinMixMetaText("1:02:03"), true);
  assert.equal(dy.douyinMixMetaText("2503"), true);
  assert.equal(dy.douyinMixMetaText("1.1万"), true);
  assert.equal(dy.douyinMixMetaText("播放中"), true);
  assert.equal(dy.douyinMixMetaText("第44集 雍正王朝"), false);
  assert.equal(dy.douyinMixMetaText(""), true);
});

test("douyinVideoIdFromUrl：从路径或查询参数提取视频 ID", () => {
  assert.equal(dy.douyinVideoIdFromUrl("/video/7709423195543129385", ""), "7709423195543129385");
  assert.equal(dy.douyinVideoIdFromUrl("/jingxuan", "?modal_id=123456789"), "123456789");
  assert.equal(dy.douyinVideoIdFromUrl("/", "?aweme_id=987654"), "987654");
  assert.equal(dy.douyinVideoIdFromUrl("/", "?vid=12345&item_id=67890"), "12345");
  assert.equal(dy.douyinVideoIdFromUrl("/", "?modal_id=12"), "");
  assert.equal(dy.douyinVideoIdFromUrl("/user/abc", ""), "");
  assert.equal(dy.douyinVideoIdFromUrl("", ""), "");
});

test("douyinEpisodeFromText：从标题 / 详情文本解析集数", () => {
  assert.equal(dy.douyinEpisodeFromText("第10集-火箭和小伙伴们"), "第10集");
  assert.equal(dy.douyinEpisodeFromText("第 3 集 测试"), "第3集");
  assert.equal(dy.douyinEpisodeFromText("无集数标题"), "");
  assert.equal(dy.douyinEpisodeFromText(""), "");
});
