// ==UserScript==
// @name         网页助手 · 验证码 OCR
// @namespace    https://github.com/spirodelazz/web-customizer-userjs#ocr
// @description  在网页内本地识别验证码文字：基于 PaddlePaddle PP-OCRv6_tiny_rec（ModelScope PP-OCRv6_tiny_rec_onnx）ONNX 模型在浏览器中离线推理，支持点选图片 / 画布、拖入或选择图片、识别剪贴板图片，结果一键复制或填入输入框。
// @author       spirodelazz
// @homepageURL  https://github.com/spirodelazz/web-customizer-userjs
// @supportURL   https://github.com/spirodelazz/web-customizer-userjs/issues
// @source       https://github.com/spirodelazz/web-customizer-userjs/
// @downloadURL  https://raw.githubusercontent.com/spirodelazz/web-customizer-userjs/main/web-customizer-ocr.user.js
// @updateURL    https://raw.githubusercontent.com/spirodelazz/web-customizer-userjs/main/web-customizer-ocr.user.js
// @match        *://*/*
// @run-at       document-start
// @noframes
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_registerMenuCommand
// @grant        GM_xmlhttpRequest
// @connect      www.modelscope.cn
// @connect      huggingface.co
// @connect      cdn.jsdelivr.net
// @connect      *
// @require      https://cdn.jsdelivr.net/npm/onnxruntime-web@1.18.0/dist/ort.wasm.min.js
// @license      MIT
// ==/UserScript==
