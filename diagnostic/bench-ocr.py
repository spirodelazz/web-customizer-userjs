#!/usr/bin/env python3
"""验证码 OCR 本地样本评测工具（手动运行，不纳入 CI 冒烟）。

对目录中的标注样本逐张调用构建产物 `web-customizer-ocr.user.js`（真实 ORT + 真实模型），
比较识别结果与期望文本，用于在自有 / 获授权样本上做整串准确率 A/B 对比。

样本命名约定：文件名（不含扩展名）即期望的最终输出文本，例如：
    A7K9.png     期望识别结果 A7K9
    a7k9.png     配合 --charset alnumLower 时期望 a7k9
    8.png        配合默认算术后处理时，图片内容 3+5=? 的期望输出 8

默认从 jsDelivr / ModelScope（失败回退 HuggingFace）下载 ORT 与模型到本地缓存目录；
也可用 --ort-js / --wasm / --model 指定本地文件离线评测。仅支持 PNG/JPEG/WebP/GIF/BMP。
"""
import argparse
import json
import re
import sys
import tempfile
import time
import urllib.request
from pathlib import Path

from playwright.sync_api import sync_playwright

sys.path.insert(0, str(Path(__file__).resolve().parent))
from _harness import launch

ROOT = Path(__file__).resolve().parent.parent
US_OCR = (ROOT / "web-customizer-ocr.user.js").read_text(encoding="utf-8")

ORT_VERSION = "1.18.0"
ORT_DIST = "https://cdn.jsdelivr.net/npm/onnxruntime-web@" + ORT_VERSION + "/dist/"
MODEL_URLS = [
    "https://www.modelscope.cn/api/v1/models/PaddlePaddle/PP-OCRv6_tiny_rec_onnx/repo"
    "?Revision=master&FilePath=inference.onnx",
    "https://huggingface.co/PaddlePaddle/PP-OCRv6_tiny_rec_onnx/resolve/main/inference.onnx",
]
IMAGE_EXTS = {".png", ".jpg", ".jpeg", ".webp", ".gif", ".bmp"}
BLANK_GIF = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7"

HTML = """<!doctype html><html><head><meta charset="utf-8"><style>
body{margin:0;padding:20px;font:14px sans-serif}
#sample{display:block;max-width:520px;max-height:180px}
</style></head><body>
<img id="sample" src="%s" alt="">
<input id="out" name="captcha" placeholder="请输入验证码">
</body></html>""" % BLANK_GIF

INIT_SCRIPT = r"""
(() => {
  window.__store = window.__store || {};
  window.GM_getValue = (k, d) =>
    (Object.prototype.hasOwnProperty.call(window.__store, k) ? window.__store[k] : d);
  window.GM_setValue = (k, v) => { window.__store[k] = v; };
  window.GM_registerMenuCommand = () => {};
  window.GM_xmlhttpRequest = function (opts) {
    const url = String((opts && opts.url) || "");
    let asset = "";
    if (/inference\.onnx/.test(url)) asset = "inference.onnx";
    else if (/ort-wasm-simd\.wasm/.test(url)) asset = "ort-wasm-simd.wasm";
    else if (/ort-wasm\.wasm/.test(url)) asset = "ort-wasm.wasm";
    else if (/ort\.wasm\.min\.js/.test(url)) asset = "ort.wasm.min.js";
    if (!asset) {
      if (opts.onerror) opts.onerror(new Error("unexpected asset url: " + url));
      return;
    }
    fetch("/assets/" + asset)
      .then((r) => r.arrayBuffer())
      .then((buf) => {
        if (opts.onprogress) opts.onprogress({ loaded: buf.byteLength, total: buf.byteLength });
        if (opts.onload) opts.onload({ status: 200, response: buf });
      })
      .catch((e) => { if (opts.onerror) opts.onerror(e); });
  };
})();
"""

READ_STATE = """() => {
  const host = document.getElementById("wb-ocr-host");
  const root = host && host.shadowRoot;
  if (!root) return null;
  const status = root.querySelector(".ocr-status");
  const result = root.querySelector(".ocr-result");
  const error = root.querySelector(".ocr-error");
  return {
    busy: !!(status && status.classList.contains("show")),
    resultShown: !!(result && result.classList.contains("show")),
    empty: !!(result && result.classList.contains("empty")),
    result: result ? (result.textContent || "").trim() : "",
    meta: (root.querySelector(".ocr-meta") || {}).textContent || "",
    error: error && error.classList.contains("show") ? (error.textContent || "").trim() : "",
  };
}"""

WAIT_DONE = """() => {
  const host = document.getElementById("wb-ocr-host");
  const root = host && host.shadowRoot;
  if (!root) return false;
  const status = root.querySelector(".ocr-status");
  const result = root.querySelector(".ocr-result");
  const error = root.querySelector(".ocr-error");
  const done = !(status && status.classList.contains("show"));
  return done && ((result && result.classList.contains("show")) || (error && error.classList.contains("show")));
}"""


