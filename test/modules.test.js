"use strict";
// 构建产物回归：在隔离上下文中执行产物，取出真实模块声明做规格校验
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const util = require("../src/core/util.js");
const moduleSpecs = require("../scripts/module-specs.js");

const ARTIFACT = path.join(__dirname, "..", "web-customizer-backtotop.user.js");
// 脚本变体清单：各自的模块集合与 @match（与 build.js 的 TARGETS 对应）
const PLATFORMS = {
  "web-customizer-backtotop.user.js": {
    ids: ["backToTop"],
    match: ["*://*/*"]
  },
  "web-customizer-zhihu.user.js": {
    ids: ["zhihuWide"],
    match: ["*://*.zhihu.com/*"]
  },
  "web-customizer-xueqiu.user.js": {
    ids: ["xueqiuWide"],
    match: ["*://*.xueqiu.com/*"]
  },
  "web-customizer-bilibili.user.js": {
    ids: ["biliRandom", "biliWide"],
    match: ["*://www.bilibili.com/*", "*://space.bilibili.com/*"]
  },
  "web-customizer-x.user.js": {
    ids: ["xSidebarHide"],
    match: ["*://*.x.com/*", "*://*.twitter.com/*"]
  },
  "web-customizer-douyin.user.js": {
    ids: ["douyinWide"],
    match: ["*://*.douyin.com/*"]
  }
};

function loadSandbox(store, file) {
  const artifactPath = file ? path.join(__dirname, "..", file) : ARTIFACT;
  const src = fs.readFileSync(artifactPath, "utf8");
  const probe = src.replace(
    /\}\)\(\);\s*$/,
    [
      "  globalThis.__wbDefs = MODULE_DEFS;",
      "  globalThis.__wbConfigSchema = CONFIG_SCHEMA;",
      "  globalThis.__wbNormalizeConfig = normalizeConfig;",
      "  globalThis.__wbMigrateLegacy = migrateLegacy;",
      "  globalThis.__wbLoadConfig = loadConfig;",
      "  globalThis.__wbZhClassifyRoute = typeof zhClassifyRoute === 'function' ? zhClassifyRoute : null;",
      "  globalThis.__wbZhResolveWidthForPage = typeof zhResolveWidthForPage === 'function' ? zhResolveWidthForPage : null;",
      "  globalThis.__wbBiliWideCss = typeof biliWideCss === 'function' ? biliWideCss : null;",
      "  globalThis.__wbDouyinWideCss = typeof douyinWideCss === 'function' ? douyinWideCss : null;",
      "})();",
      ""
    ].join("\n")
  );
  assert.notEqual(probe, src, "产物应以 IIFE 收尾");
  const savedStore = store || {};
  const sandbox = {
    console: { log() {}, debug() {}, warn() {}, error() {} },
    document: {
      readyState: "loading",
      addEventListener() {},
      getElementById() {
        return null;
      }
    },
    location: { hostname: "", protocol: "https:", href: "" },
    GM_getValue: (k, d) =>
      Object.prototype.hasOwnProperty.call(savedStore, k) ? savedStore[k] : d,
    GM_setValue: (k, v) => {
      savedStore[k] = v;
    },
    GM_registerMenuCommand() {},
    GM_info: { script: { version: "test" } },
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
    requestAnimationFrame() {}
  };
  sandbox.window = sandbox;
  vm.runInNewContext(probe, sandbox, {
    filename: file || "web-customizer-backtotop.user.js"
  });
  return sandbox;
}

function loadModuleDefs() {
  return Object.keys(PLATFORMS).flatMap((file) => loadSandbox({}, file).__wbDefs);
}

function loadVariant(file, store) {
  return loadSandbox(store, file);
}

// 直接读取构建产物的当前配置 schema，后续升级无需逐个改写测试里的魔法数字
const SCHEMA = loadVariant("web-customizer-backtotop.user.js").__wbConfigSchema;

test("构建产物：模块声明通过 validateModuleSpecs 校验", () => {
  const defs = loadModuleDefs();
  assert.ok(Array.isArray(defs) && defs.length === 7, "应解析到全部 7 个模块");
  assert.deepEqual(moduleSpecs.validateModuleSpecs(defs), []);
});

test("构建产物：知乎布尔设置声明与默认值一致", () => {
  const defs = loadVariant("web-customizer-zhihu.user.js").__wbDefs;
  const zh = defs.find((d) => d.id === "zhihuWide");
  assert.ok(zh, "应存在 zhihuWide 模块");
  const hideNav = zh.settings.find((s) => s.key === "hideSideNav");
  const card = zh.settings.find((s) => s.key === "cardStyle");
  assert.equal(hideNav.type, "boolean");
  assert.equal(card.type, "boolean");
  assert.equal(zh.defaults.hideSideNav, true);
  assert.equal(zh.defaults.cardStyle, true);
});

test("构建产物：知乎净化与过滤设置声明、默认值与列表归一", () => {
  const sb = loadVariant("web-customizer-zhihu.user.js");
  const zh = sb.__wbDefs.find((d) => d.id === "zhihuWide");
  assert.equal(zh.defaults.expandQuestionDescription, false);
  assert.equal(zh.defaults.removeLoginModal, true);
  assert.equal(zh.defaults.cleanSearch, true);
  assert.equal(zh.defaults.cleanHighlightLink, true);
  assert.equal(zh.defaults.directExternalLinks, false);
  assert.deepEqual(zh.defaults.blockedUsers, []);
  assert.deepEqual(zh.defaults.blockedKeywords, []);
  assert.equal(zh.defaults.blockKeywordsInComments, true);
  for (const key of [
    "blockVideo",
    "blockArticles",
    "blockPins",
    "blockYanXuan",
    "blockFollowReasons",
    "blockHotNonQuestion",
    "blockSearchPromos"
  ]) {
    assert.equal(zh.defaults[key], false, key + " 默认关闭");
    assert.equal(zh.settings.find((s) => s.key === key).type, "boolean");
  }
  assert.equal(zh.settings.find((s) => s.key === "blockedUsers").type, "list");
  assert.equal(zh.settings.find((s) => s.key === "blockedKeywords").type, "list");
  assert.equal(zh.settings.find((s) => s.key === "expandQuestionDescription").group, "阅读与收起");
  assert.equal(zh.settings.find((s) => s.key === "blockedUsers").group, "内容过滤");

  const norm = sb.__wbNormalizeConfig;
  const out = norm({
    schema: SCHEMA,
    modules: {
      zhihuWide: {
        blockedUsers: [" Alice ", "alice", "老王"],
        blockedKeywords: "关键词A\n关键词A\n bad  word ",
        directExternalLinks: "1",
        blockVideo: 0
      }
    }
  }).modules.zhihuWide;
  assert.deepEqual(out.blockedUsers, ["Alice", "老王"]);
  assert.deepEqual(out.blockedKeywords, ["关键词A", "bad word"]);
  assert.equal(out.directExternalLinks, true);
  assert.equal(out.blockVideo, false);
});

test("构建产物：知乎页面宽度 / 卡片拆分 / 阅读设置默认值", () => {
  const defs = loadVariant("web-customizer-zhihu.user.js").__wbDefs;
  const zh = defs.find((d) => d.id === "zhihuWide");
  for (const key of ["questionWidth", "feedWidth", "profileWidth", "articleWidth"]) {
    assert.equal(zh.defaults[key], 0, key + " 默认跟随全局");
  }
  assert.equal(zh.defaults.feedCardStyle, true);
  assert.equal(zh.defaults.answerCardStyle, true);
  assert.equal(zh.defaults.doubleClickCollapse, true);
  assert.equal(zh.defaults.autoCollapseAnswers, true);
  assert.equal(zh.defaults.sideClickCollapse, true);
  assert.equal(zh.settings.find((s) => s.key === "doubleClickCollapse").type, "boolean");
  assert.equal(zh.settings.find((s) => s.key === "autoCollapseAnswers").type, "boolean");
  assert.equal(zh.settings.find((s) => s.key === "sideClickCollapse").type, "boolean");
  assert.equal(zh.defaults.readerFontSize, 0);
  assert.equal(zh.defaults.readerLineHeight, 0);
  assert.equal(zh.settings.find((s) => s.key === "readerLineHeight").step, 0.1);
});

