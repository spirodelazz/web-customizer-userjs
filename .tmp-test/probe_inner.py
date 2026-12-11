from playwright.sync_api import sync_playwright

PROBE = """() => {
  const host = document.getElementById('wb-customizer-shadow-host');
  const root = host && host.shadowRoot;
  const ball = root ? root.getElementById('wb-ball') : null;
  const sc = document.getElementById('scroller');
  return {
    ball: !!ball,
    className: ball ? ball.className : null,
    opacity: ball ? getComputedStyle(ball).opacity : null,
    windowScrollY: window.scrollY,
    containerScrollTop: sc ? sc.scrollTop : null,
    containerScrollable: sc ? sc.scrollHeight - sc.clientHeight : null
  };
}"""

with sync_playwright() as p:
    browser = p.chromium.launch(headless=True)
    page = browser.new_page(viewport={"width": 1400, "height": 900})
    page.goto("file:///tmp/inner-scroll.html", wait_until="load")
    page.wait_for_timeout(1000)
    print("BEFORE:", page.evaluate(PROBE))

    # 用真实滚轮在容器内滚动（模拟用户滚动）
    page.mouse.move(800, 500)
    page.mouse.wheel(0, 2000)
    page.wait_for_timeout(900)
    print("AFTER WHEEL:", page.evaluate(PROBE))

    # 直接设置容器 scrollTop
    page.evaluate("document.getElementById('scroller').scrollTop = 2400")
    page.wait_for_timeout(900)
    print("AFTER SET scrollTop:", page.evaluate(PROBE))

    page.screenshot(path="/tmp/shot-inner.png")
    browser.close()
