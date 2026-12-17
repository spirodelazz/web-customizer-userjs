"""DOM 变更过滤浏览器冒烟回归（`npm run test:browser`）。

验证共享调度器的变更过滤：正文 / 操作栏 / 评论 / 弹窗等无关区域的
childList 变化不会触发模块的防抖调度，而布局、导航入口、创作按钮等
真正相关的变化仍会被派发并完成重新应用。使用无头浏览器 + 本地夹具，
不依赖线上页面；CI 的 Browser smoke tests job 与本地 npm run test:browser 均会运行。
"""
import copy
import json
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from _harness import DEFAULT_CONFIG, GM_STUBS, US_PATH, launch

with open(US_PATH, encoding="utf-8") as f:
    SCRIPT = f.read()

# 记录调度器创建的合并定时器延迟（知乎 / 雪球优化 500ms，雪球导航 400ms）
INSTRUMENT = r"""
window.__timerDelays = [];
var __wbSetTimeout = window.setTimeout;
window.setTimeout = function (fn, ms) {
  window.__timerDelays.push(ms);
  return __wbSetTimeout.apply(this, arguments);
};
"""

ZH_HTML = """<!doctype html><html><head><meta charset="utf-8"><style>
html,body{margin:0;font:14px/1.5 sans-serif}
.css-layout{display:flex;align-items:flex-start}
.css-main{width:900px;min-height:700px;background:#fff}
.css-side{width:300px;min-height:600px;background:#eee}
.List-item{background:#fff;margin-bottom:12px;padding:16px 18px;border-radius:0}
aside{position:fixed;left:0;top:60px;width:72px;height:400px}
#dlg{position:fixed;right:0;top:0;width:400px;height:300px;background:#fff;z-index:10}
</style></head><body>
<aside><div><nav><a href="/creator" id="create">创作</a></nav></div></aside>
<div class="CornerButtons--kanshan" id="kanshan">看山</div>
<div class="css-layout">
  <div class="css-main">
    <div class="List-item" id="card1">
      <div class="ContentItem AnswerItem">
        <div class="ContentItem-meta"><span class="AuthorInfo">作者</span></div>
        <div class="RichContent"><div class="RichContent-inner"><p id="answer-text">回答内容</p></div></div>
        <div class="ContentItem-actions"><button type="button" id="vote-btn">赞同</button></div>
      </div>
    </div>
  </div>
  <div class="css-side">侧栏</div>
</div>
<div role="dialog" aria-modal="true" class="Modal-wrapper" id="dlg"><div class="dlg-body" id="dlg-body">弹窗</div></div>
</body></html>"""

XQ_HTML = """<!doctype html><html><head><meta charset="utf-8"><style>
html,body{margin:0;font:14px/1.5 sans-serif}
#xq-fallback{display:flex;align-items:flex-start}
.xq-main{width:900px;min-height:700px;background:#fff}
.xq-side{width:300px;min-height:650px;background:#eee}
.xq-new-layout{display:flex;align-items:flex-start}
.xq-new-main{width:900px;min-height:700px;background:#fafafa}
.xq-new-side{width:300px;min-height:650px;background:#ddd}
.navcol{width:180px;height:500px;background:#f7f7f7}
.nav-row{height:40px}
</style></head><body>
<div id="xq-fallback">
  <div class="xq-main"><div class="feed-item" id="feed1">动态</div></div>
  <div class="xq-side">右侧栏</div>
</div>
<div class="navcol" id="navcol1">
  <div class="nav-row" id="row-market"><span>行情</span></div>
  <div class="nav-row"><span>我的消息</span></div>
  <div class="nav-row"><span>我的资产</span></div>
  <div class="nav-row"><span>创作者中心</span></div>
</div>
</body></html>"""

results = []
errors = []


def check(name, ok, detail=""):
    results.append((name, bool(ok), detail))
    print(("PASS " if ok else "FAIL ") + name + ("  -> " + str(detail) if detail else ""))


def open_page(browser, host, path, html, cfg):
    ctx = browser.new_context(viewport={"width": 1400, "height": 900})
    ctx.add_init_script(GM_STUBS)
    ctx.add_init_script(INSTRUMENT)
    ctx.add_init_script(
        "window.__store = window.__store || {};"
        "window.__store['wb_web_customizer_config_v2'] = %s;" % json.dumps(cfg, ensure_ascii=False)
    )

    def handle(route):
        if route.request.url.endswith("/us.js"):
            route.fulfill(status=200, content_type="application/javascript; charset=utf-8", body=SCRIPT)
        else:
            route.fulfill(status=200, content_type="text/html; charset=utf-8", body=html)

    ctx.route("https://%s/**" % host, handle)
    pg = ctx.new_page()
    pg.on("pageerror", lambda e: errors.append("%s: %s" % (host, e)))
    pg.goto("https://%s%s" % (host, path), wait_until="load")
    pg.add_script_tag(url="https://%s/us.js" % host)
    pg.wait_for_timeout(200)
    return ctx, pg


