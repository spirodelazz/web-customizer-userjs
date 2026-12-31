# 参与贡献

感谢愿意改进「网页助手」！这是一个纯文本拼接的 Tampermonkey 用户脚本仓库，通用回到顶部脚本与五个平台专版共六个模块化产物由同一份 `src/` 构建，另有独立装配的 Markdown 渲染阅读器脚本（`web-customizer-markdown.user.js`）与验证码 OCR 脚本（`web-customizer-ocr.user.js`，运行时通过 `@require` 引入 onnxruntime-web）。

## 环境准备

- **Node.js 22 + npm**（与 CI 一致，见 `.github/workflows/ci.yml`）；拉取后先执行 `npm ci` 安装 ESLint / Prettier 等开发依赖。
- **浏览器**：Chrome / Edge + Tampermonkey，用于加载构建产物手动验证。
- **浏览器冒烟回归**：Python 3 + `pip install playwright`，本机装有 Chrome 或 Edge 即可（`diagnostic/_harness.py` 会自动回退 Playwright 自带 Chromium；CI 的 `Browser smoke tests` job 同样执行）。

完整开发命令、源码约定、扩展模块 / 平台步骤、项目结构与发布流程见 [开发指南](docs/development.md)。

## 开发流程

1. Fork 并创建分支（如 `feat/xxx`、`fix/xxx`），改动前先 `npm ci`。
2. 修改 `src/` 下的源码；如涉及新模块 / 新平台，按 [docs/development.md](docs/development.md) 的清单登记（`build.js` 的 `TARGETS`、`diagnostic/_harness.py` 的 `DEFAULT_CONFIG`、`test/modules.test.js` 的 `PLATFORMS`、`npm run docs:gen`）。
3. 重新构建并提交全部产物（产物与源码必须同步）：

   ```bash
   node build.js
   git diff --exit-code   # 应无差异（重新构建不会改字节）
   ```

4. 运行检查与测试：

   ```bash
   npm run lint             # ESLint（源码分片按 ES5 约束）
   npm run format:check     # Prettier 格式校验（改动独立 JS/JSON 后先 npm run format）
   npm run docs:check       # 文档模块表与 defineModule 一致
   npm test                 # node --test
   npm run test:browser     # 涉及框架 / 模块 / 面板行为时
   ```

5. 按仓库提交风格撰写提交信息（如 `feat(zhihu): …`、`fix(panel): …`），一种逻辑改动一个提交；版本迭代信息只写入 `CHANGELOG.md`。

## 约定速览

- **单 IIFE 共享作用域**：`build.js` 按分片顺序把 `src/` 文件拼接进同一个 IIFE（无模块系统、无运行时依赖、无编译步骤）。源码分片按 ES5 编写，顶层 `function` / `var` 统一两空格缩进、不得重名；跨模块共享常量放独立分片（如 `src/modules/xueqiu-common.js`），不依赖模块文件拼接顺序。`src/` 分片不交给 Prettier，由 ESLint 约束；`build.js`、`scripts/`、`test/` 同时走 Prettier。
- **模块定义与迁移**：模块通过 `defineModule({ id, label, icon, hosts?, defaults, settings?, migrate?, mount, activate, deactivate?, refresh?, onScroll?, onResize?, actions?, renderSettings? })` 注册；模块专属旧配置兼容写在 `migrate(m, ctx)` 钩子里，通用归一与旧黑名单回收由 `registry.js` 处理。扩展点说明见 `src/footer.user.js` 与 [docs/development.md](docs/development.md)。
- **配置与样式**：`defaults` 的每个设置项如需在面板展示，必须在 `settings` 中声明（`number` 需 `min / max / step`，`boolean` 存 `true / false`，`select` 需 `options`）；样式表 id 不得重复且有对应的清理路径（模块停用 / 关闭时移除）。
- **作者署名与文档**：代码若携带 `@author` 等字段统一为 `spirodelazz`；文档只描述当前最终状态，不写「原先 / 改为 / 新增了」之类的变更过程，历史变更只记录在 `CHANGELOG.md`。模块 / 设置表如手写了说明，修改模块声明后运行 `npm run docs:gen`。

## 版本与发布（维护者）

1. 在 `CHANGELOG.md` 顶部新增 `## [X.Y.Z] - YYYY-MM-DD` 条目（`set-version.js` 的前置校验）。
2. 若模块 / 设置项有变化，运行 `npm run docs:gen`；若分片或平台目标有变化，同步更新 `build.js`、`test/modules.test.js` 与文档。
3. 运行 `npm run version:set -- X.Y.Z`：同步 `package.json`、`package-lock.json` 与 `README.md` 版本徽章；`src/header*.user.js` 不写 `@version`，由构建注入。
4. 运行 `node build.js`、`npm run lint`、`npm run format:check`、`npm test` 与 `npm run test:browser`，提交全部产物。
5. 打标签并推送：`git tag vX.Y.Z && git push origin main --tags`。`release.yml` 会重新校验构建 / lint / 格式 / 单测，从 `CHANGELOG.md` 抽取当前版本说明并创建 GitHub Release（附带全部 `.user.js` 产物）。

## 报告问题与安全漏洞

- 普通问题 / 功能建议请使用仓库的 Issue 表单：附脚本版本与变体、浏览器与脚本管理器版本、出问题的 URL、页面结构特征、期望与实际现象以及 Console / 调试日志（收集方式见 [docs/faq.md](docs/faq.md#排查与调试日志)）。
- 安全或权限相关问题请勿公开提交 Issue，按 [SECURITY.md](SECURITY.md) 私密反馈。
- 参与讨论即表示同意遵守 [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md)。
