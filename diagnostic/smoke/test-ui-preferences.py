"""界面偏好浏览器冒烟回归（`npm run test:browser`）。

覆盖：
- 主题：auto 跟随页面背景亮度（浅色 / 深色站点），手动 light / dark 覆盖
- 键盘焦点：面板按钮 :focus-visible 可见轮廓
- 调试开关：面板保存后立即生效，生命周期与几何日志按前缀输出，关闭后静默
使用无头浏览器 + 本地夹具，不依赖线上页面；CI 的 Browser smoke tests job 与本地 npm run test:browser 均会运行。
"""
import copy
import json
import sys
import tempfile
from pathlib import Path

from playwright.sync_api import sync_playwright

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from _harness import (
    DEFAULT_CONFIG,
    GM_STUBS,
    launch,
    make_checker,
    script_path_for_host,
    summary,
)

INSTRUMENT = r"""
window.__gmMenu = {};
window.GM_registerMenuCommand = function (n, fn) { window.__gmMenu[n] = fn; };
window.__debugLogs = [];
(function () {
  var orig = console.debug;
  console.debug = function () {
    var parts = [];
    for (var i = 0; i < arguments.length; i++) {
      var a = arguments[i];
      parts.push(typeof a === "string" ? a : (function () {
        try { return JSON.stringify(a); } catch (e) { return String(a); }
      })());
    }
    window.__debugLogs.push(parts.join(" "));
    return orig.apply(console, arguments);
  };
})();
"""

LIGHT_HTML = """<!doctype html><html><head><meta charset="utf-8"><style>
html,body{margin:0;background:#ffffff;color:#111111;font:14px/1.5 sans-serif}
</style></head><body><div id="content">浅色普通页面</div></body></html>"""

DARK_HTML = """<!doctype html><html><head><meta charset="utf-8"><style>
html,body{margin:0;background:#111111;color:#eeeeee;font:14px/1.5 sans-serif}
</style></head><body><div id="content">深色普通页面</div></body></html>"""

ZH_HTML = """<!doctype html><html><head><meta charset="utf-8"><style>
html,body{margin:0;font:14px/1.5 sans-serif}
.css-layout{display:flex;align-items:flex-start}
.css-main{width:900px;min-height:700px;background:#fff}
.css-side{width:300px;min-height:650px;background:#eee}
</style></head><body>
<div class="css-layout"><div class="css-main">主栏</div><div class="css-side">右侧栏</div></div>
</body></html>"""

results, check = make_checker()
errors = []


def open_page(browser, host, html, cfg):
    ctx = browser.new_context(viewport={"width": 1280, "height": 800})
    ctx.add_init_script(GM_STUBS)
    ctx.add_init_script(INSTRUMENT)
    ctx.add_init_script(
        "window.__store = window.__store || {};"
        "window.__store['wb_web_customizer_config_v2'] = %s;" % json.dumps(cfg, ensure_ascii=False)
    )

    def handle(route):
        if route.request.url.endswith("/us.js"):
            script = Path(script_path_for_host(host)).read_text(encoding="utf-8")
            route.fulfill(status=200, content_type="application/javascript; charset=utf-8",
                          body=script)
        else:
            route.fulfill(status=200, content_type="text/html; charset=utf-8", body=html)

    ctx.route("https://%s/**" % host, handle)
    pg = ctx.new_page()
    pg.on("pageerror", lambda e: errors.append("%s: %s" % (host, e)))
    pg.goto("https://%s/" % host, wait_until="load")
    pg.add_script_tag(url="https://%s/us.js" % host)
    pg.wait_for_function(
        "() => !!document.querySelector('[id^=\"wb-customizer-shadow-host\"]')")
    pg.wait_for_timeout(150)
    return ctx, pg


def open_panel(pg):
    pg.evaluate("window.__gmMenu['⚙️ 设置 / 管理黑名单']()")
    pg.wait_for_timeout(120)


