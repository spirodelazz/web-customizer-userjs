"""真实页面 DOM 快照冒烟回归（`npm run test:browser`）。

快照由 diagnostic/live/capture-dom-snapshot.js 在已登录浏览器中采集，脱敏后保存为
diagnostic/snapshots/*.json。测试把快照通过本地路由离线加载，以 document-start 注入
对应平台专版脚本，验证真实 DOM 结构下模块布局、按钮排列、Logo 避让与侧栏隐藏等契约。
目录为空时跳过（退出码 0）。
"""
import copy
import json
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from _harness import DEFAULT_CONFIG, GM_STUBS, launch, make_checker, summary

ROOT = Path(__file__).resolve().parent.parent.parent
SNAP_DIR = ROOT / "diagnostic" / "snapshots"


def script_for(host):
    if "zhihu.com" in host:
        return ROOT / "web-customizer-zhihu.user.js"
    if "xueqiu.com" in host:
        return ROOT / "web-customizer-xueqiu.user.js"
    if "bilibili.com" in host:
        return ROOT / "web-customizer-bilibili.user.js"
    if "douyin.com" in host:
        return ROOT / "web-customizer-douyin.user.js"
    if host.endswith("x.com") or host.endswith("twitter.com"):
        return ROOT / "web-customizer-x.user.js"
    return ROOT / "web-customizer-backtotop.user.js"


def load_snapshots():
    if not SNAP_DIR.is_dir():
        return []
    snaps = []
    for f in sorted(SNAP_DIR.glob("*.json")):
        if f.name == "visual-baseline.json":
            continue
        try:
            snap = json.loads(f.read_text(encoding="utf-8"))
        except Exception as e:
            snaps.append((f, {"_error": "JSON 解析失败：" + repr(e)}))
            continue
        if not isinstance(snap, dict) or snap.get("schema") != 1 or not snap.get("html"):
            snaps.append((f, {"_error": "缺少 schema:1 或 html"}))
            continue
        snaps.append((f, snap))
    return snaps


def open_snapshot(browser, snap, script_text):
    vp = snap.get("viewport") or {}
    width = int(vp.get("w") or 1366)
    height = int(vp.get("h") or 900)
    ctx = browser.new_context(viewport={"width": width, "height": height}, device_scale_factor=1)
    ctx.add_init_script(GM_STUBS)
    ctx.add_init_script(
        "window.__store = window.__store || {};"
        "window.__store['wb_web_customizer_config_v2'] = %s;" % json.dumps(
            copy.deepcopy(DEFAULT_CONFIG), ensure_ascii=False)
    )
    listeners = []
    ctx.add_init_script(script_text)
    host = snap["host"]
    path = snap["path"]
    html = snap["html"]

    def handle(route):
        req = route.request
        if req.resource_type == "document":
            route.fulfill(status=200, content_type="text/html; charset=utf-8", body=html)
        else:
            route.fulfill(status=204, body="")

    ctx.route("https://%s/**" % host, handle)
    pg = ctx.new_page()
    pg.on("pageerror", lambda e: listeners.append(str(e)))
    pg.goto("https://%s%s" % (host, path), wait_until="load")
    if snap.get("scrollY"):
        try:
            pg.evaluate("(y) => window.scrollTo(0, y)", snap["scrollY"])
            pg.wait_for_timeout(120)
        except Exception:
            pass
    pg.wait_for_timeout(350)
    return ctx, pg, listeners


