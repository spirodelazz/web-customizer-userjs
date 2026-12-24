"""雪球专项浏览器冒烟回归（`npm run test:browser`）。

覆盖：
  A. 版心宽度在登录版首页 / 匿名首页 / 帖子详情 / 用户主页 / 个股页都生效；
  B. 按页面类型覆盖宽度（postWidth / profileWidth）；
  C. 左侧导航入口独立开关，以及锚点文案变化时按已知入口兜底定位；
  D. 防跳顶：普通点击不抑制还原、回顶控件抑制、非零落点部分回退、滚轮取消还原；
  E. 阅读字号 / 行高设置。
使用本地夹具，不依赖线上页面。
"""
import copy
import json
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from _harness import DEFAULT_CONFIG, GM_STUBS, launch, make_checker, summary

ROOT = Path(__file__).resolve().parent.parent.parent
US_XQ = (ROOT / "web-customizer-xueqiu.user.js").read_text(encoding="utf-8")


def page_html(style, body):
    return (
        "<!doctype html><html><head><meta charset=\"utf-8\"><style>"
        "*{box-sizing:border-box}html,body{margin:0}" + style +
        "</style></head><body>" + body + "</body></html>"
    )


LOGIN_HOME_HTML = page_html(
    """
.stage{display:flex;justify-content:center}
.user__container{width:1150px;margin:0;margin-right:-150px;position:relative}
.user__col--lf{float:left;position:fixed;width:180px;height:800px;margin-top:18px;background:#eef}
.user__col--middle{margin-left:180px;min-height:1000px;float:left;width:680px;background:#fff}
.home__col--rt{float:right;width:280px;height:900px;background:#fee}
""",
    """
<div class="stage"><div class="user__container">
  <div class="user__col--lf">nav</div>
  <div class="user__col--middle" id="mid"><div>feed</div></div>
  <div class="home__col--rt" id="rt">right</div>
</div></div>
""",
)

ANON_HOME_HTML = page_html(
    """
.AnonymousHome_container_x{display:flex;gap:20px;padding:20px;align-items:flex-start;max-width:1600px;margin:0 auto}
.AnonymousHome_home__col--lf_x{flex:1 1 auto;min-width:0;height:1200px;background:#fafafa}
.AnonymousHome_home__col--rt_x{flex:0 0 300px;width:300px;height:900px;background:#eee}
""",
    """
<div class="AnonymousHome_container_x">
  <div class="AnonymousHome_home__col--lf_x" id="feed">feed</div>
  <div class="AnonymousHome_home__col--rt_x" id="rt">side</div>
</div>
""",
)

POST_HTML = page_html(
    """
.article__page{width:1150px;margin:0 auto}
.article_out_container{display:flex;width:1060px;margin:0 auto;align-items:flex-start;gap:20px}
.article__main{flex:1 1 auto;min-width:0;height:1200px;background:#fff}
.article__bd{font-size:15px;line-height:1.5}
.home__col--rt{flex:0 0 280px;width:280px;height:900px;background:#f7f7f7}
""",
    """
<div class="article__page"><div class="article_out_container">
  <div class="article__main" id="post">
    <div class="article__bd" id="reader">帖子正文</div>
  </div>
  <div class="home__col--rt" id="rt">side</div>
</div></div>
""",
)

PROFILE_HTML = page_html(
    """
.container{width:960px;margin:0 auto}
.container::after{content:"";display:table;clear:both}
.profiles__main{float:left;width:680px;min-height:1200px;background:#fff}
.profiles__side{float:right;width:280px;min-height:400px;background:#f7f7f7}
""",
    """
<div class="container profiles__main__container">
  <div class="profiles__main" id="pm"><div class="feed">posts</div></div>
  <div class="profiles__side" id="rt">side</div>
</div>
""",
)

STOCK_HTML = page_html(
    """
.container-lg{width:1150px;margin:0 auto}
.container-lg::after{content:"";display:table;clear:both}
.nav{float:left;width:190px;height:2000px;background:#eee}
.stock__main{float:left;width:640px;height:2000px;background:#fff}
.stock__side{float:right;width:280px;height:1228px;background:#f7f7f7}
""",
    """
<div class="container-lg clearfix">
  <div class="nav">left nav</div>
  <div class="stock__main" id="sm">stock main</div>
  <div class="stock__side" id="rt">stock side</div>
</div>
""",
)

