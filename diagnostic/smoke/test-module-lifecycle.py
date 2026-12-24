"""模块生命周期浏览器冒烟回归（`npm run test:browser`）。

验证 activate / deactivate / disposer 约定：开关切换时定时器、body 观察器、
history 路由挂钩、播放器接管与模块 UI 真正撤销或恢复；共享调度器在无任务时
停掉定时器、无订阅时断开观察器；UI 重建后模块重新激活且不泄漏资源。
使用无头浏览器 + 本地夹具，不依赖线上页面；CI 的 Browser smoke tests job 与本地 npm run test:browser 均会运行。
"""
import copy
import json
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from _harness import (
    DEFAULT_CONFIG,
    launch,
    make_checker,
    script_path_for_host,
    summary,
)

ZH_HTML = """<!doctype html><html><head><meta charset="utf-8"><style>
html,body{margin:0;font:14px/1.5 sans-serif}
.css-layout{display:flex;align-items:flex-start}
.css-main{width:900px;min-height:700px;background:#fff}
.css-side{width:300px;min-height:600px;background:#eee}
.List-item{background:#fff;margin-bottom:12px;padding:16px 18px;border-radius:0}
aside{position:fixed;left:0;top:60px;width:72px;height:400px}
.spacer{height:1600px}
</style></head><body>
<aside><div><nav><a href="/creator" id="create">创作</a></nav></div></aside>
<div class="CornerButtons--kanshan" id="kanshan">看山</div>
<div class="css-layout">
  <div class="css-main"><div class="List-item" id="card1"><div class="ContentItem AnswerItem"><div class="RichContent"><div class="RichContent-inner"><p>回答</p></div></div></div></div></div>
  <div class="css-side">侧栏</div>
</div>
<div class="spacer"></div>
</body></html>"""

XQ_HTML = """<!doctype html><html><head><meta charset="utf-8"><style>
html,body{margin:0;font:14px/1.5 sans-serif}
#xq-fallback{display:flex;align-items:flex-start}
.xq-main{width:900px;min-height:700px;background:#fff}
.xq-side{width:300px;min-height:600px;background:#eee}
.navcol{width:180px;height:500px;background:#f7f7f7}
.nav-row{height:40px}
</style></head><body>
<div id="xq-fallback"><div class="xq-main">主栏</div><div class="xq-side">侧栏</div></div>
<div class="navcol">
  <div class="nav-row" id="row-market"><span>行情</span></div>
  <div class="nav-row"><span>我的消息</span></div>
  <div class="nav-row"><span>我的资产</span></div>
  <div class="nav-row"><span>创作者中心</span></div>
</div>
</body></html>"""

BILI_HTML = """<!doctype html><html><head><meta charset="utf-8"><style>
html,body{margin:0;font:14px/1.5 sans-serif}
</style></head><body>
<div class="video-pod">
  <div class="video-pod__header"><div class="header-top">
    <div class="left"><span>合集标题</span></div>
    <div class="right"><button class="pod-expand-btn">展开</button></div>
  </div></div>
  <div class="video-pod__item" data-key="BV1aa"><a href="/video/BV1aa">A</a></div>
  <div class="video-pod__item" data-key="BV1bb"><a href="/video/BV1bb">B</a></div>
</div>
</body></html>"""

GENERIC_HTML = """<!doctype html><html><head><meta charset="utf-8"><style>
html,body{margin:0;height:3000px;font:14px/1.5 sans-serif}
</style></head><body><div>普通页面</div></body></html>"""

