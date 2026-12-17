// src/services/webViewScript.ts

/**
 * Injected JavaScript that runs inside react-native-webview (WKWebView / Chromium WebView)
 * once a Facebook post page finishes loading.
 *
 * Strictly scopes DOM extraction to the PRIMARY post container (excluding comments, author avatars,
 * reels, and suggested/related feed posts rendered below the main post).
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

  function findPrimaryPostRoot() {
    // 1. Mobile permalink view container
    var permalink = document.querySelector('#m_story_permalink_view, div[data-ft*="top_level_post_id"]');
    if (permalink) return permalink;

    // 2. Enclosing article/dialog around the primary message block
    var msgNode = document.querySelector('[data-ad-comet-preview="message"], [data-ad-preview="message"], [data-ad-rendering-role="story_message"]');
    if (msgNode) {
      var art = msgNode.closest('div[role="article"], article, div[data-pagelet^="FeedUnit"], div[role="dialog"]');
      if (art) return art;
    }

    // 3. First top-level article in main content (never sidebar/feed recommendations)
    var main = document.querySelector('[role="main"]') || document.body;
    var firstArticle = main.querySelector('div[role="article"], article, div.story_body_container');
    if (firstArticle) return firstArticle;

    return main;
  }

  function clickSeeMore(root) {
    var scope = root || document;
    var candidates = Array.from(scope.querySelectorAll('div[role="button"], span[role="button"], a, button'));
    for (var i = 0; i < candidates.length; i++) {
      var el = candidates[i];
      if (el.closest && el.closest('[aria-label*="Bình luận"], [aria-label*="Comment"]')) continue;
      var t = (el.innerText || el.textContent || '').trim().toLowerCase();
      if (t === 'xem thêm' || t === 'see more' || t === '... xem thêm' || t === '… xem thêm') {
        try { el.click(); } catch (e) {}
      }
    }
  }

  function extractCaption(primaryRoot) {
    var selectors = [
      '[data-ad-comet-preview="message"]',
      '[data-ad-preview="message"]',
      'div[data-ad-rendering-role="story_message"]',
      'div.story_body_container > div',
      'div[dir="auto"]'
    ];

    var best = '';
    for (var s = 0; s < selectors.length; s++) {
      var nodes = primaryRoot.querySelectorAll(selectors[s]);
      for (var i = 0; i < nodes.length; i++) {
        var node = nodes[i];
        // Ignore nested comment articles or comment blocks inside the post root
        var closestArt = node.closest('div[role="article"], article');
        if (closestArt && closestArt !== primaryRoot) continue;
        if (node.closest('[aria-label*="Bình luận"], [aria-label*="Comment"]')) continue;

        var text = (node.innerText || '').trim();
        if (text.length > best.length && text.length < 12000) {
          if (!/^(thích|bình luận|chia sẻ|like|comment|share|đăng nhập|theo dõi|follow)/i.test(text)) {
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

  function isExcludedImageElement(img, primaryRoot) {
    var src = img.currentSrc || img.src || '';
    if (!src || src.indexOf('http') !== 0) return true;

    var lower = src.toLowerCase();
    if (
      lower.indexOf('static.xx.fbcdn.net') !== -1 ||
      lower.indexOf('emoji.php') !== -1 ||
      lower.indexOf('/rsrc.php') !== -1 ||
      lower.indexOf('/t39.30808-1/') !== -1 ||
      lower.indexOf('p40x40') !== -1 ||
      lower.indexOf('p50x50') !== -1 ||
      lower.indexOf('p100x100') !== -1 ||
      lower.indexOf('p160x160') !== -1 ||
      lower.indexOf('s40x40') !== -1 ||
      lower.indexOf('s60x60') !== -1 ||
      lower.indexOf('s100x100') !== -1 ||
      lower.indexOf('s160x160') !== -1
    ) {
      return true;
    }

    // Must be inside primaryRoot, and NOT inside any nested comment/related article
    if (primaryRoot && !primaryRoot.contains(img)) return true;
    var closestArt = img.closest && img.closest('div[role="article"], article');
    if (closestArt && primaryRoot && closestArt !== primaryRoot && primaryRoot.contains(closestArt)) {
      return true;
    }
    if (img.closest && img.closest('[aria-label*="Bình luận"], [aria-label*="Comment"], [aria-label*="Gợi ý"], [aria-label*="Suggested"], [data-sigil*="ufi"]')) {
      return true;
    }

    // Exclude small profile avatars & header icons
    var w = img.naturalWidth || img.width || 0;
    var h = img.naturalHeight || img.height || 0;
    var rect = img.getBoundingClientRect();
    if ((w > 0 && h > 0 && (w < 180 || h < 180)) || (rect.width > 0 && rect.width < 80)) {
      return true;
    }

    // Exclude circular/small profile avatar links in post header
    var parentLink = img.closest && img.closest('a');
    if (parentLink) {
      var href = (parentLink.getAttribute('href') || '').toLowerCase();
      var isPhotoLink = href.indexOf('/photo') !== -1 || href.indexOf('fbid=') !== -1 || href.indexOf('/pcb.') !== -1;
      if (!isPhotoLink && rect.width > 0 && rect.width <= 72 && rect.height <= 72) {
        return true;
      }
    }

    return lower.indexOf('scontent') === -1 && lower.indexOf('fbcdn.net') === -1;
  }

  function extractImages(primaryRoot) {
    var results = [];
    var seen = {};

    function addUrl(url) {
      var key = url.split('?')[0].split('/').pop() || url;
      if (!seen[key]) {
        seen[key] = true;
        results.push(url);
      }
    }

    // 1. Prefer photo-link / media-attachment images strictly inside primaryRoot
    var mediaImgs = Array.from(
      primaryRoot.querySelectorAll('a[href*="/photo"] img, a[href*="fbid="] img, a[href*="/pcb."] img, img[data-visualcompletion="media-vc-image"]')
    );
    for (var i = 0; i < mediaImgs.length; i++) {
      if (!isExcludedImageElement(mediaImgs[i], primaryRoot)) {
        addUrl(mediaImgs[i].currentSrc || mediaImgs[i].src);
      }
    }

    // 2. If no explicit photo link matched (e.g. m.facebook inline attachment), scan primaryRoot imgs
    if (results.length === 0) {
      var rootImgs = Array.from(primaryRoot.querySelectorAll('img'));
      for (var j = 0; j < rootImgs.length; j++) {
        if (!isExcludedImageElement(rootImgs[j], primaryRoot)) {
          addUrl(rootImgs[j].currentSrc || rootImgs[j].src);
        }
      }
    }

    // 3. Final fallback to og:image only if nothing in primaryRoot matched
    if (results.length === 0) {
      var ogImg = document.querySelector('meta[property="og:image"]');
      if (ogImg && ogImg.getAttribute('content')) {
        var ogUrl = ogImg.getAttribute('content');
        if (ogUrl.indexOf('/t39.30808-1/') === -1) {
          addUrl(ogUrl);
        }
      }
    }

    return results;
  }

  var attempts = 0;
  function runExtraction() {
    attempts++;
    var primaryRoot = findPrimaryPostRoot();
    clickSeeMore(primaryRoot);

    setTimeout(function() {
      primaryRoot = findPrimaryPostRoot();
      var caption = extractCaption(primaryRoot);
      var images = extractImages(primaryRoot);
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