NAV_HTML = page_html(
    """
.navcol{width:180px;height:500px;background:#f7f7f7}
.nav-row{height:40px}
""",
    """
<div class="navcol">
  <div class="nav-row" id="row-market"><i>\ue600</i><span>行情</span></div>
  <div class="nav-row" id="row-fund"><span>基金</span></div>
  <div class="nav-row" id="row-private"><span>私募</span></div>
  <div class="nav-row" id="row-assets"><span>我的资产</span></div>
  <div class="nav-row" id="row-creator"><span>创作者中心</span></div>
  <div class="nav-row" id="row-msg"><span>我的消息</span></div>
</div>
""",
)

# 锚点「我的消息 / 我的资产 / 创作者中心」被站点改名后的兜底夹具
NAV_FALLBACK_HTML = page_html(
    """
.navcol{width:180px;height:500px;background:#f7f7f7}
.nav-row{height:40px}
""",
    """
<div class="navcol">
  <div class="nav-row" id="row-home"><span>首页</span></div>
  <div class="nav-row" id="row-watch"><span>自选</span></div>
  <div class="nav-row" id="row-market"><span>行情</span></div>
  <div class="nav-row" id="row-fund"><span>基金</span></div>
  <div class="nav-row" id="row-private"><span>私募</span></div>
</div>
""",
)

GUARD_HTML = page_html(
    """
html,body{min-height:5000px}
#spacer{height:5000px;background:linear-gradient(#fff,#ddd)}
""",
    """
<div id="spacer"></div>
<button id="toTop" style="position:fixed;top:10px;left:10px">回到顶部</button>
""",
)

RECT_JS = """(id) => {
  const e = document.getElementById(id);
  if (!e) return null;
  const r = e.getBoundingClientRect();
  const cs = getComputedStyle(e);
  return { x: Math.round(r.left), w: Math.round(r.width),
           mw: cs.maxWidth, ml: cs.marginLeft, display: cs.display };
}"""


def open_case(browser, path, html, width=1400, height=900, overrides=None):
    cfg = copy.deepcopy(DEFAULT_CONFIG)
    if overrides:
        cfg["modules"]["xueqiuWide"].update(overrides)
    ctx = browser.new_context(viewport={"width": width, "height": height})
    ctx.add_init_script(GM_STUBS)
    ctx.add_init_script(
        "window.__store = window.__store || {};"
        "window.__store['wb_web_customizer_config_v2'] = %s;"
        % json.dumps(cfg, ensure_ascii=False)
    )
    ctx.route(
        "https://xueqiu.com/**",
        lambda route: route.fulfill(
            status=200, content_type="text/html; charset=utf-8", body=html
        ),
    )
    pg = ctx.new_page()
    errors = []
    pg.on("pageerror", lambda e: errors.append(str(e)[:200]))
    pg.goto("https://xueqiu.com" + path, wait_until="load")
    pg.add_script_tag(content=US_XQ)
    pg.wait_for_timeout(450)
    return ctx, pg, errors


results, check = make_checker()

