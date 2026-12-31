"use strict";
// 验证码 OCR 独立脚本的纯函数单测：输入形状、张量预处理、CTC 解码与字典完整性。
const test = require("node:test");
const assert = require("node:assert/strict");
const ocr = require("../src/standalone/ocr-captcha.js");

test("OCR 脚本：内置 PP-OCRv6_tiny_rec 字典与模型地址", () => {
  assert.equal(ocr.DICT.length, ocr.DICT_LEN);
  assert.equal(ocr.DICT_LEN, 6904);
  assert.equal(ocr.DICT.charAt(0), "!");
  assert.equal(ocr.DICT.charAt(93), "z");
  assert.equal(ocr.DICT.charAt(6903), "￥");
  assert.equal(ocr.ORT_VERSION, "1.18.0");
  assert.match(ocr.ORT_DIST, /onnxruntime-web@1\.18\.0\/dist\/$/);
  assert.equal(ocr.MODEL_URLS.length, 2);
  assert.match(
    ocr.MODEL_URLS[0],
    /modelscope\.cn\/api\/v1\/models\/PaddlePaddle\/PP-OCRv6_tiny_rec_onnx/
  );
  assert.match(ocr.MODEL_URLS[1], /huggingface\.co\/PaddlePaddle\/PP-OCRv6_tiny_rec_onnx/);
  assert.equal(ocr.REC_HEIGHT, 48);
});

test("computeInputShape：按 PaddleOCR RecResizeImg 规则计算缩放与填充宽度", () => {
  assert.deepEqual(ocr.computeInputShape(320, 80), {
    sourceWidth: 320,
    sourceHeight: 80,
    resizedW: 192,
    width: 320,
    height: 48
  });
  // 1:1 图片：48 宽 → 补齐到最小宽度 320
  assert.equal(ocr.computeInputShape(60, 60).resizedW, 48);
  assert.equal(ocr.computeInputShape(60, 60).width, 320);
  // 8:1 图片：384 宽，正好是 32 的倍数
  assert.deepEqual(ocr.computeInputShape(800, 100), {
    sourceWidth: 800,
    sourceHeight: 100,
    resizedW: 384,
    width: 384,
    height: 48
  });
  // 超宽图封顶 3200
  assert.equal(ocr.computeInputShape(10000, 10).resizedW, 3200);
  assert.equal(ocr.computeInputShape(10000, 10).width, 3200);
  // 极窄图：resizedW 至少 1，宽度保持 320
  assert.equal(ocr.computeInputShape(1, 1000).resizedW, 1);
  assert.equal(ocr.computeInputShape(1, 1000).width, 320);
  // 非法输入兜底
  assert.equal(ocr.computeInputShape(0, 0).width, 320);
});

test("buildInputTensorData：BGR 通道、[-1, 1] 归一化与右侧零填充", () => {
  const rgba = new Uint8ClampedArray(48 * 2 * 4);
  function setPixel(row, col, r, g, b) {
    const p = (row * 2 + col) * 4;
    rgba[p] = r;
    rgba[p + 1] = g;
    rgba[p + 2] = b;
    rgba[p + 3] = 255;
  }
  setPixel(0, 0, 255, 0, 0); // 红
  setPixel(0, 1, 0, 255, 0); // 绿
  setPixel(1, 0, 0, 0, 255); // 蓝
  setPixel(1, 1, 255, 255, 255); // 白
  const width = 4;
  const out = ocr.buildInputTensorData(rgba, 2, width);
  const plane = 48 * width;
  assert.equal(out.length, 3 * plane);
  assert.ok(out instanceof Float32Array);
  // 第 0 行第 0 像素（红）：B=-1, G=-1, R=1
  assert.ok(Math.abs(out[0] + 1) < 1e-6);
  assert.ok(Math.abs(out[plane] + 1) < 1e-6);
  assert.ok(Math.abs(out[2 * plane] - 1) < 1e-6);
  // 第 0 行第 1 像素（绿）：B=-1, G=1, R=-1
  assert.ok(Math.abs(out[1] + 1) < 1e-6);
  assert.ok(Math.abs(out[plane + 1] - 1) < 1e-6);
  assert.ok(Math.abs(out[2 * plane + 1] + 1) < 1e-6);
  // 右侧填充：x=2、3 为 0（归一化空间灰底）
  assert.equal(out[2], 0);
  assert.equal(out[3], 0);
  assert.equal(out[plane + 2], 0);
  assert.equal(out[2 * plane + 3], 0);
  // 第 1 行第 0 像素（蓝）：B=1, G=-1, R=-1；第 1 像素（白）：三通道均为 1
  const row1 = width;
  assert.ok(Math.abs(out[row1] - 1) < 1e-6);
  assert.ok(Math.abs(out[plane + row1] + 1) < 1e-6);
  assert.ok(Math.abs(out[2 * plane + row1] + 1) < 1e-6);
  assert.ok(Math.abs(out[row1 + 1] - 1) < 1e-6);
  assert.ok(Math.abs(out[plane + row1 + 1] - 1) < 1e-6);
  assert.ok(Math.abs(out[2 * plane + row1 + 1] - 1) < 1e-6);
  // 其余行的右侧填充列保持 0
  assert.equal(out[10 * width + 2], 0);
  assert.equal(out[plane + 10 * width + 3], 0);
});