INSTRUMENT = """
window.__gmMenu = {};
window.GM_registerMenuCommand = function (n, fn) { window.__gmMenu[n] = fn; };
window.__intervals = new Set();
var __si = window.setInterval, __ci = window.clearInterval;
window.setInterval = function () {
  var id = __si.apply(window, arguments);
  window.__intervals.add(id);
  return id;
};
window.clearInterval = function (id) {
  window.__intervals.delete(id);
  return __ci.apply(window, arguments);
};
window.__obsCount = 0;
var __MO = window.MutationObserver;
window.MutationObserver = function (cb) {
  var mo = new __MO(cb);
  var connected = false, counted = false;
  return {
    observe: function () {
      if (!connected) {
        connected = true;
        // 忽略浏览器调试注入脚本自己创建的观察器（栈来自 InjectedScript）
        var st = (new Error()).stack || "";
        counted = st.indexOf("InjectedScript") < 0 && st.indexOf("setupGlobalListeners") < 0;
        var opts = arguments[1] || {};
        // 只统计模块共享的 childList/subtree 观察器；主题监听只观察属性，不计入资源数
        counted = counted && opts.childList === true && opts.subtree === true;
        if (counted) window.__obsCount++;
      }
      return mo.observe.apply(mo, arguments);
    },
    disconnect: function () {
      if (connected) {
        connected = false;
        if (counted) window.__obsCount--;
        counted = false;
      }
      return mo.disconnect();
    },
    takeRecords: function () { return mo.takeRecords(); }
  };
};
window.__origPush = history.pushState;
window.__origReplace = history.replaceState;
window.__origNextCalls = 0;
window.__origPlayerNext = function () { window.__origNextCalls++; return "orig"; };
window.player = { next: window.__origPlayerNext, prev: function () {} };
"""

results, check = make_checker()
errors = []


def open_page(browser, host, path, html, cfg, width=1400, height=900):
    ctx = browser.new_context(viewport={"width": width, "height": height})
    ctx.add_init_script(INSTRUMENT)
    ctx.add_init_script(
        "window.__store = window.__store || {};"
        "window.__store['wb_web_customizer_config_v2'] = %s;" % json.dumps(cfg, ensure_ascii=False)
    )
    # 补齐 GM_* 桩（保留上面已自定义的 GM_registerMenuCommand）
    ctx.add_init_script("""
      window.GM_getValue = function (k, d) { return Object.prototype.hasOwnProperty.call(window.__store, k) ? window.__store[k] : d; };
      window.GM_setValue = function (k, v) { window.__store[k] = v; };
      window.GM_info = { script: { version: 'test' } };
      window.unsafeWindow = window;
    """)
    def handle(route):
        if route.request.url.endswith("/us.js"):
            script = Path(script_path_for_host(host)).read_text(encoding="utf-8")
            route.fulfill(status=200, content_type="application/javascript; charset=utf-8",
                          body=script)
        else:
            route.fulfill(status=200, content_type="text/html; charset=utf-8", body=html)
    ctx.route("https://%s/**" % host, handle)
    pg = ctx.new_page()
    pg.on("pageerror", lambda e: errors.append("%s: %s" % (host, e)))
    pg.goto("https://%s%s" % (host, path), wait_until="load")
    pg.add_script_tag(url="https://%s/us.js" % host)
    pg.wait_for_timeout(150)
    return ctx, pg


def set_module(pg, mod_id, on):
    pg.evaluate("""([id, on]) => {
      window.__gmMenu['⚙️ 设置 / 管理黑名单']();
      const root = document.querySelector('[id^="wb-customizer-shadow-host"]').shadowRoot;
      const cb = root.querySelector('input[data-mod-enable="' + id + '"]');
      cb.checked = on;
      root.querySelector('button[data-act="save"]').click();
    }""", [mod_id, on])
    pg.wait_for_timeout(300)


def set_module_bool(pg, mod_id, key, checked):
    pg.evaluate("""([id, key, checked]) => {
      window.__gmMenu['⚙️ 设置 / 管理黑名单']();
      const root = document.querySelector('[id^="wb-customizer-shadow-host"]').shadowRoot;
      const cb = root.querySelector(
        'input[data-mod-setting="' + id + '"][data-setting-key="' + key + '"]');
      cb.checked = checked;
      cb.dispatchEvent(new Event('change', { bubbles: true }));
      root.querySelector('button[data-act="save"]').click();
    }""", [mod_id, key, checked])
    pg.wait_for_timeout(300)