with sync_playwright() as pw:
    browser = launch(pw)
    try:
        # ---------- A/B: 各页面版心宽度 + 按页覆盖 ----------
        ctx, pg, errs = open_case(browser, "/", LOGIN_HOME_HTML, width=1428,
                                  overrides={"maxWidth": 600})
        st = pg.evaluate(RECT_JS, "mid")
        rt = pg.evaluate(RECT_JS, "rt")
        check("A1 登录版首页：maxWidth 限宽生效且保留 180px 左导航边距",
              st["w"] == 600 and st["mw"] == "600px" and st["ml"] == "180px"
              and rt["display"] == "none" and not errs,
              {"mid": st, "rt": rt, "errors": errs[:2]})
        ctx.close()

        ctx, pg, errs = open_case(browser, "/", ANON_HOME_HTML, width=1600,
                                  overrides={"maxWidth": 600})
        st = pg.evaluate(RECT_JS, "feed")
        rt = pg.evaluate(RECT_JS, "rt")
        check("A2 匿名首页：流体主栏被限到 600px 并居中",
              st["w"] == 600 and abs(st["x"] - 500) <= 2
              and rt["display"] == "none" and not errs,
              {"feed": st, "rt": rt, "errors": errs[:2]})
        ctx.close()

        ctx, pg, errs = open_case(browser, "/5124430882/414827075", POST_HTML,
                                  width=1400, overrides={"maxWidth": 600})
        st = pg.evaluate(RECT_JS, "post")
        rt = pg.evaluate(RECT_JS, "rt")
        check("A3 帖子详情页：文章主栏被限到 600px 并居中",
              st["w"] == 600 and abs(st["x"] - 400) <= 2
              and rt["display"] == "none" and not errs,
              {"post": st, "rt": rt, "errors": errs[:2]})
        ctx.close()

        ctx, pg, errs = open_case(browser, "/5124430882/414827075", POST_HTML,
                                  width=1400,
                                  overrides={"maxWidth": 600, "postWidth": 800})
        st = pg.evaluate(RECT_JS, "post")
        check("B1 帖子详情页 postWidth=800 覆盖全局 600",
              st["w"] == 800 and st["mw"] == "800px", st)
        ctx.close()

        ctx, pg, errs = open_case(browser, "/u/9089343523", PROFILE_HTML,
                                  width=1400, overrides={"maxWidth": 600})
        st = pg.evaluate(RECT_JS, "pm")
        check("A4 用户主页：主栏被限到 600px 并居中",
              st["w"] == 600 and abs(st["x"] - 400) <= 2, st)
        ctx.close()

        ctx, pg, errs = open_case(browser, "/u/9089343523", PROFILE_HTML,
                                  width=1400,
                                  overrides={"maxWidth": 600, "profileWidth": 700})
        st = pg.evaluate(RECT_JS, "pm")
        check("B2 用户主页 profileWidth=700 覆盖全局 600",
              st["w"] == 700 and st["mw"] == "700px", st)
        ctx.close()

        ctx, pg, errs = open_case(browser, "/S/SH600519", STOCK_HTML,
                                  width=1400, overrides={"maxWidth": 600})
        st = pg.evaluate(RECT_JS, "sm")
        rt = pg.evaluate(RECT_JS, "rt")
        check("A5 个股页：主栏限宽 600px 且侧栏隐藏",
              st["w"] == 600 and st["mw"] == "600px"
              and rt["display"] == "none" and not errs,
              {"stock": st, "rt": rt, "errors": errs[:2]})
        ctx.close()

        # ---------- C: 导航分项开关 + 锚点兜底 ----------
        ctx, pg, errs = open_case(browser, "/", NAV_HTML,
                                  overrides={"hideNavMarket": False,
                                             "hideNavAssets": False})
        nav = pg.evaluate("""() => {
          const d = (id) => getComputedStyle(document.getElementById(id)).display;
          return {
            market: d('row-market'), assets: d('row-assets'), msg: d('row-msg'),
            fund: d('row-fund'), priv: d('row-private'), creator: d('row-creator')
          };
        }""")
        check("C1 导航分项开关：关闭的入口保留显示，其余入口仍隐藏",
              nav["market"] != "none" and nav["assets"] != "none"
              and nav["msg"] != "none" and nav["fund"] == "none"
              and nav["priv"] == "none" and nav["creator"] == "none"
              and not errs,
              {"nav": nav, "errors": errs[:2]})
        ctx.close()

        ctx, pg, errs = open_case(browser, "/", NAV_FALLBACK_HTML)
        nav = pg.evaluate("""() => {
          const d = (id) => getComputedStyle(document.getElementById(id)).display;
          return { home: d('row-home'), watch: d('row-watch'),
                   market: d('row-market'), fund: d('row-fund'), priv: d('row-private') };
        }""")
        check("C2 锚点文案缺失时按已知入口兜底定位导航列并隐藏",
              nav["home"] != "none" and nav["watch"] != "none"
              and nav["market"] == "none" and nav["fund"] == "none"
              and nav["priv"] == "none" and not errs,
              {"nav": nav, "errors": errs[:2]})
        ctx.close()

        # ---------- E: 阅读字号 / 行高 ----------
        ctx, pg, errs = open_case(browser, "/5124430882/414827075", POST_HTML,
                                  overrides={"readerFontSize": 18,
                                             "readerLineHeight": 1.8})
        rd = pg.evaluate("""() => {
          const cs = getComputedStyle(document.getElementById('reader'));
          return { fs: cs.fontSize, lh: cs.lineHeight };
        }""")
        check("E1 阅读字号 / 行高设置作用到帖子正文",
              rd["fs"] == "18px" and abs(float(rd["lh"].replace("px", "")) - 32.4) <= 0.3
              and not errs,
              {"reader": rd, "errors": errs[:2]})
        ctx.close()

        # ---------- D: 防跳顶行为 ----------
        try:
            ctx, pg, errs = open_case(browser, "/u/123", GUARD_HTML,
                                      width=1200, height=900)
            pg.wait_for_timeout(900)

            # D1 普通点击（非回顶控件）不再抑制还原
            pg.evaluate("""() => {
              window.scrollTo(0, 1500);
              window.dispatchEvent(new Event('scroll'));
            }""")
            pg.wait_for_timeout(60)
            pg.evaluate("""() => {
              document.body.click();
              document.documentElement.style.minHeight = '200px';
              document.body.style.minHeight = '200px';
              document.getElementById('spacer').style.height = '200px';
              window.scrollTo(0, 0);
              window.dispatchEvent(new Event('scroll'));
            }""")
            pg.wait_for_timeout(60)
            pg.evaluate("""() => {
              document.documentElement.style.minHeight = '5000px';
              document.body.style.minHeight = '5000px';
              document.getElementById('spacer').style.height = '5000px';
            }""")
            pg.wait_for_timeout(420)
            y1 = pg.evaluate("Math.round(window.pageYOffset)")
            check("D1 普通点击后发生塌陷跳顶仍会还原", y1 >= 1400, {"y": y1})

            # 恢复页面，等待 guardBusy 结算
            pg.evaluate("""() => {
              document.documentElement.style.minHeight = '5000px';
              document.body.style.minHeight = '5000px';
              document.getElementById('spacer').style.height = '5000px';
              window.scrollTo(0, 1500);
              window.dispatchEvent(new Event('scroll'));
            }""")
            pg.wait_for_timeout(500)

            # D2 点明确的「回到顶部」控件后静默，不还原
            pg.evaluate("""() => {
              document.getElementById('toTop').click();
              document.documentElement.style.minHeight = '200px';
              document.body.style.minHeight = '200px';
              document.getElementById('spacer').style.height = '200px';
              window.scrollTo(0, 0);
              window.dispatchEvent(new Event('scroll'));
            }""")
            pg.wait_for_timeout(420)
            y2 = pg.evaluate("Math.round(window.pageYOffset)")
            check("D2 明确点击回顶控件后不抢回滚动位置", y2 < 60, {"y": y2})

            # 越过 quietMs（800ms），避免 D2 的回顶点击影响 D3
            pg.wait_for_timeout(900)

            # D3 非零落点的部分回退：高度暂时塌陷后恢复，应补回原位
            pg.evaluate("""() => {
              document.documentElement.style.minHeight = '6000px';
              document.body.style.minHeight = '6000px';
              document.getElementById('spacer').style.height = '6000px';
              window.scrollTo(0, 5000);
              window.dispatchEvent(new Event('scroll'));
            }""")
            pg.wait_for_timeout(80)
            pg.evaluate("""() => {
              document.documentElement.style.minHeight = '3000px';
              document.body.style.minHeight = '3000px';
              document.getElementById('spacer').style.height = '3000px';
              window.dispatchEvent(new Event('scroll'));
            }""")
            pg.wait_for_timeout(60)
            y_clamped = pg.evaluate("Math.round(window.pageYOffset)")
            pg.evaluate("""() => {
              document.documentElement.style.minHeight = '6000px';
              document.body.style.minHeight = '6000px';
              document.getElementById('spacer').style.height = '6000px';
            }""")
            pg.wait_for_timeout(450)
            y3 = pg.evaluate("Math.round(window.pageYOffset)")
            check("D3 非零落点的部分回退在内容恢复后补回原位",
                  y_clamped > 60 and y3 >= 4800,
                  {"clamped": y_clamped, "restored": y3})

            # D4 还原重试期间用户滚轮操作会取消还原
            pg.evaluate("""() => {
              window.scrollTo(0, 1500);
              window.dispatchEvent(new Event('scroll'));
            }""")
            pg.wait_for_timeout(500)
            pg.evaluate("""() => {
              document.documentElement.style.minHeight = '200px';
              document.body.style.minHeight = '200px';
              document.getElementById('spacer').style.height = '200px';
              window.scrollTo(0, 0);
              window.dispatchEvent(new Event('scroll'));
              document.dispatchEvent(new WheelEvent('wheel', { bubbles: true }));
            }""")
            pg.wait_for_timeout(80)
            pg.evaluate("""() => {
              document.documentElement.style.minHeight = '5000px';
              document.body.style.minHeight = '5000px';
              document.getElementById('spacer').style.height = '5000px';
            }""")
            pg.wait_for_timeout(450)
            y4 = pg.evaluate("Math.round(window.pageYOffset)")
            check("D4 还原重试期间用户滚轮操作会取消还原",
                  y4 < 100 and not errs, {"y": y4, "errors": errs[:2]})
            ctx.close()
        except Exception as e:  # noqa: BLE001
            check("D 防跳顶行为", False, repr(e))
    finally:
        browser.close()

sys.exit(summary(results))