test("构建产物：雪球分项导航 / 按页宽度 / 阅读设置与诊断动作", () => {
  const defs = loadVariant("web-customizer-xueqiu.user.js").__wbDefs;
  const xq = defs.find((d) => d.id === "xueqiuWide");
  assert.ok(xq, "应存在雪球模块");
  for (const key of ["postWidth", "profileWidth", "stockWidth"]) {
    assert.equal(xq.defaults[key], 0, key + " 默认跟随全局");
    assert.equal(xq.settings.find((s) => s.key === key).type, undefined);
  }
  for (const key of [
    "hideSideNav",
    "hideNavMarket",
    "hideNavFund",
    "hideNavPrivate",
    "hideNavAssets",
    "hideNavCreator"
  ]) {
    assert.equal(xq.defaults[key], true, key + " 默认开启");
    assert.equal(xq.settings.find((s) => s.key === key).type, "boolean");
  }
  assert.equal(xq.defaults.readerFontSize, 0);
  assert.equal(xq.defaults.readerLineHeight, 0);
  assert.equal(xq.settings.find((s) => s.key === "readerLineHeight").step, 0.1);
  assert.ok(
    xq.actions.some((a) => a.id === "diag"),
    "应提供雪球布局诊断动作"
  );

  const norm = loadVariant("web-customizer-xueqiu.user.js").__wbNormalizeConfig;
  const out = norm({
    schema: SCHEMA,
    modules: {
      xueqiuWide: {
        postWidth: "900",
        readerFontSize: 99,
        readerLineHeight: "bad",
        hideNavMarket: "0"
      }
    }
  }).modules["xueqiuWide"];
  assert.equal(out.postWidth, 900);
  assert.equal(out.readerFontSize, 24);
  assert.equal(out.readerLineHeight, 0);
  assert.equal(out.hideNavMarket, false);
  assert.equal(out.hideNavFund, true);
});

test("知乎：统一页面分类与按页宽度解析", () => {
  const sb = loadVariant("web-customizer-zhihu.user.js");
  const classify = sb.__wbZhClassifyRoute;
  const resolve = sb.__wbZhResolveWidthForPage;
  assert.equal(typeof classify, "function");
  assert.equal(typeof resolve, "function");
  assert.equal(classify("/"), "feed");
  assert.equal(classify("/follow"), "feed");
  assert.equal(classify("/hot"), "feed");
  assert.equal(classify("/column/design"), "feed");
  assert.equal(classify("/question/123/answer/456"), "question");
  assert.equal(classify("/people/huang-wei-yan-30/answers"), "profile");
  assert.equal(classify("/org/zhihu"), "profile");
  assert.equal(classify("/search?q=%E7%9F%A5%E4%B9%8E"), "search");
  assert.equal(classify("/p/123456"), "article");
  assert.equal(classify("/collections/123"), "other");

  const cfg = {
    contentWidth: 850,
    questionWidth: 760,
    feedWidth: 920,
    profileWidth: 0,
    articleWidth: 700
  };
  assert.equal(resolve(cfg, "question"), 760);
  assert.equal(resolve(cfg, "feed"), 920);
  assert.equal(resolve(cfg, "search"), 920);
  assert.equal(resolve(cfg, "profile"), 850);
  assert.equal(resolve(cfg, "article"), 700);
  assert.equal(resolve({ ...cfg, questionWidth: 0 }, "question"), 850);
  assert.equal(resolve({ ...cfg, contentWidth: 0, profileWidth: 960 }, "profile"), 960);
  assert.equal(resolve({ ...cfg, contentWidth: 0, profileWidth: 0 }, "profile"), 0);
});

test("配置归一：知乎页面宽度与阅读排版设置夹取", () => {
  const norm = loadVariant("web-customizer-zhihu.user.js").__wbNormalizeConfig;
  const out = norm({
    schema: SCHEMA,
    modules: {
      zhihuWide: {
        questionWidth: 9999,
        feedWidth: -10,
        profileWidth: "720",
        articleWidth: "bad",
        readerFontSize: 99,
        readerLineHeight: 5
      }
    }
  });
  assert.equal(out.modules.zhihuWide.questionWidth, 2000);
  assert.equal(out.modules.zhihuWide.feedWidth, 0);
  assert.equal(out.modules.zhihuWide.profileWidth, 720);
  assert.equal(out.modules.zhihuWide.articleWidth, 0);
  assert.equal(out.modules.zhihuWide.readerFontSize, 24);
  assert.equal(out.modules.zhihuWide.readerLineHeight, 3);
});

test("构建产物：旧版 0/1 配置归一为布尔值", () => {
  const defs = loadVariant("web-customizer-zhihu.user.js").__wbDefs;
  const zh = defs.find((d) => d.id === "zhihuWide");
  const hideNav = zh.settings.find((s) => s.key === "hideSideNav");
  const card = zh.settings.find((s) => s.key === "cardStyle");
  assert.deepEqual(util.normalizeSettingValue(hideNav, 0, true), { value: false, fixed: false });
  assert.deepEqual(util.normalizeSettingValue(card, 1, false), { value: true, fixed: false });
  assert.deepEqual(util.normalizeSettingValue(hideNav, "bad", true), { value: true, fixed: true });
});

test("旧版配置迁移：showThreshold=0 不被 || 回退成 200", () => {
  const sb = loadSandbox();
  assert.equal(sb.__wbMigrateLegacy({ showThreshold: 0 }).modules.backToTop.showThreshold, 0);
  assert.equal(sb.__wbMigrateLegacy({ showThreshold: "0" }).modules.backToTop.showThreshold, 0);
  assert.equal(sb.__wbMigrateLegacy({ showThreshold: 320 }).modules.backToTop.showThreshold, 320);
  assert.equal(sb.__wbMigrateLegacy({}).modules.backToTop.showThreshold, 200);
  assert.equal(sb.__wbMigrateLegacy({ showThreshold: "" }).modules.backToTop.showThreshold, 200);
  assert.equal(sb.__wbMigrateLegacy({ showThreshold: "abc" }).modules.backToTop.showThreshold, 200);
  const disabled = sb.__wbMigrateLegacy({ features: { backToTop: false, biliRandom: false } });
  assert.equal(disabled.modules.backToTop.enabled, false);
  assert.equal(disabled.modules.biliRandom, undefined, "回到顶部脚本不注册 B 站模块");
  const bili = loadVariant("web-customizer-bilibili.user.js").__wbMigrateLegacy({
    features: { biliRandom: false }
  });
  assert.equal(bili.modules.biliRandom.enabled, false);
});

test("配置归一：debug 与 theme 字段保留 / 非法值回退默认", () => {
  const sb = loadSandbox();
  const norm = sb.__wbNormalizeConfig;
  assert.deepEqual(norm({ debug: true, theme: "dark", modules: {} }), {
    schema: SCHEMA,
    debug: true,
    theme: "dark",
    modules: norm({ modules: {} }).modules
  });
  assert.equal(norm({ theme: "light" }).theme, "light");
  assert.equal(norm({ theme: "sepia" }).theme, "auto");
  assert.equal(norm({}).theme, "auto");
  assert.equal(norm({ debug: "true" }).debug, false);
  assert.equal(norm({}).debug, false);
});

test("配置归一：旧版 0/1 模块开关与字符串数字阈值归一", () => {
  const norm = loadSandbox().__wbNormalizeConfig;
  assert.equal(norm({ modules: { backToTop: { enabled: 0 } } }).modules.backToTop.enabled, false);
  assert.equal(norm({ modules: { backToTop: { enabled: "0" } } }).modules.backToTop.enabled, false);
  assert.equal(norm({ modules: { backToTop: { enabled: "1" } } }).modules.backToTop.enabled, true);
  assert.equal(
    norm({ modules: { backToTop: { enabled: "false" } } }).modules.backToTop.enabled,
    false
  );
  assert.equal(norm({ modules: { backToTop: {} } }).modules.backToTop.enabled, true);
  assert.equal(
    norm({ modules: { backToTop: { showThreshold: "350" } } }).modules.backToTop.showThreshold,
    350
  );
  assert.equal(
    norm({ modules: { backToTop: { showThreshold: null } } }).modules.backToTop.showThreshold,
    200
  );
  assert.equal(
    norm({ modules: { backToTop: { showThreshold: "abc" } } }).modules.backToTop.showThreshold,
    200
  );
  assert.equal(
    norm({ modules: { backToTop: { showThreshold: "100abc" } } }).modules.backToTop.showThreshold,
    200
  );
  assert.equal(
    norm({ modules: { backToTop: { showThreshold: 0 } } }).modules.backToTop.showThreshold,
    0
  );
});

