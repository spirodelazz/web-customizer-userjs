# 当前 Chrome 现场只读探针

本目录存放用于“当前 Chrome 标签页”实测验证的页面内探针。探针不启动浏览器、不刷新页面、不注入脚本，只读取真实页面的 DOM、计算样式与几何信息，用于验证 Tampermonkey 实际安装版本以及最新构建在真实页面中的表现。

完整验证流程与 Chrome 操作约束见 [当前 Chrome 登录态实测验证](../../../docs/live-chrome-verification.md)；本文件是探针协议的唯一来源。

## 文件

| 文件 | 作用 |
| --- | --- |
| `generic.js` | 通用探针：识别当前站点脚本签名、样式节点、`data-wb-*` 标记、shadow host 与横向溢出 |
| `zhihu.js` | 知乎专项探针：校验知乎页面类型标记、样式节点、新 UI 外壳、左导航隐藏、侧栏隐藏、主栏宽度与横向溢出 |

## 统一返回格式

每个探针文件都是一个自包含 IIFE 表达式 `(function () { ... })()`，直接求值为可 JSON 序列化的对象：

```json
{
  "schemaVersion": 1,
  "probe": { "id": "generic", "title": "通用脚本注入与样式健康检查", "scope": "generic" },
  "context": {
    "url": "https://www.zhihu.com/",
    "host": "www.zhihu.com",
    "path": "/",
    "title": "首页 - 知乎",
    "viewport": { "width": 1428, "height": 900, "dpr": 1 }
  },
  "applicable": true,
  "ok": true,
  "summary": { "total": 6, "passed": 6, "failed": 0, "skipped": 0 },
  "checks": [
    {
      "id": "generic.script-detected",
      "title": "检测到当前站点的脚本注入痕迹",
      "status": "pass",
      "expected": "至少命中一个站点样式、data-wb-* 标记或脚本宿主",
      "actual": { "styles": ["wb-zh-wide-style", "wb-zh-wide-dyn"], "markers": 7, "shadowHosts": 1 },
      "detail": ""
    }
  ],
  "observations": {}
}
```

约束：

- 探针必须是单个自包含 IIFE 表达式 `(function () { ... })()`，执行结果直接返回可 JSON 序列化的对象；不依赖闭包、外部模块、`GM_*`、页面主世界全局变量（如 `window.__wbDiag`）或 `tab.dev.logs()`，可在 `tab.playwright.evaluate` 的只读隔离作用域内直接运行。
- 只允许读取 DOM、属性、计算样式、文本与 `getBoundingClientRect()` 等只读信息；禁止修改 DOM、注入脚本、点击、输入、清空或读取 Cookie / localStorage / token。
- 只输出诊断所需的最小信息：样式 id 与长度、属性名 / 计数、元素矩形、视口尺寸等；不输出完整 HTML、Cookie、token、账号敏感字段。`context.url` 只保留 `origin + pathname`，不含 query / hash。
- `status` 仅允许 `pass` / `fail` / `skip`；`summary.total === checks.length`，且 `passed + failed + skipped === total`。
- `ok` 为 `applicable === true && summary.failed === 0`；站点不匹配时 `applicable: false`、`ok: false`，只返回一条 `status: "skip"` 的适用性检查。
- 每个检查项都包含 `id`、`title`、`status`、`expected`、`actual`、`detail`；检查项 id 使用 `模块.检查点` 小写点分命名（如 `zhihu.left-rail-hidden`），每个检查项都必须给出 `expected` 与 `actual`。
- `observations` 放辅助证据（标记计数、样式节点、关键矩形等），不参与通过判定。
- 返回对象必须是纯 JSON 树（不含共享引用或循环引用）；返回前可执行 `JSON.parse(JSON.stringify(result))`，避免 CUA 将复用引用显示为 `[Circular]`。

## 在 CUA `cua_repl` 中执行

```js
const fs = await import("node:fs/promises");
const genericSource = await fs.readFile(
  "diagnostic/live/probes/generic.js",
  "utf8",
);
const result = await tab.playwright.evaluate(genericSource, undefined, {
  timeout: 15000,
});
nodeRepl.write(JSON.stringify(result, null, 2));
```

补充：

- 知乎专项探针把 `generic.js` 换成 `zhihu.js`；标签页不是知乎域名时会返回 `applicable: false`。
- 页面脚本版本与加载日志用 `tab.dev.logs({ filter: "网页助手" })` 单独获取，与探针结果一起报告。
- 探针执行前后均不得创建临时浏览器、导航或改写用户标签页；当前标签页不是目标站点时，专项探针应返回 `applicable: false` 而不是误报通过。
- 手工在 F12 Console 使用时，粘贴文件全文回车即可看到返回对象；需要文本时执行 `copy(JSON.stringify(结果, null, 2))`。