PROBE_JS = r"""() => {
  const rect = (el) => {
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return {x: Math.round(r.left), y: Math.round(r.top),
            w: Math.round(r.width), h: Math.round(r.height),
            right: Math.round(r.right), bottom: Math.round(r.bottom)};
  };
  const probe = (prop, fallback) => {
    const d = document.createElement('div');
    d.style.cssText = 'position:absolute;visibility:hidden;width:var(' + prop + ')';
    document.body.appendChild(d);
    const w = Math.round(d.getBoundingClientRect().width);
    d.remove();
    return w || fallback;
  };
  const buttons = Array.from(document.querySelectorAll(
    '.ProfileMain-buttons .Button,.ProfileMain-buttons button,.MemberButtonGroup .Button,'
    + '.MemberButtonGroup button')).filter(el => el.getBoundingClientRect().width > 0);
  const navLinks = Array.from(document.querySelectorAll('header.LeanAppHeaderBar nav a'))
    .map(rect).filter(r => r && r.w > 0);
  return {
    hasHost: !!document.querySelector('#wb-customizer-shadow-host'),
    zhNew: document.documentElement.getAttribute('data-wb-zh-new'),
    zhQ: document.documentElement.getAttribute('data-wb-zh-q'),
    probeW: probe('--wb-zh-w', 0),
    logo: rect(document.querySelector('header.LeanAppHeaderBar > div > a')),
    navLinks: navLinks,
    profileHeader: rect(document.querySelector('#ProfileHeader')),
    profileHeaderMain: rect(document.querySelector('.ProfileHeader-main')),
    profileMain: rect(document.querySelector('#ProfileMain,.Profile-mainColumn')),
    stickyHeader: rect(document.querySelector('.PageHeader .ProfileMain-header')),
    stickyButtons: buttons.map(rect),
    questionMain: rect(document.querySelector('.Question-mainColumn')),
    xqVisibleSides: Array.from(document.querySelectorAll(
      '[class*="stock__side"],[class*="profiles__side"],[class*="user__col--right"],[class*="user__col--rt"],[class*="home__col--rt"],[data-wb-xq-side]'))
      .filter(el => {
        const cs = getComputedStyle(el);
        const r = el.getBoundingClientRect();
        return cs.display !== 'none' && cs.visibility !== 'hidden' && r.width > 0 && r.height > 0;
      }).length,
    xqNavMarks: document.querySelectorAll('[data-wb-xqnav]').length,
    biliBtn: !!document.querySelector('#wb-shuffle-btn'),
    xMain: rect(document.querySelector('main')),
    xSide: (() => {
      const el = document.querySelector('[data-testid="sidebarColumn"]')
        || document.querySelector('main + aside');
      return el ? getComputedStyle(el).display : null;
    })(),
    douyinToolbar: (() => {
      const bar = document.getElementById('wb-dy-mix-toolbar');
      if (!bar) return null;
      const cs = getComputedStyle(bar);
      return {
        rect: rect(bar),
        parentIsBody: bar.parentElement === document.body,
        position: cs.position,
        display: cs.display
      };
    })(),
    douyinMix: (() => {
      const roots = Array.from(document.querySelectorAll('[data-e2e="aweme-mix"]'));
      const visible = roots.filter(r => {
        const cs = getComputedStyle(r);
        const rc = r.getBoundingClientRect();
        return cs.display !== 'none' && cs.visibility !== 'hidden' && rc.width > 0 && rc.height > 0;
      });
      const root = visible[0] || null;
      const ul = root && root.querySelector('ul');
      const header = root && root.querySelector('[data-e2e="cover-age-title-container"]');
      const related = root && root.closest('[data-e2e="related-video"]');
      return {
        total: roots.length,
        visible: visible.length,
        items: ul ? ul.children.length : 0,
        listPadTop: ul ? (parseFloat(getComputedStyle(ul).paddingTop) || 0) : 0,
        header: rect(header),
        listRect: rect(ul),
        rightPanelVisible: !!(related
          && getComputedStyle(related).display !== 'none'
          && related.getBoundingClientRect().width > 0)
      };
    })(),
    douyinDiag: (() => {
      if (typeof window.__wbDyDiag !== 'function') return null;
      const d = window.__wbDyDiag();
      return {
        ready: d.runtimeReady,
        items: d.mix ? d.mix.items : -1,
        currentFound: !!(d.mix && d.mix.currentItemFound),
        toolbarDisplay: d.toolbar ? d.toolbar.display : null
      };
    })()
  };
}"""


