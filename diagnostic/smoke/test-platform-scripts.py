"""平台专版冒烟回归（`npm run test:browser`）。

覆盖四个平台专版产物在各自站点独立初始化：宿主建立、仅注册设置菜单、面板只含本平台
模块、平台效果生效（侧栏隐藏 / 几何兜底）、无未捕获异常；并验证聚合版与平台专版在
同一页面同时注入时后加载者整体让位（不重复样式 / 不产生悬浮球 / 不新增菜单）。
使用无头浏览器 + 本地夹具，不依赖线上页面；CI 的 Browser smoke tests job 与本地 npm run test:browser 均会运行。
"""
import copy
import json
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from _harness import DEFAULT_CONFIG, GM_STUBS, launch, make_checker, summary

ROOT = Path(__file__).resolve().parent.parent.parent


def read_script(name):
    return (ROOT / name).read_text(encoding="utf-8")


ZH_HTML = """<!doctype html><html><head><meta charset="utf-8"><style>
html,body{margin:0;font:14px/1.5 sans-serif}
.css-layout{display:flex;align-items:flex-start}
.css-main{width:900px;min-height:700px;background:#fff}
.css-side{width:300px;min-height:650px;background:#eee}
</style></head><body>
<div class="css-layout"><div class="css-main">主栏</div><div class="css-side" id="side">右侧栏</div></div>
</body></html>"""

XQ_HTML = """<!doctype html><html><head><meta charset="utf-8"><style>
html,body{margin:0;font:14px/1.5 sans-serif}
#xq-fallback{display:flex;align-items:flex-start}
.xq-main{width:900px;min-height:700px;background:#fff}
.xq-side{width:300px;min-height:650px;background:#eee}
</style></head><body>
<div id="xq-fallback"><div class="xq-main">主栏</div><div class="xq-side" id="xqside">侧栏</div></div>
</body></html>"""

BILI_HTML = """<!doctype html><html><head><meta charset="utf-8"></head>
<body><div id="app">bilibili fixture</div></body></html>"""

BILI_WIDE_HTML = """<!doctype html><html><head><meta charset="utf-8"><style>
html,body{margin:0;font:14px/1.5 sans-serif}
.video-container-v1{display:flex;justify-content:center;box-sizing:content-box;padding:0 10px}
.left-container{width:668px}
.right-container{width:350px;flex:none;margin-left:30px}
.right-container-inner{padding-bottom:250px}
#playerWrap{height:422px}
#bilibili-player{width:668px;height:422px}
#viewbox_report{height:60px;background:#fee}
</style></head><body>
<div class="video-container-v1" id="bvc">
  <div class="left-container" id="bleft">
    <div id="viewbox_report" class="video-info-container">标题</div>
    <div id="playerWrap"><div id="bilibili-player">player</div></div>
  </div>
  <div class="right-container" id="bright">
    <div class="right-container-inner" id="brinner">
      <div class="up-panel-container" id="bup">UP 主信息</div>
      <div class="video-pod-above-modules" id="bvpam">弹幕列表</div>
      <div class="rcmd-tab" id="brcmd">视频选集 / 推荐</div>
    </div>
  </div>
</div>
</body></html>"""

# 带页头高度的同结构页面：用于校验进入视频页后自动把视频区滚到视口顶部
BILI_WIDE_SCROLL_HTML = BILI_WIDE_HTML.replace(
    "<body>", '<body><div id="page-top" style="height:600px">上方内容</div>'
).replace("</body>", '<div style="height:500px">下方内容</div></body>')

X_HTML = """<!doctype html><html><head><meta charset="utf-8"></head><body>
<div data-testid="primaryColumn" id="primary">timeline</div>
<div data-testid="sidebarColumn" id="xside">search / trends</div>
</body></html>"""

