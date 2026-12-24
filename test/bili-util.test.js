"use strict";
// B 站专用纯函数单测：集数标识与顺序打乱（分片自带 module 导出，可直接 require）
const test = require("node:test");
const assert = require("node:assert");
const bili = require("../src/modules/bili-util.js");

test("normalizeP：无 p / p=1 视为同一集", () => {
  assert.equal(bili.normalizeP(null), null);
  assert.equal(bili.normalizeP(""), null);
  assert.equal(bili.normalizeP("1"), null);
  assert.equal(bili.normalizeP(1), null);
  assert.equal(bili.normalizeP("2"), "2");
  assert.equal(bili.normalizeP("abc"), null);
});

test("videoKey / videoIdFromPath", () => {
  assert.equal(bili.videoKey("/video/BV1xx", null), "/video/BV1xx");
  assert.equal(bili.videoKey("/video/BV1xx/", null), "/video/BV1xx");
  assert.equal(bili.videoKey("/video/BV1xx", "2"), "/video/BV1xx?p=2");
  assert.equal(bili.videoIdFromPath("/video/BV1xx411c7mD"), "BV1xx411c7mD");
  assert.equal(bili.videoIdFromPath("/video/BV1xx411c7mD/"), "BV1xx411c7mD");
  assert.equal(bili.videoIdFromPath("/video/BV1xx411c7mD?p=2"), "BV1xx411c7mD");
  assert.equal(bili.videoIdFromPath("/list/123"), null);
  assert.equal(bili.videoIdFromPath(""), null);
});

test("shuffleOf：同元素集合、不改原数组", () => {
  const src = [1, 2, 3, 4, 5, 6, 7, 8];
  const out = bili.shuffleOf(src);
  assert.notEqual(out, src);
  assert.deepEqual(src, [1, 2, 3, 4, 5, 6, 7, 8]);
  assert.deepEqual(
    out.slice().sort((a, b) => a - b),
    src
  );
});