test("旧版配置迁移：0/1 开关、字符串配置与 v2 写回", () => {
  const store = {
    wb_web_customizer_config_v1: JSON.stringify({
      features: { backToTop: 0, biliRandom: 1 },
      showThreshold: "0",
      btnPos: { left: 120, top: 300 }
    })
  };
  const cfg = loadSandbox(store).__wbLoadConfig();
  assert.equal(cfg.modules.backToTop.enabled, false);
  assert.equal(cfg.modules.biliRandom, undefined);
  assert.equal(cfg.modules.backToTop.showThreshold, 0);
  assert.deepEqual(cfg.modules.backToTop.btnPos, { left: 120, top: 300 });
  assert.equal(
    store.wb_web_customizer_config_v2.modules.backToTop.enabled,
    false,
    "迁移结果应写回 v2 键"
  );
  assert.ok(store.wb_web_customizer_config_v1, "旧键应保留");

  const biliStore = {
    wb_web_customizer_config_v1: JSON.stringify({ features: { biliRandom: 0 } })
  };
  const bili = loadVariant("web-customizer-bilibili.user.js", biliStore).__wbLoadConfig();
  assert.equal(bili.modules.biliRandom.enabled, false);
  assert.equal(bili.modules.backToTop, undefined);
});

test("配置加载：JSON 字符串化配置可解析，损坏字符串回退默认，v2 键下的旧结构迁移写回", () => {
  let sb = loadVariant("web-customizer-zhihu.user.js", {
    wb_web_customizer_config_v2: JSON.stringify({
      theme: "dark",
      modules: { zhihuWide: { contentWidth: 1000 } }
    })
  });
  let cfg = sb.__wbLoadConfig();
  assert.equal(cfg.theme, "dark");
  assert.equal(cfg.modules.zhihuWide.contentWidth, 1000);

  sb = loadVariant("web-customizer-zhihu.user.js", {
    wb_web_customizer_config_v2: "{broken"
  });
  cfg = sb.__wbLoadConfig();
  assert.equal(cfg.theme, "auto");
  assert.equal(cfg.modules.zhihuWide.contentWidth, 850);

  const store = {
    wb_web_customizer_config_v2: { showThreshold: 420, features: { biliRandom: false } }
  };
  cfg = loadSandbox(store).__wbLoadConfig();
  assert.equal(cfg.modules.backToTop.showThreshold, 420);
  assert.equal(store.wb_web_customizer_config_v2.modules.backToTop.showThreshold, 420);

  const biliStore = {
    wb_web_customizer_config_v2: { showThreshold: 420, features: { biliRandom: false } }
  };
  const biliCfg = loadVariant("web-customizer-bilibili.user.js", biliStore).__wbLoadConfig();
  assert.equal(biliCfg.modules.biliRandom.enabled, false);
  assert.equal(biliCfg.modules.backToTop, undefined);
});

test("旧版配置迁移：独立 scrollGuard 模块并入 xueqiuWide 设置", () => {
  const norm = loadVariant("web-customizer-xueqiu.user.js").__wbNormalizeConfig;
  const off = norm({
    schema: SCHEMA,
    modules: { scrollGuard: { enabled: false, minJump: 2500, quietMs: 1500 } }
  }).modules.xueqiuWide;
  assert.equal(off.jumpGuard, false);
  assert.equal(off.minJump, 2500);
  assert.equal(off.quietMs, 1500);

  const kept = norm({ schema: SCHEMA, modules: { scrollGuard: { enabled: true, minJump: 2000 } } })
    .modules.xueqiuWide;
  assert.equal(kept.jumpGuard, true);
  assert.equal(kept.minJump, 2000);
  assert.equal(kept.quietMs, 800);

  // 已有新键优先于旧模块
  const newer = norm({
    schema: SCHEMA,
    modules: {
      scrollGuard: { enabled: false, quietMs: 100 },
      xueqiuWide: { jumpGuard: true, quietMs: 2000 }
    }
  }).modules.xueqiuWide;
  assert.equal(newer.jumpGuard, true);
  assert.equal(newer.quietMs, 2000);

  // 旧 scrollGuard 黑名单命中作用域站点等价于关闭防跳顶
  const black = norm({
    schema: SCHEMA,
    modules: { scrollGuard: { enabled: true, blacklist: ["xueqiu.com"] } }
  }).modules.xueqiuWide;
  assert.equal(black.jumpGuard, false);
});

test("旧版配置迁移：全站黑名单与站点专属模块黑名单按脚本分别归一", () => {
  const normBt = loadSandbox().__wbNormalizeConfig;
  const out = normBt({
    schema: SCHEMA,
    globalBlacklist: ["B.com", "a.com", "xueqiu.com"],
    modules: { backToTop: { blacklist: ["a.com", "c.com"] } }
  });
  assert.deepEqual(out.modules.backToTop.blacklist, ["a.com", "c.com", "b.com", "xueqiu.com"]);
  assert.equal(out.modules.xueqiuWide, undefined);

  const normBili = loadVariant("web-customizer-bilibili.user.js").__wbNormalizeConfig;
  assert.equal(
    normBili({ schema: SCHEMA, modules: { biliRandom: { blacklist: ["www.bilibili.com"] } } })
      .modules.biliRandom.enabled,
    false
  );
  const normX = loadVariant("web-customizer-x.user.js").__wbNormalizeConfig;
  assert.equal(
    normX({ schema: SCHEMA, modules: { xSidebarHide: { blacklist: ["x.com"] } } }).modules
      .xSidebarHide.enabled,
    false
  );
  const normZhihu = loadVariant("web-customizer-zhihu.user.js").__wbNormalizeConfig;
  assert.equal(
    normZhihu({ schema: SCHEMA, modules: { zhihuWide: { blacklist: ["zhuanlan.zhihu.com"] } } })
      .modules.zhihuWide.enabled,
    false
  );

  const normXq = loadVariant("web-customizer-xueqiu.user.js").__wbNormalizeConfig;
  const oldXq = normXq({
    schema: SCHEMA,
    modules: { xueqiuWide: { blacklist: ["baidu.com"] } }
  });
  assert.equal(oldXq.modules.xueqiuWide.enabled, true, "与作用域无关的旧黑名单不关闭模块");

  // 旧配置里已移除的独立 xueqiuNav 模块键会被丢弃，其开关 / 黑名单迁移为 hideSideNav
  const merged = normXq({
    schema: SCHEMA,
    modules: { xueqiuNav: { enabled: false }, xueqiuWide: { enabled: true } }
  });
  assert.equal(merged.modules.xueqiuNav, undefined);
  assert.equal(merged.modules.xueqiuWide.enabled, true);
  assert.equal(
    merged.modules.xueqiuWide.hideSideNav,
    false,
    "旧 xueqiuNav 关闭迁移为 hideSideNav=false"
  );

  const navBlacklisted = normXq({
    schema: SCHEMA,
    modules: { xueqiuNav: { blacklist: ["xueqiu.com"] } }
  });
  assert.equal(
    navBlacklisted.modules.xueqiuWide.hideSideNav,
    false,
    "旧导航黑名单命中站点关闭导航精简"
  );

  const navEnabled = normXq({
    schema: SCHEMA,
    modules: { xueqiuNav: { enabled: true, blacklist: ["baidu.com"] } }
  });
  assert.equal(navEnabled.modules.xueqiuWide.hideSideNav, true, "旧导航启用时默认保留精简导航");

  // 新键优先：xueqiuWide.hideSideNav 已存在时不被旧 xueqiuNav 覆盖
  const preferred = normXq({
    schema: SCHEMA,
    modules: { xueqiuNav: { enabled: false }, xueqiuWide: { hideSideNav: true } }
  });
  assert.equal(preferred.modules.xueqiuWide.hideSideNav, true);
});

