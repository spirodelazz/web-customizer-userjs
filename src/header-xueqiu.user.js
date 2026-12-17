// ==UserScript==
// @name         网页定制助手 · 雪球
// @namespace    https://github.com/spirodelazz/web-customizer-userjs#xueqiu
// @version      2.24.0
// @description  网页定制助手雪球专版：隐藏右侧栏并拉宽正文（首页 / 帖子 / 用户主页 / 个股与指数页，可调中间栏与正文最大宽度）、精简左侧导航（隐藏行情 / 基金 / 私募 / 我的资产 / 创作者中心）、防页面自动跳顶。
// @author       spirodelazz
// @homepageURL  https://github.com/spirodelazz/web-customizer-userjs
// @supportURL   https://github.com/spirodelazz/web-customizer-userjs/issues
// @source       https://github.com/spirodelazz/web-customizer-userjs/
// @downloadURL  https://raw.githubusercontent.com/spirodelazz/web-customizer-userjs/main/web-customizer-xueqiu.user.js
// @updateURL    https://raw.githubusercontent.com/spirodelazz/web-customizer-userjs/main/web-customizer-xueqiu.user.js
// @match        *://*.xueqiu.com/*
// @run-at       document-end
// @noframes
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_registerMenuCommand
// @grant        unsafeWindow
// @license      MIT
// ==/UserScript==

(function () {
  "use strict";
