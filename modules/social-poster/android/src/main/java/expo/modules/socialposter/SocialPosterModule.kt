// modules/social-poster/android/src/main/java/expo/modules/socialposter/SocialPosterModule.kt
package expo.modules.socialposter

import android.content.ClipData
import android.content.ClipboardManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.provider.Settings
import android.text.TextUtils
import androidx.core.content.FileProvider
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.records.Field
import expo.modules.kotlin.records.Record
import java.io.File
import java.io.FileOutputStream

class ShareOptionsRecord : Record {
  @Field
  var platform: String = "zalo"

  @Field
  var text: String = ""

  @Field
  var imageUris: List<String> = emptyList()

  @Field
  var copyToClipboard: Boolean = true

  @Field
  var iosStrategy: String = "share_sheet"
}

class SocialPosterModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  companion object {
    private const val PKG_ZALO = "com.zing.zalo"
    private const val PKG_FB = "com.facebook.katana"
    private const val PKG_FB_LITE = "com.facebook.lite"
  }

  override fun definition() = ModuleDefinition {
    Name("SocialPoster")

    AsyncFunction("isAppInstalledAsync") { platform: String ->
      resolveTargetPackage(platform) != null
    }

    AsyncFunction("isAccessibilityEnabledAsync") {
      isAccessibilityServiceEnabled()
    }

    AsyncFunction("openAccessibilitySettingsAsync") {
      val intent = Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS).apply {
        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      }
      val activity = appContext.currentActivity
      if (activity != null) {
        activity.startActivity(intent)
      } else {
        context.startActivity(intent)
      }
      true
    }

    AsyncFunction("shareToAppAsync") { options: ShareOptionsRecord ->
      val targetPackage = resolveTargetPackage(options.platform)
        ?: throw CodedException(
          "ERR_APP_NOT_INSTALLED",
          if (options.platform == "zalo") {
            "Chưa cài đặt ứng dụng Zalo trên thiết bị này."
          } else {
            "Chưa cài đặt ứng dụng Facebook trên thiết bị này."
          },
          null
        )

      val cleanText = options.text.trim()
      var copiedCaption = false
      if (options.copyToClipboard && cleanText.isNotEmpty()) {
        val clipboard = context.getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager
        clipboard?.setPrimaryClip(ClipData.newPlainText("post_caption", cleanText))
        copiedCaption = true
      }

      val contentUris = ArrayList<Uri>()
      for ((index, rawUri) in options.imageUris.withIndex()) {
        val contentUri = stageFileAsContentUri(rawUri, index)
        if (contentUri != null) {
          contentUris.add(contentUri)
        }
      }

      if (contentUris.isEmpty() && cleanText.isEmpty()) {
        throw CodedException("ERR_EMPTY_CONTENT", "Chưa có nội dung hoặc ảnh để đăng.", null)
      }

      val shareIntent = buildShareIntent(targetPackage, cleanText, contentUris)
      val matchedActivities = context.packageManager.queryIntentActivities(
        shareIntent,
        PackageManager.MATCH_DEFAULT_ONLY
      )

      if (matchedActivities.isEmpty()) {
        throw CodedException(
          "ERR_NO_RECEIVER",
          "Ứng dụng $targetPackage không nhận được định dạng nội dung này.",
          null
        )
      }

      val preferred = pickPreferredActivity(options.platform, matchedActivities)
      shareIntent.component = ComponentName(
        preferred.activityInfo.packageName,
        preferred.activityInfo.name
      )

      // Explicitly grant read URI permission for every image URI to the target package
      for (uri in contentUris) {
        context.grantUriPermission(
          preferred.activityInfo.packageName,
          uri,
          Intent.FLAG_GRANT_READ_URI_PERMISSION
        )
      }

      val autoClickArmed = isAccessibilityServiceEnabled()
      if (autoClickArmed) {
        ZaloAutoPosterState.arm(options.platform, cleanText)
      } else {
        ZaloAutoPosterState.reset()
      }

      val activity = appContext.currentActivity
      if (activity != null) {
        activity.startActivity(shareIntent)
      } else {
        shareIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        context.startActivity(shareIntent)
      }

      mapOf(
        "launched" to true,
        "mode" to "native_direct",
        "packageName" to preferred.activityInfo.packageName,
        "imageCount" to contentUris.size,
        "copiedCaption" to copiedCaption,
        "autoPasteArmed" to autoClickArmed
      )
    }
  }

  private fun isAccessibilityServiceEnabled(): Boolean {
    return try {
      val enabledServices = Settings.Secure.getString(
        context.contentResolver,
        Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES
      ) ?: return false

      val expectedFull = "${context.packageName}/${ZaloAutoPosterAccessibilityService::class.java.name}"
      val expectedShort = "${context.packageName}/.ZaloAutoPosterAccessibilityService"
      val splitter = TextUtils.SimpleStringSplitter(':')
      splitter.setString(enabledServices)
      while (splitter.hasNext()) {
        val item = splitter.next()
        if (item.equals(expectedFull, ignoreCase = true) ||
          item.equals(expectedShort, ignoreCase = true) ||
          item.endsWith("ZaloAutoPosterAccessibilityService", ignoreCase = true)
        ) {
          return true
        }
      }
      false
    } catch (_: Exception) {
      false
    }
  }

  private fun isPackageInstalled(packageName: String): Boolean {
    return try {
      context.packageManager.getPackageInfo(packageName, 0)
      true
    } catch (_: Exception) {
      false
    }
  }

  private fun resolveTargetPackage(platform: String): String? {
    return when (platform.lowercase()) {
      "zalo" -> if (isPackageInstalled(PKG_ZALO)) PKG_ZALO else null
      "facebook" -> when {
        isPackageInstalled(PKG_FB) -> PKG_FB
        isPackageInstalled(PKG_FB_LITE) -> PKG_FB_LITE
        else -> null
      }
      else -> null
    }
  }

  private fun stageFileAsContentUri(rawUri: String, index: Int): Uri? {
    val authority = "${context.packageName}.SocialPosterFileProvider"
    val parsed = Uri.parse(rawUri)
    val shareDir = File(context.cacheDir, "social_poster_share").apply {
      if (!exists()) mkdirs()
    }

    val targetFile: File? = when (parsed.scheme) {
      "content" -> {
        val ext = guessExtensionFromMime(context.contentResolver.getType(parsed))
        val staged = File(shareDir, "share_${System.currentTimeMillis()}_$index.$ext")
        try {
          context.contentResolver.openInputStream(parsed)?.use { input ->
            FileOutputStream(staged).use { output -> input.copyTo(output) }
          }
          staged
        } catch (_: Exception) {
          null
        }
      }
      "file", null -> {
        val path = parsed.path ?: rawUri
        val source = File(path)
        if (!source.exists()) {
          null
        } else if (source.canonicalPath.startsWith(context.cacheDir.canonicalPath) ||
          source.canonicalPath.startsWith(context.filesDir.canonicalPath)
        ) {
          source
        } else {
          val ext = source.extension.ifBlank { "jpg" }
          val staged = File(shareDir, "share_${System.currentTimeMillis()}_$index.$ext")
          source.copyTo(staged, overwrite = true)
          staged
        }
      }
      else -> null
    }

    return targetFile?.let { FileProvider.getUriForFile(context, authority, it) }
  }

  private fun guessExtensionFromMime(mime: String?): String {
    return when (mime?.lowercase()) {
      "image/png" -> "png"
      "image/webp" -> "webp"
      "image/gif" -> "gif"
      else -> "jpg"
    }
  }

  private fun buildShareIntent(
    targetPackage: String,
    text: String,
    uris: ArrayList<Uri>
  ): Intent {
    val intent = Intent().apply {
      setPackage(targetPackage)
      addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
    }

    when {
      uris.isEmpty() -> {
        intent.action = Intent.ACTION_SEND
        intent.type = "text/plain"
        intent.putExtra(Intent.EXTRA_TEXT, text)
      }
      uris.size == 1 -> {
        intent.action = Intent.ACTION_SEND
        intent.type = "image/*"
        intent.putExtra(Intent.EXTRA_STREAM, uris[0])
        if (text.isNotEmpty()) {
          intent.putExtra(Intent.EXTRA_TEXT, text)
          intent.putExtra(Intent.EXTRA_SUBJECT, text.take(120))
        }
        intent.clipData = ClipData.newUri(context.contentResolver, "shared_image", uris[0])
      }
      else -> {
        intent.action = Intent.ACTION_SEND_MULTIPLE
        intent.type = "image/*"
        intent.putParcelableArrayListExtra(Intent.EXTRA_STREAM, uris)
        if (text.isNotEmpty()) {
          intent.putExtra(Intent.EXTRA_TEXT, text)
          intent.putExtra(Intent.EXTRA_SUBJECT, text.take(120))
        }
        val clip = ClipData.newUri(context.contentResolver, "shared_images", uris[0])
        for (i in 1 until uris.size) {
          clip.addItem(ClipData.Item(uris[i]))
        }
        intent.clipData = clip
      }
    }

    return intent
  }

  private fun pickPreferredActivity(
    platform: String,
    activities: List<android.content.pm.ResolveInfo>
  ): android.content.pm.ResolveInfo {
    val keywords = if (platform.lowercase() == "zalo") {
      listOf("TempShareVia", "ShareVia", "Timeline", "Feed", "Share")
    } else {
      listOf("ImplicitShareIntentHandler", "ShareIntentHandler", "Composer", "Feed", "Share")
    }

    for (kw in keywords) {
      val hit = activities.firstOrNull {
        it.activityInfo.name.contains(kw, ignoreCase = true)
      }
      if (hit != null) return hit
    }

    return activities.first()
  }
}