test("配置归一：站点模块保留 excludePaths（保留大小写、去重并规范化前导斜杠）", () => {
  const normZhihu = loadVariant("web-customizer-zhihu.user.js").__wbNormalizeConfig;
  const out = normZhihu({
    schema: SCHEMA,
    modules: {
      zhihuWide: { excludePaths: ["question/", "/Question/*", "/question"] }
    }
  });
  assert.deepEqual(out.modules.zhihuWide.excludePaths, ["/question", "/Question/*"]);
  const normXq = loadVariant("web-customizer-xueqiu.user.js").__wbNormalizeConfig;
  const xq = normXq({
    schema: SCHEMA,
    modules: { xueqiuWide: { excludePaths: "not-array" } }
  });
  assert.deepEqual(xq.modules.xueqiuWide.excludePaths, []);
});

test("旧版配置迁移：默认宽度 800 按 schema 一次性升级到 850", () => {
  const norm = loadVariant("web-customizer-zhihu.user.js").__wbNormalizeConfig;
  assert.equal(
    norm({ modules: { zhihuWide: { contentWidth: 800 } } }).modules.zhihuWide.contentWidth,
    850
  );
  assert.equal(
    norm({ modules: { zhihuWide: { contentWidth: "800" } } }).modules.zhihuWide.contentWidth,
    850
  );
  assert.equal(
    norm({ modules: { zhihuWide: { contentWidth: 0 } } }).modules.zhihuWide.contentWidth,
    0
  );
  // 已写入当前 schema 后用户主动设 800 保持不变
  assert.equal(
    norm({ schema: SCHEMA, modules: { zhihuWide: { contentWidth: 800 } } }).modules.zhihuWide
      .contentWidth,
    800
  );
  assert.equal(
    norm({ modules: { zhihuWide: { contentWidth: "100abc" } } }).modules.zhihuWide.contentWidth,
    850
  );
});

test("旧版配置迁移：X 主栏默认宽度 0 按 schema 一次性升级到 720", () => {
  const norm = loadVariant("web-customizer-x.user.js").__wbNormalizeConfig;
  assert.equal(
    norm({ modules: { xSidebarHide: { mainWidth: 0 } } }).modules.xSidebarHide.mainWidth,
    720
  );
  assert.equal(norm({}).modules.xSidebarHide.mainWidth, 720);
  assert.equal(
    norm({ modules: { xSidebarHide: { mainWidth: 900 } } }).modules.xSidebarHide.mainWidth,
    900
  );
  // 已写入当前 schema 后用户主动设 0（保持 X 默认）保持不变
  assert.equal(
    norm({ schema: SCHEMA, modules: { xSidebarHide: { mainWidth: 0 } } }).modules.xSidebarHide
      .mainWidth,
    0
  );
});

test("配置归一：btnPos 非法坐标清理为 null，合法字符串数字转换为数字", () => {
  const norm = loadSandbox().__wbNormalizeConfig;
  assert.equal(
    norm({ modules: { backToTop: { btnPos: { left: "10px", top: 5 } } } }).modules.backToTop.btnPos,
    null
  );
  assert.equal(
    norm({ modules: { backToTop: { btnPos: { left: 10 } } } }).modules.backToTop.btnPos,
    null
  );
  assert.deepEqual(
    norm({ modules: { backToTop: { btnPos: { left: "120", top: " 80 " } } } }).modules.backToTop
      .btnPos,
    { left: 120, top: 80 }
  );
});

test("旧版配置加载：多个旧键合并、旧字段回收写回并带 schema", () => {
  const store = {
    wb_backtop_config_v1: { showThreshold: 350, btnPos: { left: 50, top: 60 } },
    wb_web_customizer_config_v1: {
      features: { backToTop: true, biliRandom: false },
      showThreshold: 0,
      blacklist: ["xueqiu.com"]
    }
  };
  const cfg = loadSandbox(store).__wbLoadConfig();
  assert.equal(cfg.schema, SCHEMA);
  assert.equal(cfg.modules.backToTop.showThreshold, 0, "主配置的阈值覆盖较早的独立键");
  assert.deepEqual(
    cfg.modules.backToTop.btnPos,
    { left: 50, top: 60 },
    "独立键独有的位置被合并保留"
  );
  assert.equal(cfg.modules.biliRandom, undefined);
  assert.equal(cfg.modules.xueqiuWide, undefined);
  assert.deepEqual(cfg.modules.backToTop.blacklist, ["xueqiu.com"]);
  assert.equal(store.wb_web_customizer_config_v2.schema, SCHEMA);

  // 知乎：旧 v2 配置回收未注册模块并写回，再次读取不再变动
  const zhihuStore = {
    wb_web_customizer_config_v2: {
      globalBlacklist: ["www.zhihu.com"],
      modules: {
        scrollGuard: { enabled: false },
        zhihuWide: { enabled: true, contentWidth: 800 },
        backToTop: { enabled: true, blacklist: ["a.com"], showThreshold: 200 }
      }
    }
  };
  const zhihuFirst = loadVariant("web-customizer-zhihu.user.js", zhihuStore).__wbLoadConfig();
  assert.equal(zhihuFirst.schema, SCHEMA);
  assert.deepEqual(Object.keys(zhihuFirst.modules), ["zhihuWide"]);
  assert.equal(zhihuFirst.modules.zhihuWide.contentWidth, 850);
  assert.equal(zhihuFirst.modules.zhihuWide.enabled, false);
  assert.equal(zhihuStore.wb_web_customizer_config_v2.schema, SCHEMA);
  assert.equal(zhihuStore.wb_web_customizer_config_v2.globalBlacklist, undefined);
  assert.equal(zhihuStore.wb_web_customizer_config_v2.modules.scrollGuard, undefined);
  assert.deepEqual(
    loadVariant("web-customizer-zhihu.user.js", zhihuStore).__wbLoadConfig(),
    zhihuFirst
  );

  // 雪球：旧 scrollGuard 开关并入 xueqiuWide，未注册模块键被回收
  const xqStore = {
    wb_web_customizer_config_v2: {
      modules: { scrollGuard: { enabled: false }, backToTop: { enabled: true } }
    }
  };
  const xqFirst = loadVariant("web-customizer-xueqiu.user.js", xqStore).__wbLoadConfig();
  assert.equal(xqFirst.modules.xueqiuWide.jumpGuard, false);
  assert.equal(xqFirst.modules.backToTop, undefined);
  assert.deepEqual(loadVariant("web-customizer-xueqiu.user.js", xqStore).__wbLoadConfig(), xqFirst);

  // 回到顶部：旧全局黑名单并入自身，损坏坐标回退默认
  const btStore = {
    wb_web_customizer_config_v2: {
      globalBlacklist: ["www.zhihu.com"],
      modules: {
        zhihuWide: { enabled: true },
        backToTop: { enabled: true, blacklist: [], showThreshold: 200, btnPos: { left: 1 } }
      }
    }
  };
  const btFirst = loadSandbox(btStore).__wbLoadConfig();
  assert.equal(btFirst.modules.backToTop.btnPos, null);
  assert.deepEqual(btFirst.modules.backToTop.blacklist, ["www.zhihu.com"]);
  assert.equal(btFirst.modules.zhihuWide, undefined);
  assert.deepEqual(loadSandbox(btStore).__wbLoadConfig(), btFirst);
});

test("平台专版产物：只包含对应平台模块且 @match 限定平台域名", () => {
  for (const [file, spec] of Object.entries(PLATFORMS)) {
    const src = fs.readFileSync(path.join(__dirname, "..", file), "utf8");
    const defs = loadSandbox({}, file).__wbDefs;
    assert.deepEqual(defs.map((d) => d.id).sort(), spec.ids.slice().sort(), file + " 模块清单");
    assert.deepEqual(moduleSpecs.validateModuleSpecs(defs), [], file + " 模块声明");
    assert.ok(/^\/\/ @name\s+网页助手 · /m.test(src), file + " 应使用专版 @name");
    assert.ok(
      src.includes("// @downloadURL  ") && src.includes("/" + file + "\n"),
      file + " 更新地址指向自身"
    );
    for (const m of spec.match) {
      assert.ok(src.includes("// @match        " + m + "\n"), file + " 缺少 @match " + m);
    }
  }
});

