"""知乎净化与内容过滤冒烟回归（`npm run test:browser`）。

覆盖：展开问题描述、未登录弹窗移除、搜索净化、高亮链接还原、站外直链、
本地屏蔽用户 / 关键词 / 类别、评论折叠与点击显示、列表面板设置、模块停用后
恢复原页面，以及自动收起 / 两侧快捷收起在搜索页的覆盖。
"""
import copy
import json
import sys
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

QUESTION_HTML = """<!doctype html><html><head><meta charset="utf-8"><style>
html,body{margin:0;font:14px/1.5 sans-serif}
.QuestionPage{width:900px;margin:0 auto}
.List-item,.SearchResult-Card,.TopstoryItem,.HotItem{border:1px solid #ddd;margin:8px 0;padding:8px}
.Modal-wrapper{position:fixed;inset:0;background:rgba(0,0,0,.2)}
.signFlowModal{width:300px;margin:80px auto;background:#fff;padding:12px}
</style></head><body>
<header class="LeanAppHeaderBar">
  <a href="/">知乎</a>
  <div class="SearchBar"><div class="SearchBar-input">
    <input id="search-input" placeholder="搜索你感兴趣的内容">
  </div></div>
  <button type="button" class="AppHeader-login" id="login-entry">登录/注册</button>
</header>
<div class="QuestionPage">
  <div class="QuestionHeader">
    <h1>测试问题</h1>
    <div class="QuestionRichText QuestionRichText--collapsed" id="desc">
      <span>问题长描述</span>
      <button type="button" class="Button QuestionRichText-more" id="desc-more">展开</button>
    </div>
  </div>
  <div class="Question-mainColumn">
    <div class="Question-mainColumnLogin" id="login-prompt">登录后查看更多</div>
    <div class="List">
      <div class="List-item" id="ans-user">
        <div class="ContentItem AnswerItem">
          <div class="ContentItem-meta"><div class="AuthorInfo"><div class="AuthorInfo-name">
            <a class="UserLink-link" href="/people/alice"><img class="Avatar" alt=""></a>
            <a class="UserLink-link" href="/people/alice">Alice</a>
          </div></div></div>
          <h2 class="ContentItem-title"><a href="/question/123/answer/1">正常标题 A</a></h2>
        </div>
      </div>
      <div class="List-item" id="ans-keyword">
        <div class="ContentItem AnswerItem">
          <div class="ContentItem-meta"><div class="AuthorInfo"><div class="AuthorInfo-name">
            <a class="UserLink-link" href="/people/bob">Bob</a>
          </div></div></div>
          <h2 class="ContentItem-title"><a href="/question/123/answer/2">包含屏蔽词的标题</a></h2>
        </div>
      </div>
      <div class="List-item" id="ans-video">
        <div class="ContentItem AnswerItem">
          <div class="ContentItem-meta"><div class="AuthorInfo"><div class="AuthorInfo-name">
            <a class="UserLink-link" href="/people/bob">Bob</a>
          </div></div></div>
          <h2 class="ContentItem-title"><a href="/zvideo/123">视频条目</a></h2>
        </div>
      </div>
      <div class="List-item" id="ans-article">
        <div class="ContentItem AnswerItem">
          <div class="ContentItem-meta"><div class="AuthorInfo"><div class="AuthorInfo-name">
            <a class="UserLink-link" href="/people/bob">Bob</a>
          </div></div></div>
          <h2 class="ContentItem-title"><a href="https://zhuanlan.zhihu.com/p/123">文章条目</a></h2>
        </div>
      </div>
      <div class="List-item" id="ans-pin">
        <div class="ContentItem PinItem">
          <div class="ContentItem-meta"><div class="AuthorInfo"><div class="AuthorInfo-name">
            <a class="UserLink-link" href="/people/bob">Bob</a>
          </div></div></div>
          <h2 class="ContentItem-title"><a href="/pin/123">想法条目</a></h2>
        </div>
      </div>
      <div class="List-item" id="ans-yanxuan">
        <div class="ContentItem AnswerItem">
          <div class="ContentItem-meta"><div class="AuthorInfo"><div class="AuthorInfo-name">
            <a class="UserLink-link" href="/people/bob">Bob</a>
          </div></div></div>
          <h2 class="ContentItem-title"><a href="/question/123/answer/3">盐选条目</a></h2>
          <div class="KfeCollection-PurchaseBtn">付费</div>
        </div>
      </div>
      <div class="List-item" id="ans-keep">
        <div class="ContentItem AnswerItem">
          <div class="ContentItem-meta"><div class="AuthorInfo"><div class="AuthorInfo-name">
            <a class="UserLink-link" href="/people/carol">Carol</a>
          </div></div></div>
          <h2 class="ContentItem-title"><a href="/question/123/answer/4">保留条目</a></h2>
          <div class="Comments-container">
            <div class="CommentItemV2" id="comment-ad">
              <div class="CommentItemV2-meta"><a class="UserLink-link" href="/people/dave">Dave</a></div>
              <div class="CommentContent" id="comment-ad-content">这里包含广告词推荐</div>
            </div>
            <div class="CommentItemV2" id="comment-alice">
              <div class="CommentItemV2-meta"><a class="UserLink-link" href="/people/alice">Alice</a></div>
              <div class="CommentContent" id="comment-alice-content">Alice 的评论</div>
            </div>
            <div class="CommentItemV2" id="comment-plain">
              <div class="CommentItemV2-meta"><a class="UserLink-link" href="/people/eve">Eve</a></div>
              <div class="CommentContent" id="comment-plain-content">普通评论</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</div>
<div class="Modal-wrapper" id="sign-wrap">
  <div class="signFlowModal" id="sign-modal">
    <button type="button" class="Modal-closeButton" id="sign-close">关闭</button>
  </div>
</div>
<p><a class="external" id="direct-link" href="https://link.zhihu.com/?target=https%3A%2F%2Fexample.com%2Fa%3Fb%3D1">外链</a></p>
<p><span><a id="zhida-link" data-za-not-track-link href="https://zhida.zhihu.com/search?q=abc">高亮词</a></span></p>
<script>
window.__descClicks = 0;
window.__loginCloseClicks = 0;
var descMore = document.getElementById('desc-more');
if (descMore) descMore.addEventListener('click', function () {
  window.__descClicks++;
  this.setAttribute('data-expanded', '1');
  this.textContent = '收起';
});
var signClose = document.getElementById('sign-close');
if (signClose) signClose.addEventListener('click', function () {
  window.__loginCloseClicks++;
});
</script>
</body></html>"""