def main():
    snaps = load_snapshots()
    if not snaps:
        print("SKIP 未找到 diagnostic/snapshots/*.json 真实页面快照（可用 diagnostic/live/capture-dom-snapshot.js 采集）")
        return 0

    results, check = make_checker()
    with sync_playwright() as p:
        browser = launch(p)
        try:
            for f, snap in snaps:
                name = f.stem
                if snap.get("_error"):
                    check("%s：快照文件有效" % name, False, snap["_error"])
                    continue
                kind = snap.get("kind") or "other"
                host = snap["host"]
                script_path = script_for(host)
                script_text = script_path.read_text(encoding="utf-8")
                try:
                    ctx, pg, perrs = open_snapshot(browser, snap, script_text)
                    pg.wait_for_function(
                        "() => !!document.querySelector('#wb-customizer-shadow-host')",
                        timeout=4000)
                    pg.wait_for_timeout(300)
                    st = pg.evaluate(PROBE_JS)
                    check("%s（%s）：脚本注入成功、宿主建立且无未捕获异常" % (name, kind),
                          st["hasHost"] and len(perrs) == 0,
                          {"errors": perrs[:3], "warnings": snap.get("warnings", [])[:3]})

                    dom = snap["html"].split("</style>", 1)[-1]
                    has_new_zh = "LeanAppHeaderBar" in dom
                    if has_new_zh:
                        check("%s：新版知乎顶栏识别成功" % name, st["zhNew"] == "1",
                              {"zhNew": st["zhNew"]})

                    if kind == "zhihu-profile":
                        check("%s：个人主页头部宽度回到主列版心（%dpx）" % (name, st["probeW"]),
                              bool(st["profileHeader"]) and st["profileHeader"]["w"] >= st["probeW"] - 2
                              and (not st["profileHeaderMain"]
                                   or abs(st["profileHeaderMain"]["w"] - st["probeW"]) <= 4),
                              {"probeW": st["probeW"], "header": st["profileHeader"],
                               "headerMain": st["profileHeaderMain"]})
                        btn_ok = True
                        if st["stickyButtons"]:
                            ys = [b["y"] for b in st["stickyButtons"]]
                            xs = sorted(b["x"] for b in st["stickyButtons"])
                            btn_ok = max(ys) - min(ys) <= 1 and all(
                                xs[i] + 1 >= xs[i - 1] for i in range(1, len(xs)))
                        check("%s：个人主页吸顶头部操作按钮保持同行未换行" % name,
                              bool(st["stickyHeader"]) and len(st["stickyButtons"]) >= 1 and btn_ok,
                              {"sticky": st["stickyHeader"], "buttons": st["stickyButtons"]})
                    elif kind == "zhihu-follow":
                        nav_left = min([r["x"] for r in st["navLinks"]], default=None)
                        check("%s：关注 / 热榜导航不压左侧知乎 Logo" % name,
                              bool(st["logo"]) and bool(st["navLinks"])
                              and nav_left >= st["logo"]["right"] + 4 - 1,
                              {"logo": st["logo"], "navLinks": st["navLinks"]})
                    elif kind == "zhihu-question":
                        check("%s：问题主列宽度等于配置版心（%dpx）" % (name, st["probeW"]),
                              bool(st["questionMain"])
                              and abs(st["questionMain"]["w"] - st["probeW"]) <= 4,
                              {"probeW": st["probeW"], "questionMain": st["questionMain"]})
                    elif host.endswith("xueqiu.com"):
                        check("%s：雪球右侧栏隐藏且未留下可见侧栏" % name,
                              st["xqVisibleSides"] == 0,
                              {"visibleSides": st["xqVisibleSides"]})
                        has_nav_anchors = any(
                            key in dom for key in ("我的资产", "创作者中心", "我的消息"))
                        check("%s：雪球精简左侧导航生效" % name,
                              (not has_nav_anchors) or st["xqNavMarks"] > 0,
                              {"hasNavAnchors": has_nav_anchors, "marks": st["xqNavMarks"]})
                    elif kind in ("bilibili-pod", "bilibili-list", "bilibili-space"):
                        has_pod = any(key in dom for key in (
                            "video-pod__item", "video-section-list-item"))
                        has_keys = ("data-key=" in dom or "data-bvid=" in dom) and 'href="' in dom
                        if kind == "bilibili-pod" and (not has_pod or not has_keys):
                            print("SKIP %s：快照缺少选集链接 / data-key（旧版采集器已剥离），"
                                  "请用新版 capture-dom-snapshot.js 重新采集" % name)
                        else:
                            check("%s：B 站随机播放按钮已注入" % name, st["biliBtn"],
                                  {"btn": st["biliBtn"], "hasPod": has_pod})
                    elif kind == "x-timeline":
                        check("%s：X 右侧栏隐藏" % name, st["xSide"] in ("none", None),
                              {"sidebarDisplay": st["xSide"]})
                        if st["xMain"]:
                            check("%s：新版 X 主栏按默认 720px 加宽" % name,
                                  abs(st["xMain"]["w"] - 720) <= 4,
                                  {"xMain": st["xMain"]})
                    elif kind == "douyin-video":
                        tb = st["douyinToolbar"]
                        mix = st["douyinMix"]
                        diag = st["douyinDiag"]
                        toolbar_ok = bool(tb) and tb["parentIsBody"] and tb["position"] == "fixed" and tb["display"] == "flex"
                        geometry_ok = bool(tb and mix["header"] and mix["listRect"]
                                            and tb["rect"]["y"] >= mix["header"]["bottom"] - 1
                                            and tb["rect"]["y"] <= mix["listRect"]["y"] + 2
                                            and abs(tb["rect"]["w"] - mix["listRect"]["w"]) <= 2
                                            and tb["rect"]["x"] == mix["listRect"]["x"]
                                            and mix["listPadTop"] >= tb["rect"]["h"] - 1)
                        check("%s：抖音合集工具条挂在 body 并贴合合集标题下方与列表宽度" % name,
                              toolbar_ok and geometry_ok and mix["visible"] == 1 and mix["items"] == 6,
                              {"toolbar": tb, "mix": mix})
                        check("%s：清爽模式保留含合集面板的右侧栏且默认定位当前播放集" % name,
                              mix["rightPanelVisible"] and bool(diag)
                              and diag["ready"] and diag["items"] == 6
                              and diag["currentFound"] and diag["toolbarDisplay"] == "flex",
                              {"mix": mix, "diag": diag})
                    ctx.close()
                except Exception as e:  # noqa: BLE001
                    check("%s：真实快照回归" % name, False, repr(e))
        finally:
            browser.close()
    return summary(results)


if __name__ == "__main__":
    sys.exit(main())
