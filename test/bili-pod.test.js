"use strict";
// B 站多 P / 合集选集标识映射回归：data-key 为 cid 或哈希时仍能还原真实 BV + p。
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const ARTIFACT = path.join(__dirname, "..", "web-customizer-bilibili.user.js");

function makeStorage() {
  const map = new Map();
  return {
    api: {
      get length() {
        return map.size;
      },
      key(i) {
        return Array.from(map.keys())[i] || null;
      },
      getItem(k) {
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

function fakeItem(key, title, onClick) {
  const el = {
    _key: key,
    _title: title,
    _clicked: 0,
    getAttribute(name) {
      return name === "data-key" ? el._key : null;
    },
    matches() {
      return false;
    },
    querySelector(sel) {
      if (sel === ".title-txt") return { textContent: el._title };
      return null;
    },
    closest() {
      return el;
    },
    click() {
      el._clicked++;
      if (onClick) onClick(el);
    },
    get textContent() {
      return el._title;
    }
  };
  return el;
}

function fakePod(items) {
  return {
    querySelectorAll(sel) {
      return sel.includes(".video-pod__item") ? items : [];
    },
    querySelector() {
      return null;
    }
  };
}

function loadRuntime(state) {
  const src = fs.readFileSync(ARTIFACT, "utf8");
  const probe = src.replace(
    /\}\)\(\);\s*$/,
    [
      "  globalThis.__wbBiliPod = {",
      "    stateInfo: biliStateInfo,",
      "    resolve: resolvePodItemIdentity,",
      "    getItems: getPodItems,",
      "    spaNavigateTo: spaNavigateTo,",
      "    currentIndex: currentOrderIndex,",
      "    setOrder: function (o) { biliOrder = o; }",
      "  };",
      "})();",
      ""
    ].join("\n")
  );
  assert.notEqual(probe, src, "产物应以 IIFE 收尾");

  const location = {
    hostname: "www.bilibili.com",
    protocol: "https:",
    pathname: "/",
    search: "",
    href: "https://www.bilibili.com/",
    origin: "https://www.bilibili.com"
  };
  const document = {
    readyState: "loading",
    hidden: false,
    addEventListener() {},
    removeEventListener() {},
    getElementById() {
      return null;
    },
    querySelector() {
      return null;
    },
    querySelectorAll() {
      return [];
    }
  };
  const sandbox = {
    console: { log() {}, debug() {}, warn() {}, error() {} },
    document,
    location,
    sessionStorage: makeStorage().api,
    localStorage: makeStorage().api,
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
  sandbox.unsafeWindow = {
    __INITIAL_STATE__: state,
    player: {
      reload() {
        throw new Error("不应以 cid 调用 player.reload");
      }
    }
  };
  vm.runInNewContext(probe, sandbox, { filename: "web-customizer-bilibili.user.js" });
  return { sandbox, document, location };
}

function multiPageState() {
  return {
    videoData: {
      aid: 77,
      bvid: "BV1Multi",
      cid: "cid2",
      pages: [
        { page: 1, cid: "cid1", part: "P1 - 标题" },
        { page: 2, cid: "cid2", part: "P2 - 标题" },
        { page: 3, cid: "cid3", part: "P3 - 标题" }
      ],
      ugc_season: null
    }
  };
}

test("多 P 选集：data-key 为 cid 由页面状态映射为真实 BV + p", () => {
  const rt = loadRuntime(multiPageState());
  const podApi = rt.sandbox.__wbBiliPod;
  const index = podApi.stateInfo().index;

  assert.deepEqual(podApi.resolve(fakeItem("cid2", "P2 - 标题"), index), {
    id: "BV1Multi",
    p: "2",
    title: "P2 - 标题"
  });
  assert.deepEqual(podApi.resolve(fakeItem("cid1", "P1 - 标题"), index), {
    id: "BV1Multi",
    p: null,
    title: "P1 - 标题"
  });
});

test("多 P 选集：哈希 data-key 通过标题兜底还原真实 BV + p", () => {
  const rt = loadRuntime(multiPageState());
  const podApi = rt.sandbox.__wbBiliPod;
  const index = podApi.stateInfo().index;

  assert.deepEqual(podApi.resolve(fakeItem("44877283843", "P3 - 标题"), index), {
    id: "BV1Multi",
    p: "3",
    title: "P3 - 标题"
  });
});

test("多 P 选集：侧栏点击目标与播放顺序使用同一套规范键", () => {
  const rt = loadRuntime(multiPageState());
  const podApi = rt.sandbox.__wbBiliPod;
  const items = [
    fakeItem("cid1", "P1 - 标题"),
    fakeItem("cid2", "P2 - 标题"),
    fakeItem("44877283843", "P3 - 标题")
  ];
  const pod = fakePod(items);
  rt.document.querySelector = (sel) => (sel === ".video-pod" ? pod : null);

  const resolved = podApi.getItems();
  assert.deepEqual(
    resolved.map((it) => it.key),
    ["/video/BV1Multi", "/video/BV1Multi?p=2", "/video/BV1Multi?p=3"]
  );
  assert.equal(podApi.spaNavigateTo({ id: "BV1Multi", p: "3", key: "/video/BV1Multi?p=3" }), true);
  assert.equal(items[2]._clicked, 1, "应点击标题兜底命中的第三个条目");
});

test("多 P 当前集：地址栏 ?p=2 与激活条目都能定位到顺序索引", () => {
  const rt = loadRuntime(multiPageState());
  const podApi = rt.sandbox.__wbBiliPod;
  const order = [
    { id: "BV1Multi", p: null, key: "/video/BV1Multi" },
    { id: "BV1Multi", p: "2", key: "/video/BV1Multi?p=2" },
    { id: "BV1Multi", p: "3", key: "/video/BV1Multi?p=3" }
  ];
  podApi.setOrder(order);
  rt.location.pathname = "/video/BV1Multi";
  rt.location.search = "?p=2";
  assert.equal(podApi.currentIndex(), 1);

  // 地址无法直接匹配时，用当前激活条目的 cid 反查规范键
  rt.location.pathname = "/video/BV_UNKNOWN";
  rt.location.search = "";
  const active = fakeItem("cid3", "P3 - 标题");
  rt.document.querySelector = (sel) => (sel.includes("active") ? active : null);
  assert.equal(podApi.currentIndex(), 2);
});

test("UGC 合集：bvid、cid 与长标题都能映射回真实剧集", () => {
  const state = {
    videoData: {
      aid: 3,
      bvid: "BV1Cur",
      cid: "cidCur",
      pages: [{ page: 1, cid: "cidCur", part: "第三集" }],
      ugc_season: {
        id: 9,
        sections: [
          {
            episodes: [
              { bvid: "BV1Ep1", cid: "cidEp1", aid: 1, title: "第一集" },
              {
                bvid: "BV1Ep2",
                cid: "cidEp2",
                aid: 2,
                title: "第二集",
                long_title: "第二集完整标题"
              }
            ]
          }
        ]
      }
    }
  };
  const rt = loadRuntime(state);
  const podApi = rt.sandbox.__wbBiliPod;
  const index = podApi.stateInfo().index;

  assert.equal(podApi.resolve(fakeItem("BV1Ep1", "第一集"), index).id, "BV1Ep1");
  assert.equal(podApi.resolve(fakeItem("cidEp2", "任意标题"), index).id, "BV1Ep2");
  assert.equal(podApi.resolve(fakeItem("hash-x", "第二集完整标题"), index).id, "BV1Ep2");
});