LOGGED_IN_HTML = QUESTION_HTML.replace(
    '<button type="button" class="AppHeader-login" id="login-entry">登录/注册</button>',
    '<div class="AppHeader-profile"><div class="AppHeader-menu">已登录用户</div></div>',
).replace(
    '<div class="Modal-wrapper" id="sign-wrap">\n'
    '  <div class="signFlowModal" id="sign-modal">\n'
    '    <button type="button" class="Modal-closeButton" id="sign-close">关闭</button>\n'
    '  </div>\n'
    '</div>\n',
    "",
)

ENHANCE_HTML = """<!doctype html><html><head><meta charset="utf-8"><style>
html,body{margin:0;font:14px/1.5 sans-serif}
.QuestionPage{width:900px;margin:0 auto}
.TopstoryItem,.List-item{border:1px solid #ddd;margin:8px 0;padding:8px}
.ContentItem-meta{display:flex;align-items:center;gap:8px}
</style></head><body>
<header class="LeanAppHeaderBar"><div class="AppHeader-profile"><div class="AppHeader-menu">已登录用户</div></div></header>
<div class="QuestionPage">
  <script id="js-initialData" type="application/json">{"initialState":{"entities":{"questions":{"123":{"author":{"name":"Alice","url":"/people/alice","avatarUrl":""},"createdTime":1767072000,"updatedTime":1767158400}}}}}</script>
  <div class="QuestionHeader">
    <div class="QuestionHeader-topics"><span>测试话题</span></div>
    <h1>测试问题</h1>
  </div>
  <div class="Question-mainColumn">
    <div class="List-item" id="item-question">
      <div class="ContentItem AnswerItem">
        <div class="ContentItem-meta"><div class="AuthorInfo">作者</div></div>
        <h2 class="ContentItem-title"><a href="/question/123/answer/1">问题条目</a></h2>
        <div class="ContentItem-time"><a href="/question/123/answer/1" data-tooltip="发布于 2025-12-30 12:00">发布于 12:00</a></div>
      </div>
    </div>
    <div class="TopstoryItem" id="item-article">
      <div class="ContentItem ArticleItem">
        <div class="ContentItem-meta"><div class="AuthorInfo">作者</div></div>
        <h2 class="ContentItem-title"><a href="https://zhuanlan.zhihu.com/p/123">文章条目</a></h2>
        <div class="ContentItem-time"><a href="https://zhuanlan.zhihu.com/p/123" data-tooltip="发布于 2025-12-30 12:00">发布于 12:00</a></div>
      </div>
    </div>
    <div class="TopstoryItem" id="item-video">
      <div class="ContentItem VideoItem">
        <h2 class="ContentItem-title"><a href="/zvideo/123">视频条目</a></h2>
      </div>
    </div>
    <div class="TopstoryItem" id="item-pin">
      <div class="ContentItem PinItem">
        <h2 class="ContentItem-title"><a href="/pin/123">想法条目</a></h2>
      </div>
    </div>
    <div class="TopstoryItem" id="item-collapse">
      <div class="RichContent"><div class="RichContent-inner">正文</div>
        <div class="ContentItem-actions">
          <button type="button" id="retract-all" data-zop-retract-question>收起</button>
          <button type="button" id="collapse-comment">收起评论</button>
        </div>
      </div>
    </div>
  </div>
</div>
<div class="Modal-wrapper" id="floating-comment">
  <div class="Comments-container"><div class="CommentItem">悬浮评论</div></div>
  <button type="button" id="floating-close">关闭</button>
</div>
<script>
window.__collapseClicks = [];
document.getElementById('retract-all').addEventListener('click', function () {
  window.__collapseClicks.push('answer');
  document.querySelector('.RichContent').classList.add('is-collapsed');
});
document.getElementById('collapse-comment').addEventListener('click', function () {
  window.__collapseClicks.push('comment');
  this.textContent = '展开评论';
});
document.getElementById('floating-close').addEventListener('click', function () {
  window.__collapseClicks.push('floating');
  document.getElementById('floating-comment').style.display = 'none';
});
</script>
</body></html>"""

