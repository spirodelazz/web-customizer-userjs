"""平台专版冒烟回归（`npm run test:browser`）。

覆盖通用回到顶部与五个平台脚本在各自站点独立初始化：宿主建立、仅注册设置菜单、
面板只含自身模块、平台效果生效（侧栏隐藏 / 几何兜底）、无未捕获异常；并验证通用
回到顶部脚本与平台脚本使用独立宿主在同页共存。
使用无头浏览器 + 本地夹具，不依赖线上页面；CI 的 Browser smoke tests job 与本地 npm run test:browser 均会运行。
"""
import copy
import json
import re
import sys
from pathlib import Path
from urllib.parse import parse_qs, urlparse

from playwright.sync_api import sync_playwright

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from _harness import DEFAULT_CONFIG, GM_STUBS, launch, make_checker, summary

ROOT = Path(__file__).resolve().parent.parent.parent


def read_script(name):
    return (ROOT / name).read_text(encoding="utf-8")


ZH_HTML = """<!doctype html><html><head><meta charset="utf-8"><style>
html,body{margin:0;font:14px/1.5 sans-serif}
.css-layout{display:flex;align-items:flex-start}
.css-main{width:900px;min-height:700px;background:#fff}
.css-side{width:300px;min-height:650px;background:#eee}
</style></head><body>
<div class="css-layout"><div class="css-main">主栏</div><div class="css-side" id="side">右侧栏</div></div>
</body></html>"""

XQ_HTML = """<!doctype html><html><head><meta charset="utf-8"><style>
html,body{margin:0;font:14px/1.5 sans-serif}
#xq-fallback{display:flex;align-items:flex-start}
.xq-main{width:900px;min-height:700px;background:#fff}
.xq-side{width:300px;min-height:650px;background:#eee}
</style></head><body>
<div id="xq-fallback"><div class="xq-main">主栏</div><div class="xq-side" id="xqside">侧栏</div></div>
</body></html>"""

BILI_HTML = """<!doctype html><html><head><meta charset="utf-8"></head>
<body><div id="app">bilibili fixture</div></body></html>"""

BILI_WIDE_HTML = """<!doctype html><html><head><meta charset="utf-8"><style>
html,body{margin:0;font:14px/1.5 sans-serif}
.video-container-v1{display:flex;justify-content:center;box-sizing:content-box;padding:0 10px}
.left-container{width:668px}
.right-container{width:350px;flex:none;margin-left:30px}
.right-container-inner{padding-bottom:250px}
#playerWrap{height:422px}
#bilibili-player{width:668px;height:422px}
#viewbox_report{height:60px;background:#fee}
#viewbox_report h1{margin:0;font-size:18px}
</style></head><body>
<div class="video-container-v1" id="bvc">
  <div class="left-container" id="bleft">
    <div id="viewbox_report" class="video-info-container"><h1 class="video-title">测试视频标题</h1></div>
    <div id="playerWrap"><div id="bilibili-player">player<div class="bpx-player-sending-area" id="bpsend">观看 / 弹幕输入</div></div></div>
    <div id="arc_toolbar_report" class="video-toolbar-container">点赞 / 投币 / 收藏 / 分享</div>
    <div id="v_desc" class="video-desc-container">视频简介</div>
    <div id="commentapp">评论</div>
  </div>
  <div class="right-container" id="bright">
    <div class="right-container-inner" id="brinner">
      <div class="up-panel-container" id="bup">
        <div class="up-info-container" id="bupinner">
          <a class="up-name">测试UP主</a>
          <div class="up-description" id="bupdesc">简介</div>
        </div>
      </div>
      <div class="video-pod-above-modules" id="bvpam">弹幕列表</div>
      <div class="rcmd-tab" id="brcmd">
        <div class="video-pod" id="bpod">
          <div class="video-pod__header">合集</div>
          <div class="video-pod__item">第1集</div>
          <div class="video-pod__item">第2集</div>
        </div>
        <div class="video-pod" id="bpod-dup">
          <div class="video-pod__header">合集</div>
          <div class="video-pod__item">第1集</div>
          <div class="video-pod__item">第2集</div>
        </div>
        <div class="recommend-list-v1" id="brec">接下来播放</div>
      </div>
    </div>
  </div>
</div>
</body></html>"""

BILI_WIDE_NO_COLLECTION_HTML = BILI_WIDE_HTML.replace(
    'class="video-pod" id="bpod"', 'class="other-list" id="bpod"'
).replace(
    'class="video-pod" id="bpod-dup"', 'class="other-list" id="bpod-dup"'
)

# 顶栏内容被其它样式隐藏时，原生顶栏容器仍占 64px，视频页应折叠这段空占位
BILI_WIDE_EMPTY_HEADER_HTML = BILI_WIDE_HTML.replace(
    "<body>",
    '<body><div id="biliMainHeader" style="height:64px"><div class="bili-header" style="height:64px">'
    '<div class="bili-header__bar" style="display:none"><a href="/">首页</a></div></div></div>'
)

# 顶栏仍可见（站点原生导航或自定义导航栏）时不应折叠，避免内容被顶栏遮挡
BILI_WIDE_VISIBLE_HEADER_HTML = BILI_WIDE_HTML.replace(
    "<body>",
    '<body><div id="biliMainHeader" style="height:64px"><div class="bili-header" style="height:64px">'
    '<div class="bili-header__bar" style="display:block;height:64px"><a href="/">首页</a></div></div></div>'
)

# 多 P「视频选集」变体：simple-base-item 与 video-pod__item 是同一个元素，
# 没有 header-bottom，带 view-mode 图标；UP 主区块内还带「创作团队」折叠面板
BILI_WIDE_MULTIP_HTML = """<!doctype html><html><head><meta charset="utf-8"><style>
html,body{margin:0;font:14px/1.5 sans-serif}
.video-container-v1{display:flex;justify-content:center;box-sizing:content-box;padding:0 10px}
.left-container{width:668px}
.right-container{width:350px;flex:none;margin-left:30px}
.right-container-inner{padding-bottom:250px}
#playerWrap{height:422px}
#bilibili-player{width:668px;height:422px}
#viewbox_report{height:60px;background:#fee}
</style></head><body>
<div class="video-container-v1">
  <div class="left-container">
    <div id="viewbox_report"><h1 class="video-title">多P视频</h1></div>
    <div id="playerWrap"><div id="bilibili-player">player</div></div>
  </div>
  <div class="right-container"><div class="right-container-inner">
    <div class="up-panel-container">
      <div class="up-info-container"><a class="up-name">测试UP主</a><div class="up-description">简介</div></div>
      <div class="members-info-container"><div class="membersinfo-normal">
        <div class="header">创作团队 <span class="staff-amt">2人</span></div>
        <div class="container"><div class="membersinfo-upcard">成员A</div></div>
      </div></div>
    </div>
    <div class="rcmd-tab"><div class="video-pod video-pod">
      <div class="video-pod__header"><div class="header-top">
        <div class="left"><div class="title">视频选集</div><div class="amt">（1/2）</div>
          <div class="view-mode"><svg class="icon"></svg></div></div>
        <div class="right"></div>
      </div></div>
      <div class="video-pod__body"><div class="video-pod__list multip list">
        <div data-key="BV1aa" class="simple-base-item video-pod__item active normal">
          <div class="title"><div class="playing-gif"></div><div class="title-txt">第一集 先导课</div></div>
          <div class="stats"><div class="stat-item duration">03:28</div></div>
        </div>
        <div data-key="BV1bb" class="simple-base-item video-pod__item normal">
          <div class="title"><div class="playing-gif" style="display:none;"></div><div class="title-txt">第二集 正片</div></div>
          <div class="stats"><div class="stat-item duration">13:23</div></div>
        </div>
      </div></div>
    </div></div>
  </div></div>
</div>
</body></html>"""

# 带页头高度的同结构页面：用于校验进入视频页后自动把视频区滚到视口顶部
BILI_WIDE_SCROLL_HTML = BILI_WIDE_HTML.replace(
    "<body>", '<body><div id="page-top" style="height:600px">上方内容</div>'
).replace("</body>", '<div style="height:500px">下方内容</div></body>')

X_HTML = """<!doctype html><html><head><meta charset="utf-8"></head><body>
<div data-testid="primaryColumn" id="primary">timeline</div>
<div data-testid="sidebarColumn" id="xside">search / trends</div>
</body></html>"""

# 新版 X（Tailwind 重写）：data-testid 移除，主栏是 <main>，右侧栏是其后同级 <aside>，
# 主栏宽度由外框上的 --x-main-column-width 驱动；页面另有非主栏同级的浮层 aside
X_NEW_HTML = """<!doctype html><html><head><meta charset="utf-8"><style>
html,body{margin:0;font:14px/1.5 sans-serif}
.x-frame{--x-main-column-width:600px;--x-sidebar-wide:1;max-width:1024px;margin:0 auto}
.x-grid{display:grid;grid-template-columns:auto minmax(0,1fr)}
.x-left{--x-sidebar-open:1;--x-sidebar-expanded:calc(var(--x-sidebar-wide,0) * var(--x-sidebar-open));width:calc(72px + 184px * var(--x-sidebar-expanded,0));overflow:hidden}
.x-wrap{display:grid;grid-template-columns:var(--x-main-column-width) minmax(0,1fr)}
main{width:100%;max-width:var(--x-main-column-width);min-height:600px;background:#fff}
.x-right{width:100%;min-height:600px;background:#eee}
.x-overlay{position:fixed;left:0;bottom:0;width:300px;height:40px;background:#ddd}
</style></head><body>
<div class="x-frame" id="xframe">
  <div class="x-grid">
    <header class="x-left [--x-sidebar-open:1]" id="xleft">
      <nav>
        <a href="/home" id="xnav-home">Home</a>
        <a href="/i/chat" id="xnav-chat">Chat</a>
        <a href="/i/calls" id="xnav-calls">Calls</a>
        <a href="/i/grok" id="xnav-grok">Grok</a>
        <a href="/notifications" id="xnav-notif">Notifications</a>
      </nav>
    </header>
    <div class="x-wrap" id="xwrap">
      <main id="xmain">timeline</main>
      <aside class="x-right" id="xnewside">search / trends</aside>
    </div>
  </div>
</div>
<aside class="x-overlay" id="xoverlay">mobile overlay</aside>
</body></html>"""

DOUYIN_HTML = """<!doctype html><html><head><meta charset="utf-8"><style>
html,body{margin:0;font:14px/1.5 sans-serif}
#dy-side{width:160px}
.dy-row{height:40px;margin-top:2px}
.dy-tab{height:40px;display:flex;align-items:center}
#dy-download-promo{position:fixed;left:0;bottom:44px;width:160px;height:44px}
.dy-top{display:flex;align-items:center;gap:4px;position:fixed;top:0;right:0;width:600px}
.dy-top [data-e2e="something-button"]{height:44px;padding:0 4px}
#dy-detail{display:flex;width:1280px;padding-right:24px;box-sizing:border-box}
#dy-left-col{flex:0 1 auto;width:942px;padding-right:20px;box-sizing:border-box}
#dy-right-col{flex:0 1 auto;width:314px}
#dy-player{width:100%;height:400px}
#douyin-header{position:fixed;left:160px;right:0;top:0;height:56px}
#videoSideCard,#relatedVideoCard{position:fixed;right:0;width:320px}
#videoSideCard{top:60px}
#relatedVideoCard{top:140px}
.semi-tabs-bar{display:flex;gap:8px}
.dy-mix-item{height:32px;line-height:32px}
</style></head><body>
<div id="douyin-header">顶栏</div>
<div class="dy-top">
  <input data-e2e="searchbar-input" id="dy-search" style="width:260px;height:38px">
  <div data-e2e="something-button" id="dy-top-diamond">充钻石</div>
  <div data-e2e="something-button" id="dy-top-client">客户端</div>
  <div id="dy-top-wallpaper">壁纸</div>
  <div data-e2e="something-button" id="dy-top-notice">通知</div>
  <div data-e2e="something-button" id="dy-top-msg">消息</div>
  <div data-e2e="something-button" id="dy-top-post">投稿</div>
</div>
<div data-e2e="douyin-navigation" id="dy-side">
  <div class="dy-row" id="dy-row-discover"><div><div class="dy-tab tab-discover"><a href="/jingxuan?from_nav=1">精选</a></div></div></div>
  <div class="dy-row" id="dy-row-recommend"><div><div class="dy-tab tab-recommend"><a href="/?recommend=1&amp;from_nav=1">推荐</a></div></div></div>
  <div class="dy-row" id="dy-row-aisearch"><div><div class="dy-tab tab-aisearch"><a href="/aisearch?from_nav=1">AI抖音</a></div></div></div>
  <div class="dy-row" id="dy-row-follow"><div><div class="dy-tab tab-follow"><a href="/follow?from_nav=1">关注</a></div></div></div>
  <div class="dy-row" id="dy-row-friend"><div><div class="dy-tab tab-friend"><a href="/friend?from_nav=1">朋友</a></div></div></div>
  <div class="dy-row" id="dy-row-user_self"><div><div class="dy-tab tab-user_self"><a href="/user/self?from_nav=1">我的</a></div></div></div>
  <div class="dy-row" id="dy-row-live"><div><div class="dy-tab tab-live"><a href="https://live.douyin.com/?from_nav=1">直播</a></div></div></div>
  <div class="dy-row" id="dy-row-vs"><div><div class="dy-tab tab-vs"><a href="/vs?from_nav=1">放映厅</a></div></div></div>
  <div class="dy-row" id="dy-row-series"><div><div class="dy-tab tab-series"><a href="/series?from_nav=1">短剧</a></div></div></div>
  <div class="dy-row" id="dy-row-microgame"><div><div class="dy-tab tab-microgame"><a href="/microgame?from_nav=1">小游戏</a></div></div></div>
  <div id="dy-download-promo"><div>下载抖音精选</div><div>手机随时看更方便</div></div>
</div>
<div data-e2e="video-detail" id="dy-detail">
  <div id="dy-left-col">
    <div data-e2e="player-container" id="dy-player">播放器</div>
    <div data-e2e="detail-video-info">视频信息</div>
  </div>
  <div id="dy-right-col"><div data-e2e="related-video" id="dy-related">合集 / 推荐视频</div></div>
</div>
<div id="videoSideCard">
  <div class="semi-tabs">
    <div class="semi-tabs-bar" role="tablist">
      <div class="semi-tabs-tab" id="dy-ai-icon-tab" role="tab"><span><svg viewBox="0 0 35 22" width="35" height="22"></svg></span></div>
      <div class="semi-tabs-tab" id="dy-works-tab" role="tab">TA的作品</div>
      <div class="semi-tabs-tab" id="dy-comment-tab" role="tab">评论</div>
      <div class="semi-tabs-tab semi-tabs-tab-active" id="dy-mix-tab" role="tab" aria-selected="true">合集</div>
      <div class="semi-tabs-tab" id="dy-related-tab" role="tab">相关推荐</div>
    </div>
    <div class="semi-tabs-content">
      <div class="semi-tabs-pane semi-tabs-pane-active" id="dy-mix-pane" role="tabpanel">
        <div data-e2e="aweme-mix" id="dy-mix-root">
          <div data-e2e="cover-age-title-container">
            <h2>合集 · 测试剧场</h2>
            <div>100万次播放 · 更新至第6集</div>
          </div>
          <div id="dy-mix-list" style="max-height:70px;overflow-y:auto">
            <div class="dy-mix-item"><a href="/video/1001">第1集 雍正王朝 康熙登基</a></div>
            <div class="dy-mix-item"><a href="/video/1002">第2集 雍正王朝 九子夺嫡</a></div>
            <div class="dy-mix-item"><a href="/video/1003">第3集 雍正王朝 江南赈灾</a></div>
            <div class="dy-mix-item"><a href="/video/1004">第4集 雍正王朝 年羹尧入京</a></div>
            <div class="dy-mix-item"><a href="/video/1005">第5集 雍正王朝 八爷党发难</a></div>
            <div class="dy-mix-item"><a href="/video/1044">第44集 雍正王朝 大结局前篇</a></div>
          </div>
        </div>
      </div>
    </div>
  </div>
</div>
<div id="relatedVideoCard">
  <div class="semi-tabs-bar" role="tablist">
    <div class="semi-tabs-tab" id="dy-ai-text-tab" role="tab">AI抖音</div>
    <div class="semi-tabs-tab" id="dy-works-tab2" role="tab">TA的作品</div>
    <div class="semi-tabs-tab" id="dy-related-alone" role="tab">相关推荐</div>
  </div>
</div>
</body></html>"""

DOUYIN_NO_E2E_HTML = DOUYIN_HTML.replace(' data-e2e="aweme-mix"', "")
DOUYIN_H3_HTML = re.sub(
    r'<div class="dy-mix-item"><a href="(/video/\d+)">([^<]+)</a></div>',
    r'<div class="dy-mix-item"><h3><a href="\1">\2</a></h3></div>',
    DOUYIN_HTML,
)
DOUYIN_NO_ANCHOR_HTML = re.sub(
    r'<a href="/video/\d+">([^<]+)</a>',
    r'<span class="dy-mix-thumb" style="background-image:url(x)"></span>'
    r"<span>\1</span>",
    DOUYIN_NO_E2E_HTML,
)
DOUYIN_MORE_HTML = """<!doctype html><html><head><meta charset="utf-8"><style>
html,body{margin:0;font:14px/1.5 sans-serif}
#videoSideCard{position:fixed;right:0;top:60px;width:320px}
.semi-tabs-bar{display:flex;gap:8px}
.dy-mix-item{height:32px;line-height:32px}
</style></head><body>
<div id="videoSideCard">
  <div class="semi-tabs">
    <div class="semi-tabs-bar" role="tablist">
      <div class="semi-tabs-tab" role="tab">评论</div>
      <div class="semi-tabs-tab semi-tabs-tab-active" id="dy-mix-tab" role="tab" aria-selected="true">合集</div>
    </div>
    <div class="semi-tabs-content">
      <div class="semi-tabs-pane semi-tabs-pane-active" id="dy-mix-pane" role="tabpanel">
        <div data-e2e="aweme-mix" id="dy-mix-root">
          <div data-e2e="cover-age-title-container">
            <h2>合集 · 测试合集</h2>
            <div>100万次播放 · 更新至第10集</div>
          </div>
          <ul id="dy-mix-list" style="max-height:160px;overflow-y:auto"></ul>
          <button id="dy-load-more" type="button">点击加载更多</button>
        </div>
      </div>
    </div>
  </div>
</div>
<script>
(function () {
  var list = document.getElementById('dy-mix-list');
  var button = document.getElementById('dy-load-more');
  var shown = 0;
  function addBatch() {
    var end = Math.min(shown + 3, 10);
    while (shown < end) {
      shown++;
      var li = document.createElement('li');
      li.className = 'dy-mix-item';
      li.innerHTML = '<a href="/video/' + (1000 + shown) + '">第' + shown + '集 测试合集 第' + shown + '话</a>';
      list.appendChild(li);
    }
    if (shown >= 10) button.style.display = 'none';
  }
  addBatch();
  button.addEventListener('click', function () {
    setTimeout(addBatch, 120);
  });
})();
</script>
</body></html>"""
DOUYIN_SCROLL_HTML = """<!doctype html><html><head><meta charset="utf-8"><style>
html,body{margin:0;font:14px/1.5 sans-serif}
#videoSideCard{position:fixed;right:0;top:60px;width:320px}
.semi-tabs-bar{display:flex;gap:8px}
.dy-mix-item{height:32px;line-height:32px}
#dy-mix-list{max-height:80px;overflow-y:auto}
</style></head><body>
<div id="videoSideCard">
  <div class="semi-tabs">
    <div class="semi-tabs-bar" role="tablist">
      <div class="semi-tabs-tab" role="tab">评论</div>
      <div class="semi-tabs-tab semi-tabs-tab-active" id="dy-mix-tab" role="tab" aria-selected="true">合集</div>
    </div>
    <div class="semi-tabs-content">
      <div class="semi-tabs-pane semi-tabs-pane-active" id="dy-mix-pane" role="tabpanel">
        <div data-e2e="aweme-mix" id="dy-mix-root">
          <div data-e2e="cover-age-title-container">
            <h2>合集 · 滚动加载合集</h2>
            <div>100万次播放 · 更新至第6集</div>
          </div>
          <div id="dy-mix-list"></div>
        </div>
      </div>
    </div>
  </div>
</div>
<script>
(function () {
  var list = document.getElementById('dy-mix-list');
  var shown = 0;
  var fetching = false;
  function addBatch() {
    var end = Math.min(shown + 3, 6);
    while (shown < end) {
      shown++;
      var row = document.createElement('div');
      row.className = 'dy-mix-item';
      row.innerHTML = '<span>第' + shown + '集 滚动加载测试</span>' +
        '<span class="dy-mix-duration">05:50</span><span class="dy-mix-like">2503</span>';
      list.appendChild(row);
    }
    fetching = false;
  }
  addBatch();
  list.addEventListener('scroll', function () {
    if (fetching || shown >= 6) return;
    if (list.scrollTop + list.clientHeight >= list.scrollHeight - 8) {
      fetching = true;
      setTimeout(addBatch, 80);
    }
  });
})();
</script>
</body></html>"""

