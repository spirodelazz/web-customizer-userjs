"""本地夹具验证「雪球精简左侧导航」模块（xueqiuNav）。

为什么用夹具而不是线上页：左侧导航只在登录态下渲染，而 webpool 的 xueqiu
profile 登录态已过期（走到线上是登录弹窗），拿不到这份 DOM。这里按线上导航的
可见结构复刻一份（图标字形 + 入口文字 + 「我的消息」分组 + 顶部同名标签），
足以覆盖模块的全部判定分支：列定位、行定位、同名标签不误伤、重渲染自愈、关闭还原。
"""

import sys

from playwright.sync_api import sync_playwright

US = open(
    r"E:/00-PersonalSpace/Github-Repository/web-customizer-userjs/web-customizer.user.js",
    encoding="utf-8",
).read()

STUB = """
window.__store = {};
window.GM_getValue = function (k, d) { return Object.prototype.hasOwnProperty.call(__store, k) ? __store[k] : d; };
window.GM_setValue = function (k, v) { __store[k] = v; };
window.GM_registerMenuCommand = function () {};
"""

# 登录态个人页：左侧 180px 导航 + 右侧主内容列（主内容列顶部有与导航同名的「自选/基金/私募」标签）
NAV = """<!doctype html><html><head><meta charset="utf-8"><style>
*{box-sizing:border-box} body{margin:0;font:14px/1.5 sans-serif}
.wrap{display:flex;width:1000px;margin:0 auto;align-items:flex-start}
.navcol{flex:0 0 180px;width:180px;padding:8px 0;background:#f2f6ff;height:460px}
.item{display:flex;align-items:center;gap:6px;height:40px;padding:0 10px;color:#333;text-decoration:none}
.ic{font-style:normal;color:#7a8ba6}
.sect{padding:6px 10px 0}
.hdr{display:flex;align-items:center;gap:6px;height:32px}
.sub{display:block;height:28px;line-height:28px;padding-left:26px;color:#666}
.main{flex:1 1 auto;height:900px;background:#fff}
.tabs{display:flex;gap:20px;height:34px;padding:0 10px;background:#fafafa}
.tabs a{color:#333;text-decoration:none}
.feed{height:600px;background:#fff}
</style></head><body>
<div class="wrap">
  <div class="navcol" id="navcol">
    <a class="item" href="/"><i class="ic">&#xe600;</i><span>首页</span></a>
    <a class="item" href="/portfolio"><i class="ic">&#xe601;</i><span>自选</span></a>
    <a class="item" href="/hq"><i class="ic">&#xe602;</i><span>行情</span></a>
    <a class="item" href="/fund"><i class="ic">&#xe603;</i><span>基金</span></a>
    <a class="item" href="/private"><i class="ic">&#xe604;</i><span>私募</span></a>
    <a class="item" href="/asset"><i class="ic">&#xe605;</i><span>我的资产</span><em>1,234.56</em></a>
    <a class="item" href="/creator"><i class="ic">&#xe606;</i><span>创作者中心</span></a>
    <div class="sect">
      <div class="hdr"><i class="ic">&#xe607;</i><span>我的消息</span><em>3</em></div>
      <a class="sub" href="/msg/reply">回复</a>
      <a class="sub" href="/msg/at">@我</a>
      <a class="sub" href="/msg/like">赞</a>
      <a class="sub" href="/msg/fans">我的粉丝</a>
    </div>
  </div>
  <div class="main">
    <div class="tabs">
      <a href="/">关注</a><a href="/hot">热门</a><a href="/portfolio">自选</a>
      <a href="/fund">基金</a><a href="/private">私募</a>
    </div>
    <div class="feed">feed</div>
  </div>
</div>
<script src="/us.js"></script></body></html>"""