test("独立脚本配置：只读写自身注册模块并应用默认值", () => {
  const bt = loadSandbox({
    wb_web_customizer_config_v2: {
      modules: {
        backToTop: { showThreshold: 333 },
        zhihuWide: { contentWidth: 900 }
      }
    }
  }).__wbLoadConfig();
  assert.deepEqual(Object.keys(bt.modules), ["backToTop"]);
  assert.equal(bt.modules.backToTop.showThreshold, 333);
  assert.equal(bt.modules.zhihuWide, undefined);

  const store = {
    wb_web_customizer_config_v2: {
      modules: { zhihuWide: { contentWidth: 800 }, biliRandom: { enabled: false } }
    }
  };
  const cfg = loadSandbox(store, "web-customizer-zhihu.user.js").__wbLoadConfig();
  assert.deepEqual(Object.keys(cfg.modules), ["zhihuWide"]);
  assert.equal(cfg.modules.zhihuWide.contentWidth, 850);
  assert.equal(cfg.modules.zhihuWide.hideSideNav, true);
  assert.equal(cfg.modules.biliRandom, undefined);

  // 雪球专版旧 scrollGuard 配置同样并入
  const xq = loadSandbox(
    {
      wb_web_customizer_config_v2: { modules: { scrollGuard: { enabled: false, quietMs: 1500 } } }
    },
    "web-customizer-xueqiu.user.js"
  ).__wbLoadConfig();
  assert.deepEqual(Object.keys(xq.modules).sort(), ["xueqiuWide"]);
  assert.equal(xq.modules.xueqiuWide.jumpGuard, false);
  assert.equal(xq.modules.xueqiuWide.quietMs, 1500);

  const dy = loadSandbox(
    {
      wb_web_customizer_config_v2: {
        modules: {
          xSidebarHide: { mainWidth: 900 },
          douyinNavHide: { enabled: false, excludePaths: ["/live"] }
        }
      }
    },
    "web-customizer-douyin.user.js"
  ).__wbLoadConfig();
  assert.deepEqual(Object.keys(dy.modules), ["douyinWide"]);
  assert.equal(dy.modules.douyinWide.enabled, false);
  assert.deepEqual(dy.modules.douyinWide.excludePaths, ["/live"]);
  assert.equal(dy.modules.douyinWide.videoClean, true);
});

test("配置迁移矩阵：v1 扁平 / v2 无 schema / 当前 schema 快照归一稳定", () => {
  const sb = loadSandbox();
  const norm = sb.__wbNormalizeConfig;
  const migrate = sb.__wbMigrateLegacy;

  // 1) v1 扁平结构：回到顶部脚本只保留 backToTop，忽略其它模块字段
  const v1 = migrate({
    features: { backToTop: 0, biliRandom: 1 },
    showThreshold: "0",
    btnPos: { left: "12", top: 30 },
    blacklist: ["evil.com"],
    theme: "dark",
    debug: true
  });
  assert.equal(v1.schema, SCHEMA);
  assert.equal(v1.theme, "dark");
  assert.equal(v1.debug, true);
  assert.deepEqual(v1.modules.backToTop, {
    enabled: false,
    blacklist: ["evil.com"],
    showThreshold: 0,
    btnPos: { left: 12, top: 30 }
  });
  assert.equal(v1.modules.biliRandom, undefined);

  // 2) v2 无 schema：按脚本分别归一各自命名空间，旧字段回收
  const btOld = norm({
    theme: "dark",
    globalBlacklist: ["ads.example"],
    modules: {
      backToTop: { enabled: 0, showThreshold: "0", btnPos: { left: "bad", top: 10 } },
      removedModule: { foo: 1 }
    }
  });
  assert.equal(btOld.schema, SCHEMA);
  assert.deepEqual(Object.keys(btOld.modules), ["backToTop"]);
  assert.deepEqual(btOld.modules.backToTop, {
    enabled: false,
    blacklist: ["ads.example"],
    showThreshold: 0,
    btnPos: null
  });

  const biliNorm = loadVariant("web-customizer-bilibili.user.js").__wbNormalizeConfig;
  const bili = biliNorm({
    modules: { biliRandom: { enabled: "1" }, backToTop: { enabled: false } }
  });
  assert.deepEqual(Object.keys(bili.modules).sort(), ["biliRandom", "biliWide"]);
  assert.equal(bili.modules.biliRandom.enabled, true);

  const xqNorm = loadVariant("web-customizer-xueqiu.user.js").__wbNormalizeConfig;
  const xq = xqNorm({
    modules: {
      xueqiuWide: {},
      scrollGuard: { enabled: "0", minJump: "1500", quietMs: 600, blacklist: ["xueqiu.com"] }
    }
  });
  assert.equal(xq.modules.xueqiuWide.jumpGuard, false);
  assert.equal(xq.modules.xueqiuWide.minJump, 1500);
  assert.equal(xq.modules.xueqiuWide.quietMs, 600);

  const zhihuNorm = loadVariant("web-customizer-zhihu.user.js").__wbNormalizeConfig;
  const zhihu = zhihuNorm({
    modules: { zhihuWide: { contentWidth: "800", hideSideNav: 1, cardStyle: "0" } }
  });
  assert.equal(zhihu.modules.zhihuWide.contentWidth, 850);
  assert.equal(zhihu.modules.zhihuWide.hideSideNav, true);
  assert.equal(zhihu.modules.zhihuWide.cardStyle, false);

  const dyNorm = loadVariant("web-customizer-douyin.user.js").__wbNormalizeConfig;
  const dy = dyNorm({ modules: { douyinNavHide: { enabled: "0" } } });
  assert.equal(dy.modules.douyinWide.enabled, false);

  // 3) 当前 schema：800 是用户主动设置，保持不变；坐标字符串数字归一
  const current = norm({
    schema: SCHEMA,
    modules: { zhihuWide: { contentWidth: 800 }, backToTop: { btnPos: { left: "10", top: 20 } } }
  });
  assert.equal(current.modules.zhihuWide, undefined);
  assert.deepEqual(current.modules.backToTop.btnPos, { left: 10, top: 20 });
  const currentZhihu = zhihuNorm({
    schema: SCHEMA,
    modules: { zhihuWide: { contentWidth: 800 } }
  });
  assert.equal(currentZhihu.modules.zhihuWide.contentWidth, 800);

  // 4) 幂等：归一结果再次归一不变
  assert.deepEqual(norm(btOld), btOld);
  assert.deepEqual(biliNorm(bili), bili);
  assert.deepEqual(xqNorm(xq), xq);
  assert.deepEqual(zhihuNorm(zhihu), zhihu);
  assert.deepEqual(dyNorm(dy), dy);
});

test("模块迁移钩子：归属模块定义且只处理自己的字段", () => {
  const defs = loadModuleDefs();
  const byId = Object.fromEntries(defs.map((d) => [d.id, d]));
  for (const id of ["backToTop", "xueqiuWide", "zhihuWide", "xSidebarHide", "douyinWide"]) {
    assert.equal(typeof byId[id].migrate, "function", id + " 应有 migrate 钩子");
  }
  for (const id of ["biliRandom", "biliWide"]) {
    assert.equal(byId[id].migrate, undefined, id + " 没有专属旧配置");
  }
  const xq = byId.xueqiuWide.migrate(
    {},
    {
      legacyModules: { scrollGuard: { enabled: "0", blacklist: [], minJump: 1600 } },
      hostsHit: () => false
    }
  );
  assert.equal(xq.jumpGuard, false);
  assert.equal(xq.minJump, 1600);
  assert.equal(
    byId.zhihuWide.migrate({ contentWidth: 800 }, { upgrading: true }).contentWidth,
    850
  );
  assert.equal(
    byId.zhihuWide.migrate({ contentWidth: 800 }, { upgrading: false }).contentWidth,
    800
  );
  assert.equal(byId.xSidebarHide.migrate({ mainWidth: 0 }, { upgrading: true }).mainWidth, 720);
  assert.equal(byId.xSidebarHide.migrate({ mainWidth: 900 }, { upgrading: true }).mainWidth, 900);
  assert.equal(byId.xSidebarHide.migrate({ mainWidth: 0 }, { upgrading: false }).mainWidth, 0);
  assert.equal(
    moduleSpecs.validateModuleSpecs([{ id: "x", label: "x", defaults: {}, migrate: "bad" }]).length,
    1
  );
});