SEARCH_HTML = """<!doctype html><html><head><meta charset="utf-8"><style>
html,body{margin:0;font:14px/1.5 sans-serif}
.List-item,.SearchResult-Card,.Card{border:1px solid #ddd;margin:8px 0;padding:8px}
.SearchMain{min-height:700px;position:relative}
</style></head><body>
<header class="LeanAppHeaderBar">
  <div class="SearchBar"><div class="SearchBar-input"><input id="search-input" placeholder="搜索你感兴趣的内容"></div></div>
  <div class="AppHeader-profile"><div class="AppHeader-menu">已登录用户</div></div>
</header>
<main class="App-main">
  <div class="SearchMain" id="search-main">
    <div class="AutoComplete-group">
      <div class="SearchBar-label" id="hot-search-label">热门搜索</div>
      <div id="AutoComplete2-topSearch-x">推荐搜索</div>
    </div>
    <div class="Card" id="relevant-box"><div class="RelevantQuery">相关搜索</div></div>
    <div class="SearchResult-Card" id="search-keep">
      <div class="ContentItem">
        <div class="ContentItem-meta"><div class="AuthorInfo"><div class="AuthorInfo-name">
          <a class="UserLink-link" href="/people/bob">Bob</a>
        </div></div></div>
        <h2 class="ContentItem-title"><a href="/question/1">保留搜索结果</a></h2>
        <div class="RichContent">
          <div class="RichContent-inner">搜索结果正文</div>
          <div class="ContentItem-actions">
            <button type="button" id="search-retract" data-zop-retract-question>收起</button>
          </div>
        </div>
      </div>
    </div>
    <div class="SearchResult-Card" id="search-alice">
      <div class="ContentItem">
        <div class="ContentItem-meta"><div class="AuthorInfo"><div class="AuthorInfo-name">
          <a class="UserLink-link" href="/people/alice">Alice</a>
        </div></div></div>
        <h2 class="ContentItem-title"><a href="/question/2">Alice 的搜索结果</a></h2>
      </div>
    </div>
    <div class="SearchResult-Card" id="search-keyword">
      <div class="ContentItem">
        <div class="ContentItem-meta"><div class="AuthorInfo"><div class="AuthorInfo-name">
          <a class="UserLink-link" href="/people/bob">Bob</a>
        </div></div></div>
        <h2 class="ContentItem-title"><a href="/question/3">屏蔽词搜索结果</a></h2>
      </div>
    </div>
    <div class="SearchResult-Card" id="search-video">
      <div class="ContentItem">
        <h2 class="ContentItem-title"><a href="/zvideo/123">视频搜索结果</a></h2>
      </div>
    </div>
    <div class="SearchResult-Card" id="search-article">
      <div class="ContentItem">
        <h2 class="ContentItem-title"><a href="https://zhuanlan.zhihu.com/p/123">文章搜索结果</a></h2>
      </div>
    </div>
    <div class="SearchResult-Card" id="search-market">
      <div class="ContentItem">
        <h2 class="ContentItem-title"><a href="https://www.zhihu.com/market/paid_magazine/123">杂志推广</a></h2>
      </div>
    </div>
  </div>
</main>
<script>
window.__searchCollapseClicks = 0;
document.getElementById('search-retract').addEventListener('click', function () {
  window.__searchCollapseClicks++;
});
</script>
</body></html>"""

FOLLOW_HTML = """<!doctype html><html><head><meta charset="utf-8"><style>
html,body{margin:0;font:14px/1.5 sans-serif}
.TopstoryItem{border:1px solid #ddd;margin:8px 0;padding:8px}
</style></head><body>
<header class="LeanAppHeaderBar"><div class="AppHeader-profile"><div class="AppHeader-menu">已登录用户</div></div></header>
<div class="Topstory-mainColumn">
  <div class="Card TopstoryItem TopstoryItem-isFollow" id="follow-agree">
    <div class="FeedSource-byline">赞同了回答</div>
    <div class="ContentItem"><h2 class="ContentItem-title"><a href="/question/1/answer/1">赞同动态</a></h2></div>
  </div>
  <div class="Card TopstoryItem TopstoryItem-isFollow" id="follow-answer">
    <div class="FeedSource-byline">回答了问题</div>
    <div class="ContentItem AnswerItem"><h2 class="ContentItem-title"><a href="/question/1/answer/2">正常回答动态</a></h2></div>
  </div>
  <div class="Card TopstoryItem TopstoryItem-isFollow" id="follow-question">
    <div class="ContentItem QuestionItem"><h2 class="ContentItem-title"><a href="/question/2">关注的问题动态</a></h2></div>
  </div>
</div>
</body></html>"""

HOT_HTML = """<!doctype html><html><head><meta charset="utf-8"><style>
html,body{margin:0;font:14px/1.5 sans-serif}
.HotItem{border:1px solid #ddd;margin:8px 0;padding:8px}
</style></head><body>
<header class="LeanAppHeaderBar"><div class="AppHeader-profile"><div class="AppHeader-menu">已登录用户</div></div></header>
<div class="HotList"><div class="HotList-list">
  <div class="HotItem" id="hot-question"><div class="HotItem-content"><a href="https://www.zhihu.com/question/123">问题热榜</a></div></div>
  <div class="HotItem" id="hot-article"><div class="HotItem-content"><a href="https://zhuanlan.zhihu.com/p/123">文章热榜</a></div></div>
  <div class="HotItem" id="hot-ad"><div class="HotItem-content"><a href="https://ads.example.com/x">广告热榜</a></div></div>
</div></div>
</body></html>"""

results, check = make_checker()
errors = []