DOUYIN_LONG_HTML = """<!doctype html><html><head><meta charset="utf-8"><style>
html,body{margin:0;font:14px/1.5 sans-serif}
#videoSideCard{position:fixed;right:0;top:60px;width:320px}
.semi-tabs-bar{display:flex;gap:8px}
#dy-mix-list{max-height:220px;overflow-y:auto;margin:0;padding:0;list-style:none}
.dy-mix-item{height:36px;line-height:36px}
</style></head><body>
<div id="videoSideCard">
  <div class="semi-tabs">
    <div class="semi-tabs-bar" role="tablist">
      <div class="semi-tabs-tab" role="tab">评论</div>
      <div class="semi-tabs-tab semi-tabs-tab-active" id="dy-mix-tab" role="tab" aria-selected="true">合集</div>
    </div>
    <div class="semi-tabs-content">
      <div class="semi-tabs-pane semi-tabs-pane-active" id="dy-mix-pane" role="tabpanel">
        <div data-e2e="aweme-mix" id="dy-mix-root">
          <div data-e2e="cover-age-title-container">
            <h2>合集 · 长合集测试</h2>
            <div>100万次播放 · 更新至第21集</div>
          </div>
          <ul id="dy-mix-list"></ul>
          <button id="dy-load-more" type="button">点击加载更多</button>
        </div>
      </div>
    </div>
  </div>
</div>
<script>
(function () {
  var list = document.getElementById('dy-mix-list');
  var button = document.getElementById('dy-load-more');
  var shown = 0;
  var loading = false;
  function addBatch() {
    var end = Math.min(shown + 5, 21);
    while (shown < end) {
      shown++;
      var li = document.createElement('li');
      li.className = 'dy-mix-item';
      li.innerHTML = '<a href="/video/' + (2000 + shown) + '">第' + shown +
        '集 长合集测试 第' + shown + '话</a>';
      list.appendChild(li);
    }
  }
  function refresh() {
    button.style.display = shown >= 21 ? 'none' : '';
    button.textContent = loading ? '加载中...' : '点击加载更多';
  }
  addBatch();
  refresh();
  button.addEventListener('click', function () {
    if (loading || shown >= 21) return;
    loading = true;
    refresh();
    setTimeout(function () {
      addBatch();
      loading = false;
      refresh();
    }, 220);
  });
})();
</script>
</body></html>"""

DOUYIN_SLOW_HTML = """<!doctype html><html><head><meta charset="utf-8"><style>
html,body{margin:0;font:14px/1.5 sans-serif}
#videoSideCard{position:fixed;right:0;top:60px;width:320px}
.semi-tabs-bar{display:flex;gap:8px}
#dy-mix-list{max-height:220px;overflow-y:auto;margin:0;padding:0;list-style:none}
.dy-mix-item{height:36px;line-height:36px}
</style></head><body>
<div id="videoSideCard">
  <div class="semi-tabs">
    <div class="semi-tabs-bar" role="tablist">
      <div class="semi-tabs-tab" role="tab">评论</div>
      <div class="semi-tabs-tab semi-tabs-tab-active" id="dy-mix-tab" role="tab" aria-selected="true">合集</div>
    </div>
    <div class="semi-tabs-content">
      <div class="semi-tabs-pane semi-tabs-pane-active" id="dy-mix-pane" role="tabpanel">
        <div class="dy-mix-pane-header">
          <h2>合集 · 慢速合集测试</h2>
          <div>4671.9万次播放 · 更新至第16集</div>
        </div>
        <div data-e2e="aweme-mix" id="dy-mix-root">
          <div data-e2e="cover-age-title-container"><h2>合集 · 慢速合集测试</h2></div>
          <ul id="dy-mix-list"></ul>
          <button id="dy-load-more" type="button">点击加载更多</button>
        </div>
      </div>
    </div>
  </div>
</div>
<script>
(function () {
  var list = document.getElementById('dy-mix-list');
  var button = document.getElementById('dy-load-more');
  var shown = 0;
  var loading = false;
  window.__mixClicks = 0;
  function addBatch() {
    var end = Math.min(shown + 3, 15);
    while (shown < end) {
      shown++;
      var li = document.createElement('li');
      li.className = 'dy-mix-item';
      li.innerHTML = '<a href="/video/' + (3000 + shown) + '">第' + shown +
        '集 慢速合集测试 第' + shown + '话</a>';
      list.appendChild(li);
    }
  }
  function refresh() {
    button.style.display = shown >= 15 ? 'none' : '';
  }
  addBatch();
  refresh();
  button.addEventListener('click', function () {
    window.__mixClicks++;
    if (loading || shown >= 15) return;
    loading = true;
    setTimeout(function () {
      addBatch();
      loading = false;
      refresh();
    }, 650);
  });
})();
</script>
</body></html>"""

DOUYIN_STUCK_HTML = """<!doctype html><html><head><meta charset="utf-8"><style>
html,body{margin:0;font:14px/1.5 sans-serif}
#videoSideCard{position:fixed;right:0;top:60px;width:320px}
.semi-tabs-bar{display:flex;gap:8px}
#dy-mix-list{max-height:220px;overflow-y:auto;margin:0;padding:0;list-style:none}
.dy-mix-item{height:36px;line-height:36px}
</style></head><body>
<div id="videoSideCard">
  <div class="semi-tabs">
    <div class="semi-tabs-bar" role="tablist">
      <div class="semi-tabs-tab" role="tab">评论</div>
      <div class="semi-tabs-tab semi-tabs-tab-active" id="dy-mix-tab" role="tab" aria-selected="true">合集</div>
    </div>
    <div class="semi-tabs-content">
      <div class="semi-tabs-pane semi-tabs-pane-active" id="dy-mix-pane" role="tabpanel">
        <div data-e2e="aweme-mix" id="dy-mix-root">
          <div data-e2e="cover-age-title-container">
            <h2>合集 · 按钮失效合集</h2>
            <div>100万次播放 · 更新至第10集</div>
          </div>
          <ul id="dy-mix-list">
            <li class="dy-mix-item"><a href="/video/4001">第1集 按钮失效测试</a></li>
            <li class="dy-mix-item"><a href="/video/4002">第2集 按钮失效测试</a></li>
            <li class="dy-mix-item"><a href="/video/4003">第3集 按钮失效测试</a></li>
          </ul>
          <button id="dy-load-more" type="button">点击加载更多</button>
        </div>
      </div>
    </div>
  </div>
</div>
<script>
(function () {
  var button = document.getElementById('dy-load-more');
  window.__mixClicks = 0;
  button.addEventListener('click', function () {
    window.__mixClicks++;
  });
})();
</script>
</body></html>"""

DOUYIN_API_HTML = """<!doctype html><html><head><meta charset="utf-8"><style>
html,body{margin:0;font:14px/1.5 sans-serif}
#videoSideCard{position:fixed;right:0;top:60px;width:320px}
.semi-tabs-bar{display:flex;gap:8px}
#dy-mix-list{max-height:220px;overflow-y:auto;margin:0;padding:0;list-style:none}
.dy-mix-item{height:36px;line-height:36px}
</style></head><body>
<div id="videoSideCard">
  <div class="semi-tabs">
    <div class="semi-tabs-bar" role="tablist">
      <div class="semi-tabs-tab" role="tab">评论</div>
      <div class="semi-tabs-tab semi-tabs-tab-active" id="dy-mix-tab" role="tab" aria-selected="true">合集</div>
    </div>
    <div class="semi-tabs-content">
      <div class="semi-tabs-pane semi-tabs-pane-active" id="dy-mix-pane" role="tabpanel">
        <div data-e2e="aweme-mix" id="dy-mix-root">
          <div data-e2e="cover-age-title-container">
            <h2>合集 · 接口测试合集</h2>
            <div>100万次播放 · 更新至第60集</div>
          </div>
          <ul id="dy-mix-list">
            <li class="dy-mix-item"><a href="/video/8800001">第1集 接口测试合集 剧情标题第1话</a></li>
            <li class="dy-mix-item"><a href="/video/8800002">第2集 接口测试合集 剧情标题第2话</a></li>
            <li class="dy-mix-item"><a href="/video/8800003">第3集 接口测试合集 剧情标题第3话</a></li>
          </ul>
          <button id="dy-load-more" type="button">点击加载更多</button>
        </div>
      </div>
    </div>
  </div>
</div>
<script>
(function () {
  window.__mixClicks = 0;
  document.getElementById('dy-load-more').addEventListener('click', function () {
    window.__mixClicks++;
  });
})();
</script>
</body></html>"""

DOUYIN_MODAL_HTML = """<!doctype html><html><head><meta charset="utf-8"><style>
html,body{margin:0;font:14px/1.5 sans-serif}
#modalSide{position:fixed;right:0;top:60px;width:320px}
.semi-tabs-bar{display:flex;gap:8px}
#dy-mix-list{max-height:300px;overflow-y:auto;margin:0;padding:0;list-style:none}
.dy-mix-item{height:36px;line-height:36px}
.dy-mix-item img{width:32px;height:20px;display:block}
</style></head><body>
<div id="modalSide">
  <div class="semi-tabs">
    <div class="semi-tabs-bar" role="tablist">
      <div class="semi-tabs-tab" role="tab">评论</div>
      <div class="semi-tabs-tab semi-tabs-tab-active" id="dy-mix-tab" role="tab" aria-selected="true">合集</div>
    </div>
    <div data-e2e="related-video" id="dy-related-root">
      <div class="dy-modal-head">
        <h2>合集 · 接口测试合集</h2>
        <div>100万次播放 · 更新至第60集</div>
      </div>
      <ul id="dy-mix-list"></ul>
    </div>
  </div>
</div>
<script>
(function () {
  var ul = document.getElementById('dy-mix-list');
  for (var i = 1; i <= 24; i++) {
    var li = document.createElement('li');
    li.className = 'dy-mix-item';
    var a = document.createElement('a');
    a.href = '/video/' + (7700000 + i);
    var img = document.createElement('img');
    img.alt = '';
    a.appendChild(img);
    li.appendChild(a);
    ul.appendChild(li);
  }
  window.__mixClicks = 0;
  window.__mixLinkClicks = [];
  ul.addEventListener('click', function (e) {
    var a = e.target && e.target.closest ? e.target.closest('a') : null;
    if (!a) return;
    e.preventDefault();
    window.__mixLinkClicks.push(a.getAttribute('href'));
    document.title = 'switched-' + a.getAttribute('href');
    var m = (a.getAttribute('href') || '').match(/\\/video\\/(\\d+)/);
    if (m) {
      var u = new URL(location.href);
      u.searchParams.set('modal_id', m[1]);
      history.replaceState(history.state, '', u.pathname + u.search);
    }
  });
})();
</script>
</body></html>"""

DOUYIN_MODAL_VIRTUAL_HTML = """<!doctype html><html><head><meta charset="utf-8"><title>modal-virtual</title><style>
html,body{margin:0;font:14px/1.5 sans-serif}
#modalSide{position:fixed;right:0;top:60px;width:320px}
.semi-tabs-bar{display:flex;gap:8px}
#dy-mix-list{max-height:120px;overflow-y:auto;margin:0;padding:0;list-style:none}
.dy-mix-item{height:36px;line-height:36px}
</style></head><body>
<div id="modalSide">
  <div class="semi-tabs">
    <div class="semi-tabs-bar" role="tablist">
      <div class="semi-tabs-tab" role="tab">评论</div>
      <div class="semi-tabs-tab semi-tabs-tab-active" id="dy-mix-tab" role="tab" aria-selected="true">合集</div>
    </div>
    <div data-e2e="related-video" id="dy-related-root">
      <div class="dy-modal-head">
        <h2>合集 · 接口测试合集</h2>
        <div>100万次播放 · 更新至第60集</div>
      </div>
      <ul id="dy-mix-list"></ul>
    </div>
  </div>
</div>
<script>
(function () {
  var ul = document.getElementById('dy-mix-list');
  var start = 1;
  function render(from) {
    start = from;
    while (ul.firstChild) ul.removeChild(ul.firstChild);
    for (var i = from; i < from + 12 && i <= 60; i++) {
      var li = document.createElement('li');
      li.className = 'dy-mix-item';
      var a = document.createElement('a');
      a.href = '/video/' + (7700000 + i);
      a.textContent = '第' + i + '集 接口测试合集 剧情标题第' + i + '话';
      li.appendChild(a);
      ul.appendChild(li);
    }
  }
  render(1);
  window.__mixLinkClicks = [];
  ul.addEventListener('click', function (e) {
    var a = e.target && e.target.closest ? e.target.closest('a') : null;
    if (!a) return;
    e.preventDefault();
    window.__mixLinkClicks.push(a.getAttribute('href'));
    document.title = 'switched-' + a.getAttribute('href');
    var m = (a.getAttribute('href') || '').match(/\\/video\\/(\\d+)/);
    if (m) {
      var u = new URL(location.href);
      u.searchParams.set('modal_id', m[1]);
      history.replaceState(history.state, '', u.pathname + u.search);
    }
  });
  ul.addEventListener('scroll', function () {
    if (ul.scrollTop > 200 && start < 49) render(49);
  });
})();
</script>
</body></html>"""

DOUYIN_MODAL_SHIFT_HTML = """<!doctype html><html><head><meta charset="utf-8"><title>modal-shift</title><style>
html,body{margin:0;font:14px/1.5 sans-serif}
#modalSide{position:fixed;right:0;top:60px;width:320px}
.semi-tabs-bar{display:flex;gap:8px}
#dy-mix-list{max-height:120px;overflow-y:auto;margin:0;padding:0;list-style:none}
.dy-mix-item{height:36px;line-height:36px}
</style></head><body>
<div id="modalSide">
  <div class="semi-tabs">
    <div class="semi-tabs-bar" role="tablist">
      <div class="semi-tabs-tab" role="tab">评论</div>
      <div class="semi-tabs-tab semi-tabs-tab-active" id="dy-mix-tab" role="tab" aria-selected="true">合集</div>
    </div>
    <div data-e2e="related-video" id="dy-related-root">
      <div class="dy-modal-head">
        <h2>合集 · 接口测试合集</h2>
        <div>100万次播放 · 更新至第60集</div>
      </div>
      <ul id="dy-mix-list"></ul>
    </div>
  </div>
</div>
<script>
(function () {
  var ul = document.getElementById('dy-mix-list');
  var start = 0;
  function render(from) {
    start = from;
    while (ul.firstChild) ul.removeChild(ul.firstChild);
    for (var i = from; i < from + 12 && i <= 60; i++) {
      var li = document.createElement('li');
      li.className = 'dy-mix-item';
      var a = document.createElement('a');
      a.href = '/video/' + (7700000 + i);
      a.textContent = '第' + i + '集 接口测试合集 剧情标题第' + i + '话';
      li.appendChild(a);
      ul.appendChild(li);
    }
  }
  render(23);
  ul.scrollTop = 260;
  window.__mixLinkClicks = [];
  ul.addEventListener('click', function (e) {
    var a = e.target && e.target.closest ? e.target.closest('a') : null;
    if (!a) return;
    e.preventDefault();
    window.__mixLinkClicks.push(a.getAttribute('href'));
    document.title = 'switched-' + a.getAttribute('href');
  });
  ul.addEventListener('scroll', function () {
    if (ul.scrollTop <= 4 && start !== 1) render(1);
  });
  new MutationObserver(function () {
    if (start !== 1 && ul.querySelector('[data-wb-dy-mix-hidden]')) render(1);
  }).observe(ul, { attributes: true, subtree: true, attributeFilter: ['data-wb-dy-mix-hidden'] });
  document.addEventListener('input', function (e) {
    if (e.target && e.target.id === 'wb-dy-mix-search' && start !== 1) {
      setTimeout(function () { render(1); }, 0);
    }
  }, true);
})();
</script>
</body></html>"""

DOUYIN_MODAL_BATCH_HTML = """<!doctype html><html><head><meta charset="utf-8"><title>modal-batch</title><style>
html,body{margin:0;font:14px/1.5 sans-serif}
#modalSide{position:fixed;right:0;top:60px;width:320px}
.semi-tabs-bar{display:flex;gap:8px}
#dy-mix-scroll{max-height:200px;overflow-y:auto}
#dy-mix-list{margin:0;padding:0;list-style:none}
.related-list-item-in-small-card{height:36px;line-height:36px;display:flex;gap:6px;align-items:center}
.related-list-item-in-small-card img{width:24px;height:20px;display:block}
</style></head><body>
<div id="modalSide">
  <div class="semi-tabs">
    <div class="semi-tabs-bar" role="tablist">
      <div class="semi-tabs-tab" role="tab">评论</div>
      <div class="semi-tabs-tab semi-tabs-tab-active" id="dy-mix-tab" role="tab" aria-selected="true">合集</div>
    </div>
    <div data-e2e="related-video" id="dy-related-root">
      <div class="dy-modal-head">
        <h2>合集 · 接口测试合集</h2>
        <div>100万次播放 · 更新至第60集</div>
      </div>
      <div id="dy-mix-scroll"><ul id="dy-mix-list"></ul></div>
    </div>
  </div>
</div>
<script>
(function () {
  var ul = document.getElementById('dy-mix-list');
  var scroller = document.getElementById('dy-mix-scroll');
  var start = 37;
  function render(from) {
    start = from;
    while (ul.firstChild) ul.removeChild(ul.firstChild);
    for (var i = start; i <= 60; i++) {
      var li = document.createElement('li');
      li.className = 'related-list-item-in-small-card';
      var img = document.createElement('img');
      img.alt = '第' + i + '集 接口测试合集';
      var h3 = document.createElement('h3');
      h3.textContent = '第' + i + '集 接口测试合集 剧情标题第' + i + '话';
      li.appendChild(img);
      li.appendChild(h3);
      ul.appendChild(li);
    }
  }
  render(37);
  window.__mixLinkClicks = [];
  ul.addEventListener('click', function (e) {
    var li = e.target && e.target.closest ? e.target.closest('.related-list-item-in-small-card') : null;
    if (!li) return;
    var m = (li.textContent || '').match(/第(\\d+)集/);
    if (!m) return;
    var id = '77000' + (m[1].length < 2 ? '0' + m[1] : m[1]);
    window.__mixLinkClicks.push(id);
    var u = new URL(location.href);
    u.searchParams.set('modal_id', id);
    history.replaceState(history.state, '', u.pathname + u.search);
    document.title = 'switched-' + id;
  });
  scroller.addEventListener('scroll', function () {
    if (scroller.scrollTop <= 4 && start > 1) {
      setTimeout(function () { render(Math.max(1, start - 12)); }, 0);
    }
  });
})();
</script>
</body></html>"""

