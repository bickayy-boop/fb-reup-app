// src/services/webViewScript.ts

/**
 * Injected JavaScript that runs inside react-native-webview (WKWebView / Chromium WebView)
 * once a Facebook post page finishes loading.
 *
 * Steps:
 * 1. Clicks any Vietnamese/English "Xem thêm" / "See more" button inside the post.
 * 2. Waits briefly for DOM expansion and lazy-loaded album images.
 * 3. Extracts clean multi-line caption text + all high-resolution scontent image URLs.
 * 4. Posts structured JSON back to React Native via window.ReactNativeWebView.postMessage.
 */
export const FACEBOOK_WEBVIEW_EXTRACTOR_JS = `
(function() {
  if (window.__FB_REUP_RUNNING__) return;
  window.__FB_REUP_RUNNING__ = true;

  function isLoginWall() {
    var href = (window.location.href || '').toLowerCase();
    if (href.indexOf('/login') !== -1 || href.indexOf('/checkpoint') !== -1) {
      return true;
    }
    var loginInput = document.querySelector('input[name="pass"], input[type="password"]');
    var hasPost = document.querySelector('[data-ad-preview="message"], [data-ad-comet-preview="message"], article, div[role="article"]');
    return Boolean(loginInput && !hasPost);
  }

  function clickSeeMore() {
    var candidates = Array.from(document.querySelectorAll('div[role="button"], span[role="button"], a, button'));
    for (var i = 0; i < candidates.length; i++) {
      var el = candidates[i];
      var t = (el.innerText || el.textContent || '').trim().toLowerCase();
      if (t === 'xem thêm' || t === 'see more' || t === '... xem thêm' || t === '… xem thêm') {
        try { el.click(); } catch (e) {}
      }
    }
  }

  function extractCaption() {
    var selectors = [
      '[data-ad-comet-preview="message"]',
      '[data-ad-preview="message"]',
      'div[role="article"] div[data-ad-rendering-role="story_message"]',
      'div.story_body_container > div',
      'article div[dir="auto"]',
      'div[role="article"] div[dir="auto"]'
    ];

    var best = '';
    for (var s = 0; s < selectors.length; s++) {
      var nodes = document.querySelectorAll(selectors[s]);
      for (var i = 0; i < nodes.length; i++) {
        var text = (nodes[i].innerText || '').trim();
        // Exclude UI noise like comments counters or login prompts
        if (text.length > best.length && text.length < 12000) {
          if (!/^(thích|bình luận|chia sẻ|like|comment|share|đăng nhập)/i.test(text)) {
            best = text;
          }
        }
      }
      if (best.length > 10) break;
    }

    if (!best) {
      var ogDesc = document.querySelector('meta[property="og:description"]');
      if (ogDesc && ogDesc.getAttribute('content')) {
        best = ogDesc.getAttribute('content').trim();
      }
    }

    return best
      .replace(/\\n?\\s*(Xem thêm|See more|Ẩn bớt|See less)\\s*$/i, '')
      .trim();
  }

  function extractImages() {
    var imgs = Array.from(document.querySelectorAll('img'));
    var results = [];
    var seen = {};

    for (var i = 0; i < imgs.length; i++) {
      var img = imgs[i];
      var src = img.currentSrc || img.src || '';
      if (!src || src.indexOf('http') !== 0) continue;

      var lower = src.toLowerCase();
      if (
        lower.indexOf('static.xx.fbcdn.net') !== -1 ||
        lower.indexOf('emoji.php') !== -1 ||
        lower.indexOf('/rsrc.php') !== -1 ||
        lower.indexOf('p40x40') !== -1 ||
        lower.indexOf('p50x50') !== -1 ||
        lower.indexOf('s40x40') !== -1 ||
        lower.indexOf('s60x60') !== -1
      ) {
        continue;
      }

      var w = img.naturalWidth || img.width || 0;
      var h = img.naturalHeight || img.height || 0;
      // Ignore avatars / small UI icons
      if (w > 0 && h > 0 && (w < 180 || h < 180)) {
        continue;
      }

      // Skip images inside comment sections when main article exists
      var inComment = img.closest && img.closest('[aria-label*="Bình luận"], [aria-label*="Comment"]');
      if (inComment) continue;

      if (lower.indexOf('scontent') !== -1 || lower.indexOf('fbcdn.net') !== -1) {
        var key = src.split('?')[0];
        if (!seen[key]) {
          seen[key] = true;
          results.push(src);
        }
      }
    }

    if (results.length === 0) {
      var ogImg = document.querySelector('meta[property="og:image"]');
      if (ogImg && ogImg.getAttribute('content')) {
        results.push(ogImg.getAttribute('content'));
      }
    }

    return results;
  }

  var attempts = 0;
  function runExtraction() {
    attempts++;
    clickSeeMore();

    setTimeout(function() {
      var caption = extractCaption();
      var images = extractImages();
      var loginWall = isLoginWall();

      if ((caption.length > 0 || images.length > 0) || loginWall || attempts >= 5) {
        window.__FB_REUP_RUNNING__ = false;
        window.ReactNativeWebView.postMessage(JSON.stringify({
          type: 'EXTRACTION_RESULT',
          resolvedUrl: window.location.href,
          caption: caption,
          imageUrls: images,
          blockedByLogin: loginWall && caption.length === 0 && images.length === 0
        }));
      } else {
        setTimeout(runExtraction, 900);
      }
    }, 700);
  }

  setTimeout(runExtraction, 1200);
  true;
})();
`;
