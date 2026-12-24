"""共享几何识别冒烟回归（`npm run test:browser`）。

覆盖雪球 / 知乎两个布局改写模块在「布局类名随机化」时的共享几何兜底
（src/core/layout-geometry.js）：扫描配对、打标隐藏、复检撤销，以及
弹窗不误伤、skipPair 豁免、模块关闭还原。使用无头浏览器 + 本地夹具，
不依赖线上页面；CI 的 Browser smoke tests job 与本地 npm run test:browser 均会运行（需要 Python + playwright + 本机 Chrome/Edge）。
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
    wait_for,
)

ZH_HTML = """<!doctype html><html><head><meta charset="utf-8"><style>
html,body{margin:0;font:14px/1.5 sans-serif}
.css-layout{display:flex;align-items:flex-start}
.css-main{width:900px;min-height:700px;background:#fff}
.css-side{width:300px;min-height:600px;background:#eee}
.List-item{background:#fff;margin-bottom:12px;padding:16px 18px;border-radius:0}
aside{position:fixed;left:0;top:60px;width:72px;height:400px}
</style></head><body>
<aside><div><nav><a href="/creator" id="create">创作</a></nav></div></aside>
<div class="CornerButtons--kanshan" id="kanshan">看山</div>
<div class="css-layout">
  <div class="css-main">
    <div class="List-item" id="card1"><div class="ContentItem AnswerItem"><div class="RichContent"><div class="RichContent-inner"><p>回答内容</p></div></div></div></div>
  </div>
  <div class="css-side">侧栏</div>
</div>
</body></html>"""

ZH_DIALOG_HTML = """<!doctype html><html><head><meta charset="utf-8"><style>
html,body{margin:0;font:14px/1.5 sans-serif}
.css-layout{display:flex;align-items:flex-start}
.css-main{width:900px;min-height:700px;background:#fff}
.css-side{width:300px;min-height:600px;background:#eee}
.List-item{background:#fff;margin-bottom:12px;padding:16px 18px;border-radius:0}
#dlg{position:fixed;right:0;top:0;width:1200px;height:600px;background:#fff;z-index:10}
.dlg-row{display:flex;align-items:flex-start;width:1200px}
.dlg-main{width:850px;height:500px;background:#fafafa}
.dlg-side{width:300px;height:500px;background:#f0f0f0}
aside{position:fixed;left:0;top:60px;width:72px;height:400px}
#dlg-aside{position:static;left:auto;top:60px;width:auto;height:auto}
</style></head><body>
<aside><div><nav><a href="/creator" id="create">创作</a></nav></div></aside>
<div class="CornerButtons--kanshan" id="kanshan">看山</div>
<div class="css-layout">
  <div class="css-main">
    <div class="List-item" id="card1"><div class="ContentItem AnswerItem"><div class="RichContent"><div class="RichContent-inner"><p>回答内容</p></div></div></div></div>
  </div>
  <div class="css-side">侧栏</div>
</div>
<div role="dialog" aria-modal="true" class="Modal-wrapper" id="dlg">
  <aside id="dlg-aside"><nav><a href="/dialog">对话框导航</a></nav></aside>
  <div class="dlg-row">
    <div class="dlg-main">弹窗主区</div>
    <div class="dlg-side">弹窗侧区</div>
  </div>
</div>
</body></html>"""

ZH_COLLAPSE_HTML = """<!doctype html><html><head><meta charset="utf-8"><style>
html,body{margin:0;font:14px/1.5 sans-serif}
.QuestionPage,.Question-mainColumn{width:850px;margin:0 auto}
.AnswerCard{border:1px solid #eee;margin-bottom:12px;padding:12px}
.RichContent{min-height:70px;background:#fff}
#dlg{margin-top:20px;padding:12px;border:1px solid #ccc}
</style></head><body>
<div class="QuestionPage"><div class="Question-mainColumn" id="qmain">
  <div class="Card AnswerCard" id="ans1"><div class="RichContent" id="rc1">
    <div class="RichContent-inner" id="ans1-text">回答一正文</div>
    <div class="ContentItem-actions"><button type="button" class="Button ContentItem-rightButton" id="retract1" data-zop-retract-question>收起</button></div>
  </div></div>
  <div class="Card AnswerCard" id="ans2"><div class="RichContent" id="rc2">
    <div class="RichContent-inner" id="ans2-text">回答二正文</div>
    <div class="ContentItem-actions"><button type="button" class="Button ContentItem-rightButton" id="retract2a" data-zop-retract-question>收起</button></div>
    <div class="ContentItem-actions Sticky"><button type="button" class="Button ContentItem-rightButton" id="retract2b" data-zop-retract-question>收起</button></div>
  </div></div>
  <div class="Card AnswerCard" id="ans3"><div class="RichContent is-collapsed" id="rc3">
    <div class="RichContent-inner" id="ans3-text">回答三正文</div>
    <button type="button" class="Button ContentItem-more" id="more3">展开阅读全文</button>
  </div></div>
  <div class="Card AnswerCard" id="ans4"><div class="RichContent" id="rc4">
    <div class="RichContent-inner" id="ans4-text">回答四正文</div>
    <button type="button" class="Button ContentItem-more" id="more4">收起</button>
  </div></div>
  <button type="button" id="ignore-btn">忽略按钮</button>
  <input id="ignore-input" value="输入框">
</div></div>
<div role="dialog" aria-modal="true" class="Modal-wrapper" id="dlg">
  <div class="RichContent" id="dlgrc"><div class="RichContent-inner" id="dlg-text">弹窗正文</div>
  <button type="button" class="ContentItem-more" id="more-dlg" data-zop-retract-question>收起</button></div>
</div>
<script>
window.__moreClicks = [];
document.querySelectorAll('[data-zop-retract-question], .ContentItem-more').forEach(function (btn) {
  btn.addEventListener('click', function () {
    window.__moreClicks.push(btn.id);
    var root = btn.closest('.RichContent');
    if (root && (btn.hasAttribute('data-zop-retract-question') || btn.textContent.indexOf('收起') >= 0)) {
      root.classList.add('is-collapsed');
    }
  });
});
</script>
</body></html>"""

ZH_FEED_COLLAPSE_HTML = """<!doctype html><html><head><meta charset="utf-8"><style>
html,body{margin:0;font:14px/1.5 sans-serif;background:#f5f5f5}
.Topstory-container{display:flex;justify-content:center;width:100%;min-height:800px}
.Topstory{width:100%;display:flex;justify-content:center}
.Topstory-mainColumn{width:694px;padding-top:20px}
.TopstoryItem{margin-bottom:12px;padding:12px;background:#fff}
.RichContent{min-height:90px}
.Comments-container{min-height:40px;margin-top:8px;background:#fafafa}
</style></head><body>
<div class="Topstory-container" id="feed-container">
  <div class="Topstory" id="feed">
    <div class="Topstory-mainColumn" id="feed-main">
      <div class="Card TopstoryItem" id="feed-item1">
        <div class="RichContent" id="feed-rc1">
          <div class="RichContent-inner" id="feed-text1">推荐回答正文</div>
          <div class="ContentItem-actions">
            <button type="button" class="Button ContentItem-action" id="feed-comment1">收起评论</button>
            <button type="button" class="Button ContentItem-rightButton" id="feed-answer1" data-zop-retract-question>收起</button>
          </div>
          <div class="Comments-container" id="feed-comments1">评论区</div>
        </div>
      </div>
      <div class="Card TopstoryItem" id="feed-item2">
        <div class="RichContent is-collapsed" id="feed-rc2">
          <div class="RichContent-inner" id="feed-text2">推荐回答二</div>
          <button type="button" class="Button ContentItem-more" id="feed-more2">展开阅读全文</button>
        </div>
      </div>
    </div>
  </div>
</div>
<script>
window.__feedClicks = [];
document.querySelectorAll('[data-zop-retract-question], .ContentItem-more, .ContentItem-action').forEach(function (btn) {
  btn.addEventListener('click', function () {
    window.__feedClicks.push(btn.id);
    if (btn.hasAttribute('data-zop-retract-question')) {
      var root = btn.closest('.RichContent');
      if (root) root.classList.add('is-collapsed');
    } else if (btn.textContent.indexOf('收起评论') >= 0) {
      btn.textContent = '展开评论';
    }
  });
});
</script>
</body></html>"""

ZH_NEW_HTML = """<!doctype html><html><head><meta charset="utf-8"><style>
html,body{margin:0;font:14px/1.5 sans-serif}
.QuestionPage{width:1000px;margin:0 auto}
.QuestionPage > div{display:flex;align-items:flex-start;width:1000px}
.ListShortcut{width:694px}
.Question-mainColumn{width:694px;min-height:600px;background:#fff}
.Question-sideColumn{width:300px;min-height:600px;background:#eee}
.QuestionHeader-content{width:694px;margin:0 auto}
.QuestionAnswer-content{width:694px}
.Question-mainColumn .Card{width:694px;background:#fff;border-radius:0;border:0 solid transparent}
.RichContent{width:600px}
aside{position:fixed;left:0;top:60px;width:72px;height:400px}
</style></head><body>
<aside><div><nav><a href="/creator" id="create">创作</a></nav></div></aside>
<div class="CornerButtons--kanshan" id="kanshan">看山</div>
<div class="QuestionPage">
  <div>
    <div class="ListShortcut">
      <div class="Question-mainColumn">
        <div class="QuestionHeader"><div class="QuestionHeader-content" id="qheader">问题头部</div></div>
        <div class="QuestionAnswer-content" id="qanswers">
          <div class="List" id="qlist">
            <div class="Card" id="qcard">
              <div class="ContentItem AnswerItem"><div class="RichContent"><div class="RichContent-inner"><p>回答内容</p></div></div></div>
            </div>
          </div>
        </div>
      </div>
    </div>
    <div class="Question-sideColumn" id="qside">侧栏</div>
  </div>
</div>
</body></html>"""

ZH_NEWUI_HTML = """<!doctype html><html style="--container-width:1000px;--container-main-column-width:694px;--container-main-column-padding-x:40px;--right-sidebar-width:320px;--container-gap:24px;--sidenav-width:176px"><head><meta charset="utf-8"><style>
html,body{margin:0;font:14px/1.5 sans-serif}
header.LeanAppHeaderBar{height:58px;background:#fff;border-bottom:1px solid #eee}
.shell{display:flex;align-items:flex-start;min-width:1242px;overflow-x:clip;width:100%}
.shell-spacer{flex:0 0 40px;width:40px}
.shell-rail{flex:0 0 var(--sidenav-width);width:var(--sidenav-width);height:600px}
aside{width:176px;height:500px}
.shell-fill{flex:1 1 0}
.shell-container{flex:0 0 auto;width:var(--container-width);min-height:700px}
.shell-container > div,.App-main,.QuestionPage,.Question-header-wrap{width:100%}
.QuestionHeader{width:calc(var(--container-main-column-width) + var(--container-main-column-padding-x)*2);margin:0 auto;padding:0 var(--container-main-column-padding-x);box-sizing:border-box;background:#fff}
.QuestionHeader-content{display:flex;justify-content:space-between;width:100%}
.QuestionHeader-main{width:694px}
.QuestionHeader-side{width:300px;height:80px;background:#eee}
.QuestionHeader-footer{width:694px}
.Question-main{display:grid;grid-template-columns:var(--container-main-column-width) var(--right-sidebar-width);column-gap:var(--container-gap);padding:0 var(--container-main-column-padding-x);box-sizing:border-box;width:100%}
.Question-mainColumn{width:calc(var(--container-main-column-width) + var(--container-main-column-padding-x)*2);min-height:500px;background:#fff;padding:0 var(--container-main-column-padding-x);box-sizing:border-box}
.Question-sideColumn{width:300px;height:400px;background:#eee}
.ListShortcut,.ViewAll{width:694px}
.List{width:100%}
.Card{width:694px;background:#fff;border-radius:0;border:0 solid transparent}
.RichContent{width:600px}
</style></head><body>
<header class="LeanAppHeaderBar">顶栏</header>
<div class="shell" id="shell">
  <div class="shell-spacer" id="shell-spacer"></div>
  <div class="shell-rail" id="rail-slot"><aside><div><nav><a href="/creator" id="create">创作</a></nav></div></aside></div>
  <div class="shell-fill"></div>
  <div class="shell-container" id="main-shell">
    <div><main class="App-main"><div class="QuestionPage">
      <div class="Question-header-wrap">
        <div data-za-detail-view-path-module="QuestionDescription">
          <div class="QuestionHeader" id="qheader">
            <div class="QuestionHeader-content">
              <div class="QuestionHeader-main" id="qheader-main">问题标题</div>
              <div class="QuestionHeader-side" id="qheader-side">侧区</div>
            </div>
            <div class="QuestionHeader-footer" id="qheader-footer">操作栏</div>
          </div>
        </div>
        <div class="Question-main" id="qmain">
          <div class="Question-mainColumn" id="qmaincol">
            <div class="ListShortcut" id="qshortcut">
              <div class="ViewAll" id="qviewall">查看全部回答</div>
              <div class="List" id="qlist">
                <div class="Card" id="qcard"><div class="ContentItem AnswerItem"><div class="RichContent"><div class="RichContent-inner"><p>回答内容</p></div></div></div></div>
              </div>
            </div>
          </div>
          <div class="Question-sideColumn" id="qside">右栏</div>
        </div>
      </div>
    </div></main></div>
  </div>
  <div class="shell-fill"></div>
  <aside id="shell-right">外壳右栏</aside>
</div>
<div class="CornerButtons--kanshan" id="kanshan">看山</div>
</body></html>"""

ZH_NEWUI_PROFILE_HTML = """<!doctype html><html style="--container-width:1000px;--container-main-column-width:694px;--container-main-column-padding-x:40px;--right-sidebar-width:320px;--container-gap:24px;--sidenav-width:176px"><head><meta charset="utf-8"><style>
html,body{margin:0;font:14px/1.5 sans-serif}
header.LeanAppHeaderBar{height:58px;background:#fff;border-bottom:1px solid #eee}
.shell{display:flex;align-items:flex-start;min-width:1242px;overflow-x:clip;width:100%}
.shell-spacer{flex:0 0 40px;width:40px}
.shell-rail{flex:0 0 var(--sidenav-width);width:var(--sidenav-width);height:600px}
aside{width:176px;height:500px}
.shell-fill{flex:1 1 0}
.shell-container{flex:0 0 auto;width:var(--container-width);min-height:700px}
.shell-container > div,.App-main,.Profile{width:100%}
#ProfileHeader{width:calc(var(--container-main-column-width) + var(--container-main-column-padding-x)*2);margin:0 auto;background:#fff}
.ProfileHeader-main{height:160px;margin:0 var(--container-main-column-padding-x) 24px;background:#fff}
.Profile-main{display:grid;grid-template-columns:var(--container-main-column-width) var(--right-sidebar-width);column-gap:var(--container-gap);width:100%;box-sizing:border-box}
.Profile-mainColumn{width:694px;min-height:500px;background:#fff}
.Profile-sideColumn{width:300px;height:400px;background:#eee}
.Profile-mainColumn .List-item{width:694px;background:#fff;border-radius:0}
</style></head><body>
<header class="LeanAppHeaderBar">顶栏</header>
<div class="shell" id="shell">
  <div class="shell-spacer"></div>
  <div class="shell-rail" id="rail-slot"><aside><div><nav><a href="/creator" id="create">创作</a></nav></div></aside></div>
  <div class="shell-fill"></div>
  <div class="shell-container" id="main-shell">
    <div><main class="App-main"><div class="Profile">
      <div id="ProfileHeader"><div class="ProfileHeader-main" id="profile-header-main">个人主页头部</div></div>
      <div class="Profile-main" id="profile-main">
        <div class="Profile-mainColumn" id="profile-maincol">
          <div class="List-item" id="profile-card"><div class="ContentItem"><div class="RichContent"><div class="RichContent-inner"><p>动态内容</p></div></div></div></div>
        </div>
        <div class="Profile-sideColumn" id="profile-side">右栏</div>
      </div>
    </div></main></div>
  </div>
  <div class="shell-fill"></div>
  <aside id="shell-right">外壳右栏</aside>
</div>
<div class="CornerButtons--kanshan" id="kanshan">看山</div>
</body></html>"""

# 新版 UI 个人主页吸顶头部夹具：顶栏插槽按原生公式计算（spacer 使用 --container-width），
# 插槽内是头像 + 656px 标签栏 + 两个 96px 按钮（第二个 margin-left:16px）。
# --container-width 若被错误覆写成主列宽（缺两侧 padding），插槽会被挤窄
# 约 40px，按钮组收缩后两个 inline-block 按钮换行 -> 第二个按钮下移并右偏 16px。
ZH_NEWUI_PROFILE_STICKY_HTML = """<!doctype html><html style="--container-width:1000px;--container-main-column-width:694px;--container-main-column-padding-x:40px;--right-sidebar-width:320px;--container-gap:24px;--sidenav-width:176px"><head><meta charset="utf-8"><style>
html,body{margin:0;font:14px/1.5 sans-serif}
header.LeanAppHeaderBar{height:58px;background:#fff;border-bottom:1px solid #eee}
.hrow{display:flex;padding:0 40px;margin-right:-13.8px;box-sizing:border-box;position:relative;height:58px}
.hlogo{position:absolute;left:40px;top:0;height:100%;width:64px;background:#1772f6}
.houtlet{position:absolute;top:0;left:calc(40px + var(--sidenav-width) + max(0px, calc((100vw - 80px - var(--sidenav-width) - var(--container-width)) / 2)) + var(--container-main-column-padding-x));right:40px;height:100%}
.houtlet .PageHeader{width:100%;height:100%}
.houtlet .ProfileMain-header{display:flex;align-items:center;height:100%;width:100%;margin:0;padding:0}
.houtlet .ProfileMain-contents{flex:1 1 auto;min-width:0;display:flex;align-items:center}
.houtlet .ProfileMain-avatar{flex:0 0 38px;width:38px;height:38px;border-radius:50%;background:#333}
.houtlet .ProfileMain-tabs{display:flex;flex-wrap:nowrap;width:656px;overflow-x:scroll;white-space:nowrap}
.houtlet .ProfileMain-tabs span{padding:0 12px;font-size:16px}
.houtlet .MemberButtonGroup{flex:0 1 auto}
.houtlet .MemberButtonGroup .Button{display:inline-block;width:96px;height:32px;line-height:32px;text-align:center;border:1px solid #8491a5;box-sizing:border-box}
.houtlet .MemberButtonGroup .Button+.Button{margin-left:16px}
.shell{display:flex;align-items:flex-start;min-width:1242px;overflow-x:clip;width:100%}
.shell-spacer{flex:0 0 40px;width:40px}
.shell-rail{flex:0 0 var(--sidenav-width);width:var(--sidenav-width);height:600px}
aside{width:176px;height:500px}
.shell-fill{flex:1 1 0}
.shell-container{flex:0 0 auto;width:var(--container-width);min-height:700px}
.shell-container > div,.App-main,.Profile{width:100%}
.Profile-mainColumn{width:694px;min-height:500px;background:#fff}
.Profile-sideColumn{width:300px;height:200px;background:#eee}
</style></head><body>
<header class="LeanAppHeaderBar" id="hbar">
  <div class="hrow">
    <a class="hlogo" aria-label="知乎"></a>
    <div class="houtlet" id="houtlet">
      <div class="PageHeader is-shown">
        <div class="ProfileMain-header" id="sticky-head">
          <div class="ProfileMain-contents" id="sticky-contents">
            <div class="ProfileMain-avatar" id="sticky-avatar"></div>
            <div class="ProfileMain-tabs" id="sticky-tabs"><span>动态</span><span>回答 893</span><span>视频 1</span><span>提问 39</span><span>文章 8</span><span>专栏 0</span><span>想法 1</span><span>收藏 5</span></div>
          </div>
          <div class="MemberButtonGroup ProfileMain-buttons" id="sticky-buttons">
            <button class="Button" id="btn-follow">已关注</button>
            <button class="Button" id="btn-message">发私信</button>
          </div>
        </div>
      </div>
    </div>
  </div>
</header>
<div class="shell" id="shell">
  <div class="shell-spacer"></div>
  <div class="shell-rail" id="rail-slot"><aside><div><nav><a href="/creator" id="create">创作</a></nav></div></aside></div>
  <div class="shell-fill"></div>
  <div class="shell-container" id="main-shell">
    <div><main class="App-main"><div class="Profile">
      <div class="Profile-main" id="profile-main">
        <div class="Profile-mainColumn" id="profile-maincol">
          <div class="List-item" id="profile-card">动态内容</div>
        </div>
        <div class="Profile-sideColumn" id="profile-side">右栏</div>
      </div>
    </div></main></div>
  </div>
  <div class="shell-fill"></div>
  <aside id="shell-right">外壳右栏</aside>
</div>
<div class="CornerButtons--kanshan" id="kanshan">看山</div>
</body></html>"""

# 新版 UI 顶栏导航夹具：隐藏左导航后 --sidenav-width 归零，窄视口时 spacer 为 0，
# 若顶栏内容行没有 Logo 右侧留白，「关注 / 热榜」导航会压在左侧知乎 Logo 上。
ZH_NEWUI_TOPBAR_NAV_HTML = """<!doctype html><html style="--container-width:1000px;--container-main-column-width:694px;--container-main-column-padding-x:40px;--right-sidebar-width:320px;--container-gap:24px;--sidenav-width:176px"><head><meta charset="utf-8"><style>
html,body{margin:0;font:14px/1.5 sans-serif}
header.LeanAppHeaderBar{position:relative;height:58px;background:#fff}
.hcontainer{position:relative;display:flex;align-items:center;height:58px;width:100vw;box-sizing:border-box;padding:0 40px}
.hlogo{position:absolute;left:40px;top:0;height:100%;width:64px;background:#1772f6}
.hinner{flex:1;height:100%;margin-left:var(--sidenav-width)}
.hflex{display:flex;align-items:center;height:100%}
.hspacer{flex-shrink:0;width:calc(var(--container-main-column-padding-x, 0px) + max(0px, calc((100vw - 80px - var(--sidenav-width) - var(--container-width)) / 2)))}
.hnav{display:flex;align-items:center;gap:32px;flex-shrink:0}
.houtlet{position:absolute;top:0;left:calc(40px + var(--sidenav-width) + max(0px, calc((100vw - 80px - var(--sidenav-width) - var(--container-width)) / 2)) + var(--container-main-column-padding-x));right:40px;height:100%}
.Topstory-container{width:var(--container-width)}
.Topstory-mainColumn{width:var(--container-main-column-width);height:300px;background:#fff}
</style></head><body>
<header class="LeanAppHeaderBar" id="hbar"><div class="hcontainer">
  <a class="hlogo" id="hlogo" aria-label="知乎"></a>
  <div class="hinner" id="hinner"><div class="hflex">
    <div class="hspacer" id="hspacer"></div>
    <nav class="hnav" id="hnav"><a>关注</a><a>热榜</a></nav>
  </div></div>
  <div class="houtlet"></div>
</div></header>
<main><div class="Topstory-container"><div class="Topstory-mainColumn" id="feed">动态</div></div></main>
</body></html>"""

ZH_NEWUI_HOT_HTML = """<!doctype html><html style="--container-width:1000px;--container-main-column-width:694px;--container-main-column-padding-x:40px;--right-sidebar-width:320px;--container-gap:24px;--sidenav-width:176px"><head><meta charset="utf-8"><style>
html,body{margin:0;font:14px/1.5 sans-serif}
header.LeanAppHeaderBar{height:58px;background:#fff;border-bottom:1px solid #eee}
.shell{display:flex;align-items:flex-start;min-width:1242px;overflow-x:clip;width:100%}
.shell-spacer{flex:0 0 40px;width:40px}
.shell-rail{flex:0 0 var(--sidenav-width);width:var(--sidenav-width);height:600px}
aside{width:176px;height:500px}
.shell-fill{flex:1 1 0}
.shell-container{flex:0 0 auto;width:var(--container-width);min-height:700px}
.shell-container > div,.App-main,.HotList,.HotList-list{width:100%}
.HotList{width:694px;margin:0 auto}
.HotList-list{width:694px}
.HotItem{display:flex;align-items:flex-start;gap:12px;width:694px;padding:12px 0;border-bottom:1px solid #eee;box-sizing:border-box;background:#fff}
.HotItem-index{flex:0 0 32px;font-weight:700;color:#ff9607}
.HotItem-content{flex:1 1 auto;min-width:0}
.HotItem-title{margin:0;font-size:16px}
.HotItem-image{flex:0 0 120px;height:70px;background:#eee;border-radius:6px}
</style></head><body>
<header class="LeanAppHeaderBar">顶栏</header>
<div class="shell" id="shell">
  <div class="shell-spacer"></div>
  <div class="shell-rail" id="rail-slot"><aside><div><nav><a href="/creator" id="create">创作</a></nav></div></aside></div>
  <div class="shell-fill"></div>
  <div class="shell-container" id="main-shell">
    <div><main class="App-main"><div class="HotList" id="hotlist">
      <div class="HotItem HotItem--activity" id="hot0"><div class="HotItem-content"><h2 class="HotItem-title">有奖 | 2026 我们重新认识一下！</h2></div></div>
      <div class="HotList-list" id="hotlist-list">
        <section class="HotItem" id="hot1">
          <div class="HotItem-index"><div class="HotItem-rank">1</div></div>
          <div class="HotItem-content"><h2 class="HotItem-title">如何看待美国科学家为研究悲伤杀死十二只郊狼的终生伴侣？</h2><div class="HotItem-excerpt">摘要内容</div><div class="HotItem-metrics">634 万热度</div></div>
          <a class="HotItem-image" href="#">图</a>
        </section>
        <section class="HotItem" id="hot2">
          <div class="HotItem-index"><div class="HotItem-rank">2</div></div>
          <div class="HotItem-content"><h2 class="HotItem-title">如何看待美国总统特朗普关于爱泼斯坦档案的表态？</h2><div class="HotItem-excerpt">摘要内容</div><div class="HotItem-metrics">555 万热度</div></div>
          <a class="HotItem-image" href="#">图</a>
        </section>
      </div>
    </div></main></div>
  </div>
  <div class="shell-fill"></div>
  <aside id="shell-right">外壳右栏</aside>
</div>
<div class="CornerButtons--kanshan" id="kanshan">看山</div>
</body></html>"""

ZH_NEWUI_QHEAD_HTML = """<!doctype html><html style="--container-width:1000px;--container-main-column-width:694px;--container-main-column-padding-x:40px;--right-sidebar-width:320px;--container-gap:24px;--sidenav-width:176px"><head><meta charset="utf-8"><style>
html,body{margin:0;font:14px/1.5 sans-serif}
.shell{display:flex;align-items:flex-start;width:100%;overflow-x:clip}
.shell-rail{flex:0 0 var(--sidenav-width);width:var(--sidenav-width);height:600px}
aside{width:176px;height:500px}
.shell-container{flex:1 1 auto;min-width:0}
.shell-container > div,.App-main,.QuestionPage{width:100%}
/* 顶栏：内部一层 flex，左右各 40px 内边距 + 右侧负外边距补偿滚动条（真实结构） */
header.LeanAppHeaderBar{width:100%;background:#fff}
.css-1dj87r3{display:flex;padding:0 var(--container-main-column-padding-x,40px);margin-right:-13.8px;box-sizing:border-box;position:relative}
/* 真实结构：内层容器绝对定位从 Logo 右侧（x=83）开始，右侧贴近顶栏右内边距 */
.css-1y3l2hj{position:absolute;left:83px;right:40px;top:0;height:58px}
.PageHeader{position:absolute;left:0;right:0;top:58px;width:100%;background:#fff}
.QuestionPage > div.css-1esd2rv{display:block;width:100%}
.css-1orga8r{display:flex;width:100%}
.css-efpnit{flex:1 1 0;min-width:0}
h1{margin:0;font-size:22px}
.QuestionPage > div{display:flex;justify-content:center;width:100%}
.Question-mainColumn{width:694px;min-height:500px;background:#fff}
.Question-sideColumn{width:320px;height:400px;background:#eee}
.Card{width:100%;background:#fff;border-radius:0;border:0 solid transparent}
.RichContent{width:100%}
</style></head><body>
<header class="LeanAppHeaderBar" id="hbar">
  <div class="css-1dj87r3" id="hrow">
    <div class="css-1y3l2hj" id="hbranch">
      <div><div class="PageHeader" id="phead">
        <div class="css-1orga8r"><div class="css-efpnit"><h1 id="qtitle">问题标题</h1></div></div>
      </div></div>
    </div>
  </div>
</header>
<div class="shell" id="shell">
  <div class="shell-rail" id="rail-slot"><aside><div><nav><a href="/creator" id="create">创作</a></nav></div></aside></div>
  <div class="shell-container" id="main-shell">
    <div><main class="App-main">
      <div class="QuestionPage" id="qpage">
        <div class="css-1esd2rv" id="qpagehead"><h1 id="qpageh1">首屏可见问题标题</h1></div>
        <div>
          <div class="Question-mainColumn" id="qmaincol">
            <div class="Card" id="qcard"><div class="ContentItem AnswerItem"><div class="RichContent"><div class="RichContent-inner"><p>回答内容</p></div></div></div></div>
          </div>
          <div class="Question-sideColumn" id="qside">右栏</div>
        </div>
      </div>
    </main></div>
  </div>
</div>
<div class="CornerButtons--kanshan" id="kanshan">看山</div>
</body></html>"""

# 新版问题页点「写回答」：编辑器通过 AnswerFormPortalContainer 挂在 QuestionPage 内，
# 原生没有独立宽度约束，若 QuestionPage 被脚本改成 100% 铺满视口，编辑器会通栏左贴边
ZH_NEWUI_EDITOR_HTML = """<!doctype html><html style="--container-width:calc(704px + 80px + 320px);--container-main-column-width:704px;--container-main-column-padding-x:40px;--right-sidebar-width:320px;--container-gap:0px;--sidenav-width:58px"><head><meta charset="utf-8"><style>
html,body{margin:0;font:14px/1.5 sans-serif}
header.LeanAppHeaderBar{height:58px;background:#fff}
.shell{display:flex;align-items:flex-start;width:100%;overflow-x:clip}
.shell-spacer{flex:0 0 40px;width:40px}
.shell-rail{flex:0 0 var(--sidenav-width);width:var(--sidenav-width);height:600px}
aside{width:58px;height:500px}
.shell-fill{flex:1 1 0}
.shell-container{flex:0 0 auto;width:var(--container-width);display:flex;align-items:flex-start}
.shell-container > .css-12c3wuv{flex:1 1 0;min-width:0;width:100%}
.App-main{width:100%}
.QuestionPage{position:relative}
.QuestionPage > .css-1esd2rv{width:100%}
.QuestionPage .css-dtklt5{width:100%;margin-top:10px}
.css-195ztqi{margin-left:var(--container-main-column-padding-x)}
#AnswerFormPortalContainer{width:100%;background:#fff}
.editor-root{width:100%;background:#fff}
.editor-tabs{height:40px;border-bottom:1px solid #ddd;padding:0 16px;box-sizing:border-box}
.editor-body{display:flex;align-items:flex-start}
.editor-main{flex:1 1 auto;min-width:0;height:300px}
.editor-assist{flex:0 0 260px;height:300px;background:#f7f7f7}
.QuestionPage .css-epr60x{display:flex;justify-content:space-between;align-items:flex-start}
.css-1wzzhmc{width:calc(var(--container-main-column-width) + var(--container-main-column-padding-x) * 2)}
.Question-mainColumn{width:var(--container-main-column-width);min-height:300px;background:#fff}
.Question-sideColumn{width:320px;height:300px;background:#eee}
h1{margin:0;font-size:22px}
.Card{width:100%;background:#fff;border:0 solid transparent}
</style></head><body>
<header class="LeanAppHeaderBar" id="hbar">顶栏</header>
<div class="shell" id="shell">
  <div class="shell-spacer"></div>
  <div class="shell-rail" id="rail-slot"><aside><div><nav><a href="/creator" id="create">创作</a></nav></div></aside></div>
  <div class="shell-fill"></div>
  <div class="shell-container" id="main-shell">
    <div class="css-12c3wuv"><main class="App-main">
      <div class="QuestionPage" id="qpage">
        <div class="css-1esd2rv" id="qpagehead"><h1 id="qpageh1">问题标题</h1></div>
        <div class="css-dtklt5" id="editor-wrap">
          <div class="css-195ztqi"></div>
          <div class="AnswerFormPortalContainer" id="AnswerFormPortalContainer">
            <div class="editor-root" id="editor-root">
              <div class="editor-tabs" id="editor-tabs">图文回答</div>
              <div class="editor-body">
                <div class="editor-main" id="editor-main">写回答...</div>
                <div class="editor-assist" id="editor-assist">创作助手</div>
              </div>
            </div>
          </div>
        </div>
        <div class="css-epr60x" id="qmain">
          <div class="css-1wzzhmc">
            <div class="Question-mainColumn" id="qmaincol">
              <div class="Card" id="qcard"><div class="ContentItem AnswerItem"><div class="RichContent"><p>回答内容</p></div></div></div>
            </div>
          </div>
          <div class="Question-sideColumn" id="qside">右栏</div>
        </div>
      </div>
    </main></div>
  </div>
  <div class="shell-fill"></div>
</div>
<div class="CornerButtons--kanshan" id="kanshan">看山</div>
</body></html>"""

ZH_NEWUI_SSR_HTML = """<!doctype html><html style="--container-width:1000px;--container-main-column-width:694px;--container-main-column-padding-x:40px;--right-sidebar-width:320px;--container-gap:24px;--sidenav-width:176px"><head><meta charset="utf-8"><style>
html,body{margin:0;font:14px/1.5 sans-serif}
.shell{display:flex;align-items:flex-start;width:100%;overflow-x:clip}
.shell-rail{flex:0 0 var(--sidenav-width);width:var(--sidenav-width);height:600px}
aside{width:176px;height:500px}
.shell-container{flex:1 1 auto;min-width:0}
.shell-container > div,.App-main{width:100%}
header.LeanAppHeaderBar{width:100%;background:#fff}
.css-1dj87r3{display:flex;padding:0 var(--container-main-column-padding-x,40px);box-sizing:border-box;position:relative}
.css-1y3l2hj{position:absolute;left:83px;right:40px;top:0;height:58px}
.PageHeader{position:absolute;left:0;right:0;top:58px;width:auto;background:#fff}
h1{margin:0;font-size:22px}
/* 首屏 SSR：语义类名尚未出现，回答容器局部重定义布局变量并按其计算宽度 */
.css-ssr-list{--container-main-column-width:694px;--container-main-column-padding-x:40px;width:calc(var(--container-main-column-width,694px) + var(--container-main-column-padding-x,40px)*2);margin:0 auto;background:#fff}
.css-card{width:100%;padding:16px 18px;box-sizing:border-box}
</style></head><body>
<header class="LeanAppHeaderBar" id="hbar">
  <div class="css-1dj87r3"><div class="css-1y3l2hj"><div>
    <div class="PageHeader" id="phead"><h1 id="qtitle">问题标题</h1></div>
  </div></div></div>
</header>
<div class="shell" id="shell">
  <div class="shell-rail" id="rail-slot"><aside><div><nav><a href="/creator" id="create">创作</a></nav></div></aside></div>
  <div class="shell-container" id="main-shell">
    <div><main class="App-main">
      <div class="css-ssr-list" id="ssr-answers">
        <section class="css-card" id="ssr-card">回答内容</section>
      </div>
    </main></div>
  </div>
</div>
<div class="CornerButtons--kanshan" id="kanshan">看山</div>
</body></html>"""

# 热榜 → 点进问题页（SPA 路由切换）：初始为热榜页，点击条目后 history.pushState
# 切到问题页并替换为 SSR 形态 DOM（语义类名尚未出现、回答容器局部重定义布局变量），
# 400ms 后模拟水合补上语义类名。
ZH_NEWUI_HOTSPA_HTML = """<!doctype html><html style="--container-width:1000px;--container-main-column-width:694px;--container-main-column-padding-x:40px;--right-sidebar-width:320px;--container-gap:24px;--sidenav-width:176px"><head><meta charset="utf-8"><style>
html,body{margin:0;font:14px/1.5 sans-serif}
header.LeanAppHeaderBar{height:58px;background:#fff;border-bottom:1px solid #eee}
.shell{display:flex;align-items:flex-start;min-width:1242px;overflow-x:clip;width:100%}
.shell-rail{flex:0 0 var(--sidenav-width);width:var(--sidenav-width);height:600px}
aside{width:176px;height:500px}
.shell-container{flex:1 1 auto;min-width:0}
.shell-container > div,.App-main,.HotList,.HotList-list{width:100%}
.HotList{width:694px;margin:0 auto}
.HotItem{display:flex;align-items:flex-start;gap:12px;width:694px;padding:12px 0;border-bottom:1px solid #eee;box-sizing:border-box;background:#fff}
.HotItem-index{flex:0 0 32px;font-weight:700;color:#ff9607}
.HotItem-content{flex:1 1 auto;min-width:0}
/* 顶栏内部结构（真实导出）：40px 内边距 + 右侧负外边距补偿滚动条 */
.css-1dj87r3{display:flex;padding:0 var(--container-main-column-padding-x,40px);margin-right:-13.8px;box-sizing:border-box;position:relative}
.css-1y3l2hj{position:absolute;left:83px;right:40px;top:0;height:58px}
.PageHeader{position:absolute;left:0;right:0;top:58px;width:auto;background:#fff}
h1{margin:0;font-size:22px}
/* SSR 形态：语义类名尚未出现，回答容器局部重定义布局变量并按其计算宽度 */
.css-ssr-list{--container-main-column-width:694px;--container-main-column-padding-x:40px;width:calc(var(--container-main-column-width,694px) + var(--container-main-column-padding-x,40px)*2);margin:0 auto;background:#fff}
.css-card{width:100%;padding:16px 18px;box-sizing:border-box}
</style></head><body>
<header class="LeanAppHeaderBar" id="hbar">
  <div class="css-1dj87r3" id="hrow"><div class="css-1y3l2hj"><div id="hslot"></div></div></div>
</header>
<div class="shell" id="shell">
  <div class="shell-rail" id="rail-slot"><aside><div><nav><a href="/creator" id="create">创作</a></nav></div></aside></div>
  <div class="shell-container" id="main-shell">
    <div><main class="App-main"><div class="HotList" id="hotlist">
      <div class="HotList-list">
        <section class="HotItem" id="hot1">
          <div class="HotItem-index"><div class="HotItem-rank">1</div></div>
          <div class="HotItem-content"><h2 class="HotItem-title"><a href="/question/2116885433758111387" id="hotlink">如何看待知乎新版 UI 的布局问题？</a></h2><div class="HotItem-excerpt">摘要内容</div><div class="HotItem-metrics">634 万热度</div></div>
        </section>
      </div>
    </div></main></div>
  </div>
</div>
<script>
document.getElementById('hotlink').addEventListener('click', function (e) {
  e.preventDefault();
  history.pushState({}, '', '/question/2116885433758111387');
  // SSR 形态：问题头部进顶栏，回答区为局部重定义变量的无语义类名容器
  document.getElementById('hslot').innerHTML =
    '<div class="PageHeader" id="phead"><h1 id="qtitle">问题标题</h1></div>';
  document.querySelector('.App-main').innerHTML =
    '<div class="css-ssr-list" id="ssr-answers"><section class="css-card" id="ssr-card">回答内容</section></div>';
  // 400ms 后模拟水合：语义类名出现
  setTimeout(function () {
    document.getElementById('ssr-answers').classList.add('Question-mainColumn');
    document.querySelector('.App-main').classList.add('QuestionPage-host');
  }, 400);
});
</script>
<div class="CornerButtons--kanshan" id="kanshan">看山</div>
</body></html>"""

# 热榜 → 点进问题页（先渲染页面、稍后才更新 URL）：模拟站点路由在页面主世界更新
# history（脚本隔离沙箱拦不到）或先提交 DOM 再写地址的时序。点击问题链接的瞬间
# 就应预置问题路由标记，新页面首帧头部与回答区即按配置宽度渲染，不等路由回调 / 防抖。
ZH_NEWUI_HOTSPA_DELAY_HTML = """<!doctype html><html style="--container-width:1000px;--container-main-column-width:694px;--container-main-column-padding-x:40px;--right-sidebar-width:320px;--container-gap:24px;--sidenav-width:176px"><head><meta charset="utf-8"><style>
html,body{margin:0;font:14px/1.5 sans-serif}
header.LeanAppHeaderBar{height:58px;background:#fff;border-bottom:1px solid #eee}
.shell{display:flex;align-items:flex-start;min-width:1242px;overflow-x:clip;width:100%}
.shell-rail{flex:0 0 var(--sidenav-width);width:var(--sidenav-width);height:600px}
aside{width:176px;height:500px}
.shell-container{flex:1 1 auto;min-width:0}
.shell-container > div,.App-main,.HotList,.HotList-list{width:100%}
.HotList{width:694px;margin:0 auto}
.HotItem{display:flex;align-items:flex-start;gap:12px;width:694px;padding:12px 0;border-bottom:1px solid #eee;box-sizing:border-box;background:#fff}
.HotItem-index{flex:0 0 32px;font-weight:700;color:#ff9607}
.HotItem-content{flex:1 1 auto;min-width:0}
.css-1dj87r3{display:flex;padding:0 40px;margin-right:-13.8px;box-sizing:border-box;position:relative}
.css-1y3l2hj{position:absolute;left:83px;right:40px;top:0;height:58px}
.PageHeader{position:absolute;left:0;right:0;top:58px;width:auto;background:#fff}
h1{margin:0;font-size:22px}
.css-ssr-list{--container-main-column-width:694px;--container-main-column-padding-x:40px;width:calc(var(--container-main-column-width,694px) + var(--container-main-column-padding-x,40px)*2);margin:0 auto;background:#fff}
.css-card{width:100%;padding:16px 18px;box-sizing:border-box}
</style></head><body>
<header class="LeanAppHeaderBar" id="hbar">
  <div class="css-1dj87r3" id="hrow"><div class="css-1y3l2hj"><div id="hslot"></div></div></div>
</header>
<div class="shell" id="shell">
  <div class="shell-rail" id="rail-slot"><aside><div><nav><a href="/creator" id="create">创作</a></nav></div></aside></div>
  <div class="shell-container" id="main-shell">
    <div><main class="App-main"><div class="HotList" id="hotlist">
      <div class="HotList-list">
        <section class="HotItem" id="hot1">
          <div class="HotItem-index"><div class="HotItem-rank">1</div></div>
          <div class="HotItem-content"><h2 class="HotItem-title"><a href="/question/2116885433758111387" id="hotlink">如何看待知乎新版 UI 的布局问题？</a></h2><div class="HotItem-excerpt">摘要内容</div><div class="HotItem-metrics">634 万热度</div></div>
        </section>
        <section class="HotItem"><div class="HotItem-content"><h2 class="HotItem-title"><a href="/question/2116885433758111388" id="fakeq">会被站点拦截的问题链接</a></h2></div></section>
      </div>
    </div></main></div>
  </div>
</div>
<script>
document.getElementById('fakeq').addEventListener('click', function (e) { e.preventDefault(); });
document.getElementById('hotlink').addEventListener('click', function (e) {
  e.preventDefault();
  // 先渲染新页面 DOM
  setTimeout(function () {
    document.getElementById('hslot').innerHTML =
      '<div class="PageHeader" id="phead"><h1 id="qtitle">问题标题</h1></div>';
    document.querySelector('.App-main').innerHTML =
      '<div class="css-ssr-list" id="ssr-answers"><section class="css-card" id="ssr-card">回答内容</section></div>';
    // 稍后才更新 URL（页面主世界直接调用原始方法，脚本拦不到也能靠预置标记撑住首帧）
    setTimeout(function () { history.pushState({}, '', '/question/2116885433758111387'); }, 600);
  }, 100);
});
</script>
<div class="CornerButtons--kanshan" id="kanshan">看山</div>
</body></html>"""

# 首页 Tab 切换夹具：顶栏 关注 / 推荐 / 热榜 走 SPA 切换（history.pushState 换内容，
# 不重置滚动位置）；另含一个纯点击、不修改 URL 的页内 Tab，覆盖点击与路由两条路径。
ZH_NEWUI_TABS_HTML = """<!doctype html><html style="--container-width:1000px;--container-main-column-width:694px;--container-main-column-padding-x:40px;--right-sidebar-width:320px;--container-gap:24px;--sidenav-width:176px"><head><meta charset="utf-8"><style>
html,body{margin:0;font:14px/1.5 sans-serif}
header.LeanAppHeaderBar{height:58px;background:#fff;border-bottom:1px solid #eee;position:sticky;top:0;z-index:2}
.css-1dj87r3{display:flex;align-items:center;gap:18px;padding:0 var(--container-main-column-padding-x,40px);margin-right:-13.8px;box-sizing:border-box;position:relative;height:58px}
.css-1dj87r3 a{color:inherit;text-decoration:none;cursor:pointer}
.css-1dj87r3 span{cursor:pointer}
.shell{display:flex;align-items:flex-start;min-width:1242px;overflow-x:clip;width:100%}
.shell-rail{flex:0 0 var(--sidenav-width);width:var(--sidenav-width);height:600px}
aside{width:176px;height:500px}
.shell-container{flex:1 1 auto;min-width:0}
.shell-container > div,.App-main,.Topstory-mainColumn{width:100%}
#feed{min-height:3000px;background:#fff;padding:12px 18px;box-sizing:border-box}
</style></head><body>
<header class="LeanAppHeaderBar" id="hbar">
  <div class="css-1dj87r3">
    <a href="/follow" id="tab-follow">关注</a>
    <a href="/" id="tab-recommend">推荐</a>
    <a href="/hot" id="tab-hot">热榜</a>
    <span id="tab-plain">关注</span>
  </div>
</header>
<div class="shell" id="shell">
  <div class="shell-rail" id="rail-slot"><aside><div><nav><a href="/creator" id="create">创作</a></nav></div></aside></div>
  <div class="shell-container" id="main-shell">
    <div><main class="App-main"><div class="Topstory-mainColumn" id="feed">
      <div class="TopstoryItem" id="follow-item">关注动态内容</div>
    </div></main></div>
  </div>
</div>
<script>
function swap(id, text) { document.getElementById('feed').innerHTML = '<div class="TopstoryItem" id="' + id + '">' + text + '</div>'; }
document.getElementById('tab-recommend').addEventListener('click', function (e) {
  e.preventDefault();
  history.pushState({}, '', '/');
  swap('rec-item', '推荐内容');
});
document.getElementById('tab-hot').addEventListener('click', function (e) {
  e.preventDefault();
  history.pushState({}, '', '/hot');
  swap('hot-item', '热榜内容');
});
document.getElementById('tab-follow').addEventListener('click', function (e) {
  e.preventDefault();
  history.pushState({}, '', '/follow');
  swap('follow-item', '关注动态内容');
});
document.getElementById('tab-plain').addEventListener('click', function () {
  swap('plain-item', '页内 Tab 切换内容');
});
</script>
<div class="CornerButtons--kanshan" id="kanshan">看山</div>
</body></html>"""

XQ_HTML = """<!doctype html><html><head><meta charset="utf-8"><style>
html,body{margin:0;font:14px/1.5 sans-serif}
#xq-fallback{display:flex;align-items:flex-start}
.xq-main{width:900px;min-height:700px;background:#fff}
.xq-side{width:300px;min-height:600px;background:#eee}
#xq-skip{display:flex;align-items:flex-start}
.xq-skip-main{width:900px;min-height:300px;background:#fafafa}
.xq-skip-side{width:300px;min-height:300px;background:#ddd}
</style></head><body>
<div id="xq-fallback"><div class="xq-main">主栏</div><div class="xq-side">侧栏</div></div>
<div id="xq-skip" class="stock__wrap"><div class="xq-skip-main">主栏</div><div class="xq-skip-side">侧栏</div></div>
</body></html>"""

# 雪球文章 / 状态详情页的线上结构：整页容器 .article__page（1150 居中）里是
# 固定定位的左导航 + 内容行（正文列 + 右侧栏），页面根节点还挂着一个非 fixed 的
# 浮层。几何兜底若把整页容器当「主栏」配对，版心规则会把整页收窄到 1000 并居中，
# 内容整体向右偏移（真实线上问题）。
XQ_PAGE_WRAP_HTML = """<!doctype html><html><head><meta charset="utf-8"><style>
html,body{margin:0;font:14px/1.5 sans-serif}
.xq-page{width:1150px;margin:0 auto}
.xq-leftnav{float:left;position:fixed;width:180px;height:572px;background:#f2f6ff}
.xq-out{display:flex;margin-left:180px}
.xq-content{width:680px;min-height:1200px;background:#fff}
.xq-rt{width:280px;min-height:1200px;background:#eee}
.xq-widget{position:absolute;right:10px;top:300px;width:300px;height:400px;background:#dfd}
</style></head><body>
<div id="app">
<div class="xq-page"><div class="xq-leftnav">导航</div><div class="xq-out"><div class="xq-content">正文</div><div class="xq-rt">侧栏</div></div></div>
<div class="xq-widget">浮层</div>
</div>
</body></html>"""

results, check = make_checker()
errors = []


def open_page(browser, host, path, html, cfg, width=1400, height=900):
    ctx = browser.new_context(viewport={"width": width, "height": height})
    ctx.add_init_script(GM_STUBS)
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
    pg.goto("https://%s%s" % (host, path), wait_until="load")
    pg.add_script_tag(url="https://%s/us.js" % host)
    pg.wait_for_timeout(150)
    return ctx, pg


with sync_playwright() as p:
    browser = launch(p)
    try:
        # ---- A: 知乎随机类名布局，共享几何兜底接管 ----
        try:
            ctx, pg = open_page(browser, "www.zhihu.com", "/question/19550225", ZH_HTML,
                                copy.deepcopy(DEFAULT_CONFIG))
            wait_for(pg, """() => {
              const s = document.querySelector('.css-side');
              return s && getComputedStyle(s).display === 'none' && !!document.querySelector('[data-wb-zh-done]');
            }""")
            st = pg.evaluate("""() => {
              const main = document.querySelector('.css-main');
              const mr = main.getBoundingClientRect();
              const cw = document.documentElement.clientWidth;
              return {
                done: document.querySelector('.css-layout').getAttribute('data-wb-zh-done'),
                sideMark: document.querySelector('.css-side').getAttribute('data-wb-zh-side'),
                sideDisplay: getComputedStyle(document.querySelector('.css-side')).display,
                mainMark: main.getAttribute('data-wb-zh-main'),
                mainW: Math.round(mr.width), mainLeft: Math.round(mr.left),
                center: Math.round((cw - mr.width) / 2),
                cardRadius: getComputedStyle(document.querySelector('#card1')).borderRadius,
                asideVis: getComputedStyle(document.querySelector('aside')).visibility,
                createPos: getComputedStyle(document.querySelector('#create')).position,
                createVis: getComputedStyle(document.querySelector('#create')).visibility,
                createMark: document.querySelector('#create').getAttribute('data-wb-zh-create'),
                kanshan: getComputedStyle(document.querySelector('#kanshan')).display
              };
            }""")
            check("A1 随机类名布局：几何兜底识别并隐藏侧栏",
                  st["done"] == "1" and st["sideMark"] == "1" and st["sideDisplay"] == "none", st)
            check("A2 知乎主栏宽度默认 850 且居中",
                  abs(st["mainW"] - 850) <= 2 and abs(st["mainLeft"] - st["center"]) <= 2, st)
            check("A3 几何标记主栏并套用卡片样式",
                  st["mainMark"] in ("1", "block") and st["cardRadius"] == "12px", st)
            check("A4 左导航隐藏、创作按钮固定右下角、看山隐藏",
                  st["asideVis"] == "hidden" and st["createPos"] == "fixed"
                  and st["createVis"] == "visible" and st["createMark"] == "1"
                  and st["kanshan"] == "none", st)
            ctx.close()
        except Exception as e:  # noqa: BLE001
            check("A 知乎随机类名布局", False, repr(e))

        # ---- B: 弹窗内的两列布局不得被几何扫描误标 ----
        try:
            ctx, pg = open_page(browser, "www.zhihu.com", "/question/19550225", ZH_DIALOG_HTML,
                                copy.deepcopy(DEFAULT_CONFIG))
            wait_for(pg, "() => !!document.querySelector('.css-layout[data-wb-zh-done]')")
            st = pg.evaluate("""() => {
              const row = document.querySelector('.dlg-row');
              const main = document.querySelector('.dlg-main');
              const side = document.querySelector('.dlg-side');
              return {
                rowMarks: [row.getAttribute('data-wb-zh-done'),
                           row.getAttribute('data-wb-zh-side'),
                           row.getAttribute('data-wb-zh-main')],
                mainMark: main.getAttribute('data-wb-zh-main'),
                sideMark: side.getAttribute('data-wb-zh-side'),
                sideDisplay: getComputedStyle(side).display,
                mainW: Math.round(main.getBoundingClientRect().width),
                pageSide: getComputedStyle(document.querySelector('.css-side')).display,
                pageRailMark: document.querySelector('body > aside').getAttribute('data-wb-zh-rail'),
                pageRailVis: getComputedStyle(document.querySelector('body > aside')).visibility,
                dlgRailMark: document.querySelector('#dlg-aside').getAttribute('data-wb-zh-rail'),
                dlgRailVis: getComputedStyle(document.querySelector('#dlg-aside')).visibility
              };
            }""")
            check("B1 弹窗内两列布局不被几何扫描误标",
                  st["rowMarks"] == [None, None, None] and st["mainMark"] is None
                  and st["sideMark"] is None, st)
            check("B2 弹窗侧区保持可见且尺寸不变",
                  st["sideDisplay"] != "none" and abs(st["mainW"] - 850) <= 2, st)
            check("B3 页面正常侧栏仍被隐藏", st["pageSide"] == "none", st)
            check("B4 左导航仅隐藏已标记的页面导航，弹窗同类 aside 不误伤",
                  st["pageRailMark"] == "1" and st["pageRailVis"] == "hidden"
                  and st["dlgRailMark"] is None and st["dlgRailVis"] != "hidden", st)
            ctx.close()
        except Exception as e:  # noqa: BLE001
            check("B 弹窗不误伤", False, repr(e))

        # ---- V: 默认收起 / 双击收起 / 推荐页两侧快捷收起 ----
        try:
            ctx, pg = open_page(browser, "www.zhihu.com", "/question/19550225",
                                ZH_COLLAPSE_HTML, copy.deepcopy(DEFAULT_CONFIG), width=1200)
            wait_for(pg, "() => window.__moreClicks.length >= 3")
            st = pg.evaluate("""() => ({
              clicks: window.__moreClicks.slice(),
              seen: document.querySelectorAll('[data-wb-zh-auto-seen]').length
            })""")
            check("V0 问题页进入后默认自动收起回答，同一回答不重复点击且跳过已收起 / 弹窗",
                  st["clicks"] == ["retract1", "retract2a", "more4"] and st["seen"] == 4, st)

            pg.evaluate("""() => {
              window.__moreClicks = [];
              const root = document.getElementById('rc1');
              root.classList.remove('is-collapsed');
              const marker = document.createElement('div');
              marker.className = 'RichContent-inner';
              marker.textContent = '用户展开后的内容';
              root.appendChild(marker);
            }""")
            pg.wait_for_timeout(120)
            clicks = pg.evaluate("() => window.__moreClicks.slice()")
            check("V0b 用户手动展开已自动处理过的回答后，不会再次被强制收起", clicks == [], clicks)
            ctx.close()

            cfg = copy.deepcopy(DEFAULT_CONFIG)
            cfg["modules"]["zhihuWide"]["autoCollapseAnswers"] = False
            ctx, pg = open_page(browser, "www.zhihu.com", "/question/19550225",
                                ZH_COLLAPSE_HTML, cfg, width=1200)
            wait_for(pg, "() => document.documentElement.getAttribute('data-wb-zh-page') === 'question'")
            pg.wait_for_timeout(200)
            pg.dblclick("#ans1-text")
            pg.wait_for_timeout(80)
            clicks = pg.evaluate("() => window.__moreClicks.slice()")
            check("V1 双击回答正文收起全部展开态回答，同一回答不重复点击且跳过已收起 / 弹窗",
                  clicks == ["retract1", "retract2a", "more4"], clicks)

            pg.evaluate("() => { window.__moreClicks = []; }")
            pg.dblclick("#ignore-input")
            pg.wait_for_timeout(60)
            pg.dblclick("#ignore-btn")
            pg.wait_for_timeout(60)
            pg.dblclick("#dlg-text")
            pg.wait_for_timeout(60)
            clicks = pg.evaluate("() => window.__moreClicks.slice()")
            check("V2 双击输入框 / 按钮 / 弹窗不触发收起", clicks == [], clicks)
            ctx.close()

            cfg = copy.deepcopy(DEFAULT_CONFIG)
            cfg["modules"]["zhihuWide"]["autoCollapseAnswers"] = False
            cfg["modules"]["zhihuWide"]["doubleClickCollapse"] = False
            ctx, pg = open_page(browser, "www.zhihu.com", "/question/19550225",
                                ZH_COLLAPSE_HTML, cfg, width=1200)
            wait_for(pg, "() => document.documentElement.getAttribute('data-wb-zh-page') === 'question'")
            pg.wait_for_timeout(200)
            pg.dblclick("#ans1-text")
            pg.wait_for_timeout(80)
            clicks = pg.evaluate("() => window.__moreClicks.slice()")
            check("V3 面板关闭双击收起设置后不触发", clicks == [], clicks)
            ctx.close()

            ctx, pg = open_page(browser, "www.zhihu.com", "/",
                                ZH_FEED_COLLAPSE_HTML, copy.deepcopy(DEFAULT_CONFIG), width=1200)
            wait_for(pg, "() => window.__feedClicks.length >= 1")
            clicks = pg.evaluate("() => window.__feedClicks.slice()")
            check("V4 推荐页默认自动收起展开态回答，不误点评论收起按钮",
                  clicks == ["feed-answer1"], clicks)
            ctx.close()

            cfg = copy.deepcopy(DEFAULT_CONFIG)
            cfg["modules"]["zhihuWide"]["autoCollapseAnswers"] = False
            ctx, pg = open_page(browser, "www.zhihu.com", "/",
                                ZH_FEED_COLLAPSE_HTML, cfg, width=1200)
            wait_for(pg, "() => document.documentElement.getAttribute('data-wb-zh-page') === 'feed'")
            pg.wait_for_timeout(200)
            pg.click("#feed-container", position={"x": 40, "y": 300})
            pg.wait_for_timeout(100)
            clicks = pg.evaluate("() => window.__feedClicks.slice()")
            check("V5 推荐页左键单击左侧空白处，先收起当前回答评论再收起回答",
                  clicks == ["feed-comment1", "feed-answer1"], clicks)

            pg.evaluate("() => { window.__feedClicks = []; }")
            pg.click("#feed-text1")
            pg.wait_for_timeout(80)
            clicks = pg.evaluate("() => window.__feedClicks.slice()")
            check("V6 点击推荐页回答正文不会触发两侧快捷收起", clicks == [], clicks)
            ctx.close()

            cfg = copy.deepcopy(DEFAULT_CONFIG)
            cfg["modules"]["zhihuWide"]["autoCollapseAnswers"] = False
            cfg["modules"]["zhihuWide"]["sideClickCollapse"] = False
            ctx, pg = open_page(browser, "www.zhihu.com", "/",
                                ZH_FEED_COLLAPSE_HTML, cfg, width=1200)
            wait_for(pg, "() => document.documentElement.getAttribute('data-wb-zh-page') === 'feed'")
            pg.wait_for_timeout(200)
            pg.click("#feed-container", position={"x": 40, "y": 300})
            pg.wait_for_timeout(80)
            clicks = pg.evaluate("() => window.__feedClicks.slice()")
            check("V7 面板关闭推荐页两侧快捷收起后不触发", clicks == [], clicks)
            ctx.close()
        except Exception as e:  # noqa: BLE001
            check("V 默认收起 / 双击 / 推荐页快捷收起", False, repr(e))

        # ---- C: 模块关闭时样式、标记、布局全部还原 ----
        try:
            cfg = copy.deepcopy(DEFAULT_CONFIG)
            cfg["modules"]["zhihuWide"]["enabled"] = False
            ctx, pg = open_page(browser, "www.zhihu.com", "/question/19550225", ZH_HTML, cfg)
            pg.wait_for_timeout(700)
            st = pg.evaluate("""() => ({
              marks: document.querySelectorAll('[data-wb-zh-done],[data-wb-zh-side],[data-wb-zh-main]').length,
              sideDisplay: getComputedStyle(document.querySelector('.css-side')).display,
              cardRadius: getComputedStyle(document.querySelector('#card1')).borderRadius,
              asideVis: getComputedStyle(document.querySelector('aside')).visibility,
              createPos: getComputedStyle(document.querySelector('#create')).position,
              styleCount: document.querySelectorAll('#wb-zh-wide-style,#wb-zh-wide-dyn').length,
              htmlCard: document.documentElement.getAttribute('data-wb-zh-card'),
              htmlNav: document.documentElement.getAttribute('data-wb-zh-nav')
            })""")
            check("C1 模块关闭：无样式表与布局标记",
                  st["styleCount"] == 0 and st["marks"] == 0 and st["htmlCard"] is None
                  and st["htmlNav"] is None, st)
            check("C2 模块关闭：侧栏显示、无卡片样式、左导航未隐藏",
                  st["sideDisplay"] != "none" and st["cardRadius"] == "0px"
                  and st["asideVis"] == "visible" and st["createPos"] == "static", st)
            ctx.close()
        except Exception as e:  # noqa: BLE001
            check("C 模块关闭还原", False, repr(e))

        # ---- D / E: 雪球共享几何兜底、skipPair 豁免、布局翻转复检 ----
        try:
            ctx, pg = open_page(browser, "xueqiu.com", "/S/SH600519", XQ_HTML,
                                copy.deepcopy(DEFAULT_CONFIG))
            wait_for(pg, """() => {
              const s = document.querySelector('.xq-side');
              return s && getComputedStyle(s).display === 'none'
                && !!document.querySelector('#xq-fallback[data-wb-xq-done]');
            }""")
            st = pg.evaluate("""() => {
              const skip = document.querySelector('#xq-skip');
              return {
                done: document.querySelector('#xq-fallback').getAttribute('data-wb-xq-done'),
                sideMark: document.querySelector('.xq-side').getAttribute('data-wb-xq-side'),
                mainMark: document.querySelector('.xq-main').getAttribute('data-wb-xq-main'),
                sideDisplay: getComputedStyle(document.querySelector('.xq-side')).display,
                skipDone: skip.getAttribute('data-wb-xq-done'),
                skipMarks: skip.querySelectorAll('[data-wb-xq-side],[data-wb-xq-main]').length,
                skipSideDisplay: getComputedStyle(document.querySelector('.xq-skip-side')).display,
                skipMainW: Math.round(document.querySelector('.xq-skip-main').getBoundingClientRect().width)
              };
            }""")
            check("D1 雪球随机类名布局：共享几何兜底隐藏侧栏并打标",
                  st["done"] == "1" and st["sideMark"] == "1"
                  and st["mainMark"] in ("1", "block") and st["sideDisplay"] == "none", st)
            check("D2 skipPair 容器不参与几何配对",
                  st["skipDone"] is None and st["skipMarks"] == 0
                  and st["skipSideDisplay"] != "none" and abs(st["skipMainW"] - 900) <= 2, st)

            # E: 布局翻转（SPA 复用节点后变为主窄侧宽）→ 复检撤销标记并恢复显示
            pg.evaluate("""() => {
              const m = document.querySelector('.xq-main');
              const s = document.querySelector('.xq-side');
              m.style.width = '300px';
              s.style.width = '900px';
              window.dispatchEvent(new Event('resize'));
            }""")
            wait_for(pg, """() => !document.querySelector('[data-wb-xq-done]')
              && getComputedStyle(document.querySelector('.xq-side')).display !== 'none'""",
                     timeout=7000)
            st = pg.evaluate("""() => ({
              marks: document.querySelectorAll('[data-wb-xq-done],[data-wb-xq-side],[data-wb-xq-main]').length,
              sideDisplay: getComputedStyle(document.querySelector('.xq-side')).display
            })""")
            check("E1 布局翻转后复检撤销标记并恢复显示",
                  st["marks"] == 0 and st["sideDisplay"] != "none", st)
            ctx.close()
        except Exception as e:  # noqa: BLE001
            check("D/E 雪球共享几何与复检", False, repr(e))

        # ---- E2: 整页容器不得被几何兜底当作主栏配对（否则版心居中导致整页右移） ----
        try:
            ctx, pg = open_page(browser, "xueqiu.com", "/4406887246/421560385",
                                XQ_PAGE_WRAP_HTML, copy.deepcopy(DEFAULT_CONFIG), width=1200)
            pg.wait_for_timeout(4500)
            st = pg.evaluate("""() => {
              const rect = (sel) => {
                const el = document.querySelector(sel);
                const r = el.getBoundingClientRect();
                return { x: Math.round(r.left), w: Math.round(r.width) };
              };
              const page = document.querySelector('.xq-page');
              const vw = document.documentElement.clientWidth;
              return {
                page: rect('.xq-page'),
                center: Math.round((vw - 1150) / 2),
                pageMain: page.getAttribute('data-wb-xq-main'),
                pageSide: page.getAttribute('data-wb-xq-side'),
                leftnav: rect('.xq-leftnav'),
                content: rect('.xq-content'),
                sideDisplay: getComputedStyle(document.querySelector('.xq-rt')).display,
                widgetDisplay: getComputedStyle(document.querySelector('.xq-widget')).display
              };
            }""")
            check("E2 整页容器不被当作主栏：保持 1150 居中、内容不右移",
                  st["pageMain"] is None and st["pageSide"] is None
                  and abs(st["page"]["w"] - 1150) <= 2
                  and abs(st["page"]["x"] - st["center"]) <= 2
                  and abs(st["leftnav"]["x"] - st["center"]) <= 2
                  and abs(st["content"]["x"] - (st["center"] + 180)) <= 2, st)
            check("E3 外层浮层不被误隐藏，内部侧栏仍由几何兜底隐藏",
                  st["widgetDisplay"] != "none" and st["sideDisplay"] == "none", st)
            ctx.close()
        except Exception as e:  # noqa: BLE001
            check("E2/E3 整页容器保护", False, repr(e))

        check("F1 无未捕获页面异常", len(errors) == 0, errors[:3])

        # ---- G: 新版知乎问题页（QuestionPage 布局）：回答区铺满主栏 + 卡片样式 ----
        try:
            ctx, pg = open_page(browser, "www.zhihu.com", "/question/19550225",
                                ZH_NEW_HTML, copy.deepcopy(DEFAULT_CONFIG))
            wait_for(pg, "() => !!document.querySelector('#wb-zh-wide-style')")
            pg.wait_for_timeout(300)
            st = pg.evaluate("""() => {
              const rect = (sel) => {
                const el = document.querySelector(sel);
                const r = el.getBoundingClientRect();
                return { w: Math.round(r.width), x: Math.round(r.left) };
              };
              const card = getComputedStyle(document.querySelector('#qcard'));
              return {
                side: getComputedStyle(document.querySelector('#qside')).display,
                main: rect('.Question-mainColumn'),
                header: rect('#qheader'),
                answers: rect('#qanswers'),
                list: rect('#qlist'),
                card: rect('#qcard'),
                rich: rect('.RichContent'),
                radius: card.borderRadius,
                border: card.borderTopWidth + ' ' + card.borderTopStyle,
                pad: card.paddingLeft + ' ' + card.paddingRight,
                vw: document.documentElement.clientWidth
              };
            }""")
            check("G1 新版问题页：侧栏隐藏，主栏按配置宽度 850 居中",
                  st["side"] == "none" and abs(st["main"]["w"] - 850) <= 2
                  and abs(st["main"]["x"] - round((st["vw"] - st["main"]["w"]) / 2)) <= 2, st)
            check("G2 问题头部 / 回答区内部定宽子区块全部铺满主栏（原约 694px）",
                  abs(st["header"]["w"] - 850) <= 2
                  and abs(st["answers"]["w"] - 850) <= 2
                  and abs(st["list"]["w"] - 850) <= 2
                  and abs(st["card"]["w"] - 850) <= 2
                  and st["rich"]["w"] > 800, st)
            check("G3 新版问题页回答卡片套用简约卡片样式（圆角 / 细边框 / 内边距）",
                  st["radius"] == "12px" and st["border"] == "1px solid"
                  and st["pad"] == "18px 18px", st)
            ctx.close()
        except Exception as e:  # noqa: BLE001
            check("G 新版知乎问题页回答区", False, repr(e))

        # ---- H: 知乎新版 UI（LeanAppHeaderBar + CSS 变量 / 外壳 flex）问题页 ----
        try:
            ctx, pg = open_page(browser, "www.zhihu.com", "/question/1170370671",
                                ZH_NEWUI_HTML, copy.deepcopy(DEFAULT_CONFIG), width=1200)
            wait_for(pg, "() => document.documentElement.getAttribute('data-wb-zh-new') === '1'"
                         " && !!document.querySelector('#shell[data-wb-zh-shell]')"
                         " && !!document.querySelector('#create[data-wb-zh-create]')")
            pg.wait_for_timeout(300)
            st = pg.evaluate("""() => {
              const rect = (sel) => {
                const el = document.querySelector(sel);
                const r = el.getBoundingClientRect();
                return { w: Math.round(r.width), x: Math.round(r.left) };
              };
              const htmlStyle = getComputedStyle(document.documentElement);
              const create = document.querySelector('#create');
              const ccs = getComputedStyle(create);
              const cr = create.getBoundingClientRect();
              const card = getComputedStyle(document.querySelector('#qcard'));
              return {
                newFlag: document.documentElement.getAttribute('data-wb-zh-new'),
                sidenavVar: htmlStyle.getPropertyValue('--sidenav-width').trim(),
                shellAttr: document.querySelector('#shell').getAttribute('data-wb-zh-shell'),
                mainShellAttr: document.querySelector('#main-shell').getAttribute('data-wb-zh-main-shell'),
                railSlotAttr: document.querySelector('#rail-slot').getAttribute('data-wb-zh-rail-slot'),
                spacerDisplay: getComputedStyle(document.querySelector('#shell-spacer')).display,
                rightDisplay: getComputedStyle(document.querySelector('#shell-right')).display,
                asideVis: getComputedStyle(document.querySelector('aside')).visibility,
                createMark: create.getAttribute('data-wb-zh-create'),
                createPos: ccs.position,
                createVis: ccs.visibility,
                createW: Math.round(cr.width),
                kanshan: getComputedStyle(document.querySelector('#kanshan')).display,
                side: getComputedStyle(document.querySelector('#qside')).display,
                headerSide: getComputedStyle(document.querySelector('#qheader-side')).display,
                main: rect('#qmaincol'),
                header: rect('#qheader'),
                headerMain: rect('#qheader-main'),
                headerFooter: rect('#qheader-footer'),
                viewAll: rect('#qviewall'),
                list: rect('#qlist'),
                card: rect('#qcard'),
                rich: rect('.RichContent'),
                shellW: Math.round(document.querySelector('#shell').getBoundingClientRect().width),
                mainShellW: Math.round(document.querySelector('#main-shell').getBoundingClientRect().width),
                railSlotW: Math.round(document.querySelector('#rail-slot').getBoundingClientRect().width),
                vw: document.documentElement.clientWidth,
                sw: document.documentElement.scrollWidth,
                radius: card.borderRadius,
                border: card.borderTopWidth + ' ' + card.borderTopStyle,
                pad: card.paddingLeft + ' ' + card.paddingRight
              };
            }""")
            check("H1 新版 UI：左导航隐藏、创作按钮仍在右下角、看山隐藏、侧栏隐藏",
                  st["newFlag"] == "1" and st["sidenavVar"] == "0px"
                  and st["asideVis"] == "hidden" and st["side"] == "none"
                  and st["headerSide"] == "none"
                  and st["createMark"] == "1" and st["createPos"] == "fixed"
                  and st["createVis"] == "visible" and st["createW"] > 0
                  and st["kanshan"] == "none", st)
            check("H2 新版 UI：外壳收口（左栏槽位零宽、占位项隐藏、主区占满视口、无横向溢出）",
                  st["shellAttr"] == "1" and st["mainShellAttr"] == "1"
                  and st["railSlotAttr"] == "1" and st["railSlotW"] == 0
                  and st["spacerDisplay"] == "none" and st["rightDisplay"] == "none"
                  and abs(st["shellW"] - st["vw"]) <= 2
                  and abs(st["mainShellW"] - st["vw"]) <= 2
                  and st["sw"] <= st["vw"] + 1, st)
            check("H3 新版 UI：问题主列按配置宽度 850 居中（不再被压成窄列）",
                  abs(st["main"]["w"] - 850) <= 2
                  and abs(st["main"]["x"] - round((st["vw"] - 850) / 2)) <= 2, st)
            check("H4 新版 UI：问题头部 / 操作栏 / 查看全部 / 回答卡片与主列同宽同左边界",
                  abs(st["header"]["w"] - 850) <= 2
                  and abs(st["header"]["x"] - st["main"]["x"]) <= 2
                  and abs(st["headerMain"]["w"] - 850) <= 2
                  and abs(st["headerFooter"]["w"] - 850) <= 2
                  and abs(st["viewAll"]["w"] - 850) <= 2
                  and abs(st["list"]["w"] - 850) <= 2
                  and abs(st["card"]["w"] - 850) <= 2
                  and st["rich"]["w"] > 800, st)
            check("H5 新版 UI：回答卡片套用简约卡片样式",
                  st["radius"] == "12px" and st["border"] == "1px solid"
                  and st["pad"] == "18px 18px", st)
            ctx.close()
        except Exception as e:  # noqa: BLE001
            check("H 新版知乎问题页", False, repr(e))

        # ---- I: 知乎新版 UI 用户主页 ----
        try:
            ctx, pg = open_page(browser, "www.zhihu.com", "/people/huang-wei-yan-30",
                                ZH_NEWUI_PROFILE_HTML, copy.deepcopy(DEFAULT_CONFIG), width=1200)
            wait_for(pg, "() => document.documentElement.getAttribute('data-wb-zh-new') === '1'"
                         " && !!document.querySelector('#shell[data-wb-zh-shell]')")
            pg.wait_for_timeout(300)
            st = pg.evaluate("""() => {
              const rect = (sel) => {
                const el = document.querySelector(sel);
                const r = el.getBoundingClientRect();
                return { w: Math.round(r.width), x: Math.round(r.left) };
              };
              const card = getComputedStyle(document.querySelector('#profile-card'));
              return {
                side: getComputedStyle(document.querySelector('#profile-side')).display,
                header: rect('#ProfileHeader'),
                headerMain: rect('#profile-header-main'),
                main: rect('#profile-maincol'),
                card: rect('#profile-card'),
                shellW: Math.round(document.querySelector('#shell').getBoundingClientRect().width),
                railSlotW: Math.round(document.querySelector('#rail-slot').getBoundingClientRect().width),
                vw: document.documentElement.clientWidth,
                sw: document.documentElement.scrollWidth,
                radius: card.borderRadius
              };
            }""")
            check("I1 新版用户主页：侧栏隐藏、左栏槽位零宽、无横向溢出",
                  st["side"] == "none" and st["railSlotW"] == 0
                  and abs(st["shellW"] - st["vw"]) <= 2
                  and st["sw"] <= st["vw"] + 1, st)
            check("I2 新版用户主页：头部外框保留两侧 padding（850+80）、内容区与主列 / 卡片同宽 850 且居中",
                  abs(st["header"]["w"] - 930) <= 2
                  and abs(st["headerMain"]["w"] - 850) <= 2
                  and abs(st["main"]["w"] - 850) <= 2
                  and abs(st["card"]["w"] - 850) <= 2
                  and abs(st["headerMain"]["x"] - st["main"]["x"]) <= 2
                  and abs(st["headerMain"]["x"] - st["card"]["x"]) <= 2
                  and abs(st["main"]["x"] - st["card"]["x"]) <= 2
                  and abs(st["main"]["x"] - round((st["vw"] - 850) / 2)) <= 2
                  and st["radius"] == "12px", st)
            ctx.close()
        except Exception as e:  # noqa: BLE001
            check("I 新版知乎用户主页", False, repr(e))

        # ---- J: 新版 UI 自适应宽度（0）与模块关闭还原 ----
        try:
            cfg = copy.deepcopy(DEFAULT_CONFIG)
            cfg["modules"]["zhihuWide"]["contentWidth"] = 0
            ctx, pg = open_page(browser, "www.zhihu.com", "/question/1170370671",
                                ZH_NEWUI_HTML, cfg, width=1200)
            wait_for(pg, "() => document.documentElement.getAttribute('data-wb-zh-new') === '1'"
                         " && !!document.querySelector('#shell[data-wb-zh-shell]')")
            pg.wait_for_timeout(300)
            st = pg.evaluate("""() => {
              const rect = (sel) => {
                const r = document.querySelector(sel).getBoundingClientRect();
                return { w: Math.round(r.width), x: Math.round(r.left) };
              };
              return {
                main: rect('#qmaincol'), header: rect('#qheader'), card: rect('#qcard'),
                vw: document.documentElement.clientWidth,
                sw: document.documentElement.scrollWidth
              };
            }""")
            expect_w = st["vw"] - 160
            check("J1 新版 UI 自适应宽度：主列 / 头部 / 卡片铺满视口减安全留白与两侧内边距且居中",
                  abs(st["main"]["w"] - expect_w) <= 3
                  and abs(st["header"]["w"] - expect_w) <= 3
                  and abs(st["card"]["w"] - expect_w) <= 3
                  and abs(st["main"]["x"] - 80) <= 2
                  and st["sw"] <= st["vw"] + 1, st)
            ctx.close()

            cfg = copy.deepcopy(DEFAULT_CONFIG)
            cfg["modules"]["zhihuWide"]["enabled"] = False
            ctx, pg = open_page(browser, "www.zhihu.com", "/question/1170370671",
                                ZH_NEWUI_HTML, cfg, width=1200)
            pg.wait_for_timeout(700)
            st = pg.evaluate("""() => {
              const aside = document.querySelector('aside');
              const main = document.querySelector('#qmaincol');
              return {
                styleCount: document.querySelectorAll('#wb-zh-wide-style,#wb-zh-wide-dyn').length,
                newFlag: document.documentElement.getAttribute('data-wb-zh-new'),
                shellMarks: document.querySelectorAll('[data-wb-zh-shell],[data-wb-zh-main-shell],'
                  + '[data-wb-zh-rail-slot],[data-wb-zh-shell-extra]').length,
                asideVis: getComputedStyle(aside).visibility,
                mainW: Math.round(main.getBoundingClientRect().width)
              };
            }""")
            check("J2 新版 UI 模块关闭：样式表 / 标记全部撤销，左导航与原生宽度还原",
                  st["styleCount"] == 0 and st["newFlag"] is None and st["shellMarks"] == 0
                  and st["asideVis"] != "hidden" and abs(st["mainW"] - 774) <= 2, st)
            ctx.close()
        except Exception as e:  # noqa: BLE001
            check("J 新版 UI 自适应与还原", False, repr(e))

        # ---- K: 新版 UI 热榜页卡片式排版 ----
        try:
            ctx, pg = open_page(browser, "www.zhihu.com", "/hot",
                                ZH_NEWUI_HOT_HTML, copy.deepcopy(DEFAULT_CONFIG), width=1200)
            wait_for(pg, "() => document.documentElement.getAttribute('data-wb-zh-new') === '1'"
                         " && !!document.querySelector('#shell[data-wb-zh-shell]')")
            pg.wait_for_timeout(300)
            st = pg.evaluate("""() => {
              const rect = (sel) => {
                const r = document.querySelector(sel).getBoundingClientRect();
                return { w: Math.round(r.width), x: Math.round(r.left), y: Math.round(r.top) };
              };
              const items = Array.from(document.querySelectorAll('.HotItem')).map((el) => {
                const cs = getComputedStyle(el);
                const r = el.getBoundingClientRect();
                return {
                  id: el.id, w: Math.round(r.width), x: Math.round(r.left),
                  radius: cs.borderRadius, border: cs.borderTopWidth + ' ' + cs.borderTopStyle,
                  pad: cs.paddingLeft + ' ' + cs.paddingRight, padTop: cs.paddingTop,
                  mb: cs.marginBottom, bg: cs.backgroundColor
                };
              });
              const create = document.querySelector('#create');
              return {
                hotlist: rect('#hotlist'), list: rect('#hotlist-list'), items,
                side: getComputedStyle(document.querySelector('#shell-right')).display,
                asideVis: getComputedStyle(document.querySelector('aside')).visibility,
                createPos: getComputedStyle(create).position,
                createVis: getComputedStyle(create).visibility,
                shellW: Math.round(document.querySelector('#shell').getBoundingClientRect().width),
                vw: document.documentElement.clientWidth,
                sw: document.documentElement.scrollWidth
              };
            }""")
            check("K1 新版热榜页：主列按配置宽度 850 居中、外壳收口无横向溢出、左导航隐藏",
                  abs(st["hotlist"]["w"] - 850) <= 2
                  and abs(st["hotlist"]["x"] - round((st["vw"] - 850) / 2)) <= 2
                  and st["side"] == "none" and st["asideVis"] == "hidden"
                  and st["createPos"] == "fixed" and st["createVis"] == "visible"
                  and abs(st["shellW"] - st["vw"]) <= 2 and st["sw"] <= st["vw"] + 1, st)
            cards_ok = all(
                abs(it["w"] - 850) <= 2
                and abs(it["x"] - st["hotlist"]["x"]) <= 2
                and it["radius"] == "12px" and it["border"] == "1px solid"
                and it["pad"] == "18px 18px" and it["padTop"] == "16px"
                and it["mb"] == "12px" for it in st["items"]
            ) and len(st["items"]) == 3
            check("K2 热榜条目套用卡片样式（850px 同宽、12px 圆角、1px 边框、16/18 内边距、12px 间距）",
                  cards_ok, st)
            ctx.close()
        except Exception as e:  # noqa: BLE001
            check("K 新版热榜页卡片式排版", False, repr(e))

        # ---- U: 按页宽度、卡片拆分与阅读排版设置 ----
        try:
            cfg = copy.deepcopy(DEFAULT_CONFIG)
            cfg["modules"]["zhihuWide"].update({
                "contentWidth": 850,
                "feedWidth": 920,
                "feedCardStyle": False,
                "answerCardStyle": True,
                "readerFontSize": 18,
                "readerLineHeight": 1.8
            })
            ctx, pg = open_page(browser, "www.zhihu.com", "/hot",
                                ZH_NEWUI_HOT_HTML, cfg, width=1300)
            wait_for(pg, "() => document.documentElement.getAttribute('data-wb-zh-new') === '1'"
                         " && !!document.querySelector('#shell[data-wb-zh-shell]')")
            pg.wait_for_timeout(300)
            st = pg.evaluate("""() => {
              const html = document.documentElement;
              const root = getComputedStyle(html);
              const item = getComputedStyle(document.querySelector('#hot1'));
              return {
                page: html.getAttribute('data-wb-zh-page'),
                hotW: Math.round(document.querySelector('#hotlist').getBoundingClientRect().width),
                card: html.getAttribute('data-wb-zh-card'),
                cardFeed: html.getAttribute('data-wb-zh-card-feed'),
                cardAnswer: html.getAttribute('data-wb-zh-card-answer'),
                itemRadius: item.borderRadius,
                itemBorderTop: item.borderTopWidth,
                readerFont: html.getAttribute('data-wb-zh-reader-font'),
                readerLine: html.getAttribute('data-wb-zh-reader-line'),
                fontVar: root.getPropertyValue('--wb-zh-reader-font-size').trim(),
                lineVar: root.getPropertyValue('--wb-zh-reader-line-height').trim()
              };
            }""")
            check("U1 热榜按 feedWidth=920 渲染并写入页面分类",
                  st["page"] == "feed" and abs(st["hotW"] - 920) <= 2, st)
            check("U2 卡片可拆分：关闭信息流卡片后热榜恢复原样式，回答卡片开关保持独立",
                  st["card"] == "1" and st["cardFeed"] is None and st["cardAnswer"] == "1"
                  and st["itemRadius"] != "12px" and st["itemBorderTop"] == "0px", st)
            check("U3 阅读排版变量仅在配置 > 0 时生效",
                  st["readerFont"] == "1" and st["readerLine"] == "1"
                  and st["fontVar"] == "18px" and st["lineVar"] == "1.8", st)
            ctx.close()

            cfg = copy.deepcopy(DEFAULT_CONFIG)
            cfg["modules"]["zhihuWide"].update({
                "contentWidth": 850,
                "questionWidth": 760,
                "feedWidth": 920
            })
            ctx, pg = open_page(browser, "www.zhihu.com", "/question/1170370671",
                                ZH_NEWUI_HTML, cfg, width=1200)
            wait_for(pg, "() => document.documentElement.getAttribute('data-wb-zh-page') === 'question'"
                         " && !!document.querySelector('#shell[data-wb-zh-shell]')")
            pg.wait_for_timeout(300)
            st = pg.evaluate("""() => {
              const r = document.querySelector('#qmaincol').getBoundingClientRect();
              return {
                page: document.documentElement.getAttribute('data-wb-zh-page'),
                w: Math.round(r.width),
                x: Math.round(r.left),
                vw: document.documentElement.clientWidth
              };
            }""")
            check("U4 问题页优先使用 questionWidth=760，不被 feedWidth 影响",
                  st["page"] == "question" and abs(st["w"] - 760) <= 2
                  and abs(st["x"] - round((st["vw"] - 760) / 2)) <= 2, st)
            ctx.close()
        except Exception as e:  # noqa: BLE001
            check("U 按页宽度 / 卡片拆分 / 阅读排版", False, repr(e))

        # ---- L: 新版问题页顶栏头部保持铺满整行，回答主列按配置宽度居中 ----
        try:
            ctx, pg = open_page(browser, "www.zhihu.com", "/question/2117219070928015648",
                                ZH_NEWUI_QHEAD_HTML, copy.deepcopy(DEFAULT_CONFIG), width=1400)
            wait_for(pg, "() => !!document.querySelector('#wb-zh-wide-dyn')")
            pg.wait_for_timeout(300)
            st = pg.evaluate("""() => {
              const rect = (sel) => {
                const r = document.querySelector(sel).getBoundingClientRect();
                return { w: Math.round(r.width), x: Math.round(r.left) };
              };
              return {
                head: rect('#phead'),
                title: rect('#qtitle'),
                pageHead: rect('#qpagehead'),
                pageH1: rect('#qpageh1'),
                main: rect('#qmaincol'),
                mark: document.querySelector('#phead').getAttribute('data-wb-zh-qhead'),
                side: getComputedStyle(document.querySelector('#qside')).display,
                vw: document.documentElement.clientWidth,
                sw: document.documentElement.scrollWidth
              };
            }""")
            check("L1 新版问题页：顶栏内的 PageHeader 与回答主列同宽同左边界（850 居中）",
                  st["mark"] is None
                  and abs(st["head"]["w"] - 850) <= 2
                  and abs(st["main"]["w"] - 850) <= 2
                  and abs(st["head"]["x"] - st["main"]["x"]) <= 2
                  and abs(st["main"]["x"] - round((st["vw"] - 850) / 2)) <= 2, st)
            check("L2 问题标题随头部收进配置宽度，与回答列同左边界",
                  abs(st["title"]["w"] - 850) <= 2
                  and abs(st["title"]["x"] - st["main"]["x"]) <= 2
                  and st["side"] == "none" and st["sw"] <= st["vw"] + 16, st)
            check("L3 首屏可见问题头部（QuestionPage 内 h1 整块）与回答主列同宽同左边界",
                  abs(st["pageHead"]["w"] - 850) <= 2
                  and abs(st["pageHead"]["x"] - st["main"]["x"]) <= 2
                  and abs(st["pageH1"]["w"] - 850) <= 2
                  and abs(st["pageH1"]["x"] - st["main"]["x"]) <= 2, st)
            diag = pg.evaluate("""() => {
              const d = typeof window.__wbZhDiag === 'function' ? window.__wbZhDiag() : null;
              if (!d) return null;
              return {
                structure: Object.keys(d.structure || {}),
                visible: d.structure.visibleQuestionHeader,
                main: d.structure.mainColumn,
                pageType: d.route.pageType,
                summary: d.contractSummary,
                styles: d.styles,
                events: (d.events || []).length,
                flags: d.flags
              };
            }""")
            check("L4 诊断快照：__wbZhDiag 输出结构契约命中 / 样式表 / 事件记录",
                  diag is not None
                  and len(diag["structure"]) >= 10
                  and diag["visible"]["count"] == 1
                  and diag["visible"]["rect"]["x"] == diag["main"]["rect"]["x"]
                  and diag["pageType"] == "question"
                  and diag["summary"]["page"] == "question"
                  and diag["summary"]["groups"]["question"]["hits"] >= 2
                  and diag["summary"]["relevant"].get("mainColumn") is True
                  and diag["styles"]["base"] and diag["styles"]["dyn"]
                  and diag["events"] >= 1 and diag["flags"]["newUi"] == "1", diag)
            ctx.close()
        except Exception as e:  # noqa: BLE001
            check("L 新版问题页顶栏头部铺满整行", False, repr(e))

        # ---- M: 问题页首屏 SSR（无语义类名、局部重定义布局变量）首帧即按配置宽度 ----
        try:
            ctx, pg = open_page(browser, "www.zhihu.com", "/question/2116885433758111387",
                                ZH_NEWUI_SSR_HTML, copy.deepcopy(DEFAULT_CONFIG), width=1400)
            wait_for(pg, "() => document.documentElement.getAttribute('data-wb-zh-q') === '1'"
                         " && !!document.querySelector('#wb-zh-wide-dyn')")
            pg.wait_for_timeout(300)
            st = pg.evaluate("""() => {
              const rect = (sel) => {
                const r = document.querySelector(sel).getBoundingClientRect();
                return { w: Math.round(r.width), x: Math.round(r.left) };
              };
              const cs = getComputedStyle(document.querySelector('#ssr-answers'));
              return {
                qFlag: document.documentElement.getAttribute('data-wb-zh-q'),
                head: rect('#phead'),
                answers: rect('#ssr-answers'),
                card: rect('#ssr-card'),
                ssrVar: cs.getPropertyValue('--container-main-column-width').trim(),
                vw: document.documentElement.clientWidth
              };
            }""")
            check("M1 问题页首屏：路由标记在首帧前置位，顶栏内 PageHeader 与回答区同宽同左边界",
                  st["qFlag"] == "1"
                  and abs(st["head"]["w"] - 850) <= 2
                  and abs(st["head"]["x"] - st["answers"]["x"]) <= 2
                  and abs(st["head"]["x"] - round((st["vw"] - 850) / 2)) <= 2, st)
            check("M2 问题页首屏：局部重定义的布局变量被强制覆写，回答容器首帧即 850 居中",
                  st["ssrVar"].startswith("max(320px,min(")
                  and "850px" in st["ssrVar"]
                  and "100vw - 80px" in st["ssrVar"]
                  and abs(st["answers"]["w"] - 850) <= 2
                  and abs(st["answers"]["x"] - round((st["vw"] - 850) / 2)) <= 2, st)
            ctx.close()
        except Exception as e:  # noqa: BLE001
            check("M 问题页首屏 SSR 首帧布局", False, repr(e))

        # ---- N: 热榜 → 点进问题页（SPA 路由切换）全流程 ----
        try:
            ctx, pg = open_page(browser, "www.zhihu.com", "/hot",
                                ZH_NEWUI_HOTSPA_HTML, copy.deepcopy(DEFAULT_CONFIG), width=1400)
            wait_for(pg, "() => !!document.querySelector('#wb-zh-wide-dyn')")
            pg.wait_for_timeout(300)
            before = pg.evaluate("""() => ({
              q: document.documentElement.getAttribute('data-wb-zh-q'),
              hotW: Math.round(document.querySelector('#hotlist').getBoundingClientRect().width)
            })""")
            pg.click("#hotlink")
            wait_for(pg, """() => document.documentElement.getAttribute('data-wb-zh-q') === '1'
                         && !!document.querySelector('#phead')""", timeout=3000)
            pg.wait_for_timeout(150)
            early = pg.evaluate("""() => {
              const rect = (sel) => {
                const r = document.querySelector(sel).getBoundingClientRect();
                return { w: Math.round(r.width), x: Math.round(r.left) };
              };
              return {
                q: document.documentElement.getAttribute('data-wb-zh-q'),
                semantic: !!document.querySelector('.Question-mainColumn'),
                head: rect('#phead'), answers: rect('#ssr-answers'),
                vw: document.documentElement.clientWidth,
                sw: document.documentElement.scrollWidth,
                railW: Math.round(document.getElementById('rail-slot').getBoundingClientRect().width)
              };
            }""")
            pg.wait_for_timeout(600)
            late = pg.evaluate("""() => {
              const rect = (sel) => {
                const r = document.querySelector(sel).getBoundingClientRect();
                return { w: Math.round(r.width), x: Math.round(r.left) };
              };
              return {
                semantic: !!document.querySelector('.Question-mainColumn'),
                head: rect('#phead'), answers: rect('#ssr-answers'),
                vw: document.documentElement.clientWidth
              };
            }""")
            check("N1 热榜页：问题路由标记未误置位，热榜主列已是 850",
                  before["q"] is None and abs(before["hotW"] - 850) <= 2, before)
            check("N2 点进问题页首帧（语义类名未出现）：头部与回答区即 850 同宽同左边界",
                  early["q"] == "1" and not early["semantic"]
                  and abs(early["head"]["w"] - 850) <= 2
                  and abs(early["answers"]["w"] - 850) <= 2
                  and abs(early["head"]["x"] - early["answers"]["x"]) <= 3
                  and abs(early["answers"]["x"] - round((early["vw"] - 850) / 2)) <= 2
                  and early["sw"] <= early["vw"] + 16, early)
            check("N3 水合后（语义类名出现）布局保持正确",
                  late["semantic"]
                  and abs(late["head"]["w"] - 850) <= 2
                  and abs(late["answers"]["w"] - 850) <= 2
                  and abs(late["head"]["x"] - late["answers"]["x"]) <= 3, late)
            ctx.close()
        except Exception as e:  # noqa: BLE001
            check("N 热榜点进问题页 SPA 路由切换", False, repr(e))

        # ---- O: 热榜点击问题链接，页面先渲染、URL 稍后更新（不等路由回调 / 防抖） ----
        try:
            ctx, pg = open_page(browser, "www.zhihu.com", "/hot",
                                ZH_NEWUI_HOTSPA_DELAY_HTML, copy.deepcopy(DEFAULT_CONFIG), width=1400)
            wait_for(pg, "() => !!document.querySelector('#wb-zh-wide-dyn')")
            pg.wait_for_timeout(300)
            pg.click("#hotlink")
            wait_for(pg, "() => !!document.querySelector('#phead')", timeout=3000)
            early = pg.evaluate("""() => {
              const rect = (sel) => {
                const r = document.querySelector(sel).getBoundingClientRect();
                return { w: Math.round(r.width), x: Math.round(r.left) };
              };
              return {
                path: location.pathname,
                q: document.documentElement.getAttribute('data-wb-zh-q'),
                semantic: !!document.querySelector('.Question-mainColumn'),
                head: rect('#phead'), answers: rect('#ssr-answers')
              };
            }""")
            check("O1 点击问题链接即预置路由标记：URL 尚未更新时新页面首帧头部与回答区即 850 渲染",
                  early["path"] == "/hot" and early["q"] == "1" and not early["semantic"]
                  and abs(early["head"]["w"] - 850) <= 2
                  and abs(early["answers"]["w"] - 850) <= 2
                  and abs(early["head"]["x"] - early["answers"]["x"]) <= 3, early)
            wait_for(pg, "() => location.pathname.startsWith('/question/')", timeout=3000)
            pg.wait_for_timeout(250)
            late = pg.evaluate("""() => {
              const rect = (sel) => {
                const r = document.querySelector(sel).getBoundingClientRect();
                return { w: Math.round(r.width), x: Math.round(r.left) };
              };
              return {
                q: document.documentElement.getAttribute('data-wb-zh-q'),
                head: rect('#phead'), answers: rect('#ssr-answers'),
                vw: document.documentElement.clientWidth,
                sw: document.documentElement.scrollWidth,
                railW: Math.round(document.getElementById('rail-slot').getBoundingClientRect().width)
              };
            }""")
            check("O2 URL 更新后头部与回答区同宽同左边界，外壳收口无横向溢出",
                  late["q"] == "1"
                  and abs(late["head"]["w"] - 850) <= 2
                  and abs(late["answers"]["w"] - 850) <= 2
                  and abs(late["head"]["x"] - late["answers"]["x"]) <= 3
                  and abs(late["answers"]["x"] - round((late["vw"] - 850) / 2)) <= 2
                  and late["railW"] == 0 and late["sw"] <= late["vw"] + 16, late)
            ctx.close()
            ctx, pg = open_page(browser, "www.zhihu.com", "/hot",
                                ZH_NEWUI_HOTSPA_DELAY_HTML, copy.deepcopy(DEFAULT_CONFIG), width=1400)
            wait_for(pg, "() => !!document.querySelector('#wb-zh-wide-dyn')")
            pg.wait_for_timeout(300)
            pg.click("#fakeq")
            pg.wait_for_timeout(650)
            reverted = pg.evaluate("""() => ({
              path: location.pathname,
              q: document.documentElement.getAttribute('data-wb-zh-q')
            })""")
            check("O3 问题链接被站点拦截未跳转：预置标记在校验后撤销",
                  reverted["path"] == "/hot" and reverted["q"] is None, reverted)
            ctx.close()
        except Exception as e:  # noqa: BLE001
            check("O 热榜点击预置问题路由标记（URL 后更新）", False, repr(e))

        # ---- P: 首页 Tab 切换（关注 → 推荐 / 路由切热榜 / 无 URL 页内切换）回到顶部 ----
        try:
            ctx, pg = open_page(browser, "www.zhihu.com", "/follow",
                                ZH_NEWUI_TABS_HTML, copy.deepcopy(DEFAULT_CONFIG), width=1400)
            wait_for(pg, "() => !!document.querySelector('#wb-zh-wide-dyn')")
            pg.wait_for_timeout(300)
            pg.evaluate("() => window.scrollTo(0, 900)")
            pg.wait_for_timeout(120)
            before = pg.evaluate("() => ({ path: location.pathname, y: Math.round(window.pageYOffset) })")
            pg.click("#tab-recommend")
            wait_for(pg, "() => location.pathname === '/'", timeout=2000)
            pg.wait_for_timeout(150)
            after = pg.evaluate("""() => ({
              path: location.pathname,
              y: Math.round(window.pageYOffset || document.documentElement.scrollTop || 0),
              item: !!document.querySelector('#rec-item')
            })""")
            check("P1 关注 → 推荐 Tab 切换：新 Tab 自动回到顶部",
                  before["path"] == "/follow" and before["y"] >= 800
                  and after["path"] == "/" and after["y"] <= 2 and after["item"],
                  {"before": before, "after": after})
            pg.evaluate("() => window.scrollTo(0, 800)")
            pg.wait_for_timeout(120)
            pg.evaluate("() => history.pushState({}, '', '/hot')")
            wait_for(pg, "() => location.pathname === '/hot'", timeout=2000)
            pg.wait_for_timeout(150)
            hot = pg.evaluate("""() => ({
              path: location.pathname,
              y: Math.round(window.pageYOffset || document.documentElement.scrollTop || 0)
            })""")
            check("P2 路由 pushState 切到热榜 Tab：滚动位置回到顶部",
                  hot["path"] == "/hot" and hot["y"] <= 2, hot)
            pg.evaluate("() => window.scrollTo(0, 700)")
            pg.wait_for_timeout(120)
            pg.click("#tab-plain")
            pg.wait_for_timeout(150)
            plain = pg.evaluate("""() => ({
              path: location.pathname,
              y: Math.round(window.pageYOffset || document.documentElement.scrollTop || 0),
              item: !!document.querySelector('#plain-item')
            })""")
            check("P3 不改 URL 的页内 Tab 点击：同样回到顶部",
                  plain["path"] == "/hot" and plain["y"] <= 2 and plain["item"], plain)
            ctx.close()
        except Exception as e:  # noqa: BLE001
            check("P 首页 Tab 切换回到顶部", False, repr(e))

        # ---- Q: 用户主页吸顶头部：--container-width 含两侧 padding，插槽不被挤窄、按钮不换行 ----
        try:
            ctx, pg = open_page(browser, "www.zhihu.com", "/people/huang-wei-yan-30",
                                ZH_NEWUI_PROFILE_STICKY_HTML, copy.deepcopy(DEFAULT_CONFIG), width=1110)
            wait_for(pg, "() => document.documentElement.getAttribute('data-wb-zh-new') === '1'"
                         " && !!document.querySelector('#shell[data-wb-zh-shell]')")
            pg.wait_for_timeout(300)
            st = pg.evaluate("""() => {
              const rect = (sel) => {
                const r = document.querySelector(sel).getBoundingClientRect();
                return { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) };
              };
              const rootW = (() => {
                const d = document.createElement('div');
                d.style.cssText = 'position:absolute;visibility:hidden;width:var(--container-width)';
                document.body.appendChild(d);
                const w = Math.round(d.getBoundingClientRect().width);
                d.remove();
                return w;
              })();
              const a = rect('#btn-follow');
              const b = rect('#btn-message');
              return {
                rootW, outlet: rect('#houtlet'), head: rect('#sticky-head'),
                tabs: rect('#sticky-tabs'), a, b,
                logoDisplay: getComputedStyle(document.querySelector('.hlogo')).display,
                mainCol: rect('#profile-maincol'),
                vw: document.documentElement.clientWidth,
                sw: document.documentElement.scrollWidth
              };
            }""")
            check("Q1 新版 UI：--container-width = 主列 850 + 两侧 padding 80 = 930",
                  st["rootW"] == 930, st)
            check("Q2 吸顶头部插槽与主列同左边界、宽度不被挤窄",
                  abs(st["outlet"]["x"] - st["mainCol"]["x"]) <= 2
                  and abs(st["outlet"]["x"] - round((st["vw"] - 850) / 2)) <= 2
                  and st["outlet"]["w"] >= 900, st)
            check("Q3 操作按钮保持同行水平排列（第二个按钮不下移、不额外右偏）",
                  abs(st["a"]["y"] - st["b"]["y"]) <= 1
                  and st["b"]["x"] >= st["a"]["x"] + st["a"]["w"]
                  and st["head"]["h"] <= 58, st)
            check("Q4 个人主页吸顶头部展开时隐藏站点 Logo，避免与头像 / 内容列重叠",
                  st["logoDisplay"] == "none", st)
            pg.set_viewport_size({"width": 920, "height": 900})
            pg.wait_for_timeout(400)
            narrow = pg.evaluate("""() => {
              const rect = (sel) => {
                const r = document.querySelector(sel).getBoundingClientRect();
                return { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width) };
              };
              const a = rect('#btn-follow');
              const b = rect('#btn-message');
              return {
                vw: document.documentElement.clientWidth,
                sw: document.documentElement.scrollWidth,
                outlet: rect('#houtlet'), tabs: rect('#sticky-tabs'),
                mainCol: rect('#profile-maincol'), a, b
              };
            }""")
            check("Q5 窄视口：主列按视口收缩不横向溢出，标签栏收缩滚动、按钮仍保持同行",
                  narrow["sw"] <= narrow["vw"] + 16
                  and abs(narrow["mainCol"]["w"] - 760) <= 3
                  and abs(narrow["outlet"]["x"] - narrow["mainCol"]["x"]) <= 2
                  and narrow["tabs"]["w"] < 656
                  and abs(narrow["a"]["y"] - narrow["b"]["y"]) <= 1
                  and narrow["b"]["x"] >= narrow["a"]["x"] + narrow["a"]["w"], narrow)
            ctx.close()
        except Exception as e:  # noqa: BLE001
            check("Q 用户主页吸顶头部按钮不换行", False, repr(e))

        # ---- R: 窄视口顶栏导航不与 Logo 重叠（隐藏左导航后 spacer 归零的补偿） ----
        try:
            ctx, pg = open_page(browser, "www.zhihu.com", "/follow",
                                ZH_NEWUI_TOPBAR_NAV_HTML, copy.deepcopy(DEFAULT_CONFIG), width=964)
            wait_for(pg, "() => document.documentElement.getAttribute('data-wb-zh-new') === '1'"
                         " && !!document.getElementById('wb-zh-wide-dyn')")
            pg.wait_for_timeout(300)
            narrow = pg.evaluate("""() => {
              const rect = (sel) => {
                const r = document.querySelector(sel).getBoundingClientRect();
                return { x: Math.round(r.left), w: Math.round(r.width), right: Math.round(r.right) };
              };
              return {
                logo: rect('#hlogo'), nav: rect('#hnav'), inner: rect('#hinner'),
                innerPad: getComputedStyle(document.querySelector('#hinner')).paddingLeft
              };
            }""")
            check("R1 窄视口顶栏：「关注 / 热榜」导航与 Logo 保持至少 8px 空隙不重合",
                  narrow["nav"]["x"] >= narrow["logo"]["right"] + 8
                  and narrow["nav"]["x"] <= narrow["logo"]["right"] + 10, narrow)
            pg.set_viewport_size({"width": 1400, "height": 900})
            pg.wait_for_timeout(400)
            wide = pg.evaluate("""() => {
              const r = document.querySelector('#hnav').getBoundingClientRect();
              return {
                navX: Math.round(r.left),
                pad: getComputedStyle(document.querySelector('#hinner')).paddingLeft
              };
            }""")
            check("R2 宽屏顶栏：补偿为 0，导航仍与正文列（x=275）对齐",
                  wide["pad"] == "0px" and abs(wide["navX"] - 275) <= 2, wide)
            ctx.close()
        except Exception as e:  # noqa: BLE001
            check("R 顶栏导航不压 Logo", False, repr(e))

        # ---- S: 站点路径级细粒度排除：命中 excludedPaths 时仅停用当前路径，不改变其他页面 ----
        try:
            cfg = copy.deepcopy(DEFAULT_CONFIG)
            cfg["modules"]["xueqiuWide"]["excludePaths"] = ["/S/*"]
            ctx, pg = open_page(browser, "xueqiu.com", "/S/SH600519", XQ_HTML, cfg)
            pg.wait_for_timeout(350)
            off = pg.evaluate("""() => ({
              side: getComputedStyle(document.querySelector('.xq-side')).display,
              sideMark: document.querySelector('.xq-side').getAttribute('data-wb-xq-side'),
              done: document.querySelector('#xq-fallback').getAttribute('data-wb-xq-done')
            })""")
            check("S1 路径排除命中 /S/*：雪球优化在个股页不生效、侧栏原样保留",
                  off["side"] != "none" and off["sideMark"] is None and off["done"] is None, off)
            ctx.close()

            ctx, pg = open_page(browser, "xueqiu.com", "/", XQ_HTML, cfg)
            pg.wait_for_function(
                "() => getComputedStyle(document.querySelector('.xq-side')).display === 'none'",
                timeout=3000)
            on = pg.evaluate("""() => ({
              side: getComputedStyle(document.querySelector('.xq-side')).display,
              sideMark: document.querySelector('.xq-side').getAttribute('data-wb-xq-side')
            })""")
            check("S2 同一配置在未命中的首页路径：雪球优化照常生效",
                  on["side"] == "none" and on["sideMark"] == "1", on)
            ctx.close()

            cfg = copy.deepcopy(DEFAULT_CONFIG)
            cfg["modules"]["zhihuWide"]["excludePaths"] = ["/question/*"]
            ctx, pg = open_page(browser, "www.zhihu.com", "/question/19550225", ZH_HTML, cfg)
            pg.wait_for_timeout(250)
            zh_off = pg.evaluate("""() => ({
              base: !!document.getElementById('wb-zh-wide-style'),
              dyn: !!document.getElementById('wb-zh-wide-dyn'),
              card: document.documentElement.getAttribute('data-wb-zh-card'),
              nav: document.documentElement.getAttribute('data-wb-zh-nav'),
              q: document.documentElement.getAttribute('data-wb-zh-q')
            })""")
            check("S3 知乎路径排除在当前页面不产生早期样式与标记",
                  not zh_off["base"] and not zh_off["dyn"]
                  and zh_off["card"] is None and zh_off["nav"] is None and zh_off["q"] is None,
                  zh_off)
            ctx.close()
        except Exception as e:  # noqa: BLE001
            check("S 路径级细粒度排除", False, repr(e))

        # ---- T: 问题页点「写回答」：编辑器门户收进版心，与问题头部 / 回答主列同左边界 ----
        try:
            ctx, pg = open_page(browser, "www.zhihu.com", "/question/1170370671/answer",
                                ZH_NEWUI_EDITOR_HTML, copy.deepcopy(DEFAULT_CONFIG), width=1233)
            wait_for(pg, "() => document.documentElement.getAttribute('data-wb-zh-new') === '1'"
                         " && !!document.querySelector('#shell[data-wb-zh-shell]')")
            pg.wait_for_timeout(300)
            st = pg.evaluate("""() => {
              const rect = (sel) => {
                const r = document.querySelector(sel).getBoundingClientRect();
                return { w: Math.round(r.width), x: Math.round(r.left) };
              };
              return {
                qpage: rect('#qpage'), header: rect('#qpagehead'),
                editorWrap: rect('#editor-wrap'), portal: rect('#AnswerFormPortalContainer'),
                editor: rect('#editor-root'), assist: rect('#editor-assist'),
                main: rect('#qmaincol'),
                vw: document.documentElement.clientWidth,
                sw: document.documentElement.scrollWidth
              };
            }""")
            check("T1 写回答：问题页外框收进 850 + 两侧 padding 并居中（不再通栏）",
                  abs(st["qpage"]["w"] - 930) <= 2
                  and abs(st["qpage"]["x"] - round((st["vw"] - 930) / 2)) <= 2, st)
            check("T2 编辑器门户与问题头部 / 回答主列同宽同左边界（850 居中）",
                  abs(st["portal"]["w"] - 850) <= 2
                  and abs(st["portal"]["x"] - st["header"]["x"]) <= 2
                  and abs(st["portal"]["x"] - st["main"]["x"]) <= 2
                  and abs(st["editor"]["x"] - st["portal"]["x"]) <= 2
                  and abs(st["editor"]["w"] - 850) <= 2, st)
            check("T3 编辑器右侧面板留在版心内、页面无横向溢出",
                  st["assist"]["x"] + st["assist"]["w"] <= st["portal"]["x"] + st["portal"]["w"] + 1
                  and st["sw"] <= st["vw"] + 1, st)
            ctx.close()
        except Exception as e:  # noqa: BLE001
            check("T 问题页写回答编辑器", False, repr(e))
    finally:
        browser.close()

sys.exit(summary(results))