# 新版 X（Tailwind 重写）：data-testid 移除，主栏是 <main>，右侧栏是其后同级 <aside>，
# 主栏宽度由外框上的 --x-main-column-width 驱动；页面另有非主栏同级的浮层 aside
X_NEW_HTML = """<!doctype html><html><head><meta charset="utf-8"><style>
html,body{margin:0;font:14px/1.5 sans-serif}
.x-frame{--x-main-column-width:600px;--x-sidebar-wide:1;max-width:1024px;margin:0 auto}
.x-grid{display:grid;grid-template-columns:auto minmax(0,1fr)}
.x-left{--x-sidebar-open:1;--x-sidebar-expanded:calc(var(--x-sidebar-wide,0) * var(--x-sidebar-open));width:calc(72px + 184px * var(--x-sidebar-expanded,0));overflow:hidden}
.x-wrap{display:grid;grid-template-columns:var(--x-main-column-width) minmax(0,1fr)}
main{width:100%;max-width:var(--x-main-column-width);min-height:600px;background:#fff}
.x-right{width:100%;min-height:600px;background:#eee}
.x-overlay{position:fixed;left:0;bottom:0;width:300px;height:40px;background:#ddd}
</style></head><body>
<div class="x-frame" id="xframe">
  <div class="x-grid">
    <header class="x-left [--x-sidebar-open:1]" id="xleft">
      <nav>
        <a href="/home" id="xnav-home">Home</a>
        <a href="/i/chat" id="xnav-chat">Chat</a>
        <a href="/i/calls" id="xnav-calls">Calls</a>
        <a href="/i/grok" id="xnav-grok">Grok</a>
        <a href="/notifications" id="xnav-notif">Notifications</a>
      </nav>
    </header>
    <div class="x-wrap" id="xwrap">
      <main id="xmain">timeline</main>
      <aside class="x-right" id="xnewside">search / trends</aside>
    </div>
  </div>
</div>
<aside class="x-overlay" id="xoverlay">mobile overlay</aside>
</body></html>"""

INSTRUMENT = r"""
window.__gmMenu = {};
window.__gmMenuCalls = [];
window.GM_registerMenuCommand = function (n, fn) {
  window.__gmMenuCalls.push(n);
  window.__gmMenu[n] = fn;
};
"""

results, check = make_checker()
errors = []


def open_page(browser, host, html, script_text, cfg=None, second_script=None, path="/"):
    ctx = browser.new_context(viewport={"width": 1280, "height": 800})
    ctx.add_init_script(GM_STUBS)
    ctx.add_init_script(INSTRUMENT)
    ctx.add_init_script(
        "window.__store = window.__store || {};"
        "window.__store['wb_web_customizer_config_v2'] = %s;" % json.dumps(
            cfg or copy.deepcopy(DEFAULT_CONFIG), ensure_ascii=False)
    )

    def handle(route):
        if route.request.url.endswith("/us2.js"):
            route.fulfill(status=200, content_type="application/javascript; charset=utf-8",
                          body=second_script or "")
        elif route.request.url.endswith("/us.js"):
            route.fulfill(status=200, content_type="application/javascript; charset=utf-8",
                          body=script_text)
        else:
            route.fulfill(status=200, content_type="text/html; charset=utf-8", body=html)

    ctx.route("https://%s/**" % host, handle)
    pg = ctx.new_page()
    pg.on("pageerror", lambda e: errors.append("%s: %s" % (host, e)))
    pg.goto("https://%s%s" % (host, path), wait_until="load")
    pg.add_script_tag(url="https://%s/us.js" % host)
    pg.wait_for_function("() => !!document.getElementById('wb-customizer-shadow-host')")
    pg.wait_for_timeout(250)
    return ctx, pg


def menus(pg):
    return pg.evaluate("Object.keys(window.__gmMenu)")


def panel_modules(pg):
    pg.evaluate("window.__gmMenu['⚙️ 设置 / 管理黑名单']()")
    pg.wait_for_timeout(150)
    return pg.evaluate("""() => {
      const root = document.getElementById('wb-customizer-shadow-host').shadowRoot;
      return Array.from(root.querySelectorAll('section[data-module]')).map(s => s.getAttribute('data-module'));
    }""")


def host_state(pg):
    return pg.evaluate("""() => {
      const root = document.getElementById('wb-customizer-shadow-host').shadowRoot;
      return {
        styles: root.querySelectorAll('style').length,
        hasBall: !!root.querySelector('#wb-ball'),
        hostCount: document.querySelectorAll('#wb-customizer-shadow-host').length
      };
    }""")


