// modules/social-poster/android/src/main/java/expo/modules/socialposter/ZaloAutoPosterAccessibilityService.kt
package expo.modules.socialposter

import android.accessibilityservice.AccessibilityService
import android.accessibilityservice.GestureDescription
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.graphics.Path
import android.graphics.Rect
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityNodeInfo

class ZaloAutoPosterAccessibilityService : AccessibilityService() {

  private val mainHandler = Handler(Looper.getMainLooper())

  companion object {
    private const val PKG_ZALO = "com.zing.zalo"
    private const val PKG_FB = "com.facebook.katana"
    private const val PKG_FB_LITE = "com.facebook.lite"

    private val TIMELINE_LABELS = listOf(
      "nhật ký",
      "nhật kí",
      "timeline",
      "đăng nhật ký",
      "chia sẻ lên nhật ký",
      "post to timeline"
    )

    private val CAPTION_HINTS = listOf(
      "hôm nay bạn thế nào",
      "bạn đang nghĩ gì",
      "what's on your mind",
      "how are you feeling",
      "viết mô tả",
      "nhập nội dung",
      "say something",
      "write something",
      "caption"
    )

    private val SEARCH_EXCLUSIONS = listOf(
      "tìm kiếm",
      "search"
    )
  }

  override fun onServiceConnected() {
    super.onServiceConnected()
  }

  override fun onAccessibilityEvent(event: AccessibilityEvent?) {
    if (!ZaloAutoPosterState.isActive()) return
    val pkg = event?.packageName?.toString() ?: return

    val expectedZalo = ZaloAutoPosterState.targetPlatform == "zalo"
    val matchesTarget = if (expectedZalo) {
      pkg == PKG_ZALO
    } else {
      pkg == PKG_FB || pkg == PKG_FB_LITE
    }
    if (!matchesTarget) return

    val root = rootInActiveWindow ?: return

    when (ZaloAutoPosterState.stage) {
      ZaloAutoPosterState.Stage.WAITING_TIMELINE_BUTTON -> {
        if (ZaloAutoPosterState.isDebounced(450L)) return

        // If Zalo already opened the composer screen directly (skipping the Share picker),
        // jump straight into pasting the caption.
        val directInput = findCaptionEditText(root)
        if (directInput != null && !isSharePickerScreen(root)) {
          ZaloAutoPosterState.advanceToCaptionStage()
          fillAndPasteCaption(directInput)
          return
        }

        val timelineNode = findTimelineButton(root)
        if (timelineNode != null) {
          ZaloAutoPosterState.markActionTimestamp()
          val clicked = clickNodeOrGesture(timelineNode)
          if (clicked) {
            ZaloAutoPosterState.advanceToCaptionStage()
            // Schedule follow-up checks in case the composer animates in without firing a new window event
            scheduleCaptionRetry(650L)
            scheduleCaptionRetry(1400L)
            scheduleCaptionRetry(2200L)
          }
        }
      }

      ZaloAutoPosterState.Stage.WAITING_CAPTION_INPUT -> {
        if (ZaloAutoPosterState.isDebounced(450L)) return
        val inputNode = findCaptionEditText(root)
        if (inputNode != null) {
          fillAndPasteCaption(inputNode)
        }
      }

      ZaloAutoPosterState.Stage.IDLE -> Unit
    }
  }

  override fun onInterrupt() {
    ZaloAutoPosterState.reset()
  }

  override fun onDestroy() {
    mainHandler.removeCallbacksAndMessages(null)
    ZaloAutoPosterState.reset()
    super.onDestroy()
  }

  private fun scheduleCaptionRetry(delayMs: Long) {
    mainHandler.postDelayed({
      if (!ZaloAutoPosterState.isActive()) return@postDelayed
      if (ZaloAutoPosterState.stage != ZaloAutoPosterState.Stage.WAITING_CAPTION_INPUT) return@postDelayed
      val root = rootInActiveWindow ?: return@postDelayed
      val inputNode = findCaptionEditText(root)
      if (inputNode != null) {
        fillAndPasteCaption(inputNode)
      }
    }, delayMs)
  }

