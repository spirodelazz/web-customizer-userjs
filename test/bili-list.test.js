"use strict";
// B 站列表随机播放的异步拉取生命周期：完整分页、失败不落状态、取消与路由上下文。
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const ARTIFACT = path.join(__dirname, "..", "web-customizer-bilibili.user.js");
const STATE_KEY = "wb_bili_list_shuffle_v1";

function makeStorage() {
  const map = new Map();
  let gets = 0;
  return {
    map,
    gets() {
      return gets;
    },
    api: {
      get length() {
        return map.size;
      },
      key(i) {
        return Array.from(map.keys())[i] || null;
      },
      getItem(k) {
        gets++;
        return map.has(k) ? map.get(k) : null;
      },
      setItem(k, v) {
        map.set(k, String(v));
      },
      removeItem(k) {
        map.delete(k);
      }
    }
  };
}

function loadRuntime() {
  const src = fs.readFileSync(ARTIFACT, "utf8");
  const probe = src.replace(
    /\}\)\(\);\s*$/,
    [
      "  globalThis.__wbBiliList = {",
      "    listShuffleAct: listShuffleAct,",
      "    cancelBiliListFetch: cancelBiliListFetch,",
      "    fetching: function () { return listFetching; },",
      "    state: function () { return loadListState(); }",
      "  };",
      "})();",
      ""
    ].join("\n")
  );
  assert.notEqual(probe, src, "产物应以 IIFE 收尾");

  const session = makeStorage();
  const local = makeStorage();
  const location = {
    hostname: "www.bilibili.com",
    protocol: "https:",
    pathname: "/list/123",
    search: "?bvid=BV1aa",
    href: "https://www.bilibili.com/list/123?bvid=BV1aa",
    origin: "https://www.bilibili.com"
  };
  const sandbox = {
    console: { log() {}, debug() {}, warn() {}, error() {} },
    document: {
      readyState: "loading",
      hidden: false,
      addEventListener() {},
      getElementById() {
        return null;
      },
      querySelector() {
        return null;
      }
    },
    location,
    sessionStorage: session.api,
    localStorage: local.api,
    AbortController,
    URL,
    URLSearchParams,
    GM_getValue: (k, d) => d,
    GM_setValue() {},
    GM_registerMenuCommand() {},
    GM_info: { script: { version: "test" } },
    setTimeout(fn) {
      return setTimeout(fn, 0);
    },
    clearTimeout,
    setInterval,
    clearInterval,
    requestAnimationFrame() {}
  };
  sandbox.window = sandbox;
  sandbox.fetch = function () {
    return sandbox.__fetch.apply(null, arguments);
  };
  vm.runInNewContext(probe, sandbox, { filename: "web-customizer-bilibili.user.js" });
  return { sandbox, session, local, location };
}

function waitFor(check, timeout = 1000) {
  const started = Date.now();
  return new Promise((resolve, reject) => {
    (function poll() {
      if (check()) return resolve();
      if (Date.now() - started > timeout) return reject(new Error("waitFor timeout"));
      setTimeout(poll, 5);
    })();
  });
}

function chunk(items, hasMore, nextOffset) {
  return {
    ok: true,
    json: () =>
      Promise.resolve({
        code: 0,
        data: { mediaList: items.map((bv_id) => ({ bv_id })), hasMore, nextOffset }
      })
  };
}

test("B 站列表随机播放：完整分页后按捕获的 mid 写入顺序", async () => {
  const rt = loadRuntime();
  let calls = 0;
  rt.sandbox.__fetch = () => {
    calls++;
    return Promise.resolve(
      calls === 1 ? chunk(["BV1aa", "BV1bb"], true, 2) : chunk(["BV1cc"], false)
    );
  };
  rt.sandbox.__wbBiliList.listShuffleAct();
  await waitFor(() => !!rt.sandbox.__wbBiliList.state());
  const state = rt.sandbox.__wbBiliList.state();
  assert.equal(state.mid, "123");
  assert.equal(state.order.length, 3);
  assert.equal(state.order[0], "BV1aa");
  assert.equal(calls, 2);
  assert.ok(rt.local.map.has("wb_bili_list_cache_v1_123"));
});

test("B 站列表随机播放：翻页失败不把半截列表写入随机状态", async () => {
  const rt = loadRuntime();
  let calls = 0;
  rt.sandbox.__fetch = () => {
    calls++;
    if (calls === 1) return Promise.resolve(chunk(["BV1aa", "BV1bb"], true, 2));
    return Promise.resolve({ ok: true, json: () => Promise.resolve({ code: -400 }) });
  };
  rt.sandbox.__wbBiliList.listShuffleAct();
  await waitFor(() => calls >= 4 && !rt.sandbox.__wbBiliList.fetching());
  assert.equal(rt.sandbox.__wbBiliList.state(), null);
  assert.equal(rt.session.map.has(STATE_KEY), false);
});

test("B 站列表随机播放：取消拉取会中止请求并复位读取状态", async () => {
  const rt = loadRuntime();
  let aborted = false;
  rt.sandbox.__fetch = (url, opts) =>
    new Promise((resolve, reject) => {
      opts.signal.addEventListener(
        "abort",
        () => {
          aborted = true;
          const e = new Error("aborted");
          e.name = "AbortError";
          reject(e);
        },
        { once: true }
      );
    });
  rt.sandbox.__wbBiliList.listShuffleAct();
  await waitFor(() => rt.sandbox.__wbBiliList.fetching());
  rt.sandbox.__wbBiliList.cancelBiliListFetch();
  assert.equal(rt.sandbox.__wbBiliList.fetching(), false);
  await waitFor(() => aborted);
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.equal(rt.sandbox.__wbBiliList.state(), null);
});

test("B 站列表随机播放：拉取期间离开列表路由不会写入错误状态", async () => {
  const rt = loadRuntime();
  let release = null;
  rt.sandbox.__fetch = () =>
    new Promise((resolve) => {
      release = () => resolve(chunk(["BV1aa", "BV1bb"], true, 2));
    });
  rt.sandbox.__wbBiliList.listShuffleAct();
  await waitFor(() => !!release && rt.sandbox.__wbBiliList.fetching());
  rt.location.pathname = "/video/BV1zz";
  rt.location.href = "https://www.bilibili.com/video/BV1zz";
  release();
  await waitFor(() => !rt.sandbox.__wbBiliList.fetching());
  assert.equal(rt.sandbox.__wbBiliList.state(), null);
});

test("B 站列表随机播放：重复读取随机状态命中内存缓存", async () => {
  const rt = loadRuntime();
  rt.sandbox.__fetch = () => Promise.resolve(chunk(["BV1aa", "BV1bb"], false));
  rt.sandbox.__wbBiliList.listShuffleAct();
  await waitFor(() => !!rt.sandbox.__wbBiliList.state());
  const before = rt.session.gets();
  const state = rt.sandbox.__wbBiliList.state();
  rt.sandbox.__wbBiliList.state();
  rt.sandbox.__wbBiliList.state();
  assert.equal(rt.session.gets(), before, "状态已缓存时不应重复读取 sessionStorage");
  assert.deepEqual(state.order, ["BV1aa", "BV1bb"]);
});
