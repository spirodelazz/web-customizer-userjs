// ==UserScript==
// @name         网页助手 · X
// @namespace    https://github.com/spirodelazz/web-customizer-userjs#x
// @description  网页助手 X（推特）专版：隐藏右侧栏只保留导航与时间线，可自定义主栏宽度。
// @author       spirodelazz
// @homepageURL  https://github.com/spirodelazz/web-customizer-userjs
// @supportURL   https://github.com/spirodelazz/web-customizer-userjs/issues
// @source       https://github.com/spirodelazz/web-customizer-userjs/
// @downloadURL  https://raw.githubusercontent.com/spirodelazz/web-customizer-userjs/main/web-customizer-x.user.js
// @updateURL    https://raw.githubusercontent.com/spirodelazz/web-customizer-userjs/main/web-customizer-x.user.js
// @match        *://*.x.com/*
// @match        *://*.twitter.com/*
// @run-at       document-start
// @noframes
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_registerMenuCommand
// @license      MIT
// ==/UserScript==

(function () {
  "use strict";
  var WB_TARGET_ID = "x";