# 匿名首页：没有个人导航（不应隐藏任何东西，也不得报错）
ANON = """<!doctype html><html><head><meta charset="utf-8"><style>
*{box-sizing:border-box} body{margin:0;font:14px/1.5 sans-serif}
.wrap{display:flex;width:960px;margin:0 auto}
.main{flex:1 1 auto;height:1200px;background:#fff}
.tabs{display:flex;gap:20px;height:34px}
.tabs a{color:#333;text-decoration:none}
.side{flex:0 0 300px;height:900px;background:#eee}
</style></head><body>
<div class="wrap">
  <div class="main">
    <div class="tabs"><a href="/">热门</a><a href="/fund">基金</a><a href="/private">私募</a></div>
    <div style="height:600px">feed</div>
  </div>
  <div class="side">side</div>
</div>
<script src="/us.js"></script></body></html>"""

HIDE = ["行情", "基金", "私募", "我的资产", "创作者中心"]
KEEP = ["首页", "自选", "我的消息", "回复"]

results = []


def check(name, ok, detail=""):
    results.append((name, ok, detail))
    print(("PASS " if ok else "FAIL ") + name + ("  -> " + str(detail) if detail else ""))


def vis(pg, label, root="#navcol"):
    """导航列内文字等于 label 的元素是否可见（顶部标签栏有同名项，不能全页找）"""
    return pg.evaluate(
        """([label, root]) => {
      const scope = document.querySelector(root) || document;
      const els = [...scope.querySelectorAll('a,span,div,em')]
        .filter((el) => (el.textContent || '').trim() === label);
      if (!els.length) return null;
      return els.some((el) => {
        const r = el.getBoundingClientRect();
        return r.width > 0 && r.height > 0 && getComputedStyle(el).display !== 'none';
      });
    }""",
        [label, root],
    )