with sync_playwright() as p:
    browser = launch(p)
    try:
        ZH = read_script("web-customizer-zhihu.user.js")
        XQ = read_script("web-customizer-xueqiu.user.js")
        BILI = read_script("web-customizer-bilibili.user.js")
        X = read_script("web-customizer-x.user.js")
        AGG = read_script("web-customizer.user.js")

        # ---------- A: 知乎专版 ----------
        try:
            ctx, pg = open_page(browser, "www.zhihu.com", ZH_HTML, ZH)
            ms = menus(pg)
            check("A1 知乎专版：只注册设置菜单（无回到顶部）", ms == ["⚙️ 设置 / 管理黑名单"], ms)
            mods = panel_modules(pg)
            check("A2 知乎专版：面板只含 zhihuWide 区块", mods == ["zhihuWide"], mods)
            pg.wait_for_function(
                "() => getComputedStyle(document.getElementById('side')).display === 'none'",
                timeout=2500)
            check("A3 知乎专版：几何兜底隐藏右侧栏", True)
            ctx.close()
        except Exception as e:
            check("A 知乎专版流程", False, str(e))

        # ---------- B: 雪球专版 ----------
        try:
            ctx, pg = open_page(browser, "xueqiu.com", XQ_HTML, XQ)
            mods = panel_modules(pg)
            check("B1 雪球专版：面板只含 xueqiuWide 区块（精简导航已并入同一模块）",
                  mods == ["xueqiuWide"], mods)
            pg.wait_for_function(
                "() => getComputedStyle(document.getElementById('xqside')).display === 'none'",
                timeout=2500)
            check("B2 雪球专版：几何兜底隐藏右侧栏", True)
            ctx.close()
        except Exception as e:
            check("B 雪球专版流程", False, str(e))

        # ---------- C: B站专版 ----------
        try:
            ctx, pg = open_page(browser, "www.bilibili.com", BILI_HTML, BILI)
            mods = panel_modules(pg)
            check("C1 B站专版：面板只含 biliRandom / biliWide 区块",
                  mods == ["biliRandom", "biliWide"], mods)
            ctx.close()

            ctx, pg = open_page(browser, "www.bilibili.com", BILI_WIDE_HTML, BILI,
                                path="/video/BV1test/")
            bili_wide = pg.evaluate("""() => {
              const box = (id) => {
                const r = document.getElementById(id).getBoundingClientRect();
                return { x: Math.round(r.left), y: Math.round(r.top),
                         w: Math.round(r.width), h: Math.round(r.height),
                         right: Math.round(r.right), bottom: Math.round(r.bottom) };
              };
              const disp = (id) => getComputedStyle(document.getElementById(id)).display;
              return {
                up: disp('bup'), danmaku: disp('bvpam'), rcmd: disp('brcmd'),
                left: box('bleft'), player: box('bilibili-player'),
                viewbox: box('viewbox_report'), upBox: box('bup'),
                sw: document.documentElement.scrollWidth,
                vw: document.documentElement.clientWidth,
                vh: window.innerHeight
              };
            }""")
            check("C2 B站视频页：隐藏弹幕列表 / 选题推荐（保留 UP 主信息），视频区扩宽",
                  bili_wide["up"] != "none"
                  and bili_wide["danmaku"] == "none"
                  and bili_wide["rcmd"] == "none"
                  and bili_wide["left"]["w"] > 668
                  and bili_wide["player"]["w"] == bili_wide["left"]["w"]
                  and bili_wide["sw"] <= bili_wide["vw"] + 1, bili_wide)
            check("C3 B站视频页：标题 + UP 主行与下方视频区同宽且同一行顶对齐",
                  bili_wide["viewbox"]["w"] == bili_wide["left"]["w"]
                  and bili_wide["viewbox"]["right"] == bili_wide["player"]["right"]
                  and bili_wide["left"]["w"] < bili_wide["vw"] - 40
                  and abs(bili_wide["left"]["x"] - (bili_wide["vw"] - bili_wide["left"]["w"]) / 2) <= 1.5
                  and abs(bili_wide["upBox"]["right"] - bili_wide["left"]["right"]) <= 2
                  and abs(bili_wide["upBox"]["y"] - bili_wide["viewbox"]["y"]) <= 2,
                  bili_wide)
            check("C3b B站视频页：默认宽度 77vw 居中",
                  abs(bili_wide["left"]["w"] - (bili_wide["vw"] * 0.77 - 20)) <= 2
                  and bili_wide["left"]["w"] < bili_wide["vw"] - 40,
                  bili_wide)
            ctx.close()

            cfg = copy.deepcopy(DEFAULT_CONFIG)
            cfg["modules"]["biliWide"]["videoWidth"] = 800
            ctx, pg = open_page(browser, "www.bilibili.com", BILI_WIDE_HTML, BILI, cfg,
                                path="/video/BV1test/")
            bili_custom = pg.evaluate("""() => {
              const box = (id) => {
                const r = document.getElementById(id).getBoundingClientRect();
                return { x: Math.round(r.left), w: Math.round(r.width),
                         right: Math.round(r.right) };
              };
              const up = document.getElementById('bup').getBoundingClientRect();
              return { left: box('bleft'), viewbox: box('viewbox_report'),
                       upRight: Math.round(up.right),
                       sw: document.documentElement.scrollWidth,
                       vw: document.documentElement.clientWidth };
            }""")
            check("C4 B站视频页：自定义视频宽度生效且不横向溢出",
                  abs(bili_custom["left"]["w"] - 800) <= 2
                  and bili_custom["viewbox"]["w"] == bili_custom["left"]["w"]
                  and abs(bili_custom["upRight"] - bili_custom["left"]["right"]) <= 2
                  and bili_custom["sw"] <= bili_custom["vw"] + 1, bili_custom)
            ctx.close()

            ctx, pg = open_page(browser, "www.bilibili.com", BILI_WIDE_SCROLL_HTML, BILI,
                                path="/video/BV1test/")
            scroll_state = pg.evaluate("""() => {
              const r = document.getElementById('playerWrap').getBoundingClientRect();
              return { y: Math.round(window.scrollY), top: Math.round(r.top),
                       vh: window.innerHeight };
            }""")
            check("C5 B站视频页：进入页面默认滚动到视频区顶部",
                  scroll_state["y"] > 100 and abs(scroll_state["top"]) <= 2, scroll_state)
            ctx.close()
        except Exception as e:
            check("C B站专版流程", False, str(e))

        # ---------- D: X 专版 ----------
        try:
            ctx, pg = open_page(browser, "x.com", X_HTML, X)
            mods = panel_modules(pg)
            check("D1 X 专版：面板只含 xSidebarHide 区块", mods == ["xSidebarHide"], mods)
            disp = pg.evaluate("getComputedStyle(document.getElementById('xside')).display")
            check("D2 X 专版：右侧栏被隐藏", disp == "none", disp)
            pg.evaluate("""() => {
              document.body.style.minHeight = '4000px';
              const host = document.getElementById('wb-customizer-shadow-host');
              window.__wbOldStyle = host.shadowRoot.querySelector('style');
              window.scrollTo(0, 600);
            }""")
            pg.wait_for_timeout(150)
            same_style = pg.evaluate("""() => {
              const host = document.getElementById('wb-customizer-shadow-host');
              return host.shadowRoot.querySelector('style') === window.__wbOldStyle;
            }""")
            check("D2b X 专版：滚动时不重建 Shadow UI / 不重复激活模块", same_style)
            ctx.close()

            ctx, pg = open_page(browser, "x.com", X_NEW_HTML, X)
            new_state = pg.evaluate("""() => {
              const r = (id) => {
                const b = document.getElementById(id).getBoundingClientRect();
                return { w: Math.round(b.width), x: Math.round(b.left) };
              };
              const disp = (id) => getComputedStyle(document.getElementById(id)).display;
              return {
                sideDisplay: disp('xnewside'),
                overlayDisplay: disp('xoverlay'),
                navHidden: ['xnav-chat', 'xnav-calls', 'xnav-grok'].map(disp),
                navKept: ['xnav-home', 'xnav-notif'].map(disp),
                main: r('xmain'), frame: r('xframe'), left: r('xleft'),
                sw: document.documentElement.scrollWidth,
                vw: document.documentElement.clientWidth
              };
            }""")
            check("D3 新版 X：移除 data-testid 后仍按 main + aside 隐藏右侧栏，浮层 aside 不误伤",
                  new_state["sideDisplay"] == "none"
                  and new_state["overlayDisplay"] != "none"
                  and all(d == "none" for d in new_state["navHidden"])
                  and all(d != "none" for d in new_state["navKept"])
                  and new_state["sw"] <= new_state["vw"] + 1, new_state)
            check("D4 新版 X：默认主栏 720、左侧导航收成 72px 图标窄栏且整体居中",
                  abs(new_state["main"]["w"] - 720) <= 2
                  and abs(new_state["left"]["w"] - 72) <= 2
                  and abs(new_state["frame"]["w"] - 792) <= 2
                  and abs(new_state["frame"]["x"] - (new_state["vw"] - 792) // 2) <= 2
                  and abs(new_state["main"]["x"] - new_state["left"]["x"] - new_state["left"]["w"]) <= 2,
                  new_state)
            ctx.close()

            cfg = copy.deepcopy(DEFAULT_CONFIG)
            cfg["modules"]["xSidebarHide"]["mainWidth"] = 850
            ctx, pg = open_page(browser, "x.com", X_NEW_HTML, X, cfg)
            wide_state = pg.evaluate("""() => {
              const main = document.getElementById('xmain').getBoundingClientRect();
              return {
                sideDisplay: getComputedStyle(document.getElementById('xnewside')).display,
                mainW: Math.round(main.width),
                sw: document.documentElement.scrollWidth,
                vw: document.documentElement.clientWidth
              };
            }""")
            check("D5 新版 X：自定义主栏宽度通过 --x-main-column-width 生效且不横向溢出",
                  wide_state["sideDisplay"] == "none"
                  and abs(wide_state["mainW"] - 850) <= 2
                  and wide_state["sw"] <= wide_state["vw"] + 1, wide_state)
            ctx.close()

            cfg = copy.deepcopy(DEFAULT_CONFIG)
            cfg["modules"]["xSidebarHide"]["collapseSideNav"] = False
            cfg["modules"]["xSidebarHide"]["hideNavExtras"] = False
            ctx, pg = open_page(browser, "x.com", X_NEW_HTML, X, cfg)
            opt_state = pg.evaluate("""() => {
              const r = (id) => {
                const b = document.getElementById(id).getBoundingClientRect();
                return { w: Math.round(b.width), x: Math.round(b.left) };
              };
              const disp = (id) => getComputedStyle(document.getElementById(id)).display;
              return {
                navHidden: ['xnav-chat', 'xnav-calls', 'xnav-grok'].map(disp),
                main: r('xmain'), frame: r('xframe'), left: r('xleft'),
                sw: document.documentElement.scrollWidth,
                vw: document.documentElement.clientWidth
              };
            }""")
            check("D6 新版 X：关闭折叠 / 隐藏入口开关后保留完整导航与全部入口，主栏仍居中",
                  all(d != "none" for d in opt_state["navHidden"])
                  and abs(opt_state["left"]["w"] - 256) <= 2
                  and abs(opt_state["main"]["w"] - 720) <= 2
                  and abs(opt_state["frame"]["w"] - 976) <= 2
                  and abs(opt_state["frame"]["x"] - (opt_state["vw"] - 976) // 2) <= 2
                  and opt_state["sw"] <= opt_state["vw"] + 1, opt_state)
            ctx.close()
        except Exception as e:
            check("D X 专版流程", False, str(e))

        # ---------- E: 同页互斥（先平台专版，后聚合版）----------
        try:
            ctx, pg = open_page(browser, "www.zhihu.com", ZH_HTML, ZH, second_script=AGG)
            before = host_state(pg)
            pg.add_script_tag(url="https://www.zhihu.com/us2.js")
            pg.wait_for_timeout(250)
            after = host_state(pg)
            ms = menus(pg)
            check("E1 平台专版先运行：聚合版后加载时被让位",
                  after == before and after["hasBall"] is False and after["hostCount"] == 1
                  and ms == ["⚙️ 设置 / 管理黑名单"], {"before": before, "after": after, "menus": ms})
            ctx.close()
        except Exception as e:
            check("E1 互斥流程", False, str(e))

        # ---------- F: 同页互斥（先聚合版，后平台专版）----------
        try:
            ctx, pg = open_page(browser, "www.zhihu.com", ZH_HTML, AGG, second_script=ZH)
            before = host_state(pg)
            ms_before = menus(pg)
            pg.add_script_tag(url="https://www.zhihu.com/us2.js")
            pg.wait_for_timeout(250)
            after = host_state(pg)
            ms_after = menus(pg)
            check("F1 聚合版先运行：平台专版后加载时被让位",
                  after == before and after["hasBall"] is True and after["hostCount"] == 1
                  and ms_after == ms_before and len(ms_after) == 2,
                  {"before": before, "after": after, "menus": ms_after})
            ctx.close()
        except Exception as e:
            check("F1 互斥流程", False, str(e))

        # ---------- F2: 真 document-start 并发注入（两者都在宿主创建前求值）----------
        try:
            ctx = browser.new_context(viewport={"width": 1280, "height": 800})
            ctx.add_init_script(GM_STUBS)
            ctx.add_init_script(INSTRUMENT)
            ctx.add_init_script(AGG)
            ctx.add_init_script(ZH)

            def handle_doc(route):
                if route.request.resource_type == "document":
                    route.fulfill(status=200, content_type="text/html; charset=utf-8", body=ZH_HTML)
                else:
                    route.fulfill(status=204, body="")

            ctx.route("https://www.zhihu.com/**", handle_doc)
            pg = ctx.new_page()
            pg.goto("https://www.zhihu.com/", wait_until="load")
            pg.wait_for_function("() => !!document.getElementById('wb-customizer-shadow-host')")
            pg.wait_for_timeout(200)
            concurrent = pg.evaluate("""() => {
              const host = document.getElementById('wb-customizer-shadow-host');
              return {
                calls: window.__gmMenuCalls,
                unique: Object.keys(window.__gmMenu),
                hosts: document.querySelectorAll('#wb-customizer-shadow-host').length,
                styles: host.shadowRoot.querySelectorAll('style').length,
                toasts: host.shadowRoot.querySelectorAll('.wb-toast').length
              };
            }""")
            check("F2 document-start 并发加载聚合版 + 知乎专版：只有一个变体取得所有权",
                  len(concurrent["calls"]) == len(concurrent["unique"])
                  and len(concurrent["unique"]) in (1, 2)
                  and concurrent["hosts"] == 1
                  and concurrent["styles"] == 1
                  and concurrent["toasts"] == 1,
                  concurrent)
            ctx.close()
        except Exception as e:
            check("F2 document-start 并发互斥", False, str(e))

        ctx, pg = open_page(browser, "x.com", X_NEW_HTML, X)
        diag = pg.evaluate("""() => {
          const snap = typeof window.__wbDiag === 'function' ? window.__wbDiag() : null;
          return {
            fn: typeof window.__wbDiag,
            snap: snap ? {
              hasModule: Array.isArray(snap.modules) && snap.modules.some(m => m.id === 'xSidebarHide'),
              active: snap.modules.some(m => m.id === 'xSidebarHide' && m.active),
              styles: snap.styles,
              errors: snap.errors
            } : null
          };
        }""")
        check("G1 通用诊断：__wbDiag 暴露模块状态、样式表与异常缓冲",
              diag["fn"] == "function" and diag["snap"] is not None
              and diag["snap"]["hasModule"] and diag["snap"]["active"]
              and "wb-x-sidebar-style" in diag["snap"]["styles"]
              and isinstance(diag["snap"]["errors"], list), diag)
        ctx.close()
        check("G2 无未捕获页面异常", len(errors) == 0, errors[:3])
    finally:
        browser.close()

sys.exit(summary(results))
