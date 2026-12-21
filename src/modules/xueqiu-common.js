  /* ==========================================================
   * 雪球优化分片共享选择器（xueqiu-wide.js / xueqiu-nav.js 共用）
   * ----------------------------------------------------------
   * 两个模块从雪球同一份页面布局 / 内容区域取景：侧栏隐藏、几何扫描与 DOM
   * 变更过滤使用同一组忽略区域。抽到独立分片存放，聚合版与雪球专版都必须在
   * 两个模块之前拼接，不再依赖 xueqiu-wide.js 与 xueqiu-nav.js 的声明顺序。
   * ========================================================== */
  // 这些容器内部一律不改写：弹窗、抽屉、浮层里也可能出现「左文右图」两列，
  // 按几何特征会被误判成主栏 + 侧栏，隐藏掉的其实是真实内容。
  // 注意不能按 class 含 "article" 来拦——雪球帖子详情页的页面级布局容器
  // 本身就叫 article_out_container（article__page > article_out_container >
  // 主内容列 + home__col--rt），按类名拦会把整个详情页的规则一起废掉。
  // 正文内部的卡片靠另外两道闸挡住：容器宽度必须 ≥900px，且只扫 body 往下 5 层。
  var XQ_DENY_SEL = 'article,[role="dialog"],[aria-modal="true"],' +
    '[class*="modal"],[class*="Modal"],[class*="drawer"],[class*="Drawer"],' +
    '[class*="popup"],[class*="Popup"]';

  // DOM 变更过滤：这些区域里的 childList 变化只是内容刷新（信息流卡片、
  // 正文、弹窗等），不会改变「主栏 + 侧栏」布局结构，也不是左侧导航入口；
  // 雪球优化与雪球精简导航共用。
  var XQ_MUTATION_IGNORE_SEL = XQ_DENY_SEL + ',' +
    '[data-wb-xq-side],[data-wb-xq-main],[class*="home__col--lf"],' +
    '[class*="home__col--rt"],[class*="stock__main"],[class*="stock__side"],' +
    '[class*="user__col--middle"],[class*="user__col--right"],' +
    '[class*="user__col--rt"],[class*="profiles__side"],' +
    '[class*="profiles__main__container"] > div:not([class*="profiles__side"])';
  var XQ_MUTATION_IGNORE_NODE_SEL = "script,style,link,template";
