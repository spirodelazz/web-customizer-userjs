"""诊断脚本的公共底座。

以前每个诊断脚本各带一份 GM_* 打桩（9 份，写法还不一致：其中两个把 `GM_getValue`
写成恒返回默认值，等于永远读不到已保存的配置，测出来的行为和真实安装不同），
浏览器启动也散落在各处。这里收成一处：

    from _harness import GM_STUBS, launch, inject_userscript, script_path_for_host

    browser = launch(sync_playwright())
    ctx = browser.new_context()
    ctx.add_init_script(GM_STUBS)      # 必须先于产物注入
    page = ctx.new_page()
    page.goto("https://www.zhihu.com/")
    inject_userscript(page)            # 按当前域名自动选择平台脚本，其他站点用通用脚本
    page.evaluate("cfg => window.__store['wb_web_customizer_config_v2'] = cfg", cfg)

注意：浏览器驱动仍按脚本需要选择 playwright / patchright（后者用于需要过 WAF 的
线上页面），这里只统一「打桩」与「注入产物」两件事。
"""
import os
import sys
from urllib.parse import urlparse

for _stream in (sys.stdout, sys.stderr):
    if hasattr(_stream, "reconfigure"):
        try:
            _stream.reconfigure(encoding="utf-8", errors="replace")
        except Exception:
            pass

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
US_PATH = os.path.join(ROOT, "web-customizer-backtotop.user.js")

VARIANT_SCRIPTS = (
    ("zhihu", "web-customizer-zhihu.user.js"),
    ("xueqiu", "web-customizer-xueqiu.user.js"),
    ("bilibili", "web-customizer-bilibili.user.js"),
    ("x", "web-customizer-x.user.js"),
    ("douyin", "web-customizer-douyin.user.js"),
)


def variant_for_host(host):
    """按站点域名选择对应脚本变体；其余站点使用通用回到顶部脚本。"""
    host = (host or "").lower().split(":")[0]
    if host == "x.com" or host.endswith(".x.com") or host == "twitter.com" \
            or host.endswith(".twitter.com"):
        return "web-customizer-x.user.js"
    for key, filename in VARIANT_SCRIPTS:
        if key == "x":
            continue
        if host == key + ".com" or host.endswith("." + key + ".com"):
            return filename
    return "web-customizer-backtotop.user.js"


def script_path_for_host(host):
    return os.path.join(ROOT, variant_for_host(host))

# 与 Tampermonkey 行为对齐的最小桩：配置放在 window.__store 里，可按需预置。
# 未预置时 GM_getValue 返回默认值，与真实「首次安装」一致。
GM_STUBS = r"""
(() => {
  window.__store = window.__store || {};
  window.GM_getValue = (k, d) =>
    (Object.prototype.hasOwnProperty.call(window.__store, k) ? window.__store[k] : d);
  window.GM_setValue = (k, v) => { window.__store[k] = v; };
  window.GM_registerMenuCommand = () => {};
  window.GM_info = { script: { version: "diagnostic" } };
  window.unsafeWindow = window;
})();
"""

