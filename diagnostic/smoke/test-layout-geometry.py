"""共享几何识别冒烟回归（`npm run test:browser`）。

覆盖雪球 / 知乎两个布局改写模块在「布局类名随机化」时的共享几何兜底
（src/core/layout-geometry.js）：扫描配对、打标隐藏、复检撤销，以及
弹窗不误伤、skipPair 豁免、模块关闭还原。使用无头浏览器 + 本地夹具，
不依赖线上页面；CI 的 Browser smoke tests job 与本地 npm run test:browser 均会运行（需要 Python + playwright + 本机 Chrome/Edge）。
"""
import copy
import json
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from _harness import DEFAULT_CONFIG, GM_STUBS, US_PATH, launch

with open(US_PATH, encoding="utf-8") as f:
    US = f.read()

ZH_HTML = """<!doctype html><html><head><meta charset="utf-8"><style>
html,body{margin:0;font:14px/1.5 sans-serif}
.css-layout{display:flex;align-items:flex-start}
.css-main{width:900px;min-height:700px;background:#fff}
.css-side{width:300px;min-height:600px;background:#eee}
.List-item{background:#fff;margin-bottom:12px;padding:16px 18px;border-radius:0}
aside{position:fixed;left:0;top:60px;width:72px;height:400px}
</style></head><body>
<aside><div><nav><a href="/creator" id="create">创作</a></nav></div></aside>
<div class="CornerButtons--kanshan" id="kanshan">看山</div>
<div class="css-layout">
  <div class="css-main">
    <div class="List-item" id="card1"><div class="ContentItem AnswerItem"><div class="RichContent"><div class="RichContent-inner"><p>回答内容</p></div></div></div></div>
  </div>
  <div class="css-side">侧栏</div>
</div>
</body></html>"""

ZH_DIALOG_HTML = """<!doctype html><html><head><meta charset="utf-8"><style>
html,body{margin:0;font:14px/1.5 sans-serif}
.css-layout{display:flex;align-items:flex-start}
.css-main{width:900px;min-height:700px;background:#fff}
.css-side{width:300px;min-height:600px;background:#eee}
.List-item{background:#fff;margin-bottom:12px;padding:16px 18px;border-radius:0}
#dlg{position:fixed;right:0;top:0;width:1200px;height:600px;background:#fff;z-index:10}
.dlg-row{display:flex;align-items:flex-start;width:1200px}
.dlg-main{width:850px;height:500px;background:#fafafa}
.dlg-side{width:300px;height:500px;background:#f0f0f0}
aside{position:fixed;left:0;top:60px;width:72px;height:400px}
</style></head><body>
<aside><div><nav><a href="/creator" id="create">创作</a></nav></div></aside>
<div class="CornerButtons--kanshan" id="kanshan">看山</div>
<div class="css-layout">
  <div class="css-main">
    <div class="List-item" id="card1"><div class="ContentItem AnswerItem"><div class="RichContent"><div class="RichContent-inner"><p>回答内容</p></div></div></div></div>
  </div>
  <div class="css-side">侧栏</div>
</div>
<div role="dialog" aria-modal="true" class="Modal-wrapper" id="dlg">
  <div class="dlg-row">
    <div class="dlg-main">弹窗主区</div>
    <div class="dlg-side">弹窗侧区</div>
  </div>
</div>
</body></html>"""

ZH_NEW_HTML = """<!doctype html><html><head><meta charset="utf-8"><style>
html,body{margin:0;font:14px/1.5 sans-serif}
.QuestionPage{width:1000px;margin:0 auto}
.QuestionPage > div{display:flex;align-items:flex-start;width:1000px}
.ListShortcut{width:694px}
.Question-mainColumn{width:694px;min-height:600px;background:#fff}
.Question-sideColumn{width:300px;min-height:600px;background:#eee}
.QuestionHeader-content{width:694px;margin:0 auto}
.QuestionAnswer-content{width:694px}
.Question-mainColumn .Card{width:694px;background:#fff;border-radius:0;border:0 solid transparent}
.RichContent{width:600px}
aside{position:fixed;left:0;top:60px;width:72px;height:400px}
</style></head><body>
<aside><div><nav><a href="/creator" id="create">创作</a></nav></div></aside>
<div class="CornerButtons--kanshan" id="kanshan">看山</div>
<div class="QuestionPage">
  <div>
    <div class="ListShortcut">
      <div class="Question-mainColumn">
        <div class="QuestionHeader"><div class="QuestionHeader-content" id="qheader">问题头部</div></div>
        <div class="QuestionAnswer-content" id="qanswers">
          <div class="List" id="qlist">
            <div class="Card" id="qcard">
              <div class="ContentItem AnswerItem"><div class="RichContent"><div class="RichContent-inner"><p>回答内容</p></div></div></div>
            </div>
          </div>
        </div>
      </div>
    </div>
    <div class="Question-sideColumn" id="qside">侧栏</div>
  </div>
</div>
</body></html>"""