test("decodeCtc：贪心解码、合并重复、去除 blank 与末尾空格标签", () => {
  // 字典 "ab" → labels = ["blank", "a", "b", " "]，共 4 类
  const T = 6;
  const C = 4;
  const logits = new Float32Array(T * C);
  function put(t, idx, prob) {
    logits[t * C + idx] = prob;
  }
  put(0, 0, 0.9); // blank
  put(1, 1, 0.8); // a
  put(2, 1, 0.7); // a（相邻重复，合并）
  put(3, 0, 0.95); // blank（分隔，允许后面再出现 a）
  put(4, 1, 0.6); // a
  put(5, 3, 0.85); // 空格
  const res = ocr.decodeCtc(logits, [1, T, C], "ab");
  assert.equal(res.text, "aa ");
  assert.equal(res.tokens, 3);
  assert.ok(Math.abs(res.score - (0.8 + 0.6 + 0.85) / 3) < 1e-6);
  // 全 blank → 空文本
  const blank = new Float32Array(T * C);
  for (let t = 0; t < T; t++) blank[t * C] = 1;
  assert.deepEqual(ocr.decodeCtc(blank, [1, T, C], "ab"), { text: "", score: 0, tokens: 0 });
  // 维度 / 数据异常兜底
  assert.deepEqual(ocr.decodeCtc(null, [1, T, C], "ab"), { text: "", score: 0, tokens: 0 });
  assert.deepEqual(ocr.decodeCtc(new Float32Array(2), [1, T, C], "ab"), {
    text: "",
    score: 0,
    tokens: 0
  });
});

test("parseBackgroundImageUrl：取出第一个 url(...)", () => {
  assert.equal(
    ocr.parseBackgroundImageUrl('url("https://a.example/code.png")'),
    "https://a.example/code.png"
  );
  assert.equal(ocr.parseBackgroundImageUrl("url('/assets/cap.jpg')"), "/assets/cap.jpg");
  assert.equal(
    ocr.parseBackgroundImageUrl("url(https://a.example/b.png)"),
    "https://a.example/b.png"
  );
  assert.equal(
    ocr.parseBackgroundImageUrl(
      'linear-gradient(#fff, #000), url("https://a.example/x.webp") 0 0 / cover'
    ),
    "https://a.example/x.webp"
  );
  assert.equal(ocr.parseBackgroundImageUrl("none"), "");
  assert.equal(ocr.parseBackgroundImageUrl(""), "");
  assert.equal(ocr.parseBackgroundImageUrl("linear-gradient(#fff, #000)"), "");
});

test("captchaSizeLooksValid：只接受单行验证码常见尺寸", () => {
  assert.equal(ocr.captchaSizeLooksValid(260, 70), true);
  assert.equal(ocr.captchaSizeLooksValid(44, 16), true);
  assert.equal(ocr.captchaSizeLooksValid(520, 180), true);
  assert.equal(ocr.captchaSizeLooksValid(28, 28), false);
  assert.equal(ocr.captchaSizeLooksValid(600, 100), false);
  assert.equal(ocr.captchaSizeLooksValid(80, 200), false);
  assert.equal(ocr.captchaSizeLooksValid(80, 80), false);
  assert.equal(ocr.captchaSizeLooksValid(0, 0), false);
});

