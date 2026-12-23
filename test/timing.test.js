"use strict";
// 统一延时调度句柄：防抖重置、节流尾调用、rAF 合并与取消。
const test = require("node:test");
const assert = require("node:assert");
const timing = require("../src/core/timing.js");

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

test("wbDebounce：连续调用只执行最后一次，cancel 清除待执行回调", async () => {
  const calls = [];
  const debounced = timing.wbDebounce((v) => calls.push(v), 10);
  debounced("a");
  debounced("b");
  await sleep(25);
  assert.deepEqual(calls, ["b"]);

  debounced("c");
  debounced.cancel();
  await sleep(25);
  assert.deepEqual(calls, ["b"]);
});

test("wbRafThrottle：同帧只排一次并保留最后一次参数，可取消", () => {
  const oldRaf = global.requestAnimationFrame;
  const oldCancel = global.cancelAnimationFrame;
  const frames = [];
  let nextId = 0;
  global.requestAnimationFrame = (fn) => {
    const entry = { fn, cleared: false };
    frames.push(entry);
    return ++nextId;
  };
  global.cancelAnimationFrame = (id) => {
    if (frames[id - 1]) frames[id - 1].cleared = true;
  };
  try {
    const calls = [];
    const raf = timing.wbRafThrottle((v) => calls.push(v));
    raf("r1");
    raf("r2");
    assert.equal(frames.length, 1);
    frames[0].fn();
    assert.deepEqual(calls, ["r2"]);
    raf("r3");
    raf.cancel();
    assert.equal(frames[1].cleared, true);
  } finally {
    if (oldRaf === undefined) delete global.requestAnimationFrame;
    else global.requestAnimationFrame = oldRaf;
    if (oldCancel === undefined) delete global.cancelAnimationFrame;
    else global.cancelAnimationFrame = oldCancel;
  }
});

test("wbThrottle：首调用立即执行，尾调用合并，cancel 取消待执行回调", async () => {
  const calls = [];
  const throttled = timing.wbThrottle((v) => calls.push(v), 30);
  throttled("t1");
  throttled("t2");
  assert.deepEqual(calls, ["t1"], "首调用立即执行");
  throttled.cancel();
  await sleep(45);
  assert.deepEqual(calls, ["t1"], "cancel 应阻止待执行的尾调用");

  const trailing = [];
  const throttled2 = timing.wbThrottle((v) => trailing.push(v), 15);
  throttled2("a");
  throttled2("b");
  await sleep(35);
  assert.deepEqual(trailing, ["a", "b"]);
});
