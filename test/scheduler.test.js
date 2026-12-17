"use strict";
// 统一调度器单测：everyTask / onBodyMutation 的注册去重、注销清理与过滤派发。
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const ARTIFACT = path.join(__dirname, "..", "web-customizer.user.js");

function loadScheduler() {
  const src = fs.readFileSync(ARTIFACT, "utf8");
  const probe = src.replace(
    /\}\)\(\);\s*$/,
    [
      "  globalThis.__wbSched = {",
      "    everyTask: everyTask,",
      "    onBodyMutation: onBodyMutation,",
      "    state: function () {",
      "      return { tasks: schedTasks.length, timer: schedTimer !== null,",
      "        subs: bodySubs.length, obs: bodyObs !== null };",
      "    }",
      "  };",
      "})();",
      ""
    ].join("\n")
  );
  assert.notEqual(probe, src, "产物应以 IIFE 收尾");
  const timers = { intervals: [], cleared: [] };
  const observers = [];
  function FakeMO(cb) {
    this.cb = cb;
    this.observed = false;
    this.disconnected = false;
    this.opts = null;
    observers.push(this);
  }
  FakeMO.prototype.observe = function (target, opts) {
    this.observed = true;
    this.opts = opts;
  };
  FakeMO.prototype.disconnect = function () {
    this.disconnected = true;
  };
  const sandbox = {
    console: { log() {}, debug() {}, warn() {}, error() {} },
    document: {
      readyState: "loading",
      hidden: false,
      body: {},
      addEventListener() {},
      getElementById() {
        return null;
      }
    },
    location: { hostname: "", protocol: "https:", href: "" },
    GM_getValue: (k, d) => d,
    GM_setValue() {},
    GM_registerMenuCommand() {},
    GM_info: { script: { version: "test" } },
    MutationObserver: FakeMO,
    setInterval(fn) {
      timers.intervals.push(fn);
      return timers.intervals.length;
    },
    clearInterval(id) {
      timers.cleared.push(id);
    },
    setTimeout() {
      return 0;
    },
    clearTimeout() {},
    requestAnimationFrame() {}
  };
  sandbox.window = sandbox;
  vm.runInNewContext(probe, sandbox, { filename: "web-customizer.user.js" });
  return { sched: sandbox.__wbSched, timers, observers };
}

test("everyTask：同函数注册去重并更新周期，无任务时停表", () => {
  const { sched, timers } = loadScheduler();
  assert.deepEqual(sched.state(), { tasks: 0, timer: false, subs: 0, obs: false });

  function a() {}
  function b() {}
  sched.everyTask(a, 1000);
  assert.deepEqual(sched.state(), { tasks: 1, timer: true, subs: 0, obs: false });
  assert.equal(timers.intervals.length, 1);

  // 同函数重复注册（ensureUI 重建后再次 activate 会触发）不叠加任务 / 定时器
  const offA = sched.everyTask(a, 2500);
  assert.deepEqual(sched.state(), { tasks: 1, timer: true, subs: 0, obs: false });
  assert.equal(timers.intervals.length, 1);

  const offB = sched.everyTask(b, 1000);
  assert.deepEqual(sched.state(), { tasks: 2, timer: true, subs: 0, obs: false });

  offA();
  assert.deepEqual(sched.state(), { tasks: 1, timer: true, subs: 0, obs: false });
  assert.equal(timers.cleared.length, 0);
  offB();
  assert.deepEqual(sched.state(), { tasks: 0, timer: false, subs: 0, obs: false });
  assert.equal(timers.cleared.length, 1);
});

test("onBodyMutation：单观察器、幂等订阅、filter 过滤与注销断开", () => {
  const { sched, observers } = loadScheduler();
  const hits = [];
  const sub = function (records) {
    hits.push(records);
  };

  const off1 = sched.onBodyMutation(sub, () => false);
  assert.deepEqual(sched.state(), { tasks: 0, timer: false, subs: 1, obs: true });
  assert.equal(observers.length, 1);
  assert.equal(observers[0].observed, true);
  assert.equal(observers[0].opts.subtree, true);

  // 同函数再次订阅只更新 filter，不新增订阅或观察器
  sched.onBodyMutation(sub, (records) => !!records[0].ok);
  assert.deepEqual(sched.state(), { tasks: 0, timer: false, subs: 1, obs: true });
  assert.equal(observers.length, 1);

  observers[0].cb([{ ok: false }]);
  assert.equal(hits.length, 0, "filter 返回 false 时不派发");
  observers[0].cb([{ ok: true }]);
  assert.equal(hits.length, 1, "filter 通过时派发一次");
  // filter 抛异常时宁可派发也不漏掉布局更新
  sched.onBodyMutation(sub, () => {
    throw new Error("boom");
  });
  observers[0].cb([{ ok: false }]);
  assert.equal(hits.length, 2);

  off1();
  assert.deepEqual(sched.state(), { tasks: 0, timer: false, subs: 0, obs: false });
  assert.equal(observers[0].disconnected, true);

  // 无订阅后重新订阅会创建新观察器并重新挂载
  const off2 = sched.onBodyMutation(sub);
  assert.equal(observers.length, 2);
  assert.deepEqual(sched.state(), { tasks: 0, timer: false, subs: 1, obs: true });
  observers[1].cb([{ ok: false }]);
  assert.equal(hits.length, 3, "无 filter 时全部派发");
  off2();
  assert.equal(observers[1].disconnected, true);
});