test("biliWide 默认配置与 CSS：清爽 / 影院宽度自适应、原生外观与按需侧栏", () => {
  const def = loadVariant("web-customizer-bilibili.user.js").__wbDefs.find(
    (d) => d.id === "biliWide"
  );
  assert.deepEqual(def.defaults, { layoutMode: "clean", videoOnly: true, videoWidth: 0 });
  assert.equal(def.defaults.autoScroll, undefined, "旧自动滚动开关已由布局模式取代");
  const videoOnlySetting = def.settings.find((s) => s.key === "videoOnly");
  assert.equal(videoOnlySetting.type, "boolean");
  const mode = def.settings.find((s) => s.key === "layoutMode");
  assert.equal(mode.type, "select");
  assert.deepEqual(
    mode.options.map((o) => o.value),
    ["clean", "cinema"]
  );

  const css = loadVariant("web-customizer-bilibili.user.js").__wbBiliWideCss;
  assert.equal(typeof css, "function", "产物应可取出 biliWideCss 纯函数");

  // 隐藏规则、UP 主面板定位、播放器比例与侧栏与宽度设置无关
  for (const m of [
    { layoutMode: "clean", videoOnly: false, videoWidth: 0 },
    { layoutMode: "cinema", videoOnly: false, videoWidth: 0 },
    { layoutMode: "clean", videoOnly: false, videoWidth: 800 },
    { layoutMode: "cinema", videoOnly: false, videoWidth: 800 }
  ]) {
    const text = css(m);
    assert.ok(
      text.includes("> :not(.up-panel-container){display:none!important;}"),
      "应隐藏 UP 主信息之后的右侧栏内容"
    );
    assert.ok(text.includes("#viewbox_report{padding-right:370px"), "标题行应为 UP 主面板留白");
    assert.ok(
      text.includes("#viewbox_report{height:72px!important;min-height:72px!important;"),
      "标题 / UP 主区应为 72px 高"
    );
    assert.ok(
      text.includes(".up-info-container{height:64px!important;min-height:64px!important;"),
      "UP 主信息卡片应为 64px 高"
    );
    assert.ok(
      text.includes(".up-info-container .up-description{display:none!important;}"),
      "UP 主简介应隐藏以压缩顶部区域"
    );
    assert.ok(text.includes(".right-container{position:absolute"), "UP 主面板应绝对定位到首行右侧");
    assert.ok(text.includes("aspect-ratio:16/9"), "播放器应为纯 16:9，不含底部弹幕栏");
    assert.ok(
      text.includes(".bpx-player-sending-area{display:none!important;}"),
      "隐藏播放器底部观看人数与弹幕输入工具栏"
    );
    assert.ok(!text.includes("#playerWrap::before"), "不应叠加暗色舞台伪元素");
    assert.ok(!text.includes("border-radius:14px"), "播放器不应改造成大圆角卡片");
    assert.ok(!text.includes("box-shadow:0 18px 48px"), "播放器不应加厚重阴影");
    assert.ok(!text.includes(".wb-bili-toolbar"), "不应注入悬浮工具条");
    assert.ok(
      text.includes('[data-wb-bili-has="1"] .wb-bili-toggle{display:block!important;}'),
      "仅合集视频应显示选集入口"
    );
    assert.ok(
      text.includes(
        'html[data-wb-bili-drawer="1"] .video-container-v1 .right-container .right-container-inner > :is(.rcmd-tab,.video-pod,.video-sections,.video-episode-info){display:block!important;position:fixed!important;'
      ),
      "合集面板应切换为固定浮层，不参与视频布局"
    );
    assert.ok(text.includes('html[data-wb-bili-drawer="1"]'), "合集面板展开状态应可切换");
    assert.ok(
      text.includes("> :not(.video-pod){display:none!important;}"),
      "右侧面板只展示合集，隐藏推荐列表"
    );
    assert.ok(
      text.includes(".wb-bili-toggle{position:fixed!important;right:10px!important;"),
      "应提供轻量选集入口"
    );
  }

  const defaultOnly = css({ layoutMode: "clean", videoWidth: 0 });
  assert.ok(
    defaultOnly.includes(".video-container-v1 #viewbox_report{display:none!important;}") &&
      defaultOnly.includes(
        ".right-container .right-container-inner > .up-panel-container{display:none!important;}"
      ),
    "未显式关闭时默认只显示视频，隐藏标题与 UP 主，同时保留合集抽屉节点"
  );
  assert.ok(
    defaultOnly.includes("--wb-bili-w:max(560px,min(100vw,calc(177.78vh - 113.8px)))") &&
      defaultOnly.includes(
        "@supports (height:100dvh){:root{--wb-bili-w:max(560px,min(100vw,calc(177.78dvh - 113.8px)));}}"
      ) &&
      !defaultOnly.includes("78vw"),
    "仅视频模式应取消 78vw / 最大宽度限制，按视口可用高度放大播放器"
  );
  assert.ok(
    !defaultOnly.includes("#arc_toolbar_report") &&
      !defaultOnly.includes("#v_desc") &&
      !defaultOnly.includes("#commentapp") &&
      !defaultOnly.includes(":not(#playerWrap)"),
    "仅视频模式不应隐藏播放器下方的工具栏 / 简介 / 评论，而是靠放大播放器占用首屏"
  );
  assert.ok(
    !defaultOnly.includes(".right-container{display:none!important;}"),
    "仅视频模式不应隐藏承载合集抽屉的右侧容器"
  );

  const clean = css({ layoutMode: "clean", videoOnly: false, videoWidth: 0 });
  assert.ok(
    !clean.includes(".video-container-v1 #viewbox_report{display:none!important;}") &&
      !clean.includes(
        ".right-container .right-container-inner > .up-panel-container{display:none!important;}"
      ) &&
      !clean.includes("100vw,calc(177.78vh - 113.8px)"),
    "关闭仅视频模式后应恢复标题与 UP 主区域，并回到 78vw 宽度公式"
  );
  assert.ok(
    clean.includes("--wb-bili-w:max(560px,min(78vw,calc(177.78vh - 337.8px),1800px))"),
    "清爽模式默认宽度应按 78vw / 16:9 可用高度 / 1800px 三者取最小值"
  );
  assert.ok(
    clean.includes(
      "@supports (height:100dvh){:root{--wb-bili-w:max(560px,min(78vw,calc(177.78dvh - 337.8px),1800px));}}"
    ),
    "应优先使用动态视口高度 100dvh"
  );
  assert.ok(!clean.includes("88vw"), "清爽模式不应混入影院宽度");

  const cinema = css({ layoutMode: "cinema", videoOnly: false, videoWidth: 0 });
  assert.ok(
    cinema.includes("--wb-bili-w:max(560px,min(88vw,calc(177.78vh - 124.4px),1920px))"),
    "影院模式应使用 88vw 与更小的顶部预留高度，并限制 1920px"
  );
  assert.ok(!cinema.includes("78vw"), "影院模式不应混入清爽宽度");

  assert.ok(!clean.includes("--wb-bili-left"), "展开侧栏不应移动视频容器");
  assert.ok(
    clean.includes(
      'html[data-wb-bili-drawer="1"] .video-container-v1 .right-container .right-container-inner > .rcmd-tab ~ .rcmd-tab'
    ),
    "应隐藏重复渲染的合集容器"
  );
  assert.ok(
    clean.includes(
      'html[data-wb-bili-drawer="1"] .video-container-v1 .right-container .right-container-inner > :is(.rcmd-tab,.video-pod,.video-sections,.video-episode-info) .video-pod__list{max-height:none!important;height:auto!important;'
    ),
    "合集列表应使用侧栏单一滚动条"
  );
  assert.ok(
    clean.includes(
      "> :is(.rcmd-tab,.video-pod,.video-sections,.video-episode-info) .video-pod__header{position:sticky!important;top:0!important;"
    ),
    "合集标题应吸顶"
  );
  assert.ok(
    clean.includes(
      "> :is(.rcmd-tab,.video-pod,.video-sections,.video-episode-info) .video-pod__item:hover{background:rgba(0,174,236,.06)!important;}"
    ),
    "合集条目应有轻量悬停反馈"
  );

  // 顶栏空占位折叠与顶部标题行居中
  assert.ok(
    clean.includes('html[data-wb-bili-header="empty"] #biliMainHeader{display:none!important;}'),
    "顶栏内容被隐藏时应折叠 64px 空占位"
  );
  assert.ok(
    clean.includes("> .up-panel-container > :not(.up-info-container){display:none!important;}") &&
      clean.includes(
        ".video-container-v1 .members-info-container,.video-container-v1 .members-info-v1{display:none!important;}"
      ),
    "UP 主区块内应隐藏创作团队面板与弹窗挂载点，避免覆盖播放器"
  );
  assert.ok(
    clean.includes(
      "#viewbox_report{height:72px!important;min-height:72px!important;padding-top:0!important;" +
        "padding-bottom:0!important;box-sizing:border-box!important;display:flex!important;" +
        "flex-direction:column!important;justify-content:center!important;}"
    ),
    "标题 / 信息行应在 72px 内垂直居中"
  );
  assert.ok(
    clean.includes(
      "#viewbox_report .video-info-title{height:24px!important;min-height:24px!important;}"
    ) &&
      clean.includes(
        ".video-title{font-size:18px!important;line-height:24px!important;font-weight:600!important;}"
      ),
    "标题容器高度应与单行标题一致"
  );

  // 合集浮层：卡片化、细滚动条、响应式头部与紧凑条目
  assert.ok(
    clean.includes(
      "border:1px solid var(--line_regular,rgba(0,0,0,.08))!important;border-radius:12px!important;"
    ),
    "合集浮层应有轻量边框与圆角"
  );
  assert.ok(
    clean.includes("background:var(--bg1,#fff)!important;") &&
      clean.includes("::-webkit-scrollbar{width:6px!important;height:6px!important;}"),
    "合集浮层应使用主题背景并收窄滚动条"
  );
  assert.ok(
    clean.includes("container-type:inline-size!important;container-name:wb-bili-pod!important;"),
    "合集浮层应声明容器查询以适配窄栏"
  );
  assert.ok(
    clean.includes(
      ".video-pod__header .header-top{display:flex!important;align-items:center!important;"
    ) &&
      clean.includes(
        ".video-pod__header .header-bottom{display:flex!important;flex-wrap:wrap!important;"
      ) &&
      clean.includes(".header-bottom .left .total-view{") &&
      clean.includes("white-space:nowrap!important;flex-shrink:0!important;"),
    "合集头部两行应使用 flex 布局且播放量不竖排换行"
  );
  assert.ok(
    clean.includes(".video-pod__header .view-mode:not(.wb-shuffle-btn){display:none!important;}") &&
      clean.includes(
        ".video-pod__header:not(:has(.header-bottom)) .header-top{padding-bottom:10px!important;"
      ),
    "多 P 视频选集应隐藏原生视图切换图标，并给只有一行的头部补分隔线"
  );
  assert.ok(
    clean.includes(
      ".header-bottom .right .subscribe-btn{width:auto!important;min-width:0!important;"
    ) && clean.includes("white-space:nowrap!important;"),
    "订阅按钮应自适应内容并禁止文字换行"
  );
  assert.ok(
    clean.includes("@container wb-bili-pod (max-width:165px){") &&
      clean.includes(
        ".video-pod__header .wb-shuffle-btn .wb-shuffle-text{display:none!important;}"
      ),
    "窄面板下随机播放与简介应缩成图标"
  );
  assert.ok(
    clean.includes(
      ".video-pod__item .simple-base-item{display:flex!important;align-items:center!important;"
    ) &&
      clean.includes("min-height:36px!important;padding:7px 6px!important;") &&
      clean.includes(".video-pod__item .title .title-txt{display:-webkit-box!important;") &&
      clean.includes("-webkit-line-clamp:2!important;"),
    "合集条目应使用舒适行高并允许两行标题省略"
  );
  assert.ok(
    clean.includes("counter-reset:wb-ep!important;") &&
      clean.includes("counter-increment:wb-ep!important;") &&
      clean.includes("content:counter(wb-ep,decimal-leading-zero)!important;") &&
      clean.includes('.simple-base-item.active::before{content:"▶"!important;'),
    "合集条目应显示两位数序号，当前播放条目显示播放标识"
  );
  assert.ok(
    clean.includes(
      ".video-pod__body{max-height:none!important;height:auto!important;overflow:visible!important;padding:0!important;margin:0!important;}"
    ) &&
      clean.includes(
        ".video-pod__list.multip{display:block!important;padding:8px 8px 10px!important;}"
      ),
    "多 P 视频选集应清除站点负外边距并强制列表单列排布"
  );
  assert.ok(
    clean.includes(
      ".video-pod__item.simple-base-item{display:flex!important;align-items:center!important;"
    ) &&
      clean.includes('.video-pod__item.simple-base-item::before{content:""!important;') &&
      clean.includes(
        ".video-pod__item.simple-base-item.active{background:rgba(0,174,236,.10)!important;"
      ) &&
      clean.includes(
        ".video-pod__item.simple-base-item.active .title{color:var(--Lb5,#00aeec)!important;"
      ),
    "simple-base-item 与 video-pod__item 同元素的多 P 条目应命中同款布局与选中态"
  );
  assert.ok(
    clean.includes("box-shadow:inset 3px 0 0 var(--Lb5,#00aeec)!important;") &&
      clean.includes("padding:1px 5px!important;border-radius:4px!important;") &&
      clean.includes(
        "background:rgba(0,174,236,.14)!important;color:var(--Lb5,#00aeec)!important;"
      ),
    "当前播放条目应有左侧强调条，时长显示为轻量标签"
  );
  assert.ok(
    clean.includes("left:var(--wb-bili-close-left,auto)!important;right:auto!important;"),
    "关闭按钮应随面板滚动条宽度动态定位"
  );
  // 视频始终独立居中；合集为贴视口右缘的默认收起抽屉
  assert.ok(
    clean.includes(".video-container-v1{width:var(--wb-bili-w)!important;") &&
      clean.includes(
        ".video-container-v1 .left-container{width:100%!important;flex:none!important;min-width:0!important;}"
      ) &&
      !clean.includes("--wb-bili-total-w") &&
      !clean.includes("--wb-bili-side-w"),
    "视频容器始终按自身居中宽度计算，不再为侧栏让位"
  );
  assert.ok(
    clean.includes(
      ".video-container-v1 .right-container{position:absolute!important;top:0!important;right:0!important;" +
        "width:350px!important;margin-left:0!important;z-index:3!important;}"
    ),
    "UP 主信息始终对齐视频右缘"
  );
  assert.ok(
    clean.includes("right:var(--wb-bili-panel-right,10px)!important;left:auto!important;") &&
      clean.includes(
        "height:auto!important;max-height:var(--wb-bili-panel-max-h,520px)!important;"
      ) &&
      clean.includes("border-radius:12px!important;") &&
      clean.includes("box-shadow:0 12px 32px rgba(0,0,0,.16)!important;"),
    "合集抽屉应贴视口右缘以浮层展示，高度随内容自适应"
  );
  assert.ok(
    clean.includes(".wb-bili-pod-foot{position:sticky!important;bottom:0!important;") &&
      clean.includes(".wb-bili-pod-bar i{display:block!important;height:100%!important;") &&
      clean.includes(".wb-bili-pod-foot.is-end .wb-bili-pod-next{display:none!important;}") &&
      clean.includes(".wb-bili-pod-foot:not(.is-end) .wb-bili-pod-end{display:none!important;}"),
    "合集底栏应吸底展示进度条与接下来播放，并在最后一集隐藏下一集入口"
  );

  const fixed = css({ layoutMode: "clean", videoOnly: false, videoWidth: 800 });
  assert.ok(
    fixed.includes("--wb-bili-w:min(800px,calc(100vw - 20px))"),
    "固定宽度模式应写入配置值并限制在视口内"
  );
  assert.ok(!fixed.includes("max(560px,min("), "固定宽度模式不叠加自适应宽度");
});

