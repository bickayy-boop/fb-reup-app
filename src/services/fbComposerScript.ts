// src/services/fbComposerScript.ts

export interface EncodedImagePayload {
  name: string;
  mimeType: string;
  base64: string;
}

export interface FbAutoComposeOptions {
  autoSubmit: boolean;
}

/**
 * Generates an injected JavaScript payload for m.facebook.com inside WKWebView / Chromium WebView.
 *
 * Designed specifically for Facebook's 2025-2026 Mobile Web (MWeb / MTouch / MBasic):
 * 1. Detects login/checkpoint wall -> asks user to sign in once (cookies persist via sharedCookiesEnabled).
 * 2. Automatically clicks the "Bạn đang nghĩ gì?" / "What's on your mind?" / "Tạo bài viết" trigger
 *    (checking button text, aria-label, data-sigil, and composer placeholder containers).
 * 3. Fills caption into <textarea> OR Lexical/Draft contenteditable textbox via InputEvent + ClipboardEvent('paste')
 *    fallback (crucial for Meta's Lexical editor on iOS WKWebView where execCommand alone can be ignored).
 * 4. Decodes base64 images into `File` objects and injects them into `<input type="file">` via `DataTransfer`
 *    (with silent interception of `HTMLInputElement.prototype.click` so the iOS native picker never blocks).
 * 5. When `autoSubmit` is true AND both caption & images are confirmed mounted in the composer, waits for
 *    Facebook's upload preview thumbnail to settle, then automatically clicks the enabled "Đăng" / "Post" button.
 */