def open_page(browser, path, html, cfg, width=1200, height=900):
    ctx = browser.new_context(viewport={"width": width, "height": height})
    ctx.add_init_script(GM_STUBS)
    ctx.add_init_script(
        "window.__gmMenu = {};"
        "window.GM_registerMenuCommand = function (n, fn) { window.__gmMenu[n] = fn; };"
    )
    ctx.add_init_script(
        "window.__store['wb_web_customizer_config_v2'] = %s;"
        % json.dumps(cfg, ensure_ascii=False)
    )

    def handle(route):
        if route.request.url.endswith("/us.js"):
            script = Path(script_path_for_host("www.zhihu.com")).read_text(encoding="utf-8")
            route.fulfill(status=200, content_type="application/javascript; charset=utf-8", body=script)
        else:
            route.fulfill(status=200, content_type="text/html; charset=utf-8", body=html)

    ctx.route("https://www.zhihu.com/**", handle)
    pg = ctx.new_page()
    pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.goto("https://www.zhihu.com%s" % path, wait_until="load")
    pg.add_script_tag(url="https://www.zhihu.com/us.js")
    pg.wait_for_timeout(250)
    return ctx, pg


def set_module_enabled(pg, enabled):
    pg.evaluate(
        """(on) => {
          window.__gmMenu['⚙️ 设置 / 管理黑名单']();
          const root = document.querySelector('[id^="wb-customizer-shadow-host"]').shadowRoot;
          const cb = root.querySelector('input[data-mod-enable="zhihuWide"]');
          cb.checked = on;
          cb.dispatchEvent(new Event('change', { bubbles: true }));
          root.querySelector('button[data-act="save"]').click();
        }""",
        enabled,
    )
    pg.wait_for_timeout(300)


def save_list_settings(pg, values):
    pg.evaluate(
        """(values) => {
          window.__gmMenu['⚙️ 设置 / 管理黑名单']();
          const root = document.querySelector('[id^="wb-customizer-shadow-host"]').shadowRoot;
          for (const key of Object.keys(values)) {
            const el = root.querySelector(
              'textarea[data-mod-setting="zhihuWide"][data-setting-key="' + key + '"]');
            el.value = values[key];
            el.dispatchEvent(new Event('input', { bubbles: true }));
            el.dispatchEvent(new Event('change', { bubbles: true }));
          }
          root.querySelector('button[data-act="save"]').click();
        }""",
        values,
    )
    pg.wait_for_timeout(300)


def close_panel(pg):
    pg.evaluate(
        """() => {
          const host = document.querySelector('[id^="wb-customizer-shadow-host"]');
          if (!host) return;
          const close = host.shadowRoot.querySelector('button[data-act="close"]');
          if (close) close.click();
        }"""
    )
    pg.wait_for_timeout(100)


def displays(pg, ids):
    return pg.evaluate(
        """(ids) => {
          const out = {};
          for (const id of ids) {
            const el = document.getElementById(id);
            out[id] = el ? getComputedStyle(el).display : null;
          }
          return out;
        }""",
        ids,
    )


