from playwright.sync_api import sync_playwright

PROBE = """() => {
  const host = document.getElementById('wb-customizer-shadow-host');
  const root = host && host.shadowRoot;
  const ball = root ? root.getElementById('wb-ball') : null;
  const r = ball ? ball.getBoundingClientRect() : null;
  return {
    host: !!host,
    ball: !!ball,
    className: ball ? ball.className : null,
    opacity: ball ? getComputedStyle(ball).opacity : null,
    rect: r ? {x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height)} : null,
    innerW: window.innerWidth,
    innerH: window.innerHeight,
    scrollY: window.scrollY,
    scrollH: document.documentElement.scrollHeight,
    errors: window.__err || []
  };
}"""

with sync_playwright() as p:
    browser = p.chromium.launch(headless=True)
    page = browser.new_page(viewport={"width": 1400, "height": 900})
    page.goto("file:///tmp/v2ex-test.html", wait_until="load")
    page.wait_for_timeout(1200)
    print("BEFORE SCROLL:", page.evaluate(PROBE))

    page.evaluate("window.scrollTo(0, 1200)")
    page.wait_for_timeout(800)
    print("AFTER  SCROLL:", page.evaluate(PROBE))

    page.screenshot(path="/tmp/shot-scrolled.png")
    browser.close()