def panel_state(pg):
    return pg.evaluate("""() => {
      const host = document.getElementById('wb-customizer-shadow-host');
      const root = host.shadowRoot;
      const panel = root.querySelector('.wb-panel');
      const sel = root.querySelector('[data-role="theme-select"]');
      const dbg = root.querySelector('[data-role="debug-toggle"]');
      return {
        theme: host.getAttribute('data-wb-theme'),
        colorScheme: host.style.colorScheme,
        panelBg: panel ? getComputedStyle(panel).backgroundColor : null,
        panelFg: panel ? getComputedStyle(panel).color : null,
        themeSelect: sel ? sel.value : null,
        debugChecked: dbg ? dbg.checked : null
      };
    }""")


def set_panel_and_save(pg, theme=None, debug=None, mod_enable=None):
    pg.evaluate("""([theme, debug, mod]) => {
      const root = document.getElementById('wb-customizer-shadow-host').shadowRoot;
      const sel = root.querySelector('[data-role="theme-select"]');
      if (theme !== null && sel) sel.value = theme;
      const dbg = root.querySelector('[data-role="debug-toggle"]');
      if (debug !== null && dbg) dbg.checked = debug;
      if (mod) {
        const cb = root.querySelector('input[data-mod-enable="' + mod[0] + '"]');
        if (cb) cb.checked = mod[1];
      }
      root.querySelector('button[data-act="save"]').click();
    }""", [theme, debug, mod_enable])
    pg.wait_for_timeout(200)