XQ_HTML = """<!doctype html><html><head><meta charset="utf-8"><style>
html,body{margin:0;font:14px/1.5 sans-serif}
#xq-fallback{display:flex;align-items:flex-start}
.xq-main{width:900px;min-height:700px;background:#fff}
.xq-side{width:300px;min-height:600px;background:#eee}
#xq-skip{display:flex;align-items:flex-start}
.xq-skip-main{width:900px;min-height:300px;background:#fafafa}
.xq-skip-side{width:300px;min-height:300px;background:#ddd}
</style></head><body>
<div id="xq-fallback"><div class="xq-main">主栏</div><div class="xq-side">侧栏</div></div>
<div id="xq-skip" class="stock__wrap"><div class="xq-skip-main">主栏</div><div class="xq-skip-side">侧栏</div></div>
</body></html>"""

results = []
errors = []


def check(name, ok, detail=""):
    results.append((name, bool(ok), detail))
    print(("PASS " if ok else "FAIL ") + name + ("  -> " + str(detail) if detail else ""))


def open_page(browser, host, path, html, cfg, width=1400, height=900):
    ctx = browser.new_context(viewport={"width": width, "height": height})
    ctx.add_init_script(GM_STUBS)
    ctx.add_init_script(
        "window.__store = window.__store || {};"
        "window.__store['wb_web_customizer_config_v2'] = %s;" % json.dumps(cfg, ensure_ascii=False)
    )

    def handle(route):
        if route.request.url.endswith("/us.js"):
            route.fulfill(status=200, content_type="application/javascript; charset=utf-8", body=US)
        else:
            route.fulfill(status=200, content_type="text/html; charset=utf-8", body=html)

    ctx.route("https://%s/**" % host, handle)
    pg = ctx.new_page()
    pg.on("pageerror", lambda e: errors.append("%s: %s" % (host, e)))
    pg.goto("https://%s%s" % (host, path), wait_until="load")
    pg.add_script_tag(url="https://%s/us.js" % host)
    pg.wait_for_timeout(150)
    return ctx, pg


def wait_for(pg, expr, timeout=6000):
    pg.wait_for_function(expr, timeout=timeout)


