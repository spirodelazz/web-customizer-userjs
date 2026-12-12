  /* ==========================================================
   * 扩展点：如何添加新的功能模块（模块间互不干扰）
   * ----------------------------------------------------------
   * defineModule({
   *   id: "yourFeature",             // 模块唯一 ID（配置命名空间）
   *   label: "功能名称",              // 面板显示名
   *   icon: "🔧",                    // 面板显示图标
   *   defaults: { yourSetting: 1 },  // 模块专属默认配置（自动隔离存储与迁移）
   *   hosts: ["example.com"],        // 可选：作用域名白名单（含子域名）。声明后模块
   *                                  // 仅在命中域名的站点生效，面板不再生成模块黑名单
   *   mount: function (shadowRoot) { /* 构建模块 UI (注释内避免嵌套) *\/ },
   *   refresh: function () { /* 配置变化/重建后刷新状态 *\/ },
   *   onScroll: function () {},      // 可选：页面滚动钩子
   *   onResize: function () {},      // 可选：窗口缩放钩子
   *   settings: [                    // 可选：数字设置项，面板统一渲染 + 校验
   *     { key: "yourSetting", label: "数值项：", min: 0, max: 100, step: 1 }
   *   ],
   *   actions: [                     // 可选：面板底部按钮，点一下执行模块自己的逻辑
   *     { id: "reset", label: "重置位置", run: function () {} }
   *   ],
   *   renderSettings: function (box) { /* 面板里追加自定义控件 *\/ }
   * });
   *
   * 模块内判定是否生效：isModuleEnabledHere("yourFeature")
   *   = 模块开关开启 && 非本机地址 && （未声明 hosts 或命中 hosts）&& 不在本模块黑名单
   * 面板的「启用开关 + 模块黑名单（仅全站模块） + 设置项 + 模块动作按钮」区块会
   * 自动生成，无需修改面板代码。周期任务用 everyTask(fn, ms) 注册（共享一个
   * 定时器），需要感知 DOM 变化用 onBodyMutation(fn)（共享一个观察器）。
   * ========================================================== */
})();
