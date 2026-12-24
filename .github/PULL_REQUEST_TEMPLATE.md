## 改动说明

<!-- 这个 PR 解决了什么问题 / 新增了什么；关联 Issue 可写 Closes #xxx -->

## 检查清单

- [ ] 已运行 `node build.js`，全部产物（通用回到顶部 + 平台专版）已更新并提交
- [ ] `npm run lint` 与 `npm run format:check` 通过
- [ ] `npm test` 通过
- [ ] 涉及框架 / 模块 / 面板行为时已运行 `npm run test:browser` 通过
- [ ] 新增模块或设置项已同步 `diagnostic/_harness.py` 的 `DEFAULT_CONFIG` 与 README
- [ ] 版本迭代信息只写入 `CHANGELOG.md`，文档只描述当前最终状态
- [ ] 若新增平台专版：已加 `src/header-<平台>.user.js`、`build.js` TARGETS、`test/modules.test.js` 清单与 README 专版表
