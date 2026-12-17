# 安全策略

## 支持的版本

安全修复只针对当前 `main` 分支上的最新发布版本（当前为 2.x 系列）。使用旧版本时请先更新到最新 Release。

## 报告漏洞

如果发现会影响用户安全或隐私的问题（例如权限被滥用、数据外泄、可被页面脚本利用的注入点），**请不要公开提交 Issue**。请通过以下任一私密渠道反馈：

1. GitHub 私密漏洞报告：<https://github.com/spirodelazz/web-customizer-userjs/security/advisories/new>
2. 邮件：<spirodelaz@gmail.com>

请尽量包含：

- 脚本版本与使用的变体（聚合版 / 平台专版）
- 浏览器与 Tampermonkey 版本
- 复现步骤或最小复现页面
- 影响范围评估（能读取 / 修改什么、是否需要用户交互）

个人维护项目会尽力在 3–7 天内确认并回复，修复后会在 Release / `CHANGELOG.md` 中说明（不公开利用细节）。

## 权限与数据边界

- 脚本只使用 Tampermonkey 的 `GM_getValue` / `GM_setValue` / `GM_registerMenuCommand` 做本地配置读写与菜单注册；**不发起任何网络请求**，不加载远程代码。
- `unsafeWindow` 仅在聚合版与 B 站专版中申请，用于接管 B 站页面的 `window.player.next/prev` 与读取 `__INITIAL_STATE__`；其余平台专版不申请该权限。
- B 站列表随机播放会在本地 `localStorage` / `sessionStorage` 缓存列表顺序与数据（仅本机、随浏览器清理），不上传。
- 本机 / 内网地址页面上所有功能默认禁用。

## 不在范围内

- 站点自身的安全漏洞或数据问题（请向对应站点反馈）。
- 其他用户脚本管理器（Violentmonkey 等）或非官方脚本分发渠道的安装包被篡改的问题。