with sync_playwright() as p:
    browser = launch(p)
    try:
        # ---------- A: 浅色页面：自动主题、键盘焦点、调试开关、手动深色 ----------
        try:
            ctx, pg = open_page(browser, "www.zhihu.com", LIGHT_HTML,
                                copy.deepcopy(DEFAULT_CONFIG))
            st = panel_state(pg)
            check("A1 浅色页面 auto 解析为浅色并写到宿主",
                  st["theme"] == "light" and st["colorScheme"] == "light", st)

            pg.evaluate("() => { document.body.style.background = '#111111'; document.body.style.color = '#eeeeee'; }")
            pg.wait_for_timeout(150)
            manual_dark = pg.evaluate("() => document.getElementById('wb-customizer-shadow-host').getAttribute('data-wb-theme')")
            check("A1b 站点动态切深色：auto 主题随页面背景同步", manual_dark == "dark", manual_dark)
            pg.evaluate("() => { document.body.style.background = '#ffffff'; document.body.style.color = '#111111'; }")
            pg.wait_for_timeout(150)
            manual_light = pg.evaluate("() => document.getElementById('wb-customizer-shadow-host').getAttribute('data-wb-theme')")
            check("A1c 站点动态切回浅色：auto 主题同步恢复", manual_light == "light", manual_light)

            open_panel(pg)
            st = panel_state(pg)
            check("A2 面板显示 auto 主题 / 调试未勾选 / 浅色背景",
                  st["themeSelect"] == "auto" and st["debugChecked"] is False
                  and st["panelBg"] == "rgb(255, 255, 255)", st)

            # 键盘 Tab 进入 Shadow DOM 面板，首个可聚焦按钮应有可见焦点轮廓
            focus = None
            for _ in range(12):
                pg.keyboard.press("Tab")
                info = pg.evaluate("""() => {
                  const host = document.getElementById('wb-customizer-shadow-host');
                  const ae = host.shadowRoot.activeElement;
                  if (!ae) return null;
                  const cs = getComputedStyle(ae);
                  return {
                    tag: ae.tagName,
                    act: ae.getAttribute('data-act') || ae.getAttribute('data-role') || '',
                    outlineStyle: cs.outlineStyle,
                    outlineWidth: cs.outlineWidth
                  };
                }""")
                if (info and info["tag"] in ("BUTTON", "A", "INPUT", "SELECT", "TEXTAREA")
                        and info["outlineStyle"] not in ("none", "")
                        and info["outlineWidth"] not in ("0px", "")):
                    focus = info
                    break
            check("A3 键盘 Tab 聚焦的面板按钮有 :focus-visible 轮廓",
                  bool(focus) and focus["outlineStyle"] == "solid"
                  and focus["outlineWidth"] == "2px", focus)

            # 打开调试日志并保存：立即写配置，wbDebug 立刻开始输出
            set_panel_and_save(pg, debug=True)
            st = panel_state(pg)
            saved = pg.evaluate("window.__store['wb_web_customizer_config_v2']")
            logs = pg.evaluate("window.__debugLogs")
            check("A4 打开调试日志并保存：写入配置且保存动作立即记日志",
                  st["debugChecked"] is True and saved["debug"] is True
                  and any("设置已保存" in s for s in logs), {"saved": saved["debug"], "logs": logs[:4]})

            # 停用知乎模块：生命周期输出「停用模块 zhihuWide」
            pg.evaluate("window.__debugLogs.length = 0")
            set_panel_and_save(pg, mod_enable=("zhihuWide", False))
            logs = pg.evaluate("window.__debugLogs")
            check("A5 调试开启时停用模块输出生命周期日志",
                  any("停用模块 zhihuWide" in s for s in logs), logs[:5])

            # 关闭调试后再启用模块：不再有调试输出
            set_panel_and_save(pg, debug=False)
            pg.evaluate("window.__debugLogs.length = 0")
            set_panel_and_save(pg, mod_enable=("zhihuWide", True))
            logs = pg.evaluate("window.__debugLogs")
            saved = pg.evaluate("window.__store['wb_web_customizer_config_v2']")
            check("A6 关闭调试日志后保存 / 模块激活均静默",
                  saved["debug"] is False and logs == [], logs)

            # 手动切深色：立即覆盖到已打开的面板
            set_panel_and_save(pg, theme="dark")
            st = panel_state(pg)
            saved = pg.evaluate("window.__store['wb_web_customizer_config_v2']")
            check("A7 手动选择深色主题：宿主属性与面板配色同步切换",
                  st["theme"] == "dark" and st["colorScheme"] == "dark"
                  and st["panelBg"] == "rgb(17, 24, 39)" and st["panelFg"] == "rgb(229, 231, 235)"
                  and saved["theme"] == "dark", st)

            set_panel_and_save(pg, theme="light")
            st = panel_state(pg)
            check("A8 手动切回浅色主题生效",
                  st["theme"] == "light" and st["panelBg"] == "rgb(255, 255, 255)", st)

            # 面板保存校验：越界数值被夹取到允许范围并提示修正项数，控件回填生效值
            pg.evaluate("""() => {
              const root = document.getElementById('wb-customizer-shadow-host').shadowRoot;
              const inp = root.querySelector(
                'input[data-mod-setting="zhihuWide"][data-setting-key="contentWidth"]');
              inp.value = '99999';
              root.querySelector('button[data-act="save"]').click();
            }""")
            pg.wait_for_timeout(150)
            st = pg.evaluate("""() => {
              const root = document.getElementById('wb-customizer-shadow-host').shadowRoot;
              const inp = root.querySelector(
                'input[data-mod-setting="zhihuWide"][data-setting-key="contentWidth"]');
              const toast = root.querySelector('.wb-toast');
              const cfg = window.__store['wb_web_customizer_config_v2'];
              return {
                saved: cfg.modules.zhihuWide.contentWidth,
                input: inp.value,
                toast: toast.textContent,
                shown: toast.classList.contains('show')
              };
            }""")
            check("A9 面板保存越界数值按范围夹取、回填并提示修正",
                  st == {"saved": 2000, "input": "2000",
                         "toast": "已按允许范围修正 1 项设置", "shown": True}, st)
            ferr = pg.evaluate("""() => {
              const root = document.getElementById('wb-customizer-shadow-host').shadowRoot;
              const inp = root.querySelector(
                'input[data-mod-setting="zhihuWide"][data-setting-key="contentWidth"]');
              const field = inp.closest('.wb-field');
              return {
                err: field.querySelector('[data-field-error]').textContent,
                has: field.classList.contains('has-error'),
                invalid: inp.getAttribute('aria-invalid')
              };
            }""")
            check("A10 字段级校验提示：越界保存后在字段下方显示修正说明",
                  "2000" in ferr["err"] and ferr["has"] and ferr["invalid"] == "true", ferr)
            ctx.close()
        except Exception as e:  # noqa: BLE001
            check("A 浅色页面界面偏好", False, repr(e))

        # ---------- B: 深色页面 auto 跟随页面；手动浅色覆盖 ----------
        try:
            ctx, pg = open_page(browser, "www.zhihu.com", DARK_HTML,
                                copy.deepcopy(DEFAULT_CONFIG))
            st = panel_state(pg)
            check("B1 深色页面 auto 跟随页面背景解析为深色",
                  st["theme"] == "dark" and st["colorScheme"] == "dark", st)

            open_panel(pg)
            st = panel_state(pg)
            check("B2 深色页面打开面板：auto 保持深色且面板底色为深色",
                  st["themeSelect"] == "auto" and st["panelBg"] == "rgb(17, 24, 39)", st)

            set_panel_and_save(pg, theme="light")
            st = panel_state(pg)
            saved = pg.evaluate("window.__store['wb_web_customizer_config_v2']")
            check("B3 深色页面手动选择浅色主题：覆盖自动判定",
                  st["theme"] == "light" and st["panelBg"] == "rgb(255, 255, 255)"
                  and saved["theme"] == "light", st)
            ctx.close()
        except Exception as e:  # noqa: BLE001
            check("B 深色页面主题", False, repr(e))

        # ---------- C: 调试开启时，知乎模块激活与共享几何命中输出日志 ----------
        try:
            cfg = copy.deepcopy(DEFAULT_CONFIG)
            cfg["debug"] = True
            ctx, pg = open_page(browser, "www.zhihu.com", ZH_HTML, cfg)
            pg.wait_for_function("""() => {
              const s = document.querySelector('.css-side');
              return s && getComputedStyle(s).display === 'none';
            }""")
            logs = pg.evaluate("window.__debugLogs")
            check("C1 调试开启时输出模块激活日志",
                  any("激活模块 zhihuWide" in s for s in logs), logs[:5])
            check("C2 调试开启时输出共享几何配对日志",
                  any("几何配对命中" in s for s in logs), logs[:5])
            ctx.close()
        except Exception as e:  # noqa: BLE001
            check("C 调试日志", False, repr(e))

        # ---------- E: 配置导出 / 导入 / 恢复默认 ----------
        try:
            ctx, pg = open_page(browser, "www.zhihu.com", LIGHT_HTML,
                                copy.deepcopy(DEFAULT_CONFIG))
            open_panel(pg)
            with pg.expect_download() as dl:
                pg.locator('button[data-act="config-export"]').click()
            exported = json.loads(Path(dl.value.path()).read_text(encoding="utf-8"))
            check("E1 导出配置：下载 web-customizer-config.json 且包含模块设置",
                  dl.value.suggested_filename == "web-customizer-config.json"
                  and exported["modules"]["zhihuWide"]["contentWidth"] == 850, exported.get("schema"))

            imp = {
                "schema": 2, "debug": True, "theme": "dark",
                "modules": {
                    "zhihuWide": {"enabled": True, "contentWidth": 777,
                                  "hideSideNav": False, "cardStyle": False}
                }
            }
            tmp = Path(tempfile.gettempdir()) / "wb-import-config.json"
            tmp.write_text(json.dumps(imp), encoding="utf-8")
            pg.once("dialog", lambda d: d.accept())
            pg.locator('input[data-role="config-import"]').set_input_files(str(tmp))
            pg.wait_for_timeout(350)
            saved = pg.evaluate("window.__store['wb_web_customizer_config_v2']")
            st = panel_state(pg)
            check("E2 导入配置：归一化写回并同步主题 / 面板控件",
                  saved["theme"] == "dark" and saved["debug"] is True
                  and saved["modules"]["zhihuWide"]["contentWidth"] == 777
                  and saved["modules"]["zhihuWide"]["hideSideNav"] is False
                  and st["themeSelect"] == "dark" and st["debugChecked"] is True,
                  saved["modules"]["zhihuWide"])

            pg.once("dialog", lambda d: d.accept())
            pg.locator('button[data-act="config-reset"]').click()
            pg.wait_for_timeout(350)
            saved = pg.evaluate("window.__store['wb_web_customizer_config_v2']")
            check("E3 恢复默认：清空自定义设置并回填默认值",
                  saved["theme"] == "auto" and saved["debug"] is False
                  and saved["modules"]["zhihuWide"]["contentWidth"] == 850
                  and saved["modules"]["zhihuWide"]["hideSideNav"] is True,
                  saved["modules"]["zhihuWide"])

            big = Path(tempfile.gettempdir()) / "wb-import-too-big.json"
            big.write_text("{\"x\":\"" + ("a" * (1024 * 1024 + 32)) + "\"}", encoding="utf-8")
            pg.locator('input[data-role="config-import"]').set_input_files(str(big))
            pg.wait_for_timeout(250)
            st = pg.evaluate("""() => {
              const root = document.getElementById('wb-customizer-shadow-host').shadowRoot;
              const t = root.querySelector('.wb-toast');
              return {toast: t ? t.textContent : '', saved: window.__store['wb_web_customizer_config_v2'].theme};
            }""")
            check("E4 导入校验：超过 1 MB 的配置文件被拒绝且不覆盖当前配置",
                  "超过 1 MB" in st["toast"] and st["saved"] == "auto", st)

            bad = Path(tempfile.gettempdir()) / "wb-import-bad-shape.json"
            bad.write_text(json.dumps({"schema": 2, "modules": []}), encoding="utf-8")
            pg.once("dialog", lambda d: d.accept())
            pg.locator('input[data-role="config-import"]').set_input_files(str(bad))
            pg.wait_for_timeout(300)
            st = pg.evaluate("""() => {
              const root = document.getElementById('wb-customizer-shadow-host').shadowRoot;
              const t = root.querySelector('.wb-toast');
              const overlay = root.querySelector('.wb-overlay');
              return {
                toast: t ? t.textContent : '',
                savedTheme: window.__store['wb_web_customizer_config_v2'].theme,
                open: !!overlay && overlay.classList.contains('open')
              };
            }""")
            check("E5 导入校验：modules 结构非法被拒绝并给出明确原因",
                  "modules 字段应为对象" in st["toast"] and st["savedTheme"] == "auto"
                  and st["open"], st)

            pg.evaluate("""() => {
              const root = document.getElementById('wb-customizer-shadow-host').shadowRoot;
              const overlay = root.querySelector('.wb-overlay');
              overlay.dispatchEvent(new KeyboardEvent('keydown', {key: 'Escape', bubbles: true}));
            }""")
            pg.wait_for_timeout(120)
            opened = pg.evaluate("""() => {
              const root = document.getElementById('wb-customizer-shadow-host').shadowRoot;
              const overlay = root.querySelector('.wb-overlay');
              return !!overlay && overlay.classList.contains('open');
            }""")
            check("E6 Esc 可关闭设置面板", opened is False, opened)

            pg.evaluate("() => { window.GM_setValue = function () { throw new Error('quota full'); }; }")
            open_panel(pg)
            set_panel_and_save(pg, theme="dark")
            st = pg.evaluate("""() => {
              const root = document.getElementById('wb-customizer-shadow-host').shadowRoot;
              const t = root.querySelector('.wb-toast');
              const hint = root.querySelector('[data-role="foot-hint"]');
              return {
                toast: t ? t.textContent : '',
                dirty: !!(hint && hint.classList.contains('dirty'))
              };
            }""")
            check("E7 配置写入失败：提示用户且保持未保存状态",
                  "写入存储失败" in st["toast"] and st["dirty"], st)
            ctx.close()
        except Exception as e:  # noqa: BLE001
            check("E 配置备份与重置", False, repr(e))

        # ---------- F: 面板交互（本站模块 / 折叠 / 搜索 / 黑名单标签 / 模块重置） ----------
        try:
            ctx, pg = open_page(browser, "www.zhihu.com", ZH_HTML,
                                copy.deepcopy(DEFAULT_CONFIG))
            open_panel(pg)
            st = pg.evaluate("""() => {
              const root = document.getElementById('wb-customizer-shadow-host').shadowRoot;
              const vis = (id) => {
                const sec = root.querySelector('section[data-module="' + id + '"]');
                return !!sec && !sec.hidden;
              };
              return {
                site: { zhihu: vis('zhihuWide') },
                hasBack: !!root.querySelector('section[data-module="backToTop"]'),
                hasBili: !!root.querySelector('section[data-module="biliRandom"]'),
                summary: root.querySelector('[data-role="panel-summary"]').textContent
              };
            }""")
            check("F1 独立脚本只包含自身模块，头部显示本站生效摘要",
                  st["site"] == {"zhihu": True} and not st["hasBack"] and not st["hasBili"]
                  and st["summary"] == "本站生效 1 / 1", st)

            pg.locator('button[data-act="toggle:zhihuWide"]').click()
            pg.wait_for_timeout(120)
            st = pg.evaluate("""() => {
              const root = document.getElementById('wb-customizer-shadow-host').shadowRoot;
              const sec = root.querySelector('section[data-module="zhihuWide"]');
              return {
                bodyHidden: sec.querySelector('[data-role="mod-body"]').hidden,
                expanded: sec.querySelector('.wb-mod-toggle').getAttribute('aria-expanded')
              };
            }""")
            check("F2 模块卡片可折叠", st["bodyHidden"] and st["expanded"] == "false", st)

            search = pg.locator('input[data-role="panel-search"]')
            search.fill("知乎")
            pg.wait_for_timeout(120)
            st = pg.evaluate("""() => {
              const root = document.getElementById('wb-customizer-shadow-host').shadowRoot;
              const sec = root.querySelector('section[data-module="zhihuWide"]');
              return {
                visible: !!sec && !sec.hidden,
                bodyHidden: sec.querySelector('[data-role="mod-body"]').hidden
              };
            }""")
            search.fill("雪球")
            pg.wait_for_timeout(120)
            hidden = pg.evaluate("""() => {
              const root = document.getElementById('wb-customizer-shadow-host').shadowRoot;
              const sec = root.querySelector('section[data-module="zhihuWide"]');
              return !sec || sec.hidden;
            }""")
            check("F3 搜索命中当前模块并自动展开，不匹配时隐藏",
                  st["visible"] and not st["bodyHidden"] and hidden, {"match": st, "hidden": hidden})
            search.fill("")
            pg.wait_for_timeout(80)

            # 黑名单标签在通用回到顶部脚本中验证：输入回车添加、点击 × 移除
            ctx_bt, pg_bt = open_page(browser, "example.com", LIGHT_HTML,
                                      copy.deepcopy(DEFAULT_CONFIG))
            open_panel(pg_bt)
            tag_input = pg_bt.locator('input[data-role="blacklist-input"][data-for="backToTop"]')
            tag_input.fill("example.com")
            tag_input.press("Enter")
            pg_bt.wait_for_timeout(100)
            tag_count = pg_bt.evaluate("""() => {
              const root = document.querySelector(
                '[id^="wb-customizer-shadow-host"]').shadowRoot;
              return root.querySelectorAll('[data-role="blacklist-tags"][data-for="backToTop"] .wb-tag').length;
            }""")
            pg_bt.locator('[data-role="blacklist-tags"][data-for="backToTop"] .wb-tag-x').click()
            pg_bt.wait_for_timeout(100)
            tag_after = pg_bt.evaluate("""() => {
              const root = document.querySelector(
                '[id^="wb-customizer-shadow-host"]').shadowRoot;
              return {
                tags: root.querySelectorAll('[data-role="blacklist-tags"][data-for="backToTop"] .wb-tag').length,
                text: root.querySelector('textarea[data-mod-blacklist="backToTop"]').value
              };
            }""")
            ctx_bt.close()
            check("F4 黑名单支持标签添加与移除并同步多行文本",
                  tag_count == 1 and tag_after["tags"] == 0 and tag_after["text"] == "",
                  {"count": tag_count, "after": tag_after})

            # 搜索清除后会恢复原折叠状态，展开模块卡片以继续操作内部控件
            pg.evaluate("""() => {
              const root = document.getElementById('wb-customizer-shadow-host').shadowRoot;
              const sec = root.querySelector('section[data-module="zhihuWide"]');
              if (sec.querySelector('[data-role="mod-body"]').hidden) {
                sec.querySelector('.wb-mod-toggle').click();
              }
            }""")
            pg.wait_for_timeout(100)

            # 单模块恢复默认：只改控件并标记未保存
            pg.evaluate("""() => {
              const root = document.getElementById('wb-customizer-shadow-host').shadowRoot;
              const inp = root.querySelector(
                'input[data-mod-setting="zhihuWide"][data-setting-key="contentWidth"]');
              inp.value = '500';
              inp.dispatchEvent(new Event('input', { bubbles: true }));
            }""")
            pg.locator('button[data-act="reset-module:zhihuWide"]').click()
            pg.wait_for_timeout(100)
            st = pg.evaluate("""() => {
              const root = document.getElementById('wb-customizer-shadow-host').shadowRoot;
              return {
                val: root.querySelector(
                  'input[data-mod-setting="zhihuWide"][data-setting-key="contentWidth"]').value,
                dirty: root.querySelector('[data-role="foot-hint"]').classList.contains('dirty')
              };
            }""")
            check("F5 恢复本模块默认回填默认值并标记未保存",
                  st["val"] == "850" and st["dirty"] is True, st)

            # 输入越界即时提示、改回合法值后清除
            live = pg.evaluate("""() => {
              const root = document.getElementById('wb-customizer-shadow-host').shadowRoot;
              const inp = root.querySelector(
                'input[data-mod-setting="zhihuWide"][data-setting-key="contentWidth"]');
              const field = inp.closest('.wb-field');
              inp.value = '99999';
              inp.dispatchEvent(new Event('input', { bubbles: true }));
              const bad = {
                err: field.querySelector('[data-field-error]').textContent,
                has: field.classList.contains('has-error')
              };
              inp.value = '900';
              inp.dispatchEvent(new Event('input', { bubbles: true }));
              return {
                bad: bad,
                goodErr: field.querySelector('[data-field-error]').textContent,
                goodHas: field.classList.contains('has-error')
              };
            }""")
            check("F6 字段级即时校验：输入越界显示提示，改回合法值后清除",
                  "最大 2000" in live["bad"]["err"] and live["bad"]["has"]
                  and live["goodErr"] == "" and not live["goodHas"], live)

            icons = pg.evaluate("""() => {
              const root = document.getElementById('wb-customizer-shadow-host').shadowRoot;
              const nodes = Array.from(root.querySelectorAll('.wb-mod-icon'));
              return {
                count: nodes.length,
                svgs: nodes.filter(n => n.querySelector('svg')).length,
                texts: nodes.map(n => n.textContent.trim()).filter(Boolean)
              };
            }""")
            check("F7 统一 SVG 图标：模块徽章全部为内联 svg 且无 emoji 文本",
                  icons["count"] == 1 and icons["svgs"] == icons["count"]
                  and icons["texts"] == [], icons)

            chrome = pg.evaluate("""() => {
              const root = document.getElementById('wb-customizer-shadow-host').shadowRoot;
              const toggles = Array.from(root.querySelectorAll('.wb-mod-toggle'));
              const t = toggles[0];
              const tcs = getComputedStyle(t);
              const seg = getComputedStyle(root.querySelector('.wb-seg-btn'));
              const link = getComputedStyle(root.querySelector('.wb-link-btn'));
              return {
                count: toggles.length,
                svgs: toggles.filter(n => n.querySelector('svg')).length,
                texts: toggles.map(n => n.textContent.trim()).filter(Boolean),
                border: tcs.borderTopWidth, padding: tcs.paddingLeft,
                w: tcs.width, h: tcs.height,
                segBorder: seg.borderTopWidth, segRadius: seg.borderRadius,
                linkBorderColor: link.borderTopColor
              };
            }""")
            check("F8 折叠箭头为无边框 SVG 图标，分段/链接按钮变体样式不被基础按钮覆盖",
                  chrome["count"] == 1 and chrome["svgs"] == chrome["count"]
                  and chrome["texts"] == []
                  and chrome["border"] == "0px" and chrome["padding"] == "0px"
                  and chrome["w"] == "26px" and chrome["h"] == "26px"
                  and chrome["segBorder"] == "0px" and chrome["segRadius"] == "6px"
                  and chrome["linkBorderColor"] in ("rgba(0, 0, 0, 0)", "transparent"), chrome)
            ctx.close()
        except Exception as e:  # noqa: BLE001
            check("F 面板交互", False, repr(e))

        check("D1 无未捕获页面异常", len(errors) == 0, errors[:3])
    finally:
        browser.close()

sys.exit(summary(results))
