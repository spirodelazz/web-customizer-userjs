"""把 v2ex 存档页做成可本地复现的测试页：内联用户脚本 + GM 桩 + 诊断输出。"""
import re
import pathlib

base = pathlib.Path(__file__).parent
html = (base / "v2ex-raw.html").read_text(encoding="utf-8", errors="ignore")
script = (base.parent / "web-customizer.user.js").read_text(encoding="utf-8", errors="ignore")

# 1) 去掉 wayback 工具栏与回放脚本
html = re.sub(r"<!-- BEGIN WAYBACK TOOLBAR INSERT -->.*?<!-- END WAYBACK TOOLBAR INSERT -->",
              "", html, flags=re.S)
html = re.sub(r'<script[^>]*src="https://web-static\.archive\.org/[^"]*"[^>]*></script>\s*', "", html)
html = re.sub(r"<script type=\"text/javascript\">\s*__wm\.bt\(.*?\n\s*//\]\]>\s*</script>",
              "", html, flags=re.S)
html = re.sub(r"<script>__wm\.rw\(\d\);</script>", "", html)

# 2) 让脚本在 127.0.0.1 上也生效（仅测试页需要）
script = script.replace("if (isLocalAddress()) return false;", "if (false) return false;")
assert "if (false) return false;" in script, "patch isLocalAddress failed"
assert "</script" not in script.lower(), "userscript contains </script>"

# 3) 错误捕获必须早于用户脚本
early = """<script>
window.__err = [];
window.addEventListener('error', function (e) { window.__err.push((e.message || '') + ' @' + (e.filename || '') + ':' + (e.lineno || '')); });
</script>
"""
html = html.replace("</head>", early + "</head>", 1)

# 4) 诊断面板：报告脚本是否注入、球是否构建、滚动值是否变化
probe = """
<script>
(function () {
  function paint() {
    var host = document.getElementById('wb-customizer-shadow-host');
    var root = host && host.shadowRoot;
    var ballEl = root ? root.getElementById('wb-ball') : null;
    var pre = document.getElementById('__diag');
    if (!pre) {
      pre = document.createElement('pre');
      pre.id = '__diag';
      pre.style.cssText = 'position:fixed;left:8px;bottom:8px;z-index:2147483647;background:#fff;color:#111;' +
        'font:12px/1.5 monospace;padding:8px;border:2px solid #e11;margin:0;max-width:640px;white-space:pre-wrap;';
      document.body.appendChild(pre);
    }
    pre.textContent =
      'errors=' + JSON.stringify(window.__err) + '\\n' +
      'host=' + !!host + '  shadowRoot=' + !!root + '  ball=' + !!ballEl + '\\n' +
      'ballClass=' + (ballEl ? ballEl.className : '-') +
      '  computedOpacity=' + (ballEl ? getComputedStyle(ballEl).opacity : '-') + '\\n' +
      'ballRect=' + (ballEl ? JSON.stringify(ballEl.getBoundingClientRect()) : '-') + '\\n' +
      'window.scrollY=' + window.scrollY +
      '  docEl.scrollTop=' + document.documentElement.scrollTop +
      '  body.scrollTop=' + document.body.scrollTop + '\\n' +
      'innerH=' + window.innerHeight + '  scrollH=' + document.documentElement.scrollHeight +
      '  innerW=' + window.innerWidth;
  }
  setTimeout(paint, 600);
  window.addEventListener('scroll', function () { setTimeout(paint, 60); }, { passive: true });
})();
</script>
"""

html = html.replace("</body>", early + "</body>", 0)  # no-op guard
html = html.replace("</body>", """<script>
window.GM_getValue = function (k, d) { return d; };
window.GM_setValue = function () {};
window.GM_registerMenuCommand = function () {};
window.GM_info = { script: { version: "test-harness" } };
</script>
<script>
""" + script + """
</script>
""" + probe + "</body>", 1)

# 用 utf-8 声明覆盖，避免 mojibake
html = html.replace("<head>", '<head><meta charset="utf-8">', 1)
(base / "v2ex-test.html").write_text(html, encoding="utf-8")
print("written", (base / "v2ex-test.html").stat().st_size, "bytes")
