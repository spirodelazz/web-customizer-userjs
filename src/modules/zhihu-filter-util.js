  /* ==========================================================
   * 知乎过滤 / 净化纯函数（不碰 DOM，可被 Node 单测直接 require）
   * ========================================================== */
  function zhNormalizeMatchText(text) {
    return String(text || "")
      .replace(/[\u200B-\u200F\u202A-\u202E\u2060\u2066-\u2069\uFEFF]/g, "")
      .replace(/\s+/g, " ")
      .trim();
  }

  function zhMatchesKeyword(text, keywords) {
    var hay = zhNormalizeMatchText(text).toLowerCase();
    if (!hay || !Array.isArray(keywords)) return false;
    for (var i = 0; i < keywords.length; i++) {
      var needle = zhNormalizeMatchText(keywords[i]).toLowerCase();
      if (needle && hay.indexOf(needle) >= 0) return true;
    }
    return false;
  }

  function zhMatchesBlockedUser(name, users) {
    var target = zhNormalizeMatchText(name).toLowerCase();
    if (!target || !Array.isArray(users)) return false;
    for (var i = 0; i < users.length; i++) {
      if (target === zhNormalizeMatchText(users[i]).toLowerCase()) return true;
    }
    return false;
  }

  // 仅解码站外跳转链接，并拒绝 javascript: / data: 等非 http(s) 目标
  function zhDecodeExternalHref(href) {
    var s = String(href || "");
    var marker = "link.zhihu.com/?target=";
    var idx = s.indexOf(marker);
    if (idx < 0) return "";
    var raw = s.slice(idx + marker.length);
    var amp = raw.indexOf("&");
    if (amp >= 0) raw = raw.slice(0, amp);
    var decoded = "";
    try {
      decoded = decodeURIComponent(raw);
    } catch (e) {
      return "";
    }
    if (!/^https?:\/\//i.test(decoded)) return "";
    return decoded;
  }

  function zhIsQuestionHref(href) {
    return /\/question\/\d+(?:[/?#]|$)/.test(String(href || ""));
  }

  function zhCommentMatchText(text, stickerAlts) {
    var out = zhNormalizeMatchText(text);
    if (Array.isArray(stickerAlts)) {
      for (var i = 0; i < stickerAlts.length; i++) {
        var alt = zhNormalizeMatchText(stickerAlts[i]);
        if (alt) out += (out ? " " : "") + alt;
      }
    }
    return out;
  }

  function zhFormatDateTime(input) {
    if (input === null || input === undefined || input === "") return "";
    var date;
    if (typeof input === "number" && isFinite(input)) {
      date = new Date(input < 1e12 ? input * 1000 : input);
    } else {
      date = new Date(String(input));
    }
    if (!date || isNaN(date.getTime())) return "";
    function pad(n) {
      return n < 10 ? "0" + n : String(n);
    }
    return (
      date.getFullYear() +
      "-" +
      pad(date.getMonth() + 1) +
      "-" +
      pad(date.getDate()) +
      " " +
      pad(date.getHours()) +
      ":" +
      pad(date.getMinutes()) +
      ":" +
      pad(date.getSeconds())
    );
  }

  function zhKindFromHref(href) {
    var s = String(href || "");
    if (
      /\/zvideo\//.test(s) ||
      /video\.zhihu\.com/i.test(s) ||
      /\/education\/video-course\//.test(s)
    ) {
      return "video";
    }
    if (/zhuanlan\.zhihu\.com/i.test(s) || /\/p\//.test(s)) return "article";
    if (/\/pin\//.test(s)) return "pin";
    if (/\/question\/\d+/.test(s)) return "question";
    return "";
  }

  if (typeof module === "object" && module.exports) {
    module.exports = {
      zhNormalizeMatchText: zhNormalizeMatchText,
      zhMatchesKeyword: zhMatchesKeyword,
      zhMatchesBlockedUser: zhMatchesBlockedUser,
      zhDecodeExternalHref: zhDecodeExternalHref,
      zhIsQuestionHref: zhIsQuestionHref,
      zhCommentMatchText: zhCommentMatchText,
      zhFormatDateTime: zhFormatDateTime,
      zhKindFromHref: zhKindFromHref
    };
  }
