// ==UserScript==
// @name         网页助手 · 知乎
// @namespace    https://github.com/spirodelazz/web-customizer-userjs#zhihu
// @description  网页助手知乎专版：隐藏左右侧栏、自定义中间内容宽度（默认 850px 居中，支持按页面覆盖）、左侧导航永久隐藏并保留右下角创作按钮、全页面默认收起回答、双击或左键两侧快捷收起、简约卡片式分隔与可选阅读排版；可选展开问题描述、移除未登录弹窗、净化搜索与高亮链接、站外直链，以及本地屏蔽用户 / 关键词 / 视频 / 文章 / 想法 / 盐选等内容。
// @author       spirodelazz
// @homepageURL  https://github.com/spirodelazz/web-customizer-userjs
// @supportURL   https://github.com/spirodelazz/web-customizer-userjs/issues
// @source       https://github.com/spirodelazz/web-customizer-userjs/
// @downloadURL  https://raw.githubusercontent.com/spirodelazz/web-customizer-userjs/main/web-customizer-zhihu.user.js
// @updateURL    https://raw.githubusercontent.com/spirodelazz/web-customizer-userjs/main/web-customizer-zhihu.user.js
// @match        *://*.zhihu.com/*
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
  var WB_TARGET_ID = "zhihu";
