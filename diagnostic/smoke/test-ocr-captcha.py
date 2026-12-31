"""验证码 OCR 独立脚本浏览器冒烟回归（`npm run test:browser`）。

用离线的确定性 ONNX Runtime 桩与合成 PNG 覆盖构建产物的完整 DOM / UI 流程：
自动检测并填入、算术后处理、站点 profile（选择器 + 字符集 + 持久化）、
低置信度备用预处理回退与手动点选填入。真实模型推理由单元测试与
`diagnostic/bench-ocr.py` 在本地样本集上另行评测，本脚本不下载模型文件。
"""
import base64
import json
import struct
import sys
import zlib
from pathlib import Path

from playwright.sync_api import sync_playwright

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from _harness import launch, make_checker, summary

ROOT = Path(__file__).resolve().parent.parent.parent
US_OCR = (ROOT / "web-customizer-ocr.user.js").read_text(encoding="utf-8")


def make_png(width, height, rgb=(240, 240, 240)):
    row = b"\x00" + bytes(rgb) * width
    raw = row * height

    def chunk(tag, data):
        return (
            struct.pack(">I", len(data))
            + tag
            + data
            + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)
        )

    ihdr = struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0)
    return (
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", ihdr)
        + chunk(b"IDAT", zlib.compress(raw))
        + chunk(b"IEND", b"")
    )


PNG = make_png(160, 56)
PNG_B64 = base64.b64encode(PNG).decode("ascii")

HTML_AUTO = """<!doctype html><html><head><meta charset="utf-8"><style>
body{margin:0;padding:20px;font:14px sans-serif}
</style></head><body>
<script>
window.__events = { input: 0, change: 0 };
document.addEventListener("input", function (e) {
  if (e.target && e.target.id === "code") window.__events.input++;
}, true);
document.addEventListener("change", function (e) {
  if (e.target && e.target.id === "code") window.__events.change++;
}, true);
</script>
<div><label>验证码</label><img id="cap" src="/captcha.png" width="160" height="56">
<input id="code" name="captcha" placeholder="请输入验证码"></div>
</body></html>"""

HTML_PROFILE = """<!doctype html><html><head><meta charset="utf-8"><style>
body{margin:0;padding:20px;font:14px sans-serif}
</style></head><body>
<div><img id="pic" src="/code.png" width="160" height="56">
<input id="field" name="x" placeholder="请输入"></div>
</body></html>"""

# 确定性 ORT 桩：按 __ocrFake.queue / defaultText 生成 CTC 概率张量，
# 并记录 GM_xmlhttpRequest 请求（用于验证 wasm / 模型走脚本自身的下载与缓存链路）。
FAKE_ORT = r"""
(() => {
  const PUNCT = "!\"#$%&'()*+,-./:;<=>?@[\\]^_`{|}~";
  function classIndex(ch) {
    if (ch === " ") return 6905;
    const i = PUNCT.indexOf(ch);
    if (i >= 0) return i + 1;
    const c = ch.charCodeAt(0);
    if (c >= 48 && c <= 57) return 33 + (c - 48);
    if (c >= 65 && c <= 90) return 43 + (c - 65);
    if (c >= 97 && c <= 122) return 69 + (c - 97);
    return 1;
  }
  const cfg = window.__ocrFake || {};
  window.__ocrFake = cfg;
  cfg.queue = cfg.queue || [];
  cfg.runCount = 0;
  window.__ocrGmUrls = [];
  window.GM_xmlhttpRequest = function (opts) {
    const url = String((opts && opts.url) || "");
    window.__ocrGmUrls.push(url);
    setTimeout(function () {
      try {
        let buf;
        if (/\.wasm(?:\?|$)/.test(url)) {
          buf = new ArrayBuffer(70000);
          const head = new Uint8Array(buf, 0, 4);
          head[0] = 0; head[1] = 97; head[2] = 115; head[3] = 109;
        } else {
          buf = new ArrayBuffer(1100000);
        }
        if (opts.onprogress) opts.onprogress({ loaded: buf.byteLength, total: buf.byteLength });
        if (opts.onload) opts.onload({ status: 200, response: buf });
      } catch (e) {
        if (opts.onerror) opts.onerror(e);
      }
    }, 0);
  };
  function buildOutput(text, score) {
    const chars = Array.from(String(text || ""));
    const C = 6906;
    const T = chars.length * 2 + 1;
    const out = new Float32Array(T * C);
    for (let t = 0; t < T; t++) out[t * C] = 1;
    for (let i = 0; i < chars.length; i++) {
      const t = i * 2 + 1;
      out[t * C] = 1 - score;
      out[t * C + classIndex(chars[i])] = score;
    }
    return { data: out, dims: [1, T, C] };
  }
  function InferenceSession() {}
  InferenceSession.create = function () {
    return Promise.resolve({
      inputNames: ["x"],
      outputNames: ["fetch_name_0"],
      run: function () {
        cfg.runCount++;
        const item = cfg.queue.length
          ? cfg.queue.shift()
          : { text: cfg.defaultText || "A7K9", score: cfg.score || 0.99 };
        return Promise.resolve({ fetch_name_0: buildOutput(item.text, item.score) });
      }
    });
  };
  window.ort = {
    env: { wasm: {} },
    Tensor: function (type, data, dims) { this.type = type; this.data = data; this.dims = dims; },
    InferenceSession: InferenceSession
  };
})();
"""


