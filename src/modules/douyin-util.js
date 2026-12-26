  /* ---------------- 抖音合集纯函数工具（可单测） ---------------- */
  function douyinNormalizeTextWidth(text) {
    var raw = String(text || "");
    var out = "";
    for (var i = 0; i < raw.length; i++) {
      var code = raw.charCodeAt(i);
      if (code === 0x3000) out += " ";
      else if (code >= 0xff01 && code <= 0xff5e) out += String.fromCharCode(code - 0xfee0);
      else out += raw.charAt(i);
    }
    return out;
  }

  function douyinNormalizeMixQuery(query) {
    return douyinNormalizeTextWidth(query)
      .replace(/\s+/g, " ")
      .trim()
      .toLowerCase();
  }

  var DY_CN_DIGITS = {
    零: 0,
    〇: 0,
    一: 1,
    二: 2,
    两: 2,
    三: 3,
    四: 4,
    五: 5,
    六: 6,
    七: 7,
    八: 8,
    九: 9
  };

  function douyinChineseNumber(text) {
    if (!/^[零〇一二两三四五六七八九十百千]+$/.test(text)) return "";
    var total = 0;
    var section = 0;
    var number = 0;
    for (var i = 0; i < text.length; i++) {
      var ch = text.charAt(i);
      if (Object.prototype.hasOwnProperty.call(DY_CN_DIGITS, ch)) {
        number = DY_CN_DIGITS[ch];
        continue;
      }
      var unit = ch === "十" ? 10 : ch === "百" ? 100 : 1000;
      if (unit === 1000) {
        section = (section + (number || 1)) * unit;
      } else {
        section += (number || 1) * unit;
      }
      number = 0;
    }
    total = section + number;
    return total > 0 ? String(total) : "";
  }

  function douyinMixTokenMatches(text, token) {
    if (!token) return true;
    if (text.indexOf(token) >= 0) return true;
    var match = token.match(/^第?([零〇一二两三四五六七八九十百千]+)集?$/);
    if (!match) return false;
    var num = douyinChineseNumber(match[1]);
    if (!num) return false;
    if (token.charAt(0) === "第" || token.charAt(token.length - 1) === "集") {
      return text.indexOf("第" + num + "集") >= 0 || text.indexOf(num + "集") >= 0;
    }
    return text.indexOf(num) >= 0;
  }

  function douyinMixMetaText(text) {
    if (!text) return true;
    if (/^\d{1,2}:\d{2}(?::\d{2})?$/.test(text)) return true;
    if (/^\d+(?:\.\d+)?[万亿wWkK]?$/.test(text)) return true;
    return /^(播放中|播放|点赞|评论|分享|收藏)$/.test(text);
  }

  function douyinVideoIdFromUrl(pathname, search) {
    var id = "";
    try {
      var match = String(pathname || "").match(/\/video\/(\d{3,})/);
      if (match) id = match[1];
      if (!id) {
        var parts = String(search || "")
          .replace(/^\?/, "")
          .split("&");
        for (var i = 0; i < parts.length; i++) {
          var kv = parts[i].split("=");
          var key = decodeURIComponent(kv[0] || "");
          if (!/^(modal_id|aweme_id|vid|item_id)$/.test(key)) continue;
          var val = decodeURIComponent(kv[1] || "");
          if (/^\d{3,}$/.test(val)) {
            id = val;
            break;
          }
        }
      }
    } catch (e) {
      /* 忽略地址解析异常 */
    }
    return id;
  }

  function douyinEpisodeFromText(text) {
    var match = String(text || "").match(/第\s*(\d{1,4})\s*集/);
    return match ? "第" + match[1] + "集" : "";
  }

  if (typeof module === "object" && module.exports) {
    module.exports = {
      douyinNormalizeTextWidth: douyinNormalizeTextWidth,
      douyinNormalizeMixQuery: douyinNormalizeMixQuery,
      douyinChineseNumber: douyinChineseNumber,
      douyinMixTokenMatches: douyinMixTokenMatches,
      douyinMixMetaText: douyinMixMetaText,
      douyinVideoIdFromUrl: douyinVideoIdFromUrl,
      douyinEpisodeFromText: douyinEpisodeFromText
    };
  }

