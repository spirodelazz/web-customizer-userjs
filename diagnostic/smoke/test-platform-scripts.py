"""平台专版冒烟回归（`npm run test:browser`）。

覆盖通用回到顶部与五个平台脚本在各自站点独立初始化：宿主建立、仅注册设置菜单、
面板只含自身模块、平台效果生效（侧栏隐藏 / 几何兜底）、无未捕获异常；并验证通用
回到顶部脚本与平台脚本使用独立宿主在同页共存。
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

DOUYIN_HTML = """<!doctype html><html><head><meta charset="utf-8"><style>
html,body{margin:0;font:14px/1.5 sans-serif}
#dy-side{width:160px}
.dy-row{height:40px;margin-top:2px}
.dy-tab{height:40px;display:flex;align-items:center}
#dy-download-promo{position:fixed;left:0;bottom:44px;width:160px;height:44px}
.dy-top{display:flex;align-items:center;gap:4px;position:fixed;top:0;right:0;width:600px}
.dy-top [data-e2e="something-button"]{height:44px;padding:0 4px}
#dy-detail{display:flex;width:1280px;padding-right:24px;box-sizing:border-box}
#dy-left-col{flex:0 1 auto;width:942px;padding-right:20px;box-sizing:border-box}
#dy-right-col{flex:0 1 auto;width:314px}
#dy-player{width:100%;height:400px}
#douyin-header{position:fixed;left:160px;right:0;top:0;height:56px}
#videoSideCard,#relatedVideoCard{position:fixed;right:0;width:320px}
#videoSideCard{top:60px}
#relatedVideoCard{top:140px}
.semi-tabs-bar{display:flex;gap:8px}
</style></head><body>
<div id="douyin-header">顶栏</div>
<div class="dy-top">
  <input data-e2e="searchbar-input" id="dy-search" style="width:260px;height:38px">
  <div data-e2e="something-button" id="dy-top-diamond">充钻石</div>
  <div data-e2e="something-button" id="dy-top-client">客户端</div>
  <div id="dy-top-wallpaper">壁纸</div>
  <div data-e2e="something-button" id="dy-top-notice">通知</div>
  <div data-e2e="something-button" id="dy-top-msg">消息</div>
  <div data-e2e="something-button" id="dy-top-post">投稿</div>
</div>
<div data-e2e="douyin-navigation" id="dy-side">
  <div class="dy-row" id="dy-row-discover"><div><div class="dy-tab tab-discover"><a href="/jingxuan?from_nav=1">精选</a></div></div></div>
  <div class="dy-row" id="dy-row-recommend"><div><div class="dy-tab tab-recommend"><a href="/?recommend=1&amp;from_nav=1">推荐</a></div></div></div>
  <div class="dy-row" id="dy-row-aisearch"><div><div class="dy-tab tab-aisearch"><a href="/aisearch?from_nav=1">AI抖音</a></div></div></div>
  <div class="dy-row" id="dy-row-follow"><div><div class="dy-tab tab-follow"><a href="/follow?from_nav=1">关注</a></div></div></div>
  <div class="dy-row" id="dy-row-friend"><div><div class="dy-tab tab-friend"><a href="/friend?from_nav=1">朋友</a></div></div></div>
  <div class="dy-row" id="dy-row-user_self"><div><div class="dy-tab tab-user_self"><a href="/user/self?from_nav=1">我的</a></div></div></div>
  <div class="dy-row" id="dy-row-live"><div><div class="dy-tab tab-live"><a href="https://live.douyin.com/?from_nav=1">直播</a></div></div></div>
  <div class="dy-row" id="dy-row-vs"><div><div class="dy-tab tab-vs"><a href="/vs?from_nav=1">放映厅</a></div></div></div>
  <div class="dy-row" id="dy-row-series"><div><div class="dy-tab tab-series"><a href="/series?from_nav=1">短剧</a></div></div></div>
  <div class="dy-row" id="dy-row-microgame"><div><div class="dy-tab tab-microgame"><a href="/microgame?from_nav=1">小游戏</a></div></div></div>
  <div id="dy-download-promo"><div>下载抖音精选</div><div>手机随时看更方便</div></div>