def init_script(store=None, fake=None):
    base = r"""
(() => {
  window.__store = window.__store || {};
  window.GM_getValue = (k, d) => (Object.prototype.hasOwnProperty.call(window.__store, k) ? window.__store[k] : d);
  window.GM_setValue = (k, v) => { window.__store[k] = v; };
  window.__menus = [];
  window.GM_registerMenuCommand = (n, fn) => { window.__menus.push(n); };
})();
"""
    if store:
        base += "\nObject.assign(window.__store, %s);" % json.dumps(store, ensure_ascii=False)
    if fake:
        base += "\nwindow.__ocrFake = %s;" % json.dumps(fake, ensure_ascii=False)
    return base + "\n" + FAKE_ORT


def open_page(browser, html, store=None, fake=None, site_enabled=True):
    ctx = browser.new_context(viewport={"width": 1280, "height": 800})
    errors = []
    stored = dict(store or {})
    if site_enabled and "wbocr.enabledSites" not in stored:
        stored["wbocr.enabledSites"] = ["ocr.local"]
    ctx.add_init_script(init_script(stored, fake))

    def handler(route):
        url = route.request.url
        if url == "http://ocr.local/":
            route.fulfill(status=200, content_type="text/html; charset=utf-8", body=html)
        elif url in ("http://ocr.local/captcha.png", "http://ocr.local/code.png"):
            route.fulfill(status=200, content_type="image/png", body=PNG)
        else:
            route.abort()

    ctx.route("**/*", handler)
    page = ctx.new_page()
    page.on("pageerror", lambda e: errors.append("pageerror: " + str(e)))
    page.on("console", lambda m: errors.append("console.error: " + m.text) if m.type == "error" else None)
    page.goto("http://ocr.local/")
    page.add_script_tag(content=US_OCR)
    return ctx, page, errors


def wait_input(page, selector, expected, timeout=10000):
    page.wait_for_function(
        "([sel, val]) => { const el = document.querySelector(sel); return !!el && el.value === val; }",
        arg=[selector, expected],
        timeout=timeout,
    )


def pick_image(page, selector):
    page.wait_for_selector(".ocr-fab", state="visible", timeout=5000)
    page.locator(".ocr-fab").click()
    box = page.locator(selector).bounding_box()
    page.mouse.move(box["x"] + box["width"] / 2, box["y"] + box["height"] / 2)
    page.wait_for_timeout(200)
    page.mouse.click(box["x"] + box["width"] / 2, box["y"] + box["height"] / 2)


results, check = make_checker()

