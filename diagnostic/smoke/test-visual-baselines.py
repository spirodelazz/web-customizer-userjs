"""视觉几何基线回归（`npm run test:browser`）。

对 diagnostic/snapshots/*.json 的真实页面脱敏快照，注入平台专版脚本后采样一组
稳定的关键几何（Logo / 导航 / 版心 / 吸顶按钮 / 侧栏等），与
diagnostic/snapshots/visual-baseline.json 比对；容忍不同浏览器引擎 / 字体导致的
少量布局差异。基线需要更新时运行：

    WB_UPDATE_VISUAL=1 python diagnostic/smoke/test-visual-baselines.py
"""
import copy
import json
import os
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from _harness import DEFAULT_CONFIG, GM_STUBS, launch, make_checker, summary

ROOT = Path(__file__).resolve().parent.parent.parent
SNAP_DIR = ROOT / "diagnostic" / "snapshots"
BASELINE = SNAP_DIR / "visual-baseline.json"
TOLERANCE = 12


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
    out = []
    for f in sorted(SNAP_DIR.glob("*.json")):
        if f.name == BASELINE.name:
            continue
        try:
            snap = json.loads(f.read_text(encoding="utf-8"))
        except Exception:
            continue
        if isinstance(snap, dict) and snap.get("schema") == 1 and snap.get("html"):
            out.append((f.name, snap))
    return out


def measure(browser, snap, script_text):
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
    ctx.add_init_script(script_text)
    host = snap["host"]
    path = snap["path"]
    html = snap["html"]

    def handle(route):
        if route.request.resource_type == "document":
            route.fulfill(status=200, content_type="text/html; charset=utf-8", body=html)
        else:
            route.fulfill(status=204, body="")

    ctx.route("https://%s/**" % host, handle)
    pg = ctx.new_page()
    pg.goto("https://%s%s" % (host, path), wait_until="load")
    if snap.get("scrollY"):
        try:
            pg.evaluate("(y) => window.scrollTo(0, y)", snap["scrollY"])
            pg.wait_for_timeout(100)
        except Exception:
            pass
    pg.wait_for_timeout(400)
    sig = pg.evaluate("""(kind) => {
      const box = (el) => {
        if (!el) return null;
        const r = el.getBoundingClientRect();
        return [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)];
      };
      const q = (s) => document.querySelector(s);
      const out = {};
      if (kind === "zhihu-profile") {
        const hm = box(q('.ProfileHeader-main'));
        const btns = Array.from(document.querySelectorAll(
          '.ProfileMain-buttons .Button,.ProfileMain-buttons button,.MemberButtonGroup button'))
          .filter(el => el.getBoundingClientRect().width > 0).map(box);
        out.headerMain = hm;
        out.stickyHeader = box(q('.PageHeader .ProfileMain-header'));
        out.buttons = btns;
      } else if (kind === "zhihu-follow") {
        out.logo = box(q('header.LeanAppHeaderBar > div > a'));
        out.firstNav = box(q('header.LeanAppHeaderBar nav a'));
      } else if (kind === "zhihu-question") {
        out.questionMain = box(q('.Question-mainColumn'));
      } else if (kind && kind.indexOf("xueqiu") === 0) {
        out.visibleSides = Array.from(document.querySelectorAll(
          '[class*="stock__side"],[class*="profiles__side"],[class*="user__col--right"],[class*="user__col--rt"],[class*="home__col--rt"],[data-wb-xq-side]'))
          .filter(el => {
            const cs = getComputedStyle(el);
            const r = el.getBoundingClientRect();
            return cs.display !== 'none' && cs.visibility !== 'hidden' && r.width > 0 && r.height > 0;
          }).length;
        out.navMarks = document.querySelectorAll('[data-wb-xqnav]').length;
      } else if (kind && kind.indexOf("bilibili") === 0) {
        out.shuffleBtn = !!q('#wb-shuffle-btn');
      } else if (kind === "x-timeline") {
        const el = q('[data-testid="sidebarColumn"]') || q('main + aside');
        out.sidebarHidden = !el || getComputedStyle(el).display === 'none';
        out.xMain = box(q('main'));
      } else if (kind === "douyin-video") {
        const bar = q('#wb-dy-mix-toolbar');
        const root = Array.from(document.querySelectorAll('[data-e2e="aweme-mix"]'))
          .find(el => el.getBoundingClientRect().width > 0);
        const ul = root && root.querySelector('ul');
        out.toolbar = box(bar);
        out.mixRoot = box(root);
        out.mixList = box(ul);
        out.toolbarParentBody = !!bar && bar.parentElement === document.body;
        out.listPadTop = ul ? Math.round(parseFloat(getComputedStyle(ul).paddingTop) || 0) : 0;
      }
      return out;
    }""", snap.get("kind") or "other")
    ctx.close()
    return sig


def close_enough(a, b):
    if isinstance(a, bool) or isinstance(b, bool) or a is None or b is None:
        return a == b
    if isinstance(a, (int, float)) and isinstance(b, (int, float)):
        return abs(a - b) <= TOLERANCE
    if isinstance(a, list) and isinstance(b, list):
        return len(a) == len(b) and all(close_enough(x, y) for x, y in zip(a, b))
    if isinstance(a, dict) and isinstance(b, dict):
        return set(a) == set(b) and all(close_enough(a[k], b[k]) for k in a)
    return a == b


def main():
    snaps = load_snapshots()
    if not snaps:
        print("SKIP 未找到 diagnostic/snapshots/*.json 真实页面快照")
        return 0
    update = os.environ.get("WB_UPDATE_VISUAL") == "1"
    results, check = make_checker()
    with sync_playwright() as p:
        browser = launch(p)
        try:
            measured = {}
            for name, snap in snaps:
                script_text = script_for(snap["host"]).read_text(encoding="utf-8")
                measured[name] = measure(browser, snap, script_text)
            if update:
                BASELINE.write_text(json.dumps(
                    {"schema": 1, "tolerance": TOLERANCE, "snapshots": measured},
                    ensure_ascii=False, indent=2, sort_keys=True) + "\n", encoding="utf-8")
                print("已更新视觉几何基线：%s" % BASELINE)
            baseline = {}
            if BASELINE.exists():
                try:
                    baseline = json.loads(BASELINE.read_text(encoding="utf-8")).get("snapshots", {})
                except Exception:
                    baseline = {}
            for name, sig in measured.items():
                expected = baseline.get(name)
                ok = expected is not None and set(sig) == set(expected) and all(
                    close_enough(sig[k], expected[k]) for k in expected)
                check("视觉几何基线 %s 与当前布局一致" % name, ok,
                      {"actual": sig, "expected": expected})
        finally:
            browser.close()
    return summary(results)


if __name__ == "__main__":
    sys.exit(main())