def reset_timers(pg):
    pg.evaluate("() => { window.__timerDelays.length = 0; }")


def schedule_timers(pg):
    return pg.evaluate("() => window.__timerDelays.filter(d => d === 400 || d === 500)")


with sync_playwright() as p:
    browser = launch(p)
    try:
        # ---------- A: 知乎：内容区噪声不触发，布局相关变化照常触发 ----------
        try:
            ctx, pg = open_page(browser, "www.zhihu.com", "/question/19550225", ZH_HTML,
                                copy.deepcopy(DEFAULT_CONFIG))
            pg.wait_for_function("""() => {
              const side = document.querySelector('.css-side');
              const cr = document.querySelector('#create');
              return side && getComputedStyle(side).display === 'none'
                && cr && cr.getAttribute('data-wb-zh-create') === '1';
            }""")
            reset_timers(pg)

            # 1) 正文、操作栏、评论区、弹窗内的元素增删：均不触发调度
            pg.evaluate("""() => {
              const add = (parent, cls, text) => {
                const el = document.createElement('span');
                if (cls) el.className = cls;
                el.textContent = text;
                parent.appendChild(el);
                return el;
              };
              add(document.querySelector('.ContentItem-actions'), '', '+1');
              add(document.querySelector('.RichContent-inner'), '', '动态加载内容');
              const cc = document.createElement('div');
              cc.className = 'Comments-container';
              add(cc, 'CommentContent', '新评论');
              document.querySelector('#card1').appendChild(cc);
              add(document.querySelector('#dlg-body'), '', '弹窗刷新');
            }""")
            pg.wait_for_timeout(700)
            got = schedule_timers(pg)
            check("A1 知乎正文 / 操作栏 / 评论 / 弹窗变更被过滤，不触发防抖调度",
                  got == [], got)

            # 2) 非忽略区域里的纯文本节点变化：同样不算布局变更
            reset_timers(pg)
            pg.evaluate("""() => {
              document.querySelector('.css-main').appendChild(document.createTextNode('   '));
            }""")
            pg.wait_for_timeout(600)
            got = schedule_timers(pg)
            check("A2 仅文本节点增删不触发调度", got == [], got)

            # 3) 信息流追加单条卡片：卡片由 CSS 直接命中，不需要重跑布局应用
            reset_timers(pg)
            pg.evaluate("""() => {
              const item = document.createElement('div');
              item.className = 'List-item';
              item.id = 'card2';
              item.textContent = '新加载的回答';
              document.querySelector('.css-main').appendChild(item);
            }""")
            pg.wait_for_timeout(600)
            got = schedule_timers(pg)
            check("A3 新增回答卡片不触发调度", got == [], got)

            # 4) 左导航重建创作按钮：属于布局相关变化，必须派发并重新打标
            reset_timers(pg)
            pg.evaluate("""() => {
              const old = document.querySelector('#create');
              const a = document.createElement('a');
              a.href = '/creator';
              a.id = 'create2';
              a.textContent = '创作';
              old.replaceWith(a);
            }""")
            pg.wait_for_timeout(150)
            got = schedule_timers(pg)
            check("A4 左导航创作按钮重建触发 500ms 防抖调度", 500 in got, got)
            pg.wait_for_function("""() => {
              const cr = document.querySelector('#create2');
              return cr && cr.getAttribute('data-wb-zh-create') === '1'
                && getComputedStyle(cr).position === 'fixed'
                && getComputedStyle(cr).visibility === 'visible';
            }""", timeout=2500)
            st = pg.evaluate("""() => ({
              marked: document.querySelectorAll('[data-wb-zh-create="1"]').length,
              sideHidden: getComputedStyle(document.querySelector('.css-side')).display === 'none'
            })""")
            check("A5 重建后的创作按钮被重新打标并固定右下角，侧栏仍隐藏",
                  st == {"marked": 1, "sideHidden": True}, st)
            ctx.close()
        except Exception as e:  # noqa: BLE001
            check("A 知乎变更过滤", False, repr(e))

        # ---------- B: 雪球：信息流噪声不触发，导航与布局变化照常触发 ----------
        try:
            ctx, pg = open_page(browser, "xueqiu.com", "/S/SH600519", XQ_HTML,
                                copy.deepcopy(DEFAULT_CONFIG))
            pg.wait_for_function("""() => {
              const side = document.querySelector('.xq-side');
              const row = document.querySelector('#row-market');
              return side && getComputedStyle(side).display === 'none'
                && row && row.getAttribute('data-wb-xqnav') === '1'
                && getComputedStyle(row).display === 'none';
            }""")
            reset_timers(pg)

            # 1) 已标记主栏内部的信息流更新：两个雪球模块都不应被触发
            pg.evaluate("""() => {
              const item = document.createElement('div');
              item.className = 'feed-item';
              item.id = 'feed2';
              item.textContent = '新动态';
              document.querySelector('.xq-main').appendChild(item);
            }""")
            pg.wait_for_timeout(700)
            got = schedule_timers(pg)
            check("B1 雪球主栏信息流更新被过滤，不触发模块调度", got == [], got)

            # 2) 导航列内新增入口：雪球导航需要重扫并隐藏新入口
            reset_timers(pg)
            pg.evaluate("""() => {
              const row = document.createElement('div');
              row.className = 'nav-row';
              row.id = 'row-fund';
              row.innerHTML = '<span>基金</span>';
              document.querySelector('#navcol1').appendChild(row);
            }""")
            pg.wait_for_timeout(150)
            got = schedule_timers(pg)
            check("B2 导航列内新增入口触发 400ms 导航调度", 400 in got, got)
            pg.wait_for_function("""() => {
              const row = document.querySelector('#row-fund');
              return row && row.getAttribute('data-wb-xqnav') === '1'
                && getComputedStyle(row).display === 'none';
            }""", timeout=2500)
            check("B3 新增的雪球导航入口被标记并隐藏", True)
            pg.wait_for_timeout(700)  # 等上一步两个模块的合并定时器都执行完，避免合并到下一轮

            # 3) 页面追加新的布局容器：雪球优化要触发，雪球导航（列仍有效）不应触发
            reset_timers(pg)
            pg.evaluate("""() => {
              const wrap = document.createElement('div');
              wrap.id = 'xq-new';
              wrap.className = 'xq-new-layout';
              wrap.innerHTML = '<div class="xq-new-main">新主栏</div><div class="xq-new-side">新侧栏</div>';
              document.body.appendChild(wrap);
            }""")
            pg.wait_for_timeout(150)
            got = schedule_timers(pg)
            check("B4 新增布局容器触发雪球优化调度，且不触发雪球导航调度",
                  500 in got and 400 not in got, got)
            pg.wait_for_function("""() => {
              const wrap = document.querySelector('#xq-new');
              const side = wrap && wrap.querySelector('.xq-new-side');
              return wrap && wrap.getAttribute('data-wb-xq-done') === '1'
                && side && getComputedStyle(side).display === 'none';
            }""", timeout=7000)
            check("B5 新布局容器经几何识别后隐藏侧栏", True)
            pg.wait_for_timeout(700)  # 等本轮合并定时器执行完，再测下一次派发

            # 4) 导航列整体重建：导航列脱离文档后必须重新扫描并隐藏新入口
            reset_timers(pg)
            pg.evaluate("""() => {
              const old = document.querySelector('#navcol1');
              const col = document.createElement('div');
              col.className = 'navcol';
              col.id = 'navcol2';
              col.innerHTML =
                '<div class="nav-row" id="new-market"><span>行情</span></div>' +
                '<div class="nav-row"><span>我的消息</span></div>' +
                '<div class="nav-row"><span>我的资产</span></div>' +
                '<div class="nav-row"><span>创作者中心</span></div>';
              old.replaceWith(col);
            }""")
            pg.wait_for_timeout(150)
            got = schedule_timers(pg)
            check("B6 导航列重建触发 400ms 导航调度", 400 in got, got)
            pg.wait_for_function("""() => {
              const row = document.querySelector('#new-market');
              return row && row.getAttribute('data-wb-xqnav') === '1'
                && getComputedStyle(row).display === 'none';
            }""", timeout=2500)
            check("B7 重建后的导航列入口被重新标记并隐藏", True)
            ctx.close()
        except Exception as e:  # noqa: BLE001
            check("B 雪球变更过滤", False, repr(e))

        check("C1 无未捕获页面异常", len(errors) == 0, errors[:3])
    finally:
        browser.close()

fails = [r for r in results if not r[1]]
print("\n%d/%d passed" % (len(results) - len(fails), len(results)))
sys.exit(1 if fails else 0)
