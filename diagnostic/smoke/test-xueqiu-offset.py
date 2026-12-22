"""雪球登录版首页容器居中冒烟回归（`npm run test:browser`）。

站点 `.user__container` 宽 1150px 且带 `margin-right:-150px`：外层按「占用 1000px」
居中，实际内容整体右偏 75px。夹具复现该布局，验证 `xueqiuWide` 启用后作用域容器
左右 margin 归零居中、右侧栏隐藏、中间栏拉宽且页面无水平溢出。
"""
import copy
import json
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from _harness import DEFAULT_CONFIG, GM_STUBS, US_PATH, launch, make_checker, summary

US_XQ = (Path(US_PATH).parent / "web-customizer-xueqiu.user.js").read_text(encoding="utf-8")

HTML = """<!doctype html><html><head><meta charset="utf-8"><style>
*{box-sizing:border-box}
html,body{margin:0;font:14px/1.5 sans-serif;background:#f5f5f5}
.stage{display:flex;justify-content:center;align-items:flex-start}
.user__container{width:1150px;margin:0;margin-right:-150px;position:relative}
.user__col--lf{float:left;position:fixed;width:180px;height:800px;margin-top:18px;padding:0 14px;background:#eef}
.user__col--middle{margin-left:180px;min-height:1000px;float:left;width:680px;padding:20px;background:#fff}
.home__col--rt{float:right;width:280px;height:900px;background:#fee}
</style></head><body>
<div class="stage"><div class="user__container">
  <div class="user__col--lf">nav</div>
  <div class="user__col--middle" id="mid"><div>feed</div></div>
  <div class="home__col--rt" id="rt">right</div>
</div></div>
</body></html>"""

HTML_WRAP = """<!doctype html><html><head><meta charset="utf-8"><style>
*{box-sizing:border-box}
html,body{margin:0;font:14px/1.5 sans-serif;background:#f5f5f5}
.stage{display:flex;justify-content:center;align-items:flex-start}
.user__container{width:1150px;margin:0;margin-right:-150px;position:relative}
.shell-inner{position:relative}
.user__col--lf{float:left;position:fixed;width:180px;height:800px;margin-top:18px;padding:0 14px;background:#eef}
.user__col--middle{margin-left:180px;min-height:1000px;float:left;width:680px;padding:20px;background:#fff}
.home__col--rt{float:right;width:280px;height:900px;background:#fee}
</style></head><body>
<div class="stage"><div class="user__container"><div class="shell-inner">
  <div class="user__col--lf">nav</div>
  <div class="user__col--middle" id="mid"><div>feed</div></div>
  <div class="home__col--rt" id="rt">right</div>
</div></div></div>
</body></html>"""

PROBE = """() => {
  const g = (id) => {
    const e = document.getElementById(id);
    const r = e.getBoundingClientRect();
    return {x: Math.round(r.left), w: Math.round(r.width), disp: getComputedStyle(e).display};
  };
  const c = document.querySelector('.user__container').getBoundingClientRect();
  return {
    iw: innerWidth, sw: document.documentElement.scrollWidth,
    container: {x: Math.round(c.left), w: Math.round(c.width)},
    mid: g('mid'), rt: g('rt'),
    scope: document.querySelectorAll('[data-wb-xq-scope]').length,
    homeShell: document.querySelectorAll('[data-wb-xq-home]').length,
  };
}"""

results, check = make_checker()

with sync_playwright() as pw:
    browser = launch(pw)
    try:
        ctx = browser.new_context(viewport={"width": 1428, "height": 900})
        ctx.add_init_script(GM_STUBS)
        ctx.add_init_script(
            "window.__store = window.__store || {};"
            "window.__store['wb_web_customizer_config_v2'] = %s;"
            % json.dumps(copy.deepcopy(DEFAULT_CONFIG), ensure_ascii=False)
        )
        ctx.route(
            "https://xueqiu.com/**",
            lambda route: route.fulfill(
                status=200, content_type="text/html; charset=utf-8", body=HTML
            ),
        )
        pg = ctx.new_page()
        pg.goto("https://xueqiu.com/", wait_until="load")
        before = pg.evaluate(PROBE)
        check(
            "A1 复现：站点负右外边距使 1150 容器右偏（x=214）",
            before["container"] == {"x": 214, "w": 1150},
            before["container"],
        )
        pg.add_script_tag(content=US_XQ)
        pg.wait_for_timeout(2200)
        after = pg.evaluate(PROBE)
        check(
            "B1 作用域容器左右 auto 居中（x=139）",
            after["container"] == {"x": 139, "w": 1150},
            after["container"],
        )
        check(
            "B2 中间栏拉宽并随容器居中",
            after["mid"] == {"x": 319, "w": 970, "disp": "block"},
            after["mid"],
        )
        check("B3 右侧栏隐藏", after["rt"]["disp"] == "none", after["rt"])
        check("B4 页面无水平溢出", after["sw"] == 1428, after["sw"])
        ctx.close()

        # 列与 user__container 之间夹一层包装：作用域仍须挂到 user__container
        ctx = browser.new_context(viewport={"width": 1428, "height": 900})
        ctx.add_init_script(GM_STUBS)
        ctx.add_init_script(
            "window.__store = window.__store || {};"
            "window.__store['wb_web_customizer_config_v2'] = %s;"
            % json.dumps(copy.deepcopy(DEFAULT_CONFIG), ensure_ascii=False)
        )
        ctx.route(
            "https://xueqiu.com/**",
            lambda route: route.fulfill(
                status=200, content_type="text/html; charset=utf-8", body=HTML_WRAP
            ),
        )
        pg = ctx.new_page()
        pg.goto("https://xueqiu.com/", wait_until="load")
        pg.add_script_tag(content=US_XQ)
        pg.wait_for_timeout(2200)
        st = pg.evaluate(PROBE)
        check(
            "C1 中间夹包装层时作用域仍挂到 user__container 并真正居中",
            st["container"] == {"x": 139, "w": 1150}
            and st["mid"] == {"x": 319, "w": 970, "disp": "block"}
            and st["homeShell"] == 1 and st["sw"] == 1428,
            st,
        )
        ctx.close()
    finally:
        browser.close()

sys.exit(summary(results))