def fetch_url(url, timeout=120):
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 (wb-ocr-bench)"})
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return resp.read()


def ensure_cached(path, urls, label):
    if path.exists() and path.stat().st_size > 0:
        return path.read_bytes()
    path.parent.mkdir(parents=True, exist_ok=True)
    last = None
    for url in urls:
        try:
            print("下载%s：%s" % (label, url), file=sys.stderr)
            data = fetch_url(url)
            path.write_bytes(data)
            return data
        except Exception as e:  # noqa: BLE001
            last = e
    raise SystemExit("下载%s失败（%s）；可用本地文件参数指定离线资源" % (label, last))


def make_profile(args):
    return {
        "charset": args.charset,
        "customCharset": args.custom_charset,
        "length": args.length,
        "preprocess": args.preprocess,
        "arithmetic": not args.no_arithmetic,
        "imageSelector": "",
        "inputSelector": "",
    }


def parse_meta(meta):
    score = None
    ms = None
    m = re.search(r"置信度\s*(\d+)%", meta)
    if m:
        score = int(m.group(1))
    m = re.search(r"耗时\s*(\d+)\s*ms", meta)
    if m:
        ms = int(m.group(1))
    return score, ms


def main():
    parser = argparse.ArgumentParser(description="验证码 OCR 自有样本准确率评测")
    parser.add_argument("samples", help="标注样本目录（文件名去扩展名 = 期望文本）")
    parser.add_argument("--charset", default="any",
                        choices=["any", "alnum", "alnumLower", "digits", "lower", "upper"])
    parser.add_argument("--custom-charset", default="", help="自定义字符集（非空时覆盖 --charset）")
    parser.add_argument("--length", default=0, type=int, help="期望长度（0 = 不限）")
    parser.add_argument("--preprocess", default="default",
                        choices=["default", "contrast", "otsu", "denoise"])
    parser.add_argument("--no-arithmetic", action="store_true", help="关闭 3+5=? 算术后处理")
    parser.add_argument("--limit", default=0, type=int, help="仅评测前 N 张（0 = 全部）")
    parser.add_argument("--timeout", default=60.0, type=float, help="单张最长等待秒数（首次含模型加载）")
    parser.add_argument("--json", action="store_true", help="输出 JSON 结果")
    parser.add_argument("--cache-dir", default=str(Path(tempfile.gettempdir()) / "wb-ocr-bench-cache"))
    parser.add_argument("--ort-js", default="", help="本地 ort.wasm.min.js 路径")
    parser.add_argument("--wasm", default="", help="本地 ort-wasm-simd.wasm 路径")
    parser.add_argument("--model", default="", help="本地 inference.onnx 路径")
    args = parser.parse_args()

    sample_dir = Path(args.samples)
    if not sample_dir.is_dir():
        print("样本目录不存在：" + str(sample_dir), file=sys.stderr)
        return 2
    files = sorted(p for p in sample_dir.iterdir() if p.is_file() and p.suffix.lower() in IMAGE_EXTS)
    if args.limit > 0:
        files = files[: args.limit]
    if not files:
        print("目录中没有受支持的图片样本（png/jpg/jpeg/webp/gif/bmp）：" + str(sample_dir), file=sys.stderr)
        return 2

    cache = Path(args.cache_dir)
    if args.ort_js:
        ort_js_bytes = Path(args.ort_js).read_bytes()
    else:
        ort_js_bytes = ensure_cached(cache / "ort.wasm.min.js", [ORT_DIST + "ort.wasm.min.js"], "ORT JS")
    if args.model:
        model_bytes = Path(args.model).read_bytes()
    else:
        model_bytes = ensure_cached(cache / "inference.onnx", MODEL_URLS, "推理模型")
    wasm_cache = {}
    if args.wasm:
        wasm_cache["ort-wasm-simd.wasm"] = Path(args.wasm).read_bytes()

    def asset_bytes(name):
        if name == "inference.onnx":
            return model_bytes
        if name == "ort.wasm.min.js":
            return ort_js_bytes
        if name not in wasm_cache:
            wasm_cache[name] = ensure_cached(cache / name, [ORT_DIST + name], "ORT WASM")
        return wasm_cache[name]

    profile = make_profile(args)
    records = []
    page_errors = []

    with sync_playwright() as pw:
        browser = launch(pw)
        try:
            ctx = browser.new_context(viewport={"width": 1280, "height": 800})
            ctx.add_init_script(INIT_SCRIPT)
            ctx.add_init_script(
                "Object.assign(window.__store, %s);"
                % json.dumps(
                    {
                        "wbocr.auto": False,
                        "wbocr.profiles": {"ocr.local": profile},
                    },
                    ensure_ascii=False,
                )
            )

            def handler(route):
                url = route.request.url
                if url == "http://ocr.local/":
                    route.fulfill(status=200, content_type="text/html; charset=utf-8", body=HTML)
                elif url.startswith("http://ocr.local/assets/"):
                    name = url.split("/assets/", 1)[1].split("?", 1)[0]
                    if name not in ("inference.onnx", "ort.wasm.min.js", "ort-wasm-simd.wasm", "ort-wasm.wasm"):
                        route.abort()
                        return
                    ctype = "application/wasm" if name.endswith(".wasm") else (
                        "application/javascript" if name.endswith(".js") else "application/octet-stream"
                    )
                    route.fulfill(status=200, content_type=ctype, body=asset_bytes(name))
                elif url.startswith("http://ocr.local/samples/"):
                    name = url.split("/samples/", 1)[1].split("?", 1)[0]
                    path = sample_dir / name
                    if not path.is_file():
                        route.abort()
                        return
                    ext = path.suffix.lower()
                    ctype = {
                        ".png": "image/png",
                        ".jpg": "image/jpeg",
                        ".jpeg": "image/jpeg",
                        ".webp": "image/webp",
                        ".gif": "image/gif",
                        ".bmp": "image/bmp",
                    }.get(ext, "application/octet-stream")
                    route.fulfill(status=200, content_type=ctype, body=path.read_bytes())
                else:
                    route.abort()

            ctx.route("**/*", handler)
            page = ctx.new_page()
            page.on("pageerror", lambda e: page_errors.append(str(e)))
            page.goto("http://ocr.local/")
            page.add_script_tag(content=ort_js_bytes.decode("utf-8"))
            page.add_script_tag(content=US_OCR)
            page.wait_for_selector(".ocr-fab", state="visible", timeout=10000)

            for idx, path in enumerate(files):
                expected = path.stem
                rec = {"file": path.name, "expected": expected, "got": "", "match": False,
                       "score": None, "ms": None, "note": "", "error": ""}
                page.evaluate(
                    """(src) => new Promise((resolve, reject) => {
                        const img = document.getElementById("sample");
                        img.onload = () => resolve({ w: img.naturalWidth, h: img.naturalHeight });
                        img.onerror = () => reject(new Error("图片加载失败"));
                        img.src = src;
                    })""",
                    "/samples/%s?t=%d" % (path.name, time.time_ns()),
                )
                page.locator(".ocr-fab").click()
                box = page.locator("#sample").bounding_box()
                if not box or box["width"] <= 0 or box["height"] <= 0:
                    rec["error"] = "样本不可见"
                    records.append(rec)
                    continue
                page.mouse.move(box["x"] + box["width"] / 2, box["y"] + box["height"] / 2)
                page.wait_for_timeout(120)
                page.mouse.click(box["x"] + box["width"] / 2, box["y"] + box["height"] / 2)
                page.wait_for_timeout(80)
                try:
                    page.wait_for_function(WAIT_DONE, timeout=int(args.timeout * 1000))
                except Exception:
                    rec["error"] = "超时"
                    records.append(rec)
                    continue
                state = page.evaluate(READ_STATE) or {}
                got = "" if state.get("empty") else (state.get("result") or "")
                rec["got"] = got
                rec["match"] = got == expected
                rec["error"] = state.get("error") or ""
                score, ms = parse_meta(state.get("meta") or "")
                rec["score"] = score
                rec["ms"] = ms
                rec["note"] = (state.get("meta") or "").replace("置信度", "").strip()
                records.append(rec)
                if not args.json:
                    tag = "PASS" if rec["match"] else "FAIL"
                    print(
                        "%-4s %-24s expect=%-10s got=%-10s score=%s ms=%s"
                        % (tag, path.name, expected, got, rec["score"], rec["ms"])
                    )
            ctx.close()
        finally:
            browser.close()

    matched = sum(1 for r in records if r["match"])
    total = len(records)
    avg_ms = None
    timed = [r["ms"] for r in records if isinstance(r["ms"], int)]
    if timed:
        avg_ms = round(sum(timed) / len(timed), 1)
    summary = {
        "total": total,
        "matched": matched,
        "accuracy": round(matched / total, 4) if total else 0,
        "avg_ms": avg_ms,
        "profile": profile,
        "page_errors": page_errors,
    }
    if args.json:
        print(json.dumps({"summary": summary, "records": records}, ensure_ascii=False, indent=2))
    else:
        print(
            "\n整串准确率: %d/%d (%.1f%%)%s"
            % (
                matched,
                total,
                100.0 * matched / total if total else 0,
                "；平均推理耗时 %.1f ms" % avg_ms if avg_ms is not None else "",
            )
        )
        if page_errors:
            print("页面异常: " + "; ".join(page_errors[:3]))
    return 0 if matched == total else 1


if __name__ == "__main__":
    sys.exit(main())