DOUYIN_DETAIL_LOADMORE_HTML = """<!doctype html><html><head><meta charset="utf-8"><style>
html,body{margin:0;font:14px/1.5 sans-serif}
#dy-left{width:600px;height:400px}
#videoSideCard{position:fixed;right:0;top:60px;width:320px}
.semi-tabs-bar{display:flex;gap:8px}
#dy-mix-list{max-height:220px;overflow-y:auto;margin:0;padding:0;list-style:none}
.dy-mix-item{height:36px;line-height:36px}
</style></head><body>
<div id="dy-left"><div data-e2e="player-container">播放器</div></div>
<div id="videoSideCard">
  <div class="semi-tabs">
    <div class="semi-tabs-bar" role="tablist">
      <div class="semi-tabs-tab" role="tab">评论</div>
      <div class="semi-tabs-tab semi-tabs-tab-active" id="dy-mix-tab" role="tab" aria-selected="true">合集</div>
    </div>
    <div class="semi-tabs-content">
      <div class="semi-tabs-pane semi-tabs-pane-active" id="dy-mix-pane" role="tabpanel">
        <div data-e2e="aweme-mix" id="dy-mix-root">
          <div data-e2e="cover-age-title-container">
            <h2>合集 · 接口测试合集</h2>
            <div>100万次播放 · 更新至第60集</div>
          </div>
          <ul id="dy-mix-list"></ul>
          <button id="dy-load-more" type="button">点击加载更多</button>
        </div>
      </div>
    </div>
  </div>
</div>
<script>
(function () {
  var ul = document.getElementById('dy-mix-list');
  var button = document.getElementById('dy-load-more');
  var shown = 0;
  var loading = false;
  window.__mixClicks = 0;
  window.__mixLinkClicks = [];
  window.__nativeSwitch = 0;
  function addBatch(n) {
    var end = Math.min(shown + n, 60);
    while (shown < end) {
      shown++;
      var li = document.createElement('li');
      li.className = 'dy-mix-item';
      var a = document.createElement('a');
      a.href = '/video/' + (8800000 + shown);
      a.textContent = '第' + shown + '集 接口测试合集 剧情标题第' + shown + '话';
      li.appendChild(a);
      ul.appendChild(li);
    }
    button.style.display = shown >= 60 ? 'none' : '';
  }
  addBatch(6);
  button.addEventListener('click', function () {
    window.__mixClicks++;
    if (loading || shown >= 60) return;
    loading = true;
    setTimeout(function () {
      addBatch(10);
      loading = false;
    }, 120);
  });
  ul.addEventListener('click', function (e) {
    var a = e.target && e.target.closest ? e.target.closest('a') : null;
    if (!a) return;
    e.preventDefault();
    var href = a.getAttribute('href');
    window.__mixLinkClicks.push(href);
    window.__nativeSwitch = 1;
    history.pushState(history.state, '', href);
    document.title = 'switched-' + href;
  });
})();
</script>
</body></html>"""

DOUYIN_MODAL_DEAD_HTML = """<!doctype html><html><head><meta charset="utf-8"><title>modal-dead</title><style>
html,body{margin:0;font:14px/1.5 sans-serif}
#modalSide{position:fixed;right:0;top:60px;width:320px}
.semi-tabs-bar{display:flex;gap:8px}
#dy-mix-list{max-height:220px;overflow-y:auto;margin:0;padding:0;list-style:none}
.dy-mix-item{height:36px;line-height:36px}
</style></head><body>
<div id="modalSide">
  <div class="semi-tabs">
    <div class="semi-tabs-bar" role="tablist">
      <div class="semi-tabs-tab" role="tab">评论</div>
      <div class="semi-tabs-tab semi-tabs-tab-active" id="dy-mix-tab" role="tab" aria-selected="true">合集</div>
    </div>
    <div data-e2e="related-video" id="dy-related-root">
      <div class="dy-modal-head">
        <h2>合集 · 接口测试合集</h2>
        <div>100万次播放 · 更新至第60集</div>
      </div>
      <ul id="dy-mix-list"></ul>
      <button id="dy-load-more" type="button">点击加载更多</button>
    </div>
  </div>
</div>
<script>
(function () {
  var ul = document.getElementById('dy-mix-list');
  for (var i = 1; i <= 6; i++) {
    var li = document.createElement('li');
    li.className = 'dy-mix-item';
    var a = document.createElement('a');
    a.href = '/video/' + (7700000 + i);
    a.textContent = '第' + i + '集 接口测试合集 剧情标题第' + i + '话';
    li.appendChild(a);
    ul.appendChild(li);
  }
  window.__mixClicks = 0;
  window.__mixLinkClicks = [];
  window.__popstate = 0;
  window.addEventListener('popstate', function () {
    window.__popstate++;
    document.title = 'pop-' + new URLSearchParams(location.search).get('modal_id');
  });
  document.getElementById('dy-load-more').addEventListener('click', function () {
    window.__mixClicks++;
  });
  ul.addEventListener('click', function (e) {
    var a = e.target && e.target.closest ? e.target.closest('a') : null;
    if (!a) return;
    e.preventDefault();
    window.__mixLinkClicks.push(a.getAttribute('href'));
    document.title = 'switched-' + a.getAttribute('href');
  });
})();
</script>
</body></html>"""

BT_HTML = """<!doctype html><html><head><meta charset="utf-8"><style>
html,body{margin:0;height:2000px;font:14px/1.5 sans-serif}
</style></head><body><div>通用页面</div></body></html>"""

INSTRUMENT = r"""
window.__gmMenu = {};
window.__gmMenuCalls = [];
window.GM_registerMenuCommand = function (n, fn) {
  window.__gmMenuCalls.push(n);
  window.__gmMenu[n] = fn;
};
"""

results, check = make_checker()
errors = []


def open_page(browser, host, html, script_text, cfg=None, second_script=None, path="/",
              api_routes=None):
    ctx = browser.new_context(viewport={"width": 1280, "height": 800})
    ctx.add_init_script(GM_STUBS)
    ctx.add_init_script(INSTRUMENT)
    ctx.add_init_script(
        "window.__store = window.__store || {};"
        "window.__store['wb_web_customizer_config_v2'] = %s;" % json.dumps(
            cfg or copy.deepcopy(DEFAULT_CONFIG), ensure_ascii=False)
    )

    def handle(route):
        url = route.request.url
        if api_routes is not None and "/aweme/v1/web/" in url:
            payload = api_routes(url)
            if payload is not None:
                route.fulfill(status=200, content_type="application/json; charset=utf-8",
                              body=json.dumps(payload, ensure_ascii=False))
                return
        if url.endswith("/us2.js"):
            route.fulfill(status=200, content_type="application/javascript; charset=utf-8",
                          body=second_script or "")
        elif url.endswith("/us.js"):
            route.fulfill(status=200, content_type="application/javascript; charset=utf-8",
                          body=script_text)
        else:
            route.fulfill(status=200, content_type="text/html; charset=utf-8", body=html)

    ctx.route("https://%s/**" % host, handle)
    pg = ctx.new_page()
    pg.on("pageerror", lambda e: errors.append("%s: %s" % (host, e)))
    pg.goto("https://%s%s" % (host, path), wait_until="load")
    pg.add_script_tag(url="https://%s/us.js" % host)
    pg.wait_for_function(
        "() => !!document.querySelector('[id^=\"wb-customizer-shadow-host\"]')")
    pg.wait_for_timeout(250)
    return ctx, pg


def bili_wide_legacy_config():
    cfg = copy.deepcopy(DEFAULT_CONFIG)
    cfg["modules"]["biliWide"]["videoOnly"] = False
    return cfg


def menus(pg):
    return pg.evaluate("Object.keys(window.__gmMenu)")


def panel_modules(pg):
    pg.evaluate("window.__gmMenu['⚙️ 设置 / 管理黑名单']()")
    pg.wait_for_timeout(150)
    return pg.evaluate("""() => {
      const host = document.querySelector('[id^="wb-customizer-shadow-host"]');
      const root = host.shadowRoot;
      return Array.from(root.querySelectorAll('section[data-module]')).map(s => s.getAttribute('data-module'));
    }""")


def douyin_api_item(idx):
    if idx == 33:
        title = "胤祥大闹刑部 寻找赃物"
    elif idx == 50:
        title = "王掞点破郑春华危机"
    else:
        title = "剧情标题第%d话" % idx
    return {
        "aweme_id": str(8800000 + idx),
        "item_title": title,
        "preview_title": title + " #接口测试合集",
        "desc": "%s 第%d集描述内容 #接口测试合集" % (title, idx),
        "duration": (60 + idx) * 1000,
        "author": {"nickname": "接口测试作者"},
        "series_play_info": {
            "series_aweme_index": idx,
            "item_title_prefix": {"text": "第%d集" % idx},
        },
        "video": {
            "duration": (60 + idx) * 1000,
            "cover": {"url_list": ["data:image/gif;base64,R0lGODlhAQABAAAAACw="]},
        },
    }


def douyin_api_routes(url):
    parsed = urlparse(url)
    query = parse_qs(parsed.query)
    if "/aweme/detail/" in parsed.path:
        return {
            "status_code": 0,
            "aweme_detail": {
                "mix_info": {
                    "mix_id": "mix-60",
                    "mix_name": "接口测试合集",
                    "statis": {"updated_to_episode": 60},
                }
            },
        }
    if "/series/aweme/" in parsed.path:
        cursor = int(query.get("cursor", ["0"])[0])
        count = int(query.get("count", ["20"])[0])
        items = [douyin_api_item(idx) for idx in range(1, 61)]
        page = items[cursor:cursor + count]
        return {
            "status_code": 0,
            "aweme_list": page,
            "has_more": 1 if cursor + count < 60 else 0,
            "max_cursor": cursor + count,
        }
    return None


def douyin_modal_api_routes(url):
    parsed = urlparse(url)
    query = parse_qs(parsed.query)
    if "/aweme/detail/" in parsed.path:
        return {
            "status_code": 0,
            "aweme_detail": {
                "mix_info": {
                    "mix_id": "mix-60",
                    "mix_name": "接口测试合集",
                    "statis": {"updated_to_episode": 60},
                }
            },
        }
    if "/series/aweme/" in parsed.path:
        cursor = int(query.get("cursor", ["0"])[0])
        count = int(query.get("count", ["20"])[0])
        items = []
        for idx in range(1, 61):
            item = douyin_api_item(idx)
            item["aweme_id"] = str(7700000 + idx)
            items.append(item)
        page = items[cursor:cursor + count]
        return {
            "status_code": 0,
            "aweme_list": page,
            "has_more": 1 if cursor + count < 60 else 0,
            "max_cursor": cursor + count,
        }
    return None


def douyin_mix_api_routes(url):
    parsed = urlparse(url)
    query = parse_qs(parsed.query)
    if "/aweme/detail/" in parsed.path:
        return {
            "status_code": 0,
            "aweme_detail": {
                "mix_info": {
                    "mix_id": "mix-60",
                    "mix_name": "接口测试合集",
                    "statis": {"updated_to_episode": 60},
                }
            },
        }
    if "/series/aweme/" in parsed.path:
        return {"status_code": 0, "aweme_list": [], "has_more": 0}
    if "/mix/aweme/" in parsed.path:
        cursor = int(query.get("cursor", ["0"])[0])
        count = int(query.get("count", ["20"])[0])
        items = [douyin_api_item(idx) for idx in range(1, 61)]
        page = items[cursor:cursor + count]
        return {
            "status_code": 0,
            "aweme_list": page,
            "cursor": cursor + count,
            "has_more": 1 if cursor + count < 60 else 0,
        }
    return None