# 首次安装时的配置（各脚本可按需改字段后预置）
DEFAULT_CONFIG = {
    "schema": 3,
    "debug": False,
    "theme": "auto",
    "modules": {
        "backToTop": {"enabled": True, "blacklist": [], "showThreshold": 200, "btnPos": None},
        "biliRandom": {"enabled": True},
        "biliWide": {"enabled": True, "layoutMode": "clean", "videoOnly": True,
                     "videoWidth": 0},
        "xueqiuWide": {"enabled": True, "middleWidth": 0, "maxWidth": 1000,
                       "postWidth": 0, "profileWidth": 0, "stockWidth": 0,
                       "jumpGuard": True, "minJump": 1200, "quietMs": 800,
                       "hideSideNav": True,
                       "hideNavMarket": True, "hideNavFund": True, "hideNavPrivate": True,
                       "hideNavAssets": True, "hideNavCreator": True,
                       "readerFontSize": 0, "readerLineHeight": 0},
        "xSidebarHide": {"enabled": True, "mainWidth": 720,
                         "collapseSideNav": True, "hideNavExtras": True},
        "douyinWide": {"enabled": True, "hideSideNav": True, "hideDiscover": True,
                       "hideAiSearch": True, "hideLive": True, "hideTheater": True,
                       "hideSeries": True, "hideGames": True, "videoClean": True,
                       "hideRightAi": True, "hideRightRelated": True, "mixTools": True,
                       "prefetchMix": True,
                       "hidePromo": True},
        "zhihuWide": {"enabled": True, "contentWidth": 850,
                      "questionWidth": 0, "feedWidth": 0, "profileWidth": 0,
                      "articleWidth": 0, "hideSideNav": True, "doubleClickCollapse": True,
                      "autoCollapseAnswers": True, "sideClickCollapse": True, "cardStyle": True,
                      "feedCardStyle": True, "answerCardStyle": True,
                      "readerFontSize": 0, "readerLineHeight": 0,
                      "showTypeTips": False, "showQuestionAuthor": False,
                      "showQuestionTime": False, "showFullTime": False,
                      "pinPublishTime": False, "collapseAllButton": False,
                      "expandQuestionDescription": False, "removeLoginModal": True,
                      "cleanSearch": True, "cleanHighlightLink": True,
                      "directExternalLinks": False, "blockedUsers": [], "blockedKeywords": [],
                      "blockKeywordsInComments": True, "blockVideo": False,
                      "blockArticles": False, "blockPins": False, "blockYanXuan": False,
                      "blockFollowReasons": False, "blockHotNonQuestion": False,
                      "blockSearchPromos": False}
    }
}


def launch(pw):
    """按 WB_SMOKE_BROWSER 选择内核（chromium / firefox / webkit，默认 chromium）。

    chromium 优先复用本机已装的 Chrome / Edge：playwright 自带浏览器未下载时也能跑。
    """
    kind = (os.environ.get("WB_SMOKE_BROWSER") or "chromium").strip().lower()
    if kind in ("firefox", "webkit"):
        return getattr(pw, kind).launch()
    if kind not in ("chromium", "chrome", ""):
        raise RuntimeError("不支持的 WB_SMOKE_BROWSER：" + kind)
    last = None
    for kw in ({"channel": "chrome"}, {"channel": "msedge"}, {}):
        try:
            return pw.chromium.launch(**kw)
        except Exception as e:  # 版本不匹配 / 未安装
            last = e
    raise last


def inject_userscript(page, path=None):
    """把构建产物注入当前页面（需先 add_init_script(GM_STUBS)）。"""
    if path is None:
        host = urlparse(page.url).hostname or ""
        path = script_path_for_host(host)
    page.add_script_tag(path=path)


def make_checker():
    """返回 (results, check)：所有冒烟脚本共用的断言收集与 PASS/FAIL 输出。"""
    results = []

    def check(name, ok, detail=""):
        results.append((name, bool(ok), detail))
        print(("PASS " if ok else "FAIL ") + name + ("  -> " + str(detail) if detail else ""))
        return bool(ok)

    return results, check


def summary(results):
    """打印汇总并返回进程退出码（0=全部通过）。"""
    fails = [r for r in results if not r[1]]
    print("\n%d/%d passed" % (len(results) - len(fails), len(results)))
    return 0 if not fails else 1


def wait_for(page, expr, timeout=6000):
    """等待页面条件成立（Playwright wait_for_function 的薄封装）。"""
    page.wait_for_function(expr, timeout=timeout)


def seed_config(page, cfg=None):
    """在产物注入前预置配置。"""
    page.evaluate(
        "cfg => { window.__store['wb_web_customizer_config_v2'] = cfg; }",
        cfg or DEFAULT_CONFIG,
    )
