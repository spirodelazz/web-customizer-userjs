"""内层容器滚动夹具：window 不滚动，正文在一个 overflow:auto 的 div 里滚。"""
import pathlib

script = (pathlib.Path(__file__).parent.parent / "web-customizer.user.js").read_text(
    encoding="utf-8", errors="ignore")
script = script.replace("if (isLocalAddress()) return false;", "if (false) return false;")

html = """<!DOCTYPE html>
<html><head><meta charset="utf-8"><title>inner-scroll fixture</title>
<style>
  html, body { margin: 0; height: 100%; overflow: hidden; background: #eef; }
  #app { display: flex; height: 100%; }
  #side { width: 200px; background: #223; color: #fff; }
  #scroller { flex: 1; overflow-y: auto; padding: 20px; }
  .row { height: 120px; margin-bottom: 10px; background: #fff; }
</style></head>
<body>
<div id="app">
  <div id="side">side</div>
  <div id="scroller"></div>
</div>
<script>
  var sc = document.getElementById('scroller');
  for (var i = 0; i < 60; i++) {
    var d = document.createElement('div');
    d.className = 'row';
    d.textContent = 'row ' + i;
    sc.appendChild(d);
  }
</script>
<script>
window.GM_getValue = function (k, d) { return d; };
window.GM_setValue = function () {};
window.GM_registerMenuCommand = function () {};
window.GM_info = { script: { version: "test-harness" } };
</script>
<script>
""" + script + """
</script>
</body></html>
"""

(pathlib.Path(__file__).parent / "inner-scroll.html").write_text(html, encoding="utf-8")
print("ok")