with sync_playwright() as pw:
    browser = launch(pw)
    try:
        # A. 自动检测 + 识别 + 填入 + input/change 事件 + 运行时与模型下载链路
        ctx, page, errors = open_page(browser, HTML_AUTO, fake={"defaultText": "A7K9", "score": 0.99})
        wait_input(page, "#code", "A7K9")
        hint = page.locator(".ocr-hint").inner_text()
        check("A1 自动检测并填入识别结果", page.locator("#code").input_value() == "A7K9")
        check("A2 顶部提示包含验证码与置信度", "已自动填入验证码：A7K9" in hint and "99%" in hint, hint)
        events = page.evaluate("window.__events")
        check("A3 填入触发 input 与 change 事件", events["input"] >= 1 and events["change"] >= 1, events)
        urls = page.evaluate("window.__ocrGmUrls")
        check(
            "A4 经 GM_xmlhttpRequest 下载 wasm 与模型",
            any(".wasm" in u for u in urls) and any("inference.onnx" in u for u in urls),
            urls,
        )
        check("A5 页面无异常", not errors, errors[:3])
        ctx.close()

        # B. 算术后处理：3+5=? -> 8
        ctx, page, errors = open_page(browser, HTML_AUTO, fake={"defaultText": "3+5=?", "score": 0.98})
        wait_input(page, "#code", "8")
        hint = page.locator(".ocr-hint").inner_text()
        check("B1 算术验证码自动填入计算结果 8", page.locator("#code").input_value() == "8", hint)
        check("B2 提示展示计算结果", "已自动填入验证码：8" in hint, hint)
        check("B3 算式识别无异常", not errors, errors[:3])
        ctx.close()

        # C. 站点 profile：无 captcha 线索页面不自动识别；配置选择器 + alnumLower 后自动填入 a7k9
        ctx, page, errors = open_page(browser, HTML_PROFILE, fake={"defaultText": "A7K9", "score": 0.99})
        page.wait_for_selector(".ocr-fab", state="visible", timeout=5000)
        page.wait_for_timeout(1800)
        check("C1 无验证码线索的页面不自动填入", page.locator("#field").input_value() == "")
        check("C2 未触发 OCR 时零资源请求", page.evaluate("window.__ocrGmUrls.length") == 0)
        pick_image(page, "#pic")
        page.wait_for_selector(".ocr-result.show", timeout=10000)
        manual = page.locator(".ocr-result").inner_text()
        check("C3 手动点选识别 A7K9", manual == "A7K9", manual)
        page.locator(".ocr-profile summary").click()
        page.locator('[data-prof="charset"]').select_option("alnumLower")
        page.locator('[data-prof="imageSelector"]').fill("#pic")
        page.locator('[data-prof="inputSelector"]').fill("#field")
        page.locator('[data-act="saveProfile"]').click()
        wait_input(page, "#field", "a7k9")
        stored = page.evaluate("window.__store['wbocr.profiles']")
        prof = (stored or {}).get("ocr.local", {})
        check("C4 保存 profile 后按字符集约束自动填入 a7k9", page.locator("#field").input_value() == "a7k9")
        check(
            "C5 站点 profile 持久化字段完整",
            prof.get("charset") == "alnumLower"
            and prof.get("imageSelector") == "#pic"
            and prof.get("inputSelector") == "#field",
            prof,
        )
        check("C6 profile 流程无异常", not errors, errors[:3])
        ctx.close()

        # D. 低置信度备用预处理回退 + 手动填入按钮
        store = {
            "wbocr.auto": False,
            "wbocr.profiles": {
                "ocr.local": {
                    "charset": "any",
                    "preprocess": "otsu",
                    "imageSelector": "#cap",
                    "inputSelector": "#code",
                }
            },
        }
        fake = {
            "queue": [
                {"text": "K8M3", "score": 0.6},
                {"text": "K8M3", "score": 0.96},
            ]
        }
        ctx, page, errors = open_page(browser, HTML_AUTO, store=store, fake=fake)
        pick_image(page, "#cap")
        page.wait_for_selector(".ocr-result.show", timeout=10000)
        res = page.locator(".ocr-result").inner_text()
        meta = page.locator(".ocr-meta").inner_text()
        runs = page.evaluate("window.__ocrFake.runCount")
        check("D1 低置信度触发备用预处理并采用高分结果", res == "K8M3", res)
        check("D2 元信息标注备用预处理对比度增强", "备用预处理" in meta and "对比度增强" in meta, meta)
        check("D3 低置信度仅重跑一次（共 2 次推理）", runs == 2, runs)
        page.locator('[data-act="fill"]').click()
        page.wait_for_function("() => document.getElementById('code').value === 'K8M3'", timeout=3000)
        check("D4 面板填入输入框按钮写入结果", page.locator("#code").input_value() == "K8M3")
        check("D5 回退流程无异常", not errors, errors[:3])
        ctx.close()

        # E. 默认站点关闭：首次安装不注入 UI、不自动识别，但保留当前站点启用菜单
        ctx, page, errors = open_page(
            browser,
            HTML_AUTO,
            site_enabled=False,
            fake={"defaultText": "A7K9", "score": 0.99},
        )
        page.wait_for_timeout(1800)
        menus = page.evaluate("window.__menus")
        check("E1 首次安装默认在当前网站关闭（不注入 OCR UI）", page.locator("#wb-ocr-host").count() == 0)
        check(
            "E2 关闭状态提供当前站点启用菜单",
            "✅ 在当前网站启用验证码 OCR" in menus,
            json.dumps(menus, ensure_ascii=True),
        )
        check("E3 默认关闭时不执行自动识别", page.locator("#code").input_value() == "")
        check("E4 默认关闭流程无异常", not errors, errors[:3])
        ctx.close()
    finally:
        browser.close()

sys.exit(summary(results))
