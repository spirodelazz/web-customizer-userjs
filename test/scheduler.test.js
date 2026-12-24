"use strict";
// 统一调度器单测：everyTask / onBodyMutation 的注册去重、注销清理与过滤派发。
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

// 调度器只装配到需要的目标（回到顶部脚本已按需裁剪掉 scheduler），
// 这里取体积最小的含调度器产物做探针。
const ARTIFACT = path.join(__dirname, "..", "web-customizer-douyin.user.js");

function loadScheduler() {
  const src = fs.readFileSync(ARTIFACT, "utf8");
  const probe = src.replace(
    /\}\)\(\);\s*$/,
    [
      "  globalThis.__wbSched = {",
      "    everyTask: everyTask,",
      "    onBodyMutation: onBodyMutation,",
      "    observeLayoutResize: observeLayoutResize,",
      "    errors: function () { return wbErrorLog.slice(); },",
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
  const timeouts = [];
  const rafs = [];
  const observers = [];
  const resizeObservers = [];
  const visListeners = [];
  const doc = {
    readyState: "loading",
    hidden: false,
    body: {},
    documentElement: { clientWidth: 1200 },
    addEventListener(type, fn) {
      if (type === "visibilitychange") visListeners.push(fn);
    },
    getElementById() {
      return null;
    }
  };
  function FakeRO(cb) {
    this.cb = cb;
    this.observed = [];
    this.disconnected = false;
    resizeObservers.push(this);
  }
  FakeRO.prototype.observe = function (el) {
    this.observed.push(el);
  };
  FakeRO.prototype.disconnect = function () {
    this.disconnected = true;
  };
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
    document: doc,
    location: { hostname: "", protocol: "https:", href: "" },
    GM_getValue: (k, d) => d,
    GM_setValue() {},
    GM_registerMenuCommand() {},
    GM_info: { script: { version: "test" } },
    MutationObserver: FakeMO,
    ResizeObserver: FakeRO,
    setInterval(fn) {
      timers.intervals.push(fn);
      return timers.intervals.length;
    },
    clearInterval(id) {
      timers.cleared.push(id);
    },
    setTimeout(fn, ms) {
      const id = timeouts.length + 1;
      timeouts.push({ fn, ms, cleared: false });
      return id;
    },
    clearTimeout(id) {
      if (timeouts[id - 1]) timeouts[id - 1].cleared = true;
    },
    requestAnimationFrame(fn) {
      const id = rafs.length + 1;
      rafs.push({ fn, cleared: false });
      return id;
    },
    cancelAnimationFrame(id) {
      if (rafs[id - 1]) rafs[id - 1].cleared = true;
    }
  };
  sandbox.window = sandbox;
  vm.runInNewContext(probe, sandbox, { filename: "web-customizer-douyin.user.js" });
  return {
    sched: sandbox.__wbSched,
    timers,
    timeouts,
    rafs,
    observers,
    resizeObservers,
    doc,
    visListeners
  };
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

test("everyTask：标签页隐藏时停表，回前台重置周期并恢复", () => {
  const { sched, timers, doc, visListeners } = loadScheduler();
  let calls = 0;
  function a() {
    calls++;
  }
  const off = sched.everyTask(a, 1000);
  assert.deepEqual(sched.state(), { tasks: 1, timer: true, subs: 0, obs: false });
  assert.equal(visListeners.length, 1);
  const fireVis = () => visListeners.slice().forEach((fn) => fn());

  doc.hidden = true;
  fireVis();
  assert.deepEqual(sched.state(), { tasks: 1, timer: false, subs: 0, obs: false });
  assert.equal(timers.cleared.length, 1, "隐藏时直接清除共享定时器");
  assert.equal(timers.intervals.length, 1, "隐藏期间不再创建定时器");

  doc.hidden = false;
  fireVis();
  assert.deepEqual(sched.state(), { tasks: 1, timer: true, subs: 0, obs: false });
  assert.equal(timers.intervals.length, 2, "回前台重新启动共享定时器");
  timers.intervals[1]();
  assert.equal(calls, 1, "回前台后任务立即补跑");

  doc.hidden = true;
  fireVis();
  off();
  assert.deepEqual(sched.state(), { tasks: 0, timer: false, subs: 0, obs: false });
});

test("everyTask：初始处于后台标签时仍安装可见性监听，回前台恢复调度", () => {
  const { sched, timers, doc, visListeners } = loadScheduler();
  let calls = 0;
  function a() {
    calls++;
  }
  doc.hidden = true;
  const off = sched.everyTask(a, 1000);
  assert.deepEqual(sched.state(), { tasks: 1, timer: false, subs: 0, obs: false });
  assert.equal(visListeners.length, 1, "后台启动时也必须安装 visibilitychange 监听");
  assert.equal(timers.intervals.length, 0, "后台期间不创建定时器");

  const fireVis = () => visListeners.slice().forEach((fn) => fn());
  doc.hidden = false;
  fireVis();
  assert.deepEqual(sched.state(), { tasks: 1, timer: true, subs: 0, obs: false });
  assert.equal(timers.intervals.length, 1, "回前台后启动共享定时器");
  timers.intervals[0]();
  assert.equal(calls, 1, "回前台后任务立即补跑");
  off();
  assert.deepEqual(sched.state(), { tasks: 0, timer: false, subs: 0, obs: false });
});

test("everyTask：任务异常写入诊断缓冲并包含错误名与堆栈", () => {
  const { sched, timers } = loadScheduler();
  const off = sched.everyTask(function brokenTask() {
    throw new TypeError("scheduled boom");
  }, 1000);
  timers.intervals[0]();
  const errors = sched.errors();
  assert.equal(errors.length, 1);
  assert.equal(errors[0].tag, "scheduler");
  assert.equal(errors[0].name, "TypeError");
  assert.equal(errors[0].message, "scheduled boom");
  assert.match(errors[0].stack, /scheduled boom/);
  off();
});

test("observeLayoutResize：单观察器、仅宽度变化派发、隐藏跳过与注销断开", () => {
  const { sched, resizeObservers, doc } = loadScheduler();
  let hits = 0;
  const fn = () => {
    hits++;
  };
  const off = sched.observeLayoutResize(fn);
  assert.equal(resizeObservers.length, 1);
  assert.equal(resizeObservers[0].observed[0], doc.documentElement);

  // 同函数重复注册不叠加观察器
  sched.observeLayoutResize(fn);
  assert.equal(resizeObservers.length, 1);

  // 宽度未变（例如信息流加载只增高）不派发
  resizeObservers[0].cb();
  assert.equal(hits, 0);

  doc.documentElement.clientWidth = 1000;
  resizeObservers[0].cb();
  assert.equal(hits, 1);

  // 隐藏页不派发，回前台后宽度已变化再派发
  doc.hidden = true;
  doc.documentElement.clientWidth = 900;
  resizeObservers[0].cb();
  assert.equal(hits, 1);
  doc.hidden = false;
  resizeObservers[0].cb();
  assert.equal(hits, 2);

  off();
  assert.equal(resizeObservers[0].disconnected, true, "无订阅者时断开观察器");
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