</div>
<div data-e2e="video-detail" id="dy-detail">
  <div id="dy-left-col">
    <div data-e2e="player-container" id="dy-player">播放器</div>
    <div data-e2e="detail-video-info">视频信息</div>
  </div>
  <div id="dy-right-col"><div data-e2e="related-video" id="dy-related">合集 / 推荐视频</div></div>
</div>
<div id="videoSideCard">
  <div class="semi-tabs-bar" role="tablist">
    <div class="semi-tabs-tab" id="dy-ai-icon-tab" role="tab"><span><svg viewBox="0 0 35 22" width="35" height="22"></svg></span></div>
    <div class="semi-tabs-tab" id="dy-works-tab" role="tab">TA的作品</div>
    <div class="semi-tabs-tab" id="dy-comment-tab" role="tab">评论</div>
    <div class="semi-tabs-tab" id="dy-mix-tab" role="tab">合集</div>
  </div>
</div>
<div id="relatedVideoCard">
  <div class="semi-tabs-bar" role="tablist">
    <div class="semi-tabs-tab" id="dy-ai-text-tab" role="tab">AI抖音</div>
    <div class="semi-tabs-tab" id="dy-works-tab2" role="tab">TA的作品</div>
  </div>
</div>
</body></html>"""

BT_HTML = """<!doctype html><html><head><meta charset="utf-8"><style>
html,body{margin:0;height:2000px;font:14px/1.5 sans-serif}
</style></head><body><div>通用页面</div></body></html>"""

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
    pg.wait_for_function(
        "() => !!document.querySelector('[id^=\"wb-customizer-shadow-host\"]')")
    pg.wait_for_timeout(250)
    return ctx, pg


def menus(pg):
    return pg.evaluate("Object.keys(window.__gmMenu)")


def panel_modules(pg):
    pg.evaluate("window.__gmMenu['⚙️ 设置 / 管理黑名单']()")
    pg.wait_for_timeout(150)
    return pg.evaluate("""() => {
      const host = document.querySelector('[id^="wb-customizer-shadow-host"]');
      const root = host.shadowRoot;
      return Array.from(root.querySelectorAll('section[data-module]')).map(s => s.getAttribute('data-module'));
    }""")


with sync_playwright() as p:
    browser = launch(p)
    try:
        ZH = read_script("web-customizer-zhihu.user.js")
        XQ = read_script("web-customizer-xueqiu.user.js")
        BILI = read_script("web-customizer-bilibili.user.js")
        X = read_script("web-customizer-x.user.js")
        DOUYIN = read_script("web-customizer-douyin.user.js")
        BT = read_script("web-customizer-backtotop.user.js")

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

        # ---------- H: 抖音专版 ----------
        try:
            ctx, pg = open_page(browser, "www.douyin.com", DOUYIN_HTML, DOUYIN, path="/jingxuan")
            mods = panel_modules(pg)
            check("H1 抖音专版：面板只含 douyinWide 区块",
                  mods == ["douyinWide"], mods)

            dy_state = pg.evaluate("""() => {
              const row = (id) => {
                const el = document.getElementById('dy-row-' + id);
                const r = el.getBoundingClientRect();
                return { display: getComputedStyle(el).display, h: Math.round(r.height) };
              };
              const hidden = ['discover', 'aisearch', 'live', 'vs', 'series', 'microgame'];
              const kept = ['recommend', 'follow', 'friend', 'user_self'];
              const header = document.getElementById('douyin-header').getBoundingClientRect();
              const side = document.getElementById('dy-side');
              const sideRect = side.getBoundingClientRect();
              return {
                hidden: Object.fromEntries(hidden.map(id => [id, row(id)])),
                kept: Object.fromEntries(kept.map(id => [id, row(id)])),
                sideDisplay: getComputedStyle(side).display,
                sideWidth: Math.round(sideRect.width),
                headerLeft: Math.round(header.left),
                headerWidth: Math.round(header.width),
                aiIcon: getComputedStyle(document.getElementById('dy-ai-icon-tab')).display,
                aiText: getComputedStyle(document.getElementById('dy-ai-text-tab')).display,
                keptTabs: ['dy-works-tab', 'dy-comment-tab', 'dy-mix-tab', 'dy-works-tab2']
                  .map(id => getComputedStyle(document.getElementById(id)).display),
                topPromo: ['diamond', 'client', 'wallpaper'].map(
                  id => getComputedStyle(document.getElementById('dy-top-' + id)).display),
                topKept: ['notice', 'msg', 'post'].map(
                  id => getComputedStyle(document.getElementById('dy-top-' + id)).display),
                downloadDisplay: getComputedStyle(
                  document.getElementById('dy-download-promo')).display
              };
            }""")
            check("H2 抖音默认：隐藏整个左侧导航栏与右侧 AI 标签，保留其余标签及推广隐藏",
                  dy_state["sideDisplay"] == "none" and dy_state["sideWidth"] == 0
                  and dy_state["headerLeft"] == 0 and dy_state["headerWidth"] == 1280
                  and dy_state["aiIcon"] == "none" and dy_state["aiText"] == "none"
                  and all(d != "none" for d in dy_state["keptTabs"])
                  and all(d == "none" for d in dy_state["topPromo"])
                  and all(d != "none" for d in dy_state["topKept"])
                  and dy_state["downloadDisplay"] == "none",
                  dy_state)

            pg.evaluate("""() => {
              const top = document.querySelector('.dy-top');
              const addTop = (id, text) => {
                const el = document.createElement('div');
                el.id = 'dy-top-' + id;
                el.textContent = text;
                top.appendChild(el);
              };
              addTop('diamond2', '充钻石');
              addTop('client2', '客户端');
              addTop('wallpaper2', '壁纸');
              const promo = document.createElement('div');
              promo.id = 'dy-download-promo-late';
              promo.style.cssText = 'position:fixed;left:0;bottom:44px;width:160px;height:44px';
              promo.textContent = '手机随时看更方便';
              document.getElementById('dy-side').appendChild(promo);
              const panel = document.createElement('div');
              panel.id = 'chapterVideoCard';
              panel.innerHTML = '<div class="semi-tabs-bar" role="tablist">' +
                '<div class="semi-tabs-tab" id="dy-ai-late-tab" role="tab">AI</div>' +
                '<div class="semi-tabs-tab" role="tab">评论</div></div>';
              document.body.appendChild(panel);
            }""")
            pg.wait_for_timeout(700)
            late_state = pg.evaluate("""() => ({
              top: ['diamond2', 'client2', 'wallpaper2'].map(
                id => getComputedStyle(document.getElementById('dy-top-' + id)).display),
              download: getComputedStyle(
                document.getElementById('dy-download-promo-late')).display,
              aiLate: getComputedStyle(document.getElementById('dy-ai-late-tab')).display
            })""")
            check("H2b 抖音延迟渲染推广入口与右侧 AI 标签：节流重扫后自动隐藏",
                  all(d == "none" for d in late_state["top"])
                  and late_state["download"] == "none"
                  and late_state["aiLate"] == "none",
                  late_state)
            ctx.close()

            cfg = copy.deepcopy(DEFAULT_CONFIG)
            cfg["modules"]["douyinWide"]["hideSideNav"] = False
            cfg["modules"]["douyinWide"]["hideLive"] = False
            cfg["modules"]["douyinWide"]["hideGames"] = False
            ctx, pg = open_page(browser, "www.douyin.com", DOUYIN_HTML, DOUYIN, cfg,
                                path="/jingxuan")
            partial = pg.evaluate("""() => ({
              side: getComputedStyle(document.getElementById('dy-side')).display,
              headerLeft: Math.round(document.getElementById('douyin-header').getBoundingClientRect().left),
              discover: getComputedStyle(document.getElementById('dy-row-discover')).display,
              live: getComputedStyle(document.getElementById('dy-row-live')).display,
              microgame: getComputedStyle(document.getElementById('dy-row-microgame')).display
            })""")
            check("H3 关闭整栏隐藏后：左侧入口独立开关生效，关闭直播 / 小游戏仅对应入口恢复",
                  partial["side"] != "none" and partial["headerLeft"] == 160
                  and partial["discover"] == "none"
                  and partial["live"] != "none" and partial["microgame"] != "none",
                  partial)
            ctx.close()

            cfg = copy.deepcopy(DEFAULT_CONFIG)
            cfg["modules"]["douyinWide"]["enabled"] = False
            ctx, pg = open_page(browser, "www.douyin.com", DOUYIN_HTML, DOUYIN, cfg,
                                path="/jingxuan")
            restore = pg.evaluate("""() => {
              const hidden = ['discover', 'aisearch', 'live', 'vs', 'series', 'microgame'];
              return {
                rows: hidden.map(id => getComputedStyle(
                  document.getElementById('dy-row-' + id)).display),
                side: getComputedStyle(document.getElementById('dy-side')).display,
                aiIcon: getComputedStyle(document.getElementById('dy-ai-icon-tab')).display,
                aiText: getComputedStyle(document.getElementById('dy-ai-text-tab')).display,
                promo: ['diamond', 'client', 'wallpaper'].map(
                  id => getComputedStyle(document.getElementById('dy-top-' + id)).display),
                download: getComputedStyle(
                  document.getElementById('dy-download-promo')).display,
                hasStyle: !!document.getElementById('wb-dy-wide-style')
              };
            }""")
            check("H4 抖音模块关闭：移除样式并恢复全部入口与推广区域",
                  all(d != "none" for d in restore["rows"])
                  and restore["side"] != "none"
                  and restore["aiIcon"] != "none" and restore["aiText"] != "none"
                  and all(d != "none" for d in restore["promo"])
                  and restore["download"] != "none"
                  and not restore["hasStyle"],
                  restore)
            ctx.close()

            ctx, pg = open_page(browser, "www.douyin.com", DOUYIN_HTML, DOUYIN,
                                path="/video/123")
            clean = pg.evaluate("""() => {
              const rect = (id) => {
                const r = document.getElementById(id).getBoundingClientRect();
                return { x: Math.round(r.left), w: Math.round(r.width) };
              };
              const relatedRect = document.getElementById('dy-related').getBoundingClientRect();
              return {
                detail: rect('dy-detail'), left: rect('dy-left-col'), player: rect('dy-player'),
                rightDisplay: getComputedStyle(document.getElementById('dy-right-col')).display,
                relatedVisible: !!(relatedRect.width && relatedRect.height),
                sw: document.documentElement.scrollWidth,
                vw: document.documentElement.clientWidth
              };
            }""")
            check("H5 抖音视频页清爽模式：隐藏右侧栏（作者信息 / 合集 / 推荐），左列与播放器填满版心且无溢出",
                  clean["rightDisplay"] == "none" and not clean["relatedVisible"]
                  and abs(clean["left"]["w"] - 1280) <= 2
                  and abs(clean["player"]["w"] - 1280) <= 2
                  and clean["sw"] <= clean["vw"] + 1, clean)
            ctx.close()

            cfg = copy.deepcopy(DEFAULT_CONFIG)
            cfg["modules"]["douyinWide"]["videoClean"] = False
            cfg["modules"]["douyinWide"]["hidePromo"] = False
            ctx, pg = open_page(browser, "www.douyin.com", DOUYIN_HTML, DOUYIN, cfg,
                                path="/video/123")
            opt_state = pg.evaluate("""() => {
              const rect = (id) => {
                const r = document.getElementById(id).getBoundingClientRect();
                return { x: Math.round(r.left), w: Math.round(r.width) };
              };
              return {
                left: rect('dy-left-col'), right: rect('dy-right-col'),
                rightDisplay: getComputedStyle(document.getElementById('dy-right-col')).display,
                promo: ['diamond', 'client', 'wallpaper'].map(
                  id => getComputedStyle(document.getElementById('dy-top-' + id)).display),
                download: getComputedStyle(
                  document.getElementById('dy-download-promo')).display,
                aiIcon: getComputedStyle(document.getElementById('dy-ai-icon-tab')).display,
                aiText: getComputedStyle(document.getElementById('dy-ai-text-tab')).display,
                works: getComputedStyle(document.getElementById('dy-works-tab')).display,
                marked: document.querySelectorAll('[data-wb-dy-promo]').length
              };
            }""")
            check("H6 抖音视频页清爽 / 推广隐藏关闭后：恢复右侧栏、原列宽与全部推广入口，AI 标签仍隐藏",
                  opt_state["rightDisplay"] != "none"
                  and abs(opt_state["left"]["w"] - 942) <= 2
                  and abs(opt_state["right"]["w"] - 314) <= 2
                  and opt_state["aiIcon"] == "none" and opt_state["aiText"] == "none"
                  and opt_state["works"] != "none"
                  and all(d != "none" for d in opt_state["promo"])
                  and opt_state["download"] != "none"
                  and opt_state["marked"] == 0, opt_state)
            ctx.close()

            ctx, pg = open_page(browser, "live.douyin.com", DOUYIN_HTML, DOUYIN)
            live_hidden = pg.evaluate("""() => ({
              side: getComputedStyle(document.getElementById('dy-side')).display,
              ai: getComputedStyle(document.getElementById('dy-ai-icon-tab')).display
            })""")
            check("H7 抖音专版：douyin.com 子域名同样生效",
                  live_hidden["side"] == "none" and live_hidden["ai"] == "none",
                  live_hidden)
            ctx.close()
        except Exception as e:
            check("H 抖音专版流程", False, str(e))

        # ---------- I: 通用回到顶部脚本 ----------
        try:
            ctx, pg = open_page(browser, "example.com", BT_HTML, BT)
            mods = panel_modules(pg)
            bt_state = pg.evaluate("""() => {
              const host = document.getElementById('wb-customizer-shadow-host-backtotop');
              return {
                host: !!host,
                ball: !!(host && host.shadowRoot.querySelector('#wb-ball')),
                platformHost: !!document.getElementById('wb-customizer-shadow-host')
              };
            }""")
            check("I1 通用回到顶部脚本：独立宿主、仅含 backToTop 区块且无平台宿主",
                  mods == ["backToTop"] and bt_state["host"] and bt_state["ball"]
                  and not bt_state["platformHost"], {"mods": mods, "state": bt_state})
            ctx.close()
        except Exception as e:
            check("I 通用回到顶部脚本流程", False, str(e))

        # ---------- J: 通用回到顶部脚本与平台脚本同页共存 ----------
        try:
            ctx, pg = open_page(browser, "www.zhihu.com", ZH_HTML, ZH, second_script=BT)
            pg.add_script_tag(url="https://www.zhihu.com/us2.js")
            pg.wait_for_function(
                "() => !!document.getElementById('wb-customizer-shadow-host-backtotop')")
            pg.wait_for_timeout(250)
            coexist = pg.evaluate("""() => {
              const platformHost = document.getElementById('wb-customizer-shadow-host');
              const btHost = document.getElementById('wb-customizer-shadow-host-backtotop');
              return {
                platformHost: !!platformHost,
                btHost: !!btHost,
                side: getComputedStyle(document.getElementById('side')).display,
                ball: !!(btHost && btHost.shadowRoot.querySelector('#wb-ball')),
                hosts: document.querySelectorAll('[id^="wb-customizer-shadow-host"]').length
              };
            }""")
            check("J1 通用回到顶部 + 平台脚本：两个独立宿主共存，平台效果与悬浮球同时生效",
                  coexist == {"platformHost": True, "btHost": True, "side": "none",
                              "ball": True, "hosts": 2}, coexist)
            ctx.close()
        except Exception as e:
            check("J 通用脚本与平台脚本共存流程", False, str(e))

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