test("scoreCaptchaCandidate：强信号 + 邻近上下文才允许自动识别", () => {
  // 属性命中 captcha 词 + 典型尺寸
  let r = ocr.scoreCaptchaCandidate({
    width: 260,
    height: 70,
    tag: "IMG",
    attrText: "captcha-img"
  });
  assert.equal(r.auto, true);
  assert.ok(r.score >= 5);
  // 图片地址命中 captcha
  r = ocr.scoreCaptchaCandidate({
    width: 120,
    height: 40,
    tag: "IMG",
    src: "https://x.example/api/captcha.png?t=1"
  });
  assert.equal(r.auto, true);
  // 画布 + 邻近标签 + 邻近验证码输入框
  r = ocr.scoreCaptchaCandidate({
    width: 200,
    height: 60,
    tag: "CANVAS",
    labelText: "请输入验证码",
    labelClose: true,
    inputText: "captcha 请输入验证码",
    inputClose: true
  });
  assert.equal(r.auto, true);
  assert.ok(r.score >= 9);
  // 普通图片但紧挨验证码输入框（同父级）也可自动识别
  r = ocr.scoreCaptchaCandidate({
    width: 180,
    height: 50,
    tag: "IMG",
    attrText: "random-img",
    inputText: "name=captcha placeholder=请输入验证码",
    inputClose: true
  });
  assert.equal(r.auto, true);
  // 输入框名为 code / 祖先容器属性带 captcha 也可识别
  r = ocr.scoreCaptchaCandidate({
    width: 180,
    height: 50,
    tag: "IMG",
    attrText: "random-img",
    inputText: "code 请输入",
    inputClose: true
  });
  assert.equal(r.auto, true);
  r = ocr.scoreCaptchaCandidate({
    width: 200,
    height: 60,
    tag: "CANVAS",
    attrText: "",
    ancestorAttrText: "captcha-container"
  });
  assert.equal(r.auto, true);
  // 负向词仍以自身强属性为准：祖先容器带 captcha，图片自身是 logo 时仍被排除
  r = ocr.scoreCaptchaCandidate({
    width: 200,
    height: 60,
    tag: "IMG",
    attrText: "site-logo",
    ancestorAttrText: "captcha-container"
  });
  assert.equal(r.auto, false);
  // 同一表单但距离较远：标签与输入框只是弱信号，不触发自动识别
  r = ocr.scoreCaptchaCandidate({
    width: 180,
    height: 50,
    tag: "IMG",
    attrText: "team-photo",
    labelText: "验证码",
    labelClose: false,
    inputText: "captcha 请输入验证码",
    inputClose: false
  });
  assert.equal(r.auto, false);
  assert.ok(r.score < 5);
  // 图标 / 头像 / logo 即使邻近验证码输入框也被排除
  r = ocr.scoreCaptchaCandidate({
    width: 80,
    height: 50,
    tag: "IMG",
    attrText: "icon",
    src: "avatar.png",
    labelText: "验证码",
    labelClose: true,
    inputText: "captcha",
    inputClose: true
  });
  assert.equal(r.auto, false);
  assert.equal(r.reason, "negative");
  // 刷新图标：属性虽带 captcha，但尺寸过小被拒绝
  r = ocr.scoreCaptchaCandidate({
    width: 28,
    height: 28,
    tag: "IMG",
    attrText: "captcha-refresh",
    src: "refresh.png"
  });
  assert.equal(r.auto, false);
  assert.equal(r.reason, "size");
  // 大图 / 竖图 / 无任何线索的普通画布均不自动识别
  assert.equal(
    ocr.scoreCaptchaCandidate({ width: 1200, height: 400, tag: "IMG", attrText: "captcha" }).auto,
    false
  );
  assert.equal(
    ocr.scoreCaptchaCandidate({ width: 30, height: 80, tag: "IMG", attrText: "captcha" }).auto,
    false
  );
  assert.equal(
    ocr.scoreCaptchaCandidate({ width: 300, height: 100, tag: "CANVAS", attrText: "chart" }).auto,
    false
  );
  // 强属性优先于负向词（如类名 captcha-banner）
  r = ocr.scoreCaptchaCandidate({
    width: 260,
    height: 70,
    tag: "IMG",
    attrText: "captcha-banner",
    src: "code.png"
  });
  assert.equal(r.auto, true);
});
