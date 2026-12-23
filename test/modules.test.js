"use strict";
// 构建产物回归：在隔离上下文中执行产物，取出真实模块声明做规格校验
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const util = require("../src/core/util.js");

const ARTIFACT = path.join(__dirname, "..", "web-customizer.user.js");
// 平台专版清单：各自的模块集合与 @match（与 build.js 的 TARGETS 对应）
const PLATFORMS = {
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
      "  globalThis.__wbBiliWideCss = typeof biliWideCss === 'function' ? biliWideCss : null;",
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
  vm.runInNewContext(probe, sandbox, { filename: file || "web-customizer.user.js" });
  return sandbox;
}

function loadModuleDefs() {
  return loadSandbox().__wbDefs;
}

// 直接读取构建产物的当前配置 schema，后续升级无需逐个改写测试里的魔法数字
const SCHEMA = loadSandbox().__wbConfigSchema;

test("构建产物：模块声明通过 validateModuleSpecs 校验", () => {
  const defs = loadModuleDefs();
  assert.ok(Array.isArray(defs) && defs.length >= 5, "应解析到全部模块");
  assert.deepEqual(util.validateModuleSpecs(defs), []);
});

test("构建产物：知乎布尔设置声明与默认值一致", () => {
  const defs = loadModuleDefs();
  const zh = defs.find((d) => d.id === "zhihuWide");
  assert.ok(zh, "应存在 zhihuWide 模块");
  const hideNav = zh.settings.find((s) => s.key === "hideSideNav");
  const card = zh.settings.find((s) => s.key === "cardStyle");
  assert.equal(hideNav.type, "boolean");
  assert.equal(card.type, "boolean");
  assert.equal(zh.defaults.hideSideNav, true);
  assert.equal(zh.defaults.cardStyle, true);
});

test("构建产物：旧版 0/1 配置归一为布尔值", () => {
  const defs = loadModuleDefs();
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
  assert.equal(disabled.modules.biliRandom.enabled, false);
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
  assert.equal(cfg.modules.biliRandom.enabled, true);
  assert.equal(cfg.modules.backToTop.showThreshold, 0);
  assert.deepEqual(cfg.modules.backToTop.btnPos, { left: 120, top: 300 });
  assert.equal(
    store.wb_web_customizer_config_v2.modules.backToTop.enabled,
    false,
    "迁移结果应写回 v2 键"
  );
  assert.ok(store.wb_web_customizer_config_v1, "旧键应保留");
});

test("配置加载：JSON 字符串化配置可解析，损坏字符串回退默认，v2 键下的旧结构迁移写回", () => {
  let sb = loadSandbox({
    wb_web_customizer_config_v2: JSON.stringify({
      theme: "dark",
      modules: { zhihuWide: { contentWidth: 1000 } }
    })
  });
  let cfg = sb.__wbLoadConfig();
  assert.equal(cfg.theme, "dark");
  assert.equal(cfg.modules.zhihuWide.contentWidth, 1000);

  sb = loadSandbox({ wb_web_customizer_config_v2: "{broken" });
  cfg = sb.__wbLoadConfig();
  assert.equal(cfg.theme, "auto");
  assert.equal(cfg.modules.zhihuWide.contentWidth, 850);

  const store = {
    wb_web_customizer_config_v2: { showThreshold: 420, features: { biliRandom: false } }
  };
  cfg = loadSandbox(store).__wbLoadConfig();
  assert.equal(cfg.modules.backToTop.showThreshold, 420);
  assert.equal(cfg.modules.biliRandom.enabled, false);
  assert.equal(store.wb_web_customizer_config_v2.modules.backToTop.showThreshold, 420);
});