with sync_playwright() as p:
    browser = launch(p)
    try:
        # ---------- A: 净化、过滤、评论折叠、停用还原 ----------
        try:
            cfg = copy.deepcopy(DEFAULT_CONFIG)
            cfg["modules"]["zhihuWide"].update(
                autoCollapseAnswers=False,
                expandQuestionDescription=True,
                directExternalLinks=True,
                blockedUsers=["Alice"],
                blockedKeywords=["屏蔽词", "广告词"],
                blockVideo=True,
                blockArticles=True,
                blockPins=True,
                blockYanXuan=True,
            )
            ctx, pg = open_page(browser, "/question/123", QUESTION_HTML, cfg)
            pg.wait_for_timeout(250)
            st = pg.evaluate(
                """() => {
                  const disp = (id) => getComputedStyle(document.getElementById(id)).display;
                  const root = document.documentElement;
                  const direct = document.getElementById('direct-link');
                  const zhida = document.getElementById('zhida-link');
                  const search = document.getElementById('search-input');
                  const modal = document.getElementById('sign-modal');
                  const wrap = document.getElementById('sign-wrap');
                  const prompt = document.getElementById('login-prompt');
                  const comment = document.getElementById('comment-ad-content');
                  const toggle = comment.previousElementSibling;
                  return {
                    hidden: {
                      user: disp('ans-user'), keyword: disp('ans-keyword'),
                      video: disp('ans-video'), article: disp('ans-article'),
                      pin: disp('ans-pin'), yanxuan: disp('ans-yanxuan'),
                      commentUser: disp('comment-alice')
                    },
                    keep: disp('ans-keep'),
                    plainComment: disp('comment-plain-content'),
                    commentFolded: comment.hasAttribute('data-wb-zh-comment-fold'),
                    toggleText: toggle ? toggle.textContent : '',
                    descClicks: window.__descClicks,
                    descSeen: document.getElementById('desc-more').getAttribute('data-wb-zh-desc-seen'),
                    directHref: direct.getAttribute('href'),
                    directRel: direct.getAttribute('rel') || '',
                    zhidaPointer: getComputedStyle(zhida).pointerEvents,
                    zhidaDecoration: getComputedStyle(zhida).textDecorationLine,
                    placeholder: search.getAttribute('placeholder'),
                    loginFlag: root.getAttribute('data-wb-zh-login'),
                    loginPrompt: getComputedStyle(prompt).display,
                    modalWrapDisplay: getComputedStyle(wrap).display,
                    modalMarked: wrap.getAttribute('data-wb-zh-login-modal'),
                    loginCloseClicks: window.__loginCloseClicks,
                    cleanSearchAttr: root.getAttribute('data-wb-zh-clean-search'),
                    cleanHighlightAttr: root.getAttribute('data-wb-zh-clean-highlight')
                  };
                }"""
            )
            check(
                "A1 知乎过滤：屏蔽用户 / 关键词 / 视频 / 文章 / 想法 / 盐选与评论用户生效",
                all(st["hidden"][k] == "none" for k in st["hidden"])
                and st["keep"] != "none"
                and st["plainComment"] != "none",
                st,
            )
            check(
                "A2 知乎评论关键词折叠为可点击显示，不删除原评论 DOM",
                st["commentFolded"] and st["toggleText"] == "该评论已屏蔽，点击显示",
                {"folded": st["commentFolded"], "toggle": st["toggleText"]},
            )
            check(
                "A3 展开问题描述只点击一次并记录标记",
                st["descClicks"] == 1 and st["descSeen"] == "1",
                {"clicks": st["descClicks"], "seen": st["descSeen"]},
            )
            check(
                "A4 站外直链解码并补 noopener noreferrer",
                st["directHref"] == "https://example.com/a?b=1"
                and "noopener" in st["directRel"]
                and "noreferrer" in st["directRel"],
                {"href": st["directHref"], "rel": st["directRel"]},
            )
            check(
                "A5 高亮链接还原为普通文本样式，搜索占位符被隐藏",
                st["zhidaPointer"] == "none"
                and st["zhidaDecoration"] == "none"
                and st["placeholder"] == ""
                and st["cleanSearchAttr"] == "1"
                and st["cleanHighlightAttr"] == "1",
                st,
            )
            check(
                "A6 未登录弹窗与登录提示隐藏，并关闭 signFlowModal",
                st["loginFlag"] == "1"
                and st["loginPrompt"] == "none"
                and st["modalWrapDisplay"] == "none"
                and st["modalMarked"] == "1"
                and st["loginCloseClicks"] == 1,
                st,
            )

            pg.locator("button[data-wb-zh-comment-toggle]").click()
            pg.wait_for_timeout(100)
            comment_st = pg.evaluate(
                """() => ({
                  display: getComputedStyle(document.getElementById('comment-ad-content')).display,
                  unfolded: document.getElementById('comment-ad-content')
                    .hasAttribute('data-wb-zh-comment-unfolded'),
                  toggle: !!document.querySelector('[data-wb-zh-comment-toggle]')
                })"""
            )
            check(
                "A7 点击评论折叠按钮可显示原文并移除折叠按钮",
                comment_st["display"] != "none"
                and comment_st["unfolded"]
                and not comment_st["toggle"],
                comment_st,
            )

            set_module_enabled(pg, False)
            restore = pg.evaluate(
                """() => {
                  const disp = (id) => getComputedStyle(document.getElementById(id)).display;
                  const direct = document.getElementById('direct-link');
                  const root = document.documentElement;
                  return {
                    filters: document.querySelectorAll('[data-wb-zh-filter]').length,
                    user: disp('ans-user'),
                    keyword: disp('ans-keyword'),
                    commentUser: disp('comment-alice'),
                    directHref: direct.getAttribute('href'),
                    directRel: direct.getAttribute('rel'),
                    placeholder: document.getElementById('search-input').getAttribute('placeholder'),
                    loginFlag: root.getAttribute('data-wb-zh-login'),
                    modalWrap: disp('sign-wrap'),
                    modalMark: document.getElementById('sign-wrap').getAttribute('data-wb-zh-login-modal'),
                    cleanSearch: root.getAttribute('data-wb-zh-clean-search'),
                    commentToggle: document.querySelectorAll('[data-wb-zh-comment-toggle]').length,
                    descSeen: document.getElementById('desc-more').getAttribute('data-wb-zh-desc-seen')
                  };
                }"""
            )
            check(
                "A8 停用模块：过滤标记 / 评论折叠 / 登录遮罩全部撤销并恢复原始属性",
                restore["filters"] == 0
                and restore["user"] != "none"
                and restore["keyword"] != "none"
                and restore["commentUser"] != "none"
                and restore["directHref"]
                == "https://link.zhihu.com/?target=https%3A%2F%2Fexample.com%2Fa%3Fb%3D1"
                and restore["directRel"] is None
                and restore["placeholder"] == "搜索你感兴趣的内容"
                and restore["loginFlag"] is None
                and restore["modalWrap"] != "none"
                and restore["modalMark"] is None
                and restore["cleanSearch"] is None
                and restore["commentToggle"] == 0
                and restore["descSeen"] is None,
                restore,
            )
            ctx.close()
        except Exception as e:  # noqa: BLE001
            check("A 知乎净化与过滤", False, repr(e))

        # ---------- B: 已登录页面不移除登录提示 ----------
        try:
            ctx, pg = open_page(browser, "/question/123", LOGGED_IN_HTML, copy.deepcopy(DEFAULT_CONFIG))
            pg.wait_for_timeout(200)
            st = pg.evaluate(
                """() => ({
                  loginFlag: document.documentElement.getAttribute('data-wb-zh-login'),
                  prompt: getComputedStyle(document.getElementById('login-prompt')).display
                })"""
            )
            check(
                "B1 已登录状态不触发登录弹窗移除，问题页登录提示保持可见",
                st["loginFlag"] is None and st["prompt"] != "none",
                st,
            )
            ctx.close()
        except Exception as e:  # noqa: BLE001
            check("B 已登录不移除登录提示", False, repr(e))

        # ---------- B2: 信息增强、完整时间、一键收起与还原 ----------
        try:
            cfg = copy.deepcopy(DEFAULT_CONFIG)
            cfg["modules"]["zhihuWide"].update(
                autoCollapseAnswers=False,
                showTypeTips=True,
                showQuestionAuthor=True,
                showQuestionTime=True,
                showFullTime=True,
                pinPublishTime=True,
                collapseAllButton=True,
            )
            ctx, pg = open_page(browser, "/question/123", ENHANCE_HTML, cfg)
            pg.wait_for_timeout(300)
            st = pg.evaluate(
                """() => {
                  const kind = (id) => document.getElementById(id).getAttribute('data-wb-zh-kind');
                  const tip = (id) => getComputedStyle(document.getElementById(id)
                    .querySelector('.ContentItem-title'), '::before').content;
                  return {
                    rootTip: document.documentElement.getAttribute('data-wb-zh-type-tips'),
                    kinds: {question: kind('item-question'), article: kind('item-article'),
                            video: kind('item-video'), pin: kind('item-pin')},
                    tips: {question: tip('item-question'), article: tip('item-article'),
                           video: tip('item-video'), pin: tip('item-pin')},
                    author: (document.querySelector('[data-wb-zh-question-author]') || {}).textContent || '',
                    questionTime: (document.querySelector('[data-wb-zh-question-time]') || {}).textContent || '',
                    fullTimes: Array.from(document.querySelectorAll('[data-wb-zh-full-time]'))
                      .map(e => e.textContent),
                    pinned: Array.from(document.querySelectorAll('[data-wb-zh-time-copy]')).length,
                    button: !!document.getElementById('wb-zh-collapse-all')
                  };
                }"""
            )
            check(
                "B2a 内容类型 / 问题作者 / 问题时间 / 完整发布时间注入",
                st["rootTip"] == "1"
                and st["kinds"]["question"] == "question"
                and st["kinds"]["article"] == "article"
                and st["kinds"]["video"] == "video"
                and st["kinds"]["pin"] == "pin"
                and all('"内容"' not in st["tips"][key] for key in st["tips"])
                and "Alice" in st["author"]
                and "2025-12-30" in st["questionTime"]
                and len(st["fullTimes"]) == 2
                and st["pinned"] >= 2
                and st["button"],
                st,
            )

            pg.locator("button[data-wb-zh-collapse-all]").click()
            pg.wait_for_timeout(600)

            clicks = pg.evaluate("() => window.__collapseClicks")
            check(
                "B2b 一键收起先收回答，再延迟关闭悬浮评论",
                clicks.count("answer") >= 1
                and "comment" in clicks
                and "floating" in clicks,
                clicks,
            )

            cfg["modules"]["zhihuWide"].update(
                showTypeTips=False,
                showQuestionAuthor=False,
                showQuestionTime=False,
                showFullTime=False,
                pinPublishTime=False,
                collapseAllButton=False,
            )
            pg.evaluate(
                """(m) => {
                  window.__gmMenu['⚙️ 设置 / 管理黑名单']();
                  const root = document.querySelector('[id^="wb-customizer-shadow-host"]').shadowRoot;
                  for (const key of ['showTypeTips','showQuestionAuthor','showQuestionTime','showFullTime','pinPublishTime','collapseAllButton']) {
                    const input = root.querySelector('input[data-mod-setting="zhihuWide"][data-setting-key="' + key + '"]');
                    input.checked = m[key];
                    input.dispatchEvent(new Event('change', { bubbles: true }));
                  }
                  root.querySelector('button[data-act="save"]').click();
                }""",
                cfg["modules"]["zhihuWide"],
            )
            pg.wait_for_timeout(300)
            off = pg.evaluate(
                """() => {
                  return {
                    rootTip: document.documentElement.getAttribute('data-wb-zh-type-tips'),
                    kinds: document.querySelectorAll('[data-wb-zh-kind]').length,
                    author: document.querySelectorAll('[data-wb-zh-question-author]').length,
                    questionTime: document.querySelectorAll('[data-wb-zh-question-time]').length,
                    fullTimes: document.querySelectorAll('[data-wb-zh-full-time]').length,
                    pinned: document.querySelectorAll('[data-wb-zh-time-copy]').length,
                    button: document.querySelectorAll('#wb-zh-collapse-all').length,
                    firstTime: document.querySelector('.ContentItem-time a').textContent
                  };
                }"""
            )
            check(
                "B2c 关闭增强开关：标记与注入节点全部还原",
                off["rootTip"] is None
                and off["kinds"] == 0
                and off["author"] == 0
                and off["questionTime"] == 0
                and off["fullTimes"] == 0
                and off["pinned"] == 0
                and off["button"] == 0
                and off["firstTime"] == "发布于 12:00",
                off,
            )
            ctx.close()
        except Exception as e:  # noqa: BLE001
            check("B2 知乎信息增强与一键收起", False, repr(e))

        # ---------- C: 搜索页过滤、列表设置面板与收起覆盖 ----------
        try:
            cfg = copy.deepcopy(DEFAULT_CONFIG)
            cfg["modules"]["zhihuWide"].update(
                autoCollapseAnswers=False,
                blockedUsers=["Alice"],
                blockedKeywords=["屏蔽词"],
                blockVideo=True,
                blockArticles=True,
                blockSearchPromos=True,
            )
            ctx, pg = open_page(browser, "/search?type=content", SEARCH_HTML, cfg)
            pg.wait_for_timeout(250)
            st = pg.evaluate(
                """() => {
                  const disp = (id) => getComputedStyle(document.getElementById(id)).display;
                  return {
                    keep: disp('search-keep'), alice: disp('search-alice'),
                    keyword: disp('search-keyword'), video: disp('search-video'),
                    article: disp('search-article'), market: disp('search-market'),
                    relevant: disp('relevant-box'),
                    hotLabel: disp('hot-search-label'),
                    autocomplete: disp('AutoComplete2-topSearch-x'),
                    placeholder: document.getElementById('search-input').getAttribute('placeholder')
                  };
                }"""
            )
            check(
                "C1 搜索页过滤：用户 / 关键词 / 视频 / 文章 / 推广卡片 / 相关搜索与热搜浮层隐藏，保留正常结果",
                st["keep"] != "none"
                and all(
                    st[k] == "none"
                    for k in [
                        "alice", "keyword", "video", "article", "market",
                        "relevant", "hotLabel", "autocomplete",
                    ]
                )
                and st["placeholder"] == "",
                st,
            )
            ctx.close()

            # 列表面板控件 + 保存后即时过滤 + 清空恢复
            cfg = copy.deepcopy(DEFAULT_CONFIG)
            cfg["modules"]["zhihuWide"]["autoCollapseAnswers"] = False
            ctx, pg = open_page(browser, "/question/123", QUESTION_HTML, cfg)
            pg.evaluate("window.__gmMenu['⚙️ 设置 / 管理黑名单']()")
            pg.wait_for_timeout(150)
            panel = pg.evaluate(
                """() => {
                  const root = document.querySelector('[id^="wb-customizer-shadow-host"]').shadowRoot;
                  return {
                    users: !!root.querySelector(
                      'textarea[data-mod-setting="zhihuWide"][data-setting-key="blockedUsers"]'),
                    keywords: !!root.querySelector(
                      'textarea[data-mod-setting="zhihuWide"][data-setting-key="blockedKeywords"]'),
                    groups: Array.from(root.querySelectorAll('.wb-settings-group')).map(e => e.textContent)
                  };
                }"""
            )
            check(
                "C2 面板：屏蔽用户 / 关键词渲染为多行文本控件并按分组展示",
                panel["users"]
                and panel["keywords"]
                and "布局与宽度" in panel["groups"]
                and "内容过滤" in panel["groups"],
                panel,
            )
            save_list_settings(pg, {"blockedUsers": "Alice", "blockedKeywords": "屏蔽词"})
            close_panel(pg)
            pg.wait_for_timeout(150)
            st = pg.evaluate(
                """() => ({
                  user: getComputedStyle(document.getElementById('ans-user')).display,
                  keyword: getComputedStyle(document.getElementById('ans-keyword')).display,
                  saved: window.__store['wb_web_customizer_config_v2'].modules.zhihuWide.blockedUsers
                })"""
            )
            check(
                "C3 面板保存列表设置后即时过滤并写入配置",
                st["user"] == "none" and st["keyword"] == "none" and st["saved"] == ["Alice"],
                st,
            )
            save_list_settings(pg, {"blockedUsers": "", "blockedKeywords": ""})
            close_panel(pg)
            pg.wait_for_timeout(150)
            st = pg.evaluate(
                """() => ({
                  user: getComputedStyle(document.getElementById('ans-user')).display,
                  keyword: getComputedStyle(document.getElementById('ans-keyword')).display,
                  empty: window.__store['wb_web_customizer_config_v2'].modules.zhihuWide.blockedUsers
                })"""
            )
            check(
                "C4 清空列表并保存后恢复显示，列表存为空数组",
                st["user"] != "none" and st["keyword"] != "none" and st["empty"] == [],
                st,
            )
            ctx.close()
        except Exception as e:  # noqa: BLE001
            check("C 搜索过滤与列表设置", False, repr(e))

        # ---------- D: 搜索页自动收起与两侧快捷收起 ----------
        try:
            cfg = copy.deepcopy(DEFAULT_CONFIG)
            cfg["modules"]["zhihuWide"].update(
                blockedUsers=["Alice"], blockedKeywords=["屏蔽词"], blockVideo=True,
                blockArticles=True, blockSearchPromos=True, autoCollapseAnswers=True,
            )
            ctx, pg = open_page(browser, "/search?type=content", SEARCH_HTML, cfg)
            pg.wait_for_function("() => window.__searchCollapseClicks >= 1", timeout=4000)
            check("D1 搜索页默认自动收起回答", True)
            ctx.close()

            cfg = copy.deepcopy(DEFAULT_CONFIG)
            cfg["modules"]["zhihuWide"].update(
                autoCollapseAnswers=False, sideClickCollapse=True,
            )
            ctx, pg = open_page(browser, "/search?q=x", SEARCH_HTML, cfg)
            # 只保留一个在视口内的搜索结果卡片，点击 SearchMain 右侧空白
            pg.evaluate(
                """() => {
                  for (const id of ['relevant-box', 'search-alice', 'search-keyword',
                                    'search-video', 'search-article', 'search-market']) {
                    const el = document.getElementById(id);
                    if (el) el.remove();
                  }
                }"""
            )
            pg.wait_for_timeout(150)
            pg.click("#search-main", position={"x": 20, "y": 400})
            pg.wait_for_timeout(150)
            clicks = pg.evaluate("() => window.__searchCollapseClicks")
            check("D2 搜索页单击两侧空白收起当前回答", clicks == 1, clicks)
            ctx.close()
        except Exception as e:  # noqa: BLE001
            check("D 搜索页收起覆盖", False, repr(e))

        # ---------- E: 关注页 / 热榜类别过滤 ----------
        try:
            cfg = copy.deepcopy(DEFAULT_CONFIG)
            cfg["modules"]["zhihuWide"].update(autoCollapseAnswers=False, blockFollowReasons=True)
            ctx, pg = open_page(browser, "/follow", FOLLOW_HTML, cfg)
            pg.wait_for_timeout(200)
            st = displays(pg, ["follow-agree", "follow-answer", "follow-question"])
            check(
                "E1 关注页屏蔽赞同 / 关注动态，保留正常回答动态",
                st["follow-agree"] == "none"
                and st["follow-question"] == "none"
                and st["follow-answer"] != "none",
                st,
            )
            ctx.close()

            cfg = copy.deepcopy(DEFAULT_CONFIG)
            cfg["modules"]["zhihuWide"].update(autoCollapseAnswers=False, blockHotNonQuestion=True)
            ctx, pg = open_page(browser, "/hot", HOT_HTML, cfg)
            pg.wait_for_timeout(200)
            st = displays(pg, ["hot-question", "hot-article", "hot-ad"])
            check(
                "E2 热榜仅保留问题条目，隐藏文章与广告",
                st["hot-question"] != "none"
                and st["hot-article"] == "none"
                and st["hot-ad"] == "none",
                st,
            )
            ctx.close()
        except Exception as e:  # noqa: BLE001
            check("E 关注页与热榜类别过滤", False, repr(e))

        # ---------- F: 动态新增内容增量过滤 ----------
        try:
            cfg = copy.deepcopy(DEFAULT_CONFIG)
            cfg["modules"]["zhihuWide"].update(
                autoCollapseAnswers=False,
                blockedUsers=["Alice"],
                blockedKeywords=["屏蔽词"],
                directExternalLinks=True,
            )
            ctx, pg = open_page(browser, "/question/123", QUESTION_HTML, cfg)
            pg.evaluate(
                """() => {
                  const list = document.querySelector('.List');
                  const add = (id, name, token, title) => {
                    const el = document.createElement('div');
                    el.className = 'List-item';
                    el.id = id;
                    el.innerHTML =
                      '<div class="ContentItem AnswerItem">' +
                        '<div class="ContentItem-meta"><div class="AuthorInfo"><div class="AuthorInfo-name">' +
                          '<a class="UserLink-link" href="/people/' + token + '">' + name + '</a>' +
                        '</div></div></div>' +
                        '<h2 class="ContentItem-title"><a href="/question/123/answer/9">' + title + '</a></h2>' +
                      '</div>';
                    list.appendChild(el);
                  };
                  add('dyn-alice', 'Alice', 'alice', '动态普通标题');
                  add('dyn-keyword', 'Bob', 'bob', '动态包含屏蔽词');
                  add('dyn-keep', 'Bob', 'bob', '动态保留标题');
                  const container = document.querySelector('#ans-keep .Comments-container');
                  const comment = document.createElement('div');
                  comment.className = 'CommentItemV2';
                  comment.innerHTML =
                    '<div class="CommentItemV2-meta"><a class="UserLink-link" href="/people/eve">Eve</a></div>' +
                    '<div class="CommentContent" id="dyn-comment">动态评论包含屏蔽词</div>';
                  container.appendChild(comment);
                  const link = document.createElement('a');
                  link.id = 'dyn-external';
                  link.href = 'https://link.zhihu.com/?target=https%3A%2F%2Fexample.com%2Fdyn';
                  link.textContent = '动态外链';
                  document.body.appendChild(link);
                }"""
            )
            pg.wait_for_timeout(250)
            st = pg.evaluate(
                """() => {
                  const disp = (id) => getComputedStyle(document.getElementById(id)).display;
                  const comment = document.getElementById('dyn-comment');
                  return {
                    oldUser: disp('ans-user'),
                    oldKeyword: disp('ans-keyword'),
                    newUser: disp('dyn-alice'),
                    newKeyword: disp('dyn-keyword'),
                    newKeep: disp('dyn-keep'),
                    commentFolded: comment.hasAttribute('data-wb-zh-comment-fold'),
                    hasToggle: !!(comment.previousElementSibling &&
                      comment.previousElementSibling.hasAttribute('data-wb-zh-comment-toggle')),
                    external: document.getElementById('dyn-external').getAttribute('href')
                  };
                }"""
            )
            check(
                "F1 动态新增内容按增量应用过滤，旧屏蔽项保持隐藏",
                st["oldUser"] == "none"
                and st["oldKeyword"] == "none"
                and st["newUser"] == "none"
                and st["newKeyword"] == "none"
                and st["newKeep"] != "none"
                and st["commentFolded"]
                and st["hasToggle"]
                and st["external"] == "https://example.com/dyn",
                st,
            )
            ctx.close()
        except Exception as e:  # noqa: BLE001
            check("F 动态新增内容增量过滤", False, repr(e))
    finally:
        browser.close()

check("F2 无未捕获页面异常", not errors, errors)
sys.exit(summary(results))
