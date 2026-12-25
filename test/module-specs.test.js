"use strict";
// 构建期模块声明校验单测：只服务 build.js 与测试，不进入任何用户脚本产物
const test = require("node:test");
const assert = require("node:assert");
const { validateModuleSpecs } = require("../scripts/module-specs.js");

test("validateModuleSpecs：合法模块声明返回空数组", () => {
  const defs = [
    {
      id: "demo",
      label: "示例",
      hosts: ["example.com"],
      defaults: { width: 100, hide: true, mode: "a", blocked: [] },
      settings: [
        { key: "width", label: "宽度：", min: 0, max: 500, step: 10 },
        { key: "hide", label: "隐藏", type: "boolean" },
        { key: "blocked", label: "屏蔽列表", type: "list", group: "内容过滤" },
        {
          key: "mode",
          label: "模式：",
          type: "select",
          options: [
            { value: "a", label: "A" },
            { value: "b", label: "B" }
          ]
        }
      ],
      activate() {
        return null;
      },
      onScroll() {}
    },
    { id: "plain", label: "纯模块", defaults: {} }
  ];
  assert.deepEqual(validateModuleSpecs(defs), []);
  assert.deepEqual(validateModuleSpecs(null), []);
});

test("validateModuleSpecs：报出模块钩子 / 标签 / hosts / actions 类型问题", () => {
  const errs = validateModuleSpecs([
    { id: "hook", defaults: {}, activate: "nope", refresh: 1, deactivate: true },
    { id: "label", label: "", defaults: {} },
    { id: "hosts", label: "x", defaults: {}, hosts: [] },
    { id: "hosts2", label: "x", defaults: {}, hosts: ["ok.com", ""] },
    { id: "defs", label: "x", defaults: [] },
    { id: "acts", label: "x", defaults: {}, actions: [{ id: "a", label: "A" }] },
    { id: "acts2", label: "x", defaults: {}, actions: "nope" }
  ]);
  const all = errs.join("\n");
  assert.match(all, /hook\.activate 必须是函数/);
  assert.match(all, /hook\.refresh 必须是函数/);
  assert.match(all, /hook\.deactivate 必须是函数/);
  assert.match(all, /label 缺少 label/);
  assert.match(all, /hosts\.hosts 必须是非空数组/);
  assert.match(all, /hosts2\.hosts 含非法项/);
  assert.match(all, /defs\.defaults 必须是对象/);
  assert.match(all, /acts\.actions 项必须包含 id \/ label \/ run/);
  assert.match(all, /acts2\.actions 必须是数组/);
});

test("validateModuleSpecs：报出缺省值 / 类型 / 控件配置问题", () => {
  const errs = validateModuleSpecs([
    { id: "bad-id", defaults: {} },
    {
      id: "demo",
      label: "demo",
      defaults: { width: "100", hide: 1, mode: "c", blocked: "bad" },
      settings: [
        { key: "missing", label: "无默认值", min: 0, max: 1 },
        { key: "width", label: "宽度", min: 10, max: 5, step: 0 },
        { key: "width", label: "重复", min: 0, max: 5 },
        { key: "hide", label: "隐藏", type: "boolean" },
        { key: "blocked", label: "屏蔽列表", type: "list", group: 123 },
        {
          key: "mode",
          label: "模式",
          type: "select",
          options: [
            { value: "a", label: "A" },
            { value: "b", label: "B" }
          ]
        }
      ]
    },
    {
      id: "demo2",
      label: "demo2",
      defaults: { x: 1 },
      settings: [
        { key: "x", label: "未声明范围" },
        { key: "x", label: "未知类型", type: "color", min: 0, max: 1 }
      ]
    },
    {
      id: "demo3",
      label: "demo3",
      defaults: { x: "a" },
      settings: [
        {
          key: "x",
          label: "重复选项",
          type: "select",
          options: [
            { value: "a", label: "A" },
            { value: "a", label: "B" }
          ]
        }
      ]
    },
    { id: "demo4", label: "demo4", defaults: {}, settings: "nope" }
  ]);
  const all = errs.join("\n");
  assert.match(all, /模块 id 非法：bad-id/);
  assert.match(all, /demo\.missing 不在 defaults 中/);
  assert.match(all, /demo\.width 重复声明/);
  assert.match(all, /demo\.width 默认值应为数字/);
  assert.match(all, /demo\.width min 不能大于 max/);
  assert.match(all, /demo\.width step 必须为正数/);
  assert.match(all, /demo\.hide 默认值应为 true \/ false/);
  assert.match(all, /demo\.blocked 默认值应为字符串数组/);
  assert.match(all, /demo\.blocked group 必须是字符串/);
  assert.match(all, /demo\.mode 默认值不在 options 中/);
  assert.match(all, /demo2\.x 数字设置必须声明 min \/ max/);
  assert.match(all, /demo2\.x 重复声明/);
  assert.match(all, /demo2\.x 未知设置类型：color/);
  assert.match(all, /demo3\.x option 值重复/);
  assert.match(all, /demo4\.settings 必须是数组/);
});
