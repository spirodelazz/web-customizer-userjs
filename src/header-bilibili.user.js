// ==UserScript==
// @name         网页助手 · B站
// @namespace    https://github.com/spirodelazz/web-customizer-userjs#bilibili
// @description  网页助手 B站专版：合集 / 分P 与视频列表随机播放（当前视频置顶、SPA 免刷新连播、顺序跨刷新续播、列表打乱），视频页隐藏右侧栏并扩宽视频。
// @author       spirodelazz
// @homepageURL  https://github.com/spirodelazz/web-customizer-userjs
// @supportURL   https://github.com/spirodelazz/web-customizer-userjs/issues
// @source       https://github.com/spirodelazz/web-customizer-userjs/
// @downloadURL  https://raw.githubusercontent.com/spirodelazz/web-customizer-userjs/main/web-customizer-bilibili.user.js
// @updateURL    https://raw.githubusercontent.com/spirodelazz/web-customizer-userjs/main/web-customizer-bilibili.user.js
// @match        *://www.bilibili.com/*
// @match        *://space.bilibili.com/*
// @run-at       document-start
// @noframes
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_registerMenuCommand
// @grant        unsafeWindow
// @license      MIT
// ==/UserScript==

(function () {
  "use strict";
  var WB_TARGET_ID = "bilibili";