export function buildFacebookAutoComposeScript(
  caption: string,
  images: EncodedImagePayload[],
  options: FbAutoComposeOptions = { autoSubmit: true }
): string {
  const payloadJson = JSON.stringify({
    caption,
    images,
    autoSubmit: options.autoSubmit,
  });

  return `
(function() {
  var PAYLOAD = ${payloadJson};

  function postStatus(phase, message, extra) {
    try {
      window.ReactNativeWebView.postMessage(JSON.stringify(Object.assign({
        type: 'FB_COMPOSER_STATUS',
        phase: phase,
        message: message,
        url: window.location.href
      }, extra || {})));
    } catch (e) {}
  }

  function isVisible(el) {
    if (!el) return false;
    var style = window.getComputedStyle(el);
    if (style && (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0')) {
      return false;
    }
    var rect = el.getBoundingClientRect();
    return rect.width > 4 && rect.height > 4;
  }

  function isLoginPage() {
    var href = (window.location.href || '').toLowerCase();
    if (href.indexOf('/login') !== -1 || href.indexOf('/checkpoint') !== -1) {
      return true;
    }
    var pass = document.querySelector('input[type="password"], input[name="pass"]');
    var composer = findComposerBox();
    return Boolean(pass && !composer);
  }

  function findComposerBox() {
    var selectors = [
      'textarea[name="xc_message"]',
      'textarea[data-sigil*="composer"]',
      'textarea[placeholder*="nghĩ gì"]',
      'textarea[placeholder*="mind"]',
      'textarea[aria-label*="nghĩ gì"]',
      'textarea[aria-label*="mind"]',
      'div[role="textbox"][contenteditable="true"]',
      'div[contenteditable="true"][aria-label*="nghĩ gì"]',
      'div[contenteditable="true"][aria-label*="mind"]',
      'div[contenteditable="true"][data-lexical-editor="true"]',
      'form[action*="composer"] textarea',
      'div[role="dialog"] textarea',
      'div[role="dialog"] div[contenteditable="true"]',
      'textarea'
    ];
    for (var i = 0; i < selectors.length; i++) {
      var list = document.querySelectorAll(selectors[i]);
      for (var j = 0; j < list.length; j++) {
        var el = list[j];
        if (!isVisible(el)) continue;
        var ph = ((el.getAttribute('placeholder') || '') + ' ' + (el.getAttribute('aria-label') || '')).toLowerCase();
        if (
          ph.indexOf('tìm kiếm') !== -1 ||
          ph.indexOf('search') !== -1 ||
          ph.indexOf('bình luận') !== -1 ||
          ph.indexOf('comment') !== -1 ||
          ph.indexOf('tin nhắn') !== -1 ||
          ph.indexOf('message') !== -1
        ) {
          continue;
        }
        return el;
      }
    }
    return null;
  }

  function clickOpenComposerTrigger() {
    // 1. Direct m.facebook.com composer anchor or trigger button
    var directSelectors = [
      '[aria-label*="Bạn đang nghĩ gì"]',
      '[aria-label*="What\'s on your mind"]',
      '[aria-label*="Tạo bài viết"]',
      '[aria-label*="Create a post"]',
      '[aria-label*="Make a post"]',
      '[data-sigil*="m-composer-trigger"]',
      'a[href*="/composer/"]'
    ];
    for (var s = 0; s < directSelectors.length; s++) {
      var direct = document.querySelector(directSelectors[s]);
      if (direct && isVisible(direct)) {
        try {
          direct.click();
          return true;
        } catch (e) {}
      }
    }

    // 2. Text scan over clickable feed triggers
    var nodes = Array.from(document.querySelectorAll('[role="button"], button, a, div[tabindex="0"], span'));
    for (var i = 0; i < nodes.length; i++) {
      var el = nodes[i];
      if (!isVisible(el)) continue;
      var txt = (el.innerText || el.textContent || el.getAttribute('aria-label') || '').trim().toLowerCase();
      if (
        txt === 'bạn đang nghĩ gì?' ||
        txt === 'bạn đang nghĩ gì' ||
        txt === "what's on your mind?" ||
        txt === 'tạo bài viết' ||
        txt === 'create post' ||
        txt === 'đăng trạng thái' ||
        txt.indexOf('bạn đang nghĩ gì') === 0 ||
        txt.indexOf("what's on your mind") === 0
      ) {
        try {
          var target = el.closest('[role="button"], button, a') || el;
          target.click();
          return true;
        } catch (e) {}
      }
    }
    return false;
  }

  function readBoxText(el) {
    if (!el) return '';
    if (el.tagName === 'TEXTAREA' || el.tagName === 'INPUT') {
      return (el.value || '').trim();
    }
    return (el.innerText || el.textContent || '').trim();
  }

  function setNativeTextValue(el, text) {
    if (!el || !text) return false;
    try {
      el.focus();
      el.click();
    } catch (e) {}

    if (el.tagName === 'TEXTAREA' || el.tagName === 'INPUT') {
      var proto = el.tagName === 'TEXTAREA'
        ? window.HTMLTextAreaElement.prototype
        : window.HTMLInputElement.prototype;
      var desc = Object.getOwnPropertyDescriptor(proto, 'value');
      if (desc && desc.set) {
        desc.set.call(el, text);
      } else {
        el.value = text;
      }
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
      return readBoxText(el).length > 0;
    }

    if (el.isContentEditable) {
      // Method 1: Synthetic ClipboardEvent('paste') — works best with Meta's Lexical/Draft editors
      try {
        var dt = new DataTransfer();
        dt.setData('text/plain', text);
        var pasteEvt = new ClipboardEvent('paste', {
          bubbles: true,
          cancelable: true,
          clipboardData: dt
        });
        el.dispatchEvent(pasteEvt);
      } catch (e) {}

      if (readBoxText(el).indexOf(text.slice(0, Math.min(8, text.length))) !== -1) {
        return true;
      }

      // Method 2: Selection + execCommand('insertText')
      try {
        var selection = window.getSelection();
        var range = document.createRange();
        range.selectNodeContents(el);
        selection.removeAllRanges();
        selection.addRange(range);
        document.execCommand('delete', false);
        var inserted = document.execCommand('insertText', false, text);
        if (!inserted) {
          el.textContent = text;
        }
      } catch (e) {
        el.textContent = text;
      }

      try {
        el.dispatchEvent(new InputEvent('beforeinput', {
          bubbles: true,
          cancelable: true,
          inputType: 'insertText',
          data: text
        }));
        el.dispatchEvent(new InputEvent('input', {
          bubbles: true,
          cancelable: true,
          inputType: 'insertText',
          data: text
        }));
      } catch (e) {
        el.dispatchEvent(new Event('input', { bubbles: true }));
      }
      return readBoxText(el).length > 0;
    }

    return false;
  }

  function buildFilesFromPayload() {
    var files = [];
    for (var i = 0; i < PAYLOAD.images.length; i++) {
      var img = PAYLOAD.images[i];
      try {
        var binStr = atob(img.base64);
        var len = binStr.length;
        var bytes = new Uint8Array(len);
        for (var k = 0; k < len; k++) {
          bytes[k] = binStr.charCodeAt(k);
        }
        var file = new File([bytes], img.name || ('photo_' + (i + 1) + '.jpg'), {
          type: img.mimeType || 'image/jpeg',
          lastModified: Date.now()
        });
        files.push(file);
      } catch (e) {}
    }
    return files;
  }

  function findBestFileInput() {
    var inputs = Array.from(document.querySelectorAll('input[type="file"]'));
    if (inputs.length === 0) return null;

    var scored = inputs.map(function(inp) {
      var accept = (inp.getAttribute('accept') || '').toLowerCase();
      var score = 0;
      if (accept.indexOf('image') !== -1) score += 4;
      if (inp.multiple) score += 3;
      if (inp.closest && inp.closest('[role="dialog"], form')) score += 2;
      return { inp: inp, score: score };
    });
    scored.sort(function(a, b) { return b.score - a.score; });
    return scored[0].inp;
  }

  function triggerPhotoInputMountSilently() {
    if (window.__FB_ORIG_INPUT_CLICK__) return;
    var origClick = HTMLInputElement.prototype.click;
    window.__FB_ORIG_INPUT_CLICK__ = origClick;
    HTMLInputElement.prototype.click = function() {
      if (this && this.type === 'file') {
        window.__FB_INTERCEPTED_FILE_INPUT__ = this;
        return;
      }
      return origClick.apply(this, arguments);
    };

    var btns = Array.from(document.querySelectorAll('[role="button"], button, a, div[tabindex="0"], span'));
    for (var i = 0; i < btns.length; i++) {
      var el = btns[i];
      if (!isVisible(el)) continue;
      var label = ((el.innerText || '') + ' ' + (el.getAttribute('aria-label') || '')).trim().toLowerCase();
      if (
        label === 'ảnh/video' ||
        label === 'ảnh' ||
        label === 'hình ảnh' ||
        label === 'photo/video' ||
        label === 'photo' ||
        label.indexOf('thêm ảnh') !== -1 ||
        label.indexOf('add photo') !== -1
      ) {
        try {
          (el.closest('[role="button"], button, a') || el).click();
          break;
        } catch (e) {}
      }
    }

    setTimeout(function() {
      if (window.__FB_ORIG_INPUT_CLICK__) {
        HTMLInputElement.prototype.click = window.__FB_ORIG_INPUT_CLICK__;
        window.__FB_ORIG_INPUT_CLICK__ = null;
      }
    }, 1800);
  }

  function injectFilesIntoInput(inputEl, files) {
    if (!inputEl || files.length === 0) return false;
    try {
      var dt = new DataTransfer();
      var maxCount = inputEl.multiple ? files.length : 1;
      for (var i = 0; i < maxCount; i++) {
        dt.items.add(files[i]);
      }
      try {
        inputEl.files = dt.files;
      } catch (assignErr) {
        Object.defineProperty(inputEl, 'files', {
          configurable: true,
          writable: true,
          value: dt.files
        });
      }
      inputEl.dispatchEvent(new Event('input', { bubbles: true }));
      inputEl.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    } catch (e) {
      return false;
    }
  }

  function hasPreviewImageInComposer() {
    var imgs = Array.from(document.querySelectorAll('img'));
    for (var i = 0; i < imgs.length; i++) {
      var src = imgs[i].src || '';
      if (src.indexOf('blob:') === 0 || src.indexOf('data:image') === 0) {
        return true;
      }
      // Uploaded photo preview inside composer dialog
      if (src.indexOf('scontent') !== -1 && imgs[i].closest && imgs[i].closest('[role="dialog"], form')) {
        var r = imgs[i].getBoundingClientRect();
        if (r.width >= 60 && r.height >= 60) return true;
      }
    }
    return false;
  }

  function findSubmitPostButton() {
    var candidates = Array.from(document.querySelectorAll('button, input[type="submit"], [role="button"]'));
    for (var i = 0; i < candidates.length; i++) {
      var el = candidates[i];
      if (!isVisible(el)) continue;
      var disabled = el.disabled || el.getAttribute('aria-disabled') === 'true';
      if (disabled) continue;

      var txt = (el.innerText || el.value || el.getAttribute('aria-label') || '').trim().toLowerCase();
      if (txt === 'đăng' || txt === 'post' || txt === 'đăng bài' || txt === 'share now') {
        // Avoid clicking "Đăng nhập" (Log in) or "Đăng ký" (Sign up)
        if (txt.indexOf('đăng nhập') !== -1 || txt.indexOf('đăng ký') !== -1) continue;
        return el;
      }
    }
    return null;
  }

  // Main orchestrator
  if (window.__FB_AUTO_COMPOSER_TIMER__) {
    clearInterval(window.__FB_AUTO_COMPOSER_TIMER__);
  }

  var state = {
    openedComposer: false,
    filledText: !PAYLOAD.caption || PAYLOAD.caption.trim().length === 0,
    attachedImages: !PAYLOAD.images || PAYLOAD.images.length === 0,
    triedMountPhotoInput: false,
    readyTick: 0,
    submitted: false,
    ticks: 0
  };

  var preparedFiles = buildFilesFromPayload();

  window.__FB_AUTO_COMPOSER_TIMER__ = setInterval(function() {
    state.ticks++;

    if (isLoginPage()) {
      clearInterval(window.__FB_AUTO_COMPOSER_TIMER__);
      postStatus('login_required', 'Đăng nhập Facebook 1 lần tại đây — app sẽ tự đăng bài kèm ảnh ngay sau khi vào trang chủ.');
      return;
    }

    var composerBox = findComposerBox();
    if (!composerBox) {
      if (!state.openedComposer || state.ticks % 4 === 0) {
        var clicked = clickOpenComposerTrigger();
        if (clicked) {
          state.openedComposer = true;
          postStatus('opening', 'Đang tự mở khung tạo bài viết Facebook...');
        }
      }
      if (state.ticks >= 25) {
        clearInterval(window.__FB_AUTO_COMPOSER_TIMER__);
        postStatus('manual_hint', 'Chạm vào ô "Bạn đang nghĩ gì?" rồi bấm nút "Tự điền lại" ở góc phải trên.');
      }
      return;
    }

    // Step A: Fill caption
    if (!state.filledText) {
      var okText = setNativeTextValue(composerBox, PAYLOAD.caption);
      if (okText) {
        state.filledText = true;
        postStatus('text_filled', 'Đã tự điền tiêu đề & nội dung...');
      }
    }

    // Step B: Attach images via DataTransfer into Facebook's file input
    if (!state.attachedImages && preparedFiles.length > 0) {
      var fileInput = window.__FB_INTERCEPTED_FILE_INPUT__ || findBestFileInput();
      if (!fileInput && !state.triedMountPhotoInput) {
        state.triedMountPhotoInput = true;
        triggerPhotoInputMountSilently();
        return;
      }
      if (fileInput) {
        var okFiles = injectFilesIntoInput(fileInput, preparedFiles);
        if (okFiles) {
          state.attachedImages = true;
          window.__FB_INTERCEPTED_FILE_INPUT__ = null;
          postStatus('uploading', 'Đang tải ' + preparedFiles.length + ' ảnh lên khung bài viết...');
        }
      }
    }

    // Step C: Auto-submit when both text & images are ready
    if (state.filledText && state.attachedImages) {
      if (state.readyTick === 0) {
        state.readyTick = state.ticks;
      }

      if (!PAYLOAD.autoSubmit) {
        clearInterval(window.__FB_AUTO_COMPOSER_TIMER__);
        postStatus('ready', 'Đã điền sẵn chữ & ' + preparedFiles.length + ' ảnh! Chỉ cần bấm ĐĂNG.', {
          imageCount: preparedFiles.length,
          hasText: Boolean(PAYLOAD.caption && PAYLOAD.caption.trim())
        });
        return;
      }

      // Wait briefly for image upload preview to finish rendering before clicking Đăng
      var waitedTicks = state.ticks - state.readyTick;
      var imagesSettled = preparedFiles.length === 0 || hasPreviewImageInComposer() || waitedTicks >= 5;
      if (!imagesSettled) {
        return;
      }

      var submitBtn = findSubmitPostButton();
      if (submitBtn && !state.submitted) {
        state.submitted = true;
        try {
          submitBtn.click();
          clearInterval(window.__FB_AUTO_COMPOSER_TIMER__);
          postStatus('posted', 'Đã tự bấm ĐĂNG bài viết kèm tiêu đề & ' + preparedFiles.length + ' ảnh lên Facebook!', {
            imageCount: preparedFiles.length,
            hasText: Boolean(PAYLOAD.caption && PAYLOAD.caption.trim())
          });
          return;
        } catch (e) {}
      }

      if (waitedTicks >= 10) {
        clearInterval(window.__FB_AUTO_COMPOSER_TIMER__);
        postStatus('ready', 'Đã điền sẵn chữ & ảnh. Bấm nút ĐĂNG trên màn hình để hoàn tất!');
        return;
      }
    }

    if (state.ticks >= 35) {
      clearInterval(window.__FB_AUTO_COMPOSER_TIMER__);
      if (state.filledText && !state.attachedImages) {
        postStatus('partial', 'Đã điền sẵn chữ. Nếu ảnh chưa lên, bấm biểu tượng Ảnh hoặc "Tự điền lại".');
      } else {
        postStatus('manual_hint', 'Chạm vào ô viết bài rồi bấm "Tự điền lại" ở góc phải trên.');
      }
    }
  }, 600);

  true;
})();
`;
}