test("旧版配置迁移：独立 scrollGuard 模块并入 xueqiuWide 设置", () => {
  const norm = loadSandbox().__wbNormalizeConfig;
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

test("旧版配置迁移：全局黑名单并入全站模块、命中作用域站点关闭站点专属模块", () => {
  const norm = loadSandbox().__wbNormalizeConfig;
  const out = norm({
    schema: SCHEMA,
    globalBlacklist: ["B.com", "a.com", "xueqiu.com"],
    modules: { backToTop: { blacklist: ["a.com", "c.com"] } }
  });
  assert.deepEqual(out.modules.backToTop.blacklist, ["a.com", "c.com", "b.com", "xueqiu.com"]);
  assert.equal(out.modules.xueqiuWide.enabled, false);
  assert.equal(out.modules.biliRandom.enabled, true);
  assert.equal(out.modules.zhihuWide.enabled, true);

  // 旧版站点专属模块自带的模块黑名单：与作用域域名有交集即关闭
  const old = norm({
    schema: SCHEMA,
    modules: {
      biliRandom: { blacklist: ["www.bilibili.com"] },
      xSidebarHide: { blacklist: ["x.com"] },
      zhihuWide: { blacklist: ["zhuanlan.zhihu.com"] },
      xueqiuWide: { blacklist: ["baidu.com"] }
    }
  });
  assert.equal(old.modules.biliRandom.enabled, false);
  assert.equal(old.modules.xSidebarHide.enabled, false);
  assert.equal(old.modules.zhihuWide.enabled, false);
  assert.equal(old.modules.xueqiuWide.enabled, true, "与作用域无关的旧黑名单不关闭模块");

  // 旧配置里已移除的独立 xueqiuNav 模块键会被丢弃，其开关 / 黑名单迁移为 hideSideNav
  const merged = norm({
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

  const navBlacklisted = norm({
    schema: SCHEMA,
    modules: { xueqiuNav: { blacklist: ["xueqiu.com"] } }
  });
  assert.equal(
    navBlacklisted.modules.xueqiuWide.hideSideNav,
    false,
    "旧导航黑名单命中站点关闭导航精简"
  );

  const navEnabled = norm({
    schema: SCHEMA,
    modules: { xueqiuNav: { enabled: true, blacklist: ["baidu.com"] } }
  });
  assert.equal(navEnabled.modules.xueqiuWide.hideSideNav, true, "旧导航启用时默认保留精简导航");

  // 新键优先：xueqiuWide.hideSideNav 已存在时不被旧 xueqiuNav 覆盖
  const preferred = norm({
    schema: SCHEMA,
    modules: { xueqiuNav: { enabled: false }, xueqiuWide: { hideSideNav: true } }
  });
  assert.equal(preferred.modules.xueqiuWide.hideSideNav, true);
});

test("配置归一：站点模块保留 excludePaths（保留大小写、去重并规范化前导斜杠）", () => {
  const norm = loadSandbox().__wbNormalizeConfig;
  const out = norm({
    schema: SCHEMA,
    modules: {
      zhihuWide: { excludePaths: ["question/", "/Question/*", "/question"] },
      xueqiuWide: { excludePaths: "not-array" }
    }
  });
  assert.deepEqual(out.modules.zhihuWide.excludePaths, ["/question", "/Question/*"]);
  assert.deepEqual(out.modules.xueqiuWide.excludePaths, []);
});

test("旧版配置迁移：默认宽度 800 按 schema 一次性升级到 850", () => {
  const norm = loadSandbox().__wbNormalizeConfig;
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
  const norm = loadSandbox().__wbNormalizeConfig;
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
  assert.equal(cfg.modules.biliRandom.enabled, false);
  assert.equal(cfg.modules.xueqiuWide.enabled, false, "旧全局黑名单命中作用域站点");
  assert.deepEqual(cfg.modules.backToTop.blacklist, ["xueqiu.com"]);
  assert.equal(store.wb_web_customizer_config_v2.schema, SCHEMA);

  // 旧 v2 配置（无 schema、含旧字段）读取后回收旧字段并写回，再次读取不再变动
  const oldV2 = {
    globalBlacklist: ["www.zhihu.com"],
    modules: {
      scrollGuard: { enabled: false },
      zhihuWide: { enabled: true, contentWidth: 800 },
      backToTop: { enabled: true, blacklist: [], showThreshold: 200, btnPos: { left: 1 } }
    }
  };
  const store2 = { wb_web_customizer_config_v2: oldV2 };
  const first = loadSandbox(store2).__wbLoadConfig();
  assert.equal(first.schema, SCHEMA);
  assert.equal(first.modules.zhihuWide.contentWidth, 850);
  assert.equal(first.modules.zhihuWide.enabled, false);
  assert.equal(first.modules.xueqiuWide.jumpGuard, false);
  assert.equal(first.modules.backToTop.btnPos, null);
  assert.deepEqual(first.modules.backToTop.blacklist, ["www.zhihu.com"]);
  const written = store2.wb_web_customizer_config_v2;
  assert.equal(written.schema, SCHEMA);
  assert.equal(written.globalBlacklist, undefined);
  assert.equal(written.modules.scrollGuard, undefined);
  const again = loadSandbox(store2).__wbLoadConfig();
  assert.deepEqual(again, first);
});

test("平台专版产物：只包含对应平台模块且 @match 限定平台域名", () => {
  for (const [file, spec] of Object.entries(PLATFORMS)) {
    const src = fs.readFileSync(path.join(__dirname, "..", file), "utf8");
    const defs = loadSandbox({}, file).__wbDefs;
    assert.deepEqual(defs.map((d) => d.id).sort(), spec.ids.slice().sort(), file + " 模块清单");
    assert.deepEqual(util.validateModuleSpecs(defs), [], file + " 模块声明");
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

test("平台专版配置：独立存储只读写本平台模块并应用默认值", () => {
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
});

test("配置迁移矩阵：v1 扁平 / v2 无 schema / 当前 schema 快照归一稳定", () => {
  const sb = loadSandbox();
  const norm = sb.__wbNormalizeConfig;
  const migrate = sb.__wbMigrateLegacy;

  // 1) v1 扁平结构：features 布尔兼容 + 阈值 0 + 悬浮球坐标 + 全局黑名单 + 主题调试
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
  assert.equal(v1.modules.biliRandom.enabled, true);

  // 2) v2 无 schema：旧字段回收 + 模块迁移钩子 + 0/1 布尔 + 字符串数字
  const v2old = norm({
    theme: "dark",
    globalBlacklist: ["xueqiu.com", "ads.example"],
    modules: {
      backToTop: { enabled: 0, showThreshold: "0", btnPos: { left: "bad", top: 10 } },
      biliRandom: { enabled: "1" },
      xueqiuWide: {},
      scrollGuard: { enabled: "0", minJump: "1500", quietMs: 600, blacklist: ["xueqiu.com"] },
      zhihuWide: { contentWidth: "800", hideSideNav: 1, cardStyle: "0" },
      removedModule: { foo: 1 }
    }
  });
  assert.equal(v2old.schema, SCHEMA);
  assert.deepEqual(Object.keys(v2old.modules).sort(), [
    "backToTop",
    "biliRandom",
    "biliWide",
    "xSidebarHide",
    "xueqiuWide",
    "zhihuWide"
  ]);
  assert.deepEqual(v2old.modules.backToTop, {
    enabled: false,
    blacklist: ["xueqiu.com", "ads.example"],
    showThreshold: 0,
    btnPos: null
  });
  assert.equal(v2old.modules.biliRandom.enabled, true);
  assert.equal(v2old.modules.xueqiuWide.enabled, false, "旧全局黑名单命中作用域站点关闭模块");
  assert.equal(v2old.modules.xueqiuWide.jumpGuard, false, "旧 scrollGuard 关闭并入");
  assert.equal(v2old.modules.xueqiuWide.minJump, 1500);
  assert.equal(v2old.modules.xueqiuWide.quietMs, 600);
  assert.equal(v2old.modules.zhihuWide.contentWidth, 850, "旧默认 800 升级 850");
  assert.equal(v2old.modules.zhihuWide.hideSideNav, true);
  assert.equal(v2old.modules.zhihuWide.cardStyle, false);

  // 3) 当前 schema：800 是用户主动设置，保持不变；坐标字符串数字归一
  const current = norm({
    schema: SCHEMA,
    modules: { zhihuWide: { contentWidth: 800 }, backToTop: { btnPos: { left: "10", top: 20 } } }
  });
  assert.equal(current.modules.zhihuWide.contentWidth, 800);
  assert.deepEqual(current.modules.backToTop.btnPos, { left: 10, top: 20 });

  // 4) 幂等：归一结果再次归一不变
  assert.deepEqual(norm(v2old), v2old);
  assert.deepEqual(norm(current), current);
});

test("模块迁移钩子：归属模块定义且只处理自己的字段", () => {
  const defs = loadModuleDefs();
  const byId = Object.fromEntries(defs.map((d) => [d.id, d]));
  for (const id of ["backToTop", "xueqiuWide", "zhihuWide", "xSidebarHide"]) {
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
    util.validateModuleSpecs([{ id: "x", label: "x", defaults: {}, migrate: "bad" }]).length,
    1
  );
});

test("biliWide CSS：隐藏规则恒定，自适应与固定宽度互斥", () => {
  const css = loadSandbox().__wbBiliWideCss;
  assert.equal(typeof css, "function", "产物应可取出 biliWideCss 纯函数");

  // 隐藏规则、UP 主面板定位与播放器比例与宽度设置无关，两种模式下都必须在
  for (const m of [{ videoWidth: 0 }, { videoWidth: 800 }]) {
    const text = css(m);
    assert.ok(
      text.includes("> :not(.up-panel-container){display:none!important;}"),
      "应隐藏 UP 主信息之后的右侧栏内容"
    );
    assert.ok(text.includes("#viewbox_report{padding-right:370px"), "标题行应为 UP 主面板留白");
    assert.ok(text.includes(".right-container{position:absolute"), "UP 主面板应绝对定位到首行右侧");
    assert.ok(text.includes("aspect-ratio:668/422"), "播放器应保持原比例");
  }

  const auto = css({ videoWidth: 0 });
  assert.ok(auto.includes("width:clamp(560px,77vw,100%)"), "默认按视口 77% 居中且窄屏回落 560px");
  assert.ok(!/\.video-container-v1\{width:\d+px/.test(auto), "自适应模式不应写入固定像素宽度");

  const fixed = css({ videoWidth: 800 });
  assert.ok(fixed.includes("width:800px!important"), "固定宽度模式应写入配置值");
  assert.ok(!fixed.includes("clamp(560px,77vw,100%)"), "固定宽度模式不叠加视口百分比宽度");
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
    "src/header.user.js": true,
    "src/header-zhihu.user.js": true,
    "src/header-bilibili.user.js": true,
    "src/header-xueqiu.user.js": false,
    "src/header-x.user.js": false
  };
  for (const [file, needUnsafe] of Object.entries(expected)) {
    const src = fs.readFileSync(path.join(__dirname, "..", file), "utf8");
    assert.equal(/^\/\/ @grant\s+unsafeWindow\s*$/m.test(src), needUnsafe, file);
  }
});