  private fun isSharePickerScreen(root: AccessibilityNodeInfo): Boolean {
    return findTimelineButton(root) != null
  }

  private fun findTimelineButton(root: AccessibilityNodeInfo): AccessibilityNodeInfo? {
    // 1. Fast lookup via findAccessibilityNodeInfosByText for Vietnamese & English labels
    val directSearchTerms = listOf("Nhật ký", "Timeline", "Nhật kí")
    for (term in directSearchTerms) {
      val matches = root.findAccessibilityNodeInfosByText(term)
      if (!matches.isNullOrEmpty()) {
        for (node in matches) {
          if (isValidTimelineNode(node)) {
            return node
          }
        }
      }
    }

    // 2. Full BFS tree scan matching text, contentDescription, or viewIdResourceName
    val queue = ArrayDeque<AccessibilityNodeInfo>()
    queue.add(root)
    while (queue.isNotEmpty()) {
      val current = queue.removeFirst()
      if (isValidTimelineNode(current)) {
        return current
      }
      for (i in 0 until current.childCount) {
        current.getChild(i)?.let { queue.add(it) }
      }
    }
    return null
  }

  private fun isValidTimelineNode(node: AccessibilityNodeInfo): Boolean {
    if (!node.isVisibleToUser) return false
    val text = node.text?.toString()?.trim()?.lowercase().orEmpty()
    val desc = node.contentDescription?.toString()?.trim()?.lowercase().orEmpty()
    val id = node.viewIdResourceName?.lowercase().orEmpty()

    val labelMatches = TIMELINE_LABELS.any { target ->
      text == target || desc == target
    }
    val idMatches = id.contains("timeline") || id.contains("share_feed") || id.contains("btn_feed")

    if (!labelMatches && !idMatches) return false

    // Ignore bottom nav tabs if somehow present; Share picker's Timeline icon is in the upper half of screen
    val rect = Rect()
    node.getBoundsInScreen(rect)
    val screenHeight = resources.displayMetrics.heightPixels
    if (rect.isEmpty || rect.top > (screenHeight * 0.65).toInt()) {
      return false
    }

    return true
  }

  private fun findCaptionEditText(root: AccessibilityNodeInfo): AccessibilityNodeInfo? {
    val candidates = mutableListOf<AccessibilityNodeInfo>()
    val queue = ArrayDeque<AccessibilityNodeInfo>()
    queue.add(root)

    while (queue.isNotEmpty()) {
      val node = queue.removeFirst()
      val cls = node.className?.toString().orEmpty()
      val isEdit = node.isEditable || cls.contains("EditText", ignoreCase = true)
      if (isEdit && node.isVisibleToUser) {
        val hint = getNodeHintText(node)
        val combined = "${node.text?.toString().orEmpty()} $hint ${node.contentDescription?.toString().orEmpty()} ${node.viewIdResourceName.orEmpty()}".lowercase()
        val isSearchBox = SEARCH_EXCLUSIONS.any { combined.contains(it) }
        if (!isSearchBox) {
          candidates.add(node)
        }
      }
      for (i in 0 until node.childCount) {
        node.getChild(i)?.let { queue.add(it) }
      }
    }

    if (candidates.isEmpty()) return null

    // Prefer an EditText whose hint matches Zalo / Facebook composer prompts ("What's on your mind?", "Hôm nay bạn thế nào?")
    val hinted = candidates.firstOrNull { node ->
      val combined = "${getNodeHintText(node)} ${node.contentDescription?.toString().orEmpty()} ${node.text?.toString().orEmpty()}".lowercase()
      CAPTION_HINTS.any { combined.contains(it) }
    }
    return hinted ?: candidates.first()
  }

