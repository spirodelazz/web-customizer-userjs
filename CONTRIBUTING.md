# 参与贡献

感谢愿意改进「网页定制助手」！这是一个纯文本拼接、零运行时依赖的 Tampermonkey 用户脚本仓库，聚合版与四个平台专版由同一份 `src/` 构建。

## 环境准备

- **Node.js 22 + npm**（与 CI 一致，见 `.github/workflows/ci.yml`）；拉取后先执行 `npm ci` 安装 ESLint / Prettier 等开发依赖。
- **浏览器**：Chrome / Edge + Tampermonkey，用于加载构建产物手动验证。
- **浏览器冒烟回归**：Python 3 + `pip install playwright`，本机装有 Chrome 或 Edge 即可（`diagnostic/_harness.py` 会自动回退 Playwright 自带 Chromium；CI 的 `Browser smoke tests` job 同样执行）。

## 开发流程

1. Fork 并创建分支（如 `feat/xxx`、`fix/xxx`）。
2. 修改 `src/` 下的源码；如涉及新模块 / 新平台，按 README「开发」一节的清单登记。
3. 运行构建并提交全部产物（产物与源码必须同步）：

   ```bash
   node build.js
   git diff --exit-code   # 应无差异（重新构建不会改字节）
   ```

4. 运行检查与测试：

   ```bash
   npm run lint             # ESLint（源码分片按 ES5 约束）
   npm run format:check     # Prettier 格式校验（改动独立 JS/JSON 后先 npm run format）
   npm test                 # node --test
   npm run test:browser     # 涉及框架 / 模块 / 面板行为时
   ```

5. 按仓库提交风格撰写提交信息（如 `feat(zhihu): …`、`fix(panel): …`），一种逻辑改动一个提交；版本迭代信息只写入 `CHANGELOG.md`。

## 源码约定

- **单 IIFE 共享作用域**：`build.js` 按分片顺序把 `src/` 文件拼接进同一个 IIFE（无模块系统、无运行时依赖）。顶层 `function` / `var` 统一两空格缩进、不得重名；构建会对重名、样式表 id、hosts 形态、模块声明与产物语法做断言。`src/` 分片不交给 Prettier（单独格式化会重排 IIFE 缩进与分片归属），由 ESLint 按 ES5 约束语法与未定义引用，跨分片共享声明由 `eslint.config.js` 自动收集。
- **模块定义**：功能模块一律通过 `defineModule({ id, label, icon, hosts?, defaults, settings?, mount, activate, refresh?, onScroll?, onResize?, actions? })` 注册；生命周期、设置校验、面板区块自动生成。扩展点文档见 `src/footer.user.js` 与 README。
- **配置与迁移**：`defaults` 的每个设置项如需在面板展示，必须在 `settings` 中声明（`number` 需 `min / max / step`，`boolean` 存 `true / false`，`select` 需 `options`）；旧版配置兼容与迁移在 `src/core/registry.js` 的 `normalizeConfig` / `migrateLegacy` 中处理，调整默认值时请同步升级 `CONFIG_SCHEMA` 与迁移断言。
- **样式隔离**：所有界面与页面样式都在 Shadow DOM 或独立 `<style>` 中，样式表 id 不得重复且需有对应的清理路径（模块停用 / 关闭时移除）。
- **作者署名**：代码若携带 `@author` 等字段，统一为 `spirodelazz`。
- **文档规范**：文档只描述当前最终状态，不写「原先 / 改为 / 新增了」之类的变更过程；历史变更只记录在 `CHANGELOG.md`。

## 版本与发布（维护者）

1. 在 `CHANGELOG.md` 顶部新增 `## [X.Y.Z] - YYYY-MM-DD` 条目（版本号是 `set-version.js` 的前置校验）。
2. 运行 `npm run version:set -- X.Y.Z`：同步 `package.json`、`package-lock.json` 与 `README.md` 版本徽章；`src/header*.user.js` 不写 `@version`，由构建注入。
3. 运行 `node build.js`、`npm run lint`、`npm run format:check`、`npm test` 与 `npm run test:browser`，提交全部产物。
4. 打标签并推送：`git tag vX.Y.Z && git push origin main --tags`。`release.yml` 会重新校验构建 / lint / 格式 / 测试，从 `CHANGELOG.md` 抽取当前版本说明并创建 GitHub Release（附带全部 `.user.js` 产物）。

## 报告问题与安全漏洞

- 普通问题 / 功能建议请使用仓库的 Issue 表单，并尽量贴出脚本版本、浏览器与脚本管理器版本、出问题的 URL、Console / 调试日志。
- 安全或权限相关问题请勿公开提交 Issue，按 [SECURITY.md](SECURITY.md) 私密反馈。
- 参与讨论即表示同意遵守 [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md)。
