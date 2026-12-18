/* 雪球横向偏移诊断：页面整体向右偏移时，F12 → Console 粘贴执行，结果自动复制到剪贴板 */
(function () {
  function pick(sel) {
    var out = [];
    var list = document.querySelectorAll(sel);
    for (var i = 0; i < list.length && out.length < 8; i++) {
      var el = list[i], r = el.getBoundingClientRect();
      if (r.width < 1 && r.height < 1) continue;
      out.push(geo(el));
    }
    return out;
  }
  function geo(el) {
    var r = el.getBoundingClientRect(), cs = getComputedStyle(el);
    return {
      tag: el.tagName,
      cls: String(el.className || "").slice(0, 120),
      x: Math.round(r.left), y: Math.round(r.top),
      w: Math.round(r.width), h: Math.round(r.height),
      display: cs.display, position: cs.position, float: cs.cssFloat,
      width: cs.width, maxWidth: cs.maxWidth, minWidth: cs.minWidth,
      margin: cs.margin, padding: cs.padding, boxSizing: cs.boxSizing,
      flex: cs.flex, justify: cs.justifyContent, alignItems: cs.alignItems,
      transform: cs.transform, overflowX: cs.overflowX,
      parent: el.parentElement ? String(el.parentElement.className || "").slice(0, 80) : "",
      mark: ["data-wb-xq-scope", "data-wb-xq-side", "data-wb-xq-main", "data-wb-xq-done"]
        .filter(function (a) { return el.hasAttribute(a); }).join(",")
    };
  }
  function chain(el) {
    var out = [];
    for (var i = 0; el && el !== document.body && i < 9; i++, el = el.parentElement) {
      var g = geo(el);
      g.children = el.children.length;
      g.firstChildCls = el.firstElementChild ? String(el.firstElementChild.className || "").slice(0, 60) : "";
      g.lastChildCls = el.lastElementChild ? String(el.lastElementChild.className || "").slice(0, 60) : "";
      out.push(g);
    }
    return out;
  }
  var anchor = document.querySelector(
    '[class*="user__col--middle"],[class*="home__col--lf"],[class*="article__container"]' +
    ',[class*="profiles__main"]:not([class*="container"]),[class*="stock__main"]');
  var out = {
    url: location.href,
    viewport: {
      iw: innerWidth, ih: innerHeight, dpr: devicePixelRatio,
      docCW: document.documentElement.clientWidth,
      docSW: document.documentElement.scrollWidth,
      bodySW: document.body.scrollWidth,
      scrollX: scrollX, scrollY: scrollY
    },
    styles: {
      wide: (document.getElementById("wb-xq-wide-style") || {}).textContent || "",
      dyn: (document.getElementById("wb-xq-wide-dyn") || {}).textContent || "",
      nav: !!document.getElementById("wb-xq-nav-style")
    },
    cols: {
      left: pick('[class*="user__col--left"],[class*="user__col--lf"]'),
      middle: pick('[class*="user__col--middle"],[class*="home__col--lf"],[class*="article__container"],[class*="profiles__main"]:not([class*="container"]),[class*="stock__main"]'),
      right: pick('[class*="user__col--right"],[class*="user__col--rt"],[class*="home__col--rt"],[class*="profiles__side"],[class*="stock__side"]'),
      containers: pick('[class*="user__container"],[class*="AnonymousHome_container"],[class*="profiles__main__container"],[class*="article_out_container"]'),
      scoped: pick("[data-wb-xq-scope]"),
      marks: pick("[data-wb-xq-main],[data-wb-xq-side],[data-wb-xq-done]")
    },
    chain: anchor ? chain(anchor) : []
  };
  var json = JSON.stringify(out, null, 1);
  console.log(json);
  try { copy(json); console.log("%c✓ 已复制到剪贴板，直接粘贴回对话即可", "color:green"); }
  catch (e) { console.log("copy() 不可用，请手动复制上方 JSON"); }
})();