  private fun getNodeHintText(node: AccessibilityNodeInfo): String {
    return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      node.hintText?.toString().orEmpty()
    } else {
      ""
    }
  }

  private fun clickNodeOrGesture(node: AccessibilityNodeInfo): Boolean {
    // Walk up up to 4 parent levels to find the clickable container (Zalo's "Timeline" TextView is inside a clickable LinearLayout)
    var clickable: AccessibilityNodeInfo? = node
    var depth = 0
    while (clickable != null && depth < 4) {
      if (clickable.isClickable) {
        if (clickable.performAction(AccessibilityNodeInfo.ACTION_CLICK)) {
          return true
        }
      }
      clickable = clickable.parent
      depth++
    }

    // Fallback: dispatch a real tap gesture at the center of the Timeline button bounds
    val rect = Rect()
    node.getBoundsInScreen(rect)
    if (!rect.isEmpty && Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
      return dispatchTapGesture(rect.exactCenterX(), rect.exactCenterY())
    }
    return false
  }

  private fun dispatchTapGesture(x: Float, y: Float): Boolean {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.N) return false
    val path = Path().apply { moveTo(x, y) }
    val stroke = GestureDescription.StrokeDescription(path, 0L, 60L)
    val gesture = GestureDescription.Builder().addStroke(stroke).build()
    return dispatchGesture(gesture, null, null)
  }

  private fun fillAndPasteCaption(inputNode: AccessibilityNodeInfo) {
    val caption = ZaloAutoPosterState.captionToPaste
    if (caption.isEmpty()) {
      ZaloAutoPosterState.reset()
      return
    }

    // Ensure the latest caption is sitting in Android's system clipboard before pasting
    val clipboard = getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager
    clipboard?.setPrimaryClip(ClipData.newPlainText("post_caption", caption))

    // Avoid pasting twice if caption is already present in the composer EditText
    val existing = inputNode.text?.toString()?.trim().orEmpty()
    val hint = getNodeHintText(inputNode).trim()
    if (existing.isNotEmpty() && existing != hint && existing.contains(caption.take(12))) {
      ZaloAutoPosterState.reset()
      return
    }

    ZaloAutoPosterState.markActionTimestamp()

    // Step 1: Click & focus the caption EditText ("What's on your mind?" / "Hôm nay bạn thế nào?")
    inputNode.performAction(AccessibilityNodeInfo.ACTION_CLICK)
    inputNode.performAction(AccessibilityNodeInfo.ACTION_FOCUS)

    // If standard click didn't open cursor, tap its center bounds as well
    val rect = Rect()
    inputNode.getBoundsInScreen(rect)
    if (!rect.isEmpty && Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
      dispatchTapGesture(rect.exactCenterX(), rect.exactCenterY())
    }

    // Step 2: After focus settles, trigger native ACTION_PASTE (with ACTION_SET_TEXT fallback)
    mainHandler.postDelayed({
      val activeRoot = rootInActiveWindow
      val target = activeRoot?.let { findCaptionEditText(it) } ?: inputNode

      target.performAction(AccessibilityNodeInfo.ACTION_FOCUS)
      var pasted = target.performAction(AccessibilityNodeInfo.ACTION_PASTE)

      // Verify paste actually filled the EditText; if not, force via ACTION_SET_TEXT
      mainHandler.postDelayed({
        val refreshedRoot = rootInActiveWindow
        val checkNode = refreshedRoot?.let { findCaptionEditText(it) } ?: target
        val afterText = checkNode.text?.toString()?.trim().orEmpty()
        val afterHint = getNodeHintText(checkNode).trim()
        val hasCaption = afterText.isNotEmpty() &&
          afterText != afterHint &&
          afterText.contains(caption.take(8))

        if (!hasCaption || !pasted) {
          val args = Bundle().apply {
            putCharSequence(AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE, caption)
          }
          checkNode.performAction(AccessibilityNodeInfo.ACTION_SET_TEXT, args)
        }
        ZaloAutoPosterState.reset()
      }, 260L)
    }, 280L)
  }
}