with sync_playwright() as p:
    browser = launch(p)
    try:
        # ---- A: 知乎随机类名布局，共享几何兜底接管 ----
        try:
            ctx, pg = open_page(browser, "www.zhihu.com", "/question/19550225", ZH_HTML,
                                copy.deepcopy(DEFAULT_CONFIG))
            wait_for(pg, """() => {
              const s = document.querySelector('.css-side');
              return s && getComputedStyle(s).display === 'none' && !!document.querySelector('[data-wb-zh-done]');
            }""")
            st = pg.evaluate("""() => {
              const main = document.querySelector('.css-main');
              const mr = main.getBoundingClientRect();
              const cw = document.documentElement.clientWidth;
              return {
                done: document.querySelector('.css-layout').getAttribute('data-wb-zh-done'),
                sideMark: document.querySelector('.css-side').getAttribute('data-wb-zh-side'),
                sideDisplay: getComputedStyle(document.querySelector('.css-side')).display,
                mainMark: main.getAttribute('data-wb-zh-main'),
                mainW: Math.round(mr.width), mainLeft: Math.round(mr.left),
                center: Math.round((cw - mr.width) / 2),
                cardRadius: getComputedStyle(document.querySelector('#card1')).borderRadius,
                asideVis: getComputedStyle(document.querySelector('aside')).visibility,
                createPos: getComputedStyle(document.querySelector('#create')).position,
                createVis: getComputedStyle(document.querySelector('#create')).visibility,
                createMark: document.querySelector('#create').getAttribute('data-wb-zh-create'),
                kanshan: getComputedStyle(document.querySelector('#kanshan')).display
              };
            }""")
            check("A1 随机类名布局：几何兜底识别并隐藏侧栏",
                  st["done"] == "1" and st["sideMark"] == "1" and st["sideDisplay"] == "none", st)
            check("A2 知乎主栏宽度默认 900 且居中",
                  abs(st["mainW"] - 900) <= 2 and abs(st["mainLeft"] - st["center"]) <= 2, st)
            check("A3 几何标记主栏并套用卡片样式",
                  st["mainMark"] in ("1", "block") and st["cardRadius"] == "12px", st)
            check("A4 左导航隐藏、创作按钮固定右下角、看山隐藏",
                  st["asideVis"] == "hidden" and st["createPos"] == "fixed"
                  and st["createVis"] == "visible" and st["createMark"] == "1"
                  and st["kanshan"] == "none", st)
            ctx.close()
        except Exception as e:  # noqa: BLE001
            check("A 知乎随机类名布局", False, repr(e))

        # ---- B: 弹窗内的两列布局不得被几何扫描误标 ----
        try:
            ctx, pg = open_page(browser, "www.zhihu.com", "/question/19550225", ZH_DIALOG_HTML,
                                copy.deepcopy(DEFAULT_CONFIG))
            wait_for(pg, "() => !!document.querySelector('.css-layout[data-wb-zh-done]')")
            st = pg.evaluate("""() => {
              const row = document.querySelector('.dlg-row');
              const main = document.querySelector('.dlg-main');
              const side = document.querySelector('.dlg-side');
              return {
                rowMarks: [row.getAttribute('data-wb-zh-done'),
                           row.getAttribute('data-wb-zh-side'),
                           row.getAttribute('data-wb-zh-main')],
                mainMark: main.getAttribute('data-wb-zh-main'),
                sideMark: side.getAttribute('data-wb-zh-side'),
                sideDisplay: getComputedStyle(side).display,
                mainW: Math.round(main.getBoundingClientRect().width),
                pageSide: getComputedStyle(document.querySelector('.css-side')).display
              };
            }""")
            check("B1 弹窗内两列布局不被几何扫描误标",
                  st["rowMarks"] == [None, None, None] and st["mainMark"] is None
                  and st["sideMark"] is None, st)
            check("B2 弹窗侧区保持可见且尺寸不变",
                  st["sideDisplay"] != "none" and abs(st["mainW"] - 850) <= 2, st)
            check("B3 页面正常侧栏仍被隐藏", st["pageSide"] == "none", st)
            ctx.close()
        except Exception as e:  # noqa: BLE001
            check("B 弹窗不误伤", False, repr(e))

        # ---- C: 模块关闭时样式、标记、布局全部还原 ----
        try:
            cfg = copy.deepcopy(DEFAULT_CONFIG)
            cfg["modules"]["zhihuWide"]["enabled"] = False
            ctx, pg = open_page(browser, "www.zhihu.com", "/question/19550225", ZH_HTML, cfg)
            pg.wait_for_timeout(700)
            st = pg.evaluate("""() => ({
              marks: document.querySelectorAll('[data-wb-zh-done],[data-wb-zh-side],[data-wb-zh-main]').length,
              sideDisplay: getComputedStyle(document.querySelector('.css-side')).display,
              cardRadius: getComputedStyle(document.querySelector('#card1')).borderRadius,
              asideVis: getComputedStyle(document.querySelector('aside')).visibility,
              createPos: getComputedStyle(document.querySelector('#create')).position,
              styleCount: document.querySelectorAll('#wb-zh-wide-style,#wb-zh-wide-dyn').length,
              htmlCard: document.documentElement.getAttribute('data-wb-zh-card'),
              htmlNav: document.documentElement.getAttribute('data-wb-zh-nav')
            })""")
            check("C1 模块关闭：无样式表与布局标记",
                  st["styleCount"] == 0 and st["marks"] == 0 and st["htmlCard"] is None
                  and st["htmlNav"] is None, st)
            check("C2 模块关闭：侧栏显示、无卡片样式、左导航未隐藏",
                  st["sideDisplay"] != "none" and st["cardRadius"] == "0px"
                  and st["asideVis"] == "visible" and st["createPos"] == "static", st)
            ctx.close()
        except Exception as e:  # noqa: BLE001
            check("C 模块关闭还原", False, repr(e))

        # ---- D / E: 雪球共享几何兜底、skipPair 豁免、布局翻转复检 ----
        try:
            ctx, pg = open_page(browser, "xueqiu.com", "/S/SH600519", XQ_HTML,
                                copy.deepcopy(DEFAULT_CONFIG))
            wait_for(pg, """() => {
              const s = document.querySelector('.xq-side');
              return s && getComputedStyle(s).display === 'none'
                && !!document.querySelector('#xq-fallback[data-wb-xq-done]');
            }""")
            st = pg.evaluate("""() => {
              const skip = document.querySelector('#xq-skip');
              return {
                done: document.querySelector('#xq-fallback').getAttribute('data-wb-xq-done'),
                sideMark: document.querySelector('.xq-side').getAttribute('data-wb-xq-side'),
                mainMark: document.querySelector('.xq-main').getAttribute('data-wb-xq-main'),
                sideDisplay: getComputedStyle(document.querySelector('.xq-side')).display,
                skipDone: skip.getAttribute('data-wb-xq-done'),
                skipMarks: skip.querySelectorAll('[data-wb-xq-side],[data-wb-xq-main]').length,
                skipSideDisplay: getComputedStyle(document.querySelector('.xq-skip-side')).display,
                skipMainW: Math.round(document.querySelector('.xq-skip-main').getBoundingClientRect().width)
              };
            }""")
            check("D1 雪球随机类名布局：共享几何兜底隐藏侧栏并打标",
                  st["done"] == "1" and st["sideMark"] == "1"
                  and st["mainMark"] in ("1", "block") and st["sideDisplay"] == "none", st)
            check("D2 skipPair 容器不参与几何配对",
                  st["skipDone"] is None and st["skipMarks"] == 0
                  and st["skipSideDisplay"] != "none" and abs(st["skipMainW"] - 900) <= 2, st)

            # E: 布局翻转（SPA 复用节点后变为主窄侧宽）→ 复检撤销标记并恢复显示
            pg.evaluate("""() => {
              const m = document.querySelector('.xq-main');
              const s = document.querySelector('.xq-side');
              m.style.width = '300px';
              s.style.width = '900px';
              window.dispatchEvent(new Event('resize'));
            }""")
            wait_for(pg, """() => !document.querySelector('[data-wb-xq-done]')
              && getComputedStyle(document.querySelector('.xq-side')).display !== 'none'""",
                     timeout=7000)
            st = pg.evaluate("""() => ({
              marks: document.querySelectorAll('[data-wb-xq-done],[data-wb-xq-side],[data-wb-xq-main]').length,
              sideDisplay: getComputedStyle(document.querySelector('.xq-side')).display
            })""")
            check("E1 布局翻转后复检撤销标记并恢复显示",
                  st["marks"] == 0 and st["sideDisplay"] != "none", st)
            ctx.close()
        except Exception as e:  # noqa: BLE001
            check("D/E 雪球共享几何与复检", False, repr(e))

        check("F1 无未捕获页面异常", len(errors) == 0, errors[:3])

        # ---- G: 新版知乎问题页（QuestionPage 布局）：回答区铺满主栏 + 卡片样式 ----
        try:
            ctx, pg = open_page(browser, "www.zhihu.com", "/question/19550225",
                                ZH_NEW_HTML, copy.deepcopy(DEFAULT_CONFIG))
            wait_for(pg, "() => !!document.querySelector('#wb-zh-wide-style')")
            pg.wait_for_timeout(300)
            st = pg.evaluate("""() => {
              const rect = (sel) => {
                const el = document.querySelector(sel);
                const r = el.getBoundingClientRect();
                return { w: Math.round(r.width), x: Math.round(r.left) };
              };
              const card = getComputedStyle(document.querySelector('#qcard'));
              return {
                side: getComputedStyle(document.querySelector('#qside')).display,
                main: rect('.Question-mainColumn'),
                header: rect('#qheader'),
                answers: rect('#qanswers'),
                list: rect('#qlist'),
                card: rect('#qcard'),
                rich: rect('.RichContent'),
                radius: card.borderRadius,
                border: card.borderTopWidth + ' ' + card.borderTopStyle,
                pad: card.paddingLeft + ' ' + card.paddingRight,
                vw: document.documentElement.clientWidth
              };
            }""")
            check("G1 新版问题页：侧栏隐藏，主栏按配置宽度 900 居中",
                  st["side"] == "none" and abs(st["main"]["w"] - 900) <= 2
                  and abs(st["main"]["x"] - round((st["vw"] - st["main"]["w"]) / 2)) <= 2, st)
            check("G2 问题头部 / 回答区内部定宽子区块全部铺满主栏（原约 694px）",
                  abs(st["header"]["w"] - 900) <= 2
                  and abs(st["answers"]["w"] - 900) <= 2
                  and abs(st["list"]["w"] - 900) <= 2
                  and abs(st["card"]["w"] - 900) <= 2
                  and st["rich"]["w"] > 800, st)
            check("G3 新版问题页回答卡片套用简约卡片样式（圆角 / 细边框 / 内边距）",
                  st["radius"] == "12px" and st["border"] == "1px solid"
                  and st["pad"] == "18px 18px", st)
            ctx.close()
        except Exception as e:  # noqa: BLE001
            check("G 新版知乎问题页回答区", False, repr(e))
    finally:
        browser.close()

fails = [r for r in results if not r[1]]
print("\n%d/%d passed" % (len(results) - len(fails), len(results)))
sys.exit(1 if fails else 0)