test("douyinWideCss：默认隐藏左侧整栏、右侧面板隐藏 AI、视频页清爽与推广隐藏规则", () => {
  const css = loadVariant("web-customizer-douyin.user.js").__wbDouyinWideCss;
  assert.equal(typeof css, "function", "产物应可取出 douyinWideCss 纯函数");
  const text = css();
  assert.ok(
    text.includes('#douyin-navigation,[data-e2e="douyin-navigation"]{display:none!important;}'),
    "默认应隐藏整个左侧导航栏"
  );
  assert.ok(
    text.includes(
      "#douyin-right-container{flex:1 1 auto!important;width:auto!important;min-width:0!important;}"
    ),
    "隐藏左栏后应让右侧主容器铺满"
  );
  assert.ok(
    text.includes("#douyin-header{left:0!important;width:100%!important;}"),
    "隐藏左栏后应释放固定顶栏的左侧偏移"
  );
  for (const tab of [
    "tab-discover",
    "tab-aisearch",
    "tab-live",
    "tab-vs",
    "tab-series",
    "tab-microgame"
  ]) {
    assert.ok(!text.includes(tab), tab + " 在整栏隐藏时不应再生成未锚定的 :has() 行规则");
  }
  for (const kept of ["tab-recommend", "tab-follow", "tab-friend", "tab-user_self"]) {
    assert.ok(!text.includes(kept), kept + " 不应被隐藏");
  }
  assert.ok(text.includes('[data-e2e="related-video"]'), "应隐藏视频页右侧合集 / 推荐列");
  assert.ok(text.includes("flex:1 1 auto!important"), "应让视频左列填满版心");
  assert.ok(
    text.includes('#videoSideCard .semi-tabs-bar > .semi-tabs-tab:has(svg[viewBox="0 0 35 22"])'),
    "应通过 AI 图标隐藏右侧面板 AI 标签"
  );
  assert.ok(
    text.includes("#videoSideCard .semi-tabs-bar > .semi-tabs-tab:first-child:has(svg)"),
    "应兜底隐藏右侧面板首个图标标签"
  );
  assert.ok(text.includes('[data-wb-dy-ai="1"]'), "应隐藏已标记的右侧 AI 标签");
  assert.ok(
    text.includes('[data-wb-dy-related="1"]{display:none!important;}'),
    "应隐藏合集视频右侧面板的「相关推荐」标签"
  );
  assert.ok(
    text.includes('[data-wb-dy-mix-hidden="1"]{display:none!important;}'),
    "应隐藏合集搜索未命中的条目"
  );
  assert.ok(
    text.includes("#wb-dy-mix-toolbar{position:fixed;"),
    "合集工具条应以固定悬浮层显示，避免被站点重渲染挪到列表内部"
  );
  assert.ok(!text.includes("backdrop-filter"), "固定工具条不叠加 backdrop-filter 合成开销");
  assert.ok(
    text.includes(
      '[data-e2e="video-detail"] > div:has(> [data-e2e="related-video"]):not(:has([data-e2e="aweme-mix"])){display:none!important;}'
    ),
    "清爽模式应保留包含合集面板的右侧栏，只隐藏纯推荐列"
  );
  assert.ok(text.includes("#wb-dy-mix-search{"), "应提供合集搜索输入框样式");
  assert.ok(text.includes("#wb-dy-mix-top{"), "应提供回到合集顶部按钮样式");
  assert.ok(text.includes("#wb-dy-mix-current{"), "应提供定位当前播放剧集按钮样式");
  assert.ok(
    text.includes('#wb-dy-mix-toolbar[data-wb-dy-mix-compact="1"]'),
    "窄侧栏应启用紧凑工具条样式"
  );
  assert.ok(text.includes('[data-wb-dy-promo="1"]'), "应隐藏已标记的推广入口");
  assert.ok(
    text.includes("#wb-dy-quick-nav{position:absolute;left:0;top:0;height:100%;"),
    "隐藏整栏后应在顶栏左侧注入「推荐 / 关注 / 我的」快捷入口"
  );
  assert.ok(
    text.includes('#wb-dy-quick-nav>a[data-wb-dy-quick-on="1"]'),
    "快捷入口应有当前项高亮样式"
  );

  const partial = css({
    hideSideNav: false,
    hideLive: false,
    hideGames: false,
    videoClean: false,
    hideRightAi: false,
    hideRightRelated: false,
    mixTools: false,
    hidePromo: false
  });
  assert.ok(!partial.includes("#douyin-navigation"), "关闭整列隐藏后不注入左侧整栏规则");
  assert.ok(!partial.includes("#douyin-header"), "关闭整列隐藏后不覆写顶栏偏移");
  assert.ok(partial.includes(".tab-discover"), "未关闭的左侧入口继续隐藏");
  assert.ok(
    partial.includes('[data-e2e="douyin-navigation"] div:has(> div > .tab-discover)'),
    "关闭整列隐藏后 :has() 行规则应锚定在左侧导航容器内"
  );
  assert.ok(!partial.includes(".tab-live"), "关闭的直播入口应恢复");
  assert.ok(!partial.includes(".tab-microgame"), "关闭的小游戏入口应恢复");
  assert.ok(!partial.includes('[data-e2e="video-detail"]'), "关闭清爽模式后不注入视频页规则");
  assert.ok(!partial.includes("semi-tabs-tab"), "关闭右侧 AI 隐藏后不注入右侧面板规则");
  assert.ok(!partial.includes("data-wb-dy-related"), "关闭相关推荐隐藏后不注入对应规则");
  assert.ok(!partial.includes("wb-dy-mix-toolbar"), "关闭合集工具后不注入工具条规则");
  assert.ok(!partial.includes("data-wb-dy-mix-hidden"), "关闭合集工具后不注入过滤规则");
  assert.ok(!partial.includes('[data-wb-dy-promo="1"]'), "关闭推广隐藏后不注入推广规则");
  assert.ok(!partial.includes("#wb-dy-quick-nav"), "关闭整列隐藏后不注入顶栏快捷入口规则");
  assert.equal(
    css({
      hideSideNav: false,
      hideDiscover: false,
      hideAiSearch: false,
      hideLive: false,
      hideTheater: false,
      hideSeries: false,
      hideGames: false,
      videoClean: false,
      hideRightAi: false,
      hideRightRelated: false,
      mixTools: false,
      hidePromo: false
    }),
    ""
  );
});

