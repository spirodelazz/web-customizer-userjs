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

test("decodeCtc 约束解码：字符集白名单屏蔽非法字符", () => {
  // dict "a1中" → 类别：0 blank、1 a、2 1、3 中、4 空格
  const T = 2;
  const C = 5;
  const logits = new Float32Array(T * C);
  function put(t, c, p) {
    logits[t * C + c] = p;
  }
  // t0: 中 0.55, 1 0.35, blank 0.05，其余 0.03/0.02
  put(0, 0, 0.05);
  put(0, 1, 0.02);
  put(0, 2, 0.35);
  put(0, 3, 0.55);
  put(0, 4, 0.03);
  // t1: 中 0.5, 1 0.4, blank 0.05，其余 0.03/0.02
  put(1, 0, 0.05);
  put(1, 1, 0.02);
  put(1, 2, 0.4);
  put(1, 3, 0.5);
  put(1, 4, 0.03);

  const plain = ocr.decodeCtc(logits, [1, T, C], "a1中");
  assert.equal(plain.text, "中");
  assert.ok(Math.abs(plain.score - 0.55) < 1e-6);

  const digits = ocr.decodeCtc(logits, [1, T, C], "a1中", { charset: "digits" });
  assert.equal(digits.text, "1");
  assert.ok(Math.abs(digits.score - 0.35) < 1e-6);
  assert.equal(digits.tokens, 1);

  const empty = ocr.decodeCtc(logits, [1, T, C], "a1中", { charset: "xyz" });
  assert.deepEqual(empty, { text: "", score: 0, tokens: 0 });
});

test("decodeCtc 约束解码：alnumLower 折叠大小写，自定义字符集生效", () => {
  // dict "Ab" → 类别：0 blank、1 A、2 b、3 空格
  const T = 3;
  const C = 4;
  const logits = new Float32Array(T * C);
  function put(t, c, p) {
    logits[t * C + c] = p;
  }
  put(0, 0, 0.15);
  put(0, 1, 0.7);
  put(0, 2, 0.1);
  put(0, 3, 0.05);
  put(1, 0, 0.8);
  put(1, 1, 0.1);
  put(1, 2, 0.05);
  put(1, 3, 0.05);
  put(2, 0, 0.05);
  put(2, 1, 0.6);
  put(2, 2, 0.3);
  put(2, 3, 0.05);

  const lower = ocr.decodeCtc(logits, [1, T, C], "Ab", { charset: "alnumLower" });
  assert.equal(lower.text, "aa");
  assert.ok(Math.abs(lower.score - (0.7 + 0.6) / 2) < 1e-6);

  const raw = ocr.decodeCtc(logits, [1, T, C], "Ab");
  assert.equal(raw.text, "AA");

  const custom = ocr.decodeCtc(logits, [1, T, C], "Ab", { charset: "b" });
  assert.equal(custom.text, "b");
  assert.ok(Math.abs(custom.score - 0.3) < 1e-6);
});

test("decodeCtc 约束解码：CTC beam search 支持长度约束与置信度对齐", () => {
  // dict "ab" → 类别：0 blank、1 a、2 b、3 空格
  const T = 3;
  const C = 4;
  const logits = new Float32Array(T * C);
  for (let t = 0; t < T; t++) {
    logits[t * C + 0] = t === 2 ? 0.9 : 0.05;
    logits[t * C + 1] = t === 2 ? 0.05 : 0.5;
    logits[t * C + 2] = t === 2 ? 0.05 : 0.45;
    logits[t * C + 3] = 0;
  }
  const greedy = ocr.decodeCtc(logits, [1, T, C], "ab");
  assert.equal(greedy.text, "a");
  assert.ok(Math.abs(greedy.score - 0.5) < 1e-6);

  const beam = ocr.decodeCtc(logits, [1, T, C], "ab", { charset: "ab", length: 2, beamWidth: 5 });
  assert.equal(beam.text.length, 2);
  assert.match(beam.text, /^[ab]{2}$/);
  assert.equal(beam.tokens, 2);
  assert.ok(beam.score > 0 && beam.score <= 1);

  const noMatch = ocr.decodeCtc(logits, [1, T, C], "ab", { charset: "xyz" });
  assert.deepEqual(noMatch, { text: "", score: 0, tokens: 0 });
});

test("evaluateArithmetic：本地计算 3+5=? 类验证码", () => {
  assert.equal(ocr.evaluateArithmetic("3+5=?").result, "8");
  assert.equal(ocr.evaluateArithmetic("12-4=?").result, "8");
  assert.equal(ocr.evaluateArithmetic("6×7＝？").result, "42");
  assert.equal(ocr.evaluateArithmetic("8÷2=?").result, "4");
  assert.equal(ocr.evaluateArithmetic("2+3*4=?").result, "14");
  assert.equal(ocr.evaluateArithmetic("７＋８＝？").result, "15");
  assert.equal(ocr.evaluateArithmetic("1.5+2.5=?").result, "4");
  assert.equal(ocr.evaluateArithmetic("3x5=?").result, "15");
  assert.equal(ocr.evaluateArithmetic("9/0=?"), null);
  assert.equal(ocr.evaluateArithmetic("3+5=8"), null);
  assert.equal(ocr.evaluateArithmetic("hello"), null);
  assert.equal(ocr.evaluateArithmetic("1234"), null);
  assert.equal(ocr.evaluateArithmetic(""), null);
});

