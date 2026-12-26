// ==UserScript==
// @name         网页助手 · 抖音
// @namespace    https://github.com/spirodelazz/web-customizer-userjs#douyin
// @description  网页助手抖音专版：默认隐藏整个左侧导航栏，右侧面板隐藏 AI 标签与合集视频「相关推荐」标签，进入合集后后台静默预加载完整剧集，右侧合集列表支持全量搜索与一键回到顶部，隐藏下载 / APP 与顶部营销推广，视频详情页清爽模式（隐藏右侧栏并加宽播放器）。
// @author       spirodelazz
// @homepageURL  https://github.com/spirodelazz/web-customizer-userjs
// @supportURL   https://github.com/spirodelazz/web-customizer-userjs/issues
// @source       https://github.com/spirodelazz/web-customizer-userjs/
// @downloadURL  https://raw.githubusercontent.com/spirodelazz/web-customizer-userjs/main/web-customizer-douyin.user.js
// @updateURL    https://raw.githubusercontent.com/spirodelazz/web-customizer-userjs/main/web-customizer-douyin.user.js
// @match        *://*.douyin.com/*
// @run-at       document-start
// @noframes
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_registerMenuCommand
// @license      MIT
// ==/UserScript==

(function () {
  "use strict";
  var WB_TARGET_ID = "douyin";
