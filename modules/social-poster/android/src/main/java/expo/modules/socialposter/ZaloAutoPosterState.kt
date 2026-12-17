// modules/social-poster/android/src/main/java/expo/modules/socialposter/ZaloAutoPosterState.kt
package expo.modules.socialposter

import android.os.SystemClock

object ZaloAutoPosterState {
  enum class Stage {
    IDLE,
    WAITING_TIMELINE_BUTTON,
    WAITING_CAPTION_INPUT,
  }

  @Volatile
  var stage: Stage = Stage.IDLE

  @Volatile
  var targetPlatform: String = "zalo"

  @Volatile
  var captionToPaste: String = ""

  @Volatile
  var expiresAtElapsedMs: Long = 0L

  @Volatile
  var lastActionAtElapsedMs: Long = 0L

  private const val SESSION_TTL_MS = 25_000L

  @Synchronized
  fun arm(platform: String, caption: String) {
    targetPlatform = platform.lowercase()
    captionToPaste = caption.trim()
    stage = if (targetPlatform == "zalo") {
      Stage.WAITING_TIMELINE_BUTTON
    } else {
      Stage.WAITING_CAPTION_INPUT
    }
    val now = SystemClock.elapsedRealtime()
    expiresAtElapsedMs = now + SESSION_TTL_MS
    lastActionAtElapsedMs = 0L
  }

  @Synchronized
  fun isActive(): Boolean {
    if (stage == Stage.IDLE) return false
    if (SystemClock.elapsedRealtime() > expiresAtElapsedMs) {
      reset()
      return false
    }
    return true
  }

  @Synchronized
  fun advanceToCaptionStage() {
    if (stage == Stage.WAITING_TIMELINE_BUTTON) {
      stage = Stage.WAITING_CAPTION_INPUT
      lastActionAtElapsedMs = SystemClock.elapsedRealtime()
    }
  }

  @Synchronized
  fun markActionTimestamp() {
    lastActionAtElapsedMs = SystemClock.elapsedRealtime()
  }

  @Synchronized
  fun isDebounced(minGapMs: Long): Boolean {
    return (SystemClock.elapsedRealtime() - lastActionAtElapsedMs) < minGapMs
  }

  @Synchronized
  fun reset() {
    stage = Stage.IDLE
    captionToPaste = ""
    expiresAtElapsedMs = 0L
    lastActionAtElapsedMs = 0L
  }
}
