"""独立脚本站点开关冒烟回归。

Markdown 渲染阅读器首次安装默认在所有网站关闭；通过脚本存储加入当前站点后，
仅该站点及其子域启用；未命中的其他站点不接管页面。
"""
import json
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from _harness import launch, make_checker, summary

ROOT = Path(__file__).resolve().parent.parent.parent
US_MARKDOWN = (ROOT / "web-customizer-markdown.user.js").read_text(encoding="utf-8")


def init_script(store=None):
    base = r"""
(() => {
  window.__store = window.__store || {};
  window.GM_getValue = (k, d) => (Object.prototype.hasOwnProperty.call(window.__store, k) ? window.__store[k] : d);
  window.GM_setValue = (k, v) => { window.__store[k] = v; };
  window.__menus = [];
  window.GM_registerMenuCommand = (n, fn) => { window.__menus.push(n); };
  window.GM_xmlhttpRequest = function () {};
  window.unsafeWindow = window;
})();
"""
    if store:
        base += "\nObject.assign(window.__store, %s);" % json.dumps(store, ensure_ascii=False)
    return base


def open_markdown_page(browser, host="docs.local", store=None):
    ctx = browser.new_context(viewport={"width": 1280, "height": 800})
    errors = []
    ctx.add_init_script(init_script(store))

    def handler(route):
        if route.request.url.endswith("/README.md"):
            route.fulfill(
                status=200,
                content_type="text/plain; charset=utf-8",
                body="# Hello Markdown\n\nBody text.",
            )
        else:
            route.fulfill(status=200, content_type="text/html; charset=utf-8", body="<!doctype html><html></html>")

    ctx.route("**/*", handler)
    page = ctx.new_page()
    page.on("pageerror", lambda e: errors.append("pageerror: " + str(e)))
    page.on("console", lambda m: errors.append("console.error: " + m.text) if m.type == "error" else None)
    page.goto("http://%s/README.md" % host)
    page.add_script_tag(content=US_MARKDOWN)
    return ctx, page, errors


results, check = make_checker()

with sync_playwright() as pw:
    browser = launch(pw)
    try:
        # A. 首次安装默认关闭：不接管、不隐藏原始内容，菜单提供当前站点启用入口
        ctx, page, errors = open_markdown_page(browser)
        page.wait_for_timeout(400)
        menus = page.evaluate("window.__menus")
        check("A1 Markdown 默认关闭时不接管页面", page.locator("#md-reader-host").count() == 0)
        check("A2 未接管时保留原始 Markdown 文本", "Hello Markdown" in page.locator("body").inner_text())
        check(
            "A3 关闭状态提供当前站点启用菜单",
            "✅ 在当前网站启用 Markdown 渲染" in menus,
            json.dumps(menus, ensure_ascii=True),
        )
        check("A4 默认关闭流程无异常", not errors, errors[:3])
        ctx.close()

        # B. 启用当前站点后接管并渲染；菜单切换为关闭入口
        ctx, page, errors = open_markdown_page(
            browser, store={"mdreader.enabledSites": ["docs.local"]}
        )
        page.wait_for_selector("#md-reader-host", state="attached", timeout=5000)
        rendered = page.evaluate(
            "() => document.querySelector('#md-reader-host').shadowRoot.textContent"
        )
        menus = page.evaluate("window.__menus")
        check("B1 启用站点后接管 Markdown 页面", page.locator("#md-reader-host").count() == 1)
        check("B2 启用站点后渲染正文", "Hello Markdown" in rendered and "Body text." in rendered, rendered[:200])
        check(
            "B3 启用状态提供当前站点关闭菜单",
            "⛔ 在当前网站关闭 Markdown 渲染" in menus,
            json.dumps(menus, ensure_ascii=True),
        )
        check("B4 启用流程无异常", not errors, errors[:3])
        ctx.close()

        # C. 未加入白名单的其他站点不加载功能
        ctx, page, errors = open_markdown_page(
            browser, host="other.local", store={"mdreader.enabledSites": ["docs.local"]}
        )
        page.wait_for_timeout(400)
        check("C1 白名单站点之外不接管 Markdown", page.locator("#md-reader-host").count() == 0)
        check("C2 白名单站点之外无异常", not errors, errors[:3])
        ctx.close()

        # D. 子域名命中父域规则
        ctx, page, errors = open_markdown_page(
            browser, host="sub.docs.local", store={"mdreader.enabledSites": ["docs.local"]}
        )
        page.wait_for_selector("#md-reader-host", state="attached", timeout=5000)
        check("D1 子域名继承已启用父域", page.locator("#md-reader-host").count() == 1)
        check("D2 子域名启用无异常", not errors, errors[:3])
        ctx.close()
    finally:
        browser.close()

sys.exit(summary(results))