test("applyFilterToRgba：对比度增强 / Otsu 二值化 / 中值去噪", () => {
  function makeRgba(pixels) {
    const out = new Uint8ClampedArray(pixels.length * 4);
    for (let i = 0; i < pixels.length; i++) {
      out[i * 4] = pixels[i];
      out[i * 4 + 1] = pixels[i];
      out[i * 4 + 2] = pixels[i];
      out[i * 4 + 3] = 200;
    }
    return out;
  }
  const src = makeRgba([100, 150]);
  assert.equal(ocr.applyFilterToRgba(src, 2, 1, "default"), src);

  const contrast = ocr.applyFilterToRgba(src, 2, 1, "contrast");
  assert.equal(contrast[0], 0);
  assert.equal(contrast[4], 255);
  assert.equal(contrast[3], 200);

  const otsu = ocr.applyFilterToRgba(makeRgba([10, 10, 200, 200]), 4, 1, "otsu");
  assert.deepEqual([otsu[0], otsu[4], otsu[8], otsu[12]], [0, 0, 255, 255]);

  // 暗像素占多数（背景为暗）时反相，保证文字为黑、背景为白
  const otsuInv = ocr.applyFilterToRgba(makeRgba([200, 10, 10, 10, 10]), 5, 1, "otsu");
  assert.deepEqual(
    [otsuInv[0], otsuInv[4], otsuInv[8], otsuInv[12], otsuInv[16]],
    [0, 255, 255, 255, 255]
  );

  const nine = [0, 0, 0, 0, 255, 0, 0, 0, 0];
  const denoise = ocr.applyFilterToRgba(makeRgba(nine), 3, 3, "denoise");
  const center = (1 * 3 + 1) * 4;
  assert.deepEqual([denoise[center], denoise[center + 1], denoise[center + 2]], [0, 0, 0]);
  assert.equal(denoise[0], 0);
});

test("normalizeSiteProfile / profileDecodeOptions：站点配置校验与解码选项", () => {
  assert.deepEqual(ocr.normalizeSiteProfile(null), {
    charset: "any",
    customCharset: "",
    length: 0,
    preprocess: "default",
    arithmetic: true,
    imageSelector: "",
    inputSelector: ""
  });
  const p = ocr.normalizeSiteProfile({
    charset: "bogus",
    customCharset: "  0123  ",
    length: "99",
    preprocess: "nope",
    arithmetic: false,
    imageSelector: "  #cap  ",
    inputSelector: " #inp "
  });
  assert.equal(p.charset, "any");
  assert.equal(p.customCharset, "0123");
  assert.equal(p.length, 16);
  assert.equal(p.preprocess, "default");
  assert.equal(p.arithmetic, false);
  assert.equal(p.imageSelector, "#cap");
  assert.equal(p.inputSelector, "#inp");

  assert.deepEqual(ocr.profileDecodeOptions({}), { charset: "any", length: 0, beamWidth: 1 });
  const digits = ocr.profileDecodeOptions({ charset: "digits", length: 4 });
  assert.equal(digits.charset, "digits");
  assert.equal(digits.length, 4);
  assert.ok(digits.beamWidth >= 2);
  const custom = ocr.profileDecodeOptions({ customCharset: "AB12" });
  assert.equal(custom.charset, "AB12");
  assert.ok(custom.beamWidth >= 2);
  assert.deepEqual(ocr.profileDecodeOptions({ preprocess: "otsu", imageSelector: "#c" }), {
    charset: "any",
    length: 0,
    beamWidth: 1
  });
});

test("站点启用白名单：规则归一化与域名后缀匹配", () => {
  assert.deepEqual(ocr.normalizeEnabledSites(null), []);
  assert.deepEqual(
    ocr.normalizeEnabledSites('["Example.com", "*.example.com", "bad/path", "*", "file://"]'),
    ["example.com", "*", "file://"]
  );
  assert.deepEqual(ocr.normalizeEnabledSites(["A.com", "a.com", "*.b.com"]), ["a.com", "b.com"]);

  assert.equal(ocr.siteRuleMatches("example.com", "example.com"), true);
  assert.equal(ocr.siteRuleMatches("docs.example.com", "example.com"), true);
  assert.equal(ocr.siteRuleMatches("badexample.com", "example.com"), false);
  assert.equal(ocr.siteRuleMatches("x.com", "*"), true);
  assert.equal(ocr.siteRuleMatches("file://", "file://"), true);
  assert.equal(ocr.siteRuleMatches("", "*"), false);
});