with sync_playwright() as p:
    browser = launch(p)
    try:
        ZH = read_script("web-customizer-zhihu.user.js")
        XQ = read_script("web-customizer-xueqiu.user.js")
        BILI = read_script("web-customizer-bilibili.user.js")
        X = read_script("web-customizer-x.user.js")
        DOUYIN = read_script("web-customizer-douyin.user.js")
        BT = read_script("web-customizer-backtotop.user.js")

        # ---------- A: 知乎专版 ----------
        try:
            ctx, pg = open_page(browser, "www.zhihu.com", ZH_HTML, ZH)
            ms = menus(pg)
            check("A1 知乎专版：只注册设置菜单（无回到顶部）", ms == ["⚙️ 设置 / 管理黑名单"], ms)
            mods = panel_modules(pg)
            check("A2 知乎专版：面板只含 zhihuWide 区块", mods == ["zhihuWide"], mods)
            pg.wait_for_function(
                "() => getComputedStyle(document.getElementById('side')).display === 'none'",
                timeout=2500)
            check("A3 知乎专版：几何兜底隐藏右侧栏", True)
            ctx.close()
        except Exception as e:
            check("A 知乎专版流程", False, str(e))

        # ---------- B: 雪球专版 ----------
        try:
            ctx, pg = open_page(browser, "xueqiu.com", XQ_HTML, XQ)
            mods = panel_modules(pg)
            check("B1 雪球专版：面板只含 xueqiuWide 区块（精简导航已并入同一模块）",
                  mods == ["xueqiuWide"], mods)
            pg.wait_for_function(
                "() => getComputedStyle(document.getElementById('xqside')).display === 'none'",
                timeout=2500)
            check("B2 雪球专版：几何兜底隐藏右侧栏", True)
            ctx.close()
        except Exception as e:
            check("B 雪球专版流程", False, str(e))

        # ---------- C: B站专版 ----------
        try:
            ctx, pg = open_page(browser, "www.bilibili.com", BILI_HTML, BILI)
            mods = panel_modules(pg)
            check("C1 B站专版：面板只含 biliRandom / biliWide 区块",
                  mods == ["biliRandom", "biliWide"], mods)
            ctx.close()

            ctx, pg = open_page(browser, "www.bilibili.com", BILI_WIDE_NO_COLLECTION_HTML, BILI,
                                path="/video/BV1test/")
            video_only_default = pg.evaluate("""() => {
              const disp = (sel) => getComputedStyle(document.querySelector(sel)).display;
              const wrap = document.getElementById('playerWrap').getBoundingClientRect();
              const player = document.getElementById('bilibili-player').getBoundingClientRect();
              return {
                title: disp('#viewbox_report'),
                up: disp('.up-panel-container'),
                toolbar: disp('#arc_toolbar_report'),
                desc: disp('#v_desc'),
                comment: disp('#commentapp'),
                playerTop: Math.round(wrap.top),
                playerW: Math.round(player.width),
                playerH: Math.round(player.height),
                vw: document.documentElement.clientWidth
              };
            }""")
            check("C1b B站视频页：默认隐藏标题与 UP 主，放大播放器并保留下方工具栏 / 简介 / 评论",
                  video_only_default["title"] == "none"
                  and video_only_default["up"] == "none"
                  and video_only_default["toolbar"] != "none"
                  and video_only_default["desc"] != "none"
                  and video_only_default["comment"] != "none"
                  and video_only_default["playerTop"] == 0
                  and video_only_default["playerW"] > video_only_default["vw"] * 0.9
                  and video_only_default["playerW"] <= video_only_default["vw"] - 20
                  and abs(video_only_default["playerH"]
                          - video_only_default["playerW"] * 9 / 16) <= 2,
                  video_only_default)
            ctx.close()

            ctx, pg = open_page(browser, "www.bilibili.com", BILI_WIDE_HTML, BILI,
                                bili_wide_legacy_config(), path="/video/BV1test/")
            bili_wide = pg.evaluate("""() => {
              const box = (id) => {
                const r = document.getElementById(id).getBoundingClientRect();
                return { x: Math.round(r.left), y: Math.round(r.top),
                         w: Math.round(r.width), h: Math.round(r.height),
                         right: Math.round(r.right), bottom: Math.round(r.bottom) };
              };
              const disp = (id) => getComputedStyle(document.getElementById(id)).display;
              const root = document.documentElement;
              const toggle = document.getElementById('wb-bili-drawer-toggle');
              const close = document.getElementById('wb-bili-drawer-close');
              const panel = document.getElementById('brcmd');
              const panelRect = panel.getBoundingClientRect();
              return {
                up: disp('bup'), danmaku: disp('bvpam'), rcmd: disp('brcmd'),
                send: disp('bpsend'),
                toolbar: disp('arc_toolbar_report'), desc: disp('v_desc'),
                comment: disp('commentapp'),
                hasCollection: root.getAttribute('data-wb-bili-has'),
                drawerOpen: root.getAttribute('data-wb-bili-drawer'),
                panelWidth: Math.round(panel.getBoundingClientRect().width),
                panelDisplay: getComputedStyle(panel).display,
                panelPos: getComputedStyle(panel).position,
                toggleShown: !toggle.hidden,
                closeShown: getComputedStyle(close).display,
                left: box('bleft'), player: box('bilibili-player'),
                viewbox: box('viewbox_report'), upBox: box('bup'),
                panelBox: { left: Math.round(panelRect.left), top: Math.round(panelRect.top),
                            right: Math.round(panelRect.right), bottom: Math.round(panelRect.bottom) },
                sw: document.documentElement.scrollWidth,
                vw: document.documentElement.clientWidth,
                vh: window.innerHeight
              };
            }""")
            check("C2 B站合集页：默认收起合集侧栏，只保留选集入口，视频独自居中",
                  bili_wide["up"] != "none"
                  and bili_wide["send"] == "none"
                  and bili_wide["toolbar"] != "none"
                  and bili_wide["desc"] != "none"
                  and bili_wide["comment"] != "none"
                  and bili_wide["hasCollection"] == "1"
                  and bili_wide["drawerOpen"] is None
                  and bili_wide["panelDisplay"] == "none"
                  and bili_wide["toggleShown"]
                  and bili_wide["closeShown"] == "none"
                  and bili_wide["danmaku"] == "none"
                  and abs(bili_wide["left"]["w"] - bili_wide["vw"] * 0.78) <= 2
                  and abs(bili_wide["left"]["x"] -
                          (bili_wide["vw"] - bili_wide["left"]["w"]) / 2) <= 2
                  and bili_wide["player"]["w"] == bili_wide["left"]["w"]
                  and abs(bili_wide["player"]["h"] - bili_wide["player"]["w"] * 9 / 16) <= 2
                  and bili_wide["sw"] <= bili_wide["vw"] + 1, bili_wide)
            check("C3 B站视频页：标题 + UP 主行与下方视频区同宽且同一行顶对齐",
                  bili_wide["viewbox"]["w"] == bili_wide["left"]["w"]
                  and bili_wide["viewbox"]["right"] == bili_wide["player"]["right"]
                  and bili_wide["left"]["w"] < bili_wide["vw"] - 40
                  and abs(bili_wide["upBox"]["right"] - bili_wide["left"]["right"]) <= 2
                  and abs(bili_wide["upBox"]["y"] - bili_wide["viewbox"]["y"]) <= 2,
                  bili_wide)
            check("C3b B站视频页：播放器默认按 78vw 独立居中",
                  abs(bili_wide["left"]["w"] - bili_wide["vw"] * 0.78) <= 2
                  and abs(bili_wide["left"]["x"] -
                          (bili_wide["vw"] - bili_wide["left"]["w"]) / 2) <= 2
                  and bili_wide["left"]["w"] > 668
                  and bili_wide["sw"] <= bili_wide["vw"] + 1,
                  bili_wide)
            native_look = pg.evaluate("""() => {
              const wrap = document.getElementById('playerWrap');
              const player = document.getElementById('bilibili-player');
              const toggle = document.getElementById('wb-bili-drawer-toggle');
              const close = document.getElementById('wb-bili-drawer-close');
              const sidebar = document.querySelector('.wb-bili-sidebar');
              const up = document.getElementById('bup');
              const upRect = up.getBoundingClientRect();
              const playerRect = player.getBoundingClientRect();
              const root = document.documentElement;
              return {
                beforeContent: getComputedStyle(wrap, '::before').content,
                beforeBg: getComputedStyle(wrap, '::before').backgroundColor,
                radius: getComputedStyle(player).borderRadius,
                shadow: getComputedStyle(player).boxShadow,
                toolbarCount: document.querySelectorAll('.wb-bili-toolbar').length,
                viewboxHeight: Math.round(document.getElementById('viewbox_report').getBoundingClientRect().height),
                upInfoHeight: Math.round(document.getElementById('bupinner').getBoundingClientRect().height),
                upDescDisplay: getComputedStyle(document.getElementById('bupdesc')).display,
                closeShown: getComputedStyle(close).display,
                toggleShown: !toggle.hidden,
                hasCollection: root.getAttribute('data-wb-bili-has'),
                drawerOpen: root.getAttribute('data-wb-bili-drawer'),
                upParent: up.parentElement.id,
                upRight: Math.round(upRect.right),
                playerRight: Math.round(playerRect.right),
                duplicateDisplay: getComputedStyle(document.getElementById('bpod-dup')).display,
                visiblePods: Array.from(document.querySelectorAll('.video-pod')).filter(
                  (p) => getComputedStyle(p).display !== 'none').length
              };
            }""")
            check("C3c B站合集页：默认收起时仅显示选集入口，去重与原生外观保持不变",
                  native_look["beforeContent"] in ("none", "normal")
                  and native_look["beforeBg"] == "rgba(0, 0, 0, 0)"
                  and native_look["radius"] == "0px"
                  and native_look["shadow"] == "none"
                  and native_look["toolbarCount"] == 0
                  and native_look["viewboxHeight"] <= 74
                  and native_look["upInfoHeight"] <= 66
                  and native_look["upDescDisplay"] == "none"
                  and native_look["closeShown"] == "none"
                  and native_look["toggleShown"]
                  and native_look["upParent"] == "brinner"
                  and abs(native_look["upRight"] - native_look["playerRight"]) <= 2,
                  native_look)
            pg.click("#wb-bili-drawer-toggle")
            pg.wait_for_timeout(80)
            drawer_open = pg.evaluate("""() => {
              const toggle = document.getElementById('wb-bili-drawer-toggle');
              const close = document.getElementById('wb-bili-drawer-close');
              const up = document.getElementById('bup');
              const root = document.documentElement;
              const player = document.getElementById('bilibili-player');
              const upRect = up.getBoundingClientRect();
              const playerRect = player.getBoundingClientRect();
              const leftRect = document.getElementById('bleft').getBoundingClientRect();
              const panelRect = document.getElementById('brcmd').getBoundingClientRect();
              const foot = document.querySelector('#bpod .wb-bili-pod-foot');
              return {
                dataOpen: root.getAttribute('data-wb-bili-drawer'),
                sidebarDisplay: getComputedStyle(document.getElementById('brcmd')).display,
                panelWidth: Math.round(panelRect.width),
                panelBox: { left: Math.round(panelRect.left), right: Math.round(panelRect.right),
                            top: Math.round(panelRect.top), bottom: Math.round(panelRect.bottom) },
                panelScrollH: document.getElementById('brcmd').scrollHeight,
                panelClientH: document.getElementById('brcmd').clientHeight,
                footExists: !!foot,
                footProgress: foot ? foot.querySelector('.wb-bili-pod-progress-text').textContent : null,
                footBar: foot ? foot.querySelector('.wb-bili-pod-bar i').style.width : null,
                footNextLabel: foot ? foot.querySelector('.wb-bili-pod-next-label').textContent : null,
                footNextTitle: foot ? foot.querySelector('.wb-bili-pod-next-title').textContent : null,
                rcmdDisplay: getComputedStyle(document.getElementById('brcmd')).display,
                collectionWidth: Math.round(document.getElementById('bpod').getBoundingClientRect().width),
                recommendDisplay: getComputedStyle(document.getElementById('brec')).display,
                duplicateDisplay: getComputedStyle(document.getElementById('bpod-dup')).display,
                toggleShown: !toggle.hidden,
                closeShown: getComputedStyle(close).display,
                upParent: up.parentElement.id,
                upRight: Math.round(upRect.right),
                playerRight: Math.round(playerRect.right),
                leftX: Math.round(leftRect.left),
                leftW: Math.round(leftRect.width),
                playerX: Math.round(playerRect.left),
                playerW: Math.round(playerRect.width),
                playerH: Math.round(playerRect.height)
              };
            }""")
            check("C3d B站合集页：点击选集后以贴视口右缘的浮层抽屉展开，不改变居中视频",
                  drawer_open["dataOpen"] == "1"
                  and drawer_open["sidebarDisplay"] == "block"
                  and 280 <= drawer_open["panelWidth"] <= 320
                  and drawer_open["collectionWidth"] > 0
                  and drawer_open["rcmdDisplay"] == "block"
                  and drawer_open["recommendDisplay"] == "none"
                  and drawer_open["duplicateDisplay"] == "none"
                  and not drawer_open["toggleShown"]
                  and drawer_open["closeShown"] == "flex"
                  and drawer_open["upParent"] == "brinner"
                  and abs(drawer_open["upRight"] - drawer_open["playerRight"]) <= 2
                  and drawer_open["leftX"] == bili_wide["left"]["x"]
                  and drawer_open["leftW"] == bili_wide["left"]["w"]
                  and drawer_open["playerX"] == bili_wide["player"]["x"]
                  and drawer_open["playerW"] == bili_wide["player"]["w"]
                  and drawer_open["playerH"] == bili_wide["player"]["h"]
                  and abs(drawer_open["panelBox"]["right"] - (bili_wide["vw"] - 10)) <= 1
                  and abs(drawer_open["panelBox"]["top"] - bili_wide["player"]["y"]) <= 2
                  and drawer_open["panelBox"]["bottom"] <= bili_wide["vh"] - 10,
                  drawer_open)
            check("C3e2 B站合集侧栏：面板高度随内容自适应（短合集不拉伸空白），底栏展示进度与接下来播放",
                  (drawer_open["panelBox"]["bottom"] - drawer_open["panelBox"]["top"]) <
                  drawer_open["playerH"]
                  and drawer_open["panelScrollH"] >= drawer_open["panelClientH"]
                  and drawer_open["footExists"]
                  and drawer_open["footProgress"] == "共 2 集"
                  and drawer_open["footBar"] == "0%"
                  and drawer_open["footNextLabel"] == "开始播放"
                  and drawer_open["footNextTitle"] == "第1集",
                  drawer_open)
            next_play = pg.evaluate("""() => {
              const pod = document.getElementById('bpod');
              const items = pod.querySelectorAll('.video-pod__item');
              let clicked = null;
              items.forEach(el => el.addEventListener('click', () => { clicked = el.textContent.trim(); }));
              const btn = pod.querySelector('.wb-bili-pod-next');
              if (btn) btn.click();
              return { clicked: clicked };
            }""")
            check("C3e3 B站合集侧栏：「接下来播放」点击会触发下一集条目",
                  next_play["clicked"] == "第1集", next_play)
            pg.click("#wb-bili-drawer-close")
            pg.wait_for_timeout(80)
            drawer_closed = pg.evaluate("""() => {
              const toggle = document.getElementById('wb-bili-drawer-toggle');
              const close = document.getElementById('wb-bili-drawer-close');
              const up = document.getElementById('bup');
              const root = document.documentElement;
              const left = document.getElementById('bleft').getBoundingClientRect();
              const player = document.getElementById('bilibili-player').getBoundingClientRect();
              const upRect = up.getBoundingClientRect();
              return {
                dataOpen: root.getAttribute('data-wb-bili-drawer'),
                sidebarDisplay: getComputedStyle(document.getElementById('brcmd')).display,
                toggleShown: !toggle.hidden,
                closeShown: getComputedStyle(close).display,
                upParent: up.parentElement.id,
                upRight: Math.round(upRect.right),
                playerRight: Math.round(player.right),
                leftX: Math.round(left.left),
                leftW: Math.round(left.width),
                playerX: Math.round(player.left),
                playerW: Math.round(player.width),
                playerH: Math.round(player.height)
              };
            }""")
            check("C3e B站合集页：点击关闭后抽屉收起，居中视频尺寸与位置保持不变",
                  drawer_closed["dataOpen"] is None
                  and drawer_closed["sidebarDisplay"] == "none"
                  and drawer_closed["toggleShown"]
                  and drawer_closed["closeShown"] == "none"
                  and drawer_closed["upParent"] == "brinner"
                  and drawer_closed["leftX"] == bili_wide["left"]["x"]
                  and drawer_closed["leftW"] == bili_wide["left"]["w"]
                  and drawer_closed["playerX"] == bili_wide["player"]["x"]
                  and drawer_closed["playerW"] == bili_wide["player"]["w"]
                  and drawer_closed["playerH"] == bili_wide["player"]["h"]
                  and abs(drawer_closed["upRight"] - drawer_closed["playerRight"]) <= 2,
                  drawer_closed)
            pg.click("#wb-bili-drawer-toggle")
            pg.wait_for_timeout(80)
            drawer_reopened = pg.evaluate("""() => {
              const root = document.documentElement;
              const player = document.getElementById('bilibili-player').getBoundingClientRect();
              const panelRect = document.getElementById('brcmd').getBoundingClientRect();
              const foot = document.querySelector('#bpod .wb-bili-pod-foot');
              return {
                dataOpen: root.getAttribute('data-wb-bili-drawer'),
                panelDisplay: getComputedStyle(document.getElementById('brcmd')).display,
                panelWidth: Math.round(panelRect.width),
                panelBox: { left: Math.round(panelRect.left), right: Math.round(panelRect.right),
                            top: Math.round(panelRect.top), bottom: Math.round(panelRect.bottom) },
                playerX: Math.round(player.left),
                playerW: Math.round(player.width),
                footExists: !!foot
              };
            }""")
            check("C3e4 B站合集页：再次点击选集可重新展开，抽屉位置与视频几何保持不变",
                  drawer_reopened["dataOpen"] == "1"
                  and drawer_reopened["panelDisplay"] == "block"
                  and drawer_reopened["panelWidth"] == drawer_open["panelWidth"]
                  and drawer_reopened["panelBox"]["left"] == drawer_open["panelBox"]["left"]
                  and drawer_reopened["panelBox"]["right"] == drawer_open["panelBox"]["right"]
                  and drawer_reopened["panelBox"]["top"] == drawer_open["panelBox"]["top"]
                  and drawer_reopened["playerX"] == bili_wide["player"]["x"]
                  and drawer_reopened["playerW"] == bili_wide["player"]["w"]
                  and drawer_reopened["footExists"],
                  drawer_reopened)
            ctx.close()

            ctx, pg = open_page(browser, "www.bilibili.com", BILI_WIDE_NO_COLLECTION_HTML, BILI,
                                bili_wide_legacy_config(), path="/video/BV1test/")
            no_collection = pg.evaluate("""() => {
              const disp = (id) => getComputedStyle(document.getElementById(id)).display;
              const toggle = document.getElementById('wb-bili-drawer-toggle');
              const close = document.getElementById('wb-bili-drawer-close');
              const up = document.getElementById('bup');
              const root = document.documentElement;
              return {
                hasCollection: root.getAttribute('data-wb-bili-has'),
                drawerOpen: root.getAttribute('data-wb-bili-drawer'),
                rcmdDisplay: getComputedStyle(document.getElementById('brcmd')).display,
                toggleHidden: toggle.hidden,
                toggleDisplay: getComputedStyle(toggle).display,
                closeDisplay: getComputedStyle(close).display,
                danmaku: disp('bvpam'),
                rcmd: disp('brcmd'),
                upParent: up.parentElement.id
              };
            }""")
            check("C3f 非合集：隐藏选集按钮与全部右侧内容，UP 主仍在原位",
                  no_collection["hasCollection"] is None
                  and no_collection["drawerOpen"] is None
                  and no_collection["rcmdDisplay"] == "none"
                  and no_collection["toggleHidden"]
                  and no_collection["toggleDisplay"] == "none"
                  and no_collection["closeDisplay"] == "none"
                  and no_collection["danmaku"] == "none"
                  and no_collection["rcmd"] == "none"
                  and no_collection["upParent"] == "brinner",
                  no_collection)
            ctx.close()

            ctx, pg = open_page(browser, "www.bilibili.com", BILI_WIDE_EMPTY_HEADER_HTML, BILI,
                                bili_wide_legacy_config(), path="/video/BV1test/")
            empty_header = pg.evaluate("""() => {
              const root = document.documentElement;
              const box = (sel) => {
                const r = document.querySelector(sel).getBoundingClientRect();
                return { y: Math.round(r.top), h: Math.round(r.height) };
              };
              return {
                attr: root.getAttribute('data-wb-bili-header'),
                headerDisplay: getComputedStyle(document.getElementById('biliMainHeader')).display,
                viewbox: box('#viewbox_report'),
                player: box('#playerWrap')
              };
            }""")
            check("C3g 顶栏内容被隐藏时：折叠 64px 空占位，标题行贴近顶部",
                  empty_header["attr"] == "empty"
                  and empty_header["headerDisplay"] == "none"
                  and empty_header["viewbox"]["y"] == 0
                  and empty_header["viewbox"]["h"] == 72
                  and empty_header["player"]["y"] == 72,
                  empty_header)
            ctx.close()

            ctx, pg = open_page(browser, "www.bilibili.com", BILI_WIDE_VISIBLE_HEADER_HTML, BILI,
                                bili_wide_legacy_config(), path="/video/BV1test/")
            visible_header = pg.evaluate("""() => {
              const root = document.documentElement;
              const r = document.querySelector('#viewbox_report').getBoundingClientRect();
              return {
                attr: root.getAttribute('data-wb-bili-header'),
                headerDisplay: getComputedStyle(document.getElementById('biliMainHeader')).display,
                viewboxY: Math.round(r.top)
              };
            }""")
            check("C3h 顶栏仍可见时：保留原生占位，不遮挡导航",
                  visible_header["attr"] is None
                  and visible_header["headerDisplay"] != "none"
                  and visible_header["viewboxY"] == 64,
                  visible_header)
            ctx.close()

            ctx, pg = open_page(browser, "www.bilibili.com", BILI_WIDE_MULTIP_HTML, BILI,
                                bili_wide_legacy_config(), path="/video/BV1test/")
            multip_default = pg.evaluate("""() => {
              const toggle = document.getElementById('wb-bili-drawer-toggle');
              const members = document.querySelector('.members-info-container');
              return {
                hasCollection: document.documentElement.getAttribute('data-wb-bili-has'),
                membersDisplay: members ? getComputedStyle(members).display : null,
                toggleShown: !toggle.hidden
              };
            }""")
            pg.click("#wb-bili-drawer-toggle")
            pg.wait_for_timeout(120)
            multip_open = pg.evaluate("""() => {
              const R = (el) => {
                const r = el.getBoundingClientRect();
                return { left: Math.round(r.left), top: Math.round(r.top),
                         right: Math.round(r.right), bottom: Math.round(r.bottom),
                         w: Math.round(r.width), h: Math.round(r.height) };
              };
              const panel = document.querySelector('.rcmd-tab');
              const list = panel.querySelector('.video-pod__list');
              const items = Array.from(panel.querySelectorAll('.video-pod__item'));
              const viewMode = panel.querySelector('.video-pod__header .view-mode');
              const foot = panel.querySelector('.wb-bili-pod-foot');
              return {
                panel: R(panel),
                panelDisplay: getComputedStyle(panel).display,
                list: R(list),
                itemRects: items.map(R),
                itemDisplays: items.map((el) => getComputedStyle(el).display),
                firstBefore: getComputedStyle(items[0], '::before').content,
                secondBefore: getComputedStyle(items[1], '::before').content,
                activeBg: getComputedStyle(items[0]).backgroundColor,
                viewModeDisplay: viewMode ? getComputedStyle(viewMode).display : null,
                footProgress: foot ? foot.querySelector('.wb-bili-pod-progress-text').textContent : null,
                footNext: foot ? foot.querySelector('.wb-bili-pod-next-title').textContent : null,
                vw: document.documentElement.clientWidth
              };
            }""")
            multip_next = pg.evaluate("""() => {
              const items = Array.from(document.querySelectorAll('.rcmd-tab .video-pod__item'));
              let clicked = null;
              items.forEach((el) => el.addEventListener('click', () => { clicked = el.getAttribute('data-key'); }));
              const btn = document.querySelector('.rcmd-tab .wb-bili-pod-next');
              if (btn) btn.click();
              return { clicked: clicked };
            }""")
            check("C3i 多P视频选集：隐藏创作团队与视图切换，条目同元素布局不溢出面板",
                  multip_default["hasCollection"] == "1"
                  and multip_default["membersDisplay"] == "none"
                  and multip_default["toggleShown"]
                  and multip_open["panelDisplay"] == "block"
                  and 280 <= multip_open["panel"]["w"] <= 320
                  and abs(multip_open["panel"]["right"] - (multip_open["vw"] - 10)) <= 1
                  and multip_open["viewModeDisplay"] == "none"
                  and all(d == "flex" for d in multip_open["itemDisplays"])
                  and all(r["left"] >= multip_open["list"]["left"] and
                          r["right"] <= multip_open["list"]["right"]
                          for r in multip_open["itemRects"])
                  and multip_open["firstBefore"] == '"▶"'
                  and multip_open["secondBefore"] not in ("none", "")
                  and multip_open["activeBg"] != "rgba(0, 0, 0, 0)"
                  and multip_open["footProgress"] == "第 1 / 2 集"
                  and multip_open["footNext"] == "第二集 正片",
                  {"default": multip_default, "open": multip_open})
            check("C3j 多P视频选集：「接下来播放」触发下一 P 条目",
                  multip_next["clicked"] == "BV1bb", multip_next)
            ctx.close()

            cfg = bili_wide_legacy_config()
            cfg["modules"]["biliWide"]["videoWidth"] = 800
            ctx, pg = open_page(browser, "www.bilibili.com", BILI_WIDE_HTML, BILI, cfg,
                                path="/video/BV1test/")
            bili_custom = pg.evaluate("""() => {
              const box = (id) => {
                const r = document.getElementById(id).getBoundingClientRect();
                return { x: Math.round(r.left), w: Math.round(r.width),
                         right: Math.round(r.right) };
              };
              const up = document.getElementById('bup').getBoundingClientRect();
              return { left: box('bleft'), viewbox: box('viewbox_report'),
                       upRight: Math.round(up.right),
                       sw: document.documentElement.scrollWidth,
                       vw: document.documentElement.clientWidth };
            }""")
            check("C4 B站视频页：自定义视频宽度生效且不横向溢出",
                  abs(bili_custom["left"]["w"] - 800) <= 2
                  and bili_custom["viewbox"]["w"] == bili_custom["left"]["w"]
                  and abs(bili_custom["upRight"] - bili_custom["left"]["right"]) <= 2
                  and bili_custom["sw"] <= bili_custom["vw"] + 1, bili_custom)
            ctx.close()

            ctx, pg = open_page(browser, "www.bilibili.com", BILI_WIDE_SCROLL_HTML, BILI,
                                bili_wide_legacy_config(), path="/video/BV1test/")
            scroll_state = pg.evaluate("""() => {
              const r = document.getElementById('playerWrap').getBoundingClientRect();
              return { y: Math.round(window.scrollY), top: Math.round(r.top),
                       vh: window.innerHeight,
                       hasToolbar: !!document.querySelector('.wb-bili-toolbar') };
            }""")
            check("C5 B站视频页：清爽模式默认不自动滚动且不添加悬浮控件",
                  scroll_state["y"] == 0 and scroll_state["top"] > 100
                  and not scroll_state["hasToolbar"], scroll_state)
            ctx.close()

            cfg = bili_wide_legacy_config()
            cfg["modules"]["biliWide"]["layoutMode"] = "cinema"
            ctx, pg = open_page(browser, "www.bilibili.com", BILI_WIDE_SCROLL_HTML, BILI, cfg,
                                path="/video/BV1test/")
            pg.wait_for_timeout(120)
            cinema = pg.evaluate("""() => {
              const wrap = document.getElementById('playerWrap').getBoundingClientRect();
              const left = document.getElementById('bleft').getBoundingClientRect();
              const root = document.documentElement;
              const toggle = document.getElementById('wb-bili-drawer-toggle');
              return {
                y: Math.round(window.scrollY),
                top: Math.round(wrap.top),
                width: Math.round(left.width),
                vw: document.documentElement.clientWidth,
                toolbarCount: document.querySelectorAll('.wb-bili-toolbar').length,
                drawerOpen: root.getAttribute('data-wb-bili-drawer'),
                toggleShown: !toggle.hidden
              };
            }""")
            check("C6 B站视频页：影院模式自动滚到播放器、加宽且默认不遮挡画面",
                  cinema["y"] > 100 and abs(cinema["top"]) <= 2
                  and abs(cinema["width"] - cinema["vw"] * 0.88) <= 2
                  and cinema["toolbarCount"] == 0
                  and cinema["drawerOpen"] is None
                  and cinema["toggleShown"], cinema)
            ctx.close()
        except Exception as e:
            check("C B站专版流程", False, str(e))

        # ---------- D: X 专版 ----------
        try:
            ctx, pg = open_page(browser, "x.com", X_HTML, X)
            mods = panel_modules(pg)
            check("D1 X 专版：面板只含 xSidebarHide 区块", mods == ["xSidebarHide"], mods)
            disp = pg.evaluate("getComputedStyle(document.getElementById('xside')).display")
            check("D2 X 专版：右侧栏被隐藏", disp == "none", disp)
            pg.evaluate("""() => {
              document.body.style.minHeight = '4000px';
              const host = document.getElementById('wb-customizer-shadow-host');
              window.__wbOldStyle = host.shadowRoot.querySelector('style') ||
                host.shadowRoot.adoptedStyleSheets[0];
              window.scrollTo(0, 600);
            }""")
            pg.wait_for_timeout(150)
            same_style = pg.evaluate("""() => {
              const host = document.getElementById('wb-customizer-shadow-host');
              const cur = host.shadowRoot.querySelector('style') ||
                host.shadowRoot.adoptedStyleSheets[0];
              return !!window.__wbOldStyle && cur === window.__wbOldStyle;
            }""")
            check("D2b X 专版：滚动时不重建 Shadow UI / 不重复激活模块", same_style)
            ctx.close()

            ctx, pg = open_page(browser, "x.com", X_NEW_HTML, X)
            new_state = pg.evaluate("""() => {
              const r = (id) => {
                const b = document.getElementById(id).getBoundingClientRect();
                return { w: Math.round(b.width), x: Math.round(b.left) };
              };
              const disp = (id) => getComputedStyle(document.getElementById(id)).display;
              return {
                sideDisplay: disp('xnewside'),
                overlayDisplay: disp('xoverlay'),
                navHidden: ['xnav-chat', 'xnav-calls', 'xnav-grok'].map(disp),
                navKept: ['xnav-home', 'xnav-notif'].map(disp),
                main: r('xmain'), frame: r('xframe'), left: r('xleft'),
                sw: document.documentElement.scrollWidth,
                vw: document.documentElement.clientWidth
              };
            }""")
            check("D3 新版 X：移除 data-testid 后仍按 main + aside 隐藏右侧栏，浮层 aside 不误伤",
                  new_state["sideDisplay"] == "none"
                  and new_state["overlayDisplay"] != "none"
                  and all(d == "none" for d in new_state["navHidden"])
                  and all(d != "none" for d in new_state["navKept"])
                  and new_state["sw"] <= new_state["vw"] + 1, new_state)
            check("D4 新版 X：默认主栏 720、左侧导航收成 72px 图标窄栏且整体居中",
                  abs(new_state["main"]["w"] - 720) <= 2
                  and abs(new_state["left"]["w"] - 72) <= 2
                  and abs(new_state["frame"]["w"] - 792) <= 2
                  and abs(new_state["frame"]["x"] - (new_state["vw"] - 792) // 2) <= 2
                  and abs(new_state["main"]["x"] - new_state["left"]["x"] - new_state["left"]["w"]) <= 2,
                  new_state)
            ctx.close()

            cfg = copy.deepcopy(DEFAULT_CONFIG)
            cfg["modules"]["xSidebarHide"]["mainWidth"] = 850
            ctx, pg = open_page(browser, "x.com", X_NEW_HTML, X, cfg)
            wide_state = pg.evaluate("""() => {
              const main = document.getElementById('xmain').getBoundingClientRect();
              return {
                sideDisplay: getComputedStyle(document.getElementById('xnewside')).display,
                mainW: Math.round(main.width),
                sw: document.documentElement.scrollWidth,
                vw: document.documentElement.clientWidth
              };
            }""")
            check("D5 新版 X：自定义主栏宽度通过 --x-main-column-width 生效且不横向溢出",
                  wide_state["sideDisplay"] == "none"
                  and abs(wide_state["mainW"] - 850) <= 2
                  and wide_state["sw"] <= wide_state["vw"] + 1, wide_state)
            ctx.close()

            cfg = copy.deepcopy(DEFAULT_CONFIG)
            cfg["modules"]["xSidebarHide"]["collapseSideNav"] = False
            cfg["modules"]["xSidebarHide"]["hideNavExtras"] = False
            ctx, pg = open_page(browser, "x.com", X_NEW_HTML, X, cfg)
            opt_state = pg.evaluate("""() => {
              const r = (id) => {
                const b = document.getElementById(id).getBoundingClientRect();
                return { w: Math.round(b.width), x: Math.round(b.left) };
              };
              const disp = (id) => getComputedStyle(document.getElementById(id)).display;
              return {
                navHidden: ['xnav-chat', 'xnav-calls', 'xnav-grok'].map(disp),
                main: r('xmain'), frame: r('xframe'), left: r('xleft'),
                sw: document.documentElement.scrollWidth,
                vw: document.documentElement.clientWidth
              };
            }""")
            check("D6 新版 X：关闭折叠 / 隐藏入口开关后保留完整导航与全部入口，主栏仍居中",
                  all(d != "none" for d in opt_state["navHidden"])
                  and abs(opt_state["left"]["w"] - 256) <= 2
                  and abs(opt_state["main"]["w"] - 720) <= 2
                  and abs(opt_state["frame"]["w"] - 976) <= 2
                  and abs(opt_state["frame"]["x"] - (opt_state["vw"] - 976) // 2) <= 2
                  and opt_state["sw"] <= opt_state["vw"] + 1, opt_state)
            ctx.close()
        except Exception as e:
            check("D X 专版流程", False, str(e))

        # ---------- H: 抖音专版 ----------
        try:
            ctx, pg = open_page(browser, "www.douyin.com", DOUYIN_HTML, DOUYIN, path="/jingxuan")
            mods = panel_modules(pg)
            check("H1 抖音专版：面板只含 douyinWide 区块",
                  mods == ["douyinWide"], mods)

            dy_state = pg.evaluate("""() => {
              const row = (id) => {
                const el = document.getElementById('dy-row-' + id);
                const r = el.getBoundingClientRect();
                return { display: getComputedStyle(el).display, h: Math.round(r.height) };
              };
              const hidden = ['discover', 'aisearch', 'live', 'vs', 'series', 'microgame'];
              const kept = ['recommend', 'follow', 'friend', 'user_self'];
              const header = document.getElementById('douyin-header').getBoundingClientRect();
              const side = document.getElementById('dy-side');
              const sideRect = side.getBoundingClientRect();
              return {
                hidden: Object.fromEntries(hidden.map(id => [id, row(id)])),
                kept: Object.fromEntries(kept.map(id => [id, row(id)])),
                sideDisplay: getComputedStyle(side).display,
                sideWidth: Math.round(sideRect.width),
                headerLeft: Math.round(header.left),
                headerWidth: Math.round(header.width),
                aiIcon: getComputedStyle(document.getElementById('dy-ai-icon-tab')).display,
                aiText: getComputedStyle(document.getElementById('dy-ai-text-tab')).display,
                relatedTab: getComputedStyle(document.getElementById('dy-related-tab')).display,
                relatedAlone: getComputedStyle(document.getElementById('dy-related-alone')).display,
                keptTabs: ['dy-works-tab', 'dy-comment-tab', 'dy-mix-tab', 'dy-works-tab2']
                  .map(id => getComputedStyle(document.getElementById(id)).display),
                topPromo: ['diamond', 'client', 'wallpaper'].map(
                  id => getComputedStyle(document.getElementById('dy-top-' + id)).display),
                topKept: ['notice', 'msg', 'post'].map(
                  id => getComputedStyle(document.getElementById('dy-top-' + id)).display),
                downloadDisplay: getComputedStyle(
                  document.getElementById('dy-download-promo')).display
              };
            }""")
            check("H2 抖音默认：隐藏整个左侧导航栏、右侧 AI 与合集视频「相关推荐」标签，保留其余标签及推广隐藏",
                  dy_state["sideDisplay"] == "none" and dy_state["sideWidth"] == 0
                  and dy_state["headerLeft"] == 0 and dy_state["headerWidth"] == 1280
                  and dy_state["aiIcon"] == "none" and dy_state["aiText"] == "none"
                  and dy_state["relatedTab"] == "none"
                  and dy_state["relatedAlone"] != "none"
                  and all(d != "none" for d in dy_state["keptTabs"])
                  and all(d == "none" for d in dy_state["topPromo"])
                  and all(d != "none" for d in dy_state["topKept"])
                  and dy_state["downloadDisplay"] == "none",
                  dy_state)

            quick = pg.evaluate("""() => {
              const wrap = document.getElementById('wb-dy-quick-nav');
              if (!wrap) return null;
              const links = Array.from(wrap.querySelectorAll('a'));
              const header = document.getElementById('douyin-header').getBoundingClientRect();
              const rect = wrap.getBoundingClientRect();
              return {
                parent: wrap.parentElement && wrap.parentElement.id,
                labels: links.map(a => a.textContent),
                hrefs: links.map(a => a.getAttribute('href')),
                active: links.map(a => a.getAttribute('data-wb-dy-quick-on') === '1'),
                insideHeader: rect.left >= header.left - 1 && rect.right <= header.right + 1
                  && rect.top >= header.top - 1 && rect.bottom <= header.bottom + 1
              };
            }""")
            check("H2c 抖音默认：顶栏左上角注入「推荐 / 关注 / 我的」快捷入口，复用原生链接且默认高亮推荐",
                  quick is not None
                  and quick["parent"] == "douyin-header"
                  and quick["labels"] == ["推荐", "关注", "我的"]
                  and quick["hrefs"] == ["/?recommend=1&from_nav=1", "/follow?from_nav=1",
                                         "/user/self?from_nav=1"]
                  and quick["active"] == [True, False, False]
                  and quick["insideHeader"], quick)

            pg.evaluate("""() => {
              const top = document.querySelector('.dy-top');
              const addTop = (id, text) => {
                const el = document.createElement('div');
                el.id = 'dy-top-' + id;
                el.textContent = text;
                top.appendChild(el);
              };
              addTop('diamond2', '充钻石');
              addTop('client2', '客户端');
              addTop('wallpaper2', '壁纸');
              const promo = document.createElement('div');
              promo.id = 'dy-download-promo-late';
              promo.style.cssText = 'position:fixed;left:0;bottom:44px;width:160px;height:44px';
              promo.textContent = '手机随时看更方便';
              document.getElementById('dy-side').appendChild(promo);
              const panel = document.createElement('div');
              panel.id = 'chapterVideoCard';
              panel.innerHTML = '<div class="semi-tabs-bar" role="tablist">' +
                '<div class="semi-tabs-tab" id="dy-ai-late-tab" role="tab">AI</div>' +
                '<div class="semi-tabs-tab" role="tab">评论</div></div>';
              document.body.appendChild(panel);
            }""")
            pg.wait_for_timeout(700)
            late_state = pg.evaluate("""() => ({
              top: ['diamond2', 'client2', 'wallpaper2'].map(
                id => getComputedStyle(document.getElementById('dy-top-' + id)).display),
              download: getComputedStyle(
                document.getElementById('dy-download-promo-late')).display,
              aiLate: getComputedStyle(document.getElementById('dy-ai-late-tab')).display
            })""")
            check("H2b 抖音延迟渲染推广入口与右侧 AI 标签：节流重扫后自动隐藏",
                  all(d == "none" for d in late_state["top"])
                  and late_state["download"] == "none"
                  and late_state["aiLate"] == "none",
                  late_state)
            ctx.close()

            ctx, pg = open_page(browser, "www.douyin.com", DOUYIN_HTML, DOUYIN, path="/follow")
            follow_state = pg.evaluate("""() => Array.from(
              document.querySelectorAll('#wb-dy-quick-nav a')).map(
              a => [a.textContent, a.getAttribute('data-wb-dy-quick-on') === '1'])""")
            check("H2d 抖音快捷入口：/follow 路径高亮「关注」",
                  follow_state == [["推荐", False], ["关注", True], ["我的", False]],
                  follow_state)
            ctx.close()

            ctx, pg = open_page(browser, "www.douyin.com", DOUYIN_HTML, DOUYIN,
                                path="/user/self")
            self_state = pg.evaluate("""() => Array.from(
              document.querySelectorAll('#wb-dy-quick-nav a')).map(
              a => [a.textContent, a.getAttribute('data-wb-dy-quick-on') === '1'])""")
            check("H2e 抖音快捷入口：/user/self 路径高亮「我的」",
                  self_state == [["推荐", False], ["关注", False], ["我的", True]],
                  self_state)
            ctx.close()

            cfg = copy.deepcopy(DEFAULT_CONFIG)
            cfg["modules"]["douyinWide"]["hideSideNav"] = False
            cfg["modules"]["douyinWide"]["hideLive"] = False
            cfg["modules"]["douyinWide"]["hideGames"] = False
            ctx, pg = open_page(browser, "www.douyin.com", DOUYIN_HTML, DOUYIN, cfg,
                                path="/jingxuan")
            partial = pg.evaluate("""() => ({
              side: getComputedStyle(document.getElementById('dy-side')).display,
              headerLeft: Math.round(document.getElementById('douyin-header').getBoundingClientRect().left),
              discover: getComputedStyle(document.getElementById('dy-row-discover')).display,
              live: getComputedStyle(document.getElementById('dy-row-live')).display,
              microgame: getComputedStyle(document.getElementById('dy-row-microgame')).display,
              quickNav: !!document.getElementById('wb-dy-quick-nav')
            })""")
            check("H3 关闭整栏隐藏后：左侧入口独立开关生效，关闭直播 / 小游戏仅对应入口恢复",
                  partial["side"] != "none" and partial["headerLeft"] == 160
                  and partial["discover"] == "none"
                  and partial["live"] != "none" and partial["microgame"] != "none"
                  and not partial["quickNav"],
                  partial)
            ctx.close()

            cfg = copy.deepcopy(DEFAULT_CONFIG)
            cfg["modules"]["douyinWide"]["enabled"] = False
            ctx, pg = open_page(browser, "www.douyin.com", DOUYIN_HTML, DOUYIN, cfg,
                                path="/jingxuan")
            restore = pg.evaluate("""() => {
              const hidden = ['discover', 'aisearch', 'live', 'vs', 'series', 'microgame'];
              return {
                rows: hidden.map(id => getComputedStyle(
                  document.getElementById('dy-row-' + id)).display),
                side: getComputedStyle(document.getElementById('dy-side')).display,
                aiIcon: getComputedStyle(document.getElementById('dy-ai-icon-tab')).display,
                aiText: getComputedStyle(document.getElementById('dy-ai-text-tab')).display,
                relatedTab: getComputedStyle(document.getElementById('dy-related-tab')).display,
                promo: ['diamond', 'client', 'wallpaper'].map(
                  id => getComputedStyle(document.getElementById('dy-top-' + id)).display),
                download: getComputedStyle(
                  document.getElementById('dy-download-promo')).display,
                hasStyle: !!document.getElementById('wb-dy-wide-style'),
                quickNav: !!document.getElementById('wb-dy-quick-nav'),
                mixToolbar: !!document.getElementById('wb-dy-mix-toolbar')
              };
            }""")
            check("H4 抖音模块关闭：移除样式并恢复全部入口、相关推荐标签与推广区域",
                  all(d != "none" for d in restore["rows"])
                  and restore["side"] != "none"
                  and restore["aiIcon"] != "none" and restore["aiText"] != "none"
                  and restore["relatedTab"] != "none"
                  and all(d != "none" for d in restore["promo"])
                  and restore["download"] != "none"
                  and not restore["hasStyle"] and not restore["quickNav"]
                  and not restore["mixToolbar"],
                  restore)
            ctx.close()

            ctx, pg = open_page(browser, "www.douyin.com", DOUYIN_HTML, DOUYIN,
                                path="/video/123")
            clean = pg.evaluate("""() => {
              const rect = (id) => {
                const r = document.getElementById(id).getBoundingClientRect();
                return { x: Math.round(r.left), w: Math.round(r.width) };
              };
              const relatedRect = document.getElementById('dy-related').getBoundingClientRect();
              return {
                detail: rect('dy-detail'), left: rect('dy-left-col'), player: rect('dy-player'),
                rightDisplay: getComputedStyle(document.getElementById('dy-right-col')).display,
                relatedVisible: !!(relatedRect.width && relatedRect.height),
                sw: document.documentElement.scrollWidth,
                vw: document.documentElement.clientWidth
              };
            }""")
            check("H5 抖音视频页清爽模式：隐藏右侧栏（作者信息 / 合集 / 推荐），左列与播放器填满版心且无溢出",
                  clean["rightDisplay"] == "none" and not clean["relatedVisible"]
                  and abs(clean["left"]["w"] - 1280) <= 2
                  and abs(clean["player"]["w"] - 1280) <= 2
                  and clean["sw"] <= clean["vw"] + 1, clean)
            ctx.close()

            cfg = copy.deepcopy(DEFAULT_CONFIG)
            cfg["modules"]["douyinWide"]["videoClean"] = False
            cfg["modules"]["douyinWide"]["hidePromo"] = False
            ctx, pg = open_page(browser, "www.douyin.com", DOUYIN_HTML, DOUYIN, cfg,
                                path="/video/123")
            opt_state = pg.evaluate("""() => {
              const rect = (id) => {
                const r = document.getElementById(id).getBoundingClientRect();
                return { x: Math.round(r.left), w: Math.round(r.width) };
              };
              return {
                left: rect('dy-left-col'), right: rect('dy-right-col'),
                rightDisplay: getComputedStyle(document.getElementById('dy-right-col')).display,
                promo: ['diamond', 'client', 'wallpaper'].map(
                  id => getComputedStyle(document.getElementById('dy-top-' + id)).display),
                download: getComputedStyle(
                  document.getElementById('dy-download-promo')).display,
                aiIcon: getComputedStyle(document.getElementById('dy-ai-icon-tab')).display,
                aiText: getComputedStyle(document.getElementById('dy-ai-text-tab')).display,
                works: getComputedStyle(document.getElementById('dy-works-tab')).display,
                marked: document.querySelectorAll('[data-wb-dy-promo]').length
              };
            }""")
            check("H6 抖音视频页清爽 / 推广隐藏关闭后：恢复右侧栏、原列宽与全部推广入口，AI 标签仍隐藏",
                  opt_state["rightDisplay"] != "none"
                  and abs(opt_state["left"]["w"] - 942) <= 2
                  and abs(opt_state["right"]["w"] - 314) <= 2
                  and opt_state["aiIcon"] == "none" and opt_state["aiText"] == "none"
                  and opt_state["works"] != "none"
                  and all(d != "none" for d in opt_state["promo"])
                  and opt_state["download"] != "none"
                  and opt_state["marked"] == 0, opt_state)
            ctx.close()

            ctx, pg = open_page(browser, "live.douyin.com", DOUYIN_HTML, DOUYIN)
            live_hidden = pg.evaluate("""() => ({
              side: getComputedStyle(document.getElementById('dy-side')).display,
              ai: getComputedStyle(document.getElementById('dy-ai-icon-tab')).display
            })""")
            check("H7 抖音专版：douyin.com 子域名同样生效",
                  live_hidden["side"] == "none" and live_hidden["ai"] == "none",
                  live_hidden)
            ctx.close()

            ctx, pg = open_page(browser, "www.douyin.com", DOUYIN_HTML, DOUYIN,
                                path="/video/1044")
            mix_ui = pg.evaluate("""() => {
              const bar = document.getElementById('wb-dy-mix-toolbar');
              if (!bar) return null;
              const input = document.getElementById('wb-dy-mix-search');
              const top = document.getElementById('wb-dy-mix-top');
              const current = document.getElementById('wb-dy-mix-current');
              const header = document.querySelector('#dy-mix-root [data-e2e="cover-age-title-container"]');
              const list = document.getElementById('dy-mix-list');
              const br = bar.getBoundingClientRect();
              const hr = header ? header.getBoundingClientRect() : null;
              const lr = list ? list.getBoundingClientRect() : null;
              return {
                parentIsBody: bar.parentElement === document.body,
                placeholder: input && input.placeholder,
                topLabel: top && top.textContent.trim(),
                topIcon: !!(top && top.querySelector('svg')),
                currentLabel: current && current.textContent.trim(),
                currentIcon: !!(current && current.querySelector('svg')),
                belowHeader: !!(hr && br.top >= hr.bottom - 1),
                withinListWidth: !!(lr && br.left >= lr.left - 1 && br.right <= lr.right + 1),
                listPad: list ? (parseFloat(getComputedStyle(list).paddingTop) || 0) : 0,
                barHeight: br.height,
                visible: getComputedStyle(bar).display !== 'none',
                positioned: !!(list && list.scrollTop > 0),
                position: getComputedStyle(bar).position,
                items: document.querySelectorAll('#dy-mix-list .dy-mix-item').length,
                countHidden: document.getElementById('wb-dy-mix-count').hidden
              };
            }""")
            check("H8 抖音合集工具条：body 固定悬浮层贴在列表顶部并有留白，默认定位当前播放条目",
                  mix_ui is not None and mix_ui["parentIsBody"]
                  and mix_ui["placeholder"] == "搜索合集..."
                  and mix_ui["topLabel"] == "顶部" and mix_ui["topIcon"]
                  and mix_ui["currentLabel"] == "当前" and mix_ui["currentIcon"]
                  and mix_ui["belowHeader"] and mix_ui["withinListWidth"]
                  and mix_ui["listPad"] >= mix_ui["barHeight"] - 1
                  and mix_ui["visible"] and mix_ui["positioned"]
                  and mix_ui["position"] == "fixed"
                  and mix_ui["items"] == 6 and mix_ui["countHidden"],
                  mix_ui)

            pg.fill("#wb-dy-mix-search", "第44集")
            search_hit = pg.evaluate("""() => ({
              visible: Array.from(document.querySelectorAll('#dy-mix-list .dy-mix-item'))
                .filter(el => getComputedStyle(el).display !== 'none')
                .map(el => el.textContent.trim()),
              count: document.getElementById('wb-dy-mix-count').textContent,
              countHidden: document.getElementById('wb-dy-mix-count').hidden,
              clearHidden: document.getElementById('wb-dy-mix-clear').hidden
            })""")
            pg.fill("#wb-dy-mix-search", "不存在的剧集")
            search_miss = pg.evaluate("""() => ({
              visible: Array.from(document.querySelectorAll('#dy-mix-list .dy-mix-item'))
                .filter(el => getComputedStyle(el).display !== 'none').length,
              count: document.getElementById('wb-dy-mix-count').textContent
            })""")
            pg.click("#wb-dy-mix-clear")
            search_clear = pg.evaluate("""() => ({
              visible: Array.from(document.querySelectorAll('#dy-mix-list .dy-mix-item'))
                .filter(el => getComputedStyle(el).display !== 'none').length,
              hiddenAttrs: document.querySelectorAll('[data-wb-dy-mix-hidden]').length,
              countHidden: document.getElementById('wb-dy-mix-count').hidden,
              clearHidden: document.getElementById('wb-dy-mix-clear').hidden
            })""")
            check("H9 抖音合集搜索：关键词过滤条目并显示命中计数，无匹配提示，清空后恢复全部条目",
                  search_hit["visible"] == ["第44集 雍正王朝 大结局前篇"]
                  and search_hit["count"] == "1/6" and not search_hit["countHidden"]
                  and not search_hit["clearHidden"]
                  and search_miss["visible"] == 0 and search_miss["count"] == "无匹配"
                  and search_clear["visible"] == 6 and search_clear["hiddenAttrs"] == 0
                  and search_clear["countHidden"] and search_clear["clearHidden"],
                  [search_hit, search_miss, search_clear])

            before_top = pg.evaluate("""() => {
              const list = document.getElementById('dy-mix-list');
              list.scrollTop = 80;
              return { top: list.scrollTop, sh: list.scrollHeight, ch: list.clientHeight };
            }""")
            pg.click("#wb-dy-mix-top")
            after_top = pg.evaluate(
                "() => document.getElementById('dy-mix-list').scrollTop")
            check("H10 抖音合集回到顶部：点击按钮把合集滚动容器归零",
                  before_top["sh"] > before_top["ch"] and before_top["top"] > 0
                  and after_top == 0,
                  {"before": before_top, "after": after_top})

            pg.evaluate(
                "() => { document.getElementById('dy-mix-list').scrollTop = 0; }")
            pg.click("#wb-dy-mix-current")
            current_scroll = pg.evaluate(
                "() => document.getElementById('dy-mix-list').scrollTop")
            check("H10b 抖音合集定位当前播放：点击「当前」按钮把当前播放条目滚入可视区",
                  current_scroll > 0, {"scrollTop": current_scroll})
            ctx.close()

            cfg = copy.deepcopy(DEFAULT_CONFIG)
            cfg["modules"]["douyinWide"]["hideRightRelated"] = False
            cfg["modules"]["douyinWide"]["mixTools"] = False
            ctx, pg = open_page(browser, "www.douyin.com", DOUYIN_HTML, DOUYIN, cfg,
                                path="/video/1044")
            mix_off = pg.evaluate("""() => ({
              related: getComputedStyle(document.getElementById('dy-related-tab')).display,
              bar: !!document.getElementById('wb-dy-mix-toolbar'),
              hiddenAttrs: document.querySelectorAll('[data-wb-dy-mix-hidden]').length
            })""")
            check("H11 抖音关闭相关推荐隐藏与合集工具后：相关推荐标签与合集列表恢复原样",
                  mix_off["related"] != "none" and not mix_off["bar"]
                  and mix_off["hiddenAttrs"] == 0,
                  mix_off)
            ctx.close()

            ctx, pg = open_page(browser, "www.douyin.com", DOUYIN_NO_E2E_HTML, DOUYIN,
                                path="/video/1044")
            fallback = pg.evaluate("""() => {
              const bar = document.getElementById('wb-dy-mix-toolbar');
              const list = document.getElementById('dy-mix-list');
              if (!bar) return null;
              return {
                parentIsBody: bar.parentElement === document.body,
                sticky: getComputedStyle(bar).position,
                items: document.querySelectorAll('#dy-mix-list .dy-mix-item').length
              };
            }""")
            pg.fill("#wb-dy-mix-search", "第2集")
            fallback_hit = pg.evaluate("""() => ({
              visible: Array.from(document.querySelectorAll('#dy-mix-list .dy-mix-item'))
                .filter(el => getComputedStyle(el).display !== 'none')
                .map(el => el.textContent.trim()),
              count: document.getElementById('wb-dy-mix-count').textContent
            })""")
            pg.click("#wb-dy-mix-clear")
            fallback_top = pg.evaluate("""() => {
              const list = document.getElementById('dy-mix-list');
              list.scrollTop = 60;
              document.getElementById('wb-dy-mix-top').click();
              return list.scrollTop;
            }""")
            check("H12 抖音合集工具：没有 aweme-mix 标记的新版面板仍能识别列表、搜索与回到顶部",
                  fallback is not None and fallback["parentIsBody"]
                  and fallback["sticky"] == "fixed" and fallback["items"] == 6
                  and fallback_hit["visible"] == ["第2集 雍正王朝 九子夺嫡"]
                  and fallback_hit["count"] == "1/6" and fallback_top == 0,
                  [fallback, fallback_hit, fallback_top])
            ctx.close()

            ctx, pg = open_page(browser, "www.douyin.com", DOUYIN_NO_ANCHOR_HTML, DOUYIN,
                                path="/video/1044")
            no_anchor = pg.evaluate("""() => {
              const bar = document.getElementById('wb-dy-mix-toolbar');
              return {
                bar: !!bar,
                parentIsBody: !!bar && bar.parentElement === document.body,
                items: document.querySelectorAll('#dy-mix-list .dy-mix-item').length
              };
            }""")
            pg.fill("#wb-dy-mix-search", "第3集")
            no_anchor_hit = pg.evaluate("""() => ({
              visible: Array.from(document.querySelectorAll('#dy-mix-list .dy-mix-item'))
                .filter(el => getComputedStyle(el).display !== 'none')
                .map(el => el.textContent.trim()),
              count: document.getElementById('wb-dy-mix-count').textContent
            })""")
            check("H13 抖音合集工具：条目没有视频链接的新版列表按剧集文本与缩略图识别并过滤",
                  no_anchor["bar"] and no_anchor["parentIsBody"]
                  and no_anchor["items"] == 6
                  and no_anchor_hit["visible"] == ["第3集 雍正王朝 江南赈灾"]
                  and no_anchor_hit["count"] == "1/6",
                  [no_anchor, no_anchor_hit])
            ctx.close()

            ctx, pg = open_page(browser, "www.douyin.com", DOUYIN_HTML, DOUYIN,
                                path="/video/1044")
            pg.evaluate("""() => {
              window.__dySiteKeys = [];
              document.addEventListener('mousedown', function (e) {
                if (e.target && e.target.id === 'wb-dy-mix-search') e.preventDefault();
              }, true);
              document.addEventListener('keydown', function (e) {
                window.__dySiteKeys.push(e.key);
                e.preventDefault();
              });
            }""")
            pg.click("#wb-dy-mix-search")
            pg.keyboard.type("44")
            typing = pg.evaluate("""() => ({
              value: document.getElementById('wb-dy-mix-search').value,
              focused: document.activeElement === document.getElementById('wb-dy-mix-search'),
              siteKeys: window.__dySiteKeys,
              visible: Array.from(document.querySelectorAll('#dy-mix-list .dy-mix-item'))
                .filter(el => getComputedStyle(el).display !== 'none')
                .map(el => el.textContent.trim()),
              count: document.getElementById('wb-dy-mix-count').textContent
            })""")
            check("H14 抖音合集搜索：站点拦截鼠标 / 键盘事件时输入框仍可聚焦输入并过滤",
                  typing["value"] == "44" and typing["focused"]
                  and typing["siteKeys"] == []
                  and typing["visible"] == ["第44集 雍正王朝 大结局前篇"]
                  and typing["count"] == "1/6",
                  typing)
            ctx.close()

            ctx, pg = open_page(browser, "www.douyin.com", DOUYIN_MORE_HTML, DOUYIN,
                                path="/video/1017")
            pg.click("#wb-dy-mix-search")
            pg.keyboard.type("第10集")
            pg.wait_for_function(
                "() => document.querySelectorAll('#dy-mix-list .dy-mix-item').length === 10"
                " && document.getElementById('wb-dy-mix-count').textContent === '1/10'",
                timeout=5000,
            )
            loaded_all = pg.evaluate("""() => {
              const bar = document.getElementById('wb-dy-mix-toolbar');
              return {
                total: document.querySelectorAll('#dy-mix-list .dy-mix-item').length,
                visible: Array.from(document.querySelectorAll('#dy-mix-list .dy-mix-item'))
                  .filter(el => getComputedStyle(el).display !== 'none')
                  .map(el => el.textContent.trim()),
                count: document.getElementById('wb-dy-mix-count').textContent,
                loading: bar.getAttribute('data-wb-dy-mix-loading'),
                value: document.getElementById('wb-dy-mix-search').value
              };
            }""")
            check("H15 抖音合集搜索：自动分批加载完整合集后匹配未在首屏展示的剧集",
                  loaded_all["total"] == 10
                  and loaded_all["visible"] == ["第10集 测试合集 第10话"]
                  and loaded_all["count"] == "1/10"
                  and loaded_all["loading"] is None
                  and loaded_all["value"] == "第10集",
                  loaded_all)
            ctx.close()

            ctx, pg = open_page(browser, "www.douyin.com", DOUYIN_SCROLL_HTML, DOUYIN,
                                path="/video/1005")
            pg.click("#wb-dy-mix-search")
            pg.keyboard.type("50")
            pg.wait_for_function(
                "() => document.querySelectorAll('#dy-mix-list .dy-mix-item').length === 6"
                " && document.getElementById('wb-dy-mix-count').textContent === '无匹配'",
                timeout=6000,
            )
            meta_result = pg.evaluate("""() => {
              const bar = document.getElementById('wb-dy-mix-toolbar');
              return {
                total: document.querySelectorAll('#dy-mix-list .dy-mix-item').length,
                visible: Array.from(document.querySelectorAll('#dy-mix-list .dy-mix-item'))
                  .filter(el => getComputedStyle(el).display !== 'none').length,
                count: document.getElementById('wb-dy-mix-count').textContent,
                loading: bar.getAttribute('data-wb-dy-mix-loading')
              };
            }""")
            pg.click("#wb-dy-mix-clear")
            pg.keyboard.type("第6集")
            pg.wait_for_timeout(150)
            scroll_hit = pg.evaluate("""() => ({
              visible: Array.from(document.querySelectorAll('#dy-mix-list .dy-mix-item'))
                .filter(el => getComputedStyle(el).display !== 'none')
                .map(el => el.textContent.trim()),
              count: document.getElementById('wb-dy-mix-count').textContent
            })""")
            check("H16 抖音合集搜索：滚动到底自动加载后续剧集，且忽略时长 / 点赞数避免误匹配",
                  meta_result["total"] == 6 and meta_result["visible"] == 0
                  and meta_result["count"] == "无匹配" and meta_result["loading"] is None
                  and scroll_hit["visible"] == ["第6集 滚动加载测试05:502503"]
                  and scroll_hit["count"] == "1/6",
                  [meta_result, scroll_hit])
            ctx.close()

            ctx, pg = open_page(browser, "www.douyin.com", DOUYIN_SCROLL_HTML, DOUYIN,
                                path="/video/1005")
            pg.wait_for_function(
                "() => document.querySelectorAll('#dy-mix-list .dy-mix-item').length === 6",
                timeout=6000,
            )
            prefetch = pg.evaluate("""() => {
              const bar = document.getElementById('wb-dy-mix-toolbar');
              const list = document.getElementById('dy-mix-list');
              const input = document.getElementById('wb-dy-mix-search');
              return {
                total: document.querySelectorAll('#dy-mix-list .dy-mix-item').length,
                inputValue: input.value,
                focused: document.activeElement === input,
                loading: bar.getAttribute('data-wb-dy-mix-loading'),
                countHidden: document.getElementById('wb-dy-mix-count').hidden,
                scrollTop: list.scrollTop
              };
            }""")
            pg.click("#wb-dy-mix-search")
            pg.keyboard.type("第6集")
            pg.wait_for_timeout(80)
            prefetch_search = pg.evaluate("""() => ({
              visible: Array.from(document.querySelectorAll('#dy-mix-list .dy-mix-item'))
                .filter(el => getComputedStyle(el).display !== 'none')
                .map(el => el.textContent.trim()),
              count: document.getElementById('wb-dy-mix-count').textContent,
              loading: document.getElementById('wb-dy-mix-toolbar')
                .getAttribute('data-wb-dy-mix-loading')
            })""")
            check("H17 抖音合集后台静默预加载：进入合集自动加载完整列表且不显示加载状态、不改变滚动位置",
                  prefetch["total"] == 6 and prefetch["inputValue"] == ""
                  and not prefetch["focused"] and prefetch["loading"] is None
                  and prefetch["countHidden"] and prefetch["scrollTop"] == 0
                  and prefetch_search["visible"] == ["第6集 滚动加载测试05:502503"]
                  and prefetch_search["count"] == "1/6"
                  and prefetch_search["loading"] is None,
                  [prefetch, prefetch_search])
            ctx.close()

            ctx, pg = open_page(browser, "www.douyin.com", DOUYIN_LONG_HTML, DOUYIN,
                                path="/video/2001")
            pg.click("#wb-dy-mix-search")
            pg.keyboard.type("第21集")
            pg.wait_for_function(
                "() => document.querySelectorAll('#dy-mix-list .dy-mix-item').length === 21"
                " && document.getElementById('wb-dy-mix-count').textContent === '1/21'",
                timeout=10000,
            )
            long_result = pg.evaluate("""() => {
              const bar = document.getElementById('wb-dy-mix-toolbar');
              const list = document.getElementById('dy-mix-list');
              const input = document.getElementById('wb-dy-mix-search');
              return {
                items: list.children.length,
                visible: Array.from(list.querySelectorAll('.dy-mix-item'))
                  .filter(el => getComputedStyle(el).display !== 'none')
                  .map(el => el.textContent.trim()),
                count: document.getElementById('wb-dy-mix-count').textContent,
                loading: bar.getAttribute('data-wb-dy-mix-loading'),
                listLoading: list.getAttribute('data-wb-dy-mix-list-loading'),
                listVisibility: getComputedStyle(list).visibility,
                value: input.value,
                focused: document.activeElement === input,
                scrollTop: list.scrollTop,
                pageScroll: window.scrollY
              };
            }""")
            check("H19 抖音合集多批慢加载：按钮加载中隐藏且预加载未完成时搜索，仍静默加载完整 21 集并命中末集",
                  long_result["items"] == 21
                  and long_result["visible"] == ["第21集 长合集测试 第21话"]
                  and long_result["count"] == "1/21"
                  and long_result["loading"] is None
                  and long_result["listLoading"] is None
                  and long_result["listVisibility"] == "visible"
                  and long_result["value"] == "第21集"
                  and long_result["focused"]
                  and long_result["scrollTop"] == 0
                  and long_result["pageScroll"] == 0,
                  long_result)
            ctx.close()

            cfg_off = copy.deepcopy(DEFAULT_CONFIG)
            cfg_off["modules"]["douyinWide"]["prefetchMix"] = False
            ctx, pg = open_page(browser, "www.douyin.com", DOUYIN_MORE_HTML, DOUYIN,
                                cfg_off, path="/video/1017")
            pg.wait_for_timeout(700)
            no_prefetch = pg.evaluate("""() => ({
              items: document.querySelectorAll('#dy-mix-list .dy-mix-item').length,
              btn: !!document.getElementById('dy-load-more')
            })""")
            pg.click("#wb-dy-mix-search")
            pg.keyboard.type("第10集")
            pg.wait_for_function(
                "() => document.querySelectorAll('#dy-mix-list .dy-mix-item').length === 10"
                " && document.getElementById('wb-dy-mix-count').textContent === '1/10'",
                timeout=8000,
            )
            search_still_loads = pg.evaluate("""() => ({
              items: document.querySelectorAll('#dy-mix-list .dy-mix-item').length,
              count: document.getElementById('wb-dy-mix-count').textContent,
              loading: document.getElementById('wb-dy-mix-toolbar')
                .getAttribute('data-wb-dy-mix-loading')
            })""")
            check("H20 抖音合集关闭后台预加载：进入合集不自动拉取，输入搜索时仍按需加载完整合集",
                  no_prefetch["items"] == 3 and no_prefetch["btn"]
                  and search_still_loads["items"] == 10
                  and search_still_loads["count"] == "1/10"
                  and search_still_loads["loading"] is None,
                  [no_prefetch, search_still_loads])
            ctx.close()

            cfg_no_prefetch = copy.deepcopy(DEFAULT_CONFIG)
            cfg_no_prefetch["modules"]["douyinWide"]["prefetchMix"] = False
            ctx, pg = open_page(browser, "www.douyin.com", DOUYIN_SLOW_HTML, DOUYIN,
                                cfg_no_prefetch, path="/video/3001")
            pg.click("#wb-dy-mix-search")
            pg.keyboard.type("第15集")
            pg.wait_for_function(
                "() => document.querySelectorAll('#dy-mix-list .dy-mix-item').length === 15"
                " && document.getElementById('wb-dy-mix-count').textContent === '1/15'",
                timeout=15000,
            )
            slow_result = pg.evaluate("""() => {
              const diag = typeof window.__wbDyDiag === 'function' ? window.__wbDyDiag() : null;
              const bar = document.getElementById('wb-dy-mix-toolbar');
              const list = document.getElementById('dy-mix-list');
              const btn = document.getElementById('dy-load-more');
              return {
                items: list.children.length,
                visible: Array.from(list.querySelectorAll('.dy-mix-item'))
                  .filter(el => getComputedStyle(el).display !== 'none')
                  .map(el => el.textContent.trim()),
                count: document.getElementById('wb-dy-mix-count').textContent,
                loading: bar.getAttribute('data-wb-dy-mix-loading'),
                btnShown: !!btn && getComputedStyle(btn).display !== 'none',
                clicks: window.__mixClicks,
                totalHint: diag && diag.mix ? diag.mix.totalHint : null,
                scrollTop: list.scrollTop,
                pageScroll: window.scrollY
              };
            }""")
            check("H24 抖音合集慢速多批加载：每批延迟 650ms 且仅 15/16 集可加载时仍全量命中末集，并识别跨容器「更新至第16集」",
                  slow_result["items"] == 15
                  and slow_result["visible"] == ["第15集 慢速合集测试 第15话"]
                  and slow_result["count"] == "1/15"
                  and slow_result["loading"] is None
                  and not slow_result["btnShown"]
                  and slow_result["clicks"] <= 8
                  and slow_result["totalHint"] == 16
                  and slow_result["scrollTop"] == 0
                  and slow_result["pageScroll"] == 0,
                  slow_result)
            ctx.close()

            ctx, pg = open_page(browser, "www.douyin.com", DOUYIN_STUCK_HTML, DOUYIN,
                                cfg_no_prefetch, path="/video/4001")
            pg.click("#wb-dy-mix-search")
            pg.keyboard.type("99")
            pg.wait_for_function(
                "() => document.getElementById('wb-dy-mix-count').textContent === '无匹配'",
                timeout=9000,
            )
            stuck_result = pg.evaluate("""() => {
              const bar = document.getElementById('wb-dy-mix-toolbar');
              return {
                items: document.querySelectorAll('#dy-mix-list .dy-mix-item').length,
                visible: Array.from(document.querySelectorAll('#dy-mix-list .dy-mix-item'))
                  .filter(el => getComputedStyle(el).display !== 'none').length,
                count: document.getElementById('wb-dy-mix-count').textContent,
                loading: bar.getAttribute('data-wb-dy-mix-loading'),
                clicks: window.__mixClicks
              };
            }""")
            pg.evaluate(
                "() => { const d = document.createElement('div');"
                " d.textContent = 'mutation';"
                " document.getElementById('dy-mix-root').appendChild(d); }")
            pg.wait_for_timeout(700)
            stuck_after = pg.evaluate("""() => {
              const bar = document.getElementById('wb-dy-mix-toolbar');
              return {
                count: document.getElementById('wb-dy-mix-count').textContent,
                loading: bar.getAttribute('data-wb-dy-mix-loading'),
                clicks: window.__mixClicks
              };
            }""")
            miss_notice = pg.evaluate(
                "() => { const p = document.getElementById('wb-dy-mix-results');"
                " return p ? p.textContent : ''; }")
            check("H25 抖音合集加载按钮无响应：有限次重试后退出加载并显示无匹配，不再永久停在加载中",
                  stuck_result["items"] == 3
                  and stuck_result["visible"] == 0
                  and stuck_result["count"] == "无匹配"
                  and stuck_result["loading"] is None
                  and 2 <= stuck_result["clicks"] <= 4
                  and stuck_after["count"] == "无匹配"
                  and stuck_after["loading"] is None
                  and stuck_after["clicks"] == stuck_result["clicks"]
                  and "没有匹配的剧集" in miss_notice
                  and "合集接口不可用" in miss_notice,
                  [stuck_result, stuck_after, miss_notice])
            ctx.close()

            ctx, pg = open_page(browser, "www.douyin.com", DOUYIN_API_HTML, DOUYIN,
                                cfg_no_prefetch, path="/video/9001",
                                api_routes=douyin_api_routes)
            pg.click("#wb-dy-mix-search")
            pg.keyboard.type("刑部")
            pg.wait_for_function(
                "() => { const p = document.getElementById('wb-dy-mix-results');"
                " return p && getComputedStyle(p).display !== 'none'"
                " && p.querySelectorAll('.wb-dy-mix-result').length === 1; }",
                timeout=6000,
            )
            api_hit = pg.evaluate("""() => {
              const panel = document.getElementById('wb-dy-mix-results');
              const bar = document.getElementById('wb-dy-mix-toolbar');
              const row = panel.querySelector('.wb-dy-mix-result');
              const pr = panel.getBoundingClientRect();
              const br = bar.getBoundingClientRect();
              return {
                rows: Array.from(panel.querySelectorAll('.wb-dy-mix-result'))
                  .map(r => r.textContent.trim()),
                vid: row.getAttribute('data-wb-dy-mix-video'),
                count: document.getElementById('wb-dy-mix-count').textContent,
                loading: bar.getAttribute('data-wb-dy-mix-loading'),
                domItems: document.querySelectorAll('#dy-mix-list .dy-mix-item').length,
                clicks: window.__mixClicks,
                panelAligned: Math.abs(pr.left - br.left) <= 1
                  && Math.abs(pr.width - br.width) <= 1
                  && pr.top >= br.bottom - 3 && pr.top <= br.bottom + 1,
                panelVisible: getComputedStyle(panel).display !== 'none'
              };
            }""")
            pg.keyboard.press("Enter")
            pg.wait_for_timeout(120)
            enter_state = pg.evaluate(
                "() => { const r = document.querySelector('#wb-dy-mix-results .wb-dy-mix-result');"
                " return r ? r.getAttribute('data-wb-dy-mix-active') : null; }")
            pg.click("#wb-dy-mix-clear")
            pg.keyboard.type("50")
            pg.wait_for_function(
                "() => { const p = document.getElementById('wb-dy-mix-results');"
                " const rows = p ? Array.from(p.querySelectorAll('.wb-dy-mix-result')) : [];"
                " return rows.length === 1 && rows[0].textContent.indexOf('第50集') >= 0"
                " && document.getElementById('wb-dy-mix-count').textContent === '1/60'; }",
                timeout=4000,
            )
            hit50 = pg.evaluate(
                "() => document.querySelector('#wb-dy-mix-results .wb-dy-mix-result')"
                ".textContent.trim()")
            pg.click("#wb-dy-mix-top")
            pg.wait_for_timeout(150)
            after_top = pg.evaluate("""() => {
              const panel = document.getElementById('wb-dy-mix-results');
              return {
                value: document.getElementById('wb-dy-mix-search').value,
                panelHidden: !panel || getComputedStyle(panel).display === 'none',
                hiddenItems: document.querySelectorAll('#dy-mix-list [data-wb-dy-mix-hidden]').length,
                countHidden: document.getElementById('wb-dy-mix-count').hidden
              };
            }""")
            pg.click("#wb-dy-mix-search")
            pg.keyboard.type("不存在zzz")
            pg.wait_for_function(
                "() => document.getElementById('wb-dy-mix-count').textContent === '无匹配'",
                timeout=4000,
            )
            api_miss = pg.evaluate("""() => ({
              empty: (document.querySelector('#wb-dy-mix-results .wb-dy-mix-results-empty')
                || {}).textContent || '',
              rows: document.querySelectorAll('#wb-dy-mix-results .wb-dy-mix-result').length,
              count: document.getElementById('wb-dy-mix-count').textContent,
              loading: document.getElementById('wb-dy-mix-toolbar')
                .getAttribute('data-wb-dy-mix-loading')
            })""")
            pg.click("#wb-dy-mix-clear")
            pg.wait_for_timeout(150)
            api_clear = pg.evaluate("""() => {
              const panel = document.getElementById('wb-dy-mix-results');
              return {
                panelHidden: !panel || getComputedStyle(panel).display === 'none',
                hiddenItems: document.querySelectorAll('#dy-mix-list [data-wb-dy-mix-hidden]').length,
                countHidden: document.getElementById('wb-dy-mix-count').hidden,
                clicks: window.__mixClicks
              };
            }""")
            check("H26 抖音合集接口全量搜索：DOM 仅 3 集且加载按钮无效时仍检索 60 集、Enter 高亮、顶部/清空恢复列表",
                  len(api_hit["rows"]) == 1
                  and "第33集" in api_hit["rows"][0]
                  and "胤祥大闹刑部" in api_hit["rows"][0]
                  and api_hit["vid"] == "8800033"
                  and api_hit["count"] == "1/60"
                  and api_hit["loading"] is None
                  and api_hit["domItems"] == 3
                  and api_hit["clicks"] == 0
                  and api_hit["panelAligned"] and api_hit["panelVisible"]
                  and enter_state == "1"
                  and "第50集" in hit50 and "王掞" in hit50
                  and after_top["value"] == "" and after_top["panelHidden"]
                  and after_top["hiddenItems"] == 0 and after_top["countHidden"]
                  and api_miss["empty"] == "没有匹配的剧集" and api_miss["rows"] == 0
                  and api_miss["count"] == "无匹配" and api_miss["loading"] is None
                  and api_clear["panelHidden"] and api_clear["hiddenItems"] == 0
                  and api_clear["countHidden"] and api_clear["clicks"] == 0,
                  [api_hit, enter_state, hit50, after_top, api_miss, api_clear])
            ctx.close()

            ctx, pg = open_page(browser, "www.douyin.com", DOUYIN_API_HTML, DOUYIN,
                                cfg_no_prefetch, path="/video/9001",
                                api_routes=douyin_api_routes)
            pg.click("#wb-dy-mix-search")
            pg.keyboard.type("刑部")
            pg.wait_for_function(
                "() => { const p = document.getElementById('wb-dy-mix-results');"
                " return p && getComputedStyle(p).display !== 'none'"
                " && p.querySelectorAll('.wb-dy-mix-result').length === 1; }",
                timeout=6000,
            )
            pg.evaluate(
                "() => { window.__wbH27Alive = 1; window.__wbH27Pop = 0;"
                " window.addEventListener('popstate', () => { window.__wbH27Pop++; }); }"
            )
            pg.click("#wb-dy-mix-results .wb-dy-mix-result")
            pg.wait_for_url("**/video/8800033", timeout=6000)
            h27 = pg.evaluate(
                "() => ({ alive: window.__wbH27Alive, pop: window.__wbH27Pop,"
                " url: location.pathname })"
            )
            check("H27 抖音合集接口搜索结果点击：未在 DOM 中的剧集走 SPA 原地切换到 /video/<id>（不刷新页面）",
                  "/video/8800033" in pg.url
                  and h27["alive"] == 1
                  and h27["pop"] == 1
                  and h27["url"] == "/video/8800033",
                  h27)
            ctx.close()

            ctx, pg = open_page(browser, "www.douyin.com", DOUYIN_MODAL_HTML, DOUYIN,
                                cfg_no_prefetch,
                                path="/user/self?modal_id=7700010&showTab=favorite_collection",
                                api_routes=douyin_modal_api_routes)
            pg.click("#wb-dy-mix-search")
            pg.keyboard.type("第10集")
            pg.wait_for_function(
                "() => { const p = document.getElementById('wb-dy-mix-results');"
                " return p && getComputedStyle(p).display !== 'none'"
                " && p.querySelectorAll('.wb-dy-mix-result').length === 1; }",
                timeout=6000,
            )
            pg.evaluate("() => { window.__wbH27bAlive = 1; }")
            pg.click("#wb-dy-mix-results .wb-dy-mix-result")
            pg.wait_for_timeout(300)
            h27b = pg.evaluate("""() => ({
              clicks: window.__mixLinkClicks,
              alive: window.__wbH27bAlive,
              path: location.pathname,
              search: location.search,
              value: document.getElementById('wb-dy-mix-search').value,
              panelHidden: getComputedStyle(document.getElementById('wb-dy-mix-results')).display === 'none',
              hiddenItems: document.querySelectorAll('[data-wb-dy-mix-hidden]').length,
              countHidden: document.getElementById('wb-dy-mix-count').hidden
            })""")
            check("H27b 抖音视频弹层合集无 aweme-mix 标记：点击结果走原生剧集链接，保持弹层并清空搜索恢复原生列表",
                  h27b["clicks"] == ["/video/7700010"]
                  and h27b["alive"] == 1
                  and h27b["path"] == "/user/self"
                  and "modal_id=7700010" in h27b["search"]
                  and h27b["value"] == ""
                  and h27b["panelHidden"]
                  and h27b["hiddenItems"] == 0
                  and h27b["countHidden"],
                  h27b)
            ctx.close()

            ctx, pg = open_page(browser, "www.douyin.com", DOUYIN_MODAL_VIRTUAL_HTML, DOUYIN,
                                cfg_no_prefetch,
                                path="/user/self?modal_id=7700020&showTab=favorite_collection",
                                api_routes=douyin_modal_api_routes)
            pg.click("#wb-dy-mix-search")
            pg.keyboard.type("第56集")
            pg.wait_for_function(
                "() => { const p = document.getElementById('wb-dy-mix-results');"
                " return p && getComputedStyle(p).display !== 'none'"
                " && p.querySelectorAll('.wb-dy-mix-result').length === 1; }",
                timeout=6000,
            )
            pg.evaluate("() => { window.__wbH27cAlive = 1; }")
            pg.click("#wb-dy-mix-results .wb-dy-mix-result")
            try:
                pg.wait_for_function(
                    "() => window.__mixLinkClicks && window.__mixLinkClicks.length === 1",
                    timeout=5000,
                )
            except Exception:
                pass
            pg.wait_for_timeout(200)
            h27c = pg.evaluate("""() => ({
              clicks: window.__mixLinkClicks,
              alive: window.__wbH27cAlive,
              path: location.pathname,
              scrollTop: document.getElementById('dy-mix-list').scrollTop,
              value: document.getElementById('wb-dy-mix-search').value,
              panelHidden: getComputedStyle(document.getElementById('wb-dy-mix-results')).display === 'none',
              hiddenItems: document.querySelectorAll('[data-wb-dy-mix-hidden]').length
            })""")
            check("H27c 抖音视频弹层虚拟合集：滚动渲染目标剧集后点击原生链接，不退出弹层并恢复原生列表",
                  h27c["clicks"] == ["/video/7700056"]
                  and h27c["alive"] == 1
                  and h27c["path"] == "/user/self"
                  and h27c["value"] == ""
                  and h27c["panelHidden"]
                  and h27c["hiddenItems"] == 0,
                  h27c)
            ctx.close()

            ctx, pg = open_page(browser, "www.douyin.com", DOUYIN_MODAL_SHIFT_HTML, DOUYIN,
                                copy.deepcopy(DEFAULT_CONFIG),
                                path="/user/self?modal_id=7700040&showTab=favorite_collection",
                                api_routes=douyin_modal_api_routes)
            pg.wait_for_timeout(500)
            pg.click("#wb-dy-mix-search")
            pg.keyboard.type("第56集")
            pg.wait_for_function(
                "() => { const p = document.getElementById('wb-dy-mix-results');"
                " return p && getComputedStyle(p).display !== 'none'"
                " && p.querySelectorAll('.wb-dy-mix-result').length === 1; }",
                timeout=6000,
            )
            pg.wait_for_timeout(900)
            h27d = pg.evaluate("""() => {
              const input = document.getElementById('wb-dy-mix-search');
              const panel = document.getElementById('wb-dy-mix-results');
              const row = panel ? panel.querySelector('.wb-dy-mix-result') : null;
              const first = document.querySelector('#dy-mix-list .dy-mix-item');
              return {
                value: input ? input.value : null,
                panelVisible: !!(panel && getComputedStyle(panel).display !== 'none'),
                vid: row ? row.getAttribute('data-wb-dy-mix-video') : null,
                count: document.getElementById('wb-dy-mix-count').textContent,
                firstItem: first ? first.textContent.trim() : null,
                path: location.pathname,
                modalId: new URLSearchParams(location.search).get('modal_id')
              };
            }""")
            check("H27d 抖音合集弹层虚拟列表首条变化（滚动顶回第1集）时，搜索输入不被误清空",
                  h27d["value"] == "第56集"
                  and h27d["panelVisible"]
                  and h27d["vid"] == "7700056"
                  and h27d["count"] == "1/60"
                  and "第1集" in (h27d["firstItem"] or "")
                  and h27d["path"] == "/user/self"
                  and h27d["modalId"] == "7700040",
                  h27d)
            ctx.close()

            ctx, pg = open_page(browser, "www.douyin.com", DOUYIN_MODAL_BATCH_HTML, DOUYIN,
                                cfg_no_prefetch,
                                path="/user/self?modal_id=7700040&showTab=favorite_collection",
                                api_routes=douyin_modal_api_routes)
            pg.wait_for_timeout(500)
            pg.click("#wb-dy-mix-search")
            pg.keyboard.type("第12集")
            pg.wait_for_function(
                "() => { const p = document.getElementById('wb-dy-mix-results');"
                " return p && getComputedStyle(p).display !== 'none'"
                " && p.querySelectorAll('.wb-dy-mix-result').length === 1; }",
                timeout=6000,
            )
            pg.evaluate("() => { window.__wbH27eAlive = 1; }")
            pg.click("#wb-dy-mix-results .wb-dy-mix-result")
            try:
                pg.wait_for_function(
                    "() => window.__mixLinkClicks && window.__mixLinkClicks.length === 1",
                    timeout=8000,
                )
            except Exception:
                pass
            h27e = pg.evaluate("""() => ({
              clicks: window.__mixLinkClicks,
              alive: window.__wbH27eAlive,
              path: location.pathname,
              modalId: new URLSearchParams(location.search).get('modal_id'),
              items: document.querySelectorAll('.related-list-item-in-small-card').length,
              value: document.getElementById('wb-dy-mix-search').value,
              panelHidden: getComputedStyle(document.getElementById('wb-dy-mix-results')).display === 'none',
              hiddenItems: document.querySelectorAll('[data-wb-dy-mix-hidden]').length,
              url: location.href.slice(0, 90)
            })""")
            check("H27e 抖音视频弹层无链接 <li> 合集：分批加载并点击条目，弹层内切换后清空搜索恢复原生列表",
                  h27e["clicks"] == ["7700012"]
                  and h27e["alive"] == 1
                  and h27e["path"] == "/user/self"
                  and h27e["modalId"] == "7700012"
                  and h27e["items"] >= 48
                  and h27e["value"] == ""
                  and h27e["panelHidden"]
                  and h27e["hiddenItems"] == 0,
                  h27e)
            ctx.close()

            ctx, pg = open_page(browser, "www.douyin.com", DOUYIN_MODAL_BATCH_HTML, DOUYIN,
                                cfg_no_prefetch,
                                path="/user/self?modal_id=7700040&showTab=favorite_collection",
                                api_routes=douyin_modal_api_routes)
            pg.wait_for_timeout(2000)
            pads = [pg.evaluate(
                "() => parseInt(getComputedStyle(document.getElementById('dy-mix-list')).marginTop, 10) || 0"
            )]
            for top in (140, 280):
                pg.evaluate(
                    "(top) => { const s = document.getElementById('dy-mix-scroll');"
                    " s.scrollTop = top; s.dispatchEvent(new Event('scroll', { bubbles: true }));"
                    " window.dispatchEvent(new Event('scroll')); }",
                    top,
                )
                pg.wait_for_timeout(700)
                pads.append(pg.evaluate(
                    "() => parseInt(getComputedStyle(document.getElementById('dy-mix-list')).marginTop, 10) || 0"
                ))
            check("H27f 抖音视频弹层合集在独立滚动容器内滚动时，工具条顶部留白保持恒定不随 scrollTop 叠加",
                  pads[0] > 0 and pads[0] <= 120
                  and pads[1] == pads[0]
                  and pads[2] == pads[0],
                  pads)
            ctx.close()

            ctx, pg = open_page(browser, "www.douyin.com", DOUYIN_API_HTML, DOUYIN,
                                cfg_no_prefetch, path="/video/9001",
                                api_routes=douyin_mix_api_routes)
            pg.click("#wb-dy-mix-search")
            pg.keyboard.type("刑部")
            pg.wait_for_function(
                "() => { const p = document.getElementById('wb-dy-mix-results');"
                " return p && getComputedStyle(p).display !== 'none'"
                " && p.querySelectorAll('.wb-dy-mix-result').length === 1; }",
                timeout=6000,
            )
            mix_fallback = pg.evaluate("""() => {
              const d = typeof window.__wbDyDiag === 'function' ? window.__wbDyDiag() : null;
              const row = document.querySelector('#wb-dy-mix-results .wb-dy-mix-result');
              return {
                text: row ? row.textContent.trim() : '',
                count: document.getElementById('wb-dy-mix-count').textContent,
                apiTotal: d && d.api ? d.api.total : null,
                apiStatus: d && d.api ? d.api.status : null,
                apiBridge: d && d.api ? d.api.bridge : null,
                bridgeScript: !!document.getElementById('wb-dy-mix-bridge'),
                diagMenu: !!(window.__gmMenu && window.__gmMenu['📋 输出抖音合集诊断快照（复制到剪贴板）'])
              };
            }""")
            check("H28 抖音合集 /series/aweme 返回空时自动回退 /mix/aweme 拉全 60 集并可搜索",
                  "第33集" in mix_fallback["text"]
                  and mix_fallback["count"] == "1/60"
                  and mix_fallback["apiTotal"] == 60
                  and mix_fallback["apiStatus"] == "ready"
                  and mix_fallback["apiBridge"] == "page"
                  and mix_fallback["bridgeScript"]
                  and mix_fallback["diagMenu"],
                  mix_fallback)
            pg.evaluate("window.__gmMenu['📋 输出抖音合集诊断快照（复制到剪贴板）']()")
            pg.wait_for_timeout(120)
            diag_overlay = pg.evaluate("""() => {
              const box = document.getElementById('wb-dy-diag-overlay');
              const ta = box ? box.querySelector('textarea') : null;
              return {
                has: !!box,
                len: ta ? ta.value.length : 0,
                hasApi: ta ? ta.value.indexOf('"api"') >= 0 : false
              };
            }""")
            check("H29 诊断快照页面内展示：菜单命令弹出可复制文本框，包含 api 诊断字段",
                  diag_overlay["has"] and diag_overlay["len"] > 200
                  and diag_overlay["hasApi"],
                  diag_overlay)
            ctx.close()

            ctx, pg = open_page(browser, "www.douyin.com", DOUYIN_MODAL_HTML, DOUYIN,
                                copy.deepcopy(DEFAULT_CONFIG),
                                path="/user/self?modal_id=7700010&showSubTab=compilation"
                                     "&showTab=favorite_collection",
                                api_routes=douyin_api_routes)
            pg.click("#wb-dy-mix-search")
            pg.keyboard.type("56")
            pg.wait_for_function(
                "() => { const p = document.getElementById('wb-dy-mix-results');"
                " return p && getComputedStyle(p).display !== 'none'"
                " && p.querySelectorAll('.wb-dy-mix-result').length === 1; }",
                timeout=6000,
            )
            modal_result = pg.evaluate("""() => {
              const d = typeof window.__wbDyDiag === 'function' ? window.__wbDyDiag() : null;
              const row = document.querySelector('#wb-dy-mix-results .wb-dy-mix-result');
              const panel = document.getElementById('wb-dy-mix-results');
              const bar = document.getElementById('wb-dy-mix-toolbar');
              const head = document.querySelector('.dy-modal-head');
              const listEl = document.getElementById('dy-mix-list');
              const pr = panel ? panel.getBoundingClientRect() : null;
              const br = bar ? bar.getBoundingClientRect() : null;
              const hr = head ? head.getBoundingClientRect() : null;
              return {
                text: row ? row.textContent.trim() : '',
                vid: row ? row.getAttribute('data-wb-dy-mix-video') : null,
                count: document.getElementById('wb-dy-mix-count').textContent,
                diagKey: d && d.mix ? d.mix.key : null,
                mountTag: d && d.mix && d.mix.mount ? d.mix.mount.tag : null,
                domItems: d && d.mix ? d.mix.items : null,
                roots: d ? d.roots.total : null,
                hasButton: d && d.mix ? d.mix.hasLoadMore : null,
                apiStatus: d && d.api ? d.api.status : null,
                apiTotal: d && d.api ? d.api.total : null,
                apiBridge: d && d.api ? d.api.bridge : null,
                loaderMode: d && d.loader ? d.loader.mode : null,
                panelAligned: !!(pr && br && Math.abs(pr.top - br.bottom) <= 2
                  && Math.abs(pr.left - br.left) <= 1
                  && Math.abs(pr.width - br.width) <= 1),
                panelHeight: pr ? Math.round(pr.height) : 0,
                toolbarFlush: !!(hr && br && br.top >= hr.bottom - 1
                  && br.top - hr.bottom <= 12),
                listPadStyle: listEl ? listEl.style.paddingTop : null,
                listMarginStyle: listEl ? listEl.style.marginTop : null,
                listOffsetTop: listEl
                  ? Math.max(
                      parseFloat(getComputedStyle(listEl).paddingTop) || 0,
                      parseFloat(getComputedStyle(listEl).marginTop) || 0
                    )
                  : 0,
                listScrollTop: listEl ? listEl.scrollTop : -1
              };
            }""")
            check("H30 抖音合集弹层虚拟列表兜底：无文本空 UL（24 条链接、无按钮、无 aweme-mix）时用 cur: 弹层键读取接口目录并命中第 56 集",
                  "第56集" in modal_result["text"]
                  and modal_result["vid"] == "8800056"
                  and modal_result["count"] == "1/60"
                  and modal_result["mountTag"] == "UL"
                  and modal_result["domItems"] == 24
                  and modal_result["roots"] == 0
                  and modal_result["hasButton"] is False
                  and (modal_result["diagKey"] or "").startswith("cur:7700010")
                  and modal_result["apiStatus"] == "ready"
                  and modal_result["apiTotal"] == 60
                  and modal_result["apiBridge"] == "page"
                  and modal_result["loaderMode"] is None
                  and modal_result["panelAligned"]
                  and modal_result["panelHeight"] >= 80
                  and modal_result["toolbarFlush"]
                  and modal_result["listOffsetTop"] >= 48
                  and modal_result["listPadStyle"] == ""
                  and modal_result["listMarginStyle"] != "",
                  modal_result)
            ctx.close()

            ctx, pg = open_page(browser, "www.douyin.com", DOUYIN_MODAL_HTML, DOUYIN,
                                cfg_no_prefetch, path="/video/9001",
                                api_routes=douyin_api_routes)
            pg.wait_for_timeout(400)
            pad_before = pg.evaluate("""() => {
              const outer = document.getElementById('dy-mix-list');
              return {
                hasPad: outer.getAttribute('data-wb-dy-mix-pad') !== null,
                mode: outer.getAttribute('data-wb-dy-mix-pad-prop'),
                offset: outer.style.marginTop || outer.style.paddingTop
              };
            }""")
            pg.evaluate("""() => {
              const outer = document.getElementById('dy-mix-list');
              const inner = document.createElement('ul');
              inner.id = 'dy-mix-inner';
              while (outer.firstElementChild) inner.appendChild(outer.firstElementChild);
              outer.appendChild(inner);
            }""")
            pg.wait_for_timeout(900)
            pad_after = pg.evaluate("""() => {
              const outer = document.getElementById('dy-mix-list');
              const inner = document.getElementById('dy-mix-inner');
              return {
                outerHasPad: outer.getAttribute('data-wb-dy-mix-pad') !== null,
                outerOffset: outer.style.marginTop + outer.style.paddingTop,
                innerHasPad: inner.getAttribute('data-wb-dy-mix-pad') !== null,
                innerMode: inner.getAttribute('data-wb-dy-mix-pad-prop')
              };
            }""")
            check("H31 抖音合集宿主切换：列表从外层容器换到内层列表后，旧容器顶部留白被还原，仅新宿主保留留白",
                  pad_before["hasPad"] and pad_before["mode"] == "margin"
                  and pad_before["offset"] != ""
                  and not pad_after["outerHasPad"] and pad_after["outerOffset"] == ""
                  and pad_after["innerHasPad"] and pad_after["innerMode"] == "margin",
                  [pad_before, pad_after])
            ctx.close()

            ctx, pg = open_page(browser, "www.douyin.com", DOUYIN_DETAIL_LOADMORE_HTML, DOUYIN,
                                cfg_no_prefetch, path="/video/8800001",
                                api_routes=douyin_api_routes)
            pg.wait_for_timeout(300)
            pg.evaluate("() => { window.__wbH32Alive = 1; }")
            pg.click("#wb-dy-mix-search")
            pg.keyboard.type("第50集")
            pg.wait_for_function(
                "() => { const p = document.getElementById('wb-dy-mix-results');"
                " return p && getComputedStyle(p).display !== 'none'"
                " && p.querySelectorAll('.wb-dy-mix-result').length === 1; }",
                timeout=6000,
            )
            pg.click("#wb-dy-mix-results .wb-dy-mix-result")
            pg.wait_for_function(
                "() => location.pathname === '/video/8800050'"
                " && document.getElementById('wb-dy-mix-search').value === ''",
                timeout=10000,
            )
            h32 = pg.evaluate("""() => ({
              alive: window.__wbH32Alive,
              path: location.pathname,
              nativeSwitch: window.__nativeSwitch,
              linkClicks: window.__mixLinkClicks,
              mixClicks: window.__mixClicks,
              value: document.getElementById('wb-dy-mix-search').value,
              panelHidden: getComputedStyle(document.getElementById('wb-dy-mix-results')).display === 'none',
              hiddenItems: document.querySelectorAll('[data-wb-dy-mix-hidden]').length,
              player: !!document.querySelector('[data-e2e="player-container"]')
            })""")
            check("H32 抖音合集搜索结果点击未加载剧集：自动点击「加载更多」分批加载后走原生剧集链接原地切换，不刷新页面",
                  h32["alive"] == 1 and h32["path"] == "/video/8800050"
                  and h32["nativeSwitch"] == 1
                  and h32["linkClicks"] == ["/video/8800050"]
                  and h32["mixClicks"] >= 1
                  and h32["value"] == "" and h32["panelHidden"]
                  and h32["hiddenItems"] == 0 and h32["player"],
                  h32)
            ctx.close()

            ctx, pg = open_page(browser, "www.douyin.com", DOUYIN_MODAL_DEAD_HTML, DOUYIN,
                                cfg_no_prefetch,
                                path="/user/self?modal_id=7700010&showTab=favorite_collection",
                                api_routes=douyin_modal_api_routes)
            pg.wait_for_timeout(300)
            pg.evaluate("() => { window.__wbH33Alive = 1; }")
            pg.click("#wb-dy-mix-search")
            pg.keyboard.type("第50集")
            pg.wait_for_function(
                "() => { const p = document.getElementById('wb-dy-mix-results');"
                " return p && getComputedStyle(p).display !== 'none'"
                " && p.querySelectorAll('.wb-dy-mix-result').length === 1; }",
                timeout=6000,
            )
            pg.click("#wb-dy-mix-results .wb-dy-mix-result")
            pg.wait_for_function(
                "() => new URLSearchParams(location.search).get('modal_id') === '7700050'"
                " && document.getElementById('wb-dy-mix-search').value === ''",
                timeout=10000,
            )
            h33 = pg.evaluate("""() => ({
              alive: window.__wbH33Alive,
              path: location.pathname,
              modal: new URLSearchParams(location.search).get('modal_id'),
              showTab: new URLSearchParams(location.search).get('showTab'),
              pop: window.__popstate,
              linkClicks: window.__mixLinkClicks,
              mixClicks: window.__mixClicks,
              value: document.getElementById('wb-dy-mix-search').value,
              panelHidden: getComputedStyle(document.getElementById('wb-dy-mix-results')).display === 'none'
            })""")
            check("H33 抖音弹层合集无法定位条目时回退：原地更新 modal_id 并派发 popstate，不跳转到独立 /video 页面",
                  h33["alive"] == 1 and h33["path"] == "/user/self"
                  and h33["modal"] == "7700050"
                  and h33["showTab"] == "favorite_collection"
                  and h33["pop"] >= 1
                  and h33["linkClicks"] == []
                  and h33["mixClicks"] >= 1
                  and h33["value"] == "" and h33["panelHidden"],
                  h33)
            ctx.close()

            retry_calls = {"n": 0}

            def flaky_douyin_api_routes(url):
                parsed = urlparse(url)
                if "/aweme/detail/" in parsed.path:
                    retry_calls["n"] += 1
                    if retry_calls["n"] == 1:
                        return None
                return douyin_api_routes(url)

            ctx, pg = open_page(browser, "www.douyin.com", DOUYIN_API_HTML, DOUYIN,
                                cfg_no_prefetch, path="/video/9001",
                                api_routes=flaky_douyin_api_routes)
            pg.click("#wb-dy-mix-search")
            pg.keyboard.type("刑部")
            pg.wait_for_function(
                "() => { const p = document.getElementById('wb-dy-mix-results');"
                " return p && getComputedStyle(p).display !== 'none'"
                " && p.querySelectorAll('.wb-dy-mix-result').length === 1; }",
                timeout=8000,
            )
            h34 = pg.evaluate("""() => {
              const d = typeof window.__wbDyDiag === 'function' ? window.__wbDyDiag() : null;
              const row = document.querySelector('#wb-dy-mix-results .wb-dy-mix-result');
              return {
                text: row ? row.textContent.trim() : '',
                count: document.getElementById('wb-dy-mix-count').textContent,
                apiStatus: d && d.api ? d.api.status : null
              };
            }""")
            check("H34 抖音合集接口瞬态失败：单次请求异常自动重试后恢复，搜索仍正常命中",
                  "第33集" in h34["text"] and "胤祥大闹刑部" in h34["text"]
                  and h34["count"] == "1/60"
                  and h34["apiStatus"] == "ready"
                  and retry_calls["n"] >= 2,
                  [h34, retry_calls])
            ctx.close()

            ctx, pg = open_page(browser, "www.douyin.com", DOUYIN_HTML, DOUYIN,
                                path="/video/1044")
            ime_state = pg.evaluate("""() => {
              const input = document.getElementById('wb-dy-mix-search');
              input.focus();
              input.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }));
              input.value = '44';
              input.dispatchEvent(new InputEvent('input', { bubbles: true, isComposing: true }));
              return null;
            }""")
            ime_mid = pg.evaluate("""() => ({
              visible: Array.from(document.querySelectorAll('#dy-mix-list .dy-mix-item'))
                .filter(el => getComputedStyle(el).display !== 'none').length,
              countHidden: document.getElementById('wb-dy-mix-count').hidden
            })""")
            pg.evaluate("""() => {
              const input = document.getElementById('wb-dy-mix-search');
              input.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true, data: '44' }));
            }""")
            ime_done = pg.evaluate("""() => ({
              visible: Array.from(document.querySelectorAll('#dy-mix-list .dy-mix-item'))
                .filter(el => getComputedStyle(el).display !== 'none')
                .map(el => el.textContent.trim()),
              count: document.getElementById('wb-dy-mix-count').textContent
            })""")
            check("H21 抖音合集输入法组合输入：拼音过程中不触发过滤，compositionend 后再应用关键词",
                  ime_mid["visible"] == 6 and ime_mid["countHidden"]
                  and ime_done["visible"] == ["第44集 雍正王朝 大结局前篇"]
                  and ime_done["count"] == "1/6",
                  [ime_mid, ime_done])
            pg.fill("#wb-dy-mix-search", "第四十四集")
            pg.wait_for_timeout(80)
            cn_hit = pg.evaluate("""() => ({
              visible: Array.from(document.querySelectorAll('#dy-mix-list .dy-mix-item'))
                .filter(el => getComputedStyle(el).display !== 'none')
                .map(el => el.textContent.trim()),
              count: document.getElementById('wb-dy-mix-count').textContent
            })""")
            pg.fill("#wb-dy-mix-search", "４４")
            pg.wait_for_timeout(80)
            fullwidth_hit = pg.evaluate("""() => ({
              visible: Array.from(document.querySelectorAll('#dy-mix-list .dy-mix-item'))
                .filter(el => getComputedStyle(el).display !== 'none')
                .map(el => el.textContent.trim()),
              count: document.getElementById('wb-dy-mix-count').textContent
            })""")
            check("H22 抖音合集搜索归一：支持中文数字「第四十四集」与全角数字「４４」匹配第44集",
                  cn_hit["visible"] == ["第44集 雍正王朝 大结局前篇"]
                  and cn_hit["count"] == "1/6"
                  and fullwidth_hit["visible"] == ["第44集 雍正王朝 大结局前篇"]
                  and fullwidth_hit["count"] == "1/6",
                  [cn_hit, fullwidth_hit])
            ctx.close()

            ctx, pg = open_page(browser, "www.douyin.com", DOUYIN_HTML, DOUYIN,
                                path="/video/1044")
            pg.evaluate("""() => {
              const fsRoot = document.createElement('div');
              fsRoot.id = 'dy-fs-root';
              fsRoot.style.cssText = 'position:fixed;inset:0;background:#000';
              document.body.appendChild(fsRoot);
              window.__fsEl = fsRoot;
              Object.defineProperty(document, 'fullscreenElement', {
                configurable: true,
                get: () => window.__fsEl || null
              });
              document.dispatchEvent(new Event('fullscreenchange'));
            }""")
            fs_container = pg.evaluate("""() => {
              const bar = document.getElementById('wb-dy-mix-toolbar');
              return { parent: bar && bar.parentElement && bar.parentElement.id,
                display: bar && getComputedStyle(bar).display };
            }""")
            pg.evaluate("""() => {
              window.__fsEl = document.createElement('video');
              document.dispatchEvent(new Event('fullscreenchange'));
            }""")
            fs_video = pg.evaluate(
                "() => getComputedStyle(document.getElementById('wb-dy-mix-toolbar')).display")
            pg.evaluate("""() => {
              window.__fsEl = null;
              document.dispatchEvent(new Event('fullscreenchange'));
            }""")
            fs_exit = pg.evaluate("""() => {
              const bar = document.getElementById('wb-dy-mix-toolbar');
              return { parent: bar && bar.parentElement && bar.parentElement.tagName,
                display: bar && getComputedStyle(bar).display };
            }""")
            check("H23 抖音合集全屏兼容：容器全屏时工具条挂到全屏元素内，视频全屏时隐藏，退出后恢复 body 显示",
                  fs_container["parent"] == "dy-fs-root"
                  and fs_container["display"] == "flex"
                  and fs_video == "none"
                  and fs_exit["parent"] == "BODY"
                  and fs_exit["display"] == "flex",
                  [fs_container, fs_video, fs_exit])
            ctx.close()

            ctx, pg = open_page(browser, "www.douyin.com", DOUYIN_H3_HTML, DOUYIN,
                                path="/video/1044")
            h3_place = pg.evaluate("""() => {
              const bar = document.getElementById('wb-dy-mix-toolbar');
              const list = document.getElementById('dy-mix-list');
              const root = document.getElementById('dy-mix-root');
              const header = root && root.querySelector('[data-e2e="cover-age-title-container"]');
              const br = bar ? bar.getBoundingClientRect() : null;
              const hr = header ? header.getBoundingClientRect() : null;
              const lr = list ? list.getBoundingClientRect() : null;
              return {
                parentIsBody: !!bar && bar.parentElement === document.body,
                position: bar ? getComputedStyle(bar).position : '',
                belowHeader: !!(br && hr && br.top >= hr.bottom - 1),
                insideListArea: !!(br && lr && br.left >= lr.left - 1 && br.right <= lr.right + 1),
                insideList: !!(list && list.contains(bar)),
                listPad: list ? (parseFloat(getComputedStyle(list).paddingTop) || 0) : 0,
                barHeight: br ? br.height : 0
              };
            }""")
            check("H18 抖音合集工具条位置：条目标题使用 h3 时工具条仍浮在列表顶部且不进入列表 DOM",
                  h3_place["parentIsBody"] and h3_place["position"] == "fixed"
                  and h3_place["belowHeader"] and h3_place["insideListArea"]
                  and not h3_place["insideList"]
                  and h3_place["listPad"] >= h3_place["barHeight"] - 1,
                  h3_place)
            ctx.close()
        except Exception as e:
            check("H 抖音专版流程", False, str(e))

        # ---------- I: 通用回到顶部脚本 ----------
        try:
            ctx, pg = open_page(browser, "example.com", BT_HTML, BT)
            mods = panel_modules(pg)
            bt_state = pg.evaluate("""() => {
              const host = document.getElementById('wb-customizer-shadow-host-backtotop');
              return {
                host: !!host,
                ball: !!(host && host.shadowRoot.querySelector('#wb-ball')),
                platformHost: !!document.getElementById('wb-customizer-shadow-host')
              };
            }""")
            check("I1 通用回到顶部脚本：独立宿主、仅含 backToTop 区块且无平台宿主",
                  mods == ["backToTop"] and bt_state["host"] and bt_state["ball"]
                  and not bt_state["platformHost"], {"mods": mods, "state": bt_state})
            ctx.close()
        except Exception as e:
            check("I 通用回到顶部脚本流程", False, str(e))

        # ---------- J: 通用回到顶部脚本与平台脚本同页共存 ----------
        try:
            ctx, pg = open_page(browser, "www.zhihu.com", ZH_HTML, ZH, second_script=BT)
            pg.add_script_tag(url="https://www.zhihu.com/us2.js")
            pg.wait_for_function(
                "() => !!document.getElementById('wb-customizer-shadow-host-backtotop')")
            pg.wait_for_timeout(250)
            coexist = pg.evaluate("""() => {
              const platformHost = document.getElementById('wb-customizer-shadow-host');
              const btHost = document.getElementById('wb-customizer-shadow-host-backtotop');
              return {
                platformHost: !!platformHost,
                btHost: !!btHost,
                side: getComputedStyle(document.getElementById('side')).display,
                ball: !!(btHost && btHost.shadowRoot.querySelector('#wb-ball')),
                hosts: document.querySelectorAll('[id^="wb-customizer-shadow-host"]').length
              };
            }""")
            check("J1 通用回到顶部 + 平台脚本：两个独立宿主共存，平台效果与悬浮球同时生效",
                  coexist == {"platformHost": True, "btHost": True, "side": "none",
                              "ball": True, "hosts": 2}, coexist)
            ctx.close()
        except Exception as e:
            check("J 通用脚本与平台脚本共存流程", False, str(e))

        ctx, pg = open_page(browser, "x.com", X_NEW_HTML, X)
        diag = pg.evaluate("""() => {
          const snap = typeof window.__wbDiag === 'function' ? window.__wbDiag() : null;
          return {
            fn: typeof window.__wbDiag,
            snap: snap ? {
              hasModule: Array.isArray(snap.modules) && snap.modules.some(m => m.id === 'xSidebarHide'),
              active: snap.modules.some(m => m.id === 'xSidebarHide' && m.active),
              styles: snap.styles,
              errors: snap.errors
            } : null
          };
        }""")
        check("G1 通用诊断：__wbDiag 暴露模块状态、样式表与异常缓冲",
              diag["fn"] == "function" and diag["snap"] is not None
              and diag["snap"]["hasModule"] and diag["snap"]["active"]
              and "wb-x-sidebar-style" in diag["snap"]["styles"]
              and isinstance(diag["snap"]["errors"], list), diag)
        ctx.close()
        check("G2 无未捕获页面异常", len(errors) == 0, errors[:3])
    finally:
        browser.close()

sys.exit(summary(results))