test("构建产物：抖音默认隐藏整个左侧导航栏与右侧面板 AI 标签", () => {
  const defs = loadVariant("web-customizer-douyin.user.js").__wbDefs;
  const dy = defs.find((d) => d.id === "douyinWide");
  assert.ok(dy, "应存在 douyinWide 模块");
  assert.equal(dy.defaults.hideSideNav, true);
  assert.equal(dy.defaults.hideRightAi, true);
  assert.equal(dy.defaults.hideRightRelated, true);
  assert.equal(dy.defaults.mixTools, true);
  assert.equal(dy.defaults.prefetchMix, true);
  assert.ok(dy.settings.some((s) => s.key === "hideSideNav" && s.type === "boolean"));
  assert.ok(dy.settings.some((s) => s.key === "hideRightAi" && s.type === "boolean"));
  assert.ok(dy.settings.some((s) => s.key === "hideRightRelated" && s.type === "boolean"));
  assert.ok(dy.settings.some((s) => s.key === "mixTools" && s.type === "boolean"));
  assert.ok(dy.settings.some((s) => s.key === "prefetchMix" && s.type === "boolean"));
});

test("头部元数据：知乎默认宽度描述与模块 defaults 一致", () => {
  const defs = loadModuleDefs();
  const zh = defs.find((d) => d.id === "zhihuWide");
  const header = fs.readFileSync(path.join(__dirname, "..", "src", "header-zhihu.user.js"), "utf8");
  const m = header.match(/默认\s*(\d+)\s*px/);
  assert.ok(m, "知乎专版描述应写明默认宽度");
  assert.equal(Number(m[1]), zh.defaults.contentWidth);
});

test("头部元数据：各变体 @grant 与页面世界权限需求一致", () => {
  const expected = {
    "src/header-backtotop.user.js": false,
    "src/header-zhihu.user.js": true,
    "src/header-bilibili.user.js": true,
    "src/header-xueqiu.user.js": false,
    "src/header-x.user.js": false,
    "src/header-douyin.user.js": false
  };
  for (const [file, needUnsafe] of Object.entries(expected)) {
    const src = fs.readFileSync(path.join(__dirname, "..", file), "utf8");
    assert.equal(/^\/\/ @grant\s+unsafeWindow\s*$/m.test(src), needUnsafe, file);
  }
});
