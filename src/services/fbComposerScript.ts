// src/services/fbComposerScript.ts

export interface EncodedImagePayload {
  name: string;
  mimeType: string;
  base64: string;
}

/**
 * Generates an injected JavaScript payload for m.facebook.com inside WKWebView / Chromium WebView.
 *
 * State machine executed inside Facebook Mobile Web:
 * 1. Detect login page -> notify RN so the user logs in once (session persists via sharedCookiesEnabled).
 * 2. If on feed/home without open composer -> locate & click "Bạn đang nghĩ gì?" / "What's on your mind?" /
 *    "Tạo bài viết" trigger to open the composer modal automatically.
 * 3. Inside composer:
 *    - Fill caption into <textarea> or contenteditable [role="textbox"] using native setter + InputEvent
 *      so Facebook's React/Meta framework updates its controlled state cleanly.
 *    - Decode base64 images into `File` objects, construct a `DataTransfer`, assign to `<input type="file">`,
 *      and dispatch `input` + `change` events (if no file input is mounted yet, click the Photo/Ảnh button
 *      first while intercepting `HTMLInputElement.prototype.click` so the native iOS file picker does NOT pop up).
 * 4. Post status telemetry back to React Native via `window.ReactNativeWebView.postMessage`.
 */
export function buildFacebookAutoComposeScript(
  caption: string,
  images: EncodedImagePayload[]
): string {
  const payloadJson = JSON.stringify({
    caption,
    images,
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

  function isLoginPage() {
    var href = (window.location.href || '').toLowerCase();
    if (href.indexOf('/login') !== -1 || href.indexOf('/checkpoint') !== -1) {
      return true;
    }
    var pass = document.querySelector('input[type="password"], input[name="pass"]');
    var feedComposer = findComposerBox();
    return Boolean(pass && !feedComposer);
  }

  function isVisible(el) {
    if (!el) return false;
    var rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  }

  function findComposerBox() {
    var selectors = [
      'textarea[name="xc_message"]',
      'textarea[placeholder*="nghĩ gì"]',
      'textarea[placeholder*="mind"]',
      'textarea[aria-label*="nghĩ gì"]',
      'textarea[aria-label*="mind"]',
      'div[role="textbox"][contenteditable="true"]',
      'div[contenteditable="true"][aria-label*="nghĩ gì"]',
      'div[contenteditable="true"][aria-label*="mind"]',
      'form[action*="composer"] textarea',
      'textarea'
    ];
    for (var i = 0; i < selectors.length; i++) {
      var list = document.querySelectorAll(selectors[i]);
      for (var j = 0; j < list.length; j++) {
        var el = list[j];
        if (!isVisible(el)) continue;
        // Skip search boxes or comment inputs
        var ph = ((el.getAttribute('placeholder') || '') + ' ' + (el.getAttribute('aria-label') || '')).toLowerCase();
        if (ph.indexOf('tìm kiếm') !== -1 || ph.indexOf('search') !== -1 || ph.indexOf('bình luận') !== -1 || ph.indexOf('comment') !== -1) {
          continue;
        }
        return el;
      }
    }
    return null;
  }

  function clickOpenComposerTrigger() {
    var nodes = Array.from(document.querySelectorAll('[role="button"], button, a, div, span'));
    for (var i = 0; i < nodes.length; i++) {
      var el = nodes[i];
      if (!isVisible(el)) continue;
      var txt = (el.innerText || el.getAttribute('aria-label') || '').trim().toLowerCase();
      if (
        txt === 'bạn đang nghĩ gì?' ||
        txt === 'bạn đang nghĩ gì' ||
        txt === "what's on your mind?" ||
        txt === 'tạo bài viết' ||
        txt === 'create post' ||
        txt.indexOf('bạn đang nghĩ gì') === 0 ||
        txt.indexOf("what's on your mind") === 0
      ) {
        try {
          el.click();
          return true;
        } catch (e) {}
      }
    }
    return false;
  }

  function setNativeTextValue(el, text) {
    if (!el || !text) return false;
    try {
      el.focus();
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
      return (el.value || '').trim().length > 0;
    }

    if (el.isContentEditable) {
      // Clear existing placeholder / content and insert text via execCommand so Draft/Lexical updates internal state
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
        el.dispatchEvent(new InputEvent('input', {
          bubbles: true,
          cancelable: true,
          inputType: 'insertText',
          data: text
        }));
      } catch (e) {
        el.dispatchEvent(new Event('input', { bubbles: true }));
      }
      return (el.innerText || el.textContent || '').trim().length > 0;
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
        var file = new File([bytes], img.name || ('photo_' + i + '.jpg'), {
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

    // Prefer file inputs accepting images or allowing multiple files
    var scored = inputs.map(function(inp) {
      var accept = (inp.getAttribute('accept') || '').toLowerCase();
      var score = 0;
      if (accept.indexOf('image') !== -1) score += 3;
      if (inp.multiple) score += 2;
      if (inp.closest && inp.closest('[role="dialog"], form')) score += 2;
      return { inp: inp, score: score };
    });
    scored.sort(function(a, b) { return b.score - a.score; });
    return scored[0].inp;
  }

  function triggerPhotoInputMountSilently() {
    if (window.__FB_ORIG_INPUT_CLICK__) return;
    // Temporarily intercept input[type=file].click() so clicking FB's "Ảnh/Video" button mounts the
    // file input into DOM without opening the iOS system photo picker dialog.
    var origClick = HTMLInputElement.prototype.click;
    window.__FB_ORIG_INPUT_CLICK__ = origClick;
    HTMLInputElement.prototype.click = function() {
      if (this && this.type === 'file') {
        window.__FB_INTERCEPTED_FILE_INPUT__ = this;
        return;
      }
      return origClick.apply(this, arguments);
    };

    var btns = Array.from(document.querySelectorAll('[role="button"], button, a, div, span'));
    for (var i = 0; i < btns.length; i++) {
      var el = btns[i];
      if (!isVisible(el)) continue;
      var label = ((el.innerText || '') + ' ' + (el.getAttribute('aria-label') || '')).trim().toLowerCase();
      if (
        label === 'ảnh/video' ||
        label === 'ảnh' ||
        label === 'photo/video' ||
        label === 'photo' ||
        label.indexOf('thêm ảnh') !== -1 ||
        label.indexOf('add photo') !== -1
      ) {
        try {
          el.click();
          break;
        } catch (e) {}
      }
    }

    setTimeout(function() {
      if (window.__FB_ORIG_INPUT_CLICK__) {
        HTMLInputElement.prototype.click = window.__FB_ORIG_INPUT_CLICK__;
        window.__FB_ORIG_INPUT_CLICK__ = null;
      }
    }, 1500);
  }

  function injectFilesIntoInput(inputEl, files) {
    if (!inputEl || files.length === 0) return false;
    try {
      var dt = new DataTransfer();
      var maxCount = inputEl.multiple ? files.length : 1;
      for (var i = 0; i < maxCount; i++) {
        dt.items.add(files[i]);
      }
      Object.defineProperty(inputEl, 'files', {
        configurable: true,
        writable: true,
        value: dt.files
      });
      inputEl.dispatchEvent(new Event('input', { bubbles: true }));
      inputEl.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    } catch (e) {
      try {
        var dt2 = new DataTransfer();
        for (var j = 0; j < files.length; j++) {
          dt2.items.add(files[j]);
        }
        inputEl.files = dt2.files;
        inputEl.dispatchEvent(new Event('input', { bubbles: true }));
        inputEl.dispatchEvent(new Event('change', { bubbles: true }));
        return true;
      } catch (e2) {
        return false;
      }
    }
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
    ticks: 0
  };

  var preparedFiles = buildFilesFromPayload();

  window.__FB_AUTO_COMPOSER_TIMER__ = setInterval(function() {
    state.ticks++;

    if (isLoginPage()) {
      clearInterval(window.__FB_AUTO_COMPOSER_TIMER__);
      postStatus('login_required', 'Đăng nhập Facebook 1 lần ngay tại đây — app sẽ tự điền bài và ảnh ngay sau đó.');
      return;
    }

    var composerBox = findComposerBox();
    if (!composerBox) {
      if (!state.openedComposer) {
        var clicked = clickOpenComposerTrigger();
        if (clicked) {
          state.openedComposer = true;
          postStatus('opening', 'Đang mở khung tạo bài viết Facebook...');
        }
      }
      if (state.ticks >= 22) {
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
        postStatus('text_filled', 'Đã tự điền nội dung bài viết...');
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
        }
      }
    }

    if (state.filledText && state.attachedImages) {
      clearInterval(window.__FB_AUTO_COMPOSER_TIMER__);
      postStatus('ready', 'Đã tự tạo bài viết, điền sẵn chữ & nạp ' + preparedFiles.length + ' ảnh! Chỉ cần bấm ĐĂNG.', {
        imageCount: preparedFiles.length,
        hasText: Boolean(PAYLOAD.caption && PAYLOAD.caption.trim())
      });
      return;
    }

    if (state.ticks >= 28) {
      clearInterval(window.__FB_AUTO_COMPOSER_TIMER__);
      if (state.filledText && !state.attachedImages) {
        postStatus('partial', 'Đã điền sẵn chữ. Nếu ảnh chưa lên, bấm nút Ảnh trên Facebook hoặc bấm "Tự điền lại".');
      } else {
        postStatus('manual_hint', 'Chạm vào ô viết bài rồi bấm "Tự điền lại" ở góc phải trên.');
      }
    }
  }, 600);

  true;
})();
`;
}