with sync_playwright() as p:
    browser = p.chromium.launch()
    errors = []

    def new_page(html, url, width=1400):
        ctx = browser.new_context(viewport={"width": width, "height": 900})
        ctx.add_init_script(STUB)

        def handle(route):
            u = route.request.url
            if u.endswith("/us.js"):
                route.fulfill(status=200, content_type="application/javascript", body=US)
            elif u.rstrip("/") == url.rstrip("/"):
                route.fulfill(status=200, content_type="text/html", body=html)
            else:
                route.fulfill(status=404, body="")

        ctx.route("**/*", handle)
        pg = ctx.new_page()
        pg.on("pageerror", lambda e: errors.append(str(e)))
        pg.goto(url, wait_until="load")
        return ctx, pg

    # ---- A: 登录态个人页，五个入口隐藏、其余保留 ----
    ctx, pg = new_page(NAV, "https://xueqiu.com/")
    pg.wait_for_timeout(2000)
    state = {lb: vis(pg, lb) for lb in HIDE + KEEP}
    check("A1 行情被隐藏", state["行情"] is False, state["行情"])
    check("A2 基金被隐藏", state["基金"] is False, state["基金"])
    check("A3 私募被隐藏", state["私募"] is False, state["私募"])
    check("A4 我的资产被隐藏（带动金额）", state["我的资产"] is False, state["我的资产"])
    check("A5 创作者中心被隐藏", state["创作者中心"] is False, state["创作者中心"])
    check("A6 首页仍可见", state["首页"] is True, state["首页"])
    check("A7 自选仍可见", state["自选"] is True, state["自选"])
    check("A8 我的消息分组仍可见", state["我的消息"] is True, state["我的消息"])

    # ---- B: 主内容列顶部的同名标签（自选/基金/私募）不能被误伤 ----
    tabs = pg.evaluate(
        """() => [...document.querySelectorAll('.tabs a')].map((a) => ({
      t: a.textContent.trim(), d: getComputedStyle(a).display,
      w: Math.round(a.getBoundingClientRect().width)
    }))"""
    )
    check("B1 顶部标签栏全部可见", all(t["d"] != "none" and t["w"] > 0 for t in tabs), tabs)
    check("B2 顶部标签栏有同名项（夹具有效性）", sum(1 for t in tabs if t["t"] in HIDE) >= 2, tabs)

    # ---- C: 导航列宽度未被压扁，只摘入口 ----
    geo = pg.evaluate(
        """() => {
      const n = document.getElementById('navcol');
      const r = n.getBoundingClientRect();
      return { w: Math.round(r.width), h: Math.round(r.height),
               mark: document.querySelectorAll('#navcol [data-wb-xqnav]').length,
               style: !!document.getElementById('wb-xq-nav-style') };
    }"""
    )
    check("C1 导航列宽度不变", geo["w"] == 180, geo)
    check("C2 列内共标记 5 行", geo["mark"] == 5, geo["mark"])
    check("C3 样式表已注入", geo["style"] is True, geo["style"])

    # ---- D: 关闭模块必须还原 ----
    pg.evaluate(
        """() => {
      const host = document.getElementById('wb-customizer-shadow-host');
      const ball = host.shadowRoot.getElementById('wb-ball');
      ball.dispatchEvent(new MouseEvent('contextmenu', {bubbles: true, cancelable: true}));
      const cb = host.shadowRoot.querySelector('input[data-mod-enable="xueqiuNav"]');
      cb.checked = false;
      cb.dispatchEvent(new Event('change', {bubbles: true}));
      host.shadowRoot.querySelector('button[data-act="save"]').click();
    }"""
    )
    pg.wait_for_timeout(800)
    off = pg.evaluate(
        """() => ({
      marks: document.querySelectorAll('[data-wb-xqnav]').length,
      style: !!document.getElementById('wb-xq-nav-style')
    })"""
    )
    check("D1 关闭后标记清空", off["marks"] == 0, off["marks"])
    check("D2 关闭后样式表移除", off["style"] is False, off["style"])
    check("D3 关闭后入口恢复可见", vis(pg, "行情") is True, vis(pg, "行情"))

    # ---- E: 重新启用再次生效 ----
    pg.evaluate(
        """() => {
      const host = document.getElementById('wb-customizer-shadow-host');
      const cb = host.shadowRoot.querySelector('input[data-mod-enable="xueqiuNav"]');
      cb.checked = true;
      cb.dispatchEvent(new Event('change', {bubbles: true}));
      host.shadowRoot.querySelector('button[data-act="save"]').click();
    }"""
    )
    pg.wait_for_timeout(1000)
    check("E1 重新启用后入口再次隐藏", vis(pg, "行情") is False, vis(pg, "行情"))

    # ---- F: 导航重渲染（换掉整列 DOM）后自动补标 ----
    pg.evaluate(
        """() => {
      const col = document.getElementById('navcol');
      col.innerHTML = col.innerHTML;   // 节点全部换成新元素，旧标记随旧节点消失
    }"""
    )
    pg.wait_for_timeout(1500)
    f = pg.evaluate(
        """() => ({
      marks: document.querySelectorAll('#navcol [data-wb-xqnav]').length,
      fund: getComputedStyle([...document.querySelectorAll('#navcol a')]
        .find((a) => (a.textContent || '').includes('基金'))).display
    })"""
    )
    check("F1 重渲染后重新标记 5 行", f["marks"] == 5, f["marks"])
    check("F2 重渲染后基金仍隐藏", f["fund"] == "none", f["fund"])

    # ---- G: 宽度受限的窄窗口下仍生效（导航仍是窄列）----
    ctx.close()
    ctx, pg = new_page(NAV, "https://xueqiu.com/", width=900)
    pg.wait_for_timeout(1500)
    check("G1 窄窗口下基金被隐藏", vis(pg, "基金") is False, vis(pg, "基金"))
    ctx.close()

    # ---- H: 匿名首页没有个人导航，不得隐藏任何东西 ----
    ctx, pg = new_page(ANON, "https://xueqiu.com/")
    pg.wait_for_timeout(1500)
    h = pg.evaluate(
        """() => ({
      marks: document.querySelectorAll('[data-wb-xqnav]').length,
      tabs: [...document.querySelectorAll('.tabs a')].map((a) => getComputedStyle(a).display)
    })"""
    )
    check("H1 无个人导航时不打标", h["marks"] == 0, h["marks"])
    check("H2 匿名页标签栏未被隐藏", all(d != "none" for d in h["tabs"]), h["tabs"])
    ctx.close()

    check("I1 全程无未捕获异常", len(errors) == 0, errors[:3])
    browser.close()

fails = [r for r in results if not r[1]]
print("\n%d/%d passed" % (len(results) - len(fails), len(results)))
sys.exit(1 if fails else 0)