def counters(pg):
    return pg.evaluate("() => ({ intervals: window.__intervals.size, obs: window.__obsCount })")


with sync_playwright() as p:
    browser = launch(p)
    try:
        # ---------- A: 知乎启停生命周期 ----------
        try:
            ctx, pg = open_page(browser, "www.zhihu.com", "/question/19550225", ZH_HTML, copy.deepcopy(DEFAULT_CONFIG))
            pg.wait_for_function("() => getComputedStyle(document.querySelector('.css-side')).display === 'none'")
            c = counters(pg)
            check("A1 激活时注册 1 个共享定时器 + 1 个 body 观察器", c == {"intervals": 1, "obs": 1}, c)

            set_module(pg, "zhihuWide", False)
            st = pg.evaluate("""() => ({
              enabled: window.__store['wb_web_customizer_config_v2'].modules.zhihuWide.enabled,
              side: getComputedStyle(document.querySelector('.css-side')).display,
              styles: document.querySelectorAll('#wb-zh-wide-style,#wb-zh-wide-dyn').length,
              marks: document.querySelectorAll('[data-wb-zh-done],[data-wb-zh-side],[data-wb-zh-main]').length,
              navAttr: document.documentElement.getAttribute('data-wb-zh-nav'),
              cardAttr: document.documentElement.getAttribute('data-wb-zh-card'),
              createMark: document.querySelector('#create').getAttribute('data-wb-zh-create'),
              kan: getComputedStyle(document.querySelector('#kanshan')).display
            })""")
            check("A2 停用后页面还原（样式/标记/左右栏全部复原）",
                  st["side"] != "none" and st["styles"] == 0 and st["marks"] == 0
                  and st["navAttr"] is None and st["cardAttr"] is None
                  and st["createMark"] is None and st["kan"] != "none", st)
            c = counters(pg)
            check("A3 停用后定时器清除、body 观察器断开", c == {"intervals": 0, "obs": 0}, c)

            pg.evaluate("() => { const d = document.createElement('div'); document.body.appendChild(d); }")
            pg.wait_for_timeout(800)
            check("A4 停用后 DOM 变化不再重新注入样式",
                  pg.evaluate("() => !document.getElementById('wb-zh-wide-style')"), "style still absent")

            set_module(pg, "zhihuWide", True)
            pg.wait_for_timeout(200)
            c = counters(pg)
            st = pg.evaluate("""() => ({
              side: getComputedStyle(document.querySelector('.css-side')).display,
              styles: document.querySelectorAll('#wb-zh-wide-style,#wb-zh-wide-dyn').length
            })""")
            check("A5 重新启用后再次激活且不重复注册资源",
                  st["side"] == "none" and st["styles"] == 2 and c == {"intervals": 1, "obs": 1}, [st, c])

            # UI 重建：旧激活被停用、新激活重新注册，资源不叠加
            pg.evaluate("""() => {
              document.querySelector('[id^="wb-customizer-shadow-host"]').remove();
              window.dispatchEvent(new Event('scroll'));
            }""")
            pg.wait_for_timeout(1300)  # 重建后新激活的周期任务需跑过「滚动停手 0.5s」再改写布局
            c = counters(pg)
            st = pg.evaluate("""() => ({
              host: !!document.querySelector('[id^="wb-customizer-shadow-host"]'),
              side: getComputedStyle(document.querySelector('.css-side')).display
            })""")
            check("A6 UI 重建后模块重新激活且无资源泄漏",
                  st["host"] and st["side"] == "none" and c == {"intervals": 1, "obs": 1}, [st, c])
            ctx.close()
        except Exception as e:
            check("A 知乎生命周期", False, repr(e))

        # ---------- B: B站启停：共享路由钩子 / 播放器接管 / 按钮 ----------
        try:
            ctx, pg = open_page(browser, "www.bilibili.com", "/video/BV1xx411c7mD", BILI_HTML, copy.deepcopy(DEFAULT_CONFIG))
            pg.wait_for_function("() => !!document.getElementById('wb-shuffle-btn')")
            st = pg.evaluate("""() => ({
              patchedPush: history.pushState !== window.__origPush,
              patchedReplace: history.replaceState !== window.__origReplace,
              btn: !!document.getElementById('wb-shuffle-btn'),
              playerPatched: window.player.next !== window.__origPlayerNext
            })""")
            c = counters(pg)
            check("B1 B站激活：路由已挂钩、按钮注入、播放器已接管、DOM 变更订阅已挂",
                  st == {"patchedPush": True, "patchedReplace": True, "btn": True, "playerPatched": True}
                  and c == {"intervals": 0, "obs": 1}, [st, c])

            set_module(pg, "biliRandom", False)
            st = pg.evaluate("""() => ({
              patchedPush: history.pushState !== window.__origPush,
              btn: !!document.getElementById('wb-shuffle-btn'),
              playerRestored: window.player.next === window.__origPlayerNext
            })""")
            c = counters(pg)
            check("B2 停用 biliRandom：按钮移除、播放器还原，共享路由钩子仍被 biliWide 持有",
                  st == {"patchedPush": True, "btn": False, "playerRestored": True}
                  and c == {"intervals": 0, "obs": 0}, [st, c])

            set_module(pg, "biliWide", False)
            st = pg.evaluate("""() => ({
              push: history.pushState === window.__origPush,
              replace: history.replaceState === window.__origReplace,
              style: !!document.getElementById('wb-bili-wide-style')
            })""")
            check("B3 最后一个路由订阅者停用后：history 原方法还原、视频页样式撤下",
                  st == {"push": True, "replace": True, "style": False}, st)

            set_module(pg, "biliRandom", True)
            set_module(pg, "biliWide", True)
            pg.wait_for_timeout(250)
            st = pg.evaluate("""() => ({
              patchedPush: history.pushState !== window.__origPush,
              btn: !!document.getElementById('wb-shuffle-btn'),
              playerPatched: window.player.next !== window.__origPlayerNext,
              style: !!document.getElementById('wb-bili-wide-style')
            })""")
            c = counters(pg)
            check("B4 B站重新启用：路由/按钮/播放器与视频页样式恢复且资源不重复",
                  st == {"patchedPush": True, "btn": True, "playerPatched": True, "style": True}
                  and c == {"intervals": 0, "obs": 1}, [st, c])
            ctx.close()
        except Exception as e:
            check("B B站生命周期", False, repr(e))

        # ---------- C: 雪球优化（已合并精简左侧导航）：单模块统一激活 / 还原 ----------
        try:
            ctx, pg = open_page(browser, "xueqiu.com", "/S/SH600519", XQ_HTML, copy.deepcopy(DEFAULT_CONFIG))
            pg.wait_for_function(
                "() => getComputedStyle(document.querySelector('.xq-side')).display === 'none'"
                " && getComputedStyle(document.querySelector('#row-market')).display === 'none'",
                timeout=2500)
            c = counters(pg)
            check("C1 雪球优化激活：共享调度器 1 定时器 + 1 观察器",
                  c == {"intervals": 1, "obs": 1}, c)

            set_module(pg, "xueqiuWide", False)
            wide_off = pg.evaluate("""() => ({
              side: getComputedStyle(document.querySelector('.xq-side')).display,
              styles: document.querySelectorAll('#wb-xq-wide-style,#wb-xq-wide-dyn').length,
              marks: document.querySelectorAll('[data-wb-xq-done],[data-wb-xq-side],[data-wb-xq-main],[data-wb-xq-scope]').length
            })""")
            check("C2 停用雪球优化：右侧栏恢复、布局样式与标记全部撤回",
                  wide_off["side"] != "none" and wide_off["styles"] == 0 and wide_off["marks"] == 0, wide_off)
            nav_off = pg.evaluate("""() => ({
              marks: document.querySelectorAll('[data-wb-xqnav]').length,
              style: !!document.getElementById('wb-xq-nav-style'),
              display: getComputedStyle(document.querySelector('#row-market')).display
            })""")
            check("C3 停用雪球优化：左侧导航精简标记与样式一并撤下，入口恢复显示",
                  nav_off["marks"] == 0 and nav_off["style"] is False and nav_off["display"] != "none", nav_off)
            check("C4 雪球优化停用：定时器停止、观察器断开",
                  counters(pg) == {"intervals": 0, "obs": 0}, counters(pg))

            set_module(pg, "xueqiuWide", True)
            pg.wait_for_timeout(200)
            side = pg.evaluate("() => getComputedStyle(document.querySelector('.xq-side')).display")
            check("C5 重新启用雪球优化：右侧栏重新隐藏",
                  side == "none", side)
            nav_on = pg.evaluate("""() => ({
              mark: document.querySelector('#row-market').getAttribute('data-wb-xqnav'),
              display: getComputedStyle(document.querySelector('#row-market')).display
            })""")
            check("C6 重新启用雪球优化：左侧导航精简同步恢复且资源仍只有 1 份",
                  nav_on == {"mark": "1", "display": "none"}
                  and counters(pg) == {"intervals": 1, "obs": 1}, [nav_on, counters(pg)])

            set_module_bool(pg, "xueqiuWide", "hideSideNav", False)
            st = pg.evaluate("""() => ({
              side: getComputedStyle(document.querySelector('.xq-side')).display,
              navMark: document.querySelector('#row-market').getAttribute('data-wb-xqnav'),
              navDisplay: getComputedStyle(document.querySelector('#row-market')).display,
              navStyle: !!document.getElementById('wb-xq-nav-style')
            })""")
            check("C7 仅关闭精简左侧导航：导航入口恢复，右侧栏优化仍保持生效",
                  st["side"] == "none" and st["navMark"] is None
                  and st["navDisplay"] != "none" and st["navStyle"] is False, st)

            set_module_bool(pg, "xueqiuWide", "hideSideNav", True)
            st = pg.evaluate("""() => ({
              side: getComputedStyle(document.querySelector('.xq-side')).display,
              navMark: document.querySelector('#row-market').getAttribute('data-wb-xqnav'),
              navDisplay: getComputedStyle(document.querySelector('#row-market')).display
            })""")
            check("C8 重新开启精简左侧导航：导航入口再次隐藏",
                  st == {"side": "none", "navMark": "1", "navDisplay": "none"}, st)

            pg.wait_for_timeout(900)  # 越过默认 800ms 用户交互静默窗口，允许防跳顶触发
            pg.evaluate("""() => {
              document.documentElement.style.minHeight = '5000px';
              document.body.style.minHeight = '5000px';
              window.__scrollCalls = 0;
              const orig = window.scrollTo;
              window.scrollTo = function () {
                window.__scrollCalls++;
                return orig.apply(window, arguments);
              };
              window.scrollTo(0, 1500);
              window.dispatchEvent(new Event('scroll'));
            }""")
            pg.wait_for_timeout(60)
            pg.evaluate("""() => {
              document.documentElement.style.minHeight = '200px';
              document.body.style.minHeight = '200px';
              window.scrollTo(0, 0);
              window.__guardBaseCalls = window.__scrollCalls;
              window.dispatchEvent(new Event('scroll'));
            }""")
            set_module(pg, "xueqiuWide", False)
            late_calls = pg.evaluate("() => window.__scrollCalls - window.__guardBaseCalls")
            check("C9 停用雪球优化会取消进行中的防跳顶还原定时器",
                  late_calls == 1, {"lateCalls": late_calls})
            ctx.close()
        except Exception as e:
            check("C 雪球生命周期", False, repr(e))

        # ---------- D: 回到顶部停用后悬浮球隐藏，滚动自愈仍工作 ----------
        try:
            ctx, pg = open_page(browser, "example.com", "/", GENERIC_HTML, copy.deepcopy(DEFAULT_CONFIG))
            pg.evaluate("window.scrollTo(0, 600)")
            pg.wait_for_timeout(250)
            vis = pg.evaluate("""() => !!document.querySelector('#wb-customizer-shadow-host-backtotop').shadowRoot.querySelector('#wb-ball.visible')""")
            check("D1 滚动后悬浮球显示", vis, vis)
            a11y = pg.evaluate("""() => {
              const root = document.querySelector('#wb-customizer-shadow-host-backtotop').shadowRoot;
              const ball = root.querySelector('#wb-ball');
              const toast = root.querySelector('.wb-toast');
              return {
                role: ball.getAttribute('role'),
                tabIndex: ball.tabIndex,
                hidden: ball.getAttribute('aria-hidden'),
                toastRole: toast.getAttribute('role'),
                toastLive: toast.getAttribute('aria-live')
              };
            }""")
            check("D1b 悬浮球与 Toast 具备键盘 / 读屏语义",
                  a11y == {"role": "button", "tabIndex": 0, "hidden": "false",
                           "toastRole": "status", "toastLive": "polite"}, a11y)

            set_module(pg, "backToTop", False)
            vis = pg.evaluate("""() => !!document.querySelector('#wb-customizer-shadow-host-backtotop').shadowRoot.querySelector('#wb-ball.visible')""")
            check("D2 停用回到顶部：悬浮球立即隐藏", not vis, vis)
            hidden_attrs = pg.evaluate("""() => {
              const ball = document.querySelector('#wb-customizer-shadow-host-backtotop').shadowRoot.querySelector('#wb-ball');
              return {tabIndex: ball.tabIndex, hidden: ball.getAttribute('aria-hidden')};
            }""")
            check("D2b 停用后悬浮球移出 Tab 顺序并从读屏隐藏",
                  hidden_attrs == {"tabIndex": -1, "hidden": "true"}, hidden_attrs)
            pg.evaluate("window.scrollTo(0, 900)")
            pg.wait_for_timeout(250)
            vis = pg.evaluate("""() => !!document.querySelector('#wb-customizer-shadow-host-backtotop').shadowRoot.querySelector('#wb-ball.visible')""")
            check("D3 停用期间滚动不再显示悬浮球", not vis, vis)

            # 清空 Shadow 内容后滚动：框架自愈重建，不依赖回到顶部是否启用
            pg.evaluate("""() => {
              const host = document.getElementById('wb-customizer-shadow-host-backtotop');
              host.shadowRoot.querySelector('#wb-ball').remove();
              window.scrollTo(0, 1000);
              window.dispatchEvent(new Event('scroll'));
            }""")
            pg.wait_for_timeout(300)
            st = pg.evaluate("""() => {
              const root = document.querySelector('#wb-customizer-shadow-host-backtotop').shadowRoot;
              return { ball: !!root.querySelector('#wb-ball'), visible: !!root.querySelector('#wb-ball.visible') };
            }""")
            check("D4 回到顶部停用时滚动仍会自愈重建宿主", st == {"ball": True, "visible": False}, st)

            set_module(pg, "backToTop", True)
            vis = pg.evaluate("""() => !!document.querySelector('#wb-customizer-shadow-host-backtotop').shadowRoot.querySelector('#wb-ball.visible')""")
            check("D5 重新启用：刷新后按当前滚动位置显示悬浮球", vis, vis)
            ctx.close()
        except Exception as e:
            check("D 回到顶部生命周期", False, repr(e))

        check("E1 无未捕获页面异常", len(errors) == 0, errors[:3])
    finally:
        browser.close()

sys.exit(summary(results))
